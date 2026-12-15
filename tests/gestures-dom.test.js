import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attachDragScroll, attachSwipe } from '@/utils/gestures'

/**
 * 手势绑定测试：覆盖触摸与鼠标两种指针类型。
 * jsdom 不实现 PointerEvent，用 MouseEvent + pointerType 模拟。
 */
function pointerEvent(type, { x = 0, y = 0, pointerType = 'mouse', button = 0, isPrimary = true, cancelable = true } = {}) {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable })
  Object.defineProperty(e, 'pointerType', { value: pointerType })
  Object.defineProperty(e, 'isPrimary', { value: isPrimary })
  return e
}

/** 模拟一次完整拖拽：down(元素) → move(窗口) → up(窗口) */
function drag(el, { fromX = 200, toX = 100, y = 300, pointerType = 'mouse', moveOnWindow = true } = {}) {
  el.dispatchEvent(pointerEvent('pointerdown', { x: fromX, y, pointerType }))
  const target = moveOnWindow ? window : el
  target.dispatchEvent(pointerEvent('pointermove', { x: toX, y, pointerType }))
  const upTarget = moveOnWindow ? window : el
  upTarget.dispatchEvent(pointerEvent('pointerup', { x: toX, y, pointerType }))
}

let el

beforeEach(() => {
  el = document.createElement('div')
  document.body.appendChild(el)
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('attachSwipe · 基础触发', () => {
  it('鼠标左滑触发 onLeft', () => {
    const onLeft = vi.fn()
    const onRight = vi.fn()
    attachSwipe(el, { onLeft, onRight })

    drag(el, { fromX: 200, toX: 100 }) // dx = -100
    expect(onLeft).toHaveBeenCalledTimes(1)
    expect(onRight).not.toHaveBeenCalled()
  })

  it('鼠标右滑触发 onRight', () => {
    const onLeft = vi.fn()
    const onRight = vi.fn()
    attachSwipe(el, { onLeft, onRight })

    drag(el, { fromX: 100, toX: 200 }) // dx = +100
    expect(onRight).toHaveBeenCalledTimes(1)
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('触摸左滑同样触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    drag(el, { fromX: 200, toX: 100, pointerType: 'touch' })
    expect(onLeft).toHaveBeenCalledTimes(1)
  })

  it('位移不足不触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    drag(el, { fromX: 200, toX: 195 })
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('纵向为主不触发横向切换', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    el.dispatchEvent(pointerEvent('pointerdown', { x: 200, y: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { x: 180, y: 300 }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 180, y: 300 }))

    expect(onLeft).not.toHaveBeenCalled()
  })
})

describe('attachSwipe · 鼠标拖出元素外（关键回归）', () => {
  it('pointerup 发生在元素外也能正常收尾', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    el.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100 }))
    // move 与 up 都派发到 window（模拟拖出元素）
    window.dispatchEvent(pointerEvent('pointermove', { x: 150, y: 100 }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 150, y: 100 }))

    expect(onLeft).toHaveBeenCalledTimes(1)
  })

  it('拖出元素后仍能连续识别第二次手势', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    drag(el, { fromX: 300, toX: 150 })
    drag(el, { fromX: 300, toX: 150 })
    expect(onLeft).toHaveBeenCalledTimes(2)
  })
})

describe('attachSwipe · 边界与防御', () => {
  it('右键拖拽不触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    el.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100, button: 2 }))
    window.dispatchEvent(pointerEvent('pointermove', { x: 100, y: 100 }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 100, y: 100 }))
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('非主指针（多指触摸的后续手指）不触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    el.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100, pointerType: 'touch', isPrimary: false }))
    window.dispatchEvent(pointerEvent('pointermove', { x: 100, y: 100, pointerType: 'touch' }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 100, y: 100, pointerType: 'touch' }))
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('pointercancel 之后不触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    el.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { x: 150, y: 100 }))
    window.dispatchEvent(pointerEvent('pointercancel'))
    window.dispatchEvent(pointerEvent('pointerup', { x: 100, y: 100 }))
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('未按下就移动不触发', () => {
    const onLeft = vi.fn()
    attachSwipe(el, { onLeft })

    window.dispatchEvent(pointerEvent('pointermove', { x: 100, y: 100 }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 100, y: 100 }))
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('横向拖拽时 preventDefault（阻止页面滚动）', () => {
    attachSwipe(el, {})
    el.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100 }))
    const move = pointerEvent('pointermove', { x: 150, y: 100 })
    const preventSpy = vi.spyOn(move, 'preventDefault')
    window.dispatchEvent(move)
    expect(preventSpy).toHaveBeenCalled()
  })
})

