// 빌드 플래너의 "빌드 만들기" 편집 상태. 장착한 것만 칸별로 다루고, 저장할 때 빌드(SavedBuild)로 바꾼다.
import { ITEMS_BY_ID } from '@/data/items'
import { newBuildId, type BuffsState, type SavedBuild } from '@/data/savedBuilds'
import { STARTING_CLASSES_BY_ID } from '@/data/startingClasses'
import { MAX_REGULAR_LEVEL, MAX_SOMBER_LEVEL } from '@/data/upgrade'
import type { CharacterSnapshot } from '@/stores/character'
import { ATTRIBUTE_KEYS, clampStat, DEFAULT_ATTRIBUTES, minimumAttributes, type Attributes } from '@/stores/stats'
import { PROTECTOR_TYPES } from '@/types'
import type { AffinityName, InventorySlot, ProtectorType } from '@/types'

export const DRAFT_WEAPON_SLOTS = 6
export const DRAFT_TALISMAN_SLOTS = 4

export interface BuildDraft {
  name: string
  note: string
  startingClass: string | null
  attributes: Attributes
  twoHanded: boolean
  upgradeRegular: number
  upgradeSomber: number
  upgradeLinked: boolean
  /** 칸별 무기 id (RH1~3, LH1~3) */
  weapons: (string | null)[]
  /** 칸별 변질 */
  affinities: AffinityName[]
  armor: Record<ProtectorType, string | null>
  talismans: (string | null)[]
  buffs: BuffsState
  /** 편집하는 빌드의 장착하지 않은 인벤토리 (건드리지 않고 그대로 돌려 놓는다) */
  inventory: CharacterSnapshot
}

function emptyInventory(): CharacterSnapshot {
  return { weapons: [], protectors: { Head: [], Body: [], Arms: [], Legs: [] }, talismans: [] }
}

export function emptyDraft(): BuildDraft {
  return {
    name: '',
    note: '',
    startingClass: null,
    attributes: { ...DEFAULT_ATTRIBUTES },
    twoHanded: false,
    upgradeRegular: MAX_REGULAR_LEVEL,
    upgradeSomber: MAX_SOMBER_LEVEL,
    upgradeLinked: true,
    weapons: Array(DRAFT_WEAPON_SLOTS).fill(null),
    affinities: Array(DRAFT_WEAPON_SLOTS).fill('Standard'),
    armor: { Head: null, Body: null, Arms: null, Legs: null },
    talismans: Array(DRAFT_TALISMAN_SLOTS).fill(null),
    buffs: { selected: [], pvp: false },
    inventory: emptyInventory(),
  }
}

function equippedAt(slots: readonly InventorySlot[], count: number): (string | null)[] {
  const out: (string | null)[] = Array(count).fill(null)
  for (const s of slots) if (s.equipIndex != null && s.equipIndex < count) out[s.equipIndex] = s.itemId
  return out
}

function unequipped(slots: readonly InventorySlot[]): InventorySlot[] {
  return slots.filter((s) => s.equipIndex == null).map((s) => ({ ...s }))
}

export function draftFromBuild(build: SavedBuild): BuildDraft {
  const d = emptyDraft()
  const s = build.stats
  d.name = build.name
  d.note = build.note
  d.startingClass = s.startingClass ?? null
  d.attributes = { ...DEFAULT_ATTRIBUTES, ...s.attributes }
  d.twoHanded = s.twoHanded ?? false
  d.upgradeRegular = s.upgradeRegular ?? MAX_REGULAR_LEVEL
  d.upgradeSomber = s.upgradeSomber ?? MAX_SOMBER_LEVEL
  d.upgradeLinked = s.upgradeLinked ?? true
  d.weapons = equippedAt(build.character.weapons, DRAFT_WEAPON_SLOTS)
  d.affinities = d.affinities.map((a, i) => s.affinityBySlot?.[i] ?? a)
  for (const t of PROTECTOR_TYPES) d.armor[t] = equippedAt(build.character.protectors[t], 1)[0] ?? null
  d.talismans = equippedAt(build.character.talismans, DRAFT_TALISMAN_SLOTS)
  d.buffs = { selected: [...build.buffs.selected], pvp: build.buffs.pvp }
  d.inventory = {
    weapons: unequipped(build.character.weapons),
    protectors: Object.fromEntries(PROTECTOR_TYPES.map((t) => [t, unequipped(build.character.protectors[t])])) as CharacterSnapshot['protectors'],
    talismans: unequipped(build.character.talismans),
  }
  return d
}

function toSlots(rest: readonly InventorySlot[], equipped: readonly (string | null)[]): InventorySlot[] {
  const out: InventorySlot[] = []
  equipped.forEach((id, index) => {
    if (id && ITEMS_BY_ID.has(id)) out.push({ uid: newBuildId(), itemId: id, order: 0, equipIndex: index })
  })
  out.push(...rest.map((s) => ({ ...s })))
  return out.map((s, order) => ({ ...s, order }))
}

/** 태생을 바꾸면 초기 능력치보다 낮은 능력치를 올린다 */
export function setDraftClass(d: BuildDraft, id: string | null) {
  d.startingClass = id && STARTING_CLASSES_BY_ID.has(id) ? id : null
  const min = minimumAttributes(d.startingClass)
  for (const k of ATTRIBUTE_KEYS) d.attributes[k] = Math.max(min[k], d.attributes[k])
}

export function setDraftAttribute(d: BuildDraft, key: keyof Attributes, value: number) {
  d.attributes[key] = clampStat(value, minimumAttributes(d.startingClass)[key])
}

/** 같은 탈리스만이나 함께 낄 수 없는 탈리스만이 있으면 그 칸 번호들 (0부터) */
export function talismanConflictSlots(d: BuildDraft): number[] {
  const bad = new Set<number>()
  d.talismans.forEach((a, i) => {
    d.talismans.forEach((b, j) => {
      if (i >= j || !a || !b) return
      const x = ITEMS_BY_ID.get(a)
      const y = ITEMS_BY_ID.get(b)
      if (x?.kind !== 'talisman' || y?.kind !== 'talisman') return
      if (a === b || x.conflicts.includes(b) || y.conflicts.includes(a)) {
        bad.add(i)
        bad.add(j)
      }
    })
  })
  return [...bad].sort()
}

export function draftToBuild(d: BuildDraft, id = newBuildId(), savedAt = Date.now()): SavedBuild {
  const affinityBySlot: Record<string, AffinityName> = {}
  d.weapons.forEach((w, i) => {
    if (w && d.affinities[i] && d.affinities[i] !== 'Standard') affinityBySlot[i] = d.affinities[i]!
  })
  return {
    id,
    name: d.name.trim() || '이름 없는 빌드',
    note: d.note,
    savedAt,
    character: {
      weapons: toSlots(d.inventory.weapons, d.weapons),
      protectors: Object.fromEntries(
        PROTECTOR_TYPES.map((t) => [t, toSlots(d.inventory.protectors[t], [d.armor[t]])]),
      ) as CharacterSnapshot['protectors'],
      talismans: toSlots(d.inventory.talismans, d.talismans),
    },
    stats: {
      attributes: { ...d.attributes },
      startingClass: d.startingClass,
      twoHanded: d.twoHanded,
      upgradeRegular: d.upgradeRegular,
      upgradeSomber: d.upgradeSomber,
      upgradeLinked: d.upgradeLinked,
      affinityBySlot,
    },
    buffs: { selected: [...d.buffs.selected], pvp: d.buffs.pvp },
  }
}
