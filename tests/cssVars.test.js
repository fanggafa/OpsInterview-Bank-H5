import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * CSS 变量的「引用了但没定义」守卫。
 *
 * ## 这条守卫是怎么来的
 *
 * 写岗位方向卡片时，凭印象写了 `--r-lg` / `--r-md` 圆角和
 * `--c-card-hover` 按下态，还用了实色 `--c-card` + `--c-border` 冒充玻璃卡。
 * 结果：
 * - `--r-lg` / `--r-md` / `--c-card-hover` **根本不存在** ——
 *   圆角静默退化成 0，按下态完全没有反馈；
 * - CSS 变量拼错**不会报错、不会警告、构建照样成功**，
 *   页面上只是「看起来有点怪」，很容易当成设计问题而不是 bug 放过。
 *
 * 用户是自己截图指出「这个卡片没做好」才发现的 —— 这类问题
 * 靠肉眼看页面不可靠，必须让机器查。
 *
 * 补上守卫后又立刻揪出一批**早就存在**的同类问题：6 个图解组件引用了
 * 从未定义的 `--fig-card`（深色主题下那块矩形直接透明，等于没画），
 * 以及 `JvmToolsMap` 的 `--fig-c-text`。见下方 `KNOWN_BROKEN` 的说明。
 *
 * ## 三种变量，要分开看
 *
 * 1. **全局变量**：定义在 `styles.css` 的 `:root` / 主题块里。
 * 2. **组件局部变量**：靠 `:style="{ '--x': ... }"` 在运行时注入，
 *    只在那个元素子树里有效。**这类不在 `styles.css` 里，不算缺失。**
 * 3. **带兜底的引用**：`var(--x, 默认值)`。即使没定义也有值，
 *    顶多是默认值不合预期，不会渲染成空。
 *
 * 早期版本的正则没区分 2 和 3，一口气报了 19 条「缺失」，
 * 其中 11 条其实有兜底、1 条是运行时注入 —— 误报比漏报更糟，
 * 会让人直接把这个测试注释掉。
 */

const SRC = 'src'
const ROOT_CSS = 'src/assets/styles.css'

/**
 * 已知的、暂时没修的缺失变量。
 *
 * 历史：`--fig-card` / `--fig-node-card` / `--fig-c-text` 曾在这里挂了很久 ——
 * 它们应当由 `styles.css` 的 `--fig-*` 色板提供但漏了，导致图解里的矩形/文字
 * 取不到颜色（黑底或黑字）。2027-01-02 渲染审计把三处全部修掉：
 * `--fig-card` 补了定义（浅色 `#ffffff` / 深色 `#1e2533`），
 * `--fig-node-card` 的引用改为 `var(--fig-card)`，`--fig-c-text` 改回 `var(--fig-text)`。
 * 现在名单为空，下方用例会拦住「以后又有人往名单里塞东西但不清理」的回归。
 */
const KNOWN_OPEN = new Set()

function collect(dir, ext, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) collect(p, ext, out)
    else if (entry.name.endsWith(ext)) out.push(p)
  }
  return out
}

