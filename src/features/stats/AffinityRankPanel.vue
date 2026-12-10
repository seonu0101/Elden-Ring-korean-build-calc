<script setup lang="ts">
// 스탯 화면의 최적 변질: 무기 하나를 변질마다 계산해서 상대에게 주는 실제 피해 순으로 보여 준다.
import { computed, reactive, ref, watch } from 'vue'
import { DAMAGE_CALC_STORAGE_KEY, MAX_WET_STACKS, PHYSICAL_ATTACK_LABELS, PHYSICAL_ATTACK_TYPES, wetMultipliers } from '@/data/damage'
import type { PhysicalAttackType } from '@/data/damage'
import { AFFINITY_LABELS, DAMAGE_LABELS, NEGATION_LABELS, STAT_LABELS } from '@/data/labels'
import { itemName } from '@/data/names'
import { AFFINITY_RANK_STORAGE_KEY, AVERAGE_PVE_DEFENSE, AVERAGE_PVE_NEGATION, rankAffinities } from '@/data/optimalAffinity'
import type { AffinitySort } from '@/data/optimalAffinity'
import { num } from '@/features/formulas/formulas'
import { useBuffsStore } from '@/stores/buffs'
import { useStatsStore } from '@/stores/stats'
import { DAMAGE_TYPES, NEGATION_TYPES } from '@/types'
import type { DamageType, NegationType, WeaponItem } from '@/types'

const props = defineProps<{
  /** 고를 수 있는 무기 (장착 무기와 직접 고른 무기) */
  options: { key: string; label: string; weapon: WeaponItem }[]
}>()

interface Settings {
  physicalType: PhysicalAttackType
  motionValue: number
  applyBuffs: boolean
  wet: number
  sort: AffinitySort
  defense: Record<DamageType, number>
  negation: Record<NegationType, number>
}

const DEFAULTS: Settings = {
  physicalType: 'Standard',
  motionValue: 100,
  applyBuffs: true,
  wet: 0,
  sort: 'damage',
  defense: Object.fromEntries(DAMAGE_TYPES.map((d) => [d, 100])) as Record<DamageType, number>,
  negation: Object.fromEntries(NEGATION_TYPES.map((t) => [t, 0])) as Record<NegationType, number>,
}

function finite(v: unknown, fallback: number) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** 저장된 값 읽기 (실제 데미지 계산기와 같은 모양이라 그쪽 값도 이 함수로 읽는다) */
function readSaved(key: string): Partial<Settings> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Settings>
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

function apply(out: Settings, raw: Partial<Settings>) {
  if (raw.physicalType && raw.physicalType in PHYSICAL_ATTACK_TYPES) out.physicalType = raw.physicalType
  out.motionValue = Math.max(0, finite(raw.motionValue, out.motionValue))
  if (typeof raw.applyBuffs === 'boolean') out.applyBuffs = raw.applyBuffs
  out.wet = Math.max(0, Math.min(MAX_WET_STACKS, finite(raw.wet, out.wet)))
  if (raw.sort === 'damage' || raw.sort === 'attack') out.sort = raw.sort
  for (const d of DAMAGE_TYPES) out.defense[d] = finite(raw.defense?.[d], out.defense[d])
  for (const t of NEGATION_TYPES) out.negation[t] = finite(raw.negation?.[t], out.negation[t])
}

const settings = reactive<Settings>(structuredClone(DEFAULTS))
apply(settings, readSaved(AFFINITY_RANK_STORAGE_KEY))
watch(
  settings,
  (v) => {
    try {
      localStorage.setItem(AFFINITY_RANK_STORAGE_KEY, JSON.stringify(v))
    } catch {
      // 저장소를 쓸 수 없으면 기억하지 않는다
    }
  },
  { deep: true },
)

const stats = useStatsStore()
const buffs = useBuffsStore()

const selectedKey = ref('')
const selected = computed(() => props.options.find((o) => o.key === selectedKey.value) ?? props.options[0] ?? null)
/** 고른 무기가 목록에서 빠지면 첫 무기를 보여 준다 */
const weaponKey = computed({
  get: () => selected.value?.key ?? '',
  set: (v: string) => (selectedKey.value = v),
})

/** 무기가 바뀌면, 그 무기에 없는 공격 종류는 무기의 첫 공격 종류로 */
const weaponAttackTypes = computed(
  () => (selected.value?.weapon.attackTypes ?? []).filter((t): t is PhysicalAttackType => t in PHYSICAL_ATTACK_TYPES),
)
watch(
  weaponAttackTypes,
  (types) => {
    if (types.length && !types.includes(settings.physicalType)) settings.physicalType = types[0]!
  },
  { immediate: true },
)

const hasBuff = computed(() => DAMAGE_TYPES.some((d) => buffs.summary.attack[d].multiplier !== 1))

