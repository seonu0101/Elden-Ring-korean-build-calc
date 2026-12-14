<script setup lang="ts">
// 빌드 만들기: 태생·능력치·장비·강화·변질·버프를 직접 골라 빌드를 만들거나, 저장한 빌드를 고친다.
// 오른쪽에 계산 결과(레벨·HP·장비 중량·공격력…)가 바로 보인다.
import { computed } from 'vue'
import { buildMetrics, WEAPON_SLOT_LABELS } from '@/data/buildMetrics'
import {
  draftToBuild,
  setDraftAttribute,
  setDraftClass,
  talismanConflictSlots,
  type BuildDraft,
} from '@/data/buildDraft'
import { EQUIP_LOAD_ROLL_LABELS } from '@/data/equipLoad'
import { BUFFS, BUFFS_BY_ID, PROTECTORS, TALISMANS, WEAPONS } from '@/data/items'
import { AFFINITY_LABELS } from '@/data/labels'
import { itemName, nameLanguage } from '@/data/names'
import { STARTING_CLASSES } from '@/data/startingClasses'
import { MAX_REGULAR_LEVEL, MAX_SOMBER_LEVEL, regularFromSomber, somberFromRegular } from '@/data/upgrade'
import { availableAffinities } from '@/features/weaponTable/weaponTable'
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, minimumAttributes } from '@/stores/stats'
import { PROTECTOR_TYPES } from '@/types'
import type { AffinityName, ProtectorType, WeaponItem } from '@/types'
import ItemPicker from './ItemPicker.vue'

const props = defineProps<{ draft: BuildDraft; editing: string | null }>()
const emit = defineEmits<{ save: []; cancel: []; 'start-empty': []; 'start-calc': [] }>()

const d = props.draft

const PROTECTOR_LABELS: Record<ProtectorType, string> = { Head: '머리', Body: '몸통', Arms: '팔', Legs: '다리' }
const armorByType = Object.fromEntries(
  PROTECTOR_TYPES.map((t) => [t, PROTECTORS.filter((p) => p.protectorType === t)]),
) as Record<ProtectorType, typeof PROTECTORS>

const minimums = computed(() => minimumAttributes(d.startingClass))
const metrics = computed(() => buildMetrics(draftToBuild(d, 'preview', 0)))
const conflicts = computed(() => new Set(talismanConflictSlots(d)))

function numberFrom(event: Event): number {
  const v = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(v) ? v : 0
}

function weaponAt(i: number): WeaponItem | null {
  const w = WEAPONS.find((x) => x.id === d.weapons[i])
  return w ?? null
}

function affinitiesFor(i: number): AffinityName[] {
  const w = weaponAt(i)
  return w ? availableAffinities(w) : ['Standard']
}

function setWeapon(i: number, id: string | null) {
  d.weapons[i] = id
  // 그 무기에 없는 변질이면 표준으로
  if (!affinitiesFor(i).includes(d.affinities[i]!)) d.affinities[i] = 'Standard'
}

function setRegular(v: number) {
  d.upgradeRegular = Math.min(MAX_REGULAR_LEVEL, Math.max(0, Math.round(v)))
  if (d.upgradeLinked) d.upgradeSomber = somberFromRegular(d.upgradeRegular)
}
function setSomber(v: number) {
  d.upgradeSomber = Math.min(MAX_SOMBER_LEVEL, Math.max(0, Math.round(v)))
  if (d.upgradeLinked) d.upgradeRegular = regularFromSomber(d.upgradeSomber)
}

function addBuff(id: string | null) {
  if (id && BUFFS_BY_ID.has(id) && !d.buffs.selected.includes(id)) d.buffs.selected.push(id)
}
function removeBuff(id: string) {
  d.buffs.selected = d.buffs.selected.filter((x) => x !== id)
}

const level = computed(() => metrics.value.level)
const canSave = computed(() => conflicts.value.size === 0)

function weaponMetric(i: number) {
  return metrics.value.weapons.find((w) => w.slot === WEAPON_SLOT_LABELS[i])
}
</script>

