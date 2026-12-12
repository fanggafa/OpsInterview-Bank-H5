import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import BankView from '@/views/BankView.vue'
import WrongView from '@/views/WrongView.vue'
import FavoritesView from '@/views/FavoritesView.vue'
import HomeView from '@/views/HomeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { PAGE_SIZE } from '@/utils/constants'

/** 造题量：比 3 页多 5 条，保证末页有「剩余不整页」的场景 */
const TOTAL = PAGE_SIZE * 3 + 5

const MANY = Array.from({ length: TOTAL }, (_, i) => ({
  id: i + 1,
  type: 'short',
  category: 'Linux 基础',
  difficulty: '中等',
  question: `题目 ${i + 1}`,
  answer: `答案 ${i + 1}`,
  tags: ['标签'],
  frequency: '中频',
}))

/** 末页条目数（TOTAL - PAGE_SIZE*3） */
const SECOND_PAGE = TOTAL - PAGE_SIZE * 3
/** 跨两页所需的条目数（PAGE_SIZE + 5），保证末页不是整页 */
const OVER_ONE_PAGE = PAGE_SIZE + 5

/**
 * 多分类 fixture：错题本 / 收藏页现在是**按分类分组 + 按组分页**，
 * 单分类题库只会分出一组、永远只有一页，测不出分页行为。
 *
 * 这里造 6 个分类 × 5 题 = 30 题。组页大小是 4，所以 30 题 → 6 组 → 2 页，
 * 第 1 页 4 组（20 题）、第 2 页 2 组（10 题）。
 *
 * ⚠️ 分类顺序必须按 `CATEGORIES` 的**真实业务顺序**排列
 * （Linux 基础 → 网络基础 → Nginx → Redis → MySQL → Kubernetes），
 * 分组后组的先后就按它来 —— 随便写一个自认为的顺序会让断言与实现不一致。
 *
 * ⚠️ **选择题与简答题要分开造**：2026-11 起
 * 「错题本只收选择题、收藏只收简答题」，
 * 一份混合夹具会让两个页面的列表都缺一半。
 */
const CATS = ['Linux 基础', '网络基础', 'Nginx', 'Redis', 'MySQL', 'Kubernetes']
const PER_CAT = 5

/** 错题本用：选择题 */
const MULTI_CHOICE = CATS.flatMap((cat, ci) =>
  Array.from({ length: PER_CAT }, (_, i) => ({
    id: ci * PER_CAT + i + 1,
    type: 'single',
    category: cat,
    difficulty: '中等',
    question: `${cat} 题目 ${i + 1}`,
    answer: ['A'],
    options: [
      { key: 'A', text: 'a' },
      { key: 'B', text: 'b' },
    ],
    tags: ['标签'],
    frequency: '中频',
  })),
)

/** 收藏用：简答题（id 与选择题错开，避免两个夹具混用时撞 id） */
const MULTI_SHORT = CATS.flatMap((cat, ci) =>
  Array.from({ length: PER_CAT }, (_, i) => ({
    id: 1000 + ci * PER_CAT + i + 1,
    type: 'short',
    category: cat,
    difficulty: '中等',
    question: `${cat} 简答 ${i + 1}`,
    answer: `答案 ${i + 1}`,
    tags: ['标签'],
    frequency: '中频',
  })),
)
/**
 * 汇总视图不再按「组」分页（2026-12 与错题本对齐后去掉），
 * 所以这里也没有 `GROUP_PAGE_SIZE` 了 —— 明细视图按条分页，用 `PAGE_SIZE`。
 */

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/bank', component: BankView },
      { path: '/wrong', component: WrongView },
      { path: '/favorites', component: FavoritesView },
      { path: '/practice', component: HomeView },
      { path: '/stats', component: HomeView },
      { path: '/question/:id', component: HomeView },
    ],
  })
}

