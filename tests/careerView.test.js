import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import CareerView from '@/views/CareerView.vue'
import MeView from '@/views/MeView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { CAREER_PATHS } from '@/utils/careerPath'

/**
 * 岗位方向专题页（roadmap #11）。
 *
 * 守的是「用户能不能顺着这个页面真的动起来」：
 * 列表进得去详情、详情点分类能去练、进度数字跟着刷题记录变。
 * 统计口径（rate 是 0–100）在 `careerPath.test.js` 里守，这里不重复。
 */

const mk = (id, category) => ({
  id,
  type: 'single',
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `题目 ${id}`,
  answer: ['A'],
  options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
  explanation: '解析文本够长了吧',
  tags: ['原理'],
})

/** 夹具：Kubernetes 6 题 + Redis 4 题 + 一个不在任何路径里的分类 */
const FIXTURE = [
  ...Array.from({ length: 6 }, (_, i) => mk(i + 1, 'Kubernetes')),
  ...Array.from({ length: 4 }, (_, i) => mk(i + 11, 'Redis')),
  mk(21, '不在路径里的分类'),
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: MeView },
      { path: '/me', component: MeView },
      { path: '/career', component: CareerView },
      { path: '/practice', component: MeView },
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
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  bank.load = () => Promise.resolve(FIXTURE)
  study = useStudyStore()
})

