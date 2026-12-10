import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { calculateAttack } from '@/data/attackPower'
import { calculateDamage, DAMAGE_CALC_STORAGE_KEY } from '@/data/damage'
import type { PhysicalAttackType } from '@/data/damage'
import { ITEMS_BY_ID, WEAPONS } from '@/data/items'
import { AFFINITY_LABELS } from '@/data/labels'
import { AFFINITY_RANK_STORAGE_KEY, attackByType, AVERAGE_PVE_NEGATION, rankAffinities } from '@/data/optimalAffinity'
import { levelFor } from '@/data/upgrade'
import AffinityRankPanel from '@/features/stats/AffinityRankPanel.vue'
import FormulaReference from '@/features/formulas/FormulaReference.vue'
import { availableAffinities, weaponStats } from '@/features/weaponTable/weaponTable'
import { DAMAGE_TYPES, NEGATION_TYPES } from '@/types'
import type { DamageType, NegationType, WeaponItem } from '@/types'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

const UCHIGATANA = ITEMS_BY_ID.get('uchigatana') as WeaponItem
const LONGSWORD = ITEMS_BY_ID.get('longsword') as WeaponItem
const STATS = { strength: 20, dexterity: 20, intelligence: 10, faith: 10, arcane: 10 }
const UPGRADE = { regular: 25, somber: 10 }
const ZERO_NEG = Object.fromEntries(NEGATION_TYPES.map((t) => [t, 0])) as Record<NegationType, number>
const defenseAll = (v: number) => Object.fromEntries(DAMAGE_TYPES.map((d) => [d, v])) as Record<DamageType, number>

/**
 * 커뮤니티 시트 OptimalAffinityCalcData 탭의 피해 수식(CI~CP열)을 그대로 옮긴 것.
 * A = 공격력, M = 모션 값 (×0.01), D = 방어력, cut = 1 − 경감률 × 0.01
 */
function sheetDamage(A: number, M: number, D: number, cut: number, mult = 1) {
  const a = A * M
  let v: number
  if (D > a * 8) v = 0.1 * a
  else if (D > a) v = ((19.2 / 49) * (a / D - 0.125) ** 2 + 0.1) * a
  else if (D > a * 0.4) v = ((-0.4 / 3) * (a / D - 2.5) ** 2 + 0.7) * a
  else if (D > a * 0.125) v = ((-0.8 / 121) * (a / D - 8) ** 2 + 0.9) * a
  else v = a * 0.9
  return cut * v * mult
}

describe('최적 변질 계산 (커뮤니티 시트 Optimal Affinity Calc)', () => {
  it('시트 기본 화면 값과 같다: 맨손 공격력 23.4578, 타격, 방어력 79 → 피해 2.6175', () => {
    const r = calculateDamage({
      attack: { physical: 23.45785443, magic: 0, fire: 0, lightning: 0, holy: 0 },
      motionValue: 100,
      defense: defenseAll(79),
      negation: ZERO_NEG,
      physicalType: 'Strike',
    })
    expect(r.parts[0]!.damage).toBeCloseTo(2.617505281, 8)
  })

  it('변질마다 앱의 피해가 시트 수식과 같다 (여러 무기·방어력·경감률·모션 값)', () => {
    const weapons = [UCHIGATANA, LONGSWORD, ...WEAPONS.filter((w) => w.affinities).slice(0, 20)]
    const cases: { defense: number; negation: number; motion: number; type: PhysicalAttackType }[] = [
      { defense: 79, negation: 0, motion: 100, type: 'Standard' },
      { defense: 120, negation: 20, motion: 130, type: 'Slash' },
      { defense: 400, negation: -10, motion: 80, type: 'Strike' },
      { defense: 20, negation: 35, motion: 250, type: 'Pierce' },
    ]
    for (const w of weapons) {
      for (const c of cases) {
        const negation = Object.fromEntries(NEGATION_TYPES.map((t) => [t, c.negation])) as Record<NegationType, number>
        const rows = rankAffinities({
          weapon: w,
          upgrade: UPGRADE,
          stats: STATS,
          twoHanded: false,
          motionValue: c.motion,
          defense: defenseAll(c.defense),
          negation,
          physicalType: c.type,
        })
        for (const row of rows) {
          const ap = attackByType(row.attack)
          const expected = DAMAGE_TYPES.reduce(
            (sum, d) => sum + (ap[d] ? sheetDamage(ap[d], c.motion * 0.01, c.defense, 1 - c.negation * 0.01) : 0),
            0,
          )
          expect(row.exactDamage, `${w.name} ${row.affinity}`).toBeCloseTo(expected, 6)
          expect(row.damage.total).toBe(Math.floor(row.exactDamage))
        }
      }
    }
  })

  it('변질 목록·공격력은 무기 표·스탯 카드와 같은 계산이고, 피해 큰 순이다', () => {
    const rows = rankAffinities({
      weapon: UCHIGATANA,
      upgrade: UPGRADE,
      stats: STATS,
      twoHanded: false,
      motionValue: 100,
      defense: defenseAll(120),
      negation: ZERO_NEG,
      physicalType: 'Slash',
    })
    expect(rows.map((r) => r.affinity).sort()).toEqual([...availableAffinities(UCHIGATANA)].sort())
    expect(rows).toHaveLength(13)
    for (const r of rows) {
      const direct = calculateAttack(UCHIGATANA, r.affinity, levelFor(weaponStats(UCHIGATANA, r.affinity)!, UPGRADE), STATS)!
      expect(r.attack.total).toBe(direct.total)
    }
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.exactDamage).toBeGreaterThanOrEqual(rows[i]!.exactDamage)

    const byAttack = rankAffinities({
      weapon: UCHIGATANA,
      upgrade: UPGRADE,
      stats: STATS,
      twoHanded: false,
      motionValue: 100,
      defense: defenseAll(120),
      negation: ZERO_NEG,
      physicalType: 'Slash',
      sort: 'attack',
    })
    for (let i = 1; i < byAttack.length; i++) expect(byAttack[i - 1]!.attack.total).toBeGreaterThanOrEqual(byAttack[i]!.attack.total)
  })

  it('방어력이 높으면 공격력이 더 높은 변질보다 한 속성 변질이 앞설 수 있다 (순위가 공격력 순과 다르다)', () => {
    // 근력·기량 위주 능력치에 지력을 조금 줘서, 마력 변질의 공격력은 높지만 속성이 나뉘게 한다
    let differs = false
    for (const w of WEAPONS.filter((x) => x.affinities)) {
      const common = { weapon: w, upgrade: UPGRADE, stats: { ...STATS, intelligence: 40 }, twoHanded: false, motionValue: 100, defense: defenseAll(300), negation: ZERO_NEG, physicalType: 'Standard' as const }
      const a = rankAffinities(common)[0]!.affinity
      const b = rankAffinities({ ...common, sort: 'attack' })[0]!.affinity
      if (a !== b) {
        differs = true
        break
      }
    }
    expect(differs).toBe(true)
  })

  it('변질할 수 없는 무기는 표준 하나', () => {
    const unique = WEAPONS.find((w) => !w.affinities)!
    const rows = rankAffinities({
      weapon: unique,
      upgrade: UPGRADE,
      stats: STATS,
      twoHanded: false,
      motionValue: 100,
      defense: defenseAll(100),
      negation: ZERO_NEG,
      physicalType: 'Standard',
    })
    expect(rows.map((r) => r.affinity)).toEqual(['Standard'])
  })
})

