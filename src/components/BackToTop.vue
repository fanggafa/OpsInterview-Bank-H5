<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 回到顶部按钮：长页面统一使用。
 * 滚动超过阈值才出现，避免在短页面上打扰。
 */
const props = defineProps({
  /** 滚动多少像素后出现 */
  threshold: { type: Number, default: 600 },
})

const visible = ref(false)
let ticking = false

function onScroll() {
  if (ticking) return
  ticking = true
  requestAnimationFrame(() => {
    visible.value = (window.scrollY || 0) > props.threshold
    ticking = false
  })
}

function toTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
})
</script>

<template>
  <Transition name="totop">
    <button
      v-if="visible"
      class="totop"
      aria-label="回到顶部"
      @click="toTop"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d="M12 19V6M6 12l6-6 6 6"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  </Transition>
</template>

<style scoped>
.totop {
  position: fixed;
  right: max(14px, calc(50% - 240px + 14px));
  bottom: calc(var(--tabbar-h) + var(--safe-bottom) + 74px);
  z-index: 15;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-primary);
  /* 悬浮回到顶部：小圆玻璃按钮 */
  background: var(--glass-bg-strong);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}
.totop:active {
  background: var(--c-primary-weak);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .totop {
    background: var(--c-card);
  }
}

.totop-enter-active,
.totop-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.totop-enter-from,
.totop-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