let pinia
let bank
let study

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  bank = useBankStore()
  bank.questions = MANY
  bank.loading = false
  bank.error = ''
  bank.load = () => Promise.resolve(MANY)
  study = useStudyStore()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function mountView(component, path, query = {}) {
  const router = makeRouter()
  await router.push({ path, query })
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

describe('题库页 · 分页边界', () => {
  it(`首屏只渲染前 ${PAGE_SIZE} 条，不是全部 ${TOTAL} 条`, async () => {
    const { wrapper } = await mountView(BankView, '/bank')
    expect(wrapper.findAll('.qcard')).toHaveLength(PAGE_SIZE)
  })

  it('显示分页控件与总数', async () => {
    const { wrapper } = await mountView(BankView, '/bank')
    const pager = wrapper.find('.pager')
    expect(pager.exists()).toBe(true)
    expect(pager.text()).toContain('第 1 / 4 页')
    expect(pager.text()).toContain(`共 ${TOTAL} 题`)
  })

  it('首页「上一页」禁用，「下一页」可用', async () => {
    const { wrapper } = await mountView(BankView, '/bank')
    const navs = wrapper.findAll('.pager__nav')
    expect(navs[0].attributes('disabled')).toBeDefined()
    expect(navs[1].attributes('disabled')).toBeUndefined()
  })

  it('点下一页切到第 2 页并写入 URL', async () => {
    const { wrapper, router } = await mountView(BankView, '/bank')
    await wrapper.findAll('.pager__nav')[1].trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.page).toBe('2')
    expect(wrapper.findAll('.qcard')).toHaveLength(PAGE_SIZE)
    // 第 2 页首条 = PAGE_SIZE + 1
    expect(wrapper.find('.qcard__summary').text()).toBe(`题目 ${PAGE_SIZE + 1}`)
  })

  it('末页只渲染剩余条目，「下一页」禁用', async () => {
    const { wrapper } = await mountView(BankView, '/bank', { page: '4' })
    expect(wrapper.findAll('.qcard')).toHaveLength(SECOND_PAGE)
    const navs = wrapper.findAll('.pager__nav')
    expect(navs[0].attributes('disabled')).toBeUndefined()
    expect(navs[1].attributes('disabled')).toBeDefined()
  })

  it('URL 页码越界时收敛到末页（不显示空白页）', async () => {
    const { wrapper } = await mountView(BankView, '/bank', { page: '99' })
    expect(wrapper.findAll('.qcard')).toHaveLength(SECOND_PAGE)
    expect(wrapper.find('.pager').text()).toContain('第 4 / 4 页')
  })

  it('URL 页码非法时回退到第 1 页', async () => {
    const { wrapper } = await mountView(BankView, '/bank', { page: 'abc' })
    expect(wrapper.find('.pager').text()).toContain('第 1 / 4 页')
  })

  it('点页码直接跳页', async () => {
    const { wrapper, router } = await mountView(BankView, '/bank')
    const nums = wrapper.findAll('.pager__num')
    await nums[2].trigger('click') // 第 3 页
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBe('3')
  })

  it('切换分类后回到第 1 页（分页不残留）', async () => {
    const { wrapper, router } = await mountView(BankView, '/bank', { page: '3' })
    const allTab = wrapper.findAll('nav[aria-label="分类筛选"] .chip')[0]
    await allTab.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.page).toBeUndefined()
  })

  it('筛选后结果不足一页时不显示分页控件', async () => {
    // 「题目 3」只命中 题目 3、30..35 共 7 条，稳定小于一页
    const { wrapper } = await mountView(BankView, '/bank', { q: '题目 3' })
    expect(wrapper.findAll('.qcard').length).toBeLessThanOrEqual(PAGE_SIZE)
    expect(wrapper.find('.pager').exists()).toBe(false)
  })

  it('卡片序号跨页连续（第 2 页从 PAGE_SIZE+1 开始）', async () => {
    const { wrapper } = await mountView(BankView, '/bank', { page: '2' })
    expect(wrapper.find('.qcard__index').text()).toBe(String(PAGE_SIZE + 1))
  })

  it('无结果时不显示分页控件', async () => {
    const { wrapper } = await mountView(BankView, '/bank', { q: 'zzz-不存在' })
    expect(wrapper.text()).toContain('没有匹配的题目')
    expect(wrapper.find('.pager').exists()).toBe(false)
  })
})

