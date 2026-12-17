import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBankStore } from '@/stores/bankStore'
import { buildRetryHint } from '@/utils/retryHint'

/**
 * 重试冷却必须**自己**解除。
 *
 * ## 这是一条真实缺陷的回归测试（2026-12 发现）
 *
 * 早先 `retryAfterMs` 只在 `noteSuccess()` 里清零，没有任何倒计时。
 * 而所有错误页的按钮都是 `:action-disabled="bank.inCooldown"`，于是：
 *
 *   断网进页面 → 失败 → 冷却置 1s → 按钮变灰
 *   网络恢复 → 用户等再久 → 按钮**永远是灰的**
 *
 * 因为清零只能靠一次成功加载，而成功加载只能靠点这个灰按钮 —— 死锁。
 * 文案还写着「请 1 秒后再试」，等于向用户承诺了一件不会发生的事。
 *
 * 这条测试专门锁死「到点自动解除」。
 */

const mk = (id, category) => ({
  id,
  type: 'single',
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `题干 ${id}`,
  dimension: 'x',
  tags: [],
})
const INDEX = [mk(1, 'MySQL')]
let shouldFail = true

vi.mock('@/api/dataService', () => ({
  fetchIndex: async () => {
    if (shouldFail) throw new Error('boom')
    return INDEX
  },
  fetchAnswersManifest: async () => ({ MySQL: { slugs: ['mysql'] } }),
  fetchAnswerShard: async () => [],
  fetchAllSharded: async () => INDEX,
  DataError: class extends Error {
    constructor(m, c, o = {}) {
      super(m)
      this.retryable = o.retryable !== false
    }
  },
  hydrateAnswers: async (rows) => rows,
}))

describe('重试冷却：到点必须自动解除', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    shouldFail = true
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('失败后进入冷却，等满退避时间后自动解除', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()

    await bank.loadIndex().catch(() => {})

    expect(bank.error).toBeTruthy()
    expect(bank.inCooldown, '刚失败时应当在冷却中').toBe(true)
    // 首档退避 1 秒
    expect(bank.retryAfterMs).toBeGreaterThan(0)
    expect(bank.retryAfterMs).toBeLessThanOrEqual(1000)

    // 推进到冷却结束
    vi.advanceTimersByTime(1100)

    expect(bank.inCooldown, '冷却到点必须自动解除').toBe(false)
    expect(bank.retryAfterMs).toBe(0)
  })

  it('冷却解除后重试按钮真的能点了（模拟断网恢复）', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()

    await bank.loadIndex().catch(() => {})
    expect(bank.inCooldown).toBe(true)

    // 网络恢复
    shouldFail = false
    // 冷却期内按钮是灰的
    expect(bank.inCooldown, '冷却期内不可点').toBe(true)

    // 等冷却过去
    vi.advanceTimersByTime(1100)
    expect(bank.inCooldown, '冷却结束后应当可点').toBe(false)

    // 现在重试应当成功
    await bank.retryIndex()
    expect(bank.error, '重试后不该还有错误').toBe('')
    expect(bank.questions.length).toBeGreaterThan(0)
  })

  it('连续失败时退避递增：1s → 2s → 4s', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()

    await bank.loadIndex().catch(() => {})
    const first = bank.retryAfterMs
    expect(first).toBeLessThanOrEqual(1000)

    vi.advanceTimersByTime(1100)
    await bank.loadIndex().catch(() => {})
    const second = bank.retryAfterMs
    expect(second, '第二次失败应退避更久').toBeGreaterThan(1000)

    vi.advanceTimersByTime(2100)
    await bank.loadIndex().catch(() => {})
    const third = bank.retryAfterMs
    expect(third, '第三次失败应再久一些').toBeGreaterThan(second)
  })

  it('成功加载后冷却立即清零，不必等倒计时', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()

    await bank.loadIndex().catch(() => {})
    expect(bank.inCooldown).toBe(true)

    shouldFail = false
    // 注意：这里不清除冷却，直接调 loadIndex(true)（模拟程序内部重试）
    await bank.loadIndex(true)

    expect(bank.retryAfterMs, '成功后应立刻清零').toBe(0)
    expect(bank.inCooldown).toBe(false)
  })

  it('冷却中文案承诺的秒数与实际解除时间一致', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()

    await bank.loadIndex().catch(() => {})
    const hint = buildRetryHint(bank)
    // 文案应当提到「秒后再试」
    expect(hint).toMatch(/秒后再试/)

    // 按文案里承诺的时间等待，按钮必须已经可用
    const promised = Math.max(1, Math.ceil(bank.retryAfterMs / 1000))
    vi.advanceTimersByTime(promised * 1000 + 100)

    expect(bank.inCooldown, `文案承诺 ${promised} 秒，到点必须解除`).toBe(false)
  })
})
