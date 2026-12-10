<script setup lang="ts">
// 스탯 화면의 주문 보정: 장착한 촉매의 주문 보정과, 내 능력치로 주문 보정이 높은 촉매 순위.
import { computed, ref } from 'vue'
import { WEAPONS } from '@/data/items'
import { AFFINITY_LABELS, STAT_LABELS, STAT_SHORT_LABELS } from '@/data/labels'
import { itemName } from '@/data/names'
import { calculateSpellBuff, rankCatalysts } from '@/data/spellBuff'
import type { SpellBuffResult, SpellBuffSort } from '@/data/spellBuff'
import { levelFor } from '@/data/upgrade'
import { weaponStats } from '@/features/weaponTable/weaponTable'
import { useStatsStore } from '@/stores/stats'
import { STAT_KEYS } from '@/types'
import type { AffinityName, WeaponItem } from '@/types'

const props = defineProps<{
  /** 장착한 무기 (촉매가 아닌 것은 여기서 거른다) */
  equipped: { key: string; title: string; weapon: WeaponItem; affinity: AffinityName }[]
}>()

const stats = useStatsStore()

/** 화면 표시는 게임처럼 소수점 버림 */
const shown = (v: number) => Math.floor(v + 1e-9)

const equippedBuffs = computed(() =>
  props.equipped.flatMap((e) => {
    const raw = weaponStats(e.weapon, e.affinity)
    if (!raw) return []
    const result = calculateSpellBuff(e.weapon, e.affinity, levelFor(raw, stats.upgrade), stats.combatStats, stats.twoHanded)
    return result ? [{ ...e, result }] : []
  }),
)

/** 지력·신앙을 둘 다 보정하는 촉매만 "지력만/신앙만"을 따로 보여 준다 */
const isHybrid = (r: SpellBuffResult) =>
  r.terms.some((t) => t.stat === 'intelligence') && r.terms.some((t) => t.stat === 'faith')

function kinds(r: SpellBuffResult): string {
  return [r.sorcery ? '마술' : '', r.incantation ? '기도' : ''].filter(Boolean).join('·')
}

function unmetText(w: WeaponItem, r: SpellBuffResult): string {
  return r.unmet.map((s) => `${STAT_LABELS[s]} ${w.requirements[s]} 필요 (현재 ${r.terms.find((t) => t.stat === s)?.value ?? stats.combatStats[s]})`).join(', ')
}

function requirementText(w: WeaponItem): string {
  return STAT_KEYS.filter((s) => w.requirements[s]).map((s) => `${STAT_SHORT_LABELS[s]}${w.requirements[s]}`).join(' ') || '없음'
}

// 순위 표 설정
const showSorcery = ref(true)
const showIncantation = ref(true)
const meetsOnly = ref(true)
const sort = ref<SpellBuffSort>('total')
const SORT_OPTIONS: [SpellBuffSort, string][] = [
  ['total', '주문 보정'],
  ['intOnly', '지력만'],
  ['faithOnly', '신앙만'],
]

const ranking = computed(() =>
  rankCatalysts(WEAPONS, stats.combatStats, stats.upgrade, {
    sorcery: showSorcery.value,
    incantation: showIncantation.value,
    meetsOnly: meetsOnly.value,
    sort: sort.value,
    twoHanded: stats.twoHanded,
  }),
)
</script>

