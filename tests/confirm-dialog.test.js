import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

/**
 * ConfirmDialog 的单元测试。
 *
 * 这个组件是从两处**逐字重复**的弹窗里抽出来的（开考确认 + 退出确认），
 * 抽出后成为两处唯一的行为来源 —— 组件坏了，两个功能一起坏。
 * 所以这里断的是组件契约本身，不是某个调用方。
 */
function mountDialog(props = {}) {
  return mount(ConfirmDialog, {
    props: { open: true, title: '开始考试？', desc: '抽 30 题', ...props },
    attachTo: document.body,
  })
}

describe('ConfirmDialog', () => {
  it('open 为 false 时不渲染任何东西', () => {
    const wrapper = mount(ConfirmDialog, {
      props: { open: false, title: 'x' },
    })
    expect(wrapper.find('.confirm-mask').exists()).toBe(false)
  })

  it('渲染标题与说明', () => {
    const wrapper = mountDialog()
    expect(wrapper.find('.confirm-box__title').text()).toBe('开始考试？')
    expect(wrapper.find('.confirm-box__desc').text()).toBe('抽 30 题')
  })

  it('没有说明时不渲染说明元素', () => {
    /**
     * 说明是可选的：某些确认只需要一句标题。
     * 但空的 `<p>` 会占掉标题下方的间距，让弹窗看起来中间塌了一块。
     */
    const wrapper = mountDialog({ desc: '' })
    expect(wrapper.find('.confirm-box__desc').exists()).toBe(false)
  })

  it('默认形态：主按钮在第一个，点是就确认', async () => {
    const wrapper = mountDialog({ confirmText: '开始考试', cancelText: '先不开始' })
    const btns = wrapper.findAll('.confirm-box__actions .btn')

    expect(btns).toHaveLength(2)
    expect(btns[0].text()).toBe('开始考试')
    expect(btns[0].classes()).toContain('btn--primary')
    expect(btns[1].text()).toBe('先不开始')

    await btns[0].trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })

  it('danger 形态：主位让给取消，破坏性动作用描边红', async () => {
    /**
     * 退出/清空这类动作，用户**默认不该走那条路**。
     * 实心红按钮会把视觉重心抢走，等于在推着用户点它。
     */
    const wrapper = mountDialog({ danger: true, confirmText: '确定退出', cancelText: '继续答题' })
    const btns = wrapper.findAll('.confirm-box__actions .btn')

    expect(btns[0].text()).toBe('继续答题')
    expect(btns[0].classes()).toContain('btn--primary')
    expect(btns[1].text()).toBe('确定退出')
    expect(btns[1].classes()).toContain('btn--danger-outline')

    await btns[1].trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('点遮罩空白处取消，点盒子内部不取消', async () => {
    const wrapper = mountDialog()

    // 点盒子内部：事件冒到 mask 但 target 不是 mask 自身，不该关
    await wrapper.find('.confirm-box').trigger('click')
    expect(wrapper.emitted('cancel')).toBeUndefined()

    await wrapper.find('.confirm-mask').trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('Esc 关闭', async () => {
    const wrapper = mountDialog()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('open 为 false 时 Esc 不触发取消', async () => {
    const wrapper = mountDialog({ open: false })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })

  it('打开时锁背景滚动，关闭后还原', async () => {
    /**
     * 弹窗下面的题目列表不该跟着手指滚 —— 尤其在考试页，
     * 滑动穿透会让用户在确认框上滑动却把底下的题翻走了。
     */
    document.body.style.overflow = ''
    const wrapper = mountDialog()
    expect(document.body.style.overflow).toBe('hidden')

    await wrapper.setProps({ open: false })
    expect(document.body.style.overflow).toBe('')
  })

  it('卸载时一定解锁，不能把整页永久锁死', async () => {
    /**
     * 这是锁滚动的经典事故：组件被 v-if 干掉时没还原，
     * 用户回到首页发现整页滚不动，且刷新前无法恢复。
     */
    const wrapper = mountDialog()
    expect(document.body.style.overflow).toBe('hidden')

    wrapper.unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('两种图标形态都渲染出 svg', () => {
    for (const icon of ['alert', 'clock']) {
      const wrapper = mountDialog({ icon })
      expect(wrapper.find('.confirm-box__icon svg').exists()).toBe(true)
      expect(wrapper.find(`.confirm-box__icon--${icon}`).exists()).toBe(true)
    }
  })

  it('插槽内容渲染在说明与按钮之间', () => {
    const wrapper = mount(ConfirmDialog, {
      props: { open: true, title: 't' },
      slots: { default: '<div class="my-stats">3/30</div>' },
      attachTo: document.body,
    })
    expect(wrapper.find('.my-stats').exists()).toBe(true)
    // 位置：在按钮区之前
    const html = wrapper.html()
    expect(html.indexOf('my-stats')).toBeLessThan(html.indexOf('confirm-box__actions'))
  })

  /**
   * 用户原话：「弹窗这个部分太浅了，明暗两个主题都很淡」。
   *
   * 指弹窗顶上那个压边的圆标。成因和题号条「已作答」那回一样：
   * `-weak` 是为**大面积**铺底设计的（整块按钮），铺在 46px 的圆上、
   * 周围又是玻璃卡片时几乎看不出填过色。
   *
   * 修法是改用为小面积设计、深一档的 `-soft`，并补一圈同色描边
   * 把圆的边界交代清楚 —— 否则加深了也只是「一坨颜色」，没有形状。
   */
  it('顶上圆标用 -soft 而非 -weak，并有描边勾出边界', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(resolve(__dirname, '../src/components/ConfirmDialog.vue'), 'utf8')

    const block = (sel) => {
      const i = src.indexOf(sel)
      expect(i, `缺少 ${sel}`).toBeGreaterThan(-1)
      return src.slice(i, src.indexOf('}', i))
    }

    for (const kind of ['alert', 'clock']) {
      const css = block(`.confirm-box__icon--${kind}`)
      expect(css, `${kind} 应改用 -soft`).toContain(`--c-${kind === 'alert' ? 'danger' : 'primary'}-soft`)
      expect(css, `${kind} 不该再用 -weak`).not.toContain('-weak')
      expect(css, `${kind} 应有描边`).toContain('border-color')
    }
  })

  it('两支 -soft 变量在两套主题里都有定义（各一次）', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const css = readFileSync(resolve(__dirname, '../src/assets/styles.css'), 'utf8')

    // 浅色块与深色块各自声明一次，共 2 次 —— 漏一套主题就是「一个主题很淡」
    for (const name of ['--c-primary-soft', '--c-danger-soft']) {
      const hits = css.match(new RegExp(`${name}:`, 'g')) || []
      expect(hits.length, `${name} 应恰好声明 2 次（浅 / 深）`).toBe(2)
    }
  })
})
