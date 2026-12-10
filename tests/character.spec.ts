import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import EquipmentSummary from '@/components/EquipmentSummary.vue'
import { characterResistances, effectiveHp, enduranceForRoll, itemDiscovery, totalPoise } from '@/data/character'
import { calculateDamage, effectiveHpFor, hitsToKill, wetMultipliers } from '@/data/damage'
import { statGraphValue } from '@/data/defense'
import { useStatsStore } from '@/stores/stats'

/** 커뮤니티 Build Planner 시트(v1.20.2) 기본값: 방랑기사 레벨 9 */
const VAGABOND = { vigor: 15, mind: 10, endurance: 11, strength: 14, dexterity: 13, intelligence: 9, faith: 9, arcane: 7 }

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('상태이상 내성·발견력', () => {
  it('시트 기본값과 같다: 면역·강건·이성 92, 항사 99, 발견력 107', () => {
    const r = characterResistances(VAGABOND, [])
    expect([r.immunity.total, r.robustness.total, r.focus.total, r.vitality.total]).toEqual([92, 92, 92, 99])
    expect(Math.floor(itemDiscovery(VAGABOND.arcane) + 1e-9)).toBe(107)
  })

  it('방어구와 탈리스만·버프 효과를 더한다', () => {
    const armor = [{ resistances: { immunity: 20, robustness: 10, focus: 0, vitality: 5 } }]
    const r = characterResistances(VAGABOND, armor, { immunity: 90 })
    expect(r.immunity).toEqual({ base: 92, armor: 20, effects: 90, total: 202 })
    expect(r.vitality.total).toBe(104)
    expect(itemDiscovery(VAGABOND.arcane, 75)).toBeCloseTo(182)
  })
})

describe('구르기 필요 지구력·강인도·유효 HP', () => {
  it('무게가 최대 장비 중량 × 0.7 / 0.3 보다 가벼워지는 가장 작은 지구력', () => {
    const medium = enduranceForRoll(40, 'medium')!
    expect(40).toBeLessThan(statGraphValue(220, medium) * 0.7)
    expect(40).not.toBeLessThan(statGraphValue(220, medium - 1) * 0.7)
    expect(enduranceForRoll(0, 'light')).toBe(1)
    expect(enduranceForRoll(500, 'light')).toBeNull()
    // 배율이 크면 필요 지구력이 줄어든다
    expect(enduranceForRoll(40, 'medium', 1.19)!).toBeLessThan(medium)
  })

  it('강인도에 황소 탈리스만 배율, 유효 HP', () => {
    expect(Math.floor(totalPoise(60, 1.33333333) + 1e-9)).toBe(79)
    expect(effectiveHp(1000, 20)).toBe(1250)
  })
})

describe('실제 데미지: 젖음·몇 대·유효 HP', () => {
  const base = {
    attack: { physical: 0, magic: 0, fire: 300, lightning: 300, holy: 0 },
    motionValue: 100,
    defense: { physical: 100, magic: 100, fire: 100, lightning: 100, holy: 100 },
    negation: { physical: 0, strike: 0, slash: 0, pierce: 0, magic: 0, fire: 0, lightning: 0, holy: 0 },
    physicalType: 'Standard' as const,
  }

  it('젖음 한 단계마다 화염 ×0.9, 벼락 ×1.1', () => {
    const dry = calculateDamage(base)
    const wet = calculateDamage({ ...base, takenMultiplier: wetMultipliers(2) })
    const fire = (r: typeof dry) => r.parts.find((p) => p.type === 'fire')!.damage
    const ltng = (r: typeof dry) => r.parts.find((p) => p.type === 'lightning')!.damage
    expect(fire(wet)).toBeCloseTo(fire(dry) * 0.81)
    expect(ltng(wet)).toBeCloseTo(ltng(dry) * 1.21)
    expect(wetMultipliers(5)).toEqual(wetMultipliers(2))
  })

  it('몇 대 = ⌈HP ÷ 피해⌉, 유효 HP = HP × 공격 ÷ 피해', () => {
    expect(hitsToKill(1000, 300)).toBe(4)
    expect(hitsToKill(1000, 0)).toBeNull()
    expect(effectiveHpFor(1000, { total: 500, attackTotal: 1000 })).toBe(2000)
  })
})

describe('장비 화면 요약', () => {
  it('HP·FP·스태미나·발견력, 내성 표, 필요 지구력이 보인다', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const stats = useStatsStore()
    for (const [k, v] of Object.entries(VAGABOND)) stats.setAttribute(k as keyof typeof VAGABOND, v)
    const wrapper = mount(EquipmentSummary, { global: { plugins: [pinia] } })
    expect(wrapper.find('[data-testid="vitals"]').exists()).toBe(true)
    expect(Number(wrapper.find('[data-testid="vital-hp"]').text())).toBeGreaterThanOrEqual(522)
    expect(wrapper.findAll('[data-testid="resistance-table"] tbody tr')).toHaveLength(4)
    expect(wrapper.find('[data-testid="roll-endurance"]').text()).toContain('보통 구르기')
    wrapper.unmount()
  })
})
