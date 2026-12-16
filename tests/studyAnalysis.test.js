import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import StudyAnalysis from '@/components/StudyAnalysis.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { CATEGORIES } from '@/utils/constants'

/**
 * 「学习分析」区块（roadmap #8）。
 *
 * ## 这个组件为什么存在
 *
 * `studyStore` 的 `categoryStats` / `weakCategories` 实现完整、测试完备
 * （weakRank / weakThreshold 共 30+ 用例），但 2026-11 之后**没有任何页面渲染
 * 它们** —— 分类图表从「我的」页移走说是并入首页，后来首页改成「每日一记」，
 * 那份图表就没再落地。数据和 UI 之间断了线。
 *
 * 这组用例守的就是这根线：**数据算出来了，就得真的显示**。
 */

/** 造一道题；`type` 决定它进不进薄弱统计（只有选择题进） */
const q = (id, category, type = 'single') =>
  type === 'short'
    ? { id, type: 'short', category, difficulty: '中等', frequency: '高频', question: `q${id}`, answer: 'a', tags: ['原理'] }
    : {
        id,
        type: 'single',
        category,
        difficulty: '中等',
        frequency: '高频',
        question: `q${id}`,
        answer: ['A'],
        options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
        explanation: '解析',
        tags: ['原理'],
      }

function setup(questions, records = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const bank = useBankStore()
  bank.questions = questions
  const study = useStudyStore()
  study.records = records
  const wrapper = mount(StudyAnalysis, { global: { plugins: [pinia] } })
  return { wrapper, study }
}

/** 造一条学习记录 */
const rec = (over = {}) => ({
  status: 'unknown',
  times: 1,
  lastReviewed: Date.now(),
  streak: 0,
  inWrong: true,
  ...over,
})

describe('StudyAnalysis · 空态', () => {
  it('一题没刷时只显示引导文案，不显示两张空图', () => {
    const { wrapper } = setup([q(1, 'MySQL'), q(2, 'MySQL')], {})
    expect(wrapper.text()).toContain('还没有刷题记录')
    // 两张图（分类覆盖率 / 薄弱排行）都不该出现
    expect(wrapper.text()).not.toContain('分类覆盖率')
    expect(wrapper.text()).not.toContain('薄弱排行')
  })

  it('空态说明里提到「刷几道题」，给的是下一步动作而不是「暂无数据」', () => {
    const { wrapper } = setup([q(1, 'MySQL')], {})
    expect(wrapper.text()).toContain('刷几道题后')
  })
})

describe('StudyAnalysis · 分类覆盖率', () => {
  it('刷过的分类出现在覆盖率里，并显示 已刷/总数', () => {
    const { wrapper } = setup(
      [q(1, 'MySQL'), q(2, 'MySQL'), q(3, 'MySQL'), q(4, 'MySQL')],
      { 1: rec(), 2: rec() },
    )
    expect(wrapper.text()).toContain('分类覆盖率')
    expect(wrapper.text()).toContain('MySQL')
    expect(wrapper.text()).toContain('2/4')
  })

  it('没刷过的分类不进覆盖率（避免 32 行全是 0% 的墙）', () => {
    const { wrapper } = setup(
      [q(1, 'MySQL'), q(2, 'MySQL'), q(3, 'Redis'), q(4, 'Redis')],
      { 1: rec() },
    )
    expect(wrapper.text()).toContain('MySQL')
    expect(wrapper.text()).not.toContain('Redis')
  })

  it('分母露出来：显示「已涉猎 N / 32」，不是只给一个 N', () => {
    const { wrapper } = setup([q(1, 'MySQL'), q(2, 'MySQL')], { 1: rec() })
    expect(wrapper.text()).toContain(`已涉猎 1 / ${CATEGORIES.length}`)
  })

  it('按已刷题数降序，投入最多的分类排第一', () => {
    const { wrapper } = setup(
      [
        q(1, 'MySQL'), q(2, 'MySQL'), q(3, 'MySQL'),
        q(4, 'Redis'), q(5, 'Redis'),
      ],
      { 1: rec(), 2: rec(), 3: rec(), 4: rec() },
    )
    const labels = wrapper.findAll('.bar-row__label').map((n) => n.text())
    expect(labels[0]).toBe('MySQL')
    expect(labels[1]).toBe('Redis')
  })

  /**
   * 颜色唯一性（2026-12 用户反馈：小屏上「标题的圆点色和进度条太相似」）。
   *
   * 根因是**同一行里同一个分类色出现了三次** —— 行首圆点、进度条、右侧百分比。
   * 圆点和进度条在左列上下只隔 9.5px，390px 手机屏上就是两块同色互相打架。
   *
   * 修法是把颜色收敛到进度条一处（面积最大，足以承载分类身份）。
   * 这组用例守的就是「别再往行首加色块」。
   */
  it('每行只有一个色块（进度条），行首不再有分类色圆点', () => {
    const { wrapper } = setup(
      [q(1, 'MySQL'), q(2, 'MySQL'), q(3, 'Redis')],
      { 1: rec(), 2: rec() },
    )
    expect(wrapper.findAll('.bar-row').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.bar-row__dot')).toHaveLength(0)
  })

  it('百分比用分类色（与同一行进度条呼应，不算重复）', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/BarChart.vue'),
      'utf8',
    )
    const block = src.slice(src.indexOf('.bar-row__pct {'))
    const decl = block.slice(0, block.indexOf('}'))
    expect(decl).toMatch(/color:\s*var\(--bar-color\)/)
  })

  it('标签与进度条左边缘对齐（圆点会把标签顶偏 13px）', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/BarChart.vue'),
      'utf8',
    )
    // 头部不能有把标签挤开的行首元素，左右由 space-between 撑开
    expect(src).toMatch(/\.bar-row__head\s*\{[^}]*justify-content:\s*space-between/)
    expect(src).not.toMatch(/\.bar-row__dot/)
  })
})

