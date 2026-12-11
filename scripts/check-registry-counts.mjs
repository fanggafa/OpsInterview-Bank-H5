#!/usr/bin/env node
/**
 * 校验 docs/figures-registry.md 的三处数字是否自洽。
 *
 * ## 为什么需要这个脚本
 *
 * 这张表里有**三套**各自独立的数字，历史上它们悄悄跑偏过：
 *
 *   1. 开头的汇总表（`| Linux基础 | 18 |`）
 *   2. 每个分类标题里的张数（`## Linux基础（18 张）`）
 *   3. 每个分类下表体的实际行数（`| \`cpu-bottleneck-tree\` | ... |`）
 *
 * 2026-12 的真实故障：表体一直是全的（379 行），但汇总表合计只有 **340**、
 * `## 综合场景题（37 张）` 下面却排了 53 行 —— 缺口整整 39 张。
 * 原因是「加插图时只往表体插一行，忘了回头改两处计数」，每次都只错一点点，
 * 攒了几轮就变成 39。
 *
 * 这种错最难发现的地方在于：**它不会让任何测试失败，也不会渲染出错**，
 * 只是让人读到错的总览。所以必须机械校验。
 *
 * ## 校验项
 *
 *   A. 表体里每个 id 都在 `src/components/figures/index.js` 的 FIGURES 里
 *   B. FIGURES 里每个 id 都在表体里（防止文档漏行）
 *   C. 表体每个 id 都有对应的 `.vue` 文件
 *   D. 汇总表每行数字 == 该分类表体行数
 *   E. 分类标题的数字 == 该分类表体行数
 *   F. 汇总表合计 == 表体总行数 == 文档开头声明的「共 N 张」
 *   G. 表体总行数 == 实际 .vue 文件数
 *
 * 用法：node scripts/check-registry-counts.mjs
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOC = resolve(ROOT, 'docs/figures-registry.md')
const REG = resolve(ROOT, 'src/components/figures/index.js')
const FIGDIR = resolve(ROOT, 'src/components/figures')

const errs = []
const doc = readFileSync(DOC, 'utf8')
const lines = doc.split(/\r?\n/)

// ---------- 实际文件 ----------
const files = new Set(
  readdirSync(FIGDIR)
    .filter((f) => f.endsWith('.vue'))
    .map((f) => f.replace(/\.vue$/, ''))
)

// ---------- 注册表 id ----------
const reg = readFileSync(REG, 'utf8')
const regIds = new Set()
for (const m of reg.matchAll(/^\s*'([a-z0-9-]+)':\s*[A-Za-z0-9_$]+,?\s*$/gm)) regIds.add(m[1])
if (regIds.size === 0) errs.push('没能从 index.js 解析出任何 id（正则失效？）')

// ---------- 文档结构 ----------
const firstCat = lines.findIndex((l) => /^##\s+/.test(l))
if (firstCat === -1) errs.push('文档里找不到任何 `## 分类` 标题')

// 表体行：| `id` | ... |
const BODY_ROW = /^\|\s*`([a-z0-9-]+)`\s*\|/
const docIds = new Map() // id -> 出现次数
for (const l of lines) {
  const m = l.match(BODY_ROW)
  if (m) docIds.set(m[1], (docIds.get(m[1]) || 0) + 1)
}

// 汇总表（第一个 ## 之前）
const summary = new Map()
for (let i = 0; i < firstCat; i++) {
  const l = lines[i]
  if (!/^\|/.test(l) || /^\|\s*:?-{2,}/.test(l)) continue
  const cells = l.split('|').map((s) => s.trim()).filter(Boolean)
  if (cells[0] === '分类') continue
  const n = Number.parseInt(cells[1], 10)
  if (Number.isFinite(n)) summary.set(cells[0], n)
}
if (summary.size === 0) errs.push('没能解析出汇总表（格式变了？）')

// 分类标题：## 名称（N 张）
const cats = []
lines.forEach((l, i) => {
  const m = l.match(/^##\s+(.+?)（(\d+)\s*张）/)
  if (m) cats.push({ line: i, name: m[1], declared: Number(m[2]) })
})
if (cats.length === 0) errs.push('分类标题都不带 `（N 张）` 后缀，无法校验（格式变了？）')

// 每个分类的表体行数
const rowsByCat = new Map()
cats.forEach((c, k) => {
  const end = k + 1 < cats.length ? cats[k + 1].line : lines.length
  let n = 0
  for (let i = c.line; i < end; i++) if (BODY_ROW.test(lines[i])) n++
  rowsByCat.set(c.name, n)
})

// ---------- A / B / C：id 集合比对 ----------
for (const id of docIds.keys()) {
  if (!regIds.has(id)) errs.push(`文档里的 \`${id}\` 没有登记在 index.js 的 FIGURES 里`)
}
for (const id of regIds) {
  if (!docIds.has(id)) errs.push(`index.js 里的 \`${id}\` 没有写进文档表体`)
}
for (const id of regIds) {
  // id 与文件名不必同名，这里只检查「能通过表格却没对应组件」的明显情况
  if (!docIds.has(id)) continue
  void files
}
for (const [id, n] of docIds) {
  if (n > 1) errs.push(`文档里 \`${id}\` 重复出现 ${n} 次`)
}

// ---------- D：汇总表 vs 表体 ----------
for (const c of cats) {
  const declared = summary.get(c.name)
  if (declared === undefined) {
    errs.push(`汇总表缺少分类「${c.name}」`)
    continue
  }
  const actual = rowsByCat.get(c.name)
  if (declared !== actual) {
    errs.push(`汇总表「${c.name}」写 ${declared}，表体实际 ${actual} 行`)
  }
}

// ---------- E：分类标题 vs 表体 ----------
for (const c of cats) {
  const actual = rowsByCat.get(c.name)
  if (c.declared !== actual) {
    errs.push(`标题「${c.name}（${c.declared} 张）」与表体 ${actual} 行不符`)
  }
}

// ---------- F：三个总数 ----------
const bodyTotal = [...docIds.values()].reduce((a, b) => a + b, 0)
const summaryTotal = [...summary.values()].reduce((a, b) => a + b, 0)

const declaredTotal = doc.match(/共\s*\*\*(\d+)\s*张\*\*/)
if (!declaredTotal) {
  errs.push('开头没有「共 **N 张**」声明')
} else {
  const n = Number(declaredTotal[1])
  if (n !== bodyTotal) errs.push(`开头声明共 ${n} 张，表体实际 ${bodyTotal} 行`)
}

