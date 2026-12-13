import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import QuestionView from '@/views/QuestionView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'

/**
 * 题目详情页的「返回」应该**回到进来的那一页**，而不是一律回题库。
 *
 * 用户明确报过：从首页「每日一题」点进详情，点返回却跳到了题库页。
 *
 * 实现约定：入口页跳转时带 `?from=<路径>`，详情页只接受白名单内的值。
 */

const FIXTURE = [
  {
    id: 1,
    type: 'short',
    category: 'Linux 基础',
    difficulty: '简单',
    question: 'q1',
    answer: 'a1',
    tags: ['t'],
    frequency: '高频',
  },
]

let pinia
let mounted

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/bank', component: { template: '<div/>' } },
      { path: '/favorites', component: { template: '<div/>' } },
      { path: '/wrong', component: { template: '<div/>' } },
      { path: '/me', component: { template: '<div/>' } },
      { path: '/question/:id', component: QuestionView },
    ],
  })
}

async function mountDetail(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/question/1', query })
  await router.isReady()
  const wrapper = mount(QuestionView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted = wrapper
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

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
  if (mounted) {
    mounted.unmount()
    mounted = null
  }
  document.body.innerHTML = ''
})

describe('详情页 · 返回来源', () => {
  it.each([
    ['/', '从首页每日一题进来'],
    ['/bank', '从题库进来'],
    ['/favorites', '从收藏进来'],
    ['/wrong', '从错题本进来'],
    ['/me', '从我的进来'],
  ])('from=%s 时点返回真的跳到该页（%s）', async (from) => {
    const { wrapper, router } = await mountDetail({ from })
    const back = wrapper.find('[aria-label="返回"]')
    expect(back.exists()).toBe(true)

    await back.trigger('click')
    await flushPromises()
    // 核心断言：返回目标就是来路，而不是一律 /bank
    expect(router.currentRoute.value.path).toBe(from)
  })

  it('不带 from 时走浏览器历史回退（backTo 为空）', async () => {
    const { wrapper } = await mountDetail({})
    expect(wrapper.find('.stage').exists()).toBe(true)
  })

  describe('回来时还原筛选状态（backQuery）', () => {
    it('backQuery 里的筛选条件被拼回返回目标', async () => {
      const { wrapper, router } = await mountDetail({
        from: '/bank',
        backQuery: 'category=Linux 基础&type=single&page=2',
      })
      const back = wrapper.find('[aria-label="返回"]')
      await back.trigger('click')
      await flushPromises()

      const r = router.currentRoute.value
      expect(r.path).toBe('/bank')
      // 关键词断言：筛选与页码都要回来，不能只剩裸 /bank
      expect(r.query.category).toBe('Linux 基础')
      expect(r.query.type).toBe('single')
      expect(r.query.page).toBe('2')
    })

    it('没带 backQuery 时返回裸路径，不多出空参数', async () => {
      const { wrapper, router } = await mountDetail({ from: '/bank' })
      await wrapper.find('[aria-label="返回"]').trigger('click')
      await flushPromises()

      const r = router.currentRoute.value
      expect(r.path).toBe('/bank')
      expect(Object.keys(r.query)).toHaveLength(0)
    })

    it('非法枚举值被丢弃，不会注入到 URL', async () => {
      const { wrapper, router } = await mountDetail({
        from: '/bank',
        backQuery: 'category=不存在的分类&type=single&evil=1',
      })
      await wrapper.find('[aria-label="返回"]').trigger('click')
      await flushPromises()

      const r = router.currentRoute.value
      expect(r.query.category).toBeUndefined()
      expect(r.query.evil).toBeUndefined()
      // 合法项仍保留
      expect(r.query.type).toBe('single')
    })

    /**
     * 五个维度**全都要**能还原。
     *
     * 这条是回归测试：`FREQUENCIES` / `DIFFICULTIES` 是字符串数组，
     * 若误写成 `.map(x => x.value)` 会得到 `[undefined, ...]`，
     * `includes()` 永远 false —— 频率与难度被**静默丢弃**，
     * 且不报错、界面也不提示，只有点返回时才发现少了两项筛选。
     */
    it('五个维度的筛选全部还原', async () => {
      const { wrapper, router } = await mountDetail({
        from: '/bank',
        backQuery:
          'category=Linux 基础&type=multiple&dimension=排查&frequency=低频&difficulty=中等&page=3',
      })
      await wrapper.find('[aria-label="返回"]').trigger('click')
      await flushPromises()

      const r = router.currentRoute.value
      expect(r.path).toBe('/bank')
      expect(r.query.category).toBe('Linux 基础')
      expect(r.query.type).toBe('multiple')
      expect(r.query.dimension).toBe('排查')
      // 这两项最容易因为形状写错而丢失
      expect(r.query.frequency).toBe('低频')
      expect(r.query.difficulty).toBe('中等')
      expect(r.query.page).toBe('3')
    })

    it('page=1 不写进 URL（第 1 页是默认值，URL 保持干净）', async () => {
      const { wrapper, router } = await mountDetail({
        from: '/bank',
        backQuery: 'category=Linux 基础&page=1',
      })
      await wrapper.find('[aria-label="返回"]').trigger('click')
      await flushPromises()

      const r = router.currentRoute.value
      expect(r.query.category).toBe('Linux 基础')
      expect(r.query.page).toBeUndefined()
    })

    it('backQuery 不能把返回目标改成白名单外的页面', async () => {
      const { wrapper, router } = await mountDetail({
        from: 'https://evil.example.com',
        backQuery: 'category=Linux 基础',
      })
      await wrapper.find('[aria-label="返回"]').trigger('click')
      await flushPromises()
      // from 不在白名单 → backTo 为空 → 走 router.back()，不会跳到外站
      expect(router.currentRoute.value.path).not.toContain('evil')
    })
  })

  it('from 不在白名单时被忽略，不会变成任意跳转', async () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/QuestionView.vue'), 'utf8')
    // 白名单校验必须在源码里
    expect(src).toMatch(/FROM_ROUTES/)
    expect(src).toMatch(/FROM_ROUTES\.includes\(from\)/)
  })

  it('首页每日一题跳转时带上 from=/ 与 scope=daily', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/HomeView.vue'), 'utf8')
    /**
     * 2026-11 修复：早先只带 `from=/`，详情页 Fallback 到全库，
     * 于是「每日一记」这一道题还能左右滑动切到别的题目。
     * 现在额外带 `scope=daily`，详情页据此把列表收敛成单元素。
     *
     * 形如 router.push(`/question/${daily.value.id}?scope=daily&from=/`)
     */
    expect(src).toContain('scope=daily')
    expect(src).toContain('from=/')
    expect(src).toMatch(/\?scope=daily&from=\//)
  })

  it('三个列表页都把自己的路径作为 from 传给卡片', () => {
    const cases = [
      ['src/views/BankView.vue', '/bank'],
      ['src/views/FavoritesView.vue', '/favorites'],
      ['src/views/WrongView.vue', '/wrong'],
    ]
    for (const [file, from] of cases) {
      const src = readFileSync(resolve(process.cwd(), file), 'utf8')
      expect(src).toContain(`from="${from}"`)
    }
  })

  it('卡片组件把 from（以及滑动范围 scope/category）透传到详情页 URL', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/QuestionCard.vue'), 'utf8')
    /**
     * 2026-11：改用 URLSearchParams 拼参数（原来手写 `?from=xxx` + encodeURIComponent）。
     *
     * 同时新增 scope/category —— 从错题本/收藏进详情页时，
     * 左右滑动要**限定在那一批题**里，不能再按全库切（用户报过这个 bug）。
     */
    expect(src).toMatch(/from/)
    expect(src).toMatch(/URLSearchParams/)
    expect(src).toMatch(/scope/)
    expect(src).toMatch(/category/)
  })
})