const rows = computed(() => {
  const w = selected.value?.weapon
  if (!w) return []
  return rankAffinities({
    weapon: w,
    upgrade: stats.upgrade,
    stats: stats.combatStats,
    twoHanded: stats.twoHanded,
    sort: settings.sort,
    attackMultiplier: settings.applyBuffs
      ? Object.fromEntries(DAMAGE_TYPES.map((d) => [d, buffs.summary.attack[d].multiplier]))
      : undefined,
    motionValue: settings.motionValue,
    defense: settings.defense,
    negation: settings.negation,
    physicalType: settings.physicalType,
    takenMultiplier: wetMultipliers(settings.wet),
  })
})

const best = computed(() => rows.value[0] ?? null)

/** 공격력 속성 나눔 (물리/마력/화염/벼락/신성, 0은 빼고) */
function split(row: (typeof rows.value)[number]) {
  return DAMAGE_TYPES.filter((d) => row.attack.damage[d].base)
    .map((d) => `${DAMAGE_LABELS[d]} ${Math.floor(row.attack.damage[d].base + row.attack.damage[d].scaling)}`)
    .join(' · ')
}

function unmetText(row: (typeof rows.value)[number]) {
  return `요구 능력치 부족: ${row.attack.unmet.map((k) => STAT_LABELS[k]).join(', ')} (해당 속성 40% 감소)`
}

function fromDamageCalc() {
  apply(settings, readSaved(DAMAGE_CALC_STORAGE_KEY))
}

function averagePve() {
  for (const d of DAMAGE_TYPES) settings.defense[d] = AVERAGE_PVE_DEFENSE
  Object.assign(settings.negation, AVERAGE_PVE_NEGATION)
}

function resetInputs() {
  Object.assign(settings.defense, DEFAULTS.defense)
  Object.assign(settings.negation, DEFAULTS.negation)
  settings.motionValue = DEFAULTS.motionValue
  settings.wet = 0
}

function setNumber(target: Record<string, number>, key: string, event: Event) {
  const v = Number((event.target as HTMLInputElement).value)
  target[key] = Number.isFinite(v) ? v : 0
}
</script>

