<script setup lang="ts">
// 계산식 탭: 앱이 쓰는 모든 계산식을 정리한 페이지. 장비·스탯 설정과 무관하게 항상 같은 내용이다.
// 예시 숫자는 고정된 입력으로 실제 계산 함수를 불러서 만든다 (식과 결과가 어긋나지 않게).
import { computed } from 'vue'
import { calculateAttack, correctionGraphValue, CORRECTION_GRAPH_IDS, NO_TWO_HAND_BONUS_NAMES, NO_TWO_HAND_BONUS_TYPES } from '@/data/attackPower'
import { damageNegation, defenseBreakdown, GRAPH, statGraphParams, statGraphValue } from '@/data/defense'
import type { DefenseAttributes } from '@/data/defense'
import { curveAt, curvePieces, curveShape } from '@/data/curves'
import { calculateDamage } from '@/data/damage'
import { combineEffects } from '@/data/effects'
import { BUFFS_BY_ID, ITEMS_BY_ID, WEAPONS } from '@/data/items'
import { AFFINITY_LABELS } from '@/data/labels'
import { itemName, nameLanguage, weaponTypeName } from '@/data/names'
import { TALISMAN_ATTRIBUTE_LABELS } from '@/data/talismanEffects'
import { reinforcementRates } from '@/data/upgrade'
import { EQUIP_LOAD_GRAPH } from '@/data/equipLoad'
import { VITAL_GRAPH, vitalTable, vitalValue } from '@/data/vitals'
import { characterResistances, DISCOVERY_GRAPH, enduranceForRoll, itemDiscovery, RESISTANCE_KEYS, RESISTANCE_SOURCES } from '@/data/character'
import { hitsToKill } from '@/data/damage'
import { RESISTANCE_LABELS } from '@/data/labels'
import { STACK_GROUPS } from '@/data/buffStacking'
import { calculateSpellBuff, SPELL_BUFF_UNMET } from '@/data/spellBuff'
import { AVERAGE_PVE_DEFENSE, AVERAGE_PVE_NEGATION, rankAffinities } from '@/data/optimalAffinity'
import { matchmakingRanges, rangeText, somberToRegular, WEAPON_UPPER_RANGE, weaponLowerRange } from '@/data/matchmaking'
import { NEGATION_LABELS } from '@/data/labels'
import type { BuffItem, WeaponItem } from '@/types'
import { num, statGraphSteps } from './formulas'

/* ---------- 예시 입력 (고정) ---------- */
const LONGSWORD = ITEMS_BY_ID.get('longsword') as WeaponItem
const UCHIGATANA = ITEMS_BY_ID.get('uchigatana') as WeaponItem
const EX_STATS = { strength: 20, dexterity: 20, intelligence: 10, faith: 10, arcane: 10 }
const exAttack = calculateAttack(LONGSWORD, 'Standard', 25, EX_STATS)!
const exPhys = exAttack.details.physical
const exTwoHand = calculateAttack(LONGSWORD, 'Standard', 25, EX_STATS, true)!
const exUnmet = calculateAttack(LONGSWORD, 'Standard', 25, { ...EX_STATS, strength: 8 })!
const exBleed = calculateAttack(UCHIGATANA, 'Blood', 25, { ...EX_STATS, arcane: 30 })!
const exBleedDetail = exBleed.statusDetails.bleed
/** 예시에서 쓴 보정 곡선 값을 숫자 식으로 */
const exPhysCurves = exPhys.terms.map((t) => curveAt(t.graphId!, t.value, 100))
const exBleedCurve = curveAt(exBleedDetail.graphId!, 30, 100)

const EX_ATTRIBUTES: DefenseAttributes = {
  vigor: 40,
  mind: 20,
  endurance: 25,
  strength: 20,
  dexterity: 20,
  intelligence: 10,
  faith: 10,
  arcane: 10,
}
const exDefense = defenseBreakdown(EX_ATTRIBUTES)

const exGraph = statGraphSteps(GRAPH.levelDefense, exDefense.total)
const exGraphCheck = statGraphValue(GRAPH.levelDefense, exDefense.total)

const EX_PROTECTORS = [
  { absorptions: { physical: 10 } as Record<string, number> },
  { absorptions: { physical: 20 } as Record<string, number> },
] as Parameters<typeof damageNegation>[0]
const GOLDEN_VOW = BUFFS_BY_ID.get('spell-golden-vow') as BuffItem
const SHABRIRI = BUFFS_BY_ID.get('spell-howl-of-shabriri') as BuffItem
const exEffects = combineEffects([
  { id: GOLDEN_VOW.id, name: GOLDEN_VOW.name, type: 'spell', effects: GOLDEN_VOW.effects },
  { id: SHABRIRI.id, name: SHABRIRI.name, type: 'spell', effects: SHABRIRI.effects },
])
const exNegation = damageNegation(EX_PROTECTORS, { physical: 0.9 }).physical
const exNegationBuffed = damageNegation(EX_PROTECTORS, { physical: exEffects.damageTaken.physical.multiplier }).physical
const exBuffedAttack = Math.floor(
  (exAttack.damage.physical.base + exAttack.damage.physical.scaling) * exEffects.attack.physical.multiplier,
)

/** 실제 데미지 예시: Longsword 예시 공격력으로 방어력 120 · 경감률 20%인 상대를 때린다 */
const exPhysAttack = exAttack.damage.physical.base + exAttack.damage.physical.scaling
const exDamage = calculateDamage({
  attack: { physical: exPhysAttack, magic: 0, fire: 0, lightning: 0, holy: 0 },
  motionValue: 100,
  defense: { physical: 120, magic: 0, fire: 0, lightning: 0, holy: 0 },
  negation: { physical: 20, strike: 0, slash: 0, pierce: 0, magic: 0, fire: 0, lightning: 0, holy: 0 },
  physicalType: 'Standard',
})
const exDamagePart = exDamage.parts[0]!

/* ---------- 곡선 식 ---------- */
/** 방어력 곡선: 정확한 구간 식 */
const DEFENSE_CURVES = [
  { id: GRAPH.levelDefense, title: '기본 방어력 = ⌊곡선 #102(x)⌋, x = 8개 능력치 합', variable: 'x' },
  { id: GRAPH.strength, title: '물리·타격·참격·관통 = 기본 + ⌊곡선 #130(근력)⌋', variable: '근력' },
  { id: GRAPH.intelligence, title: '마력 = 기본 + ⌊곡선 #132(지력)⌋', variable: '지력' },
  { id: GRAPH.vigor, title: '화염 = 기본 + ⌊곡선 #133(생명력)⌋', variable: '생명력' },
  { id: GRAPH.arcane, title: '신성 = 기본 + ⌊곡선 #135(신비)⌋', variable: '신비' },
].map((c) => ({ ...c, pieces: curvePieces(c.id, 1, c.variable) }))

