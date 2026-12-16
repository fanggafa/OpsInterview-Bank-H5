import { describe, expect, it } from 'vitest'
import {
  applyFilters,
  countByCategory,
  filterByCategory,
  filterByDifficulty,
  filterByFrequency,
  filterByKeyword,
  filterByType,
  parseQueryState,
  toQueryState,
} from '@/utils/filter'
import { DIMENSIONS, TYPES } from '@/utils/constants'

/**
 * 题型原值数组（`short` / `single` / `multiple`）。
 *
 * `parseQueryState` / `toQueryState` 收的是**原值数组**，
 * 不是 `TYPES` 那种带 label 的对象数组 —— 后者是给模板渲染用的。
 * 从同一份常量推导，避免两处各写一份。
 */
const TYPE_VALUES = TYPES.map((t) => t.value)

/** 能力维度原值数组 */
const DIMENSION_VALUES = DIMENSIONS.map((d) => d.value)

const QUESTIONS = [
  { id: 1, category: 'A', difficulty: '简单', question: 'q1 tcp', answer: 'a1', tags: ['网络'], frequency: '高频' },
  { id: 2, category: 'A', difficulty: '中等', question: 'q2 redis', answer: '缓存', tags: ['缓存'], frequency: '中频' },
  { id: 3, category: 'B', difficulty: '困难', question: 'q3 mysql', answer: '索引', tags: ['DB'], frequency: '高频' },
  { id: 4, category: 'B', difficulty: '中等', question: 'q4 k8s', answer: 'Pod', tags: ['容器'], frequency: '低频' },
]

describe('filterByCategory', () => {
  it('空分类返回全部', () => {
    expect(filterByCategory(QUESTIONS, '')).toHaveLength(4)
    expect(filterByCategory(QUESTIONS, null)).toHaveLength(4)
  })

  it('按分类筛选', () => {
    expect(filterByCategory(QUESTIONS, 'A').map((q) => q.id)).toEqual([1, 2])
  })

  it('不修改原数组', () => {
    const copy = QUESTIONS.slice()
    filterByCategory(QUESTIONS, 'A')
    expect(QUESTIONS).toEqual(copy)
  })
})

describe('filterByFrequency', () => {
  it('空频率返回全部', () => {
    expect(filterByFrequency(QUESTIONS, '')).toHaveLength(4)
  })

  it('按频率筛选', () => {
    expect(filterByFrequency(QUESTIONS, '高频').map((q) => q.id)).toEqual([1, 3])
  })

  it('无匹配返回空数组', () => {
    expect(filterByFrequency(QUESTIONS, '低频').map((q) => q.id)).toEqual([4])
  })
})

describe('filterByKeyword', () => {
  it('空关键词返回全部', () => {
    expect(filterByKeyword(QUESTIONS, '')).toHaveLength(4)
    expect(filterByKeyword(QUESTIONS, '   ')).toHaveLength(4)
  })

  it('命中题干', () => {
    expect(filterByKeyword(QUESTIONS, 'tcp').map((q) => q.id)).toEqual([1])
  })

  it('命中答案', () => {
    expect(filterByKeyword(QUESTIONS, '缓存').map((q) => q.id)).toEqual([2])
  })

  it('命中标签', () => {
    expect(filterByKeyword(QUESTIONS, 'DB').map((q) => q.id)).toEqual([3])
  })

  it('大小写不敏感', () => {
    expect(filterByKeyword(QUESTIONS, 'REDIS').map((q) => q.id)).toEqual([2])
  })

  it('多词取交集：每个词都命中才留下', () => {
    /**
     * 这是「搜索增强」的核心场景。旧实现把整串当子串，
     * `'redis 缓存'` 会因为没有题目连续出现这四个字而 0 结果。
     */
    expect(filterByKeyword(QUESTIONS, 'redis 缓存').map((q) => q.id)).toEqual([2])
    // 两个词分属不同题目 → 谁也不留下
    expect(filterByKeyword(QUESTIONS, 'redis tcp')).toEqual([])
  })

  it('多词顺序无关', () => {
    expect(filterByKeyword(QUESTIONS, '缓存 redis').map((q) => q.id)).toEqual([2])
  })
})

describe('filterByDifficulty', () => {
  it('空难度返回全部', () => {
    expect(filterByDifficulty(QUESTIONS, '')).toHaveLength(4)
    expect(filterByDifficulty(QUESTIONS, null)).toHaveLength(4)
  })

  it('按难度筛选', () => {
    expect(filterByDifficulty(QUESTIONS, '中等').map((q) => q.id)).toEqual([2, 4])
    expect(filterByDifficulty(QUESTIONS, '困难').map((q) => q.id)).toEqual([3])
  })

  it('不修改原数组', () => {
    const copy = QUESTIONS.slice()
    filterByDifficulty(QUESTIONS, '简单')
    expect(QUESTIONS).toEqual(copy)
  })
})

