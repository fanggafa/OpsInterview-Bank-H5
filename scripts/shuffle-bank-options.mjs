/**
 * 选择题选项洗牌 —— **只作用于新增题，存量题一律冻结**。
 *
 * 用法：
 *   node scripts/shuffle-bank-options.mjs            # 试运行，打印计划与审计
 *   node scripts/shuffle-bank-options.mjs --write    # 落盘
 *
 * ## ⚠️ 2026-12-13 起不再是全库洗牌
 *
 * 历史版本在这个脚本里做**全库**洗牌，凡是「解析无行首字母引用 + 不在台账 +
 * 不是『以上都对』」的题都会被重排。那条路线已关闭，原因有两条：
 *
 * **① 它和人工校正互相拆台。** 人工校正解析字母的前提是选项顺序稳定 ——
 * 把 `A 错` 改成 `C 错`，改完才成立。全库洗牌每隔一阵把顺序再打乱，
 * 校正成果就得重新验一遍。2026-12 那轮 37 题的人工修正，就是被这件事逼出来的成本。
 *
 * **② 它对精修过的题反而洗不到。** 脚本无法可靠区分解析里的字母是选项引用
 * 还是技术名词（`**A 记录**`、`Drain`、`Go`），策略是「见到就整题跳过」。
 * 结果是**引用写得越全的题越洗不到**，被洗的恰恰是引用少、质量相对低的题。
 * 收益趋近于零，风险却是净负的。
 *
 * 现在的规则：`docs/shuffle-freeze.json` 里的题**永久锁定**，任何理由都不重排；
 * 只有不在清单里的**新增题**才参与洗牌。
 *
 * ## 不追求精确 25%
 *
 * 全库单选答案分布允许有偏差，**差不多就行**。冻结时实测
 * A 27.1% / B 23.6% / C 24.6% / D 24.7%，而随机选本来就是 25%，
 * 这个量级的偏差对「位置可猜」没有实际意义。
 * 后续新增题按哈希洗牌即可，不再为了凑分布去动存量题。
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
import { createHash } from 'node:crypto'

const ROOT = resolve(import.meta.dirname, '..')
const WRITE = process.argv.includes('--write')
const BANK = resolve(ROOT, 'public/data/questions.json')

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

/**
 * 稳定的字符串 → 32 位无符号整数。
 *
 * ⚠️ **必须用密码学哈希，不能用 fnv1a。**
 *
 * 这里的历史坑值得完整记下来，因为它**没有报错、没有告警，只是静默地洗不干净**：
 *
 * 最早用 `fnv1a(id + '\0' + 选项文字)` 排序。脚本跑得通、次序确实变了、
 * 答案确实动了，看起来完全正常。但全库单选的 A 占比永远停在 27~28%，
 * 到不了 25%，重跑也一样。
 *
 * 根因是 fnv1a 最后一个字节只过一次乘法 + 异或，输出与输入尾部强相关；
 * 而这批哈希键的 **id 前缀完全相同，只有尾部的选项文字不同**，
 * 所以「谁最小」被尾部字符的微小差异系统性决定。实测：
 *
 *   fnv1a 裸        正确答案落到 A 位 27.38%（理想 25%）
 *   fnv1a + fmix32  正确答案落到 A 位 26.87%   ← 加 avalanche 也没救回来
 *   sha256 前 4 字节 正确答案落到 A 位 25.50%   ← 干净了
 *
 * 另一个放大因素：**正确答案的文字平均 38.7 字，错误答案平均 23.7 字**，
 * 正确答案系统性更长，任何对文字敏感的哈希都会把这种长度差异映射成排名差异。
 *
 * 性能无需担心：全库约 13748 个选项，20000 次 sha256 实测 40ms。
 */
function stableHash(str) {
  return createHash('sha256').update(str, 'utf8').digest().readUInt32BE(0)
}

const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