/** HP·FP·스태미나·장비 중량 곡선: 정확한 구간 식 */
const VITAL_CURVES = [
  { id: VITAL_GRAPH.hp, title: '최대 HP = ⌊곡선 #100(생명력) × HP 배율⌋', variable: '생명력' },
  { id: VITAL_GRAPH.fp, title: '최대 FP = ⌊곡선 #101(정신력) × FP 배율⌋', variable: '정신력' },
  { id: VITAL_GRAPH.stamina, title: '최대 스태미나 = ⌊곡선 #104(지구력) × 스태미나 배율⌋', variable: '지구력' },
  { id: EQUIP_LOAD_GRAPH, title: '최대 장비 중량 = 곡선 #220(지구력) × 장비 중량 배율 (버리지 않음)', variable: '지구력' },
].map((c) => ({ ...c, pieces: curvePieces(c.id, 1, c.variable) }))
const VITAL_ROWS = vitalTable()
const CRIMSON_AMBER = ITEMS_BY_ID.get('crimson-amber-medallion')!
/** 예: 생명력 40, 정신력 20, 지구력 25 */
const exVitals = {
  hp: vitalValue('hp', 40),
  hpRaw: curveAt(VITAL_GRAPH.hp, 40, 1),
  hpBuffed: vitalValue('hp', 40, 1.06),
  fp: vitalValue('fp', 20),
  fpRaw: curveAt(VITAL_GRAPH.fp, 20, 1),
  stamina: vitalValue('stamina', 25),
  staminaRaw: curveAt(VITAL_GRAPH.stamina, 25, 1),
}

/** 상태이상 내성·발견력·구르기 예: 방랑기사 시작 능력치 (커뮤니티 시트 기본값과 같다) */
const EX_VAGABOND = { vigor: 15, mind: 10, endurance: 11, strength: 14, dexterity: 13, intelligence: 9, faith: 9, arcane: 7 }
const exResist = characterResistances(EX_VAGABOND, [])
const RESIST_STAT_LABELS = { vigor: '생명력', endurance: '지구력', mind: '정신력', arcane: '신비' } as Record<string, string>
const exDiscovery = itemDiscovery(EX_VAGABOND.arcane)
const exRoll = { weight: 40, medium: enduranceForRoll(40, 'medium'), light: enduranceForRoll(40, 'light') }

/** 주문 보정 예: 운석 지팡이 +0 지력 60, 황금률의 성인 +10 지력 30 · 신앙 30 */
const METEORITE_STAFF = WEAPONS.find((w) => w.name === 'Meteorite Staff')!
const GOLDEN_ORDER_SEAL = WEAPONS.find((w) => w.name === 'Golden Order Seal')!
const EX_SPELL_STATS = { strength: 12, dexterity: 10, intelligence: 60, faith: 10, arcane: 10 }
const exSpell = calculateSpellBuff(METEORITE_STAFF, 'Standard', 0, EX_SPELL_STATS)!
const exSpellCurves = exSpell.terms.map((t) => curveAt(t.graphId, t.value, 100))
const exSpellUnmet = calculateSpellBuff(METEORITE_STAFF, 'Standard', 0, { ...EX_SPELL_STATS, intelligence: 15 })!
const exHybrid = calculateSpellBuff(GOLDEN_ORDER_SEAL, 'Standard', 10, { ...EX_SPELL_STATS, intelligence: 30, faith: 30 })!

/** 최적 변질 예: 우치가타나 +25, 근력 20 · 기량 20, 상대 방어력 120 · 경감률 0, 참격 */
const exAffinityRows = rankAffinities({
  weapon: UCHIGATANA,
  upgrade: { regular: 25, somber: 10 },
  stats: EX_STATS,
  twoHanded: false,
  motionValue: 100,
  defense: { physical: 120, magic: 120, fire: 120, lightning: 120, holy: 120 },
  negation: { physical: 0, strike: 0, slash: 0, pierce: 0, magic: 0, fire: 0, lightning: 0, holy: 0 },
  physicalType: 'Slash',
})

const AVERAGE_PVE_NEGATION_TEXT = (Object.keys(AVERAGE_PVE_NEGATION) as (keyof typeof AVERAGE_PVE_NEGATION)[])
  .map((t) => `${NEGATION_LABELS[t]} ${AVERAGE_PVE_NEGATION[t]}`)
  .join(' · ')

/** 매칭 범위 예: 레벨 150 · +25, 레벨 9 · +1 */
const exMatch = matchmakingRanges(150, 25)
const exMatchLow = matchmakingRanges(9, 1)
const MATCH_UPGRADE_ROWS = WEAPON_UPPER_RANGE.map((upper, u) => ({ u, lower: weaponLowerRange(u), upper, somber: matchmakingRanges(1, u).somber }))

/** 양손 근력 보너스가 없는 무기군·무기 (이름 언어 설정을 따른다) */
const noTwoHandTypes = computed(() => NO_TWO_HAND_BONUS_TYPES.map(weaponTypeName).join('·'))
const noTwoHandWeapons = computed(() =>
  NO_TWO_HAND_BONUS_NAMES.map((n) => {
    const w = WEAPONS.find((x) => x.name === n)
    return w ? itemName(w) : n
  }).join(', '),
)

/** 효과 항목 이름: 화면 용어(한국어) */
const attr = (a: string) => TALISMAN_ATTRIBUTE_LABELS[a] ?? a

/** 곡선 데이터의 영어 이름을 한국어로: "Default" → 표준, "Catalyst - (무기)" → 촉매 - (무기 이름) */
const CURVE_WORDS: Readonly<Record<string, string>> = { Default: '표준', Magic: '마력', Fire: '화염', Lightning: '벼락', Holy: '신성' }
function curveName(raw: string): string {
  const name = raw.trim()
  if (!name || nameLanguage.value === 'en') return name
  const catalyst = name.match(/^Catalyst\s*-\s*(.*)$/)
  if (catalyst) {
    const w = WEAPONS.find((x) => x.name === catalyst[1])
    return catalyst[1] ? `촉매 - ${w ? itemName(w) : catalyst[1]}` : '촉매'
  }
  return name
    .split(' / ')
    .map((p) => CURVE_WORDS[p] ?? AFFINITY_LABELS[p as keyof typeof AFFINITY_LABELS] ?? p)
    .join(' / ')
}

/** 무기 보정 곡선 #0~#16: 정확한 구간 식 (÷ 100 한 값이 보정 곡선값) */
const WEAPON_CURVES = CORRECTION_GRAPH_IDS.map((id) => ({
  id,
  name: curveShape(id)?.name ?? '',
  pieces: curvePieces(id, 100),
}))

/* ---------- 표 ---------- */
const GRAPH_STATS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 99, 150]
const correctionRows = CORRECTION_GRAPH_IDS.map((id) => ({
  id,
  values: GRAPH_STATS.map((s) => correctionGraphValue(id, s)),
}))

const DEFENSE_GRAPH_ROWS = [
  { id: GRAPH.levelDefense, label: '기본 방어력 (8개 능력치 합)' },
  { id: GRAPH.strength, label: '근력 → 물리·타격·참격·관통' },
  { id: GRAPH.intelligence, label: '지력 → 마력' },
  { id: GRAPH.vigor, label: '생명력 → 화염' },
  { id: GRAPH.arcane, label: '신비 → 신성' },
].map((r) => ({ ...r, g: statGraphParams(r.id)! }))

const UPGRADE_LEVELS = [0, 5, 10, 15, 20, 25]
const SOMBER_LEVELS = [0, 2, 4, 6, 8, 10]
const regularRates = UPGRADE_LEVELS.map((l) => ({ level: l, r: reinforcementRates(0, l)! }))
const somberRates = SOMBER_LEVELS.map((l) => ({ level: l, r: reinforcementRates(2200, l)! }))

const SECTIONS = [
  ['stats', '능력치'],
  ['upgrade', '강화'],
  ['attack', '무기 공격력'],
  ['status', '상태이상'],
  ['defense', '방어력'],
  ['curve', '능력치 곡선'],
  ['negation', '경감률'],
  ['damage', '실제 데미지'],
  ['effects', '탈리스만·버프'],
  ['weight', '무게·강인도'],
  ['vitals', 'HP·FP·스태미나'],
  ['resist', '내성·발견력·구르기'],
  ['spell', '주문 보정'],
  ['affinity', '최적 변질'],
  ['matchmaking', '매칭 범위'],
  ['tables', '참고 표'],
] as const
</script>

