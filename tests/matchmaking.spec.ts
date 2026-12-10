import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import {
  matchmakingRanges,
  rangeText,
  sheetRound,
  somberToRegular,
  WEAPON_UPPER_RANGE,
  weaponLowerRange,
} from '@/data/matchmaking'
import MatchmakingPanel from '@/features/stats/MatchmakingPanel.vue'
import FormulaReference from '@/features/formulas/FormulaReference.vue'
import { useStatsStore } from '@/stores/stats'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

/**
 * 커뮤니티 시트 MatchmakingCalcData 탭의 수식을 그대로 옮긴 것 (B6:E13, B19:C27).
 * 앱 코드와 따로 써서, 두 쪽이 같은 값을 내는지 본다.
 */
function sheet(level: number) {
  const B2 = Math.min(Math.max(Math.trunc(level), 1), 713)
  const B6 = Math.max(B2 >= 306 ? 306 : B2 * 0.9 - 10, 1)
  const C6 = B2 >= 306 ? 713 : Math.min(B2 * 1.1 + 10, 305)
  const D6 = B2 >= 306 ? 306 : Math.max((B2 - 10) / 1.1, 1)
  const E6 = B2 >= 306 ? 713 : Math.min((B2 + 10) / 0.9, 305)
  const B8 = Math.max(B2 >= 306 ? 306 : B2 * 0.9 - 15, 1)
  const C8 = B2 >= 306 ? 713 : Math.min(B2 * 1.1 + 15, 305)
  const D8 = B2 >= 306 ? 306 : Math.max((B2 - 15) / 1.1, 1)
  const E8 = B2 >= 306 ? 713 : Math.min((B2 + 15) / 0.9, 305)
  const B10 = Math.max(B2 >= 301 ? 301 : B2 * 0.9, 1)
  const C10 = B2 >= 301 ? 713 : Math.min(B2 * 1.1 + 20, 300)
  const D10 = B2 >= 301 ? 301 : Math.max((B2 - 20) / 1.1, 1)
  const E10 = B2 >= 301 ? 713 : Math.min(B2 / 0.9, 300)
  const R = sheetRound
  return {
    summon: `${R(B6)} - ${R(C6 - 0.01)}`,
    summonedBy: `${R(D6 + 0.05)} - ${R(E6)}`,
    cipher: `${R(B8)} - ${R(C8)}`,
    cipherBy: `${R(D8)} - ${R(E8)}`,
    invading: `${R(B10)} - ${R(C10 - 0.01)}`,
    invadedBy: `${R(D10 + 0.05)} - ${R(E10)}`,
    colosseum: `${R(Math.min(B6, D6))} - ${R(Math.max(C6, E6))}`,
  }
}

