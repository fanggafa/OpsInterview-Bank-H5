import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { WRONG_CLEAR_STREAK } from '@/utils/constants'

/**
 * 「错题毕业」提示的**真实渲染**验证（roadmap #9）。
 *
 * `wrongGraduate.test.js` 已经验了 `mark()` 的 `graduated` 返回值，
 * 但那只能证明数据层对。这里真的把 PracticeView 挂起来、点选项答题，
 * 确认浏览器里**确实会出现**那行"已移出错题本" —— 否则就是又一次
 * 「数据算了但没人显示」（#8 刚踩过的坑）。
 */

const FIXTURE = [
  {
    id: 1,
    type: 'single',
    category: 'MySQL',
    difficulty: '中等',
    frequency: '高频',
    question: '题干一',
    options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
    answer: ['A'],
    explanation: '解析文本够长了吧这样才不会被校验挡住',
    tags: ['原理'],
  },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/practice', component: PracticeView }],
  })
}

let pinia

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  useBankStore().questions = FIXTURE
})

/** 挂载并进入做题模式 */
async function mountPractice() {
  const router = makeRouter()
  await router.push({ path: '/practice', query: { studyMode: 'practice' } })
  await router.isReady()
  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()

  const btn = wrapper
    .findAll('.picker__btn')
    .find((b) => b.text().includes('做题模式'))
  if (btn) {
    await btn.trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
  }
  return { wrapper, router }
}

/** 点正确选项（A）再提交，答对本题（单选现在也走两步） */
async function answerCorrect(wrapper) {
  const opts = wrapper.findAll('.option')
  const a = opts.find((o) => o.text().includes('A')) || opts[0]
  await a.trigger('click')
  await flushPromises()
  await wrapper.find('.actions__submit').trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
}

describe('错题毕业提示 · 真实渲染', () => {
  it(`连对第 ${WRONG_CLEAR_STREAK} 次时显示「已移出错题本」`, async () => {
    const study = useStudyStore()
    // 先答错一次进错题本，再把连对次数垫到 2（差一次毕业）
    study.records = {
      1: { status: 'unknown', times: 1, lastReviewed: Date.now(), streak: 2, inWrong: true },
    }

    const { wrapper } = await mountPractice()
    // 未毕业时题头应显示「错题 2/3」
    expect(wrapper.text()).toContain('错题 2 / 3')
    expect(wrapper.text()).not.toContain('已移出错题本')

    await answerCorrect(wrapper)

    // 毕业那一刻：出现提示，胶囊消失
    expect(wrapper.text()).toContain('已移出错题本')
    expect(wrapper.find('.graduate').exists()).toBe(true)
    expect(wrapper.find('.qcard-p__wrong').exists()).toBe(false)
    wrapper.unmount()
  })

  it('还没连对满时不显示提示（避免提前报喜）', async () => {
    const study = useStudyStore()
    study.records = {
      1: { status: 'unknown', times: 1, lastReviewed: Date.now(), streak: 0, inWrong: true },
    }

    const { wrapper } = await mountPractice()
    await answerCorrect(wrapper)

    // 只连对 1 次，还在错题本里
    expect(wrapper.find('.graduate').exists()).toBe(false)
    expect(wrapper.text()).toContain('错题 1 / 3')
    wrapper.unmount()
  })

  it('本来不在错题本的题，答对不显示该提示', async () => {
    const study = useStudyStore()
    study.records = {}

    const { wrapper } = await mountPractice()
    await answerCorrect(wrapper)

    expect(wrapper.find('.graduate').exists()).toBe(false)
    // 也不该有错题胶囊
    expect(wrapper.find('.qcard-p__wrong').exists()).toBe(false)
    wrapper.unmount()
  })

  it('答错时不显示提示（错题不该庆祝）', async () => {
    const study = useStudyStore()
    study.records = {
      1: { status: 'unknown', times: 1, lastReviewed: Date.now(), streak: 2, inWrong: true },
    }

    const { wrapper } = await mountPractice()
    // 点错误选项 B 再提交
    const b = wrapper.findAll('.option').find((o) => o.text().includes('B'))
    await b.trigger('click')
    await flushPromises()
    await wrapper.find('.actions__submit').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.graduate').exists()).toBe(false)
    /**
     * 答错后连对清零 → 胶囊也不显示。
     *
     * 这里断言的是 `v-if="wrongStreak"` 的真实行为：0 是 falsy，
     * 所以「错题 0 / 3」不会出现 —— 只写「错题」不写数字也说不通。
     * 换句话说，答错时用户看到的是「没有任何错题进度标记」，
     * 而题本身仍然在错题本里（下次连对重新从 1 数起）。
     */
    expect(wrapper.find('.qcard-p__wrong').exists()).toBe(false)
    expect(study.isWrong(1)).toBe(true)
    wrapper.unmount()
  })
})
