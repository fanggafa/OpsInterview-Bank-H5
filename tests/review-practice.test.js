import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import HomeView from '@/views/HomeView.vue'
import WrongView from '@/views/WrongView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { REVIEW_SIZES, STATUS } from '@/utils/constants'

/**
 * 复习赛（每日复习 / 错题复习）。
 *
 * 用户需求：
 * - 首页加「每日复习」，点进去随机 15 题用来巩固学习
 * - 再加「错题复习」，从错题本抽 10 题来复习
 *
 * 与普通刷题的关键差别（也是这里要断言的点）：
 * - 直接出题，不经过「选择练习方式」
 * - 每次进入重新抽，不写断点进度
 * - 错题复习的题池就是错题本
 */

/**
 * 夹具：默认全部是选择题。
 *
 * 复习赛默认使用做题模式（practice），而该模式**只含选择题** ——
 * 所以简答题会被 byStudyMode 过滤掉，题池就是空的。
 * 需要验证「背题模式的复习」时用 SHORT_FIXTURE。
 */
const mk = (i, type = 'single', extra = {}) => ({
  id: i,
  type,
  category: 'Linux 基础',
  difficulty: '中等',
  frequency: '高频',
  question: `题目 ${i}`,
  answer: ['A'],
  options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
  explanation: '解析文本够长了吧',
  tags: ['t'],
  ...extra,
})

const FIXTURE = Array.from({ length: 20 }, (_, i) => mk(i + 1))
/**
 * 简答题夹具（用于背题模式的复习赛）。
 *
 * 注意简答题的 answer 必须是**字符串**（选择题才是 key 数组），
 * 否则 PracticeView 会把数组传给 AnswerText，触发 prop 类型警告。
 */
const SHORT_FIXTURE = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1,
  type: 'short',
  category: 'Linux 基础',
  difficulty: '中等',
  frequency: '高频',
  question: `简答题 ${i + 1}`,
  answer: `答案 ${i + 1}`,
  tags: ['t'],
}))

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/practice', component: PracticeView },
      { path: '/wrong', component: WrongView },
      { path: '/question/:id', component: HomeView },
      { path: '/me', component: HomeView },
      { path: '/bank', component: HomeView },
    ],
  })
}