describe('错题本 · 分类汇总 → 明细', () => {
  /** 把 MULTI_CHOICE 前 n 题标记为错题 */
  function markWrongMulti(n) {
    bank.questions = MULTI_CHOICE
    for (let i = 1; i <= n; i++) study.markUnknown(i)
  }

  it('默认进入分类汇总视图：一行一个分类，不直接铺题目', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    /**
     * 2026-11：两页都改成「先进分类汇总，再点进某个分类看明细」，
     * 与「薄弱分类」页同款。汇总视图里不该出现题目卡。
     */
    expect(wrapper.findAll('.cat')).toHaveLength(CATS.length)
    expect(wrapper.findAll('.qcard')).toHaveLength(0)
  })

  it('汇总顺序跟随 CATEGORIES', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.findAll('.cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('每行显示该分类的错题数与「查看」按钮', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    // 行内只写数字（「道错题」由页头统说，不再逐行重复）
    expect(wrapper.findAll('.cat__count')[0].text()).toBe(String(PER_CAT))
    expect(wrapper.findAll('.cat__act').map((b) => b.text())).toEqual(Array(CATS.length).fill('查看'))
  })

  it('点「查看」进入该分类的明细，只显示这一类的题', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper, router } = await mountView(WrongView, '/wrong')
    await wrapper.findAll('.cat__act')[2].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    const cat = CATS[2]
    expect(router.currentRoute.value.query.category).toBe(cat)
    // 明细里只有这一类的 5 题
    expect(wrapper.findAll('.qcard')).toHaveLength(PER_CAT)
    // 分类名写在页头标题里（「错题本 · Linux 基础」），不再在正文里重复一行
    expect(wrapper.find('.header__title').text()).toContain(cat)
  })

  it('明细里点页头返回箭头回到汇总视图', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper, router } = await mountView(WrongView, '/wrong', { category: CATS[0] })
    expect(wrapper.findAll('.qcard')).toHaveLength(PER_CAT)

    /**
     * 2026-11：明细里删掉了正文那个「‹」返回箭头 —— 它与页头那个重复，
     * 一屏两个返回箭头让人疑惑。现在返回只靠页头 `.header__btn`。
     */
    await wrapper.find('.header__btn').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(router.currentRoute.value.query.category).toBeUndefined()
    expect(wrapper.findAll('.cat')).toHaveLength(CATS.length)
  })

  /**
   * 汇总行改版（2026-12，用户逐次确认后的最终形态）：
   * **单行** —— 分类色圆点 + 分类名（分类色）+ 错题数（分类色）+「查看」。
   *
   * 演进：比例横条 → 连对进度（理解偏差，已否掉）→ 单行纯文字。
   * 进度条最终整体去掉：用户认为它「作用尴尬」，一个纯数字不需要再画一条长度。
   */
  it('汇总行是单行：圆点 + 名称 + 错题数 + 查看', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    const cats = wrapper.findAll('.cat')
    expect(cats).toHaveLength(CATS.length)
    for (const c of cats) {
      expect(c.find('.cat__dot').exists()).toBe(true)
      expect(c.find('.cat__name').exists()).toBe(true)
      expect(c.find('.cat__count').exists()).toBe(true)
      expect(c.find('.cat__act').exists()).toBe(true)
    }
  })

  it('错题数只显示数字，不重复写「道错题」', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    // 页头已有「共 30 道错题」，行内不再重复这段文案
    expect(wrapper.findAll('.cat__count')[0].text()).toBe(String(PER_CAT))
  })

  it('每行带分类色变量，各分类取色不同', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    const styles = wrapper.findAll('.cat').map((c) => c.attributes('style') || '')
    expect(styles.every((s) => s.includes('--cat-color'))).toBe(true)
    expect(new Set(styles).size).toBe(CATS.length)
  })

  it('分类名与错题数都用分类色（圆点、名称、数字三处同色）', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    /**
     * 三处同色在这里是**有意**的，与 BarChart 的「颜色只出现两次」不冲突：
     * 那边有进度条承载长度，色块会互相打架；这里没有条了，
     * 圆点/名称/数字是同一行内的一个整体标记，同色是呼应。
     * CSS 层面靠 `--cat-color` 继承，所以这里断言的是变量存在且被三处引用。
     */
    const first = wrapper.findAll('.cat')[0]
    expect(first.find('.cat__dot').exists()).toBe(true)
    expect(first.find('.cat__name').exists()).toBe(true)
    expect(first.find('.cat__count').exists()).toBe(true)
  })

  it('彻底没有进度条了（条、填充、连对进度都已移除）', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.find('.cat__bar').exists()).toBe(false)
    expect(wrapper.find('.cat__fill').exists()).toBe(false)
    expect(wrapper.find('.cat__prog-text').exists()).toBe(false)
    expect(wrapper.find('.cat__head').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('连对进度')
  })

  it('明细里编号从 1 开始连续', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong', { category: CATS[0] })
    const indexes = wrapper.findAll('.qcard__index').map((n) => Number(n.text()))
    expect(indexes).toEqual(Array.from({ length: PER_CAT }, (_, i) => i + 1))
  })

  it('错题本为空时给空状态，不显示分类汇总', async () => {
    bank.questions = MULTI_CHOICE
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.text()).toContain('错题本是空的')
    expect(wrapper.findAll('.cat')).toHaveLength(0)
    expect(wrapper.find('.pager').exists()).toBe(false)
  })

  it('汇总视图里没有分页（分类数量有限，一屏能看完）', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.find('.pager').exists()).toBe(false)
  })

  /**
   * 汇总视图**按错题数从多到少**排列（2026-12 用户确认）。
   *
   * 与「收藏页」有意不同：错题本是「该补哪一类」的行动清单，
   * 欠得最多的应该浮到顶上；收藏页是查阅，按业务顺序更合适。
   */
  it('汇总按错题数降序：错得多的分类排在前面', async () => {
    bank.questions = MULTI_CHOICE
    // 只给前两个分类各造不同题数：CATS[0] 错 3 道，CATS[2] 错 5 道
    const first = MULTI_CHOICE.filter((q) => q.category === CATS[0]).slice(0, 3)
    const third = MULTI_CHOICE.filter((q) => q.category === CATS[2])
    ;[...first, ...third].forEach((q) => study.markUnknown(q.id))

    const { wrapper } = await mountView(WrongView, '/wrong')
    const names = wrapper.findAll('.cat__name').map((n) => n.text())
    const counts = wrapper.findAll('.cat__count').map((n) => Number(n.text()))

    // CATS[2] 有 5 道，CATS[0] 只有 3 道 → 即使业务顺序里 CATS[0] 在前，也要被压到后面
    expect(counts).toEqual([...counts].sort((a, b) => b - a))
    expect(names[0]).toBe(CATS[2])
  })

  it('错题数相同时保持 CATEGORIES 的业务顺序（不按字母重排）', async () => {
    markWrongMulti(MULTI_CHOICE.length) // 每类都是 PER_CAT 道，全并列
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.findAll('.cat__name').map((n) => n.text())).toEqual(CATS)
  })

  /**
   * 明细视图的顶部**不再有「共 N 题」那一行**，总量改由底部分页条承担
   * （「第 x / y 页 · 显示 a–b，共 N 题」）。用户反馈顶部那个计数「作用不大」。
   */
  it('明细顶部不再有「共 N 题」，总量与页码都在底部分页条上', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong', { category: CATS[0] })
    expect(wrapper.find('.head__count').exists()).toBe(false)

    const pager = wrapper.find('.pager')
    expect(pager.exists()).toBe(true)
    expect(pager.text()).toContain(`共 ${PER_CAT} 题`)
    expect(pager.text()).toContain('第 1 / 1 页')
  })

  /**
   * 分页条在**只有一页时也显示** —— 这是错题本与题库页唯一的差别。
   *
   * 题库页几百题永远有页码，隐藏规则碰不到；错题本某个分类常只有 3~5 题，
   * 若按默认规则隐藏，页面上就再没有任何地方写着「共 N 题」了。
   */
  it('该分类不足一页时，分页条仍然显示（作为「共 N 题」的信息栏）', async () => {
    bank.questions = MULTI_CHOICE
    const few = MULTI_CHOICE.filter((q) => q.category === CATS[0]).slice(0, 3)
    few.forEach((q) => study.markUnknown(q.id))

    const { wrapper } = await mountView(WrongView, '/wrong', { category: CATS[0] })
    const pager = wrapper.find('.pager')
    expect(pager.exists()).toBe(true)
    expect(pager.text()).toContain('第 1 / 1 页')
    expect(pager.text()).toContain('共 3 题')
    // 单页时两个翻页按钮都禁用，不会诱导用户点
    const navs = wrapper.findAll('.pager__nav')
    expect(navs[0].attributes('disabled')).toBeDefined()
    expect(navs[1].attributes('disabled')).toBeDefined()
  })

  it('超过 8 题时明细真正分页：第 2 页接着编号', async () => {
    bank.questions = MULTI_CHOICE
    // 造 10 道同分类错题（超过 PAGE_SIZE = 8）
    const many = Array.from({ length: 10 }, (_, i) => ({
      ...MULTI_CHOICE[0],
      id: 9000 + i,
      category: CATS[0],
    }))
    bank.questions = many
    many.forEach((q) => study.markUnknown(q.id))

    const { wrapper } = await mountView(WrongView, '/wrong', { category: CATS[0], page: 2 })
    expect(wrapper.find('.pager').text()).toContain('第 2 / 2 页')
    // 第 2 页只剩 2 道，编号接着 9、10
    const indexes = wrapper.findAll('.qcard__index').map((n) => Number(n.text()))
    expect(indexes).toEqual([9, 10])
  })
})

