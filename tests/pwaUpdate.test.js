import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { mount } from '@vue/test-utils'
import UpdateBanner from '@/components/UpdateBanner.vue'

/**
 * 应用更新（探测 + SW + 加载层三合一）。
 *
 * 测试环境没有 `virtual:pwa-register`（构建期才生成的虚拟模块），
 * 也通常没有 navigator.serviceWorker —— 所以重点验证：
 * 1. 在没有 SW 支持时**不报错、不显示提示**（应用照常可用）
 * 2. 提醒的状态联动正确（canApplyNow / preparing / dismissed）
 * 3. 「稍后」只影响本次会话
 * 4. 失败要**说真话**，不能伪装成「已是最新」
 */

const read = (p) => readFileSync(p, 'utf8')

beforeEach(() => {
  vi.resetModules()
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useAppUpdate · 无 Service Worker 环境', () => {
  it('register 不抛错（浏览器不支持 SW 时静默跳过）', async () => {
    const { useAppUpdate } = await import('@/composables/useAppUpdate')
    const pwa = useAppUpdate()
    await expect(pwa.register()).resolves.toBeUndefined()
  })

  it('初始状态：不需要刷新、未离线就绪、未忽略', async () => {
    const { useAppUpdate } = await import('@/composables/useAppUpdate')
    const pwa = useAppUpdate()
    expect(pwa.needRefresh.value).toBe(false)
    expect(pwa.offlineReady.value).toBe(false)
    expect(pwa.dismissed.value).toBe(false)
    // 没就绪、也没在准备 → 横幅不显示、也不该让人以为能更新
    expect(pwa.canApplyNow()).toBe(false)
    expect(pwa.bannerVisible()).toBe(false)
  })

  it('applyUpdate 在没有更新器时如实返回不支持，不假重载', async () => {
    const reload = vi.fn()
    const original = globalThis.location
    // 用 stub 避免 jsdom 的 location.reload 报「未实现」
    vi.stubGlobal('location', { ...original, reload })

    const { useAppUpdate } = await import('@/composables/useAppUpdate')
    const pwa = useAppUpdate()
    /**
     * 2026-12 语义变更：**没就绪时不再重载**。
     *
     * 早先这里断言「兜底一定会 reload」—— 那正是用户抱怨的行为：
     * 点一下，页面闪一下/转一圈，版本纹丝不动。
     * 现在没有 SW 环境就直接如实返回 `'unsupported'`，
     * 由界面告诉用户「当前环境不支持自动更新」。
     */
    const r = await pwa.applyUpdate()
    expect(r).toBe('unsupported')
    expect(reload).not.toHaveBeenCalled()

    vi.unstubAllGlobals()
  })
})

/**
 * 2026-12：**弹窗（`PwaUpdateDialog`）已删除，改由首页横幅承担提醒**。
 *
 * 用户的原话：「用户不可能一直去设置页面看更新，所以应该在首页加个横幅」。
 *
 * 删除弹窗的理由是它本来就是临时方案：只在 workbox 恰好报告 `waiting`
 * 时冒出来，弹不弹得出来取决于本次会话有没有跑完一轮后台检查 ——
 * 恰恰是「设置页手动点更新失败」的那些场景里，它往往不出现。
 *
 * 横幅的核心约束（用户原话）：「如果没准备好，就应该一直显示
 * 下载准备中……直到准备好了，才显示能更新的反馈词」。
 * 所以下面最重要的两条是：
 *   - `preparing` 为真时必须显示「准备中」且**点击不重载**
 *   - 只有 `canApplyNow()` 为真才显示「立即更新」
 */
describe('UpdateBanner · 首页横幅联动', () => {
  it('默认不显示（既没就绪也没在准备）', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = false
    pwa.swWaiting.value = false
    pwa.preparing.value = false
    pwa.dismissed.value = false

    const wrapper = mount(UpdateBanner)
    expect(wrapper.find('.upbanner').exists()).toBe(false)
  })

  it('后台准备中：显示「准备中」，且不提供可点的更新', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = false
    pwa.swWaiting.value = false
    pwa.preparing.value = true
    pwa.dismissed.value = false

    const wrapper = mount(UpdateBanner)
    expect(wrapper.find('.upbanner').exists()).toBe(true)
    expect(wrapper.text()).toContain('正在下载新版本')
    expect(wrapper.text()).toContain('准备中')
    // 未就绪时绝不能出现「立即更新」—— 那等于骗用户去点一个换不上去的按钮
    expect(wrapper.text()).not.toContain('立即更新')
  })

  it('已就绪：显示「立即更新」', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = true
    pwa.swWaiting.value = true
    pwa.preparing.value = false
    pwa.dismissed.value = false

    const wrapper = mount(UpdateBanner)
    expect(wrapper.find('.upbanner').exists()).toBe(true)
    expect(wrapper.text()).toContain('新版本已就绪')
    expect(wrapper.text()).toContain('立即更新')
  })

  it('点「稍后」后隐藏，且不改变就绪状态（本次会话不再提示）', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = true
    pwa.swWaiting.value = true
    pwa.preparing.value = false
    pwa.dismissed.value = false

    const wrapper = mount(UpdateBanner)
    await wrapper.find('.upbanner__close').trigger('click')
    await wrapper.vm.$nextTick()

    expect(pwa.dismissed.value).toBe(true)
    expect(wrapper.find('.upbanner').exists()).toBe(false)
    // 「稍后」只是收起提醒，更新本身仍可用（用户还能去设置页点）
    expect(pwa.canApplyNow()).toBe(true)
  })

  it('就绪时点按钮走 applyUpdate（与设置页同一条路径）', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = true
    pwa.swWaiting.value = true
    pwa.preparing.value = false
    pwa.dismissed.value = false

    const spy = vi.spyOn(pwa, 'applyUpdate').mockImplementation(async () => 'applied')
    const wrapper = mount(UpdateBanner)
    await wrapper.findAll('button').find((b) => b.text().includes('立即更新')).trigger('click')

    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('准备中点按钮只推后台准备，绝不重载（用户核心诉求）', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = false
    pwa.swWaiting.value = false
    pwa.preparing.value = true
    pwa.dismissed.value = false

    const applySpy = vi.spyOn(pwa, 'applyUpdate').mockImplementation(async () => 'applied')
    const prepSpy = vi
      .spyOn(pwa, 'prepareUpdate')
      .mockImplementation(async () => 'preparing')

    const wrapper = mount(UpdateBanner)
    await wrapper.findAll('button').find((b) => b.text().includes('准备中')).trigger('click')

    expect(prepSpy).toHaveBeenCalled()
    expect(applySpy).not.toHaveBeenCalled()
    applySpy.mockRestore()
    prepSpy.mockRestore()
  })

  it('不用 window.confirm，而是页内横幅（项目约定）', async () => {
    const src = read('src/components/UpdateBanner.vue')
    expect(src).not.toContain('window.confirm')
    // 横幅不是遮罩弹窗：不能铺满全屏挡住内容
    expect(src).not.toMatch(/position:\s*fixed/)
    expect(src).toContain('role="status"')
  })
})

