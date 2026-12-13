import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ProfileView from '@/views/ProfileView.vue'
import MeView from '@/views/MeView.vue'
import { PROFILE_DEFAULTS, useProfileStore } from '@/stores/profileStore'
import { STORAGE_KEYS } from '@/utils/constants'

/**
 * 个人资料页：编辑名称 / 格言 / 仓库 / 邮箱。
 *
 * 这一页最容易出错的地方不是「能不能输入」，而是**边界值**：
 * 留空是不是真的回默认、超长是不是真的被拦住、
 * 改完回卡片看不看得见。所以断言都对着 store 与实际值做，不对着 DOM 做。
 */

let pinia

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile', component: ProfileView },
      { path: '/me', component: MeView },
    ],
  })
}

async function mountProfile() {
  const router = makeRouter()
  await router.push('/profile')
  await router.isReady()
  const wrapper = mount(ProfileView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

/** 按 label 文字找输入框 */
function inputOf(wrapper, label) {
  const field = wrapper.findAll('.field').find((f) => f.find('.field__label').text().includes(label))
  return field ? field.find('input') : null
}

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
})

describe('个人资料页 · 结构', () => {
  it('六格都在，且顺序与卡片一致：名称 / 格言 / 微信 / QQ / 邮箱 / 仓库链接', async () => {
    const { wrapper } = await mountProfile()
    const labels = wrapper.findAll('.field__label').map((n) => n.text())
    expect(labels).toHaveLength(6)
    expect(labels[0]).toContain('名称')
    expect(labels[1]).toContain('格言')
    expect(labels[2]).toContain('微信')
    expect(labels[3]).toContain('QQ')
    expect(labels[4]).toContain('邮箱')
    expect(labels[5]).toContain('仓库链接')
  })

  it('输入框预填当前值：名称 / 格言有默认，联系方式为空', async () => {
    const { wrapper } = await mountProfile()
    expect(inputOf(wrapper, '名称').element.value).toBe(PROFILE_DEFAULTS.name)
    expect(inputOf(wrapper, '格言').element.value).toBe(PROFILE_DEFAULTS.motto)
    // 微信 / QQ / 邮箱默认是空串，输入框就该是空的
    expect(inputOf(wrapper, '微信').element.value).toBe('')
    expect(inputOf(wrapper, 'QQ').element.value).toBe('')
    expect(inputOf(wrapper, '邮箱').element.value).toBe('')
  })

  it('没有「保存」按钮 —— 失焦即存', async () => {
    // 单行显示文案没有「填错要回滚」的场景，多一个按钮只会让人怀疑生效没有
    const { wrapper } = await mountProfile()
    const buttons = wrapper.findAll('button').map((b) => b.text())
    expect(buttons.some((t) => t.includes('保存'))).toBe(false)
  })

  it('标题是「个人资料」而不是「我的」', async () => {
    const { wrapper } = await mountProfile()
    expect(wrapper.find('.header').text()).toContain('个人资料')
  })
})

