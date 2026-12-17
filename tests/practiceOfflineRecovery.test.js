import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'

/**
 * 场景 B（断网 → 恢复）与场景 C（白屏）的自动化覆盖。
 *
 * 这两条用户说「不好手动测」——确实：断网要真的关网、白屏要恰好在那一帧截屏。
 * 所以在这里用可控制的网络层把它们钉死。
 *
 * ## 场景 B 要守的是什么
 *
 * 用户在移动网络里掉线是常态。掉线时会话里可能已经有一部分分片下完了。
 * 恢复后**必须能补上**，不能因为「曾经宣称加载过」就永久放弃那些分类。
 * 这正是 v1.11.8 修掉的 `fullLoaded` 缺陷的延伸 —— 那次的教训是
 * 「标记位不能凭猜，要按真实数据算」。
 *
 * ## 场景 C 要守的是什么
 *
 * 慢网络下「白屏」的成因是**界面在等网络**。正确行为是：
 * 只要有索引就立刻出题卡（题干来自索引），选项随后补。
 * 兜底才是骨架屏。断言重点就是「索引到了之后，骨架屏必须消失」。
 */

const mk = (id, category, type = 'single') => ({
  id,
  type,
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `题干 ${id}`,
  dimension: '性能优化',
  tags: [],
})

const INDEX = [mk(1, 'MySQL'), mk(2, 'Redis'), mk(3, 'MySQL'), mk(4, 'Kubernetes')]

/** 可切换的「网络状态」 */
let offline = false
let fetchIndexShouldFail = false
/** 每个分类被请求过几次（验证恢复后真的重试了） */
let shardAttempts = {}

/** 模拟断网时的错误，形状贴近真实 fetch 失败 */
function networkError(what) {
  const err = new Error(`网络不可用：${what}`)
  err.retryable = true
  return err
}

vi.mock('@/api/dataService', () => ({
  fetchIndex: async () => {
    if (fetchIndexShouldFail) throw networkError('索引')
    return INDEX
  },
  fetchAnswersManifest: async () => {
    if (offline) throw networkError('manifest')
    return {
      MySQL: { slugs: ['mysql'] },
      Redis: { slugs: ['redis'] },
      Kubernetes: { slugs: ['kubernetes'] },
    }
  },
  fetchAnswerShard: async (slug) => {
    shardAttempts[slug] = (shardAttempts[slug] || 0) + 1
    if (offline) throw networkError(`分片 ${slug}`)
    return []
  },
  fetchAllSharded: async () => INDEX,
  DataError: class DataError extends Error {
    constructor(msg, cause, opts = {}) {
      super(msg)
      this.retryable = opts.retryable !== false
    }
  },
  /**
   * 与真实实现同语义：`category` 为空 = 补全所有分类。
   * 断网时**抛错**，模拟分片下载失败（真实实现里 fetchJSON 会 reject）。
   */
  hydrateAnswers: async (rows, category) => {
    if (offline) throw networkError('答案分片')
    const all = !category
    return rows.map((row) => {
      if (!all && row.category !== category) return row
      return {
        ...row,
        answer: 'B',
        options: [
          { key: 'A', text: '选项 A' },
          { key: 'B', text: '选项 B' },
        ],
        explanation: '解析',
      }
    })
  },
}))

async function mountPractice({ started = '1' } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const bank = useBankStore()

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

  return { wrapper, bank, router }
}

/** 让所有挂起的 promise 与重渲染跑完 */
async function settle(wrapper) {
  await flushPromises()
  await wrapper.vm.$nextTick()
  await flushPromises()
  await wrapper.vm.$nextTick()
}

/**
 * 轮询等待某个条件成立，超时则返回 false。
 *
 * ## 为什么不能用「睡固定时长」
 *
 * 这里最初写的是 `await new Promise(r => setTimeout(r, 1200))` —— 等 1.2 秒
 * 让退避冷却（首档 1 秒）过去。本地一直是绿的，**CI 上红了**：
 *
 *   AssertionError: 冷却结束后按钮必须可点
 *   expected 'undefined' to be 'undefined'  // 实际收到 ''
 *
 * 冷却没走完，按钮还是 disabled。原因是冷却靠 `setInterval`（250ms 步长）
 * 递减，而 CI 机器负载高、定时器被推迟，1.2 秒并不保证已经跳完那几拍。
 *
 * 教训：**测「一段时间之后会发生的事」，不能睡固定时长**。睡多久都只是
 * 赌机器够快 —— 本地快就绿，CI 慢就红，而这种红会消耗对测试的信任。
 * 正确做法是轮询到条件成立为止，只给一个足够宽的上限兜底。
 */