<template>
  <section class="ar" aria-label="최적 변질" data-testid="affinity-rank">
    <header class="ar__header">
      <h3 class="ar__title">최적 변질</h3>
      <div class="ar__actions">
        <button
          type="button"
          class="btn"
          title="장비 화면 실제 데미지에 넣은 상대 값·모션 값 가져오기"
          data-testid="affinity-from-damage"
          @click="fromDamageCalc"
        >
          실제 데미지 값
        </button>
        <button
          type="button"
          class="btn"
          title="보스·일반 적 평균 방어력과 경감률"
          data-testid="affinity-pve"
          @click="averagePve"
        >
          평균 PvE
        </button>
        <button type="button" class="btn" data-testid="affinity-reset" @click="resetInputs">초기화</button>
      </div>
    </header>

    <p v-if="!options.length" class="ar__empty">무기를 장착하거나 위에서 무기를 골라 주세요.</p>
    <template v-else>
      <div class="ar__controls">
        <label class="ar__field ar__field--wide">
          <span>무기</span>
          <select v-model="weaponKey" class="ar__input" data-testid="affinity-weapon">
            <option v-for="o in options" :key="o.key" :value="o.key">{{ o.label }} {{ itemName(o.weapon) }}</option>
          </select>
        </label>
        <label class="ar__field">
          <span>물리 공격 종류</span>
          <select v-model="settings.physicalType" class="ar__input" data-testid="affinity-physical-type">
            <option v-for="(label, t) in PHYSICAL_ATTACK_LABELS" :key="t" :value="t">
              {{ label }}{{ weaponAttackTypes.includes(t) ? '' : ' (이 무기 아님)' }}
            </option>
          </select>
        </label>
        <label class="ar__field">
          <span>모션 값 %</span>
          <input
            type="number"
            class="ar__input ar__num"
            min="0"
            step="1"
            :value="settings.motionValue"
            data-testid="affinity-motion"
            @change="settings.motionValue = Math.max(0, Number(($event.target as HTMLInputElement).value) || 0)"
          />
        </label>
        <label class="ar__field">
          <span>상대 젖음</span>
          <select v-model.number="settings.wet" class="ar__input">
            <option :value="0">없음</option>
            <option :value="1">1단계</option>
            <option :value="2">2단계</option>
          </select>
        </label>
        <label class="ar__field">
          <span>순위</span>
          <select v-model="settings.sort" class="ar__input" data-testid="affinity-sort">
            <option value="damage">실제 피해</option>
            <option value="attack">공격력</option>
          </select>
        </label>
        <label class="ar__check">
          <input v-model="settings.applyBuffs" type="checkbox" />
          버프 적용{{ hasBuff ? '' : ' (켠 버프 없음)' }}
        </label>
      </div>

      <details class="ar__target">
        <summary>
          상대 방어력·경감률
          <small>
            (방어력 {{ DAMAGE_TYPES.map((d) => num(settings.defense[d], 1)).join('/') }})
          </small>
        </summary>
        <div class="ar__grid" role="group" aria-label="상대 방어력">
          <span class="ar__grid-title">상대 방어력</span>
          <label v-for="d in DAMAGE_TYPES" :key="d" class="ar__cell">
            <span>{{ DAMAGE_LABELS[d] }}</span>
            <input
              type="number"
              class="ar__input ar__num"
              min="0"
              :value="settings.defense[d]"
              :data-testid="`affinity-defense-${d}`"
              @change="setNumber(settings.defense, d, $event)"
            />
          </label>
        </div>
        <div class="ar__grid" role="group" aria-label="상대 경감률">
          <span class="ar__grid-title">상대 경감률 %</span>
          <label v-for="t in NEGATION_TYPES" :key="t" class="ar__cell">
            <span>{{ NEGATION_LABELS[t] }}</span>
            <input
              type="number"
              class="ar__input ar__num"
              step="0.1"
              :value="settings.negation[t]"
              :data-testid="`affinity-negation-${t}`"
              @change="setNumber(settings.negation, t, $event)"
            />
          </label>
        </div>
      </details>

      <p v-if="best && rows.length > 1" class="ar__best" data-testid="affinity-best">
        가장 좋은 변질: <b>{{ AFFINITY_LABELS[best.affinity] }}</b> (피해 {{ best.damage.total }} · 공격력
        {{ best.attack.total }})
      </p>
      <p v-else-if="rows.length === 1" class="ar__best" data-testid="affinity-fixed">
        이 무기는 변질할 수 없습니다 (표준만).
      </p>

      <div class="ar__scroll">
        <table class="ar__table" data-testid="affinity-table">
          <thead>
            <tr>
              <th class="num">#</th>
              <th>변질</th>
              <th class="num">피해</th>
              <th class="num">공격력</th>
              <th class="ar__opt">속성별 공격력</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(r, i) in rows"
              :key="r.affinity"
              :class="{ 'is-best': i === 0, 'is-unmet': r.attack.unmet.length }"
              :data-testid="`affinity-row-${r.affinity}`"
            >
              <td class="num">{{ i + 1 }}</td>
              <td>
                {{ AFFINITY_LABELS[r.affinity] }} <small class="ar__muted">+{{ r.attack.level }}</small>
                <small
                  v-if="r.attack.unmet.length"
                  class="ar__warn"
                  :title="unmetText(r)"
                  >요구 부족</small
                >
              </td>
              <td class="num"><b>{{ r.damage.total }}</b></td>
              <td class="num">{{ r.attack.total }}</td>
              <td class="ar__opt ar__split">{{ split(r) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="ar__note">
        변질마다 위의 능력치·강화 단계·잡기로 공격력을 계산하고, 실제 데미지와 같은 식으로 상대에게 주는 피해를 구합니다
        (피해 = Σ 공격 × f(공격 ÷ 방어력) × (1 − 경감률/100)). 상태이상 축적치·마법 강화·반격은 넣지 않았습니다.
      </p>
    </template>
  </section>
</template>

<style scoped>
.ar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ar__header {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
  justify-content: space-between;
}
.ar__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.ar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.ar__empty,
.ar__note {
  margin: 0;
  font-size: 11px;
  color: var(--text-faint);
}
.ar__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: flex-end;
}
.ar__field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11px;
  color: var(--text-muted);
  min-width: 0;
}
.ar__field--wide {
  max-width: 100%;
}
.ar__input {
  height: 28px;
  padding: 0 6px;
  font: inherit;
  font-size: 12.5px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  min-width: 0;
  max-width: 100%;
}
.ar__num {
  width: 72px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.ar__check {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  font-size: 12px;
  color: var(--text-muted);
}
.ar__target {
  font-size: 12px;
  color: var(--text-muted);
}
.ar__target summary {
  cursor: pointer;
}
.ar__target small {
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
}
.ar__grid {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 6px 8px;
  margin-top: 8px;
}
.ar__grid-title {
  width: 100%;
  font-size: 12px;
}
.ar__cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11px;
  color: var(--text-faint);
}
.ar__cell .ar__num {
  width: 64px;
}
.ar__best {
  margin: 0;
  font-size: 13px;
}
.ar__scroll {
  overflow-x: auto;
}
.ar__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.ar__table th,
.ar__table td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  white-space: nowrap;
}
.ar__table th {
  font-size: 11px;
  font-weight: normal;
  color: var(--text-muted);
}
.ar__table .num {
  text-align: right;
}
.ar__table tr.is-best td {
  background: var(--muted-surface);
}
.ar__table tr.is-unmet td {
  color: var(--text-muted);
}
.ar__muted {
  color: var(--text-faint);
}
.ar__warn {
  margin-left: 4px;
  font-size: 10.5px;
  color: var(--danger);
}
.ar__split {
  font-size: 11.5px;
  color: var(--text-muted);
}
/* 모바일: 속성별 공격력 칸을 숨기고 표를 좁게 (PC는 그대로) */
@media (max-width: 720px) {
  .ar__opt {
    display: none;
  }
  .ar__table th,
  .ar__table td {
    padding: 4px 3px;
  }
  .ar__cell .ar__num {
    width: 56px;
  }
}
</style>
