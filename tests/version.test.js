import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 版本标识守卫。
 *
 * ## 为什么需要这个测试
 *
 * 2026-11 用户反馈「手机上的题库永远停在 2892 题」，
 * 排查时发现**根本无从判断用户手机上是哪个版本**：
 * 设置页里写着 `const appVersion = '0.3.0'` 这个硬编码字符串，
 * 而 `package.json` 里是 `0.1.0` —— 两个数字都不反映真实情况。
 *
 * 没有可靠的版本标识，用户报「我这是旧版」时无法确认，
 * 也无法判断是「SW 没更新」还是「真的没发版」。
 *
 * 所以这里守住三件事：
 * 1. 版本号必须来自构建期注入，不能硬编码
 * 2. `vite.config.js` 必须真的注入了这些常量
 * 3. PWA 的分片缓存名必须带构建时间戳（否则用户永久停在旧题库）
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

describe('版本标识 · 不能硬编码', () => {
  it('SettingsView 不再硬编码 appVersion 字符串', () => {
    const src = read('src/views/SettingsView.vue')
    /**
     * 早先的写法是 `const appVersion = '0.3.0'`（真实代码行）。
     * 注释里可能会提到这段历史，所以要**排除注释行**再判断。
     */
    const codeLines = src
      .split('\n')
      .filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l))
      .join('\n')
    expect(codeLines).not.toMatch(/const\s+appVersion\s*=\s*['"]\d+\.\d+\.\d+['"]/)
  })

  it('SettingsView 从 version 工具读取版本', () => {
    const src = read('src/views/SettingsView.vue')
    expect(src).toContain("@/utils/version")
    expect(src).toContain('APP_VERSION')
  })

  it('「我的」页不再挂版本条（版本只在设置页与首页徽标）', () => {
    /**
     * 三轮演进，别退回去：
     *
     * ① 最早是 `v1.0.0 · ae245d1 · 2026-11-27 14:22` —— 日期长得像右上角的时钟，
     *    会被误读成「当前时间」。
     * ② 之后改成 `v1.0.0 · ae245d1` —— 但版本号现在每个 PR 都动，
     *    sha 每次都变，对用户就是纯噪声。
     * ③ 再后来只留 `v1.4.0`，仍挂在页面最底部。
     * ④ 2026-12 连这一行也去掉了：查版本的真实时刻是「界面看着不对、
     *    想确认自己是哪一版」，而那时用户正卡在页面顶部附近，
     *    翻不到热力图 + 学习分析之后的页脚。
     *
     * 精确信息没有消失，只是都挪到了会去找它的地方：
     * 设置页「关于」可一键复制「版本 + sha + 构建时间」，首页标题有版本徽标。
     */
    const src = read('src/views/MeView.vue')

    /**
     * 取模板区间要用**最后一个** `</template>`：SPA 里常有
     * `<template #right>` 这类具名插槽，第一个 `</template>` 是它的闭合标签，
     * 按第一个切会把整个页面主体都切掉，测试变成永远通过的空断言。
     */
    const tpl = src.slice(src.indexOf('<template>'), src.lastIndexOf('</template>'))
    // 模板里不能出现 sha / 构建时间 / 版本号
    expect(tpl).not.toContain('builtAtText')
    expect(tpl).not.toContain('formatBuiltAt')
    expect(tpl).not.toContain('APP_SHA')
    expect(tpl).not.toContain('VERSION_LABEL')
    expect(tpl).not.toContain('APP_VERSION')
    expect(tpl).not.toContain('v{{')
    expect(src).not.toContain('version__time')
    // 也不再引 APP_VERSION —— 引了不用等于留了个随时会被塞回模板的口子
    expect(src).not.toMatch(/import\s*\{[^}]*APP_VERSION/)
  })
})

describe('版本标识 · 构建期注入', () => {
  it('vite.config.js 注入了四个版本常量', () => {
    const cfg = read('vite.config.js')
    for (const name of ['__APP_VERSION__', '__APP_SHA__', '__APP_BUILT_AT__', '__APP_REPO__']) {
      expect(cfg, `缺少 ${name} 的注入`).toContain(name)
    }
  })

  it('version 工具对缺失常量有降级（单测环境无 vite define）', () => {
    const src = read('src/utils/version.js')
    // 用 typeof 判断，不能直接裸引用（会 ReferenceError）
    expect(src).toMatch(/typeof\s+__APP_VERSION__\s*!==\s*'undefined'/)
  })

  it('version 工具导出仓库地址且指向本项目', () => {
    const src = read('src/utils/version.js')
    expect(src).toContain('github.com/fanggafa/OpsInterview-Bank-H5')
  })

  it('sha 用 rev-parse --short，而非 git describe', () => {
    /**
     * 这条守住「浅克隆可用性」：
     * CI 的 actions/checkout 默认 fetch-depth: 1，
     * `git describe` 需要 tag 历史会失败，`rev-parse --short HEAD` 只读 HEAD 没问题。
     */
    const cfg = read('vite.config.js')
    expect(cfg).toContain('git rev-parse --short HEAD')
    expect(cfg).not.toContain('git describe')
  })
})

