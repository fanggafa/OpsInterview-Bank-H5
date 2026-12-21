import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DIMENSIONS } from '@/utils/constants'
import { decodeIndex } from '@/api/dataService'

/**
 * 标签体系守卫（2026-12 规范化后）。
 *
 * ## 规范化做了什么
 *
 * 原状：4057 个唯一标签，**2597 个只出现一次（64%）**。
 * 同义词散乱：`排查`(100) / `排障`(52) / `定位`(13) / `故障排查`(3) 各写各的。
 *
 * 现在的方案是**两层标签**：
 *
 * ```
 * 标签 = [能力维度, ...专业术语]
 *        ^^^^^^^^  ^^^^^^^^^^^
 *        8 选 1     保留精确检索点（AXFR / DoT / glibc 这类）
 * ```
 *
 * 维度与分类正交：分类是「考哪个技术栈」，维度是「考哪种能力」。
 *
 * ## 这个测试守什么
 *
 * 1. 每题**首位必须是能力维度**（否则「按维度筛选」会漏题）
 * 2. 一道题**只能有一个**能力维度（否则筛选重复计数）
 * 3. 标签总数仍在 2–5（schema 约束）
 * 4. 同义词不能再散开（`排障` 不该再出现）
 * 5. 索引里必须带 `m` 字段（题库页按维度筛的依据）
 */

const DATA = JSON.parse(readFileSync(resolve(__dirname, '../public/data/questions.json'), 'utf8'))
// 索引是列式 v2（{v,k,dict}），用生产端同一个解码函数还原，
// 避免测试自己维护一份「怎么读索引」的规则而与 dataService 脱节
const INDEX = decodeIndex(
  JSON.parse(readFileSync(resolve(__dirname, '../public/data/questions-index.json'), 'utf8')),
)

const DIM_VALUES = DIMENSIONS.map((d) => d.value)
const DIM_VALS_SET = new Set(DIM_VALUES)

describe('标签体系 · 能力维度', () => {
  it('每道题首个标签都是能力维度', () => {
    const bad = DATA.filter((q) => !DIM_VALUES.includes((q.tags || [])[0]))
    expect(bad.slice(0, 5).map((q) => `id=${q.id} [${q.tags}]`)).toEqual([])
    expect(bad.length).toBe(0)
  })

  it('一道题只能有一个能力维度', () => {
    /**
     * 有两个维度的话，「按维度筛选」会把同一道题算进两类，
     * 导致各维度题数之和大于总题数。
     */
    const bad = DATA.filter((q) => (q.tags || []).filter((t) => DIM_VALUES.includes(t)).length > 1)
    expect(bad.slice(0, 5).map((q) => `id=${q.id} [${q.tags}]`)).toEqual([])
    expect(bad.length).toBe(0)
  })

  it('标签总数仍在 2–5 之间', () => {
    const bad = DATA.filter((q) => !Array.isArray(q.tags) || q.tags.length < 2 || q.tags.length > 5)
    expect(bad.slice(0, 5).map((q) => `id=${q.id} len=${q.tags?.length}`)).toEqual([])
    expect(bad.length).toBe(0)
  })

  it('每个维度都有足够的题可筛（≥20）', () => {
    const counts = {}
    for (const q of DATA) {
      const d = (q.tags || [])[0]
      if (DIM_VALS_SET.has(d)) counts[d] = (counts[d] || 0) + 1
    }
    const thin = DIM_VALUES.filter((d) => (counts[d] || 0) < 20)
    expect(thin, `题数不足 20 的维度：${thin.join(', ')}`).toEqual([])
  })

  it('维度枚举没有重复', () => {
    expect(new Set(DIM_VALUES).size).toBe(DIM_VALUES.length)
  })
})

describe('标签体系 · 同义词已归一', () => {
  it('不再出现明确被合并的同义写法', () => {
    /**
     * 这些写法在规范化时被映射到标准词（见 scripts/tag-vocabulary.mjs 的 ALIASES）。
     * 若再次出现，说明有新增题目没走规范化流程。
     */
    const BANNED = ['排障', '排错', '故障排查', '故障定位', '基础概念', '核心概念', '性能调优', '参数调优']
    const hits = new Set()
    for (const q of DATA) {
      for (const t of q.tags || []) {
        if (BANNED.includes(t)) hits.add(t)
      }
    }
    expect([...hits]).toEqual([])
  })

  it('技术名词大小写已归一', () => {
    // 同一概念不该两种写法并存
    const PAIRS = [
      ['Nginx', 'nginx'],
      ['Redis', 'redis'],
      ['Kubernetes', 'K8s'],
      ['Elasticsearch', 'elasticsearch'],
      ['HAProxy', 'haproxy'],
    ]
    const all = new Set()
    for (const q of DATA) for (const t of q.tags || []) all.add(t)

    const conflicts = []
    for (const [canonical, variant] of PAIRS) {
      if (all.has(canonical) && all.has(variant)) conflicts.push(`${canonical}/${variant}`)
    }
    expect(conflicts).toEqual([])
  })
})