/**
 * 弹窗已删除 —— 这条测试防止它被「顺手」加回来。
 *
 * 弹窗退场的真正理由不是审美，而是**它和横幅说同一件事**：
 * 用户的原话是「这个手动成功后，弹窗那个临时方案是要撤掉的」。
 * 两个入口并存会让「稍后」的语义分叉（关一个还有另一个）。
 */
describe('更新提醒只保留一个入口', () => {
  it('PwaUpdateDialog 已不存在', () => {
    expect(() => read('src/components/PwaUpdateDialog.vue')).toThrow()
  })

  it('App.vue 不再挂载任何弹窗', () => {
    const app = read('src/App.vue')
    expect(app).not.toContain('PwaUpdateDialog')
    // 也不该有别的 mask / dialog 形式提醒
    expect(app).not.toContain('.pwa-mask')
  })

  it('首页确实挂上了横幅（提醒必须出现在首屏）', () => {
    const home = read('src/views/HomeView.vue')
    expect(home).toContain('UpdateBanner')
    expect(home).toContain('<UpdateBanner')
  })
})

describe('更新卡顿治理（回归）', () => {
  /**
   * 2026-11 用户反馈：「每次更新完，立马使用会非常卡顿，页面切换、按钮点击都会卡顿
   * 甚至无反应，过一阵子才正常」。
   *
   * 根因：SW 安装时一次性预缓存 81 个文件 / 4.37 MB（含全部答案分片），
   * 同时首屏还要解析 460 KB 索引，主线程与磁盘争用。
   *
   * 治理：分片移出 precache → 运行时缓存；由 prewarmCache 在空闲时分批喂；
   * 点更新时显示加载层作为缓冲。
   */

  it('答案分片不进 precache（否则每次发版首次使用都会卡）', () => {
    const cfg = read('vite.config.js')
    // globPatterns 不能含 json
    const m = cfg.match(/globPatterns:\s*\[([^\]]+)\]/)
    expect(m).toBeTruthy()
    expect(m[1]).not.toContain('json')
  })

  it('分片走运行时缓存，且索引仍留在 precache（离线首屏必需）', () => {
    const cfg = read('vite.config.js')
    expect(cfg).toMatch(/runtimeCaching/)
    expect(cfg).toMatch(/data\\\/answers/)
    // 索引单独放回预缓存
    expect(cfg).toMatch(/additionalManifestEntries/)
    expect(cfg).toMatch(/questions-index\.json/)
  })

  it('预热要给分片补 .json 后缀（否则不匹配缓存规则）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('data/answers/${slug}')
    expect(i).toBeGreaterThan(-1)
    // 必须是 ${slug}.json，不能是裸 ${slug}
    expect(src).toMatch(/data\/answers\/\$\{slug\}\.json/)
  })

  it('预热只在页面已被 SW 接管时执行（clientsClaim:false 下首次为 null）', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/navigator\.serviceWorker\.controller/)
  })

  /**
   * 2026-12 用户反馈：「题库页面一直在加载中，加载特别久才显示」。
   *
   * ## 根因
   *
   * 预缓存涨到 **425 条**，其中 **379 条是配图组件的异步 chunk**
   * （`defineAsyncComponent`，每张 SVG 一个，单条约 3 KB）。
   *
   * 线上实测（GitHub Pages）：
   * - 安装速率约 12 条/秒 → 425 条要 **约 150 秒** 才装完；
   * - 这 150 秒里 `controller` 恒为 null（`clientsClaim:false`），没有 SW 缓存可用，
   *   且上百个预缓存请求在抢 6 个并发连接；
   * - 用户此刻点「题库」，索引与路由 chunk 全排在 379 个小请求后面
   *   → 骨架屏卡住、列表迟迟不出。
   *
   * 对照实测：安装高峰点「题库」约 **8 秒**；安装完成后同样操作 **341 ms**。
   *
   * ## 治理
   *
   * 配图落到 `assets/fig/`，用 `globIgnores` 排除出预缓存，
   * 改走 `runtimeCaching` 的 CacheFirst（用到才下）。
   * 预缓存 425 → 46 条，安装从约 150 秒压到数秒。
   *
   * ## 为什么这些断言不是「字符串断言」的坏味道
   *
   * 这里断言的正是**构建配置的意图**：只要有人把 `assets/fig` 挪回预缓存，
   * 或删掉 `globIgnores`，就必须让测试红。真正的行为验证在构建产物上
   * （见下方 `dist` 用例）—— 配置只是手段，产物里没有 fig 条目才算数。
   */
  describe('配图分块不得回到预缓存（2026-12 题库页卡加载）', () => {
    it('workbox 用 globIgnores 排除 assets/fig', () => {
      const cfg = read('vite.config.js')
      const m = cfg.match(/globIgnores:\s*\[([^\]]+)\]/)
      expect(m, 'vite.config.js 里必须有 globIgnores').toBeTruthy()
      expect(m[1]).toMatch(/assets\/fig/)
    })

    it('配图走运行时缓存，且用带 hash 文件名才安全的 CacheFirst', () => {
      const cfg = read('vite.config.js')
      const i = cfg.indexOf('figures-chunks')
      expect(i, '必须有 figures-chunks 运行时缓存规则').toBeGreaterThan(-1)
      // 规则要匹配带 hash 的 fig chunk
      const block = cfg.slice(Math.max(0, i - 1200), i)
      expect(block).toMatch(/urlPattern:.*assets\\\/fig/)
      expect(block).toMatch(/handler:\s*'CacheFirst'/)
    })

    it('构建产物里 fig 分块必须落在 assets/fig 下（配置生效的实证）', () => {
      // 没构建过就跳过：CI 上 build 在 test 之后跑，本地可能没有 dist
      const dir = resolve(__dirname, '../dist/assets/fig')
      if (!existsSync(dir)) return
      const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
      expect(files.length, 'dist/assets/fig 里应有配图分块').toBeGreaterThan(0)
    })

    it('构建产物的 sw.js 预缓存清单里不得出现 assets/fig/', () => {
      const swPath = resolve(__dirname, '../dist/sw.js')
      if (!existsSync(swPath)) return
      const sw = readFileSync(swPath, 'utf8')
      expect(sw, '预缓存又把配图塞回去了 —— 这会让安装重新变慢').not.toContain('assets/fig/')
      // 预缓存条目数要留在合理量级（修复前 425 条）
      const precache = sw.match(/precacheAndRoute\(\[([\s\S]*?)\]\)/)
      if (precache) {
        const n = (precache[1].match(/\{url:/g) || []).length
        expect(n, `预缓存条目 ${n} 条，应远小于 379`).toBeLessThan(120)
      }
    })
  })

  /**
   * 加载层只能在**真的要接管**时亮起（2026-12 搬家）。
   *
   * 早先 `applyUpdate()` 一进来就 `updating.value = true`，
   * 于是「没就绪时点一下」也会盖出全屏加载层、最后大概率原地不动。
   * 现在它随接管逻辑一起搬进 `applyReadyUpdate()` ——
   * 只有确认有 waiting worker 才有资格亮这层。
   */
  it('接管时先亮加载层再重载，并把标记写进 sessionStorage', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function applyReadyUpdate(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    expect(body).toMatch(/updating\.value\s*=\s*true/)
    expect(body).toMatch(/sessionStorage\.setItem/)

    // 未就绪分支不许亮加载层
    const j = src.indexOf('async function applyUpdate(')
    const notReady = src.slice(j, src.indexOf('async function applyReadyUpdate('))
    expect(notReady, '没就绪不该亮全屏加载层').not.toMatch(/updating\.value\s*=\s*true/)
  })

  it('加载层有最短展示时长，避免一闪而过像故障', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/MIN_SHOW_MS\s*=\s*\d{3,}/)
    expect(src).toMatch(/MAX_SHOW_MS\s*=\s*\d{4,}/)
  })

  it('加载层是纯 CSS 动画，尊重 reduced-motion', () => {
    const src = read('src/components/UpdateOverlay.vue')
    expect(src).toMatch(/prefers-reduced-motion/)
    expect(src).toMatch(/role="status"/)
  })
})

