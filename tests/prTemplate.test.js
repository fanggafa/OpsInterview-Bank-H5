import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * PR 模板的**分类完整性**守卫。
 *
 * ## 为什么需要
 *
 * 2026-12 用户开 PR 时截图问「这块模板也应该要优化下了」：
 * 那是个**删功能**的 PR（间隔复习整条下线），类型明明是 `refactor`，
 * 但模板的「类型」区里只有 6 项 —— `功能新增 / Bug 修复 / 题库内容 /
 * 样式布局 / 文档 / 工程配置`，没有 `refactor`。
 * 于是他只能勾「功能新增」，勾了个错的。
 *
 * 根因不是排版，而是**模板和 `docs/versioning.md` 各有一套分类**：
 * 文档里是 9 种分支前缀（决定版本位），模板里是 6 个手写的中文标签。
 * 两套并存时没人会觉得需要同步，于是差了三类（`refactor` / `perf` / `test`）。
 *
 * 所以这个文件守的不是「模板里有哪几行字」，而是
 * **模板的 `类型` 区必须与文档中的前缀一一对应**。
 * 加一种分支前缀却忘了加模板项，这里会红。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

const TEMPLATE = read('.github/pull_request_template.md')
const VERSIONING = read('docs/versioning.md')

/** 取模板里 `## 类型` 到下一个 `##` 之间的内容 */
function typeSection(md) {
  const start = md.indexOf('\n## 类型')
  if (start < 0) throw new Error('模板里找不到 `## 类型` 区')
  const rest = md.slice(start)
  const end = rest.indexOf('\n## ', 1)
  return end < 0 ? rest : rest.slice(0, end)
}

/** `docs/versioning.md` §2.2 表格里的分支前缀（`feat` / `fix` / …） */
function documentedPrefixes(md) {
  // 只扫 §2.2 那一节的表格，避免命中别处的行内代码
  const start = md.indexOf('### 2.2')
  if (start < 0) throw new Error('versioning.md 里找不到 §2.2')
  const rest = md.slice(start)
  const end = rest.indexOf('\n### ', 1)
  const section = end < 0 ? rest : rest.slice(0, end)
  return [...section.matchAll(/^\|\s*`([a-z]+)\/`/gm)].map((m) => m[1])
}

describe('PR 模板 · 类型区', () => {
  it('模板类型项与 versioning.md §2.2 的前缀完全一致', () => {
    const documented = documentedPrefixes(VERSIONING)
    /**
     * 这条先自检文档解析成功：若哪天改了表格写法导致解析为空，
     * 下面的 `toEqual([])` 反而会「通过」—— 那是最坏的假绿。
     */
    expect(documented.length, 'versioning.md §2.2 的前缀没解析出来').toBeGreaterThan(5)

    const inTemplate = [...typeSection(TEMPLATE).matchAll(/^- \[ \] `([a-z]+)`/gm)].map(
      (m) => m[1]
    )

    expect(inTemplate.sort()).toEqual([...documented].sort())
  })

  it('每一项都标注了它对应的版本位', () => {
    /**
     * 类型决定版本位（`feat` → MINOR，其余 → PATCH），
     * 这是开 PR 的人当下唯一需要知道的信息 —— 写在旁边可以省掉一次翻文档。
     */
    const items = typeSection(TEMPLATE).match(/^- \[ \] .+$/gm) || []
    expect(items.length).toBeGreaterThan(5)
    for (const line of items) {
      expect(line, `这一项没写版本位：${line}`).toMatch(/（(MINOR|PATCH|MAJOR)）/)
    }
  })

  it('只有 feat 是 MINOR，其余都是 PATCH', () => {
    /**
     * 与 `scripts/next-version.mjs` 的 `bumpOfCommit()` 同口径。
     * 模板若把某个 PATCH 类型标成 MINOR，会让人误以为这次要升次版本号。
     */
    const items = typeSection(TEMPLATE).match(/^- \[ \] .+$/gm) || []
    for (const line of items) {
      const type = line.match(/`([a-z]+)`/)[1]
      const bump = line.match(/（(MINOR|PATCH|MAJOR)）/)[1]
      expect(bump, `${type} 的版本位标错了`).toBe(type === 'feat' ? 'MINOR' : 'PATCH')
    }
  })
})

