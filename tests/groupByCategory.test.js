import { describe, expect, it } from 'vitest'
import { groupByCategory, groupByDomain } from '@/utils/groupByCategory'
import { CATEGORIES } from '@/utils/constants'
import { CATEGORY_GROUPS } from '@/utils/categoryGroups'

/**
 * 按分类分组的纯函数。
 *
 * 它是「错题本 / 我的收藏」两个页面共用的分组规则 ——
 * 组顺序必须与题库页的分类筛选顺序一致（`CATEGORIES` 的业务优先级），
 * 这样用户在不同页面看到的分类排列才不会跳来跳去。
 */

const mk = (id, category, extra = {}) => ({
  id,
  type: 'short',
  category,
  difficulty: '中等',
  question: `q${id}`,
  answer: 'a',
  frequency: '中频',
  ...extra,
})

describe('groupByCategory', () => {
  it('空列表返回空数组', () => {
    expect(groupByCategory([])).toEqual([])
    expect(groupByCategory(null)).toEqual([])
    expect(groupByCategory(undefined)).toEqual([])
  })

  it('把同一分类的题聚成一组，并给出每题数', () => {
    const list = [mk(1, 'MySQL'), mk(2, 'MySQL'), mk(3, 'Redis')]
    const groups = groupByCategory(list)
    expect(groups).toHaveLength(2)
    // CATEGORIES 里 Redis(9) 排在 MySQL(10) 前面 —— 所以 Redis 组在前
    expect(groups[0].category).toBe('Redis')
    expect(groups[0].count).toBe(1)
    expect(groups[1].category).toBe('MySQL')
    expect(groups[1].count).toBe(2)
  })

  it('组顺序跟随 CATEGORIES，而不是题目出现顺序', () => {
    // 故意让 Redis 先出现，但它在 CATEGORIES 里比 MySQL 靠前
    const list = [mk(1, 'Redis'), mk(2, 'MySQL'), mk(3, 'Linux 基础')]
    const groups = groupByCategory(list)
    // CATEGORIES 顺序：Linux 基础(0) → Redis(9) → MySQL(10)
    expect(groups.map((g) => g.category)).toEqual(['Linux 基础', 'Redis', 'MySQL'])
  })

  it('组内保持调用方传入的顺序（收藏按时间倒序、错题按入本顺序）', () => {
    const list = [mk(9, 'MySQL'), mk(3, 'MySQL'), mk(7, 'MySQL')]
    const groups = groupByCategory(list)
    expect(groups[0].items.map((q) => q.id)).toEqual([9, 3, 7])
  })

  it('不丢题：所有分组的题数之和等于总数', () => {
    const list = [mk(1, 'MySQL'), mk(2, 'Nginx'), mk(3, 'MySQL'), mk(4, 'DNS')]
    const groups = groupByCategory(list)
    const total = groups.reduce((sum, g) => sum + g.count, 0)
    expect(total).toBe(list.length)
  })

  it('不在 CATEGORIES 里的分类排在最后（不静默丢掉）', () => {
    const list = [mk(1, '新分类'), mk(2, 'MySQL')]
    const groups = groupByCategory(list)
    expect(groups.map((g) => g.category)).toEqual(['MySQL', '新分类'])
  })

  it('题缺 category 时归入「未分类」，不抛错', () => {
    const list = [mk(1, undefined), mk(2, '')]
    const groups = groupByCategory(list)
    expect(groups).toHaveLength(1)
    expect(groups[0].category).toBe('未分类')
    expect(groups[0].count).toBe(2)
  })

  it('覆盖 CATEGORIES 全部已知分类时，顺序与 CATEGORIES 完全一致', () => {
    const list = CATEGORIES.map((c, i) => mk(i + 1, c))
    const groups = groupByCategory(list)
    expect(groups.map((g) => g.category)).toEqual(CATEGORIES)
  })
})

