import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'

/**
 * 刷题页的「两步流程」：
 *
 * 1. 进入 `/practice` 先只显示**选择页**（两个居中按钮，不展示题目）
 * 2. 点选「做题模式」或「背题模式」后才渲染题卡
 *
 * 需求背景：之前进入页面即出题卡、顶部有模式按钮，用户要求
 * 「只要两个按钮居中做选择，不用展示题目」。
 */

/**
 * 夹具：简答与选择题并存，用来验证「两个模式题型互斥」。
 *
 * - 做题模式（practice）只看选择题：id 2、4（共 2 题）
 * - 背题模式（memorize）只看简答题：id 1、3（共 2 题）
 */
const FIXTURE = [
  { id: 1, type: 'short', category: 'Linux 基础', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t1'], frequency: '高频' },
  { id: 2, type: 'single', category: 'MySQL', difficulty: '中等', question: 'q2', answer: ['B'], tags: ['t2'], frequency: '中频', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], explanation: '解析文本够长了吧' },
  { id: 3, type: 'short', category: 'MySQL', difficulty: '困难', question: 'q3', answer: 'a3', tags: ['t3'], frequency: '低频' },
  { id: 4, type: 'single', category: 'Linux 基础', difficulty: '简单', question: 'q4', answer: ['A'], tags: ['t1'], frequency: '高频', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], explanation: '解析文本够长了吧' },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/practice', component: PracticeView }],
  })
}

let pinia
let study

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  study = useStudyStore()
})