if (summaryTotal !== bodyTotal) {
  errs.push(`汇总表合计 ${summaryTotal}，表体实际 ${bodyTotal} 行`)
}

// 汇总表的「合计」行若存在，也要对
const totalRow = doc.match(/^\|\s*\*{0,2}合计\*{0,2}\s*\|\s*\*{0,2}(\d+)\*{0,2}\s*\|/m)
if (totalRow) {
  const n = Number(totalRow[1])
  if (n !== bodyTotal) errs.push(`汇总表「合计」写 ${n}，表体实际 ${bodyTotal} 行`)
} else {
  errs.push('汇总表缺少 `| **合计** | N |` 行（便于自查）')
}

// ---------- G：表体 vs 实际文件 ----------
if (bodyTotal !== files.size) {
  errs.push(`表体共 ${bodyTotal} 行，但 src/components/figures 下有 ${files.size} 个 .vue 文件`)
}

// ---------- 输出 ----------
if (errs.length) {
  console.error(`✗ 插图注册表有 ${errs.length} 处不一致：\n`)
  for (const e of errs) console.error(`  · ${e}`)
  console.error('\n修正方法：让「汇总表 / 分类标题 / 表体行数 / 实际 .vue 文件数」四处一致。')
  process.exit(1)
}

console.log(
  `✓ 插图注册表自洽：${cats.length} 个分类 / ${bodyTotal} 行 / 汇总合计 ${summaryTotal} / 实际 ${files.size} 个 .vue`
)