describe('更新检查 · 不许骗人（2026-12 回归）', () => {
  /**
   * 用户在手机上反馈的四个症状，根因都在「两套独立的更新状态机」：
   *
   * ① 一直卡在「正在检查…」—— 探针 fetch 没有超时
   * ② 断网也显示「已是最新」—— `catch { return 'latest' }`
   * ③ 点「更新」没反应 —— 设置页在 SW 未就绪时走裸 reload，没有加载层
   * ④ 用 `sleep(800)` 猜 SW 装好没 —— 猜错就误报
   *
   * 现在探测与 SW 合并进 `useAppUpdate`，共用一套阶段状态。
   */

  it('探针有硬超时（AbortController），不会无限挂起', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/AbortController/)
    expect(src).toMatch(/PROBE_TIMEOUT\s*=\s*\d{4,}/)
    // 必须真的 abort，而不是 Promise.race 放弃等待（请求仍在后台挂着）
    expect(src).toMatch(/ctrl\.abort\(\)/)
    expect(src).toMatch(/signal:\s*ctrl/)
  })

  it('失败不伪装成「已是最新」', () => {
    const src = read('src/composables/useAppUpdate.js')
    // 旧实现的致命一行，不能再出现
    expect(src).not.toMatch(/catch\s*\{\s*return\s*'latest'\s*\}/)
    // 三种失败原因要能区分
    expect(src).toContain("outcome === 'timeout'")
    expect(src).toContain("outcome === 'offline'")
    // 失败必须落到 failed 阶段并带回原因
    expect(src).toMatch(/checkPhase\.value\s*=\s*'failed'/)
    expect(src).toMatch(/checkError\.value\s*=/)
  })

  it('阶段要覆盖「发现新版但还在下载」这段真空', () => {
    const src = read('src/composables/useAppUpdate.js')
    for (const phase of ['checking', 'downloading', 'ready', 'failed']) {
      expect(src, `缺少 ${phase} 阶段`).toContain(`'${phase}'`)
    }
  })

  it('用 SW 真实信号判断装好没，不用 sleep 猜', () => {
    const src = read('src/composables/useAppUpdate.js')
    // 不再有「等 800ms 看看 onNeedRefresh 有没有来」这种赌博
    expect(src).not.toMatch(/setTimeout\(r\s*,\s*800\)/)
    expect(src).not.toMatch(/setTimeout\(resolve,\s*800\)/)
    // 真实信号：updatefound / statechange / reg.waiting
    expect(src).toMatch(/updatefound/)
    expect(src).toMatch(/statechange/)
    expect(src).toMatch(/reg\.waiting/)
    // 等待上限存在（超时也要如实上报，不能装死）
    expect(src).toMatch(/SW_INSTALL_TIMEOUT\s*=\s*\d{4,}/)
  })

  it('自动轮询失败保持静默（离线是常态，不能天天弹）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('function startWatching()')
    const body = src.slice(i, src.indexOf('\n  }', i))
    // 轮询里吞掉异常，不写 checkPhase
    expect(body).toContain('catch')
    expect(body).not.toContain('checkPhase')
  })
})

