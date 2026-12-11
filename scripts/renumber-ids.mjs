/**
 * 题库 id 顺序化：把每个分类区间内部的空洞填平。
 *
 * 背景（2026-12 审计发现，roadmap 第 23 条）：
 *   每个分类固定 500 个 id 位置（见 `merge-batch.mjs` 的 `ID_RANGES`），
 *   但历史编号是「谁先写谁先占」—— 新题直接挑一个空号塞进去，
 *   于是每个分类内部留下大量空洞。实测 31 个分类里 **22 个有空洞**，
 *   全库空洞合计 **1581 个**，最极端的 `CI/CD`、`SRE 与故障管理`、
 *   `网关与服务发现` 同时占用了区间下界和上界（10500 与 10999、
 *   14500 与 14999、15000 与 15450），中间却空着几百个连续号。
 *
 *   危害：
 *     1. 看「最大 id」会误判区间已满（实际 CI/CD 只用了 135/500）；
 *     2. 新题被迫补中间号，编号与写作时间完全脱钩，翻历史批次很痛苦；
 *     3. 「按 id 段映射批次」这类工具会被空洞绊住。
 *
 * 做法：
 *   每个分类内部**按现有 id 升序**，从区间下界开始重压成连续编号。
 *   分类内相对顺序（= 写作先后）保持不变，只是把中间的洞填平。
 *
 * 用法：
 *   node scripts/renumber-ids.mjs            # 试运行，只打印计划
 *   node scripts/renumber-ids.mjs --write    # 落盘
 *
 * 之后记得 `node scripts/split-data.mjs` 重建索引与答案分片。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const WRITE = process.argv.includes('--write')

const SRC = resolve(ROOT, 'public/data/questions.json')
const MERGE = resolve(ROOT, 'scripts/merge-batch.mjs')

/** 从 merge-batch.mjs 解析 ID_RANGES（不执行它，避免副作用） */
function loadRanges() {
  const source = readFileSync(MERGE, 'utf8')
  const marker = 'ID_RANGES = '
  const start = source.indexOf(marker)
  if (start < 0) throw new Error('merge-batch.mjs 里找不到 ID_RANGES')
  const end = source.indexOf('\n}', start) + 2
  // eslint-disable-next-line no-eval
  return eval('(' + source.slice(start + marker.length, end) + ')')
}

const ID_RANGES = loadRanges()
const bank = JSON.parse(readFileSync(SRC, 'utf8'))

const byCat = new Map()
for (const q of bank) {
  if (!ID_RANGES[q.category]) {
    console.error(`✗ 题目 ${q.id} 的分类「${q.category}」没有区间定义`)
    process.exit(1)
  }
  if (!byCat.has(q.category)) byCat.set(q.category, [])
  byCat.get(q.category).push(q)
}

// ---------- 计算新 id ----------

const remap = new Map() // oldId -> newId
const plan = []

for (const [cat, [lo, hi]] of Object.entries(ID_RANGES)) {
  const list = (byCat.get(cat) || []).slice().sort((a, b) => a.id - b.id)
  if (!list.length) continue

  const capacity = hi - lo + 1
  if (list.length > capacity) {
    console.error(`✗ 分类「${cat}」有 ${list.length} 题，超出区间容量 ${capacity}`)
    process.exit(1)
  }

  list.forEach((q, i) => {
    const newId = lo + i
    remap.set(q.id, newId)
    if (newId !== q.id) plan.push({ old: q.id, neu: newId, cat })
  })
}

// 新 id 必须唯一
const newIds = bank.map((q) => remap.get(q.id))
const dup = newIds.filter((v, i) => newIds.indexOf(v) !== i)
if (dup.length) {
  console.error(`✗ 重编号后出现重复 id: ${dup.slice(0, 5).join(',')}`)
  process.exit(1)
}

// ---------- 打印计划 ----------

console.log(`总题数 ${bank.length}`)
console.log(`id 变化 ${plan.length} 题，不变 ${bank.length - plan.length} 题`)
console.log('')
console.log('分类'.padEnd(18) + '题数'.padStart(5) + '旧范围'.padStart(15) + '新范围'.padStart(15) + '余量'.padStart(8))
console.log('-'.repeat(62))
for (const [cat, [lo, hi]] of Object.entries(ID_RANGES)) {
  const list = (byCat.get(cat) || []).slice().sort((a, b) => a.id - b.id)
  if (!list.length) continue
  const newHi = lo + list.length - 1
  console.log(
    cat.padEnd(18) +
      String(list.length).padStart(5) +
      `  ${list[0].id}-${list[list.length - 1].id}`.padStart(15) +
      `  ${lo}-${newHi}`.padStart(15) +
      String(hi - newHi).padStart(8),
  )
}

if (!WRITE) {
  console.log('')
  console.log('（试运行，未写盘。加 --write 落盘）')
  process.exit(0)
}

// ---------- 落盘 ----------

for (const q of bank) q.id = remap.get(q.id)
bank.sort((a, b) => a.id - b.id)
writeFileSync(SRC, JSON.stringify(bank, null, 2) + '\n', 'utf8')

console.log('')
console.log(`✓ 已写 ${SRC}`)
console.log('下一步：node scripts/split-data.mjs')
