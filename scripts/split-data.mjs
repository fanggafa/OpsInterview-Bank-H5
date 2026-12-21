/**
 * 生成「轻量索引 + 按分类拆分的答案分片」。
 *
 * 为什么：questions.json 7.29 MB / gzip 2580 KB，而列表页只需要
 * id / type / category / difficulty / frequency / question 这几个字段。
 *
 * 产出：
 *   public/data/questions-index.json     列表页索引（实测 gzip 151 KB）
 *   public/data/answers/<slug>.json     按分类拆的答案分片（57 个，最大 gzip 60 KB）
 *
 * 注意：本脚本只生成新文件，不改动 questions.json —— 切换使用是下一步。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const SRC = 'public/data/questions.json'
const INDEX = 'public/data/questions-index.json'
const ANS_DIR = 'public/data/answers'

/** 分类 → 文件名 slug（用拼音/英文，避免中文文件名在 URL 里转义 */
const CAT_SLUG = {
  'Linux 基础': 'linux',
  'Shell 脚本': 'shell',
  '网络基础': 'network',
  DNS: 'dns',
  'iptables/firewalld': 'iptables',
  Nginx: 'nginx',
  'LVS/HAProxy': 'lvs-haproxy',
  'Tomcat/JVM': 'tomcat-jvm',
  MySQL: 'mysql',
  Redis: 'redis',
  MongoDB: 'mongodb',
  '消息队列': 'mq',
  Kubernetes: 'kubernetes',
  '存储与备份': 'storage',
  '虚拟化': 'virtualization',
  'CI/CD': 'cicd',
  'Git/GitLab': 'git',
  '监控告警': 'monitoring',
  '日志与 ELK': 'logs-elk',
  '自动化与配置管理': 'config-mgmt',
  '安全与跳板机': 'security',
  '云与高可用': 'cloud-ha',
  Python: 'python',
  'AI 与大模型': 'ai-llm',
  Docker: 'docker',
  '综合场景题': 'scenario',
  /* 2026-11 新增分类 */
  可观测性: 'observability',
  /* 2026-11 新增分类 */
  'SRE 与故障管理': 'sre',
  '网关与服务发现': 'gateway',
  /* 2026-12 新增分类 */
  'AIOps 与智能运维': 'aiops',
  'Go 语言': 'go',
  平台工程: 'platform',
  '数据库综合': 'database-general',
  /* 2026-12 数据库族拆分：三个单库纵深分类 */
  PostgreSQL: 'postgresql',
  Oracle: 'oracle',
  'SQL Server': 'sqlserver',
}

const bank = JSON.parse(readFileSync(SRC, 'utf8'))
console.log(`源题库 ${bank.length} 题`)

/**
 * 1) 索引：只留列表/筛选需要的字段，字段名压缩以减小体积。
 *
 * ⚠️ tags（原 `g` 字段）**不放进索引**：
 *   - 列表卡片与筛选都不用它，只有详情页/刷题页显示标签，而那两个场景本来就要拉答案分片
 *   - 它占索引原始体积约 106 KB（2823 题、8592 个标签），是首屏预算的最大单笔开销
 *   - 代价：搜索不再能按标签命中（占位文案已同步改为「搜索题干」）
 *
 * ## 2026-12：新增 `m` 字段（能力维度）
 *
 * 标签体系规范化后，每道题的**首个标签是能力维度**（原理/排查/优化/选型/
 * 设计/运维/安全/成本）。题库页要支持「按维度筛选」，就必须在索引里有它 ——
 * 不能每筛一次都去拉 28 个分片。
 *
 * 只存**一个词**（不是整个 tags 数组）：实测全库加 `m` 字段索引仅增 41 KB
 *（471 KB → 512 KB，约 +8.6%），gzip 后约 +10 KB，可以接受。
 *
 * 而把整个 tags 数组放进索引是 106 KB 的开销，两者不是一回事。
 */
const index = bank.map((q) => {
  const o = {
    i: q.id,
    t: q.type || 'short',
    c: q.category,
    d: q.difficulty,
    f: q.frequency,
    q: q.question,
  }
  // 首个标签即能力维度（见 scripts/normalize-tags.mjs）
  const dim = Array.isArray(q.tags) ? q.tags[0] : ''
  if (dim) o.m = dim
  return o
})

writeFileSync(INDEX, JSON.stringify(index), 'utf8')

