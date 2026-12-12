import { onBeforeUnmount, watch } from 'vue'
import { attachSwipe } from '@/utils/gestures'

/**
 * 把「左右滑动切题」的手势绑定到某个舞台元素上。
 *
 * ## 为什么需要它
 *
 * 详情页（`QuestionView`）和刷题页（`PracticeView`）都要「左滑下一题 / 右滑上一题」，
 * 底层判定早就抽到了 `attachSwipe`（纯 DOM 绑定）。但**绑定到组件生命周期**这一层
 * 两边各写了一遍，而且是逐字重复：
 *
 * ```js
 * let detachSwipe = () => {}
 * function bindSwipe() {
 *   detachSwipe(); detachSwipe = () => {}
 *   if (!stageRef.value || ...) return
 *   detachSwipe = attachSwipe(stageRef.value, { onLeft, onRight })
 * }
 * watch(stageRef, (el) => { if (el) bindSwipe(); else { detachSwipe(); detachSwipe = () => {} } },
 *   { flush: 'post' })
 * onBeforeUnmount(() => detachSwipe())
 * ```
 *
 * 这套「先解绑再绑、元素没了就置空、卸载时兜底解绑」的骨架跟业务无关，
 * 抄错一处就是内存泄漏或手势失灵（元素重建后还绑在旧节点上）。
 *
 * ## 三个容易错的点
 *
 * 1. **`flush: 'post'`**：必须等 DOM 真正挂载后 `stageRef` 才有值，
   前置 flush 拿到的是 null，手势永远绑不上。
 * 2. **列表内容变化要重绑**：刷题页的题目队列会变（切模式、换一批题），
 *   此时舞台元素本身没变，靠 `stageRef` 的 watch 触发不到 —— 所以要 `sources`。
 * 3. **回调里再判一次 `ready()`**：手势从 `pointerup` 触发，可能晚于
 *   「最后一题作答完成 → finished 变 true」那一帧，只靠绑定时判断会漏。
 *
 * @param {import('vue').Ref<HTMLElement|null>} stageRef 手势监听的目标元素
 * @param {Object} options
 * @param {() => boolean} [options.ready] 当前是否允许切题（如「有当前题且未结束」）
 * @param {() => void} options.onLeft 左滑（下一题）
 * @param {() => void} options.onRight 右滑（上一题）
 * @param {Array<import('vue').Ref>} [options.sources] 变化后需要重绑的响应式源
 * @returns {{ bindSwipe: () => void }}
 */
export function useStageSwipe(stageRef, options = {}) {
  const { ready, onLeft, onRight, sources = [] } = options

  /** 解绑函数。初值为空操作，调用方不必判空 */
  let detachSwipe = () => {}

  /** 当前是否允许响应手势 */
  function canSwipe() {
    if (!stageRef.value) return false
    return typeof ready === 'function' ? !!ready() : true
  }

  function bindSwipe() {
    // 先解绑上一次：元素重建或题目变化后，旧监听必须摘掉
    detachSwipe()
    detachSwipe = () => {}
    if (!canSwipe()) return

    detachSwipe = attachSwipe(stageRef.value, {
      // 回调里再判一次：手势可能在手势排队期间就已越界（见文档第 3 点）
      onLeft: () => {
        if (!canSwipe()) return
        if (typeof onLeft === 'function') onLeft()
      },
      onRight: () => {
        if (!canSwipe()) return
        if (typeof onRight === 'function') onRight()
      },
    })
  }

  // 等 DOM 挂载后再绑（flush: 'post'，见文档第 1 点）
  watch(
    stageRef,
    (el) => {
      if (el) bindSwipe()
      else {
        detachSwipe()
        detachSwipe = () => {}
      }
    },
    { flush: 'post' }
  )

  // 列表内容变化（题目队列增删、整批换题）也要重绑（见文档第 2 点）
  if (sources.length) {
    watch(sources, () => {
      if (stageRef.value) bindSwipe()
    })
  }

  onBeforeUnmount(() => {
    detachSwipe()
    detachSwipe = () => {}
  })

  return { bindSwipe }
}
