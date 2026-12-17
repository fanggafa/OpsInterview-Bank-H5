import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

/**
 * 答案补齐的并发安全与「能不能补第二次」。
 *
 * 这两条都是 2026-12 实测出来的真实缺陷，不是假想的边界：
 *
 * 1. **并发丢更新**：渐进式加载会同时让好几个分类在路上（当前题一片、
 *    预热下一题一片、跳题时 watch(current) 又一片）。而 `hydrateAnswers()`
 *    是拿「调用那一刻的 questions 快照」去合并的 —— await 期间别人可能
 *    已经写回过一次。早先整体覆盖 `questions.value = merged`，
 *    先完成的分类会被后完成那次的旧快照抹掉，表现为选项倒退回
 *    「正在加载选项…」。
 *
 * 2. **`fullLoaded` 无条件早退**：`hydrateAnswers()` 对拿不到答案的行是
 *    静默跳过的（`if (!ans) return row`），分片失败/超时会留下空洞。
 *    早先无条件 `fullLoaded = true`，那些题此后永远补不回来 ——
 *    因为所有补答案入口都被 `if (fullLoaded) return` 挡掉了。
 */

const INDEX = [
  { id: 1, type: 'single', category: 'MySQL', question: 'q1' },
  { id: 2, type: 'single', category: 'Redis', question: 'q2' },
  { id: 3, type: 'single', category: 'MySQL', question: 'q3' },
]

/** 每个分类的 gate（Promise）与是否「这次故意不给答案」的开关 */
let gates = {}
let omit = {}
let hydrateCalls = []

vi.mock('@/api/dataService', () => ({
  fetchIndex: async () => INDEX,
  fetchAnswersManifest: async () => ({
    MySQL: { slugs: ['mysql'] },
    Redis: { slugs: ['redis'] },
  }),
  fetchAnswerShard: async () => [],
  fetchAllSharded: async () => INDEX,
  DataError: class DataError extends Error {},
  hydrateAnswers: async (rows, category) => {
    hydrateCalls.push(category)
    /**
     * 空串 = 「补全所有分类」，与真实 `hydrateAnswers` 的语义一致：
     * 它会用 manifest 里的每个分类去合并，所以每一行都能拿到自己的答案。
     * 这里若按 `row.category !== ''` 过滤，会把所有行都漏掉。
     */
    const all = !category
    if (gates[category]) await gates[category]
    return rows.map((row) => {
      if (!all && row.category !== category) return row
      const key = all ? row.category : category
      if (omit[key]) return row
      return {
        ...row,
        answer: `${key}-ans`,
        options: [
          { key: 'A', text: 'a' },
          { key: 'B', text: 'b' },
        ],
      }
    })
  },
}))

/** 造一个可控 gate */
function makeGate() {
  let release
  const promise = new Promise((r) => {
    release = r
  })
  return { promise, release }
}

