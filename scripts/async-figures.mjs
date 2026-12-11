#!/usr/bin/env node
/**
 * 把 `src/components/figures/index.js` 里的同步 import 改写成异步组件。
 *
 * 为什么要这个脚本：注册表有 379 张图，手改 379 行既慢又容易漏；
 * 而且这已经做过一次（2026-10 的 stash），说明**以后还会再加图**，
 * 需要一条可重复执行的通道，而不是一次性手工 patch。
 *
 * 为什么必须幂等：上次洗牌脚本就是吃了「不幂等」的亏 —— 重跑把结果又打乱了。
 * 这个脚本的做法是「解析现有文件 → 重建登记块」，无论原文是同步还是异步，
 * 解析出来的 (id, 组件名) 都一样，所以重跑结果恒定；再跑一次只会打印「无需改动」。
 *
 * 用法：
 *   node scripts/async-figures.mjs          # 试运行，只报告
 *   node scripts/async-figures.mjs --write  # 落盘
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = resolve(ROOT, 'src/components/figures/index.js')
const WRITE = process.argv.includes('--write')

const src = readFileSync(TARGET, 'utf8')

// ---- 1. 解析：同步 import / 异步 loader / 登记表三种来源都要兼容 ----
const fileOf = new Map() // 组件名 -> 文件名

// 同步写法：import Foo from './Foo.vue'
for (const m of src.matchAll(/^import\s+([A-Za-z0-9_$]+)\s+from\s+'\.\/([^']+\.vue)'$/gm)) {
  fileOf.set(m[1], m[2])
}

// 异步写法：const Foo = defineAsyncComponent({ loader: () => import('./Foo.vue'), ... })
for (const m of src.matchAll(
  /^const\s+([A-Za-z0-9_$]+)\s*=\s*defineAsyncComponent\(\{[\s\S]*?import\('\.\/([^']+\.vue)'\)[\s\S]*?\}\)$/gm
)) {
  fileOf.set(m[1], m[2])
}

// 登记表条目：'some-id': SomeComponent,
const entries = []
for (const m of src.matchAll(/^\s*'([a-z0-9-]+)':\s*([A-Za-z0-9_$]+),\s*$/gm)) {
  entries.push([m[1], m[2]])
}

if (!entries.length) {
  console.error('✗ 没解析出任何登记项，文件结构可能变了，中止')
  process.exit(1)
}

const missing = entries.filter(([, comp]) => !fileOf.has(comp))
if (missing.length) {
  console.error('✗ 这些登记项找不到对应的 .vue 文件：')
  for (const [id, comp] of missing.slice(0, 10)) console.error(`   ${id} -> ${comp}`)
  process.exit(1)
}

// 去重检查（同一个 id 登记两次会让后者静默覆盖前者）
const seen = new Set()
const dup = entries.filter(([id]) => (seen.has(id) ? true : (seen.add(id), false)))
if (dup.length) {
  console.error(`✗ 登记表里有重复 id：${dup.map((d) => d[0]).join(', ')}`)
  process.exit(1)
}

console.log(`解析到 ${fileOf.size} 个组件、${entries.length} 条登记`)

// ---- 2. 重建文件 ----
const HEADER = `/**
 * 插图注册表：把答案里的 [[图:id]] 映射到内联 SVG 组件。
 *
 * 为什么用内联 SVG 而不是图片文件：
 * - 零额外请求、可离线、随主题自动变色（用 currentColor 与 --fig-* 变量）
 * - 不引入 v-html，标记只认白名单 id，避免 XSS
 *
 * ## 为什么是「异步组件」
 *
 * 这里共 ${entries.length} 张图。早先是 379 条**同步** \`import\`，Rollup 会把它们
 * 全部塞进同一个共享 chunk —— 实测产出 \`gestures-*.js\` **1293.9 KB**，
 * 占全部 JS（1522 KB）的 **85%**，而且被首屏同步依赖：
 * 用户只想看一道题，却要先下完 379 个 SVG。
 *
 * 改成 \`defineAsyncComponent\` 后每张图是**独立 chunk**，只有真正渲染某个 id 时
 * 才去加载它（同一张图第二次渲染会走缓存）。代价是首次渲染某张图多一次
 * 几十毫秒的请求，换来首屏少下 1 MB 以上 —— 这个交换非常划算。
 *
 * \`suspensible: false\` 是刻意的：让异步组件不要挂到上层 \`<Suspense>\` 上，
 * 否则一张图没加载完会把整页内容一起挂起（白屏），而这里只该图自己占位。
 *
 * 新增插图：在 figures/ 下加一个 .vue 组件，然后在下面登记一行。
 * **不要手写这一大段** —— 跑 \`node scripts/async-figures.mjs --write\` 重新生成。
 * 注意：id 一经使用就不要改名（题库里的 [[图:id]] 会失效），
 *       tests/figures.test.js 会校验「所有引用的 id 都已注册」。
 */
import { defineAsyncComponent } from 'vue'

`

const decls = []
const seenComp = new Set()
for (const [, comp] of entries) {
  if (seenComp.has(comp)) continue
  seenComp.add(comp)
  decls.push(
    `const ${comp} = defineAsyncComponent({\n  loader: () => import('./${fileOf.get(comp)}'),\n  suspensible: false,\n})`
  )
}

const table = entries.map(([id, comp]) => `  '${id}': ${comp},`).join('\n')

const FOOTER = `

/**
 * 按 id 取组件。
 *
 * 返回的是 \`defineAsyncComponent\` 包出来的**组件定义**，不是实例；
 * 调用方直接 \`<component :is="comp" />\` 即可，加载与占位由 Vue 负责。
 *
 * @param {string} id
 * @returns {object|null} 未注册返回 null（调用方应回退成纯文本标记）
 */
export function getFigure(id) {
  return FIGURES[id] || null
}
`

const next = `${HEADER}${decls.join('\n')}\n\nexport const FIGURES = {\n${table}\n}${FOOTER}`

// ---- 3. 幂等判断 ----
if (next === src) {
  console.log('✓ 已经是异步形态且内容一致，无需改动')
  process.exit(0)
}

const before = src.split('\n').length
const after = next.split('\n').length
console.log(`行数：${before} → ${after}`)

if (!WRITE) {
  console.log('\n（试运行，未写盘。加 --write 落盘）')
  process.exit(0)
}

writeFileSync(TARGET, next, 'utf8')
console.log('✓ 已写 src/components/figures/index.js')
console.log('\n下一步：npm run verify')
