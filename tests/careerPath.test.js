import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { CAREER_PATHS, TIER, TIER_LABEL, careerPathById, careerStats } from '@/utils/careerPath'
import { CATEGORIES } from '@/utils/constants'
import { decodeIndex } from '@/api/dataService'

/**
 * 岗位方向专题（roadmap #11）。
 *
 * 这里最要紧的不是统计逻辑，而是**分类名拼错会静默漏题** ——
 * `path.categories[q.category]` 取不到就返回 undefined，
 * 题目直接被过滤掉，页面上只是数字小了一点，没有任何报错。
 * 所以下面第一条守卫必须存在。
 */

describe('岗位方向 · 数据完整性', () => {
  it('每个岗位引用的分类都真实存在于 CATEGORIES', () => {
    CAREER_PATHS.forEach((path) => {
      Object.keys(path.categories).forEach((cat) => {
        expect(CATEGORIES, `${path.name} 引用了不存在的分类「${cat}」`).toContain(cat)
      })
    })
  })

  /**
   * 反向守卫：`CATEGORIES` 里的**每一个**分类都必须至少出现在一个岗位里。
   *
   * 上一条只检查「岗位引用的分类是否存在」，方向是单向的 ——
   * 新增分类时忘了往岗位表里加，那个分类的题在岗位页上就整个消失，
   * 但没有任何报错，页面上只是数字小了一点。
   *
   * 这个坑真实发生过：「MongoDB」107 题与「数据库综合」80 题，
   * 前后两次新增分类都没进岗位表，累计 187 题在岗位方向页查不到、
   * 也进不了覆盖率统计。而 `careerPath.js` 自建立起一次都没改过。
   */
  it('CATEGORIES 里每个分类都至少被一个岗位引用（防新增分类时漏登记）', () => {
    const covered = new Set()
    CAREER_PATHS.forEach((path) => {
      Object.keys(path.categories).forEach((cat) => covered.add(cat))
    })
    const missing = CATEGORIES.filter((cat) => !covered.has(cat))
    expect(
      missing,
      `这些分类没有进入任何岗位方向，岗位页查不到它们的题：${missing.join('、')}`,
    ).toEqual([])
  })

  it('档位只允许 core / plus', () => {
    const allowed = Object.values(TIER)
    CAREER_PATHS.forEach((path) => {
      Object.values(path.categories).forEach((tier) => {
        expect(allowed, `非法档位 ${tier}`).toContain(tier)
      })
    })
  })

  it('每个岗位都有 id / name / tagline / focus，且 id 唯一', () => {
    const ids = new Set()
    CAREER_PATHS.forEach((path) => {
      expect(path.id).toBeTruthy()
      expect(path.name).toBeTruthy()
      expect(path.tagline).toBeTruthy()
      expect(Array.isArray(path.focus)).toBe(true)
      expect(path.focus.length).toBeGreaterThan(0)
      expect(ids.has(path.id)).toBe(false)
      ids.add(path.id)
    })
  })

  it('每个岗位至少有一个必考分类（否则「必考」这档没意义）', () => {
    CAREER_PATHS.forEach((path) => {
      const core = Object.values(path.categories).filter((t) => t === TIER.CORE)
      expect(core.length, `${path.name} 没有必考分类`).toBeGreaterThan(0)
    })
  })

  it('档位文案齐全', () => {
    Object.values(TIER).forEach((t) => {
      expect(TIER_LABEL[t]).toBeTruthy()
    })
  })

  it('careerPathById 查得到、非法 id 返回 null', () => {
    expect(careerPathById('sre').name).toBe('SRE 运维')
    expect(careerPathById('nope')).toBe(null)
    expect(careerPathById(undefined)).toBe(null)
  })

  /**
   * 真实题库核对：每个岗位在**实际数据**里都要能取到题。
   *
   * 上面那条只证明分类名合法，这条证明「用它去筛题库真的筛得出东西」。
   * 直接读索引文件，避免用假数据自欺。
   */
  it('对真实题库索引，每个岗位都能筛出题（且必考占比合理）', () => {
    const raw = JSON.parse(readFileSync('public/data/questions-index.json', 'utf8'))
    // 索引是列式 v2，用生产端解码函数还原
    const questions = decodeIndex(raw).map((q) => ({ id: q.id, category: q.category }))

    CAREER_PATHS.forEach((path) => {
      const stats = careerStats(path, questions, () => false)
      expect(stats.total.total, `${path.name} 筛不出任何题`).toBeGreaterThan(0)
      expect(stats.core.total, `${path.name} 筛不出必考题`).toBeGreaterThan(0)
    })
  })
})