describe('更新入口 · 只有一条路径（设置页与首页横幅共用）', () => {
  /**
   * **这是本轮改动的核心诉求**：
   * 「这两个实现是独立的吗，能不能做到一块，这是一个功能才对」。
   *
   * 早先弹窗走 `applyUpdate()`（亮加载层、skipWaiting、重载），
   * 设置页在 SW 未就绪时走裸 `window.location.reload()` ——
   * 用户点完只看到闪一下、版本还是旧的，没有任何反馈。
   *
   * 弹窗删除后，横幅接替它作为第二个入口，但**仍然复用同一个
   * `applyUpdate()`**：入口可以有两个，更新路径只允许有一条。
   */
  it('设置页不再自己调 window.location.reload()', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).not.toContain('window.location.reload()')
  })

  it('设置页和首页横幅都走同一个 applyUpdate', () => {
    expect(read('src/views/SettingsView.vue')).toContain('upd.applyUpdate()')
    expect(read('src/components/UpdateBanner.vue')).toContain('applyUpdate()')
  })

  it('只有一个更新 composable，旧的已删除', () => {
    expect(() => read('src/composables/usePwaUpdate.js')).toThrow()
    expect(() => read('src/composables/useVersionCheck.js')).toThrow()
    // 全仓不该再有旧引用
    for (const f of [
      'src/main.js',
      'src/App.vue',
      'src/views/SettingsView.vue',
      'src/components/UpdateBanner.vue',
      'src/components/UpdateOverlay.vue',
    ]) {
      const src = read(f)
      expect(src, `${f} 仍在引用旧 composable`).not.toContain('usePwaUpdate')
      expect(src, `${f} 仍在引用旧 composable`).not.toContain('useVersionCheck')
    }
  })

  it('设置页的检查行按阶段变化，忙时禁用', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).toContain('updateDesc')
    expect(s).toContain('updateAction')
    expect(s).toContain('busy')
    expect(s).toMatch(/:disabled="busy"/)
    // 有可见的进行中反馈（转圈），不能只靠文字
    expect(s).toContain('class="spin"')
  })

  /**
   * 2026-12 线上「手动更新没反应」的核心 bug。
   *
   * `busy` 原本是 `checking || downloading`，`disabled` 直接绑它。
   * 但 `checkPhase` 停在 `downloading` 后**没有任何路径能复位**，
   * 于是按钮永久禁用 —— 点击事件根本派发不出去。
   */
  it('busy 只认 checking，不能把 downloading 也算进去', () => {
    const s = read('src/views/SettingsView.vue')
    const i = s.indexOf('const busy = computed(')
    expect(i).toBeGreaterThan(-1)
    // 取到该表达式结束（下一个空行前），不能按第一个 ')' 切 —— 那是 computed(
    const body = s.slice(i, s.indexOf('\n\n', i))
    expect(body).toContain('checking')
    expect(body, 'downloading 被算进 busy 会让按钮永久禁用').not.toContain('downloading')
  })

  it('downloading 状态下仍显示可点的「更新」，不能是「…」', () => {
    const s = read('src/views/SettingsView.vue')
    const i = s.indexOf('const updateAction = computed(')
    expect(i).toBeGreaterThan(-1)
    const body = s.slice(i, s.indexOf('\n})', i))
    // downloading 分支不得返回省略号
    const dl = body.match(/downloading'\)\s*return\s*'([^']*)'/)
    if (dl) expect(dl[1]).not.toBe('…')
    // 且要真的给出「更新」
    expect(body).toMatch(/downloading'[^\n]*return '更新'|hasUpdate\.value \|\|[^\n]*downloading/)
  })

  /**
   * `downloading` 点下去必须**直接强制刷新**，不能又排一轮
   * `reg.update()` + 25 秒等待 —— 那份安装已经证明装不完，
   * 让用户把刚等过的再等一遍是最坏的体验。
   */
  it('downloading 点击走 forceReload，不再排第二轮安装等待', () => {
    const s = read('src/views/SettingsView.vue')
    const i = s.indexOf('function onUpdateRowClick(')
    expect(i).toBeGreaterThan(-1)
    const body = s.slice(i, s.indexOf('\n}', i))
    // 取出 downloading 那个 if 分支的内容（到它自己的收尾 } 为止）
    const m = body.match(/checkPhase\.value === 'downloading'\)\s*\{([\s\S]*?)\n {2}\}/)
    expect(m, '找不到 downloading 分支').toBeTruthy()
    expect(m[1]).toContain('forceReload')
    expect(m[1], 'downloading 分支不该再调 applyUpdate').not.toContain('applyUpdate')
  })

  it('forceReload 先亮加载层，再硬重置 + 重载', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function forceReload(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    expect(body).toContain('updating.value = true')
    expect(body).toContain('armUpdatingTimeout')
    expect(body).toContain('hardReset()')
    expect(body).toMatch(/location\.reload\(\)/)
  })

  it('forceReload 暴露在共享对象上', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/shared\s*=\s*\{[\s\S]*?forceReload/)
  })
})

describe('版本行 · 只显版本号，点击复制完整信息', () => {
  it('设置页版本行显 `v{{ APP_VERSION }}`，不再拼 sha', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).toContain('v{{ APP_VERSION }}')
    expect(s).not.toContain('VERSION_LABEL')
  })

  it('点击可复制「版本 + sha + 构建时间」', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).toContain('copyVersionInfo')
    expect(s).toContain('navigator.clipboard')
    // 复制要有可见反馈（项目禁止 alert）
    expect(s).toContain('copied')
    expect(s).not.toContain('alert(')
  })
})

