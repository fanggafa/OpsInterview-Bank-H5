import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import EntryCard from '@/components/EntryCard.vue'

/**
 * `EntryCard` 的回归测试。
 *
 * 首页那 7 张入口卡原本各写一遍「图标 + 标题 + 描述 + 箭头」的骨架，
 * 单是行尾箭头 SVG 就重复了 7 次。抽出来之后要守住两件事：
 * 1. 骨架仍然完整（图标槽 / 标题 / 描述 / 箭头都在）
 * 2. 动作类可以用 button、跳转类可以用 router-link（不能为了统一把跳转写死成 router.push）
 */

/** 最小可用的图标桩 */
const IconStub = {
  template: '<svg class="stub-icon" />',
}

function mountCard(props = {}, slots = {}) {
  return mount(EntryCard, {
    props,
    slots: {
      icon: IconStub,
      title: '每日一刷 30 题',
      desc: '随机抽取 30 选择题',
      ...slots,
    },
    global: {
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

describe('EntryCard · 骨架', () => {
  it('渲染图标槽、标题、描述和行尾箭头', () => {
    const wrapper = mountCard()
    expect(wrapper.find('.review__icon').exists()).toBe(true)
    expect(wrapper.find('.stub-icon').exists()).toBe(true)
    expect(wrapper.find('.review__title').text()).toContain('每日一刷 30 题')
    expect(wrapper.find('.review__desc').text()).toContain('随机抽取 30 选择题')
    expect(wrapper.find('.review__arrow').exists()).toBe(true)
  })

  it('tone 决定图标底色的修饰类', () => {
    const wrapper = mountCard({ tone: 'drill' })
    expect(wrapper.find('.review__icon').classes()).toContain('review__icon--drill')
  })

  it('不传 tone 时不加多余修饰类', () => {
    const wrapper = mountCard()
    const classes = wrapper.find('.review__icon').classes()
    expect(classes).toContain('review__icon')
    expect(classes.some((c) => c.startsWith('review__icon--'))).toBe(false)
  })

  it('variant 透传到根元素（如 review--daily）', () => {
    const wrapper = mountCard({ variant: 'review--daily' })
    expect(wrapper.classes()).toContain('review')
    expect(wrapper.classes()).toContain('review--daily')
  })
})

describe('EntryCard · 根元素形态', () => {
  it('默认渲染成 button（动作类卡片）', () => {
    const wrapper = mountCard()
    expect(wrapper.element.tagName).toBe('BUTTON')
  })

  it('tag=router-link 时渲染成链接，并带上 to', () => {
    const wrapper = mountCard({ tag: 'router-link', to: '/favorites' })
    expect(wrapper.element.tagName).toBe('A')
    expect(wrapper.attributes('href')).toBe('/favorites')
  })

  it('disabled 透传到 button（错题本为空时置灰）', () => {
    const wrapper = mountCard({ disabled: true })
    expect(wrapper.attributes('disabled')).toBeDefined()
  })
})

describe('EntryCard · 插槽', () => {
  it('badge 槽渲染在标题内部，不另起一行', () => {
    const wrapper = mountCard({}, { badge: '<span class="review__state">已作答</span>' })
    expect(wrapper.find('.review__title .review__state').exists()).toBe(true)
  })

  it('question 槽用题干版式（字号更大），desc 槽用普通副标题版式', () => {
    // 只给 question、不给 desc：模拟「每日一记」那种只显示题干、没有副标题的卡
    const onlyQuestion = mount(EntryCard, {
      slots: { icon: IconStub, title: '每日一记', question: '今天的题' },
    })
    expect(onlyQuestion.find('.review__desc').classes()).toContain('review__desc--question')

    const withDesc = mountCard()
    expect(withDesc.find('.review__desc').classes()).not.toContain('review__desc--question')
  })
})