describe('岗位方向 · careerStats', () => {
  const mkQ = (id, category) => ({ id, category })
  const PATH = {
    id: 't',
    categories: { A: TIER.CORE, B: TIER.CORE, C: TIER.PLUS },
  }
  const QUESTIONS = [
    mkQ(1, 'A'),
    mkQ(2, 'A'),
    mkQ(3, 'B'),
    mkQ(4, 'C'),
    mkQ(5, 'C'),
    mkQ(6, '不在路径里'),
  ]

  it('只统计路径内的分类，路径外的题不算进来', () => {
    const s = careerStats(PATH, QUESTIONS, () => false)
    expect(s.total.total).toBe(5)
    expect(s.core.total).toBe(3)
    expect(s.plus.total).toBe(2)
  })

  it('按刷题情况算已刷与剩余', () => {
    const done = new Set([1, 4])
    const s = careerStats(PATH, QUESTIONS, (id) => done.has(id))
    expect(s.core.done).toBe(1)
    expect(s.core.left).toBe(2)
    expect(s.plus.done).toBe(1)
    expect(s.plus.left).toBe(1)
    expect(s.total.done).toBe(2)
    expect(s.total.left).toBe(3)
    // rate 是 0–100 的整数（与 studyStore 的 progressRate 同一口径），不是 0–1
    expect(s.total.rate).toBe(40)
  })

  it('rate 与 studyStore 的 progressRate 同口径（0–100），formatPercent 直接用', () => {
    // 这条防止「改回 0–1」—— 0–1 喂给 formatPercent 会显示成 "1%"
    const s = careerStats(PATH, QUESTIONS, () => true)
    expect(s.total.rate).toBe(100)
    expect(s.core.rate).toBe(100)
    expect(s.plus.rate).toBe(100)
  })

  it('全部刷完时覆盖率是 100、剩余 0', () => {
    const s = careerStats(PATH, QUESTIONS, () => true)
    expect(s.total.left).toBe(0)
    expect(s.total.rate).toBe(100)
  })

  it('分母为 0 时 rate 是 null，而不是 0', () => {
    // 这个区别很重要：0 会被显示成「0%，一题都没刷」，而 null 该显示「暂无」
    const s = careerStats({ id: 'x', categories: { 不存在的分类: TIER.CORE } }, QUESTIONS, () => false)
    expect(s.total.total).toBe(0)
    expect(s.total.rate).toBe(null)
  })

  it('gaps 按「必考优先 → 剩余多优先」排序', () => {
    // A: 2 题、B: 1 题都还没刷 → 必考里 A(剩2) 在 B(剩1) 前；C 是加分排最后
    const s = careerStats(PATH, QUESTIONS, () => false)
    expect(s.gaps.map((g) => g.category)).toEqual(['A', 'B', 'C'])
  })

  it('gaps 排序稳定：剩余数相同时按分类名，不随遍历顺序变', () => {
    const questions = [mkQ(1, 'Y'), mkQ(2, 'X')]
    const path = { id: 'z', categories: { Y: TIER.CORE, X: TIER.CORE } }
    const a = careerStats(path, questions, () => false).gaps.map((g) => g.category)
    const b = careerStats(path, [...questions].reverse(), () => false).gaps.map((g) => g.category)
    expect(a).toEqual(b)
  })

  it('gaps 不含路径里没有题的空分类', () => {
    const path = { id: 'e', categories: { A: TIER.CORE, 空分类: TIER.PLUS } }
    const s = careerStats(path, QUESTIONS, () => false)
    expect(s.gaps.map((g) => g.category)).toEqual(['A'])
  })

  it('入参不是数组时不崩', () => {
    expect(careerStats(PATH, null, () => false).total.total).toBe(0)
    expect(careerStats(PATH, undefined, () => false).total.total).toBe(0)
  })
})

/**
 * 分类正确率（2026-12）。
 *
 * 起因：岗位详情页每行只显示「38 / 150 · 还剩 112」，
 * 两个数字都是**刷没刷过**。刷完 150 题全错也是 100% 覆盖率，
 * 这个页面答不出「我准备得怎么样」。
 */