<template>
  <div class="editor" data-testid="build-editor">
    <datalist id="planner-weapons">
      <option v-for="w in WEAPONS" :key="w.id" :value="itemName(w)" />
    </datalist>
    <datalist v-for="t in PROTECTOR_TYPES" :id="`planner-armor-${t}`" :key="t">
      <option v-for="p in armorByType[t]" :key="p.id" :value="itemName(p)" />
    </datalist>
    <datalist id="planner-talismans">
      <option v-for="t in TALISMANS" :key="t.id" :value="itemName(t)" />
    </datalist>
    <datalist id="planner-buffs">
      <option v-for="b in BUFFS" :key="b.id" :value="itemName(b)" />
    </datalist>

    <div class="editor__form">
      <header class="editor__top">
        <h2 class="editor__title">{{ editing ? '빌드 고치기' : '새 빌드 만들기' }}</h2>
        <div class="editor__starts">
          <button type="button" class="btn" data-testid="editor-empty" @click="emit('start-empty')">빈 빌드로 시작</button>
          <button type="button" class="btn" data-testid="editor-from-calc" @click="emit('start-calc')">계산기 상태로 시작</button>
        </div>
      </header>

      <section class="block">
        <div class="row2">
          <label class="lbl">
            이름
            <input v-model="d.name" class="inp" maxlength="60" placeholder="빌드 이름" data-testid="editor-name" />
          </label>
          <label class="lbl">
            태생
            <select
              class="inp"
              data-testid="editor-class"
              :value="d.startingClass ?? ''"
              @change="setDraftClass(d, ($event.target as HTMLSelectElement).value || null)"
            >
              <option value="">태생 없음 (최소 1)</option>
              <option v-for="c in STARTING_CLASSES" :key="c.id" :value="c.id">
                {{ nameLanguage === 'ko' ? c.nameKo : c.name }} (레벨 {{ c.level }})
              </option>
            </select>
          </label>
        </div>
        <label class="lbl">
          메모
          <textarea v-model="d.note" class="inp inp--area" rows="2" placeholder="메모 (선택)" />
        </label>
      </section>

      <section class="block">
        <h3 class="block__title">능력치 <span class="muted">레벨 {{ level }}</span></h3>
        <div class="attrs">
          <label v-for="key in ATTRIBUTE_KEYS" :key="key" class="attr">
            <span>{{ ATTRIBUTE_LABELS[key] }}</span>
            <input
              type="number"
              class="inp inp--num"
              :min="minimums[key]"
              max="99"
              :value="d.attributes[key]"
              :data-testid="`editor-attr-${key}`"
              @change="setDraftAttribute(d, key, numberFrom($event)); ($event.target as HTMLInputElement).value = String(d.attributes[key])"
            />
            <small v-if="metrics.bonus[key]" class="attr__bonus">+{{ metrics.bonus[key] }}</small>
          </label>
        </div>
      </section>

      <section class="block">
        <h3 class="block__title">무기</h3>
        <div class="opts">
          <label class="lbl lbl--inline">
            일반 강화 +
            <input type="number" class="inp inp--num" min="0" :max="MAX_REGULAR_LEVEL" :value="d.upgradeRegular" @change="setRegular(numberFrom($event))" />
          </label>
          <label class="lbl lbl--inline">
            특수 강화 +
            <input type="number" class="inp inp--num" min="0" :max="MAX_SOMBER_LEVEL" :value="d.upgradeSomber" @change="setSomber(numberFrom($event))" />
          </label>
          <label class="lbl lbl--inline"><input v-model="d.upgradeLinked" type="checkbox" /> 강화 단계 함께 맞추기</label>
          <label class="lbl lbl--inline"><input v-model="d.twoHanded" type="checkbox" data-testid="editor-two-handed" /> 양손 잡기</label>
        </div>
        <div class="slots">
          <div v-for="(label, i) in WEAPON_SLOT_LABELS" :key="label" class="slot">
            <span class="slot__label">{{ label }}</span>
            <ItemPicker
              :model-value="d.weapons[i] ?? null"
              :items="WEAPONS"
              list-id="planner-weapons"
              :testid="`editor-weapon-${i}`"
              @update:model-value="setWeapon(i, $event)"
            />
            <select v-model="d.affinities[i]" class="inp slot__aff" :disabled="affinitiesFor(i).length < 2" aria-label="변질">
              <option v-for="a in affinitiesFor(i)" :key="a" :value="a">{{ AFFINITY_LABELS[a] }}</option>
            </select>
            <span class="slot__ar" :class="{ 'slot__ar--unmet': weaponMetric(i)?.unmet }" :title="weaponMetric(i)?.unmet ? '요구 능력치 부족' : ''">
              {{ weaponMetric(i) ? `${weaponMetric(i)!.attack} (+${weaponMetric(i)!.level})` : '' }}
            </span>
          </div>
        </div>
      </section>

      <section class="block">
        <h3 class="block__title">방어구</h3>
        <div class="slots">
          <div v-for="t in PROTECTOR_TYPES" :key="t" class="slot slot--simple">
            <span class="slot__label">{{ PROTECTOR_LABELS[t] }}</span>
            <ItemPicker v-model="d.armor[t]" :items="armorByType[t]" :list-id="`planner-armor-${t}`" :testid="`editor-armor-${t}`" />
          </div>
        </div>
      </section>

      <section class="block">
        <h3 class="block__title">탈리스만</h3>
        <div class="slots">
          <div v-for="(_, i) in d.talismans" :key="i" class="slot slot--simple">
            <span class="slot__label">T{{ i + 1 }}</span>
            <ItemPicker
              :model-value="d.talismans[i] ?? null"
              @update:model-value="d.talismans[i] = $event"
              :items="TALISMANS"
              list-id="planner-talismans"
              :invalid="conflicts.has(i)"
              :testid="`editor-talisman-${i}`"
            />
          </div>
        </div>
        <p v-if="conflicts.size" class="warn" data-testid="editor-conflict">
          같은 탈리스만이나 함께 낄 수 없는 탈리스만이 있습니다 (빨간 칸).
        </p>
      </section>

      <section class="block">
        <h3 class="block__title">버프</h3>
        <div class="buffs">
          <span v-for="id in d.buffs.selected" :key="id" class="chip">
            {{ itemName(BUFFS_BY_ID.get(id)!) }}
            <button type="button" aria-label="빼기" @click="removeBuff(id)">×</button>
          </span>
          <span v-if="!d.buffs.selected.length" class="muted">없음</span>
        </div>
        <div class="opts">
          <div class="buffs__pick">
            <ItemPicker :model-value="null" :items="BUFFS" list-id="planner-buffs" placeholder="버프 이름으로 추가" @update:model-value="addBuff" />
          </div>
          <label class="lbl lbl--inline"><input v-model="d.buffs.pvp" type="checkbox" /> PvP 수치</label>
        </div>
      </section>

      <footer class="editor__actions">
        <button type="button" class="primary" :disabled="!canSave" data-testid="editor-save" @click="emit('save')">
          {{ editing ? '고친 내용 저장' : '목록에 저장' }}
        </button>
        <button v-if="editing" type="button" class="btn" @click="emit('cancel')">취소</button>
      </footer>
    </div>

    <aside class="editor__preview" aria-label="계산 결과" data-testid="editor-preview">
      <h3 class="block__title">계산 결과</h3>
      <dl class="stats">
        <dt>레벨</dt>
        <dd data-testid="preview-level">{{ metrics.level }}</dd>
        <dt>HP</dt>
        <dd data-testid="preview-hp">{{ metrics.hp }}</dd>
        <dt>FP</dt>
        <dd>{{ metrics.fp }}</dd>
        <dt>스태미나</dt>
        <dd>{{ metrics.stamina }}</dd>
        <dt>장비 중량</dt>
        <dd>
          {{ metrics.equipLoad.weight.toFixed(1) }} / {{ metrics.equipLoad.max.toFixed(1) }}
          <small class="muted own-line">{{ metrics.equipLoad.percent.toFixed(1) }}% · {{ EQUIP_LOAD_ROLL_LABELS[metrics.equipLoad.roll] }}</small>
        </dd>
        <dt>강인도</dt>
        <dd>{{ metrics.poise }}</dd>
        <dt>발견력</dt>
        <dd>{{ metrics.discovery }}</dd>
      </dl>
      <p class="muted small">
        빌드 계산기 장비 화면과 같은 계산입니다. 공격력은 버프를 곱하기 전 값입니다. 자세한 비교는 "빌드 비교"에서 볼 수 있습니다.
      </p>
    </aside>
  </div>
