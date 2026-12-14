// 저장한 빌드 하나의 수치를 계산한다 (빌드 비교·빌드 만들기 미리보기용).
// 빌드 계산기의 장비 화면 요약과 같은 함수·같은 순서로 계산해서 값이 같다.
import { calculateAttack } from '@/data/attackPower'
import { resolveStacking } from '@/data/buffStacking'
import { characterResistances, itemDiscovery, RESISTANCE_KEYS, RESISTANCE_SOURCES, totalPoise } from '@/data/character'
import { characterDefense, damageNegation } from '@/data/defense'
import { combineEffects, type EffectSource, type EffectSummary } from '@/data/effects'
import { calculateEquipLoad, type EquipLoad } from '@/data/equipLoad'
import { BUFFS_BY_ID, ITEMS_BY_ID } from '@/data/items'
import { itemName } from '@/data/names'
import type { SavedBuild } from '@/data/savedBuilds'
import { levelFor, MAX_REGULAR_LEVEL, MAX_SOMBER_LEVEL } from '@/data/upgrade'
import { vitalValue } from '@/data/vitals'
import { weaponStats } from '@/features/weaponTable/weaponTable'
import { ATTRIBUTE_KEYS, DEFAULT_ATTRIBUTES, EFFECT_ATTRIBUTE_KEYS, type Attributes } from '@/stores/stats'
import { MAX_STAT } from '@/data/attackPower'
import { PROTECTOR_TYPES } from '@/types'
import type { AffinityName, BuffItem, InventorySlot, NegationType, ProtectorItem, ResistanceType, TalismanItem, WeaponItem } from '@/types'

/** 무기 칸 이름 (장비 화면과 같다) */
export const WEAPON_SLOT_LABELS = ['RH1', 'RH2', 'RH3', 'LH1', 'LH2', 'LH3'] as const

export interface WeaponMetric {
  slot: (typeof WEAPON_SLOT_LABELS)[number]
  item: WeaponItem
  affinity: AffinityName
  level: number
  /** 공격력 합계 (버프 전) */
  attack: number
  /** 요구 능력치가 모자란가 */
  unmet: boolean
}

export interface BuildMetrics {
  level: number
  attributes: Attributes
  /** 탈리스만·방어구·버프가 올려 준 능력치 */
  bonus: Attributes
  /** 계산에 쓰는 최종 능력치 (최대 99) */
  final: Attributes
  hp: number
  fp: number
  stamina: number
  discovery: number
  equipLoad: EquipLoad
  poise: number
  defense: Record<NegationType, number>
  negation: Record<NegationType, number>
  resistances: Record<ResistanceType, number>
  weapons: WeaponMetric[]
  effects: EffectSummary
}

function equippedSlots(slots: readonly InventorySlot[]): InventorySlot[] {
  return slots.filter((s) => s.equipIndex != null).sort((a, b) => a.equipIndex! - b.equipIndex!)
}

function itemsOf<T>(slots: readonly InventorySlot[], kind: string): T[] {
  return equippedSlots(slots)
    .map((s) => ITEMS_BY_ID.get(s.itemId))
    .filter((i) => i?.kind === kind) as T[]
}

