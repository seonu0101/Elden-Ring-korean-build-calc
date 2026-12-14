<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import EquipmentSummary from '@/components/EquipmentSummary.vue'
import { nameLanguage } from '@/data/names'
import BuffPanel from '@/features/buffs/BuffPanel.vue'
import DamageCalculator from '@/features/damage/DamageCalculator.vue'
import FormulaReference from '@/features/formulas/FormulaReference.vue'
import GameMenuSimulator from '@/features/gameMenu/GameMenuSimulator.vue'
import LedgerView from '@/features/ledger/LedgerView.vue'
import BuildPlanner from '@/features/planner/BuildPlanner.vue'
import ArmorTable from '@/features/itemTables/ArmorTable.vue'
import BuffTable from '@/features/itemTables/BuffTable.vue'
import TalismanTable from '@/features/itemTables/TalismanTable.vue'
import StatsView from '@/features/stats/StatsView.vue'
import WeaponTable from '@/features/weaponTable/WeaponTable.vue'

type View = 'equipment' | 'weapons' | 'armor' | 'talismans' | 'buffs' | 'stats' | 'formulas' | 'ledger'
const VIEWS: readonly View[] = ['equipment', 'weapons', 'armor', 'talismans', 'buffs', 'stats', 'formulas', 'ledger']
const VIEW_KEY = 'er-planner/view'

function loadView(): View {
  try {
    const saved = localStorage.getItem(VIEW_KEY)
    return VIEWS.includes(saved as View) ? (saved as View) : 'equipment'
  } catch {
    return 'equipment'
  }
}

/**
 * 페이지: 빌드 계산기(기본)와 빌드 플래너(#planner).
 * 주소의 #로 나눠서, 플래너 주소를 따로 공유하거나 브라우저 뒤로 가기로 돌아올 수 있다.
 */
type Page = 'calc' | 'planner'
const PLANNER_HASH = '#planner'
function pageFromHash(): Page {
  return window.location.hash === PLANNER_HASH ? 'planner' : 'calc'
}
const page = ref<Page>(pageFromHash())
function onHashChange() {
  page.value = pageFromHash()
}
onMounted(() => {
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('popstate', onHashChange)
})
onUnmounted(() => {
  window.removeEventListener('hashchange', onHashChange)
  window.removeEventListener('popstate', onHashChange)
})

function goTo(next: Page) {
  if (page.value === next) return
  const url = window.location.pathname + window.location.search + (next === 'planner' ? PLANNER_HASH : '')
  window.history.pushState(null, '', url)
  page.value = next
  window.scrollTo(0, 0)
}

/** 플래너에서 빌드를 불러오면 계산기의 장비 화면으로 간다 */
function openCalcEquipment() {
  view.value = 'equipment'
  goTo('calc')
}

const view = ref<View>(loadView())
watch(view, (v) => {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    // 저장소를 쓸 수 없으면 기억하지 않는다
  }
})

/**
 * 모바일에서는 메뉴가 옆으로 밀리는 한 줄이라, 고른 탭이 보이도록 메뉴만 옆으로 굴린다.
 * PC처럼 메뉴가 모두 보이면 아무 일도 하지 않는다.
 */
const nav = ref<HTMLElement | null>(null)
function showActiveTab() {
  const el = nav.value
  const active = el?.querySelector<HTMLElement>('.is-active')
  if (!el || !active || el.scrollWidth <= el.clientWidth) return
  el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2
}
onMounted(showActiveTab)
watch([view, page], () => nextTick(showActiveTab))
</script>