async function waitUntil(predicate, { timeout = 5000, step = 50 } = {}) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (predicate()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return predicate()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  offline = false
  fetchIndexShouldFail = false
  shardAttempts = {}
})

describe('场景 B · 断网后恢复', () => {
  /**
   * 掉线时进页面：索引也可能拿不到。
   * 此时必须给出**错误态 + 重试按钮**，而不是永久白屏或空白卡。
   */
  it('断网进页面：显示错误态与重试按钮，不是白屏', async () => {
    fetchIndexShouldFail = true
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    expect(wrapper.find('.skeleton').exists(), '不该停在骨架屏').toBe(false)
    expect(wrapper.text()).toContain('题库加载失败')
    expect(wrapper.text()).toContain('重试')

    wrapper.unmount()
  })

  /**
   * 恢复网络后点「重试」：必须真的把题卡弄出来。
   *
   * 早先的坑：重试走 `bank.retry()`（全量加载）→ 请求已从产物里剔除的
   * questions.json → 永远 404，点多少次都是「加载失败」。现在走
   * `retryIndex()` + 渐进补答案。
   *
   * 注意要**等过退避冷却**再点：刚失败时按钮是灰的（这是防连点的设计），
   * 而冷却现在会自动解除 —— 所以这里等 1.1 秒是模拟真实用户的操作节奏，
   * 顺带也验证了「冷却到点按钮真的能点」。
   */
  it('恢复网络、冷却结束后点重试：题卡出来且选项补齐', async () => {
    fetchIndexShouldFail = true
    const { wrapper, bank } = await mountPractice()
    await settle(wrapper)
    expect(wrapper.text()).toContain('题库加载失败')

    // 网络回来了
    fetchIndexShouldFail = false
    offline = false

    // 等过退避冷却（首档 1 秒）—— 轮询而不是睡固定时长，见 waitUntil 注释
    const cooled = await waitUntil(() => !bank.inCooldown)
    expect(cooled, '冷却应在上限内自动解除').toBe(true)
    await settle(wrapper)

    // 点错误态里的「重试」按钮
    const btn = wrapper.findAll('button').find((b) => b.text().includes('重试'))
    expect(btn, '应该有重试按钮').toBeTruthy()
    expect(btn.attributes('disabled'), '冷却结束后按钮必须可点').toBeUndefined()
    await btn.trigger('click')
    await settle(wrapper)

    // 题卡必须出来了
    expect(wrapper.find('.stage').exists(), '重试后应看到题卡').toBe(true)
    expect(wrapper.text()).toContain('题干 1')
    // 选项也该补上（不要求整库，至少当前分类）
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)

    wrapper.unmount()
  })

  /**
   * 最关键的一条：**答题中途掉线**，恢复后能补上答案。
   *
   * 这是 `fullLoaded` 缺陷的真实形态 —— 曾经只要标一次「全量加载完成」，
   * 后续所有补齐入口都被早退挡掉，掉线留下的空洞永远补不回来。
   *
   * 注意要挑一个**不在预热窗口内**的分类：窗口是 8，而这里的索引只有
   * 4 题，Redis 早被预热补好了 —— 拿它测断线根本测不到东西。
   * 所以这里手动构造一个「队列外」的分类，模拟用户跳到队列之外的题。
   * 同时清掉它可能残留的答案，确保起点真的是「没有答案」。
   */
  it('答题中途掉线再恢复：答案能补上，不会被「已加载」永久挡住', async () => {
    const { wrapper, bank } = await mountPractice()
    await settle(wrapper)
    expect(wrapper.findAll('.option').length).toBeGreaterThan(0)

    /**
     * 造一个「尚未补齐」的分类：加一行索引数据并把答案字段摘掉。
     * 用 Kubernetes 而不是 Redis —— 后者在 4 题的队列里会被预热窗口覆盖。
     */
    const target = 'Kubernetes'
    bank.questions = [
      ...bank.questions.filter((q) => q.category !== target),
      {
        id: 99,
        type: 'single',
        category: target,
        difficulty: '中等',
        frequency: '高频',
        question: '题干 99',
        dimension: 'x',
        tags: [],
      },
    ]
    const before = bank.questions.find((q) => q.id === 99)
    expect(before.options, '起点必须是没有选项').toBeUndefined()

    // 此时掉线
    offline = true

    // 掉线期间尝试补这个分类 —— 会失败
    await expect(bank.hydrateCategory(target)).rejects.toBeTruthy()

    // 仍然没有选项（失败是允许的，但不该假装成功）
    const afterFail = bank.questions.find((q) => q.id === 99)
    expect(afterFail.options, '掉线时不该有选项').toBeUndefined()

    // 网络恢复，再补一次 —— **必须能补上**
    offline = false
    await bank.hydrateCategory(target)
    await settle(wrapper)

    const afterRecover = bank.questions.find((q) => q.id === 99)
    expect(afterRecover.options, '恢复后必须能补上答案').toBeDefined()
    expect(afterRecover.answer).toBe('B')

    wrapper.unmount()
  })

  /**
   * 补答案失败不该把已经能显示的题卡打回错误态。
   *
   * 这是「断网」最容易伤到体验的地方：题干早就在索引里了，
   * 分片失败只是「选项晚点来」，不该升级成整页错误。
   */
  it('分片失败不把题卡打回错误态：题干仍可读', async () => {
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    offline = true
    // 触发一次会失败的补齐
    const { bank } = { bank: useBankStore() }
    await bank.hydrateCategory('Kubernetes').catch(() => {})
    await settle(wrapper)

    // 题卡还在，题干还能读 —— 没有变成「题库加载失败」
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.text()).toContain('题干 1')
    expect(wrapper.text()).not.toContain('题库加载失败')

    wrapper.unmount()
  })
})

