<script setup lang="ts">
// 빌드 플래너의 "빌드 목록": 계산기 상태 저장, 코드 불러오기, 저장한 빌드 카드(열기·고치기·비교·코드·복제·삭제).
// 브라우저 확인 창(confirm/prompt)은 막힌 환경이 있어서 카드 안에서 한 번 더 묻는다.
import { computed, ref } from 'vue'
import { itemName, nameLanguage } from '@/data/names'
import { summarizeBuild, type SavedBuild } from '@/data/savedBuilds'
import { STARTING_CLASSES_BY_ID } from '@/data/startingClasses'
import { MAX_COMPARE, usePlannerStore } from '@/stores/planner'
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, useStatsStore } from '@/stores/stats'
import type { Item } from '@/types'

const emit = defineEmits<{ 'open-calc': []; edit: [id: string]; compare: [] }>()

const planner = usePlannerStore()
const stats = useStatsStore()

const newName = ref('')
const newNote = ref('')
const codeInput = ref('')
const message = ref('')

function flash(text: string) {
  message.value = text
}

function save() {
  const name = newName.value.trim() || `빌드 ${planner.builds.length + 1}`
  planner.saveCurrent(name, newNote.value.trim())
  newName.value = ''
  newNote.value = ''
  flash(`"${name}"을(를) 저장했습니다.`)
}

function importCode() {
  const build = planner.importCode(codeInput.value)
  if (build) {
    codeInput.value = ''
    flash(`"${build.name}"을(를) 코드에서 불러와 목록에 넣었습니다.`)
  } else {
    flash('빌드 코드를 읽지 못했습니다. BC1: 로 시작하는 코드 전체를 붙여 넣어 주세요.')
  }
}

function loadIntoCalc(build: SavedBuild) {
  if (planner.load(build.id)) emit('open-calc')
}

/** 카드 안에서 묻는 중인 일: 덮어쓰기 또는 삭제 */
const asking = ref<{ id: string; action: 'overwrite' | 'remove' } | null>(null)

function confirmAsk() {
  const a = asking.value
  const build = a ? planner.builds.find((b) => b.id === a.id) : undefined
  asking.value = null
  if (!a || !build) return
  if (a.action === 'overwrite') {
    planner.overwrite(build.id)
    flash(`"${build.name}"을(를) 지금 계산기 상태로 덮어썼습니다.`)
  } else {
    planner.remove(build.id)
    flash(`"${build.name}"을(를) 지웠습니다.`)
  }
}

/** 클립보드에 못 넣으면 카드 안에 코드를 펼쳐 보여 준다 */
const shownCode = ref<{ id: string; code: string } | null>(null)

async function copyCode(build: SavedBuild) {
  const code = planner.codeOf(build.id)
  if (!code) return
  try {
    await navigator.clipboard.writeText(code)
    shownCode.value = null
    flash(`"${build.name}" 빌드 코드를 복사했습니다.`)
  } catch {
    shownCode.value = { id: build.id, code }
  }
}

function toggleCompare(build: SavedBuild) {
  if (!planner.toggleCompare(build.id)) flash(`비교는 한 번에 ${MAX_COMPARE}개까지 할 수 있습니다.`)
}

const rows = computed(() => planner.builds.map((build) => ({ build, summary: summarizeBuild(build) })))

function className(id: string | null | undefined): string {
  const c = id ? STARTING_CLASSES_BY_ID.get(id) : undefined
  if (!c) return '태생 없음'
  return nameLanguage.value === 'ko' ? c.nameKo : c.name
}

function names(items: Item[]): string {
  return items.length ? items.map(itemName).join(', ') : '없음'
}

