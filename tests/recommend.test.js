import { describe, it, expect } from 'vitest'
import {
  REASON,
  REASON_LABEL,
  RECOMMEND_CONFIG,
  recommendWeakItems,
  pickWeakQuestions,
  describeWeakItem,
  weakRecommendGate,
} from '@/utils/recommend'
import { DAILY_DRILL_LIMIT_TEXT } from '@/utils/constants'

/**
 * 造题：默认造选择题，`type` 可覆盖。
 * id 从 1 开始递增，分类由参数指定。
 */
function makeQuestions(category, count, { type = 'single', startId = 1 } = {}) {
  return Array.from({ length: count }, (_, i) => ({
    id: startId + i,
    type,
    category,
    question: `q${startId + i}`,
  }))
}

/** 造学习记录：刷过 reviewed 题、其中 wrong 题进错题本 */
function makeRecords(questions, { reviewed = 0, wrong = 0 } = {}) {
  const rec = {}
  questions.slice(0, reviewed).forEach((q, i) => {
    rec[q.id] = {
      times: 1,
      inWrong: i < wrong,
      status: i < wrong ? 'unknown' : 'know',
      lastReviewed: Date.now(),
    }
  })
  return rec
}

/**
 * 补足「整体刷题量」。
 *
 * `MIN_OVERALL_REVIEWED` 是全局门槛：刷得太少时一律不推荐（等于一次每日一刷的题量），
 * 因为「一题没刷」不叫薄弱。但绝大多数用例只想测**某个分类的判定**，
 * 不该被全局门槛卡住。
 *
 * 这里塞一批「已刷完、全对」的填充题：它们覆盖 100%、没错题，
 * 三个 reason 分支都不命中，因此**不会自己出现在推荐里**，
 * 只负责把整体样本垫过门槛。分类名用 `__filler__` 便于识别。
 */
function padOverall(questions, records, n = 40) {
  const filler = Array.from({ length: n }, (_, i) => ({
    id: 900000 + i,
    type: 'single',
    category: '__filler__',
    question: `filler-${i}`,
  }))
  const merged = { ...records }
  filler.forEach((q) => {
    merged[q.id] = { times: 1, inWrong: false, status: 'know' }
  })
  return { questions: [...questions, ...filler], records: merged }
}

