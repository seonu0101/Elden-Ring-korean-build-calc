// 지팡이·성인의 주문 보정(spell buff) 계산.
// 커뮤니티 Build Planner 시트(OptimalCatalystCalcData·PlannerData)의 계산식을 옮겼다.
//
//   주문 보정 = 100 + 100 × Σ(마력을 보정하는 능력치마다: 보정 계수 × 보정 강화 배율 × 마력 보정 곡선[능력치])
//   요구 능력치가 모자라면 100 × (1 − 0.4) = 60
//   지력만 / 신앙만 = 그 능력치 줄 하나만 더한 값 (지력·신앙 둘 다 보정하는 촉매에서 한쪽만 쓰는 주문용)
//
// 주문 보정은 무기 공격력의 "마력" 속성과 같은 보정(AttackElementCorrect의 마력 줄, correctType_Magic 곡선)을 쓴다.
// 양손으로 들면 근력 × 1.5가 들어간다 (무기 공격력과 같다).
import { STAT_KEYS } from '@/types'
import type { AffinityName, CharacterStats, StatKey, WeaponItem } from '@/types'
import correctionData from './correction.generated.json'
import { correctionGraphValue, effectiveStats } from './attackPower'
import { levelFor, reinforcementRates } from './upgrade'
import type { UpgradeSetting } from './upgrade'

interface CorrectionAttack {
  correction: { magic?: StatKey[] }
}
const CORRECTION_ATTACK = correctionData.attack as Record<string, CorrectionAttack>

/** 마술 촉매가 되는 무기군 */
const SORCERY_TYPES: readonly string[] = ['Glintstone Staff']
/** 기도 촉매가 되는 무기군 */
const INCANTATION_TYPES: readonly string[] = ['Sacred Seal']
/** 무기군과 다르게 마술을 쓸 수 있는 무기 (게임 데이터 enableMagic) */
const EXTRA_SORCERY: readonly string[] = ['Carian Sorcery Sword']
/** 무기군과 다르게 기도도 쓸 수 있는 무기 (게임 데이터 enableMiracle) */
const EXTRA_INCANTATION: readonly string[] = ['Staff of the Great Beyond']

/** 요구 능력치가 모자랄 때의 보정 배율 (PlayerCommonParam, 무기 공격력과 같다) */
export const SPELL_BUFF_UNMET = -0.4
export const SPELL_BUFF_BASE = 100

export function castsSorcery(w: Pick<WeaponItem, 'weaponType' | 'name'>): boolean {
  return SORCERY_TYPES.includes(w.weaponType) || EXTRA_SORCERY.includes(w.name)
}

export function castsIncantation(w: Pick<WeaponItem, 'weaponType' | 'name'>): boolean {
  return INCANTATION_TYPES.includes(w.weaponType) || EXTRA_INCANTATION.includes(w.name)
}

export function isCatalyst(w: Pick<WeaponItem, 'weaponType' | 'name'>): boolean {
  return castsSorcery(w) || castsIncantation(w)
}

/** 능력치 한 줄: 계수 × 보정 강화 배율 × 곡선값 */
export interface SpellBuffTerm {
  stat: StatKey
  /** 계산에 쓴 능력치 (양손 근력 반영) */
  value: number
  coefficient: number
  scalingRate: number
  graphId: number
  graph: number
  term: number
}

export interface SpellBuffResult {
  affinity: AffinityName
  level: number
  /** 화면에 보이는 주문 보정 (요구 능력치 미달이면 60) */
  value: number
  /** 요구 능력치를 무시한 값 (시트의 최적 촉매 표가 보여 주는 값) */
  uncapped: number
  /** 지력 줄만 더한 값 */
  intOnly: number
  /** 신앙 줄만 더한 값 */
  faithOnly: number
  terms: SpellBuffTerm[]
  /** 모자란 요구 능력치 */
  unmet: StatKey[]
  sorcery: boolean
  incantation: boolean
}

/** 촉매의 주문 보정. 촉매가 아니거나 변질·강화 데이터가 없으면 null */
export function calculateSpellBuff(
  w: WeaponItem,
  affinity: AffinityName,
  level: number,
  stats: CharacterStats,
  twoHanded = false,
): SpellBuffResult | null {
  if (!isCatalyst(w)) return null
  const raw = affinity === 'Standard' ? w : w.affinities?.[affinity]
  if (!raw) return null
  const rates = reinforcementRates(raw.reinforcement, level)
  if (!rates) return null
  const eff = effectiveStats(stats, w, twoHanded)
  const graphId = raw.correctionCalc.magic ?? 0
  const scalingStats = CORRECTION_ATTACK[raw.correctionAttack]?.correction.magic ?? []

  const terms: SpellBuffTerm[] = STAT_KEYS.filter((s) => scalingStats.includes(s)).map((s) => {
    const coefficient = raw.scaling[s] ?? 0
    const scalingRate = rates.scaling[s]
    const graph = correctionGraphValue(graphId, eff[s])
    return { stat: s, value: eff[s], coefficient, scalingRate, graphId, graph, term: coefficient * scalingRate * graph }
  })
  const sumOf = (list: SpellBuffTerm[]) => SPELL_BUFF_BASE + SPELL_BUFF_BASE * list.reduce((a, t) => a + t.term, 0)
  const uncapped = sumOf(terms)
  const unmet = STAT_KEYS.filter((s) => eff[s] < (w.requirements[s] ?? 0))
  const value = unmet.length ? SPELL_BUFF_BASE * (1 + SPELL_BUFF_UNMET) : uncapped
  return {
    affinity,
    level,
    value,
    uncapped,
    intOnly: sumOf(terms.filter((t) => t.stat === 'intelligence')),
    faithOnly: sumOf(terms.filter((t) => t.stat === 'faith')),
    terms,
    unmet,
    sorcery: castsSorcery(w),
    incantation: castsIncantation(w),
  }
}

export type SpellBuffSort = 'total' | 'intOnly' | 'faithOnly'

export interface CatalystRankOptions {
  sorcery: boolean
  incantation: boolean
  /** 요구 능력치를 채운 촉매만 */
  meetsOnly: boolean
  sort: SpellBuffSort
  twoHanded?: boolean
}

export interface CatalystRank {
  weapon: WeaponItem
  result: SpellBuffResult
  /** 정렬에 쓴 값 */
  score: number
}

/** 정렬 기준 값. 요구 능력치가 모자라면 60 */
export function spellBuffScore(r: SpellBuffResult, sort: SpellBuffSort): number {
  if (r.unmet.length) return r.value
  return sort === 'intOnly' ? r.intOnly : sort === 'faithOnly' ? r.faithOnly : r.value
}

/** 내 능력치로 주문 보정이 높은 촉매 순위 (표준 변질, 설정한 강화 단계) */
export function rankCatalysts(
  weapons: readonly WeaponItem[],
  stats: CharacterStats,
  upgrade: UpgradeSetting,
  options: CatalystRankOptions,
): CatalystRank[] {
  const out: CatalystRank[] = []
  for (const w of weapons) {
    if (!isCatalyst(w)) continue
    if (!((options.sorcery && castsSorcery(w)) || (options.incantation && castsIncantation(w)))) continue
    const result = calculateSpellBuff(w, 'Standard', levelFor(w, upgrade), stats, options.twoHanded)
    if (!result) continue
    if (options.meetsOnly && result.unmet.length) continue
    out.push({ weapon: w, result, score: spellBuffScore(result, options.sort) })
  }
  return out.sort((a, b) => b.score - a.score || b.result.uncapped - a.result.uncapped)
}
