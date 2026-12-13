import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import BankView from '@/views/BankView.vue'
import QuestionView from '@/views/QuestionView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { STATUS } from '@/utils/constants'

/** 夹具使用真实分类名，与 constants.js 的 10 个枚举一致 */
const FIXTURE = [
  { id: 1, category: 'Linux 基础', difficulty: '简单', question: 'tcp handshake?', answer: 'three way', tags: ['网络', 'tcp'], frequency: '高频' },
  { id: 2, category: 'Linux 基础', difficulty: '中等', question: 'redis cache?', answer: 'eviction', tags: ['缓存'], frequency: '中频' },
  { id: 3, category: 'MySQL', difficulty: '困难', question: 'mysql index?', answer: 'B+ tree', tags: ['DB'], frequency: '高频' },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/bank', component: BankView },
      { path: '/question/:id', component: QuestionView },
    ],
  })
}

let pinia

beforeEach(() => {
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
  // 防止 fake timers 泄漏到后续用例导致挂死
  vi.useRealTimers()
})

async function mountBank(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/bank', query })
  await router.isReady()
  const wrapper = mount(BankView, { global: { plugins: [pinia, router] } })
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

async function mountDetail(id = 1, query = {}) {
  const router = makeRouter()
  await router.push({ path: `/question/${id}`, query })
  await router.isReady()
  const wrapper = mount(QuestionView, { global: { plugins: [pinia, router] } })
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/** 找分类 Tab 中指定文字的那一项 */
function categoryTab(wrapper, label) {
  return wrapper
    .findAll('nav[aria-label="分类筛选"] .chip')
    .find((c) => c.text().startsWith(label))
}

describe('题库页 · 渲染', () => {
  it('默认展示全部题目', async () => {
    const { wrapper } = await mountBank()
    expect(wrapper.findAll('.qcard')).toHaveLength(3)
    expect(wrapper.text()).toContain('共 3 题')
  })

  it('分类 Tab = 全部 + 题库中实际存在的分类', async () => {
    const { wrapper } = await mountBank()
    /**
     * 2026-12：分类折叠阈值改为 1（折叠态只显示「全部 + 1 个」），
     * 所以要先展开才能看到全部分类。
     */
    await wrapper.find('.bank-cats__more').trigger('click')
    await wrapper.vm.$nextTick()

    const tabs = wrapper.findAll('nav[aria-label="分类筛选"] .chip')
    // 夹具只有 Linux 基础 与 MySQL 两个分类
    expect(tabs).toHaveLength(3)
    expect(tabs[0].text()).toContain('全部')
    expect(tabs[1].text()).toContain('Linux 基础')
    expect(tabs[2].text()).toContain('MySQL')
  })

  it('分类 Tab 显示题量角标', async () => {
    const { wrapper } = await mountBank()
    expect(categoryTab(wrapper, 'Linux 基础').text()).toContain('2')
  })

  it('频率筛选含重置按钮（有筛选时）', async () => {
    const { wrapper } = await mountBank({ category: 'Linux 基础' })
    expect(wrapper.find('.chip--reset').exists()).toBe(true)
  })

  it('无筛选时不显示重置按钮', async () => {
    const { wrapper } = await mountBank()
    expect(wrapper.find('.chip--reset').exists()).toBe(false)
  })
})

describe('题库页 · URL 筛选态', () => {
  it('URL 带分类时只显示该分类', async () => {
    const { wrapper } = await mountBank({ category: 'Linux 基础' })
    expect(wrapper.findAll('.qcard')).toHaveLength(2)
    expect(wrapper.text()).toContain('筛选出 2 题')
  })

  it('URL 带关键词时过滤', async () => {
    const { wrapper } = await mountBank({ q: 'mysql' })
    expect(wrapper.findAll('.qcard')).toHaveLength(1)
  })

  it('URL 非法分类值被忽略，退回全部', async () => {
    const { wrapper } = await mountBank({ category: '不存在的分类' })
    expect(wrapper.findAll('.qcard')).toHaveLength(3)
  })

  it('点击分类写入 URL', async () => {
    const { wrapper, router } = await mountBank()
    await categoryTab(wrapper, 'Linux 基础').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.category).toBe('Linux 基础')
  })

  it('再次点击同一分类可取消筛选', async () => {
    const { wrapper, router } = await mountBank({ category: 'Linux 基础' })
    await categoryTab(wrapper, 'Linux 基础').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.category).toBeUndefined()
  })

  it('点击「全部」清空分类但保留关键词', async () => {
    const { wrapper, router } = await mountBank({ category: 'MySQL', q: 'mysql' })
    await wrapper.findAll('nav[aria-label="分类筛选"] .chip')[0].trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.category).toBeUndefined()
    expect(router.currentRoute.value.query.q).toBe('mysql')
  })

  it('重置按钮清空全部筛选', async () => {
    const { wrapper, router } = await mountBank({ category: 'MySQL', q: 'redis' })
    await wrapper.find('.chip--reset').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query).toEqual({})
  })
})

