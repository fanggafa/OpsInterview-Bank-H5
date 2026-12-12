import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import BankView from '@/views/BankView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { pickDailyQuestion } from '@/utils/daily'
import { STATUS, REVIEW_SIZES } from '@/utils/constants'

const FIXTURE = [
  { id: 1, type: 'short', category: 'Linux 基础', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t'], frequency: '高频' },
  { id: 2, type: 'short', category: 'Linux 基础', difficulty: '中等', question: 'q2', answer: 'a2', tags: ['t'], frequency: '高频' },
  { id: 3, type: 'short', category: 'MySQL', difficulty: '中等', question: 'q3', answer: 'a3', tags: ['t'], frequency: '中频' },
  {
    id: 4,
    type: 'single',
    category: 'MySQL',
    difficulty: '简单',
    question: 'c1',
    options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
    answer: ['A'],
    explanation: '解析内容足够长，便于通过校验。',
    tags: ['t'],
    frequency: '高频',
  },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/bank', component: BankView },
      { path: '/practice', component: HomeView },
      { path: '/interview', component: HomeView },
      { path: '/stats', component: HomeView },
      { path: '/me', component: HomeView },
      { path: '/question/:id', component: HomeView },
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

async function mountHome() {
  const router = makeRouter()
  await router.push('/')
  await router.isReady()
  const wrapper = mount(HomeView, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/**
 * 按卡片标题找入口卡。
 *
 * 为什么不用索引：首页的卡片顺序会随产品调整而变（2026-11 就把「错题本」
 * 插到了「错题复习」前面），用 `findAll('.review')[1]` 这类写法会在每次
 * 重排时全部错位。按标题找，重排不影响断言。
 */
function reviewBy(wrapper, title) {
  const found = wrapper.findAll('.review').find((r) => r.find('.review__title').text() === title)
  // 找不到时给出清晰报错，而不是让后续 .attributes() 抛「undefined」
  expect(found, `首页应有一张标题为「${title}」的卡片`).toBeTruthy()
  return found
}

describe('首页 · 总进度与双指标', () => {
  it('未作答时两个指标显示「—」而不是 0%', async () => {
    const { wrapper } = await mountHome()
    const rows = wrapper.findAll('.hero__stat strong').map((r) => r.text())
    expect(rows[1]).toBe('—') // 简答掌握率
    expect(rows[2]).toBe('—') // 选择正确率
  })

  it('无数据时百分比显示「—」（而非 0%）', async () => {
    const { wrapper } = await mountHome()
    const strongs = wrapper.findAll('.hero__stat strong')
    expect(strongs[1].text()).toBe('—')
    expect(strongs[2].text()).toBe('—')
  })

  it('有数据后按各自口径显示（简答/选择分开算）', async () => {
    study.markKnow(1)
    study.markUnknown(2)
    const { wrapper } = await mountHome()
    const strongs = wrapper.findAll('.hero__stat strong')
    expect(strongs[1].text()).toBe('50%')
    // 选择题还没答，仍为「—」
    expect(strongs[2].text()).toBe('—')
  })

  it('已刷数与总数正确', async () => {
    study.markKnow(1)
    const { wrapper } = await mountHome()
    expect(wrapper.find('.hero__stat strong').text()).toContain('1')
    expect(wrapper.find('.hero__stat em').text()).toContain('/ 4')
  })

  it('总进度环按已刷/总数计算', async () => {
    study.markKnow(1)
    study.markKnow(2)
    const { wrapper } = await mountHome()
    expect(wrapper.find('.ring__text').text()).toBe('50%')
  })
})

describe('首页 · 今日文案', () => {
  it('今日未刷时显示引导文案', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.find('.hero__sub').text()).toBe('碎片时间，背完这些题')
  })

  it('今日已刷时显示今日题数', async () => {
    study.markKnow(1)
    const { wrapper } = await mountHome()
    expect(wrapper.find('.hero__sub').text()).toContain('今天已经刷了 1 题')
  })
})

describe('首页 · 快捷入口已移除', () => {
  it('不再渲染「开始刷题 / 模拟面试」快捷卡片（改为底部 Tab 进入）', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.findAll('.entry')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('模拟面试')
  })

  it('不再渲染「继续上次」卡片（续刷入口放在刷题页内）', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.find('.continue').exists()).toBe(false)
  })

  it('首页不再有分类列表（已换成每日一题）', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.findAll('.cats__item')).toHaveLength(0)
  })

  it('右上角按钮直接切换主题，不跳转页面', async () => {
    const { wrapper, router } = await mountHome()
    const before = router.currentRoute.value.path

    await wrapper.find('.hero__btn').trigger('click')
    await flushPromises()

    // 仍留在首页，且主题被切成深色
    expect(router.currentRoute.value.path).toBe(before)
    expect(JSON.parse(localStorage.getItem('oi_settings')).theme).toBe('dark')

    // 再点一次切回浅色
    await wrapper.find('.hero__btn').trigger('click')
    await flushPromises()
    expect(JSON.parse(localStorage.getItem('oi_settings')).theme).toBe('light')
  })
})

