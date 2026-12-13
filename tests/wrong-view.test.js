import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import WrongView from '@/views/WrongView.vue'
import HomeView from '@/views/HomeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { WRONG_CLEAR_STREAK } from '@/utils/constants'

/**
 * 错题本的新规则（用户要求）：
 * 答错和自评「不会」的都记录进去，之后任意方式刷到，累计三次都对就自动剔除。
 *
 * 页面侧要表达的两件事：
 * 1. 规则本身要写在列表上方（不然用户会疑惑「我答对了怎么还在」）
 * 2. 每道题当前连对了几次，要用进度点显示出来
 */

const FIXTURE = Array.from({ length: 5 }, (_, i) => ({
  id: i + 1,
  type: 'single',
  category: 'Linux 基础',
  difficulty: '中等',
  frequency: '高频',
  question: `题目 ${i + 1}`,
  answer: `答案 ${i + 1}`,
  tags: ['t'],
}))

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/wrong', component: WrongView },
      { path: '/practice', component: HomeView },
      { path: '/me', component: HomeView },
      { path: '/', component: HomeView },
    ],
  })
}

let pinia
let study

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  // load() 走 fetch，测试里替换为立即成功
  bank.load = () => Promise.resolve(FIXTURE)
  study = useStudyStore()
})

/**
 * 挂载错题本。
 *
 * @param {Object} [query] 例如 `{ category: 'Linux 基础' }` 直接进该分类的明细视图。
 *   2026-11 起页面默认是**分类汇总**，只有带 category 才铺题目卡，
 *   所以凡是断言「题卡 / 连对进度」的用例都要传 category。
 */