function dateText(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
</script>

<template>
  <div class="planner" data-testid="build-list">
    <section class="planner__side">
      <button type="button" class="primary primary--wide" data-testid="planner-new" @click="emit('edit', '')">
        + 새 빌드 만들기
      </button>

      <div class="card">
        <h2 class="card__title">계산기 상태 저장</h2>
        <p class="card__desc">
          빌드 계산기의 장비·인벤토리·능력치·태생·강화·변질·버프를 그대로 저장합니다. 지금 레벨
          {{ stats.runeLevel }}.
        </p>
        <input v-model="newName" class="field" placeholder="빌드 이름" maxlength="60" data-testid="planner-name" @keydown.enter="save" />
        <textarea v-model="newNote" class="field field--area" placeholder="메모 (선택)" rows="3" data-testid="planner-note" />
        <button type="button" class="primary" data-testid="planner-save" @click="save">저장</button>
      </div>

      <div class="card">
        <h2 class="card__title">빌드 코드 불러오기</h2>
        <p class="card__desc">다른 사람이 준 빌드 코드를 붙여 넣으면 목록에 추가됩니다.</p>
        <textarea v-model="codeInput" class="field field--area" placeholder="BC1:..." rows="3" data-testid="planner-code" />
        <button type="button" class="btn" :disabled="!codeInput.trim()" data-testid="planner-import" @click="importCode">
          목록에 추가
        </button>
      </div>

      <p v-if="message" class="planner__message" role="status" data-testid="planner-message">{{ message }}</p>
    </section>

    <section class="planner__list" aria-label="저장한 빌드">
      <header class="planner__head">
        <h2 class="planner__heading">저장한 빌드 <span class="planner__count">{{ planner.builds.length }}</span></h2>
        <button
          v-if="planner.compareIds.length"
          type="button"
          class="btn"
          data-testid="planner-go-compare"
          @click="emit('compare')"
        >
          고른 {{ planner.compareIds.length }}개 비교하기 →
        </button>
      </header>
      <p v-if="!rows.length" class="planner__empty" data-testid="planner-empty">
        아직 저장한 빌드가 없습니다. "새 빌드 만들기"로 직접 만들거나, 빌드 계산기에서 맞춘 상태를 왼쪽에서 저장하세요.
      </p>

      <article
        v-for="{ build, summary } in rows"
        :key="build.id"
        class="build"
        :class="{ 'build--compare': planner.compareIds.includes(build.id) }"
        data-testid="planner-build"
      >
        <header class="build__header">
          <div>
            <h3 class="build__name">{{ build.name }}</h3>
            <p class="build__meta">
              레벨 {{ summary.level }} · {{ className(build.stats.startingClass) }}
              <template v-if="build.savedAt"> · {{ dateText(build.savedAt) }}</template>
            </p>
          </div>
          <button type="button" class="primary" data-testid="planner-load" @click="loadIntoCalc(build)">계산기에서 열기</button>
        </header>

        <dl class="build__attrs">
          <div v-for="(key, i) in ATTRIBUTE_KEYS" :key="key">
            <dt>{{ ATTRIBUTE_LABELS[key] }}</dt>
            <dd>{{ summary.attributes[i] }}</dd>
          </div>
        </dl>

        <dl class="build__gear">
          <dt>무기</dt>
          <dd>{{ names(summary.weapons) }}</dd>
          <dt>방어구</dt>
          <dd>{{ names(summary.armor) }}</dd>
          <dt>탈리스만</dt>
          <dd>{{ names(summary.talismans) }}</dd>
        </dl>

        <p v-if="build.note" class="build__note">{{ build.note }}</p>

        <footer v-if="asking?.id === build.id" class="build__ask" data-testid="planner-ask">
          <span>{{
            asking.action === 'remove' ? '이 빌드를 지울까요? 되돌릴 수 없습니다.' : '이 빌드를 지금 계산기 상태로 덮어쓸까요?'
          }}</span>
          <button type="button" class="btn btn--danger" data-testid="planner-ask-yes" @click="confirmAsk">
            {{ asking.action === 'remove' ? '삭제' : '덮어쓰기' }}
          </button>
          <button type="button" class="btn" @click="asking = null">취소</button>
        </footer>
        <footer v-else class="build__actions">
          <button
            type="button"
            class="btn"
            :class="{ 'is-on': planner.compareIds.includes(build.id) }"
            :aria-pressed="planner.compareIds.includes(build.id)"
            data-testid="planner-compare"
            @click="toggleCompare(build)"
          >
            {{ planner.compareIds.includes(build.id) ? '비교에서 빼기' : '비교에 넣기' }}
          </button>
          <button type="button" class="btn" data-testid="planner-edit" @click="emit('edit', build.id)">고치기</button>
          <button type="button" class="btn" data-testid="planner-copy" @click="copyCode(build)">코드 복사</button>
          <button type="button" class="btn" @click="planner.duplicate(build.id)">복제</button>
          <button type="button" class="btn" @click="asking = { id: build.id, action: 'overwrite' }">지금 상태로 덮어쓰기</button>
          <button
            type="button"
            class="btn btn--danger"
            data-testid="planner-remove"
            @click="asking = { id: build.id, action: 'remove' }"
          >
            삭제
          </button>
        </footer>
        <textarea
          v-if="shownCode?.id === build.id"
          class="field field--area"
          readonly
          rows="3"
          :value="shownCode.code"
          aria-label="빌드 코드"
          @focus="($event.target as HTMLTextAreaElement).select()"
        />
      </article>
    </section>
  </div>
</template>

<style scoped>
.planner {
  display: grid;
  grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
  gap: 40px;
  align-items: start;
}
.planner__side {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.card__title,
.planner__heading {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.card__desc {
  margin: 0 0 4px;
  font-size: 12px;
  color: var(--text-muted);
}
.field {
  width: 100%;
  box-sizing: border-box;
  height: 32px;
  padding: 0 8px;
  font: inherit;
  font-size: 13px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.field--area {
  height: auto;
  padding: 6px 8px;
  resize: vertical;
}
.primary {
  align-self: flex-start;
  padding: 5px 12px;
  font-size: 12px;
  color: var(--accent-text);
  background: var(--accent);
  border: none;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.primary--wide {
  align-self: stretch;
  padding: 8px 12px;
  font-size: 13px;
}
.card .btn {
  align-self: flex-start;
}
.btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.btn--danger:hover {
  color: var(--danger);
  border-color: var(--danger);
}
.btn.is-on {
  color: var(--accent-text);
  background: var(--accent);
  border-color: var(--accent);
}
.planner__message {
  margin: 0;
  font-size: 12px;
  color: var(--success);
}
.planner__list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.planner__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.planner__count {
  margin-left: 4px;
  font-weight: normal;
  color: var(--text-faint);
}
.planner__empty {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}
.build {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.build--compare {
  border-color: var(--text-muted);
}
.build__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.build__name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.build__meta {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}
.build__attrs {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 4px;
  margin: 0;
}
.build__attrs div {
  padding: 4px 0;
  text-align: center;
  background: var(--muted-surface);
  border-radius: 6px;
}
.build__attrs dt {
  font-size: 10.5px;
  color: var(--text-muted);
}
.build__attrs dd {
  margin: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.build__gear {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 12px;
  margin: 0;
  font-size: 12.5px;
}
.build__gear dt {
  color: var(--text-muted);
}
.build__gear dd {
  margin: 0;
}
.build__note {
  margin: 0;
  font-size: 12.5px;
  white-space: pre-wrap;
  color: var(--text-muted);
}
.build__actions,
.build__ask {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.build__ask {
  font-size: 12.5px;
}
@media (max-width: 720px) {
  .planner {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .build__attrs {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
