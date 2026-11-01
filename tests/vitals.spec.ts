import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FormulaReference from '@/features/formulas/FormulaReference.vue'
import { vitalTable, vitalValue } from '@/data/vitals'

describe('최대 HP·FP·스태미나', () => {
  it('커뮤니티 표(Vigor / Mind / Endurance 시트)와 같다', () => {
    // 시트의 일부 값: [능력치, HP, FP, 스태미나]
    const expected: [number, number, number, number][] = [
      [1, 300, 50, 80],
      [10, 414, 78, 96],
      [25, 800, 147, 121],
      [40, 1450, 235, 142],
      [60, 1900, 350, 158],
      [99, 2100, 450, 170],
    ]
    for (const [stat, hp, fp, stamina] of expected) {
      expect(vitalValue('hp', stat), `생명력 ${stat}`).toBe(hp)
      expect(vitalValue('fp', stat), `정신력 ${stat}`).toBe(fp)
      expect(vitalValue('stamina', stat), `지구력 ${stat}`).toBe(stamina)
    }
  })

  it('배율은 곡선 값에 곱한 뒤 버린다', () => {
    expect(vitalValue('hp', 40, 1.06)).toBe(Math.floor(1450 * 1.06))
  })

  it('1~99 표와 늘어난 양', () => {
    const rows = vitalTable()
    expect(rows).toHaveLength(99)
    expect(rows[1]).toMatchObject({ stat: 2, hp: 304, gain: { hp: 4 } })
    expect(rows[98]!.equipLoad).toBe(160)
  })

  it('계산식 화면에 식과 표가 있다', () => {
    const wrapper = mount(FormulaReference)
    expect(wrapper.find('[data-testid="fr-vital-curve-100"]').text()).toContain('최대 HP')
    expect(wrapper.findAll('[data-testid="fr-vitals-table"] tbody tr')).toHaveLength(99)
    wrapper.unmount()
  })
})