describe('版本号 · 按 commit 类型递增（SemVer 2.0.0）', () => {
  /**
   * ## 三代规则的演进
   *
   * **第一代（2026-11 前）**：人工维护，约定「改 bug 不升版本」。
   * 结果 40 个 PR 里一次都没执行过，`package.json` 停在 `1.0.0`，
   * 而题库从 2892 涨到 3692 题、新增 6 个功能 —— 用户在「我的」页看到的
   * `v1.0.0` 完全无法帮他判断手机上那份是不是旧版。
   *
   * **第二代（2026-12-12）**：机械规则「minor = 落地之后的第几个 PR」。
   * 解决了跟不上的问题，但版本号携带的是**计数器**语义：
   * 修一个 typo 和加一个大功能都让 minor +1，语义上说不通。
   *
   * **第三代（2026-12 起，本测试守的就是它）**：严格 SemVer 按提交类型递增，
   * 并把版本号从 `1.77.1` **重置到 `1.0.0`** 作为本规则的首次发布。
   * 旧规则的 `1.77.x` 是「第几个 PR」的计数器，与兼容性无关，清掉重记；
   * `1.0.0` 表示公开接口（题库 JSON / localStorage / 分享链接）已承诺，
   * 破坏它们必须标 `BREAKING CHANGE` 抬 MAJOR。
   *
   * | 提交 | 版本位 |
   * |---|---|
   * | `BREAKING CHANGE` / `type!:` | major |
   * | `feat` | minor |
   * | 其余全部 | patch |
   *
   * ## 为什么「其余全部 patch」而不是「不升版」
   *
   * Conventional Commits 的对照表里 `docs` / `style` / `refactor` / `test` /
   * `chore` 标的是「不触发」，但那是**逐提交自动发版**工具的行为。
   * 本项目「一次 PR 合并 = 一次发布」，两条硬约束把它逼成 patch：
   * ① 同一版本号不得重复发布；② 本项目 patch 的定义本就包含「文案/样式修正」。
   * 照抄「不触发」会让纯文档 PR 与上次发布撞版本号。
   *
   * 推算逻辑只在 `scripts/next-version.mjs` 一处实现，
   * 测试既验证「仓库当前版本与推算一致」，也验证推算逻辑本身。
   */

  it('仓库当前版本与 next-version 的推算结果一致', async () => {
    const { computeNextVersion } = await import('../scripts/next-version.mjs')

    let result
    try {
      result = computeNextVersion()
    } catch {
      // 浅克隆 / 无 git —— 跳过，避免在打包环境里假失败
      return
    }

    const pkg = JSON.parse(read('package.json'))
    expect(
      pkg.version,
      `package.json 是 v${pkg.version}，按规则应为 v${result.next}`
        + `（基数 v${result.base}，判定 ${result.bump}：${result.reason}）`,
    ).toBe(result.next)
  })

  /**
   * `--type` 曾经是**不可达的死代码**：主流程在「没有待分类提交」时提前 return，
   * 后面那个 `if (!classified.length && opts.type)` 永远执行不到。
   *
   * 后果不是报错，是**静默失效** —— 文档写着「还没提交时用 --type 指定」，
   * 实际跑起来毫无作用，于是每个 PR 都被迫多提一条只改 `package.json` 的
   * `chore: 版本号 vX.Y.Z` 独立提交。这个测试就是为了钉住它别再退化。
   */
  it('--type 在「改动还没提交」时能生效（曾是不可达死代码）', async () => {
    const { computeNextVersion } = await import('../scripts/next-version.mjs')

    let withType
    try {
      withType = computeNextVersion({ type: 'feat' })
    } catch {
      return // 浅克隆 / 无 git
    }

    // main 上不生效：已发布的版本不该被 --type 再抬一次
    if (withType.onMain) {
      expect(withType.bump).toBe('none')
      return
    }

    // 分支上：若版本尚未写入，feat 必须抬 minor
    if (withType.reason?.includes('按 --type')) {
      expect(withType.bump).toBe('minor')
      expect(withType.next).not.toBe(withType.base)
    }
  })

  it('同一版本号不会因为反复跑 --write 而连续抬升', async () => {
    const { computeNextVersion } = await import('../scripts/next-version.mjs')
    const pkg = JSON.parse(read('package.json'))

    let r
    try {
      r = computeNextVersion()
    } catch {
      return
    }

    // 工作区里的版本已经是推算结果 → 必须报「无需再升」，而不是又加一级
    if (r.bump === 'none' && !r.onMain) {
      expect(r.next).toBe(pkg.version)
    }
  })

  it('版本号从 1.0.0 起步，且允许被重置（不假设单调递增）', async () => {
    const { applyBump } = await import('../scripts/next-version.mjs')
    const pkg = JSON.parse(read('package.json'))

    expect(applyBump('1.0.0', 'patch')).toBe('1.0.1')
    expect(applyBump('1.0.0', 'minor')).toBe('1.1.0')
    expect(applyBump('1.0.0', 'major')).toBe('2.0.0')

    /**
     * `1.0.0` 是从 `1.77.1` **重置**来的 —— 本规则下版本号可以降低。
     * 这里守住「确实已经重置」：旧规则的计数器（第几个 PR）必须清掉，
     * 否则规则改了但版本号还挂在 `1.77.x` 上，用户看到的仍是一个
     * 与「承诺了什么」毫无关系的数字。
     *
     * ## 2026-12 修正：断言从 `^1\.0\.\d+$` 放宽
     *
     * 原来钉的是 `/^1\.0\.\d+$/`，等于**要求 minor 永远为 0**。
     * 这与本规则的核心「feat → MINOR」直接矛盾：
     * 只要有第一个 feat 提交，minor 就该变成 1，那条断言必然失败。
     * 之前一直没暴露，是因为在 `v1.1.0` 之前**还没有过 feat 提交**。
     *
     * 断言改守「重置的痕迹」本身，而不是「minor 不许动」：
     * 旧计数器停在 77，所以任何低于 77 的 minor 都说明确实重置过。
     * 这样既保住原意，又不会把正常的 minor 推进误判成违规。
     */
    const [, major, minor] = pkg.version.match(/^(\d+)\.(\d+)\.\d+$/)
    expect(major, '主版本号应为重置后的 1').toBe('1')
    expect(
      Number(minor),
      `版本号应已重置（旧计数器停在 1.77.x，当前 ${pkg.version} 应低于它）`,
    ).toBeLessThan(77)
  })

  it('提交类型 → 版本位的映射', async () => {
    const { bumpOfCommit } = await import('../scripts/next-version.mjs')

    // feat 抬 minor
    expect(bumpOfCommit('feat: 加功能')).toBe('minor')
    expect(bumpOfCommit('feat(ui): 加功能')).toBe('minor')

    // 其余一律 patch（含 docs/style/refactor/test/chore/content/perf/revert）
    for (const type of ['fix', 'docs', 'style', 'refactor', 'test', 'chore', 'content', 'perf', 'revert']) {
      expect(bumpOfCommit(`${type}: 随便什么改动`), `${type} 应为 patch`).toBe('patch')
    }

    // BREAKING：感叹号形式与脚注形式
    expect(bumpOfCommit('feat!: 破坏性')).toBe('major')
    expect(bumpOfCommit('feat(api)!: 破坏性')).toBe('major')
    expect(bumpOfCommit('refactor: 改接口', 'BREAKING CHANGE: 数据格式变了')).toBe('major')

    // 无前缀的历史提交按最保守的 patch 处理
    expect(bumpOfCommit('随便一句话')).toBe('patch')
  })

  it('一次发布取最高位：feat 盖过 patch，breaking 盖过 feat', async () => {
    const { pickBump } = await import('../scripts/next-version.mjs')

    expect(pickBump(['patch', 'patch'])).toBe('patch')
    expect(pickBump(['patch', 'minor', 'patch'])).toBe('minor')
    expect(pickBump(['patch', 'minor', 'major'])).toBe('major')
    expect(pickBump([])).toBe('none')
    /**
     * 单测里出现过 `pickBump([])` 返回 `undefined` 导致 `applyBump` 静默
     * 返回原版本的 bug —— 空数组必须明确给 `none`。
     */
    expect(pickBump([])).not.toBeUndefined()
  })

  it('递增时低位归零（1.4.7 升 minor 是 1.5.0，不是 1.5.7）', async () => {
    const { applyBump } = await import('../scripts/next-version.mjs')

    expect(applyBump('1.4.7', 'minor')).toBe('1.5.0')
    expect(applyBump('1.4.7', 'patch')).toBe('1.4.8')
    expect(applyBump('1.4.7', 'major')).toBe('2.0.0')
    expect(applyBump('1.4.7', 'none')).toBe('1.4.7')
  })
})

describe('PWA · 分片缓存必须随构建失效', () => {
  it('cacheName 带构建时间戳，而不是固定名', () => {
    const cfg = read('vite.config.js')
    /**
     * 这是 2026-11 那次「题库停在 2892 题」的直接原因：
     * 固定 cacheName + 365 天保留期 → 分片一年不回源，
     * 而 cleanupOutdatedCaches 不管 runtimeCaching 的缓存桶。
     */
    expect(cfg).toMatch(/cacheName:\s*`answers-shards-\$\{/)
  })

  it('分片保留期不超过 90 天', () => {
    const cfg = read('vite.config.js')
    const m = cfg.match(/maxAgeSeconds:\s*\d+\s*\*\s*\d+\s*\*\s*\d+\s*\*\s*(\d+)/)
    expect(m, '未找到 maxAgeSeconds 配置').toBeTruthy()
    expect(Number(m[1])).toBeLessThanOrEqual(90)
  })
})
