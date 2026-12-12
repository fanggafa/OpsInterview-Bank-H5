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
 * `--fig-card` / `--fig-node-card` / `--fig-c-text` 应当由
 * `styles.css` 的 `--fig-*` 色板提供（那里已有 `--fig-bg` / `--fig-stroke`
 * / `--fig-node-a..d` / `--fig-text` / `--fig-muted`），但这三个漏了。
 *
 * 影响：图解里用它们画的矩形/文字，在浅色和深色下都**取不到颜色**，
 * SVG 的 `fill` 解析失败时退成黑色或透明 —— 具体是「一块突兀的黑」
 * 还是「什么都没有」取决于属性类型，反正都不是设计想要的。
 *
 * 这次先**如实记录**而不是顺手补：补变量会改变 6 个图解的视觉，
 * 属于「内容/视觉」改动，应当单独一次提交并逐一目视确认，
 * 不该混在「岗位方向专题」这个功能 PR 里偷偷改掉别人的图。
 */
const KNOWN_OPEN = new Set(['--fig-card', '--fig-node-card', '--fig-c-text'])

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