describe('点更新必须真的下载（2026-12「假转圈」回归）', () => {
  /**
   * 用户反馈：**「设置页的检查更新，点击更新还是假转圈，没真下载更新」**，
   * 并明确「自己弹出来的那个好使」。
   *
   * ## 为什么弹窗好使、设置页不好使
   *
   * 两者都调 `applyUpdate()`，但触发时的状态不同：
   *
   * - **弹窗**只在 `needRefresh` 为真时出现 —— 那是 SW 明确进入 waiting，
   *   新版本**已经下载完**了，`messageSkipWaiting()` 必然生效
   * - **设置页**的 `hasUpdate` 是 `needRefresh || remoteState === 'stale'`，
   *   `stale` 只代表「服务器上的 sha 变了」，**新 SW 可能还没下载**
   *
   * 而底层 `updateServiceWorker`（vite-plugin-pwa）实现是：
   *
   * ```js
   * const updateServiceWorker = async (_reloadPage = true) => {
   *   await registerPromise
   *   if (!auto) sendSkipWaitingMessage?.()   // 仅 wb.messageSkipWaiting()
   * }
   * ```
   *
   * 没有 waiting worker 时这条消息**静默丢弃** —— 不报错、不 reject、
   * 不触发 reload。旧的 `applyUpdate` 只调它，于是加载层干转到
   * `MAX_SHOW_MS` 自己消失，页面没换版本。
   *
   * 实测（playwright 伪造 version.json 的 sha、不更换 sw.js）：
   * 修复前 `performance.now()` 单调递增到 14458ms 无重载；
   * 修复后出现跳变（页面真的 reload 了）。
   *
   * ## 2026-12 二次修正：下载搬去后台
   *
   * 上一版把「现下载」塞进 `applyUpdate()`：没有 waiting worker 就
   * `reg.update()` + 等 25 秒 + 装不上硬重置重载。结果是**每次点击都
   * 换一轮长等待**，用户的原话变成「转很久，版本还是没变」。
   *
   * 现在下载归 `prepareUpdate()`（后台、发现新版就跑），
   * `applyUpdate()` 只在真就绪时接管。所以下面这些断言从
   * 「applyUpdate 里必须有 reg.update()」改成「**prepareUpdate 负责下载，
   * applyUpdate 负责接管**」。
   */

  it('下载由 prepareUpdate 负责（reg.update + waitForInstall）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function prepareUpdate(')
    expect(i, 'prepareUpdate 必须存在').toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n\n', i))

    expect(body).toMatch(/safeUpdate\(reg\)/)
    expect(body).toMatch(/waitForInstall\(/)
    // 装好了一定要落到「可更新」
    expect(body).toMatch(/swWaiting\.value = true/)
    expect(body).toMatch(/needRefresh\.value = true/)
  })

  it('applyUpdate 未就绪时**不下载、不重载**，只推后台准备', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function applyUpdate(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))

    // 仍然必须先判断「有没有 waiting worker」
    expect(body).toMatch(/hasWaitingWorker\(\)/)
    // 未就绪分支只许调 prepareUpdate，绝不再自己排一轮下载
    expect(body).toMatch(/prepareUpdate\(\)/)
    expect(body, '未就绪时不该重载').not.toMatch(/location\.reload/)
  })

  it('hasWaitingWorker 同时看 needRefresh、swWaiting 与 reg.waiting', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('function hasWaitingWorker(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    expect(body).toContain('needRefresh.value')
    // swWaiting 是 reg.waiting 的响应式镜像：少了它，装好那一刻界面不会变
    expect(body).toContain('swWaiting.value')
    expect(body).toContain('regRef')
    expect(body).toContain('waiting')
  })

  it('接管失败也要收尾，不能把用户留在加载层', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function applyReadyUpdate(')
    expect(i, '接管逻辑必须单独成函数，供两条路复用').toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    // 拿不到更新器时仍要硬重置再重载，否则旧 SW 会把旧外壳再发一遍
    expect(body).toMatch(/hardReset\(\)/)
    expect(body).toMatch(/location\.reload\(\)/)
    // skipWaiting 抛错必须收掉加载层
    expect(body).toMatch(/finishUpdating\(\)/)
  })

  it('加载层兜底超时改为硬重置，不是裸 reload', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('function armUpdatingTimeout(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    expect(body).toMatch(/location\.reload\(\)/)
    expect(body).toMatch(/hardReset\(\)/)
  })

  /**
   * 2026-12 修正：两个超时的关系**反过来了**。
   *
   * 早先的假设是「点更新时用户已经盯着转圈，应该等得更短」。
   * 但真实故障证明这个假设是错的 —— 8 秒装不完 8.2 MB 的 precache，
   * 超时就 `hardReset()` 打死安装，用户永远更新不了。
   *
   * 现在的语义：
   * - `SW_INSTALL_TIMEOUT`（20s）：后台/检查用，用户没在等，够用即可
   * - `APPLY_INSTALL_TIMEOUT`（25s）：用户点了「更新」且看到全屏加载层，
   *   意图明确、值得多等；**不能比检查时更短**，否则就是在用户最期待的
   *   时刻提前放弃
   */
  it('点更新的安装等待不得短于检查更新（用户已明确表达意图）', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/APPLY_INSTALL_TIMEOUT\s*=\s*\d{4,}/)
    const sw = Number(src.match(/SW_INSTALL_TIMEOUT\s*=\s*(\d+)/)[1])
    const apply = Number(src.match(/APPLY_INSTALL_TIMEOUT\s*=\s*(\d+)/)[1])
    expect(apply).toBeGreaterThanOrEqual(sw)
  })

  /**
   * 2026-12 线上事故：`APPLY_INSTALL_TIMEOUT` 原来是 8000，
   * 而线上 precache 有 425 个条目 / 约 8.2 MB，手机根本装不完。
   * 8 秒一到就走 `hardReset()`，把正在进行的安装直接打死，
   * 于是「转圈 → 回原页面 → 版本没变」。
   *
   * 这里锁住下限，防止以后又被人「优化」回几秒。
   */
  it('安装超时不能短于真实 precache 的安装耗时（≥20s）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const apply = Number(src.match(/APPLY_INSTALL_TIMEOUT\s*=\s*(\d+)/)[1])
    expect(apply, '8.2 MB 的 precache 在手机上装不完 8 秒').toBeGreaterThanOrEqual(20000)
  })

  /**
   * 加载层超时必须比安装超时**长**，否则「还在装」时加载层先消失，
   * 用户看到的就是「转圈消失、版本没变」。
   */
  it('加载层上限必须大于安装上限', () => {
    const src = read('src/composables/useAppUpdate.js')
    const max = Number(src.match(/MAX_SHOW_MS\s*=\s*(\d+)/)[1])
    const apply = Number(src.match(/APPLY_INSTALL_TIMEOUT\s*=\s*(\d+)/)[1])
    expect(max).toBeGreaterThan(apply)
  })

  /**
   * 硬重置必须是「注销 + 清缓存」两件事都做。
   * 只清缓存的话 SW 还在拦截导航，reload 仍会拿到旧外壳。
   */
  it('hardReset 注销注册且清空缓存（缺一不可）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function hardReset(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    expect(body).toContain('unregister')
    expect(body).toContain('caches.delete')
  })

  it('waitForInstall 的超时可传入（两处场景差异不能被写死）', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('function waitForInstall(')
    expect(i).toBeGreaterThan(-1)
    const sig = src.slice(i, src.indexOf(')', i) + 1)
    expect(sig).toContain('timeout')
    expect(src).toMatch(/waitForInstall\(reg,\s*\{\s*timeout:/)
  })

  /**
   * 顺序陷阱：`needRefresh` 是「已有 waiting worker」的最强信号，
   * 必须**先读再清**。先清零的话，弹窗那条最可靠的路会被误判成
   * 「还没下载」，平白多等一轮下载（在 SW 尚未注册时还会退化成兜底刷新）。
   *
   * 2026-12：清理动作随「接管」一起搬到了 `applyReadyUpdate()`，
   * 所以这条约束跨两个函数 —— `applyUpdate()` 必须先读，
   * `applyReadyUpdate()` 才清，且前者在后者之前被调用。
   */
  it('先读 hadWaiting 再清 needRefresh', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function applyUpdate(')
    const body = src.slice(i, src.indexOf('\n  }\n', i))
    const readAt = body.indexOf('const hadWaiting = hasWaitingWorker()')
    expect(readAt, 'applyUpdate 必须先读 hadWaiting').toBeGreaterThan(-1)

    // 清理只能发生在「接管」函数里，且该函数定义在 applyUpdate 之后
    const clearFnAt = src.indexOf('async function applyReadyUpdate(')
    expect(clearFnAt, '接管逻辑必须独立成函数').toBeGreaterThan(-1)
    expect(clearFnAt).toBeGreaterThan(i)
    const clearBody = src.slice(clearFnAt, src.indexOf('\n  }\n', clearFnAt))
    expect(clearBody).toContain('needRefresh.value = false')

    // 未就绪分支绝不能提前清掉这个信号
    const notReady = body.slice(readAt, body.indexOf('return applyReadyUpdate()', readAt))
    expect(notReady, '未就绪分支不该清 needRefresh').not.toContain('needRefresh.value = false')
  })
})

/**
 * 2026-12 线上真实故障：**「设置的检查更新，手动更新还是不行」**。
 *
 * 用户描述：点「更新」后出现全屏「正在更新」加载层，转一段时间，
 * 回到原页面，**版本号没变**（仍显示 v1.45.0，而线上已是 v1.46.0）。
 *
 * ## 根因：裸 reload 被旧 SW 拦截
 *
 * 页面被旧 SW 控制时，导航请求走 SW 的 `NavigationRoute` →
 * `createHandlerBoundToURL('index.html')` → 从 **precache** 返回
 * 那份旧的 `index.html`，于是页面又加载回旧的 `index-xxxx.js`。
 * 重载多少次都一样。
 *
 * 用 playwright 在「子路径 + hash 路由」下模拟线上 Pages，以
 * bundle 文件名作为版本判据，实测：
 *
 * | 做法 | 结果 |
 * |---|---|
 * | `location.reload()` | 仍是旧 bundle `index-Bsu3Cglq.js` ❌ |
 * | 注销 SW + 清 cache + reload | 新 bundle `index-CCYqgFJv.js` ✅ |
 *
 * 所以「新 SW 装不上」时的兜底必须**先解除旧 SW 的拦截**。
 */
