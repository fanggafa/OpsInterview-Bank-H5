import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import QuestionView from '@/views/QuestionView.vue'
import BankView from '@/views/BankView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'

/**
 * 从错题本 / 收藏进详情页时，**左右滑动必须只在该分类那批题里走**。
 *
 * 用户反馈：「某个分类计数是 6，但进去查看左右滑动会切到别的分类别的题目」。
 * 根因：详情页的上一题/下一题直接取 `bank.questions[index ± 1]`（全库），
 * 与「错题本里的那一批」毫无关系。
 *
 * 修复：入口带 `?scope=wrong|favorites&category=X`，
 * 详情页据此把切题范围收窄；切题时还要把这些参数保住，否则下一题就退回全库。
 */

const mk = (id, category, type = 'single') => ({
  id,
  type,
  category,
  difficulty: '中等',
  question: `q${id}`,
  options:
    type === 'single'
      ? [
          { key: 'A', text: 'a' },
          { key: 'B', text: 'b' },
        ]
      : undefined,
  answer: type === 'single' ? ['A'] : 'a2',
  explanation: '解析文本够长了吧够长了吧',
  tags: ['t'],
  frequency: '中频',
})

/** MySQL 3 题（1-3）· Nginx 2 题（11-12） */
const FIXTURE = [mk(1, 'MySQL'), mk(2, 'MySQL'), mk(3, 'MySQL'), mk(11, 'Nginx'), mk(12, 'Nginx')]

let pinia
let mounted

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/bank', component: { template: '<div/>' } },
      { path: '/favorites', component: { template: '<div/>' } },
      { path: '/wrong', component: { template: '<div/>' } },
      { path: '/question/:id', component: QuestionView },
    ],
  })
}

