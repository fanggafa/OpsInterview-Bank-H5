<script setup>
/**
 * 页内确认弹窗。
 *
 * ## 为什么有这个组件
 *
 * 项目里原本**两处几乎逐字重复**这套结构：`PracticeView` 的退出确认、`HomeView`
 * 的开考确认 —— 同一份 `fixed inset:0` 遮罩 + `rgba(0,0,0,.5)` + 淡入放大动画
 * + 46px 露出盒子边缘的圆形图标 + 300px 白盒 + 按钮区。
 *
 * 复制粘贴的代价不是多写几行，是**改一处漏一处**。这个项目已经在
 * 「同一规则两处实现」上翻过车（`optionStates` 忘了接 `canRevealAnswer`），
 * 所以这里收拢成一个组件。
 *
 * ## 用页内对话框而不是 window.confirm
 *
 * 微信内置浏览器、部分安卓 WebView 下 `confirm` 会静默返回 `false`，
 * 表现为「点了完全没反应」。页内弹窗任何环境都能用。
 *
 * ## 为什么不做成「三种确认统一」
 *
 * 项目里还有另外两种确认形态，它们**不该合并进来**：
 *
 * - 就地确认条（设置页清空数据）：操作发生在列表行正下方，贴着触发点展开
 * - 两步点击（个人资料恢复默认）：按钮文案变「再点一次确认」，不遮挡任何东西
 *
 * 三者的差别是**打断强度**：确认条最轻、两步居中、弹窗最重。
 * 代价越大越该用重的打断，让用户停下来看清数字。硬塞进一个 `variant`
 * 参数的结果是每个调用方都要理解三种形态的差异。
 *
 * ## 主次按钮的取舍
 *
 * `danger` 时主操作是「取消/继续」，破坏性动作做成红色描边而非实心 ——
 * 实心红按钮会把视觉重心抢走，而用户**默认不该走那条路**。
 */
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  /** 是否显示 */
  open: { type: Boolean, default: false },
  /** 标题，如「开始每日一刷？」 */
  title: { type: String, required: true },
  /** 说明文字，写清代价（题量/限时/作废）而不是只问「确定吗」 */
  desc: { type: String, default: '' },
  /** 主按钮文案 */
  confirmText: { type: String, default: '确定' },
  /** 次按钮文案 */
  cancelText: { type: String, default: '取消' },
  /**
   * 主操作是否「安全」。
   * - `false`（默认）：主按钮实心蓝，次按钮描边 —— 用于「开始考试」这类正向动作
   * - `true`：主按钮描边红（危险动作），次按钮实心蓝 —— 用于「确定退出」这类破坏性动作
   */
  danger: { type: Boolean, default: false },
  /** 图标形态：时钟（考试）/ 警示（退出） */
  icon: {
    type: String,
    default: 'alert',
    validator: (v) => ['alert', 'clock'].includes(v),
  },
})

const emit = defineEmits(['confirm', 'cancel'])

/** 打开时锁滚动：弹窗下面的列表不该跟着手指滚 */
let prevOverflow = null
function lockScroll(on) {
  if (typeof document === 'undefined') return
  if (on) {
    if (prevOverflow === null) prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    // 还原成打开前的值，而不是硬置空 —— 同一页可能有别的弹层也改过它
    document.body.style.overflow = prevOverflow ?? ''
    prevOverflow = null
  }
}

watch(
  () => props.open,
  (v) => lockScroll(v),
  { immediate: true }
)

/** 组件卸载时务必解锁，否则整页永远滚不动 */
onBeforeUnmount(() => lockScroll(false))

/** Esc 关闭：桌面端习惯，移动端无副作用 */
function onKeydown(e) {
  if (e.key === 'Escape') emit('cancel')
}
/**
 * `immediate: true` 不能省。
 *
 * 组件经常是带着 `open: true` 直接挂载的（父级 `v-if` 一起创建），
 * 那时 watch 不会触发 —— 监听永远挂不上，Esc 就时灵时不灵。
 * 这类 bug 只在「先关后开」和「一开始就开着」两条路径之间才暴露。
 */
