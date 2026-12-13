import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useStudyStore } from '@/stores/studyStore'
import { useBankStore } from '@/stores/bankStore'
import { STATUS, STORAGE_KEYS } from '@/utils/constants'
import { toDateKey } from '@/utils/format'

/**
 * 构造一个最小的题库：3分类，各若干题（**简答题**）。
 *
 * 这批用例覆盖「自评 / 掌握率 / 收藏 / 持久化」，本来就是简答题语义。
 * 2026-11 起错题本只收选择题，所以**错题本相关用例会各自局部换用选择题夹具**，
 * 而不是把这份全局夹具改成选择题（那会连带改坏掌握率等断言）。
 */
const FIXTURE = [
  { id: 1, category: 'A', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t'], frequency: '高频' },
  { id: 2, category: 'A', difficulty: '中等', question: 'q2', answer: 'a2', tags: ['t'], frequency: '高频' },
  { id: 3, category: 'B', difficulty: '中等', question: 'q3', answer: 'a3', tags: ['t'], frequency: '中频' },
  { id: 4, category: 'B', difficulty: '困难', question: 'q4', answer: 'a4', tags: ['t'], frequency: '中频' },
  { id: 5, category: 'C', difficulty: '困难', question: 'q5', answer: 'a5', tags: ['t'], frequency: '低频' },
]

/** 错题本用例专用的选择题夹具（错题本只收选择题） */
const CHOICE_FIXTURE = [
  { id: 1, type: 'single', category: 'A', difficulty: '简单', question: 'q1', answer: ['A'], tags: ['t'], frequency: '高频' },
  { id: 2, type: 'single', category: 'A', difficulty: '中等', question: 'q2', answer: ['A'], tags: ['t'], frequency: '高频' },
  { id: 3, type: 'single', category: 'B', difficulty: '中等', question: 'q3', answer: ['A'], tags: ['t'], frequency: '中频' },
  { id: 4, type: 'single', category: 'B', difficulty: '困难', question: 'q4', answer: ['A'], tags: ['t'], frequency: '中频' },
  { id: 5, type: 'single', category: 'C', difficulty: '困难', question: 'q5', answer: ['A'], tags: ['t'], frequency: '低频' },
]

let bank
let study

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  bank = useBankStore()
  bank.questions = FIXTURE
  study = useStudyStore()
})

describe('markKnow / markUnknown', () => {
  it('首次自评写入 status/times/lastReviewed', () => {
    const before = Date.now()
    study.markKnow(1)
    const rec = study.recordOf(1)
    expect(rec.status).toBe(STATUS.KNOW)
    expect(rec.times).toBe(1)
    expect(rec.lastReviewed).toBeGreaterThanOrEqual(before)
  })

  it('重复自评累加 times 并覆盖 status', () => {
    study.markUnknown(2)
    study.markUnknown(2)
    study.markKnow(2)
    const rec = study.recordOf(2)
    expect(rec.times).toBe(3)
    expect(rec.status).toBe(STATUS.KNOW)
  })

  it('非法 id 不写入', () => {
    study.markKnow('abc')
    expect(Object.keys(study.records)).toHaveLength(0)
  })
})

