<script setup lang="ts">
// 빌드 플래너 페이지: 빌드 목록 / 빌드 만들기 / 빌드 비교 세 화면.
import { ref } from 'vue'
import { draftFromBuild, emptyDraft, type BuildDraft } from '@/data/buildDraft'
import { usePlannerStore } from '@/stores/planner'
import BuildCompare from './BuildCompare.vue'
import BuildEditor from './BuildEditor.vue'
import BuildList from './BuildList.vue'

const emit = defineEmits<{ 'open-calc': [] }>()

type Tab = 'list' | 'create' | 'compare'
const tab = ref<Tab>('list')

const planner = usePlannerStore()

/** 편집 중인 빌드 (editingId가 null이면 새 빌드) */
const draft = ref<BuildDraft>(emptyDraft())
const editingId = ref<string | null>(null)
/** 편집기를 새 초안으로 다시 그리기 위한 번호 */
const editorKey = ref(0)
const notice = ref('')

function startDraft(next: BuildDraft, id: string | null) {
  draft.value = next
  editingId.value = id
  editorKey.value++
  notice.value = ''
}

/** 목록의 "새 빌드 만들기"(id '') 또는 "고치기"(id) */
function edit(id: string) {
  const build = id ? planner.builds.find((b) => b.id === id) : undefined
  startDraft(build ? draftFromBuild(build) : emptyDraft(), build ? build.id : null)
  tab.value = 'create'
}

function startCalc() {
  const d = draftFromBuild(planner.currentAsBuild())
  d.name = ''
  startDraft(d, null)
}

function save() {
  const build = editingId.value
    ? planner.updateFromDraft(editingId.value, draft.value)
    : planner.createFromDraft(draft.value)
  if (!build) return
  startDraft(emptyDraft(), null)
  notice.value = `"${build.name}"을(를) 저장했습니다.`
  tab.value = 'list'
}

function cancel() {
  startDraft(emptyDraft(), null)
  tab.value = 'list'
}
</script>

<template>
  <div class="bp" data-testid="build-planner">
    <nav class="bp__tabs" aria-label="빌드 플래너 화면">
      <button type="button" :class="{ 'is-active': tab === 'list' }" data-testid="bp-tab-list" @click="tab = 'list'">
        빌드 목록 <span class="bp__count">{{ planner.builds.length }}</span>
      </button>
      <button type="button" :class="{ 'is-active': tab === 'create' }" data-testid="bp-tab-create" @click="tab = 'create'">
        {{ editingId ? '빌드 고치기' : '빌드 만들기' }}
      </button>
      <button type="button" :class="{ 'is-active': tab === 'compare' }" data-testid="bp-tab-compare" @click="tab = 'compare'">
        빌드 비교 <span v-if="planner.compareIds.length" class="bp__count">{{ planner.compareIds.length }}</span>
      </button>
    </nav>

    <p v-if="notice && tab === 'list'" class="bp__notice" role="status" data-testid="bp-notice">{{ notice }}</p>

    <BuildList v-if="tab === 'list'" @open-calc="emit('open-calc')" @edit="edit" @compare="tab = 'compare'" />
    <BuildEditor
      v-else-if="tab === 'create'"
      :key="editorKey"
      :draft="draft"
      :editing="editingId"
      @save="save"
      @cancel="cancel"
      @start-empty="startDraft(emptyDraft(), null)"
      @start-calc="startCalc"
    />
    <BuildCompare v-else />
  </div>
</template>

<style scoped>
.bp {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.bp__tabs {
  display: flex;
  gap: 4px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
}
.bp__tabs button {
  flex-shrink: 0;
  padding: 5px 14px;
  font-size: 13px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}
.bp__tabs button:hover {
  color: var(--text);
}
.bp__tabs button.is-active {
  color: var(--accent-text);
  background: var(--accent);
}
.bp__count {
  margin-left: 2px;
  font-size: 11px;
  opacity: 0.7;
}
.bp__notice {
  margin: 0;
  font-size: 12.5px;
  color: var(--success);
}
</style>
