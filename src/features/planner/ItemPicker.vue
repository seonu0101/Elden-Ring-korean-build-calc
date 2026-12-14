<script setup lang="ts">
// 아이템 하나 고르기: 이름을 치면 목록에서 고를 수 있다 (한국어·영어 이름 모두). 비우면 없음.
// 고를 목록(datalist)은 부모가 종류마다 한 번만 그리고 listId로 넘긴다.
import { computed, ref, watch } from 'vue'
import { itemName, koreanName } from '@/data/names'

const props = defineProps<{
  modelValue: string | null
  items: readonly { id: string; name: string }[]
  listId: string
  placeholder?: string
  invalid?: boolean
  testid?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [id: string | null] }>()

const selected = computed(() => props.items.find((i) => i.id === props.modelValue) ?? null)
const text = ref('')
watch(
  () => (selected.value ? itemName(selected.value) : ''),
  (name) => (text.value = name),
  { immediate: true },
)

function commit() {
  const q = text.value.trim().toLowerCase()
  if (!q) {
    emit('update:modelValue', null)
    return
  }
  const found =
    props.items.find((i) => itemName(i).toLowerCase() === q) ??
    props.items.find((i) => i.name.toLowerCase() === q || koreanName(i)?.toLowerCase() === q)
  if (found) emit('update:modelValue', found.id)
  // 목록에 없는 이름이면 원래 이름으로 되돌린다
  text.value = found ? itemName(found) : selected.value ? itemName(selected.value) : ''
}

function clear() {
  text.value = ''
  emit('update:modelValue', null)
}
</script>

<template>
  <span class="picker" :class="{ 'picker--invalid': invalid }">
    <input
      v-model="text"
      class="picker__input"
      :list="listId"
      :placeholder="placeholder ?? '없음'"
      :data-testid="testid"
      @change="commit"
      @keydown.enter="commit"
    />
    <button v-if="modelValue" type="button" class="picker__clear" aria-label="비우기" @click="clear">×</button>
  </span>
</template>

<style scoped>
.picker {
  position: relative;
  display: flex;
  min-width: 0;
}
.picker__input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  height: 30px;
  padding: 0 24px 0 8px;
  font: inherit;
  font-size: 12.5px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.picker--invalid .picker__input {
  border-color: var(--danger);
}
.picker__clear {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  padding: 0;
  font-size: 13px;
  line-height: 1;
  color: var(--text-faint);
  background: transparent;
  border: none;
  cursor: pointer;
}
.picker__clear:hover {
  color: var(--text);
}
</style>