describe('StudyAnalysis · 薄弱排行', () => {
  it('列出薄弱分类并显示错误率、错几道/刷几道/总题量', () => {
    const questions = Array.from({ length: 10 }, (_, i) => q(i + 1, 'MySQL'))
    const records = {}
    for (let i = 1; i <= 4; i++) records[i] = rec({ inWrong: i <= 3 })

    const { wrapper } = setup(questions, records)
    expect(wrapper.text()).toContain('薄弱排行')
    expect(wrapper.text()).toContain('MySQL')
    // 错 3 / 刷 4 = 75%
    expect(wrapper.text()).toContain('75%')
    expect(wrapper.text()).toContain('错 3 / 刷 4')
    expect(wrapper.text()).toContain('该分类共 10 题')
  })

  it('样本不足时的空态说「刷题量还不够」，而不是「暂无数据」', () => {
    const { wrapper } = setup(
      [q(1, 'MySQL'), q(2, 'MySQL')],
      { 1: rec({ inWrong: true }) },
    )
    expect(wrapper.text()).toContain('刷题量还不够')
  })

  it('刷够了且没错题时，空态说「暂无明显薄弱分类」', () => {
    const questions = Array.from({ length: 10 }, (_, i) => q(i + 1, 'MySQL'))
    const records = {}
    for (let i = 1; i <= 5; i++) records[i] = rec({ inWrong: false, status: 'know' })

    const { wrapper } = setup(questions, records)
    expect(wrapper.text()).toContain('暂无明显薄弱分类')
    // 这两种空态不能混为一谈
    expect(wrapper.text()).not.toContain('刷题量还不够')
  })

  it('错误率 ≥50% 用 danger 色阶，<50% 用 warn', () => {
    const questions = Array.from({ length: 20 }, (_, i) => q(i + 1, 'MySQL'))
    const records = {}
    // 刷 10 错 6 = 60% → danger
    for (let i = 1; i <= 10; i++) records[i] = rec({ inWrong: i <= 6 })

    const { wrapper } = setup(questions, records)
    expect(wrapper.find('.weak-item__fill--danger').exists()).toBe(true)
  })

  it('最多显示 3 个薄弱分类（详情留给未来的完整页）', () => {
    const cats = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    const questions = []
    const records = {}
    let id = 1
    cats.forEach((c) => {
      for (let i = 0; i < 4; i++) {
        questions.push(q(id, c))
        records[id] = rec({ inWrong: true })
        id++
      }
    })
    const { wrapper } = setup(questions, records)
    expect(wrapper.findAll('.weak-item').length).toBe(3)
  })
})