function hashedOrder(id, opts) {
  return opts
    .map((o, i) => ({ i, h: stableHash(`${id}\u0000${optText(o)}`) }))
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

// ---------- 洗牌台账：已洗过的题一律跳过 ----------
/**
 * docs/shuffle-ledger.json 记录了历史上被洗过的题（2294 题）。
 *
 * ⚠️ **已洗过的题绝不能再洗一次。**
 *
 * 原因不是美观问题，是正确性问题：解析里的字母引用（`- C 是 tc；`）
 * 只在「洗牌 + 引用同步校正」这一对操作完成后才成立。再洗一次而不同步改引用，
 * 引用立刻全部错位；而 2026-12 之前的洗牌脚本有正则漏匹配缺陷，
 * 根本无法保证同步 —— 正是那次事故把 200 多行引用改错的由来。
 *
 * 台账缺失时**不静默放行**：既然无法判断哪些题洗过，就整库停手并报错。
 */
const LEDGER = resolve(ROOT, 'docs/shuffle-ledger.json')
let ledgerIds = new Set()
{
  let raw
  try {
    raw = readFileSync(LEDGER, 'utf8')
  } catch {
    console.error(
      `\n✗ 找不到洗牌台账 ${LEDGER}\n` +
        `  无法判断哪些题已经洗过，为避免把已校正的字母引用再次打乱，本次中止。\n` +
        `  先用 node scripts/build-shuffle-ledger.mjs --write 生成台账。\n`,
    )
    process.exit(1)
  }
  const led = JSON.parse(raw.replace(/^\uFEFF/, ''))
  ledgerIds = new Set((led.questions || []).map((x) => x.id))
}

// ---------- 洗牌冻结清单：存量题永久锁定 ----------
/**
 * docs/shuffle-freeze.json 是 2026-12-13 关闭「全库洗牌」时建立的快照，
 * 收录当时全库全部 2596 道选择题。
 *
 * 与台账的区别：
 *   · 台账（shuffle-ledger.json）= 「历史上洗过、再洗会打乱已校正的引用」→ 事后追认
 *   · 冻结（shuffle-freeze.json）  = 「从今往后一律不动」                  → 事前封存
 *
 * 台账是**集合不断增长**的补救措施，冻结是**一次性划定边界**。
 * 冻结清单覆盖了台账，所以正常情况下台账那道闸门不再单独起作用 —— 保留它作为
 * 第二道防线：万一冻结清单被误删或误改，台账仍能挡住真正的历史洗牌题。
 *
 * ⚠️ 冻结清单缺失时**直接报错退出**，不静默放行。
 * 缺了它，脚本会退化成「全库洗牌」—— 正是本次要根除的行为。
 */
const FREEZE = resolve(ROOT, 'docs/shuffle-freeze.json')
let frozenIds = new Set()
{
  let raw
  try {
    raw = readFileSync(FREEZE, 'utf8')
  } catch {
    console.error(
      `\n✗ 找不到洗牌冻结清单 ${FREEZE}\n` +
        `  没有它，本脚本会退化成全库洗牌，可能把已校正的解析字母引用再次打乱。\n` +
        `  冻结清单是一次性快照，正常情况下不该缺失 —— 请先确认它是不是被误删了。\n` +
        `  确实需要重建（新建题库时）才跑 node scripts/build-shuffle-freeze.mjs --write。\n`,
    )
    process.exit(1)
  }
  const fz = JSON.parse(raw.replace(/^\uFEFF/, ''))
  frozenIds = new Set(fz.ids || [])
}
if (frozenIds.size === 0) {
  console.error(`\n✗ 冻结清单 ${FREEZE} 为空，等同没有闸门，本次中止。\n`)
  process.exit(1)
}

// ---------- 主流程 ----------
const bank = JSON.parse(readFileSync(BANK, 'utf8'))
const arr = Array.isArray(bank) ? bank : bank.questions

const posBefore = {}
const posAfter = {}
const changes = []
let skippedTail = 0
let skippedRef = 0
let skippedLedger = 0
let skippedFrozen = 0

for (const q of arr) {
  if (q.type !== 'single' && q.type !== 'multiple') continue
  const opts = q.options
  if (!Array.isArray(opts) || opts.length < 2) continue

  // 第一道闸门：存量题永久冻结。放在最前面，优先级高于其它所有判据。
  if (frozenIds.has(q.id)) { skippedFrozen++; continue }

  if (ledgerIds.has(q.id)) { skippedLedger++; continue }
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
const pct = (o) => {
  const total = Object.values(o).reduce((a, b) => a + b, 0)
  if (!total) return '（无）'
  return Object.keys(o).sort().map((k) => `${k} ${((o[k] / total) * 100).toFixed(1)}%`).join('  ')
}

console.log(`洗牌范围（仅新增题；存量题已冻结）：${totalAfter} 道单选可度量`)
console.log(
  `跳过：冻结清单 ${skippedFrozen} 题 / 台账内已洗过 ${skippedLedger} 题 / ` +
    `含行首字母引用 ${skippedRef} 题 / 含「以上」类选项 ${skippedTail} 题`,
)
if (changes.length === 0) {
  // 两种零变更都正常：① 全库冻结且没有新题；② 新题已洗到位（算法幂等，重跑不动）
  console.log(
    totalAfter === 0
      ? '\n没有可洗的题 —— 存量题全部冻结，且没有新增题。这是正常状态。'
      : '\n新增题已洗到位（哈希排序幂等，重跑不改结果）。这是正常状态。',
  )
}
console.log(`\n=== 答案位置会改变的选择题：${changes.length} ===`)
console.log(`  单选位置 洗前: ${pct(posBefore)}`)
console.log(`  单选位置 洗后: ${pct(posAfter)}`)

if (changes.length && !WRITE) {
  console.log('\n前 5 条变更示例：')
  for (const c of changes.slice(0, 5)) console.log(`  id=${c.id} [${c.type}]  ${c.ansBefore} → ${c.ansAfter}`)
  console.log('\n（试运行，未写盘。加 --write 落盘）')
}
if (WRITE) {
  if (changes.length === 0) {
    // 空跑不落盘：避免产生「内容相同但格式/换行变化」的无意义 diff
    console.log('\n没有变更，未写盘。')
  } else {
    writeFileSync(BANK, JSON.stringify(arr, null, 2) + '\n')
    console.log('\n✓ 已落盘 public/data/questions.json')
    console.log(
      `\n⚠️ 洗过 ${changes.length} 题后，请把新题追加进冻结清单与台账，避免下一轮重洗：\n` +
        `  node scripts/build-shuffle-ledger.mjs --write\n` +
        `  （冻结清单只在建库时生成一次，新增题不必追加 —— 它们不在快照里，本就该洗。）\n`,
    )
  }
}
