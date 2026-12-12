/**
 * 生成「洗牌冻结清单」—— 把当前全库选择题**永久锁定**，此后洗牌脚本不再碰它们。
 *
 * 用法：
 *   node scripts/build-shuffle-freeze.mjs --write
 *
 * ## 为什么要这个文件
 *
 * 2026-12-13 之前，`shuffle-bank-options.mjs` 是**全库洗牌**：凡是
 * 「解析无行首字母引用 + 不在台账 + 不是『以上都对』」的题，都会被重排选项。
 *
 * 这条路线已经关掉了。原因是它和「人工逐题校正解析」两个方向在互相拆台：
 *
 *   · 人工校正的前提是「选项顺序稳定」—— 校正完 A→C、B→D，答案解析才对得上；
 *   · 全库洗牌每隔一阵就把顺序再打乱一次，于是校正成果需要重新验一遍；
 *   · 而洗牌脚本本身**无法可靠识别解析里的字母是选项引用还是技术名词**
 *     （`**A 记录**`、`Drain`、`Go`），它的策略是「见到就整题跳过」——
 *     也就是说，越是人工精修过、引用写得越全的题，越洗不到；
 *     真正被洗的反而是引用写得少的题，价值最低。
 *
 * 净效果：全库洗牌在收益上已经趋近于零，在风险上是净负的。
 *
 * ## 现在的规则
 *
 * **题库里的存量题一律冻结。洗牌只作用于「不在这份清单里」的新增题。**
 *
 * 新增题目走正常流程（写题 → 入库 → 跑一次洗牌 → 重建台账 → 追加冻结），
 * 存量题目永远不会再被脚本动到一次。
 *
 * 全库单选答案分布允许有偏差，不追求精确 25%：
 * 冻结时的实测值是 A 27.1% / B 23.6% / C 24.6% / D 24.7%，
 * 随机选也就 25%，这个量级的偏差对「位置可猜」没有实际意义。
 *
 * ## ⚠️ 这个脚本正常情况下**只跑一次**
 *
 * 跑去重后的清单其实就等于「当前全库选择题 id」。以后再跑，会把**此后新增的题
 * 也一并冻结**，那些题就再也洗不到了——恰好破坏这个机制的目的。
 * 所以对已有文件默认拒绝覆盖，必须显式 `--force`，且跑之前先想清楚。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const BANK = resolve(ROOT, 'public/data/questions.json')
const OUT = resolve(ROOT, 'docs/shuffle-freeze.json')
const WRITE = process.argv.includes('--write')
const FORCE = process.argv.includes('--force')

const bank = JSON.parse(readFileSync(BANK, 'utf8').replace(/^\uFEFF/, ''))
const arr = Array.isArray(bank) ? bank : bank.questions

const ids = arr
  .filter((q) => q.type === 'single' || q.type === 'multiple')
  .filter((q) => Array.isArray(q.options) && q.options.length >= 2)
  .map((q) => q.id)
  .sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))))

const doc = {
  version: 1,
  note:
    '洗牌冻结清单。凡是出现在 ids 里的题，其选项顺序**已被永久锁定**，洗牌脚本必须跳过、' +
    '不得以任何理由重排。这份清单是 2026-12-13 关闭「全库洗牌」时一次性建立的快照，' +
    '此后洗牌只作用于不在此清单中的新增题。' +
    '⚠️ 不要为了「重新洗一遍」而删除本文件或重跑 build-shuffle-freeze.mjs —— ' +
    '重跑会把此后新增的题也冻结，它们就再也洗不到了。由 scripts/build-shuffle-freeze.mjs 生成。',
  frozenAt: '2026-12-13',
  bank: 'public/data/questions.json',
  count: ids.length,
  ids,
}

console.log(`当前全库选择题（含选项 ≥ 2）：${ids.length} 题`)

if (!WRITE) {
  console.log('\n（试运行，未写盘。加 --write 落盘）')
  process.exit(0)
}

if (existsSync(OUT) && !FORCE) {
  console.error(
    `\n✗ ${OUT} 已存在，拒绝覆盖。\n` +
      `  重跑会把此后新增的题一并冻结，它们将永远洗不到 —— 这正是本机制要避免的。\n` +
      `  确需重建请加 --force，并先确认你清楚后果。\n`,
  )
  process.exit(1)
}

writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n')
console.log(`\n✓ 已写入 ${OUT}（${ids.length} 题冻结）`)
