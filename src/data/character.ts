// 캐릭터 능력치로 정해지는 값 가운데 방어력 말고 나머지: 상태이상 내성, 아이템 발견력,
// 구르기 단계별 필요 지구력, 강인도(배율 포함), 유효 HP. 커뮤니티 Build Planner 시트(cryptidtracker v1.20.2)와 같은 계산.
//
//   내성 = ⌊곡선 #11x(능력치 합) + 곡선 #12x(해당 능력치)⌋ + Σ 방어구 내성 + Σ 탈리스만·버프 더하기 효과
//     면역(독·부패) #110 + #120(생명력), 강건(출혈·동상) #112 + #122(지구력),
//     이성(수면·발광) #114 + #124(정신력), 항사(즉사) #116 + #126(신비)
//   발견력 = 곡선 #140(신비) × 100 + Σ "아이템 발견력" 효과
//   필요 지구력 = 무게 < 최대 장비 중량(지구력) × 배율 × 단계 비율 이 되는 가장 작은 지구력 (1~99)
//   강인도 = Σ 방어구 강인도 × Π 강인도 배율 (황소 탈리스만 ×1.333)
//   유효 HP = HP ÷ (1 − 경감률 / 100)
import { statGraphValue } from './defense'
import { EQUIP_LOAD_GRAPH } from './equipLoad'
import type { EquipLoadRoll } from './equipLoad'
import type { DefenseAttributes } from './defense'
import type { ProtectorItem, ResistanceType } from '@/types'

/** 내성마다: 레벨 곡선, 능력치 곡선, 능력치, 탈리스만·버프 효과 이름 */
export const RESISTANCE_SOURCES: Readonly<
  Record<ResistanceType, { levelGraph: number; statGraph: number; stat: keyof DefenseAttributes; effect: string }>
> = {
  immunity: { levelGraph: 110, statGraph: 120, stat: 'vigor', effect: 'Immunity' },
  robustness: { levelGraph: 112, statGraph: 122, stat: 'endurance', effect: 'Robustness' },
  focus: { levelGraph: 114, statGraph: 124, stat: 'mind', effect: 'Focus' },
  vitality: { levelGraph: 116, statGraph: 126, stat: 'arcane', effect: 'Vitality' },
}

export const RESISTANCE_KEYS = Object.keys(RESISTANCE_SOURCES) as ResistanceType[]

export interface ResistanceLine {
  /** 능력치로 정해지는 기본값 */
  base: number
  /** 장착 방어구 합 */
  armor: number
  /** 탈리스만·버프 더하기 효과 */
  effects: number
  total: number
}

/** 8개 능력치 합 (방어력과 같은 레벨 기준) */
export function attributeTotal(a: DefenseAttributes): number {
  return a.vigor + a.mind + a.endurance + a.strength + a.dexterity + a.intelligence + a.faith + a.arcane
}

export function characterResistances(
  attributes: DefenseAttributes,
  protectors: readonly Pick<ProtectorItem, 'resistances'>[],
  effectBonus: Partial<Record<ResistanceType, number>> = {},
): Record<ResistanceType, ResistanceLine> {
  const level = attributeTotal(attributes)
  const out = {} as Record<ResistanceType, ResistanceLine>
  for (const key of RESISTANCE_KEYS) {
    const src = RESISTANCE_SOURCES[key]
    const base = Math.floor(statGraphValue(src.levelGraph, level) + statGraphValue(src.statGraph, attributes[src.stat]) + 1e-9)
    const armor = protectors.reduce((sum, p) => sum + (p.resistances[key] ?? 0), 0)
    const effects = effectBonus[key] ?? 0
    out[key] = { base, armor, effects, total: base + armor + effects }
  }
  return out
}

/** 아이템 발견력 곡선 */
export const DISCOVERY_GRAPH = 140

export function itemDiscovery(arcane: number, bonus = 0): number {
  return statGraphValue(DISCOVERY_GRAPH, Math.floor(arcane)) * 100 + bonus
}

/** 구르기 단계의 상한 비율 (이보다 가벼워야 그 단계) */
export const ROLL_LIMITS: Readonly<Record<Exclude<EquipLoadRoll, 'overloaded'>, number>> = {
  light: 0.3,
  medium: 0.7,
  heavy: 1,
}

/**
 * 이 무게로 그 구르기 단계가 되려면 필요한 지구력 (가장 작은 값). 99로도 안 되면 null
 * 무게 < 곡선 #220(지구력) × 배율 × 단계 비율
 */
export function enduranceForRoll(weight: number, roll: keyof typeof ROLL_LIMITS, multiplier = 1): number | null {
  for (let end = 1; end <= 99; end++) {
    if (weight < statGraphValue(EQUIP_LOAD_GRAPH, end) * multiplier * ROLL_LIMITS[roll]) return end
  }
  return null
}

/** 강인도: 방어구 합 × 배율 (원본 표시처럼 소수점 버림은 화면에서) */
export function totalPoise(protectorPoise: number, multiplier = 1): number {
  return protectorPoise * multiplier
}

/** 유효 HP: 경감률까지 넣었을 때 실제로 버틸 수 있는 공격량 */
export function effectiveHp(hp: number, negationPercent: number): number {
  const kept = 1 - negationPercent / 100
  return kept > 0 ? hp / kept : Infinity
}