describe('个人资料页 · 编辑落盘', () => {
  it('改格言并失焦 → 写进 store，卡片下一次渲染就是新值', async () => {
    const { wrapper } = await mountProfile()
    const profile = useProfileStore()
    const input = inputOf(wrapper, '格言')
    await input.setValue('纸上得来终觉浅')
    await input.trigger('blur')

    expect(profile.motto).toBe('纸上得来终觉浅')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE)).motto).toBe('纸上得来终觉浅')
  })

  it('只输入不失焦不落盘（避免每敲一个字就写一次）', async () => {
    const { wrapper } = await mountProfile()
    const profile = useProfileStore()
    await inputOf(wrapper, '格言').setValue('还没失焦')

    expect(profile.motto).toBe(PROFILE_DEFAULTS.motto)
  })

  it('清空后失焦 → 卡片上该行不显示，输入框保持为空', async () => {
    const { wrapper } = await mountProfile()
    const profile = useProfileStore()
    const input = inputOf(wrapper, '格言')
    await input.setValue('')
    await input.trigger('blur')
    await flushPromises()

    /**
     * 2026-12 改语义：删掉就是删掉。
     * 早先会把默认值填回输入框，于是「想清掉格言」的人怎么删都删不掉。
     */
    expect(profile.motto).toBe('')
    expect(profile.showMotto).toBe(false)
    expect(input.element.value).toBe('')
  })

  it('改了四项之后卡片全跟着变', async () => {
    const { wrapper, router } = await mountProfile()

    await inputOf(wrapper, '名称').setValue('某位运维')
    await inputOf(wrapper, '名称').trigger('blur')
    await inputOf(wrapper, '格言').setValue('绝知此事要躬行')
    await inputOf(wrapper, '格言').trigger('blur')
    await inputOf(wrapper, '仓库链接').setValue('https://github.com/foo/bar')
    await inputOf(wrapper, '仓库链接').trigger('blur')
    await inputOf(wrapper, '邮箱').setValue('hi@foo.dev')
    await inputOf(wrapper, '邮箱').trigger('blur')

    await router.push('/me')
    await flushPromises()
    const card = mount(MeView, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(card.find('.profile__name').text()).toBe('某位运维')
    expect(card.find('.profile__motto').text()).toBe('绝知此事要躬行')
    expect(card.find('.profile__mail').attributes('href')).toBe('mailto:hi@foo.dev')
  })

  it('maxlength 按字段各自的额度给（格言 40，链接 200）', async () => {
    const { wrapper } = await mountProfile()
    expect(inputOf(wrapper, '格言').attributes('maxlength')).toBe('40')
    expect(inputOf(wrapper, '仓库链接').attributes('maxlength')).toBe('200')
  })
})