describe('StudyAnalysis · 数据来源纪律', () => {
  it('薄弱排行直接用 store 的 weakCategories，不在组件里重算门槛', () => {
    /**
     * 门槛规则（max(3 题, 33% 覆盖率)）有过两轮讨论，重算等于把同一套规则
     * 复制两份，迟早不一致。这条用例守住「组件只消费、不计算」。
     */
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/StudyAnalysis.vue'),
      'utf8',
    )
    expect(src).toContain('study.weakCategories')
    expect(src).toContain('study.categoryStats')
    // 不该出现自己维护的门槛常量
    expect(src).not.toContain('MIN_COVERAGE')
    expect(src).not.toContain('MIN_SAMPLE')
  })

  it('不自己算 32 这个数，用 CATEGORIES.length', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/StudyAnalysis.vue'),
      'utf8',
    )
    expect(src).toContain('CATEGORIES.length')
  })
})

describe('StudyAnalysis · 分类覆盖率折叠', () => {
  /** 造 8 个各刷 1 题的分类，够触发折叠 */
  const manyCategories = () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
    const questions = names.map((n, i) => q(i + 1, n))
    const records = {}
    names.forEach((_, i) => {
      records[i + 1] = rec()
    })
    return setup(questions, records)
  }

  it('默认只显示前 3 个分类', () => {
    const { wrapper } = manyCategories()
    expect(wrapper.findAll('.bar-row')).toHaveLength(3)
  })

  it('有被折叠的分类时出现展开按钮，并说明还剩几个', () => {
    const { wrapper } = manyCategories()
    const btn = wrapper.find('.analysis__toggle')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('展开其余 5 个分类')
  })

  it('点展开后显示全部，按钮变成「收起」', async () => {
    const { wrapper } = manyCategories()
    await wrapper.find('.analysis__toggle').trigger('click')
    expect(wrapper.findAll('.bar-row')).toHaveLength(8)
    expect(wrapper.find('.analysis__toggle').text()).toContain('收起')
  })

  it('再点一次收起，回到 3 个', async () => {
    const { wrapper } = manyCategories()
    const btn = () => wrapper.find('.analysis__toggle')
    await btn().trigger('click')
    await btn().trigger('click')
    expect(wrapper.findAll('.bar-row')).toHaveLength(3)
    expect(btn().text()).toContain('展开其余')
  })

  it('展开态带 aria-expanded 状态（可访问性）', async () => {
    const { wrapper } = manyCategories()
    const btn = () => wrapper.find('.analysis__toggle')
    expect(btn().attributes('aria-expanded')).toBe('false')
    await btn().trigger('click')
    expect(btn().attributes('aria-expanded')).toBe('true')
  })

  it('分类不足 3 个时不给展开按钮', () => {
    // 刷过的分类不足预览数却给一个「展开」按钮，点了没反应，比不给更糟
    const { wrapper } = setup(
      [q(1, 'A'), q(2, 'B')],
      { 1: rec(), 2: rec() },
    )
    expect(wrapper.findAll('.bar-row')).toHaveLength(2)
    expect(wrapper.find('.analysis__toggle').exists()).toBe(false)
  })

  it('正好 3 个时也不给展开按钮（没有可展开的内容）', () => {
    const { wrapper } = setup(
      [q(1, 'A'), q(2, 'B'), q(3, 'C')],
      { 1: rec(), 2: rec(), 3: rec() },
    )
    expect(wrapper.findAll('.bar-row')).toHaveLength(3)
    expect(wrapper.find('.analysis__toggle').exists()).toBe(false)
  })

  it('展开显示的是「其余」分类，不只是把前 3 个再列一遍', async () => {
    const { wrapper } = manyCategories()
    const before = wrapper.findAll('.bar-row__label').map((n) => n.text())
    await wrapper.find('.analysis__toggle').trigger('click')
    const after = wrapper.findAll('.bar-row__label').map((n) => n.text())
    expect(after.length).toBeGreaterThan(before.length)
    // 前 3 个必须还是原来的前 3 个（顺序稳定，不是重新排）
    expect(after.slice(0, 3)).toEqual(before)
  })
})