describe('최적 변질 화면', () => {
  const options = [{ key: 'RH1', label: '오른손 무기 1', weapon: UCHIGATANA }]

  it('변질 순위 표를 보여 주고 1위를 알려 준다', () => {
    const w = mount(AffinityRankPanel, { props: { options } })
    const rows = w.findAll('[data-testid="affinity-table"] tbody tr')
    expect(rows).toHaveLength(13)
    const best = w.get('[data-testid="affinity-best"]').text()
    expect(Object.values(AFFINITY_LABELS).some((l) => best.includes(l))).toBe(true)
  })

  it('평균 PvE 버튼은 시트의 평균 방어력·경감률을 넣는다', async () => {
    const w = mount(AffinityRankPanel, { props: { options } })
    await w.get('[data-testid="affinity-pve"]').trigger('click')
    expect((w.get('[data-testid="affinity-defense-physical"]').element as HTMLInputElement).value).toBe('109.542')
    expect((w.get('[data-testid="affinity-negation-strike"]').element as HTMLInputElement).value).toBe(
      String(AVERAGE_PVE_NEGATION.strike),
    )
    const saved = JSON.parse(localStorage.getItem(AFFINITY_RANK_STORAGE_KEY) ?? '{}')
    expect(saved.defense.holy).toBe(109.542)
  })

  it('"실제 데미지 값"은 장비 화면 실제 데미지에 넣은 값을 가져온다', async () => {
    localStorage.setItem(
      DAMAGE_CALC_STORAGE_KEY,
      JSON.stringify({ motionValue: 150, physicalType: 'Pierce', defense: { physical: 140 }, negation: { pierce: 12.5 } }),
    )
    const w = mount(AffinityRankPanel, { props: { options } })
    await w.get('[data-testid="affinity-from-damage"]').trigger('click')
    expect((w.get('[data-testid="affinity-motion"]').element as HTMLInputElement).value).toBe('150')
    expect((w.get('[data-testid="affinity-defense-physical"]').element as HTMLInputElement).value).toBe('140')
    expect((w.get('[data-testid="affinity-negation-pierce"]').element as HTMLInputElement).value).toBe('12.5')
    expect((w.get('[data-testid="affinity-physical-type"]').element as HTMLSelectElement).value).toBe('Pierce')
  })

  it('무기가 없으면 안내 문구', () => {
    const w = mount(AffinityRankPanel, { props: { options: [] } })
    expect(w.text()).toContain('무기를 장착하거나')
  })

  it('계산식 탭에 최적 변질 규칙과 예시가 있다', () => {
    const w = mount(FormulaReference)
    const section = w.get('[data-testid="fr-affinity"]')
    expect(section.text()).toContain('109.542')
    expect(section.get('[data-testid="fr-affinity-example"]').text()).toContain('1.')
  })
})

describe('최적 변질 화면 무기 선택', () => {
  it('처음에는 첫 무기가 골라져 있고, 바꾸면 그 무기로 계산한다', async () => {
    const options = [
      { key: 'RH1', label: '오른손 무기 1', weapon: ITEMS_BY_ID.get('uchigatana') as WeaponItem },
      { key: 'picked', label: '직접 고름', weapon: ITEMS_BY_ID.get('longsword') as WeaponItem },
    ]
    const w = mount(AffinityRankPanel, { props: { options } })
    const select = w.get('[data-testid="affinity-weapon"]')
    expect((select.element as HTMLSelectElement).value).toBe('RH1')
    await select.setValue('picked')
    expect((select.element as HTMLSelectElement).value).toBe('picked')
    await w.setProps({ options: options.slice(0, 1) })
    expect((select.element as HTMLSelectElement).value).toBe('RH1')
  })
})
