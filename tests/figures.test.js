import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FIGURES, getFigure } from '@/components/figures'

/**
 * 插图注册表与题库引用的一致性校验。
 *
 * 背景：答案里用 [[图:id]] 引用插图，id 必须在 FIGURES 里注册。
 * 一旦拼错（比如 [[图:raid-level]] 少个 s），
 * 答案里就会原样显示这段标记 —— 用户看到「[[图:xxx]]」这种诡异文字。
 *
 * 所以这里从题库里把所有被引用的 id 抽出来，逐个比对注册表。
 */

const QUESTIONS = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/questions.json'), 'utf8')
)

/** 从题库里抽出所有被引用的图 id 及引用它的题号 */
function collectFigureRefs() {
  const refs = new Map() // id -> [questionId, ...]
  for (const q of QUESTIONS) {
    // 图可能出现在 answer（简答题）或 explanation（选择题，answer 是选项数组）
    const fields = [
      Array.isArray(q.answer) ? q.answer.join(' ') : String(q.answer || ''),
      String(q.explanation || ''),
    ]
    for (const text of fields) {
      const matches = text.match(/\[\[图:[a-z0-9-]+\]\]/g) || []
      for (const m of matches) {
        const id = m.slice('[[图:'.length, -2)
        if (!refs.has(id)) refs.set(id, [])
        refs.get(id).push(q.id)
      }
    }
  }
  return refs
}

describe('插图注册表', () => {
  it('getFigure 对已注册 id 返回组件，对未知 id 返回 null', () => {
    expect(getFigure('raid-levels')).toBeTruthy()
    expect(getFigure('no-such-figure')).toBeNull()
  })

  it('注册表至少有 10 个插图（覆盖主要知识域）', () => {
    expect(Object.keys(FIGURES).length).toBeGreaterThanOrEqual(10)
  })
})

/**
 * 首屏性能守卫。
 *
 * ## 背景：379 张图同步 import 曾让首屏多下 1.2 MB
 *
 * 2026-12 实测：注册表里 379 条**同步** `import` 被 Rollup 塞进同一个共享 chunk，
 * 产出 `gestures-*.js` **1293.9 KB**，占全部 JS 的 85%，且被首屏同步依赖 ——
 * 用户只想看一道题，却要先下完 379 个 SVG。
 *
 * 改成 `defineAsyncComponent` 后每张图是独立 chunk（平均 3.5 KB，用到才下），
 * 该 chunk 降到 96.1 KB，首屏 JS 从 ~1428 KB 降到 ~232 KB（-84%）。
 *
 * 这个测试盯住两件事，防止有人「顺手改回同步 import」把性能吃回去：
 * 1. 注册表里不允许出现同步的 `import X from './X.vue'`
 * 2. 抽查若干 id，取到的必须是异步组件（带 `__asyncLoader`）
 */
describe('插图必须保持异步加载（首屏性能守卫）', () => {
  const indexSrc = readFileSync(
    resolve(process.cwd(), 'src/components/figures/index.js'),
    'utf8'
  )

  it('不存在「同步 import .vue 组件」的写法', () => {
    const syncImports = indexSrc.match(/^import\s+[A-Za-z0-9_$]+\s+from\s+'\.\/[^']+\.vue'$/gm)
    expect(syncImports, '发现同步 import 的 .vue 组件，会让全部图解重新打进入口 chunk').toBeNull()
  })

  it('每张图都用 defineAsyncComponent 懒加载', () => {
    const decls = indexSrc.match(/defineAsyncComponent\(/g) || []
    expect(decls.length).toBeGreaterThanOrEqual(Object.keys(FIGURES).length)
  })

  it('抽查：取到的是异步组件而不是已解析的同步组件', () => {
    for (const id of ['raid-levels', 'tcp-handshake', 'dns-resolve']) {
      const comp = getFigure(id)
      expect(comp, `${id} 未注册`).toBeTruthy()
      // defineAsyncComponent 返回的包装对象才有 __asyncLoader
      expect(typeof comp.__asyncLoader, `${id} 不是异步组件`).toBe('function')
    }
  })

  it('异步组件不挂到上层 Suspense（否则一张图没加载完会整页白屏）', () => {
    expect(indexSrc).toMatch(/suspensible:\s*false/)
  })
})

describe('题库里的图引用全部有效', () => {
  const refs = collectFigureRefs()

  it('至少有一批题目用到了插图', () => {
    expect(refs.size).toBeGreaterThan(0)
  })

  it('每个被引用的 id 都已在 FIGURES 中注册（防止拼错导致原样显示标记）', () => {
    const missing = []
    for (const [id, ids] of refs) {
      if (!FIGURES[id]) missing.push(`${id}（被题目 ${ids.join(',')} 引用）`)
    }
    expect(missing).toEqual([])
  })

  it('每个已注册的插图都至少被一题用到（避免死代码）', () => {
    const unused = Object.keys(FIGURES).filter((id) => !refs.has(id))
    expect(unused).toEqual([])
  })

  it('题目里不存在格式错误的图标记（如缺少右括号）', () => {
    const bad = []
    for (const q of QUESTIONS) {
      // 两个字段都要检查（选择题的图在 explanation 里）
      const fields = [
        Array.isArray(q.answer) ? q.answer.join(' ') : String(q.answer || ''),
        String(q.explanation || ''),
      ]
      for (const text of fields) {
        const opens = (text.match(/\[\[图:/g) || []).length
        const valids = (text.match(/\[\[图:[a-z0-9-]+\]\]/g) || []).length
        if (opens !== valids) bad.push(q.id)
      }
    }
    expect(bad).toEqual([])
  })
})