<template>
  <section class="sb" aria-label="주문 보정" data-testid="spell-buff">
    <header class="sb__header">
      <h3 class="sb__title">주문 보정</h3>
    </header>

    <ul v-if="equippedBuffs.length" class="sb__equipped">
      <li v-for="e in equippedBuffs" :key="e.key" class="sb__item" data-testid="spell-buff-equipped">
        <div class="sb__item-head">
          <span class="sb__slot">{{ e.title }}</span>
          <span class="sb__name">
            {{ itemName(e.weapon) }} +{{ e.result.level }}
            <small v-if="e.affinity !== 'Standard'">{{ AFFINITY_LABELS[e.affinity] }}</small>
          </span>
          <span class="sb__kind">{{ kinds(e.result) }}</span>
          <b class="sb__value" data-testid="spell-buff-value">{{ shown(e.result.value) }}</b>
        </div>
        <p v-if="e.result.unmet.length" class="sb__warning">
          {{ unmetText(e.weapon, e.result) }} — 주문 보정 60 (요구 능력치를 채우면 {{ shown(e.result.uncapped) }})
        </p>
        <p class="sb__detail">
          100 × (1
          <template v-for="t in e.result.terms" :key="t.stat">
            + {{ STAT_LABELS[t.stat] }} {{ t.value }}: {{ t.term.toFixed(3) }}
          </template>
          )
          <template v-if="isHybrid(e.result)">
            · 지력만 {{ shown(e.result.intOnly) }} · 신앙만 {{ shown(e.result.faithOnly) }}
          </template>
        </p>
      </li>
    </ul>
    <p v-else class="sb__empty">장착한 지팡이·성인이 없습니다.</p>

    <header class="sb__header sb__header--sub">
      <h4 class="sb__subtitle">내 능력치로 주문 보정이 높은 촉매</h4>
    </header>
    <div class="sb__filters">
      <label><input v-model="showSorcery" type="checkbox" data-testid="rank-sorcery" /> 마술</label>
      <label><input v-model="showIncantation" type="checkbox" data-testid="rank-incantation" /> 기도</label>
      <label><input v-model="meetsOnly" type="checkbox" data-testid="rank-meets" /> 요구 능력치 충족만</label>
      <label class="sb__sort">
        정렬
        <select v-model="sort" class="sb__select" data-testid="rank-sort">
          <option v-for="[value, label] in SORT_OPTIONS" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
    </div>

    <div v-if="ranking.length" class="sb__scroll">
      <table class="sb__table" data-testid="catalyst-ranking">
        <thead>
          <tr>
            <th class="num">#</th>
            <th>촉매</th>
            <th>종류</th>
            <th class="num">주문 보정</th>
            <th class="num sb__opt">지력만</th>
            <th class="num sb__opt">신앙만</th>
            <th class="sb__opt">요구 능력치</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in ranking" :key="r.weapon.id" :class="{ 'is-unmet': r.result.unmet.length }">
            <td class="num">{{ i + 1 }}</td>
            <td>
              {{ itemName(r.weapon) }}<span v-if="r.result.level"> +{{ r.result.level }}</span>
            </td>
            <td>{{ kinds(r.result) }}</td>
            <td class="num">
              <b>{{ shown(r.result.value) }}</b>
              <small v-if="r.result.unmet.length" class="sb__muted" :title="`요구 능력치를 채우면 ${shown(r.result.uncapped)}`">
                ({{ shown(r.result.uncapped) }})
              </small>
            </td>
            <td class="num sb__opt">{{ shown(r.result.intOnly) }}</td>
            <td class="num sb__opt">{{ shown(r.result.faithOnly) }}</td>
            <td class="sb__opt sb__req">{{ requirementText(r.weapon) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="sb__empty" data-testid="ranking-empty">조건에 맞는 촉매가 없습니다.</p>

    <p class="sb__note">
      주문 보정은 표준 변질과 위에서 정한 강화 단계로 계산합니다. 요구 능력치가 모자란 촉매는 60이 되고, 괄호 안은 채웠을 때의
      값입니다. 지력만·신앙만은 지력과 신앙을 둘 다 보정하는 촉매에서 한쪽 능력치만 쓰는 주문의 보정입니다. 촉매별 특정 주문
      강화(예: 운석 지팡이의 중력 마술)는 넣지 않았습니다.
    </p>
  </section>
</template>

<style scoped>
.sb {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sb__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.sb__header--sub {
  margin-top: 6px;
}
.sb__title,
.sb__subtitle {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.sb__equipped {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.sb__item {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.sb__item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font-size: 13px;
}
.sb__slot,
.sb__kind {
  font-size: 11px;
  color: var(--text-faint);
}
.sb__name {
  font-weight: 600;
}
.sb__name small {
  font-weight: 400;
  color: var(--text-muted);
}
.sb__value {
  margin-left: auto;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
.sb__warning {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--danger);
}
.sb__detail {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
}
.sb__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  font-size: 12px;
  color: var(--text-muted);
}
.sb__filters label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sb__select {
  height: 26px;
  font: inherit;
  font-size: 12px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.sb__scroll {
  max-height: 420px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.sb__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.sb__table th,
.sb__table td {
  padding: 5px 8px;
  text-align: left;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.sb__table thead th {
  position: sticky;
  top: 0;
  font-weight: 600;
  color: var(--text-muted);
  background: var(--surface);
}
.sb__table .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.sb__table tr.is-unmet td {
  color: var(--text-faint);
}
.sb__muted {
  color: var(--text-faint);
}
.sb__req {
  color: var(--text-muted);
}
.sb__empty,
.sb__note {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}
.sb__note {
  color: var(--text-faint);
}
@media (max-width: 720px) {
  /* 휴대폰: 촉매 이름이 길어 지력만·신앙만·요구 능력치 열은 숨긴다 */
  .sb__opt {
    display: none;
  }
  .sb__table td:nth-child(2) {
    white-space: normal;
  }
}
</style>