describe('매칭 범위 (커뮤니티 시트 Matchmaking Calc)', () => {
  it('시트 기본 화면 값과 같다: 레벨 9 · +1', () => {
    const r = matchmakingRanges(9, 1)
    expect(rangeText(r.summon.summoning)).toBe('1 - 20')
    expect(rangeText(r.summon.summonedBy)).toBe('1 - 21')
    expect(rangeText(r.cipherRing.summoning)).toBe('1 - 25')
    expect(rangeText(r.cipherRing.summonedBy)).toBe('1 - 27')
    expect(rangeText(r.invasion.invading)).toBe('8 - 30')
    expect(rangeText(r.invasion.invadedBy)).toBe('1 - 10')
    expect(rangeText(r.colosseum)).toBe('1 - 21')
    expect(rangeText(r.weapon)).toBe('0 - 4')
    expect(rangeText(r.somber)).toBe('0 - 1')
  })

  it('레벨 1~713 모두 시트 수식과 같다', () => {
    for (let level = 1; level <= 713; level++) {
      const r = matchmakingRanges(level, 25)
      const s = sheet(level)
      expect(rangeText(r.summon.summoning), `${level}`).toBe(s.summon)
      expect(rangeText(r.summon.summonedBy), `${level}`).toBe(s.summonedBy)
      expect(rangeText(r.cipherRing.summoning), `${level}`).toBe(s.cipher)
      expect(rangeText(r.cipherRing.summonedBy), `${level}`).toBe(s.cipherBy)
      expect(rangeText(r.invasion.invading), `${level}`).toBe(s.invading)
      expect(rangeText(r.invasion.invadedBy), `${level}`).toBe(s.invadedBy)
      expect(rangeText(r.colosseum), `${level}`).toBe(s.colosseum)
    }
  })

  it('몇 가지 레벨의 값', () => {
    const r150 = matchmakingRanges(150, 25)
    expect(rangeText(r150.summon.summoning)).toBe('125 - 175')
    expect(rangeText(r150.summon.summonedBy)).toBe('127 - 178')
    expect(rangeText(r150.invasion.invading)).toBe('135 - 185')
    expect(rangeText(r150.invasion.invadedBy)).toBe('118 - 167')
    expect(rangeText(r150.colosseum)).toBe('125 - 178')
    // 높은 레벨은 고정 구간
    expect(rangeText(matchmakingRanges(306, 25).summon.summoning)).toBe('306 - 713')
    expect(rangeText(matchmakingRanges(305, 25).summon.summoning)).toBe('265 - 305')
    expect(rangeText(matchmakingRanges(301, 25).invasion.invading)).toBe('301 - 713')
    expect(rangeText(matchmakingRanges(300, 25).invasion.invading)).toBe('270 - 300')
    // 범위 밖 입력은 1~713으로
    expect(matchmakingRanges(0, 0).level).toBe(1)
    expect(matchmakingRanges(9999, 99).level).toBe(713)
    expect(matchmakingRanges(9999, 99).upgrade).toBe(25)
  })

  it('무기 강화 범위 표가 시트 G:K 열과 같다', () => {
    // 시트 MatchmakingCalcData G2:K27 (단계, 하한, 상한, 특수 하한, 특수 상한)
    const SHEET = [
      [0, 0, 3, 0, 1], [1, 0, 4, 0, 1], [2, 0, 5, 0, 2], [3, 0, 6, 0, 2], [4, 1, 7, 1, 3], [5, 2, 8, 1, 3],
      [6, 3, 10, 2, 4], [7, 4, 11, 2, 4], [8, 5, 12, 2, 5], [9, 6, 13, 3, 5], [10, 6, 14, 3, 5], [11, 7, 15, 3, 6],
      [12, 8, 17, 4, 7], [13, 9, 18, 4, 7], [14, 10, 19, 4, 7], [15, 11, 20, 5, 8], [16, 12, 21, 5, 8],
      [17, 12, 22, 5, 9], [18, 13, 24, 6, 9], [19, 14, 25, 6, 10], [20, 15, 25, 6, 10], [21, 16, 25, 7, 10],
      [22, 17, 25, 7, 10], [23, 18, 25, 8, 10], [24, 18, 25, 8, 10], [25, 19, 25, 8, 10],
    ]
    expect(WEAPON_UPPER_RANGE).toHaveLength(26)
    for (const [u, lower, upper, somberLower, somberUpper] of SHEET) {
      expect(weaponLowerRange(u!), `+${u}`).toBe(lower)
      const r = matchmakingRanges(1, u!)
      expect(r.weapon, `+${u}`).toEqual({ min: lower, max: upper })
      expect(r.somber, `+${u}`).toEqual({ min: somberLower, max: somberUpper })
    }
  })

  it('특수 강화 → 일반 강화 환산은 ⌊× 2.5⌋ (시트 Cheat Sheet)', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(somberToRegular)).toEqual([0, 2, 5, 7, 10, 12, 15, 17, 20, 22, 25])
  })
})

describe('매칭 범위 화면', () => {
  it('스탯 화면 레벨·강화를 기본값으로 쓰고, 직접 바꿀 수 있다', async () => {
    const stats = useStatsStore()
    stats.setRegular(10)
    const w = mount(MatchmakingPanel)
    const level = stats.runeLevel
    expect((w.get('[data-testid="matchmaking-level"]').element as HTMLInputElement).value).toBe(String(level))
    const expected = matchmakingRanges(level, Math.max(stats.upgradeRegular, somberToRegular(stats.upgradeSomber)))
    expect(w.get('[data-testid="matchmaking-summon"]').text()).toContain(rangeText(expected.summon.summoning))

    await w.get('[data-testid="matchmaking-level"]').setValue('150')
    await w.get('[data-testid="matchmaking-upgrade"]').setValue('25')
    expect(w.get('[data-testid="matchmaking-summon"]').text()).toContain('125 - 175')
    expect(w.get('[data-testid="matchmaking-invasion"]').text()).toContain('118 - 167')
    expect(w.get('[data-testid="matchmaking-weapon"]').text()).toContain('+19 - 25')
    expect(w.get('[data-testid="matchmaking-weapon"]').text()).toContain('+8 - 10')

    await w.get('[data-testid="matchmaking-mine"]').trigger('click')
    expect((w.get('[data-testid="matchmaking-level"]').element as HTMLInputElement).value).toBe(String(level))
    expect(w.find('[data-testid="matchmaking-mine"]').exists()).toBe(false)
  })

  it('계산식 탭에 매칭 범위 규칙과 예시가 있다', () => {
    const w = mount(FormulaReference)
    const section = w.get('[data-testid="fr-matchmaking"]')
    expect(section.text()).toContain('L × 0.9 − 10')
    expect(section.get('[data-testid="fr-matchmaking-example"]').text()).toContain('125 - 175')
    expect(section.findAll('[data-testid="fr-matchmaking-table"] tbody tr')).toHaveLength(26)
  })
})
