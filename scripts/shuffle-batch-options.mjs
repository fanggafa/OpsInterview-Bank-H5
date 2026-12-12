/**
 * 打散「新批次」选择题的选项顺序 + 剥掉选项里的 Markdown 强调。
 *
 * 背景（2026-12 审计发现）：
 * 1. **新批次没走洗牌**。`scripts/fix-options-and-format.mjs` 是 v2.12 的一次性修复脚本，
 *    此后新增的题（AIOps 34 题、Go 8 题）都按手写顺序直接入库，导致
 *    单选答案 **35/35、13/13 全是 B** —— 用户只要选 B 就有 100% 正确率。
 * 2. **选项里的 `**…**` 会原样显示星号**。渲染层 `ChoiceOptions.vue` 用
 *    `{{ opt.text }}` 纯文本插值（不走 Markdown 解析），所以 `**加粗**` 在界面上
 *    就是字面的星号；更糟的是手写时**只有正确项加了粗**（新增 36 道选择题里
 *    30 道如此），等于把答案直接标出来。
 *
 * 本脚本做三件事，全部**确定性**（同一题号每次结果一致，避免 diff 抖动）：
 * 1. 按题号种子洗牌选项顺序（复用 v2.12 的算法，保持全库风格一致）；
 * 2. 同步重映射解析里「行首 字母 + 判断词」形式的选项引用；
 * 3. 剥掉所有选项文本里的 `**`。
 *
 * ⚠️ **只在行首匹配字母引用**，因为解析正文里的 `A 先异常，B 后异常`
 * 「变更 A 有害」「Drain」「Go」里的字母/单词指的是抽象概念或技术名词，不是选项。
 *
 * 用法：
 *   node scripts/shuffle-batch-options.mjs            # 试运行，只打印计划
 *   node scripts/shuffle-batch-options.mjs --write    # 落盘（questions.json + 批次文件）
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = resolve(import.meta.dirname, '..')
const WRITE = process.argv.includes('--write')

/** 需要处理的批次文件（尚未提交的新内容） */
const BATCHES = [
  ...Array.from({ length: 16 }, (_, i) => `batch-opt-${i + 1}.json`),
  ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => `batch-cost-${s}.json`),
]

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

/** 确定性种子：与 fix-options-and-format.mjs 完全一致，保证风格统一 */
function seedOf(id) {
  let x = Number(id) || 1
  x = (x ^ 61) ^ (x >>> 16)
  x += x << 3
  x ^= x >>> 4
  x = Math.imul(x, 0x27d4eb2d)
  x ^= x >>> 15
  return x >>> 0
}

/** 稳定的字符串 → 32 位无符号整数（密码学哈希，见下方 hashedOrder 的说明） */
function stableHash(str) {
  return createHash('sha256').update(str, 'utf8').digest().readUInt32BE(0)
}

/**
 * 计算选项的新顺序 —— **按「题号 + 选项原文」哈希排序**。
 *
 * ⚠️ 这里刻意**不用** v2.12 的自增 LCG 取模洗牌（`shuffledOrder`），因为那个算法
 * **不幂等**：它对「当前顺序」再洗一次，所以第二次运行会把第一次的结果打乱。
 * 实际踩到的后果：修完一轮后重跑脚本，新增单选的 B 占比从 8/30 又跳回 **23/30**。
 *
 * 改用「对不变量（题号 + 选项文本）取哈希后排序」后：
 * - 选项文本本身不随顺序变 → 同一题任何时候算出的顺序都相同 → **天然幂等**；
 * - 哈希与「哪个是正确答案」无关 → 打散效果与随机洗牌等价；
 * - 完全确定 → 同一份题库在任何机器上结果一致，diff 不抖。
 *
 * ⚠️ **哈希函数必须用 sha256，不能用 fnv1a。**
 *
 * 这行注释原本写着「打散效果与随机洗牌等价」，**这句话曾经是错的**：
 * 用 fnv1a 排序时，全库单选的 A 占比永远停在 27~28%，到不了 25%，重跑也不收敛。
 * 原因是 fnv1a 末字节只过一次乘法 + 异或，输出与输入尾部强相关，而这批哈希键
 * 的 id 前缀完全相同、只有尾部选项文字不同。换成 sha256 后落到 25.5%。
 * 完整实测数据见 [shuffle-bank-options.mjs](shuffle-bank-options.mjs) 的 stableHash 注释。
 */
