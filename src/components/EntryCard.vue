<script setup>
import { computed } from 'vue'

/**
 * 首页入口卡片。
 *
 * 首页有 7 张同构的入口卡（每日一记 / 我的收藏 / 每日一刷 / 每日复习 /
 * 间隔复习 / 薄弱项推荐 / 错题本），每张都是「彩色图标 + 标题 + 描述 + 行尾箭头」。
 *
 * 抽出来之前，这套骨架在 `HomeView.vue` 里逐字重复了 7 遍 ——
 * 单是行尾那个箭头 SVG（`M9 6l6 6-6 6`）就写了 7 次，
 * `review__icon` 出现 15 次。改一处间距要动 7 个地方，漏一个就不一致。
 *
 * ## 为什么图标用插槽而不是 prop
 *
 * 图标是各卡片**唯一真正不同**的部分，而且都是内联 SVG path。
 * 若做成 `icon: 'clock'` 再在组件里 switch，等于把 7 个 path 搬进来，
 * 组件会变成一个图标字典 —— 既没减少重复，还多一层间接。
 * 让调用方直接把 `<svg>` 传进插槽，组件只管版式。
 *
 * ## 为什么能同时是 button 和 router-link
 *
 * 有的卡片是「执行动作」（点了开练），有的是「跳转页面」。
 * 用 `tag` 决定根元素，避免为了统一而把跳转也写成 `router.push` ——
 * 那样会丢掉 `router-link` 自带的「新标签页打开」「右键复制链接」等行为。
 */
const props = defineProps({
  /** 根元素类型：动作类用 button，跳转类用 router-link */
  tag: {
    type: String,
    default: 'button',
    validator: (v) => ['button', 'router-link'].includes(v),
  },
  /** router-link 的目标路径（tag 为 router-link 时必填） */
  to: { type: String, default: '' },
  /** 图标底色的修饰类后缀，对应 `.review__icon--<tone>` */
  tone: { type: String, default: '' },
  /** 是否禁用（如「错题本为空」时的每日复习） */
  disabled: { type: Boolean, default: false },
  /** 额外的根元素修饰类（如 `review--daily`） */
  variant: { type: String, default: '' },
})

/** 拼根元素的 class —— 保持一致，避免调用方各写一套 */
const rootClass = computed(() => ['review', props.variant].filter(Boolean).join(' '))
</script>

<template>
  <component :is="tag" :to="to || undefined" :class="rootClass" :disabled="disabled">
    <span class="review__icon" :class="tone && `review__icon--${tone}`" aria-hidden="true">
      <slot name="icon" />
    </span>

    <span class="review__text">
      <span class="review__title">
        <slot name="title" />
        <!-- 状态胶囊贴在标题后面，不占额外一行 -->
        <slot name="badge" />
      </span>
      <span class="review__desc" :class="{ 'review__desc--question': $slots.question }">
        <slot name="question" />
        <slot name="desc" />
      </span>
    </span>

    <span class="review__arrow" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15">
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
  </component>
</template>

<style scoped>
/**
 * 首页入口卡：玻璃材质。
 *
 * 2026-11 Liquid Glass 改造：原先是实色 `--c-card` + 普通投影，
 * 现在改用全局 `.glass` 的同一套变量（半透明底 + backdrop blur + 上沿高光）。
 * 因为 `.review` 是 scoped 样式、拿不到全局 `.glass` 的规则，
 * 这里直接写属性，但**取值全部走 `--glass-*` 变量**，
 * 换主题时与 `.card` 一起变，不会走样。
 */
.review {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 13px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-align: left;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

/* 不支持 backdrop-filter 时退回实色底，保证可读 */
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .review {
    background: var(--c-card);
  }
}
.review:active:not(:disabled) {
  transform: scale(0.985);
  box-shadow: var(--shadow-lift);
}
/**
 * 「每日一记」这张卡比其它卡高（多一行题干），不能沿用父级的 `align-items: center` ——
 * 那会把图标垂直居中、沉到 29px，而其它卡的图标在 14px，一眼就能看出没对齐。
 *
 * 处理：整卡改为顶部对齐（图标与标题同为 14px），
 * 但**箭头单独 `align-self: center`** —— 箭头是「可进入」的指示，
 * 贴在卡片垂直中部比顶在角落自然。
 */