<template>
  <article class="fr" aria-label="계산식">
    <header class="fr__header">
      <h2 class="fr__title">계산식</h2>
      <p class="fr__lead">
        이 앱이 쓰는 계산식 전부입니다. 예시는 고정된 값으로 실제
        계산 함수를 돌린 결과라 장비나 스탯 설정에 따라 바뀌지 않습니다. ⌊x⌋는 소수점 버림입니다.
      </p>
      <nav class="fr__toc" aria-label="목차">
        <a v-for="[id, label] in SECTIONS" :key="id" :href="`#fr-${id}`">{{ label }}</a>
      </nav>
    </header>

    <!-- 능력치 -->
    <section id="fr-stats" class="fr__section" data-testid="fr-stats">
      <h3>1. 능력치</h3>
      <div class="fr__formula">룬 레벨 = (생명력 + 정신력 + 지구력 + 근력 + 기량 + 지력 + 신앙 + 신비) − 79</div>
      <div class="fr__formula">보너스 = Σ 장착 탈리스만·켠 버프의 능력치 더하기 효과 (예: 라다곤의 각인 +5)</div>
      <div class="fr__formula">공격력용 능력치 = min(99, max(1, 입력 + 보너스))</div>
      <div class="fr__formula">방어력용 능력치 = 입력 + 보너스 (상한 없음)</div>
      <div class="fr__formula">양손 근력 = min(150, ⌊근력 × 1.5⌋)</div>
      <ul class="fr__notes">
        <li>조건이 붙은 효과와 "중첩 불가"로 빠진 버프의 능력치는 더하지 않습니다.</li>
        <li>
          양손 1.5배는 {{ noTwoHandTypes }}과 일부 무기({{ noTwoHandWeapons }})에는 적용되지 않습니다.
        </li>
      </ul>
      <div class="fr__example">
        예: 근력 20 양손 → ⌊20 × 1.5⌋ = <b>{{ exTwoHand.stats.strength }}</b>
      </div>
    </section>

    <!-- 강화 -->
    <section id="fr-upgrade" class="fr__section" data-testid="fr-upgrade">
      <h3>2. 강화</h3>
      <div class="fr__formula">강화 공격력 = 데이터 공격력 × 공격력 강화 배율[강화 표, 단계]</div>
      <div class="fr__formula">강화 보정 계수 = 데이터 보정 계수 × 보정 강화 배율[강화 표, 단계]</div>
      <div class="fr__formula">가드 경감률 = min(100, 데이터 경감률 × 가드 강화 배율) (소수 첫째 자리 반올림)</div>
      <div class="fr__formula">가드 강도 = ⌊데이터 강도 × 강도 강화 배율⌋</div>
      <div class="fr__formula">보정 수치 = ⌊보정 계수 × 100⌋, 등급 S 175+ · A 140+ · B 90+ · C 60+ · D 25+ · E 1+</div>
      <ul class="fr__notes">
        <li>배율은 +0에도 곱합니다. 표준 변질의 +0 배율은 1이지만 다른 변질은 0.75~0.95라 +0 공격력이 데이터보다 낮습니다.</li>
        <li>
          일반 무기(단석, +25)와 특수 무기(색 잃은 단석, +10)는 단계를 따로 정합니다. 연동하면 특수 = ⌊일반 × 10 / 25⌋, 일반 =
          반올림(특수 × 25 / 10).
        </li>
        <li>강화 표 번호는 무기·변질마다 데이터에 들어 있습니다 (아래 참고 표).</li>
      </ul>
    </section>

    <!-- 공격력 -->
    <section id="fr-attack" class="fr__section" data-testid="fr-attack">
      <h3>3. 무기 공격력</h3>
      <p class="fr__text">물리·마력·화염·벼락·신성 속성마다 따로 계산해서 더합니다.</p>
      <div class="fr__formula">기본값 = 데이터 공격력 × 공격력 강화 배율</div>
      <div class="fr__formula">
        능력치 한 줄 = 보정 계수 × 보정 강화 배율 × 보정 곡선값 × 비율 + (비율 − 1)
      </div>
      <div class="fr__formula">보정 곡선값 = 곡선 #번호(능력치) ÷ 100 — 곡선마다의 정확한 식은 6번</div>
      <div class="fr__formula">보정 배율 = Σ 능력치 줄 (그 속성을 보정하는 능력치만)</div>
      <div class="fr__formula">보정값 = 기본값 × 보정 배율</div>
      <div class="fr__formula">속성 공격력 = 기본값 + 보정값 (화면에는 ⌊⌋)</div>
      <div class="fr__formula">공격력 합계 = ⌊Σ 속성 (기본값 + 보정값)⌋ (속성마다 버리지 않고 더한 뒤 버림)</div>
      <ul class="fr__notes">
        <li>
          어떤 능력치가 그 속성을 보정하는지는 무기 데이터(보정 속성 표)에 정해져 있습니다. 보통 물리는 근력·기량, 마력은 지력,
          화염·신성은 신앙, 벼락은 기량입니다.
        </li>
        <li>비율은 대부분 1이라 줄이 "계수 × 강화 보정 × 곡선"이 됩니다. 일부 무기만 비율과 덮어쓰는 계수가 있습니다.</li>
        <li><b>요구 능력치 미달:</b> 그 속성을 보정하는 능력치 중 하나라도 요구치보다 낮으면 보정 배율 = −0.4 (40% 감소).</li>
        <li><b>음수 규칙:</b> 줄 중에 음수가 있으면 합 대신 가장 작은 값 하나만 보정 배율로 씁니다.</li>
        <li>곡선 번호는 무기·변질마다 데이터에 정해져 있습니다 (표준 #0, 중후 #1, 예리 #2, 상질 #8, 마력·화염·벼락·신성 #4 등). 능력치는 소수점 버림.</li>
      </ul>
      <div class="fr__example" data-testid="fr-attack-example">
        <div class="fr__example-title">예: {{ itemName(LONGSWORD) }} 표준 +25, 근력 20 · 기량 20 (물리)</div>
        <div>기본값 = {{ num(exPhys.raw) }} × {{ num(exPhys.rate) }} = {{ num(exAttack.damage.physical.base) }}</div>
        <div v-for="t in exPhys.terms" :key="t.stat">
          {{ t.stat === 'strength' ? '근력' : '기량' }} 줄 = {{ num(t.coefficient) }} × {{ num(t.scalingRate) }} × {{ num(t.graph) }} =
          {{ num(t.term) }}
          <div class="fr__example-curve">
            곡선 #{{ t.graphId }}({{ t.value }}) = {{ exPhysCurves[exPhys.terms.indexOf(t)]!.expr }} = {{ num(t.graph) }}
          </div>
        </div>
        <div>보정 배율 = {{ exPhys.terms.map((t) => num(t.term)).join(' + ') }} = {{ num(exPhys.multiplier) }}</div>
        <div>보정값 = {{ num(exAttack.damage.physical.base) }} × {{ num(exPhys.multiplier) }} = {{ num(exAttack.damage.physical.scaling) }}</div>
        <div>
          공격력 = ⌊{{ num(exAttack.damage.physical.base) }} + {{ num(exAttack.damage.physical.scaling) }}⌋ =
          <b>{{ exAttack.total }}</b>
        </div>
        <div class="fr__example-sub">
          근력이 8이면 (요구 10) 보정 배율 −0.4 → ⌊{{ num(exUnmet.damage.physical.base) }} × 0.6⌋ = <b>{{ exUnmet.total }}</b>
        </div>
      </div>
    </section>

    <!-- 상태이상 -->
    <section id="fr-status" class="fr__section" data-testid="fr-status">
      <h3>4. 상태이상 축적치</h3>
      <div class="fr__formula">기본값 = 강화 단계의 상태이상 값 (피 변질처럼 단계마다 정해진 값)</div>
      <div class="fr__formula">
        출혈·독·수면·발광 = ⌊기본값 + 기본값 × 신비 계수 × 보정 강화 배율 × 보정 곡선값(신비)⌋
      </div>
      <div class="fr__formula">동상·부패·죽음 등 = 기본값 (보정 없음)</div>
      <ul class="fr__notes">
        <li>신비가 요구치보다 낮으면 보정 배율 −0.4.</li>
        <li>신비 보정이 없는 무기는 신비 계수가 0이라 기본값 그대로입니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-status-example">
        <div class="fr__example-title">예: {{ itemName(UCHIGATANA) }} 피 +25, 신비 30 (출혈)</div>
        <div>
          보정 배율 = {{ num(exBleedDetail.coefficient) }} × {{ num(exBleedDetail.scalingRate) }} × {{ num(exBleedDetail.graph) }} =
          {{ num(exBleedDetail.multiplier) }}
          <div class="fr__example-curve">
            곡선 #{{ exBleedDetail.graphId }}(30) = {{ exBleedCurve.expr }} = {{ num(exBleedCurve.value) }}
          </div>
        </div>
        <div>
          출혈 = ⌊{{ num(exBleed.status.bleed.base) }} + {{ num(exBleed.status.bleed.base) }} × {{ num(exBleedDetail.multiplier) }}⌋ =
          <b>{{ Math.floor(exBleed.status.bleed.base + exBleed.status.bleed.scaling) }}</b>
        </div>
      </div>
    </section>

    <!-- 방어력 -->
    <section id="fr-defense" class="fr__section" data-testid="fr-defense">
      <h3>5. 방어력</h3>
      <div v-for="c in DEFENSE_CURVES" :key="c.id" class="fr__curve" :data-testid="`fr-defense-curve-${c.id}`">
        <div class="fr__formula">{{ c.title }}</div>
        <div v-for="(piece, i) in c.pieces" :key="i" class="fr__piece">
          <span class="fr__piece-range">{{ piece.range }}</span>
          <span class="fr__piece-expr">{{ piece.expr }}</span>
        </div>
      </div>
      <div class="fr__formula">벼락 = 기본</div>
      <ul class="fr__notes">
        <li>방어력용 능력치(탈리스만·버프 포함, 99 상한 없음)를 씁니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-defense-example">
        <div class="fr__example-title">예: 생명력 40 · 정신력 20 · 지구력 25 · 근력 20 · 기량 20 · 지력 10 · 신앙 10 · 신비 10</div>
        <div>
          능력치 합 = {{ exDefense.total }} → 기본 = ⌊{{ curveAt(GRAPH.levelDefense, exDefense.total).expr }} = {{
            num(exDefense.baseRaw)
          }}⌋ = {{ exDefense.base }}
        </div>
        <div>
          물리 = {{ exDefense.base }} + ⌊{{ curveAt(GRAPH.strength, 20).expr }} = {{ num(exDefense.bonus.physical!.raw) }}⌋ = <b>{{ exDefense.defense.physical }}</b> · 마력 =
          {{ exDefense.base }} + ⌊{{ num(exDefense.bonus.magic!.raw) }}⌋ = <b>{{ exDefense.defense.magic }}</b> · 화염 =
          {{ exDefense.base }} + ⌊{{ num(exDefense.bonus.fire!.raw) }}⌋ = <b>{{ exDefense.defense.fire }}</b> · 벼락 =
          <b>{{ exDefense.defense.lightning }}</b>
        </div>
      </div>
    </section>

    <!-- 곡선 -->
    <section id="fr-curve" class="fr__section" data-testid="fr-curve">
      <h3>6. 능력치 곡선</h3>
      <p class="fr__text">곡선마다 구간 경계 stage 5개, 경계에서의 값 grow 5개, 구간 곡률 adj가 있습니다.</p>
      <div class="fr__formula">x가 들어가는 구간 [stageᵢ, stageᵢ₊₁)을 찾는다 (마지막 stage 이상이면 growₘₐₓ)</div>
      <div class="fr__formula">t = (x − stageᵢ) / (stageᵢ₊₁ − stageᵢ)</div>
      <div class="fr__formula">곡률 adj ≥ 0: c = t^adj · adj &lt; 0: c = 1 − (1 − t)^(−adj)</div>
      <div class="fr__formula">값 = growᵢ + (growᵢ₊₁ − growᵢ) × c</div>
      <div class="fr__example" data-testid="fr-curve-example">
        <div class="fr__example-title">예: 곡선 #102, x = {{ exDefense.total }}</div>
        <div>
          구간 [{{ exGraph.start }}, {{ exGraph.end }}), t = ({{ exDefense.total }} − {{ exGraph.start }}) / ({{ exGraph.end }} −
          {{ exGraph.start }}) = {{ num(exGraph.t) }}
        </div>
        <div>c = {{ num(exGraph.t) }}^{{ num(exGraph.adj) }} = {{ num(exGraph.curved) }}</div>
        <div>
          값 = {{ num(exGraph.from) }} + ({{ num(exGraph.to) }} − {{ num(exGraph.from) }}) × {{ num(exGraph.curved) }} =
          <b>{{ num(exGraphCheck) }}</b>
        </div>
      </div>
      <h4 class="fr__subtitle">무기 보정 곡선 (#0~#16, 보정 곡선값 = 아래 식)</h4>
      <p class="fr__text">같은 구간 식에 곡선 데이터의 숫자를 넣은 것입니다 (보정 곡선 표와 오차 10⁻⁹ 이하). x = 능력치.</p>
      <div class="fr__curve-grid" data-testid="fr-weapon-curves">
        <div v-for="c in WEAPON_CURVES" :key="c.id" class="fr__curve">
          <div class="fr__curve-title">
            #{{ c.id }}<span v-if="curveName(c.name)" class="fr__curve-name">{{ curveName(c.name) }}</span>
          </div>
          <div v-for="(piece, i) in c.pieces" :key="i" class="fr__piece">
            <span class="fr__piece-range">{{ piece.range }}</span>
            <span class="fr__piece-expr">{{ piece.expr }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 경감률 -->
    <section id="fr-negation" class="fr__section" data-testid="fr-negation">
      <h3>7. 피해 경감률</h3>
      <div class="fr__formula">경감률(%) = 100 × (1 − Π(1 − 방어구 경감률 / 100) × 받는 피해 배율)</div>
      <ul class="fr__notes">
        <li>방어구끼리는 더하지 않고 "남는 피해"를 곱합니다. 같은 10%라도 많이 낄수록 효과가 줄어듭니다.</li>
        <li>받는 피해 배율은 탈리스만·버프의 경감 효과로 정해집니다 (아래 9번). 피해가 늘면 경감률이 음수가 될 수 있습니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-negation-example">
        <div class="fr__example-title">예: 물리 경감 10%와 20% 방어구, {{ itemName(GOLDEN_VOW) }}(받는 피해 ×0.9)</div>
        <div>100 × (1 − 0.9 × 0.8 × 0.9) = <b>{{ num(exNegation, 3) }}%</b></div>
        <div class="fr__example-sub">
          + {{ itemName(SHABRIRI) }}(×1.3)까지: 100 × (1 − 0.9 × 0.8 × {{ num(exEffects.damageTaken.physical.multiplier) }}) =
          <b>{{ num(exNegationBuffed, 3) }}%</b>
        </div>
      </div>
    </section>

    <!-- 실제 데미지 -->
    <section id="fr-damage" class="fr__section" data-testid="fr-damage">
      <h3>8. 실제 데미지</h3>
      <p class="fr__text">장비 화면 "실제 데미지"에서 상대 방어력·경감률을 넣어 계산합니다. 속성마다 따로 계산해서 더합니다.</p>
      <div class="fr__formula">공격 = 속성 공격력 × 모션 값 / 100 × 버프 공격력 배율</div>
      <div class="fr__formula">r = 공격 / 상대 방어력</div>
      <div class="fr__curve">
        <div class="fr__formula">방어 배율 f(r)</div>
        <div class="fr__piece"><span class="fr__piece-range">r ≥ 8</span><span class="fr__piece-expr">0.9</span></div>
        <div class="fr__piece">
          <span class="fr__piece-range">2.5 ≤ r &lt; 8</span><span class="fr__piece-expr">0.9 − 0.2 × ((8 − r) / 5.5)²</span>
        </div>
        <div class="fr__piece">
          <span class="fr__piece-range">1 ≤ r &lt; 2.5</span><span class="fr__piece-expr">0.7 − 0.3 × ((2.5 − r) / 1.5)²</span>
        </div>
        <div class="fr__piece">
          <span class="fr__piece-range">0.125 ≤ r &lt; 1</span><span class="fr__piece-expr">0.1 + 0.3 × ((r − 0.125) / 0.875)²</span>
        </div>
        <div class="fr__piece"><span class="fr__piece-range">r &lt; 0.125</span><span class="fr__piece-expr">0.1</span></div>
      </div>
      <div class="fr__formula">속성 피해 = 공격 × f(r) × (1 − 상대 경감률 / 100)</div>
      <div class="fr__formula">피해 = ⌊Σ 속성 피해⌋</div>
      <ul class="fr__notes">
        <li>물리 피해는 공격 종류(기본·타격·참격·관통)에 맞는 경감률을 씁니다. 방어력은 물리 하나입니다.</li>
        <li>모션 값은 공격 동작마다의 배율입니다 (약공격 100% 등). 반격·약점 부위·패리 치명타 배율은 넣지 않았습니다.</li>
        <li>상대가 젖어 있으면(비·물) 한 단계마다 화염 피해 ×0.9, 벼락 피해 ×1.1을 곱합니다 (최대 2단계).</li>
        <li>
          상대 HP를 넣으면: 몇 대 = ⌈HP ÷ 피해⌉, 유효 HP = HP × 공격 합 ÷ 피해 (방어·경감까지 넣은 실제 체력). 예: HP 1450, 피해
          {{ exDamage.total }} → {{ hitsToKill(1450, exDamage.total) }}대.
        </li>
      </ul>
      <div class="fr__example" data-testid="fr-damage-example">
        <div class="fr__example-title">예: 위 {{ itemName(LONGSWORD) }} 물리 공격 {{ num(exPhysAttack) }}, 상대 방어력 120 · 경감률 20%</div>
        <div>r = {{ num(exPhysAttack) }} / 120 = {{ num(exDamagePart.ratio) }} ({{ exDamagePart.step.range }})</div>
        <div>f = {{ exDamagePart.step.expr }} = {{ num(exDamagePart.multiplier) }}</div>
        <div>
          피해 = ⌊{{ num(exPhysAttack) }} × {{ num(exDamagePart.multiplier) }} × (1 − 20/100)⌋ = ⌊{{ num(exDamagePart.damage) }}⌋ =
          <b>{{ exDamage.total }}</b>
        </div>
      </div>
    </section>

    <!-- 효과 -->
    <section id="fr-effects" class="fr__section" data-testid="fr-effects">
      <h3>9. 탈리스만·버프 효과</h3>
      <div class="fr__formula">공격력 배율 = Π 공격력 효과 (곱연산)</div>
      <div class="fr__formula">받는 피해 배율 = Π (2 − 경감 효과)</div>
      <div class="fr__formula">더하기 효과 (능력치 등) = Σ 효과</div>
      <div class="fr__formula">버프 후 공격력 = ⌊Σ 속성 (기본값 + 보정값) × 그 속성 공격력 배율⌋</div>
      <ul class="fr__notes">
        <li>"{{ attr('Attack Power') }}"은 모든 속성에, "{{ attr('Physical Attack Power') }}" 등은 그 속성에만 곱합니다.</li>
        <li>
          경감 효과가 붙는 속성: 물리·타격·참격 = {{ attr('Absorption') }} + {{ attr('Physical Absorption') }}, 관통 = 여기에
          {{ attr('Pierce Absorption') }}, 마력·화염·벼락·신성 = {{ attr('Absorption') }} + 그 속성 {{ attr('Absorption') }} +
          {{ attr('Elemental Absorption') }}.
        </li>
        <li>PvP를 고르면 PvP 수치가 있는 효과는 그 값을 씁니다.</li>
        <li>조건이 붙은 효과(점프 공격 시, HP가 낮을 때 등)는 항상 켜져 있지 않아 합계에서 뺍니다.</li>
        <li>
          중첩 불가: 같은 묶음의 버프는 나중에 켠 것만 적용합니다 —
          <template v-for="(g, i) in STACK_GROUPS" :key="g.id">{{ i ? ', ' : '' }}{{ g.label }}</template>, 같은 이름의 버프(주문판·전회판).
        </li>
      </ul>
      <div class="fr__example" data-testid="fr-effects-example">
        <div class="fr__example-title">예: {{ itemName(GOLDEN_VOW) }} + {{ itemName(SHABRIRI) }}</div>
        <div>
          공격력 = {{ exEffects.attack.physical.parts.map((p) => num(p.value)).join(' × ') }} =
          <b>×{{ num(exEffects.attack.physical.multiplier) }}</b> (+{{ num((exEffects.attack.physical.multiplier - 1) * 100, 2) }}%)
        </div>
        <div>
          받는 피해 = (2 − 1.1) × (2 − 0.7) = {{ exEffects.damageTaken.physical.parts.map((p) => num(p.value)).join(' × ') }} =
          <b>×{{ num(exEffects.damageTaken.physical.multiplier) }}</b>
        </div>
        <div class="fr__example-sub">
          {{ itemName(LONGSWORD) }} 예시(물리 {{ num(exAttack.damage.physical.base + exAttack.damage.physical.scaling) }})에 적용: ⌊{{
            num(exAttack.damage.physical.base + exAttack.damage.physical.scaling)
          }}
          × {{ num(exEffects.attack.physical.multiplier) }}⌋ = <b>{{ exBuffedAttack }}</b>
        </div>
      </div>
    </section>

    <!-- 무게 -->
    <section id="fr-weight" class="fr__section" data-testid="fr-weight">
      <h3>10. 무게·강인도</h3>
      <div class="fr__formula">무게 = Σ 장착한 무기·방어구·탈리스만 무게 (소수 첫째 자리까지 표시)</div>
      <div class="fr__formula">강인도 = ⌊Σ 장착한 방어구 강인도⌋</div>
    </section>

    <!-- HP·FP·스태미나·장비 중량 -->
    <section id="fr-vitals" class="fr__section" data-testid="fr-vitals">
      <h3>11. HP·FP·스태미나·장비 중량</h3>
      <div v-for="c in VITAL_CURVES" :key="c.id" class="fr__curve" :data-testid="`fr-vital-curve-${c.id}`">
        <div class="fr__formula">{{ c.title }}</div>
        <div v-for="(piece, i) in c.pieces" :key="i" class="fr__piece">
          <span class="fr__piece-range">{{ piece.range }}</span>
          <span class="fr__piece-expr">{{ piece.expr }}</span>
        </div>
      </div>
      <ul class="fr__notes">
        <li>
          능력치는 탈리스만·버프를 더한 최종 능력치(최대 99)를 씁니다. 배율은 "{{ attr('Maximum Health') }}", "{{
            attr('Maximum Focus')
          }}", "{{ attr('Maximum Stamina') }}", "{{ attr('Maximum Equip Load') }}" 효과를 곱한 값입니다 (예: {{ itemName(CRIMSON_AMBER) }} HP ×1.06).
        </li>
        <li>장비 중량 단계: 무게 / 최대 장비 중량이 30% 미만 가벼움, 70% 미만 보통, 100% 미만 무거움, 그 이상 중량 과다.</li>
        <li>아래 표의 HP·FP·스태미나는 배율 없이(×1) 계산한 값이고, 1~99 모두 게임 데이터와 같습니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-vitals-example">
        <div class="fr__example-title">예: 생명력 40 · 정신력 20 · 지구력 25</div>
        <div>HP = ⌊{{ exVitals.hpRaw.expr }} = {{ num(exVitals.hpRaw.value) }}⌋ = <b>{{ exVitals.hp }}</b> ({{ itemName(CRIMSON_AMBER) }} ×1.06이면 ⌊{{ num(exVitals.hpRaw.value * 1.06) }}⌋ = {{ exVitals.hpBuffed }})</div>
        <div>FP = ⌊{{ exVitals.fpRaw.expr }} = {{ num(exVitals.fpRaw.value) }}⌋ = <b>{{ exVitals.fp }}</b></div>
        <div>스태미나 = ⌊{{ exVitals.staminaRaw.expr }} = {{ num(exVitals.staminaRaw.value) }}⌋ = <b>{{ exVitals.stamina }}</b></div>
      </div>

      <details class="fr__details" open>
        <summary>능력치 1~99 표 (옆의 작은 숫자는 바로 앞 능력치보다 늘어난 양)</summary>
        <div class="fr__scroll fr__scroll--tall">
          <table class="fr__table" data-testid="fr-vitals-table">
            <thead>
              <tr>
                <th class="num">능력치</th>
                <th class="num">HP (생명력)</th>
                <th class="num">FP (정신력)</th>
                <th class="num">스태미나 (지구력)</th>
                <th class="num">장비 중량 (지구력)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in VITAL_ROWS" :key="r.stat">
                <th class="num">{{ r.stat }}</th>
                <td class="num">{{ r.hp }} <small class="fr__gain">+{{ r.gain.hp }}</small></td>
                <td class="num">{{ r.fp }} <small class="fr__gain">+{{ r.gain.fp }}</small></td>
                <td class="num">{{ r.stamina }} <small class="fr__gain">+{{ r.gain.stamina }}</small></td>
                <td class="num">{{ r.equipLoad.toFixed(1) }} <small class="fr__gain">+{{ r.gain.equipLoad.toFixed(1) }}</small></td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>

    <!-- 상태이상 내성·발견력·구르기 -->
    <section id="fr-resist" class="fr__section" data-testid="fr-resist">
      <h3>12. 상태이상 내성·아이템 발견력·구르기</h3>
      <div class="fr__formula">내성 = ⌊레벨 곡선(8개 능력치 합) + 능력치 곡선(해당 능력치)⌋ + Σ 방어구 내성 + Σ 탈리스만·버프</div>
      <div class="fr__scroll">
        <table class="fr__table">
          <thead>
            <tr>
              <th>내성</th>
              <th>막는 상태이상</th>
              <th>레벨 곡선</th>
              <th>능력치 곡선</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="k in RESISTANCE_KEYS" :key="k">
              <th>{{ RESISTANCE_LABELS[k] }}</th>
              <td>{{ { immunity: '독·부패', robustness: '출혈·동상', focus: '수면·발광', vitality: '즉사' }[k] }}</td>
              <td>#{{ RESISTANCE_SOURCES[k].levelGraph }}</td>
              <td>#{{ RESISTANCE_SOURCES[k].statGraph }} ({{ RESIST_STAT_LABELS[RESISTANCE_SOURCES[k].stat] }})</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="fr__formula">아이템 발견력 = 곡선 #{{ DISCOVERY_GRAPH }}(신비) × 100 + Σ "{{ attr('Item Discovery') }}" 효과</div>
      <div class="fr__formula">필요 지구력 = 무게 &lt; 곡선 #220(지구력) × 장비 중량 배율 × 단계 비율(가벼움 0.3 · 보통 0.7) 이 되는 가장 작은 지구력</div>
      <div class="fr__formula">강인도 = ⌊Σ 방어구 강인도 × Π 강인도 배율⌋ (예: 황소 탈리스만 ×1.333)</div>
      <ul class="fr__notes">
        <li>레벨 곡선은 방어력과 같이 8개 능력치 합을, 능력치 곡선은 탈리스만·버프를 더한 능력치를 씁니다.</li>
        <li>"조건이 붙은 효과"(예: 성배병을 마실 때 내성 증가)는 항상 켜져 있지 않아 더하지 않습니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-resist-example">
        <div class="fr__example-title">예: 방랑기사 시작 능력치 (8개 합 {{ Object.values(EX_VAGABOND).reduce((a, b) => a + b, 0) }}), 방어구 없음</div>
        <div>
          <template v-for="(k, i) in RESISTANCE_KEYS" :key="k">{{ i ? ' · ' : '' }}{{ RESISTANCE_LABELS[k] }} <b>{{ exResist[k].total }}</b></template>
        </div>
        <div>발견력 = {{ num(exDiscovery / 100) }} × 100 = <b>{{ Math.floor(exDiscovery + 1e-9) }}</b> (신비 {{ EX_VAGABOND.arcane }})</div>
        <div>
          무게 {{ exRoll.weight }}: 보통 구르기 지구력 <b>{{ exRoll.medium ?? '불가' }}</b> · 가벼운 구르기 지구력
          <b>{{ exRoll.light ?? '불가' }}</b>
        </div>
      </div>
    </section>

    <!-- 주문 보정 -->
    <section id="fr-spell" class="fr__section" data-testid="fr-spell">
      <h3>13. 주문 보정</h3>
      <p class="fr__text">지팡이·성인(과 마술을 쓰는 카리아 마술검)의 주문 보정입니다. 마술·기도 공격력은 주문 모션 값 × 주문 보정 ÷ 100입니다.</p>
      <div class="fr__formula">능력치 한 줄 = 보정 계수 × 보정 강화 배율 × 마력 보정 곡선값(능력치)</div>
      <div class="fr__formula">주문 보정 = 100 + 100 × Σ 능력치 줄 (마력을 보정하는 능력치만)</div>
      <div class="fr__formula">요구 능력치 미달: 주문 보정 = 100 × (1 − {{ num(-SPELL_BUFF_UNMET) }}) = {{ 100 * (1 + SPELL_BUFF_UNMET) }}</div>
      <div class="fr__formula">지력만 = 100 + 100 × 지력 줄 · 신앙만 = 100 + 100 × 신앙 줄</div>
      <ul class="fr__notes">
        <li>무기 공격력의 마력 속성과 같은 보정 속성 표·곡선을 씁니다 (곡선 번호는 촉매마다 다릅니다, 6번).</li>
        <li>지력·신앙을 둘 다 보정하는 촉매(황금률의 성인, 죽음의 왕자의 지팡이 등)에서 한쪽 능력치만 쓰는 주문은 지력만·신앙만 값을 씁니다.</li>
        <li>양손으로 들면 근력 1.5배가 들어갑니다. 화면에는 소수점을 버린 값을 보여 줍니다.</li>
        <li>최적 촉매 순위는 모든 촉매를 표준 변질·설정한 강화 단계로 계산해 높은 순으로 늘어놓습니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-spell-example">
        <div class="fr__example-title">예: {{ itemName(METEORITE_STAFF) }} +0, 지력 60</div>
        <div v-for="(t, i) in exSpell.terms" :key="t.stat">
          {{ t.stat === 'strength' ? '근력' : '지력' }} 줄 = {{ num(t.coefficient) }} × {{ num(t.scalingRate) }} × {{ num(t.graph) }} = {{ num(t.term) }}
          <div class="fr__example-curve">곡선 #{{ t.graphId }}({{ t.value }}) = {{ exSpellCurves[i]!.expr }} = {{ num(t.graph) }}</div>
        </div>
        <div>
          주문 보정 = 100 + 100 × ({{ exSpell.terms.map((t) => num(t.term)).join(' + ') }}) = {{ num(exSpell.value) }} →
          <b>{{ Math.floor(exSpell.value + 1e-9) }}</b>
        </div>
        <div class="fr__example-sub">지력이 15면 (요구 18) → <b>{{ exSpellUnmet.value }}</b></div>
        <div class="fr__example-sub">
          {{ itemName(GOLDEN_ORDER_SEAL) }} +10, 지력 30 · 신앙 30 → 주문 보정 <b>{{ Math.floor(exHybrid.value + 1e-9) }}</b> · 지력만
          {{ Math.floor(exHybrid.intOnly + 1e-9) }} · 신앙만 {{ Math.floor(exHybrid.faithOnly + 1e-9) }}
        </div>
      </div>
    </section>

    <!-- 최적 변질 -->
    <section id="fr-affinity" class="fr__section" data-testid="fr-affinity">
      <h3>14. 최적 변질</h3>
      <p class="fr__text">스탯 화면 "최적 변질"에서 무기 하나를 변질마다 계산해 실제 피해가 큰 순으로 늘어놓습니다.</p>
      <div class="fr__formula">변질마다: 공격력 = 3번 식 (그 변질의 수치·강화 배율·보정 곡선, 지금 능력치·강화 단계·잡기)</div>
      <div class="fr__formula">피해 = 8번 식 (모션 값, 상대 방어력·경감률, 물리 공격 종류, 버프·젖음)</div>
      <div class="fr__formula">순위: 피해 큰 순 (같으면 공격력 큰 순) · 공격력 순을 고르면 그 반대</div>
      <ul class="fr__notes">
        <li>강화 단계는 스탯 화면 설정을 그 변질의 최대 강화까지 씁니다. 변질할 수 없는 무기는 표준 하나만 나옵니다.</li>
        <li>요구 능력치가 모자란 변질은 그 속성 공격력이 40% 줄어든 값으로 계산합니다 (3번).</li>
        <li>
          순위는 소수점을 버리기 전 피해로 매깁니다. 공격력이 높아도 상대 방어력·경감률에 따라 순위가 바뀝니다 (속성이 나뉘면
          속성마다 방어 배율 f(r)이 낮아집니다).
        </li>
        <li>
          "평균 PvE"는 방어력 {{ AVERAGE_PVE_DEFENSE }}(모든 속성), 경감률
          {{ AVERAGE_PVE_NEGATION_TEXT }}%입니다.
        </li>
        <li>상태이상 축적치는 순위에 넣지 않습니다.</li>
      </ul>
      <div class="fr__example" data-testid="fr-affinity-example">
        <div class="fr__example-title">예: {{ itemName(UCHIGATANA) }} +25, 근력 20 · 기량 20 · 지력·신앙·신비 10, 상대 방어력 120 · 경감률 0, 참격</div>
        <div v-for="(r, i) in exAffinityRows.slice(0, 4)" :key="r.affinity">
          {{ i + 1 }}. {{ AFFINITY_LABELS[r.affinity] }}: 공격력 {{ r.attack.total }} → 피해 <b>{{ r.damage.total }}</b>
        </div>
        <div class="fr__example-sub">
          … {{ exAffinityRows.length }}. {{ AFFINITY_LABELS[exAffinityRows[exAffinityRows.length - 1]!.affinity] }}: 공격력
          {{ exAffinityRows[exAffinityRows.length - 1]!.attack.total }} → 피해 {{ exAffinityRows[exAffinityRows.length - 1]!.damage.total }}
        </div>
      </div>
    </section>

    <!-- 매칭 범위 -->
    <section id="fr-matchmaking" class="fr__section" data-testid="fr-matchmaking">
      <h3>15. 매칭 범위</h3>
      <p class="fr__text">
        스탯 화면 "매칭 범위"입니다. 레벨 L은 1~713, 강화는 가진 무기 중 가장 높은 일반 강화 단계(특수 무기는 ⌊단계 × 2.5⌋)입니다.
      </p>
      <div class="fr__formula">소환 사인 — 내가 소환: L × 0.9 − 10 ~ L × 1.1 + 10 · 나를 소환: (L − 10) ÷ 1.1 ~ (L + 10) ÷ 0.9</div>
      <div class="fr__formula">암호 반지 — 위 식에서 10 대신 15</div>
      <div class="fr__formula">소환 범위는 최소 1, 최대 305 · L ≥ 306이면 306 ~ 713</div>
      <div class="fr__formula">침입 — 내가 침입: L × 0.9 ~ L × 1.1 + 20 · 나에게 침입: (L − 20) ÷ 1.1 ~ L ÷ 0.9</div>
      <div class="fr__formula">침입 범위는 최소 1, 최대 300 · L ≥ 301이면 301 ~ 713</div>
      <div class="fr__formula">콜로세움 = 소환 사인 두 범위를 합친 것 (작은 하한 ~ 큰 상한)</div>
      <div class="fr__formula">무기 특수 하한 = ⌈일반 하한 × 0.4⌉ · 특수 상한 = ⌊(일반 상한 + 0.5) × 0.4⌋</div>
      <ul class="fr__notes">
        <li>
          화면 값은 반올림합니다. 소환 사인·침입은 "내가"의 상한에서 0.01을 빼고, "나를"의 하한에 0.05를 더한 뒤 반올림합니다. 암호
          반지와 콜로세움은 그대로 반올림합니다.
        </li>
        <li>암호 반지 범위는 검증되지 않은 값입니다.</li>
        <li>
          무기 강화 범위의 상한은 아래 표의 값이고, 하한은 상한이 그 단계인 첫 단계입니다 (없으면 상한이 그 단계 + 1인 첫 단계, 그것도
          없으면 0). +0은 표의 +0 줄을 씁니다.
        </li>
      </ul>
      <div class="fr__example" data-testid="fr-matchmaking-example">
        <div class="fr__example-title">예: 레벨 150 · +25</div>
        <div>
          소환 사인: 150 × 0.9 − 10 = 125 ~ 150 × 1.1 + 10 = 175 → 내가 <b>{{ rangeText(exMatch.summon.summoning) }}</b> · 나를
          (140 ÷ 1.1 ~ 160 ÷ 0.9) <b>{{ rangeText(exMatch.summon.summonedBy) }}</b>
        </div>
        <div>암호 반지: 내가 {{ rangeText(exMatch.cipherRing.summoning) }} · 나를 {{ rangeText(exMatch.cipherRing.summonedBy) }}</div>
        <div>
          침입: 150 × 0.9 = 135 ~ 150 × 1.1 + 20 = 185 → 내가 <b>{{ rangeText(exMatch.invasion.invading) }}</b> · 나에게 (130 ÷ 1.1 ~ 150 ÷
          0.9) <b>{{ rangeText(exMatch.invasion.invadedBy) }}</b>
        </div>
        <div>콜로세움 {{ rangeText(exMatch.colosseum) }} · 무기 +{{ rangeText(exMatch.weapon) }} · 특수 +{{ rangeText(exMatch.somber) }}</div>
        <div class="fr__example-sub">
          레벨 9 · +1: 소환 {{ rangeText(exMatchLow.summon.summoning) }} / {{ rangeText(exMatchLow.summon.summonedBy) }} · 침입
          {{ rangeText(exMatchLow.invasion.invading) }} / {{ rangeText(exMatchLow.invasion.invadedBy) }} · 무기 +{{ rangeText(exMatchLow.weapon) }}
          · 특수 +{{ rangeText(exMatchLow.somber) }} · 특수 +4 무기 = 일반 +{{ somberToRegular(4) }}
        </div>
      </div>
      <details class="fr__details">
        <summary>무기 강화 범위 표 (일반 0~25)</summary>
        <div class="fr__scroll">
          <table class="fr__table" data-testid="fr-matchmaking-table">
            <thead>
              <tr>
                <th>내 강화</th>
                <th class="num">일반 범위</th>
                <th class="num">특수 범위</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in MATCH_UPGRADE_ROWS" :key="r.u">
                <td>+{{ r.u }}</td>
                <td class="num">+{{ r.lower }} ~ +{{ r.upper }}</td>
                <td class="num">+{{ r.somber.min }} ~ +{{ r.somber.max }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>

    <!-- 표 -->
    <section id="fr-tables" class="fr__section" data-testid="fr-tables">
      <h3>16. 참고 표</h3>

      <details class="fr__details" open>
        <summary>강화 배율 (일반 무기 강화 표 0)</summary>
        <div class="fr__scroll">
          <table class="fr__table">
            <thead>
              <tr>
                <th>단계</th>
                <th v-for="x in regularRates" :key="x.level" class="num">+{{ x.level }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>공격력 배율</th>
                <td v-for="x in regularRates" :key="x.level" class="num">{{ num(x.r.damage.physical) }}</td>
              </tr>
              <tr>
                <th>근력·기량 보정 배율</th>
                <td v-for="x in regularRates" :key="x.level" class="num">{{ num(x.r.scaling.strength) }}</td>
              </tr>
              <tr>
                <th>지력·신앙·신비 보정 배율</th>
                <td v-for="x in regularRates" :key="x.level" class="num">{{ num(x.r.scaling.intelligence) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      <details class="fr__details">
        <summary>강화 배율 (특수 무기 강화 표 2200)</summary>
        <div class="fr__scroll">
          <table class="fr__table">
            <thead>
              <tr>
                <th>단계</th>
                <th v-for="x in somberRates" :key="x.level" class="num">+{{ x.level }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>공격력 배율</th>
                <td v-for="x in somberRates" :key="x.level" class="num">{{ num(x.r.damage.physical) }}</td>
              </tr>
              <tr>
                <th>근력 보정 배율</th>
                <td v-for="x in somberRates" :key="x.level" class="num">{{ num(x.r.scaling.strength) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      <details class="fr__details">
        <summary>무기 보정 곡선 값 (능력치별)</summary>
        <div class="fr__scroll">
          <table class="fr__table" data-testid="fr-correction-table">
            <thead>
              <tr>
                <th>곡선</th>
                <th v-for="s in GRAPH_STATS" :key="s" class="num">{{ s }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in correctionRows" :key="row.id">
                <th>#{{ row.id }}</th>
                <td v-for="(v, i) in row.values" :key="i" class="num">{{ num(v, 3) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      <details class="fr__details">
        <summary>방어력 곡선 구간 값</summary>
        <div class="fr__scroll">
          <table class="fr__table">
            <thead>
              <tr>
                <th>곡선</th>
                <th>쓰임</th>
                <th>stage</th>
                <th>grow</th>
                <th>adj</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in DEFENSE_GRAPH_ROWS" :key="row.id">
                <th>#{{ row.id }}</th>
                <td>{{ row.label }}</td>
                <td>{{ row.g.stage.join(' · ') }}</td>
                <td>{{ row.g.grow.map((v) => num(v)).join(' · ') }}</td>
                <td>{{ row.g.adj.map((v) => num(v)).join(' · ') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>
  </article>
</template>

<style scoped>
.fr {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fr__header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}
.fr__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.fr__lead {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}
.fr__toc {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 12px;
}
.fr__toc a {
  color: var(--text-muted);
  text-decoration: none;
}
.fr__toc a:hover {
  color: var(--text);
  text-decoration: underline;
}
.fr__section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 0;
  border-bottom: 1px solid var(--border);
}
.fr__section:last-child {
  border-bottom: none;
}
.fr__section h3 {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
}
.fr__text {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}
.fr__formula {
  padding: 6px 10px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px;
  background: var(--muted-surface);
  border-radius: 6px;
  overflow-wrap: anywhere;
}
.fr__subtitle {
  margin: 10px 0 0;
  font-size: 13px;
  font-weight: 600;
}
.fr__curve {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.fr__curve-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
  gap: 10px 16px;
}
.fr__curve-title {
  font-size: 12.5px;
  font-weight: 600;
}
.fr__curve-name {
  margin-left: 6px;
  font-weight: normal;
  color: var(--text-faint);
}
.fr__piece {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  padding: 1px 10px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}
.fr__piece-range {
  min-width: 128px;
  color: var(--text-muted);
}
.fr__piece-expr {
  overflow-wrap: anywhere;
}
.fr__example-curve {
  padding-left: 14px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11.5px;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.fr__notes {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 12.5px;
  color: var(--text-muted);
}
.fr__notes li + li {
  margin-top: 2px;
}
.fr__example {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
  padding: 8px 12px;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--border);
  border-left: 3px solid var(--border-strong);
  border-radius: 6px;
}
.fr__example-title {
  margin-bottom: 2px;
  font-size: 12px;
  color: var(--text-muted);
}
.fr__example-sub {
  margin-top: 4px;
  color: var(--text-muted);
}
.fr__details {
  margin-top: 6px;
  font-size: 12.5px;
}
.fr__details summary {
  cursor: pointer;
  color: var(--text-muted);
}
.fr__details summary:hover {
  color: var(--text);
}
.fr__scroll {
  margin-top: 6px;
  overflow-x: auto;
}
.fr__scroll--tall {
  max-height: 460px;
  overflow-y: auto;
}
.fr__scroll--tall thead th {
  position: sticky;
  top: 0;
  background: var(--surface);
}
.fr__gain {
  margin-left: 2px;
  font-size: 10px;
  color: var(--text-faint);
}
.fr__table {
  border-collapse: collapse;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.fr__table th,
.fr__table td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  font-weight: normal;
  white-space: nowrap;
}
.fr__table thead th {
  color: var(--text-muted);
}
.fr__table tbody th {
  color: var(--text-muted);
}
.fr__table .num {
  text-align: right;
}
</style>
