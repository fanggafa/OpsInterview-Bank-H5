<script setup>
import { computed } from 'vue'

const props = defineProps({
  frequency: { type: String, required: true },
})

/**
 * 频率三档各自配色（2026-12 改）。
 *
 * 原来是单一灰蓝，低/中/高长得一样 —— 用户反馈「中频也是灰色」。
 * 现在：低频蓝灰、中频紫、高频主色蓝，三档一眼可分。
 *
 * 未知值回退到低频色，不显示空白。
 */
const cls = computed(() => {
  if (props.frequency === '高频') return 'freq--high'
  if (props.frequency === '中频') return 'freq--mid'
  return 'freq--low'
})
</script>

<template>
  <span class="badge freq" :class="cls">{{ frequency }}</span>
</template>

<style scoped>
.freq {
  color: var(--c-freq-low);
  background: var(--c-freq-low-weak);
}
.freq--low {
  color: var(--c-freq-low);
  background: var(--c-freq-low-weak);
}
.freq--mid {
  color: var(--c-freq-mid);
  background: var(--c-freq-mid-weak);
}
.freq--high {
  color: var(--c-primary);
  background: var(--c-primary-weak);
}
</style>