describe('更新兜底必须硬重置（2026-12 线上「更新无效」回归）', () => {
  it('hardReset 同时注销 SW 与清空所有 cache', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function hardReset(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }\n', i))

    // 必须注销注册：只清 cache 不够，SW 仍在拦截导航
    expect(body).toContain('getRegistrations()')
    expect(body).toContain('unregister()')
    // 必须清 cache：否则 precache 里的旧 index.html 仍会被读回
    expect(body).toContain('caches.keys()')
    expect(body).toContain('caches.delete(')
  })

  it('hardReset 对缺失的 SW / caches API 要静默降级，不能抛', async () => {
    const { useAppUpdate } = await import('@/composables/useAppUpdate')
    const pwa = useAppUpdate()
    // jsdom 默认没有 navigator.serviceWorker，也没有 caches
    await expect(pwa.hardReset()).resolves.toBe(false)
  })

  it('applyUpdate 在没有更新器时也走硬重置', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('if (!updateSW) {')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('}', i))
    expect(body).toMatch(/hardReset\(\)/)
  })
})

/**
 * 2026-12 线上第三次「手动更新还是不行」的真实根因。
 *
 * 实测线上（v1.48.0 / b518f1e，真实浏览器 + 全新 profile）：
 *
 * | 观测 | 值 |
 * |---|---|
 * | `sw.js` 声明的 precache | 425 条 |
 * | 实际装进缓存的 | 75~136 条（中途卡死） |
 * | `reg.installing.state` | 一直 `'installing'`，60 秒不动 |
 * | `reg.update()` | **连测 3 次全部超时，永不 resolve** |
 * | 手动 unregister + register | **2 秒就 ACTIVE** |
 *
 * 而 `checkViaSW()` 里是裸 `await reg.update()` —— 没有超时。
 * 一挂住，`checkPhase` 永远停在 `'checking'`，`busy` 恒为 true，
 * 按钮永久 `disabled`：用户点的每一脚都掉进黑洞，重进页面也一样。
 *
 * 注意这**不是**缓存问题（CDN 已确认回源、`X-Cache: MISS`、版本号正确），
 * 也**不是**前两轮修的 `busy`/`downloading` 死锁 —— 那条路的终点是
 * `'failed'`、按钮仍可点，跟「完全没反应」不是同一个症状。
 */
describe('SW 安装卡死必须可恢复（2026-12 第三次「没反应」回归）', () => {
  it('reg.update() 必须带超时保护，不能裸 await', () => {
    const src = read('src/composables/useAppUpdate.js')
    // 存在带超时的包装
    expect(src).toMatch(/function safeUpdate\(/)
    expect(src).toMatch(/UPDATE_CALL_TIMEOUT\s*=\s*\d{3,}/)

    // 两处调用点都必须走 safeUpdate —— 裸 await 会把调用方一起拖死
    // 注意用「行首 await」来匹配真实代码：注释里也会出现 `await reg.update()` 字样
    const BARE_AWAIT = /^\s*await\s+reg\.update\(\)/m
    const check = src.slice(src.indexOf('async function checkViaSW('))
    const checkBody = check.slice(0, check.indexOf('async function hasWaitingWorker'))
    expect(checkBody).not.toMatch(BARE_AWAIT)
    expect(checkBody).toMatch(/safeUpdate\(reg\)/)

    const apply = src.slice(src.indexOf('async function applyUpdate('))
    expect(apply).not.toMatch(BARE_AWAIT)
    /**
     * 2026-12：`applyUpdate()` 自己已不再下载（下载搬去 `prepareUpdate()`），
     * 所以 `safeUpdate` 从它里面挪到了 `prepareUpdate()`。
     * 约束不变 —— **任何调用点都不许裸 await `reg.update()`**，
     * 只是现在要检查的第二个调用点是 prepareUpdate。
     */
    const prep = src.slice(src.indexOf('async function prepareUpdate('))
    expect(prep).not.toMatch(BARE_AWAIT)
    expect(prep).toMatch(/safeUpdate\(reg\)/)
  })

  it('update() 超时要返回 stuck，而不是当成普通失败', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('async function checkViaSW(')
    const body = src.slice(i, src.indexOf('async function hasWaitingWorker'))
    // 超时必须单独上报，让上层能触发硬重置
    expect(body).toMatch(/safeUpdate\(reg\)/)
    expect(body).toMatch(/checkPhase\.value\s*=\s*'stuck'/)
  })

  it('stuck 是终态，不能被「正在下载」的措辞盖掉', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf("if (probed.outcome === 'stale') {")
    const body = src.slice(i, src.indexOf('// ③', i))
    // 必须先把 stuck 分流出去，再落到 failed
    expect(body).toMatch(/r\.phase\s*===\s*'stuck'/)
    expect(body.indexOf("r.phase === 'stuck'")).toBeLessThan(
      body.indexOf('新版本正在下载，稍后再试'),
    )
  })

  it('设置页的 stuck 状态必须可点，且点击走强制刷新', () => {
    const vue = read('src/views/SettingsView.vue')
    // 描述文案要出现
    expect(vue).toMatch(/case 'stuck':/)
    // 动作文字要能渲染出按钮（模板 v-if 名单不能漏）
    expect(vue).toMatch(/updateAction === '刷新'/)
    // 点击必须走 forceReload，而不是再排一次等待
    // 用带前缀的完整串定位，避免命中 updateAction 里那处同名单
    const i = vue.indexOf("if (upd.checkPhase.value === 'stuck') {\n    upd.forceReload()")
    expect(i).toBeGreaterThan(-1)
    const body = vue.slice(i, vue.indexOf('}', i))
    expect(body).toMatch(/forceReload\(\)/)
    expect(body).not.toMatch(/applyUpdate\(\)/)
  })

  it('busy 只认 checking：stuck 必须让用户点得动', () => {
    const vue = read('src/views/SettingsView.vue')
    const i = vue.indexOf('const busy =')
    expect(i).toBeGreaterThan(-1)
    const body = vue.slice(i, vue.indexOf('\n\n', i))
    expect(body).toContain('checking')
    // 若把 stuck 也算 busy，按钮永远禁用，故障无法自愈
    expect(body).not.toContain('stuck')
  })
})

/**
 * 2026-12 用户反馈：「手动更新只检测没啥别的反应，
 * 甚至新版本都不显示是否获取到了」。
 *
 * 根因不是没检查成功 —— 是**检查成功且已是最新时，界面没有任何变化**：
 * `checkPhase` 落回 `'idle'`，副标题又变回「自动检查已开启，也可手动检查」，
 * 和点之前一模一样。用户盯着看，界面上什么都没有发生。
 *
 * 沉默会被读成「坏了」。检查完必须要么说「有新版本」，要么说「已是最新」。
 */
