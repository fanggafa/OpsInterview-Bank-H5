import { describe, it, expect, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'

/**
 * 刷题页「渐进式补答案」回归测试（2026-12）。
 *
 * ## 背景：用户反馈「进入刷题模式会出现白屏加载，要过一会才显示」
 *
 * 分片方案把答案切成 28 个分片（共 6.29 MB）。全库刷题走
 * `hydrateCategory('')`，语义是「补齐全部分类」→ 必须等 28 个分片全部下载完。
 *
 * 上一版为了修「选择练习方式页加载很久」，把这批下载从选择页挪到了
 * 点「做题模式」之后 —— 选择页是快了，但那 6.29 MB 一秒没少，
 * 只是从「选之前等」变成「选之后盯白屏」，用户感觉更糟（他刚做完决定）。
 *
 * 正解不是挪等待，而是**削掉等待**：首屏只需要第 1 题所属的那一个分类
 * （平均约 220 KB），其余在后台补。
 *
 * 这组测试守住三件事：
 * 1. 索引到了就渲染题卡 —— 不等整库答案
 * 2. 当前分类的选项到了就显示选项，不等整库
 * 3. 整库答案没到也不能显示空选项 / 空「正确答案」框（那比白屏更像坏了）
 */

const mk = (id, type, category) => ({
  id,
  type,
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `题干 ${id}`,
  dimension: '性能优化',
  tags: [],
})

const INDEX = [
  mk(1, 'single', 'MySQL'),
  mk(2, 'single', 'Redis'),
  mk(3, 'multiple', 'MySQL'),
  // 第 4 题来自一个**离得远**的分类：用来验证「不会预取整库」
  mk(4, 'single', 'Kubernetes'),
]

/** 带答案的完整题（模拟分片到达后的样子） */
const withAnswer = (q) => ({
  ...q,
  answer: 'B',
  options: [
    { key: 'A', text: '选项 A' },
    { key: 'B', text: '选项 B' },
  ],
  explanation: '这是解析',
})

/**
 * 挂载刷题页，`hydrateCategory` 按分类给数据：
 * - 传具体分类 → 立刻返回（对应真实场景里那一个分片，几百 KB）
 * - 传空字符串（= 整库）→ 卡在 `gate` 上，由测试控制何时完成
 */
async function mountPractice({ started = '1', deferCategory = false } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const bank = useBankStore()

  let releaseAll
  const allGate = new Promise((resolve) => {
    releaseAll = resolve
  })
  let releaseCategory
  const categoryGate = new Promise((resolve) => {
    releaseCategory = resolve
  })
  let allHydrateCalls = 0

  bank.loadIndex = () => {
    bank.questions = INDEX
    return Promise.resolve(INDEX)
  }
  bank.hydrateCategory = (cat) => {
    if (!cat) {
      allHydrateCalls += 1
      return allGate.then(() => {
        bank.questions = bank.questions.map(withAnswer)
        return bank.questions
      })
    }
    const apply = () => {
      bank.questions = bank.questions.map((q) => (q.category === cat ? withAnswer(q) : q))
      return bank.questions
    }
    /**
     * `deferCategory`：让「当前分类」的分片也慢一拍，
     * 用来测「选项还没到」这个中间态（否则分片同步返回，中间态一帧都看不到）。
     */
    return deferCategory ? categoryGate.then(apply) : Promise.resolve(apply())
  }

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/practice', name: 'practice', component: PracticeView }],
  })
  await router.push({
    path: '/practice',
    query: { started, mode: 'sequential', studyMode: 'practice' },
  })
  await router.isReady()

  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()

  return {
    wrapper,
    bank,
    router,
    allHydrateCalls: () => allHydrateCalls,
    /** 让「当前分类」那一片到达 */
    async finishCategory() {
      releaseCategory()
      await flushPromises()
      await wrapper.vm.$nextTick()
      await flushPromises()
    },
    /** 让「整库」那条请求完成 */
    async finishAll() {
      releaseAll()
      await flushPromises()
      await wrapper.vm.$nextTick()
      await flushPromises()
    },
  }
}

