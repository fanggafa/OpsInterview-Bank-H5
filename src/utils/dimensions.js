/**
 * 按「维度」统计学习情况 —— 回答「我优化类题到底行不行」。
 *
 * ## 为什么需要它（roadmap §1.3 的下一步）
 *
 * 分类视角回答「MySQL 这 150 题我刷了多少」，维度视角回答的是
 * 「**我这人擅长什么类型的工作**」。两者不可互相替代：
 *
 * - 「MySQL 覆盖 40%」——说的是投入，不是能力
 * - 「优化维度正确率 82%」——说的是「调优这件事我做得来」
 *
 * 而优化 / 成本这两个维度恰恰是「中级运维」到「资深 / 架构」的分水岭
 * （roadmap §1.3 原文）：会操作的人多，会调优和算账的人稀缺。
 * 这个区分在分类视角里**完全看不见** —— 优化类题散落在 MySQL、Nginx、
 * K8s 等所有分类里，用户刷完一堆分类也不知道自己优化题究竟答得怎样。
 *
 * 此前 `DIMENSIONS` 只用于题库页筛选（能筛出来，但只能一题一题看），
 * 学习分析从不按维度汇总。这份统计补的就是这个缺口。
 *
 * ## 数据前提（有测试守卫）
 *
 * 每题**恰好一个**维度 tag，3800 / 3800，无重叠、无遗漏。
 * 所以按维度分组时不需要处理「一题算进两个维度」的重复计数问题。
 * 若日后数据出现多维或无维度，`dimensionCounts` 会立刻暴露出来，
 * 见 `tests/dimensions.test.js`。
 */

import { DIMENSIONS } from '@/utils/constants'
import { ratio } from '@/utils/format'

/** 维度值的集合，用于快速判定某个 tag 是不是维度（精确匹配，不是子串） */
const DIMENSION_VALUES = new Set(DIMENSIONS.map((d) => d.value))

/**
 * 正确率样本门槛：作答次数少于这个数就不显示正确率。
 *
 * 与 `careerPath.js` 的 `ACCURACY_MIN_SAMPLE`、`studyStore` 的 `MIN_SAMPLE`
 * 是同一个数字，但**各自独立定义**：它们服务于三处不同的统计，
 * 共用一个常量会让「改一处影响三处」变得隐蔽。
 * 若要调整口径，三处要一起看 —— 这条注释就是提醒。
 */
export const MIN_SAMPLE = 3

/**
 * 取一道题的维度。
 *
 * ## 两个来源，按可靠性排序
 *
 * 1. **`question.dimension`** —— 索引行自带（`questions-index.json` 里的 `m`），
 *    全量加载后也保留。**列表页只有这个可用。**
 * 2. `question.tags` 里的维度值 —— 只在答案分片 hydrate 之后才存在。
 *
 * 2026-12 修复：早先只读 `tags`，而 `fetchIndex()` 出于体积考虑**不返回 tags**
 * （见 `dataService.js` 的注释，`tags` 恒为 `[]`）。于是「我的」页的维度卡
 * 永远统计出 0 条 —— 数据全在，读取路径错了。索引里明明有 `dimension` 字段，
 * 是给题库页按维度筛选用的，这里复用它即可，不需要额外请求。
 *
 * ## 为什么不能退回子串匹配
 *
 * `tags` 里有一堆形近词：「性能优化」（115 题）、「索引优化」、「成本优化」、
 * 「镜像优化」、「SQL 优化」…… 它们都是**普通标签，不是维度**。
 * 用 `/优化/` 之类的子串匹配会把它们统统算进「优化」维度，
 * 让样本量凭空多出一大截且无法解释。
 *
 * 两个来源都做**精确匹配**：`dimension` 必须严格等于某个维度值，
 * `tags` 必须 `Set.has()` 命中。
 *
 * 返回 `null` 表示这题读不出维度（正常数据里不会发生，3800/3800 有测试守卫）。
 *
 * @param {object} question
 * @returns {string|null}
 */
export function dimensionOf(question) {
  if (!question) return null

  // 索引路径 —— 列表页唯一可用的来源
  const dim = question.dimension
  if (typeof dim === 'string' && DIMENSION_VALUES.has(dim)) return dim

  // 全量 / hydrate 之后才有 tags
  const tags = Array.isArray(question.tags) ? question.tags : []
  for (const t of tags) {
    if (DIMENSION_VALUES.has(t)) return t
  }
  return null
}

