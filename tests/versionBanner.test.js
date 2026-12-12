import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 「有新版本」横幅与远端版本探测的守卫。
 *
 * ## 解决什么问题
 *
 * 2026-11 的真实困境：修复发了，但存量用户**毫不知情**，
 * 一直用着停在 2892 题的旧版本。
 *
 * 原因是 SW 更新弹窗有三个前提，旧版本用户全都不满足：
 * ① 旧 SW 必须主动去检查（旧代码每小时才一次）
 * ② 检查时 App 必须开着
 * ③ 用户不能点过「稍后」
 *
 * 这条横幅不依赖 SW 生命周期 —— 前端自己 fetch 静态的 version.json 比对 sha。
 * 这里守住让这套机制成立的关键点。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

describe('版本探针 · version.json', () => {
  it('构建时生成 version.json（插件已挂载）', () => {
    const cfg = read('vite.config.js')
    expect(cfg).toContain('emitVersionFile')
    expect(cfg).toContain('versionFile(APP_VERSION_INFO)')
  })

  it('version.json 必须走 NetworkOnly，不能缓存', () => {
    const cfg = read('vite.config.js')
    /**
     * 用 NetworkFirst 都不行：网络失败时会回落缓存，
     * 返回过期版本号 → 前端误判「已是最新」，恰好掩盖需要更新的情况。
     */
    const block = cfg.slice(cfg.indexOf('version\\.json'), cfg.indexOf('version\\.json') + 300)
    expect(block).toContain('NetworkOnly')
    expect(block).not.toContain('NetworkFirst')
  })

  it('version 规则必须排在 answers 规则之前', () => {
    const cfg = read('vite.config.js')
    // workbox 按数组顺序匹配，先命中先生效
    const vIdx = cfg.indexOf('version\\.json')
    const aIdx = cfg.indexOf('answers\\/.*\\.json')
    expect(vIdx).toBeGreaterThan(-1)
    expect(aIdx).toBeGreaterThan(-1)
    expect(vIdx).toBeLessThan(aIdx)
  })

  it('version.json 不能进 precache', () => {
    const cfg = read('vite.config.js')
    // globPatterns 不能包含 json（否则 version.json 会被预缓存）
    expect(cfg).toMatch(/globPatterns:\s*\[[^\]]*\]/)
    const glob = cfg.match(/globPatterns:\s*\[([^\]]*)\]/)[1]
    expect(glob).not.toContain('json')
  })
})

describe('预缓存 · revision 必须随内容变化（2026-11 事故）', () => {
  /**
   * ## 事故经过
   *
   * 用户反馈「版本号已经是最新的，但题库还是 2892 题，电脑手机都是」。
   *
   * 根因：`questions-index.json` 的 precache 条目写了 `revision: null`。
   * Workbox 用 `(url, revision)` 作为缓存键 —— revision 恒定意味着
   * **无论 SW 怎么升级都不会重新下载这个文件**。
   *
   * 于是出现了最迷惑的症状：外壳（JS/CSS）是新的、版本号也是新的，
   * 唯独决定「有多少题」的索引永远读旧缓存。
   *
   * 当初写 null 的理由是「避免每次重算 460 KB 摘要」，属于典型的
   * 「优化了一个无关紧要的点，换来一个致命 bug」。
   */
  it('questions-index.json 的 revision 不能是 null', () => {
    const cfg = read('vite.config.js')
    /**
     * 只看 `additionalManifestEntries` 的**数组字面量**，
     * 不扫注释（注释里必然会提到 "revision: null" 这段历史）。
     */
    const start = cfg.indexOf('additionalManifestEntries')
    expect(start).toBeGreaterThan(-1)
    // 从 `additionalManifestEntries` 往后取到数组闭合
    const block = cfg.slice(start, cfg.indexOf('],', start) + 2)

    expect(block).toContain('questions-index.json')
    expect(block).not.toContain('revision: null')
    expect(block).toContain('hashFile')
  })

  it('revision 用内容哈希计算', () => {
    const cfg = read('vite.config.js')
    expect(cfg).toContain('createHash')
    expect(cfg).toContain('sha256')
    // 读的是 public 源文件（构建开始时 dist 还没生成）
    expect(cfg).toContain("replace(/^dist\\//, 'public/')")
  })

  it('hashFile 有兜底，文件缺失时不阻断构建', () => {
    const cfg = read('vite.config.js')
    const fn = cfg.slice(cfg.indexOf('function hashFile'), cfg.indexOf('function hashFile') + 500)
    expect(fn).toContain('catch')
  })
})

