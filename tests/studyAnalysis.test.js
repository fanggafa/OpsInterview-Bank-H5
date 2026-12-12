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

  it('最多显示 5 个薄弱分类（详情留给未来的完整页）', () => {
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
    expect(wrapper.findAll('.weak-item').length).toBe(5)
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