function hashedOrder(id, opts) {
  return opts
    .map((o, i) => ({ i, h: stableHash(`${id}\u0000${o.text}`) }))
    .sort((a, b) => (a.h === b.h ? a.i - b.i : a.h - b.h))
    .map((x) => x.i)
}

/**
 * ⚠️ **不要改回 v2.12 的自增 LCG 洗牌**（原来这里是 `shuffledOrder(seed, n)`，
 * 用 `Math.imul(s, 1103515245) + 12345` 反复交换）。
 *
 * 那个算法对「当前顺序」再洗一次，**不幂等**：第二次运行会把第一次的结果打乱。
 * 实测踩到过两次：① 脚本重跑后新增单选的 B 占比从 8/30 跳回 23/30；
 * ② 因为打乱后解析又被重映射一遍，选项引用有错位风险。
 * 现在统一用下面的 `hashedOrder`（按「题号 + 选项原文」哈希排序，与当前顺序无关）。
 */

/**
 * 行首的选项引用行：`**A 错**：…` / `A 错**：…` / `**A/C 是…**` / `A：…**`
 *
 * 只认「行首（允许列表符号 `- `/`* ` 与前置 **）+ 一个大写字母 + 可选的分隔符与第二个字母」。
 * 这个形状是手写解析时的固定句式，而技术名词与抽象事件几乎不会出现在行首这个位置。
 *
 * ⚠️ **`(?:[-*]\s+)?` 不能省** —— 2026-12 审计时踩过的坑：这里原本少了列表前缀，
 * 于是所有 `- C 是 tc`、`* D 错` 形式的引用在洗牌时**全被漏改**，
 * 实测一次性洗坏 32 道题（#1039、#1042、#2044 等），
 * 表现是解析里说「C 是 tc」而 tc 其实在 D。修好前缀后 `LINE_REF` 与
 * `hasLineRef()` 必须保持同一形状，否则「挡洗牌」和「重映射」两处判断会不一致。
 */
const LINE_REF = /^(\s*)(?:[-*]\s+)?(\*{0,2})([A-H])((?:[/、][A-H])?)(\*{0,2})([\s\S]*)$/

/** 把一行里的行首字母引用按 map 重写；不匹配或落在代码块里就原样返回 */
function remapLine(line, map) {
  const m = line.match(LINE_REF)
  if (!m) return line
  const [, lead, bold1, first, rest, bold2, tail] = m
  // 后面必须紧跟判断词或标点，否则可能是英文单词 / 技术名词（Drain、Go、GC）
  if (!/^[\s：:，,。]|^(\*{0,2})[^\x00-\x7F]/.test(tail) && !/^\s*$/.test(tail)) {
    // tail 以中文或标点开头才认；以英文字母开头一律视为单词（Drain / Go）
    if (/^[A-Za-z]/.test(tail)) return line
  }
  const mapKeys = map
  const mapOne = (ch) => mapKeys[ch] || ch
  const newFirst = mapOne(first)
  const newRest = rest.replace(/[/、]([A-H])/g, (s, ch) => s[0] + mapOne(ch))
  return `${lead}${bold1}${newFirst}${newRest}${bold2}${tail}`
}

