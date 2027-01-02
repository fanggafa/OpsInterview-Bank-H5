import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import BankView from '@/views/BankView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { CATEGORIES, DIFFICULTIES } from '@/utils/constants'
import { CATEGORY_GROUPS, groupOf } from '@/utils/categoryGroups'

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/** BankView 源码（多处断言要看真实 CSS，不看渲染结果） */
const BANK = read('src/views/BankView.vue')

/**
 * 分类浏览的演进史（每一版都是因为上一版的实测问题被推翻）：
 *
 * | 版本 | 结构 | 被推翻的原因 |
 * |---|---|---|
 * | v1 | 横向滚动 + 隐藏滚动条 | 窄屏只露 3 个，剩下 8 个既看不到也点不到 |
 * | v2 | 2 列 chip 网格 + 折叠 8 行 | 33 个分类占 17 行，「Oracle 在哪」要逐个扫 |
 * | v3 | 折叠 7 个 + 展开全部 | 展开仍占 6~7 行；折叠态 chip 宽度不一，右端留空 22~99px 浮动 |
 * | v4 | 2 列等宽网格 + 折叠 + 自定义滚动条 | 33 个已占 17 行；分类继续涨会再次锁死筛选区 |
 * | v5 | 左栏 9 域竖排 + 右栏二级分类 | 左栏 297px 固定高，右栏常只有一两行，**空出两百多像素的大白块**；整页只剩筛选，首屏看不到题 |
 * | v6 | 可收起摘要行 + 3×3 知识域网格 | 分类与筛选是**两块**独立卡片（两个标题行、两套边框），收起白占 74px；且分类用灰底方格，与首页白卡不是一套视觉 |
 * | v7 | 一张卡片：一行摘要 + 展开体（9 格网格 + 四组 chip） | 摘要行与搜索框仍是**上下两个盒子**，各带边框圆角，收起白占 46px；题数在搜索框和摘要行各写一遍 |
 * | v8 | 搜索框与筛选摘要合成同一行：放大镜 + 输入框 + 已选条件胶囊 + 题数 + 开合箭头 | 条件最多显示 **2 个胶囊**，其余折成 `+N` —— 收起态只看得见 2 项，第 3 项起要点开面板才知道 |
 * | **v9** | **同一行，但已选条件拼成一条路径 `分类.维度.题型.难度.频率`** | 当前版本 |
 *
 * v9 的关键：v8 的 +`N` 把信息藏起来了，而收起态正是用户绝大多数时候看的状态。
 * 改成一条点分路径后，所有条件在一行内全部摊开，宽度也够
 * （最坏 197px，360px 屏的可用区是 208px）。
 * 每段仍可单独点击撤销。展开体不变：9 个知识域 3×3 网格 + 四组 chip 流。
 */

/** 覆盖全部 33 个分类的夹具（每类 1 题） */
const ALL_CATEGORIES_FIXTURE = CATEGORIES.map((cat, i) => ({
  id: i + 1,
  type: 'short',
  category: cat,
  difficulty: '中等',
  question: `题目 ${i + 1}（${cat}）`,
  answer: `答案 ${i + 1}`,
  tags: ['标签'],
  frequency: '中频',
}))

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/bank', component: BankView },
      { path: '/question/:id', component: BankView },
    ],
  })
}

let pinia

/**
 * 本次用例挂载过的组件。
 *
 * 不移除的话，组件里的 `router.replace`（点 chip 时会调）会在测试
 * 环境销毁之后才 resolve，vue-router 的 finalizeNavigation 随即访问
 * 已不存在的 `history`，抛出一个跨文件的 unhandled rejection ——
 * 全量跑时偶尔冒出来，报在 bank-tabs 名下却说不出哪条用例。
 */
let mountedWrappers = []

afterEach(() => {
  mountedWrappers.forEach((w) => {
    try {
      w.unmount()
    } catch (e) {
      /* 已卸载 */
    }
  })
  mountedWrappers = []
})

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = ALL_CATEGORIES_FIXTURE
  bank.loading = false
  bank.error = ''
  useStudyStore()
})

