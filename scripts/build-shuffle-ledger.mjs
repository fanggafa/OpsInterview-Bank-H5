/**
 * 生成「洗牌台账」docs/shuffle-ledger.json。
 *
 * ## 为什么需要它
 *
 * 选项顺序一旦被打散，解析里所有「字母引用」（`- C 是 tc；`、`B 项说反了`）
 * 的语义就随之改变。历史上正因为没有台账，同一次洗牌重跑、或换算法重洗，
 * 会把这些引用**二次错位**，而脚本毫无报错 —— 只能靠人事后逐条人工核对
 * （2026-12 审计为此翻了 4000 多题、改了 200 多行）。
 *
 * 台账把「哪些题已经洗过、洗成什么样」固化下来：
 *   · 以后任何洗牌脚本**默认跳过**台账里的题 —— 已洗过的不再动；
 *   · 若某题选项原文被改过（sig 变了），说明它需要重新评估，
 *     脚本会**显式报警**而不是默默洗掉。
 *
 * ## 怎么判定「洗过」
 *
 * 逐提交比对相邻两个版本：选项文本**多重集完全相同**、但**顺序不同** = 一次纯洗牌。
 * 只看题干/解析相似度会把「整题替换」误判成洗牌（实测误报 339 题），
 * 所以这里只看选项文本的多重集与顺序。
 *
 * 用法：
 *   node scripts/build-shuffle-ledger.mjs          # 打印统计
 *   node scripts/build-shuffle-ledger.mjs --write  # 写 docs/shuffle-ledger.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = resolve(import.meta.dirname, '..')
const BANK = resolve(ROOT, 'public/data/questions.json')
const OUT = resolve(ROOT, 'docs/shuffle-ledger.json')
const WRITE = process.argv.includes('--write')

const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

/** 选项顺序签名：只反映「当前是哪种排列」，不反映内容改动 */
const orderSig = (q) =>
  createHash('sha256')
    .update((q.options || []).map(optText).join('\u0001'), 'utf8')
    .digest('hex')
    .slice(0, 16)

/** 选项内容签名：与顺序无关，用来发现「选项文字被改过」 */
const contentSig = (q) =>
  createHash('sha256')
    .update((q.options || []).map(optText).slice().sort().join('\u0001'), 'utf8')
    .digest('hex')
    .slice(0, 16)

// ── 历史版本（老 → 新）────────────────────────────────────
const revs = execSync('git log --format=%h -- public/data/questions.json', {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .trim()
  .split('\n')
  .reverse()

const load = (rev) => {
  const raw = execSync(`git show ${rev}:public/data/questions.json`, {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  })
  const a = JSON.parse(raw.replace(/^\uFEFF/, ''))
  return Array.isArray(a) ? a : a.questions
}

// ── 逐题找最后一次纯洗牌事件 ──────────────────────────────
/** id → { rev, sigBefore, sigAfter, contentSig } */
const shuffled = new Map()
let prev = null
let scanned = 0

for (const rev of revs) {
  let arr
  try {
    arr = load(rev)
  } catch {
    continue
  }
  const m = new Map(arr.map((q) => [q.id, q]))
  if (prev) {
    for (const [id, q] of m) {
      const p = prev.m.get(id)
      if (!p) continue
      if (!Array.isArray(q.options) || !Array.isArray(p.options)) continue
      if (q.options.length !== p.options.length) continue
      scanned++

      // 内容多重集必须一致，否则不是纯洗牌（是改选项 / 换题）
      if (contentSig(p) !== contentSig(q)) continue
      // 顺序必须变了
      if (orderSig(p) === orderSig(q)) continue

      shuffled.set(id, {
        rev,
        sigBefore: orderSig(p),
        sigAfter: orderSig(q),
        contentSig: contentSig(q),
      })
    }
  }
  prev = { rev, m }
}

// ── 只保留仍然存在于当前题库、且当前排列与台账一致的题 ────
const curRaw = JSON.parse(readFileSync(BANK, 'utf8'))
const curArr = Array.isArray(curRaw) ? curRaw : curRaw.questions
const curById = new Map(curArr.map((q) => [q.id, q]))

/**
 * ⚠️ 台账必须收录**所有洗过的题**，哪怕之后选项文字被改过。
 *
 * 一开始我把「当前排列 ≠ 洗牌后排列」的题排除出台账，结果是 494 题被漏掉 ——
 * 而漏掉意味着洗牌脚本会认为它们「没洗过」，从而再洗一遍，正是台账要防的事故。
 * `orderSig` 包含选项文字，任何文字编辑都会让它变化，所以它只能用来
 * 标注「洗过之后又被改过、解析引用值得复核」，**不能**用来决定收不收录。
 */
const entries = []
let editedAfter = 0
for (const [id, info] of [...shuffled].sort((a, b) => a[0] - b[0])) {
  const q = curById.get(id)
  if (!q) continue // 题目已删除，不入台账
  const curContent = contentSig(q)
  const contentChanged = curContent !== info.contentSig
  if (contentChanged) editedAfter++
  entries.push({
    id,
    rev: info.rev,
    sig: orderSig(q),
    ...(contentChanged ? { editedAfterShuffle: true } : {}),
  })
}

const ledger = {
  version: 1,
  note:
    '选项洗牌台账。凡是出现在 questions 里的题，其选项顺序**已被打散过**，' +
    '其解析中的字母引用也已按该次洗牌校正。任何洗牌脚本都必须跳过这些题。' +
    'editedAfterShuffle=true 表示洗牌后选项文字又被改过，这类题的解析字母引用' +
    '值得复核（文字改动可能让原来的字母映射不再成立）。' +
    '由 scripts/build-shuffle-ledger.mjs 生成，勿手工编辑。',
  bank: 'public/data/questions.json',
  counts: {
    scannedPairs: scanned,
    shuffledEver: shuffled.size,
    inLedger: entries.length,
    editedAfterShuffle: editedAfter,
  },
  questions: entries,
}

console.log(`扫描相邻版本对：${scanned}`)
console.log(`历史上被纯洗牌的题：${shuffled.size}`)
console.log(`仍在题库、入台账：${entries.length}`)
console.log(`其中洗后又改过选项文字（建议复核解析）：${editedAfter}`)

if (WRITE) {
  writeFileSync(OUT, JSON.stringify(ledger, null, 2) + '\n', 'utf8')
  console.log(`\n✓ 已写入 ${OUT}`)
}