.review--daily {
  align-items: flex-start;
}
.review--daily .review__arrow {
  align-self: center;
}
/*
 * 首页所有入口卡都是**同一套骨架**：`.review` 的尺寸、内边距、图标大小、标题字号。
 *
 * 早先「每日一记」和「每日一刷」各自有一套版式（渐变底、更大内边距、
 * 38px 图标、15px 标题），理由是「它们属于每日两个动作，不该长得像普通一行」。
 * 但实际效果是：同一屏里出现了三种卡片尺寸，用户反馈「图标、字号、间距都不一样，太乱」。
 * 现在统一了 —— 靠图标配色和标题区分，而不是靠尺寸差异。
 */
/* 错题本为空时置灰：看起来像禁用，而不是点了才发现没题 */
.review:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.review__icon {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.review__icon--drill {
  background: var(--grad-indigo);
}
.review__icon--wrong {
  background: linear-gradient(135deg, #f0736f, #d64b52);
}
/* 薄弱环节：用琥珀色，与「错题」的红区分开 —— 它代表「趋势/分析」而非「错误」 */
.review__icon--weak {
  background: linear-gradient(135deg, #f5b544, #e08b1a);
}
/* 收藏：绿色，与「错题」的红色区分开 —— 它代表「主动留下」 */
.review__icon--fav {
  background: linear-gradient(135deg, #4ec38a, #2f9e6d);
}
/*
 * 两个「每天必做」的入口：配色要与复习那几张区分开。
 * - 每日一记 → 蓝紫（对应 hero 主色，是「今天第一件事」）
 * - 每日一刷 → 靛蓝（与每日复习的品红区分）
 * - 每日复习 → 品红（与每日一刷的靛蓝区分）
 *
 * 早先「每日一刷」和「每日复习」都用了同一个循环箭头图标 + 同一种靛蓝，
 * 视觉上完全一样，用户反馈「这两个图标重复了」。
 */
.review__icon--daily {
  background: linear-gradient(135deg, #6b8afd, #4f7cff);
}
.review__icon--review {
  background: linear-gradient(135deg, #c084fc, #9333ea);
}
/*
 * 间隔复习：青色。
 *
 * 需要与「每日复习」的品红拉开 —— 两者名字都带「复习」，
 * 配色再像就彻底分不清了。青色在这里还承担「时钟/日程」的联想，
 * 与它的图标（表盘）一致。
 */
.review__icon--due {
  background: linear-gradient(135deg, #38bdf8, #0284c7);
}
.review__text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.review__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
}
/**
 * 标题后面的状态小胶囊（只有「每日一记」会用到）。
 * 贴在标题右侧而不是另起一行 —— 卡片高度不变，还一眼能看出今天做了没。
 */
.review__state {
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--c-primary);
  background: var(--c-primary-weak);
}
.review__desc {
  font-size: 11px;
  color: var(--c-text-3);
}
/**
 * 题干（每日一记专用）。
 *
 * 这张卡没有副标题，题干是用户唯一要看的内容 ——
 * 字号比普通副标题大（11 → 13px）、颜色用正文色。
 *
 * `margin-top` 取 14px 是**实测量出来的**，不是估的：
 * 标题在 14~32px、图标在 14~48px，题干若按常规 5px 上边距只到 39px，
 * 与图标底（48px）差 9px，看起来像「题干贴着标题、悬在图标中间」。
 * 补上这 9px 后题干顶部正好与图标底部齐平，卡片左侧形成一条整齐的边缘。
 * 最多两行后省略，避免长题干把卡片撑高。
 */
.review__desc--question {
  margin-top: 14px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--c-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
/* 复习入口行尾的箭头：与「每日一记」那个同一套样式（chevron + 淡色圆底） */
.review__arrow {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--c-primary-weak);
  color: var(--c-primary);
}

/* 分类名：用该分类自己的色相，由父级以内联 style 传进来 */
/*
 * 注意：`.review__cat`（标题后的分类名）的样式**不在这里**。
 * 那个元素由父组件通过 `#title` 插槽传入，模板归属是父组件，
 * 本组件的 scoped 样式作用不到它 —— 写在 HomeView 里。
 */
</style>
