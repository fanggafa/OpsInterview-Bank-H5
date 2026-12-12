import { describe, expect, it } from 'vitest'
import { REVIEW_META, reviewMeta } from '@/utils/reviewMode'
import { REVIEW_MODES, REVIEW_SIZES } from '@/utils/constants'

/**
 * 复习赛元数据表（`REVIEW_META`）的登记守卫。
 *
 * 这张表是把原先散在 `PracticeView.vue` 里的**四条平行 if 链**收拢而来的：
 * 顶栏标题、空态标题、空态说明、题源，各自一条按 `reviewKind` 判别的阶梯。
 * 加一种复习赛要在四处各插一段，漏一处不会被任何测试拦住 ——
 * 表现为「顶栏对了，空态还是上一个模式的文案」。
 *
 * 所以这个文件测的核心不是「某段文案等于某个字符串」，而是
 * **登记完整性**：新加一种复习赛却忘了在表里加一项，这里会红。
 */

/** 假题库 / 假 store，够 collect() 跑通即可 */
const CONTEXT = {
  bank: {
    questions: [
      { id: 1, type: 'single', category: 'Nginx', question: 'q1', options: [], answer: 'A' },
      { id: 2, type: 'short', category: 'Nginx', question: 'q2', answer: 'a2' },
      { id: 3, type: 'single', category: 'Linux 基础', question: 'q3', options: [], answer: 'A' },
      { id: 4, type: 'single', category: 'Nginx', question: 'q4', options: [], answer: 'A' },
    ],
    questionMap: new Map(),
  },
  study: {
    isWrong: (id) => id === 1,
    dueIds: [3],
  },
  category: 'Nginx',
}
CONTEXT.bank.questionMap = new Map(CONTEXT.bank.questions.map((q) => [q.id, q]))

describe('REVIEW_META · 登记完整性', () => {
  /**
   * 这条是整张表存在的意义：`REVIEW_MODES` 是「有哪几种复习赛」的唯一真相源，
   * 表里必须不多不少正好覆盖它。
   *
   * 漏加 → 页面查表拿到 null → 顶栏不显示标题、题源为 undefined 直接抛错。
   * 多加 → 死键，没人会用到，但会让人以为有这么一种模式。
   */
  it('键与 REVIEW_MODES 完全一致（不多不少）', () => {
    expect(Object.keys(REVIEW_META).sort()).toEqual([...REVIEW_MODES].sort())
  })

  it('每隔模式都有非空的标题 / 空态标题 / 空态说明', () => {
    REVIEW_MODES.forEach((mode) => {
      const m = REVIEW_META[mode]
      expect(typeof m.title, `${mode}.title 应为函数`).toBe('function')
      expect(m.title(CONTEXT), `${mode} 的标题为空`).toBeTruthy()
      expect(m.emptyTitle, `${mode} 缺少 emptyTitle`).toBeTruthy()
      expect(m.emptyDesc, `${mode} 缺少 emptyDesc`).toBeTruthy()
    })
  })

  it('每隔模式都有可调用的 collect 与布尔型 ordered', () => {
    REVIEW_MODES.forEach((mode) => {
      const m = REVIEW_META[mode]
      expect(typeof m.collect, `${mode}.collect 应为函数`).toBe('function')
      expect(Array.isArray(m.collect(CONTEXT)), `${mode}.collect 应返回数组`).toBe(true)
      expect(typeof m.ordered, `${mode}.ordered 应为布尔值`).toBe('boolean')
    })
  })

  it('每隔模式都有登记题量（否则 REVIEW_SIZES[kind] 是 undefined）', () => {
    REVIEW_MODES.forEach((mode) => {
      expect(REVIEW_SIZES[mode], `REVIEW_SIZES 缺少 ${mode}`).toBeGreaterThan(0)
    })
  })
})