describe('统计口径（PRD §五.4）', () => {
  it('题库为空时 progressRate 为 null', () => {
    bank.questions = []
    expect(study.progressRate).toBeNull()
  })

  it('progressRate = 已刷 / 总题', () => {
    study.markKnow(1)
    study.markKnow(2)
    expect(study.reviewedCount).toBe(2)
    expect(study.progressRate).toBe(40) // 2/5
  })

  /**
   * 2026-12 口径修正：简答掌握率改为**覆盖率**。
   *
   * 旧口径 `会 / (会 + 不会)` 的分母只含已自评的题，导致「只背了 3 道且都答会」
   * 显示成「掌握 100%」—— 用户直接指出这不代表题库的掌握程度。
   * 现在分母固定为**全库简答题数**，没自评的题等同于没掌握。
   */
  it('masteryRate = 会 ÷ 全库简答（覆盖率），全库为空时为 null', () => {
    // 夹具 5 道全是简答：一道没自评 → 0/5 = 0%，这是准确的「还没掌握」
    expect(study.masteryRate).toBe(0)
    study.markKnow(1)
    // 1/5 = 20%，**不是** 1/(1+0) = 100%
    expect(study.masteryRate).toBe(20)
    study.markUnknown(2)
    // 仍然只有 1 道会 → 1/5 = 20%，答错不会扣分，只是没加分
    expect(study.masteryRate).toBe(20)

    // 全库无简答题 → 分母为 0 → null
    bank.questions = []
    expect(study.masteryRate).toBeNull()
  })

  it('masteryRate 不因重复自评同一题而虚高', () => {
    study.markKnow(1)
    study.markKnow(1)
    study.markKnow(1)
    // 分子按题去重：还是 1 道题 / 5 道 = 20%
    expect(study.masteryRate).toBe(20)
  })

  it('choiceRate = 累计答对 ÷ 累计作答（含重复作答）', () => {
    bank.questions = CHOICE_FIXTURE
    // 没答过 → 分母为 0 → null（不是 0%，那会被读成「全错」）
    expect(study.choiceRate).toBeNull()

    study.markKnow(1)
    expect(study.choiceRate).toBe(100) // 1/1

    study.markUnknown(2)
    expect(study.choiceRate).toBe(50) // 1/2

    // 同一道题再答对两次：累计 3 对 / 4 次 = 75%
    study.markKnow(1)
    study.markKnow(1)
    expect(study.choiceRate).toBe(75)
  })

  it('choiceMasteryRate = 已掌握 ÷ 全库选择（覆盖率），与正确率不是一回事', () => {
    bank.questions = CHOICE_FIXTURE // 5 道选择题
    // 一道没做 → 0/5 = 0%，准确表示「还没掌握」，不是 null
    expect(study.choiceMasteryRate).toBe(0)

    study.markKnow(1)
    // 1/5 = 20%，**不是** 1/1 = 100%
    expect(study.choiceMasteryRate).toBe(20)
    // 同一时刻正确率是 100%（做 1 道对 1 道）—— 两个数必须不同
    expect(study.choiceRate).toBe(100)

    // 答错只是没加分，不扣掌握率
    study.markUnknown(2)
    expect(study.choiceMasteryRate).toBe(20)
    expect(study.choiceRate).toBe(50)

    // 分母是全库选择题，与作答次数无关：再答对同一题不改变掌握率
    study.markKnow(1)
    expect(study.choiceMasteryRate).toBe(20)
  })

  it('choiceMasteryRate 不把简答题算进分母', () => {
    /**
     * 简答题没有 `type` 字段，选择题有（`single` / `multiple`）。
     * 这里混入 1 道简答（id 99，避开重复）+ 5 道选择。
     */
    const shortQ = { id: 99, category: 'A', difficulty: '简单', question: 'qs', answer: 'as', tags: ['t'], frequency: '高频' }
    bank.questions = [...CHOICE_FIXTURE, shortQ]

    study.markKnow(99) // 掌握的是简答题
    // 分子为 0（没掌握任何选择题），分母只算 5 道选择题 → 0%
    expect(study.choiceMasteryRate).toBe(0)

    // 全库无选择题 → null，避免 0/0 变 NaN
    bank.questions = [shortQ]
    expect(study.choiceMasteryRate).toBeNull()
  })

  it('今日已刷只统计今天的记录', () => {
    study.markKnow(1)
    // 手工把 id=2 的记录挪到昨天
    const yesterday = Date.now() - 24 * 60 * 60 * 1000
    study.records = {
      ...study.records,
      2: { status: STATUS.KNOW, times: 1, lastReviewed: yesterday },
    }
    expect(study.todayReviewedCount).toBe(1)
  })

  it('分类掌握度按分类计算，分母为 0 为 null', () => {
    study.markKnow(1)
    study.markUnknown(2)
    const a = study.categoryStats.find((s) => s.category === 'A')
    expect(a).toMatchObject({ total: 2, know: 1, unknown: 1, reviewed: 2, mastery: 50 })

    const c = study.categoryStats.find((s) => s.category === 'C')
    expect(c.mastery).toBeNull()
  })

  it('未知 id 不参与统计（题库删题场景）', () => {
    study.records = {
      999: { status: STATUS.KNOW, times: 3, lastReviewed: Date.now() },
    }
    expect(study.reviewedCount).toBe(0)
    expect(study.knowCount).toBe(0)
  })
})

