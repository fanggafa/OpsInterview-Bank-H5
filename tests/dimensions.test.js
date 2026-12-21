import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DIMENSIONS } from '@/utils/constants'
import { decodeIndex } from '@/api/dataService'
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
  /**
   * 索引与全量必须给出**同一个维度**。
   *
   * 2026-12 修复维度卡空白的根因时发现：索引里其实已有 `m`（→ `dimension`），
   * 而 `tags` 因为体积被裁掉了。两条读取路径并存，就有分叉的风险 ——
   * 一旦索引的 `m` 与全量 `tags` 里的维度对不上，维度卡的数字会随
   * 「有没有加载全量」而变，用户刷新一下就换个答案，且无从解释。
   *
   * 实测 3800/3800 完全一致，这里把它钉住。
   */
  it('索引的 dimension 与全量 tags 里的维度逐题一致', () => {
    // 索引是列式 v2，用生产端同一个解码函数还原，
    // 保证「测试怎么读索引」与「页面怎么读索引」是同一条路径
    const index = decodeIndex(
      JSON.parse(readFileSync('public/data/questions-index.json', 'utf8')),
    )
    const fullById = new Map(questions.map((q) => [q.id, q]))

    const mismatched = []
    const missingInIndex = []

    index.forEach((row) => {
      /**
       * 解码后字段名已还原成 `dimension`（与运行时一致），
       * 不再直接读磁盘上的压缩键 —— 那种写法正是 2026-12 维度卡空白
       * 那次 bug 的形态：读取层与数据层对不上。
       */
      const dim = DIMENSION_VALUES.includes(row.dimension) ? row.dimension : null
      if (!dim) {
        missingInIndex.push(row.id)
        return
      }
      const q = fullById.get(row.id)
      if (!q) return
      // 全量题按 tags 读出的维度（单独算，绕开 dimension 优先逻辑）
      const fromTags = (q.tags || []).find((t) => DIMENSION_VALUES.includes(t)) || null
      if (fromTags !== dim) {
        mismatched.push(`id=${row.id} 索引=${dim} tags=${fromTags}`)
      }
    })

    expect(missingInIndex, `索引行缺维度：${missingInIndex.slice(0, 5).join(', ')}`).toEqual([])
    expect(mismatched, `索引与全量维度不一致：${mismatched.slice(0, 5).join(' | ')}`).toEqual([])
  })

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

  /**
   * 回归测试（2026-12 修复）。
   *
   * 早先 `dimensionOf` 只读 `tags`，但 `fetchIndex()` 出于体积考虑
   * **不返回 tags**（`dataService.js`：`tags: []` 占位）。
   * 于是「我的」页的维度卡在索引态下永远统计出 0 条 ——
   * 界面上是空卡，数据却完好无损。这类 bug 单测最容易漏：
   * 用全量题库跑测试时 tags 齐全，一切正常；只有施到真实加载路径才暴露。
   */
  it('索引行（有 dimension、无 tags）也能读出维度', () => {
    // 真实索引行的形状：m → dimension，没有 tags
    const indexRow = { id: 1000, type: 'single', category: 'DNS', dimension: '原理', tags: [] }
    expect(dimensionOf(indexRow)).toBe('原理')

    // 也容忍完全没有 tags 字段（而不是空数组）
    expect(dimensionOf({ id: 1, dimension: '优化' })).toBe('优化')
  })

  it('dimension 优先于 tags，且同样精确匹配', () => {
    // 两者冲突时以索引为准（全量数据里两者一致，有守卫测试）
    expect(dimensionOf({ dimension: '优化', tags: ['成本'] })).toBe('优化')

    // dimension 是形近词 / 空串 / 乱值 → 不算，继续看 tags
    expect(dimensionOf({ dimension: '性能优化' })).toBeNull()
    expect(dimensionOf({ dimension: '性能优化', tags: ['优化'] })).toBe('优化')
    expect(dimensionOf({ dimension: '' })).toBeNull()
    expect(dimensionOf({ dimension: null })).toBeNull()
    expect(dimensionOf({ dimension: 123 })).toBeNull()
  })

  it('索引态下也能统计出覆盖率与正确率（这是维度卡的正常工作路径）', () => {
    // 三题都是索引行：有 dimension，tags 为空
    const list = [
      { id: 1, type: 'single', dimension: '优化', tags: [] },
      { id: 2, type: 'single', dimension: '优化', tags: [] },
      { id: 3, type: 'single', dimension: '优化', tags: [] },
    ]
    const records = {
      1: { times: 2, right: 2, wrong: 0, inWrong: false },
      2: { times: 1, right: 0, wrong: 1, inWrong: false },
    }
    const stats = dimensionStats(list, (id) => records[id] || null)
    const opt = stats.find((s) => s.value === '优化')

    expect(opt.total).toBe(3)
    expect(opt.reviewed).toBe(2)
    expect(opt.answered).toBe(3)
    expect(opt.accuracy).toBe(67) // 2 对 / 3 次
    // 而且它不再被「只列刷过的维度」过滤掉
    expect(rankDimensions(stats).map((s) => s.value)).toContain('优化')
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
