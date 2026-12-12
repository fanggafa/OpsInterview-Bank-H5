import { describe, it, expect } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useStageSwipe } from '@/composables/useStageSwipe'

/**
 * `useStageSwipe` 的回归测试。
 *
 * 抽这个组合式函数的原因是：详情页和刷题页各自抄了一遍
 * 「先解绑再绑 / 元素没了置空 / 卸载兜底解绑」的骨架。
 * 所以这里重点守的是**生命周期正确性**，而不是手势判定本身
 * （判定逻辑在 `gestures.js`，由 `gestures-dom.test.js` 覆盖）。
 */

/** 造一个极简的宿主组件，把 stageRef 挂到真实 DOM 上 */
function makeHost(options = {}) {
  return defineComponent({
    setup() {
      const stageRef = ref(null)
      const calls = { left: 0, right: 0 }
      useStageSwipe(stageRef, {
        ready: options.ready,
        onLeft: () => calls.left++,
        onRight: () => calls.right++,
        sources: options.sources,
      })
      return { stageRef, calls }
    },
    render() {
      return h('div', { ref: 'stageRef' })
    },
  })
}

/**
 * jsdom 不实现 PointerEvent，用 MouseEvent 补上 pointerType / isPrimary 模拟。
 * （与 `gestures-dom.test.js` 里同一套做法。）
 */
function pointerEvent(type, { x = 0, y = 0, pointerType = 'touch' } = {}) {
  const e = new MouseEvent(type, {
    clientX: x,
    clientY: y,
    button: 0,
    bubbles: true,
    cancelable: true,
  })
  Object.defineProperty(e, 'pointerType', { value: pointerType })
  Object.defineProperty(e, 'isPrimary', { value: true })
  return e
}

/** 模拟一次横向滑动：down 在元素上，move/up 在 window 上 */
async function swipe(el, { fromX, toX }) {
  const y = 100
  el.dispatchEvent(pointerEvent('pointerdown', { x: fromX, y }))
  window.dispatchEvent(pointerEvent('pointermove', { x: toX, y }))
  window.dispatchEvent(pointerEvent('pointerup', { x: toX, y }))
  await nextTick()
}

/** 左滑 → 下一题 */
async function swipeLeft(el) {
  await swipe(el, { fromX: 200, toX: 100 }) // dx = -100
}

/** 右滑 → 上一题 */
async function swipeRight(el) {
  await swipe(el, { fromX: 100, toX: 200 }) // dx = +100
}

describe('useStageSwipe · 基础绑定', () => {
  it('挂载后左滑触发 onLeft、右滑触发 onRight', async () => {
    const Comp = makeHost()
    const wrapper = mount(Comp)
    await nextTick()
    const el = wrapper.element

    await swipeLeft(el)
    expect(wrapper.vm.calls.left).toBe(1)

    await swipeRight(el)
    expect(wrapper.vm.calls.right).toBe(1)
    wrapper.unmount()
  })

  it('未挂载时是空操作，不抛错', () => {
    const Comp = makeHost()
    expect(() => mount(Comp)).not.toThrow()
  })
})

describe('useStageSwipe · ready 门禁', () => {
  it('ready 返回 false 时不响应手势', async () => {
    const Comp = makeHost({ ready: () => false })
    const wrapper = mount(Comp)
    await nextTick()
    await swipeLeft(wrapper.element)
    expect(wrapper.vm.calls.left).toBe(0)
    wrapper.unmount()
  })

  it('ready 在绑定后才变 false：回调仍会拦下来（手势可能晚于状态变化）', async () => {
    const allow = ref(true)
    const Comp = makeHost({ ready: () => allow.value })
    const wrapper = mount(Comp)
    await nextTick()

    // 绑定发生时 ready 为 true，绑定成功
    allow.value = false
    // 但没有触发 sources 重绑，直接滑 —— 靠回调里的二次判定拦住
    await swipeLeft(wrapper.element)
    expect(wrapper.vm.calls.left).toBe(0)
    wrapper.unmount()
  })
})

describe('useStageSwipe · 生命周期', () => {
  it('卸载后解绑，滑动手势不再触发', async () => {
    const Comp = makeHost()
    const wrapper = mount(Comp)
    await nextTick()
    const el = wrapper.element

    await swipeLeft(el)
    expect(wrapper.vm.calls.left).toBe(1)

    wrapper.unmount()
    // 卸载后继续在同一个元素上滑：不应再累加
    await swipeLeft(el)
    expect(wrapper.vm.calls.left).toBe(1)
  })

  it('sources 变化会重绑（换一批题后手势仍有效）', async () => {
    const queue = ref([1, 2, 3])
    const Comp = makeHost({ sources: [queue] })
    const wrapper = mount(Comp)
    await nextTick()

    queue.value = [4, 5, 6]
    await nextTick()
    await swipeLeft(wrapper.element)
    expect(wrapper.vm.calls.left).toBe(1)
    wrapper.unmount()
  })

  it('多次重绑不会重复触发（每次绑之前都先解绑）', async () => {
    const queue = ref([1])
    const Comp = makeHost({ sources: [queue] })
    const wrapper = mount(Comp)
    await nextTick()

    queue.value = [2]
    await nextTick()
    queue.value = [3]
    await nextTick()

    await swipeLeft(wrapper.element)
    // 若重绑时没解绑旧的，这里会累加成 3
    expect(wrapper.vm.calls.left).toBe(1)
    wrapper.unmount()
  })
})
