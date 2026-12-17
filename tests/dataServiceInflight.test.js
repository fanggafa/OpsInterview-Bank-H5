import { describe, expect, it, vi, beforeEach } from 'vitest'

/**
 * 并发请求去重（2026-12 回归：「部分页面又要加载很久」）。
 *
 * ## 用户反馈
 *
 * 「好像因为之前的改动，又有新bug了，更新后，部分页面又需要加载很久才显示」。
 *
 * ## 根因
 *
 * `dataService` 的四层缓存（index / manifest / shard / all）都是
 * **在 await 之后才写**：
 *
 * ```js
 * if (indexCache) return indexCache      // 此时还是 null
 * const data = await fetchJSON(...)      // 两个调用者都走到这里
 * indexCache = data                      // 后到的写入覆盖先到的
 * ```
 *
 * 于是并发的第二个调用者在 await 期间看到的 `indexCache` 依然是 null，
 * 它**不会复用第一个的 Promise**，而是再发一次请求。
 *
 * 实测（在 chromium 里挂 fetch 计数）：
 *
 * | 资源 | 单次进入页面的请求数 | 应该 |
 * | --- | --- | --- |
 * | `questions-index.json` | 2 | 1 |
 * | `answers/manifest.json` | 2 | 1 |
 * | 每个答案分片 | 2 | 1 |
 *
 * 索引 0.61 MB + 全部分片 6.29 MB，**整份下载两遍** —— 这就是「加载很久」。
 *
 * 实际有**三条独立路径**会同时打到同一批资源：
 * 1. `main.js` 的 `prewarmCache()`（首屏空闲预热）
 * 2. `router.afterEach`（导航时确保题库就绪）
 * 3. 页面自己的 `onMounted`（`loadIndex()` + `hydrateCategory()`）
 *
 * 三者都在同一个 tick 附近触发，缓存又都是空的 → 三重下载。
 *
 * ## 修法
 *
 * 记住**在途 Promise**（`indexInflight` / `manifestInflight` / `shardInflight`
 * / `allInflight`），第二个调用者直接复用第一个的 Promise，`finally` 里清空。
 *
 * ## 这组测试的意义
 *
 * 它锁的是**行为**（fetch 被调了几次），而不是「代码里有没有 `inflight` 这个词」。
 * 早先那种 `expect(src).toContain('inflight')` 的写法，只要变量名还在就能过，
 * 缓存逻辑再怎么退化都发现不了。
 *
 * 每个用例都 `clearCache()` + 重建 fetch 桩，避免用例之间互相污染。
 */

/** 造一个可控的 fetch 桩：每个 URL 计数，返回合法的最小响应体 */
function makeFetch() {
  const calls = new Map()

  const impl = vi.fn(async (url) => {
    const key = String(url)
    calls.set(key, (calls.get(key) || 0) + 1)

    let body
    if (key.includes('questions-index.json')) {
      body = [{ i: 1, t: 'choice', c: 'Linux', d: '简单', f: '高', q: '题干' }]
    } else if (key.includes('manifest.json')) {
      body = { shards: ['linux'] }
    } else if (key.includes('/answers/')) {
      // 分片是**数组**：[{ i, a, e, o, g }]（见 fetchAnswerShard 的映射）
      body = [{ i: 1, a: ['A'], e: '解析', o: ['A', 'B'] }]
    } else {
      body = {}
    }

    return {
      ok: true,
      status: 200,
      json: async () => body,
    }
  })

  return { impl, calls, callsFor: (part) => [...calls].filter(([u]) => u.includes(part)) }
}

let fetchStub

beforeEach(() => {
  vi.resetModules()
  fetchStub = makeFetch()
  globalThis.fetch = fetchStub.impl
})

/** 拿一份干净的 dataService（模块级缓存靠 resetModules 清掉） */
async function freshService() {
  const mod = await import('@/api/dataService')
  mod.clearCache()
  return mod
}

describe('并发请求必须复用同一个在途 Promise', () => {
  it('并发 fetchIndex() 只发一次请求', async () => {
    const svc = await freshService()

    const [a, b, c] = await Promise.all([
      svc.fetchIndex(),
      svc.fetchIndex(),
      svc.fetchIndex(),
    ])

    const calls = fetchStub.callsFor('questions-index.json')
    expect(
      calls.reduce((n, [, v]) => n + v, 0),
      '索引只该下载一次 —— 并发调用必须共享在途 Promise',
    ).toBe(1)
    // 三个调用者必须拿到同一份数据（不能有谁拿到 undefined）
    expect(a).toEqual(b)
    expect(b).toEqual(c)
    expect(a.length).toBe(1)
  })

  it('并发 fetchAnswersManifest() 只发一次请求', async () => {
    const svc = await freshService()

    const [a, b] = await Promise.all([
      svc.fetchAnswersManifest(),
      svc.fetchAnswersManifest(),
    ])

    const calls = fetchStub.callsFor('manifest.json')
    expect(calls.reduce((n, [, v]) => n + v, 0), 'manifest 只该下载一次').toBe(1)
    expect(a).toEqual(b)
  })

  it('并发 fetchAnswerShard() 同一分片只发一次请求', async () => {
    const svc = await freshService()

    const [a, b, c] = await Promise.all([
      svc.fetchAnswerShard('linux'),
      svc.fetchAnswerShard('linux'),
      svc.fetchAnswerShard('linux'),
    ])

    const calls = fetchStub.callsFor('/answers/linux')
    expect(
      calls.reduce((n, [, v]) => n + v, 0),
      '同一分片只该下载一次',
    ).toBe(1)
    expect(a).toEqual(b)
    expect(b).toEqual(c)
  })

  it('并发的不同分片各自只下一次（去重不能误伤）', async () => {
    const svc = await freshService()

    await Promise.all([
      svc.fetchAnswerShard('linux'),
      svc.fetchAnswerShard('mysql'),
      svc.fetchAnswerShard('k8s'),
    ])

    for (const slug of ['linux', 'mysql', 'k8s']) {
      const total = fetchStub
        .callsFor(`/answers/${slug}`)
        .reduce((n, [, v]) => n + v, 0)
      expect(total, `${slug} 分片应该请求一次`).toBe(1)
    }
  })

  it('串行第二次调用命中缓存，不再请求', async () => {
    const svc = await freshService()

    await svc.fetchIndex()
    await svc.fetchIndex()

    const total = fetchStub
      .callsFor('questions-index.json')
      .reduce((n, [, v]) => n + v, 0)
    expect(total, '串行第二次应该走缓存').toBe(1)
  })

  /**
   * 失败的 Promise 不能留在 inflight 里，否则后续调用会一直拿到同一个
   * 已 reject 的 Promise —— 表现为「一次网络抖动之后，这个分片再也加载不出来」。
   */
  it('请求失败后允许重试（失败的在途 Promise 必须被清掉）', async () => {
    const svc = await freshService()

    let fail = true
    globalThis.fetch = vi.fn(async (url) => {
      if (fail) {
        fail = false
        throw new Error('network down')
      }
      return {
        ok: true,
        status: 200,
        json: async () => [{ i: 1, t: 'choice', c: 'Linux', d: '简单', f: '高', q: '题' }],
      }
    })

    await expect(svc.fetchIndex()).rejects.toBeTruthy()
    // 第二次必须重新发请求（不是复用那个已 reject 的 Promise）
    const rows = await svc.fetchIndex()
    expect(rows.length).toBe(1)
  })
})
