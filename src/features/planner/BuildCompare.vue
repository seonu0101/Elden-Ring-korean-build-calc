<script setup lang="ts">
// 빌드 비교: 저장한 빌드를 최대 4개까지 골라 수치를 나란히 본다. 줄마다 가장 좋은 값을 굵게 표시한다.
import { computed } from 'vue'
import { buildMetrics, WEAPON_SLOT_LABELS, type BuildMetrics } from '@/data/buildMetrics'
import { RESISTANCE_KEYS } from '@/data/character'
import { EQUIP_LOAD_ROLL_LABELS } from '@/data/equipLoad'
import { BUFFS_BY_ID, ITEMS_BY_ID } from '@/data/items'
import { AFFINITY_LABELS, NEGATION_LABELS, RESISTANCE_LABELS } from '@/data/labels'
import { itemName, nameLanguage } from '@/data/names'
import type { SavedBuild } from '@/data/savedBuilds'
import { STARTING_CLASSES_BY_ID } from '@/data/startingClasses'
import { MAX_COMPARE, usePlannerStore } from '@/stores/planner'
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS } from '@/stores/stats'
import { NEGATION_TYPES, PROTECTOR_TYPES } from '@/types'

const planner = usePlannerStore()

const chosen = computed(() =>
  planner.compareIds
    .map((id) => planner.builds.find((b) => b.id === id))
    .filter((b): b is SavedBuild => b !== undefined)
    .map((build) => ({ build, m: buildMetrics(build) })),
)

type Better = 'high' | 'low' | null
interface Row {
  label: string
  texts: string[]
  values?: number[]
  better?: Better
  testid?: string
}
interface Group {
  title: string
  rows: Row[]
}

function numRow(label: string, pick: (m: BuildMetrics) => number, better: Better, format = (v: number) => String(v), testid?: string): Row {
  const values = chosen.value.map((c) => pick(c.m))
  return { label, values, texts: values.map(format), better, testid }
}

function className(id: string | null | undefined) {
  const c = id ? STARTING_CLASSES_BY_ID.get(id) : undefined
  return c ? (nameLanguage.value === 'ko' ? c.nameKo : c.name) : '없음'
}

function equippedNames(build: SavedBuild, kind: 'talismans' | 'armor'): string {
  const slots =
    kind === 'talismans' ? build.character.talismans : PROTECTOR_TYPES.flatMap((t) => build.character.protectors[t])
  const names = slots
    .filter((s) => s.equipIndex != null)
    .sort((a, b) => a.equipIndex! - b.equipIndex!)
    .map((s) => ITEMS_BY_ID.get(s.itemId))
    .filter((i) => i !== undefined)
    .map((i) => itemName(i!))
  return names.length ? names.join(', ') : '없음'
}

const groups = computed<Group[]>(() => {
  if (!chosen.value.length) return []
  const pct = (v: number) => `${v.toFixed(1)}%`
  const weaponRows: Row[] = WEAPON_SLOT_LABELS.filter((slot) => chosen.value.some((c) => c.m.weapons.some((w) => w.slot === slot))).map(
    (slot) => {
      const ws = chosen.value.map((c) => c.m.weapons.find((w) => w.slot === slot))
      return {
        label: slot,
        values: ws.map((w) => w?.attack ?? 0),
        texts: ws.map((w) =>
          w
            ? `${itemName(w.item)} · ${AFFINITY_LABELS[w.affinity]} +${w.level} · ${w.attack}${w.unmet ? ' (요구 능력치 부족)' : ''}`
            : '없음',
        ),
        better: 'high' as const,
        testid: `compare-weapon-${slot}`,
      }
    },
  )
  return [
    {
      title: '기본',
      rows: [
        numRow('레벨', (m) => m.level, null, String, 'compare-level'),
        { label: '태생', texts: chosen.value.map((c) => className(c.build.stats.startingClass)) },
      ],
    },
    {
      title: '능력치 (장비·버프 포함)',
      rows: ATTRIBUTE_KEYS.map((k) => {
        const row = numRow(ATTRIBUTE_LABELS[k], (m) => m.final[k], 'high')
        row.texts = chosen.value.map((c) => (c.m.bonus[k] ? `${c.m.final[k]} (+${c.m.bonus[k]})` : String(c.m.final[k])))
        return row
      }),
    },
    {
      title: 'HP·FP·스태미나',
      rows: [
        numRow('HP', (m) => m.hp, 'high', String, 'compare-hp'),
        numRow('FP', (m) => m.fp, 'high'),
        numRow('스태미나', (m) => m.stamina, 'high'),
        numRow('발견력', (m) => m.discovery, 'high'),
      ],
    },
    {
      title: '장비 중량·강인도',
      rows: [
        numRow('장착 무게', (m) => m.equipLoad.weight, 'low', (v) => v.toFixed(1)),
        numRow('최대 장비 중량', (m) => m.equipLoad.max, 'high', (v) => v.toFixed(1)),
        (() => {
          const row = numRow('중량 비율', (m) => m.equipLoad.percent, 'low')
          row.texts = chosen.value.map((c) => `${c.m.equipLoad.percent.toFixed(1)}% · ${EQUIP_LOAD_ROLL_LABELS[c.m.equipLoad.roll]}`)
          return row
        })(),
        numRow('강인도', (m) => m.poise, 'high'),
      ],
    },
    { title: '피해 경감률', rows: NEGATION_TYPES.map((t) => numRow(NEGATION_LABELS[t], (m) => m.negation[t], 'high', pct)) },
    { title: '방어력', rows: NEGATION_TYPES.map((t) => numRow(NEGATION_LABELS[t], (m) => m.defense[t], 'high')) },
    { title: '상태이상 내성', rows: RESISTANCE_KEYS.map((k) => numRow(RESISTANCE_LABELS[k], (m) => m.resistances[k], 'high')) },
    ...(weaponRows.length ? [{ title: '무기 공격력 (버프 전)', rows: weaponRows }] : []),
    {
      title: '장비·버프',
      rows: [
        { label: '방어구', texts: chosen.value.map((c) => equippedNames(c.build, 'armor')) },
        { label: '탈리스만', texts: chosen.value.map((c) => equippedNames(c.build, 'talismans')) },
        {
          label: '버프',
          texts: chosen.value.map((c) => {
            const names = c.build.buffs.selected.map((id) => BUFFS_BY_ID.get(id)).filter((b) => b).map((b) => itemName(b!))
            return (names.length ? names.join(', ') : '없음') + (c.build.buffs.pvp ? ' (PvP)' : '')
          }),
        },
      ],
    },
  ]
})

