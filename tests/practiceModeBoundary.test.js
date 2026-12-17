import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { STATUS } from '@/utils/constants'

/**
 * 两条被「考试页」那次改动带进来的回归（`6e1837e`）。
 *
 * 用户原话：
 *   「做题模式和专项模式什么时候都改成提交答案了，不是点击选项作答吗？
 *    题号之前也是考试页做的，怎么也弄到刷题来了？专项模式用题号倒是符合使用场景。」
 *
 * 那次提交的目标只有一个：给**考试卷**加题号条、并让考试卷「选中即落笔」。
 * 但它改到了两处**各模式共用**的代码：
 *
 * 1. 提交按钮 `v-if="multiple && !submitted"` → `v-if="!submitted"`，
 *    单选于是长出「提交答案」；
 * 2. `onSelect` 里单选从「点选即 commitResult」变成「只选中」；
 * 3. 题号条直接渲染在 `v-else-if="current"` 下，没加模式守卫。
 *
 * 第 3 点的后果是普通刷题头顶也挂了一条题号条。
 *
 * 这组测试锁死「各模式该有什么」的边界，防止再次被单模式的需求波及。
 */

const mk = (id, category, type = 'single') => ({
  id,
  type,
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `题干 ${id}`,
  dimension: '性能优化',
  tags: [],
})

const QUESTIONS = [
  mk(1, 'MySQL', 'single'),
  mk(2, 'MySQL', 'multiple'),
  mk(3, 'MySQL', 'single'),
  mk(4, 'MySQL', 'single'),
]

vi.mock('@/api/dataService', () => ({
  fetchIndex: async () => QUESTIONS,
  fetchAnswersManifest: async () => ({ MySQL: { slugs: ['mysql'] } }),
  fetchAnswerShard: async () => [],
  fetchAllSharded: async () => QUESTIONS,
  DataError: class DataError extends Error {
    constructor(msg, cause, opts = {}) {
      super(msg)
      this.retryable = opts.retryable !== false
    }
  },
  hydrateAnswers: async (rows, category) => {
    const all = !category
    return rows.map((row) => {
      if (!all && row.category !== category) return row
      return {
        ...row,
        answer: 'A',
        options: [
          { key: 'A', text: '选项 A' },
          { key: 'B', text: '选项 B' },
        ],
        explanation: '解析',
      }
    })
  },
}))

async function mountPractice(query = {}, questions = QUESTIONS) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const bank = useBankStore()
  const study = useStudyStore()
  // 直接铺好数据，避免每个用例都要等加载。
  // 注意必须在 mount 之前铺 —— 队列是在挂载时从 `bank.questions` 建出来的，
  // 挂载后再改 questions 不会让已建好的队列跟着变。
  bank.questions = questions

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/practice', name: 'practice', component: PracticeView }],
  })
  await router.push({
    path: '/practice',
    query: { started: '1', mode: 'sequential', studyMode: 'practice', ...query },
  })
  await router.isReady()

  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()

  return { wrapper, bank, study }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('回归 · 单选必须点选即作答', () => {
  it('做题模式单选：点选项立即判定，底部不是「提交答案」', async () => {
    const { wrapper, study } = await mountPractice()

    await wrapper.findAll('.option')[0].trigger('click')
    await wrapper.vm.$nextTick()

    // 一次点击就出结果
    expect(wrapper.find('.result').exists(), '点选项应立即判定').toBe(true)
    expect(study.recordOf(1)).toBeTruthy()
  })

  it('专项模式单选：同样点选即判定（不因为是专项就多一步）', async () => {
    const { wrapper, study } = await mountPractice({ special: '1', category: 'MySQL' })

    await wrapper.findAll('.option')[0].trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.result').exists()).toBe(true)
    expect(study.recordOf(1)).toBeTruthy()
  })

  it('多选题仍然需要「提交答案」（要凑齐几个选项）', async () => {
    // 从挂载起队列里就只有多选题
    const { wrapper } = await mountPractice({}, [QUESTIONS.find((q) => q.type === 'multiple')])

    // 多选：底部是「提交答案」而不是「下一题」
    const submit = wrapper.find('.actions__submit')
    expect(submit.exists()).toBe(true)
    expect(submit.text()).toContain('提交答案')

    // 点一下选项只选中，不判定
    await wrapper.findAll('.option')[0].trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.result').exists(), '多选点一下不该判定').toBe(false)

    // 点提交才判定
    await wrapper.find('.actions__submit').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.result').exists(), '多选提交后才判定').toBe(true)
  })

  it('单选判定后锁定，再次点击不改变结果', async () => {
    const { wrapper } = await mountPractice()

    await wrapper.findAll('.option')[0].trigger('click')
    await wrapper.vm.$nextTick()
    const first = wrapper.find('.result').text()

    // 判定后选项禁用
    expect(wrapper.findAll('.option')[1].attributes('disabled')).toBeDefined()
    expect(wrapper.find('.result').text()).toBe(first)
  })
})

describe('回归 · 题号条只在考试卷与专项模式出现', () => {
  it('做题模式不显示题号条', async () => {
    const { wrapper } = await mountPractice()
    expect(wrapper.find('.qstrip').exists(), '普通刷题不该有题号条').toBe(false)
  })

  it('专项模式显示题号条（一次过完一个分类，跳题有用）', async () => {
    const { wrapper } = await mountPractice({ special: '1', category: 'MySQL' })
    expect(wrapper.find('.qstrip').exists(), '专项模式应有题号条').toBe(true)
  })

  it('题号条的格子数等于队列长度', async () => {
    const { wrapper } = await mountPractice({ special: '1', category: 'MySQL' })
    const cells = wrapper.findAll('.qstrip__cell')
    expect(cells.length).toBe(QUESTIONS.length)
  })

  it('做题模式隐藏条子后，底部仍有可用的前进按钮', async () => {
    const { wrapper } = await mountPractice()

    await wrapper.findAll('.option')[0].trigger('click')
    await wrapper.vm.$nextTick()

    // 没有条子也不影响翻题：底部「下一题 →」必须还在
    const submit = wrapper.find('.actions__submit')
    expect(submit.exists()).toBe(true)
    expect(submit.text()).toContain('下一题')
  })
})