describe('PR 模板 · 板块齐全', () => {
  it('五个板块都在，且顺序稳定', () => {
    const heads = TEMPLATE.match(/^## .+$/gm) || []
    expect(heads.map((h) => h.replace(/^##\s*/, ''))).toEqual([
      '改动说明',
      '类型',
      '影响范围',
      '自查清单',
      '截图（UI 改动必填）',
    ])
  })

  it('改动说明的占位注释还在（pr-url.mjs 靠它定位）', () => {
    /**
     * `scripts/pr-url.mjs --with-body` 用这条注释当锚点替换正文。
     * 它一消失，脚本会直接报错退出 —— 但那是运行时才发现的，
     * 这里提前拦下。
     */
    expect(TEMPLATE).toContain('<!-- 这个 PR 做了什么，为什么做')
  })

  /**
   * 剥掉 HTML 注释（模拟 `pr-url.mjs --with-body` 的清洗步骤）
   * @param {string} md
   * @returns {string}
   */
  const stripComments = (md) => md.replace(/<!--[\s\S]*?-->\n?/g, '')

  it('剥掉注释后，没有任何板块是空的', () => {
    /**
     * ## 这条守的是什么（2026-12 真踩过）
     *
     * 第一版优化里，「影响范围」整节只有一行 HTML 注释：
     *
     *     ## 影响范围
     *     <!-- 涉及哪些页面 / 模块 -->
     *
     * 我以为写清了提示就没问题 —— 但注释**在成品里是不可见的**。
     * 用户截图里的「影响范围」就是一整片空白：标题下面什么都没有。
     * 而 `--with-body` 会剥掉注释，渲染结果里那一节同样只剩个标题。
     *
     * 占位内容必须**肉眼可见**（引用块 / 提示行），
     * 否则「没填」和「没有这一节」在成品里长得一模一样，
     * 没人会发现自己漏了。
     */
    const cleaned = stripComments(TEMPLATE)

    /**
     * 「改动说明」是唯一合法的空节：它的内容由**提交者当下填写**
     * （`pr-url.mjs --desc` 或网页上直接敲），模板里本就该只放锚点。
     * 其余板块的提示都常驻可见，只有这一节靠占位注释。
     */
    const MAY_BE_EMPTY = new Set(['改动说明'])

    // 按 `## ` 切开，逐节看正文有没有非空内容
    const parts = cleaned.split(/^##\s*/m).slice(1)
    expect(parts.length).toBe(5)

    for (const part of parts) {
      const nl = part.indexOf('\n')
      const title = (nl < 0 ? part : part.slice(0, nl)).trim()
      const body = (nl < 0 ? '' : part.slice(nl)).trim()
      if (MAY_BE_EMPTY.has(title)) continue
      expect(body.length, `「${title}」剥掉注释后是空的`).toBeGreaterThan(0)
    }
  })
})

describe('PR 模板 · 自查清单', () => {
  const list = () => TEMPLATE.match(/^- \[ \] .+$/gm) || []

  it('包含「跑过 npm run verify」这一条', () => {
    expect(list().some((l) => l.includes('npm run verify'))).toBe(true)
  })

  it('包含版本号推进这一条', () => {
    /**
     * 2026-12 加：本仓库是「一次 PR 合并 = 一次发布」，
     * 忘推进版本号会让两个发布共用同一个版本 —— 正是 versioning.md §1.3 要防的。
     */
    expect(list().some((l) => l.includes('next-version'))).toBe(true)
  })

  it('模板里没有任何预勾选项', () => {
    /**
     * 预勾选等于替提交者做决定。尤其是 `npm run verify` —— 没跑就绿着，
     * 这道自查就彻底失效了。`tests/pr-url.test.js` 也守同一条。
     */
    expect(TEMPLATE).not.toMatch(/- \[x\]/i)
  })
})
