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

// ---------- 填充模板 ----------
const template = readFileSync(TEMPLATE, 'utf8')
const PLACEHOLDER = '<!-- 这个 PR 做了什么，为什么做 -->'

if (!template.includes(PLACEHOLDER)) {
  console.error('模板里的「改动说明」占位注释不见了，请检查 ' + TEMPLATE)
  process.exit(1)
}

// 只替换占位注释，其余板块（类型 / 影响范围 / 自查清单 / 截图）逐字保留，
// 勾选项一律留空 —— 由提交者自己勾。
let body = template.replace(PLACEHOLDER, desc.trim())

// 清掉剩下的 HTML 注释：它们渲染时本来就不可见，但每条约 100 字符，
// 编码进 URL 后要占 3 倍长度。去掉后可见格式一个字符都不变。
body = body.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/\n{3,}/g, '\n\n').trim()

const url =
  `${REPO}/compare/main...${encodeURIComponent(branch)}` +
  `?expand=1&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`

console.log(url)
console.error(`\n分支: ${branch}`)
console.error(`标题: ${title}`)
console.error(`URL 长度: ${url.length}`)
if (url.length > 7000) {
  console.error('⚠ 链接偏长，部分聊天工具可能截断；可改用 --desc 精简说明')
}
