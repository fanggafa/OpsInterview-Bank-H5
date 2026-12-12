/**
 * 严格版：只改「行首形态确认为选项引用」的行。
 *
 * 2026-12 审计教训（宽松版一次性误判 500+ 行）：
 *  - `**DNS 默认用…**` 的行首 D 会被当成「选项 D」→ 放宽会改成 `**ANS`。**必须排除 tail 以 ASCII 字母开头的行**
 *  - `conntrack -C` 里的 C、`| **A** |` 表格里的 A 都不是引用，**没有行首引用的行一律不碰**
 *  - 选项原文本身就是字母 `A` 的题（#1006），任何替换都会错
 *
 * 因此本脚本只做两件事：
 *  1. 行首 `[列表符] [**] 字母 [分隔符] [**]`，且 tail 以空白/中文/标点开头
 *  2. 该行内**句中**的字母，仅当被中文标点或空白包围时同步映射（#1045 的教训）
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const WRITE = process.argv.includes('--write')
const LIST = process.argv.includes('--list')
const CAT = (() => { const i = process.argv.indexOf('--category'); return i >= 0 ? process.argv[i + 1] : null })()

const BANK = 'public/data/questions.json'
const PAIRS = { b46f63b: 'fd0c374', '16c6126:': null }

const readRev = (rev) => {
  const raw = execSync(`git show ${rev}:public/data/questions.json`, {
    encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
  })
  const a = JSON.parse(raw.replace(/^\uFEFF/, ''))
  return Array.isArray(a) ? a : a.questions
}
const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

/** 行首引用：`- **A 错**：…` / `A 是…` / `**A/C 是…**` */
const HEAD = /^(\s*(?:[-*]\s+)?)(\*{0,2})([A-H](?:\s*[/、,，]\s*[A-H])*)(\*{0,2})([\s\S]*)$/

/** tail 必须是空白 / 强调号 / 中文 / 中文标点开头；以 ASCII 字母开头一律视为技术名词 */
const TAIL_OK = /^[\s*：:，,。、|（(【\[]/
/** 明显是技术名词的 tail */
const TERM = /^[\s*]*(记录|AAAA|\+\s*树|树|语言|测试)/

/**
 * 句中字母：前面必须是空白或中文，后面必须是空白或中文/标点。
 * 这样 `conntrack -C`（前面是 -）、`DNS`（前面是字母）都不会被误伤。
 */
const INLINE = /(?<=[\s，。；：、（）(【\[])([A-H])(?=[\s，。；：、）)】\]是的中错与不结构后缀项]|$)/g

const safe = (tail) => TAIL_OK.test(tail) && !TERM.test(tail)

function mapLine(line, map) {
  const m = HEAD.exec(line)
  if (!m) return line // 没有行首引用 → 完全不碰
  const [, lead, bold1, refs, bold2, tail] = m
  if (!safe(tail)) return line // 技术名词（`**DNS`、`A 记录`）→ 不碰

  const newRefs = refs.replace(/[A-H]/g, (ch) => map[ch] || ch)
  const newTail = tail.replace(INLINE, (s, ch) => map[ch] || ch)
  return `${lead}${bold1}${newRefs}${bold2}${newTail}`
}

const invert = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [v, k]))

const findings = []
{
  const [afterRev, beforeRev] = ['b46f63b', 'fd0c374']
  const bMap = new Map(readRev(beforeRev).map((q) => [q.id, q]))
  for (const a of readRev(afterRev)) {
    const b = bMap.get(a.id)
    if (!b || !a.options || !b.options) continue

    const t2o = new Map(b.options.map((o) => [optText(o), o.key]))
    const map = {}
    let identity = true
    for (const o of a.options) {
      const k = t2o.get(optText(o))
      if (k) { map[k] = o.key; if (k !== o.key) identity = false }
    }
    if (identity) continue

    const nowLines = a.explanation.split('\n')
    let fence = false
    for (const oldLine of b.explanation.split('\n')) {
      if (/^\s*```/.test(oldLine)) { fence = !fence; continue }
      if (fence) continue
      const exp = mapLine(oldLine, map)
      if (exp === oldLine) continue
      if (!nowLines.includes(oldLine)) continue
      findings.push({ id: a.id, category: a.category, before: oldLine, after: exp, map })
    }
  }
}

if (LIST) {
  const byCat = new Map()
  for (const f of findings) {
    if (!byCat.has(f.category)) byCat.set(f.category, { q: new Set(), n: 0 })
    byCat.get(f.category).q.add(f.id)
    byCat.get(f.category).n++
  }
  console.log(`严格筛选：${findings.length} 行 / ${new Set(findings.map((f) => f.id)).size} 题\n`)
  for (const [c, v] of [...byCat].sort((x, y) => y[1].n - x[1].n)) {
    console.log(`  ${c.padEnd(22)}${String(v.q.size).padStart(3)} 题  ${String(v.n).padStart(3)} 行`)
  }
  process.exit(0)
}

if (!CAT) { console.error('需要 --category <分类> 或 --list'); process.exit(1) }

const mine = findings.filter((f) => f.category === CAT)
if (!mine.length) { console.log(`分类「${CAT}」无待修行。`); process.exit(0) }

const bank = JSON.parse(readFileSync(BANK, 'utf8'))
const arr = Array.isArray(bank) ? bank : bank.questions
const byId = new Map(arr.map((q) => [q.id, q]))

let ok = 0
const rejected = []
for (const f of mine) {
  const q = byId.get(f.id)
  if (!q) continue
  const lines = q.explanation.split('\n')
  const idx = lines.indexOf(f.before)
  if (idx < 0) { rejected.push({ ...f, why: '原行已不在当前文件' }); continue }
  if (mapLine(f.after, invert(f.map)) !== f.before) {
    rejected.push({ ...f, why: '反向还原失败' }); continue
  }
  lines[idx] = f.after
  if (WRITE) q.explanation = lines.join('\n')
  ok++
}

console.log(`分类「${CAT}」：${ok} 行可改写，${rejected.length} 行被拒\n`)
const optMap0 = new Map()
for (const f of mine) {
  const q = byId.get(f.id)
  if (!q) continue
  console.log(`#${f.id}`)
  console.log(`  原: ${f.before.trim().slice(0, 112)}`)
  console.log(`  新: ${f.after.trim().slice(0, 112)}`)
  const m = HEAD.exec(f.after)
  if (m) {
    for (const L of m[3].split(/[/、,，]/).map((s) => s.trim()).filter(Boolean)) {
      const o = (q.options || []).find((x) => x.key === L)
      if (o) console.log(`     ${L} → ${optText(o).slice(0, 78)}`)
    }
  }
}
for (const r of rejected) console.log(`\n✗ #${r.id} ${r.why}: ${r.before.slice(0, 90)}`)

if (WRITE) {
  writeFileSync(BANK, JSON.stringify(arr, null, 2) + '\n', 'utf8')
  console.log(`\n✓ 已写回 ${BANK}`)
} else console.log('\n（干跑）')
