/**
 * 通用检测：遍历 git 历史里**每一次选项顺序变化**，对受影响的题，
 * 检查「洗牌前的解析行是否还原样留在当前文件里」。
 *
 * 早先只盯着 b46f63b / 16c6126 两次洗牌，导致 LVS/HAProxy、Redis、MySQL 等
 * 在别的提交里被洗过的分类**完全检测不到**（实测 LVS 有 42 题带引用、明显错位，
 * 却报 0 行）。教训：不要把「哪次洗牌」写死，按选项顺序是否变化来判断。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BANK = 'public/data/questions.json'
const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

const HEAD = /^(\s*(?:[-*]\s+)?)(\*{0,2})([A-H](?:\s*[/、,，]\s*[A-H])*)(\*{0,2})([\s\S]*)$/
const TAIL_OK = /^[\s*：:，,。、|（(【\[]/
const TERM = /^[\s*]*(记录|AAAA|\+\s*树|树|语言|测试)/

/**
 * 行首字母其实是**技术术语 / 状态名**，不是选项引用 —— 一律不动。
 *
 * 典型反例：#8579 的 `**D（Uninterruptible Sleep）状态的进程…**`。
 * 这里的 D 是 Linux 进程状态（`D` = 不可中断睡眠），而这道题的正确答案
 * 恰好就是选项 D。把它当引用改成 C，意思直接反了。
 *
 * 判据（任一命中即视为术语，整行不动）：
 *   · 字母后紧跟括号解释 —— `D（Uninterruptible Sleep）`、`A（AAAA）`
 *   · 字母与「状态/信号/记录/语言/类型」等术语名词搭配
 */
const TERM_HEAD = /^[\s*]*[（(][^）)]*[）)]|^[\s*]*(状态|信号|记录|语言|测试|类型|级别|类|段|表|树)/
const isTermHead = (tail) => TERM_HEAD.test(tail) || TERM.test(tail)
/**
 * 句中的字母引用，**必须支持多字母组合**（`C/D`、`B/C/D`、`A、B`）。
 *
 * 这是 #4042 踩出来的：#1045 那次修好了「句中单个字母」，但 `C/D 与该机制无关`
 * 这种组合仍被漏掉 —— 行首的 B 改成了 D，句中的 C/D 没动，
 * 结果同一行里 D 既是「描述不同 group 的那个」又是「与该机制无关的那个」，自相矛盾。
 *
 * ⚠️ 前导只认**中文标点**，不认空格。
 * 认空格会把技术名词 `A/B 测试`（A/B testing）当成选项引用改成 `C/A 测试`。
 */
const INLINE =
  /(?<=[，。；：、（）(【\[])([A-H](?:\s*[/、,，]\s*[A-H])*)(?=[\s，。；：、）)】\]是的中错与不结构后缀项]|$)/g

const safeTail = (t) => TAIL_OK.test(t) && !isTermHead(t)

function mapLine(line, map) {
  const m = HEAD.exec(line)
  if (!m) return line
  const [, lead, bold1, refs, bold2, tail] = m
  if (!safeTail(tail)) return line

  const sub = (s) => s.replace(/[A-H]/g, (ch) => map[ch] || ch)

  /**
   * 并列引用映射后常变成 `A/C/B`、`C/A/B` 这种乱序，语义没错但读着别扭。
   *
   * 只做**可逆**的整理：仅当原行本身就是升序（`B/C/D`）时才排序。
   * 这样反向还原时，对映回去仍是升序（因为映射是双射），
   * `mapLine(after, invert) === before` 仍然成立，不会破坏安全网。
   * 原行本来乱序（`C/D` 或无规律）就原样保留，绝不擅自重排。
   */
  const tidy = (g) => {
    const parts = g.split(/(\s*[/、,，]\s*)/)
    const letters = parts.filter((_, i) => i % 2 === 0)
    const asc = letters.every((x, i) => i === 0 || letters[i - 1] <= x)
    if (!asc || letters.length < 2) return sub(g)
    const mapped = letters.map((x) => sub(x)).sort()
    let k = 0
    return parts.map((x, i) => (i % 2 === 0 ? mapped[k++] : x)).join('')
  }

  const newTail = tail.replace(INLINE, (g) => tidy(g))
  return `${lead}${bold1}${/[/、,，]/.test(refs) ? tidy(refs) : sub(refs)}${bold2}${newTail}`
}

// ── 当前题库 ──────────────────────────────────────────────
const curRaw = JSON.parse(readFileSync(BANK, 'utf8'))
const curArr = Array.isArray(curRaw) ? curRaw : curRaw.questions
const curById = new Map(curArr.map((q) => [q.id, q]))

// ── 历史版本 ──────────────────────────────────────────────
const revs = execSync('git log --format=%h -- public/data/questions.json', {
  encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
}).trim().split('\n').reverse() // 老 → 新

const load = (rev) => {
  const raw = execSync(`git show ${rev}:public/data/questions.json`, {
    encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
  })
  const a = JSON.parse(raw.replace(/^\uFEFF/, ''))
  return Array.isArray(a) ? a : a.questions
}