async function mountBank(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/bank', query })
  await router.isReady()
  const wrapper = mount(BankView, { global: { plugins: [pinia, router] }, attachTo: document.body })
  mountedWrappers.push(wrapper)
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/** 展开过滤面板（标题行点一下） */
async function openPanel(wrapper) {
  if (!wrapper.find('.fbar__body').isVisible()) {
    await wrapper.find('.fbar__head').trigger('click')
    await wrapper.vm.$nextTick()
  }
}

/** 网格里名字匹配的那个知识域格子 */
function groupCell(wrapper, name) {
  return wrapper
    .findAll('.fbar__cell')
    .find((b) => b.find('.fbar__cell-name').exists() && b.find('.fbar__cell-name').text() === name)
}

/** 二级分类里标签等于 label 的胶囊（排除「全部」） */
function catChip(wrapper, label) {
  return wrapper
    .findAll('.fbar__group--sub .chip')
    .find((c) => c.find('.chip__label').exists() && c.find('.chip__label').text() === label)
}

describe('分类 + 四项筛选 · 合成一行（v8）', () => {
  it('默认收起：只渲染一行摘要，展开体不可见', async () => {
    const { wrapper } = await mountBank()
    expect(wrapper.find('.fbar__head').exists()).toBe(true)
    // v-show → 展开体默认 display:none
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)
    expect(wrapper.find('.fbar__grid').isVisible()).toBe(false)
  })

  it('收起态：没有已选条件，题数只说一次', async () => {
    const { wrapper } = await mountBank()
    const head = wrapper.find('.fbar__head')
    // 没筛任何条件 → 不该冒出条件路径（「全部分类」这种零值提示是噪声）
    expect(head.findAll('.search__path')).toHaveLength(0)
    expect(head.findAll('.search__path-seg')).toHaveLength(0)
    expect(head.find('.search__count').text()).toBe(`共 ${ALL_CATEGORIES_FIXTURE.length} 题`)
    // 整页只有一处题数
    expect(wrapper.findAll('.search__count')).toHaveLength(1)
    // 没有筛选 → 不显示「已选」态
    expect(head.classes()).not.toContain('fbar__head--on')
  })

  it('搜索框与筛选摘要在**同一行**里（不再是上下两个盒子）', async () => {
    const { wrapper } = await mountBank()
    const head = wrapper.find('.fbar__head')
    // 放大镜、输入框、题数、开合箭头都住在这一个行里
    expect(head.find('.search__icon').exists()).toBe(true)
    expect(head.find('.search__input').exists()).toBe(true)
    expect(head.find('.search__count').exists()).toBe(true)
    expect(head.find('.search__toggle').exists()).toBe(true)
    // 旧的独立搜索卡已经不存在
    expect(wrapper.find('.search').exists()).toBe(false)
  })

  it('点搜索框就展开分类组，且只展开不切换', async () => {
    /**
     * 用户的诉求原话：「点击搜索框就应该弹开分类组，光标默认落在搜索里面，
     * 可以打字进行搜索，也可以点击分类组进行筛选」。
     *
     * 三条都要满足，缺一条这个入口就是残的：
     * 1. 点一下 → 分类组出现
     * 2. 光标在输入框里 → 能直接打字
     * 3. 展开着也能点分类组 → 筛选照常生效
     */
    const { wrapper } = await mountBank()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)

    const input = wrapper.find('.search__input')
    await input.trigger('click')
    await wrapper.vm.$nextTick()

    // 1. 分类组出来了
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
    expect(wrapper.findAll('.fbar__cell')).toHaveLength(9)
    expect(wrapper.find('.search__icon').exists()).toBe(true)
  })

  it('没筛选时点搜索框只展开，连点多次也不收起', async () => {
    /**
     * 没筛选 = 面板是用来**挑条件**的。此时点搜索框不能收起 ——
     * 刚打开就关掉，等于点了没反应。
     */
    const { wrapper } = await mountBank()
    const input = wrapper.find('.search__input')

    for (let i = 0; i < 3; i++) {
      await input.trigger('pointerdown')
      await input.trigger('click')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
    }
  })

  it('已筛选时点搜索框收起，让位给题目', async () => {
    /**
     * 筛选好了 = 用户接下来要看**筛出来的题**，而展开的面板正占着
     * 273px 把题目挤出屏幕。点搜索框就是「我看完了」。
     */
    const { wrapper } = await mountBank({ category: 'MySQL' })
    await openPanel(wrapper)
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)

    const input = wrapper.find('.search__input')
    await input.trigger('pointerdown')
    await input.trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)
  })

  it('已筛选且已收起时，再点搜索框还能展开（不能变成点不动的死区）', async () => {
    /**
     * 这条是上面那条的补丁。判据若只看 hasFilter，收起之后
     * 再点还会走「收起」分支 —— 面板纹丝不动，搜索框从此
     * 连关键词都输不进去。判据必须同时看「按下时开没开」。
     */
    const { wrapper } = await mountBank({ category: 'MySQL' })
    await openPanel(wrapper)

    const input = wrapper.find('.search__input')
    // 收起
    await input.trigger('pointerdown')
    await input.trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)

    // 再点：必须能展开回来
    await input.trigger('pointerdown')
    await input.trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
  })

  it('面板内部的留白也算空白：点 chip 右侧空处同样收起', async () => {
    /**
     * 曾经这里写的是「点落在面板内就跳过」，结果 chip 撑不满整行、
     * 右侧留白很宽，用户戳上去以为该有反应，实际毫无动静 —— 一块
     * 「看着像空白却点不动」的区域。
     *
     * 判据因此从「在不在面板里」改成「点的是不是控件」。
     */
    const { wrapper } = await mountBank({ category: 'MySQL' })
    await openPanel(wrapper)

    // 行的留白容器（chip 右侧那一片），不是 button
    const wrap = wrapper.find('.fbar__group .fbar__wrap')
    expect(wrap.exists()).toBe(true)
    wrap.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)
  })

  it('面板里的 chip 是控件：点它只筛选，不收起', async () => {
    // 留白收起、控件不收起 —— 这两条必须同时成立，
    // 否则不是「点不动」就是「一筛就关」
    const { wrapper } = await mountBank({ category: 'MySQL' })
    await openPanel(wrapper)

    const chip = wrapper.find('.fbar__group .chip')
    expect(chip.exists()).toBe(true)
    chip.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
  })

  it('点面板外空白处：已筛选收起，没筛选不动', async () => {
    // 没筛选：展开着在挑条件，顺手点下别处不该把面板收掉
    const a = await mountBank()
    await openPanel(a.wrapper)
    expect(a.wrapper.find('.fbar__body').isVisible()).toBe(true)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await a.wrapper.vm.$nextTick()
    expect(a.wrapper.find('.fbar__body').isVisible()).toBe(true)

    // 已筛选：收起，把高度还给题目
    const b = await mountBank({ category: 'MySQL' })
    await openPanel(b.wrapper)
    expect(b.wrapper.find('.fbar__body').isVisible()).toBe(true)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await b.wrapper.vm.$nextTick()
    expect(b.wrapper.find('.fbar__body').isVisible()).toBe(false)
  })

  it('展开态下点分类组仍然照常筛选（搜索与筛选可同屏操作）', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.search__input').trigger('click')
    await wrapper.vm.$nextTick()

    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()

    // 面板没被任何一步关掉，且已进第二级
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(true)
    expect(wrapper.find('.search__path').text()).toBe('基础与网络')
  })

  it('输入框拿到焦点也展开（键盘 Tab 进来同样看得见分类）', async () => {
    const { wrapper } = await mountBank()
    const input = wrapper.find('.search__input')
    await input.trigger('focus')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
  })

  it('点放大镜展开并聚焦输入框', async () => {
    const { wrapper } = await mountBank()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)

    await wrapper.find('.search__icon').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
    // focusSearch 用 requestAnimationFrame 延后聚焦，等一帧
    await new Promise((r) => requestAnimationFrame(r))
    expect(document.activeElement).toBe(wrapper.find('.search__input').element)
  })

  it('收起态下直接打字也能搜（不点开面板照样能搜）', async () => {
    /**
     * 「点搜索框展开」不能反过来变成「不展开就搜不了」。
     * 收起态输入框缩成 26px 窄条（search__input--yield），
     * 但仍是可点、可输入的完整控件。
     */
    const { wrapper } = await mountBank({ category: 'MySQL' })
    const input = wrapper.find('.search__input')
    expect(input.classes()).toContain('search__input--yield')

    await input.setValue('慢查询')
    await new Promise((r) => setTimeout(r, 350))

    // 关键词生效：路径让位给输入框
    expect(wrapper.find('.search__path').exists()).toBe(false)
    expect(wrapper.find('.search__input').classes()).not.toContain('search__input--yield')
  })

  it('点标题行展开：9 个知识域按分组表声明顺序铺成网格', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)

    expect(wrapper.find('.fbar__head').classes()).toContain('fbar__head--open')
    const names = wrapper.findAll('.fbar__cell').map((b) => b.find('.fbar__cell-name').text())
    // 夹具覆盖 CATEGORIES 全部 33 个分类 → 9 组都应出现
    expect(names).toEqual(CATEGORY_GROUPS.map((g) => g.name))

    // 每个分类都必须能在某个组里找到，不能有分类凭空消失
    CATEGORIES.forEach((cat) => {
      expect(groupOf(cat), cat).toBeTruthy()
    })
  })

  it('分类网格是 3 列（9 个域铺满 3 行，不占 5 行把题目挤出屏幕）', async () => {
    const src = read('src/views/BankView.vue')
    const block = src.match(/\.fbar__grid\s*\{([^}]*)\}/)
    expect(block).toBeTruthy()
    expect(block[1]).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('未选组时不渲染二级分类行（不留空占位、不出虚线）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(false)
  })

  it('点某个域，下方弹出它的二级分类（全部 + 各分类）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const group = CATEGORY_GROUPS.find((g) => g.name === '数据库与存储')
    await groupCell(wrapper, group.name).trigger('click')
    await wrapper.vm.$nextTick()

    const chips = wrapper.findAll('.fbar__group--sub .chip')
    // 首行「全部 + ←」，第二行起才是该组 6 个分类
    expect(chips).toHaveLength(group.categories.length + 2)
    /**
     * 顺序（2026-12-18 改，用户要求）：首行 = 全部 ｜ ←，选项从第二行起。
     *
     * 上一版「←」在整行最后（分类选项之后）；这一版它提到首行最右，
     * 与「全部」同排、和分类选项隔开一行 —— 既解决了用户嫌它「太小」
     * 的问题（现在和选项等宽），也不会像最早那样被误读成第一个筛选项。
     */
    expect(chips[0].text()).toContain('全部')
    expect(chips[1].classes()).toContain('chip--back')
    // 首行的两颗在 .fbar__subhead 里，分类选项在 .fbar__wrap 里
    const headChips = wrapper.findAll('.fbar__group--sub .fbar__subhead .chip')
    expect(headChips).toHaveLength(2)
    const wrapChips = wrapper.findAll('.fbar__group--sub .fbar__wrap .chip')
    expect(wrapChips).toHaveLength(group.categories.length)
    // 夹具每类 1 题 → 组内按题量排序后退化为声明顺序
    const labels = wrapChips.map((c) => c.find('.chip__label').text())
    expect(labels).toEqual(group.categories)
  })

  it('二级分类行不挂标签，首行第一格是「全部分类」，选项在第二行', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '数据库与存储').trigger('click')
    await wrapper.vm.$nextTick()
    /**
     * 2026-12-18 改：这一行仍然**没有**左侧标签。
     *
     * 中途试过把「分类」标签加回来，但用户最后定的是不挂标签 ——
     * 首行第一格直接写「全部分类」，四个字自己说明了这一层在选什么，
     * 比占掉 42+8=50px 的标签列更省地方。
     *
     * 首行两颗（「全部分类」+「←」）都做成和选项等宽的一整格，
     * 由 `.fbar__subhead` 那一层网格承载，与选项区共用轨道。
     */
    expect(wrapper.find('.fbar__group--sub .fbar__label').exists()).toBe(false)
    // 首行第一格是「全部分类 + 题量」，结构和分类选项完全一致
    const headChips = wrapper.findAll('.fbar__group--sub .fbar__subhead .chip')
    expect(headChips).toHaveLength(2)
    expect(headChips[0].find('.chip__label').text()).toBe('全部分类')
    expect(Number(headChips[0].find('.chip__count').text())).toBeGreaterThan(0)
    expect(headChips[1].classes()).toContain('chip--back')
  })

  it('「←」= 重置：退回网格并清空全部四组筛选', async () => {
    /**
     * 用户的判断：「这个箭头不仅是返回分类组，也同等于重置」。
     *
     * 原本它只清组和分类。但深链带 ?type= 或 ?difficulty= 进来时
     * showFacets 为真、activeGroup 为空 —— 只清组根本退不回去，
     * 网格不回来，按下去像是坏的（实测：点了完全没反应）。
     */
    const { wrapper, router } = await mountBank({ difficulty: '简单', type: 'single' })
    await openPanel(wrapper)

    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(true)
    // 进第二级后 showFacets 仍为真（题型/难度还在）
    expect(wrapper.findAll('nav[aria-label="难度筛选"] .chip').length).toBeGreaterThan(1)

    await wrapper.find('.chip--back').trigger('click')
    await new Promise((r) => setTimeout(r, 20))

    // 网格回来、分类行消失
    expect(wrapper.find('.fbar__grid').exists()).toBe(true)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(false)
    // 四组筛选 + 分类 + 关键词全部清空
    expect(router.currentRoute.value.query).toEqual({})
    expect(wrapper.find('.search__path').exists()).toBe(false)
  })

  it('「←」连分类和关键词一起清（不能留下组已退出但列表仍按分类过滤）', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL' })
    await openPanel(wrapper)

    // 第二级、且列表只按 MySQL 过滤
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(true)
    expect(wrapper.find('.search__path').text()).toBe('MySQL')

    await wrapper.find('.chip--back').trigger('click')
    await new Promise((r) => setTimeout(r, 20))

    // 组退出、分类清空、关键词也清空 —— 与「重置」完全同义
    expect(wrapper.find('.search__path').exists()).toBe(false)
    expect(wrapper.find('.search__input').element.value).toBe('')
  })

  it('深链带题型/难度但没选组时，直接显示 9 域网格（不出「全部 0」）', async () => {
    /**
     * 截图里那个 bug：路径是「单选.简单」，分类行却站着「全部 0」。
     *
     * 根因是网格的分界写成 v-if="!showFacets" —— 深链让 showFacets 为真，
     * 可 activeGroup 是空的，于是渲染出一条没有组的分类行，里面只有「←」
     * 和 groupTotal(undefined) = 0。那颗 0 既不是当前题量、也没有任何
     * 分类可点，是纯噪声。分界应当只看有没有选中组。
     */
    const { wrapper } = await mountBank({ type: 'single', difficulty: '简单' })
    await openPanel(wrapper)

    expect(wrapper.find('.fbar__grid').exists()).toBe(true)
    expect(wrapper.findAll('.fbar__cell')).toHaveLength(9)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(false)
    // 那颗噪声 chip 靠 `.chip__label` 成形，而 `.chip__label` 现在只存在于
    // 二级分类行（其余四行的「全部」是裸文本）—— 一个都不该有
    expect(wrapper.findAll('.chip__label')).toHaveLength(0)
    // 但四组仍要看得见，否则用户挂着筛选却找不到能取消的地方
    expect(wrapper.findAll('nav[aria-label="难度筛选"] .chip').length).toBeGreaterThan(1)
  })

  it('选中组后网格让位给分类行，因此页面上不会有「高亮的域」同时出现', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    // 第一级：没有高亮（还没选）
    expect(wrapper.findAll('.fbar__cell--on')).toHaveLength(0)

    await groupCell(wrapper, '数据库与存储').trigger('click')
    await wrapper.vm.$nextTick()
    // 第二级：网格整体消失，高亮态自然也就不存在了
    expect(wrapper.find('.fbar__grid').exists()).toBe(false)
    expect(wrapper.findAll('.fbar__cell--on')).toHaveLength(0)
    // 当前在哪一组由分类行的**内容**说明 —— 首行不挂标签（2026-12-18），
    // 组名靠下面那些分类名体现，首行第一格固定是「全部分类」
    expect(wrapper.find('.fbar__group--sub .fbar__label').exists()).toBe(false)
    expect(wrapper.find('.fbar__group--sub .fbar__subhead .chip__label').text()).toBe('全部分类')
    expect(wrapper.find('.fbar__group--sub .fbar__wrap .chip__label').text()).toBe('MySQL')
  })

  it('点具体分类写入 URL 并过滤列表', async () => {
    const { wrapper, router } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()

    const tab = catChip(wrapper, 'Linux 基础')
    expect(tab).toBeTruthy()
    await tab.trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    expect(router.currentRoute.value.query.category).toBe('Linux 基础')
    // 夹具里 Linux 基础 只有 1 题
    expect(wrapper.findAll('.qcard')).toHaveLength(1)
  })

  it('选完分类**不**收起面板，四组精调仍可继续点', async () => {
    /**
     * 上一版是「选完分类自动收起」—— 那时分类与四组平铺在同一层，
     * 选分类就等于挑完了。改成两级后选分类是第二级的**第一个动作**，
     * 后面紧跟着维度/题型/难度/频率；一选就收起等于把接着要用的四组
     * 挡在门外，用户得再点一次箭头、回到原地。
     */
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()

    await catChip(wrapper, 'Linux 基础').trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    // 面板必须还开着
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
    expect(wrapper.find('.fbar__head').classes()).toContain('fbar__head--open')
    // 四组精调仍可操作
    expect(wrapper.findAll('nav[aria-label="维度筛选"] .chip').length).toBeGreaterThan(1)
    // 路径同时更新到该分类
    expect(wrapper.find('.search__path').text()).toBe('Linux 基础')
    expect(wrapper.find('.fbar__head').classes()).toContain('fbar__head--on')
  })

  it('选完分类后连续点维度/难度，面板始终展开且路径逐段累加', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()
    await catChip(wrapper, 'Linux 基础').trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    const dim = wrapper
      .findAll('nav[aria-label="维度筛选"] .chip')
      .find((c) => c.text().includes('原理'))
    await dim.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)

    const diff = wrapper
      .findAll('nav[aria-label="难度筛选"] .chip')
      .find((c) => c.text().includes('简单'))
    await diff.trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    // 三段累加，且面板没被任何一步收起
    expect(wrapper.find('.search__path').text()).toBe('Linux 基础.原理.简单')
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)
  })

  it('只有用户自己点开关才收起（面板不再被筛选动作收起）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()
    await catChip(wrapper, 'Linux 基础').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(wrapper.find('.fbar__body').isVisible()).toBe(true)

    // 点开关 → 收起；路径仍在，用户知道当前范围
    await wrapper.find('.search__toggle').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__body').isVisible()).toBe(false)
    expect(wrapper.find('.search__path').text()).toBe('Linux 基础')
  })

  it('URL 带分类时自动定位到该分类所属的组（刷新不丢位置）', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL' })
    // 收起态路径就显示分类名
    expect(wrapper.find('.search__path').text()).toBe('MySQL')
    expect(wrapper.find('.fbar__head').classes()).toContain('fbar__head--on')
    // 展开后**直接落在第二级**：网格已让位，分类行在
    await openPanel(wrapper)
    expect(wrapper.find('.fbar__grid').exists()).toBe(false)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(true)
    // 「←」能退回第一级，说明组定位是活的
    await wrapper.find('.chip--back').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.fbar__grid').exists()).toBe(true)
  })

  it('只选组不选具体分类时，列表按整组过滤（全部）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const group = CATEGORY_GROUPS.find((g) => g.name === '基础与网络')
    await groupCell(wrapper, group.name).trigger('click')
    await wrapper.vm.$nextTick()

    // 夹具每类 1 题
    expect(wrapper.findAll('.qcard')).toHaveLength(group.categories.length)
    // 路径显示组名（提醒用户当前在组级过滤里；此时它是唯一能表达范围的一段）
    expect(wrapper.find('.search__path').text()).toBe(group.name)
  })

  it('只选组时头部题量跟着变，不显示全库题量', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const group = CATEGORY_GROUPS.find((g) => g.name === '基础与网络')
    await groupCell(wrapper, group.name).trigger('click')
    await wrapper.vm.$nextTick()

    // 否则头部写 33 题、列表只有 5 题，用户会以为筛选没生效
    expect(wrapper.find('.search__count').text()).toBe(`${group.categories.length} 题`)
    expect(wrapper.find('.fbar__head').classes()).toContain('fbar__head--on')
  })

  it('组级过滤与其它四组筛选可叠加', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()

    // 面板里除了分类，四组筛选依然在，且可直接叠加
    const labels = wrapper.findAll('.fbar__label').map((n) => n.text())
    // 二级分类行**不挂标签**（2026-12-18 定稿）：首行第一格直接写
    // 「全部分类」，文字自己说明了这一层在选什么，不必再占 42+8=50px
    // 的标签列。所以只有四组精调有自己的标签。
    expect(labels).toEqual(['维度', '题型', '难度', '频率'])
  })

  it('每个分类胶囊都有 chip__label + chip__count + title 兜底', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '数据库与存储').trigger('click')
    await wrapper.vm.$nextTick()

    /**
     * 只查选项区里的分类 chip。
     *
     * 首行那两颗不算：`←` 是导航键不是筛选项；首行的「全部」按用户要求
     * 做成了和「维度」那行「全部」一样的纯文字（2026-12-18 改，
     * 不再是 `.chip__label` + `.chip__count` 的两端对齐结构）。
     */
    const chips = wrapper.findAll('.fbar__group--sub .fbar__wrap .chip')
    expect(chips.length).toBeGreaterThan(0)
    chips.forEach((chip) => {
      expect(chip.find('.chip__label').exists()).toBe(true)
      expect(chip.find('.chip__count').exists()).toBe(true)
      // 分类名可能被省略（等宽 136px 装不下最长的那几个），必须有 title 给全名
      expect(chip.attributes('title')).toBeTruthy()
    })
  })

  it('每个域格子显示该组题量', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)

    const group = CATEGORY_GROUPS.find((g) => g.name === '数据库与存储')
    const cell = groupCell(wrapper, group.name)
    const shown = Number(cell.find('.fbar__cell-count').text())
    expect(shown).toBe(group.categories.length) // 夹具每类 1 题

    await cell.trigger('click')
    await wrapper.vm.$nextTick()
    /**
     * 网格已让位，题量的连续性由首行的「全部分类」承接 —— 两处必须
     * 一致，否则用户点了「数据库与存储 704」却看到「全部分类 236」。
     *
     * 2026-12-18：用户要求「全部分类可以也一样，左边文字右边数字」，
     * 所以它现在和分类选项结构相同（`.chip__label` + `.chip__count`），
     * 可以**直接**拿它和域格子上的数对比，不必再绕道求和。
     */
    const allChip = wrapper
      .findAll('.fbar__group--sub .fbar__subhead .chip')
      .find((c) => c.find('.chip__label').text() === '全部分类')
    expect(allChip, '找不到「全部分类」').toBeTruthy()
    expect(Number(allChip.find('.chip__count').text())).toBe(shown)
    // 各分类题量之和也必须等于同一个数（同一件事的另一种算法）
    const catSum = wrapper
      .findAll('.fbar__group--sub .fbar__wrap .chip__count')
      .reduce((sum, n) => sum + Number(n.text()), 0)
    expect(catSum).toBe(shown)
  })

  it('一级只有 9 域网格，四组精调都还没出现', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)

    expect(wrapper.findAll('.fbar__label')).toHaveLength(0)
    expect(wrapper.findAll('.fbar__cell')).toHaveLength(9)
    for (const name of ['维度筛选', '题型筛选', '难度筛选', '频率筛选']) {
      expect(wrapper.find(`nav[aria-label="${name}"]`).exists(), name + ' 不该在一级出现').toBe(false)
    }
  })

  it('二级：分类行在最上，其下依次是 维度 → 题型 → 难度 → 频率', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '数据库与存储').trigger('click')
    await wrapper.vm.$nextTick()

    const labels = wrapper.findAll('.fbar__label').map((n) => n.text())
    // 首行不挂标签（2026-12-18），只有四组精调有
    expect(labels).toEqual(['维度', '题型', '难度', '频率'])
    // 网格已让位，分类行是展开体的第一段
    expect(wrapper.find('.fbar__grid').exists()).toBe(false)
    const body = wrapper.find('.fbar__body')
    expect(body.findAll('.fbar__group')[0].find('.fbar__group--sub').exists() ||
      body.findAll('.fbar__group')[0].classes().includes('fbar__group--sub')).toBe(true)
  })

  it('不再有第二块折叠卡片（分类与筛选是同一张卡）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    // 上一版是 .cat-browser + .bank-filters 两块，各自有标题行与边框
    expect(wrapper.findAll('.fbar__head')).toHaveLength(1)
    expect(wrapper.find('.fbar__body').exists()).toBe(true)
  })

  it('旧的左右分栏结构彻底不存在（v5 的空白问题不再可能）', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    for (const cls of ['cat-rail', 'cat-pane', 'cat-browser', 'bank-filters']) {
      expect(wrapper.find(`.${cls}`).exists()).toBe(false)
    }
  })

  it('展开体与 chip 流都不设 max-height 限高（高度由内容决定）', () => {
    /**
     * v3 靠 `max-height: 300px` + 内部滚动来「保证不推走题目列表」，
     * 但那正是空白的来源。3×3 网格天然只有 3 行，不需要限高；
     * 加限高反而会在字体变大时造出一个没人会滚的滚动区。
     */
    const css = read('src/views/BankView.vue')
    for (const cls of ['fbar', 'fbar__body', 'fbar__grid', 'fbar__wrap', 'fbar__group']) {
      const m = css.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`))
      expect(m, `找不到 .${cls}`).toBeTruthy()
      expect(m[1], `.${cls} 不该有 max-height`).not.toContain('max-height')
    }
  })

  it('五组 chip 左边缘严格对齐（标签统一宽度，不随字数变）', () => {
    const src = read('src/views/BankView.vue')
    const block = src.match(/\.fbar__label\s*\{([^}]*)\}/)
    expect(block, '找不到 .fbar__label').toBeTruthy()
    // 固定 42px 且不许被内容撑开 —— 否则「维度」「题型」各行 chip 左边界会错开
    expect(block[1]).toMatch(/flex:\s*0 0 42px/)
  })
})

/**
 * 难度筛选在**第二级**（先选域、再精调）—— 见 BankView 展开体的两级说明。
 * 从链接直接带 `?difficulty=` 进来时，showFacets 会直接放行到第二级。
 */
describe('难度筛选', () => {
  it('渲染「全部」+ 三个难度', async () => {
    const { wrapper } = await mountBank({ difficulty: '中等' })
    await openPanel(wrapper)
    const chips = wrapper.findAll('nav[aria-label="难度筛选"] .chip')
    expect(chips).toHaveLength(DIFFICULTIES.length + 1)
  })

  it('点击难度写入 URL', async () => {
    const { wrapper, router } = await mountBank()
    await openPanel(wrapper)
    // 先选一个域，进第二级
    await groupCell(wrapper, '基础与网络').trigger('click')
    await wrapper.vm.$nextTick()
    const chip = wrapper
      .findAll('nav[aria-label="难度筛选"] .chip')
      .find((c) => c.text().includes('困难'))
    await chip.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.difficulty).toBe('困难')
  })

  it('再点一次取消该难度', async () => {
    const { wrapper, router } = await mountBank({ difficulty: '困难' })
    await openPanel(wrapper)
    const chip = wrapper
      .findAll('nav[aria-label="难度筛选"] .chip')
      .find((c) => c.text().includes('困难'))
    await chip.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.difficulty).toBeUndefined()
  })

  it('URL 带 difficulty 时该难度高亮', async () => {
    const { wrapper } = await mountBank({ difficulty: '困难' })
    await openPanel(wrapper)
    const active = wrapper.findAll('nav[aria-label="难度筛选"] .chip--active')
    expect(active).toHaveLength(1)
    expect(active[0].text()).toContain('困难')
  })

  it('难度筛选真的过滤列表', async () => {
    const bank = useBankStore()
    bank.questions = [
      { ...ALL_CATEGORIES_FIXTURE[0], id: 1, difficulty: '简单' },
      { ...ALL_CATEGORIES_FIXTURE[1], id: 2, difficulty: '困难' },
    ]
    const { wrapper } = await mountBank({ difficulty: '困难' })
    expect(wrapper.findAll('.qcard')).toHaveLength(1)
  })
})

describe('重置筛选', () => {
  it('有筛选时才出现「重置」按钮', async () => {
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    expect(wrapper.find('.chip--reset').exists()).toBe(false)
  })

  it('重置能清掉「只选了知识域」这种不在 URL 里的状态', async () => {
    /**
     * `activeGroup` 是组件本地状态，不在 query 里 ——
     * 如果 resetAll 只清 query，重置后网格仍高亮、列表仍被整组过滤，
     * 而摘要却回到「全部分类」，自相矛盾。
     */
    const { wrapper, router } = await mountBank()
    await openPanel(wrapper)
    await groupCell(wrapper, '数据库与存储').trigger('click')
    await wrapper.vm.$nextTick()

    await wrapper.find('.chip--reset').trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    expect(router.currentRoute.value.query).toEqual({})
    expect(wrapper.findAll('.fbar__cell--on')).toHaveLength(0)
    expect(wrapper.find('.fbar__group--sub').exists()).toBe(false)
    expect(wrapper.findAll('.search__path')).toHaveLength(0)
  })
})

describe('已选条件路径（v9）', () => {
  it('五段以「.」连接，顺序是 分类.维度.题型.难度.频率', async () => {
    const { wrapper } = await mountBank({
      category: '网络基础',
      dimension: '原理',
      type: 'single',
      difficulty: '简单',
      frequency: '低频',
    })
    // 路径形式的全部价值就在这一条断言：五项全在，且顺序与面板一致
    expect(wrapper.find('.search__path').text()).toBe('网络基础.原理.单选.简单.低频')
    expect(wrapper.findAll('.search__path-seg')).toHaveLength(5)
  })

  it('不再有「+N」把多余条件折起来', async () => {
    const { wrapper } = await mountBank({
      category: '网络基础',
      dimension: '原理',
      type: 'single',
      difficulty: '简单',
      frequency: '低频',
    })
    const head = wrapper.find('.fbar__head')
    // v8 的这两样东西必须彻底消失，否则「全部条件可见」就是假的
    expect(head.find('.search__more').exists()).toBe(false)
    expect(head.findAll('.search__chip')).toHaveLength(0)
    expect(head.text()).not.toMatch(/\+\d/)
  })

  it('路径不含知识域组名（放不下，且分类名已能定位）', async () => {
    const { wrapper } = await mountBank({ category: '网络基础' })
    const text = wrapper.find('.search__path').text()
    // 网络基础 ∈ 基础与网络；组名不进路径
    expect(text).toBe('网络基础')
    expect(text).not.toContain('基础与网络')
  })

  it('每一段点一下只撤掉它自己', async () => {
    const { wrapper } = await mountBank({
      category: '网络基础',
      dimension: '原理',
      type: 'single',
    })
    const segs = wrapper.findAll('.search__path-seg')
    // 中间那段（维度=原理）
    await segs[1].trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    // 只有维度没了，分类与题型都还在
    expect(wrapper.find('.search__path').text()).toBe('网络基础.单选')
  })

  it('五个筛选标签同一套字重与颜色（分类行不许特殊化）', () => {
    // 早先「具体分类」是主色 + 600 字重，另外四行是灰色 ——
    // 一列标签里只有一个蓝的加粗，看着像没对齐的标题
    expect(BANK, '分类行标签不许单独上主色').not.toMatch(
      /\.fbar__group--sub\s+\.fbar__label\s*\{[^}]*color:\s*var\(--c-primary\)/
    )
    expect(BANK, '分类行标签不许单独加粗').not.toMatch(
      /\.fbar__group--sub\s+\.fbar__label\s*\{[^}]*font-weight:\s*600/
    )
    // 五个标签都走同一条基础规则
    //
    // 2026-12：变量从 --c-text-3 换成面板局部的 --fbar-weak，因为
    // --c-text-3 在亮色主题下对白卡片只有 2.63:1（AA 要 4.5:1），
    // 用户反馈「字体颜色太淡」。这里仍必须是**同一条基础规则**，
    // 上面两条 not.toMatch 守的就是「不许给分类行单独上色/加粗」。
    expect(BANK).toMatch(/\.fbar__label\s*\{[^}]*color:\s*var\(--fbar-weak\)/)
  })

  it('搜索行上下间距对称（别只有 margin-top）', () => {
    // 早先只写 margin-top: 4px，下方列表贴到 0 —— 深色主题下
    // 搜索行下边框和第一张卡片上边框粘在一起，像卡片漏了一条缝
    expect(BANK, '.fbar 应有下边距').toMatch(/\.fbar\s*\{[^}]*margin-top:\s*4px[^}]*margin-bottom:\s*4px/)
  })

  it('路径段的 <button> 不许带 UA 内边距（会把这一行撑溢出）', () => {
    const css = read('src/views/BankView.vue')
    const block = css.slice(css.indexOf('.search__path-seg {'), css.indexOf('.search__path-seg {' ) + 900)
    // <button> 的 UA 默认 padding 是 1px 6px，5 段就是 60px 额外宽度
    expect(block).toMatch(/padding:\s*0/)
    expect(block).toMatch(/border:\s*none/)
  })

  it('有筛选且没输入时：路径占位、placeholder 文字隐藏（但输入框仍可点）', () => {
    const vue = read('src/views/BankView.vue')
    // 路径占据主要位置
    expect(vue).toMatch(/\.search__path\s*\{[^}]*flex:\s*1 1 auto/)
    // 输入框收成窄条，不是 display:none —— 否则这一行就没有搜索入口了
    expect(vue).toMatch(/\.search__input--yield\s*\{[^}]*flex:\s*0 1 26px/)
    expect(vue).not.toMatch(/\.search__input--yield\s*\{[^}]*display:\s*none/)
    // 文字透明而不是移除元素
    expect(vue).toMatch(/\.search__input--yield::placeholder\s*\{[^}]*color:\s*transparent/)
  })

  it('路径顶替 placeholder：有筛选时不再显示「搜索题干 / 答案」', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL' })
    const input = wrapper.find('.search__input')
    // 输入框仍在（可点、可打字），但退让态标记加上了
    expect(input.exists()).toBe(true)
    expect(input.classes()).toContain('search__input--yield')
    // 路径在最左边，且是这一行第一个文字内容
    const head = wrapper.find('.fbar__head')
    expect(head.find('.search__path').exists()).toBe(true)
  })

  it('输入关键词后路径消失、输入框恢复', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL' })
    const input = wrapper.find('.search__input')
    await input.setValue('innodb')
    await new Promise((r) => setTimeout(r, 10))
    // 关键词本身就是条件的一部分，不必再挤一条路径
    expect(wrapper.find('.search__path').exists()).toBe(false)
    expect(input.classes()).not.toContain('search__input--yield')
  })
})

describe('分类 · 从题库动态推导（可扩展）', () => {
  it('题库里没有的分类不显示（避免空组）', async () => {
    const bank = useBankStore()
    bank.questions = [ALL_CATEGORIES_FIXTURE[0]]
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const names = wrapper.findAll('.fbar__cell').map((c) => c.find('.fbar__cell-name').text())
    // 只有 Linux 基础 → 只有「基础与网络」一个组
    expect(names).toEqual(['基础与网络'])
  })

  it('枚举之外的新分类也会出现（未来扩展不被静默隐藏）', async () => {
    const bank = useBankStore()
    /**
     * `图数据库` 不在 CATEGORIES 也不在分组表里 ——
     * 必须落进「未归类」兜底组，而不是凭空消失。
     */
    bank.questions = [
      ...ALL_CATEGORIES_FIXTURE,
      {
        id: 99,
        type: 'short',
        category: '图数据库',
        difficulty: '中等',
        question: '新分类题目',
        answer: '新分类答案',
        tags: ['标签'],
        frequency: '中频',
      },
    ]
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const names = wrapper.findAll('.fbar__cell').map((c) => c.find('.fbar__cell-name').text())
    expect(names).toContain('未归类')

    // 点进去能看到「图数据库」
    await groupCell(wrapper, '未归类').trigger('click')
    await wrapper.vm.$nextTick()
    // 「←」是导航键（没有 .chip__label），分类断言要把它排除
    const labels = wrapper
      .findAll('.fbar__group--sub .chip')
      .filter((c) => c.find('.chip__label').exists())
      .map((c) => c.find('.chip__label').text())
    expect(labels).toContain('图数据库')
  })

  it('组的排列顺序以分组表声明为准，不随题库顺序乱跳', async () => {
    const bank = useBankStore()
    // 打乱顺序，但组顺序应仍按 CATEGORY_GROUPS 声明
    bank.questions = [...ALL_CATEGORIES_FIXTURE].reverse()
    const { wrapper } = await mountBank()
    await openPanel(wrapper)
    const names = wrapper.findAll('.fbar__cell').map((c) => c.find('.fbar__cell-name').text())
    expect(names).toEqual(CATEGORY_GROUPS.map((g) => g.name))
  })
})

describe('筛选布局 · 视觉规范（v8）', () => {
  const SRC = read('src/views/BankView.vue')

  it('五组 chip 都挂 chip--sm（高度一致 27px）', () => {
    /**
     * 分类原本是 `.chip`（32px 高、12px 内边距），
     * 而题型/维度/频率/难度用 `.chip--sm`（27px 高、9px 内边距）——
     * 分类明显比其它组高一头。统一挂 `chip--sm` 后完全一致。
     */
    for (const label of ['维度筛选', '题型筛选', '频率筛选', '难度筛选']) {
      const idx = SRC.indexOf(`aria-label="${label}"`)
      expect(idx, `找不到 ${label}`).toBeGreaterThan(-1)
      const section = SRC.slice(idx, idx + 600)
      expect(section, `${label} 的 chip 没挂 chip--sm`).toContain('chip chip--sm')
    }
    // 二级分类也用同一规格
    expect(SRC).toContain('class="chip chip--sm"')
  })

  it('分类格子与下面四组的 chip 是同一套材质（白底 + 细边框 + 药丸圆角）', () => {
    /**
     * 用户原话：「分类组的 UI 风格还是与维度他们的不一样」。
     *
     * 上一版格子是 `--c-code-bg` 灰底 + 8px 小圆角 + 竖排两行字，
     * 而同一个面板里的四组筛选是「白底 + 1px 细边框 + 药丸圆角」。
     * 同一块面板里两套材质，看着就像两拨人做的。
     *
     * 现在格子直接抄 `.chip--sm` 的 border / radius / background，
     * 只在**排布**上不同：格子是竖排两行（名称在上、题量在下）。
     */
    const cell = SRC.match(/\.fbar__cell\s*\{([^}]*)\}/)
    expect(cell).toBeTruthy()
    expect(cell[1], '格子底色应与玻璃材质同源，不再是灰块').toContain('var(--glass-bg-strong)')
    expect(cell[1], '格子要有 chip 那样的细边框').toMatch(/border:\s*1px solid var\(--glass-border\)/)
    expect(cell[1], '格子要用药丸圆角').toMatch(/border-radius:\s*14px/)
    expect(cell[1], '格子不该再有灰底').not.toContain('var(--c-code-bg)')

    // 名称在上、题量在下 —— 竖排两行、居中（2026-12 改）
    //
    // 原先是 `row` + `space-between` 单行两端对齐：组名和 3 位题量抢同一行
    // 宽度，7 个汉字的组名只能给到 10px（几何推导见 BankView.vue 里
    // `.fbar__grid` 的注释），手机上明显偏小。题量挪到第二行后组名独占整格，
    // 字号才能上到 14px。
    expect(cell[1]).toMatch(/flex-direction:\s*column/)
    expect(cell[1]).toMatch(/align-items:\s*center/)
    expect(cell[1]).toMatch(/text-align:\s*center/)

    // 组名 14px、题量 12px —— 这才是「字太小」被修好的判据
    const name = SRC.match(/\.fbar__cell-name\s*\{([^}]*)\}/)
    expect(name, '找不到 .fbar__cell-name').toBeTruthy()
    expect(name[1], '组名字号应放大到 14px').toMatch(/font-size:\s*14px/)
    const count = SRC.match(/\.fbar__cell-count\s*\{([^}]*)\}/)
    expect(count, '找不到 .fbar__cell-count').toBeTruthy()
    expect(count[1], '题量字号应到 12px').toMatch(/font-size:\s*12px/)
    expect(count[1], '题量已独占一行，不该再留 margin-left').toMatch(/margin-left:\s*0/)

    /**
     * 14px 不是全区通用：7 个汉字的组名需 98px，而 375 屏只有 95px、
     * 360 屏只有 90px —— 必须按屏宽降档，否则窄屏上组名会被截成
     * 「可观测与稳…」。这里锁住三档都存在，防止有人把媒体查询删掉、
     * 让窄屏直接吃 14px。
     */
    expect(SRC, '缺少 375 档降字号').toMatch(
      /@media \(max-width: 389px\)\s*\{[^@]*?\.fbar__cell-name\s*\{[^}]*font-size:\s*13px/,
    )
    expect(SRC, '缺少 360 档降字号').toMatch(
      /@media \(max-width: 369px\)\s*\{[^@]*?\.fbar__cell-name\s*\{[^}]*font-size:\s*12px/,
    )

    // 选中态与 .chip--active 完全一致：主色实底 + 白字
    const on = SRC.match(/\.fbar__cell--on\s*\{([^}]*)\}/)
    expect(on).toBeTruthy()
    expect(on[1]).toContain('var(--c-primary)')
    expect(SRC).toMatch(/\.fbar__cell--on \.fbar__cell-name\s*\{[^}]*color:\s*#fff/)
  })

  it('展开体与标题行连成一片（同边框、同圆角、无双重描边）', () => {
    const body = SRC.match(/\.fbar__body\s*\{([^}]*)\}/)
    expect(body).toBeTruthy()
    // 上边框去掉，靠标题行下边框…… 实际是标题行下边框透明，由 body 顶边收口
    expect(body[1]).toMatch(/border-top:\s*none/)
    // 标题行展开态去掉下方圆角，视觉上成为一个整体
    const headOpen = SRC.match(/\.fbar__head--open\s*\{([^}]*)\}/)
    expect(headOpen).toBeTruthy()
    expect(headOpen[1]).toMatch(/border-bottom-left-radius:\s*0/)
  })

  it('不再往共用类上加布局（.bank-tabs 已彻底移除）', () => {
    /**
     * `.bank-tabs` 曾被题型 / 维度 / 难度 / 频率四组共用。
     * 分组改造时曾把 `flex-direction: column` 写在它上面，
     * 结果四组全部塌成单列 —— 一个维度词占一整行。
     *
     * 现在弃用这个共用类，改为 `.fbar__wrap`（每组各一个），
     * 从结构上消除「改一处、四处塌」的可能。
     */
    const sources = [read('src/assets/styles.css'), SRC]
    for (const css of sources) {
      expect(css, '仍残留 .bank-tabs').not.toContain('.bank-tabs')
    }
  })
})

describe('题目元信息 · 三处同一组件（2026-12 重构）', () => {
  const META = read('src/components/QuestionMeta.vue')

  it('元信息组件渲染维度标签', () => {
    expect(META).toContain('qmeta__dim')
    expect(META).toContain('question.dimension')
  })

  it('维度为空时不渲染空标签', () => {
    const m = META.match(/<span[^>]*qmeta__dim[^>]*>/)
    expect(m).toBeTruthy()
    expect(m[0]).toContain('v-if')
    expect(m[0]).toContain('question.dimension')
  })

  it('所有标签都有颜色，没有灰色', () => {
    const css = read('src/assets/styles.css')
    for (const token of ['--c-dim', '--c-short', '--c-freq-mid', '--c-freq-low']) {
      expect(css, `缺少 ${token}`).toContain(token)
    }
    // 维度不该再用 `--c-text-3`（灰）
    const block = META.match(/\.qmeta__dim\s*\{[^}]*\}/)
    expect(block).toBeTruthy()
    expect(block[0]).toContain('var(--c-dim)')
    expect(block[0]).not.toContain('--c-text-3')
  })

  it('三个页面都用 QuestionMeta，不再各写一遍', () => {
    for (const f of [
      'src/components/QuestionCard.vue',
      'src/views/QuestionView.vue',
      'src/views/PracticeView.vue',
    ]) {
      const src = read(f)
      expect(src, `${f} 没用 QuestionMeta`).toContain('QuestionMeta')
      expect(src, `${f} 仍残留 detail__type`).not.toContain('detail__type')
      expect(src, `${f} 仍残留 qcard__type`).not.toContain('qcard__type')
      expect(src, `${f} 仍残留 qcard-p__type`).not.toContain('qcard-p__type')
    }
  })
})

/**
 * 题库筛选面板视觉美化（2027-01）。
 *
 * 用户要求：「选择对应域进入，分类筛选这边也要优化ui，一定不要动尺寸高度排版，
 * 这是之前优化了很久才定下的」。所以这里同时守两件事：
 * 1. 尺寸 / 高度 / 字号 / 圆角 / 内边距这些定稿值一个都不能变；
 * 2. 新加的只是观感（渐变底、内高光、投影、数量胶囊、动作类虚线描边）。
 */
describe('筛选面板视觉美化 · 只动观感不动尺寸（2027-01）', () => {
  const SRC = read('src/views/BankView.vue')

  it('知识域格子仍是 44px 高 / 14px 圆角 / 1px 边框，只加了渐变底 + 内高光 + 投影', () => {
    const cell = SRC.match(/\.fbar__cell\s*\{([^}]*)\}/)
    expect(cell).toBeTruthy()
    expect(cell[1]).toMatch(/height:\s*44px/)
    expect(cell[1]).toMatch(/border-radius:\s*14px/)
    expect(cell[1]).toMatch(/background-color:\s*var\(--glass-bg-strong\)/)
    expect(cell[1]).toMatch(/border:\s*1px solid var\(--glass-border\)/)
    expect(cell[1]).toMatch(/background-image:\s*linear-gradient\(180deg, transparent 0%, var\(--fbar-cell-tint\) 100%\)/)
    expect(cell[1]).toMatch(/box-shadow:\s*var\(--fbar-cell-shadow\), inset 0 1px 0 var\(--fbar-cell-shine\)/)
    // 选中态：实心主色还在，加的是高光渐变与光晕
    const on = SRC.match(/\.fbar__cell--on\s*\{([^}]*)\}/)
    expect(on).toBeTruthy()
    expect(on[1]).toMatch(/background-color:\s*var\(--c-primary\)/)
    expect(on[1]).toMatch(/box-shadow:\s*0 4px 12px var\(--fbar-cell-glow\)/)
  })

  it('知识域组名加粗、题量做成小胶囊（字号仍是 14px / 12px）', () => {
    const name = SRC.match(/\.fbar__cell-name\s*\{([^}]*)\}/)
    expect(name).toBeTruthy()
    expect(name[1]).toMatch(/font-size:\s*14px/)
    expect(name[1]).toMatch(/font-weight:\s*600/)
    const count = SRC.match(/\.fbar__cell-count\s*\{([^}]*)\}/)
    expect(count).toBeTruthy()
    expect(count[1]).toMatch(/font-size:\s*12px/)
    expect(count[1]).toMatch(/padding:\s*1px 7px/)
    expect(count[1]).toMatch(/border-radius:\s*999px/)
    expect(count[1]).toMatch(/background:\s*var\(--fbar-cell-pill\)/)
  })

  it('二级分类 / 四组精选项沿用 chip--sm 尺寸（27px / 9px / 11.5px / 13px 不动）', () => {
    const sm = SRC.match(/\.chip--sm\s*\{([^}]*)\}/)
    expect(sm).toBeTruthy()
    expect(sm[1]).toMatch(/height:\s*27px/)
    expect(sm[1]).toMatch(/padding:\s*0 9px/)
    expect(sm[1]).toMatch(/font-size:\s*11\.5px/)
    expect(sm[1]).toMatch(/border-radius:\s*13px/)
    // 美化规则里不许出现改尺寸的声明
    const blocks = [
      SRC.match(/\.fbar__body \.chip\s*\{([^}]*)\}/),
      SRC.match(/\.fbar__body \.chip--active\s*\{([^}]*)\}/),
      SRC.match(/\.fbar__body \.chip--back\s*\{([^}]*)\}/),
      SRC.match(/\.fbar__body \.fbar__wrap \.chip--reset\s*\{([^}]*)\}/),
    ]
    for (const b of blocks) {
      expect(b, '找不到美化规则').toBeTruthy()
      expect(b[1]).not.toMatch(/\b(height|width|padding|margin|font-size|border-radius|line-height|gap)\s*:/)
    }
  })

  it('二级分类与四组精选项用同一套轻卡片材质：渐变底 + 投影；选中态实心主色 + 光晕', () => {
    const chip = SRC.match(/\.fbar__body \.chip\s*\{([^}]*)\}/)
    expect(chip[1]).toMatch(/background-color:\s*var\(--glass-bg-strong\)/)
    expect(chip[1]).toMatch(/background-image:\s*linear-gradient\(180deg, transparent 0%, var\(--fbar-cell-tint\) 100%\)/)
    expect(chip[1]).toMatch(/box-shadow:\s*var\(--fbar-cell-shadow\), inset 0 1px 0 var\(--fbar-cell-shine\)/)
    const active = SRC.match(/\.fbar__body \.chip--active\s*\{([^}]*)\}/)
    expect(active[1]).toMatch(/background-color:\s*var\(--c-primary\)/)
    expect(active[1]).toMatch(/color:\s*#fff/)
    expect(active[1]).toMatch(/box-shadow:\s*0 2px 8px var\(--fbar-cell-glow\)/)
  })

  it('动作类（← 返回 / 重置）用主色虚线描边，和可选筛选项区分开', () => {
    const back = SRC.match(/\.fbar__body \.chip--back\s*\{([^}]*)\}/)
    expect(back[1]).toMatch(/border-style:\s*dashed/)
    expect(back[1]).toMatch(/color:\s*var\(--c-primary\)/)
    // 重置的选择器必须压过 `.fbar__wrap .chip:not(.chip--active)` 的灰字
    const reset = SRC.match(/\.fbar__body \.fbar__wrap \.chip--reset\s*\{([^}]*)\}/)
    expect(reset, '重置要带 .fbar__wrap 前缀才压得住灰字').toBeTruthy()
    expect(reset[1]).toMatch(/color:\s*var\(--c-primary\)/)
    expect(reset[1]).toMatch(/background-color:\s*var\(--c-primary-weak\)/)
  })

  it('装饰变量浅色 / 深色各一套（不在组件里写死单一主题的颜色）', () => {
    const lightStart = SRC.indexOf('\n.fbar {')
    const darkStart = SRC.indexOf(":root[data-theme='dark'] .fbar")
    expect(lightStart).toBeGreaterThan(-1)
    expect(darkStart).toBeGreaterThan(lightStart)
    const light = SRC.slice(lightStart, darkStart)
    const dark = SRC.slice(darkStart, darkStart + 500)
    for (const token of ['--fbar-cell-tint', '--fbar-cell-shine', '--fbar-cell-pill', '--fbar-cell-shadow', '--fbar-cell-glow']) {
      expect(light, `浅色缺少 ${token}`).toContain(token + ':')
      expect(dark, `深色缺少 ${token}`).toContain(token + ':')
    }
  })
})