describe('首页 · 每日一记', () => {
  /**
   * 2026-11：每日一记卡片改成**与其它卡片同构**（.review 骨架）。
   *
   * 早先它是独立版式：.daily 卡片 + 左上状态胶囊 + 纯文字标题 + 题干 + meta 徽标。
   * 放在「我的收藏 / 每日一刷 / 错题本」这些卡中间，明显是两套东西 ——
   * 没图标、标题跟题干挤在一行、卡片间距也不同。用户反馈「太乱了」。
   *
   * 现在：图标 + 标题 + 副标题 + 行尾箭头，和其它卡完全一致。
   * 题干摘要移进副标题（作答后显示「状态 · 题干」）。
   */
  it('渲染每日一记卡片，与其它卡片同构', async () => {
    const { wrapper } = await mountHome()
    const card = wrapper.find('.review--daily')
    expect(card.exists()).toBe(true)
    // 同一套骨架：图标 + 标题 + 副标题 + 箭头
    expect(card.find('.review__icon').exists()).toBe(true)
    expect(card.find('.review__title').text()).toBe('每日一记')
    expect(card.find('.review__desc').exists()).toBe(true)
    expect(card.find('.review__arrow').exists()).toBe(true)
    // 旧版式已移除
    expect(wrapper.find('.daily').exists()).toBe(false)
    expect(wrapper.find('.daily__q').exists()).toBe(false)
  })

  it('不再渲染「按分类刷题」列表（点哪儿都跳同一个刷题页，信息量低）', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.findAll('.cats__item')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('按分类刷题')
  })

  it('同一天始终是同一题（不是随机刷新）', async () => {
    const q = pickDailyQuestion(FIXTURE, new Date(), { types: ['short'] })
    const { wrapper } = await mountHome()
    // 副标题在未作答时是固定文案；这里验证挑题是确定性的
    const second = await mountHome()
    expect(second.wrapper.vm.daily.id).toBe(q.id)
    expect(wrapper.vm.daily.id).toBe(q.id)
  })

  it('点击进入题目详情页（与刷题页不重复）', async () => {
    const { wrapper, router } = await mountHome()
    await wrapper.find('.review--daily').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toMatch(/^\/question\/\d+$/)
  })

  it('未作答时显示题干，且不显示状态胶囊', async () => {
    const { wrapper } = await mountHome()
    /**
     * 2026-11：这张卡**不要副标题**，只显示题干 ——
     * 题干才是用户关心的（今天记哪道题），
     * 「每天一道 · 看完答案再自评」那种说明文案纯占地方。
     */
    const desc = wrapper.find('.review--daily .review__desc--question').text()
    expect(desc.length).toBeGreaterThan(0)
    // 未作答时没有状态胶囊
    expect(wrapper.find('.review--daily .review__state').exists()).toBe(false)
  })

  it('日期显示在 hero 标题下方（年月日完整格式）', async () => {
    const { wrapper } = await mountHome()
    const date = wrapper.find('.hero__date')
    expect(date.exists()).toBe(true)
    // 必须带年份：只写「11月1日」不足以让人一眼认出是哪一年
    expect(date.text()).toMatch(/\d{4}年\d{1,2}月\d{1,2}日/)
  })

  it('今日标记「会」后，标题旁出现状态胶囊', async () => {
    const q = pickDailyQuestion(FIXTURE, new Date(), { types: ['short'] })
    study.markKnow(q.id)
    const { wrapper } = await mountHome()
    expect(wrapper.find('.review--daily .review__state').text()).toContain('会')
    // 题干摘要仍在，让用户不点进去也知道是哪道题
    expect(wrapper.find('.review--daily .review__desc--question').text().length).toBeGreaterThan(0)
  })

  it('今日标记「不会」后，标题旁出现对应状态胶囊', async () => {
    const q = pickDailyQuestion(FIXTURE, new Date(), { types: ['short'] })
    study.markUnknown(q.id)
    const { wrapper } = await mountHome()
    expect(wrapper.find('.review--daily .review__state').text()).toContain('不会')
  })

  it('昨天答过不算今天答过（不显示状态胶囊）', async () => {
    const q = pickDailyQuestion(FIXTURE, new Date(), { types: ['short'] })
    const yesterday = Date.now() - 24 * 60 * 60 * 1000
    study.records = {
      ...study.records,
      [q.id]: { status: STATUS.KNOW, times: 1, lastReviewed: yesterday },
    }
    const { wrapper } = await mountHome()
    expect(wrapper.find('.review--daily .review__state').exists()).toBe(false)
  })

  it('页脚说明题型构成', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.find('.home-foot').text()).toContain('简答 3')
    expect(wrapper.find('.home-foot').text()).toContain('选择 1')
  })
})