describe('版本探针 · 前端比对逻辑', () => {
  it('用 sha 而不是 version 判断新旧', () => {
    const src = read('src/composables/useAppUpdate.js')
    /**
     * 必须用 sha，不能用 version：
     *
     * ① 版本号是**构建期**注入的，同一个构建产物 sha 一定相同；
     * ② `sha` 是「这一次构建」的唯一标识，而 version 在开发环境是 `0.0.0`、
     *    在失败的构建里可能是 `unknown` —— 拿它比对会天天误报有新版本。
     */
    expect(src).toContain('info.sha === APP_SHA')
  })

  it('拿不到版本文件时静默（不能误报有新版本）', () => {
    const src = read('src/composables/useAppUpdate.js')
    // 三态：latest / stale / unknown，只有 stale 才提示
    expect(src).toContain("'unknown'")
    expect(src).toContain("'stale'")
    expect(src).toContain("'latest'")
    // 默认值是 unknown，而不是 stale
    expect(src).toMatch(/ref\('unknown'\)/)
  })

  it('本地开发（sha=dev）不做判断，避免永远提示有新版本', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toContain("APP_SHA === 'dev'")
  })

  it('检查间隔是 5 分钟（不是旧的一小时）', () => {
    const src = read('src/composables/useAppUpdate.js')
    expect(src).toMatch(/CHECK_INTERVAL\s*=\s*5\s*\*\s*60\s*\*\s*1000/)
    // 不能退回到一小时
    expect(src).not.toMatch(/60\s*\*\s*60\s*\*\s*1000/)
  })
})