describe('检查完必须有明确交代（2026-12「只检测没反应」回归）', () => {
  it('已是最新不能落回 idle，要有独立终态', () => {
    const js = read('src/composables/useAppUpdate.js')
    // checkViaSW 里两处「检查完、没新版本」的终点都必须是 uptodate
    const hits = js.match(/checkPhase\.value = 'uptodate'/g) || []
    expect(hits.length).toBeGreaterThanOrEqual(2)
  })

  it('设置页必须为 uptodate 提供文案', () => {
    const vue = read('src/views/SettingsView.vue')
    expect(vue).toMatch(/case 'uptodate':/)
    // 文案要明确说「已是最新」，否则用户仍然判断不了
    expect(vue).toContain('已是最新版本')
  })

  it('已是最新时仍可再点一次（不能变成死行）', () => {
    const vue = read('src/views/SettingsView.vue')
    expect(vue).toMatch(/updateAction === '再查'/)
    // 动作文字要有对应分支，否则右侧只有一个「›」
    expect(vue).toMatch(/checkPhase\.value === 'uptodate'\)\s*return '再查'/)
  })

  it('已是最新要顺带把比对到的 sha 显示出来', () => {
    const vue = read('src/views/SettingsView.vue')
    const i = vue.indexOf("case 'uptodate':")
    expect(i).toBeGreaterThan(-1)
    const body = vue.slice(i, vue.indexOf("case 'unsupported':", i))
    // sha 是「真的连上服务器比对过」的凭据，也方便用户贴给开发者排查
    expect(body).toContain('remoteInfo')
    expect(body).toContain('sha')
  })
})


/**
 * 2026-12 第四次「手动更新没反应」：加载完还是旧版，且什么都没说。
 *
 * 这一轮的根因不是某个分支写错 —— 是**整条链路从不校验结果**。
 * `applyUpdate()` 只负责「尽力让新 SW 接管 → reload」，至于 reload 之后
 * 拿到的到底是新外壳还是旧外壳，代码从不检查。于是所有失败方式
 * （接管没发生、导航被旧 SW 拦回旧 precache、reload 撞缓存）
 * 都收敛成同一个体验：转完一圈，版本号纹丝不动，且没有任何交代。
 *
 * 修法：把「意图」落盘（from/to sha），重载后拿实际 APP_SHA 对照。
 */
