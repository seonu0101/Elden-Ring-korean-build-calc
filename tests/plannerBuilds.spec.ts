import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { draftFromBuild, draftToBuild, emptyDraft, setDraftClass, talismanConflictSlots } from '@/data/buildDraft'
import { buildMetrics } from '@/data/buildMetrics'
import { calculateEquipLoad } from '@/data/equipLoad'
import { vitalValue } from '@/data/vitals'
import BuildPlanner from '@/features/planner/BuildPlanner.vue'
import { useBuffsStore } from '@/stores/buffs'
import { useCharacterStore } from '@/stores/character'
import { MAX_COMPARE, usePlannerStore } from '@/stores/planner'
import { useStatsStore } from '@/stores/stats'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('빌드 수치 계산', () => {
  it('계산기 상태로 계산하면 계산기 장비 화면과 같은 값이 나온다', () => {
    const stats = useStatsStore()
    const character = useCharacterStore()
    const buffs = useBuffsStore()
    stats.setAttribute('vigor', 50)
    stats.setAttribute('endurance', 30)
    const m = buildMetrics(usePlannerStore().currentAsBuild())
    // 기본 장착: 황금 나무의 은총 (HP·스태미나·장비 중량 배율)
    const mult = (attr: string) =>
      buffs.summary.others.filter((o) => o.attribute === attr && o.model === 'multiplicative').reduce((x, o) => x * o.total, 1)
    expect(m.final).toEqual(stats.finalAttributes)
    expect(m.hp).toBe(vitalValue('hp', stats.finalAttributes.vigor, mult('Maximum Health')))
    expect(m.equipLoad).toEqual(
      calculateEquipLoad(stats.finalAttributes.endurance, character.totalWeight, mult('Maximum Equip Load')),
    )
    expect(m.weapons.map((w) => w.slot)).toEqual(['RH1', 'LH1'])
    expect(m.weapons[0]!.attack).toBeGreaterThan(0)
  })

  it('방어구 효과 능력치도 최종 능력치에 들어간다', () => {
    const d = emptyDraft()
    d.armor.Head = 'twinsage-glintstone-crown'
    const m = buildMetrics(draftToBuild(d))
    expect(m.bonus.intelligence).toBe(6)
    expect(m.final.intelligence).toBe(d.attributes.intelligence + 6)
  })
})

describe('빌드 만들기 초안', () => {
  it('빌드 → 초안 → 빌드로 바꿔도 장착·능력치·인벤토리가 그대로다', () => {
    const planner = usePlannerStore()
    const build = planner.saveCurrent('원본')
    const back = draftToBuild(draftFromBuild(build), build.id, build.savedAt)
    const pick = (b: typeof build) => ({
      weapons: b.character.weapons.map((s) => [s.itemId, s.equipIndex]).sort(),
      talismans: b.character.talismans.map((s) => [s.itemId, s.equipIndex]).sort(),
      head: b.character.protectors.Head.map((s) => [s.itemId, s.equipIndex]).sort(),
    })
    expect(pick(back)).toEqual(pick(build))
    expect(back.stats.attributes).toEqual(build.stats.attributes)
    expect(buildMetrics(back).hp).toBe(buildMetrics(build).hp)
  })

  it('태생을 고르면 낮은 능력치를 태생 초기값으로 올린다', () => {
    const d = emptyDraft()
    d.attributes.strength = 1
    setDraftClass(d, 'hero')
    expect(d.attributes.strength).toBeGreaterThanOrEqual(16)
  })

  it('같은 탈리스만 두 개를 찾아낸다', () => {
    const d = emptyDraft()
    d.talismans = ['erdtrees-favor', null, 'erdtrees-favor', null]
    expect(talismanConflictSlots(d)).toEqual([0, 2])
  })
})