describe('首页 · 不再承载「继续上次」', () => {
  it('无进度时不显示续刷卡片', async () => {
    const { wrapper } = await mountHome()
    expect(wrapper.find('.continue').exists()).toBe(false)
  })

  it('有进度时首页也不显示（续刷入口只在刷题页内）', async () => {
    study.saveProgress({ mode: 'random', studyMode: 'memorize', category: 'MySQL', index: 1 })
    const { wrapper } = await mountHome()
    expect(wrapper.find('.continue').exists()).toBe(false)
    // 首页文本里不应出现「继续上次」这类入口文案
    expect(wrapper.text()).not.toContain('继续上次')
  })
})

describe('首页 · 复习入口', () => {
  it('刷一刷题区共 5 张卡，同一容器内间距一致', async () => {
    const { wrapper } = await mountHome()
    /**
     * 2026-11 区块重排：`.reviews` 现在只有两组 ——
     * ① 背一背题（每日一记 + 我的收藏，2 张）
     * ② 刷一刷题（每日一刷 30 题 + 每日复习 30 题 + 间隔复习 + 薄弱项推荐 + 错题本，5 张）
     *
     * 早先「每日一刷」和「复习组」各用一个 `.reviews`，两个容器相邻却没有外边距，
     * 结果它们之间是 0px、组内其它卡是 8px —— 看着就是「间距不对」。
     * 现在同区块的卡都在一个容器里，共用一个 gap。
     *
     * 2026-11 后续：「分类熟练度」卡与 `/weak` 页一并移除（纯展示、无操作，
     * 且与「我的」页四宫格信息重复），刷一刷题区从 4 张减为 3 张。
     *
     * 2026-12（roadmap #10）：「间隔复习」卡加入，回到 4 张。
     * 2026-12（roadmap #13）：「薄弱项推荐」卡加入，5 张。
     * 注意它**常驻**（刷题量不够时置灰），所以这里不随记录数变化。
     */
    expect(wrapper.findAll('.reviews .review')).toHaveLength(7)
    const groups = wrapper.findAll('.reviews')
    expect(groups).toHaveLength(2)
    expect(groups[1].findAll('.review')).toHaveLength(5)
  })

  it('首页分成「背一背题」「刷一刷题」两个区块', async () => {
    /**
     * 2026-11：首页按**使用方式**分成两个大区块：
     * - 背一背题：每日一记 + 我的收藏（收藏只收简答题）
     * - 刷一刷题：每日一刷 30 题 + 每日复习 30 题 / 错题本 / 分类熟练度
     *
     * 2026-11 二次调整：**取消了所有子标题**（`.section-sub`）——
     * 「每日一记」「我的收藏」「每日一刷」「复习巩固」这些名字，
     * 要么本身就是卡片标题（重复），要么只是把几张卡归个类（没必要另起一行）。
     * 现在只有两个大区块标题 + 每张卡自己的标题。
     */
    const { wrapper } = await mountHome()
    const titles = wrapper.findAll('.section-title').map((n) => n.text())
    expect(titles).toEqual(['背一背题', '刷一刷题'])

    // 不再有任何子标题
    expect(wrapper.findAll('.section-sub')).toHaveLength(0)
  })

  it('刷一刷题区按「每日一刷 30 题 → 每日复习 30 题 → 间隔复习 → 错题本」排列', async () => {
    const { wrapper } = await mountHome()
    // 取最后一个 .reviews（刷一刷题区，4 张卡）
    const groups = wrapper.findAll('.reviews')
    const last = groups[groups.length - 1]
    const items = last.findAll('.review')
    /**
     * 2026-11 调整：**每日复习 30 题（原「错题复习」）排到第二**，错题本退到第三 ——
     * 每日复习是「现在就练一批」的动作，错题本是「看看有哪些题要补」的清单，
     * 先练再翻清单更顺手。
     *
     * 2026-11 后续：原本排第四的「分类熟练度」已移除，该区固定 3 张。
     *
     * 2026-12（roadmap #10）：**间隔复习排在每日复习之后、错题本之前** ——
     * 它和每日复习都是「现在就练一批」，错题本仍是清单，所以插在两者中间。
     *
     * 2026-12（roadmap #13）：薄弱项推荐插在「间隔复习」与「错题本」之间。
     * 这张卡**常驻**：本夹具里没有任何刷题记录，它置灰显示
     * 「再刷 N 题就有推荐」，位置仍然占着 —— 卡片忽隐忽现比置灰更让人困惑。
     */
    expect(items).toHaveLength(5)
    expect(items[0].text()).toContain('每日一刷 30 题')
    expect(items[1].text()).toContain('每日复习 30 题')
    expect(items[2].text()).toContain('间隔复习')
    expect(items[3].text()).toContain('薄弱项推荐')
    expect(items[4].text()).toContain('错题本')
  })

  it('每日一刷显示题量、限时与产出', async () => {
    const { wrapper } = await mountHome()
    const card = wrapper.findAll('.review').find((c) => c.text().includes('每日一刷 30 题'))
    expect(card.text()).toContain('每日一刷 30 题')
    /**
     * 2026-11 副标题定稿：「随机抽取 30 选择题 · 限时 20 分钟 · 给评测建议」——
     * 分别对应「抽多少 / 限多久 / 交卷后得到什么」。
     */
    expect(card.text()).toContain('随机抽取 30 选择题')
    expect(card.text()).toContain('限时 20 分钟')
    expect(card.text()).toContain('给评测建议')
  })

  it('点每日一刷跳到 review=dailyDrill', async () => {
    const { wrapper, router } = await mountHome()
    await wrapper.findAll('.review').find((c) => c.text().includes('每日一刷 30 题')).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/practice')
    expect(router.currentRoute.value.query.review).toBe('dailyDrill')
  })

  it('错题本为空时错题复习置灰不可点，并说明原因', async () => {
    const { wrapper } = await mountHome()
    const wrongBtn = reviewBy(wrapper, '每日复习 30 题')
    expect(wrongBtn.attributes('disabled')).toBeDefined()
    expect(wrongBtn.text()).toContain('错题本为空')
  })

  it('有错题时可点，且文案带上实际抽题数', async () => {
    // 错题本只收选择题：用 id=4（single）造一道错题
    study.markUnknown(4)
    const { wrapper, router } = await mountHome()
    const wrongBtn = reviewBy(wrapper, '每日复习 30 题')
    expect(wrongBtn.attributes('disabled')).toBeUndefined()
    expect(wrongBtn.text()).toContain('1 选择题')

    await wrongBtn.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.review).toBe('wrong')
  })

  it('错题超过 30 道时文案显示抽 30 选择题', async () => {
    // 错题本只收选择题，所以这里补的都是 single 题；需超过 30 道才能测「截断」
    bank.questions = [
      ...FIXTURE,
      ...Array.from({ length: 35 }, (_, i) => ({
        id: 100 + i,
        type: 'single',
        category: 'Linux 基础',
        difficulty: '中等',
        question: `q${100 + i}`,
        answer: ['A'],
        options: [
          { key: 'A', text: 'a' },
          { key: 'B', text: 'b' },
        ],
        frequency: '高频',
      })),
    ]
    bank.questions.filter((q) => q.type === 'single').forEach((q) => study.markUnknown(q.id))
    const { wrapper } = await mountHome()
    expect(reviewBy(wrapper, '每日复习 30 题').text()).toContain('30 选择题')
  })

  it('每日复习入口说明题量、限时与移出规则', async () => {
    // 错题本只收选择题，用 single 题造错题
    study.markUnknown(4)
    const { wrapper } = await mountHome()
    /**
     * 2026-11：每日复习升级为「限时自测」，副标题定稿为
     * 「错题本抽 N 选择题 · 限时 20 分钟 · 连对 3 次移出」——
     * 三件事都要说：多少题、限多久、错题怎么移出。
     * 「连对 3 次移出」虽然也是错题本自身的规则，但从这个入口进来的人最关心它。
     */
    const text = reviewBy(wrapper, '每日复习 30 题').text()
    expect(text).toContain('错题本抽')
    expect(text).toContain('限时 20 分钟')
    expect(text).toContain('连对 3 次移出')
  })
})

