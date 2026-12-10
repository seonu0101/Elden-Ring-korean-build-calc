import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import FormulaReference from '@/features/formulas/FormulaReference.vue'
import StatsView from '@/features/stats/StatsView.vue'
import { useCharacterStore } from '@/stores/character'
import { useStatsStore } from '@/stores/stats'
import { ITEMS_BY_ID, WEAPONS } from '@/data/items'
import { calculateSpellBuff, isCatalyst, rankCatalysts } from '@/data/spellBuff'
import type { WeaponItem } from '@/types'

/** 커뮤니티 Build Planner 시트 v1.20.2 최적 촉매 계산의 기본값: 근력 14 · 기량 13 · 지력 9 · 신앙 9 · 신비 7, 일반 +25 · 특수 +10 */
const SHEET_STATS = { strength: 14, dexterity: 13, intelligence: 9, faith: 9, arcane: 7 }
const SHEET_UPGRADE = { regular: 25, somber: 10 }

/** 시트 OptimalCatalystCalcData의 [촉매, 강화, spell buff, int sb, faith sb] (요구 능력치 무시) */
const SHEET_ROWS: [string, number, number, number, number][] = [
  ['Carian Sorcery Sword', 25, 134.0378947, 134.0378947, 100],
  ["Astrologer's Staff", 25, 125.1294118, 125.1294118, 100],
  ['Glintstone Staff', 25, 124, 124, 100],
  ['Academy Glintstone Staff', 25, 125.6941176, 125.6941176, 100],
  ["Digger's Staff", 25, 121.4588235, 121.4588235, 100],
  ["Demi-Human Queen's Staff", 25, 137.8947368, 137.8947368, 100],
  ["Azur's Glintstone Staff", 10, 123, 123, 100],
  ["Lusat's Glintstone Staff", 10, 127.5, 127.5, 100],
  ['Carian Glintstone Staff', 25, 124, 124, 100],
  ['Carian Glintblade Staff', 25, 124.8470588, 124.8470588, 100],
  ['Carian Regal Scepter', 10, 124, 124, 100],
  ['Albinauric Staff', 25, 114.1428571, 105.1428571, 100],
  ['Staff of Loss', 25, 121, 121, 100],
  ['Gelmir Glintstone Staff', 25, 113.7142857, 106.8571429, 106.8571429],
  ['Crystal Staff', 10, 123.5, 123.5, 100],
  ['Rotten Crystal Staff', 10, 123.25, 123.25, 100],
  ['Meteorite Staff', 0, 118.0705882, 118.0705882, 100],
  ['Staff of the Guilty', 25, 121.4588235, 100, 121.4588235],
  ["Prince of Death's Staff", 25, 129, 114.5, 114.5],
  ['Maternal Staff', 25, 124.0625, 113.75, 100],
  ['Staff of the Great Beyond', 10, 115.7714286, 107.8857143, 107.8857143],
  ['Finger Seal', 25, 123.4352941, 100, 123.4352941],
  ['Erdtree Seal', 10, 122.25, 100, 122.25],
  ['Golden Order Seal', 10, 118.1714286, 109.0857143, 109.0857143],
  ['Dryleaf Seal', 25, 140.4210526, 100, 140.4210526],
  ["Fire Knight's Seal", 25, 120.5, 100, 120.5],
  ['Spiraltree Seal', 25, 121.4588235, 100, 121.4588235],
  ['Gravel Stone Seal', 25, 122.8705882, 100, 122.8705882],
  ["Giant's Seal", 25, 121.7411765, 100, 121.7411765],
  ["Godslayer's Seal", 25, 124, 100, 124],
  ['Clawmark Seal', 25, 118, 100, 106.8571429],
  ['Frenzied Flame Seal', 10, 121, 103.4285714, 106.8571429],
  ['Dragon Communion Seal', 10, 114.7857143, 100, 105.1428571],
]

const byName = (name: string) => WEAPONS.find((w) => w.name === name)!