const sig = (q) => (q.options || []).map(optText).join('\u0001')

/** id → 该题各版本 [rev, question] */
const history = new Map()
for (const rev of revs) {
  let arr
  try { arr = load(rev) } catch { continue }
  for (const q of arr) {
    if (!history.has(q.id)) history.set(q.id, [])
    history.get(q.id).push({ rev, q })
  }
}

// ── 逐题找出所有洗牌事件并积累待修行 ──────────────────────
const findings = []
const seen = new Set() // id + before 去重

for (const [id, vers] of history) {
  const cur = curById.get(id)
  if (!cur || !cur.options || !cur.options.length) continue
  const curLines = new Set((cur.explanation || '').split('\n'))

  for (let i = 1; i < vers.length; i++) {
    const prev = vers[i - 1].q
    const next = vers[i].q
    if (!prev.options || !next.options) continue
    if (sig(prev) === sig(next)) continue // 选项没变，不是洗牌

    // 洗牌前后的选项原文 → 字母映射
    const t2o = new Map(prev.options.map((o) => [optText(o), o.key]))
    const map = {}
    let identity = true
    for (const o of next.options) {
      const k = t2o.get(optText(o))
      if (k) { map[k] = o.key; if (k !== o.key) identity = false }
    }
    // 选项文本本身也被改写过（不是纯顺序变化）→ 映射不可靠，跳过
    const matched = Object.keys(map).length
    if (!identity && matched < Math.min(prev.options.length, next.options.length)) continue
    if (identity) continue

    let fence = false
    for (const oldLine of (prev.explanation || '').split('\n')) {
      if (/^\s*```/.test(oldLine)) { fence = !fence; continue }
      if (fence) continue
      const exp = mapLine(oldLine, map)
      if (exp === oldLine) continue
      if (!curLines.has(oldLine)) continue // 这行已被改过，不在当前文件
      const key = `${id}\u0000${oldLine}`
      if (seen.has(key)) continue
      seen.add(key)
      findings.push({ id, category: cur.category, before: oldLine, after: exp, map, at: vers[i].rev })
    }
  }
}

const LIST = process.argv.includes('--list')
const CAT = (() => { const i = process.argv.indexOf('--category'); return i >= 0 ? process.argv[i + 1] : null })()

if (LIST || !CAT) {
  const byCat = new Map()
  for (const f of findings) {
    if (!byCat.has(f.category)) byCat.set(f.category, { q: new Set(), n: 0 })
    byCat.get(f.category).q.add(f.id)
    byCat.get(f.category).n++
  }
  console.log(`共 ${findings.length} 行 / ${new Set(findings.map((f) => f.id)).size} 题，涉及 ${byCat.size} 个分类\n`)
  console.log('分类'.padEnd(20) + '题数   行数')
  for (const [c, v] of [...byCat].sort((a, b) => a[1].q.size - b[1].q.size)) {
    console.log(`  ${c.padEnd(18)}${String(v.q.size).padStart(3)}   ${String(v.n).padStart(3)}`)
  }
  if (!CAT) process.exit(0)
}

const mine = findings.filter((f) => f.category === CAT)
if (!mine.length) { console.log(`\n分类「${CAT}」无待修行。`); process.exit(0) }

const byId = curById
let ok = 0
const rejected = []
const invert = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [v, k]))

for (const f of mine) {
  const q = byId.get(f.id)
  const idx = q.explanation.split('\n').indexOf(f.before)
  if (idx < 0) { rejected.push({ ...f, why: '原行已不在当前文件' }); continue }
  if (mapLine(f.after, invert(f.map)) !== f.before) { rejected.push({ ...f, why: '反向还原失败' }); continue }
  ok++
}

console.log(`\n分类「${CAT}」：${ok} 行可改写，${rejected.length} 行被拒\n`)
const dump = process.argv.includes('--dump')
if (dump) {
  for (const f of mine) {
    const q = byId.get(f.id)
    console.log(`#${f.id} (洗于 ${f.at})`)
    console.log(`  原: ${f.before.trim().slice(0, 108)}`)
    console.log(`  新: ${f.after.trim().slice(0, 108)}`)
    const m = HEAD.exec(f.after)
    if (m) for (const L of m[3].split(/[/、,，]/).map((s) => s.trim()).filter(Boolean)) {
      const o = (q.options || []).find((x) => x.key === L)
      if (o) console.log(`     ${L} = ${optText(o).slice(0, 74)}`)
    }
  }
}

if (process.argv.includes('--write')) {
  const WRITE = true
  for (const f of mine) {
    const q = byId.get(f.id)
    const lines = q.explanation.split('\n')
    const idx = lines.indexOf(f.before)
    if (idx < 0) continue
    if (mapLine(f.after, invert(f.map)) !== f.before) continue
    lines[idx] = f.after
    q.explanation = lines.join('\n')
  }
  writeFileSync(BANK, JSON.stringify(curArr, null, 2) + '\n', 'utf8')
  console.log(`\n✓ 已写回 ${BANK}`)
}
