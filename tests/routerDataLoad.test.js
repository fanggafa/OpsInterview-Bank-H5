import { describe, expect, it, vi, beforeEach } from 'vitest'

/**
 * 路由层的数据加载策略（2026-12 回归，两轮）。
 *
 * ## 用户反馈（第一次）
 *
 * 「移动端更新完，题库加载还是挺久」。
 *
 * ## 根因（第一次）
 *
 * `router.afterEach` 早先是 `if (to.name !== 'home') bank.load()` ——
 * 只要不是首页，就拉**索引 + 全部答案分片（原始约 6.29 MB）**。
 *
 * 但 `/bank` 列表页只渲染题干/分类/难度这些摘要字段，答案一个都用不到。
 * 移动端实测（4G + 4x CPU 降速）：点「题库」要 **6 秒以上**才出列表，
 * 而索引本身 TTFB 只有 **441ms**、解析 **8ms** —— 时间全花在等分片上。
 *
 * ## 修法（第一次）：`ANSWER_ROUTES`
 *
 * 按路由区分：`question` 详情、`practice` 刷题走 `load()`，其余走 `loadIndex()`。
 *
 * ## 用户反馈（第二次）
 *
 * 「更新后部分页面又需要加载很久」。
 *
 * ## 根因（第二次）：`ANSWER_ROUTES` 只修了一半
 *
 * 被留在 `load()` 名单里的那两个页面**自己已经会按需补答案**：
 * - `QuestionView.onMounted`：`loadIndex()` + `hydrateCategory(本题分类)`
 * - `PracticeView.onMounted`：`loadIndex()` + `hydrateCategory(当前分类)`
 *
 * 于是路由先下完整库、页面再下自己那份 —— 两者各打各的网络，
 * 6 MB 白下一遍。详情页为了看一道题要等整库答案，这正是「部分页面加载很久」。
 *
 * ## 修法（第二次）：路由层只备索引
 *
 * `afterEach` 统一 `loadIndex()`，答案一律由页面按需 hydrate。
 * 本文件锁住这条不变式：**路由层任何时候都不许 `load()`**。
 *
 * 这里**直接驱动路由**，而不是比对源码字符串 —— 早先那种
 * `expect(src).toContain('loadIndex')` 的写法，代码里两处都有，
 * 无论行为对不对都会通过，属于假测试。
 */

/** 造一个只记录调用的 bankStore 桩 */
function makeBankSpy() {
  return {
    load: vi.fn(() => Promise.resolve([])),
    loadIndex: vi.fn(() => Promise.resolve([])),
  }
}

let bankSpy

vi.mock('@/stores/bankStore', () => ({
  useBankStore: () => bankSpy,
}))

/** 每个用例都重新 import 一份 router，避免 afterEach 累积 */
async function freshRouter() {
  vi.resetModules()
  const mod = await import('@/router/index.js')
  return mod.default
}

beforeEach(() => {
  bankSpy = makeBankSpy()
})

describe('路由导航只加载该页面需要的数据', () => {
  it('进「题库」列表页走 loadIndex，不拉全部分片', async () => {
    const router = await freshRouter()
    await router.push('/bank')
    await router.isReady()

    expect(bankSpy.loadIndex, '题库列表页应该 loadIndex()').toHaveBeenCalled()
    expect(
      bankSpy.load,
      '题库列表页不该 load() —— 那会拉 6.29 MB 答案分片，列表根本用不到',
    ).not.toHaveBeenCalled()
  })

  it('进「收藏」「错题本」走 loadIndex，同样不需要答案', async () => {
    for (const path of ['/favorites', '/wrong']) {
      bankSpy = makeBankSpy()
      const router = await freshRouter()
      await router.push(path)
      await router.isReady()

      expect(bankSpy.loadIndex, `${path} 应该 loadIndex()`).toHaveBeenCalled()
      expect(bankSpy.load, `${path} 不该 load()`).not.toHaveBeenCalled()
    }
  })

  /**
   * 详情页 / 刷题页是第二轮的回归点。
   *
   * 它们需要答案，但**页面自己会补**（`hydrateCategory`）。路由若在这里
   * `load()`，就是先下整库再让页面下自己那份 —— 6 MB 白下一遍，
   * 用户看到的就是「这是详情页，怎么比列表页还慢」。
   */
  it('进「题目详情」「刷题」也走 loadIndex，答案交给页面 hydrate', async () => {
    for (const path of ['/question/1', '/practice']) {
      bankSpy = makeBankSpy()
      const router = await freshRouter()
      await router.push(path)
      await router.isReady()

      expect(bankSpy.loadIndex, `${path} 应该 loadIndex()`).toHaveBeenCalled()
      expect(
        bankSpy.load,
        `${path} 不该 load() —— 页面自己 hydrateCategory，路由再拉全量等于下两遍`,
      ).not.toHaveBeenCalled()
    }
  })

  it('任何非首页路由都不许拉全量分片', async () => {
    const paths = ['/bank', '/favorites', '/wrong', '/me', '/analysis', '/question/7', '/practice']
    for (const path of paths) {
      bankSpy = makeBankSpy()
      const router = await freshRouter()
      await router.push(path)
      await router.isReady()

      expect(bankSpy.load, `${path} 不该 load()（会拉 6.29 MB）`).not.toHaveBeenCalled()
    }
  })

  it('首页不触发任何题库加载（main.js 已经预热过索引）', async () => {
    const router = await freshRouter()
    await router.push('/')
    await router.isReady()

    expect(bankSpy.load).not.toHaveBeenCalled()
    expect(bankSpy.loadIndex).not.toHaveBeenCalled()
  })
})