describe('빌드 플래너 화면', () => {
  it('새 빌드를 만들어 저장하면 목록에 생긴다', async () => {
    const wrapper = mount(BuildPlanner)
    await wrapper.find('[data-testid="planner-new"]').trigger('click')
    expect(wrapper.find('[data-testid="build-editor"]').exists()).toBe(true)
    await wrapper.find('[data-testid="editor-name"]').setValue('직접 만든 빌드')
    const vigor = wrapper.find('[data-testid="editor-attr-vigor"]')
    await vigor.setValue('60')
    await vigor.trigger('change')
    const weapon = wrapper.find('[data-testid="editor-weapon-0"]')
    await weapon.setValue('Longsword')
    await weapon.trigger('change')
    expect(wrapper.find('[data-testid="preview-hp"]').text()).toBe(String(vitalValue('hp', 60)))
    await wrapper.find('[data-testid="editor-save"]').trigger('click')

    const planner = usePlannerStore()
    expect(planner.builds).toHaveLength(1)
    expect(planner.builds[0]!.name).toBe('직접 만든 빌드')
    expect(planner.builds[0]!.stats.attributes?.vigor).toBe(60)
    expect(planner.builds[0]!.character.weapons[0]).toMatchObject({ itemId: 'longsword', equipIndex: 0 })
    expect(wrapper.findAll('[data-testid="planner-build"]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('고치기로 이름을 바꾸면 같은 빌드가 바뀐다', async () => {
    const planner = usePlannerStore()
    const build = planner.saveCurrent('옛 이름')
    const wrapper = mount(BuildPlanner)
    await wrapper.find('[data-testid="planner-edit"]').trigger('click')
    await wrapper.find('[data-testid="editor-name"]').setValue('새 이름')
    await wrapper.find('[data-testid="editor-save"]').trigger('click')
    expect(planner.builds.map((b) => [b.id, b.name])).toEqual([[build.id, '새 이름']])
    wrapper.unmount()
  })

  it('삭제는 카드 안에서 한 번 더 묻는다', async () => {
    usePlannerStore().saveCurrent('지울 빌드')
    const wrapper = mount(BuildPlanner)
    await wrapper.find('[data-testid="planner-remove"]').trigger('click')
    expect(usePlannerStore().builds).toHaveLength(1)
    await wrapper.find('[data-testid="planner-ask-yes"]').trigger('click')
    expect(usePlannerStore().builds).toHaveLength(0)
    wrapper.unmount()
  })

  it('두 빌드를 비교하면 표에 나란히 나오고 좋은 값을 표시한다', async () => {
    const planner = usePlannerStore()
    const stats = useStatsStore()
    stats.setAttribute('vigor', 30)
    const low = planner.saveCurrent('낮은 생명력')
    stats.setAttribute('vigor', 60)
    const high = planner.saveCurrent('높은 생명력')
    planner.toggleCompare(low.id)
    planner.toggleCompare(high.id)

    const wrapper = mount(BuildPlanner)
    await wrapper.find('[data-testid="bp-tab-compare"]').trigger('click')
    await nextTick()
    const hpCells = wrapper.findAll('[data-testid="compare-hp"] td')
    expect(hpCells).toHaveLength(2)
    expect(hpCells[1]!.classes()).toContain('is-best')
    expect(hpCells[0]!.classes()).not.toContain('is-best')
    expect(hpCells[1]!.text()).toContain('+')
    wrapper.unmount()
  })

  it(`비교는 ${MAX_COMPARE}개까지만 고를 수 있다`, () => {
    const planner = usePlannerStore()
    const ids = Array.from({ length: MAX_COMPARE + 1 }, (_, i) => planner.saveCurrent(`b${i}`).id)
    const results = ids.map((id) => planner.toggleCompare(id))
    expect(results.slice(0, MAX_COMPARE).every(Boolean)).toBe(true)
    expect(results[MAX_COMPARE]).toBe(false)
    planner.remove(ids[0]!)
    expect(planner.compareIds).not.toContain(ids[0])
  })
})
