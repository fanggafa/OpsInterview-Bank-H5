<script setup>
import { computed } from 'vue'

const props = defineProps({
  frequency: { type: String, required: true },
})

/**
 * 频率三档配色：**橙色同色系，明度递进**。
 *
 * ## 2026-12 重做
 *
 * 演变过程：
 * 1. 最早是单一灰蓝 —— 三档长得一样，分不出来
 * 2. 改成「蓝灰 / 紫 / 主色蓝」—— 有颜色了，但**跨色相**，
 *    高频的蓝与「单选」的蓝撞车
 * 3. **现在：同一橙色的三个明度**（浅 → 中 → 深）
 *
 * 用同色系明度递进的好处：
 * - 三档的**层级关系一目了然**（越深 = 越高频）
 * - 只占用橙色一个色相，不与其它标签抢色
 * - 与难度的「绿/黄/红」在色系上完全分开
 *
 * | 档位 | 浅色主题 | 明度 |
 * |---|---|---|
 * | 低频 | `#fdba74` | 72% |
 * | 中频 | `#ea580c` | 48% |
 * | 高频 | `#9a3412` | 34% |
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
/**
 * 高频用橙色最深处。
 *
 * ⚠️ 这里原来写的是 `var(--c-primary)`（品牌蓝）—— 与其他频率档跨了色系，
 * 且与「单选」的蓝色撞车。改成同色系第三档后，三档形成完整梯度。
 */
.freq--high {
  color: var(--c-freq-high);
  background: var(--c-freq-high-weak);
}
</style>