describe('答案补齐：并发与可重入', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    gates = {}
    omit = {}
    hydrateCalls = []
  })

  /**
   * 缺陷 1 的回归。这是整个文件里最重要的一条。
   */
  it('两个分类并发补答案，先完成的不被后完成的旧快照覆盖', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    const mysql = makeGate()
    const redis = makeGate()
    gates.MySQL = mysql.promise
    gates.Redis = redis.promise

    const a = bank.hydrateCategory('MySQL')
    const b = bank.hydrateCategory('Redis')

    // MySQL 先回来
    mysql.release()
    await a
    expect(bank.questions.find((q) => q.id === 1).answer, 'MySQL 先到，应已就位').toBe('MySQL-ans')

    // Redis 后回来 —— 它出发时 MySQL 还没补上
    redis.release()
    await b

    // 核心断言：MySQL 的答案不能因为 Redis 那次回来而消失
    expect(
      bank.questions.find((q) => q.id === 1).answer,
      'MySQL 答案不该被 Redis 那次的旧快照覆盖'
    ).toBe('MySQL-ans')
    expect(bank.questions.find((q) => q.id === 2).answer, 'Redis 也应就位').toBe('Redis-ans')
  })

  it('三个分类并发、任意完成顺序，结果都应齐全', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    const g1 = makeGate()
    const g2 = makeGate()
    gates.MySQL = g1.promise
    gates.Redis = g2.promise

    const a = bank.hydrateCategory('Redis') // 故意先发后完成
    const b = bank.hydrateCategory('MySQL')

    g2.release()
    await a
    g1.release()
    await b

    expect(bank.questions.find((q) => q.id === 1).answer).toBe('MySQL-ans')
    expect(bank.questions.find((q) => q.id === 3).answer).toBe('MySQL-ans')
    expect(bank.questions.find((q) => q.id === 2).answer).toBe('Redis-ans')
  })

  /**
   * 缺陷 2 的回归。
   */
  it('补答案没补全（分片缺数据）时不算 fullLoaded，之后还能再补', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    // 第一次：Redis 分片「没数据」，MySQL 正常
    omit.Redis = true
    await bank.hydrateCategory('MySQL')
    await bank.hydrateCategory('Redis')
    expect(bank.questions.find((q) => q.id === 2).answer, '这次确实没补到').toBeUndefined()

    // 第二次：Redis 分片恢复 → 必须能补上
    omit.Redis = false
    await bank.hydrateCategory('Redis')
    expect(
      bank.questions.find((q) => q.id === 2).answer,
      '之前没补到的题，之后必须还能补'
    ).toBe('Redis-ans')
  })

  it('整库补完之后若仍有空洞，单分类补答案不被 fullLoaded 挡住', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    // 整库补，但 Redis 这次缺数据 → 留一个空洞
    omit.Redis = true
    await bank.hydrateAll({ force: true })
    expect(bank.questions.find((q) => q.id === 2).answer).toBeUndefined()

    // 空洞意味着「不算全量」，所以再补 Redis 必须真的发请求。
    // 这一句直接盯住早退：早先 `if (fullLoaded) return questions.value`
    // 会让 hydrateCalls 保持为空。
    omit.Redis = false
    hydrateCalls = []
    await bank.hydrateCategory('Redis')
    expect(hydrateCalls, '空洞存在时必须真的发请求，不能被 fullLoaded 挡住').toEqual(['Redis'])
    expect(bank.questions.find((q) => q.id === 2).answer).toBe('Redis-ans')
  })

  /**
   * 直接盯住 `fullLoaded` 的早退行为本身。
   *
   * 上一条测的是「有空洞 → 还能补」，但它会被 `categoryReady()` 顺带满足；
   * 这条用「全部补齐之后」的对照，确认早退只发生在真正全量时。
   */
  it('真正全量补齐之后，重复补同一分类不再发请求（早退生效）', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    // 全部补齐（无空洞）
    await bank.hydrateAll({ force: true })
    expect(bank.questions.every((q) => q.answer !== undefined), '应当真的补全了').toBe(true)

    hydrateCalls = []
    await bank.hydrateCategory('Redis')
    expect(hydrateCalls, '已经全量且该分类齐备时不该再发请求').toEqual([])
  })

  /**
   * 缺陷 3 的回归：空串不再隐含「拉全库」。
   */
  it('hydrateCategory() 传空串直接抛错，不再悄悄拉全库', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    // async 函数的 throw 是 rejected promise，不是同步抛
    await expect(bank.hydrateCategory('')).rejects.toThrow(/hydrateAll/)
    // 且没有发出任何请求
    expect(hydrateCalls, '不该发起整库请求').toEqual([])
  })

  it('hydrateAll() 不传 force 时拒绝执行', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.questions = INDEX.map((q) => ({ ...q }))
    bank.indexLoaded = true

    await expect(bank.hydrateAll()).rejects.toThrow(/force/)
    expect(hydrateCalls, '拒绝执行时不该发请求').toEqual([])
  })

  it('loadIndex() 重新加载索引不会抹掉已补好的答案', async () => {
    const { useBankStore } = await import('@/stores/bankStore')
    const bank = useBankStore()
    bank.indexLoaded = true
    // 先走一次真实索引加载（拿到不带答案的行）
    await bank.loadIndex()
    await bank.hydrateCategory('MySQL')
    expect(bank.questions.find((q) => q.id === 1).answer).toBe('MySQL-ans')

    // 强制重载索引（模拟「重试」按钮）
    await bank.loadIndex(true)

    expect(
      bank.questions.find((q) => q.id === 1).answer,
      '索引行不带答案，重载不该把已补的答案抹掉'
    ).toBe('MySQL-ans')
  })
})
