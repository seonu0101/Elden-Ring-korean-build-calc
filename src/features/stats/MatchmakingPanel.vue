<script setup lang="ts">
// 스탯 화면의 매칭 범위: 레벨과 무기 최대 강화 단계로 소환·침입·콜로세움에서 만날 수 있는 상대를 보여 준다.
import { computed, ref } from 'vue'
import { MAX_MATCH_LEVEL, MAX_MATCH_UPGRADE, matchmakingRanges, rangeText, somberToRegular } from '@/data/matchmaking'
import { useStatsStore } from '@/stores/stats'

const stats = useStatsStore()

/** 기본값: 스탯 화면의 레벨, 강화 설정 중 높은 쪽 (특수는 ⌊× 2.5⌋) */
const myLevel = computed(() => stats.runeLevel)
const myUpgrade = computed(() =>
  Math.min(MAX_MATCH_UPGRADE, Math.max(stats.upgradeRegular, somberToRegular(stats.upgradeSomber))),
)

/** 직접 넣은 값 (null이면 내 값을 따른다) */
const levelInput = ref<number | null>(null)
const upgradeInput = ref<number | null>(null)
const level = computed(() => levelInput.value ?? myLevel.value)
const upgrade = computed(() => upgradeInput.value ?? myUpgrade.value)
const isMine = computed(() => levelInput.value === null && upgradeInput.value === null)

const result = computed(() => matchmakingRanges(level.value, upgrade.value))

function numberFrom(event: Event) {
  const v = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(v) ? v : 0
}

function useMine() {
  levelInput.value = null
  upgradeInput.value = null
}
</script>

<template>
  <section class="mm" aria-label="매칭 범위" data-testid="matchmaking">
    <header class="mm__header">
      <h3 class="mm__title">매칭 범위</h3>
      <button v-if="!isMine" type="button" class="btn" data-testid="matchmaking-mine" @click="useMine">내 값으로</button>
    </header>

    <div class="mm__inputs">
      <label class="mm__field">
        레벨
        <input
          type="number"
          class="mm__input"
          min="1"
          :max="MAX_MATCH_LEVEL"
          :value="level"
          data-testid="matchmaking-level"
          @change="levelInput = numberFrom($event)"
        />
      </label>
      <label class="mm__field" title="가지고 있는 무기 중 가장 높은 강화 단계 (특수 무기는 ⌊단계 × 2.5⌋)">
        최대 강화 +
        <input
          type="number"
          class="mm__input"
          min="0"
          :max="MAX_MATCH_UPGRADE"
          :value="upgrade"
          data-testid="matchmaking-upgrade"
          @change="upgradeInput = numberFrom($event)"
        />
      </label>
    </div>

    <table class="mm__table" data-testid="matchmaking-table">
      <thead>
        <tr>
          <th></th>
          <th class="num">내가 만날 수 있는</th>
          <th class="num">나를 만날 수 있는</th>
        </tr>
      </thead>
      <tbody>
        <tr data-testid="matchmaking-summon">
          <th scope="row">소환 사인</th>
          <td class="num">{{ rangeText(result.summon.summoning) }}</td>
          <td class="num">{{ rangeText(result.summon.summonedBy) }}</td>
        </tr>
        <tr data-testid="matchmaking-cipher">
          <th scope="row">암호 반지 <small class="mm__muted">(검증 안 됨)</small></th>
          <td class="num">{{ rangeText(result.cipherRing.summoning) }}</td>
          <td class="num">{{ rangeText(result.cipherRing.summonedBy) }}</td>
        </tr>
        <tr data-testid="matchmaking-invasion">
          <th scope="row">침입</th>
          <td class="num">{{ rangeText(result.invasion.invading) }}</td>
          <td class="num">{{ rangeText(result.invasion.invadedBy) }}</td>
        </tr>
        <tr data-testid="matchmaking-colosseum">
          <th scope="row">콜로세움</th>
          <td class="num" colspan="2">{{ rangeText(result.colosseum) }}</td>
        </tr>
        <tr data-testid="matchmaking-weapon">
          <th scope="row">무기 강화</th>
          <td class="num" colspan="2">
            일반 +{{ rangeText(result.weapon) }} · 특수 +{{ rangeText(result.somber) }}
          </td>
        </tr>
      </tbody>
    </table>
    <p class="mm__note">
      소환·침입은 레벨, "내가"는 내가 소환하거나 침입할 때 상대 레벨, "나를"은 나를 소환하거나 나에게 침입할 수 있는 상대
      레벨입니다. 무기 강화는 레벨 범위와 함께 맞아야 하는 상대의 최대 강화 단계입니다.
    </p>
  </section>
</template>

<style scoped>
.mm {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.mm__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
}
.mm__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.mm__inputs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.mm__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.mm__input {
  width: 64px;
  height: 28px;
  padding: 0 6px;
  font: inherit;
  font-size: 13px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  font-variant-numeric: tabular-nums;
}
.mm__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.mm__table th,
.mm__table td {
  padding: 4px 4px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  font-weight: normal;
}
.mm__table thead th {
  font-size: 11px;
  color: var(--text-muted);
}
.mm__table tbody th {
  color: var(--text-muted);
  white-space: nowrap;
}
.mm__table .num {
  text-align: right;
  white-space: nowrap;
}
.mm__muted {
  font-size: 10px;
  color: var(--text-faint);
}
.mm__note {
  margin: 0;
  font-size: 11px;
  color: var(--text-faint);
}
</style>
