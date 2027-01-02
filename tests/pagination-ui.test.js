import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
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

/**
 * 展开汇总页的所有知识域（2027-01）。
 *
 * 汇总页改成「知识域可折叠、默认全部收起」之后，分类卡默认不在 DOM 里 ——
 * 凡是要断言 `.cat` / `.cat__name` / `.cat__count` 的用例都得先展开。
 *
 * 做成辅助函数而不是让每个用例自己点：折叠态本身有专门用例守着
 * （见「默认全部收起」那几条），这里只需要把页面恢复到「全展开」这个基准态。
 */
async function expandAllDomains(wrapper) {
  const heads = wrapper.findAll('.cat--domain')
  for (const h of heads) {
    if (h.attributes('aria-expanded') !== 'true') {
      await h.trigger('click')
    }
  }
  await flushPromises()
  await wrapper.vm.$nextTick()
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
    /**
     * 面板默认收起，展开后是 3×3 知识域网格。
     *
     * 这里点某个域的「全部」——它清掉具体分类但保留组，
     * 同样会触发 pushState → 页码必须重置为 1。
     */
    await wrapper.find('.fbar__head').trigger('click')
    await flushPromises()
    const cell = wrapper.findAll('.fbar__cell')[0]
    await cell.trigger('click')
    await flushPromises()
    // 按内容找，不按位置 —— 首位现在是「←」返回键
    const allChip = wrapper
      .findAll('.fbar__group--sub .chip')
      .find((c) => c.text().includes('全部'))
    expect(allChip, '找不到「全部」').toBeTruthy()
    await allChip.trigger('click')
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

  it('默认进入汇总视图：只出知识域，分类默认收起', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    /**
     * 2026-11：两页都改成「先进分类汇总，再点进某个分类看明细」。
     * 2027-01：汇总页再上一层知识域，且**默认全部收起** ——
     * 37 个分类全铺开要滑两三屏，收起后先看全貌再展开局部。
     *
     * 所以这里断言两件事：域都在、分类一个都还没渲染。
     */
    expect(wrapper.findAll('.cat--domain').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(0)
    expect(wrapper.findAll('.qcard')).toHaveLength(0)
  })

  it('点域标题展开该域的分类，再点一次收起', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')

    // 找一个确实有错题的域（夹具里 CATS 只覆盖 4 个域）
    const head = wrapper.findAll('.cat--domain')[0]
    expect(head.attributes('aria-expanded')).toBe('false')
    await head.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.cat--domain')[0].attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('.cat:not(.cat--domain)').length).toBeGreaterThan(0)
    // 箭头转 90° 表示已展开
    expect(wrapper.findAll('.cat__toggle--open').length).toBe(1)

    await head.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.cat--domain')[0].attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(0)
  })

  it('汇总顺序跟随 CATEGORIES', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('每格显示该分类的错题数与分类色', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    // 行内只写数字（「道错题」由页头统说，不再逐行重复）
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__count')[0].text()).toBe(String(PER_CAT))
    // 2026-12 改成两列网格后去掉了「查看」按钮，整格可点（见下一个用例）
    expect(wrapper.findAll('.cat__act')).toHaveLength(0)
  })

  it('点整格进入该分类的明细，只显示这一类的题', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper, router } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    // 分组后分类顺序变了，按名字找而不是按下标
    const target = wrapper.findAll('.cat:not(.cat--domain)').find((c) => c.text().includes(CATS[2]))
    expect(target, `找不到分类「${CATS[2]}」`).toBeTruthy()
    await target.trigger('click')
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
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(CATS.length)
  })

  /**
   * 汇总格改版（2026-12，两列网格）：
   * 每格 = 分类色圆点 + 分类名（分类色）+ 错题数（分类色），**整格可点**。
   *
   * 演进：比例横条 → 连对进度（理解偏差，已否掉）→ 单行 +「查看」按钮
   * → 两列网格、去掉按钮。用户反馈「高度太高，分类越多滑动成本越高」，
   * 两列后行数减半；横向只有一半宽，再塞按钮分类名就没地方了，
   * 于是改成整格可点（移动端本来也更好点）。
   */
  it('汇总格：圆点 + 名称 + 错题数，整格可点', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    const cats = wrapper.findAll('.cat:not(.cat--domain)')
    expect(cats).toHaveLength(CATS.length)
    for (const c of cats) {
      expect(c.find('.cat__dot').exists()).toBe(true)
      expect(c.find('.cat__name').exists()).toBe(true)
      expect(c.find('.cat__count').exists()).toBe(true)
    }
  })

  it('错题数只显示数字，不重复写「道错题」', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    // 页头已有「共 30 道错题」，行内不再重复这段文案
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__count')[0].text()).toBe(String(PER_CAT))
  })

  it('每行带分类色变量，各分类取色不同', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    const styles = wrapper.findAll('.cat:not(.cat--domain)').map((c) => c.attributes('style') || '')
    expect(styles.every((s) => s.includes('--cat-color'))).toBe(true)
    expect(new Set(styles).size).toBe(CATS.length)
  })

  it('圆点与数字用分类色，分类名用正常文本色', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    /**
     * 2026-12 用户要求「分类名字体改成正常色，和分类选择弹窗的一样」。
     *
     * 改之前三处全是分类色（圆点 / 名称 / 数字）。问题在于 12 个色相里
     * 有几个偏亮（黄、青），12.5px 正文长时间读会累，而且整格一个颜色
     * 也分不清「哪个是标识、哪个是要读的字」。
     *
     * 现在分类色只留在标识位上：圆点 + 左侧竖条 + 数字胶囊。
     * 名字回到 --c-text，与刷题页分类弹窗（.cat-chip__name）一致。
     */
    await expandAllDomains(wrapper)
    const first = wrapper.findAll('.cat:not(.cat--domain)')[0]
    expect(first.find('.cat__dot').exists()).toBe(true)
    expect(first.find('.cat__name').exists()).toBe(true)
    expect(first.find('.cat__count').exists()).toBe(true)

    // CSS 层面：名字声明为 --c-text，不再引用 --cat-color
    const css = readFileSync(
      resolve(process.cwd(), 'src/views/WrongView.vue'),
      'utf8',
    )
    const nameRule = css.match(/^\.cat__name\s*\{[^}]*\}/m)
    expect(nameRule).toBeTruthy()
    expect(nameRule[0]).toMatch(/color:\s*var\(--c-text\)/)
    expect(nameRule[0]).not.toMatch(/color:\s*var\(--cat-color/)

    // 数字胶囊仍然吃分类色 —— 那是标识位，不该跟着改
    const countRule = css.match(/^\.cat__count\s*\{[^}]*\}/m)
    expect(countRule[0]).toMatch(/color:\s*var\(--cat-color/)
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
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(0)
    expect(wrapper.find('.pager').exists()).toBe(false)
  })

  it('汇总视图里没有分页（分类数量有限，一屏能看完）', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    expect(wrapper.find('.pager').exists()).toBe(false)
  })

  /**
   * 汇总视图**按知识域分组、域内按错题数降序**（2027-01 用户确认）。
   *
   * 与 2026-12 那版「全局按数量降序」的区别：
   * - 域与域之间**不按数量重排** —— 位置稳定才有肌肉记忆，
   *   不会因为今天数据库错得多就整体跳到页面最上面；
   * - 域内仍按数量降序 —— 「同一块里欠得最多的那一类」自动浮上来。
   */
  it('汇总按知识域分组：域顺序固定，域内按错题数降序', async () => {
    bank.questions = MULTI_CHOICE
    // Linux 基础 与 网络基础 同属「基础与网络」；Nginx 在「Web 与中间件」
    const linux = MULTI_CHOICE.filter((q) => q.category === 'Linux 基础').slice(0, 3)
    const net = MULTI_CHOICE.filter((q) => q.category === '网络基础')
    const nginx = MULTI_CHOICE.filter((q) => q.category === 'Nginx')
    ;[...linux, ...net, ...nginx].forEach((q) => study.markUnknown(q.id))

    const { wrapper } = await mountView(WrongView, '/wrong')
    // 域顺序就是 CATEGORY_GROUPS 的声明顺序，与题量无关
    expect(wrapper.findAll('.cat--domain .cat__name').map((n) => n.text())).toEqual([
      '基础与网络',
      'Web 与中间件',
    ])

    await expandAllDomains(wrapper)
    const names = wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())
    // 域内降序：网络基础(5) 排在 Linux 基础(3) 前面
    expect(names.slice(0, 2)).toEqual(['网络基础', 'Linux 基础'])
    // 域间不按数量：Nginx 也是 5 道，但它的域在「基础与网络」之后
    expect(names[2]).toBe('Nginx')
  })

  it('域标题右侧显示该域的错题数汇总', async () => {
    bank.questions = MULTI_CHOICE
    const linux = MULTI_CHOICE.filter((q) => q.category === 'Linux 基础').slice(0, 3)
    const net = MULTI_CHOICE.filter((q) => q.category === '网络基础').slice(0, 2)
    ;[...linux, ...net].forEach((q) => study.markUnknown(q.id))

    const { wrapper } = await mountView(WrongView, '/wrong')
    const counts = wrapper.findAll('.cat--domain .cat__count').map((n) => Number(n.text()))
    expect(counts[0]).toBe(5) // 3 + 2，同属「基础与网络」
  })

  it('统计条带上知识域数（与题库页筛选栏同口径）', async () => {
    markWrongMulti(MULTI_CHOICE.length)
    const { wrapper } = await mountView(WrongView, '/wrong')
    const stats = wrapper.find('.stats').text()
    expect(stats).toContain('道错题')
    expect(stats).toContain('个分类')
    expect(stats).toContain('个知识域')
  })

  it('错题数相同时保持 CATEGORIES 的业务顺序（不按字母重排）', async () => {
    markWrongMulti(MULTI_CHOICE.length) // 每类都是 PER_CAT 道，全并列
    const { wrapper } = await mountView(WrongView, '/wrong')
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())).toEqual(CATS)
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

  it('默认进入汇总视图：只出知识域，分类默认收起', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    // 2027-01：汇总页上一层知识域，且默认全部收起（先看全貌，再展开局部）
    expect(wrapper.findAll('.cat--domain').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(0)
    expect(wrapper.findAll('.qcard')).toHaveLength(0)
  })

  it('点域标题展开该域的分类，再点一次收起', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')

    const head = wrapper.findAll('.cat--domain')[0]
    expect(head.attributes('aria-expanded')).toBe('false')
    await head.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.cat--domain')[0].attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('.cat:not(.cat--domain)').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.cat__toggle--open').length).toBe(1)

    await head.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(0)
  })

  it('汇总顺序跟随 CATEGORIES', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('分类名用正常文本色，分类色只留给圆点/竖条/数字', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    // 结构没变：圆点、名字、数字三件套都还在
    const first = wrapper.findAll('.cat:not(.cat--domain)')[0]
    expect(first.find('.cat__dot').exists()).toBe(true)
    expect(first.find('.cat__name').exists()).toBe(true)
    expect(first.find('.cat__count').exists()).toBe(true)

    // 名字改回 --c-text（与错题本、刷题弹窗一致）
    const css = readFileSync(
      resolve(process.cwd(), 'src/views/FavoritesView.vue'),
      'utf8',
    )
    const nameRule = css.match(/^\.cat__name\s*\{[^}]*\}/m)
    expect(nameRule).toBeTruthy()
    expect(nameRule[0]).toMatch(/color:\s*var\(--c-text\)/)
    expect(nameRule[0]).not.toMatch(/color:\s*var\(--cat-color/)

    // 数字胶囊仍是分类色
    const countRule = css.match(/^\.cat__count\s*\{[^}]*\}/m)
    expect(countRule[0]).toMatch(/color:\s*var\(--cat-color/)
  })

  it('点整格进入该分类明细', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper, router } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    // 分组后分类顺序变了，按名字找而不是按下标
    const target = wrapper.findAll('.cat:not(.cat--domain)').find((c) => c.text().includes(CATS[1]))
    expect(target, `找不到分类「${CATS[1]}」`).toBeTruthy()
    await target.trigger('click')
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
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(CATS.length)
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
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(1) // 3 题都在 Linux 基础 一类的场景下
  })

  /**
   * 2026-12 收藏页与错题本对齐：两列网格、按收藏数降序、明细接分页。
   * 两页结构一致，靠颜色区分（错题本红 / 收藏金）。
   */
  it('汇总格：圆点 + 名称 + 收藏数，整格可点', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    const first = wrapper.findAll('.cat:not(.cat--domain)')[0]
    expect(first.find('.cat__dot').exists()).toBe(true)
    expect(first.find('.cat__name').exists()).toBe(true)
    expect(first.find('.cat__count').exists()).toBe(true)
    // 「查看」按钮随两列改版删除，整格可点
    expect(first.find('.cat__act').exists()).toBe(false)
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

  /**
   * 两列网格（2026-12）。
   *
   * 用户反馈：「错题本和我的收藏分类页面排版是好看的，但高度还是太高了，
   * 涉及的分类越多，移动端滑动成本越高」。
   *
   * 单列时 32 个分类 = 32 行 × 40px + 间距 ≈ 1623px，移动端要滑 2 屏多。
   * 改成两列后行数减半，实测列表 1623px → 706px、整页 1726px → 844px（正好一屏）。
   *
   * 这里断言的是 **CSS 源码里的布局声明**，不是 DOM 结构 ——
   * 单列时 `.cat` 也是 32 个、class 一个不差，能区分两种布局的只有列数。
   * jsdom 不做 grid 布局计算，所以没法断言渲染后每行几个，
   * 退一步直接校验「声明的确写成两列」，至少能在有人把 grid 改回单列时变红。
   */
  it.each([
    ['FavoritesView', 'favorites'],
    ['WrongView', 'wrong'],
  ])('%s 每格是独立卡片外框（不再用容器缝隙当网格线）', async (view) => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(resolve(process.cwd(), 'src/views', `${view}.vue`), 'utf8')

    // 2026-12：用户要求「给我的收藏和错题本也做这个外框样」，
    // 对齐刷题页分类选择器（`.cat-chip`）的独立卡片风格。
    //
    // 早先是「一张大表 + `gap: 1px` 缝隙透出容器底色当网格线」，
    // 配套还要一个 `:has()` 守卫的 `::after` 填充格去补奇数时的空槽。
    // 改成每格自带描边后，这些全部多余 —— 留着反而叠出双重边框。
    //
    // jsdom 不算布局，只能断言 CSS 源码里的声明。

    // 每格要有完整的卡片外框三件套 + 左侧分类色竖条
    const cat = src.match(/^\.cat\s*\{[^}]*\}/m)
    expect(cat, `${view} 里找不到 .cat 规则`).toBeTruthy()
    expect(cat[0]).toMatch(/border-radius:/)
    expect(cat[0]).toMatch(/border:\s*1px solid var\(--glass-border\)/)
    expect(cat[0]).toMatch(/border-left:\s*3px solid var\(--cat-color/)
    expect(cat[0]).toMatch(/box-shadow:/)

    // 容器退回纯网格：不再有底色/描边/阴影，也不再 overflow: hidden 切掉阴影
    const block = src.match(/\.list\.list--cats\s*\{[^}]*\}/)
    expect(block, `${view} 里找不到 .list.list--cats 规则`).toBeTruthy()
    expect(block[0]).not.toMatch(/background:/)
    expect(block[0]).not.toMatch(/box-shadow:/)
    expect(block[0]).not.toMatch(/overflow:/)
    // 缝隙必须大于 1px，否则卡片描边会贴在一起、阴影也没地方落
    const gap = block[0].match(/gap:\s*(\d+)px/)
    expect(gap, `${view} 的 gap 应写成像素值`).toBeTruthy()
    expect(Number(gap[1])).toBeGreaterThan(1)

    // 旧的填充格必须彻底移除（否则会多出一块无描边的色块）
    expect(src).not.toMatch(/\.list--cats:has\([^)]*\)::after/)

    // 横跨两列的旧方案也不许复活
    expect(src).not.toMatch(/grid-column:\s*span 2\s*;/)
  })

  it.each([
    ['FavoritesView', 'favorites'],
    ['WrongView', 'wrong'],
  ])('%s 的分类汇总声明为两列网格', async (view) => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    // vitest 的根是项目根目录；不用 import.meta.url（在 jsdom 环境下会解析错）
    const src = readFileSync(resolve(process.cwd(), 'src/views', `${view}.vue`), 'utf8')
    const block = src.match(/\.list\.list--cats\s*\{[^}]*\}/)
    expect(block, `${view} 里找不到 .list.list--cats 规则`).toBeTruthy()
    expect(block[0]).toContain('display: grid')
    expect(block[0]).toMatch(/grid-template-columns:\s*repeat\(2,/)
  })

  it('收藏数只显示数字，不重复写「道收藏」', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    // 页头已有「共 30 道收藏」，行内不再重复这段文案
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__count')[0].text()).toBe(String(PER_CAT))
  })

  it('每行带分类色变量，各分类取色不同', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    const styles = wrapper.findAll('.cat:not(.cat--domain)').map((c) => c.attributes('style') || '')
    expect(styles.every((s) => s.includes('--cat-color'))).toBe(true)
    expect(new Set(styles).size).toBe(CATS.length)
  })

  /**
   * 汇总视图**按知识域分组、域内按收藏数降序**（2027-01 用户确认）。
   *
   * 与 2026-12 那版「全局按数量降序」的区别：
   * - 域与域之间**不按数量重排** —— 位置稳定才有肌肉记忆；
   * - 域内仍按数量降序 —— 「同一块里收得最多的那一类」自动浮上来。
   */
  it('汇总按知识域分组：域顺序固定，域内按收藏数降序', async () => {
    bank.questions = MULTI_SHORT
    // Linux 基础 与 网络基础 同属「基础与网络」；Nginx 在「Web 与中间件」
    const linux = MULTI_SHORT.filter((q) => q.category === 'Linux 基础').slice(0, 1)
    const net = MULTI_SHORT.filter((q) => q.category === '网络基础')
    const nginx = MULTI_SHORT.filter((q) => q.category === 'Nginx')
    ;[...linux, ...net, ...nginx].forEach((q) => study.toggleFavorite(q.id))

    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.findAll('.cat--domain .cat__name').map((n) => n.text())).toEqual([
      '基础与网络',
      'Web 与中间件',
    ])

    await expandAllDomains(wrapper)
    const names = wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())
    // 域内降序：网络基础(5) 排在 Linux 基础(1) 前面
    expect(names.slice(0, 2)).toEqual(['网络基础', 'Linux 基础'])
    // 域间不按数量：Nginx 也是 5 道，但它的域在「基础与网络」之后
    expect(names[2]).toBe('Nginx')
  })

  it('域标题右侧显示该域的收藏数汇总，统计条带知识域数', async () => {
    bank.questions = MULTI_SHORT
    const linux = MULTI_SHORT.filter((q) => q.category === 'Linux 基础').slice(0, 1)
    const net = MULTI_SHORT.filter((q) => q.category === '网络基础').slice(0, 2)
    ;[...linux, ...net].forEach((q) => study.toggleFavorite(q.id))

    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.findAll('.cat--domain .cat__count').map((n) => Number(n.text()))[0]).toBe(3)
    const stats = wrapper.find('.stats').text()
    expect(stats).toContain('道收藏')
    expect(stats).toContain('个分类')
    expect(stats).toContain('个知识域')
  })

  it('收藏数相同时保持 CATEGORIES 的业务顺序（不按字母重排）', async () => {
    markFavMulti(MULTI_SHORT.length) // 每类都是 PER_CAT 道，全并列
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    await expandAllDomains(wrapper)
    expect(wrapper.findAll('.cat:not(.cat--domain) .cat__name').map((n) => n.text())).toEqual(CATS)
  })

  it('汇总视图不分页：分类一次列完（去掉原来的 4 组/页）', async () => {
    markFavMulti(MULTI_SHORT.length)
    const { wrapper } = await mountView(FavoritesView, '/favorites')
    expect(wrapper.find('.pager').exists()).toBe(false)
    await expandAllDomains(wrapper)
    // 6 个分类全部渲染，不再被切成两页
    expect(wrapper.findAll('.cat:not(.cat--domain)')).toHaveLength(CATS.length)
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
