<script setup>
/**
 * 列表行右侧的「能点进去」箭头 —— 项目内**唯一**的箭头写法。
 *
 * ## 为什么要有这个组件
 *
 * 用户原话：「我的收藏和错题本这个箭头都很丑，复用一个好看的，修一下」。
 *
 * 说的是这两个分类汇总页行尾那个 16px 的裸 chevron（`.cat__chev`）：
 * 只有一根 `--c-text-3` 的细线，在深色卡片上几乎是灰的、说不清是装饰
 * 还是可点；而首页那套入口卡（`EntryCard.vue` 的 `.review__arrow`）
 * 早就是「24px 淡色圆底 + 主色 chevron」，一眼能看出是入口。
 * 同一个 App 里两种箭头、其中一种明显更弱 —— 这就是「丑」的来源。
 *
 * 所以收成这一个组件，三处（收藏 / 错题本 / 首页入口卡）共用。
 * 以后再改箭头只需要改这里，不会再分叉出第四种写法。
 *
 * ## 三条设计约束
 *
 * - **圆底而不是裸线**：圆底给箭头一个明确的形状边界，在没有文字的
 *   行尾也能读成一个「按钮」；裸线只是排版符号。
 * - **主色系而不是灰**：灰箭头表达的是「不可用」，而这里恰恰要表达
 *   「可以进去」。用 `--c-primary-weak` 底 + `--c-primary` 线，弱但有色彩。
 * - **`aria-hidden`**：它是纯装饰。整行本身就是 `<button>` / 可点区域，
 *   读屏念的是行标题，再念一句「箭头」只会制造噪音。
 *
 * 尺寸可覆盖：默认 24px 圆 + 15px 图标（首页入口卡与分类汇总行都合适）。
 */
defineProps({
  /** 圆的直径（px） */
  size: { type: Number, default: 24 },
  /** 图标边长（px），默认按圆的 62.5% */
  icon: { type: Number, default: 0 },
})
</script>

<template>
  <span
    class="nav-chev"
    aria-hidden="true"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <svg :width="icon || Math.round(size * 0.625)" :height="icon || Math.round(size * 0.625)" viewBox="0 0 24 24">
      <path
        d="M9 6l6 6-6 6"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </span>
</template>

<style scoped>
.nav-chev {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--c-primary-weak);
  /* 叠一层玻璃底并随档位变化；保留 --c-primary-weak 作为不支持 color-mix 时的兜底 */
  background: color-mix(in srgb, var(--c-primary) 12%, var(--glass-bg));
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  color: var(--c-primary);
}
</style>