describe('首页 · 错题本文案', () => {
  it('错题本副标题说明「记录答对次数 · 连对 3 次移出」', async () => {
    /**
     * 2026-11 文案定稿：
     * 「已收集 N 题 · 记录答对次数 · 连对 3 次移出」
     *
     * 比原来的「已收集 N 题 · 连对3次移出」多说了「记录答对次数」——
     * 用户看到题一直在、答对了却还没移出时会疑惑，
     * 这句提前说明「系统在记你的连对次数，攒够 3 次才移出」。
     *
     * 分隔符统一用 `·`（与其它卡片一致），不用逗号。
     */
    study.markUnknown(4)
    const { wrapper } = await mountHome()
    // 用**标题**精确定位：「每日复习 30 题」那张卡的副标题里也含「错题本」三个字
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text() === '错题本')
    const text = card.text()
    expect(text).toContain('已收集')
    expect(text).toContain('记录答对次数')
    expect(text).toContain('连对 3 次移出')
    // 分隔符是 · 而不是逗号
    expect(text).not.toContain('，')
  })
})

describe('首页 · 我的收藏文案', () => {
  it('副标题说明「已收藏 N 题 · 简答题点星标即可收藏」', async () => {
    /**
     * 2026-11 文案定稿：`已收藏 N 题 · 简答题点星标即可收藏`
     *
     * 两点说明：
     * - 「已收藏」比「N 题」更明确（用户在别的页面看到 N 题会不清楚是什么数量）
     * - 「简答题」点明只有简答题能收，避免有人去选择题上找星标
     */
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text() === '我的收藏')
    const text = card.text()
    expect(text).toContain('已收藏')
    expect(text).toContain('题')
    expect(text).toContain('简答题点星标即可收藏')
  })
})

