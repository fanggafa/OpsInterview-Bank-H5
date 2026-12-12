import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { mount } from '@vue/test-utils'
import PwaUpdateDialog from '@/components/PwaUpdateDialog.vue'

/**
 * 应用更新（探测 + SW + 加载层三合一）。
 *
 * 测试环境没有 `virtual:pwa-register`（构建期才生成的虚拟模块），
 * 也通常没有 navigator.serviceWorker —— 所以重点验证：
 * 1. 在没有 SW 支持时**不报错、不显示提示**（应用照常可用）
 * 2. 提示条的状态联动正确（needRefresh / dismissed）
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
    expect(pwa.promptVisible()).toBe(false)
  })

  it('applyUpdate 在没有更新器时兜底重载页面', async () => {
    const reload = vi.fn()
    const original = globalThis.location
    // 用 stub 避免 jsdom 的 location.reload 报「未实现」
    vi.stubGlobal('location', { ...original, reload })

    const { useAppUpdate } = await import('@/composables/useAppUpdate')
    const pwa = useAppUpdate()
    pwa.applyUpdate()
    expect(reload).toHaveBeenCalled()

    vi.unstubAllGlobals()
  })
})

describe('PwaUpdateDialog · 弹窗联动', () => {
  it('默认不显示', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = false
    pwa.dismissed.value = false

    const wrapper = mount(PwaUpdateDialog)
    expect(wrapper.find('.pwa-dialog').exists()).toBe(false)
  })

  it('needRefresh 为真时显示提示与两个按钮', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = true
    pwa.dismissed.value = false

    const wrapper = mount(PwaUpdateDialog)
    expect(wrapper.find('.pwa-dialog').exists()).toBe(true)
    expect(wrapper.text()).toContain('有新版本可用')
    expect(wrapper.text()).toContain('稍后')
    expect(wrapper.text()).toContain('立即更新')
  })

  it('点「稍后」后隐藏（本次会话不再提示）', async () => {
    const pwa = useAppUpdate()
    pwa.needRefresh.value = true
    pwa.dismissed.value = false

    const wrapper = mount(PwaUpdateDialog)
    const ghost = wrapper.findAll('.pwa-dialog__btn').find((b) => b.text().includes('稍后'))
    await ghost.trigger('click')
    await wrapper.vm.$nextTick()

    expect(pwa.dismissed.value).toBe(true)
    expect(wrapper.find('.pwa-dialog').exists()).toBe(false)
  })

  it('是页内弹窗，不是 window.confirm（项目约定）', async () => {
    const src = read('src/components/PwaUpdateDialog.vue')
    expect(src).not.toContain('window.confirm')
    expect(src).toContain('role="dialog"')
    // 居中弹窗：遮罩铺满全屏 + flex 居中，不再是贴底的提示条
    expect(src).toMatch(/position:\s*fixed/)
    expect(src).toMatch(/inset:\s*0/)
    expect(src).toMatch(/align-items:\s*center/)
    expect(src).toMatch(/justify-content:\s*center/)
    // 旧版贴底定位已移除
    expect(src).not.toMatch(/bottom:\s*calc\(env\(safe-area-inset-bottom/)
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

  it('applyUpdate 先亮加载层再重载，并把标记写进 sessionStorage', () => {
    const src = read('src/composables/useAppUpdate.js')
    const i = src.indexOf('function applyUpdate(')
    expect(i).toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n  }', i))
    expect(body).toMatch(/updating\.value\s*=\s*true/)
    expect(body).toMatch(/sessionStorage\.setItem/)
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

describe('更新入口 · 只有一条路径（设置页与弹窗共用）', () => {
  /**
   * **这是本轮改动的核心诉求**：
   * 「这两个实现是独立的吗，能不能做到一块，这是一个功能才对」。
   *
   * 早先弹窗走 `applyUpdate()`（亮加载层、skipWaiting、重载），
   * 设置页在 SW 未就绪时走裸 `window.location.reload()` ——
   * 用户点完只看到闪一下、版本还是旧的，没有任何反馈。
   */
  it('设置页不再自己调 window.location.reload()', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).not.toContain('window.location.reload()')
  })

  it('设置页和弹窗都走同一个 applyUpdate', () => {
    expect(read('src/views/SettingsView.vue')).toContain('upd.applyUpdate()')
    expect(read('src/components/PwaUpdateDialog.vue')).toContain('applyUpdate()')
  })

  it('只有一个更新 composable，旧的已删除', () => {
    expect(() => read('src/composables/usePwaUpdate.js')).toThrow()
    expect(() => read('src/composables/useVersionCheck.js')).toThrow()
    // 全仓不该再有旧引用
    for (const f of [
      'src/main.js',
      'src/App.vue',
      'src/views/SettingsView.vue',
      'src/components/PwaUpdateDialog.vue',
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
