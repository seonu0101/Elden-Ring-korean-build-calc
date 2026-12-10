// 최적 변질: 무기 하나를 변질마다 계산해서 실제 데미지(또는 공격력) 순으로 줄 세운다.
//
//   변질마다: 공격력 = calculateAttack(무기, 변질, 강화 단계, 능력치, 양손)
//             피해   = calculateDamage(공격력, 모션 값, 상대 방어력·경감률, 물리 공격 종류)
//   강화 단계는 스탯 화면 설정(일반/특수)을 그 변질의 최대 강화까지 쓴다.
//   요구 능력치가 모자라면 그 속성 공격력이 40% 줄어든 값으로 계산한다.
//   순위: 피해 (같으면 공격력) 또는 공격력 (같으면 피해), 큰 것부터.
import { calculateAttack } from '@/data/attackPower'
import type { AttackResult } from '@/data/attackPower'
import { calculateDamage } from '@/data/damage'
import type { DamageInput, DamageResult } from '@/data/damage'
import { levelFor } from '@/data/upgrade'
import type { UpgradeSetting } from '@/data/upgrade'
import { AFFINITIES, DAMAGE_TYPES } from '@/types'
import type { AffinityName, CharacterStats, DamageType, NegationType, WeaponItem } from '@/types'

/** 스탯 화면 최적 변질 입력값 저장 키 */
export const AFFINITY_RANK_STORAGE_KEY = 'er-planner/affinity-rank/v1'

export type AffinitySort = 'damage' | 'attack'

export interface AffinityRankInput extends Omit<DamageInput, 'attack'> {
  weapon: WeaponItem
  upgrade: UpgradeSetting
  stats: CharacterStats
  twoHanded: boolean
  sort?: AffinitySort
}

export interface AffinityRankRow {
  affinity: AffinityName
  attack: AttackResult
  damage: DamageResult
  /** 소수점을 버리기 전 피해 합 (순위용) */
  exactDamage: number
}

/** 공격력 계산 결과의 속성별 공격력 (기본값 + 보정값) */
export function attackByType(attack: AttackResult): Record<DamageType, number> {
  return Object.fromEntries(
    DAMAGE_TYPES.map((d) => [d, attack.damage[d].base + attack.damage[d].scaling]),
  ) as Record<DamageType, number>
}

export function rankAffinities(input: AffinityRankInput): AffinityRankRow[] {
  const { weapon, upgrade, stats, twoHanded, sort = 'damage', ...damageInput } = input
  const rows: AffinityRankRow[] = []
  for (const affinity of AFFINITIES) {
    const raw = affinity === 'Standard' ? weapon : weapon.affinities?.[affinity]
    if (!raw) continue
    const attack = calculateAttack(weapon, affinity, levelFor(raw, upgrade), stats, twoHanded)
    if (!attack) continue
    const damage = calculateDamage({ ...damageInput, attack: attackByType(attack) })
    rows.push({ affinity, attack, damage, exactDamage: damage.parts.reduce((s, p) => s + p.damage, 0) })
  }
  const byDamage = (a: AffinityRankRow, b: AffinityRankRow) => b.exactDamage - a.exactDamage
  const byAttack = (a: AffinityRankRow, b: AffinityRankRow) => b.attack.total - a.attack.total
  return rows.sort((a, b) => (sort === 'damage' ? byDamage(a, b) || byAttack(a, b) : byAttack(a, b) || byDamage(a, b)))
}

/** 평균 PvE 상대 (커뮤니티 시트의 "Avg PvE Def/Neg"): 방어력은 모두 109.542 */
export const AVERAGE_PVE_DEFENSE = 109.542
export const AVERAGE_PVE_NEGATION: Readonly<Record<NegationType, number>> = {
  physical: 1.697,
  strike: -1.932,
  slash: 1.253,
  pierce: 3.613,
  magic: 3.936,
  fire: -1.192,
  lightning: 0.501,
  holy: 3.912,
}