/** 2) 答案分片：按分类拆，含 answer + explanation + options（选择题需要） */
const byCat = new Map()
for (const q of bank) {
  if (!byCat.has(q.category)) byCat.set(q.category, [])
  byCat.get(q.category).push(q)
}

if (existsSync(ANS_DIR)) rmSync(ANS_DIR, { recursive: true })
mkdirSync(ANS_DIR, { recursive: true })

const manifest = {}
let maxGz = 0
let maxSlug = ''
// 报告用：分片文件总数 / 只出一片的分类数
let shardCount = 0
let singlePartCount = 0

/**
 * 单个分片的 gzip 体积预算。
 *
 * 背景：题量增长后「综合场景题」「Linux 基础」单分片过大，导致
 * 「索引 + 最大分片」的首屏预算被突破（tests/splitData.test.js 会拦住）。
 * 所以这里对超过阈值的分类**自动再拆分片**，前端按 slugs 数组依次拉取。
 *
 * ## 历史
 *
 * 阈值曾是 180 KB，2026-12 补题后索引 gzip 涨到 148 KB、
 * 「索引+分片」的 220 KB 预算只剩 72 KB，于是下调到 150 KB。
 *
 * ## 为什么再降到 130 KB（2026-12-21）
 *
 * 150 KB 又不够了：实测（题库 3800 题）
 *
 *     索引 gzip        156.2 KB
 *     最大分片 gzip     60.4 KB   ← scenario-3.json
 *     ─────────────────────────
 *     合计             216.6 KB / 220 KB    余量仅 3.4 KB
 *
 * 关键认识：**最大分片有上界，索引没有**。分片按分类切、每片受本阈值封顶，
 * 所以补题时涨的只是索引（每 100 题约 +5 KB gzip）；而 150 KB 阈值下
 * 最大分片恒定在 60 KB 左右，也就是说余量会被索引一路吃掉，
 * 约再补 65 题就撞线。
 *
 * 降阈值是**最便宜的那个杠杆** —— 不动数据、不动前端、不改预算：
 *
 * | 阈值 | 最大分片 gzip | 合计 | 余量 | 分片总数 |
 * |---|---|---|---|---|
 * | 150 KB（旧） | 60.4 KB | 216.6 | 3.4 KB | 60 |
 * | 130 KB（今） | 51.8 KB | 207.9 | 12.1 KB | 70 |
 * | 110 KB | 46.2 KB | 202.4 | 17.6 KB | 75 |
 *
 * 代价只是分片文件数 60 → 70。分片是**按需拉取**的，
 * 用户只看某一个分类时不会因此多下载 —— 首屏下载量反而略降。
 *
 * 没有选「做 #24 索引数组化」：那只省约 12 KB 且要改前端取数；
 * 也没有选「调高 220 KB 预算」：那等于把护栏拆了。
 */
const SPLIT_THRESHOLD = 130 * 1024

