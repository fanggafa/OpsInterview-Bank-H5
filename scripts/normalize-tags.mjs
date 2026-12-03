/**
 * 标签体系规范化（完整版）：**先归一，再加维度**。
 *
 * ## 顺序为什么重要
 *
 * 如果先加维度再归一，会出现重复：
 *
 * ```
 * 原标签： ['排障', 'dig', 'trace']
 * 先加维度：['排查', '排障', 'dig', 'trace']   ← 排查/排障 语义重复
 * ```
 *
 * 正确顺序是「先把同义词归一到标准词，再加维度」，
 * 加维度时还要检查「归一后是否已含该维度」。
 *
 * ## 两步
 *
 * **第一步：同义词/大小写归一**（`tag-vocabulary.mjs` 的 ALIASES / CASE_FIX）
 * - `排障` → `排查`、`nginx` → `Nginx`、`K8s` → `Kubernetes`
 *
 * **第二步：补能力维度**（首位插入，8 选 1）
 * - 若归一后已含维度词，不重复添加
 * - 超 5 个时从末尾去掉专业术语
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { ALIASES, CASE_FIX } from './tag-vocabulary.mjs'

const DATA = 'public/data/questions.json'
const APPLY = process.argv.includes('--apply')

export const DIMENSIONS = ['原理', '排查', '优化', '选型', '设计', '运维', '安全', '成本']

const PATTERNS = [
  { dim: '成本', re: /成本|费用|省钱|降本|计费|花销|账单/ },
  { dim: '安全', re: /安全|加固|防护|越权|漏洞|攻击|渗透|泄露|未授权|提权/ },
  { dim: '选型', re: /选型|选哪个|该选|如何选|对比|区别|差异|优劣|适合.*(还是|哪种)/ },
  { dim: '优化', re: /优化|调优|提升.*性能|降低.*(延迟|开销)|加速|减少.*(耗时|内存)/ },
  { dim: '排查', re: /排查|排障|定位|怎么查|如何查|故障|异常|报错|失败|变慢|超时|OOM|不可用|不生效|丢失|飙升|打满/ },
  { dim: '设计', re: /设计|架构|方案|规划|如何保证|怎么保证|如何做到|如何实现/ },
  { dim: '原理', re: /原理|为什么|是什么|作用|机制|流程|过程|含义|区别是什么/ },
]

const CATEGORY_DIM = {
  'Linux 基础': '原理',
  网络基础: '原理',
  DNS: '原理',
  'iptables/firewalld': '运维',
  Nginx: '运维',
  'Tomcat/JVM': '原理',
  'LVS/HAProxy': '运维',
  Redis: '运维',
  MySQL: '运维',
  MongoDB: '运维',
  消息队列: '原理',
  '存储与备份': '运维',
  虚拟化: '运维',
  'Git/GitLab': '运维',
  '日志与 ELK': '运维',
  '自动化与配置管理': '运维',
  '云与高可用': '设计',
  'Shell 脚本': '运维',
  Kubernetes: '运维',
  'CI/CD': '运维',
  监控告警: '运维',
  可观测性: '运维',
  'SRE 与故障管理': '运维',
  '安全与跳板机': '安全',
  Python: '原理',
  'AI 与大模型': '原理',
  Docker: '运维',
  综合场景题: '排查',
}

/** 第一步：单标签归一 */
function normalizeTag(tag) {
  const raw = String(tag).trim()
  if (!raw) return null
  const lower = raw.toLowerCase()

  for (const [from, to] of Object.entries(ALIASES)) {
    if (from.toLowerCase() === lower) return to
  }
  if (CASE_FIX[lower]) return CASE_FIX[lower]
  return raw
}

export function inferDimension(item) {
  const text = item.question || ''
  for (const { dim, re } of PATTERNS) {
    if (re.test(text)) return dim
  }
  return CATEGORY_DIM[item.category] || '原理'
}

// ---------- 主流程 ----------
const q = JSON.parse(readFileSync(DATA, 'utf8'))

let normalized = 0
let dimAdded = 0
let dimAlreadyPresent = 0
let dropped = 0
const dimCount = new Map()

for (const item of q) {
  const raw = Array.isArray(item.tags) ? item.tags : []

  // ---- 第一步：归一 + 去重（保持顺序）----
  const seen = new Set()
  const normalizedTags = []
  for (const t of raw) {
    const n = normalizeTag(t)
    if (!n || seen.has(n)) continue
    seen.add(n)
    normalizedTags.push(n)
  }
  if (normalizedTags.length !== raw.length || normalizedTags.some((t, i) => t !== raw[i])) {
    normalized++
  }

  // ---- 第二步：补维度 ----
  const existingDim = normalizedTags.find((t) => DIMENSIONS.includes(t))
  let finalTags
  if (existingDim) {
    dimAlreadyPresent++
    dimCount.set(existingDim, (dimCount.get(existingDim) || 0) + 1)
    // 把已有维度挪到首位，并**移除其余位置的维度词** ——
    // 一道题只应有一个能力维度，否则「按维度筛选」会重复计数。
    finalTags = [existingDim, ...normalizedTags.filter((t) => !DIMENSIONS.includes(t))]
  } else {
    const dim = inferDimension(item)
    dimCount.set(dim, (dimCount.get(dim) || 0) + 1)
    /**
     * 插入推断出的维度，同时清掉原有的维度词 ——
     * 归一后可能残留别的维度词（如 `['安全', '挖矿', '排查']`，
     * 推断出「安全」后第三个「排查」仍是维度，会重复计入）。
     */
    finalTags = [dim, ...normalizedTags.filter((t) => !DIMENSIONS.includes(t))]
    dimAdded++
  }

  while (finalTags.length > 5) {
    finalTags.pop()
    dropped++
  }

  item.tags = finalTags
}

console.log(`题目总数：${q.length}`)
console.log(`标签被归一的题：${normalized} 道`)
console.log(`补上维度：${dimAdded} 道`)
console.log(`原本已含维度：${dimAlreadyPresent} 道`)
console.log(`因超 5 个丢弃末尾：${dropped} 次`)

console.log('\n维度分布：')
;[...dimCount]
  .sort((a, b) => b[1] - a[1])
  .forEach(([d, n]) => {
    console.log(`  ${d.padEnd(4)} ${String(n).padStart(4)} 题${n < 20 ? '  ⚠ 少于 20' : ''}`)
  })

// 校验
const badLen = q.filter((x) => !Array.isArray(x.tags) || x.tags.length < 2 || x.tags.length > 5)
console.log(`\n标签数越界：${badLen.length} 道`)

// 首位必须是维度
const badFirst = q.filter((x) => !DIMENSIONS.includes(x.tags[0]))
console.log(`首位不是维度：${badFirst.length} 道`)

// 维度不应重复出现在非首位
const dupDim = q.filter((x) => x.tags.slice(1).some((t) => DIMENSIONS.includes(t)))
console.log(`维度词重复出现在非首位：${dupDim.length} 道`)
if (dupDim.length) {
  dupDim.slice(0, 3).forEach((x) => console.log(`  id=${x.id} [${x.tags.join(', ')}]`))
}

const tc = new Map()
q.forEach((x) => (x.tags || []).forEach((t) => tc.set(t, (tc.get(t) || 0) + 1)))
console.log(`\n唯一标签：${tc.size}`)
console.log(`只出现一次：${[...tc].filter(([, n]) => n === 1).length}`)

if (APPLY) {
  writeFileSync(DATA, JSON.stringify(q, null, 2) + '\n', 'utf8')
  console.log('\n✓ 已写入')
} else {
  console.log('\n（预演，加 --apply 才写盘）')
}