describe('StudyAnalysis · 薄弱排行折叠', () => {
  /**
   * 造 N 个各自「刷够且错得多」的分类，让它们都进薄弱榜。
   *
   * 门槛是 `max(3 题, 33% 覆盖率)`，所以每个分类至少 3 题、错 3 题，
   * 才能稳定过门槛 —— 少于这个数会被 store 过滤掉，测试就测不到折叠了。
   */
  const weakCategories = (n) => {
    const names = Array.from({ length: n }, (_, i) => `W${i}`)
    const questions = []
    const records = {}
    let id = 1
    names.forEach((name) => {
      for (let k = 0; k < 3; k++) {
        questions.push(q(id, name))
        records[id] = rec({ status: 'unknown', inWrong: true, times: 1 })
        id++
      }
    })
    return setup(questions, records)
  }

  const weakCard = (wrapper) =>
    wrapper.findAll('.analysis__card').find((c) => c.text().includes('薄弱排行'))

  it('默认只显示前 3 个薄弱分类', () => {
    const { wrapper } = weakCategories(8)
    expect(weakCard(wrapper).findAll('.weak-item')).toHaveLength(3)
  })

  it('有被折叠的薄弱分类时出现展开按钮', () => {
    const { wrapper } = weakCategories(8)
    const btn = weakCard(wrapper).find('.analysis__toggle')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('展开其余 5 个分类')
  })

  it('点展开后显示全部薄弱分类', async () => {
    const { wrapper } = weakCategories(8)
    const card = () => weakCard(wrapper)
    await card().find('.analysis__toggle').trigger('click')
    expect(card().findAll('.weak-item')).toHaveLength(8)
    expect(card().find('.analysis__toggle').text()).toContain('收起')
  })

  it('两张卡片各自独立折叠，互不影响', async () => {
    // 这是最容易写错的地方：共用一个 expanded 标志的话，
    // 点「薄弱排行」的展开会把「分类覆盖率」也一起展开
    const { wrapper } = weakCategories(8)
    const cards = wrapper.findAll('.analysis__card')
    const coverageCard = cards.find((c) => c.text().includes('分类覆盖率'))
    const weak = cards.find((c) => c.text().includes('薄弱排行'))

    expect(coverageCard.findAll('.bar-row')).toHaveLength(3)
    expect(weak.findAll('.weak-item')).toHaveLength(3)

    await weak.find('.analysis__toggle').trigger('click')

    expect(weak.findAll('.weak-item')).toHaveLength(8)
    // 覆盖率那张必须还是收起的 3 个
    expect(wrapper.findAll('.analysis__card')[0].findAll('.bar-row')).toHaveLength(3)
  })

  it('薄弱分类不足 3 个时不给展开按钮', () => {
    const { wrapper } = weakCategories(2)
    expect(weakCard(wrapper).findAll('.weak-item')).toHaveLength(2)
    expect(weakCard(wrapper).find('.analysis__toggle').exists()).toBe(false)
  })

  it('空态时不渲染展开按钮（没有可展开的东西）', () => {
    const { wrapper } = setup([q(1, 'MySQL'), q(2, 'MySQL')], { 1: rec() })
    expect(weakCard(wrapper).find('.analysis__toggle').exists()).toBe(false)
  })
})

describe('StudyAnalysis · 标题层级', () => {
  /**
   * 小标题（分类覆盖率 / 薄弱排行）在**卡片里面**。
   *
   * 这条需求来回改过两次，都是看截图定下来的：
   * 先写卡片内 → 用户说「薄弱排行应该像学习分析一样在卡片外」
   * → 改成卡片外 → 用户又说「h3 还是放卡片内吧，看上去协调一点」。
   *
   * 最终结论：**卡片外的写法会把小标题和卡片之间拉出一段空白，
   * 两块内容显得松散；放卡片里、下面跟一条淡分隔线更紧凑**。
   * 之所以留着这条断言，是因为「标题该在哪」很容易被下一个人
   * 按自己的审美再改一遍 —— 钉住当前决定，想改就得先改这里。
   */
  it('分类覆盖率 / 薄弱排行 / 维度正确率的小标题都在 .card 里', () => {
    const { wrapper } = setup([q(1, 'MySQL'), q(2, 'MySQL')], { 1: rec() })
    const labels = wrapper.findAll('.analysis__label')
    // 2026-12 从 2 变 3：新增「维度正确率」卡
    expect(labels.length).toBe(3)
    labels.forEach((label) => {
      expect(label.element.closest('.card')).not.toBe(null)
    })
  })

  it('「学习分析」仍是卡片外的 h2，小标题是 h3', () => {
    const { wrapper } = setup([q(1, 'MySQL'), q(2, 'MySQL')], { 1: rec() })
    const h2 = wrapper.find('h2')
    expect(h2.text()).toBe('学习分析')
    expect(h2.element.closest('.card')).toBe(null)
    expect(wrapper.findAll('h3.analysis__label').length).toBe(3)
  })
})

