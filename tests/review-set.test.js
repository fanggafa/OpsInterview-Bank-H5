import { describe, expect, it } from 'vitest'
import { pickReviewSet } from '@/utils/practice'
import { REVIEW_MODES, REVIEW_SIZES } from '@/utils/constants'

const mk = (i) => ({ id: i, category: 'A', question: `q${i}`, answer: `a${i}` })
const POOL = Array.from({ length: 60 }, (_, i) => mk(i + 1))

/**
 * 复习赛抽题（每日一刷 / 每日复习 / 薄弱项自测，都是 30 题）。
 *
 * 与「连续刷」的 buildQueue 不同：它是一次性题组，每次进入重新抽，
 * 抽完即止，不记断点。
 */
describe('pickReviewSet · 题量', () => {
  /**
   * 这条守卫是补一个**真实踩过的坑**：本文件原先写
   * `pickReviewSet(POOL, { size: REVIEW_SIZES.daily })`，而 `REVIEW_SIZES`
   * 里根本没有 `daily` 这个键 —— `size` 传进去是 `undefined`，
   * `pickReviewSet` 的默认参数 `size = 15` 把它兜住了，于是断言 `toHaveLength(15)`
   * 侥幸通过。测试是绿的，但它测的**不是**「每日复习抽 15 题」，
   * 而是「默认参数是 15」。常量改名 / 档位调整都不会让它红。
   *
   * 所以真正的守卫不是「某个键等于某个数」，而是
   * **每个复习赛模式都必须有明确的题量** —— 漏登记就会在这里红。
   */
  it('每个复习赛模式都在 REVIEW_SIZES 里登记了题量', () => {
    REVIEW_MODES.forEach((mode) => {
      expect(REVIEW_SIZES[mode], `REVIEW_SIZES 缺少 ${mode}`).toBeTypeOf('number')
      expect(REVIEW_SIZES[mode]).toBeGreaterThan(0)
    })
  })

  it('REVIEW_SIZES 没有多余的死键（登记了但没人用）', () => {
    Object.keys(REVIEW_SIZES).forEach((key) => {
      expect(REVIEW_MODES, `REVIEW_SIZES 多出 ${key}`).toContain(key)
    })
  })

  it('按登记题量抽取：每个模式都抽满自己的 size', () => {
    REVIEW_MODES.forEach((mode) => {
      const set = pickReviewSet(POOL, { size: REVIEW_SIZES[mode] })
      expect(set, mode).toHaveLength(REVIEW_SIZES[mode])
    })
  })

  it('题池不足时返回全部，不凑数也不重复', () => {
    const small = POOL.slice(0, 4)
    const set = pickReviewSet(small, { size: 15 })
    expect(set).toHaveLength(4)
    expect(new Set(set.map((q) => q.id)).size).toBe(4)
  })

  it('题池刚好等于题量时返回全部', () => {
    const exact = POOL.slice(0, 10)
    expect(pickReviewSet(exact, { size: 10 })).toHaveLength(10)
  })

  it('空题池返回空数组（页面据此显示空态）', () => {
    expect(pickReviewSet([], { size: 15 })).toEqual([])
    expect(pickReviewSet(null, { size: 15 })).toEqual([])
  })

  it('size 为 0 或非法时返回空数组', () => {
    expect(pickReviewSet(POOL, { size: 0 })).toEqual([])
    expect(pickReviewSet(POOL, { size: -3 })).toEqual([])
    expect(pickReviewSet(POOL, { size: 'abc' })).toEqual([])
  })
})

describe('pickReviewSet · 随机性与稳定性', () => {
  it('抽出的题都来自题池，且不重复', () => {
    const set = pickReviewSet(POOL, { size: 15 })
    expect(set.every((q) => POOL.some((p) => p.id === q.id))).toBe(true)
    expect(new Set(set.map((q) => q.id)).size).toBe(15)
  })

  it('注入随机源时可固定结果（便于测试）', () => {
    const a = pickReviewSet(POOL, { size: 15, random: () => 0.5 })
    const b = pickReviewSet(POOL, { size: 15, random: () => 0.5 })
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id))
  })

  it('多次抽题结果不同（每次进入重新随机）', () => {
    const ids = new Set()
    // 抽 5 次，每次都记下第一题；五次全同的概率极低
    for (let i = 0; i < 5; i++) ids.add(pickReviewSet(POOL, { size: 15 })[0].id)
    expect(ids.size).toBeGreaterThan(1)
  })

  it('不修改入参题池', () => {
    const snapshot = JSON.stringify(POOL)
    pickReviewSet(POOL, { size: 15 })
    expect(JSON.stringify(POOL)).toBe(snapshot)
  })
})
