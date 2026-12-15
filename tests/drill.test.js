import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'

/**
 * 每日一刷（review=dailyDrill）的行为约定。
 *
 * 三个用户实际提过的点：
 * 1. 答完 A 进 B、再回 A 时，A **不能**变回空白重做（状态要保留）；
 * 2. 答题过程中**不给看答案/解析**（自测边做边看就没有分数意义）；
 * 3. 交卷后给成绩单（卷面分 / 答对题数 / 用时）+ 逐题回顾，能点回查看解析。
 *
 * ⚠️ 每日一刷是**随机抽题**，队列顺序不固定 —— 断言不能假设「第一题是 c1」，
 * 只能用「当前题目」这个变量来对比前后。
 */

const mk = (id, q) => ({
  id,
  type: 'single',
  category: 'MySQL',
  difficulty: '中等',
  question: q,
  options: [
    { key: 'A', text: 'a' },
    { key: 'B', text: 'b' },
  ],
  answer: ['A'],
  explanation: '解析文本够长了吧够长了吧',
  tags: ['t'],
  frequency: '中频',
})

const FIXTURE = [mk(11, 'c1'), mk(12, 'c2'), mk(13, 'c3'), mk(14, 'c4'), mk(15, 'c5')]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/practice', component: PracticeView },
      { path: '/me', component: { template: '<div/>' } },
    ],
  })
}

let pinia

/**
 * 每个用例新建 wrapper，**用完必须卸载**。
 *
 * 不卸载的话，PracticeView 在 onMounted 里挂的 window keydown 监听会残留 ——
 * 下一个用例发键盘事件时，多个旧实例一起响应，题目会一次跳好几题
 * （表现为「前进一题却到了第 5 题」）。这是测试环境的坑，不是产品 bug。
 */
let mounted

beforeEach(() => {
  vi.useRealTimers()
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  useStudyStore()
})

afterEach(() => {
  if (mounted) {
    mounted.unmount()
    mounted = null
  }
  document.body.innerHTML = ''
})