/**
 * 知识域分组（2027-01）。
 *
 * 收藏 / 错题本的汇总页在分类之上加一层知识域，但**不增加点击层级** ——
 * 返回的是「域 → 分类」数据，页面上仍是一屏滚动。
 *
 * 排序规则是用户明确选定的，两条都要守住：
 * ① 域按 `CATEGORY_GROUPS` 声明顺序**固定**，不按题量重排（位置要稳定）；
 * ② 域内按题量降序（同一块里「欠得最多的那一类」自动浮上来）。
 */
describe('groupByDomain', () => {
  it('空列表返回空数组', () => {
    expect(groupByDomain([])).toEqual([])
    expect(groupByDomain(null)).toEqual([])
    expect(groupByDomain(undefined)).toEqual([])
  })

  it('只保留真的有题的域', () => {
    const list = [mk(1, 'Linux 基础'), mk(2, 'MySQL')]
    const out = groupByDomain(list)
    expect(out.map((d) => d.name)).toEqual(['基础与网络', '数据库与存储'])
    // 没题的域（Web 与中间件、容器与云原生…）一个都不出现
    expect(out).toHaveLength(2)
  })

  it('域顺序按声明固定，不按题量重排', () => {
    // 数据库 10 道、基础 2 道；按数量排的话数据库会在最前
    const list = [
      ...Array.from({ length: 10 }, (_, i) => mk(100 + i, 'MySQL')),
      ...Array.from({ length: 2 }, (_, i) => mk(200 + i, 'Linux 基础')),
    ]
    const out = groupByDomain(list)
    expect(out.map((d) => d.name)).toEqual(['基础与网络', '数据库与存储'])
  })

  it('域内按题量降序（同为「基础与网络」时网络 5 道排在 Linux 1 道前）', () => {
    const list = [
      mk(1, 'Linux 基础'),
      ...Array.from({ length: 5 }, (_, i) => mk(10 + i, '网络基础')),
    ]
    const out = groupByDomain(list)
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('基础与网络')
    expect(out[0].categories.map((g) => g.category)).toEqual(['网络基础', 'Linux 基础'])
  })

  it('域内题量并列时保持 CATEGORIES 的业务顺序', () => {
    // Linux 基础(0) 在 CATEGORIES 里早于 网络基础(1)，并列时它在前
    const list = [mk(1, '网络基础'), mk(2, 'Linux 基础')]
    const out = groupByDomain(list)
    expect(out[0].categories.map((g) => g.category)).toEqual(['Linux 基础', '网络基础'])
  })

  it('每个域带 name / hint / count，count 等于域内各分类之和', () => {
    const list = [
      ...Array.from({ length: 3 }, (_, i) => mk(i + 1, 'Linux 基础')),
      ...Array.from({ length: 2 }, (_, i) => mk(10 + i, 'DNS')),
    ]
    const out = groupByDomain(list)
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('基础与网络')
    expect(out[0].hint.trim()).not.toBe('')
    expect(out[0].count).toBe(5)
    expect(out[0].count).toBe(out[0].categories.reduce((s, g) => s + g.count, 0))
  })

  it('不丢题：所有域的 count 之和等于总题数', () => {
    const list = CATEGORIES.map((c, i) => mk(i + 1, c))
    const out = groupByDomain(list)
    const total = out.reduce((sum, d) => sum + d.count, 0)
    expect(total).toBe(list.length)
  })

  it('覆盖全部 CATEGORIES 时，域顺序与 CATEGORY_GROUPS 完全一致', () => {
    const list = CATEGORIES.map((c, i) => mk(i + 1, c))
    const out = groupByDomain(list)
    expect(out.map((d) => d.name)).toEqual(CATEGORY_GROUPS.map((g) => g.name))
  })

  it('未登记的分类收进「未归类」兜底域，且排在最后', () => {
    const list = [mk(1, '图数据库'), mk(2, 'MySQL')]
    const out = groupByDomain(list)
    expect(out.map((d) => d.name)).toEqual(['数据库与存储', '未归类'])
    expect(out[1].categories.map((g) => g.category)).toEqual(['图数据库'])
  })
})