describe('每日一记 · scope=daily 收敛为单题（回归）', () => {
  /**
   * 2026-11 Bug：用户反馈「每日一记不就每天一题么，怎么还能左右滑动切题」。
   *
   * 根因：首页入口只带 `from=/`，详情页的 `scopedList` 只认
   * `scope=wrong|favorites`，其它一律回落到全库 `bank.questions` ——
   * 于是这一道「每日一记」能滑到全库任意题目。
   *
   * 修法：新增 `scope=daily`，详情页据此把列表收敛成 `[当前题]`。
   */
  const src = () => readFileSync(resolve(process.cwd(), 'src/views/QuestionView.vue'), 'utf8')

  it('详情页识别 scope=daily 并返回单元素列表', () => {
    const code = src()
    expect(code).toContain("scope === 'daily'")
    // 必须是返回单元素数组，不能返回空数组（会让 index=-1、进度显示异常）
    expect(code).toMatch(/scope === .daily.\) return question\.value \? \[question\.value\] : \[\]/)
  })

  it('切题时保留 scope=daily（防止滑走后范围变回全库）', () => {
    const code = src()
    const goBody = code.slice(code.indexOf('function go('), code.indexOf('const statusText'))
    expect(goBody).toContain("scope === 'daily'")
  })

  it('首页入口必须同时带 scope=daily 与 from=/', () => {
    const home = readFileSync(resolve(process.cwd(), 'src/views/HomeView.vue'), 'utf8')
    expect(home).toMatch(/\?scope=daily&from=\//)
  })
})