describe('주문 보정 (시트 기본값과 비교)', () => {
  it('촉매는 시트의 목록과 같은 33개다', () => {
    const catalysts = WEAPONS.filter(isCatalyst).map((w) => w.name).sort()
    expect(catalysts).toEqual(SHEET_ROWS.map((r) => r[0]).sort())
  })

  it.each(SHEET_ROWS)('%s +%i', (name, level, total, intOnly, faithOnly) => {
    const r = calculateSpellBuff(byName(name), 'Standard', level, SHEET_STATS)!
    expect(r.uncapped).toBeCloseTo(total, 5)
    expect(r.intOnly).toBeCloseTo(intOnly, 5)
    expect(r.faithOnly).toBeCloseTo(faithOnly, 5)
  })

  it('요구 능력치가 모자라면 60, 채우면 보정 그대로', () => {
    const staff = byName('Meteorite Staff')
    expect(calculateSpellBuff(staff, 'Standard', 0, SHEET_STATS)!.value).toBe(60)
    const ok = calculateSpellBuff(staff, 'Standard', 0, { ...SHEET_STATS, intelligence: 80 })!
    expect(ok.unmet).toEqual([])
    expect(ok.value).toBeCloseTo(ok.uncapped, 10)
    expect(ok.value).toBeGreaterThan(250)
  })

  it('양손이면 근력 1.5배가 들어간다', () => {
    const one = calculateSpellBuff(byName('Clawmark Seal'), 'Standard', 25, SHEET_STATS)!
    const two = calculateSpellBuff(byName('Clawmark Seal'), 'Standard', 25, SHEET_STATS, true)!
    expect(two.terms.find((t) => t.stat === 'strength')!.value).toBe(21)
    expect(two.uncapped).toBeGreaterThan(one.uncapped)
  })

  it('촉매가 아니면 null', () => {
    expect(calculateSpellBuff(ITEMS_BY_ID.get('longsword') as WeaponItem, 'Standard', 25, SHEET_STATS)).toBeNull()
  })
})

describe('최적 촉매 순위', () => {
  it('시트 기본값: 요구 능력치를 채운 촉매는 미친 불의 성인 +10 (121) 하나', () => {
    const list = rankCatalysts(WEAPONS, SHEET_STATS, SHEET_UPGRADE, {
      sorcery: true,
      incantation: true,
      meetsOnly: true,
      sort: 'total',
    })
    expect(list.map((r) => r.weapon.name)).toEqual(['Frenzied Flame Seal'])
    expect(list[0]!.score).toBeCloseTo(121, 5)
  })

  it('마술만 / 기도만 거른다', () => {
    const opts = { meetsOnly: false, sort: 'total' as const }
    const sorc = rankCatalysts(WEAPONS, SHEET_STATS, SHEET_UPGRADE, { ...opts, sorcery: true, incantation: false })
    const inc = rankCatalysts(WEAPONS, SHEET_STATS, SHEET_UPGRADE, { ...opts, sorcery: false, incantation: true })
    expect(sorc).toHaveLength(21)
    expect(inc).toHaveLength(13) // 성인 12개 + 저편의 지팡이
  })

  it('지력 80 · 신앙 80이면 높은 순으로 정렬된다', () => {
    const stats = { strength: 20, dexterity: 20, intelligence: 80, faith: 80, arcane: 10 }
    const list = rankCatalysts(WEAPONS, stats, SHEET_UPGRADE, { sorcery: true, incantation: false, meetsOnly: true, sort: 'total' })
    for (let i = 1; i < list.length; i++) expect(list[i - 1]!.score).toBeGreaterThanOrEqual(list[i]!.score)
    const faith = rankCatalysts(WEAPONS, stats, SHEET_UPGRADE, { sorcery: true, incantation: true, meetsOnly: true, sort: 'faithOnly' })
    expect(faith[0]!.result.faithOnly).toBe(faith[0]!.score)
  })
})

describe('화면', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('스탯 화면: 장착한 촉매의 주문 보정과 촉매 순위가 보인다', async () => {
    const character = useCharacterStore()
    const stats = useStatsStore()
    stats.setAttribute('intelligence', 60)
    stats.setAttribute('strength', 12)
    const slot = character.addItem('meteorite-staff')!
    character.equip({ kind: 'weapon', equipIndex: 1 }, slot.uid)
    const wrapper = mount(StatsView)
    await nextTick()
    const expected = Math.floor(calculateSpellBuff(byName('Meteorite Staff'), 'Standard', 0, stats.combatStats)!.value + 1e-9)
    expect(wrapper.find('[data-testid="spell-buff-value"]').text()).toBe(String(expected))
    const rows = wrapper.findAll('[data-testid="catalyst-ranking"] tbody tr')
    expect(rows.length).toBeGreaterThan(5)
    // 기도만 끄면 성인이 빠진다
    await wrapper.find('[data-testid="rank-incantation"]').setValue(false)
    expect(wrapper.find('[data-testid="catalyst-ranking"]').text()).not.toContain('Finger Seal')
    expect(wrapper.find('[data-testid="catalyst-ranking"]').text()).not.toContain('손가락 성인')
    wrapper.unmount()
  })

  it('계산식 탭에 주문 보정 식과 예시가 있다', () => {
    const wrapper = mount(FormulaReference)
    const ex = calculateSpellBuff(byName('Meteorite Staff'), 'Standard', 0, { strength: 12, dexterity: 10, intelligence: 60, faith: 10, arcane: 10 })!
    expect(wrapper.find('[data-testid="fr-spell"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="fr-spell-example"]').text()).toContain(`→ ${Math.floor(ex.value + 1e-9)}`)
    expect(wrapper.find('[data-testid="fr-spell-example"]').text()).toContain('→ 60')
    wrapper.unmount()
  })
})
