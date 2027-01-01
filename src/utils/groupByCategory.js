/**
 * 按分类 / 知识域分组的纯函数。
 *
 * 列表页（错题本 / 我的收藏）原来是平铺一堆卡片，用户反馈「都没分类」——
 * 找不到想复习的那一类，只能一页页翻。这里把同一分类的题聚成一组，
 * 组的顺序复用 `CATEGORIES` 的业务优先级（与题库页筛选顺序一致），
 * 组内保持调用方传进来的顺序（收藏按时间倒序、错题按入本顺序）。
 *
 * 为什么要单独抽成纯函数：两个页面都要用同一套分组规则，
 * 逻辑分散在两处迟早会不一致；也让分组顺序这件事能被测试直接验证。
 */

import { CATEGORIES } from '@/utils/constants'
import { CATEGORY_GROUPS, groupOf } from '@/utils/categoryGroups'

/**
 * @param {Array} list 题目数组（每项需有 category 字段）
 * @returns {Array<{ category: string, items: Array, count: number }>}
 *   按 `CATEGORIES` 顺序排列；不在 `CATEGORIES` 里的分类排在最后（按出现顺序），
 *   避免新增分类还没登记时题被静默丢掉。
 */
export function groupByCategory(list) {
  const items = Array.isArray(list) ? list : []
  if (!items.length) return []

  const buckets = new Map()
  for (const q of items) {
    const category = q && q.category ? q.category : '未分类'
    if (!buckets.has(category)) buckets.set(category, [])
    buckets.get(category).push(q)
  }

  // 已知分类按 CATEGORIES 的业务顺序；未知分类按首次出现顺序接在后面
  const known = CATEGORIES.filter((c) => buckets.has(c))
  const unknown = Array.from(buckets.keys()).filter((c) => !CATEGORIES.includes(c))

  return [...known, ...unknown].map((category) => ({
    category,
    items: buckets.get(category),
    count: buckets.get(category).length,
  }))
}

/**
 * 按分类数量降序，**并列时保持传入顺序**。
 *
 * 不依赖 `sort` 的稳定性（旧引擎不保证）：先把原下标记下来，
 * 并列时按原下标比 —— 效果等同于稳定排序，但显式可见。
 */
function sortByCount(cats) {
  return cats
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.count - a.g.count || a.i - b.i)
    .map(({ g }) => g)
}

/**
 * 再上一层：把分类聚到 9 个知识域里（2027-01）。
 *
 * 背景：收藏 / 错题本的汇总页原来是「一串分类卡按数量降序平铺」，
 * 分类涨到 37 个之后，同一屏里 MySQL 和 Nginx 混在一起排，
 * 看不出「数据库的题我欠了 12 道、网络只欠 1 道」这种域级判断。
 *
 * ## 与题库页 / 刷题页弹窗共用同一张分组表
 *
 * 域的定义只认 `CATEGORY_GROUPS` —— 三个入口里「数据库与存储」必须是同一批分类，
 * 口径分裂会出现「题库页有 10 个库、这里只有 8 个」这种对不上的情况。
 *
 * ## 排序规则（用户 2027-01 选定）
 *
 * - **域按声明顺序固定**：位置稳定才能形成肌肉记忆，不会因为今天错得多就跳上去
 * - **域内按数量降序**：同一域里「欠得最多的那一类」仍然自动浮上来
 * - 并列时保持 `CATEGORIES` 的业务顺序
 *
 * ## 只有一层，不增加层级
 *
 * 返回的是「域 → 分类」两级数据，但页面上仍是**一屏滚动**：域标题下面直接铺
 * 该域的分类卡。不点域、不换路由、URL 不变 —— 相比刷题页弹窗那种真下钻，
 * 这里要的只是「分组」，不是「多一次点击」。
 *
 * @param {Array} list 题目数组（每项需有 category 字段）
 * @returns {Array<{ name: string, hint: string, categories: Array, count: number }>}
 *   只保留**真的有题**的域；域内分类也只剩有题的。
 */
export function groupByDomain(list) {
  const cats = groupByCategory(list)
  if (!cats.length) return []

  const buckets = new Map()
  for (const g of cats) {
    // groupOf 返回 null = 分组表没登记（新增分类还没挂上去），统一收进兜底域
    const domain = groupOf(g.category) || '未归类'
    if (!buckets.has(domain)) buckets.set(domain, [])
    buckets.get(domain).push(g)
  }

  const out = []
  for (const def of CATEGORY_GROUPS) {
    const items = buckets.get(def.name)
    if (!items || !items.length) continue
    out.push({
      name: def.name,
      hint: def.hint,
      categories: sortByCount(items),
      count: items.reduce((sum, g) => sum + g.count, 0),
    })
  }

  // 枚举外的分类不静默丢弃：兜底域永远排在最后，与 groupCategories 的做法一致
  const extra = buckets.get('未归类')
  if (extra && extra.length) {
    out.push({
      name: '未归类',
      hint: '题库里出现了分组表没登记的分类',
      categories: sortByCount(extra),
      count: extra.reduce((sum, g) => sum + g.count, 0),
    })
  }

  return out
}
