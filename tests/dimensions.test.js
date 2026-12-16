import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DIMENSIONS } from '@/utils/constants'
import { dimensionOf, dimensionStats, rankDimensions, MIN_SAMPLE } from '@/utils/dimensions'

/**
 * 维度统计（roadmap §1.3 的下一步）。
 *
 * 这里最要紧的不是求和逻辑，而是**维度的判定方式** ——
 * `tags` 里有大量形近词（「性能优化」「成本优化」「索引优化」……），
 * 用子串匹配会把它们统统算进维度，样本量凭空多出一大截且无法解释。
 * 所以第一条守卫钉「精确匹配」。
 *
 * 第二条守卫钉「每题恰好一个维度」—— 这是整个统计不需要去重的前提。
 * 数据一旦变化（出现多维或无维度），下面所有数字都会失真，必须立刻失败。
 */

const bank = JSON.parse(readFileSync('public/data/questions.json', 'utf8'))
const questions = Array.isArray(bank) ? bank : bank.questions || []

const DIMENSION_VALUES = DIMENSIONS.map((d) => d.value)

describe('维度 · 数据前提', () => {
  it('每道题恰好有一个维度标签，合计等于题库总数', () => {
    const counts = new Map()
    let missing = []
    questions.forEach((q) => {
      const dim = dimensionOf(q)
      if (!dim) {
        missing.push(q.id)
        return
      }
      counts.set(dim, (counts.get(dim) || 0) + 1)
    })

    expect(missing, `这些题没有维度标签：${missing.slice(0, 5).join(', ')}`).toEqual([])
    const sum = Array.from(counts.values()).reduce((a, b) => a + b, 0)
    expect(sum).toBe(questions.length)
  })

  it('八个维度都有题，且每个维度的题数都能被统计到', () => {
    const counts = new Map()
    questions.forEach((q) => {
      const dim = dimensionOf(q)
      counts.set(dim, (counts.get(dim) || 0) + 1)
    })
    DIMENSION_VALUES.forEach((v) => {
      expect(counts.get(v), `维度「${v}」一道题都没有`).toBeGreaterThan(0)
    })
  })

  it('形近词不算维度 —— 精确匹配而非子串匹配', () => {
    // 「性能优化」是普通标签，不是「优化」维度
    expect(dimensionOf({ tags: ['性能优化'] })).toBeNull()
    expect(dimensionOf({ tags: ['成本优化'] })).toBeNull()
    expect(dimensionOf({ tags: ['索引优化', 'MySQL'] })).toBeNull()
    // 真正的维度才认
    expect(dimensionOf({ tags: ['优化', 'MySQL'] })).toBe('优化')
    expect(dimensionOf({ tags: ['成本'] })).toBe('成本')
  })

  it('没有 tags 或 tags 为空时不抛错，返回 null', () => {
    expect(dimensionOf({})).toBeNull()
    expect(dimensionOf({ tags: [] })).toBeNull()
    expect(dimensionOf(null)).toBeNull()
  })
})

