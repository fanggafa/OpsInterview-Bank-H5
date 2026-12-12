import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import {
  INTERVALS,
  MAX_LEVEL,
  DAY_MS,
  nextSchedule,
  isDue,
  describeDue,
  pickDueIds,
} from '@/utils/spaced'

/**
 * 间隔重复（roadmap #10）的算法与 store 集成。
 *
 * 这里刻意**不测具体日期字符串**，只测「间隔天数」与「到期判断」——
 * 日期格式化是实现细节，改文案不该让测试红。
 */

describe('间隔重复 · 档位设计', () => {
  it('档位必须是递增的，且第一档是 1 天', () => {
    expect(INTERVALS[0]).toBe(1)
    for (let i = 1; i < INTERVALS.length; i++) {
      expect(INTERVALS[i]).toBeGreaterThan(INTERVALS[i - 1])
    }
  })

  it('MAX_LEVEL 指向最后一档', () => {
    expect(MAX_LEVEL).toBe(INTERVALS.length - 1)
  })
})

describe('间隔重复 · nextSchedule', () => {
  const NOW = Date.UTC(2026, 11, 12, 1, 0, 0)

  it('首次答对进入第 0 档（1 天）', () => {
    const r = nextSchedule(null, true, NOW)
    expect(r.level).toBe(0)
    expect(r.intervalDays).toBe(1)
    expect(r.dueAt).toBe(NOW + DAY_MS)
  })

  it('连续答对逐档提升', () => {
    let prev = null
    const got = []
    for (let i = 0; i < INTERVALS.length; i++) {
      prev = nextSchedule(prev, true, NOW)
      got.push(prev.intervalDays)
    }
    expect(got).toEqual(INTERVALS)
  })

  it('答对到顶后停在最后一档，不再拉长', () => {
    let prev = { level: MAX_LEVEL }
    for (let i = 0; i < 5; i++) prev = nextSchedule(prev, true, NOW)
    expect(prev.level).toBe(MAX_LEVEL)
    expect(prev.intervalDays).toBe(INTERVALS[MAX_LEVEL])
  })

  it('答错立刻回到第 0 档，无论之前多高', () => {
    const r = nextSchedule({ level: MAX_LEVEL }, false, NOW)
    expect(r.level).toBe(0)
    expect(r.intervalDays).toBe(1)
  })

  it('答错后再答对，从第 1 档重新爬', () => {
    const wrong = nextSchedule({ level: 4 }, false, NOW)
    const right = nextSchedule(wrong, true, NOW)
    expect(right.level).toBe(1)
    expect(right.intervalDays).toBe(INTERVALS[1])
  })

  it('老记录（level 为 null）答对时从 0 档起算，不因历史次数跳档', () => {
    const r = nextSchedule({ level: null }, true, NOW)
    expect(r.level).toBe(0)
  })

  it('dueAt 是「现在 + 间隔天数」，不是固定时刻', () => {
    const later = NOW + 1000 * 60 * 60 * 5
    const a = nextSchedule(null, true, NOW)
    const b = nextSchedule(null, true, later)
    expect(b.dueAt - a.dueAt).toBe(1000 * 60 * 60 * 5)
  })
})

describe('间隔重复 · 到期判断', () => {
  const NOW = Date.UTC(2026, 11, 12, 1, 0, 0)

  it('无记录 / 无 dueAt 都不算到期', () => {
    expect(isDue(null, NOW)).toBe(false)
    expect(isDue({}, NOW)).toBe(false)
    expect(isDue({ dueAt: null }, NOW)).toBe(false)
  })

  it('dueAt 已过算到期，正好等于也算', () => {
    expect(isDue({ dueAt: NOW - 1 }, NOW)).toBe(true)
    expect(isDue({ dueAt: NOW }, NOW)).toBe(true)
  })

  it('dueAt 在未来不算到期', () => {
    expect(isDue({ dueAt: NOW + 1 }, NOW)).toBe(false)
  })

  it('pickDueIds 只挑到期的，并按逾期程度降序', () => {
    const records = {
      1: { dueAt: NOW - 3 * DAY_MS },
      2: { dueAt: NOW - 1 * DAY_MS },
      3: { dueAt: NOW + 5 * DAY_MS },
      4: { dueAt: NOW - 10 * DAY_MS },
      5: { dueAt: null },
    }
    expect(pickDueIds(records, null, NOW)).toEqual([4, 1, 2])
  })

  it('pickDueIds 用 allowedIds 过滤掉已删除的题', () => {
    const records = {
      1: { dueAt: NOW - DAY_MS },
      2: { dueAt: NOW - DAY_MS },
    }
    expect(pickDueIds(records, new Set([2]), NOW)).toEqual([2])
  })

  it('pickDueIds 逾期相同时按 id 升序，保证结果稳定', () => {
    const records = {
      9: { dueAt: NOW - DAY_MS },
      3: { dueAt: NOW - DAY_MS },
      7: { dueAt: NOW - DAY_MS },
    }
    expect(pickDueIds(records, null, NOW)).toEqual([3, 7, 9])
  })

  it('describeDue 给出可读文案', () => {
    expect(describeDue(NOW, NOW)).toBe('今天该复习')
    expect(describeDue(NOW - 5 * DAY_MS, NOW)).toBe('今天该复习')
    expect(describeDue(NOW + DAY_MS, NOW)).toBe('明天复习')
    expect(describeDue(NOW + 3 * DAY_MS, NOW)).toBe('3 天后复习')
    expect(describeDue(null, NOW)).toBe('')
  })
})