/** 从 CSS 文本里抽出所有 `--name:` 形式的定义 */
function definitions(css) {
  const out = new Set()
  const re = /(^|[\s;{])(--[a-z0-9-]+)\s*:/gi
  let m
  while ((m = re.exec(css)) !== null) out.add(m[2])
  return out
}

/** 从文本里抽出所有 `var(--name)` 及「是否带兜底」 */
function references(text) {
  const out = []
  const re = /var\(\s*(--[a-z0-9-]+)\s*(,)?/gi
  let m
  while ((m = re.exec(text)) !== null) {
    out.push({ name: m[1], hasFallback: m[2] === ',' })
  }
  return out
}

/**
 * 运行时通过 `:style` / `style` 注入的变量名。
 *
 * 形如 `'--x': value`（对象语法）或 `--x: value`（内联字符串）。
 * 只在**同一个文件**内生效，所以按文件收集。
 */
function injectedIn(text) {
  const out = new Set()
  const re = /['"]?(--[a-z0-9-]+)['"]?\s*:/gi
  let m
  while ((m = re.exec(text)) !== null) out.add(m[1])
  return out
}

describe('CSS 变量 · 引用了就必须有定义或有兜底', () => {
  const defined = definitions(readFileSync(ROOT_CSS, 'utf8'))

  it('styles.css 里确实能抽出变量定义（防止正则失效后测试变空转）', () => {
    // 如果正则写坏、抽不到东西，后面的断言会「因为没有引用所以全部通过」，
    // 那这条守卫就变成了摆设。先钉住几个必然存在的变量。
    expect(defined.has('--radius')).toBe(true)
    expect(defined.has('--glass-bg')).toBe(true)
    expect(defined.has('--c-text')).toBe(true)
    expect(defined.size).toBeGreaterThan(50)
  })

  it('没有既未定义、又没兜底、也不是运行时注入的变量', () => {
    const files = [...collect(SRC, '.vue'), ...collect(SRC, '.css')]
    const missing = []

    files.forEach((file) => {
      const text = readFileSync(file, 'utf8')
      const injected = injectedIn(text)
      references(text).forEach(({ name, hasFallback }) => {
        if (defined.has(name)) return
        if (hasFallback) return
        if (injected.has(name)) return
        if (KNOWN_OPEN.has(name)) return
        missing.push(`${file}: ${name}`)
      })
    })

    // 汇总成一个断言，失败时一次看到全部拼错的名字，不用反复重跑
    expect(missing, `以下变量被引用但未定义：\n${missing.join('\n')}`).toEqual([])
  })

  it('KNOWN_OPEN 里的变量一旦被补上定义，就要从名单里删掉', () => {
    // 防止「修好了但忘了移除豁免」，让豁免名单纯粹变成历史垃圾
    const fixed = [...KNOWN_OPEN].filter((name) => defined.has(name))
    expect(
      fixed,
      `这些变量已在 styles.css 定义，请从 KNOWN_OPEN 移除：${fixed.join(', ')}`,
    ).toEqual([])
  })

  it('KNOWN_OPEN 里的每个名字都还有人引用（否则名单该清空）', () => {
    const files = [...collect(SRC, '.vue'), ...collect(SRC, '.css')]
    const used = new Set()
    files.forEach((f) => {
      references(readFileSync(f, 'utf8')).forEach((r) => used.add(r.name))
    })
    const stale = [...KNOWN_OPEN].filter((name) => !used.has(name))
    expect(stale, `这些变量已无人引用，请从 KNOWN_OPEN 移除：${stale.join(', ')}`).toEqual([])
  })
})

/**
 * 液态玻璃强度等级（2027-01）：设置里可切通透 / 标准 / 厚重。
 * 只允许覆盖 --glass-* 变量，standard 必须沿用 :root 原值，不能改变默认观感。
 */
describe('液态玻璃强度等级 · 三档 + 深浅各一套', () => {
  const css = readFileSync(ROOT_CSS, 'utf8')

  /** 取出某个选择器块里的自定义属性 */
  function varsOf(selector) {
    // 先剥掉注释：注释里的示例代码也带 `{` `}`，直接按首尾大括号切会把变量块截断
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = clean.match(new RegExp(esc + '\\s*\\{([^}]*)\\}'))
    if (!m) return {}
    const out = {}
    for (const part of m[1].split(';')) {
      const idx = part.indexOf(':')
      if (idx === -1) continue
      const k = part.slice(0, idx).trim()
      if (k.startsWith('--')) out[k] = part.slice(idx + 1).trim()
    }
    return out
  }

  function parseColor(v) {
    const hex = v.match(/^#([0-9a-f]{6})$/i)
    if (hex) {
      const n = parseInt(hex[1], 16)
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
    }
    const m = v.match(/^rgba?\(([^)]+)\)$/i)
    if (!m) return null
    const p = m[1].split(',').map((s) => parseFloat(s.trim()))
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
  }

  function over(fg, bg) {
    return [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1)
  }

  function lum([r, g, b]) {
    const f = (c) => {
      const s = c / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }

  function contrast(a, b) {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  it('定义了 soft / strong 的浅色与深色覆盖，且位于深色主题块之后', () => {
    const soft = css.match(/:root\[data-glass='soft'\]\s*\{([^}]*)\}/)
    expect(soft, '缺少通透档').toBeTruthy()
    expect(soft[1]).toMatch(/--glass-blur:\s*8px/)
    expect(soft[1]).toMatch(/--glass-saturate:\s*150%/)
    expect(soft[1]).toMatch(/--glass-bg:/)
    const softDark = css.match(/:root\[data-theme='dark'\]\[data-glass='soft'\]\s*\{([^}]*)\}/)
    expect(softDark, '缺少深色通透档').toBeTruthy()
    expect(softDark[1]).toMatch(/--glass-bg:/)

    const strong = css.match(/:root\[data-glass='strong'\]\s*\{([^}]*)\}/)
    expect(strong, '缺少厚重档').toBeTruthy()
    expect(strong[1]).toMatch(/--glass-blur:\s*40px/)
    expect(strong[1]).toMatch(/--glass-saturate:\s*240%/)
    expect(strong[1]).toMatch(/--glass-bg:/)
    const strongDark = css.match(/:root\[data-theme='dark'\]\[data-glass='strong'\]\s*\{([^}]*)\}/)
    expect(strongDark, '缺少深色厚重档').toBeTruthy()
    expect(strongDark[1]).toMatch(/--glass-bg:/)

    // 覆盖块必须在深色主题块之后，否则同特异性会被深色原值压掉
    expect(css.indexOf(":root[data-glass='soft']")).toBeGreaterThan(css.indexOf(":root[data-theme='dark']"))
    expect(css.indexOf(":root[data-glass='strong']")).toBeGreaterThan(css.indexOf(":root[data-theme='dark']"))
  })

  it('默认 standard 沿用 :root 原值，不改变现有观感', () => {
    expect(css).toMatch(/--glass-blur:\s*20px/)
    expect(css).toMatch(/--glass-saturate:\s*190%/)
    const constants = readFileSync('src/utils/constants.js', 'utf8')
    expect(constants).toMatch(/GLASS_LEVELS = \['soft', 'standard', 'strong'\]/)
    expect(constants).toMatch(/DEFAULT_GLASS = 'standard'/)
  })

  it('三档差异拉开：模糊 8 / 20 / 40px、饱和度 150 / 190 / 240%、透明度逐级递进', () => {
    const soft = varsOf(":root[data-glass='soft']")
    const strong = varsOf(":root[data-glass='strong']")
    const base = varsOf(':root')
    const blurOf = (v) => parseFloat(v)
    expect(blurOf(soft['--glass-blur'])).toBeLessThan(blurOf(base['--glass-blur']))
    expect(blurOf(base['--glass-blur'])).toBeLessThan(blurOf(strong['--glass-blur']))
    // 相邻两档至少差 1.25 倍，肉眼能看出通透 / 磨砂 / 厚磨砂
    expect(blurOf(base['--glass-blur']) / blurOf(soft['--glass-blur'])).toBeGreaterThanOrEqual(2)
    expect(blurOf(strong['--glass-blur']) / blurOf(base['--glass-blur'])).toBeGreaterThanOrEqual(2)
    const satOf = (v) => parseFloat(v)
    expect(satOf(soft['--glass-saturate'])).toBeLessThan(satOf(base['--glass-saturate']))
    expect(satOf(base['--glass-saturate'])).toBeLessThan(satOf(strong['--glass-saturate']))
    // 浅色玻璃底透明度：soft < standard < strong，差距 ≥ 0.15
    const alphaOf = (v) => parseColor(v)[3]
    expect(alphaOf(soft['--glass-bg'])).toBeLessThan(alphaOf(base['--glass-bg']) - 0.14)
    expect(alphaOf(base['--glass-bg'])).toBeLessThan(alphaOf(strong['--glass-bg']) - 0.2)
    // 深色厚重档不能用提高白色透明度来冒充「厚」，否则白字对比度被冲掉
    const strongDark = varsOf(":root[data-theme='dark'][data-glass='strong']")
    const darkBg = parseColor(strongDark['--glass-bg'])
    expect(darkBg[3], '深色厚重档应是高不透明度的深色玻璃').toBeGreaterThanOrEqual(0.7)
    expect(Math.max(darkBg[0], darkBg[1], darkBg[2]), '深色厚重档不能是白底').toBeLessThan(80)
  })

  it('厚重档对比度：浅 / 深两套的次级文字对玻璃底（含更实的 -strong 底）都 ≥ 4.5', () => {
    const baseLight = varsOf(':root')
    const baseDark = varsOf(":root[data-theme='dark']")
    const light = { ...baseLight, ...varsOf(":root[data-glass='strong']") }
    const dark = { ...baseDark, ...varsOf(":root[data-theme='dark'][data-glass='strong']") }
    for (const [theme, a, b] of [
      ['浅色', light['--c-bg'], light],
      ['深色', dark['--c-bg'], dark],
    ]) {
      for (const token of ['--c-text-2', '--c-text-3']) {
        const text = parseColor(b[token])
        for (const glassToken of ['--glass-bg', '--glass-bg-strong']) {
          const bg = over(parseColor(b[glassToken]), parseColor(a))
          const ratio = contrast(over(text, bg), bg)
          expect(ratio, `${theme} ${token} on ${glassToken} 仅 ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
        }
      }
      // 主文字与主色在厚重档上也要保持可读（主色文字是链接 / 选中态）
      const text = parseColor(b['--c-text'])
      const bg = over(parseColor(b['--glass-bg']), parseColor(a))
      expect(contrast(over(text, bg), bg), `${theme} 主文字`).toBeGreaterThanOrEqual(7)
    }
  })
})

/**
 * 全局玻璃守卫（2027-01-03，用户：「说明还是有地方没应用到玻璃的风格，比如每个页面的页头」
 * 「有很多卡片和按钮，我看着也没应用到玻璃的感觉」「得确定玻璃质感是全局切换的」）。
 *
 * 守三件事：
 * 1. 页头 / 底栏 / 刷题顶栏 / 吸底操作栏：必须带 inset 玻璃边缘 + 上沿高光 + 模糊，随档位变化；
 * 2. 卡片 / 按钮类表面：必须引用 `--glass-*`（或在其上 color-mix），不许写死固定 blur 数值；
 * 3. 实色 `--c-card` / `--c-bg` 只允许出现在白名单（body、阅读内容区、进度条轨道、小徽标、降级块）。
 */
describe('全局玻璃守卫 · 玻璃质感必须全站生效', () => {
  const files = [...collect(SRC, '.vue'), ...collect(SRC, '.css')]

  /** 剥掉注释与 @supports not (backdrop-filter…) 降级块，只看生效中的规则 */
  function effective(text) {
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, '')
    let out = ''
    let i = 0
    const re = /@supports\s+not\s*\(\(backdrop-filter[^{]*\{/g
    for (;;) {
      re.lastIndex = i
      const m = re.exec(clean)
      if (!m) {
        out += clean.slice(i)
        break
      }
      out += clean.slice(i, m.index)
      let depth = 0
      let j = m.index + m[0].length - 1
      for (; j < clean.length; j++) {
        if (clean[j] === '{') depth++
        else if (clean[j] === '}') {
          depth--
          if (depth === 0) {
            j++
            break
          }
        }
      }
      i = j
    }
    return out
  }

  const byPath = new Map(files.map((f) => [f.replace(/\\/g, '/'), effective(readFileSync(f, 'utf8'))]))

  it('页头 / 底栏 / 刷题顶栏 / 吸底操作栏都带 inset 玻璃边缘 + 上沿高光 + 变量模糊', () => {
    const targets = [
      ['src/components/AppHeader.vue', '.header {'],
      ['src/components/TabBar.vue', '.tabbar {'],
      ['src/views/PracticeView.vue', '.ptop {'],
      ['src/views/PracticeView.vue', '.actions {'],
      ['src/views/QuestionView.vue', '.actions {'],
    ]
    for (const [rel, sel] of targets) {
      const text = byPath.get(rel)
      expect(text, `找不到 ${rel}`).toBeTruthy()
      const start = text.indexOf(sel)
      expect(start, `${rel} 找不到 ${sel}`).toBeGreaterThan(-1)
      const block = text.slice(start, text.indexOf('}', start))
      expect(block, `${rel} ${sel} 缺 --glass- 变量`).toContain('--glass-')
      // 浮动胶囊用 inset 画整圈玻璃边；通栏吸底栏用 border-top，两者都要走 --glass-border
      expect(block, `${rel} ${sel} 缺玻璃描边`).toContain('var(--glass-border)')
      expect(block, `${rel} ${sel} 缺上沿高光`).toContain('inset 0 1px 0 var(--glass-highlight)')
      expect(block, `${rel} ${sel} 的模糊必须走变量`).toMatch(/backdrop-filter:\s*blur\(var\(--glass-blur\)\)/)
    }
  })

  it('卡片 / 按钮类表面都走 --glass-*（或在其上 color-mix），不再写死实色或固定 blur', () => {
    const targets = [
      ['src/assets/styles.css', '.answer__body {'],
      ['src/assets/styles.css', '.btn--plain {'],
      ['src/assets/styles.css', '.btn--ghost {'],
      ['src/assets/styles.css', '.chip {'],
      ['src/components/ChoiceOptions.vue', '.option {'],
      ['src/components/ConfirmDialog.vue', '.confirm-box {'],
      ['src/components/EntryCard.vue', '.review {'],
      ['src/components/UpdateBanner.vue', '.upbanner {'],
      ['src/components/BackToTop.vue', '.totop {'],
      ['src/components/NavChevron.vue', '.nav-chev {'],
      ['src/components/StudyHeatmap.vue', '.heatmap__switch {'],
      ['src/components/AnswerText.vue', '.ans-quote {'],
      ['src/components/AnswerText.vue', '.ans-zoom__bar {'],
      ['src/views/BankView.vue', '.fbar__head {'],
      ['src/views/BankView.vue', '.fbar__body {'],
      ['src/views/BankView.vue', '.fbar__cell {'],
      ['src/views/BankView.vue', '.fbar__body .chip {'],
      ['src/views/PracticeView.vue', '.picker__btn {'],
      ['src/views/PracticeView.vue', '.catbox {'],
      ['src/views/PracticeView.vue', '.cat-chip {'],
      ['src/views/PracticeView.vue', '.ptop__seg {'],
      ['src/views/PracticeView.vue', '.qcard-p__toggle {'],
      ['src/views/PracticeView.vue', '.exit-stat {'],
      ['src/views/PracticeView.vue', '.explain {'],
      ['src/views/PracticeView.vue', '.actions__btn {'],
      ['src/views/PracticeView.vue', '.qstrip__cell {'],
      ['src/views/QuestionView.vue', '.answer-toggle {'],
      ['src/views/QuestionView.vue', '.explain {'],
      ['src/views/QuestionView.vue', '.actions__btn {'],
      ['src/views/WrongView.vue', '.cat {'],
      ['src/views/WrongView.vue', '.domain--open {'],
      ['src/views/FavoritesView.vue', '.cat {'],
      ['src/views/FavoritesView.vue', '.domain--open {'],
      ['src/views/ProfileView.vue', '.field__input {'],
      ['src/views/ProfileView.vue', '.action {'],
      ['src/views/HomeView.vue', '.hero {'],
      ['src/views/MeView.vue', '.profile {'],
      ['src/components/UpdateOverlay.vue', '.upd__box {'],
    ]
    for (const [rel, sel] of targets) {
      const text = byPath.get(rel)
      expect(text, `找不到 ${rel}`).toBeTruthy()
      const start = text.indexOf(sel)
      expect(start, `${rel} 找不到 ${sel}`).toBeGreaterThan(-1)
      const block = text.slice(start, text.indexOf('}', start))
      expect(block, `${rel} ${sel} 未引用 --glass-*`).toContain('--glass-')
    }
    // 任何生效中的规则都不许写死固定像素的 backdrop blur（必须走 var(--glass-blur)）
    const fixed = []
    for (const [rel, text] of byPath) {
      for (const m of text.matchAll(/backdrop-filter:\s*([^;]+)/g)) {
        const value = m[1].trim()
        if (!/^blur\((?:calc\()?var\(--glass-blur\)/.test(value)) fixed.push(`${rel}: ${value}`)
      }
    }
    expect(fixed, `这些地方写死了固定模糊值：\n${fixed.join('\n')}`).toEqual([])
  })

  it('实色 --c-card / --c-bg 只留在白名单（body / 阅读内容区 / 轨道 / 小徽标）', () => {
    const allow = [
      'body',
      'html, body',
      '.ans-table-wrap',
      '.ans-zoom',
      '.bar-row__track',
      '.option__flag',
      '.weak-item__track',
      '.dim-item__track',
      '.weak-item__track, .dim-item__track',
    ]
    const offenders = []
    for (const [rel, text] of byPath) {
      for (const m of text.matchAll(/background(-color)?:\s*var\(--c-(card|bg)\)/g)) {
        const before = text.slice(0, m.index)
        const open = before.lastIndexOf('{')
        // 选择器 = 上一个规则块的 `}` 到本块 `{` 之间（不能把 `;` 当块结束，那会把选择器切没）
        const close = before.lastIndexOf('}')
        const selRaw = before.slice(Math.max(close + 1, before.lastIndexOf('\n', open) + 1), open)
        const sel = selRaw.replace(/\s+/g, ' ').trim()
        if (!allow.includes(sel)) offenders.push(`${rel} :: ${sel || '(未知选择器)'} :: ${m[0]}`)
      }
    }
    expect(offenders, `以下生效规则仍是实色底：\n${offenders.join('\n')}`).toEqual([])
  })
})