<template>
  <div
    class="app"
    :class="page === 'planner' ? 'app--medium' : {
      'app--wide': view === 'weapons' || view === 'armor' || view === 'talismans' || view === 'buffs' || view === 'ledger',
      'app--medium': view === 'stats' || view === 'formulas',
    }"
  >
    <header class="app__header">
      <h1 class="app__title">{{ page === 'planner' ? 'Build Planner' : 'Build Calc' }}</h1>
      <button
        type="button"
        class="app__page"
        :data-testid="page === 'planner' ? 'go-calc' : 'go-planner'"
        @click="goTo(page === 'planner' ? 'calc' : 'planner')"
      >
        {{ page === 'planner' ? '← 빌드 계산기' : '빌드 플래너 →' }}
      </button>
      <nav v-if="page === 'calc'" ref="nav" class="app__nav" aria-label="화면">
        <button type="button" :class="{ 'is-active': view === 'equipment' }" @click="view = 'equipment'">장비</button>
        <button type="button" :class="{ 'is-active': view === 'weapons' }" @click="view = 'weapons'">무기 표</button>
        <button type="button" :class="{ 'is-active': view === 'armor' }" data-testid="nav-armor" @click="view = 'armor'">
          방어구 표
        </button>
        <button
          type="button"
          :class="{ 'is-active': view === 'talismans' }"
          data-testid="nav-talismans"
          @click="view = 'talismans'"
        >
          탈리스만 표
        </button>
        <button type="button" :class="{ 'is-active': view === 'buffs' }" data-testid="nav-buffs" @click="view = 'buffs'">
          버프 표
        </button>
        <button type="button" :class="{ 'is-active': view === 'stats' }" data-testid="nav-stats" @click="view = 'stats'">
          스탯
        </button>
        <button
          type="button"
          :class="{ 'is-active': view === 'formulas' }"
          data-testid="nav-formulas"
          @click="view = 'formulas'"
        >
          계산식
        </button>
        <button
          type="button"
          :class="{ 'is-active': view === 'ledger' }"
          data-testid="nav-ledger"
          @click="view = 'ledger'"
        >
          수집 분석기
        </button>
      </nav>
      <div class="app__lang" role="group" aria-label="아이템 이름 언어" title="아이템·무기군 이름 언어 (공식 한국어 이름이 없는 아이템은 영어로 보입니다)">
        <button
          type="button"
          :class="{ 'is-active': nameLanguage === 'ko' }"
          :aria-pressed="nameLanguage === 'ko'"
          data-testid="lang-ko"
          @click="nameLanguage = 'ko'"
        >
          한국어
        </button>
        <button
          type="button"
          :class="{ 'is-active': nameLanguage === 'en' }"
          :aria-pressed="nameLanguage === 'en'"
          data-testid="lang-en"
          @click="nameLanguage = 'en'"
        >
          English
        </button>
      </div>
    </header>

    <!-- 시뮬레이터는 장비 화면에서만 마운트해서, 표를 볼 때는 키 입력을 가로채지 않게 한다 -->
    <main v-if="page === 'planner'">
      <BuildPlanner @open-calc="openCalcEquipment" />
    </main>
    <main v-else-if="view === 'equipment'" class="app__layout">
      <div class="app__column">
        <GameMenuSimulator />
        <BuffPanel />
        <DamageCalculator />
      </div>
      <EquipmentSummary />
    </main>
    <main v-else-if="view === 'weapons'">
      <WeaponTable />
    </main>
    <main v-else-if="view === 'armor'">
      <ArmorTable />
    </main>
    <main v-else-if="view === 'talismans'">
      <TalismanTable />
    </main>
    <main v-else-if="view === 'buffs'">
      <BuffTable />
    </main>
    <main v-else-if="view === 'formulas'">
      <FormulaReference />
    </main>
    <main v-else-if="view === 'ledger'">
      <LedgerView />
    </main>
    <main v-else>
      <StatsView />
    </main>
  </div>
</template>

<style scoped>
.app {
  max-width: 960px;
  margin: 0 auto;
  padding: 40px 16px;
}
.app--wide {
  max-width: 1400px;
}
.app--medium {
  max-width: 1160px;
}
.app__header {
  display: flex;
  align-items: center;
  gap: 24px;
  margin-bottom: 32px;
}
.app__title {
  flex-shrink: 0;
  white-space: nowrap;
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.app__nav {
  position: relative;
  display: flex;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.app__nav::-webkit-scrollbar {
  display: none;
}
.app__nav button {
  flex-shrink: 0;
  white-space: nowrap;
}
.app__page {
  flex-shrink: 0;
  padding: 4px 12px;
  font-size: 13px;
  color: var(--text);
  background: transparent;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}
.app__page:hover {
  border-color: var(--text-muted);
}
.app__nav button {
  padding: 4px 12px;
  font-size: 13px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  border-radius: 999px;
  cursor: pointer;
}
.app__nav button:hover {
  color: var(--text);
}
.app__nav button.is-active {
  color: var(--accent-text);
  background: var(--accent);
}
.app__lang {
  display: inline-flex;
  margin-left: auto;
  border: 1px solid var(--border);
  border-radius: 999px;
  overflow: hidden;
  flex-shrink: 0;
}
.app__lang button {
  padding: 3px 10px;
  font-size: 12px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
}
.app__lang button + button {
  border-left: 1px solid var(--border);
}
.app__lang button.is-active {
  color: var(--accent-text);
  background: var(--accent);
}
.app__layout {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 48px;
  align-items: start;
}
.app__column {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}
@media (max-width: 720px) {
  .app__layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 40px;
  }
  /* 모바일: 제목·언어 버튼을 첫 줄에, 메뉴는 아래 줄에서 옆으로 밀어 보기 (PC는 그대로) */
  .app {
    padding: 20px 16px 32px;
  }
  .app__header {
    flex-wrap: wrap;
    gap: 10px 12px;
    margin-bottom: 20px;
  }
  .app__nav {
    position: relative;
    order: 3;
    width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .app__nav::-webkit-scrollbar {
    display: none;
  }
  .app__nav button {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .app__page {
    padding: 3px 10px;
    font-size: 12px;
  }
}
</style>