async function mountPractice(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/practice', query })
  await router.isReady()
  const wrapper = mount(PracticeView, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/** 点选练习方式 */
async function pick(wrapper, keyword) {
  const btn = wrapper.findAll('.picker__btn').find((b) => b.text().includes(keyword))
  expect(btn).toBeTruthy()
  await btn.trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
}

/**
 * 在分类弹窗里选一个分类。
 *
 * 2027-01 起弹窗分两层（先知识域、再分类）—— 所以选一个分类要两步。
 * 夹具里的两个分类分属两个组：Linux 基础 → 基础与网络，MySQL → 数据库与存储。
 */
async function chooseCategory(wrapper, groupName, categoryName) {
  const group = wrapper.findAll('.cat-chip--group').find((g) => g.text().includes(groupName))
  expect(group, `找不到知识域「${groupName}」`).toBeTruthy()
  await group.trigger('click')
  await flushPromises()
  const cat = wrapper.findAll('.cat-chip').find((c) => c.text().includes(categoryName))
  expect(cat, `找不到分类「${categoryName}」`).toBeTruthy()
  await cat.trigger('click')
  await flushPromises()
}

describe('刷题页 · 选择页（两个居中按钮）', () => {
  it('进入后只显示选择页，不展示题目', async () => {
    const { wrapper } = await mountPractice()
    expect(wrapper.find('.picker').exists()).toBe(true)
    expect(wrapper.find('.stage').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(false)
  })

  it('选择页三个按钮：做题模式 / 背题模式 / 专项模式', async () => {
    const { wrapper } = await mountPractice()
    const btns = wrapper.findAll('.picker__btn')
    expect(btns).toHaveLength(3)
    expect(btns[0].text()).toContain('做题模式')
    expect(btns[1].text()).toContain('背题模式')
    expect(btns[2].text()).toContain('专项模式')
  })

  it('专项模式进去要先选分类，没选分类不出题', async () => {
    const { wrapper } = await mountPractice()
    const special = wrapper.findAll('.picker__btn')[2]
    await special.trigger('click')
    await flushPromises()
    // 停在分类选择屏，还没开始答题
    expect(wrapper.find('.cat-grid').exists()).toBe(true)
    expect(wrapper.find('.qcard-p').exists()).toBe(false)
  })

  it('弹窗分两层：先列知识域，点开才出它的分类', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()
    expect(wrapper.find('.catmask').exists()).toBe(true)

    // 第一层是知识域，不是分类：夹具里的 Linux 基础 / MySQL 都属于某个组
    const groups = wrapper.findAll('.cat-chip--group')
    expect(groups.length).toBeGreaterThan(0)
    expect(wrapper.find('.catbox__title').text()).toBe('选择分类')
    // 每个组带汇总题量与「还有一层」的箭头
    expect(groups[0].find('.cat-chip__count').text()).toMatch(/\d+/)
    expect(groups[0].find('.cat-chip__chev').exists()).toBe(true)
    // 分组层里不应该直接出现分类格（带色相的）
    expect(wrapper.findAll('.cat-chip:not(.cat-chip--group)')).toHaveLength(0)

    // 点开一个组才出分类，标题换成组名
    await groups[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.catbox__title').text()).toBe('基础与网络')
    const cats = wrapper.findAll('.cat-chip:not(.cat-chip--group)')
    expect(cats).toHaveLength(1)
    expect(cats[0].text()).toContain('Linux 基础')
    // 分类名前有同色圆点（2026-12 与收藏页 / 错题本的分类卡片对齐）
    expect(cats[0].find('.cat-chip__dot').exists()).toBe(true)
    // 圆点纯装饰：不进无障碍树，否则读屏会多念一个空节点
    expect(cats[0].find('.cat-chip__dot').attributes('aria-hidden')).toBe('true')
    // 圆点在名字前面（DOM 顺序即视觉顺序，都是 flex 子项）
    const order = cats[0].findAll('.cat-chip__dot, .cat-chip__name')
    expect(order[0].classes()).toContain('cat-chip__dot')
    // 还没进答题态
    expect(wrapper.find('.qcard-p').exists()).toBe(false)
  })

  it('专项模式：选中分类 + 点确定才进入答题态', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()

    const confirm = wrapper.findAll('.catbox__actions .btn')[1]
    // 没选分类时「确定」是禁用的
    expect(confirm.attributes('disabled')).toBeDefined()

    await chooseCategory(wrapper, '基础与网络', 'Linux 基础')
    // 选中态亮起，且确定按钮解禁
    expect(wrapper.findAll('.cat-chip--on')).toHaveLength(1)
    expect(confirm.attributes('disabled')).toBeUndefined()

    await confirm.trigger('click')
    await flushPromises()
    expect(wrapper.find('.catmask').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
  })

  it('分类层左键是「返回上级」，不是退出弹窗（分两层之后不能共用一个取消）', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()

    // 分组层：左键是「取消」，退出弹窗
    const left = () => wrapper.findAll('.catbox__actions .btn')[0]
    expect(left().text()).toBe('取消')

    await chooseCategory(wrapper, '数据库与存储', 'MySQL')
    // 分类层：左键变「‹ 返回」，点它只退一级，弹窗还在
    expect(left().text()).toContain('返回')

    const confirm = wrapper.findAll('.catbox__actions .btn')[1]
    expect(confirm.attributes('disabled')).toBeUndefined()

    await left().trigger('click')
    await flushPromises()
    // 没退出弹窗，只是回到了分组层
    expect(wrapper.find('.catmask').exists()).toBe(true)
    expect(wrapper.find('.catbox__title').text()).toBe('选择分类')
    expect(wrapper.findAll('.cat-chip--group').length).toBeGreaterThan(0)
    // 草稿被清掉：否则「确定」亮着，点下去进的是看不见的那题池
    expect(wrapper.findAll('.cat-chip--on')).toHaveLength(0)
    expect(confirm.attributes('disabled')).toBeDefined()
    // 左键又变回「取消」
    expect(left().text()).toBe('取消')
  })

  it('专项模式：分组层点取消关弹窗，仍停选择页且没开始答题', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()

    await wrapper.findAll('.catbox__actions .btn')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.catmask').exists()).toBe(false)
    expect(wrapper.findAll('.picker__btn')).toHaveLength(3)
    expect(wrapper.find('.qcard-p').exists()).toBe(false)
  })

  it('点遮罩仍是整窗退出（与「返回上级」区分开）', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()
    await chooseCategory(wrapper, '基础与网络', 'Linux 基础')

    await wrapper.find('.catmask').trigger('click')
    await flushPromises()
    expect(wrapper.find('.catmask').exists()).toBe(false)
    expect(wrapper.findAll('.picker__btn')).toHaveLength(3)
  })

  it('重新打开弹窗回到分组层，不记上次展开的组', async () => {
    const { wrapper } = await mountPractice()
    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()
    await chooseCategory(wrapper, '基础与网络', 'Linux 基础')
    // 退回分组层再取消，弹窗才关
    await wrapper.findAll('.catbox__actions .btn')[0].trigger('click')
    await flushPromises()
    await wrapper.findAll('.catbox__actions .btn')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.catmask').exists()).toBe(false)

    await wrapper.findAll('.picker__btn')[2].trigger('click')
    await flushPromises()
    expect(wrapper.find('.catbox__title').text()).toBe('选择分类')
    expect(wrapper.findAll('.cat-chip--on')).toHaveLength(0)
  })

  it('两个按钮各自说明自己的题型（互斥，不是共用同一套题库）', async () => {
    const { wrapper } = await mountPractice()
    const btns = wrapper.findAll('.picker__btn')
    expect(btns[0].text()).toContain('只有选择题')
    expect(btns[1].text()).toContain('只有简答题')
  })

  it('点「做题模式」后进入题卡，且只剩选择题', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '做题模式')
    expect(wrapper.find('.picker').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
    expect(wrapper.text()).toContain('第 1 / 2 题')
    // 选择题才有选项列表，简答题没有
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)
  })

  it('点「背题模式」后进入题卡，且只剩简答题', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '背题模式')
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
    expect(wrapper.text()).toContain('第 1 / 2 题')
    expect(wrapper.findAll('.option')).toHaveLength(0)
  })

  it('背题按钮把 studyMode 写进 URL', async () => {
    const { wrapper, router } = await mountPractice()
    await pick(wrapper, '背题模式')
    expect(router.currentRoute.value.query.studyMode).toBe('memorize')
  })

  it('带 studyMode=memorize 进来时，点背题直接用该模式', async () => {
    const { wrapper } = await mountPractice({ studyMode: 'memorize' })
    await pick(wrapper, '背题模式')
    expect(wrapper.text()).toContain('第 1 / 2 题')
  })

  it('选择页提示上次进度（若有）', async () => {
    study.saveProgress({ mode: 'sequential', studyMode: 'practice', category: null, index: 1 })
    const { wrapper } = await mountPractice()
    const tip = wrapper.find('.picker__resume')
    expect(tip.exists()).toBe(true)
    expect(tip.text()).toContain('上次停在')
  })

  it('无进度时选择页不显示上次进度提示', async () => {
    const { wrapper } = await mountPractice()
    expect(wrapper.find('.picker__resume').exists()).toBe(false)
  })

  it('随机模式的进度不显示提示（按位置续刷会落到另一道题）', async () => {
    // 兼容升级前遗留的 random 断点：新代码已不再写，但旧记录仍可能存在
    study.saveProgress({ mode: 'random', studyMode: 'practice', category: null, index: 1 })
    const { wrapper } = await mountPractice()
    expect(wrapper.find('.picker__resume').exists()).toBe(false)
  })
})