describe('题库页 · 搜索防抖', () => {
  it('输入后 300ms 内不更新 URL，到期后更新', async () => {
    const { wrapper, router } = await mountBank()
    vi.useFakeTimers()
    try {
      await wrapper.find('.search__input').setValue('mysql')

      await vi.advanceTimersByTimeAsync(200)
      expect(router.currentRoute.value.query.q).toBeUndefined()

      await vi.advanceTimersByTimeAsync(150)
      await router.isReady()
      expect(router.currentRoute.value.query.q).toBe('mysql')
    } finally {
      vi.useRealTimers()
    }
  })

  it('点击清空按钮立即清空关键词', async () => {
    const { wrapper, router } = await mountBank({ q: 'mysql' })
    await wrapper.find('.search__clear').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.q).toBeUndefined()
  })

  it('URL 关键词回显到输入框', async () => {
    const { wrapper } = await mountBank({ q: 'redis' })
    expect(wrapper.find('.search__input').element.value).toBe('redis')
  })
})

describe('题库页 · 三态', () => {
  it('无匹配结果时显示空状态与重置入口', async () => {
    const { wrapper } = await mountBank({ q: 'zzzz-not-exist' })
    expect(wrapper.text()).toContain('没有匹配的题目')
    expect(wrapper.text()).toContain('重置筛选')
  })

  it('加载失败显示重试按钮', async () => {
    useBankStore().error = '网络异常，无法加载题库'
    const { wrapper } = await mountBank()
    expect(wrapper.text()).toContain('题库加载失败')
    expect(wrapper.text()).toContain('重试')
  })

  it('loading 时显示骨架屏', async () => {
    useBankStore().loading = true
    const { wrapper } = await mountBank()
    expect(wrapper.findAll('.skeleton')).toHaveLength(5)
  })
})