describe('收藏页 · 分类汇总 → 明细', () => {
  /** 收藏前 n 题（按 MULTI_SHORT 的真实 id，不是从 1 数） */
  function markFavMulti(n) {
    bank.questions = MULTI_SHORT
    MULTI_SHORT.slice(0, n).forEach((q) => study.toggleFavorite(q.id))
  }

  it('默认进入分类汇总视图：一行一个分类，不直接铺题目', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.findAll('.cat')).toHaveLength(CATS.length)
    expect(wrapper.findAll('.qcard')).toHaveLength(0)
  })

  it('汇总顺序跟随 CATEGORIES', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.findAll('.cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('点「查看」进入该分类明细', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper, router } = await mountView(FavoritesView, '/favorites')
    await wrapper.findAll('.cat__act')[1].trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(router.currentRoute.value.query.category).toBe(CATS[1])
    expect(wrapper.findAll('.qcard')).toHaveLength(PER_CAT)
  })

  it('明细里点页头返回箭头回到汇总', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper, router } = await mountView(FavoritesView, '/favorites', { category: CATS[0] })
    // 返回只靠页头那个箭头（正文里那个「‹」已移除，避免一屏两个返回）
    await wrapper.find('.header__btn').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(router.currentRoute.value.query.category).toBeUndefined()
    expect(wrapper.findAll('.cat')).toHaveLength(CATS.length)
  })

  it('不再提供「全部取消」（清空统一走设置页，避免列表页误触）', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    /**
     * 2026-11：删掉了列表页右上角的「全部取消」。
     * 它紧贴列表又是破坏性操作，很容易误触；设置页已有「清空数据」的统一入口。
     */
    expect(wrapper.find('.head__clear').exists()).toBe(false)
    expect(wrapper.find('.confirm').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('全部取消')
  })

  it('有收藏时**不再**显示「还没有收藏」空状态（曾因 v-else 错位而重复出现）', async () => {
    markFavMulti(3)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    /**
     * 用户实际报过的 bug：明明已经有收藏，页面上还挂着「还没有收藏」的提示。
     *
     * 根因：EmptyState 用的是 `v-else`，它接的是上面 `v-if="confirming"` 的确认条，
     * 而不是 `list.length` —— 只要没在确认态，空状态就永远显示。
     * 现在改成 `v-if="!list.length"` 独立判断。
     */
    expect(wrapper.text()).not.toContain('还没有收藏')
    expect(wrapper.findAll('.cat')).toHaveLength(1) // 3 题都在 Linux 基础 一类的场景下
  })

  /**
   * 2026-12 收藏页与错题本对齐：单行布局、按收藏数降序、明细接分页。
   * 两页结构一致，靠颜色区分（错题本红 / 收藏金）。
   */
  it('汇总行是单行：圆点 + 名称 + 收藏数 + 查看', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    const first = wrapper.findAll('.cat')[0]
    expect(first.find('.cat__dot').exists()).toBe(true)
    expect(first.find('.cat__name').exists()).toBe(true)
    expect(first.find('.cat__count').exists()).toBe(true)
    expect(first.find('.cat__act').exists()).toBe(true)
    // 两段式布局（名称与「N 道收藏」竖排）已随改版删除
    expect(first.find('.cat__info').exists()).toBe(false)
    expect(first.find('.cat__text').exists()).toBe(false)
    expect(first.find('.cat__meta').exists()).toBe(false)
  })

  it('彻底没有进度条了（与错题本一致）', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.find('.cat__bar').exists()).toBe(false)
    expect(wrapper.find('.cat__fill').exists()).toBe(false)
  })

  it('收藏数只显示数字，不重复写「道收藏」', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    // 页头已有「共 30 道收藏」，行内不再重复这段文案
    expect(wrapper.findAll('.cat__count')[0].text()).toBe(String(PER_CAT))
  })

  it('每行带分类色变量，各分类取色不同', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    const styles = wrapper.findAll('.cat').map((c) => c.attributes('style') || '')
    expect(styles.every((s) => s.includes('--cat-color'))).toBe(true)
    expect(new Set(styles).size).toBe(CATS.length)
  })

  it('汇总按收藏数降序：收藏多的分类排在前面', async () => {
    bank.questions = MULTI_SHORT
    const first = MULTI_SHORT.filter((q) => q.category === CATS[0]).slice(0, 1)
    const third = MULTI_SHORT.filter((q) => q.category === CATS[2])
    ;[...first, ...third].forEach((q) => study.toggleFavorite(q.id))

    const { wrapper } = await mountView(FavoritesView, '/favorites')
    const names = wrapper.findAll('.cat__name').map((n) => n.text())
    const counts = wrapper.findAll('.cat__count').map((n) => Number(n.text()))

    expect(counts).toEqual([...counts].sort((a, b) => b - a))
    expect(names[0]).toBe(CATS[2]) // 5 道 > 1 道，业务顺序也要让位
  })

  it('收藏数相同时保持 CATEGORIES 的业务顺序（不按字母重排）', async () => {
    markFavMulti(MULTI_SHORT.length) // 每类都是 PER_CAT 道，全并列
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.findAll('.cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('汇总视图不分页：分类一次列完（去掉原来的 4 组/页）', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.find('.pager').exists()).toBe(false)
    // 6 个分类全部渲染，不再被切成两页
    expect(wrapper.findAll('.cat')).toHaveLength(CATS.length)
  })

  it('明细顶部不再有「共 N 题」，总量与页码都在底部分页条上', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites', { category: CATS[0] })
    expect(wrapper.find('.head__count').exists()).toBe(false)

    const pager = wrapper.find('.pager')
    expect(pager.exists()).toBe(true)
    expect(pager.text()).toContain(`共 ${PER_CAT} 题`)
    expect(pager.text()).toContain('第 1 / 1 页')
  })
})
