import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from '@/App.vue'
import { BUILD_CODE_PREFIX, decodeBuild, encodeBuild } from '@/data/savedBuilds'
import { useBuffsStore } from '@/stores/buffs'
import { useCharacterStore } from '@/stores/character'
import { usePlannerStore } from '@/stores/planner'
import { useStatsStore } from '@/stores/stats'

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  setActivePinia(createPinia())
})

describe('빌드 플래너 저장·불러오기', () => {
  it('계산기 상태를 저장하고, 바꾼 뒤에 다시 불러온다', () => {
    const planner = usePlannerStore()
    const stats = useStatsStore()
    const character = useCharacterStore()
    stats.setAttribute('strength', 60)
    const equippedBefore = character.equippedItems.map((i) => i.id)
    const build = planner.saveCurrent('근력 빌드', '메모')
    expect(planner.builds).toHaveLength(1)
    expect(build.stats.attributes?.strength).toBe(60)

    stats.setAttribute('strength', 20)
    character.unequipAll()
    expect(character.equippedItems).toHaveLength(0)

    expect(planner.load(build.id)).toBe(true)
    expect(stats.attributes.strength).toBe(60)
    expect(character.equippedItems.map((i) => i.id)).toEqual(equippedBefore)
  })

  it('저장한 빌드는 계산기를 바꿔도 따라 바뀌지 않는다', () => {
    const planner = usePlannerStore()
    const stats = useStatsStore()
    const build = planner.saveCurrent('a')
    const before = build.stats.attributes?.vigor
    stats.setAttribute('vigor', 80)
    expect(planner.builds[0]!.stats.attributes?.vigor).toBe(before)
  })

  it('목록은 localStorage에 남는다', async () => {
    usePlannerStore().saveCurrent('남는 빌드')
    await nextTick()
    setActivePinia(createPinia())
    expect(usePlannerStore().builds.map((b) => b.name)).toEqual(['남는 빌드'])
  })

  it('빌드 코드로 주고받으면 장비·능력치·버프가 같다', () => {
    const planner = usePlannerStore()
    const buffs = useBuffsStore()
    buffs.pvp = true
    const build = planner.saveCurrent('코드 빌드', '한글 메모')
    const code = encodeBuild(build)
    expect(code.startsWith(BUILD_CODE_PREFIX)).toBe(true)
    const back = decodeBuild(code)!
    expect(back.name).toBe('코드 빌드')
    expect(back.note).toBe('한글 메모')
    expect(back.stats).toEqual(build.stats)
    expect(back.buffs).toEqual(build.buffs)
    const ids = (b: typeof build) => b.character.weapons.map((s) => [s.itemId, s.equipIndex])
    expect(ids(back)).toEqual(ids(build))
    expect(decodeBuild('엉뚱한 글')).toBeNull()
    expect(decodeBuild(BUILD_CODE_PREFIX + '!!!')).toBeNull()
  })

  it('복제·이름 바꾸기·삭제', () => {
    const planner = usePlannerStore()
    const build = planner.saveCurrent('원본')
    planner.duplicate(build.id)
    expect(planner.builds.map((b) => b.name)).toEqual(['원본', '원본 (복사)'])
    planner.rename(build.id, '새 이름')
    planner.remove(planner.builds[1]!.id)
    expect(planner.builds.map((b) => b.name)).toEqual(['새 이름'])
  })
})

describe('페이지 이동', () => {
  it('계산기의 버튼으로 플래너로 가고, 다시 돌아온다', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    expect(wrapper.find('h1').text()).toBe('Build Calc')
    await wrapper.find('[data-testid="go-planner"]').trigger('click')
    expect(window.location.hash).toBe('#planner')
    expect(wrapper.find('h1').text()).toBe('Build Planner')
    expect(wrapper.find('[data-testid="build-planner"]').exists()).toBe(true)
    expect(wrapper.find('nav[aria-label="화면"]').exists()).toBe(false)

    await wrapper.find('[data-testid="go-calc"]').trigger('click')
    expect(window.location.hash).toBe('')
    expect(wrapper.find('[data-testid="build-planner"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('플래너에서 저장하고 "계산기에서 열기"를 누르면 장비 화면으로 간다', async () => {
    window.history.replaceState(null, '', '/#planner')
    localStorage.setItem('er-planner/view', 'stats')
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    expect(wrapper.find('[data-testid="planner-empty"]').exists()).toBe(true)
    await wrapper.find('[data-testid="planner-name"]').setValue('테스트 빌드')
    await wrapper.find('[data-testid="planner-save"]').trigger('click')
    expect(wrapper.findAll('[data-testid="planner-build"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('테스트 빌드')
    await wrapper.find('[data-testid="planner-load"]').trigger('click')
    expect(wrapper.find('h1').text()).toBe('Build Calc')
    expect(localStorage.getItem('er-planner/view')).toBe('equipment')
    wrapper.unmount()
  })
})
