import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { draftToBuild, type BuildDraft } from '@/data/buildDraft'
import {
  BUILDS_STORAGE_KEY,
  decodeBuild,
  encodeBuild,
  newBuildId,
  parseSavedBuild,
  parseSavedBuilds,
  type SavedBuild,
} from '@/data/savedBuilds'
import { useBuffsStore } from '@/stores/buffs'
import { useCharacterStore } from '@/stores/character'
import { useStatsStore } from '@/stores/stats'

/** 한 번에 비교할 수 있는 빌드 수 */
export const MAX_COMPARE = 4

function loadBuilds(): SavedBuild[] {
  try {
    const text = localStorage.getItem(BUILDS_STORAGE_KEY)
    return text ? parseSavedBuilds(JSON.parse(text)) : []
  } catch {
    return []
  }
}

/** 빌드 플래너: 저장한 빌드 목록. 계산기 상태를 저장하고, 다시 계산기로 불러온다. */
export const usePlannerStore = defineStore('planner', () => {
  const builds = ref<SavedBuild[]>(loadBuilds())

  watch(
    builds,
    () => {
      try {
        localStorage.setItem(BUILDS_STORAGE_KEY, JSON.stringify(builds.value))
      } catch {
        // 저장소를 쓸 수 없으면 저장만 건너뛴다.
      }
    },
    { deep: true },
  )

  const character = useCharacterStore()
  const stats = useStatsStore()
  const buffs = useBuffsStore()

  /** 지금 계산기 상태를 복사해서 (서로 묶이지 않게) 저장할 빌드로 만든다 */
  function currentState() {
    return JSON.parse(
      JSON.stringify({
        character: character.toSnapshot(),
        stats: stats.toSnapshot(),
        buffs: { selected: buffs.selected, pvp: buffs.pvp },
      }),
    ) as Pick<SavedBuild, 'character' | 'stats' | 'buffs'>
  }

  /** 지금 계산기 상태를 (목록에 넣지 않은) 빌드로 */
  function currentAsBuild(): SavedBuild {
    return parseSavedBuild({ id: newBuildId(), name: '계산기 빌드', note: '', savedAt: Date.now(), ...currentState() })!
  }

  /** 계산기 상태를 새 빌드로 저장한다 */
  function saveCurrent(name: string, note = ''): SavedBuild {
    const build = parseSavedBuild({ id: newBuildId(), name: name.trim(), note, savedAt: Date.now(), ...currentState() })!
    builds.value.unshift(build)
    return build
  }

  /** 저장한 빌드를 지금 계산기 상태로 덮어쓴다 */
  function overwrite(id: string) {
    const build = builds.value.find((b) => b.id === id)
    if (!build) return
    Object.assign(build, currentState(), { savedAt: Date.now() })
  }

  /** 저장한 빌드를 계산기에 불러온다 */
  function load(id: string): boolean {
    const build = builds.value.find((b) => b.id === id)
    if (!build) return false
    const copy = JSON.parse(JSON.stringify(build)) as SavedBuild
    character.applySnapshot(copy.character)
    stats.applySnapshot(copy.stats)
    buffs.selected = copy.buffs.selected
    buffs.pvp = copy.buffs.pvp
    return true
  }

  function rename(id: string, name: string) {
    const build = builds.value.find((b) => b.id === id)
    if (build && name.trim()) build.name = name.trim()
  }

  function setNote(id: string, note: string) {
    const build = builds.value.find((b) => b.id === id)
    if (build) build.note = note
  }

  function remove(id: string) {
    builds.value = builds.value.filter((b) => b.id !== id)
    compareIds.value = compareIds.value.filter((x) => x !== id)
  }

  /** 빌드 만들기에서 만든 빌드를 목록 맨 위에 넣는다 */
  function createFromDraft(draft: BuildDraft): SavedBuild {
    const build = draftToBuild(draft)
    builds.value.unshift(build)
    return build
  }

  /** 빌드 만들기에서 고친 내용으로 저장한 빌드를 바꾼다 (id는 그대로) */
  function updateFromDraft(id: string, draft: BuildDraft): SavedBuild | null {
    const index = builds.value.findIndex((b) => b.id === id)
    if (index < 0) return null
    const build = draftToBuild(draft, id)
    builds.value.splice(index, 1, build)
    return build
  }

  /** 비교할 빌드 (고른 순서, 최대 MAX_COMPARE개) */
  const compareIds = ref<string[]>([])
  function toggleCompare(id: string): boolean {
    if (compareIds.value.includes(id)) {
      compareIds.value = compareIds.value.filter((x) => x !== id)
      return true
    }
    if (compareIds.value.length >= MAX_COMPARE || !builds.value.some((b) => b.id === id)) return false
    compareIds.value.push(id)
    return true
  }

  function duplicate(id: string): SavedBuild | null {
    const index = builds.value.findIndex((b) => b.id === id)
    if (index < 0) return null
    const copy = JSON.parse(JSON.stringify(builds.value[index])) as SavedBuild
    copy.id = newBuildId()
    copy.name = `${copy.name} (복사)`
    copy.savedAt = Date.now()
    builds.value.splice(index + 1, 0, copy)
    return copy
  }

  function codeOf(id: string): string | null {
    const build = builds.value.find((b) => b.id === id)
    return build ? encodeBuild(build) : null
  }

  /** 빌드 코드를 새 빌드로 추가한다. 코드가 잘못됐으면 null */
  function importCode(code: string): SavedBuild | null {
    const build = decodeBuild(code)
    if (build) builds.value.unshift(build)
    return build
  }

  return {
    builds,
    compareIds,
    toggleCompare,
    createFromDraft,
    updateFromDraft,
    currentAsBuild,
    saveCurrent,
    overwrite,
    load,
    rename,
    setNote,
    remove,
    duplicate,
    codeOf,
    importCode,
  }
})
