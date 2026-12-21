import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '@/utils/constants'
import {
  CATEGORY_GROUPS,
  COLLAPSED_GROUP_COUNT,
  groupCategories,
  groupOf,
} from '@/utils/categoryGroups'

/**
 * 分组表的**唯一职责**是「让 33 个分类好找」，所以测试也围绕两件事：
 *
 * ① **不丢分类** —— 每个分类都必须有归属，否则用户找不到它
 * ② **不重复** —— 一个分类同时属于两组会让题量统计翻倍
 *
 * 另外要守住「纯展示层」这个前提：这些测试不碰 `questions.json`，
 * 分组失败也只该影响 BankView，不该影响任何数据。
 */
describe('分类分组 · 覆盖率（不丢、不重）', () => {
  it('CATEGORIES 里的每个分类都出现在某个组里', () => {
    const missing = CATEGORIES.filter((c) => !groupOf(c))
    expect(missing, `这些分类没有归属：${missing.join('、')}`).toEqual([])
  })

  it('没有分类被重复登记到两个组', () => {
    const all = CATEGORY_GROUPS.flatMap((g) => g.categories)
    const seen = new Set()
    const dup = []
    for (const c of all) {
      if (seen.has(c)) dup.push(c)
      seen.add(c)
    }
    expect(dup, `重复登记：${dup.join('、')}`).toEqual([])
  })

  it('分组表里不该出现 CATEGORIES 之外的分类（防止改名后残留）', () => {
    const known = new Set(CATEGORIES)
    const extras = CATEGORY_GROUPS.flatMap((g) => g.categories).filter((c) => !known.has(c))
    expect(extras, `分组表里有不存在的分类：${extras.join('、')}`).toEqual([])
  })

  it('每组都有名字与说明文案，且名字不重复', () => {
    const names = CATEGORY_GROUPS.map((g) => g.name)
    expect(new Set(names).size).toBe(names.length)
    CATEGORY_GROUPS.forEach((g) => {
      expect(g.name.trim(), '组名不能为空').not.toBe('')
      expect(g.hint.trim(), `${g.name} 缺少说明`).not.toBe('')
      expect(g.categories.length, `${g.name} 是空组`).toBeGreaterThan(0)
    })
  })

  it('固定为 9 个知识域（用户确认的目标结构）', () => {
    expect(CATEGORY_GROUPS).toHaveLength(9)
  })
})

describe('groupOf', () => {
  it('已知分类返回所属组', () => {
    expect(groupOf('Linux 基础')).toBe('基础与网络')
    expect(groupOf('MySQL')).toBe('数据库与存储')
    expect(groupOf('Kubernetes')).toBe('容器与云原生')
    expect(groupOf('综合场景题')).toBe('综合场景')
  })

  it('未登记的分类返回 null（调用方用兜底组承接）', () => {
    expect(groupOf('图数据库')).toBeNull()
    expect(groupOf('')).toBeNull()
    expect(groupOf(undefined)).toBeNull()
  })
})

describe('groupCategories', () => {
  it('只保留有题的分组', () => {
    const out = groupCategories(['Linux 基础', 'MySQL'])
    expect(out.map((g) => g.name)).toEqual(['基础与网络', '数据库与存储'])
  })

  it('组内只保留有题的分类', () => {
    const out = groupCategories(['Linux 基础', 'MySQL'])
    expect(out[0].categories).toEqual(['Linux 基础'])
    expect(out[1].categories).toEqual(['MySQL'])
  })

  it('组内按题量降序（题多的靠前，少翻页）', () => {
    const counts = { 'Linux 基础': 5, MySQL: 1, Redis: 9, DNS: 3, '网络基础': 4, 'Shell 脚本': 2 }
    const out = groupCategories(Object.keys(counts), (c) => counts[c])

    const db = out.find((g) => g.name === '数据库与存储')
    expect(db.categories).toEqual(['Redis', 'MySQL'])

    const base = out.find((g) => g.name === '基础与网络')
    expect(base.categories).toEqual(['Linux 基础', '网络基础', 'DNS', 'Shell 脚本'])
  })

  it('不传 countOf 时保持分组表的声明顺序', () => {
    const out = groupCategories(['DNS', 'Linux 基础'])
    expect(out[0].categories).toEqual(['Linux 基础', 'DNS'])
  })

  it('未登记的分类收进「未归类」兜底组，不静默丢弃', () => {
    // ⚠️ 这里的示例必须是**当前确实没登记**的分类名。
    // 原来用 'Oracle' 当例子，2026-12 把 Oracle 正式立类后这条就失效了。
    const out = groupCategories(['Linux 基础', '图数据库', '时序数据库'])
    const fallback = out.find((g) => g.name === '未归类')
    expect(fallback).toBeTruthy()
    expect(fallback.categories).toEqual(['图数据库', '时序数据库'])
  })

  it('组顺序跟随声明顺序，不按题量重排', () => {
    // 故意让后面的组题量最大，组顺序仍应是声明顺序
    const counts = { '综合场景题': 100, 'Linux 基础': 1 }
    const out = groupCategories(Object.keys(counts), (c) => counts[c])
    expect(out.map((g) => g.name)).toEqual(['基础与网络', '综合场景'])
  })

  it('空输入返回空数组', () => {
    expect(groupCategories([])).toEqual([])
  })
})

describe('COLLAPSED_GROUP_COUNT', () => {
  it('为 0：左栏常驻，不再有折叠态', () => {
    expect(COLLAPSED_GROUP_COUNT).toBe(0)
  })
})