async function mountDrill() {
  const router = makeRouter()
  await router.push({ path: '/practice', query: { review: 'dailyDrill' } })
  await router.isReady()
  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted = wrapper // 交给 afterEach 卸载，避免 keydown 监听残留
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

const questionOf = (wrapper) => wrapper.find('.qcard-p__q').text()

/**
 * 答当前题：**点一下选项就是作答**（2026-12 改）。
 *
 * 考试卷里没有「提交答案」这一步 —— 选中即落笔，可以随时跳题、
 * 交卷前想改几遍都行。fixture 里答案都是 A（即第 1 个选项）。
 */
async function answerCorrect(wrapper) {
  await wrapper.findAll('.option')[0].trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
}

/**
 * 点「下一题 →」并推进切题动画（180ms）。
 *
 * 考试卷的翻页按钮是 `.actions__paper-next`；末题它是禁用态，
 * 交卷另有 `.actions__submit`（文案「交卷」）。
 */
async function goNext(wrapper) {
  const btn = wrapper.find('.actions__paper-next')
  if (!btn.exists() || btn.attributes('disabled') !== undefined) return false
  await btn.trigger('click')
  await flushPromises()
  // goTo 用 setTimeout(180) 完成切题；测试里没有假定时器，直接等真实时间
  await new Promise((r) => setTimeout(r, 220))
  await wrapper.vm.$nextTick()
  await flushPromises()
  return true
}

/**
 * 点「← 上一题」并推进切题动画（180ms）。
 *
 * 用户原话：「到中间题目，应该是上下题切换的，现在只有下一题，
 * 永远都是下一题」—— 翻页是双向的，首题要禁用。
 */
async function goPrev(wrapper) {
  const btn = wrapper.find('.actions__paper-prev')
  if (!btn.exists() || btn.attributes('disabled') !== undefined) return false
  await btn.trigger('click')
  await flushPromises()
  await new Promise((r) => setTimeout(r, 220))
  await wrapper.vm.$nextTick()
  await flushPromises()
  return true
}

/**
 * 交卷：点底部「交卷」→ 弹窗里点「确认交卷」。
 *
 * 确认这一步是防误触的（交卷按钮和「下一题」并排），
 * 所以测试也必须走完，不能直接调 vm。
 */
async function submitPaper(wrapper) {
  const btn = wrapper.find('.actions__submit')
  if (btn.exists()) {
    await btn.trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
  }
  const confirm = wrapper.find('.confirm-box__actions .btn')
  if (confirm.exists()) {
    await confirm.trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
  }
  await flushPromises()
  await wrapper.vm.$nextTick()
}

describe('每日一刷 · 回看不重做（核心回归）', () => {
  it('答完当前题进下一题，再回上一题时仍是「已作答」状态', async () => {
    const { wrapper } = await mountDrill()

    const first = questionOf(wrapper)
    await answerCorrect(wrapper)
    // 选中即作答：底部出现「下一题 →」和「交卷」两支按钮
    expect(wrapper.findAll('.actions__submit').length).toBe(1)
    expect(wrapper.find('.actions__submit').text()).toContain('交卷')

    const wentNext = await goNext(wrapper)
    expect(wentNext).toBe(true)
    const second = questionOf(wrapper)
    // 随机抽题，但正常情况下应该是另一道题
    expect(second).not.toBe(first)

    // 回上一题
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await new Promise((r) => setTimeout(r, 220))
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 回到了第一题，且是「已作答」状态
    expect(questionOf(wrapper)).toBe(first)
    // 而且不会冒出「提交答案」——考试卷根本没有这一步
    expect(wrapper.find('.actions__submit').text()).not.toContain('提交答案')
  })

  it('回看已答题目时，所选选项仍在选中态且可以改选', async () => {
    const { wrapper } = await mountDrill()

    const first = questionOf(wrapper)
    await answerCorrect(wrapper)
    await goNext(wrapper)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await new Promise((r) => setTimeout(r, 220))
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 回到了第一题
    expect(questionOf(wrapper)).toBe(first)
    // 选择被恢复（不是空白）
    expect(wrapper.findAll('.option--selected').length).toBeGreaterThan(0)
    /**
     * 交卷前选项**不禁用** —— 用户可以回头改答案。
     * 早先是 `disabled`：那版把「已作答」当成了「已判定」，改不了。
     */
    const opts = wrapper.findAll('.option')
    expect(opts[0].attributes('disabled')).toBeUndefined()
  })
})

describe('每日一刷 · 选中即作答', () => {
  /**
   * 用户原话：「为什么非要提交答案才能下一题或切题，点击选中选项就是选择了作答了，
   * 就算到别的题去，完成本轮前进行复查，也可以重新选择」。
   *
   * 所以这里守三件事：点了就算答、切题不丢、交卷前能改。
   */
  it('点一下选项就算作答，底部没有「提交答案」这一步', async () => {
    const { wrapper } = await mountDrill()
    expect(wrapper.find('.actions__submit').text()).toContain('交卷')

    await answerCorrect(wrapper)

    // 仍然没有「提交答案」；判定结果也不出现（考试中不泄对错）
    expect(wrapper.text()).not.toContain('提交答案')
    expect(wrapper.find('.result').exists()).toBe(false)
    // 也没有「下一题 →」之外的第二支判定按钮
    expect(wrapper.find('.actions__paper-next').exists()).toBe(true)
  })

  /**
   * 用户原话：「到中间题目，应该是上下题切换的，现在只有下一题，
   * 永远都是下一题」。
   *
   * 翻页是双向的：到了中间题目，「上一题」和「下一题」都是常用动作，
   * 只在条子上点相邻题号才能回看，比点一下按钮费力得多。
   */
  describe('底部翻页是双向的', () => {
    it('中间题目上「上一题」「下一题」两支都在，都能点', async () => {
      const { wrapper } = await mountDrill()
      await goNext(wrapper)

      const prev = wrapper.find('.actions__paper-prev')
      const next = wrapper.find('.actions__paper-next')
      expect(prev.exists()).toBe(true)
      expect(next.exists()).toBe(true)
      // 中间题目：两支都不是禁用态
      expect(prev.attributes('disabled')).toBeUndefined()
      expect(next.attributes('disabled')).toBeUndefined()
    })

    it('点「← 上一题」回到上一题，题号跟着退一格', async () => {
      const { wrapper } = await mountDrill()
      const first = questionOf(wrapper)

      await goNext(wrapper)
      const second = questionOf(wrapper)
      expect(second).not.toBe(first)

      expect(await goPrev(wrapper)).toBe(true)
      expect(questionOf(wrapper)).toBe(first)
    })

    it('首题「上一题」禁用并改文案，末题「下一题」禁用', async () => {
      const { wrapper } = await mountDrill()

      // 首题
      const prev = wrapper.find('.actions__paper-prev')
      expect(prev.attributes('disabled')).toBeDefined()
      expect(prev.text()).toContain('已是第一题')

      // 一路翻到末题
      let guard = 0
      while (await goNext(wrapper)) {
        if (++guard > 40) break
      }
      const next = wrapper.find('.actions__paper-next')
      expect(next.attributes('disabled')).toBeDefined()
      expect(next.text()).toContain('已是最后一题')
      // 末题上「上一题」仍然可用
      expect(wrapper.find('.actions__paper-prev').attributes('disabled')).toBeUndefined()
    })

    it('上一题回退不丢已作答的选择', async () => {
      const { wrapper } = await mountDrill()
      await answerCorrect(wrapper)
      await goNext(wrapper)
      await goPrev(wrapper)

      // 回到第一题，之前选的那项还在
      expect(wrapper.findAll('.option--selected')).toHaveLength(1)
    })
  })

  it('答完切到别的题，回来选择还在且可以改', async () => {
    const { wrapper } = await mountDrill()
    const first = questionOf(wrapper)

    // 第一题选 A
    await answerCorrect(wrapper)
    await goNext(wrapper)
    expect(questionOf(wrapper)).not.toBe(first)

    // 回到第一题
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await new Promise((r) => setTimeout(r, 220))
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(questionOf(wrapper)).toBe(first)

    // 选择还在
    expect(wrapper.findAll('.option--selected')).toHaveLength(1)
    // 单选改选 B：旧的高亮消失、新的接上（覆盖而不是追加）
    await wrapper.findAll('.option')[1].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    const opts = wrapper.findAll('.option')
    expect(opts[0].classes()).not.toContain('option--selected')
    expect(opts[1].classes()).toContain('option--selected')
  })

  it('跳过没答的题在题号条上不标记，回头补答后才标记', async () => {
    const { wrapper } = await mountDrill()

    // 第 1 题不答，直接翻到第 2 题
    await goNext(wrapper)
    expect(wrapper.findAll('.qstrip__cell--done')).toHaveLength(0)

    // 第 2 题点一下就算答了
    await answerCorrect(wrapper)
    const done = wrapper.findAll('.qstrip__cell--done')
    expect(done).toHaveLength(1)
    expect(done[0].text()).toBe('2')

    // 回到第 1 题补答
    await wrapper.findAll('.qstrip__cell')[0].trigger('click')
    await new Promise((r) => setTimeout(r, 260))
    await flushPromises()
    await wrapper.vm.$nextTick()
    await answerCorrect(wrapper)
    expect(wrapper.findAll('.qstrip__cell--done')).toHaveLength(2)
  })

  it('「交卷」在任何一题都能点，且先弹确认再出成绩单', async () => {
    const { wrapper } = await mountDrill()

    // 第一题，一题都没答，交卷按钮照样可点
    const paper = wrapper.find('.actions__submit')
    expect(paper.text()).toContain('交卷')
    expect(paper.attributes('disabled')).toBeUndefined()

    await paper.trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 弹确认，且报出未答题数；此时还没到成绩单
    expect(wrapper.find('.confirm-box__title').text()).toContain('确认交卷')
    expect(wrapper.find('.confirm-box__desc').text()).toContain('未作答')
    expect(wrapper.find('.done').exists()).toBe(false)

    // 取消 → 留在原题（按文案取按钮：非危险弹窗里主位是「确认」，[0] 不是取消）
    await wrapper
      .findAll('.confirm-box__actions .btn')
      .filter((b) => b.text().includes('继续答题'))[0]
      .trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.confirm-box').exists()).toBe(false)
    expect(wrapper.find('.done').exists()).toBe(false)
    expect(wrapper.find('.qcard-p').exists()).toBe(true)

    // 再点交卷 → 确认 → 成绩单
    await wrapper.find('.actions__submit').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    await wrapper
      .findAll('.confirm-box__actions .btn')
      .filter((b) => b.text().includes('确认交卷'))[0]
      .trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.done').exists()).toBe(true)
  })

  it('中途交卷：未答的题按错计分，但不进错题本', async () => {
    const { wrapper } = await mountDrill()
    const study = useStudyStore()

    // 只答第 1 题（正确项 A），其余 4 题不答直接交卷
    await answerCorrect(wrapper)
    await submitPaper(wrapper)

    // 未答按错计入分母：5 题只对 1 题
    const cells = wrapper.findAll('.score__cell')
    expect(cells[0].text()).toContain('1/5')
    // 没答的题不该被塞进错题本（没答不等于答错）
    expect(study.wrongList).toHaveLength(0)
  })
})

describe('每日一刷 · 答题中不给看答案', () => {
  it('答题过程中没有「看答案」按钮', async () => {
    const { wrapper } = await mountDrill()
    expect(wrapper.find('.qcard-p__toggle').exists()).toBe(false)
  })

  it('答题中判定后不显示「回答正确/错误」', async () => {
    const { wrapper } = await mountDrill()
    await answerCorrect(wrapper)
    expect(wrapper.find('.result').exists()).toBe(false)
  })

  it('答题中不显示解析', async () => {
    const { wrapper } = await mountDrill()
    await answerCorrect(wrapper)
    expect(wrapper.find('.explain').exists()).toBe(false)
  })
})

describe('每日一刷 · 交卷后的成绩单', () => {
  /** 从头答完整轮，然后交卷 */
  async function finishAll(wrapper) {
    const total = 5
    for (let i = 0; i < total; i++) {
      await answerCorrect(wrapper)
      await goNext(wrapper)
    }
    await submitPaper(wrapper)
  }

  it('成绩单把卷面分做成主数字，答对题数与用时降为辅助', async () => {
    /**
     * 早先三栏等宽并排，主数字与「用时」同字号，扫一眼不知道该看哪个 ——
     * 而这两件事分量差得远。现在卷面分单独放大，剩下两栏在下方。
     *
     * 主数字是**分数**不是百分比：25 题 × 4 分，两者恒等，
     * 同时显示等于把同一个数写两遍，所以只留分数。
     */
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)

    const hero = wrapper.find('.hero-score')
    expect(hero.exists()).toBe(true)
    expect(hero.text()).toContain('卷面分')
    // 单位是「分」，不是「%」
    expect(hero.find('.hero-score__unit').text()).toBe('分')
    expect(hero.text()).not.toContain('%')

    const cells = wrapper.findAll('.score__cell')
    expect(cells).toHaveLength(2)
    const all = cells.map((c) => c.text()).join(' ')
    expect(all).toContain('答对题数')
    expect(all).toContain('用时')
    expect(wrapper.text()).toMatch(/\d{2}:\d{2}/)
  })

  it('全对时卷面 100 分、答对 5/5', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)
    // 卷面分在主数字里，答对题数在其中一栏
    expect(wrapper.find('.hero-score__num').text()).toContain('100')
    const cells = wrapper.findAll('.score__cell')
    expect(cells[0].text()).toContain('5/5')
  })

  it('给出「退出」与「再来一轮」两个出口', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)
    const btns = wrapper.findAll('.done__actions .btn').map((b) => b.text())
    expect(btns.some((t) => t.includes('再来一轮'))).toBe(true)
    expect(btns.some((t) => t.includes('退出'))).toBe(true)
  })

  it('列出全部题目，点任意一行可回看解析（已解锁看答案）', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)

    const rows = wrapper.findAll('.rl__row')
    expect(rows).toHaveLength(5)

    await rows[0].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 交卷后看答案按钮出现（答题中是没有的）
    expect(wrapper.find('.qcard-p__toggle').exists()).toBe(true)
    // 底部换成「返回结果」
    expect(wrapper.text()).toContain('返回结果')
  })

  it('回顾后能回到结果页', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)

    await wrapper.findAll('.rl__row')[0].trigger('click')
    await flushPromises()
    await wrapper.find('.actions__submit').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    // 回到结果页：主数字 + 两栏辅助仍在
    expect(wrapper.find('.hero-score').exists()).toBe(true)
    expect(wrapper.findAll('.score__cell')).toHaveLength(2)
  })

  /**
   * 2026-12 用户反馈：结果页写着「逐题回顾（点任意题查看解析）」，
   * 点进去却是**折叠**的，还要再点一次「看答案」。
   *
   * 承诺的动作和落地状态不一致 —— 点进来就是为了看解析。
   * 这也违反了 `commitResult()` 的约定（那里的注释写着「答完就展开答案区」）。
   */
  it('点进逐题回顾时答案默认展开，不需要再点一次', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)

    await wrapper.findAll('.rl__row')[0].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    // `.answer--open` 才是真正展开态；只存在 `.qcard-p__toggle` 不算
    const answer = wrapper.find('.answer')
    expect(answer.exists()).toBe(true)
    expect(answer.classes()).toContain('answer--open')
    // 按钮文案也应同步为「收起答案」
    expect(wrapper.find('.qcard-p__toggle').text()).toContain('收起答案')
  })

  /**
   * 只看第一题是不够的：回顾态下滑动/方向键切到第二题时，
   * 早先 `goTo()` 按 `studyMode` 重算 `expanded`，答案又收起来了。
   */
  it('回顾态下切换到另一题，答案依然保持展开', async () => {
    const { wrapper } = await mountDrill()
    await finishAll(wrapper)

    await wrapper.findAll('.rl__row')[0].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.answer').classes()).toContain('answer--open')

    // 滑到下一题（回顾态仍是只读）
    await wrapper.find('.qcard-p').trigger('touchstart', { touches: [{ clientX: 200, clientY: 300 }] })
    await wrapper.find('.qcard-p').trigger('touchend', { changedTouches: [{ clientX: 60, clientY: 300 }] })
    await new Promise((r) => setTimeout(r, 320))
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.answer').classes()).toContain('answer--open')
  })
})
