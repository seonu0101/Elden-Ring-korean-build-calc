// 생명력·정신력·지구력으로 정해지는 최대 HP·FP·스태미나 (원본 사이트와 같은 계산).
// 값 = ⌊곡선(능력치) × 탈리스만·버프 배율⌋. 곡선은 게임 데이터의 능력치 곡선(CalcCorrectGraph)이다.
// 능력치 1~99의 값은 커뮤니티 표(Google 시트 "Vigor / Mind / Endurance")와 모두 같다.
import { statGraphValue } from './defense'
import { EQUIP_LOAD_GRAPH } from './equipLoad'

/** 능력치 곡선 번호 */
export const VITAL_GRAPH = {
  hp: 100, // HP Scaling - Vigor
  fp: 101, // FP Scaling - Mind
  stamina: 104, // Stamina - Endurance
} as const

export type VitalKey = keyof typeof VITAL_GRAPH

export function vitalValue(key: VitalKey, stat: number, multiplier = 1): number {
  return Math.floor(statGraphValue(VITAL_GRAPH[key], Math.floor(stat)) * multiplier + 1e-9)
}

export interface VitalRow {
  stat: number
  hp: number
  fp: number
  stamina: number
  /** 최대 장비 중량 (지구력, 버림 없음) */
  equipLoad: number
  /** 바로 앞 능력치보다 늘어난 양 */
  gain: { hp: number; fp: number; stamina: number; equipLoad: number }
}

/** 능력치 1~99 표 */
export function vitalTable(max = 99): VitalRow[] {
  const rows: VitalRow[] = []
  for (let stat = 1; stat <= max; stat++) {
    const row = {
      stat,
      hp: vitalValue('hp', stat),
      fp: vitalValue('fp', stat),
      stamina: vitalValue('stamina', stat),
      equipLoad: statGraphValue(EQUIP_LOAD_GRAPH, stat),
    }
    const prev = rows[rows.length - 1]
    rows.push({
      ...row,
      gain: {
        hp: prev ? row.hp - prev.hp : 0,
        fp: prev ? row.fp - prev.fp : 0,
        stamina: prev ? row.stamina - prev.stamina : 0,
        equipLoad: prev ? row.equipLoad - prev.equipLoad : 0,
      },
    })
  }
  return rows
}