async function mountCareer(query = {}) {
  const router = makeRouter()
  await router.push({ path: '/career', query })
  await router.isReady()
  const wrapper = mount(CareerView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

describe('岗位方向 · 列表页', () => {
  it('列出全部 5 个岗位方向', async () => {
    const { wrapper } = await mountCareer()
    expect(wrapper.findAll('.path')).toHaveLength(CAREER_PATHS.length)
  })

  it('每张卡显示岗位名与标语', async () => {
    const { wrapper } = await mountCareer()
    const text = wrapper.text()
    CAREER_PATHS.forEach((p) => {
      expect(text).toContain(p.name)
      expect(text).toContain(p.tagline)
    })
  })

  it('没刷过题时覆盖率显示 0%，不是「暂无」', async () => {
    // 题库里有题、只是没刷 → 这是真实的 0%，和「题库里没这类题」不同
    const { wrapper } = await mountCareer()
    const first = wrapper.findAll('.path')[0]
    expect(first.find('.path__rate').text()).toBe('0%')
  })

  it('刷过题后覆盖率跟着变', async () => {
    // Kubernetes 在 k8s 方向是必考；刷 3 / 6 题
    study.markKnow(1)
    study.markKnow(2)
    study.markKnow(3)
    const { wrapper } = await mountCareer()
    const k8s = wrapper.findAll('.path').find((c) => c.text().includes('K8s 运维'))
    expect(k8s.find('.path__rate').text()).not.toBe('0%')
  })

  it('显示必考题量与还剩多少', async () => {
    const { wrapper } = await mountCareer()
    const k8s = wrapper.findAll('.path').find((c) => c.text().includes('K8s 运维'))
    expect(k8s.text()).toMatch(/必考\s*\d+\s*题（还剩\s*\d+）/)
  })

  it('点卡片进详情（URL 带 ?id=）', async () => {
    const { wrapper, router } = await mountCareer()
    await wrapper.findAll('.path')[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/career')
    expect(router.currentRoute.value.query.id).toBeTruthy()
  })
})

describe('岗位方向 · 详情页', () => {
  it('按 ?id= 渲染对应岗位，不在列表态', async () => {
    const { wrapper } = await mountCareer({ id: 'k8s' })
    expect(wrapper.find('.paths').exists()).toBe(false)
    expect(wrapper.find('.hero__name').text()).toBe('K8s 运维')
  })

  it('展示考察重点与三项统计', async () => {
    const { wrapper } = await mountCareer({ id: 'k8s' })
    expect(wrapper.findAll('.hero__focus li').length).toBeGreaterThan(0)
    const stats = wrapper.findAll('.hero__stats .stat')
    expect(stats).toHaveLength(3)
    expect(stats.map((s) => s.find('.stat__label').text())).toEqual([
      '必考题',
      '必考未刷',
      '整体覆盖',
    ])
  })

  it('必考与加分分成两组，必考在前', async () => {
    const { wrapper } = await mountCareer({ id: 'k8s' })
    const titles = wrapper.findAll('.group__title').map((t) => t.text())
    expect(titles.length).toBeGreaterThanOrEqual(1)
    expect(titles[0]).toContain('必考')
  })

  it('只列出该岗位路径内的分类，且不含空分类', async () => {
    const { wrapper } = await mountCareer({ id: 'k8s' })
    const names = wrapper.findAll('.cat__name').map((n) => n.text())
    // 夹具里 Kubernetes / Redis 有题；Redis 不在 k8s 路径里
    expect(names).toContain('Kubernetes')
    expect(names).not.toContain('Redis')
    expect(names).not.toContain('不在路径里的分类')
  })

  it('分类行显示已刷/总数与剩余', async () => {
    study.markKnow(1)
    const { wrapper } = await mountCareer({ id: 'k8s' })
    const k8sRow = wrapper.findAll('.cat').find((c) => c.text().includes('Kubernetes'))
    expect(k8sRow.text()).toMatch(/1 \/ 6 · 还剩 5/)
  })

  it('刷完的分类显示「已刷完」而不是「还剩 0」', async () => {
    [1, 2, 3, 4, 5, 6].forEach((id) => study.markKnow(id))
    const { wrapper } = await mountCareer({ id: 'k8s' })
    const k8sRow = wrapper.findAll('.cat').find((c) => c.text().includes('Kubernetes'))
    expect(k8sRow.text()).toContain('已刷完')
    expect(k8sRow.text()).not.toContain('还剩 0')
  })

  it('点分类去该分类刷题', async () => {
    const { wrapper, router } = await mountCareer({ id: 'k8s' })
    const row = wrapper.findAll('.cat').find((c) => c.text().includes('Kubernetes'))
    await row.find('.cat__main').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/practice')
    expect(router.currentRoute.value.query.category).toBe('Kubernetes')
  })

  /**
   * 2026-12 用户截图指出：详情页顶部有返回箭头，内容区又有一个
   * 「← 全部方向」，同一个动作在一屏里出现两次。
   *
   * 根因不是按钮多余，而是页头那个 `back-to` **回错了层级** ——
   * 原先固定 `/me`，而用户身在详情页，返回的下一站应该是列表。
   * 现在页头按状态切换目标，内容区按钮随之删除。
   */
  it('详情页不再有重复的「全部方向」按钮', async () => {
    const { wrapper } = await mountCareer({ id: 'k8s' })
    expect(wrapper.find('.back-link').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('全部方向')
  })

  it('详情页页头返回指向列表，列表页页头返回指向「我的」', async () => {
    const { wrapper, router } = await mountCareer({ id: 'k8s' })
    const header = wrapper.findComponent({ name: 'AppHeader' })
    expect(header.props('backTo')).toBe('/career')

    // 回列表态后，页头目标要变回 /me，否则用户从列表按返回会留在原地
    await router.replace({ path: '/career' })
    await flushPromises()
    expect(wrapper.findComponent({ name: 'AppHeader' }).props('backTo')).toBe('/me')
  })

  it('非法 id 退回列表态，不崩', async () => {
    const { wrapper } = await mountCareer({ id: '不存在的岗位' })
    expect(wrapper.find('.paths').exists()).toBe(true)
  })

  it('题库里没有对应题时显示空态而不是一堆 0', async () => {
    bank.questions = [mk(21, '不在路径里的分类')]
    const { wrapper } = await mountCareer({ id: 'k8s' })
    expect(wrapper.text()).toContain('题库里没有对应题目')
  })
})

describe('我的页 · 岗位方向入口', () => {
  it('有「岗位方向」区块标题，卡片链到 /career', async () => {
    const router = makeRouter()
    await router.push('/me')
    await router.isReady()
    const wrapper = mount(MeView, {
      global: { plugins: [pinia, router] },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.vm.$nextTick()

    const entry = wrapper.find('.career-entry')
    expect(entry.exists()).toBe(true)
    expect(entry.attributes('href')).toBe('/career')

    /**
     * 2026-12 用户指出入口卡片里的「岗位方向专题」大号标题与本页
     * 「学习分析」那种区块标题长得不一样，页面层级看着是乱的。
     * 标题已移到卡外的 `.section-title`，卡片内只留一行说明。
     *
     * 所以断言分两处：标题在区块层，说明在卡片里。
     * 不要再把标题文字断言在 `.career-entry` 上 —— 那会把
     * 「标题该放哪」这个已经定下来的结论焊死回测试里。
     */
    const titles = wrapper.findAll('.section-title').map((n) => n.text())
    expect(titles).toContain('岗位方向')
    expect(entry.text()).toContain('6 个目标岗位')
    expect(entry.find('.career-entry__title').exists()).toBe(false)
  })
})