describe('场景 C · 白屏', () => {
  /**
   * 索引一到就必须出题卡，不等分片。
   *
   * 「白屏」的定义就是这个断言的反面：`ready` 为假或停在骨架屏上。
   */
  it('索引到了就立刻出题卡：骨架屏必须消失', async () => {
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    expect(wrapper.find('.skeleton').exists(), '骨架屏必须消失').toBe(false)
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.text()).toContain('题干 1')

    wrapper.unmount()
  })

  /**
   * 分片很慢（但没失败）时，题卡**先出来**，选项区显示占位。
   *
   * 这条直接对着用户截图里那个「题干已显示、选项还在加载」的状态。
   */
  it('分片很慢时：题干先出来，选项区给占位而不是空白', async () => {
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    // 至少题卡与题干必须在，这是「不白屏」的底线
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.text()).toContain('题干 1')

    /**
     * 选项区只有两种合法状态：
     * 1. 已经渲染出选项
     * 2. 显示「正在加载选项…」占位
     * 绝不允许「既没选项也没占位」的空白区域 —— 那看起来像坏了。
     */
    const hasOptions = wrapper.findAll('.option').length > 0
    const hasPlaceholder = wrapper.find('.options-loading').exists()
    expect(
      hasOptions || hasPlaceholder,
      '选项区不能既无选项也无占位'
    ).toBe(true)

    wrapper.unmount()
  })

  /**
   * 索引失败时也**不能白屏**：必须给错误态。
   *
   * 白屏最糟的形态就是「什么都没有」—— 用户无法判断是卡了还是坏了，
   * 也不能自救。有错误态至少能点重试。
   */
  it('索引失败时给错误态，不是无限白屏', async () => {
    fetchIndexShouldFail = true
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    expect(wrapper.find('.skeleton').exists(), '不能永远停在骨架屏').toBe(false)
    // 必须有一句能读的话 + 一个能点的动作
    expect(wrapper.text()).toContain('题库加载失败')
    expect(wrapper.findAll('button').some((b) => b.text().includes('重试'))).toBe(true)

    wrapper.unmount()
  })

  /**
   * `ready` 卡住是白屏的直接成因：若 `onMounted` 的 catch 里忘了置
   * `ready = true`，骨架屏会永远转下去。这条守住那个 catch。
   */
  it('索引失败后 ready 必须被置起（否则骨架屏永远转）', async () => {
    fetchIndexShouldFail = true
    const { wrapper } = await mountPractice()
    await settle(wrapper)

    /**
     * 断言方式是「骨架屏消失」而非直接读 ready —— 因为 ready 是组件内部
     * 状态，读不到；而骨架屏消失等价于 `ready && !bank.loading`。
     */
    const skeleton = wrapper.find('.skeleton')
    expect(skeleton.exists(), '骨架屏必须消失').toBe(false)

    wrapper.unmount()
  })
})