describe('新版本提示 · 首页横幅（2026-12 反转了 2026-11 的决定）', () => {
  /**
   * ## 2026-11：删掉首页横幅
   *
   * 早先在首页顶部做了一条橙色 sticky 横幅。用户反馈两个问题：
   *
   * ① **视觉突兀** —— 橙色是警示色，与首页的渐变蓝紫主题完全不搭，
   *    而且它是页面上最亮的东西，一进来就看到，喧宾夺主。
   * ② **功能重复** —— 项目里已经有居中弹窗（`PwaUpdateDialog`）负责
   *    「提醒有新版本」，再挂一条横幅属于同一件事说两遍。
   *
   * 于是收进「我的 → 设置 → 关于 → 检查更新」。
   *
   * ## 2026-12：又加回来 —— 但两个反对理由都必须被解决
   *
   * 用户的原话：「用户不可能一直去设置页面看更新，所以应该在首页加个横幅」。
   *
   * 第 ② 条理由**已经不成立**：弹窗是临时方案，已按用户要求撤掉
   * （「这个手动成功后，弹窗那个临时方案是要撤掉的」）。
   * 横幅不再是重复，而是**唯一的主动提醒入口**。
   *
   * 第 ① 条理由**必须靠设计解决，不能靠删功能绕开**：
   * 所以新版横幅不用橙色警示色，改成与主题一致的浅色卡片
   * （`--c-card` / `--c-border` / `--c-primary`），不是 sticky，
   * 也不铺满、可「稍后」收起。
   *
   * 因此下面这条测试**从"不存在"反转为"必须存在"**，
   * 并且额外锁住视觉约束，防止有人把橙色横幅原样搬回来。
   */
  it('首页确实有版本横幅（不再要求删除）', () => {
    const home = read('src/views/HomeView.vue')
    expect(home).toContain('UpdateBanner')
    // 必须在首屏：挂在 hero 之前，而不是页面底部
    const bannerAt = home.indexOf('<UpdateBanner')
    const heroAt = home.indexOf('<header class="hero"')
    expect(bannerAt).toBeGreaterThan(-1)
    expect(heroAt).toBeGreaterThan(-1)
    expect(bannerAt).toBeLessThan(heroAt)
  })

  it('横幅组件存在且沿用主题变量（不许把橙色警示横幅搬回来）', () => {
    const src = read('src/components/UpdateBanner.vue')
    // 用主题色，别用警告色
    expect(src).toContain('var(--c-primary)')
    expect(src).toContain('var(--c-card)')
    expect(src).not.toMatch(/--c-warning/)
    // 不是 sticky：滚动时不常驻遮挡内容
    expect(src).not.toMatch(/position:\s*sticky/)
  })

  it('检查更新行能显示「有新版本」，右侧变「更新」按钮', () => {
    const s = read('src/views/SettingsView.vue')
    expect(s).toContain('hasUpdate')
    /**
     * ⚠️ 2026-12 语义修正：这里**不再**接受
     * `needRefresh || remoteState === 'stale'`。
     *
     * `stale` 只说明服务器 sha 变了，新 SW 可能一个字节都没下载 ——
     * 把它当「可更新」，用户点下去只能陪跑一轮长下载再失败。
     * 现在 `hasUpdate` 严格等于 `canApplyNow()`（真有 waiting worker）。
     */
    expect(s).toContain('upd.canApplyNow()')
    // stale 仍要被告知（只是不提供可点更新），所以它必须还在
    expect(s).toContain("remoteState.value === 'stale'")
    // 同一行切换语义：检查 ↔ 更新
    expect(s).toContain('onApplyUpdate')
    expect(s).toContain('有新版本可用')
    expect(s).toContain('row__value--act')
  })

  it('不额外占用一行说同一件事', () => {
    const s = read('src/views/SettingsView.vue')
    /**
     * 曾短暂做成「检查更新」+「立即更新到最新版本」两行，
     * 但那两行表达的是同一件事，会让「关于」区块变长且重复。
     * 现在合并成一行：无更新时是「检查更新」，有更新时变「有新版本可用 + 更新按钮」。
     */
    expect(s).not.toContain('立即更新到最新版本')
    expect(s).not.toContain('row--action')
  })

  it('更新动作兼容「SW 未就绪」的情况，且没有第二条重载路径', () => {
    /**
     * 2026-12 修掉的真实缺陷：这里早先是分叉的 ——
     * 就绪走 `pwa.applyUpdate()`，未就绪走裸 `window.location.reload()`。
     * 后者没有加载层，用户点完只看到闪一下、版本还是旧的，
     * 根本分不清「在更新」还是「失败了」。
     *
     * 现在只有一条路：`applyUpdate()` 内部先亮加载层，
     * 拿不到更新器时才在加载层之下退化为裸重载。
     */
    const s = read('src/views/SettingsView.vue')
    expect(s).toContain('upd.applyUpdate()')
    expect(s).not.toContain('window.location.reload()')
  })

  it('检查更新会先主动探测远端，再催 SW', () => {
    /**
     * 顺序不能反：只问 SW 时，若远端 sha 已变但新 SW 还没装好，
     * 会得到「已是最新」的错误结论。
     *
     * 合并成 `useAppUpdate` 之后这个顺序由 `checkUpdate()` 内部保证，
     * 所以直接校验那边：`probe()` 必须出现在 `checkViaSW(` 之前。
     */
    const src = read('src/composables/useAppUpdate.js')
    const fn = src.slice(src.indexOf('async function checkUpdate'), src.indexOf('async function checkViaSW'))
    expect(fn.indexOf('await probe()')).toBeGreaterThan(-1)
    expect(fn.indexOf('await probe()')).toBeLessThan(fn.indexOf('checkViaSW('))
  })

  it('视觉沿用主题色，不用橙色警示色', () => {
    const s = read('src/views/SettingsView.vue')
    const styleBlock = s.slice(s.indexOf('<style'))
    expect(styleBlock).toContain('--c-primary')
    // 橙色（#f59e0b / #ea580c）已随横幅一起移除
    expect(styleBlock).not.toContain('#f59e0b')
    expect(styleBlock).not.toContain('#ea580c')
  })

  it('探针在 main.js 启动', () => {
    const main = read('src/main.js')
    expect(main).toContain('useAppUpdate')
    expect(main).toContain('startWatching()')
  })
})