describe('applyFilters', () => {
  it('空条件返回全部', () => {
    expect(applyFilters(QUESTIONS, {})).toHaveLength(4)
  })

  it('分类 + 频率组合', () => {
    expect(applyFilters(QUESTIONS, { category: 'A', frequency: '高频' }).map((q) => q.id)).toEqual([1])
  })

  it('三条件组合', () => {
    expect(applyFilters(QUESTIONS, { category: 'B', frequency: '高频', keyword: 'mysql' }).map((q) => q.id)).toEqual([3])
  })

  it('难度可与分类组合', () => {
    expect(applyFilters(QUESTIONS, { category: 'B', difficulty: '中等' }).map((q) => q.id)).toEqual([4])
  })

  it('难度 + 关键词组合', () => {
    expect(applyFilters(QUESTIONS, { difficulty: '困难', keyword: '索引' }).map((q) => q.id)).toEqual([3])
  })

  it('组合无结果返回空数组', () => {
    expect(applyFilters(QUESTIONS, { category: 'A', keyword: 'k8s' })).toEqual([])
    expect(applyFilters(QUESTIONS, { difficulty: '简单', category: 'B' })).toEqual([])
  })
})

describe('countByCategory', () => {
  it('统计各分类数量', () => {
    expect(countByCategory(QUESTIONS)).toEqual({ A: 2, B: 2 })
  })

  it('空数组返回空对象', () => {
    expect(countByCategory([])).toEqual({})
  })
})

describe('parseQueryState', () => {
  const CATS = ['A', 'B']
  const FREQS = ['高频', '中频', '低频']
  const DIFFS = ['简单', '中等', '困难']

  it('合法值原样采用', () => {
    expect(
      parseQueryState(
        { category: 'A', type: 'single', dimension: '排查', frequency: '高频', difficulty: '中等', q: 'tcp' },
        CATS,
        FREQS,
        DIFFS,
        TYPE_VALUES,
        DIMENSION_VALUES
      )
    ).toEqual({
      category: 'A',
      type: 'single',
      dimension: '排查',
      frequency: '高频',
      difficulty: '中等',
      keyword: 'tcp',
    })
  })

  it('非法值兜底为空（防止手改 URL 导致异常状态）', () => {
    expect(
      parseQueryState(
        { category: 'ZZZ', type: 'multi', frequency: '超高', difficulty: '超难' },
        CATS,
        FREQS,
        DIFFS,
        TYPE_VALUES
      )
    ).toEqual({
      category: '',
      type: '',
      dimension: '',
      frequency: '',
      difficulty: '',
      keyword: '',
    })
  })

  it('缺省参数返回空状态', () => {
    expect(parseQueryState({}, CATS, FREQS, DIFFS, TYPE_VALUES)).toEqual({
      category: '',
      type: '',
      dimension: '',
      frequency: '',
      difficulty: '',
      keyword: '',
    })
  })

  it('不传枚举时不解析对应项（向后兼容）', () => {
    expect(parseQueryState({ difficulty: '中等', type: 'single' }, CATS, FREQS)).toEqual({
      category: '',
      type: '',
      dimension: '',
      frequency: '',
      difficulty: '',
      keyword: '',
    })
  })

  it('题型按 short / single / multiple 解析', () => {
    for (const t of ['short', 'single', 'multiple']) {
      expect(parseQueryState({ type: t }, CATS, FREQS, DIFFS, TYPE_VALUES).type).toBe(t)
    }
    // 拼错或未知值一律兜底为空
    expect(parseQueryState({ type: 'choice' }, CATS, FREQS, DIFFS, TYPE_VALUES).type).toBe('')
  })
})

describe('toQueryState', () => {
  it('空值省略，URL 保持干净', () => {
    expect(toQueryState({ category: '', frequency: '', difficulty: '', keyword: '' })).toEqual({})
  })

  it('只保留有值的项', () => {
    expect(toQueryState({ category: 'A', frequency: '', keyword: 'tcp' })).toEqual({
      category: 'A',
      q: 'tcp',
    })
  })

  it('难度写入 URL', () => {
    expect(toQueryState({ difficulty: '困难' })).toEqual({ difficulty: '困难' })
  })

  it('关键词去首尾空格，全空格视为空', () => {
    expect(toQueryState({ keyword: '  tcp  ' })).toEqual({ q: 'tcp' })
    expect(toQueryState({ keyword: '   ' })).toEqual({})
  })

  it('与 parseQueryState 可往返', () => {
    const state = {
      category: 'A',
      type: 'single',
      dimension: '排查',
      frequency: '高频',
      difficulty: '中等',
      keyword: 'tcp',
    }
    expect(
      parseQueryState(toQueryState(state), ['A'], ['高频'], ['简单', '中等', '困难'], TYPE_VALUES, DIMENSION_VALUES)
    ).toEqual(state)
  })

  it('题型写入 URL，为空时省略', () => {
    expect(toQueryState({ type: 'short' })).toEqual({ type: 'short' })
    expect(toQueryState({ type: '' })).toEqual({})
  })
})