describe('recommendWeakItems · 基本行为', () => {
  it('空题库返回空数组', () => {
    expect(recommendWeakItems([], {})).toEqual([])
  })

  it('没有任何记录时不推荐（整体样本不足，见 MIN_OVERALL_REVIEWED）', () => {
    // 30 题、一题没刷 → 整体刷题量 0 < 30，不推荐
    const qs = makeQuestions('MySQL', 30)
    expect(recommendWeakItems(qs, {})).toEqual([])
  })

  it('整体刷够了但某分类没碰过，才推「还没练」', () => {
    const qs = makeQuestions('MySQL', 30)
    // 用填充题把整体样本垫过门槛，MySQL 本身仍然 0 覆盖
    const padded = padOverall(qs, {}, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    const hit = items.find((i) => i.category === 'MySQL')
    expect(hit).toBeDefined()
    expect(hit.reason).toBe(REASON.UNTOUCHED)
  })

  it('题量太小、剩余也不多的分类不推荐', () => {
    // 6 题刷了 5 题，只剩 1 题 —— 覆盖率 17% 但 uncovered=1 < MIN_SAMPLE
    const qs = makeQuestions('小分类', 6)
    const rec = makeRecords(qs, { reviewed: 5 })
    const padded = padOverall(qs, rec, 40)
    // 只有填充题（全对、全覆盖，不命中任何分支），小分类不够格
    expect(recommendWeakItems(padded.questions, padded.records)).toEqual([])
  })

  it('简答题不参与推荐（与 weakCategories 口径一致）', () => {
    const qs = makeQuestions('MySQL', 30, { type: 'short' })
    const padded = padOverall(qs, {}, 40)
    // 简答题连 total 都不计入，因此 MySQL 根本不出现在统计里
    expect(recommendWeakItems(padded.questions, padded.records)).toEqual([])
  })

  it('最多只推 MAX_ITEMS 个分类', () => {
    // 造 6 个都是「一题没刷」的大分类，全都够格
    const qs = []
    let id = 1
    for (let i = 0; i < 6; i++) {
      const part = makeQuestions(`C${i}`, 30, { startId: id })
      qs.push(...part)
      id += 30
    }
    const padded = padOverall(qs, {}, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    expect(items).toHaveLength(RECOMMEND_CONFIG.MAX_ITEMS)
    expect(items).toHaveLength(3)
  })
})

describe('recommendWeakItems · 三种理由的判定', () => {
  it('① 还没练：覆盖率过低且剩余够多', () => {
    const qs = makeQuestions('Redis', 50)
    const padded = padOverall(qs, {}, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    const hit = items.find((i) => i.category === 'Redis')
    expect(hit).toBeDefined()
    expect(hit.reason).toBe(REASON.UNTOUCHED)
    expect(hit.reasonLabel).toBe('还没练')
    expect(hit.coverage).toBe(0)
    expect(hit.uncovered).toBe(50)
  })

  it('② 错得多：刷够样本且错误率过线', () => {
    const qs = makeQuestions('监控告警', 40)
    // 刷 20 题、错 10 题 = 50% 错误率，覆盖 50%
    const rec = makeRecords(qs, { reviewed: 20, wrong: 10 })
    const padded = padOverall(qs, rec, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    const hit = items.find((i) => i.category === '监控告警')
    expect(hit).toBeDefined()
    expect(hit.reason).toBe(REASON.WEAK)
    expect(hit.reasonLabel).toBe('错得多')
    expect(hit.errorRate).toBe(50)
    expect(hit.coverage).toBe(50)
  })

  it('③ 没刷完：覆盖过半、仍有缺口、且错过题', () => {
    const qs = makeQuestions('Kubernetes', 100)
    // 刷 60 题（60%）、错 1 题 → 错误率 1.7% 不够「错得多」，
    // 但覆盖率 60% 过了「还没练」的门槛，未覆盖 40 题
    const rec = makeRecords(qs, { reviewed: 60, wrong: 1 })
    const padded = padOverall(qs, rec, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    const hit = items.find((i) => i.category === 'Kubernetes')
    expect(hit).toBeDefined()
    expect(hit.reason).toBe(REASON.INCOMPLETE)
    expect(hit.reasonLabel).toBe('没刷完')
    expect(hit.uncovered).toBe(40)
  })

  it('刷够了且几乎全对 → 不推荐（健康分类不该上榜）', () => {
    const qs = makeQuestions('虚拟化', 200)
    // 刷 200 题、错 5 题 = 2.5%，全部覆盖
    const rec = makeRecords(qs, { reviewed: 200, wrong: 5 })
    expect(recommendWeakItems(qs, rec)).toEqual([])
  })

  it('「没刷完」要求至少错过一题 —— 全对的话剩的只是没时间刷，催是噪音', () => {
    const qs = makeQuestions('网络基础', 100)
    // 刷 60 题、一题没错（整体样本已过 30 门槛）
    const rec = makeRecords(qs, { reviewed: 60, wrong: 0 })
    expect(recommendWeakItems(qs, rec)).toEqual([])
  })
})

describe('recommendWeakItems · 整体样本门槛（MIN_OVERALL_REVIEWED）', () => {
  /**
   * 这组用例守的是实测发现的缺陷：
   * 全新用户打开首页，第一张卡是「薄弱项推荐 安全与跳板机 · 93 题里只碰过 0 题」。
   * 「一题没刷」不叫薄弱，叫还没开始。
   */
  it('一题没刷时完全不推荐（不是「推荐一个最大的分类」）', () => {
    const qs = makeQuestions('安全与跳板机', 93)
    expect(recommendWeakItems(qs, {})).toEqual([])
  })

  it('差一题到门槛时仍不推荐', () => {
    const qs = makeQuestions('MySQL', 60)
    const rec = makeRecords(qs, { reviewed: RECOMMEND_CONFIG.MIN_OVERALL_REVIEWED - 1, wrong: 15 })
    expect(recommendWeakItems(qs, rec)).toEqual([])
  })

  it('刷满门槛题数后开始推荐', () => {
    const qs = makeQuestions('MySQL', 60)
    const rec = makeRecords(qs, { reviewed: RECOMMEND_CONFIG.MIN_OVERALL_REVIEWED, wrong: 15 })
    const items = recommendWeakItems(qs, rec)
    expect(items.length).toBeGreaterThan(0)
    expect(items[0].category).toBe('MySQL')
  })

  it('门槛按**所有分类合计**算，不是单个分类', () => {
    /**
     * 两个分类各刷 20 题 = 合计 40 ≥ 30，应该推荐；
     * 若误把门槛写成「单分类刷够 30」，两者都不够，就一条都没有。
     */
    const a = makeQuestions('A类', 60, { startId: 1 })
    const b = makeQuestions('B类', 60, { startId: 1000 })
    const rec = {
      ...makeRecords(a, { reviewed: 20, wrong: 12 }),
      ...makeRecords(b, { reviewed: 20, wrong: 12 }),
    }
    const items = recommendWeakItems([...a, ...b], rec)
    expect(items.length).toBeGreaterThan(0)
  })
})

describe('recommendWeakItems · 三条分支的分数可比（证据强度）', () => {
  /**
   * 这组用例守的是实机截图暴露的缺陷：
   * 种了「监控告警刷 30 错 15」，首页推荐的却是
   * 「安全与跳板机 · 93 题里只碰过 0 题」。
   *
   * 原因：三个分支的原始分都是 0–100 的百分数，却没加权 ——
   * 0 覆盖的大分类拿 (100-0)×volume ≈ 100 分，
   * 「错得多」的 50% 错误率只拿 50 分，于是空分类永远排第一。
   *
   * 证据强度应当是 WEAK > INCOMPLETE > UNTOUCHED：
   * 「真的在错」比「还没开始」更说明问题。
   */
  it('「错得多」排在一个更大的「还没练」分类之前', () => {
    // 大而空：150 题，一题没碰
    const big = makeQuestions('安全与跳板机', 150, { startId: 1 })
    // 中而错：40 题，刷 30 错 15（错误率 50%）
    const weakCat = makeQuestions('监控告警', 40, { startId: 5000 })
    const rec = makeRecords(weakCat, { reviewed: 30, wrong: 15 })

    const items = recommendWeakItems([...big, ...weakCat], rec)
    expect(items[0].category).toBe('监控告警')
    expect(items[0].reason).toBe(REASON.WEAK)
    // 空分类仍在榜上，只是排在后面
    expect(items.map((i) => i.category)).toContain('安全与跳板机')
  })

  it('「没刷完」排在「还没练」之前（半实证 > 纯推测）', () => {
    // 大而空
    const big = makeQuestions('安全与跳板机', 150, { startId: 1 })
    // 没刷完：100 题刷 60 错 2 → 覆盖率 60%，缺口 40 题，错误率低
    const partial = makeQuestions('Kubernetes', 100, { startId: 5000 })
    const rec = makeRecords(partial, { reviewed: 60, wrong: 2 })

    const items = recommendWeakItems([...big, ...partial], rec)
    const order = items.map((i) => i.category)
    expect(order.indexOf('Kubernetes')).toBeLessThan(order.indexOf('安全与跳板机'))
  })

  it('同一分支内部仍按原分数排（加权不改变分支内次序）', () => {
    // 两个都是「错得多」，错误率 80% 的应排在 40% 之前
    const worse = makeQuestions('错得多A', 40, { startId: 1 })
    const milder = makeQuestions('错得多B', 40, { startId: 5000 })
    const rec = {
      ...makeRecords(worse, { reviewed: 30, wrong: 24 }), // 80%
      ...makeRecords(milder, { reviewed: 30, wrong: 12 }), // 40%
    }
    const items = recommendWeakItems([...worse, ...milder], rec)
    expect(items[0].category).toBe('错得多A')
    expect(items[1].category).toBe('错得多B')
  })
})

describe('recommendWeakItems · 错误率不能单独决定推荐', () => {
  /**
   * 这组用例守的是本模块最核心的设计判断：
   * 只看错误率会推荐出「样本 3 题、错 3 题 = 100%」这种垃圾。
   */
  it('样本不足时，即使错误率 100% 也不推成「错得多」', () => {
    const qs = makeQuestions('Python', 55)
    // 只刷 3 题、全错 = 100%，但样本 < MIN_SAMPLE(5)
    const rec = makeRecords(qs, { reviewed: 3, wrong: 3 })
    const padded = padOverall(qs, rec, 40)
    const items = recommendWeakItems(padded.questions, padded.records)
    const hit = items.find((i) => i.category === 'Python')
    // 不会被判成 WEAK（样本不够）；但覆盖率 5% 很低、剩余 52 题，
    // 所以会被判成「还没练」—— 这才是这个分类真实的问题
    expect(hit).toBeDefined()
    expect(hit.reason).toBe(REASON.UNTOUCHED)
    expect(hit.reason).not.toBe(REASON.WEAK)
  })

  it('错误率低于 WEAK_RATE 时不判成「错得多」（25% 接近瞎蒙水平）', () => {
    const qs = makeQuestions('Linux 基础', 100)
    // 刷 40 题、错 8 题 = 20%，低于 30%
    const rec = makeRecords(qs, { reviewed: 40, wrong: 8 })
    const items = recommendWeakItems(qs, rec)
    // 覆盖 40%、剩 60 题、错过题 → 归入「没刷完」而不是「错得多」
    expect(items[0].reason).toBe(REASON.INCOMPLETE)
  })

  it('大分类的小错误率比小分类的大错误率更值得推', () => {
    const big = makeQuestions('大分类', 120, { startId: 1 })
    const small = makeQuestions('小分类X', 12, { startId: 1000 })

    // 大分类：刷 100 错 30 = 30%
    const bigRec = makeRecords(big, { reviewed: 100, wrong: 30 })
    // 小分类：刷 10 错 5 = 50%
    const smallRec = makeRecords(small, { reviewed: 10, wrong: 5 })

    const qs = [...big, ...small]
    const rec = { ...bigRec, ...smallRec }
    const items = recommendWeakItems(qs, rec)

    /**
     * 小分类错误率更高（50% > 30%），但题量权重更低（12/60 = 0.2 vs 1.0）：
     * 大分类 30 × 1.0 = 30；小分类 50 × 0.2 = 10。
     * 大分类应该排前面 —— 同样练错的概率，影响面大得多。
     */
    const bigItem = items.find((i) => i.category === '大分类')
    const smallItem = items.find((i) => i.category === '小分类X')
    expect(bigItem).toBeDefined()
    expect(bigItem.errorRate).toBe(30)
    expect(smallItem.errorRate).toBe(50)
    expect(items.indexOf(bigItem)).toBeLessThan(items.indexOf(smallItem))
  })
})

describe('recommendWeakItems · 输出结构', () => {
  it('每项都带齐界面需要的字段', () => {
    const qs = makeQuestions('MySQL', 60)
    const rec = makeRecords(qs, { reviewed: 20, wrong: 10 })
    const padded = padOverall(qs, rec, 40)
    const item = recommendWeakItems(padded.questions, padded.records).find(
      (i) => i.category === 'MySQL',
    )

    expect(item.category).toBe('MySQL')
    expect(item.total).toBe(60)
    expect(item.reviewed).toBe(20)
    expect(item.wrong).toBe(10)
    expect(item.uncovered).toBe(40)
    expect(item.coverage).toBe(33)
    expect(item.errorRate).toBe(50)
    expect(item.reasonLabel).toBeTruthy()
  })

  it('同分时按分类名字典序，顺序稳定可复现', () => {
    // 造三个同构分类，全都「一题没刷」，分数理应相同
    const mk = (name, startId) => makeQuestions(name, 30, { startId })
    const qs = [...mk('C', 1), ...mk('A', 100), ...mk('B', 200)]
    const padded = padOverall(qs, {}, 40)
    const first = recommendWeakItems(padded.questions, padded.records).map((i) => i.category)
    const second = recommendWeakItems(padded.questions, padded.records).map((i) => i.category)
    expect(first).toEqual(second)
    // 字典序：A < B < C
    expect(first).toEqual(['A', 'B', 'C'])
  })

  it('reasons 标签表覆盖所有理由类型', () => {
    Object.values(REASON).forEach((r) => {
      expect(REASON_LABEL[r]).toBeTruthy()
    })
  })
})

describe('pickWeakQuestions', () => {
  it('错题优先于刷过的题，刷过的优先于没刷过的', () => {
    const qs = makeQuestions('MySQL', 30)
    const rec = {
      // id 3 进错题本，id 2 刷过但没错
      [qs[2].id]: { times: 2, inWrong: true },
      [qs[1].id]: { times: 1, inWrong: false },
    }
    const picked = pickWeakQuestions(qs, 'MySQL', rec, { size: 3 })
    expect(picked[0].id).toBe(qs[2].id) // 错题在前
    expect(picked[1].id).toBe(qs[1].id) // 刷过的其次
    expect(picked[2].id).toBe(qs[0].id) // 没刷过的最后（id 最小）
  })

  it('默认取 QUESTIONS_PER_ITEM 道', () => {
    const qs = makeQuestions('MySQL', 50)
    expect(pickWeakQuestions(qs, 'MySQL', {})).toHaveLength(
      RECOMMEND_CONFIG.QUESTIONS_PER_ITEM,
    )
  })

  it('题量不足时返回全部，不凑数', () => {
    const qs = makeQuestions('MySQL', 4)
    expect(pickWeakQuestions(qs, 'MySQL', {})).toHaveLength(4)
  })

  it('指定分类不存在时返回空数组', () => {
    const qs = makeQuestions('MySQL', 10)
    expect(pickWeakQuestions(qs, '不存在的分类', {})).toEqual([])
  })

  it('不返回简答题', () => {
    const qs = [
      ...makeQuestions('MySQL', 5, { type: 'single', startId: 1 }),
      ...makeQuestions('MySQL', 5, { type: 'short', startId: 100 }),
    ]
    const picked = pickWeakQuestions(qs, 'MySQL', {}, { size: 10 })
    expect(picked).toHaveLength(5)
    expect(picked.every((q) => q.type !== 'short')).toBe(true)
  })

  it('同一份记录反复调用，结果完全一致（清单要能「说了就算」）', () => {
    const qs = makeQuestions('MySQL', 30)
    const rec = makeRecords(qs, { reviewed: 10, wrong: 3 })
    const a = pickWeakQuestions(qs, 'MySQL', rec).map((q) => q.id)
    const b = pickWeakQuestions(qs, 'MySQL', rec).map((q) => q.id)
    expect(a).toEqual(b)
  })
})

describe('describeWeakItem', () => {
  /**
   * 语体：与同区块兄弟卡一致，说「这个功能做什么」，
   * 不说「你缺什么」。兄弟卡是
   * `错题本抽 30 选择题 · 限时 30 分钟 · 连对 3 次移出`。
   *
   * 2026-12 改版：薄弱项从「不限时的推荐清单」变成「限时抽题考试」，
   * 所以副标题里的题源**写具体分类名**（用户原话是「从『薄弱 xx 分类』抽 30 选择题」），
   * 也不再出现「错题优先 / 按顺序刷 / 不限时」三段旧措辞。
   */
  const item = (over = {}) => ({ category: 'Nginx', reason: REASON.UNTOUCHED, total: 87, reviewed: 0, wrong: 0, ...over })

  it('题量够抽时：写出抽几道', () => {
    const text = describeWeakItem(item(), 30)
    expect(text).toContain('从薄弱项抽 30 题')
  })

  it('副标题不写具体分类名 —— 分类已在卡片标题里带色显示', () => {
    /**
     * 2026-12 用户要求：「这里部分文案改成 从薄弱项抽 30 题」。
     * 早先写的是 `从 Nginx 抽 30 题`，与标题里的分类名重复，
     * 长分类名还会把整行挤到换行。分类本身仍由标题显示，信息没丢。
     */
    const text = describeWeakItem(item({ category: '安全与跳板机' }), 30)
    expect(text).not.toContain('安全与跳板机')
    expect(text).toContain('从薄弱项抽')
  })

  it('分类总题量比一次抽的还少：退化成「抽全部 N 题」，不说从 8 题里抽 30 道', () => {
    const text = describeWeakItem(item({ total: 8 }), 30)
    expect(text).toContain('从薄弱项抽全部 8 题')
    expect(text).not.toContain('抽 30 题')
  })

  it('写明限时 30 分钟（它现在是限时自测，与每日一刷同类）', () => {
    const text = describeWeakItem(item(), 30)
    expect(text).toContain(`限时 ${DAILY_DRILL_LIMIT_TEXT}`)
    expect(text).not.toContain('不限时')
  })

  it('写明连对 3 次移出（与每日复习的规则一致）', () => {
    expect(describeWeakItem(item(), 30)).toContain('连对 3 次移出')
  })

  it('不再出现「错题优先 / 按顺序刷」——抽题已改为随机', () => {
    const withWrong = describeWeakItem(item({ reason: REASON.WEAK, wrong: 10 }), 30)
    expect(withWrong).not.toContain('错题优先')
    expect(withWrong).not.toContain('按顺序刷')
  })

  it('三段「·」分隔，每段不带句读', () => {
    const cases = [item(), item({ total: 8 }), item({ reason: REASON.INCOMPLETE, total: 100 })]
    for (const c of cases) {
      const parts = describeWeakItem(c, 30).split('·')
      expect(parts).toHaveLength(3)
      for (const p of parts) {
        expect(p.trim()).not.toMatch(/[，。；、]/)
        expect(p.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('不再出现「你没做到什么」的写法', () => {
    const cases = [item(), item({ reason: REASON.WEAK, wrong: 10 }), item({ reason: REASON.INCOMPLETE, total: 100 })]
    for (const c of cases) {
      const text = describeWeakItem(c, 30)
      expect(text).not.toMatch(/一道没刷|只刷过|没怎么碰过|还剩|错了|刷了 \d/)
      // 错误率是后台指标，斜杠是表格写法，都不该出现在卡片上
      expect(text).not.toContain('错误率')
      expect(text).not.toContain('/')
    }
  })

  it('非法输入返回空串，不抛错', () => {
    expect(describeWeakItem(null)).toBe('')
    expect(describeWeakItem({})).not.toContain('undefined')
    // 缺题量时不能写出「从薄弱项抽 NaN 题」
    expect(describeWeakItem(item({ total: NaN }), 30)).toBe('')
    expect(describeWeakItem(item({ total: 0 }), 30)).toBe('')
  })
})

describe('weakRecommendGate · 门槛进度', () => {
  const qs = makeQuestions('监控告警', 50)

  /**
   * 门槛题数不写死：它等于一次每日一刷的题量（`RECOMMEND_CONFIG.MIN_OVERALL_REVIEWED`
   * 直接引用 `REVIEW_SIZES.dailyDrill`）。写死数字的话，题量一改这组用例
   * 就会要求改测试，而它想守的其实是「差一题就不解锁」这个行为。
   */
  const REQ = RECOMMEND_CONFIG.MIN_OVERALL_REVIEWED

  it('一条记录都没有：还差满额', () => {
    const gate = weakRecommendGate(qs, {})
    expect(gate.reviewed).toBe(0)
    expect(gate.required).toBe(REQ)
    expect(gate.remaining).toBe(REQ)
    expect(gate.unlocked).toBe(false)
  })

  it('刷了一小部分：还差剩余题数', () => {
    const gate = weakRecommendGate(qs, makeRecords(qs, { reviewed: 10 }))
    expect(gate.reviewed).toBe(10)
    expect(gate.remaining).toBe(REQ - 10)
    expect(gate.unlocked).toBe(false)
  })

  it('刚好达到门槛：解锁，不再是负数', () => {
    const gate = weakRecommendGate(qs, makeRecords(qs, { reviewed: REQ }))
    expect(gate.reviewed).toBe(REQ)
    expect(gate.remaining).toBe(0)
    expect(gate.unlocked).toBe(true)
  })

  it('超过门槛时 remaining 仍是 0（不出现负数文案）', () => {
    const gate = weakRecommendGate(qs, makeRecords(qs, { reviewed: 45 }))
    expect(gate.remaining).toBe(0)
    expect(gate.unlocked).toBe(true)
  })

  /**
   * 统计口径必须和 `recommendWeakItems` 完全一致 ——
   * 否则会出现「卡片说还差 3 题，但推荐已经出来了」这种自相矛盾。
   */
  it('只数选择题，简答题不计入进度', () => {
    const mixed = [
      ...makeQuestions('监控告警', 10, { type: 'single', startId: 1 }),
      ...makeQuestions('监控告警', 40, { type: 'short', startId: 500 }),
    ]
    const rec = {}
    // 10 道选择题 + 40 道简答题全刷
    for (const q of mixed) rec[q.id] = { times: 1, inWrong: false, status: 'know' }
    const gate = weakRecommendGate(mixed, rec)
    expect(gate.reviewed).toBe(10)
    expect(gate.remaining).toBe(REQ - 10)
  })

  it('进了错题本但没记 times 的题，也算已刷（与推荐同一判定）', () => {
    const rec = {}
    for (const q of qs.slice(0, REQ)) rec[q.id] = { times: 0, inWrong: true, status: 'unknown' }
    const gate = weakRecommendGate(qs, rec)
    expect(gate.reviewed).toBe(REQ)
    expect(gate.unlocked).toBe(true)
  })

  it('门槛与 recommendWeakItems 同步：gate 解锁时推荐可以有内容', () => {
    const cases = [
      { reviewed: REQ - 1, expectUnlocked: false },
      { reviewed: REQ + 3, expectUnlocked: true },
    ]
    for (const c of cases) {
      const gate = weakRecommendGate(qs, makeRecords(qs, { reviewed: c.reviewed, wrong: 10 }))
      expect(gate.unlocked).toBe(c.expectUnlocked)
    }
  })

  it('非法输入不抛错', () => {
    expect(() => weakRecommendGate(null, null)).not.toThrow()
    const gate = weakRecommendGate(null, null)
    expect(gate.reviewed).toBe(0)
    expect(gate.unlocked).toBe(false)
  })
})

describe('recommend · 真实题库集成', () => {
  it('用真实 questions-index 跑一遍，不应抛错且字段合法', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const { decodeIndex } = await import('@/api/dataService')
    const raw = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/questions-index.json'), 'utf8'),
    )
    // 索引是列式 v2，用生产端解码函数还原成规范字段名
    const questions = decodeIndex(raw).map((q) => ({
      id: q.id,
      type: q.type,
      category: q.category,
    }))

    // 模拟「刷过 200 题」的记录
    const rec = {}
    questions.slice(0, 200).forEach((q, i) => {
      rec[q.id] = { times: 1, inWrong: i % 5 === 0 }
    })

    const items = recommendWeakItems(questions, rec)
    expect(items.length).toBeLessThanOrEqual(3)
    items.forEach((it) => {
      expect(typeof it.category).toBe('string')
      expect(it.total).toBeGreaterThan(0)
      expect(it.reviewed).toBeLessThanOrEqual(it.total)
      expect(it.uncovered).toBe(it.total - it.reviewed)
      expect(it.coverage).toBeGreaterThanOrEqual(0)
      expect(it.coverage).toBeLessThanOrEqual(100)
      expect(Object.values(REASON)).toContain(it.reason)
    })
  })
})