describe('刷题页 · 进入后的紧凑顶栏', () => {
  it('刷题中不再显示大标题栏，改为紧凑顶栏', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '做题模式')

    // 大标题栏（AppHeader）不在了
    expect(wrapper.find('.header').exists()).toBe(false)
    // 换成 ptop 紧凑顶栏
    expect(wrapper.find('.ptop').exists()).toBe(true)
  })

  it('题目顺序做成顶栏里整体一个圆角胶囊（中间分割），不再单独占一行', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '做题模式')

    const seg = wrapper.find('.ptop__seg[aria-label="题目顺序"]')
    expect(seg.exists()).toBe(true)
    expect(seg.attributes('role')).toBe('radiogroup')
    const items = seg.findAll('.ptop__seg-item')
    expect(items.map((o) => o.text())).toEqual(['顺序', '随机'])
  })

  it.each(['做题模式', '背题模式'])(
    '%s：顶栏不再有右上角模式切换按钮（也没有题型切换）',
    async (label) => {
      const { wrapper } = await mountPractice()
      await pick(wrapper, label)
      expect(wrapper.find('.ptop').exists()).toBe(true)
      // 旧的「做题模式 / 背题模式」切换按钮已移除
      expect(wrapper.find('.ptop .practice__mode-btn').exists()).toBe(false)
      // 普通模式在上一页已选定题型，顶栏不再提供「选择 / 简答」切换
      expect(wrapper.find('.ptop [aria-label="题型"]').exists()).toBe(false)
    }
  )

  it('顶栏带「返回」按钮、进度文字与进度条', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '做题模式')
    // 返回用箭头（不是 ✕，语义是「退回选择页」）
    const back = wrapper.find('.ptop__back')
    expect(back.exists()).toBe(true)
    expect(back.attributes('aria-label')).toContain('返回')
    expect(wrapper.find('.ptop__bar').exists()).toBe(true)
    expect(wrapper.find('.ptop__count').text()).toContain('第 1 / 2 题')
  })

  it('返回箭头是「横线+箭头」的标准样式，不是孤立的小 chevron', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/PracticeView.vue'), 'utf8')
    // 回归：早先用单个 chevron（M15 5l-7 7 7 7），反馈「很突兀」
    expect(src).not.toMatch(/M15 5l-7 7 7 7/)
    // 现在用带横线的箭头
    expect(src).toMatch(/M20 12H5M11 6l-6 6 6 6/)
  })

  it('返回按钮与全站 AppHeader 统一（透明底 / 圆形 / 同款图标）', () => {
    /**
     * 2026-11：原来这里要求刷题页返回按钮「有淡底色块 + 描边圆角」，
     * 但 AppHeader 的返回按钮是**透明圆形** —— 两个页面的返回键长得不一样，
     * 用户反馈「返回键不统一、看着丑」。
     * 现在统一到 AppHeader 那套，只有 :active 给反馈。
     */
    const src = readFileSync(resolve(process.cwd(), 'src/views/PracticeView.vue'), 'utf8')
    const block = src.slice(src.indexOf('.ptop__back {'), src.indexOf('.ptop__back:active'))
    expect(block).toMatch(/background:\s*transparent/)
    expect(block).toMatch(/border:\s*0/)
    expect(block).toMatch(/border-radius:\s*50%/)

    // 图标也要是同一个（带横线的返回箭头）
    expect(src).toContain('d="M20 12H5M11 6l-6 6 6 6"')

    // AppHeader 也用同一图标
    const header = readFileSync(resolve(process.cwd(), 'src/components/AppHeader.vue'), 'utf8')
    expect(header).toContain('d="M20 12H5M11 6l-6 6 6 6"')
  })

  it('点返回回到「选择练习方式」页（而不是跳走）', async () => {
    const { wrapper, router } = await mountPractice()
    await pick(wrapper, '做题模式')
    expect(wrapper.find('.ptop').exists()).toBe(true)

    const before = router.currentRoute.value.path
    await wrapper.find('.ptop__back').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 页码不变，但回到选择页
    expect(router.currentRoute.value.path).toBe(before)
    expect(wrapper.find('.picker').exists()).toBe(true)
    expect(wrapper.find('.ptop').exists()).toBe(false)
  })

  it('专项模式：顶栏右侧是「选择 / 简答」整体胶囊，默认选中选择', async () => {
    const { wrapper } = await mountPractice({ special: '1', category: 'MySQL', started: '1' })
    const type = wrapper.find('.ptop__seg[aria-label="题型"]')
    expect(type.exists()).toBe(true)
    expect(type.attributes('role')).toBe('radiogroup')
    const items = type.findAll('.ptop__seg-item')
    expect(items.map((o) => o.text())).toEqual(['选择', '简答'])
    expect(items[0].classes()).toContain('ptop__seg-item--on')
    expect(items[1].classes()).not.toContain('ptop__seg-item--on')
    // 旧的「做题模式 / 背题模式」单按钮不再出现
    expect(wrapper.find('.practice__mode-btn').exists()).toBe(false)
  })

  it('专项模式：点「简答」切到简答题队列（只留简答题、studyMode=memorize）', async () => {
    const { wrapper, router } = await mountPractice({ special: '1', category: 'MySQL', started: '1' })
    // MySQL 选择题为单选 1 道（夹具），简答 1 道
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)

    const items = wrapper.find('.ptop__seg[aria-label="题型"]').findAll('.ptop__seg-item')
    await items[1].trigger('click') // 简答
    await flushPromises()
    await wrapper.vm.$nextTick()

    const nextSeg = wrapper.find('.ptop__seg[aria-label="题型"]')
    const next = nextSeg.findAll('.ptop__seg-item')
    expect(next[1].classes()).toContain('ptop__seg-item--on')
    expect(next[0].classes()).not.toContain('ptop__seg-item--on')
    expect(wrapper.findAll('.option')).toHaveLength(0)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
    expect(router.currentRoute.value.query.studyMode).toBe('memorize')
    expect(router.currentRoute.value.query.special).toBe('1')
    expect(router.currentRoute.value.query.category).toBe('MySQL')

    // 再点回「选择」：回到选择题队列
    await next[0].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)
    expect(router.currentRoute.value.query.studyMode).toBe('practice')
  })

  it('切换胶囊：全圆角外框 + 中间分割，配色沿用原来的分段胶囊（玻璃底 / 细边框 / 灰字 / 选中实心主色）', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/PracticeView.vue'), 'utf8')
    // 旧的独立模式按钮已删除
    expect(src).not.toMatch(/\.practice__mode-btn\s*\{/)
    const block = src.slice(src.indexOf('.ptop__seg {'), src.indexOf('.ptop__seg-item {'))
    expect(block).toBeTruthy()
    expect(block).toMatch(/height:\s*30px/)
    expect(block).toMatch(/border-radius:\s*999px/)
    // 外框走全局玻璃：玻璃底 + 玻璃描边 + 模糊（随玻璃档位切换），不做模式主题色
    expect(block).toMatch(/background:\s*var\(--glass-bg-strong\)/)
    expect(block).toMatch(/border:\s*1px solid var\(--glass-border\)/)
    expect(block).toMatch(/backdrop-filter:\s*blur\(var\(--glass-blur\)\)/)
    const itemBlock = src.slice(src.indexOf('.ptop__seg-item {'), src.indexOf('.ptop__seg-item:active'))
    expect(itemBlock).toMatch(/border-radius:\s*999px/)
    expect(itemBlock).toMatch(/font-size:\s*12px/)
    expect(itemBlock).toMatch(/color:\s*var\(--c-text-3\)/)
    // 选中段：实心主色 + 白字
    expect(src).toMatch(/\.ptop__seg-item--on\s*\{[^}]*color:\s*#fff[^}]*background:\s*var\(--c-primary\)/)
    // 模式主题色类已移除，颜色不随做题 / 背题切换
    expect(src).not.toMatch(/\.ptop__seg--memorize/)
  })

  it('收藏按钮做题模式和背题模式都有（2026-12 起不再只限简答题）', async () => {
    /**
     * 旧规则是「收藏只收简答题」，所以做题模式（选择题）没有星标。
     * 2026-12 用户要求「刷题和考试页面的也没有星星」→ 两种模式都显示。
     */
    const practice = await mountPractice()
    await pick(practice.wrapper, '做题模式')
    expect(practice.wrapper.find('.qcard-p__meta .qcard-p__fav').exists()).toBe(true)

    const memorize = await mountPractice()
    await pick(memorize.wrapper, '背题模式')
    expect(memorize.wrapper.find('.qcard-p__meta .qcard-p__fav').exists()).toBe(true)
    // 页头里始终不应有收藏按钮
    expect(memorize.wrapper.find('.header__right .qcard-p__fav').exists()).toBe(false)
  })

  it('题头不显示历史的「答对/答错」标签（避免与结果条语义打架）', async () => {
    const { wrapper } = await mountPractice()
    await pick(wrapper, '做题模式')
    /**
     * 2026-11：移除了题头的 qcard-p__status。
     *
     * 它标的是「这道题以前的状态」：没作答时顶上写着「答错」，
     * 作答后又和下方「回答正确/错误」并排出现 —— 两处语义打架，
     * 用户会误以为「这题我刚答错了」。当前对错由 .result 负责。
     *
     * 题库列表里的状态标签保留（那里是浏览/筛选场景，只有一个标签，无歧义）。
     */
    expect(wrapper.find('.qcard-p__status').exists()).toBe(false)
  })

  it('顶栏在「随机 / 顺序」间切换会写入对应的 mode', async () => {
    const { wrapper, router } = await mountPractice()
    await pick(wrapper, '做题模式')

    // 默认已是 random，所以先切到「顺序」再切回「随机」，两次都要写进 query
    const items = wrapper.findAll('.ptop__seg[aria-label="题目顺序"] .ptop__seg-item')
    await items[0].trigger('click') // 顺序
    await flushPromises()
    expect(router.currentRoute.value.query.mode).toBe('sequential')

    await items[1].trigger('click') // 随机
    await flushPromises()
    expect(router.currentRoute.value.query.mode).toBe('random')
  })
})