export function buildMetrics(build: Pick<SavedBuild, 'character' | 'stats' | 'buffs'>): BuildMetrics {
  const attributes = { ...DEFAULT_ATTRIBUTES, ...build.stats.attributes }
  const level = ATTRIBUTE_KEYS.reduce((sum, k) => sum + attributes[k], 0) - 79

  const talismans = itemsOf<TalismanItem>(build.character.talismans, 'talisman')
  const protectors = PROTECTOR_TYPES.flatMap((t) => itemsOf<ProtectorItem>(build.character.protectors[t], 'protector'))
  const weaponSlots = equippedSlots(build.character.weapons)
  const selectedBuffs = build.buffs.selected.map((id) => BUFFS_BY_ID.get(id)).filter((b): b is BuffItem => b !== undefined)

  const sources: EffectSource[] = [
    ...talismans.map((t) => ({ id: t.id, name: itemName(t), type: 'talisman' as const, effects: t.effects })),
    ...protectors
      .filter((p) => p.effects?.length)
      .map((p) => ({ id: p.id, name: itemName(p), type: 'protector' as const, effects: p.effects! })),
    ...resolveStacking(selectedBuffs).active.map((b) => ({ id: b.id, name: itemName(b), type: b.kind, effects: b.effects })),
  ]
  const effects = combineEffects(sources, build.buffs.pvp)
  const total = (attribute: string, model: 'multiplicative' | 'additive') => {
    const lines = effects.others.filter((o) => o.attribute === attribute && o.model === model)
    return model === 'multiplicative' ? lines.reduce((m, o) => m * o.total, 1) : lines.reduce((s, o) => s + o.total, 0)
  }

  const bonus = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, 0])) as Attributes
  for (const o of effects.others) {
    const key = EFFECT_ATTRIBUTE_KEYS[o.attribute]
    if (key && o.model === 'additive') bonus[key] += o.total
  }
  const defenseAttributes = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, attributes[k] + bonus[k]])) as Attributes
  const final = Object.fromEntries(
    ATTRIBUTE_KEYS.map((k) => [k, Math.min(MAX_STAT, Math.max(1, attributes[k] + bonus[k]))]),
  ) as Attributes

  const weight = [...talismans, ...protectors].reduce((s, i) => s + i.weight, 0) +
    weaponSlots.reduce((s, slot) => s + (ITEMS_BY_ID.get(slot.itemId)?.weight ?? 0), 0)

  const upgrade = {
    regular: build.stats.upgradeRegular ?? MAX_REGULAR_LEVEL,
    somber: build.stats.upgradeSomber ?? MAX_SOMBER_LEVEL,
  }
  const combat = {
    strength: final.strength,
    dexterity: final.dexterity,
    intelligence: final.intelligence,
    faith: final.faith,
    arcane: final.arcane,
  }
  const weapons: WeaponMetric[] = []
  for (const slot of weaponSlots) {
    const item = ITEMS_BY_ID.get(slot.itemId)
    if (!item || item.kind !== 'weapon' || slot.equipIndex! > 5) continue
    const chosen = build.stats.affinityBySlot?.[slot.equipIndex!] ?? 'Standard'
    const affinity = weaponStats(item, chosen) ? chosen : 'Standard'
    const lv = levelFor(weaponStats(item, affinity)!, upgrade)
    const attack = calculateAttack(item, affinity, lv, combat, build.stats.twoHanded ?? false)
    weapons.push({
      slot: WEAPON_SLOT_LABELS[slot.equipIndex!]!,
      item,
      affinity,
      level: lv,
      attack: attack?.total ?? 0,
      unmet: (attack?.unmet.length ?? 0) > 0,
    })
  }

  const resist = characterResistances(
    defenseAttributes,
    protectors,
    Object.fromEntries(RESISTANCE_KEYS.map((k) => [k, total(RESISTANCE_SOURCES[k].effect, 'additive')])),
  )

  return {
    level,
    attributes,
    bonus,
    final,
    hp: vitalValue('hp', final.vigor, total('Maximum Health', 'multiplicative')),
    fp: vitalValue('fp', final.mind, total('Maximum Focus', 'multiplicative')),
    stamina: vitalValue('stamina', final.endurance, total('Maximum Stamina', 'multiplicative')),
    // 장비 화면처럼 소수점은 버린다
    discovery: Math.floor(itemDiscovery(final.arcane, total('Item Discovery', 'additive')) + 1e-9),
    equipLoad: calculateEquipLoad(final.endurance, weight, total('Maximum Equip Load', 'multiplicative')),
    poise: totalPoise(
      protectors.reduce((s, p) => s + p.poise, 0),
      total('Poise', 'multiplicative'),
    ),
    defense: characterDefense(defenseAttributes),
    negation: damageNegation(
      protectors,
      Object.fromEntries(Object.entries(effects.damageTaken).map(([t, line]) => [t, line.multiplier])),
    ),
    resistances: Object.fromEntries(RESISTANCE_KEYS.map((k) => [k, resist[k].total])) as Record<ResistanceType, number>,
    weapons,
    effects,
  }
}
