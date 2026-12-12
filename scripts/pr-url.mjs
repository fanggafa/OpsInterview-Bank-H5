#!/usr/bin/env node
/**
 * 生成「标题 + 改动说明已填、其余原样」的 GitHub 新建 PR 链接。
 *
 * ## 为什么需要它
 *
 * 本机没有 `gh` CLI 也没有 token，PR 只能由人点链接创建。
 * 但 GitHub 的 `compare/...?expand=1` 有两个细节：
 *
 *   - 不带 `&body=` → GitHub 自动把 `.github/pull_request_template.md` 填进正文
 *   - 带 `&body=`   → **整段覆盖模板**，模板里的板块和勾选项全没了
 *
 * 所以想「预填改动说明、同时保留模板」就只有一个办法：
 * 把模板原文放进 `body`，只替换「改动说明」那一节。
 *
 * 关键点：**模板从文件里实时读取**，脚本里不复制一份。
 * 否则模板一改、脚本里的副本就悄悄过时了（这类重复内容本仓库栽过好几次）。
 *
 * ## 用法
 *
 *   node scripts/pr-url.mjs --title "docs: 修 xxx" --desc "一句话说明"
 *   node scripts/pr-url.mjs --title "..." --desc-file 说明.txt
 *   node scripts/pr-url.mjs --title "..." --desc "..." --branch docs/xxx
 *
 * 默认分支取当前 git 分支，基线固定 `main`。
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = resolve(ROOT, '.github/pull_request_template.md')
const REPO = 'https://github.com/fanggafa/OpsInterview-Bank-H5'

// ---------- 参数 ----------
const argv = process.argv.slice(2)
function arg(name) {
  const i = argv.indexOf('--' + name)
  return i !== -1 && argv[i + 1] ? argv[i + 1] : null
}

const title = arg('title')
if (!title) {
  console.error('缺少 --title')
  process.exit(1)
}

let desc = arg('desc')
if (!desc) {
  const f = arg('desc-file')
  if (f) desc = readFileSync(resolve(process.cwd(), f), 'utf8').trim()
}
if (!desc) {
  console.error('缺少 --desc 或 --desc-file')
  process.exit(1)
}

const branch =
  arg('branch') ||
  execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim()

/**
 * 把改动说明填进模板的「改动说明」板块，并剥掉所有占位注释。
 *
 * ## 为什么不再按字面量找占位注释
 *
 * 早先这里写着 `PLACEHOLDER = '<!-- 这个 PR 做了什么，为什么做 -->'`，
 * 然后 `template.includes(PLACEHOLDER)` 判断模板有没有被改坏。
 * 结果是**模板文案一改，脚本就报「占位注释不见了」并退出** ——
 * 2026-12 优化模板时立刻踩到：只是把占位注释写详细了一点，脚本就崩了。
 *
 * 那其实是在用字面量当结构，而那两处内容本来就不该有耦合关系
 * （脚本只关心「改动说明这一节到哪结束」，不关心注释里写了什么）。
 *
 * 现在改成按**板块标题**定位：找到 `## 改动说明`，正文填到下一个 `##` 之前。
 * 标题是板块的结构标识，本来就该稳定；注释只是给人看的提示。
 *
 * @param {string} template 模板原文
 * @param {string} description 改动说明
 * @returns {string}
 */
function fillDesc(template, description) {
  const HEAD = /^##\s*改动说明\s*$/m
  const m = template.match(HEAD)
  if (!m) {
    console.error('模板里找不到 `## 改动说明` 板块，请检查 ' + TEMPLATE)
    process.exit(1)
  }

  const startOfBody = m.index + m[0].length
  const rest = template.slice(startOfBody)
  const nextHead = rest.search(/^##\s/m)
  const tail = nextHead < 0 ? '' : rest.slice(nextHead)

  let body =
    template.slice(0, startOfBody) +
    '\n\n' +
    description.trim() +
    '\n\n' +
    tail

  // 其余板块里的占位注释仍然剥掉（它们只是提示，进 PR 正文是噪音）
  body = body.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/\n{3,}/g, '\n\n').trim()
  return body
}

// ---------- 生成链接 ----------
//
// 这里有个**无法绕过**的取舍，先说清楚：
//
//   带 `&body=`  → 能预填改动说明，但模板 400 字编码后必然 2000+ 字符，链接极长
//   不带 `&body=` → 链接短（标题 100 字左右），正文由 GitHub 自动填模板
//
// 两者不可兼得。默认选**短链接**：链接是拿来点的，不是拿来读的；
// 改动说明单独打印成文本块，复制一下比对着 3000 字符的链接找光标现实得多。
//
// 确实需要一条链接带走全部内容时，加 --with-body。
const withBody = argv.includes('--with-body')

let url = `${REPO}/compare/main...${encodeURIComponent(branch)}?expand=1&title=${encodeURIComponent(title)}`

if (withBody) {
  const template = readFileSync(TEMPLATE, 'utf8')
  const body = fillDesc(template, desc)
  url += `&body=${encodeURIComponent(body)}`
}

console.log(url)
console.error(`\n分支: ${branch}`)
console.error(`URL 长度: ${url.length}`)

if (!withBody) {
  console.error('\n--- 改动说明（复制后贴到 PR 正文的「改动说明」节）---')
  console.error(desc.trim())
  console.error('--- 结束 ---')
  console.error('\n正文的其余板块由 GitHub 自动填模板，勾选项自己勾。')
}
