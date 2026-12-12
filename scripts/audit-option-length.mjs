#!/usr/bin/env node
/**
 * 选项长度偏差审计（#19 的守卫工具）。
 *
 * 用途：新增/修改选择题后，检查「正确项是否靠长度就能猜出来」。
 *
 * 背景见 docs/question-authoring.md「选项长度不能泄露答案」：
 * 洗牌只能打散位置，**修不了长度分布** —— 长度偏差只能靠写题时规避，
 * 所以需要一个能随时跑的探针。
 *
 * 用法：
 *   node scripts/audit-option-length.mjs              # 汇总
 *   node scripts/audit-option-length.mjs --list       # 列出极端档明细
 *   node scripts/audit-option-length.mjs --list 20    # 只看前 20 条
 *   node scripts/audit-option-length.mjs --strict     # 有极端档就 exit 1（可用于 CI）
 *
 * 判据（与 2026-12 两轮整改一致）：
 *   极端档 = 正确项比「最长错误项」长 50+ 字，且「最短错误项」< 20 字
 *   —— 这种题不读内容、只挑最长就能选对。
 *
 * gap>30 的题再按干扰项质量分三档（#19 第二轮整改用）：
 *   A 档：有 <20 字的错误项，且命中「口号式」特征  → 必改
 *   B 档：有 <20 字的错误项，但不像口号          → 该改
 *   C 档：错误项都 >=20 字                       → gap 大属正常，可不改
 */
import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const wantList = args.includes('--list')
const strict = args.includes('--strict')
const listLimitArg = args.find((a, i) => i > 0 && args[i - 1] === '--list' && /^\d+$/.test(a))
const listLimit = listLimitArg ? Number(listLimitArg) : 50

const bank = JSON.parse(readFileSync('public/data/questions.json', 'utf8'))
const questions = Array.isArray(bank) ? bank : bank.questions || bank.items || []
const len = (s) => [...(s || '')].length

const singles = questions.filter((q) => q.type === 'single')
const multiples = questions.filter((q) => q.type === 'multiple')

const gaps = []
const extremes = []
let correctIsLongest = 0

// gap>30 的干扰项质量分档（口号特征只用来分层，不参与 strict 判定）
const SLOGAN = /重启|加内存|加 ?CPU|换机器|换更大|性能不行|没用|无意义|已死|就够了|网络问题|自然消失|直接换|不用管|忽略|无关|一定|只能|永远/
const tierA = []
const tierB = []
let tierC = 0

for (const q of singles) {
  const correctKey = q.answer?.[0]
  const options = q.options || []
  if (!correctKey || options.length < 2) continue

  const correct = options.find((o) => o.key === correctKey)
  if (!correct) continue

  const wrongs = options.filter((o) => o.key !== correctKey)
  const correctLen = len(correct.text)
  const maxWrong = Math.max(...wrongs.map((o) => len(o.text)))
  const minWrong = Math.min(...wrongs.map((o) => len(o.text)))
  const maxAll = Math.max(...options.map((o) => len(o.text)))
  const gap = correctLen - maxWrong

  gaps.push(gap)
  if (correctLen === maxAll) correctIsLongest++

  if (gap > 50 && minWrong < 20) {
    extremes.push({
      id: q.id,
      category: q.category,
      correctLen,
      maxWrong,
      minWrong,
      gap,
      question: q.question,
    })
  }

  if (gap > 30) {
    const shortCount = wrongs.filter((w) => len(w.text) < 20).length
    if (shortCount === 0) {
      tierC++
    } else if (wrongs.some((w) => SLOGAN.test(w.text))) {
      tierA.push({ id: q.id, gap })
    } else {
      tierB.push({ id: q.id, gap })
    }
  }
}

// 可选的「A 档必须为 0」严格模式：--strict-tierA
const strictTierA = args.includes('--strict-tierA')

const pct = (a, b) => ((a / b) * 100).toFixed(1)

// ---- 多选：最长项是否落在答案里 ----
let multiLongestInAnswer = 0
let multiCount = 0
for (const q of multiples) {
  const options = q.options || []
  const answer = q.answer || []
  if (options.length < 2 || !answer.length) continue
  multiCount++
  const maxAll = Math.max(...options.map((o) => len(o.text)))
  if (options.filter((o) => len(o.text) === maxAll).some((o) => answer.includes(o.key))) {
    multiLongestInAnswer++
  }
}

console.log('===== 选项长度偏差审计 =====\n')
console.log(`单选 ${singles.length} 题：`)
console.log(`  正确项 == 最长项     ${correctIsLongest} (${pct(correctIsLongest, singles.length)}%)  ← 随机基线约 25%`)
console.log(`  正确项比最长错误项长  ${gaps.filter((g) => g > 0).length} (${pct(gaps.filter((g) => g > 0).length, singles.length)}%)`)
console.log(`  平均差值             ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)} 字`)
console.log(`  极端档（gap>50 且 最短错<20）  ${extremes.length} 题 ${extremes.length === 0 ? '✓' : '✗'}`)
console.log('')
console.log(`gap>30 共 ${tierA.length + tierB.length + tierC} 题，按干扰项质量分档：`)
console.log(`  A 档  有 <20 字错误项且喊口号   ${tierA.length} 题 ${tierA.length === 0 ? '✓' : '✗'}  ← 必改`)
console.log(`  B 档  有 <20 字错误项但非口号   ${tierB.length} 题  ← 该改`)
console.log(`  C 档  错误项都 >=20 字          ${tierC} 题  ← gap 大属正常，可不改`)
console.log('')
console.log(`多选 ${multiCount} 题：最长项 ∈ 答案 ${multiLongestInAnswer} (${pct(multiLongestInAnswer, multiCount)}%)`)

if (wantList && extremes.length) {
  extremes.sort((a, b) => b.gap - a.gap)
  console.log(`\n===== 极端档明细（前 ${Math.min(listLimit, extremes.length)} 题）=====`)
  for (const e of extremes.slice(0, listLimit)) {
    console.log(`  #${e.id} [${e.category}] 正确 ${e.correctLen} / 最长错 ${e.maxWrong} / 最短错 ${e.minWrong} / gap ${e.gap}`)
    console.log(`     ${e.question}`)
  }
}

if (strict && extremes.length > 0) {
  console.error(`\n✗ 存在 ${extremes.length} 道极端档，请把错误项写具体（见 docs/question-authoring.md）`)
  process.exit(1)
}

if (strictTierA && tierA.length > 0) {
  console.error(`\n✗ 存在 ${tierA.length} 道 A 档（短错误项 + 口号式），请改写干扰项`)
  for (const t of tierA.slice(0, 20)) console.error(`   #${t.id} gap=${t.gap}`)
  process.exit(1)
}

if (extremes.length === 0) {
  console.log('\n✓ 没有极端档：不存在「只挑最长就能选对」的题')
}
