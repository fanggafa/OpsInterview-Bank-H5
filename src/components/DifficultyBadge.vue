<script setup>
/**
 * 难度徽标。
 *
 * ## 2026-12 重做：颜色改为 CSS 变量驱动
 *
 * 原来从 `DIFFICULTY_COLOR`（JS 常量）取色 —— 那是**写死的十六进制值**，
 * 在深色主题下不会变，导致「困难」的深灰在深色背景上几乎看不见。
 *
 * 现在改为挂 class，颜色由 `styles.css` 的 `--c-diff-*` 变量提供，
 * 浅色/深色两套主题各自定义：
 *
 * | 难度 | 浅色主题 | 深色主题 | 策略 |
 * |---|---|---|---|
 * | 简单 | `#94a3b8` 浅灰蓝 | `#64748b` 深灰蓝 | 明度低的在深底上反而沉下去 |
 * | 中等 | `#64748b` 中灰蓝 | `#94a3b8` 中灰蓝 | — |
 * | 困难 | `#334155` 深灰蓝 | `#cbd5e1` 浅灰蓝 | **明度关系反转** |
 *
 * ## 为什么不用绿/黄/红
 *
 * 那三色与分类色环的 green/amber/red 撞车（实测「DNS」分类绿与「简单」绿
 * 同屏时肉眼难分）。而且绿/黄/红是「状态」语义，难度是「递进」语义，
 * 不该共用同一套颜色语言。
 */
const props = defineProps({
  difficulty: { type: String, required: true },
})

/** 难度 → class。未知值回退到中等样式，不显示空白 */
const cls = () => {
  if (props.difficulty === '简单') return 'diff--easy'
  if (props.difficulty === '困难') return 'diff--hard'
  return 'diff--mid'
}
</script>

<template>
  <span class="badge diff" :class="cls()">{{ difficulty }}</span>
</template>

<style scoped>
.diff {
  color: var(--c-diff-mid);
  background: color-mix(in srgb, var(--c-diff-mid) 12%, transparent);
}
.diff--easy {
  color: var(--c-diff-easy);
  background: color-mix(in srgb, var(--c-diff-easy) 12%, transparent);
}
.diff--hard {
  color: var(--c-diff-hard);
  background: color-mix(in srgb, var(--c-diff-hard) 14%, transparent);
}
</style>