/** 이 칸이 그 줄에서 가장 좋은 값인가 (모두 같으면 표시하지 않는다) */
function isBest(row: Row, i: number): boolean {
  if (!row.better || !row.values || row.values.length < 2) return false
  const vals = row.values
  if (vals.every((v) => Math.abs(v - vals[0]!) < 1e-9)) return false
  const best = row.better === 'high' ? Math.max(...vals) : Math.min(...vals)
  return Math.abs(vals[i]! - best) < 1e-9
}

/** 첫 번째 빌드와의 차이 (숫자 줄만) */
function diff(row: Row, i: number): string {
  if (i === 0 || !row.values || !row.better) return ''
  const d = row.values[i]! - row.values[0]!
  if (Math.abs(d) < 1e-9) return ''
  const text = Number.isInteger(d) ? String(Math.abs(d)) : Math.abs(d).toFixed(1)
  return d > 0 ? `+${text}` : `−${text}`
}
</script>

<template>
  <div class="compare" data-testid="build-compare">
    <section class="compare__pick">
      <h2 class="compare__title">비교할 빌드 <span class="muted">{{ planner.compareIds.length }} / {{ MAX_COMPARE }}</span></h2>
      <p v-if="!planner.builds.length" class="muted">저장한 빌드가 없습니다. 먼저 빌드를 저장하거나 만드세요.</p>
      <div class="chips">
        <button
          v-for="b in planner.builds"
          :key="b.id"
          type="button"
          class="chip"
          :class="{ 'is-on': planner.compareIds.includes(b.id) }"
          :aria-pressed="planner.compareIds.includes(b.id)"
          :disabled="!planner.compareIds.includes(b.id) && planner.compareIds.length >= MAX_COMPARE"
          data-testid="compare-chip"
          @click="planner.toggleCompare(b.id)"
        >
          {{ b.name }}
        </button>
      </div>
    </section>

    <p v-if="chosen.length < 2 && planner.builds.length" class="muted" data-testid="compare-hint">
      빌드를 2개 이상 고르면 나란히 비교합니다. 첫 번째로 고른 빌드가 기준이고, 나머지 칸에 기준과의 차이가 보입니다.
    </p>

    <div v-if="chosen.length" class="compare__scroll">
      <table class="table" data-testid="compare-table">
        <thead>
          <tr>
            <th></th>
            <th v-for="(c, i) in chosen" :key="c.build.id" class="table__build">
              {{ c.build.name }}
              <small v-if="i === 0 && chosen.length > 1" class="muted">기준</small>
            </th>
          </tr>
        </thead>
        <tbody v-for="g in groups" :key="g.title">
          <tr class="table__group">
            <th :colspan="chosen.length + 1">{{ g.title }}</th>
          </tr>
          <tr v-for="row in g.rows" :key="g.title + row.label" :data-testid="row.testid">
            <th scope="row">{{ row.label }}</th>
            <td v-for="(t, i) in row.texts" :key="i" :class="{ 'is-best': isBest(row, i), num: !!row.values }">
              {{ t }}
              <small v-if="diff(row, i)" class="diff">{{ diff(row, i) }}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="chosen.length > 1" class="muted small">
      굵은 글씨는 그 줄에서 가장 좋은 값입니다 (무게·중량 비율은 낮을수록, 나머지는 높을수록). 빌드 계산기 장비 화면과 같은 계산입니다.
    </p>
  </div>
</template>

<style scoped>
.compare {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.compare__title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 4px 12px;
  font-size: 12.5px;
  color: var(--text-muted);
  background: transparent;
  border: 1px solid var(--border);
  border-radius: 999px;
  cursor: pointer;
}
.chip.is-on {
  color: var(--accent-text);
  background: var(--accent);
  border-color: var(--accent);
}
.chip:disabled {
  opacity: 0.4;
  cursor: default;
}
.compare__scroll {
  overflow-x: auto;
}
.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.table th,
.table td {
  padding: 5px 8px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  font-weight: normal;
  vertical-align: top;
}
.table thead th {
  font-weight: 600;
}
.table__build {
  min-width: 140px;
}
.table tbody th {
  color: var(--text-muted);
  white-space: nowrap;
}
.table__group th {
  padding-top: 14px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text) !important;
  background: transparent;
}
.table .num {
  font-variant-numeric: tabular-nums;
}
.is-best {
  font-weight: 700 !important;
}
.diff {
  margin-left: 4px;
  font-size: 10.5px;
  font-weight: normal;
  color: var(--text-faint);
}
.muted {
  margin: 0;
  font-size: 12px;
  font-weight: normal;
  color: var(--text-muted);
}
.small {
  font-size: 11px;
}
</style>