describe('岗位方向 · 分类正确率', () => {
  const PATH = { id: 't', categories: { A: TIER.CORE, B: TIER.CORE } }
  const QUESTIONS = [
    { id: 1, category: 'A', type: 'single' },
    { id: 2, category: 'A', type: 'single' },
    { id: 3, category: 'A', type: 'single' },
    { id: 4, category: 'B', type: 'single' },
    { id: 5, category: 'B', type: 'single' },
    { id: 6, category: 'B', type: 'single' },
  ]
  const gapOf = (s, cat) => s.gaps.find((g) => g.category === cat)

  it('不传 recordOf 时正确率是 null（老调用方不受影响）', () => {
    const s = careerStats(PATH, QUESTIONS, () => true)
    expect(gapOf(s, 'A').accuracy).toBe(null)
  })

  it('按累计对错次数算，不是按题数算', () => {
    // 1 题错 3 次、对 1 次 → 25%，而不是「这题对过 → 100%」
    const recs = {
      1: { right: 1, wrong: 3 },
      2: { right: 2, wrong: 0 },
      3: { right: 2, wrong: 0 },
    }
    const s = careerStats(PATH, QUESTIONS, () => true, (id) => recs[id])
    // A 合计 right 5 / wrong 3 → 62.5% → 63%
    expect(gapOf(s, 'A').accuracy).toBe(63)
  })

  it('样本不足 3 题时正确率是 null，避免「刷 1 题全对 = 100%」', () => {
    const recs = { 1: { right: 1, wrong: 0 }, 2: { right: 1, wrong: 0 } }
    const s = careerStats(PATH, QUESTIONS, () => true, (id) => recs[id])
    expect(gapOf(s, 'A').accuracy).toBe(null)
    expect(gapOf(s, 'A').answered).toBe(2)
  })

  it('门槛按题数算，反复刷同一题不能凑样本', () => {
    // 只有 1 道题，但刷了 30 次 —— answered 仍是 1
    const recs = { 1: { right: 20, wrong: 10 } }
    const s = careerStats(PATH, QUESTIONS, () => true, (id) => recs[id])
    expect(gapOf(s, 'A').answered).toBe(1)
    expect(gapOf(s, 'A').accuracy).toBe(null)
  })

  it('简答题不计入正确率（自评「会/不会」没有客观对错）', () => {
    const qs = [
      { id: 1, category: 'A', type: 'single' },
      { id: 2, category: 'A', type: 'single' },
      { id: 3, category: 'A', type: 'single' },
      { id: 4, category: 'A', type: 'short' },
    ]
    const recs = {
      1: { right: 1, wrong: 0 },
      2: { right: 1, wrong: 0 },
      3: { right: 1, wrong: 0 },
      4: { right: 0, wrong: 9 },
    }
    const s = careerStats({ id: 'x', categories: { A: TIER.CORE } }, qs, () => true, (id) => recs[id])
    // 简答那 9 次「不会」不能把正确率拉下来
    expect(gapOf(s, 'A').accuracy).toBe(100)
    expect(gapOf(s, 'A').answered).toBe(3)
  })

  it('低正确率的分类排到前面（同档位内）', () => {
    // A: 3 题各对 1 次 → 100%；B: 3 题各错 1 次 → 0%
    const recs = {
      1: { right: 1, wrong: 0 },
      2: { right: 1, wrong: 0 },
      3: { right: 1, wrong: 0 },
      4: { right: 0, wrong: 1 },
      5: { right: 0, wrong: 1 },
      6: { right: 0, wrong: 1 },
    }
    const s = careerStats(PATH, QUESTIONS, () => true, (id) => recs[id])
    expect(s.gaps.map((g) => g.category)).toEqual(['B', 'A'])
  })

  it('正确率相同 / 都未知时，回到「剩余多优先」再按分类名', () => {
    const s = careerStats(PATH, QUESTIONS, () => false, () => null)
    // 全都未知且剩余都是 3 → 走分类名兜底，保证顺序稳定
    expect(s.gaps.map((g) => g.category)).toEqual(['A', 'B'])
  })

  it('没测过的分类排在「已知低正确率」之后', () => {
    // A 测过且很差（0%），B 完全没刷过 → A 仍在前，因为「已知很弱」比「没测过」更该补
    const recs = {
      1: { right: 0, wrong: 1 },
      2: { right: 0, wrong: 1 },
      3: { right: 0, wrong: 1 },
    }
    const s = careerStats(PATH, QUESTIONS, (id) => !!recs[id], (id) => recs[id])
    expect(s.gaps.map((g) => g.category)).toEqual(['A', 'B'])
  })

  it('正确率是 0–100 的整数（与 formatPercent 同口径）', () => {
    const recs = {
      1: { right: 1, wrong: 2 },
      2: { right: 1, wrong: 2 },
      3: { right: 1, wrong: 2 },
    }
    const s = careerStats(PATH, QUESTIONS, () => true, (id) => recs[id])
    const acc = gapOf(s, 'A').accuracy
    expect(acc).toBe(33) // 3 / 9 = 33.3% → 33
    expect(Number.isInteger(acc)).toBe(true)
  })
})
