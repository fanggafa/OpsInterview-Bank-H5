import { describe, expect, it, vi, beforeEach } from 'vitest'

/**
 * 懒加载 chunk 取不到时，路由必须**自己兜住**（2026-12 回归）。
 *
 * ## 用户反馈
 *
 * 「更新了 1.4.5，移动端还是点击题库页面加载很久，
 *   但是一刷新当前页面就出来了，还是有问题」。
 *
 * ## 「刷新就好」是关键线索
 *
 * 数据没问题、网络也没问题 —— 卡的是**切换那一下**。
 *
 * 每个视图都是 `() => import('@/views/xxx.vue')`，构建后是带 hash 的
 * 独立 chunk（`BankView-DyBrN88f.js`）。发版后旧 hash 的文件被新部署
 * 删掉，正在运行的旧页面再去 import 就 404。
 *
 * 线上 v1.4.5 实测（把 BankView chunk 拦成 404）：
 * 点「题库」→ URL 停在 `#/` 不动、**没有骨架屏、没有任何报错**，
 * 25 秒后依然如此。用户看到的就是「点了没反应 / 一直在加载」。
 * 刷新会重新取 index.html 拿到新 chunk 名，于是「一刷新就出来了」。
 *
 * ## 电话簿式的假测试还不够
 *
 * 早先试过 `vi.mock` 让视图模块抛错再驱动 `router.push()`，
 * 但 vitest 会把 mock 工厂的异常替换成它自己的错误文本
 * （`No "__vccOpts" export is defined`），真实 chunk 错误根本到不了
 * `onError` —— 那种测法看起来在测行为，实际测的是 vitest 的包装层。
 *
 * 所以这里直接测真正做决策的纯函数，并把**关键判定**交给它：
 * 认不认得 chunk 错误、跳转地址对不对、会不会死循环。
 */

vi.mock('@/stores/bankStore', () => ({
  useBankStore: () => ({ load: () => Promise.resolve([]), loadIndex: () => Promise.resolve([]) }),
}))

let mod

beforeEach(async () => {
  vi.resetModules()
  mod = await import('@/router/index.js')
})

/** 造一个内存版 sessionStorage */
function makeStore(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    _map: map,
  }
}

const CHUNK_MSG = 'Failed to fetch dynamically imported module: https://x/assets/BankView-DyBrN88f.js'

describe('认得出「chunk 取不到」这类错误', () => {
  it('认得各浏览器/打包器的 chunk 失败文案', () => {
    const { isChunkLoadError } = mod
    expect(isChunkLoadError(new TypeError(CHUNK_MSG))).toBe(true)
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true)
  })

  it('业务报错不会被误判（否则会把正常错误也变成刷新）', () => {
    const { isChunkLoadError } = mod
    expect(isChunkLoadError(new Error('题库数据加载失败'))).toBe(false)
    expect(isChunkLoadError(new Error('Network Error'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })
})

describe('chunk 失败时自己兜住，不能静默卡死', () => {
  it('第一次失败就给出跳转地址（带上用户想去的路由）', () => {
    const { handleChunkLoadError } = mod
    const storage = makeStore()

    const url = handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
      useHash: true,
      baseUrl: '/OpsInterview-Bank-H5/',
      now: 1_000_000,
      storage,
    })

    expect(url, '必须给出跳转地址，否则用户看到的就是「点了没反应」').toBe(
      '/OpsInterview-Bank-H5/#/bank',
    )
  })

  it('history 模式拼出来的地址不带 #', () => {
    const { buildChunkReloadUrl } = mod
    expect(buildChunkReloadUrl({ fullPath: '/bank' }, { useHash: false, baseUrl: '/app/' })).toBe(
      '/app/bank',
    )
    expect(buildChunkReloadUrl({ fullPath: '/bank' }, { useHash: true, baseUrl: '/app/' })).toBe(
      '/app/#/bank',
    )
  })

  it('60 秒内只跳一次（否则断网时会无限刷新，比卡住更糟）', () => {
    const { handleChunkLoadError } = mod
    const storage = makeStore()
    const opts = { useHash: true, baseUrl: '/app/', storage }

    const first = handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
      ...opts,
      now: 1_000_000,
    })
    expect(first).toBe('/app/#/bank')

    const second = handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
      ...opts,
      now: 1_030_000, // 30 秒后
    })
    expect(second, '60 秒窗口内不该再跳').toBe(null)

    const third = handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
      ...opts,
      now: 1_061_000, // 61 秒后
    })
    expect(third, '过了 60 秒应该允许再试一次').toBe('/app/#/bank')
  })

  it('普通业务错误不跳转', () => {
    const { handleChunkLoadError } = mod
    const storage = makeStore()
    const url = handleChunkLoadError(new Error('题库数据加载失败'), { fullPath: '/bank' }, {
      useHash: true,
      baseUrl: '/app/',
      now: 1_000_000,
      storage,
    })
    expect(url, '只有 chunk 取不到才跳，业务错误该走正常报错').toBe(null)
  })

  it('sessionStorage 不可用（隐私模式）也能跳，不抛异常', () => {
    const { handleChunkLoadError } = mod
    const broken = {
      getItem() {
        throw new Error('denied')
      },
      setItem() {
        throw new Error('denied')
      },
    }

    expect(() =>
      handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
        useHash: true,
        baseUrl: '/app/',
        now: 1_000_000,
        storage: broken,
      }),
    ).not.toThrow()

    expect(
      handleChunkLoadError(new TypeError(CHUNK_MSG), { fullPath: '/bank' }, {
        useHash: true,
        baseUrl: '/app/',
        now: 1_000_000,
        storage: broken,
      }),
    ).toBe('/app/#/bank')
  })
})
