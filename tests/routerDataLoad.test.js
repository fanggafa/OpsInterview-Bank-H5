import { describe, expect, it, vi, beforeEach } from 'vitest'

/**
 * 路由层的数据加载策略（2026-12 回归）。
 *
 * ## 用户反馈
 *
 * 「移动端更新完，题库加载还是挺久」。
 *
 * ## 根因
 *
 * `router.afterEach` 早先是 `if (to.name !== 'home') bank.load()` ——
 * 只要不是首页，就拉**索引 + 全部 58 个答案分片（原始约 5.2 MB）**。
 *
 * 但 `/bank` 列表页只渲染题干/分类/难度这些摘要字段，答案一个都用不到。
 * 移动端实测（4G + 4x CPU 降速）：点「题库」要 **6 秒以上**才出列表，
 * 而索引本身 TTFB 只有 **441ms**、解析 **8ms** —— 时间全花在等分片上。
 *
 * ## 修法
 *
 * 按路由区分：只有真正读 `answer/explanation/options` 的页面
 * （`question` 详情、`practice` 刷题）才 `load()`，其余走 `loadIndex()`。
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
      '题库列表页不该 load() —— 那会拉 5.2 MB 答案分片，列表根本用不到',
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

  it('进「刷题」必须 load()（要用答案判对错）', async () => {
    const router = await freshRouter()
    await router.push('/practice')
    await router.isReady()

    expect(bankSpy.load, '刷题页要判对错，必须 load()').toHaveBeenCalled()
  })

  it('首页不触发任何题库加载（main.js 已经预热过索引）', async () => {
    const router = await freshRouter()
    await router.push('/')
    await router.isReady()

    expect(bankSpy.load).not.toHaveBeenCalled()
    expect(bankSpy.loadIndex).not.toHaveBeenCalled()
  })
})