/**
 * 按维度统计「覆盖 + 正确率」。
 *
 * ## 正确率的口径与分类视角完全一致
 *
 * 用 `right` / `wrong` **累计作答次数**（不是按题算对错）：
 * 同一道题错 3 次、最后蒙对，按题算就是 100%，按次数算是 25%。
 * 与首页「选择正确率」、岗位方向页的分类正确率同口径。
 *
 * ## 为什么简答题不参与正确率、但参与覆盖率
 *
 * 简答题靠自评「会 / 不会」，没有客观对错：
 * - 算进**正确率** → 自评「不会」被当成「答错」，「正确率」这个名字失真
 * - 算进**覆盖率** → 合理，用户确实看过这道题了
 *
 * 这与 `weakCategories` 的过滤理由一致，但那里连覆盖率都不统计
 * （它只要错题数），所以这里不能直接复用那段逻辑。
 *
 * ## 样本门槛
 *
 * `MIN_SAMPLE` 道题以内不给正确率（返回 `null`，界面显示「—」）。
 * 刷 1 题就对 → 100%，会给人「我优化很强」的错觉。
 * 门槛取 3，与 `ACCURACY_MIN_SAMPLE`、`weakCategories` 的下限一致 ——
 * 三个地方同一个数字，改动时要一起看。
 *
 * 注意这里**不套** `weakCategories` 的 `max(3, 33%)`：
 * 那个门槛是为了让「你最弱的是 X」这类**结论**站得住，
 * 而这里是逐维度**描述**（「你优化题答了 20 次，对了 82%」），
 * 把分母写出来就够诚实了。理由与分类行正确率相同。
 *
 * @param {object[]} questions 全库题目
 * @param {(id: number|string) => object|null} recordOf 取单题记录
 * @returns {{value: string, label: string, total: number, reviewed: number,
 *            answered: number, right: number, wrong: number,
 *            coverage: number|null, accuracy: number|null}[]}
 */
export function dimensionStats(questions, recordOf) {
  const list = Array.isArray(questions) ? questions : []
  const getRecord = typeof recordOf === 'function' ? recordOf : () => null

  /** @type {Map<string, {value: string, label: string, total: number, reviewed: number, answered: number, right: number, wrong: number}>} */
  const buckets = new Map()
  DIMENSIONS.forEach((d) => {
    buckets.set(d.value, {
      value: d.value,
      label: d.label,
      total: 0,
      reviewed: 0,
      answered: 0,
      right: 0,
      wrong: 0,
    })
  })

  list.forEach((q) => {
    const dim = dimensionOf(q)
    if (!dim) return
    const b = buckets.get(dim)
    if (!b) return

    b.total += 1

    const r = getRecord(q.id)
    if (!r) return

    // 已刷：有记录且实际刷过，或已进错题本 —— 与 weakCategories 的判定一致
    if (r.times > 0 || r.inWrong) b.reviewed += 1

    // 正确率只算选择题（简答题自评无客观对错）
    if (q.type === 'short') return
    const times = (r.right || 0) + (r.wrong || 0)
    if (times <= 0) return
    b.right += r.right || 0
    b.wrong += r.wrong || 0
    b.answered += times
  })

  return Array.from(buckets.values()).map((b) => ({
    ...b,
    coverage: ratio(b.reviewed, b.total),
    accuracy: b.answered >= MIN_SAMPLE ? ratio(b.right, b.answered) : null,
  }))
}

/**
 * 维度排行：把「值得练的维度」排到前面。
 *
 * 排序键：`正确率升序（null 排后） → 剩余题数降序 → 维度名`。
 *
 * 与岗位方向页的分类排序同一个思路：
 * - 正确率低的优先 —— 「刷了还错」比「没刷过」更该补
 * - `null`（样本不足）排在已知正确率之后 —— 没测过不构成「它更该补」的理由
 * - 最后那个维度名是稳定性兜底，否则同样的数据每次进页面顺序都不同
 *
 * **只返回已刷过的维度**：没刷过的维度正确率恒为 null、覆盖率 0%，
 * 在这个「我哪块弱」的问题上零信息量（弱 ≠ 没开始），
 * 与分类覆盖率「只列刷过的分类」同理。
 *
 * @param {ReturnType<typeof dimensionStats>} stats
 */
export function rankDimensions(stats) {
  const list = Array.isArray(stats) ? stats : []
  return list
    .filter((s) => s.reviewed > 0)
    .sort((a, b) => {
      const aNull = a.accuracy === null
      const bNull = b.accuracy === null
      if (aNull !== bNull) return aNull ? 1 : -1
      if (!aNull && a.accuracy !== b.accuracy) return a.accuracy - b.accuracy
      const aLeft = a.total - a.reviewed
      const bLeft = b.total - b.reviewed
      if (aLeft !== bLeft) return bLeft - aLeft
      return a.value.localeCompare(b.value, 'zh-Hans-CN')
    })
}