describe('首页 · 薄弱项推荐卡（roadmap #13）', () => {
  /**
   * 造一个「够格产生推荐」的题库 + 刷题记录。
   *
   * 两个门槛都要过：
   * 1. **整体刷题量 ≥ 30**（`MIN_OVERALL_REVIEWED`）——
   *    「一题没刷」不叫薄弱，所以必须先垫一批已刷记录
   * 2. 目标分类自己够格 —— 这里让它完全没碰过（UNTOUCHED 档）
   *
   * 垫量用 `__filler__` 分类的题：全部标成「刷过且答对、没进错题本」，
   * 覆盖率 100%、错误率 0，三个 reason 分支都不命中，
   * 所以它只负责垫样本，不会自己挤上推荐位。
   */
  function withWeakCategory(count = 20, category = '监控告警') {
    const extra = Array.from({ length: count }, (_, i) => ({
      id: 1000 + i,
      type: 'single',
      category,
      difficulty: '中等',
      question: `weak-${i}`,
      options: [
        { key: 'A', text: 'a' },
        { key: 'B', text: 'b' },
      ],
      answer: ['A'],
      explanation: '解析内容足够长，便于通过校验。',
      tags: ['t'],
      frequency: '高频',
    }))
    bank.questions = [...FIXTURE, ...extra]

    // 垫整体样本：40 道「已刷全对」的填充题
    const filler = Array.from({ length: 40 }, (_, i) => ({
      id: 900000 + i,
      type: 'single',
      category: '__filler__',
      difficulty: '简单',
      question: `filler-${i}`,
      options: [
        { key: 'A', text: 'a' },
        { key: 'B', text: 'b' },
      ],
      answer: ['A'],
      explanation: '解析内容足够长，便于通过校验。',
      tags: ['t'],
      frequency: '高频',
    }))
    bank.questions = [...bank.questions, ...filler]
    filler.forEach((q) => study.markKnow(q.id))

    return extra
  }

  it('整体刷得太少时置灰、不推荐（全新用户不该被说「薄弱」）', async () => {
    /**
     * 只补题目、不补刷题记录 —— 整体刷题量不足 30，
     * 即使某些分类 0 覆盖也不推荐。
     *
     * 但**卡片仍然在**（2026-12 改）：早先整卡不渲染，用户无法区分
     * 「还没解锁」和「功能坏了」，实测被问过一次。现在灰着并写明还差几题。
     */
    const extra = Array.from({ length: 20 }, (_, i) => ({
      id: 1000 + i,
      type: 'single',
      category: '监控告警',
      difficulty: '中等',
      question: `weak-${i}`,
      options: [
        { key: 'A', text: 'a' },
        { key: 'B', text: 'b' },
      ],
      answer: ['A'],
      explanation: '解析内容足够长，便于通过校验。',
      tags: ['t'],
      frequency: '高频',
    }))
    bank.questions = [...FIXTURE, ...extra]
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    expect(card).toBeDefined()
    // 置灰不可点
    expect(card.attributes('disabled')).toBeDefined()
    // 不给出任何分类名（没有推荐，不能说某块薄弱）
    expect(card.find('.review__cat').exists()).toBe(false)
    // 说明解锁条件，而不是留一张不知所以的灰卡
    expect(card.text()).toContain('再刷')
  })

  it('有推荐时显示一张卡片，标题带分类名', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    expect(card).toBeDefined()
    expect(card.text()).toContain('薄弱项推荐')
    expect(card.text()).toContain('监控告警')
  })

  it('没有足够记录时卡片仍在但置灰，并写明还差几题', async () => {
    // 默认夹具的选择题只有 1 道，未覆盖 < 5，不产生推荐
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    expect(card).toBeDefined()
    expect(card.attributes('disabled')).toBeDefined()
    /**
     * 文案要能自解释：`再刷 N 题就有推荐 · 现在 M 题`。
     * 光一张灰卡等于把「为什么点不了」留给用户猜。
     */
    expect(card.text()).toMatch(/再刷 \d+ 题就有推荐/)
  })

  it('解锁后置灰解除，恢复成可点的推荐卡', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    expect(card.attributes('disabled')).toBeUndefined()
    expect(card.text()).not.toContain('再刷')
  })

  it('副标题与兄弟卡同一套写法，不说「你缺什么」', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    const text = card.text()
    /**
     * 语体对齐：兄弟卡都是 `功能规格 · 功能规格 · 功能规格`，
     * 例如 `错题本抽 30 选择题 · 限时 20 分钟 · 连对 3 次移出`。
     * 推荐卡前两版写的是 `共 85 题 · 一道没刷`、`练过 30 题 · 错了 15 题`——
     * 主语是「你」，内容是「你没做到什么」，夹在中间明显不是一类东西。
     *
     * 2026-12 第四版（改成限时抽题考试后）：
     * `从 监控告警 抽 30 题 · 限时 20 分钟 · 连对 3 次移出`
     * —— 分类名写进副标题是用户明确要求的（「从『薄弱 xx 分类』抽 30 选择题」）。
     */
    expect(text).toContain('限时 20 分钟')
    expect(text).toContain('连对 3 次移出')
    /**
     * 分类名写进副标题 —— 用户明确要求「从『薄弱 xx 分类』抽 30 选择题」。
     * 夹具里「监控告警」只有 20 道选择题，不足 30，所以这里只能断言
     * 「写了分类名」这一层；30 这个数在推荐卡的纯函数测试里验。
     */
    expect(text).toMatch(/从 监控告警 抽(全部)? \d+ 题/)
    // 改成考试后不再有「不限时」
    expect(text).not.toContain('不限时')
    // 不再复述用户进度
    expect(text).not.toMatch(/一道没刷|只刷过|没怎么碰过|还剩|错了 \d/)
    expect(text).not.toContain('错误率')
    // 三段式，与同区块其它卡对齐
    expect(text.split('·').length).toBe(3)
  })

  it('分类名用该分类自己的色相上色', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const cat = wrapper.find('.review__cat')
    expect(cat.exists()).toBe(true)
    expect(cat.text()).toBe('监控告警')
    /**
     * 颜色由 `categoryColor()` 按分类下标取色相，
     * 断言它确实被设成了 `--hue-*`，而不是漏了内联 style 后继承正文色。
     */
    expect(cat.attributes('style')).toContain('--hue-')
  })

  it('点卡片跳到 review=weak 并带上分类', async () => {
    withWeakCategory()
    const { wrapper, router } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    await card.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/practice')
    expect(router.currentRoute.value.query.review).toBe('weak')
    expect(router.currentRoute.value.query.category).toBe('监控告警')
  })

  it('排在「间隔复习」之后、「错题本」之前', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const groups = wrapper.findAll('.reviews')
    const last = groups[groups.length - 1]
    const titles = last.findAll('.review').map((c) => c.find('.review__title').text())
    const weakIdx = titles.findIndex((t) => t.includes('薄弱项推荐'))
    const dueIdx = titles.findIndex((t) => t.includes('间隔复习'))
    const wrongIdx = titles.findIndex((t) => t === '错题本')
    expect(weakIdx).toBeGreaterThan(dueIdx)
    expect(weakIdx).toBeLessThan(wrongIdx)
  })
})