/** 重映射整段解析；代码块（``` 围栏内）一律不动 */
function remapExplanation(text, map) {
  if (typeof text !== 'string' || !text) return text
  const out = []
  let inFence = false
  let changed = false
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      out.push(line)
      continue
    }
    if (inFence) {
      out.push(line)
      continue
    }
    const next = remapLine(line, map)
    if (next !== line) changed = true
    out.push(next)
  }
  return changed ? out.join('\n') : text
}

/**
 * 剥掉选项里的 Markdown 强调标记 `**…**`。
 *
 * ⚠️ **不要剥 `__…__`** —— 这是 2026-12 审计时踩过的坑：脚本起初连带剥 `__`，
 * 结果把 Python 的魔术方法名 `__enter__` / `__exit__` / `__init__` / `__new__`
 * 破坏成 `enter` / `exit` / `init` / `new`（4 道题、7 个选项被误伤）。
 * 题库里的 `__` 几乎总是 **Python dunder 名字或 Prometheus 的 `$__rate_interval`**，
 * 而不是 Markdown 强调；真正会显示成星号的是 `**`。
 */
function stripEmphasis(text) {
  if (typeof text !== 'string') return text
  let t = text.replace(/\*\*/g, '')
  t = t.replace(/[ \t]{2,}/g, ' ')
  return t.trim()
}

// ---------- 主流程 ----------
const bankPath = resolve(ROOT, 'public/data/questions.json')
const bank = JSON.parse(readFileSync(bankPath, 'utf8'))
const bankById = new Map(bank.map((q) => [q.id, q]))

const batchData = new Map()
const targetIds = []
for (const f of BATCHES) {
  const p = resolve(ROOT, 'scripts', f)
  const arr = JSON.parse(readFileSync(p, 'utf8'))
  batchData.set(f, arr)
  for (const q of arr) targetIds.push(q.id)
}

console.log(`待处理新题：${targetIds.length} 道（${targetIds[0]}–${targetIds[targetIds.length - 1]}）`)

let shuffled = 0
let refFixed = 0
let strippedOpts = 0
const answerShift = {}

for (const id of targetIds) {
  const q = bankById.get(id)
  if (!q) {
    console.error(`✗ 题号 ${id} 不在 questions.json 里`)
    process.exit(1)
  }
  if (q.type !== 'single' && q.type !== 'multiple') continue

  const opts = q.options
  if (!Array.isArray(opts) || opts.length < 2) continue

  // ---- 1. 洗牌（按「题号 + 选项原文」哈希排序，幂等） ----
  const order = hashedOrder(q.id, opts)
  const newOpts = order.map((oldIdx, newIdx) => ({
    ...opts[oldIdx],
    key: LETTERS[newIdx],
  }))
  const map = {}
  order.forEach((oldIdx, newIdx) => {
    map[LETTERS[oldIdx]] = LETTERS[newIdx]
  })
  const changed = Object.keys(map).some((k) => map[k] !== k)

  const beforeAnswer = (q.answer || []).join('')
  const newAnswer = (q.answer || [])
    .map((k) => map[String(k).toUpperCase()] || k)
    .sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b))
  const afterAnswer = newAnswer.join('')

  // ---- 2. 解析引用重映射 ----
  if (changed && typeof q.explanation === 'string' && q.explanation) {
    const after = remapExplanation(q.explanation, map)
    if (after !== q.explanation) {
      refFixed++
      q.explanation = after
    }
  }

  q.options = newOpts
  q.answer = newAnswer
  shuffled++
  answerShift[id] = `${beforeAnswer}→${afterAnswer}`
}

// ---- 3. 全库（含批次）剥掉选项里的 ** ----
function stripQuestionOptions(q) {
  if (!Array.isArray(q.options)) return 0
  let n = 0
  for (const o of q.options) {
    const next = stripEmphasis(o.text)
    if (next !== o.text) {
      o.text = next
      n++
    }
  }
  return n
}
for (const q of bank) strippedOpts += stripQuestionOptions(q)
for (const arr of batchData.values()) for (const q of arr) stripQuestionOptions(q)