describe('错题本派生', () => {
  /**
   * 2026-11 起**错题本只收选择题**：
   * 简答题靠自评、没有客观对错，进了错题本也复习不了（错题复习只抽选择题），
   * 还会污染薄弱分类的统计。所以这一组用例换用选择题夹具。
   */
  beforeEach(() => {
    bank.questions = CHOICE_FIXTURE
  })

  it('答错（自评不会）后进入错题本', () => {
    study.markUnknown(1)
    expect(study.wrongList.map((q) => q.id)).toEqual([1])
  })

  /**
   * 回归：错题本不再是「最近一次答错」的实时镜像。
   *
   * 用户要求：答错和自评不会的都记录进去，但之后任意方式刷到后，
   * 累计三次都对就自动剔除。所以答对一次不该立刻移出。
   */
  it('答对一次不会立刻移出（要连对 3 次）', () => {
    study.markUnknown(1)
    study.markKnow(1)
    expect(study.wrongList.map((q) => q.id)).toEqual([1])
    expect(study.streakOf(1)).toBe(1)
  })

  it('连对 3 次后自动移出错题本', () => {
    study.markUnknown(1)
    study.markKnow(1)
    study.markKnow(1)
    expect(study.wrongList.map((q) => q.id)).toEqual([1])

    study.markKnow(1) // 第 3 次
    expect(study.wrongList).toHaveLength(0)
    expect(study.isWrong(1)).toBe(false)
  })

  it('中途答错会把连对计数清零，重新数', () => {
    study.markUnknown(1)
    study.markKnow(1)
    study.markKnow(1)
    study.markUnknown(1) // 又错一次
    expect(study.streakOf(1)).toBe(0)

    study.markKnow(1)
    study.markKnow(1)
    expect(study.wrongList.map((q) => q.id)).toEqual([1])
    study.markKnow(1)
    expect(study.wrongList).toHaveLength(0)
  })

  it('本来就不在错题本的题，答对多少次都不会进错题本', () => {
    study.markKnow(2)
    study.markKnow(2)
    study.markKnow(2)
    expect(study.isWrong(2)).toBe(false)
    expect(study.wrongList).toHaveLength(0)
  })

  it('按题库顺序返回', () => {
    study.markUnknown(3)
    study.markUnknown(1)
    expect(study.wrongList.map((q) => q.id)).toEqual([1, 3])
  })

  it('已毕业的题再次答错，重新进入错题本并从 0 开始数', () => {
    study.markUnknown(1)
    study.markKnow(1)
    study.markKnow(1)
    study.markKnow(1)
    expect(study.isWrong(1)).toBe(false)

    study.markUnknown(1)
    expect(study.isWrong(1)).toBe(true)
    expect(study.streakOf(1)).toBe(0)
  })
})