async function mountDetail(id, query = {}) {
  const router = makeRouter()
  await router.push({ path: `/question/${id}`, query })
  await router.isReady()
  const wrapper = mount(QuestionView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted = wrapper
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/** 挂载题库页（用于验证「筛完点卡片进详情」真的把范围带过去了） */
async function mountBank(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/bank', query })
  await router.isReady()
  const wrapper = mount(BankView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted = wrapper
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  useStudyStore()
})

afterEach(() => {
  if (mounted) {
    mounted.unmount()
    mounted = null
  }
  document.body.innerHTML = ''
})

describe('详情页 · 滑动范围限定在来源那批题', () => {
  it('从错题本进 MySQL 分类：滑动只在这 3 题里，不会串到 Nginx', async () => {
    const study = useStudyStore()
    for (const q of FIXTURE) study.markUnknown(q.id)

    const { wrapper } = await mountDetail(1, { from: '/wrong', scope: 'wrong', category: 'MySQL' })

    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([1, 2, 3])
    expect(wrapper.vm.nextQuestion.id).toBe(2)
    expect(wrapper.vm.prevQuestion).toBeNull()
    // Nginx 的题不在范围内
    expect(wrapper.vm.scopedList.map((q) => q.id)).not.toContain(11)

    // 走到最后一题：没有下一题，不会跳到 Nginx
    const last = await mountDetail(3, { from: '/wrong', scope: 'wrong', category: 'MySQL' })
    expect(last.wrapper.vm.nextQuestion).toBeNull()
  })

  it('从收藏进分类：范围是收藏里那批题', async () => {
    const study = useStudyStore()
    // 收藏只收简答题，这里直接把 favorites 写进去模拟历史数据
    study.favorites = [11, 12]

    const { wrapper } = await mountDetail(11, { from: '/favorites', scope: 'favorites', category: 'Nginx' })
    expect(wrapper.vm.scopedList.map((q) => q.id).sort((a, b) => a - b)).toEqual([11, 12])
    expect(wrapper.vm.scopedList.length).toBe(2)
  })

  it('不带 scope 时仍是全库顺序（题库页那种浏览场景）', async () => {
    const { wrapper } = await mountDetail(1, { from: '/bank' })
    expect(wrapper.vm.scopedList.length).toBe(FIXTURE.length)
    expect(wrapper.vm.nextQuestion.id).toBe(2)
  })

  it('切题时 URL 保留 scope 与 category（否则切一次就退回全库）', async () => {
    const study = useStudyStore()
    for (const q of FIXTURE) study.markUnknown(q.id)
    const { wrapper, router } = await mountDetail(1, { from: '/wrong', scope: 'wrong', category: 'MySQL' })

    // router.push 是异步的，必须 await 才能读到新路由
    await wrapper.vm.go(wrapper.vm.nextQuestion)
    await flushPromises()

    expect(router.currentRoute.value.query.scope).toBe('wrong')
    expect(router.currentRoute.value.query.category).toBe('MySQL')
    expect(router.currentRoute.value.query.from).toBe('/wrong')
    expect(String(router.currentRoute.value.path)).toBe('/question/2')
  })

  it('题已不在那批里时（如刚被移出错题本）停在原地，不退回全库', async () => {
    const { wrapper } = await mountDetail(1, { from: '/wrong', scope: 'wrong', category: 'MySQL' })
    // 错题本为空 → 列表里没有当前题，兜底成单元素列表
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([1])
    expect(wrapper.vm.prevQuestion).toBeNull()
    expect(wrapper.vm.nextQuestion).toBeNull()
  })
})

/** 题库筛选用的夹具：覆盖分类 / 题型 / 维度 / 难度 / 频率 / 关键词 / 知识域 */
const bankQ = (id, category, type, extra = {}) => ({
  id,
  type,
  category,
  difficulty: '中等',
  frequency: '中频',
  dimension: '原理',
  question: `q${id}`,
  options:
    type === 'short'
      ? undefined
      : [
          { key: 'A', text: 'a' },
          { key: 'B', text: 'b' },
        ],
  answer: type === 'short' ? 'a2' : type === 'multiple' ? ['A', 'B'] : ['A'],
  explanation: '解析文本够长了吧够长了吧',
  tags: ['t'],
  ...extra,
})

/**
 * Go 语言：2 简答 + 1 单选 + 1 多选；Python：1 简答 + 1 单选；MySQL 单选；Linux 简答。
 * 「Go 语言 + 简答」正好 2 题，与用户报的「筛选后 8 题、滑动却出现选择题」同一形态。
 */
const BANK_FIXTURE = [
  bankQ(101, 'Go 语言', 'short', { question: 'Go 简答一' }),
  bankQ(102, 'Go 语言', 'short', { question: 'Go 简答二' }),
  bankQ(103, 'Go 语言', 'single', { question: 'Go 单选一' }),
  bankQ(104, 'Go 语言', 'multiple', { question: 'Go 多选一' }),
  bankQ(105, 'Python', 'short', { question: 'Python 简答' }),
  bankQ(106, 'Python', 'single', {
    question: 'Python 单选',
    difficulty: '困难',
    frequency: '低频',
    dimension: '优化',
  }),
  bankQ(107, 'MySQL', 'single', { question: 'MySQL 单选', dimension: '排查' }),
  bankQ(108, 'Linux 基础', 'short', {
    question: 'Linux 简答',
    difficulty: '简单',
    frequency: '高频',
  }),
]

/**
 * 组合筛选专用：每题只差一个条件，去掉哪个筛选条件就会多出对应那道题。
 * 用来证明 scope=bank 不是只认分类，而是把五个维度全部算进去。
 */
const FILTER_FIXTURE = [
  bankQ(201, 'Go 语言', 'multiple', { difficulty: '简单', frequency: '高频', dimension: '优化' }),
  bankQ(202, 'Go 语言', 'multiple', { difficulty: '简单', frequency: '高频', dimension: '原理' }),
  bankQ(203, 'Go 语言', 'multiple', { difficulty: '中等', frequency: '高频', dimension: '优化' }),
  bankQ(204, 'Go 语言', 'multiple', { difficulty: '简单', frequency: '中频', dimension: '优化' }),
  bankQ(205, 'Go 语言', 'single', { difficulty: '简单', frequency: '高频', dimension: '优化' }),
  bankQ(206, 'Go 语言', 'short', { difficulty: '简单', frequency: '高频', dimension: '优化' }),
  bankQ(207, 'Python', 'multiple', { difficulty: '简单', frequency: '高频', dimension: '优化' }),
]

describe('详情页 · 从题库筛选结果进入时，滑动范围跟随筛选（scope=bank）', () => {
  beforeEach(() => {
    useBankStore().questions = BANK_FIXTURE
  })

  const bankRoute = (backQuery = '', extra = {}) => ({
    from: '/bank',
    scope: 'bank',
    ...(backQuery ? { backQuery } : {}),
    ...extra,
  })

  it('Go 语言 + 简答：只在这 2 题里切，不会滑到选择题', async () => {
    const { wrapper } = await mountDetail(101, bankRoute('category=Go 语言&type=short'))
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([101, 102])
    expect(wrapper.vm.nextQuestion.id).toBe(102)
    expect(wrapper.vm.prevQuestion).toBeNull()

    const last = await mountDetail(102, bankRoute('category=Go 语言&type=short'))
    expect(last.wrapper.vm.nextQuestion).toBeNull()
    expect(last.wrapper.vm.scopedList.some((q) => q.type !== 'short')).toBe(false)
  })

  it('分类 + 题型 + 维度 + 难度 + 频率 组合全部生效', async () => {
    useBankStore().questions = FILTER_FIXTURE
    const full =
      'category=Go 语言&type=multiple&difficulty=简单&frequency=高频&dimension=优化'
    const { wrapper } = await mountDetail(201, bankRoute(full))
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([201])
    expect(wrapper.vm.prevQuestion).toBeNull()
    expect(wrapper.vm.nextQuestion).toBeNull()

    // 去掉任一条件，对应「只差这一项」的那道题就会重新进入范围
    const cases = [
      ['category=Go 语言&type=multiple&difficulty=简单&frequency=高频', [201, 202]],
      ['category=Go 语言&type=multiple&frequency=高频&dimension=优化', [201, 203]],
      ['category=Go 语言&type=multiple&difficulty=简单&dimension=优化', [201, 204]],
      ['category=Go 语言&difficulty=简单&frequency=高频&dimension=优化', [201, 205, 206]],
      ['type=multiple&difficulty=简单&frequency=高频&dimension=优化', [201, 207]],
    ]
    for (const [backQuery, expected] of cases) {
      const { wrapper: w } = await mountDetail(201, bankRoute(backQuery))
      expect(w.vm.scopedList.map((q) => q.id), backQuery).toEqual(expected)
    }
  })

  it('关键词搜索：范围是命中关键词的那些题', async () => {
    const { wrapper } = await mountDetail(105, bankRoute('q=Python'))
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([105, 106])
  })

  it('只选知识域（未选具体分类）：范围是整组的题', async () => {
    const { wrapper } = await mountDetail(
      101,
      bankRoute('', { group: 'AI 与编程语言' })
    )
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([101, 102, 103, 104, 105, 106])
    expect(wrapper.vm.scopedList.map((q) => q.id)).not.toContain(107)
    expect(wrapper.vm.scopedList.map((q) => q.id)).not.toContain(108)
  })

  it('知识域 + 题型可叠加：AI 与编程语言里的简答题', async () => {
    const { wrapper } = await mountDetail(
      101,
      bankRoute('type=short', { group: 'AI 与编程语言' })
    )
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([101, 102, 105])
  })

  it('已选具体分类时不再叠加知识域（与题库页 groupFilter 同口径）', async () => {
    const { wrapper } = await mountDetail(
      105,
      bankRoute('category=Python&type=short', { group: 'AI 与编程语言' })
    )
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([105])
  })

  it('切题时保留 scope=bank、backQuery 与 group（否则滑一次就退回全库）', async () => {
    const backQuery = 'category=Go 语言&type=short&page=2'
    const { wrapper, router } = await mountDetail(101, bankRoute(backQuery))
    await wrapper.vm.go(wrapper.vm.nextQuestion)
    await flushPromises()

    const q = router.currentRoute.value
    expect(String(q.path)).toBe('/question/102')
    expect(q.query.scope).toBe('bank')
    expect(q.query.from).toBe('/bank')
    // 筛选串会被重新序列化（空格→+、中文百分号编码），按参数值断言语义不变
    const kept = new URLSearchParams(q.query.backQuery)
    expect(kept.get('category')).toBe('Go 语言')
    expect(kept.get('type')).toBe('short')
    expect(kept.get('page')).toBe('2')

    const grouped = await mountDetail(101, bankRoute('', { group: 'AI 与编程语言' }))
    await grouped.wrapper.vm.go(grouped.wrapper.vm.nextQuestion)
    await flushPromises()
    expect(grouped.router.currentRoute.value.query.scope).toBe('bank')
    expect(grouped.router.currentRoute.value.query.group).toBe('AI 与编程语言')
  })

  it('当前题不在筛选结果里时停在原地，不退回全库', async () => {
    const { wrapper } = await mountDetail(101, bankRoute('category=Python&type=short'))
    expect(wrapper.vm.scopedList.map((q) => q.id)).toEqual([101])
    expect(wrapper.vm.prevQuestion).toBeNull()
    expect(wrapper.vm.nextQuestion).toBeNull()
  })

  it('题库页点卡片进详情时带上 scope=bank 与筛选串', async () => {
    const { wrapper, router } = await mountBank({ category: 'Go 语言', type: 'short' })
    expect(wrapper.findAll('.qcard')).toHaveLength(2)
    await wrapper.find('.qcard').trigger('click')
    await flushPromises()

    const q = router.currentRoute.value
    expect(String(q.path)).toBe('/question/101')
    expect(q.query.from).toBe('/bank')
    expect(q.query.scope).toBe('bank')
    expect(q.query.backQuery).toContain('category=Go')
    expect(q.query.backQuery).toContain('type=short')
  })

  it('题库页只选知识域时点卡片进详情会带上 group', async () => {
    const { wrapper, router } = await mountBank()
    await wrapper.find('.fbar__head').trigger('click')
    await wrapper.vm.$nextTick()
    const cell = wrapper
      .findAll('.fbar__cell')
      .find((b) => b.find('.fbar__cell-name').text() === 'AI 与编程语言')
    expect(cell, '找不到「AI 与编程语言」知识域').toBeTruthy()
    await cell.trigger('click')
    await wrapper.vm.$nextTick()

    await wrapper.find('.qcard').trigger('click')
    await flushPromises()

    const q = router.currentRoute.value
    expect(q.query.scope).toBe('bank')
    expect(q.query.group).toBe('AI 与编程语言')
    expect(q.query.backQuery).toBeUndefined()
  })
})