</template>

<style scoped>
.editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: 32px;
  align-items: start;
}
.editor__form {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.editor__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.editor__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.editor__starts {
  display: flex;
  gap: 6px;
}
.block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.block__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.row2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.lbl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-muted);
}
.lbl--inline {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}
.inp {
  box-sizing: border-box;
  height: 30px;
  padding: 0 8px;
  font: inherit;
  font-size: 12.5px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.inp--area {
  height: auto;
  padding: 6px 8px;
  resize: vertical;
}
.inp--num {
  width: 60px;
  font-variant-numeric: tabular-nums;
}
.attrs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px 12px;
}
.attr {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.attr span {
  width: 3.2em;
}
.attr__bonus {
  color: var(--success);
}
.opts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.slots {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.slot {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 90px 80px;
  align-items: center;
  gap: 8px;
}
.slot--simple {
  grid-template-columns: 36px minmax(0, 1fr);
}
.slot__label {
  font-size: 11.5px;
  color: var(--text-muted);
}
.slot__ar {
  font-size: 12px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.slot__ar--unmet {
  color: var(--danger);
}
.buffs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.buffs__pick {
  width: 260px;
  max-width: 100%;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px 2px 10px;
  font-size: 12px;
  background: var(--muted-surface);
  border-radius: 999px;
}
.chip button {
  padding: 0 4px;
  color: var(--text-faint);
  background: transparent;
  border: none;
  cursor: pointer;
}
.warn {
  margin: 0;
  font-size: 12px;
  color: var(--danger);
}
.editor__actions {
  display: flex;
  gap: 8px;
}
.primary {
  padding: 6px 14px;
  font-size: 12.5px;
  color: var(--accent-text);
  background: var(--accent);
  border: none;
  border-radius: 6px;
  cursor: pointer;
}
.primary:disabled {
  opacity: 0.4;
  cursor: default;
}
.editor__preview {
  position: sticky;
  top: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.stats {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  margin: 0;
  font-size: 13px;
}
.stats dt {
  color: var(--text-muted);
}
.stats dd {
  margin: 0;
  white-space: nowrap;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.muted {
  font-weight: normal;
  color: var(--text-muted);
}
.own-line {
  display: block;
}
.small {
  margin: 0;
  font-size: 11px;
}
@media (max-width: 720px) {
  .editor {
    grid-template-columns: minmax(0, 1fr);
  }
  .editor__preview {
    position: static;
    order: -1;
  }
  .attrs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .row2 {
    grid-template-columns: minmax(0, 1fr);
  }
  .slot {
    grid-template-columns: 36px minmax(0, 1fr) 80px;
  }
  .slot__ar {
    grid-column: 2 / -1;
  }
}
</style>
