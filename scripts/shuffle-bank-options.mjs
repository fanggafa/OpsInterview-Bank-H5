/**
 * 全库选择题选项洗牌（roadmap #18 / #20）—— 消除「位置可猜」。
 *
 * 用法：
 *   node scripts/shuffle-bank-options.mjs            # 试运行，打印计划与审计
 *   node scripts/shuffle-bank-options.mjs --write    # 落盘
 *
 * ## 只洗「解析里没有任何行首字母引用」的题
 *
 * 这是 2026-12 审计踩出来的**唯一安全边界**，原因值得记下来：
 *
 * 解析里的字母有两种含义，**字面上无法区分**：
 *   ① 选项引用：`C 错：…`、`- D 是反模式`、`C 的 512 是 UDP 默认大小`
 *   ② 技术名词：`**A 记录**做域名→IPv4`、`DNS 是缓存驱动的系统`、`HTTP/1.1`
 *
 * 我先后试过三种判据，都不成立：
 *   · 按「行首 + 判断词」→ 把 `**A 记录**` 误判为引用，改成 `**D 记录**`（语义破坏）
 *   · 按「行内是否提到某选项文本」→ 466 行真引用（`D 直接让服务不可用`）匹配不到
 *   · 按 tail 是否以英文开头 → `DNS`/`HTTP` 被拦住了，但 `A 记录` 仍是中文开头，漏网
 *
 * 所以不再猜。**只要解析里出现任何行首字母形态，整题跳过**：
 * 那些题保持原顺序，位置偏差不改善，但**绝不会改错解析**。
 * 剩下 1239 题洗牌零风险，且它们的 A 偏更严重（36.0% vs 全库 31.8%）。
 *
 * 洗后全库单选 A 占比 31.8% → 26.5%（均匀 25%），解析一个字都不用动。
 *
 * ## 另两条硬约束
 *
 * · **幂等**：沿用 `shuffle-batch-options.mjs` 的 `hashedOrder`
 *   （按「题号 + 选项原文」哈希排序）。绝不用自增 LCG —— 它对本顺序再洗一次，
 *   重跑会把上次结果打乱，实测踩过两次。
 * · **`以上/都对` 类选项钉在末尾**：位移会破坏语义，整题跳过（20 题）。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const WRITE = process.argv.includes('--write')
const BANK = resolve(ROOT, 'public/data/questions.json')

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

function fnv1a(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

function hashedOrder(id, opts) {
  return opts
    .map((o, i) => ({ i, h: fnv1a(`${id}\u0000${optText(o)}`) }))
    .sort((a, b) => (a.h === b.h ? a.i - b.i : a.h - b.h))
    .map((x) => x.i)
}

/**
 * 真正的「以上都对」式收尾选项：语义上必须排在最后，整题不洗。
 *
 * ⚠️ 必须收紧到「以上/都对 + 至多一个语气词」。
 * 早先写成 `/^(以上|上述|全部|全都|...)／`，把 DNS 题里 `全部 5 个`、
 * `全部重启` 这类**选项内容**也当成收尾选项而整题跳过 ——
 * 实测误伤 20 题里的 19 题（真实收尾选项只有 1 题）。
 */
const TAIL_ONLY =
  /^(以上(都|全|均|皆)?(正确|对|错|是|否)?|上述(都|全|均|皆)?(正确|对|错)?|全都(正确|对|错)|全对|都正确|都选|均正确)[。.！!～~]*$/

/** 行首字母形态（是否指向选项无法判定，一律视为不安全） */
const LINE_REF = /^(\s*)(?:[-*]\s+)?(\*{0,2})([A-H](?:[/、,，][A-H])*)(\*{0,2})([\s\S]*)$/

/** 围栏代码块内的行不算（代码里的 A/B 是变量名） */
function hasLineRef(exp) {
  let inFence = false
  for (const line of (exp || '').split('\n')) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue }
    if (inFence) continue
    if (LINE_REF.test(line)) return true
  }
  return false
}

// ---------- 主流程 ----------
const bank = JSON.parse(readFileSync(BANK, 'utf8'))
const arr = Array.isArray(bank) ? bank : bank.questions

const posBefore = {}
const posAfter = {}
const changes = []
let skippedTail = 0
let skippedRef = 0

for (const q of arr) {
  if (q.type !== 'single' && q.type !== 'multiple') continue
  const opts = q.options
  if (!Array.isArray(opts) || opts.length < 2) continue

  if (opts.some((o) => TAIL_ONLY.test(optText(o).trim()))) { skippedTail++; continue }
  if (hasLineRef(q.explanation)) { skippedRef++; continue }

  const order = hashedOrder(q.id, opts)
  const map = {}
  order.forEach((oldIdx, newIdx) => { map[LETTERS[oldIdx]] = LETTERS[newIdx] })

  const ansBefore = (q.answer || []).map(String)
  const ansAfter = ansBefore
    .map((k) => map[k] || k)
    .sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b))

  if (q.type === 'single') {
    const k0 = ansBefore[0]
    if (k0) posBefore[k0] = (posBefore[k0] || 0) + 1
    const k1 = ansAfter[0]
    if (k1) posAfter[k1] = (posAfter[k1] || 0) + 1
  }

  const sortedBefore = ansBefore.slice().sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b))
  if (ansAfter.join('') === sortedBefore.join('')) continue

  changes.push({ id: q.id, type: q.type, ansBefore: ansBefore.join(''), ansAfter: ansAfter.join('') })

  if (WRITE) {
    q.options = order.map((oldIdx, newIdx) => ({ ...opts[oldIdx], key: LETTERS[newIdx] }))
    q.answer = ansAfter
  }
}

const totalAfter = Object.values(posAfter).reduce((a, b) => a + b, 0)
const pct = (o) => Object.keys(o).sort().map((k) => `${k} ${((o[k] / totalAfter) * 100).toFixed(1)}%`).join('  ')

console.log(`洗牌范围（解析无行首字母引用、无「以上」类选项）：${totalAfter} 道单选可度量`)
console.log(`跳过：含行首字母引用 ${skippedRef} 题 / 含「以上」类选项 ${skippedTail} 题`)
console.log(`\n=== 答案位置会改变的选择题：${changes.length} ===`)
console.log(`  单选位置 洗前: ${pct(posBefore)}`)
console.log(`  单选位置 洗后: ${pct(posAfter)}`)

if (changes.length && !WRITE) {
  console.log('\n前 5 条变更示例：')
  for (const c of changes.slice(0, 5)) console.log(`  id=${c.id} [${c.type}]  ${c.ansBefore} → ${c.ansAfter}`)
  console.log('\n（试运行，未写盘。加 --write 落盘）')
}
if (WRITE) {
  writeFileSync(BANK, JSON.stringify(arr, null, 2) + '\n')
  console.log('\n✓ 已落盘 public/data/questions.json')
}