describe('attachSwipe · 解绑', () => {
  it('解绑后不再响应', () => {
    const onLeft = vi.fn()
    const detach = attachSwipe(el, { onLeft })

    detach()
    drag(el, { fromX: 300, toX: 100 })
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('解绑后 window 上无残留监听（不误触其他元素）', () => {
    const onLeft = vi.fn()
    const detach = attachSwipe(el, { onLeft })
    detach()

    // 另一个元素上的拖拽不应触发旧 handler
    const other = document.createElement('div')
    document.body.appendChild(other)
    other.dispatchEvent(pointerEvent('pointerdown', { x: 300, y: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { x: 100, y: 100 }))
    window.dispatchEvent(pointerEvent('pointerup', { x: 100, y: 100 }))
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('重复解绑不报错', () => {
    const detach = attachSwipe(el, {})
    detach()
    expect(() => detach()).not.toThrow()
  })

  it('元素为 null 时返回空函数且不报错', () => {
    const detach = attachSwipe(null, {})
    expect(typeof detach).toBe('function')
    expect(() => detach()).not.toThrow()
  })
})

/**
 * `attachDragScroll`：让横向溢出容器能被**鼠标拖动**滚动。
 *
 * 背景（用户原话「滑动呢？滑不了啊」）：
 * `overflow-x: auto` 在桌面浏览器里用鼠标拖是不滚的 ——
 * 原生拖拽滚动只存在于触摸和触控板，鼠标只能靠滚动条
 * （而题号条把滚动条藏了）或 `shift + 滚轮`。
 * 于是「能左右滑动」在鼠标用户那里等于不存在。
 */
describe('attachDragScroll · 鼠标拖动横滚容器', () => {
  /** 造一个「看上去溢出了」的元素：jsdom 没有布局，只能手写这两个量 */
  function scroller({ scrollWidth = 900, clientWidth = 300 } = {}) {
    const node = document.createElement('div')
    Object.defineProperty(node, 'scrollWidth', { value: scrollWidth, configurable: true })
    Object.defineProperty(node, 'clientWidth', { value: clientWidth, configurable: true })
    node.scrollLeft = 0
    document.body.appendChild(node)
    return node
  }

  const pointer = (type, { x = 0, y = 0, pointerType = 'mouse' } = {}) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    Object.defineProperty(e, 'isPrimary', { value: true })
    return e
  }

  function dragScroll(node, { fromX = 300, toX = 200, pointerType = 'mouse' } = {}) {
    node.dispatchEvent(pointer('pointerdown', { x: fromX, pointerType }))
    window.dispatchEvent(pointer('pointermove', { x: toX, pointerType }))
    window.dispatchEvent(pointer('pointerup', { x: toX, pointerType }))
  }

  it('鼠标左拖让内容向右滚（scrollLeft 增大）', () => {
    const node = scroller()
    attachDragScroll(node)
    dragScroll(node, { fromX: 300, toX: 200 })
    expect(node.scrollLeft).toBe(100)
  })

  it('鼠标右拖让内容向左滚', () => {
    const node = scroller()
    node.scrollLeft = 200
    attachDragScroll(node)
    dragScroll(node, { fromX: 100, toX: 250 })
    expect(node.scrollLeft).toBe(50)
  })

  /**
   * 触摸交给浏览器原生横滚。脚本再改一次 `scrollLeft` 会变成双倍位移 ——
   * 手机上表现为「一划就飞出去两屏」。
   */
  it('触摸不接管（避免与原生横滚叠加成双倍位移）', () => {
    const node = scroller()
    attachDragScroll(node)
    dragScroll(node, { fromX: 300, toX: 200, pointerType: 'touch' })
    expect(node.scrollLeft).toBe(0)
  })

  /** 没溢出的容器不该吃掉手势，否则一屏装下时按住条子拖动会锁死页面 */
  it('没有横向溢出时不接管', () => {
    const node = scroller({ scrollWidth: 300, clientWidth: 300 })
    attachDragScroll(node)
    dragScroll(node, { fromX: 300, toX: 200 })
    expect(node.scrollLeft).toBe(0)
  })

  /**
   * 拖动结束浏览器会补一个 `click`，而格子是按钮 ——
   * 不拦就会「滑一下顺便跳到某一题」。
   */
  it('拖动之后的那次 click 被吞掉（不会误跳题）', () => {
    const node = scroller()
    const inner = document.createElement('button')
    node.appendChild(inner)
    attachDragScroll(node)

    const onClick = vi.fn()
    inner.addEventListener('click', onClick)

    dragScroll(node, { fromX: 300, toX: 200 })
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('没拖动的那次 click 正常放行（点格子仍能跳题）', () => {
    const node = scroller()
    const inner = document.createElement('button')
    node.appendChild(inner)
    attachDragScroll(node)

    const onClick = vi.fn()
    inner.addEventListener('click', onClick)

    node.dispatchEvent(pointer('pointerdown', { x: 300 }))
    window.dispatchEvent(pointer('pointerup', { x: 300 }))
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  /** 松手要回调，调用方据此吸附到整格 */
  it('松手触发 onEnd（供吸附用）', () => {
    const node = scroller()
    const onEnd = vi.fn()
    attachDragScroll(node, { onEnd })
    dragScroll(node, { fromX: 300, toX: 200 })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('只是点一下（没移动）不触发 onEnd', () => {
    const node = scroller()
    const onEnd = vi.fn()
    attachDragScroll(node, { onEnd })

    node.dispatchEvent(pointer('pointerdown', { x: 300 }))
    window.dispatchEvent(pointer('pointerup', { x: 300 }))
    expect(onEnd).not.toHaveBeenCalled()
  })

  /**
   * 滚动条藏起来之后，桌面用户剩下的唯一手段是滚轮 ——
   * 而普通滚轮的 `deltaY` 不会让横滚容器动。
   */
  it('纵向滚轮翻译成横向位移', () => {
    const node = scroller()
    attachDragScroll(node)
    const wheel = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    node.dispatchEvent(wheel)
    expect(node.scrollLeft).toBe(120)
  })

  it('触控板的横向滚轮不重复处理（交给浏览器）', () => {
    const node = scroller()
    attachDragScroll(node)
    const wheel = new WheelEvent('wheel', { deltaX: 120, deltaY: 0, bubbles: true, cancelable: true })
    node.dispatchEvent(wheel)
    expect(node.scrollLeft).toBe(0)
  })

  it('解绑后拖动不再滚动', () => {
    const node = scroller()
    const detach = attachDragScroll(node)
    detach()
    dragScroll(node, { fromX: 300, toX: 200 })
    expect(node.scrollLeft).toBe(0)
  })

  it('元素为 null 时返回空函数且不报错', () => {
    const detach = attachDragScroll(null)
    expect(typeof detach).toBe('function')
    expect(() => detach()).not.toThrow()
  })
})