describe('收藏', () => {
  /**
   * 收藏的 fixture 用简答题。
   *
   * 2026-12 起**两种题型都能收藏**（用户要求「选择题怎么没有收藏星星」），
   * 所以这里不再需要为了绕过限制而特意挑题型 —— 简答题只是历史沿用。
   */
  beforeEach(() => {
    bank.questions = [
      { id: 1, type: 'short', category: 'A', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t'], frequency: '高频' },
      { id: 2, type: 'short', category: 'A', difficulty: '中等', question: 'q2', answer: 'a2', tags: ['t'], frequency: '高频' },
      { id: 3, type: 'short', category: 'B', difficulty: '中等', question: 'q3', answer: 'a3', tags: ['t'], frequency: '中频' },
    ]
    study.favorites = []
  })

  it('toggle 添加与取消', () => {
    expect(study.isFavorite(1)).toBe(false)
    study.toggleFavorite(1)
    expect(study.isFavorite(1)).toBe(true)
    study.toggleFavorite(1)
    expect(study.isFavorite(1)).toBe(false)
  })

  it('选择题也能收藏（2026-12 推翻「只收简答题」旧规则）', () => {
    bank.questions = [
      { id: 7, type: 'single', category: 'A', difficulty: '简单', question: 'c1', answer: ['A'], tags: ['t'], frequency: '高频' },
    ]
    study.favorites = []
    study.toggleFavorite(7)
    expect(study.isFavorite(7)).toBe(true)
    expect(study.favorites).toEqual([7])
    // 再点一次能取消
    study.toggleFavorite(7)
    expect(study.isFavorite(7)).toBe(false)
  })

  it('收藏列表按收藏时间倒序', () => {
    study.toggleFavorite(1)
    study.toggleFavorite(3)
    study.toggleFavorite(2)
    expect(study.favoriteList.map((q) => q.id)).toEqual([2, 3, 1])
  })

  it('题库中不存在的收藏 id 不出现在列表', () => {
    study.favorites = [999, 1]
    expect(study.favoriteList.map((q) => q.id)).toEqual([1])
  })
})

describe('进度与清空', () => {
  it('saveProgress 写入并带 updatedAt', () => {
    study.saveProgress({ mode: 'random', category: 'A', index: 3 })
    expect(study.progress).toMatchObject({ mode: 'random', category: 'A', index: 3 })
    expect(study.progress.updatedAt).toBeGreaterThan(0)
  })

  it('index 负数归零', () => {
    study.saveProgress({ mode: 'sequential', index: -5 })
    expect(study.progress.index).toBe(0)
  })

  it('clearRecords 同时清进度', () => {
    study.markKnow(1)
    study.saveProgress({ mode: 'random', index: 2 })
    study.clearRecords()
    expect(study.records).toEqual({})
    expect(study.progress).toBeNull()
  })

  it('clearFavorites 清空收藏', () => {
    study.toggleFavorite(1)
    study.clearFavorites()
    expect(study.favorites).toEqual([])
  })
})

describe('localStorage 持久化', () => {
  it('写入后能从 storage 读到（flush 后）', async () => {
    study.markKnow(1)
    study.toggleFavorite(1)
    const { flushAll } = await import('@/utils/storage')
    flushAll()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.RECORDS))['1'].status).toBe(STATUS.KNOW)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.FAVORITES))).toEqual([1])
  })

  it('损坏的记录数据被忽略（坏 status 不进 records）', async () => {
    localStorage.setItem(STORAGE_KEYS.RECORDS, '{"1": {"status": "bogus"}}')
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const freshBank = useBankStore()
    freshBank.questions = FIXTURE
    const fresh = useStudyStore()
    // 归一化时坏记录被丢弃，store 里是空对象
    expect(fresh.records).toEqual({})
  })

  it('旧的记录结构（没有 streak / inWrong）自动补齐字段', async () => {
    // 老版本只存 status/times/lastReviewed
    localStorage.setItem(
      STORAGE_KEYS.RECORDS,
      JSON.stringify({
        1: { status: STATUS.UNKNOWN, times: 2, lastReviewed: 1700000000000 },
        2: { status: STATUS.KNOW, times: 3, lastReviewed: 1700000000000 },
      })
    )
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const freshBank = useBankStore()
    freshBank.questions = FIXTURE
    const fresh = useStudyStore()

    // 答错的进错题本、连对数为 0；答对的不在错题本
    expect(fresh.recordOf(1)).toMatchObject({ streak: 0, inWrong: true })
    expect(fresh.recordOf(2)).toMatchObject({ streak: 0, inWrong: false })
    // 统计仍按原口径
    expect(fresh.reviewedCount).toBe(2)
  })
})