for (const [cat, list] of byCat) {
  const slug = CAT_SLUG[cat]
  if (!slug) {
    console.error(`✗ 分类「${cat}」没有 slug 映射`)
    process.exit(1)
  }
  const rows = list.map((q) => {
    const o = { i: q.id, a: q.answer }
    if (q.explanation) o.e = q.explanation
    if (q.options) o.o = q.options
    // 标签从索引挪到分片：详情页/刷题页本来就要拉分片，标签照常显示
    if (q.tags && q.tags.length) o.g = q.tags
    return o
  })

  const fullJson = JSON.stringify(rows)
  const fullSize = Buffer.byteLength(fullJson)

  // 小分类：单个分片
  // 大分类：**按字节**均衡切成若干片（每片体积不超过阈值）
  //
  // 为什么不按条目数切：注释承诺的是「每片体积不超过阈值」，但条目数和体积不成比例 ——
  // 简答题的解析 600~1200 字、选择题才 800 字上下，同一分类内单条能从 0.5 KB 差到 3 KB。
  // 2026-12 补题后 Linux 基础 196 题按 98+98 切，前 98 条 122 KB、后 98 条 190 KB，
  // 后者把「索引 + 最大分片」顶到 227 KB，破了 tests/splitData.test.js 的 220 KB 预算。
  // 所以这里改成先算累计字节，再把切点放到「最接近 k 等分位置」的地方。
  const parts = fullSize > SPLIT_THRESHOLD ? Math.ceil(fullSize / SPLIT_THRESHOLD) : 1
  const slugs = []

  if (parts === 1) {
    const file = join(ANS_DIR, `${slug}.json`)
    writeFileSync(file, fullJson, 'utf8')
    slugs.push(slug)
  } else {
    // 每条的实际字节数（+1 是 JSON 数组里的逗号）
    const cum = [0]
    for (const r of rows) cum.push(cum[cum.length - 1] + Buffer.byteLength(JSON.stringify(r)) + 1)
    const total = cum[cum.length - 1]

    // 找 parts-1 个切点：第 k 个切点尽量贴近 total*k/parts，
    // 同时给后面的分片各留至少 1 条，避免切出空片。
    const cuts = [0]
    for (let k = 1; k < parts; k++) {
      const ideal = (total * k) / parts
      const from = cuts[cuts.length - 1] + 1
      const to = rows.length - (parts - k)
      let best = from
      let bestDiff = Infinity
      for (let i = from; i <= to; i++) {
        const d = Math.abs(cum[i] - ideal)
        if (d < bestDiff) { bestDiff = d; best = i }
      }
      cuts.push(best)
    }
    cuts.push(rows.length)

    for (let i = 0; i < parts; i++) {
      const slice = rows.slice(cuts[i], cuts[i + 1])
      const s = `${slug}-${i + 1}`
      writeFileSync(join(ANS_DIR, `${s}.json`), JSON.stringify(slice), 'utf8')
      slugs.push(s)
    }
  }

  // 记录最大分片 + 统计分片数（用于报告）
  shardCount += slugs.length
  if (slugs.length === 1) singlePartCount++
  for (const s of slugs) {
    const raw = readFileSync(join(ANS_DIR, `${s}.json`))
    const gz = gzipSync(raw, { level: 9 }).length
    if (gz > maxGz) {
      maxGz = gz
      maxSlug = s
    }
  }

  // manifest 用 slugs 数组（单分片时也保持数组，前端逻辑统一）
  manifest[cat] = { slugs, count: rows.length }
}

writeFileSync(join(ANS_DIR, 'manifest.json'), JSON.stringify(manifest), 'utf8')

/** 3) 报告体积 */
const idxRaw = readFileSync(INDEX, 'utf8')
const idxGz = gzipSync(Buffer.from(idxRaw), { level: 9 }).length
const srcRaw = readFileSync(SRC)
const srcGz = gzipSync(srcRaw, { level: 9 }).length

console.log('')
console.log('产物体积对比：')
console.log(`  原 questions.json   ${(srcRaw.length / 1024.0).toFixed(0).padStart(6)} KB  gzip ${(srcGz / 1024.0).toFixed(0).padStart(5)} KB`)
console.log(`  新 questions-index  ${(idxRaw.length / 1024.0).toFixed(0).padStart(6)} KB  gzip ${(idxGz / 1024.0).toFixed(0).padStart(5)} KB  (${((idxGz / srcGz) * 100).toFixed(1)}%)`)
console.log(`  答案分片 ${shardCount} 个（${byCat.size} 个分类，其中 ${byCat.size - singlePartCount} 个被拆成多片），最大 ${maxSlug} gzip ${(maxGz / 1024.0).toFixed(0)} KB`)
console.log(`  首屏最坏（索引 + 最大分片）gzip 约 ${((idxGz + maxGz) / 1024.0).toFixed(0)} KB`)

/** 4) 正确性自检：索引与分片能还原出原题目 */
const idx = JSON.parse(idxRaw)
if (idx.length !== bank.length) {
  console.error(`✗ 索引条数 ${idx.length} ≠ 题库 ${bank.length}`)
  process.exit(1)
}
const allAns = new Map()
for (const [, { slugs }] of Object.entries(manifest)) {
  for (const slug of slugs) {
    const rows = JSON.parse(readFileSync(join(ANS_DIR, `${slug}.json`), 'utf8'))
    for (const r of rows) allAns.set(r.i, r)
  }
}
let bad = 0
for (const q of bank) {
  const a = allAns.get(q.id)
  if (!a) {
    bad++
    continue
  }
  if (JSON.stringify(a.a) !== JSON.stringify(q.answer)) bad++
}
console.log('')
console.log(bad === 0 ? `✓ 自检通过：${bank.length} 题索引与答案全部对得上` : `✗ 自检失败：${bad} 处不一致`)
if (bad) process.exit(1)