watch(
  () => props.open,
  (v) => {
    if (typeof window === 'undefined') return
    if (v) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    v-if="open"
    class="confirm-mask"
    role="alertdialog"
    aria-modal="true"
    :aria-label="title"
    @click.self="emit('cancel')"
  >
    <div class="confirm-box">
      <div class="confirm-box__icon" :class="`confirm-box__icon--${icon}`" aria-hidden="true">
        <!-- 时钟：用于「要开始一场限时考试」 -->
        <svg v-if="icon === 'clock'" viewBox="0 0 24 24" width="22" height="22">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M12 7.4V13l3.4 2"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <!-- 警示：用于「这一步会丢东西」 -->
        <svg v-else viewBox="0 0 24 24" width="22" height="22">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M12 7.6v5.2M12 16.2v.6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </div>

      <p class="confirm-box__title">{{ title }}</p>
      <p v-if="desc" class="confirm-box__desc">{{ desc }}</p>

      <!-- 额外内容：两段之间的自定义区（如「已答 3/30 · 剩余 19:32」小指标） -->
      <slot />

      <div class="confirm-box__actions">
        <template v-if="danger">
          <!-- 危险动作：主位给「取消」，破坏性动作用描边红 -->
          <button class="btn btn--primary" @click="emit('cancel')">{{ cancelText }}</button>
          <button class="btn btn--danger-outline" @click="emit('confirm')">{{ confirmText }}</button>
        </template>
        <template v-else>
          <button class="btn btn--primary" @click="emit('confirm')">{{ confirmText }}</button>
          <button class="btn btn--plain" @click="emit('cancel')">{{ cancelText }}</button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ---------- 遮罩 ---------- */
.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.5);
  /**
   * 半透明遮罩下，底部的 TabBar 仍能透出图标和文字 ——
   * 视觉上像“还能点”，实际上层级已经挡住。
   *
   * 加一层轻微模糊，让下层明确退后：不是靠加深遮罩（那会把弹窗衬得发黑），
   * 而是让它失焦。`backdrop-filter` 不被支持时退回纯半透明，行为不变。
   */
  backdrop-filter: blur(calc(var(--glass-blur) * 0.1));
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) * 0.1));
  animation: confirmFadeIn 0.16s ease-out;
}
@keyframes confirmFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* ---------- 盒子 ---------- */
.confirm-box {
  width: 100%;
  max-width: 300px;
  padding: 0 20px 18px;
  border-radius: 16px;
  /* 液态玻璃弹窗：厚玻璃底（--glass-bg-strong）+ 背景模糊 + 上沿高光 + 投影 */
  background: var(--glass-bg-strong);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), 0 12px 32px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-align: center;
  animation: confirmPop 0.18s ease-out;
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .confirm-box {
    background: var(--c-card);
  }
}
@keyframes confirmPop {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/**
 * 顶部图标露在盒子边缘外，形成视觉锚点。
 *
 * 负 margin 让它压住盒子顶边 —— 这是这套弹窗成立的关键：
 * 图标若整个在盒子里，就只是一张普通卡片；压在边上才有「对话框」的分量。
 */
.confirm-box__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  margin: -23px auto 10px;
  border-radius: 50%;
  border: 1px solid transparent;
}
/* 警示：红 —— 这一步会丢东西 */
.confirm-box__icon--alert {
  background: var(--c-danger-soft);
  color: var(--c-danger);
  border-color: color-mix(in srgb, var(--c-danger) 32%, transparent);
}
/* 时钟：蓝 —— 这是「要开始一件事」，不是警告 */
.confirm-box__icon--clock {
  background: var(--c-primary-soft);
  color: var(--c-primary);
  border-color: color-mix(in srgb, var(--c-primary) 32%, transparent);
}

/* ---------- 文案 ---------- */
.confirm-box__title {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
  line-height: 1.4;
}
.confirm-box__desc {
  margin: 0 0 16px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--c-text-2);
  /**
   * 中文说明里「中途退出本轮作废」这类短句不该被拆到两行。
   * 加一点左右内缩，让 300px 盒子里每行装下的字数落在断句处，
   * 而不是刚好在「中途退出 / 本轮作废」中间折断。
   */
  padding: 0 2px;
  text-wrap: pretty;
}

/* ---------- 按钮 ---------- */
.confirm-box__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
/* 按钮等宽、占满一行：小屏上两个并排的按钮容易有一个被挤成两行 */
.confirm-box__actions .btn {
  width: 100%;
}
</style>