describe('刷题页 · 渐进式补答案（白屏回归）', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('索引到了就出题卡，不等整库答案下完', async () => {
    const { wrapper, finishAll } = await mountPractice()

    // 整库（6.29 MB）还没完成，但题卡必须已经可读
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.text()).toContain('题干 1')

    await finishAll()
    wrapper.unmount()
  })

  it('当前题所属分类的分片到了就显示选项，不等整库', async () => {
    const { wrapper, finishAll } = await mountPractice()

    /**
     * 第 1 题是 MySQL，MySQL 分片立刻给 → 选项应当已出现。
     * 这正是不必等 28 个分片的证据：首屏只依赖其中一个。
     */
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)
    // 也不该再显示「正在加载选项…」
    expect(wrapper.find('.options-loading').exists()).toBe(false)

    await finishAll()
    wrapper.unmount()
  })

  it('选项未到时给出「正在加载选项」占位，而不是一张空白卡', async () => {
    // 让当前分类的分片也慢一拍，才能看到「题干已渲染、选项未到」这个中间态
    const { wrapper, finishCategory, finishAll } = await mountPractice({ deferCategory: true })

    // 题干已经可读（来自索引）—— 这就是「不必等 6.29 MB」的价值
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.text()).toContain('题干 1')

    expect(wrapper.find('.options-loading').exists()).toBe(true)
    expect(wrapper.text()).toContain('正在加载选项')
    // 选项一个都不该渲染（空列表会让人以为题目坏了）
    expect(wrapper.findAll('.option')).toHaveLength(0)
    // 答案区也不该出现空框
    expect(wrapper.find('.answer__key-value').exists()).toBe(false)

    // 分片到了 → 占位消失、选项出现、答案框不再是空的
    await finishCategory()
    expect(wrapper.find('.options-loading').exists()).toBe(false)
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)

    await finishAll()
    wrapper.unmount()
  })

  /**
   * 「一门课都下完」和「只下当前这道」是两件事。
   *
   * 早先的实现是：不管用户在刷什么，进答题就 `hydrateCategory('')` ——
   * 把 28 个分片 6.29 MB 全拖下来。这既慢又费流量，而用户可能只做 10 题
   * 就退出，其中 9 题的分类根本不看。
   *
   * 现在改为按需：只补当前题的分类 + 预热下一题。
   */
  it('进答题时不必拉整库答案（按需加载）', async () => {
    const { wrapper, allHydrateCalls, finishAll } = await mountPractice()

    /**
     * 关键断言：`hydrateCategory('')`（整库）在进入答题的这一刻**不该被调用**。
     * 若哪天有人把渐进式改回整库，这条会立刻红。
     */
    expect(allHydrateCalls()).toBe(0)
    expect(wrapper.find('.stage').exists()).toBe(true)

    await finishAll()
    wrapper.unmount()
  })

  /**
   * 预热有**窗口**：只提前拉接下来几道题的分类，不会沿着队列把后面几十
   * 题（乃至整库 6.29 MB）都下下来。
   *
   * 早先窗口是 1（只预热下一题）。2026-12 实测发现随机模式下前 30 题横跨
   * 18 个分类，窗口为 1 等于什么都没预热 —— 用户连滑三题要串行等三次
   * 44 KB 下载（线上单次 700–900 ms），这就是「加载有点慢」的来源。
   * 现在窗口是 8 题内的不同分类，其余仍按需补齐。
   *
   * 这条守住「按需」的另一半：若有人把预热改成遍历整个队列（或干脆整库），
   * 队尾的分类就会被提前拉取 —— 那正是要避免的 6.29 MB。
   */
  it('预热只在窗口内，绝不做整库下载', async () => {
    const { wrapper, allHydrateCalls, finishAll } = await mountPractice()

    // 关键断言：整库那条路（hydrateCategory('')）一次都不能走
    expect(allHydrateCalls(), '绝不能走整库那条路').toBe(0)

    await finishAll()
    wrapper.unmount()
  })

  /**
   * 窗口之外的分类确实没被提前拉。
   *
   * 队列只有 4 题（MySQL / Redis / MySQL / Kubernetes），全部落在窗口 8 内，
   * 所以这里只能验证「窗口 8 覆盖全队列时，Kubernetes 会被预热」——
   * 反向的「窗口外不预热」由 `tests/practicePrewarm.test.js` 用纯函数直接
   * 断言（那条能精确构造 20 题的队列）。
   */
  it('窗口覆盖到的分类会被预热（随机模式提速的关键）', async () => {
    const { wrapper, bank, finishAll } = await mountPractice()

    // Kubernetes 是第 4 题，在窗口 8 之内 → 应已被预热
    const far = bank.questions.find((q) => q.id === 4)
    expect(
      far.options,
      '窗口内的 Kubernetes 应该被提前下载（旧实现窗口为 1，这里是 undefined）'
    ).toBeDefined()

    await finishAll()
    wrapper.unmount()
  })
})