/**
 * 间隔复习的副标题（2026-12 用户反馈「看着太糟糕」后重写）。
 *
 * 原文「今天没有到期 · 已排期 1 题」两处都别扭：
 * 「今天没有到期」不成句（到期说的是题，不是今天），
 * 「已排期」是排课系统的后台说法。
 *
 * **格式不变**：仍与同区块其它卡一致（`动作 · 细节 · 结果`，三段「·」分隔），
 * 只把措辞改顺。
 */
describe('首页 · 间隔复习副标题的三种状态', () => {
  it('不说「已排期」「今天没有到期」这类后台腔', async () => {
    study.markKnow(4)
    const { wrapper } = await mountHome()
    const card = wrapper.findAll('.review').find((c) => c.text().includes('间隔复习'))
    expect(card.text()).not.toContain('已排期')
    expect(card.text()).not.toContain('今天没有到期')
    expect(card.text()).not.toContain('按遗忘曲线排期')
  })

  it('一道都没排：说明会自动排期，而不是让用户以为坏了', async () => {
    const { wrapper } = await mountHome()
    const card = wrapper.findAll('.review').find((c) => c.text().includes('间隔复习'))
    expect(card.text()).toContain('刷过题自动排期')
  })

  it('沿用同区块的「·」三段式，不写成单独一句话', async () => {
    study.markKnow(4)
    const { wrapper } = await mountHome()
    const desc = wrapper
      .findAll('.review')
      .find((c) => c.text().includes('间隔复习'))
      .find('.review__desc')
      .text()
    expect(desc.split('·')).toHaveLength(3)
  })

  it('有题排着时：说「今天不到期」并给出数量', async () => {
    study.markKnow(4)
    const { wrapper } = await mountHome()
    const card = wrapper.findAll('.review').find((c) => c.text().includes('间隔复习'))
    if (study.dueCount) {
      expect(card.text()).toContain(`今天到期 ${study.dueCount} 题`)
    } else {
      expect(card.text()).toContain(`另有 ${study.scheduledCount} 题排着`)
    }
  })

  it('三种状态都保持「·」三段式，不写成一句话', async () => {
    /**
     * 这条守的是**版式**而非措辞：间隔复习卡的副标题曾是
     * 「刷过的题会自动排进来，越熟隔得越久」这种一句话，
     * 夹在「随机抽取 30 选择题 · 限时 20 分钟 · 给评测建议」中间
     * 明显不是一类东西。三种状态都必须是三段。
     */
    // ① 一道都没排
    {
      const { wrapper } = await mountHome()
      const desc = wrapper
        .findAll('.review')
        .find((c) => c.text().includes('间隔复习'))
        .find('.review__desc')
        .text()
      expect(desc.split('·')).toHaveLength(3)
    }

    // ② 有题排着（markKnow 会排进遗忘曲线）
    {
      study.markKnow(4)
      const { wrapper } = await mountHome()
      const desc = wrapper
        .findAll('.review')
        .find((c) => c.text().includes('间隔复习'))
        .find('.review__desc')
        .text()
      expect(desc.split('·')).toHaveLength(3)
    }
  })
})
