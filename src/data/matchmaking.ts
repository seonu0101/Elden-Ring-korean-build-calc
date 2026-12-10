// 멀티플레이 매칭 범위: 레벨과 무기 최대 강화 단계로 만날 수 있는 상대를 구한다.
//
//   레벨 L (1~713, 소수점 버림)
//   소환 사인 (빛바랜 자·결투자의 손가락)
//     내가 소환할 수 있는 레벨  L × 0.9 − 10 ~ L × 1.1 + 10
//     나를 소환할 수 있는 레벨  (L − 10) ÷ 1.1 ~ (L + 10) ÷ 0.9
//   암호 반지: 위 식에서 10 대신 15 (검증되지 않은 값)
//     ⇒ 아래쪽은 최소 1, 위쪽은 최대 305. L ≥ 306이면 306 ~ 713
//   침입 (피 묻은 손가락·배반자의 손가락)
//     내가 침입할 수 있는 레벨  L × 0.9 ~ L × 1.1 + 20
//     나에게 침입할 수 있는 레벨 (L − 20) ÷ 1.1 ~ L ÷ 0.9
//     ⇒ 아래쪽은 최소 1, 위쪽은 최대 300. L ≥ 301이면 301 ~ 713
//   콜로세움: 소환 두 범위를 합친 것 (아래쪽은 작은 쪽, 위쪽은 큰 쪽)
//   화면 값은 반올림한다. 소환·침입의 위쪽은 −0.01, "나를 ~" 아래쪽은 +0.05를 하고 반올림한다.
//
//   무기 강화 범위: 일반 강화 단계(특수 무기는 ⌊특수 단계 × 2.5⌋)마다 표의 상한을 쓴다.
//     하한 = 상한이 이 단계인 첫 단계 (없으면 상한이 이 단계 + 1인 첫 단계, 그것도 없으면 0)
//     특수 하한 = ⌈하한 × 0.4⌉, 특수 상한 = ⌊(상한 + 0.5) × 0.4⌋

export const MIN_MATCH_LEVEL = 1
export const MAX_MATCH_LEVEL = 713
export const MAX_MATCH_UPGRADE = 25

/** 일반 강화 단계 0~25마다 만날 수 있는 상대 무기의 최대 강화 단계 */
export const WEAPON_UPPER_RANGE: readonly number[] = [
  3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20, 21, 22, 24, 25, 25, 25, 25, 25, 25, 25,
]

export interface LevelRange {
  min: number
  max: number
}

export interface MatchmakingResult {
  level: number
  upgrade: number
  /** 소환 사인: 내가 소환할 수 있는 / 나를 소환할 수 있는 레벨 */
  summon: { summoning: LevelRange; summonedBy: LevelRange }
  /** 암호 반지 */
  cipherRing: { summoning: LevelRange; summonedBy: LevelRange }
  /** 침입: 내가 침입할 수 있는 / 나에게 침입할 수 있는 레벨 */
  invasion: { invading: LevelRange; invadedBy: LevelRange }
  colosseum: LevelRange
  /** 상대 무기 강화 범위 (일반 / 특수) */
  weapon: LevelRange
  somber: LevelRange
}

/** 스프레드시트 ROUND와 같은 반올림 (0.5는 위로, 부동소수점 오차는 15자리에서 정리) */
export function sheetRound(x: number): number {
  const v = Number(x.toPrecision(15))
  return Math.sign(v) * Math.round(Math.abs(v))
}

/** 특수 강화 단계를 매칭에 쓰는 일반 강화 단계로 (⌊단계 × 2.5⌋) */
export function somberToRegular(level: number): number {
  return Math.trunc(level * 2.5)
}

function clampLevel(level: number): number {
  return Math.min(Math.max(Math.trunc(level) || 0, MIN_MATCH_LEVEL), MAX_MATCH_LEVEL)
}

function clampUpgrade(upgrade: number): number {
  return Math.min(Math.max(Math.trunc(upgrade) || 0, 0), MAX_MATCH_UPGRADE)
}

/** 소환(사인·암호 반지): 반올림 전 값 */
function summonRaw(L: number, offset: number) {
  if (L >= 306) return { lower: 306, upper: 713, byLower: 306, byUpper: 713 }
  return {
    lower: Math.max(L * 0.9 - offset, 1),
    upper: Math.min(L * 1.1 + offset, 305),
    byLower: Math.max((L - offset) / 1.1, 1),
    byUpper: Math.min((L + offset) / 0.9, 305),
  }
}

function invasionRaw(L: number) {
  if (L >= 301) return { lower: 301, upper: 713, byLower: 301, byUpper: 713 }
  return {
    lower: Math.max(L * 0.9, 1),
    upper: Math.min(L * 1.1 + 20, 300),
    byLower: Math.max((L - 20) / 1.1, 1),
    byUpper: Math.min(L / 0.9, 300),
  }
}

/** 무기 강화 하한: 상한이 이 단계인 첫 단계, 없으면 상한이 이 단계 + 1인 첫 단계, 없으면 0 */
export function weaponLowerRange(upgrade: number): number {
  const at = WEAPON_UPPER_RANGE.indexOf(upgrade)
  if (at >= 0) return at
  const next = WEAPON_UPPER_RANGE.indexOf(upgrade + 1)
  return next >= 0 ? next : 0
}

export function matchmakingRanges(level: number, upgrade: number): MatchmakingResult {
  const L = clampLevel(level)
  const U = clampUpgrade(upgrade)
  const s = summonRaw(L, 10)
  const c = summonRaw(L, 15)
  const inv = invasionRaw(L)
  const lower = weaponLowerRange(U)
  const upper = WEAPON_UPPER_RANGE[U]!
  return {
    level: L,
    upgrade: U,
    summon: {
      summoning: { min: sheetRound(s.lower), max: sheetRound(s.upper - 0.01) },
      summonedBy: { min: sheetRound(s.byLower + 0.05), max: sheetRound(s.byUpper) },
    },
    cipherRing: {
      summoning: { min: sheetRound(c.lower), max: sheetRound(c.upper) },
      summonedBy: { min: sheetRound(c.byLower), max: sheetRound(c.byUpper) },
    },
    invasion: {
      invading: { min: sheetRound(inv.lower), max: sheetRound(inv.upper - 0.01) },
      invadedBy: { min: sheetRound(inv.byLower + 0.05), max: sheetRound(inv.byUpper) },
    },
    colosseum: { min: sheetRound(Math.min(s.lower, s.byLower)), max: sheetRound(Math.max(s.upper, s.byUpper)) },
    weapon: { min: lower, max: upper },
    somber: { min: Math.ceil(lower * 0.4), max: Math.trunc((upper + 0.5) * 0.4) },
  }
}

export function rangeText(r: LevelRange): string {
  return `${r.min} - ${r.max}`
}