describe('个人资料页 · 提示与保护', () => {
  it('邮箱格式不对时给出提示', async () => {
    const { wrapper } = await mountProfile()
    const input = inputOf(wrapper, '邮箱')
    await input.setValue('not-an-email')
    await flushPromises()
    expect(wrapper.find('.field__warn').exists()).toBe(true)
  })

  it('邮箱空着不算错（空着就是不显示那一行）', async () => {
    const { wrapper } = await mountProfile()
    await inputOf(wrapper, '邮箱').setValue('')
    await flushPromises()
    expect(wrapper.find('.field__warn').exists()).toBe(false)
  })

  /**
   * placeholder 分两类：**有默认值**的写「默认：xxx」，**没有的**写「选填」。
   *
   * 第一层是 2026-12 踩过的：早先 placeholder 直接写默认值本身，
   * 输入框空着却显示着「独学而无友，则孤陋而寡闻」，
   * 用户以为这格填好了，回卡片发现那一行不见了 —— 报「有默认信息怎么卡片不显示」。
   * 占位符是**建议值**，长得像已有值就是 bug。
   *
   * 第二层是同一批改默认值时冒出来的：微信 / QQ / 邮箱的默认值改成空串后，
   * 无脑套 `默认：${DEFAULTS}` 会让占位符变成光秃秃一个「默认：」，
   * 看着像渲染漏了个值。默认值不存在时就不该提「默认」二字。
   */
  it('占位符：有默认值的写「默认：」，没有的写「选填」', async () => {
    const { wrapper } = await mountProfile()

    // 这三格有默认值
    for (const label of ['名称', '格言', '仓库链接']) {
      const ph = inputOf(wrapper, label).attributes('placeholder')
      expect(ph).toMatch(/^默认：/)
      // 「默认：」后面必须真的有内容
      expect(ph.replace(/^默认：/, '').trim().length).toBeGreaterThan(0)
    }

    // 这三格默认是空串，不能再写「默认：」
    for (const label of ['微信', 'QQ', '邮箱']) {
      const ph = inputOf(wrapper, label).attributes('placeholder')
      expect(ph).not.toMatch(/^默认：/)
      // 空占位符也算不合格 —— 用户不知道该不该填
      expect(ph.trim().length).toBeGreaterThan(0)
      expect(ph).toContain('选填')
    }
  })

  it('每格标出「卡片上显示 / 隐藏」的实际后果', async () => {
    const { wrapper } = await mountProfile()
    const states = wrapper.findAll('.field__state')
    expect(states).toHaveLength(6)
    /**
     * 默认状态下不再是六个「显示」：名称 / 格言 / 仓库有值，
     * 微信 / QQ / 邮箱是空串 —— 那三格应当是「卡片上隐藏」，
     * 而且带 --off 类。否则用户看着六个「显示」，
     * 回卡片只找到三行，又是「怎么没显示」。
     */
    const on = states.map((s) => s.text())
    expect(on[0]).toBe('卡片上显示') // 名称
    expect(on[1]).toBe('卡片上显示') // 格言
    expect(on[2]).toBe('卡片上隐藏') // 微信
    expect(on[3]).toBe('卡片上隐藏') // QQ
    expect(on[4]).toBe('卡片上隐藏') // 邮箱
    expect(on[5]).toBe('卡片上显示') // 仓库
    expect(states[2].classes()).toContain('field__state--off')
    expect(states[4].classes()).toContain('field__state--off')

    await inputOf(wrapper, '格言').setValue('')
    await flushPromises()
    const after = wrapper.findAll('.field__state')
    // 空格言那格变成「卡片上隐藏」，且带 --off 类
    expect(after[1].text()).toBe('卡片上隐藏')
    expect(after[1].classes()).toContain('field__state--off')
    expect(after[0].text()).toBe('卡片上显示')
  })

  it('说明文字不出现裸露的 Markdown 星号', async () => {
    const { wrapper } = await mountProfile()
    const hint = wrapper.find('.hint').text()
    expect(hint).not.toContain('**')
    expect(hint).toContain('不会上传到任何服务器')
  })

  it('恢复默认要两次点击，第一次只进确认态', async () => {
    const { wrapper } = await mountProfile()
    const profile = useProfileStore()
    profile.setField('motto', '临时的一句')
    await flushPromises()

    const reset = wrapper.find('.action')
    await reset.trigger('click')
    // 第一次点击不许真的恢复 —— 手滑一下就丢格言不可接受
    expect(profile.motto).toBe('临时的一句')
    expect(reset.text()).toContain('再点一次')

    await reset.trigger('click')
    expect(profile.motto).toBe(PROFILE_DEFAULTS.motto)
  })

  it('清空资料也要两次点击，清完卡片只剩名称与状态', async () => {
    const { wrapper } = await mountProfile()
    const profile = useProfileStore()

    const clear = wrapper.find('.action--danger')
    await clear.trigger('click')
    // 第一次点击不许真删
    expect(profile.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(clear.text()).toContain('再点一次')

    await clear.trigger('click')
    await flushPromises()
    expect(profile.motto).toBe('')
    expect(profile.wechat).toBe('')
    expect(profile.qq).toBe('')
    expect(profile.showRepo).toBe(false)
    expect(profile.showEmail).toBe(false)
    // 名称保留 —— 头像旁边不能秃一块
    expect(profile.name).toBe(PROFILE_DEFAULTS.name)
  })

  it('删空格言后回卡片，那一行整行消失', async () => {
    const { wrapper, router } = await mountProfile()
    const input = inputOf(wrapper, '格言')
    await input.setValue('')
    await input.trigger('blur')
    await flushPromises()

    await router.push('/me')
    await flushPromises()
    const card = mount(MeView, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(card.find('.profile__motto').exists()).toBe(false)
    // 状态行仍在 —— 它是算出来的，不是资料
    expect(card.find('.profile__sub').exists()).toBe(true)
  })

  it('保存后短暂显示「已保存」', async () => {
    const { wrapper } = await mountProfile()
    const input = inputOf(wrapper, '格言')
    await input.setValue('改一下')
    await input.trigger('blur')
    await flushPromises()
    expect(wrapper.find('.field__saved').exists()).toBe(true)
  })
})
