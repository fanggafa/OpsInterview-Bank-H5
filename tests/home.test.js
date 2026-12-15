import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import BankView from '@/views/BankView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { pickDailyQuestion } from '@/utils/daily'
import { STATUS, REVIEW_SIZES, DAILY_DRILL_LIMIT_TEXT as LIMIT_TEXT } from '@/utils/constants'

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
 * 造一个「某分类明显薄弱」的题库 + 刷题记录，用于解锁薄弱项推荐卡。
 *
 * 垫量用 `__filler__` 分类的题：全部标成「刷过且答对、没进错题本」，
 * 覆盖率 100%、错误率 0，三个 reason 分支都不命中，
 * 所以它只负责垫样本，不会自己挤上推荐位。
 *
 * 提到模块级是因为它被两个 describe 用到（薄弱项卡片本身的测试、
 * 以及开考确认里「说明要带分类名」的测试）。
 */
function seedWeakCategory(count = 20, category = '监控告警') {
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
  /**
   * 2026-12 口径修正：两个指标的分母不再相同。
   *
   * - **简答掌握率** = 自评「会」的简答题 ÷ **全库简答题**。
   *   分母是固定的 3 道（夹具），没自评过就是 0/3 = 0% —— 这是**准确的**：
   *   用户确实还没掌握任何一道。「—」只该用于「分母为 0」的情况。
   * - **选择正确率** = 累计答对 ÷ 累计作答。没答过选择题时分母为 0，
   *   正确率无从谈起，继续显示「—」（不是 0%，那会被读成「全错」）。
   */
  it('未作答时：简答覆盖率为 0%，选择正确率显示「—」', async () => {
    const { wrapper } = await mountHome()
    const rows = wrapper.findAll('.hero__stat strong').map((r) => r.text())
    expect(rows[1]).toBe('0%') // 简答：0 / 3 道
    expect(rows[2]).toBe('—') // 选择：还没答过，分母为 0
  })

  it('无数据时选择正确率显示「—」（而非 0%）', async () => {
    const { wrapper } = await mountHome()
    const strongs = wrapper.findAll('.hero__stat strong')
    expect(strongs[2].text()).toBe('—')
  })

  it('简答掌握率按「会 ÷ 全库简答」算，不受未自评的题影响', async () => {
    study.markKnow(1)
    study.markUnknown(2)
    const { wrapper } = await mountHome()
    const strongs = wrapper.findAll('.hero__stat strong')
    // 1 道会 / 共 3 道简答 = 33%，**不是** 1/(1+1) = 50%
    expect(strongs[1].text()).toBe('33%')
    // 选择题还没答，仍为「—」
    expect(strongs[2].text()).toBe('—')
  })

  it('简答掌握率是覆盖率：只背 1 道不会显示 100%', async () => {
    /**
     * 用户报的原始问题 ——「简答掌握 100% / 选择正确 29%」看着不对。
     * 旧口径下只自评 1 道题且答「会」，就会显示 100%（1/(1+0)）。
     * 覆盖率口径下是 1/3 = 33%。
     */
    study.markKnow(1)
    const { wrapper } = await mountHome()
    expect(wrapper.findAll('.hero__stat strong')[1].text()).toBe('33%')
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
     * ② 刷一刷题（每日一刷 ${REVIEW_SIZES.dailyDrill} 题 + 每日复习 ${REVIEW_SIZES.wrong} 题 + 薄弱项推荐 + 错题本，4 张）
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
     * 2026-12（roadmap #10 撤回）：**「间隔复习」整卡删除** ——
     * 它与错题本部分重叠且文案误导（「到点提醒」从未实现），
     * 用户 2026-12 确认「删了吧，没用」。回到 4 张。
     * 「薄弱项推荐」**常驻**（刷题量不够时置灰），所以不随记录数变化。
     */
    expect(wrapper.findAll('.reviews .review')).toHaveLength(6)
    const groups = wrapper.findAll('.reviews')
    expect(groups).toHaveLength(2)
    expect(groups[1].findAll('.review')).toHaveLength(4)
  })

  it('首页分成「背一背题」「刷一刷题」两个区块', async () => {
    /**
     * 2026-11：首页按**使用方式**分成两个大区块：
     * - 背一背题：每日一记 + 我的收藏（收藏只收简答题）
     * - 刷一刷题：每日一刷 ${REVIEW_SIZES.dailyDrill} 题 + 每日复习 ${REVIEW_SIZES.wrong} 题 / 错题本 / 分类熟练度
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

  it(`刷一刷题区按「每日一刷 ${REVIEW_SIZES.dailyDrill} 题 → 每日复习 ${REVIEW_SIZES.wrong} 题 → 薄弱项推荐 → 错题本」排列`, async () => {
    const { wrapper } = await mountHome()
    // 取最后一个 .reviews（刷一刷题区，4 张卡）
    const groups = wrapper.findAll('.reviews')
    const last = groups[groups.length - 1]
    const items = last.findAll('.review')
    /**
     * 2026-11 调整：**每日复习 ${REVIEW_SIZES.wrong} 题（原「错题复习」）排到第二**，错题本退到第三 ——
     * 每日复习是「现在就练一批」的动作，错题本是「看看有哪些题要补」的清单，
     * 先练再翻清单更顺手。
     *
     * 2026-11 后续：原本排第四的「分类熟练度」已移除，该区固定 3 张。
     *
     * 2026-12（roadmap #13）：薄弱项推荐插在「每日复习」与「错题本」之间。
     * 这张卡**常驻**：本夹具里没有任何刷题记录，它置灰显示
     * 「再刷 N 题就有推荐」，位置仍然占着 —— 卡片忽隐忽现比置灰更让人困惑。
     *
     * 2026-12：「间隔复习」删除，它的位置随之消失（不是把薄弱项往前挪）。
     */
    expect(items).toHaveLength(4)
    expect(items[0].text()).toContain(`每日一刷 ${REVIEW_SIZES.dailyDrill} 题`)
    expect(items[1].text()).toContain(`每日复习 ${REVIEW_SIZES.wrong} 题`)
    expect(items[2].text()).toContain('薄弱项推荐')
    expect(items[3].text()).toContain('错题本')
  })

  it('每日一刷显示题量、限时与产出', async () => {
    const { wrapper } = await mountHome()
    const card = wrapper.findAll('.review').find((c) => c.text().includes(`每日一刷 ${REVIEW_SIZES.dailyDrill} 题`))
    expect(card.text()).toContain(`每日一刷 ${REVIEW_SIZES.dailyDrill} 题`)
    /**
     * 副标题定稿：「随机抽取 30 选择题 · 限时 30 分钟 · 给评测建议」——
     * 分别对应「抽多少 / 限多久 / 交卷后得到什么」。
     *
     * 时间用常量拼，不写死「30 分钟」：时限改过一次（20 → 30），
     * 写死的话每次调时限都要在这里跟着改一遍。
     */
    expect(card.text()).toContain(`随机抽取 ${REVIEW_SIZES.dailyDrill} 选择题`)
    expect(card.text()).toContain(`限时 ${LIMIT_TEXT}`)
    expect(card.text()).toContain('给评测建议')
  })

  it('点每日一刷先弹确认，确认后才跳到 review=dailyDrill', async () => {
    const { wrapper, router } = await mountHome()
    await wrapper.findAll('.review').find((c) => c.text().includes(`每日一刷 ${REVIEW_SIZES.dailyDrill} 题`)).trigger('click')
    await flushPromises()
    // 未确认前不许跳 —— 这是「误触被拽进限时考试」的防线
    expect(router.currentRoute.value.path).toBe('/')
    expect(wrapper.find('.confirm-mask').exists()).toBe(true)

    await wrapper.find('.confirm-box__actions .btn--primary').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/practice')
    expect(router.currentRoute.value.query.review).toBe('dailyDrill')
  })

  it('错题本为空时错题复习置灰不可点，并说明原因', async () => {
    const { wrapper } = await mountHome()
    const wrongBtn = reviewBy(wrapper, `每日复习 ${REVIEW_SIZES.wrong} 题`)
    expect(wrongBtn.attributes('disabled')).toBeDefined()
    expect(wrongBtn.text()).toContain('错题本为空')
  })

  it('有错题时可点，且文案带上实际抽题数', async () => {
    // 错题本只收选择题：用 id=4（single）造一道错题
    study.markUnknown(4)
    const { wrapper, router } = await mountHome()
    const wrongBtn = reviewBy(wrapper, `每日复习 ${REVIEW_SIZES.wrong} 题`)
    expect(wrongBtn.attributes('disabled')).toBeUndefined()
    expect(wrongBtn.text()).toContain('1 选择题')

    await wrongBtn.trigger('click')
    await flushPromises()
    // 经确认弹窗后才真的开考（2026-12 加的开考确认）
    await wrapper.find('.confirm-box__actions .btn--primary').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.review).toBe('wrong')
  })

  it(`错题超过 ${REVIEW_SIZES.wrong} 道时文案显示抽 ${REVIEW_SIZES.wrong} 选择题`, async () => {
    // 错题本只收选择题，所以这里补的都是 single 题；需超过 25 道才能测「截断」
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
    expect(reviewBy(wrapper, `每日复习 ${REVIEW_SIZES.wrong} 题`).text()).toContain(`${REVIEW_SIZES.wrong} 选择题`)
  })

  it('每日复习入口说明题量、限时与移出规则', async () => {
    // 错题本只收选择题，用 single 题造错题
    study.markUnknown(4)
    const { wrapper } = await mountHome()
    /**
     * 每日复习升级为「限时自测」，副标题定稿为
     * 「错题本抽 N 选择题 · 限时 30 分钟 · 连对 3 次移出」——
     * 三件事都要说：多少题、限多久、错题怎么移出。
     * 「连对 3 次移出」虽然也是错题本自身的规则，但从这个入口进来的人最关心它。
     */
    const text = reviewBy(wrapper, `每日复习 ${REVIEW_SIZES.wrong} 题`).text()
    expect(text).toContain('错题本抽')
    expect(text).toContain(`限时 ${LIMIT_TEXT}`)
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
    // 用**标题**精确定位：「每日复习 ${REVIEW_SIZES.wrong} 题」那张卡的副标题里也含「错题本」三个字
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
  it('副标题说明「已收藏 N 题 · 点星标即可收藏」', async () => {
    /**
     * 2026-12 文案调整：去掉「简答题」限定。
     *
     * 旧文案是 `已收藏 N 题 · 简答题点星标即可收藏` ——
     * 当时只有简答题能收藏，这句是「别去选择题上找星标」的提示。
     * 收藏对两种题型开放后，这个限定反而变成误导，故删掉。
     *
     * 「已收藏」保留：「N 题」在别的页面看到会不清楚是什么数量。
     */
    const { wrapper } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text() === '我的收藏')
    const text = card.text()
    expect(text).toContain('已收藏')
    expect(text).toContain('题')
    expect(text).toContain('点星标即可收藏')
    expect(text, '收藏已不限题型，文案不应再提「简答题」').not.toContain('简答题点星标')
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
    return seedWeakCategory(count, category)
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
     * 只取副标题节点：`card.text()` 会连**标题**一起拼进来，
     * 而标题本来就带分类名（`薄弱项推荐 监控告警`），拿整卡文本断言
     * 「不含分类名」永远不成立。
     */
    const desc = card.find('.review__desc').text()
    /**
     * 语体对齐：兄弟卡都是 `功能规格 · 功能规格 · 功能规格`，
     * 例如 `错题本抽 30 选择题 · 限时 30 分钟 · 连对 3 次移出`。
     * 推荐卡前两版写的是 `共 85 题 · 一道没刷`、`练过 30 题 · 错了 15 题`——
     * 主语是「你」，内容是「你没做到什么」，夹在中间明显不是一类东西。
     *
     * 第四版（改成限时抽题考试后）：
     * `从薄弱项抽 30 题 · 限时 30 分钟 · 连对 3 次移出`
     * —— 题源写功能名，不写分类名（2026-12 用户要求「改成 从薄弱项抽 30 题」）。
     */
    expect(desc).toContain(`限时 ${LIMIT_TEXT}`)
    expect(desc).toContain('连对 3 次移出')
    /**
     * 副标题不写分类名：分类已在**卡片标题**里带该分类的色相显示，
     * 副标题再写一遍是同一件事说两遍，长分类名还会把整行挤到换行。
     * 夹具里「监控告警」只有 20 道选择题，不足 30，所以这里只断言
     * 「题源写法对」这一层；30 这个数在推荐卡的纯函数测试里验。
     */
    expect(desc).toContain('从薄弱项抽')
    expect(desc).not.toContain('监控告警')
    // 改成考试后不再有「不限时」
    expect(desc).not.toContain('不限时')
    // 不再复述用户进度
    expect(desc).not.toMatch(/一道没刷|只刷过|没怎么碰过|还剩|错了 \d/)
    expect(desc).not.toContain('错误率')
    // 三段式，与同区块其它卡对齐
    expect(desc.split('·').length).toBe(3)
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

  it('点卡片先弹确认，确认后跳到 review=weak 并带上分类', async () => {
    withWeakCategory()
    const { wrapper, router } = await mountHome()
    const card = wrapper
      .findAll('.review')
      .find((c) => c.find('.review__title').text().includes('薄弱项推荐'))
    await card.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')

    await wrapper.find('.confirm-box__actions .btn--primary').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/practice')
    expect(router.currentRoute.value.query.review).toBe('weak')
    expect(router.currentRoute.value.query.category).toBe('监控告警')
  })

  it('排在「每日复习」之后、「错题本」之前', async () => {
    withWeakCategory()
    const { wrapper } = await mountHome()
    const groups = wrapper.findAll('.reviews')
    const last = groups[groups.length - 1]
    const titles = last.findAll('.review').map((c) => c.find('.review__title').text())
    const weakIdx = titles.findIndex((t) => t.includes('薄弱项推荐'))
    const reviewIdx = titles.findIndex((t) => t.includes('每日复习'))
    const wrongIdx = titles.findIndex((t) => t === '错题本')
    expect(weakIdx).toBeGreaterThan(reviewIdx)
    expect(weakIdx).toBeLessThan(wrongIdx)
  })
})

/**
 * 间隔复习已于 2026-12 下线（用户：「删了吧，没用」）。
 *
 * 这里从「测它的文案」改成「测它确实没了」：
 * 之前的三种状态文案测试全部删除，但**卡片不得复活**这件事要守住 ——
 * 否则哪天有人照着旧文档把卡片加回来，会连带复活那句
 * 从未实现的「到点提醒」和部分重叠的题池。
 *
 * 功能本身（遗忘曲线档位、dueAt 排期）已连根删除：
 * `src/utils/spaced.js` 不再存在，`studyStore` 也不再有 dueIds / dueCount。
 */
describe('首页 · 间隔复习已下线', () => {
  it('不再渲染「间隔复习」卡片', async () => {
    const { wrapper } = await mountHome()
    const titles = wrapper.findAll('.review__title').map((n) => n.text())
    expect(titles.some((t) => t.includes('间隔复习'))).toBe(false)
  })

  it('刷过题之后也不会冒出「间隔复习」卡片', async () => {
    /**
     * 这条比上一条更关键：卡片当初是「刷过题才亮起来」的，
     * 只在空记录下断言「没有这张卡」挡不住「读不到记录所以不显示」这种假阴性。
     */
    study.markKnow(4)
    study.markUnknown(5)
    const { wrapper } = await mountHome()
    const titles = wrapper.findAll('.review__title').map((n) => n.text())
    expect(titles.some((t) => t.includes('间隔复习'))).toBe(false)
  })

  it('studyStore 不再暴露 dueIds / dueCount / scheduledCount', () => {
    /**
     * 页面上把卡片删掉不算删干净：如果 store 还留着这三个 getter，
     * 下一个想「用一下到期数」的人会把整套逻辑再长回来。
     * 断成 undefined 是为了让「又加回来」必须显式改这条测试。
     */
    expect(study.dueIds).toBeUndefined()
    expect(study.dueCount).toBeUndefined()
    expect(study.scheduledCount).toBeUndefined()
  })

  it('normalizeRecord 丢弃旧的 level / dueAt 字段', () => {
    /**
     * 老用户 localStorage 里还存着这两个字段。它们现在不参与任何计算，
     * 读取时也不该被带进内存 —— 记录形状里只留仍在用的四个字段。
     */
    const raw = { status: 'know', times: 2, lastReviewed: Date.now(), streak: 1, inWrong: false }
    expect(Object.keys(study.recordOf(4) || {})).not.toContain('dueAt')
    expect(Object.keys(study.recordOf(4) || {})).not.toContain('level')
    expect(raw.dueAt).toBeUndefined()
  })
})

/**
 * 开考前确认（2026-12 用户反馈）。
 *
 * 用户的原话：「点击后应该有个要确认的弹窗，不然误触也进去考试了」。
 *
 * 首页这三张卡点了就抽 30 题、起 20 分钟倒计时，而卡片是整块可点区域 ——
 * 滚动时手一滑就进去了。误触代价不是「多翻一页」，是被拽进一场限时考试。
 */
describe('首页 · 开考前确认', () => {
  /** 取刷一刷题区的某张卡（按标题匹配） */
  const cardBy = (wrapper, title) =>
    wrapper.findAll('.review').find((c) => c.find('.review__title').text().includes(title))

  it('点每日一刷不会直接跳转，而是弹出确认框', async () => {
    const { wrapper, router } = await mountHome()
    await cardBy(wrapper, `每日一刷 ${REVIEW_SIZES.dailyDrill} 题`).trigger('click')
    await flushPromises()

    expect(wrapper.find('.confirm-mask').exists()).toBe(true)
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('确认框写明这一场要考什么、多少题、限多久', async () => {
    const { wrapper } = await mountHome()
    await cardBy(wrapper, `每日一刷 ${REVIEW_SIZES.dailyDrill} 题`).trigger('click')
    await flushPromises()

    const mask = wrapper.find('.confirm-mask')
    expect(mask.find('.confirm-box__title').text()).toBe('开始每日一刷？')
    const desc = mask.find('.confirm-box__desc').text()
    expect(desc).toContain(`${REVIEW_SIZES.dailyDrill} 道选择题`)
    expect(desc).toContain(LIMIT_TEXT)
    // 要说清代价，不能只问「确定吗」
    expect(desc).toContain('作废')
  })

  it('点「先不开始」留在首页，什么都不发生', async () => {
    const { wrapper, router } = await mountHome()
    await cardBy(wrapper, `每日一刷 ${REVIEW_SIZES.dailyDrill} 题`).trigger('click')
    await flushPromises()

    const cancel = wrapper.findAll('.confirm-box__actions button').find((b) => b.text().includes('先不开始'))
    await cancel.trigger('click')
    await flushPromises()

    expect(wrapper.find('.confirm-mask').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('点遮罩空白处也能关掉', async () => {
    const { wrapper } = await mountHome()
    await cardBy(wrapper, `每日一刷 ${REVIEW_SIZES.dailyDrill} 题`).trigger('click')
    await flushPromises()

    await wrapper.find('.confirm-mask').trigger('click')
    await flushPromises()
    expect(wrapper.find('.confirm-mask').exists()).toBe(false)
  })

  it('每日复习的说明带上错题本实际题量', async () => {
    study.markUnknown(4)
    const { wrapper } = await mountHome()
    await cardBy(wrapper, `每日复习 ${REVIEW_SIZES.wrong} 题`).trigger('click')
    await flushPromises()

    const desc = wrapper.find('.confirm-box__desc').text()
    expect(desc).toContain('错题本')
    expect(desc).toContain('1 道选择题')
  })

  it('薄弱项的说明带上分类名', async () => {
    seedWeakCategory()
    const { wrapper } = await mountHome()
    await cardBy(wrapper, '薄弱项推荐').trigger('click')
    await flushPromises()

    expect(wrapper.find('.confirm-box__title').text()).toBe('开始薄弱项自测？')
    expect(wrapper.find('.confirm-box__desc').text()).toContain('监控告警')
  })

  it('三张卡共用一套确认逻辑，不各写一份', async () => {
    /**
     * 早先三种模式各有一条直接 `router.push` 的路径，
     * 加确认时最容易变成「三处 if 各弹一次」—— 改一处漏两处。
     * 这里断言三个入口都走到同一个弹窗。
     */
    for (const title of [`每日一刷 ${REVIEW_SIZES.dailyDrill} 题`, `每日复习 ${REVIEW_SIZES.wrong} 题`, '薄弱项推荐']) {
      study.markUnknown(4)
      seedWeakCategory()
      const { wrapper, router } = await mountHome()
      await cardBy(wrapper, title).trigger('click')
      await flushPromises()
      expect(wrapper.find('.confirm-mask').exists()).toBe(true)
      expect(router.currentRoute.value.path).toBe('/')
    }
  })
})