describe('getMastery', () => {
  it('返回聚合指标', () => {
    study.markKnow(1)
    study.markUnknown(2)
    const m = study.getMastery()
    // masteryRate 是覆盖率：1 道会 / 5 道简答 = 20%（旧口径是 50%）
    expect(m).toMatchObject({ knowCount: 1, unknownCount: 1, reviewedCount: 2, masteryRate: 20 })
    expect(m.progressRate).toBe(40)
  })
})

describe('dailyStats · 热力图日计数', () => {
  /**
   * 口径是**题目**，不是作答次数。
   *
   * 热力图旁边写「练习 N 题」，若同一题刷 3 次算 3 题，
   * 这个数字就是次数、量词却是「题」，对不上。
   * 同时也要和「今日已刷」（去重题数）一致，否则首页和热力图打架。
   */
  it('同一道题当天刷多次只算 1 题', () => {
    study.markKnow(1)
    expect(study.dailyStats[toDateKey()]).toBe(1)

    study.markKnow(1)
    study.markUnknown(1)
    expect(study.dailyStats[toDateKey()]).toBe(1)
  })

  it('不同的题各算 1 题', () => {
    study.markKnow(1)
    study.markKnow(2)
    study.markUnknown(3)
    expect(study.dailyStats[toDateKey()]).toBe(3)
  })

  it('与「今日已刷」口径一致（同一题反复刷，两边都不涨）', () => {
    study.markKnow(1)
    study.markKnow(2)
    const before = { daily: study.dailyStats[toDateKey()], tile: study.todayReviewedCount }

    study.markKnow(1)
    study.markKnow(2)
    expect(study.dailyStats[toDateKey()]).toBe(before.daily)
    expect(study.todayReviewedCount).toBe(before.tile)
  })

  it('答错也计入（练了就是练了，不分对错）', () => {
    study.markKnow(1)
    study.markUnknown(2)
    expect(study.dailyStats[toDateKey()]).toBe(2)
  })

  it('日计数落盘，重新读取后仍在', async () => {
    study.markKnow(1)
    study.markUnknown(2)
    // 写入是节流的，必须 flush 后才能真正落盘
    const { flushAll } = await import('@/utils/storage')
    flushAll()

    setActivePinia(createPinia())
    const fresh = useStudyStore()
    expect(fresh.dailyStats[toDateKey()]).toBe(2)
  })

  /**
   * 历史是永久保留的（2026-12 去掉 400 天裁剪）。
   *
   * 原先超过 400 天的键会在下次写入时被删掉，理由是「热力图最多看一年」——
   * 但那是界面能力，不是数据寿命。删掉之后用户翻「2026 全年」，
   * 前半年的格子是空的，看着像那段时间没学过。
   */
  it('再老的日计数也不会被裁掉', async () => {
    const oldKey = toDateKey(Date.now() - 500 * 24 * 60 * 60 * 1000)
    const veryOldKey = toDateKey(Date.now() - 1200 * 24 * 60 * 60 * 1000)
    localStorage.setItem(
      STORAGE_KEYS.DAILY_STATS,
      JSON.stringify({ [oldKey]: 99, [veryOldKey]: 7 })
    )
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()

    setActivePinia(createPinia())
    const fresh = useStudyStore()
    expect(fresh.dailyStats[oldKey]).toBe(99)

    fresh.markKnow(1)
    // 三年多以前的也还在
    expect(fresh.dailyStats[oldKey]).toBe(99)
    expect(fresh.dailyStats[veryOldKey]).toBe(7)
    expect(fresh.dailyStats[toDateKey()]).toBe(1)
  })

  it('结构损坏的数据整体丢弃，不污染统计', async () => {
    localStorage.setItem(STORAGE_KEYS.DAILY_STATS, JSON.stringify({ 不合法: 'x' }))
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()
    expect(fresh.dailyStats).toEqual({})
  })
})