describe('更新必须能自证生效（2026-12「加载完还是旧版」回归）', () => {
  it('必须落盘更新凭据，并在任何 reload 之前写好', () => {
    const js = read('src/composables/useAppUpdate.js')
    expect(js).toContain('UPDATE_GUARD_KEY')
    // applyUpdate 与 forceReload 都是「要 reload」的入口，都得写
    const writes = js.match(/writeUpdateGuard\(/g) || []
    // 至少 3 处：1 处定义 + 2 处调用
    expect(writes.length).toBeGreaterThanOrEqual(3)
  })

  it('重载后必须校验 sha 是否真的变了', () => {
    const js = read('src/composables/useAppUpdate.js')
    expect(js).toContain('verifyUpdateLanded')
    // 判据必须是 APP_SHA 与凭据里的 from 比对
    expect(js).toMatch(/g\.from === APP_SHA/)
  })

  it('校验必须真的被应用启动流程调用', () => {
    const app = read('src/App.vue')
    expect(app).toContain('verifyUpdateLanded')
    // ⚠️ 必须排在 restoreUpdatingFlag 的提前 return 之前，
    // 否则「更新失败」这条路径永远不会被发现
    const iVerify = app.indexOf('upd.verifyUpdateLanded()')
    const iRestore = app.indexOf('upd.restoreUpdatingFlag()')
    expect(iVerify).toBeGreaterThan(-1)
    expect(iRestore).toBeGreaterThan(-1)
    expect(iVerify).toBeLessThan(iRestore)
  })

  it('失败时要用换 URL 绕过缓存，而不是再 reload 一次', () => {
    const js = read('src/composables/useAppUpdate.js')
    expect(js).toMatch(/searchParams\.set\('v'/)
    // 必须有次数上限，否则会无限导航
    expect(js).toContain('GUARD_MAX_RETRY')
  })

  it('更新失败必须有一条用户看得懂的话', () => {
    const vue = read('src/views/SettingsView.vue')
    expect(vue).toContain('上次更新未生效')
    // 且要排在 hasUpdate 之前，否则会被「v1.49.0 → v1.50.0」盖掉
    const iFail = vue.indexOf('updateFailed.value) return')
    const iHas = vue.indexOf('return hasUpdate.value')
    expect(iFail).toBeGreaterThan(-1)
    expect(iHas).toBeGreaterThan(-1)
    expect(iFail).toBeLessThan(iHas)
  })

  it('失败后点这一行要真的重试更新，而不是只做检查', () => {
    const vue = read('src/views/SettingsView.vue')
    const i = vue.indexOf('upd.updateFailed.value) {')
    expect(i).toBeGreaterThan(-1)
    const body = vue.slice(i, i + 260)
    expect(body).toContain('onApplyUpdate()')
  })
})

/**
 * 2026-12 第五次：**硬刷新拿到新版，一按普通刷新又退回旧版**。
 *
 * 用户的两张截图把这个 bug 说得非常清楚：Ctrl+F5 之后设置页显示
 * v1.4.0（对），随手 F5 又变回 v1.3.0，还挂着「正在下载新版本」——
 * 等到下载完再点一次「更新」才回到 v1.4.0。
 *
 * 根因（本地已复现）：`registerType: 'prompt'` + `skipWaiting: false` +
 * `clientsClaim: false` 下，旧 SW 一直躺在注册表里控制这个作用域。硬刷新
 * 那一屏本身是**未被控制**的（直接从网络来，所以看到的是新版），可旧 SW
 * 仍持有旧 precache，下一次普通导航就被它用 `navigateFallback` 塞回旧
 * `index.html`。缓存里明明有新版本，页面却退回旧外壳。
 *
 * 修法：这类页面（无控制器）在启动注册前先判断「预缓存外壳是不是旧的」，
 * 是就注销旧注册、让本次注册装一个当前构建的 worker。判据是入口 bundle
 * 文件名是否一致 —— 每次构建都带内容哈希，比时间戳可靠。
 */
describe('硬刷新后普通刷新不许退回旧版（2026-12 回归）', () => {
  it('必须存在自愈入口，且注册流程真的会调用它', () => {
    const js = read('src/composables/useAppUpdate.js')
    expect(js).toContain('healStaleShell')
    expect(js).toContain('isPrecachedShellStale')

    const iReg = js.indexOf('async function register()')
    expect(iReg).toBeGreaterThan(-1)
    const body = js.slice(iReg, js.indexOf('async function waitForInstall'))
    expect(body).toContain('healStaleShell()')
    // 顺序：自愈必须发生在真正注册之前，否则旧注册会被原样接管
    const iHeal = body.indexOf('await healStaleShell()')
    const iCall = body.indexOf('updateSW = registerSW(')
    expect(iHeal).toBeGreaterThan(-1)
    expect(iCall).toBeGreaterThan(-1)
    expect(iHeal).toBeLessThan(iCall)
  })

  it('有控制器时绝不注销（否则刷题中被拆掉 SW，懒加载路由会 404）', () => {
    const js = read('src/composables/useAppUpdate.js')
    const i = js.indexOf('async function healStaleShell()')
    expect(i).toBeGreaterThan(-1)
    const body = js.slice(i, js.indexOf('async function register()'))
    // 第一道闸：本页被控制就直接退出，且必须早于 unregister
    expect(body).toContain("if (navigator.serviceWorker.controller) return 'controlled'")
    expect(body.indexOf('return \'controlled\'')).toBeLessThan(body.indexOf('reg.unregister()'))
  })

  it('只认带内容哈希的入口，避免开发环境和误判', () => {
    const js = read('src/composables/useAppUpdate.js')
    const i = js.indexOf('async function isPrecachedShellStale()')
    expect(i).toBeGreaterThan(-1)
    const body = js.slice(i, js.indexOf('async function healStaleShell()'))
    // 开发环境的 /src/main.js 不该参与判断
    expect(body).toMatch(/index-\[\\w-\]\+\\\.js/)
  })

  it('自愈本身不 reload（正在刷题时不能被强行刷新打断）', () => {
    const js = read('src/composables/useAppUpdate.js')
    const i = js.indexOf('async function healStaleShell()')
    const body = js.slice(i, js.indexOf('async function register()'))
    expect(body).not.toContain('location.reload')
    expect(body).not.toContain('location.replace')
  })

  it('自愈结果要能被外部调用（导出到 shared）', () => {
    const pwa = useAppUpdate()
    expect(typeof pwa.healStaleShell).toBe('function')
    expect(typeof pwa.isPrecachedShellStale).toBe('function')
  })

  it('没有 SW 支持时自愈必须安全退化', async () => {
    const pwa = useAppUpdate()
    await expect(pwa.healStaleShell()).resolves.toBe('unsupported')
    await expect(pwa.isPrecachedShellStale()).resolves.toBe(false)
  })

  /**
   * ## 这个 bug 为什么能溜过前一版测试（2026-12 二次回归）
   *
   * v1.4.1 的修复上线后，用户看到的现象**一模一样**。原因是上面那些
   * 断言全在比对源码字符串（`toContain('healStaleShell')` 之类），
   * 只证明「代码里有这段」，不证明「这段能跑出正确结论」。
   *
   * 真正的 fail 点在运行期：Workbox 把预缓存条目存成
   * `index.html?__WB_REVISION__=aedb5520…`，而 `cache.match('index.html')`
   * 默认按**整条 URL（含 search）** 精确比对 → 必然 MISS →
   * `isPrecachedShellStale()` 恒 `false` → `healStaleShell()` 恒 `'fresh'`
   * → 自愈逻辑一次也没执行。修复前后行为完全一致，用户当然觉得没修好。
   *
   * 所以这条测试用**带 revision 的真实键名**驱动，不再只看源码。
   */
  describe('预缓存键带 __WB_REVISION__（Workbox 真实存法）', () => {
    /** 造一个最小的 Cache 替身，键名带 revision，复刻 Workbox 的存法 */
    function fakeCache(cacheName, revisions) {
      const entries = new Map()
      for (const [url, { body, revision }] of Object.entries(revisions)) {
        const key = revision ? `${url}?__WB_REVISION__=${revision}` : url
        // 存成 Response 形状：真实 cache 里就是 Response，代码会调 .text()
        entries.set(new URL(key, 'http://localhost/').href, { body })
      }
      const asResponse = (e) => (e ? { text: async () => e.body } : null)
      const matchImpl = (target) => {
        const abs = new URL(
          typeof target === 'string' ? target : target.url,
          'http://localhost/',
        ).href
        // 精确匹配：整条 URL 含 search 一起比 —— 这正是浏览器的默认行为
        return asResponse(entries.get(abs))
      }
      return {
        name: cacheName,
        match: async (target, opts) => {
          if (opts && opts.ignoreSearch) {
            const want = new URL(
              typeof target === 'string' ? target : target.url,
              'http://localhost/',
            )
            for (const [k, v] of entries) {
              const got = new URL(k)
              if (got.pathname === want.pathname) return asResponse(v)
            }
            return null
          }
          return matchImpl(target)
        },
        keys: async () => Array.from(entries.keys()).map((u) => ({ url: u })),
      }
    }

    it('必须用 ignoreSearch 匹配，否则永远取不到外壳', async () => {
      const js = read('src/composables/useAppUpdate.js')
      // 去掉注释再断言，否则会误命中文档里解释性的示例代码
      const code = js
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
      // 有字面量 cache.match('index.html') 就是错的 —— revision 让它必 MISS
      expect(code).not.toMatch(/cache\.match\(\s*['"]index\.html['"]\s*\)/)
      expect(code).toContain('ignoreSearch')
    })

    it('revision 键存在时，自愈必须判出「旧外壳」并注销旧注册', async () => {
      const pwa = useAppUpdate()

      // 本次文档加载的是新入口
      document.head.innerHTML = ''
      document.body.innerHTML = ''
      const s = document.createElement('script')
      s.src = '/assets/index-NEWBUILD.js'
      document.head.appendChild(s)

      const staleHtml =
        '<!doctype html><html><body><script type="module" src="/assets/index-OLDBUILD.js"></script></body></html>'

      const cachesStub = {
        keys: async () => ['workbox-precache-v2-http://localhost/'],
        open: async (name) => fakeCache(name, { '/index.html': { body: staleHtml, revision: 'aedb5520' } }),
      }
      globalThis.caches = cachesStub

      const cacheApi = {
        match: async () => null,
        add: async () => {},
        keys: async () => [],
      }
      const sw = {
        controller: null,
        getRegistration: async () => ({ unregister: async () => true, cache: cacheApi }),
        register: async () => {},
      }
      Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })

      await expect(pwa.isPrecachedShellStale()).resolves.toBe(true)
      await expect(pwa.healStaleShell()).resolves.toBe('healed')
    })

    it('外壳就是当前构建时不该误判（没发新版时硬刷新不受牵连）', async () => {
      const pwa = useAppUpdate()

      document.head.innerHTML = ''
      const s = document.createElement('script')
      s.src = '/assets/index-SAME.js'
      document.head.appendChild(s)

      const sameHtml =
        '<!doctype html><html><body><script type="module" src="/assets/index-SAME.js"></script></body></html>'

      globalThis.caches = {
        keys: async () => ['workbox-precache-v2-http://localhost/'],
        open: async (name) => fakeCache(name, { '/index.html': { body: sameHtml, revision: 'ff00aa' } }),
      }
      const sw = {
        controller: null,
        getRegistration: async () => ({ unregister: async () => true }),
        register: async () => {},
      }
      Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })

      await expect(pwa.isPrecachedShellStale()).resolves.toBe(false)
      await expect(pwa.healStaleShell()).resolves.toBe('fresh')
    })
  })
})