describe('REVIEW_META · 各模式的差异是真实的', () => {
  it('每日一刷：全库随机，标题固定', () => {
    expect(REVIEW_META.dailyDrill.title(CONTEXT)).toBe('每日一刷')
    expect(REVIEW_META.dailyDrill.ordered).toBe(false)
    expect(REVIEW_META.dailyDrill.collect(CONTEXT)).toHaveLength(4)
  })

  it('每日复习：只取错题本里的题', () => {
    expect(REVIEW_META.wrong.title(CONTEXT)).toBe('每日复习')
    expect(REVIEW_META.wrong.ordered).toBe(false)
    const got = REVIEW_META.wrong.collect(CONTEXT)
    expect(got.map((q) => q.id)).toEqual([1])
  })

  /**
   * `due` 是唯一 `ordered: true` 的模式。
   *
   * 这条守的是一个具体后果：`dueIds` 已按逾期程度排好序（逾期最久在前），
   * 抽题时若被打乱，「最该先补的」就被冲掉了。
   */
  it('间隔复习：按到期顺序取题，且是唯一保序的模式', () => {
    expect(REVIEW_META.due.title(CONTEXT)).toBe('间隔复习')
    expect(REVIEW_META.due.ordered).toBe(true)
    expect(REVIEW_META.due.collect(CONTEXT).map((q) => q.id)).toEqual([3])

    const ordered = REVIEW_MODES.filter((m) => REVIEW_META[m].ordered)
    expect(ordered, 'only due preserves order').toEqual(['due'])
  })

  it('薄弱项：只取该分类的选择题（排除简答题与其他分类）', () => {
    const got = REVIEW_META.weak.collect(CONTEXT)
    expect(got.map((q) => q.id)).toEqual([1, 4])
    expect(got.every((q) => q.category === 'Nginx')).toBe(true)
    expect(got.every((q) => q.type !== 'short')).toBe(true)
    expect(REVIEW_META.weak.ordered).toBe(false)
  })

  /**
   * 薄弱项标题是唯一带参数的：用户点的是「监控告警」这一项，
   * 顶栏就该写着「薄弱 · 监控告警」，否则做完一轮都不知道在补哪一块。
   */
  it('薄弱项标题带分类名，无分类时回退', () => {
    expect(REVIEW_META.weak.title({ category: '监控告警' })).toBe('薄弱 · 监控告警')
    expect(REVIEW_META.weak.title({ category: '' })).toBe('薄弱推荐')
    expect(REVIEW_META.weak.title({})).toBe('薄弱推荐')
  })

  /**
   * 各模式空态**必须互不相同**。
   *
   * 「错题本是空的」和「题库还没有题」是完全不同的意思：
   * 间隔复习待复习为零几乎总是「今天没有到期的题」，而不是题库空了 ——
   * 说错了用户会以为题库加载失败。
   * 若哪天有人图省事把空态统一成一句，这条会红。
   */
  it('各模式的空态标题互不相同', () => {
    const titles = REVIEW_MODES.map((m) => REVIEW_META[m].emptyTitle)
    expect(new Set(titles).size, `空态标题重复：${titles.join(' / ')}`).toBe(titles.length)
  })

  it('各模式的空态说明互不相同', () => {
    const descs = REVIEW_MODES.map((m) => REVIEW_META[m].emptyDesc)
    expect(new Set(descs).size).toBe(descs.length)
  })
})

describe('reviewMeta · 查询', () => {
  it('合法 kind 返回对应项', () => {
    REVIEW_MODES.forEach((mode) => {
      expect(reviewMeta(mode)).toBe(REVIEW_META[mode])
    })
  })

  /**
   * 非法 kind 必须返回 null，**不能塞一个默认项**。
   *
   * 页面用 `meta` 是否存在来判断「这是不是复习赛」。若这里回退到
   * dailyDrill，那么普通刷题的顶栏就会写上「每日一刷」——
   * 用户从题库点进来发现标题是错的。
   */
  it('空串 / 未知值 / 原型链上的键 一律返回 null', () => {
    expect(reviewMeta('')).toBeNull()
    expect(reviewMeta(undefined)).toBeNull()
    expect(reviewMeta(null)).toBeNull()
    expect(reviewMeta('nope')).toBeNull()
    // 原型链上的键不能被当成合法模式（用 hasOwnProperty 而不是 in）
    expect(reviewMeta('toString')).toBeNull()
    expect(reviewMeta('constructor')).toBeNull()
  })
})
