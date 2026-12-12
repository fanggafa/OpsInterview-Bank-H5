<script setup>
import { computed } from 'vue'
import { categoryColor } from '@/utils/constants'

/**
 * 横向条形图（纯 CSS，不引图表库）。
 * 每行：分类名 + 已答数/总数 + 百分比，下面跟一条分类色进度条。
 *
 * ## 颜色只出现两次，且都是「分类身份」
 *
 * 早先每行有**三处**同一个分类色：行首圆点、进度条、右侧百分比。
 * 圆点与进度条在左列紧紧上下叠着（只隔 9.5px），手机小屏上就是两块同色
 * 色块互相打架；而且圆点把标签往右推了 13px，标签左边缘与进度条对不齐。
 *
 * 现在去掉行首圆点，**颜色留在进度条 + 百分比上**：这两个是同一行的
 * 「长度」与「数值」，同色是呼应而不是重复竞争 —— 圆点才是多余的第三个。
 */
const props = defineProps({
  /** [{ label, count, total, percent }] percent 为 null 时显示「—」 */
  items: { type: Array, default: () => [] },
  /** 空数据提示 */
  emptyText: { type: String, default: '暂无数据' },
})

/** 归一化：percent 为 null 时不画进度 */
const rows = computed(() =>
  (props.items || []).map((it) => {
    const hasPercent = typeof it.percent === 'number'
    const pct = hasPercent ? Math.min(100, Math.max(0, it.percent)) : 0
    return {
      ...it,
      width: pct,
      text: hasPercent ? Math.round(pct) + '%' : '—',
      hasPercent,
      color: categoryColor(it.label),
      // 百分比较高时给一点颜色层次
      tone: pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low',
    }
  })
)
</script>

<template>
  <div class="bars">
    <p v-if="!rows.length" class="bars__empty">{{ emptyText }}</p>
    <div
      v-for="row in rows"
      :key="row.label"
      class="bar-row"
      :style="{ '--bar-color': row.color }"
    >
      <div class="bar-row__head">
        <span class="bar-row__label">{{ row.label }}</span>
        <span class="bar-row__meta">
          <span v-if="row.total !== undefined" class="bar-row__count">{{ row.count }}/{{ row.total }}</span>
          <span class="bar-row__pct" :class="{ 'bar-row__pct--null': !row.hasPercent }">
            {{ row.text }}
          </span>
        </span>
      </div>
      <div class="bar-row__track">
        <div
          class="bar-row__fill"
          :class="[`bar-row__fill--${row.tone}`, { 'bar-row__fill--empty': !row.hasPercent }]"
          :style="{ width: row.width + '%' }"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.bars {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bars__empty {
  margin: 0;
  padding: 12px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.bar-row__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}
.bar-row__label {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  color: var(--c-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bar-row__meta {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-shrink: 0;
}
.bar-row__count {
  font-size: 11px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}
/* 百分比跟随分类色：与同一行的进度条同色是呼应，不是抢通道 */
.bar-row__pct {
  font-size: 12px;
  font-weight: 700;
  color: var(--bar-color);
  font-variant-numeric: tabular-nums;
}
.bar-row__pct--null {
  color: var(--c-text-3);
  font-weight: 400;
}

.bar-row__track {
  height: 6px;
  border-radius: 3px;
  background: var(--c-bg);
  overflow: hidden;
}
.bar-row__fill {
  height: 100%;
  border-radius: 3px;
  background: var(--bar-color);
  transition: width 0.35s ease;
  opacity: 0.85;
}
.bar-row__fill--high {
  opacity: 1;
}
.bar-row__fill--mid {
  opacity: 0.85;
}
.bar-row__fill--low {
  opacity: 0.7;
}
.bar-row__fill--empty {
  background: transparent;
}
</style>
