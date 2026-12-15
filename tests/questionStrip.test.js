import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import PracticeView from '@/views/PracticeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'

/**
 * 题号条（`.qstrip`）的行为约定。
 *
 * 用户原话：「只能左右滑动切上下题，没有一个列表能快速切换到其他题目；
 * 在图一处以红框位置做一个可左右滑动的题数列表，方便切题，
 * 也能显示题目是否已作答」。
 *
 * 三条硬约束，逐条落成断言：
 * 1. **能跳**：点第 N 格就落在第 N 题（不是「下一题」那种相对位移）；
 * 2. **能看进度**：已作答的格子带 `--done`，未作答的不带；
 * 3. **不泄题**：格子只有「答过 / 没答过」，没有对错 ——
 *    考试中途露出对错等于把答案写在标题栏上。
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

/** 组件源码：样式断言要跨 describe 用，读到顶层 */
const src = readFileSync(resolve(__dirname, '../src/views/PracticeView.vue'), 'utf8')

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/practice', component: PracticeView },
    ],
  })
}

let pinia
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

/** 每日一刷抽满 5 题（FIXTURE 只有 5 道，队列即全集），题号条上就是 5 格 */
async function mountDrill() {
  const router = makeRouter()
  await router.push({ path: '/practice', query: { review: 'dailyDrill' } })
  await router.isReady()
  const wrapper = mount(PracticeView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted = wrapper
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/**
 * 选中一项就算作答（考试卷不再需要「提交答案」）。
 *
 * 这本身就是题号条变色的前提：格子的「已作答」跟着**选择**走，
 * 而不是跟提交走 —— 否则跳过的题和答过的题在条子上没法区分。
 */
async function answerCurrent(wrapper) {
  await wrapper.findAll('.option')[0].trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
}

/** 交卷：点「交卷」→ 弹窗里「确认交卷」 */
async function submitPaper(wrapper) {
  await wrapper.find('.actions__submit').trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
  await wrapper.find('.confirm-box__actions .btn').trigger('click')
  await flushPromises()
  await wrapper.vm.$nextTick()
}

describe('题号条 · 切题', () => {
  it('每道题一格，格子数等于本轮题量', async () => {
    const { wrapper } = await mountDrill()
    const cells = wrapper.findAll('.qstrip__cell')
    expect(cells).toHaveLength(FIXTURE.length)
    // 格子上写的是 1..N（从 1 开始，不是数组下标）
    expect(cells.map((c) => c.text())).toEqual(['1', '2', '3', '4', '5'])
  })

  it('点第 4 格直接跳到第 4 题（不是相对前进）', async () => {
    const { wrapper } = await mountDrill()
    const before = wrapper.find('.qcard-p__q').text()

    await wrapper.findAll('.qstrip__cell')[3].trigger('click')
    // goTo 有 180ms 的切题动画，等它落地
    await new Promise((r) => setTimeout(r, 260))
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.ptop__count').text()).toContain('4 / 5')
    expect(wrapper.find('.qcard-p__q').text()).not.toBe(before)
  })

  it('当前题所在的格子高亮，且只有一个', async () => {
    const { wrapper } = await mountDrill()
    expect(wrapper.findAll('.qstrip__cell--on')).toHaveLength(1)
    // 开局在第 1 题
    expect(wrapper.findAll('.qstrip__cell')[0].classes()).toContain('qstrip__cell--on')

    await wrapper.findAll('.qstrip__cell')[2].trigger('click')
    await new Promise((r) => setTimeout(r, 260))
    await flushPromises()
    await wrapper.vm.$nextTick()

    const on = wrapper.findAll('.qstrip__cell--on')
    expect(on).toHaveLength(1)
    expect(on[0].text()).toBe('3')
  })
})

describe('题号条 · 作答进度', () => {
  it('答过的格子标记已作答，没答的不标', async () => {
    const { wrapper } = await mountDrill()

    // 开局一题都没答
    expect(wrapper.findAll('.qstrip__cell--done')).toHaveLength(0)

    await answerCurrent(wrapper)

    const done = wrapper.findAll('.qstrip__cell--done')
    expect(done).toHaveLength(1)
    // 标的是第 1 题这一格，不是随便一格
    expect(done[0].text()).toBe('1')
  })

  it('跳到另一题答完后，两格都是已作答', async () => {
    const { wrapper } = await mountDrill()
    await answerCurrent(wrapper)

    await wrapper.findAll('.qstrip__cell')[3].trigger('click')
    await new Promise((r) => setTimeout(r, 260))
    await flushPromises()
    await wrapper.vm.$nextTick()

    await answerCurrent(wrapper)

    const done = wrapper.findAll('.qstrip__cell--done').map((c) => c.text())
    expect(done).toEqual(['1', '4'])
    // 未选题（2、3、5）还是空的
    expect(wrapper.findAll('.qstrip__cell--done')).toHaveLength(2)
  })

  /**
   * 不泄题：答错的题与答对的题，在这条上**长得一样**。
   *
   * 考试中途（`canRevealAnswer === false`）若用绿/红区分，等于提前判卷；
   * 所以「已答」只用一种颜色，对错留给交卷后的成绩单。
   */
  it('答错与答对的格子外观一致（中途不泄对错）', async () => {
    const { wrapper } = await mountDrill()

    // 第 1 题答对
    await answerCurrent(wrapper)
    // 第 2 题答错（点 B）
    await wrapper.findAll('.qstrip__cell')[1].trigger('click')
    await new Promise((r) => setTimeout(r, 260))
    await flushPromises()
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.option')[1].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    const done = wrapper.findAll('.qstrip__cell--done')
    expect(done).toHaveLength(2)
    /**
     * 两格的 class 集合完全相同：只有「已作答」这一种标记。
     *
     * 去掉 `--on`（当前题高亮）再比 —— 第 2 题此刻正是当前题，
     * 它多一个位置标记与「对错」无关；剩下能区分两格的类才说明问题。
     */
    const shapeOf = (cell) =>
      cell
        .classes()
        .filter((c) => c !== 'qstrip__cell--on')
        .sort()
    expect(shapeOf(done[0])).toEqual(shapeOf(done[1]))

  })

  it('交卷后题号条消失（结果页没有它）', async () => {
    const { wrapper } = await mountDrill()

    // 一路答到最后一题；交卷是独立按钮，任何时候都能点
    for (let i = 0; i < FIXTURE.length; i++) {
      await answerCurrent(wrapper)
      const next = wrapper.find('.actions__paper-next')
      if (!next.exists() || next.attributes('disabled') !== undefined) break
      await next.trigger('click')
      await new Promise((r) => setTimeout(r, 260))
      await flushPromises()
      await wrapper.vm.$nextTick()
    }

    await submitPaper(wrapper)

    expect(wrapper.find('.done').exists()).toBe(true)
    expect(wrapper.find('.qstrip').exists()).toBe(false)
  })
})

describe('题号条 · 横滑与无障碍', () => {
  /**
   * 横滚区必须带 `js-scroll-x` 标记：`utils/gestures.js` 据此判定
   * 「手指在条子上左右拖 → 滚条子，不切题」。
   * 少了这个类，条子上的横滑会被当成切题手势，一划就翻页。
   */
  it('带横滚标记，手势层才会让出横向滑动', async () => {
    const { wrapper } = await mountDrill()
    expect(wrapper.find('.qstrip').classes()).toContain('js-scroll-x')
  })

  it('每格都有可读的题号说明（含是否已作答）', async () => {
    const { wrapper } = await mountDrill()
    const first = wrapper.findAll('.qstrip__cell')[0]
    expect(first.attributes('aria-label')).toContain('第 1 题')
    expect(first.attributes('aria-label')).toContain('未作答')
    // 当前题标 aria-current
    expect(first.attributes('aria-current')).toBe('true')

    await answerCurrent(wrapper)
    expect(wrapper.findAll('.qstrip__cell')[0].attributes('aria-label')).toContain('已作答')
  })
})

/**
 * 2026-12 用户反馈三连（附截图）：
 *
 * ①「已作答的题，颜色显示太淡了，加深一点点」
 * ②「底部这个感觉不符合点击使用习惯，再改一改」
 * ③「题号条会有只显示半个的情况，交卷按钮我觉得可以题号条最右边，
 *    这样两个问题都解决了」
 *
 * 这三条是一起改的，所以放在一起守：
 * - ① 已作答格不能再用大块按钮那支弱化色（`--c-primary-weak`），
 *      30px 的小方块上几乎看不出来，得有一支专用填充色；
 * - ③ 交卷进了题号条右端，且**在滚动容器之外**，否则会跟着格子滑走；
 * - ② 交卷离开底部之后，底部只剩翻页，那它必须是主角而不是角落里的灰按钮。
 */
describe('题号条 · 交卷钉在右端 + 已作答加深', () => {
  // 题号条与操作栏的样式是组件内 scoped，配色 token 在全局样式表里
  const css = readFileSync(resolve(__dirname, '../src/assets/styles.css'), 'utf8')
  /** 去注释后再取样式块，避免注释里的旧写法被当成规则 */
  const block = (text, selector) => {
    const bare = text.replace(/\/\*[\s\S]*?\*\//g, '')
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return bare.match(new RegExp(`${esc}\\s*\\{([^}]*)\\}`, 's'))?.[1] ?? ''
  }

  it('已作答格用专用填充色，不再借大块按钮的弱化色', () => {
    const rule = block(src, '.qstrip__cell--done')
    expect(rule, '缺少 .qstrip__cell--done 样式').toBeTruthy()
    expect(rule, '已作答底色太淡，用户反馈过').not.toContain('var(--c-primary-weak)')
    expect(rule).toContain('var(--c-primary-soft)')
    // 专用色必须两套主题都有，否则深色下会掉回透明
    expect(css).toContain('--c-primary-soft:')
    const all = [...css.matchAll(/--c-primary-soft:\s*([^;]+);/g)].map((m) => m[1].trim())
    expect(all.length, '--c-primary-soft 必须在浅色/深色各声明一次').toBe(2)
  })

  it('已作答填充确实比弱化色更深', () => {
    /**
     * 只断言「换了个名字」是不够的 —— 万一新 token 也调得很淡，
     * 等于没改。这里把两档的 alpha 抠出来比大小。
     */
    const alphaOf = (name) => {
      const all = [...css.matchAll(new RegExp(`${name}:\\s*rgba\\([^)]*?([\\d.]+)\\s*\\)`, 'g'))]
      return all.map((m) => Number(m[1]))
    }
    const soft = alphaOf('--c-primary-soft')
    const weak = alphaOf('--c-primary-weak')
    expect(soft).toHaveLength(2)
    expect(weak.length).toBeGreaterThanOrEqual(2)
    // 浅色：0.22 > 0.12；深色：0.28 > 0.18
    expect(soft[0]).toBeGreaterThan(weak[0])
    expect(soft[1]).toBeGreaterThan(weak[1])
  })

  it('交卷在题号条右端，且不在滚动容器内部', async () => {
    const { wrapper } = await mountDrill()

    const bar = wrapper.find('.qstrip-bar')
    expect(bar.exists(), '题号条需要有外层容器').toBe(true)

    const submit = bar.find('.qstrip__submit')
    expect(submit.exists(), '交卷应钉在题号条右端').toBe(true)
    expect(submit.text()).toBe('交卷')

    /**
     * 关键：它必须是滚动容器的**兄弟**而不是子节点。
     * 挂进去就会跟着 25 个格子一起滑走，钉不住。
     */
    expect(wrapper.find('.qstrip').find('.qstrip__submit').exists()).toBe(false)

    // 整页仍然只有一支 `.actions__submit`（交卷已从底部搬走，不能两边都有）
    expect(wrapper.findAll('.actions__submit')).toHaveLength(1)
    // 底部操作栏里再也没有交卷
    expect(wrapper.find('.actions').text()).not.toContain('交卷')
  })

  it('底部只剩「下一题」，且是铺满的主按钮而非角落灰按钮', () => {
    /**
     * 用户说「底部这个感觉不符合点击使用习惯」：早先是
     * 「96px 小灰下一题 + 大块交卷」，高频操作最难够、低频操作占大半屏。
     */
    const rule = block(src, '.actions__paper-next')
    expect(rule, '缺少 .actions__paper-next 样式').toBeTruthy()
    expect(rule, '翻页按钮要铺满整行').toContain('flex: 1')
    expect(rule, '不该再被限宽成角落小按钮').not.toContain('min-width: 96px')
    // 触控面积不能低于全局 .btn 的 44px
    expect(rule).toMatch(/min-height:\s*(4[4-9]|[5-9]\d)px/)

    // 不再是弱化的次要色（早先 color 是 --c-text-2，看起来像禁用）
    expect(rule).not.toContain('color: var(--c-text-2)')
  })

  it('两端切边有渐隐提示，不会读成「渲染坏了」', () => {
    // 左右各一条 + 两端同时的合并条
    expect(src).toMatch(/\.qstrip--fade-r\s*\{[^}]*mask-image/s)
    expect(src).toMatch(/\.qstrip--fade-l\s*\{[^}]*mask-image/s)
    expect(src).toMatch(/\.qstrip--fade-l\.qstrip--fade-r\s*\{[^}]*mask-image/s)
    // 挂类由滚动位置决定，滚到底要撤掉
    expect(src).toContain('updateStripFade')
  })
})

/**
 * 「滑动呢？滑不了啊」（2026-12 用户反馈，附截图）。
 *
 * 不是手势判定错了，是**鼠标根本拖不动**：
 * `overflow-x: auto` 的容器在桌面浏览器里用鼠标拖不滚 ——
 * 原生拖拽滚动只存在于触摸与触控板，鼠标只能靠滚动条或 `shift + 滚轮`，
 * 而这里为了不留一条灰边把滚动条藏了。手指按上去、拖出来，
 * `scrollLeft` 纹丝不动。
 *
 * 修法是把拖动滚动自己实现一遍（`attachDragScroll`），
 * 这几条守住「有没有绑上」「拖动会不会误跳题」。
 */
describe('题号条 · 鼠标拖得动', () => {
  it('挂了拖动滚动，且松手要吸附到整格', () => {
    // 绑定本身
    expect(src).toContain('attachDragScroll')
    expect(src).toContain("from '@/utils/gestures'")
    // 松手吸附：拖动过程中不能吸附（会跟手），只能等 pointerup
    expect(src).toMatch(/attachDragScroll\(\s*el\s*,\s*\{\s*onEnd:\s*snapStrip\s*\}\)/)
  })

  /**
   * 关键回归：题卡是 `v-else-if="current"`，首帧题库还没读完时
   * `.qstrip` 根本不存在，`stripRef` 是 `null`。
   * 只在 `onMounted` 里绑一次的话那一次绑定静默丢失，
   * 之后元素再出现也没人补绑 —— 表现正是「条子看得见，但鼠标拖不动」。
   */
  it('监听条子元素本身，元素出现后补绑（不能只在 onMounted 绑一次）', () => {
    expect(src).toMatch(/watch\(\s*stripRef\s*,/)
    // 解绑也要做，否则换一批题会叠出多个监听
    expect(src).toContain('detachStripDrag')
    expect(src).toMatch(/onBeforeUnmount\([\s\S]{0,600}detachStripDrag\(\)/)
  })

  it('条子给得出「这里能拖」的指针提示，拖动时不拉出选区', () => {
    const css = readFileSync(resolve(__dirname, '../src/views/PracticeView.vue'), 'utf8')
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = bare.match(/\.qstrip\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(rule, '缺少 .qstrip 样式').toBeTruthy()
    expect(rule).toContain('cursor: grab')
    expect(rule).toContain('user-select: none')
  })
})

/**
 * 「下一题点太快，整个页面如图直接卡黑屏了，只有刷新页面才显示出来」
 * （2026-12 用户反馈，附截图：顶栏还在、题卡区全空、底部按钮还在）。
 *
 * ## 根因：动画状态被孤儿化
 *
 * 切题动画是「挂上 `stage--left`（`opacity: 0`）→ 180ms 后换题并复位」，
 * 而那次「落地」就挂在一个定时器上。原先：
 *
 * 1. `goTo()` 开头 `if (animating) return` —— 动画期间直接丢弃新请求；
 * 2. `continueNext()` 开头无条件 `clearTimers()`；
 *
 * 于是连点的第二下会：先清掉上一次的落地定时器，再在 `goTo()` 里被
 * `animating` 挡回。结果**没有任何人再复位**：`slideDir` 永远非空
 * （题卡停在 `opacity: 0`＝黑屏），`animating` 永远 `true`（此后每次点击
 * 都提前返回）—— 页面完全死掉，只能刷新。
 *
 * ## 现在的约定
 *
 * - 切题途中再点：**先把在途那一次落地**，再接新的（不丢中间的题）；
 * - `clearTimers()` 必须连带把动画复位，不能只清表；
 * - 连点表现为一路往前翻，而不是吞掉点击或假死。
 */
describe('题号条 · 连点「下一题」不能卡黑屏', () => {
  /**
   * 抠出函数体并**去掉注释**。
   *
   * 必须去注释：这些函数的说明里就写着 `if (animating) return`、
   * 「不在这里 clearTimers()」之类的原话，直接把注释也算进去，
   * 断言就会被自己写的说明喂饱 —— 测的不是代码。
   */
  const bodyOf = (name) => {
    const m = new RegExp(`function ${name}\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n\\}`).exec(src)
    return (m?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  }

  it('动画状态有统一复位，clearTimers 不会把动画孤儿化', () => {
    // 复位函数存在且两个标记都在
    expect(src).toMatch(/function resetSlide\(\)\s*\{[\s\S]{0,160}animating\s*=\s*false/)
    expect(src).toMatch(/function resetSlide\(\)\s*\{[\s\S]{0,160}slideDir\.value\s*=\s*''/)
    /**
     * 关键：`clearTimers()` 内部必须复位。
     * 只清定时器不复位，就是上面那个死锁 —— 谁清谁得负责收尾。
     */
    const clearBody = bodyOf('clearTimers')
    expect(clearBody, '缺少 clearTimers 实现').toBeTruthy()
    expect(clearBody).toContain('timers.forEach')
    expect(clearBody).toContain('resetSlide()')
  })

  it('切题中再点会先落地在途那一次，而不是丢弃', () => {
    /**
     * `goTo()` 不能再有「动画中就 return」那道闸门 ——
     * 那正是死锁的一半：请求被丢弃，落地定时器又被别人清掉。
     */
    const goToBody = bodyOf('goTo')
    expect(goToBody, '缺少 goTo 实现').toBeTruthy()
    expect(goToBody).not.toMatch(/if\s*\(animating\)\s*return/)
    // 有在途切题就先补落地
    expect(goToBody).toMatch(/slidePending\s*>=\s*0[\s\S]{0,80}commitSlide\(/)
    // 落地后复位，再起新动画
    expect(goToBody).toContain('resetSlide()')
  })

  it('「下一题」从在途落点算起，连点不会只走一题', () => {
    /**
     * 第一下之后 `cursor` 要等 180ms 才变。若每一步都用 `cursor + 1`，
     * 第二下算出的目标和第一下相同 —— 表现为「狂点半天只前进一题」。
     * 起点必须优先取在途落点。
     */
    expect(src).toMatch(
      /function nextIndexFrom\(\)\s*\{[\s\S]{0,200}slidePending\s*>=\s*0\s*\?\s*slidePending\s*:\s*cursor\.value/
    )
    expect(src).toMatch(/goTo\(nextIndexFrom\(\)\)/)
    // 键盘 / 滑动切题同样从在途落点算
    expect(src).toMatch(/function stepFrom\(delta\)/)
    expect(src).toMatch(/const base = slidePending >= 0 \? slidePending : cursor\.value/)
  })

  it('「下一题」不再擅自清掉在途的切题定时器', () => {
    const body = bodyOf('continueNext')
    expect(body, '缺少 continueNext 实现').toBeTruthy()
    /**
     * 这支函数**第一句**曾经就是 `clearTimers()`，正是死锁的另一半：
     * 它把正在等落地的切题定时器清掉，却不负责复位动画状态。
     * 收尾现在交给 `goTo()`；只有真要把本轮结束掉时才清
     * （那一句在 `if (cursor 到末题)` 分支里，是受控的）。
     */
    const first = body.trim().split('\n')[0].trim()
    expect(first).not.toBe('clearTimers()')
  })

  it('卸载时也复位，定时器不会被带到下一个页面', () => {
    expect(src).toMatch(/onBeforeUnmount\([\s\S]{0,800}clearTimers\(\)/)
  })
})