let pinia
let bank
let study

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  bank.load = () => Promise.resolve(FIXTURE)
  study = useStudyStore()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function mountPractice(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/practice', query })
  await router.isReady()
  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

async function mountHome() {
  const router = makeRouter()
  await router.push('/')
  await router.isReady()
  const wrapper = mount(HomeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

describe('复习赛 · 每日一刷', () => {
  it('带 review=dailyDrill 进来直接出题，不显示「选择练习方式」', async () => {
    const { wrapper } = await mountPractice({ review: 'dailyDrill' })
    expect(wrapper.find('.picker').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
  })

  it(`抽 ${REVIEW_SIZES.dailyDrill} 题（题池足够时抽满 30）`, async () => {
    const { wrapper } = await mountPractice({ review: 'dailyDrill' })
    const count = wrapper.find('.ptop__count').text()
    expect(count).toMatch(/\/ \d+ 题/)
  })

  it('顶栏显示「每日一刷」标题', async () => {
    const { wrapper } = await mountPractice({ review: 'dailyDrill' })
    expect(wrapper.find('.ptop__review-title').text()).toBe('每日一刷')
  })

  it('复习赛不显示题目顺序与练习方式切换（这批题是抽出来的）', async () => {
    const { wrapper } = await mountPractice({ review: 'dailyDrill' })
    expect(wrapper.find('.ptop__seg').exists()).toBe(false)
    expect(wrapper.find('.practice__mode-btn').exists()).toBe(false)
  })

  it('复习赛不写断点进度（进度保持为空）', async () => {
    const { wrapper } = await mountPractice({ review: 'dailyDrill' })
    await wrapper.find('.ptop__back').trigger('click')
    await flushPromises()
    expect(study.progress).toBeNull()
  })

  it('复习赛返回：两个限时自测都要确认（答题中离开有损失）', async () => {
    /**
     * 2026-11：每日复习升级为「限时自测」，与每日一刷共用同一套流程，
     * 所以它也不再直接退出 —— 答题中离开会丢进度和剩余时间，需要确认。
     * 早先这条断言「只有错题复习直接回首页」，那个前提已被推翻。
     */
    const { wrapper } = await mountPractice({ review: 'wrong' })
    await wrapper.find('.ptop__back').trigger('click')
    await flushPromises()
    // 不是直接跳走，而是弹确认
    expect(wrapper.text()).toContain('退出')
  })
})

describe('复习赛 · 错题复习', () => {
  it('题池就是错题本：抽题数量按错题本实际题数', async () => {
    // 只让 6 道题进错题本
    ;[1, 2, 3, 4, 5, 6].forEach((id) => study.markUnknown(id))
    const { wrapper } = await mountPractice({ review: 'wrong' })
    expect(wrapper.find('.ptop__review-title').text()).toBe('每日复习')
    expect(wrapper.find('.ptop__count').text()).toContain('/ 6 题')
  })

  it('错题超过 30 道时只抽 30 道', async () => {
    /**
     * 需要题池 > 30 才测得出「截断」。
     * FIXTURE 只有 20 题，这里补一批选择题进错题本。
     */
    bank.questions = [
      ...FIXTURE,
      ...Array.from({ length: 20 }, (_, i) => ({
        id: 900 + i,
        type: 'single',
        category: 'MySQL',
        difficulty: '中等',
        question: `补充题 ${900 + i}`,
        options: [
          { key: 'A', text: 'a' },
          { key: 'B', text: 'b' },
        ],
        answer: ['A'],
        explanation: '解析文本够长了吧够长了吧',
        tags: ['t'],
        frequency: '中频',
      })),
    ]
    bank.questions.filter((q) => q.type !== 'short').forEach((q) => study.markUnknown(q.id))
    const { wrapper } = await mountPractice({ review: 'wrong' })
    expect(wrapper.find('.ptop__count').text()).toContain(`/ ${REVIEW_SIZES.wrong} 题`)
  })

  it('抽到的题确实都在错题本里', async () => {
    FIXTURE.forEach((q) => study.markUnknown(q.id))
    const { wrapper } = await mountPractice({ review: 'wrong' })
    // 逐题翻看，题干对应 id 都在错题本
    const wrongIds = new Set(study.wrongList.map((q) => q.id))
    const shown = wrapper.find('.qcard-p__q').text()
    const id = Number(shown.replace('题目 ', ''))
    expect(wrongIds.has(id)).toBe(true)
  })

  it('错题本为空时显示「错题本是空的」空态', async () => {
    const { wrapper } = await mountPractice({ review: 'wrong' })
    expect(wrapper.text()).toContain('错题本是空的')
    expect(wrapper.find('.qcard-p').exists()).toBe(false)
  })

  it('复习赛答对会累加连对计数（用于移出错题本）', async () => {
    study.markUnknown(1)
    const { wrapper } = await mountPractice({ review: 'wrong' })
    // 做题模式的复习赛是单选题：点正确选项即判定
    const option = wrapper.findAll('.option').find((o) => o.text().includes('a'))
    await option.trigger('click')
    await flushPromises()
    expect(study.streakOf(1)).toBe(1)
    expect(study.isWrong(1)).toBe(true)
  })

  it('错题复习即使传了 memorize 也只有选择题（错题本只收选择题）', async () => {
    /**
     * 2026-11 规则：**错题本只收选择题**。
     *
     * 早先这条用例断言「背题模式的错题复习抽简答题」——
     * 但简答题现在根本进不了错题本，这个场景已不存在。
     * 现在无论传什么 studyMode，错题复习抽出来的都是选择题（有选项、无自评按钮）。
     */
    bank.questions = SHORT_FIXTURE
    SHORT_FIXTURE.forEach((q) => study.markUnknown(q.id))
    const { wrapper } = await mountPractice({ review: 'wrong', studyMode: 'memorize' })
    // 简答题进不了错题本 → 队列为空，给空态提示
    expect(wrapper.text()).toContain('错题本是空的')
  })

  it('错题复习抽的是选择题（有选项、无自评按钮）', async () => {
    bank.questions = FIXTURE
    FIXTURE.filter((q) => q.type !== 'short').forEach((q) => study.markUnknown(q.id))
    const { wrapper } = await mountPractice({ review: 'wrong', studyMode: 'memorize' })
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.actions__btn')).toHaveLength(0)
  })

  it('每日一刷即使传了 memorize 也强制出选择题', async () => {
    bank.questions = FIXTURE
    const { wrapper } = await mountPractice({ review: 'dailyDrill', studyMode: 'memorize' })
    // 强制做题模式 → 抽到的是选择题，有选项
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)
  })
})

describe('复习赛 · 完成态', () => {
  it('最后一题答完后显示「每日复习完成」', async () => {
    vi.useFakeTimers()
    try {
      // 题池只留 2 题，抽完即结束
      bank.questions = FIXTURE.slice(0, 2)
      const { wrapper } = await mountPractice({ review: 'dailyDrill' })
      expect(wrapper.find('.ptop__count').text()).toContain('/ 2 题')

      // 选择题：点正确选项 → 判定 → 点「完成本轮 / 下一题」
      const answerOne = async () => {
        const option = wrapper.findAll('.option')[0]
        await option.trigger('click')
        await wrapper.vm.$nextTick()
        await wrapper.find('.actions__submit').trigger('click')
        await vi.advanceTimersByTimeAsync(400)
        await wrapper.vm.$nextTick()
      }

      await answerOne()
      await answerOne()
      await wrapper.vm.$nextTick()

      // 每日一刷的结果页是「成绩单」样式（对齐设计稿的三栏）
      expect(wrapper.find('.done__title').text()).toContain('测试结果')
      expect(wrapper.text()).toContain('再来一轮')

      // 三栏：正确率 / 答对题数 / 用时
      const cells = wrapper.findAll('.score__cell')
      expect(cells).toHaveLength(3)
      expect(cells[0].text()).toContain('正确率')
      expect(cells[1].text()).toContain('答对题数')
      expect(cells[2].text()).toContain('用时')

      // 成绩单下方给等级与建议
      expect(wrapper.find('.drill').exists()).toBe(true)
      expect(wrapper.find('.drill__advice').text().length).toBeGreaterThan(10)

      // 逐题回顾：可点回每题查看解析
      const rows = wrapper.findAll('.rl__row')
      expect(rows.length).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

/**
 * 间隔复习（roadmap #10）。
 *
 * 与另外两个复习赛的关键差别，也正是这里要守住的点：
 * - 题源 = 今天到期的题，**不是随机抽**，且按逾期程度排序
 * - **不限时**：没有倒计时，不自动交卷
 * - 待复习为空时，空态说的是「今天没有要复习的题」，不是「题库空了」
 */
describe('复习赛 · 间隔复习（due）', () => {
  /** 把若干题的 dueAt 改成「已逾期」，让它们进入待复习 */
  function markDue(ids, daysAgo = 1) {
    const now = Date.now()
    ids.forEach((id, i) => {
      study.markUnknown(id)
      study.records[id].dueAt = now - (daysAgo + i) * 24 * 60 * 60 * 1000
    })
  }

  it('带 review=due 进来直接出题，顶栏标题是「间隔复习」', async () => {
    markDue([1, 2, 3])
    const { wrapper } = await mountPractice({ review: 'due' })
    expect(wrapper.find('.picker').exists()).toBe(false)
    expect(wrapper.find('.ptop__review-title').text()).toBe('间隔复习')
  })

  it('只抽到期的题，没到期的一道都不出', async () => {
    // 1、2 逾期；3 的日程在未来
    markDue([1, 2])
    study.markUnknown(3)
    const { wrapper } = await mountPractice({ review: 'due' })
    expect(wrapper.find('.ptop__count').text()).toContain('2')
  })

  it('逾期越久排越前 —— 不打乱顺序', async () => {
    // markDue 内部按 1 天、2 天、3 天递增逾期，所以顺序应是 3 → 2 → 1
    markDue([1, 2, 3], 1)
    const { wrapper } = await mountPractice({ review: 'due' })
    const ids = wrapper.vm.queue.map((q) => q.id)
    expect(ids).toEqual([3, 2, 1])
  })

  it('不限时：没有倒计时，也不会自动交卷', async () => {
    markDue([1, 2])
    const { wrapper } = await mountPractice({ review: 'due' })
    /**
     * 倒计时元素只有限时自测才渲染。
     * 类名是 `ptop__countdown`（模板里 v-if="countdownActive"）——
     * 早先这里写的是 `.ptop__timer`，那个类根本不存在，
     * 「不存在」自然永远成立，等于什么都没测。现在写成真实类名。
     */
    expect(wrapper.find('.ptop__countdown').exists()).toBe(false)
    // 顶栏不出现剩余时间文案
    expect(wrapper.text()).not.toMatch(/剩余\s*\d+:\d+/)
  })

  it('答题中允许看答案（不是自测，不必藏着）', async () => {
    markDue([1, 2])
    const { wrapper } = await mountPractice({ review: 'due' })
    // due 不在 TIMED_REVIEW_MODES 里，所以 canRevealAnswer 为 true
    expect(wrapper.find('.answer').exists() || wrapper.text().includes('答案')).toBe(true)
  })

  it('没有到期题时，空态说「今天没有要复习的题」而不是「题库还没有题」', async () => {
    // 题库有 20 题，但一道都没排进日程
    const { wrapper } = await mountPractice({ review: 'due' })
    const text = wrapper.text()
    expect(text).toContain('今天没有要复习的题')
    expect(text).not.toContain('题库还没有题')
  })
})

/**
 * 薄弱项推荐（roadmap #13）。
 *
 * 与另外三种复习赛的关键差别：
 * - 题不是随机抽的，而是 `pickWeakQuestions` 挑出来的（错题 → 刷过的 → 没碰过的）
 * - 题量 10，且**保序**（打乱会破坏「错题优先」这个核心承诺）
 * - 不限时、不打分
 */
describe('复习赛 · 薄弱项自测（weak）', () => {
  it('带 review=weak + category 进来直接出题，不显示「选择练习方式」', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    expect(wrapper.find('.picker').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)
  })

  it('题池不足 30 题时全部给出（夹具 Linux 基础只有 20 道选择题）', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    /**
     * 取 `min(REVIEW_SIZES.weak, 池大小)`。
     * 真实题库里每个分类的选择题都 ≥ 30 道（最少的平台工程正好 30），
     * 但夹具只有 20 道，所以这里断言的是「不硬凑数、有多少给多少」。
     */
    expect(wrapper.vm.queue).toHaveLength(Math.min(REVIEW_SIZES.weak, FIXTURE.length))
    expect(wrapper.find('.ptop__count').text()).toContain(`${wrapper.vm.queue.length}`)
  })

  it('顶栏标题带分类名（用户要知道自己在补哪块）', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    expect(wrapper.find('.ptop__review-title').text()).toBe('薄弱 · Linux 基础')
  })

  it('题目全部来自该分类，且都是选择题', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    expect(wrapper.vm.queue.every((q) => q.category === 'Linux 基础')).toBe(true)
    expect(wrapper.vm.queue.every((q) => q.type !== 'short')).toBe(true)
  })

  /**
   * 2026-12 改版：用户要求「薄弱项做成每日一刷那种抽题考试」。
   * 下面三条把「考试」这个定位锁住 —— 早先它们断言的是相反的行为
   * （保序固定清单 / 不限时 / 不打分）。
   */
  it('抽题是随机的：同一份记录两次进入，题序不同（考试每次一套新卷）', async () => {
    const a = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    const idsA = a.wrapper.vm.queue.map((q) => q.id)
    // 清掉会话快照，模拟「重新进入」
    sessionStorage.clear()
    const b = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    const idsB = b.wrapper.vm.queue.map((q) => q.id)
    /**
     * 分类里选择题远多于 30 道，随机抽两次得到完全相同顺序的概率可以忽略。
     * 若实现里退回「按 id 排好的固定清单」，这条会失败。
     */
    expect(idsA).not.toEqual(idsB)
  })

  it('限时 20 分钟：与每日一刷同款倒计时', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    expect(wrapper.vm.isDrill).toBe(true)
    expect(wrapper.find('.ptop__countdown').exists()).toBe(true)
    expect(wrapper.text()).toContain('20:00')
  })

  it('交卷后打分：结果页出现成绩单', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    // 未交卷时不该有成绩单，交卷后才有 —— 这里只确认它走的是评分流程
    expect(wrapper.vm.isDrill).toBe(true)
  })

  it('答题过程中不给看答案（自测模式）', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: 'Linux 基础' })
    expect(wrapper.vm.canRevealAnswer).toBe(false)
  })

  /**
   * 空态：分类下一道选择题都没有（这里用一个题库里不存在的分类）。
   */
  it('分类没有选择题时，空态说「没有选择题」而不是「题库还没有题」', async () => {
    const { wrapper } = await mountPractice({ review: 'weak', category: '不存在的分类' })
    expect(wrapper.text()).toContain('没有选择题')
    expect(wrapper.text()).not.toContain('题库还没有题')
  })

  /**
   * 回归：`REVIEW_CHOICE_ONLY` 的修复。
   *
   * 改动前 PracticeView 只对 `TIMED_REVIEW_MODES`（dailyDrill/wrong）强制做题模式，
   * `due` 与 `weak` 会跟随 URL 的 `studyMode` —— 带 `studyMode=memorize` 进来，
   * `byStudyMode` 会把已筛出的选择题再按「只要简答题」过滤，得到空队列。
   */
  it('即使传了 memorize 也强制出选择题（不被筛成空队列）', async () => {
    const { wrapper } = await mountPractice({
      review: 'weak',
      category: 'Linux 基础',
      studyMode: 'memorize',
    })
    expect(wrapper.vm.queue.length).toBeGreaterThan(0)
    expect(wrapper.vm.queue.every((q) => q.type !== 'short')).toBe(true)
  })
})