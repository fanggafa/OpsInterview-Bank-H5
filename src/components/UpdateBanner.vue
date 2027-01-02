<script setup>
/**
 * 首页顶部的「新版本」横幅。
 *
 * ## 为什么又把它加回来（2026-12）
 *
 * 早先删掉首页横幅的理由是「功能重复」—— 当时有居中弹窗
 * （`PwaUpdateDialog`）负责提醒。但那个弹窗是**临时方案**：
 * 它只在 workbox 报告 `waiting` 时冒出来，能不能弹全看运气
 * （取决于用户这次会话有没有恰好跑完一轮检查）。
 *
 * 用户的原话：「用户不可能一直去设置页面看更新，所以应该在首页加个横幅」。
 * 现在弹窗已撤掉，横幅成为**唯一的主动提醒入口**，不再重复。
 *
 * ## 两种状态，两种措辞（这是本组件的全部逻辑）
 *
 * | 状态 | 文案 | 右侧 | 点击 |
 * |---|---|---|---|
 * | 已就绪（`canApplyNow()`） | 新版本已就绪 | 立即更新 | 直接接管重载 |
 * | 后台准备中（`preparing`） | 正在下载新版本 | 准备中（转圈） | **什么都不做** |
 *
 * 第二种状态下**必须让点击无效且可解释**：用户已经明确要求
 * 「没准备好就一直显示下载准备中，无论后面多次点击都是这个」。
 * 所以这里不是「禁用按钮」（那会显得坏了），而是照常可点、点了也不换版本，
 * 文案始终如一。
 */
import { computed } from 'vue'
import { useAppUpdate } from '@/composables/useAppUpdate'

const pwa = useAppUpdate()

/** 只有「真能换上去」才给可点的动作，否则一律是准备中 */
const ready = computed(() => pwa.canApplyNow())

const visible = computed(() => pwa.bannerVisible())

const title = computed(() => (ready.value ? '新版本已就绪' : '正在下载新版本'))

const desc = computed(() =>
  ready.value
    ? '点击立即更新，几秒即可用上新版本'
    : '下载完成后这里会变成可点的更新按钮，可继续使用不影响',
)

const actionText = computed(() => (ready.value ? '立即更新' : '准备中'))

function onClick() {
  // 未就绪：点亮后台准备即可（幂等，重复点无副作用、也不会重载）
  if (!ready.value) {
    pwa.prepareUpdate()
    return
  }
  pwa.applyUpdate()
}
</script>

<template>
  <Transition name="upbanner">
    <div
      v-if="visible"
      class="upbanner"
      :class="{ 'upbanner--ready': ready }"
      role="status"
      aria-live="polite"
    >
      <div class="upbanner__icon" aria-hidden="true">
        <!-- 就绪：下载完成的对勾箭头；准备中：转圈 -->
        <svg v-if="ready" viewBox="0 0 24 24" width="18" height="18">
          <path
            d="M12 3.5v10m0 0 3.6-3.6M12 13.5 8.4 9.9M4.5 16v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span v-else class="spinner" />
      </div>

      <div class="upbanner__text">
        <span class="upbanner__title">{{ title }}</span>
        <span class="upbanner__desc">{{ desc }}</span>
      </div>

      <button class="upbanner__btn" type="button" @click="onClick">
        {{ actionText }}
      </button>

      <!-- 「稍后」只收起提醒，不改变准备/就绪状态 -->
      <button class="upbanner__close" type="button" aria-label="稍后提醒" @click="pwa.dismiss()">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
/**
 * 视觉：贴在头部渐变卡上方的一条浅色卡片，不抢主题色。
 *
 * 早先那版用橙色（警示色）铺满，与首页蓝紫渐变完全不搭、且是页面上
 * 最亮的东西，一进页面就喧宾夺主。现在用低饱和描边卡片，
 * 只有「已就绪」时才用主色描边表示可操作。
 */
.upbanner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}

.upbanner--ready {
  border-color: var(--c-primary);
  box-shadow: 0 2px 14px var(--c-primary-weak);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .upbanner {
    background: var(--c-card);
  }
}

.upbanner__icon {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--c-primary);
  background: var(--c-primary-weak);
}

.upbanner__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.upbanner__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
  line-height: 1.3;
}

.upbanner__desc {
  font-size: 11px;
  color: var(--c-text-2);
  line-height: 1.35;
}

.upbanner__btn {
  flex: none;
  border: none;
  border-radius: 9px;
  padding: 7px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: var(--c-primary);
  cursor: pointer;
}

/* 准备中：按钮不该看起来像「能立刻完成」的主按钮 */
.upbanner:not(.upbanner--ready) .upbanner__btn {
  color: var(--c-text-2);
  background: var(--c-border);
  cursor: default;
}

.upbanner__close {
  flex: none;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--c-text-3);
  cursor: pointer;
}

.spinner {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: upbanner-spin 0.8s linear infinite;
}

@keyframes upbanner-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation-duration: 2.4s;
  }
}

.upbanner-enter-active,
.upbanner-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s ease;
}

.upbanner-enter-from,
.upbanner-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