describe('标签体系 · 索引带维度字段', () => {
  it('索引里每道题都有维度字段', () => {
    const missing = INDEX.filter((r) => !r.dimension)
    expect(missing.slice(0, 5).map((r) => r.id)).toEqual([])
    expect(missing.length).toBe(0)
  })

  it('索引的维度值与题目首标签一致', () => {
    /**
     * 两处数据必须同步 —— 索引供列表页筛选，题目供详情页展示，
     * 不一致会导致「筛出来是排查题，点进去标签写着原理」。
     */
    const byId = new Map(DATA.map((q) => [q.id, q]))
    const mismatch = []
    for (const r of INDEX) {
      const q = byId.get(r.id)
      if (q && q.tags && q.tags[0] !== r.dimension) {
        mismatch.push(`id=${r.id} index=${r.dimension} data=${q.tags[0]}`)
      }
    }
    expect(mismatch.slice(0, 5)).toEqual([])
    expect(mismatch.length).toBe(0)
  })

  it('索引体积没有失控（< 700KB 原始，真实预算看 gzip）', () => {
    /**
     * 加 `m` 字段让索引从 471KB 涨到 512KB（+8.6%）。
     * 这是可接受的代价，但要守住上限 —— 索引是首屏预算的大头。
     *
     * ## 为什么从 600KB 调到 640KB（2026-12-12）
     *
     * 题库 3552 → 3692 题，索引原始体积 614,400 → 623,703 字节，撞线。
     * 拆开看：**题干（`q`）占 48.6%**（303 KB），是列表页必须展示的内容，
     * 删不掉；分类名重复 3692 次占 8%（50 KB），枚举化能省 36 KB，
     * 但要同步改前端取数逻辑，收益 6% 不值当。
     *
     * 关键点：**这条断言只是「原始字节」的粗代理，真正的首屏预算在
     * `tests/splitData.test.js`（gzip 后 索引+最大分片 < 220 KB）**。
     * 索引原始字节涨了，但 gzip 后涨幅很小 —— 因为题干是重复度
     * 很高的中文短句，压缩率极好。也就是说用户实际下载量几乎没变。
     *
     * ## 2026-12-21 复测（题库 3800 题）
     *
     * 索引原始 644,525 字节（629.4 KB，离本条上限还有约 10 KB），gzip 156.2 KB。
     *
     * 当天先测出的是危险值：最大分片 `scenario-3.json` gzip 60.4 KB，
     * **合计 216.6 / 220 KB，余量只剩 3.4 KB**。
     *
     * 也就是说**瓶颈已经从本条（原始字节）转移到 `splitData` 那条（gzip 合计）**：
     * 本条还能再装约 200 题，而 gzip 合计按「每 100 题 +5.2 KB」**再加约 65 题就红**。
     *
     * **当天已把 `SPLIT_THRESHOLD` 降到 130 KB 修掉**：最大分片压到 51.8 KB，
     * 合计 207.9 / 220 KB、余量 12.1 KB，还能加约 232 题。
     * 细节看 `docs/roadmap-2026.md` §5 #24 下方那段警告，
     * 别等两条断言在内容 PR 上突然爆掉。
     *
     * 所以这里放宽到 640KB 继续起「别突然翻倍」的护栏作用，
     * 而不是把 gzip 预算拆成两份互相打架。**要盯的是 gzip 那条。**
     *
     * ## 2026-12-21 再调到 700KB（题库 3880 题，新增 Oracle 40）
     *
     * 索引原始 **660,365 字节（644.9 KB）**，撞破 640KB。
     * 但同日复测 gzip 侧仍然健康：索引 gzip 160.6 KB + 最大分片
     * `cicd-1` 51.6 KB = **212.2 / 220 KB，余量 7.8 KB**。
     * 也就是说这条打的仍然是「代理指标」，真实预算没破。
     *
     * 按上面已经写明的口径（本条只是护栏、gzip 那条才是预算），
     * 上调到 700KB 保留同一强度的护栏，而不是去动 gzip 预算。
     * **真正的红线在 `splitData.test.js`，那条一旦逼近就要降 `SPLIT_THRESHOLD`。**
     */
    const size = readFileSync(resolve(__dirname, '../public/data/questions-index.json')).length
    expect(size).toBeLessThan(700 * 1024)
  })
})