/**
 * 历史回填：老用户升级上来时 `oi_daily_stats` 是空的，
 * 但 `records` 里有一堆 `lastReviewed` —— 不回填的话热力图
 * 会对着有几百道作答记录的用户显示「练习 0 次 · 坚持 0 天」。
 */
describe('backfillDailyStatsOnce · 历史回填', () => {
  /** 造一批「N 天前作答过」的记录 */
  function seedRecords(specs) {
    const records = {}
    specs.forEach(([daysAgo, count], gi) => {
      const ts = Date.now() - daysAgo * 24 * 60 * 60 * 1000
      for (let i = 0; i < count; i += 1) {
        records[1000 + gi * 100 + i] = {
          status: 'know',
          times: 1,
          lastReviewed: ts,
          streak: 1,
          inWrong: false,
          right: 1,
          wrong: 0,
        }
      }
    })
    localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records))
    return records
  }

  it('把 records 的 lastReviewed 按天汇总成日计数', async () => {
    seedRecords([[0, 5], [1, 3], [2, 7]])
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()

    expect(fresh.dailyStats).toEqual({}) // 回填前是空的
    fresh.backfillDailyStatsOnce()

    expect(fresh.dailyStats[toDateKey()]).toBe(5)
    expect(fresh.dailyStats[toDateKey(Date.now() - 86400000)]).toBe(3)
    expect(fresh.dailyStats[toDateKey(Date.now() - 2 * 86400000)]).toBe(7)
  })

  /**
   * 最关键的一条：不做标记的话，每次启动都会把同一批
   * `lastReviewed` 再加一遍，日计数会随启动次数线性膨胀。
   */
  it('只跑一次，重复调用不会把计数翻倍', async () => {
    seedRecords([[0, 5]])
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()

    fresh.backfillDailyStatsOnce()
    fresh.backfillDailyStatsOnce()
    fresh.backfillDailyStatsOnce()

    expect(fresh.dailyStats[toDateKey()]).toBe(5)
  })

  it('已有日计数时不覆盖（真实数据优先于回填）', async () => {
    seedRecords([[0, 5]])
    localStorage.setItem(STORAGE_KEYS.DAILY_STATS, JSON.stringify({ [toDateKey()]: 42 }))
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()

    fresh.backfillDailyStatsOnce()
    expect(fresh.dailyStats[toDateKey()]).toBe(42)
  })

  it('再早的记录也照样回填（历史无限期保留）', async () => {
    seedRecords([[500, 9], [1, 2]])
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()

    fresh.backfillDailyStatsOnce()
    expect(fresh.dailyStats[toDateKey(Date.now() - 500 * 86400000)]).toBe(9)
    expect(fresh.dailyStats[toDateKey(Date.now() - 86400000)]).toBe(2)
  })

  it('没有任何记录时保持空对象，不写脏数据', async () => {
    setActivePinia(createPinia())
    const fresh = useStudyStore()
    fresh.backfillDailyStatsOnce()
    expect(fresh.dailyStats).toEqual({})
  })
})

describe('clearRecords · 连热力图一起清', () => {
  /**
   * 只清 `records` 不清日计数，会出现自相矛盾的画面：
   * 顶部「已刷 0 题」，热力图却还挂着几百次练习的绿格子。
   */
  it('清空记录后日计数也清零', () => {
    study.markKnow(1)
    study.markKnow(2)
    expect(study.dailyStats[toDateKey()]).toBe(2)

    study.clearRecords()
    expect(study.dailyStats).toEqual({})
  })

  it('清空后允许重新回填（标记要一并清掉）', async () => {
    localStorage.setItem(STORAGE_KEYS.DAILY_STATS, JSON.stringify({ [toDateKey()]: 3 }))
    const { __resetPending } = await import('@/utils/storage')
    __resetPending()
    setActivePinia(createPinia())
    const fresh = useStudyStore()

    fresh.backfillDailyStatsOnce() // 打上「已迁移」标记
    fresh.clearRecords()

    // 再回填时应能重新写入（标记被清掉了）
    expect(localStorage.getItem('oi_daily_stats_backfilled')).toBeNull()
  })
})
