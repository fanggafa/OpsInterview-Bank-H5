<script setup>
import { computed, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import TabBar from '@/components/TabBar.vue'
import UpdateOverlay from '@/components/UpdateOverlay.vue'
import { REVIEW_MODES } from '@/utils/constants'
import { useAppUpdate } from '@/composables/useAppUpdate'

const route = useRoute()

/**
 * 当前是否处在「考试」（限时自测型复习赛）里。
 *
 * 为什么要在 App 这一层判：每日一刷 / 每日复习 / 薄弱项推荐虽然复用
 * `/practice` 这个路由，但用户点进去的是一**场考试**，不是来刷题的。
 * 三者都是 `REVIEW_MODES` 里的一员，且都属于限时自测，形态完全一致。
 */
const isExam = computed(
  () => route.path === '/practice' && REVIEW_MODES.includes(route.query.review)
)

/**
 * 底部 TabBar 在 4 个一级页面显示（含首页，否则无法从其他 Tab 回到首页）。
 *
 * 考试态要藏起来：撑着一个「首页 / 刷题 / 题库 / 我的」的底栏，
 * 用户会以为这是刷题页的一个模式，还能随时切走 —— 而实际上中途切走
 * 会作废整轮限时自测。考试页只能「点左上角退出（带二次确认）」或「交卷」。
 */
const TAB_ROUTES = ['/', '/bank', '/practice', '/me']
const showTab = computed(() => TAB_ROUTES.includes(route.path) && !isExam.value)

/**
 * 沉浸式页面：自己占满可视高度，内部滚动。
 * 刷题页（题卡占满一屏、操作栏吸底）属于这一类。
 */
const FULL_ROUTES = ['/practice']
const isFull = computed(() => FULL_ROUTES.includes(route.path))

const upd = useAppUpdate()

/**
 * 更新加载层：跨刷新的收尾逻辑。
 *
 * 点「立即更新」→ 写 sessionStorage 标记 → SW 接管 → 页面重载 →
 * 全新的 App 实例启动，`restoreUpdatingFlag()` 把标记读回来，加载层继续显示。
 *
 * 然后在**首屏渲染完成**（`nextTick` 之后）再调用 `markReady()`：
 * 它会保证加载层至少停留够最短时长，再淡出。
 * 这样用户看到的是「一屏加载动画 → 干净的首页」，而不是「白屏抖动 + 卡顿」。
 */
onMounted(async () => {
  /**
   * **先校验上一次「点更新」到底成没成**（必须排在 `restoreUpdatingFlag()`
   * 的提前 return 之前，否则「更新失败」这条路径永远不会被发现）。
   *
   * 早先整条更新链路只负责「尽力让新 SW 接管 → reload」，
   * 从不检查 reload 之后拿到的到底是新外壳还是旧外壳 ——
   * 于是所有失败都表现为「转完一圈，版本号没变，且什么都没说」。
   *
   * `verifyUpdateLanded()` 会在 sha 没变时再补一次绕过缓存的导航，
   * 并把结论落到 `updateFailed`，让设置页能如实告诉用户。
   */
  const landed = upd.verifyUpdateLanded()
  if (landed === 'retried') {
    // 正在做最后一次绕过缓存的补救导航，加载层保持，不要收尾
    return
  }

  if (!upd.restoreUpdatingFlag()) return
  // 等 Vue 把首屏 DOM 渲染出来，再认为「已就绪」
  await nextTick()
  upd.markReady()
})
</script>

<template>
  <div
    class="app-shell"
    :class="{ 'app-shell--no-tab': !showTab }"
  >
    <main
      class="app-main"
      :class="{
        'app-main--no-tab': !showTab,
        'app-main--full': isFull,
      }"
    >
      <router-view v-slot="{ Component }">
        <Transition name="fade-slide" mode="out-in">
          <component :is="Component" />
        </Transition>
      </router-view>
    </main>
    <TabBar v-if="showTab" />
    <!--
      新版本提醒不再用居中弹窗（该组件已删除）。

      弹窗是临时方案：它只在 workbox 恰好报告 `waiting` 时冒出来，
      弹不弹得出来取决于本次会话有没有跑完一轮后台检查 ——
      用户在设置页手动点更新时反而看不到它。

      现在提醒固定在**首页首屏横幅**（`UpdateBanner`）：
      无条件可见、两种措辞（准备中 / 可更新）、点击走同一条更新路径。
    -->
    <!-- 更新加载层：点「更新」后盖住整屏，跨刷新保持 -->
    <UpdateOverlay />
  </div>
</template>