describe('详情页 · 折叠答案', () => {
  it('默认折叠，aria-expanded 为 false', async () => {
    const { wrapper } = await mountDetail()
    expect(wrapper.find('.answer-toggle').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.answer').classes()).not.toContain('answer--open')
  })

  it('点击展开后 aria-expanded 为 true 且答案可见', async () => {
    const { wrapper } = await mountDetail()
    await wrapper.find('.answer-toggle').trigger('click')
    expect(wrapper.find('.answer-toggle').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.answer').classes()).toContain('answer--open')
    // 答案改由 AnswerText 渲染（.ans-block），不再用 pre.pre-text
    expect(wrapper.find('.ans-block').text()).toContain('three way')
  })

  it('再次点击收起', async () => {
    const { wrapper } = await mountDetail()
    await wrapper.find('.answer-toggle').trigger('click')
    await wrapper.find('.answer-toggle').trigger('click')
    expect(wrapper.find('.answer').classes()).not.toContain('answer--open')
  })
})

describe('详情页 · 自评与收藏', () => {
  it('点击「会」只写入一次记录（times 加 1）', async () => {
    const { wrapper } = await mountDetail()
    const study = useStudyStore()
    await wrapper.findAll('.actions__btn')[1].trigger('click')
    expect(study.recordOf(1).status).toBe(STATUS.KNOW)
    expect(study.recordOf(1).times).toBe(1)
  })

  it('点击「不会」写入 unknown', async () => {
    const { wrapper } = await mountDetail()
    await wrapper.findAll('.actions__btn')[0].trigger('click')
    expect(useStudyStore().recordOf(1).status).toBe(STATUS.UNKNOWN)
  })

  it('已自评状态显示在提示行', async () => {
    useStudyStore().markKnow(1)
    const { wrapper } = await mountDetail()
    expect(wrapper.find('.status-hint').text()).toContain('已标记为「会」')
  })

  it('未自评显示「尚未自评」', async () => {
    const { wrapper } = await mountDetail()
    expect(wrapper.find('.status-hint').text()).toContain('尚未自评')
  })

  it('收藏按钮切换状态，与 store 一致', async () => {
    const { wrapper } = await mountDetail()
    const study = useStudyStore()
    expect(wrapper.find('.detail__star').attributes('aria-pressed')).toBe('false')

    await wrapper.find('.detail__star').trigger('click')
    expect(study.isFavorite(1)).toBe(true)
    expect(wrapper.find('.detail__star').attributes('aria-pressed')).toBe('true')

    await wrapper.find('.detail__star').trigger('click')
    expect(study.isFavorite(1)).toBe(false)
  })

  it('标签带 # 前缀渲染', async () => {
    const { wrapper } = await mountDetail()
    expect(wrapper.findAll('.detail__tag').map((t) => t.text())).toEqual(['#网络', '#tcp'])
  })

  it('不存在的 id 显示「题目不存在」', async () => {
    const { wrapper } = await mountDetail(999)
    expect(wrapper.text()).toContain('题目不存在')
  })
})

describe('详情页 · 翻题（改为左右滑动）', () => {
  it('不再渲染「上一题 / 下一题」按钮', async () => {
    const { wrapper } = await mountDetail(1)
    expect(wrapper.findAll('.pager__btn')).toHaveLength(0)
    expect(wrapper.find('.pager').exists()).toBe(false)
    // 滑动提示里含「上一题」字样，但那是提示而非按钮
    expect(wrapper.find('.swipe-hint').exists()).toBe(true)
    expect(wrapper.findAll('button').filter((b) => b.text().includes('上一题'))).toHaveLength(0)
  })

  it('提供滑动切题的舞台，并给出滑动提示', async () => {
    const { wrapper } = await mountDetail(1)
    expect(wrapper.find('.stage').exists()).toBe(true)
    expect(wrapper.find('.swipe-hint').text()).toContain('左右滑动')
  })

  it('舞台及其子孙都设了 touch-action: pan-y（否则移动端横向手势会被吞掉）', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/QuestionView.vue'), 'utf8')
    // `.stage` 与 `.stage *` 各自一条规则
    expect(src).toMatch(/\.stage \{[\s\S]*?touch-action:\s*pan-y/)
    expect(src).toMatch(/\.stage \* \{\s*touch-action:\s*pan-y/)
  })

  it('舞台撑满剩余高度，滑动区域不止卡片那一小块', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/QuestionView.vue'), 'utf8')
    /**
     * 用户反馈：从错题本/收藏进详情页后，左右滑动只有卡片那一小块可用。
     *
     * 根因是详情页的 `.stage` 只写了 `touch-action`、**没有布局**，
     * 高度由内容撑开；而刷题页的 `.stage` 有 `flex: 1`，所以那边一直正常。
     *
     * 两处都要断言：
     * ① `.stage` 自身是 `flex: 1`（撑满剩余高度）
     * ② 外层 `.page` 带 `page--fill`（否则 flex 链断在父级，`flex: 1` 也无效）
     */
    expect(src).toMatch(/\.stage \{[\s\S]*?flex:\s*1/)
    expect(src).toMatch(/class="page[^"]*page--fill/)
  })

  it('边界处不越界：第一题没有上一题，最后一题没有下一题', async () => {
    const { wrapper: first } = await mountDetail(1)
    const { wrapper: last } = await mountDetail(3)
    // 通过源码约束确认两端做了判空（滑动回调里 go(null) 不会跳转）
    const src = readFileSync(resolve(process.cwd(), 'src/views/QuestionView.vue'), 'utf8')
    expect(src).toMatch(/onLeft:\s*\(\)\s*=>\s*go\(nextQuestion\.value\)/)
    expect(src).toMatch(/onRight:\s*\(\)\s*=>\s*go\(prevQuestion\.value\)/)
    /**
     * 2026-11：判空后不再静默 `return`，而是调用 `flashBoundaryHint()` 闪一条提示。
     * 早先界面对越界毫无反应，用户会以为手势失灵。
     */
    expect(src).toMatch(/if \(!q\) \{[\s\S]*?flashBoundaryHint\(\)[\s\S]*?return/)
    /**
     * 切题必须保留返回目标。
     *
     * 2026-12 起 `go()` 里不再引用 `backTo.value` —— `backTo` 现在可能带
     * 筛选查询串（`/bank?category=…`），整串塞进 `from` 会过不了白名单校验。
     * 改为：`from` 传裸路径，筛选状态另走 `backQuery`。
     * 因此断言从「出现 backTo.value」改为「同时透传 from 与 backQuery」。
     */
    expect(src).toMatch(/params\.set\('from', from\)/)
    expect(src).toMatch(/params\.set\('backQuery', backQuery\)/)
    expect(first.find('.stage').exists()).toBe(true)
    expect(last.find('.stage').exists()).toBe(true)
  })

  it('划到边界时给出「已经是最后一题 / 第一题」的提示', async () => {
    // 中间题：往上往下都有，不该出边界提示
    const { wrapper: mid } = await mountDetail(2)
    expect(mid.vm.boundaryHint).toBe('')
    // 最后一题继续往后滑 → 提示「已经是最后一题」
    const { wrapper: last } = await mountDetail(3)
    last.vm.go(last.vm.nextQuestion) // nextQuestion 为 null
    await last.vm.$nextTick()
    expect(last.vm.boundaryHint).toBe('已经是最后一题')
    // 第一题继续往前滑 → 提示「已经是第一题」
    const { wrapper: first } = await mountDetail(1)
    first.vm.go(first.vm.prevQuestion) // prevQuestion 为 null
    await first.vm.$nextTick()
    expect(first.vm.boundaryHint).toBe('已经是第一题')
  })
})


describe('详情页 · 答案默认展开状态', () => {
  /**
   * **从收藏进详情 → 答案默认展开**。
   *
   * 收藏的定位是「留一道值得反复看的题」，用户进来是要回顾内容，
   * 不该再点一次「展开参考答案」。
   *
   * 其他入口（题库 / 首页每日一记）保持折叠 ——
   * 那里是做题 / 浏览场景，尤其每日一记要先想一想再看答案。
   */
  it('从收藏进详情，答案默认展开', async () => {
    const { wrapper } = await mountDetail(1, { from: '/favorites' })
    expect(wrapper.vm.expanded).toBe(true)
    expect(wrapper.find('.answer').classes()).toContain('answer--open')
  })

  it('从题库 / 首页进详情，答案默认折叠', async () => {
    const { wrapper: fromBank } = await mountDetail(1, { from: '/bank' })
    expect(fromBank.vm.expanded).toBe(false)
    expect(fromBank.find('.answer').classes()).not.toContain('answer--open')

    const { wrapper: fromHome } = await mountDetail(1, { from: '/' })
    expect(fromHome.vm.expanded).toBe(false)
  })

  it('收藏场景下切题仍保持展开（不必每题都点一次）', async () => {
    const { wrapper, router } = await mountDetail(1, { from: '/favorites' })
    expect(wrapper.vm.expanded).toBe(true)

    await router.push({ path: '/question/2', query: { from: '/favorites' } })
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.expanded).toBe(true)
  })

  it('非收藏场景切题会收起（避免边翻边看答案）', async () => {
    const { wrapper, router } = await mountDetail(1, { from: '/bank' })
    wrapper.vm.expanded = true
    await wrapper.vm.$nextTick()

    await router.push({ path: '/question/2', query: { from: '/bank' } })
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.expanded).toBe(false)
  })
})