async function mountWrong(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/wrong', query })
  await router.isReady()
  const wrapper = mount(WrongView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

describe('错题本 · 连对移出规则', () => {
  it('列表上方写明「连对 3 次自动移出」', async () => {
    study.markUnknown(1)
    const { wrapper } = await mountWrong()
    expect(wrapper.find('.rule').text()).toContain(`连对 ${WRONG_CLEAR_STREAK} 次自动移出`)
    expect(wrapper.find('.rule').text()).toContain('任意方式刷到都算')
  })

  it('每道错题显示当前连对进度（0/3）', async () => {
    study.markUnknown(1)
    study.markUnknown(2)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    const hints = wrapper.findAll('.progress-hint')
    expect(hints).toHaveLength(2)
    expect(hints[0].text()).toContain('连对 0 / 3')
  })

  /**
   * 连对进度要在**卡片内部的右下角**，不是卡片下面另起一行。
   *
   * 用户反馈：「这串字体上面的间距和下面一样」——它作为独立一行挂在卡片外，
   * 上距卡片 4px、下距下一张卡 10px，既不属于上面那张卡也不属于下面那张，
   * 每张卡Look被撑成两段。改成卡片自带的 corner 插槽后，
   * 卡片是完整一块，行距只由卡片自身的 margin 决定。
   */
  it('连对进度在卡片内部（corner 插槽），不在卡片外单独成行', async () => {
    study.markUnknown(1)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    const card = wrapper.find('.qcard')
    expect(card.exists()).toBe(true)
    // 进度提示是卡片的子孙节点
    expect(card.find('.progress-hint').exists()).toBe(true)
    // 而且套在 corner 容器里（该容器在 meta 行末尾 = 右下角）
    expect(card.find('.qcard__corner').exists()).toBe(true)
    expect(card.find('.qcard__corner').find('.progress-hint').exists()).toBe(true)
    // 没有落在卡片外面的游离进度提示
    const outside = wrapper
      .findAll('.progress-hint')
      .filter((h) => !h.element.closest('.qcard'))
    expect(outside).toHaveLength(0)
  })

  /**
   * 错题本明细里**不显示「答错」状态徽标**。
   *
   * 理由：进了错题本的题必然是错的 —— 连对满 3 次就移出了，留在列表里的
   * 一定还在「没攒够」的状态。所以那个「答错」徽标是恒真信息，
   * 每张卡都写一遍等于重复页面标题本身，白占一行宽度（用户原话「似乎没用」）。
   *
   * 需要知道连对进度看右下角那个「连对 N / 3」，那是真正会变的信息。
   */
  it('明细里不显示状态徽标（「答错」在错题本是恒真的，属于冗余信息）', async () => {
    study.markUnknown(1)
    study.markUnknown(2)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    expect(wrapper.findAll('.qcard')).toHaveLength(2)
    expect(wrapper.find('.qcard__status').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('答错')
  })

  it('答对过一两次的题，也不再显示「答对」徽标', async () => {
    study.markUnknown(1)
    study.markKnow(1)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    // 题还在（没攒满 3 次），但徽标同样不显示 —— 进度看右下角
    expect(wrapper.findAll('.qcard')).toHaveLength(1)
    expect(wrapper.find('.qcard__status').exists()).toBe(false)
    expect(wrapper.find('.progress-hint').text()).toContain('连对 1 / 3')
  })

  it('答对一次后进度点亮一个，题仍在列表里', async () => {
    study.markUnknown(1)
    study.markKnow(1)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    expect(wrapper.findAll('.qcard')).toHaveLength(1)
    expect(wrapper.find('.progress-hint').text()).toContain('连对 1 / 3')
    expect(wrapper.findAll('.progress-dot--on')).toHaveLength(1)
  })

  it('连对 2 次时亮两个点', async () => {
    study.markUnknown(1)
    study.markKnow(1)
    study.markKnow(1)
    const { wrapper } = await mountWrong({ category: 'Linux 基础' })
    expect(wrapper.find('.progress-hint').text()).toContain('连对 2 / 3')
    expect(wrapper.findAll('.progress-dot--on')).toHaveLength(2)
  })

  it('连对满 3 次后从列表消失', async () => {
    study.markUnknown(1)
    study.markUnknown(2)
    study.markKnow(1)
    study.markKnow(1)
    study.markKnow(1)
    // 汇总视图：只剩 1 道错题
    // 统计条 2026-12 改版成胶囊（数字 + 单位词分两段），不再有「共」字，
    // 所以按 `.stats` 的整体文本断言，而不是匹配旧的「共 N 道错题」整串。
    const { wrapper } = await mountWrong()
    expect(wrapper.find('.stats').text()).toContain('1 道错题')
    // 明细视图里也确实只剩 1 张卡
    const detail = await mountWrong({ category: 'Linux 基础' })
    expect(detail.wrapper.findAll('.qcard')).toHaveLength(1)
  })

  it('全部移出后显示空态', async () => {
    study.markUnknown(1)
    for (let i = 0; i < WRONG_CLEAR_STREAK; i++) study.markKnow(1)
    const { wrapper } = await mountWrong()
    expect(wrapper.text()).toContain('错题本是空的')
  })
})

describe('错题本 · 不再有「错题复习」按钮', () => {
  it('页面里没有「错题复习」按钮（已移除）', async () => {
    study.markUnknown(1)
    const { wrapper } = await mountWrong()
    /**
     * 2026-11：移除了本页的「错题复习」按钮。
     *
     * 它做的事（从错题本抽一批来练）与首页「复习巩固」里的同名入口重复，
     * 放在这一页反而和「点进某个分类补那一类」抢注意力 —— 用户反映「没啥用」。
     * 需要「抽一批来练」的场景从首页进。
     */
    expect(wrapper.find('.head__btn').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('错题专项刷题')
  })

  it('空态文案说明「连对 3 次移出」，不是旧的「答对就移出」', async () => {
    const { wrapper } = await mountWrong()
    const text = wrapper.text()
    expect(text).toContain('连续答对 3 次即自动移出')
    expect(text).not.toContain('之后答对了会自动移出')
  })
})