describe('维度 · 统计', () => {
  const q = (id, dim, type = 'single') => ({ id, type, category: 'X', tags: [dim] })

  it('total 统计该维度全部题目，与是否作答无关', () => {
    const list = [q(1, '优化'), q(2, '优化'), q(3, '成本')]
    const stats = dimensionStats(list, () => null)
    const opt = stats.find((s) => s.value === '优化')
    expect(opt.total).toBe(2)
    expect(opt.reviewed).toBe(0)
    expect(opt.coverage).toBe(0)
    expect(opt.accuracy).toBeNull()
  })

  it('覆盖率按已刷题数算', () => {
    const list = [q(1, '优化'), q(2, '优化'), q(3, '优化'), q(4, '优化')]
    const records = { 1: { times: 1 }, 2: { times: 1 } }
    const stats = dimensionStats(list, (id) => records[id] || null)
    expect(stats.find((s) => s.value === '优化').coverage).toBe(50)
  })

  it('正确率按累计作答次数算，不是按题算对错', () => {
    // 同一题错 3 次最后对 1 次：按题算 100%，按次数算 25%
    const list = [q(1, '优化')]
    const stats = dimensionStats(list, () => ({ times: 4, right: 1, wrong: 3 }))
    expect(stats.find((s) => s.value === '优化').accuracy).toBe(25)
  })

  it('样本不足时不显示正确率，但仍给覆盖率', () => {
    const list = [q(1, '优化'), q(2, '优化'), q(3, '优化'), q(4, '优化')]
    const records = { 1: { times: 1, right: 1, wrong: 0 } }
    const stats = dimensionStats(list, (id) => records[id] || null)
    const opt = stats.find((s) => s.value === '优化')
    expect(opt.accuracy).toBeNull()
    expect(opt.coverage).toBe(25)
  })

  it(`作答次数达到 ${MIN_SAMPLE} 才显示正确率`, () => {
    const list = [q(1, '优化')]
    const below = dimensionStats(list, () => ({ times: 2, right: 2, wrong: 0 }))
    expect(below.find((s) => s.value === '优化').accuracy).toBeNull()

    const exact = dimensionStats(list, () => ({ times: 3, right: 3, wrong: 0 }))
    expect(exact.find((s) => s.value === '优化').accuracy).toBe(100)
  })

  it('简答题参与覆盖率，但不参与正确率', () => {
    const list = [q(1, '优化', 'short'), q(2, '优化', 'single')]
    const records = {
      // 简答题自评「不会」：算看过，但不该被当成答错
      1: { times: 1, right: 0, wrong: 1 },
      // 选择题答对 3 次，刚好过门槛
      2: { times: 3, right: 3, wrong: 0 },
    }
    const stats = dimensionStats(list, (id) => records[id] || null)
    const opt = stats.find((s) => s.value === '优化')
    expect(opt.reviewed, '简答题也算看过').toBe(2)
    // 正确率只算那道单选：3 对 0 错 = 100%
    expect(opt.accuracy).toBe(100)
    expect(opt.answered, '作答次数只累计选择题，简答的 1 次不计入').toBe(3)
  })

  it('只有简答题作答时，正确率保持 null（自评没有客观对错）', () => {
    const list = [q(1, '优化', 'short'), q(2, '优化', 'short'), q(3, '优化', 'short')]
    const stats = dimensionStats(list, () => ({ times: 5, right: 5, wrong: 0 }))
    const opt = stats.find((s) => s.value === '优化')
    expect(opt.reviewed).toBe(3)
    expect(opt.accuracy).toBeNull()
    expect(opt.answered).toBe(0)
  })

  it('进错题本但没作答次数，也算已刷（与 weakCategories 判定一致）', () => {
    const list = [q(1, '优化')]
    const stats = dimensionStats(list, () => ({ times: 0, inWrong: true }))
    expect(stats.find((s) => s.value === '优化').reviewed).toBe(1)
  })

  it('八个维度全部返回，没作答的也在（覆盖率为 0）', () => {
    const stats = dimensionStats([q(1, '优化')], () => null)
    expect(stats.length).toBe(DIMENSIONS.length)
    expect(stats.find((s) => s.value === '成本').total).toBe(0)
  })

  it('题目不属于任何维度时被忽略，不抛错', () => {
    const list = [{ id: 9, type: 'single', tags: ['性能优化'] }, q(1, '优化')]
    const stats = dimensionStats(list, () => null)
    const total = stats.reduce((a, s) => a + s.total, 0)
    expect(total).toBe(1)
  })
})

describe('维度 · 排行', () => {
  const mk = (value, accuracy, total, reviewed) => ({
    value,
    label: value,
    accuracy,
    total,
    reviewed,
  })

  it('只列出刷过的维度', () => {
    const list = [mk('优化', 50, 10, 5), mk('成本', 0, 10, 0)]
    expect(rankDimensions(list).map((d) => d.value)).toEqual(['优化'])
  })

  it('正确率低的排前面', () => {
    const list = [mk('优化', 90, 10, 5), mk('成本', 40, 10, 5)]
    expect(rankDimensions(list).map((d) => d.value)).toEqual(['成本', '优化'])
  })

  it('样本不足（null）排在已知正确率之后', () => {
    const list = [mk('优化', null, 10, 2), mk('成本', 90, 10, 3)]
    expect(rankDimensions(list).map((d) => d.value)).toEqual(['成本', '优化'])
  })

  it('正确率相同时，剩余题多的排前面', () => {
    const list = [mk('优化', 50, 10, 8), mk('成本', 50, 100, 8)]
    expect(rankDimensions(list).map((d) => d.value)).toEqual(['成本', '优化'])
  })

  it('前面全相同时按维度名兜底，保证顺序稳定', () => {
    const a = rankDimensions([mk('优化', 50, 10, 5), mk('成本', 50, 10, 5)])
    const b = rankDimensions([mk('成本', 50, 10, 5), mk('优化', 50, 10, 5)])
    expect(a.map((d) => d.value)).toEqual(b.map((d) => d.value))
  })

  it('空数组不抛错', () => {
    expect(rankDimensions([])).toEqual([])
    expect(rankDimensions(null)).toEqual([])
  })
})