/**
 * store 集成：这几条是本功能的**真正行为约定**，
 * 算法正确但接线错了（比如简答题也排进日程）在页面上看不出来。
 */
describe('间隔重复 · studyStore 接线', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  /**
   * 造一个只装了指定题目的 bank + study。
   *
   * `total` / `questionMap` 都是 bankStore 里的 **computed**，
   * 由 `questions` 派生 —— 只能赋 `questions`，写其它两个会打
   * 「Set operation on key failed: target is readonly」警告。
   *
   * **不要在这里用 `vi.resetModules()` + 动态 import 来「拿新 store」**：
   * Pinia 是按 store id 缓存在 pinia 实例里的（`pinia._s.get('study')`），
   * 哪怕模块注册表被重置，只要 `activePinia` 还是同一个，`defineStore('study')`
   * 就会把**上一个测试留下的 store 实例**原样还回来 ——
   * 于是本测试里 `localStorage.setItem('oi_records', …)` 设的「老记录」
   * 根本没被读，`recordOf(1)` 拿到的是别的测试 markUnknown 过的记录。
   * 症状很迷惑：**单独跑这个文件通过，跑全量就红**（前面用例的污染顺序变了）。
   *
   * 真正管用的是每次给一个**全新 pinia**（`beforeEach` 里的
   * `setActivePinia(createPinia())`）—— store 实例跟着 pinia 走，
   * 新 pinia 意味着新 store，setup 会重新执行 `readRecords()` 读当前 localStorage。
   */
  function freshStore(questions) {
    const bank = useBankStore()
    bank.questions = questions
    return useStudyStore()
  }

  const single = (id) => ({
    id,
    type: 'single',
    category: 'Linux 基础',
    difficulty: '简单',
    frequency: '高频',
    question: '题干',
    options: [
      { key: 'A', text: 'a' },
      { key: 'B', text: 'b' },
    ],
    answer: ['A'],
    explanation: '解析',
    tags: ['排查', '基础'],
  })
  const short = (id) => ({
    id,
    type: 'short',
    category: 'Linux 基础',
    difficulty: '简单',
    frequency: '高频',
    question: '题干',
    options: [],
    answer: [],
    explanation: '解析',
    tags: ['排查', '基础'],
  })

  it('选择题答错后立刻进待复习', async () => {
    const study = freshStore([single(1)])
    // 答错时 dueAt 在未来 1 天，所以「今天」还不到期
    study.markUnknown(1)
    expect(study.dueCount).toBe(0)
    expect(study.scheduledCount).toBe(1)
  })

  it('简答题不进间隔重复日程', async () => {
    const study = freshStore([short(2)])
    study.markUnknown(2)
    expect(study.scheduledCount).toBe(0)
    expect(study.recordOf(2).dueAt).toBe(null)
  })

  it('到期的选择题会被 dueIds 挑出来，且按逾期降序', async () => {
    const study = freshStore([single(1), single(2)])
    study.markUnknown(1)
    study.markUnknown(2)
    // 手动把 1 号题改成逾期 5 天、2 号题逾期 1 天
    const now = Date.now()
    study.records[1].dueAt = now - 5 * DAY_MS
    study.records[2].dueAt = now - 1 * DAY_MS
    expect(study.dueIds).toEqual([1, 2])
    expect(study.dueCount).toBe(2)
  })

  it('答对后 dueAt 被推远，不再算今天到期', async () => {
    const study = freshStore([single(1)])
    study.markUnknown(1)
    const bad = study.dueAtOf(1)
    study.markKnow(1)
    const good = study.dueAtOf(1)
    // 答错后是 1 天档，答对升到 3 天档
    expect(good - bad).toBeGreaterThan(DAY_MS)
    expect(study.isDueToday(1)).toBe(false)
  })

  it('老记录（localStorage 里没有 level/dueAt）不会凭空变成待复习', async () => {
    // 模拟旧版本留下的数据：只有 status/times/lastReviewed/streak/inWrong
    localStorage.setItem(
      'oi_records',
      JSON.stringify({
        1: { status: 'unknown', times: 3, lastReviewed: 1, streak: 0, inWrong: true },
      }),
    )
    const study = freshStore([single(1)])
    expect(study.recordOf(1).dueAt).toBe(null)
    expect(study.scheduledCount).toBe(0)
    expect(study.dueCount).toBe(0)
    // 但错题本照旧认得它
    expect(study.isWrong(1)).toBe(true)
  })
})