/**
 * 维度正确率（roadmap §1.3 的下一步）。
 *
 * 分类视角说的是**投入**（「MySQL 我刷了多少」），
 * 维度视角说的是**能力**（「优化这件事我做得好不好」）。
 * 优化 / 成本散落在所有分类里，分类视角看不见它们 ——
 * 这组用例守的就是「换个维度看同一批记录」这件事真的发生了。
 */
describe('StudyAnalysis · 维度正确率', () => {
  /** 造一道指定维度的题（`q()` 的 tags 固定为「原理」，这里要能指定） */
  const qd = (id, dim, type = 'single') => ({ ...q(id, 'MySQL', type), tags: [dim] })

  it('卡片标题是「维度正确率」，不是分类口径', () => {
    const { wrapper } = setup([qd(1, '优化')], { 1: rec() })
    const labels = wrapper.findAll('.analysis__label').map((l) => l.text())
    expect(labels).toContain('维度正确率')
  })

  it('按维度聚合：同一维度的多道题合并成一行', () => {
    const questions = [qd(1, '优化'), qd(2, '优化'), qd(3, '成本')]
    const records = {}
    for (let i = 1; i <= 3; i++) records[i] = rec()
    const { wrapper } = setup(questions, records)
    const names = wrapper.findAll('.dim-item__name').map((n) => n.text())
    expect(names).toContain('优化')
    expect(names).toContain('成本')
    // 优化有两道题，也只占一行
    expect(names.filter((n) => n === '优化').length).toBe(1)
  })

  it('样本足够的维度显示正确率，不足的显示「样本不足」', () => {
    // 优化：答 4 次对 3 错 1 → 75%，过门槛
    // 成本：答 1 次，不到 MIN_SAMPLE=3
    const questions = [qd(1, '优化'), qd(2, '成本')]
    const records = {
      1: { ...rec(), times: 4, right: 3, wrong: 1 },
      2: { ...rec(), times: 1, right: 1, wrong: 0 },
    }
    const { wrapper } = setup(questions, records)
    const text = wrapper.text()
    expect(text).toContain('正确率 75%')
    expect(text).toContain('样本不足')
  })

  it('正确率高时用 ok 色，而不是沿用错误率的 danger', () => {
    // 这是最容易写错的地方：toneOf 是「错误率越高越红」，
    // 正确率方向相反，90% 必须是 ok 不能是 danger。
    const questions = [qd(1, '优化')]
    const records = { 1: { ...rec(), times: 4, right: 4, wrong: 0 } }
    const { wrapper } = setup(questions, records)
    expect(wrapper.find('.dim-item__rate--ok').exists()).toBe(true)
    expect(wrapper.find('.dim-item__rate--danger').exists()).toBe(false)
  })

  it('一题没刷时不出维度列表', () => {
    const { wrapper } = setup([qd(1, '优化')], {})
    expect(wrapper.findAll('.dim-item').length).toBe(0)
  })

  it('维度行不与薄弱排行共用类名 —— 否则两张卡的条数会混在一起', () => {
    // 3 道题分属「优化」「成本」两个维度，同时两个分类都有错题
    const questions = [qd(1, '优化'), qd(2, '优化'), qd(3, '成本')]
    const records = { 1: rec({ inWrong: true }), 2: rec({ inWrong: true }), 3: rec({ inWrong: true }) }
    const { wrapper } = setup(questions, records)

    // 薄弱排行：按分类聚合，只有 MySQL 一个分类
    expect(wrapper.findAll('.weak-item').length).toBe(1)
    // 维度卡：按维度聚合，优化 + 成本两个
    expect(wrapper.findAll('.dim-item').length).toBe(2)
  })
})