console.log(`✓ 洗牌：${shuffled} 道选择题`)
console.log(`✓ 解析选项引用已同步：${refFixed} 道`)
console.log(`✓ 剥掉选项强调标记：${strippedOpts} 个选项（全库）`)

// ---- 分布自检 ----
const singles = bank.filter((q) => q.type === 'single')
const dist = {}
for (const q of singles) {
  const k = (q.answer || [])[0]
  dist[k] = (dist[k] || 0) + 1
}
console.log(
  '全库单选分布：',
  Object.entries(dist)
    .sort()
    .map(([k, v]) => `${k}:${v}(${((v / singles.length) * 100).toFixed(1)}%)`)
    .join(' '),
)

const newSingles = bank.filter((q) => targetIds.includes(q.id) && q.type === 'single')
const newDist = {}
for (const q of newSingles) {
  const k = q.answer[0]
  newDist[k] = (newDist[k] || 0) + 1
}
console.log('新增单选分布：', JSON.stringify(newDist), `（共 ${newSingles.length} 道）`)

// 按分类统计新分类的分布
for (const cat of ['AIOps 与智能运维', 'Go 语言']) {
  const s = bank.filter((q) => q.category === cat && q.type === 'single')
  const d = {}
  for (const q of s) d[q.answer[0]] = (d[q.answer[0]] || 0) + 1
  console.log(`  ${cat}：${JSON.stringify(d)}`)
}

// ---- 校验 ----
let bad = 0
for (const q of bank) {
  if (q.type !== 'single' && q.type !== 'multiple') continue
  const keys = (q.options || []).map((o) => o.key)
  for (const a of q.answer || []) if (!keys.includes(a)) bad++
  if ((q.options || []).some((o) => /\*\*/.test(o.text))) bad++
}
if (bad) {
  console.error(`✗ ${bad} 处异常（答案悬空或仍有 **），中止`)
  process.exit(1)
}

if (!WRITE) {
  console.log('\n（试运行，未写盘。加 --write 落盘）')
  const sample = bankById.get(15516)
  console.log('样例 15516：answer=' + JSON.stringify(sample.answer))
  sample.options.forEach((o) => console.log('  ' + o.key + ' | ' + o.text.slice(0, 60)))
  process.exit(0)
}

// ---- 写盘 ----
writeFileSync(bankPath, JSON.stringify(bank, null, 2), 'utf8')

/**
 * ⚠️ **批次文件必须从 `bank` 回写，不能拿 `batchData` 原样写**。
 *
 * 踩过的坑：洗牌只作用于 `bank` 里的对象，`batchData` 还是读进来的旧副本；
 * 第一版写盘时把 `batchData` 写回去，结果批次文件只剥了 `**`、**没洗牌**，
 * 与 `questions.json` 的选项顺序和答案完全对不上。
 *
 * 批次文件是「补题时的原始录入」，合并（`merge-batch.mjs`）才是它进库的通道；
 * 既然库里已经洗好了，批次文件就同步成库里的样子，避免下次重跑合并时把洗牌结果冲掉。
 */
for (const [f, arr] of batchData) {
  const p = resolve(ROOT, 'scripts', f)
  const synced = arr.map((q) => {
    const latest = bankById.get(q.id)
    if (!latest) {
      console.error(`✗ ${f} 里的题号 ${q.id} 在 questions.json 中不存在`)
      process.exit(1)
    }
    // 保持批次文件原有的字段顺序
    return Object.fromEntries(Object.keys(q).map((k) => [k, latest[k]]))
  })
  writeFileSync(p, JSON.stringify(synced, null, 2) + '\n', 'utf8')
  console.log(`✓ 已写 ${f}（${synced.length} 题）`)
}
console.log('✓ 已写 questions.json')
console.log('\n下一步：node scripts/split-data.mjs')
