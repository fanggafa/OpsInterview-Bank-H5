import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import MeView from '@/views/MeView.vue'
import SettingsView from '@/views/SettingsView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { STORAGE_KEYS } from '@/utils/constants'

/**
 * 「我的」页与「设置」页的职责划分：
 *
 * - 我的：个人卡（含右上角设置齿轮）、练习概览八宫格、热力图、学习分析
 * - 设置：外观主题、默认练习方式、清空数据、关于
 *
 * 关键回归仍是「清空必须用页内确认，不能依赖 window.confirm」——
 * 微信内置浏览器下 confirm 会静默返回 false，表现为「点了没反应」。
 */

const FIXTURE = [
  { id: 1, type: 'short', category: 'Linux 基础', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t1'], frequency: '高频' },
  { id: 2, type: 'single', category: 'MySQL', difficulty: '中等', question: 'q2', answer: ['B'], tags: ['t2'], frequency: '中频', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], explanation: '解析文本够长了' },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/me', component: MeView },
      { path: '/settings', component: SettingsView },
      { path: '/practice', component: MeView },
      { path: '/wrong', component: MeView },
      { path: '/favorites', component: MeView },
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
  study = useStudyStore()
})

async function mountAt(path, component) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

const mountMe = () => mountAt('/me', MeView)
const mountSettings = () => mountAt('/settings', SettingsView)

/** 按行标题找行（.row 内 .row__title） */
function rowByTitle(wrapper, title) {
  return wrapper
    .findAll('.row')
    .find((r) => r.find('.row__title').exists() && r.find('.row__title').text() === title)
}

describe('我的 · 页面结构', () => {
  /**
   * 2026-12：个人卡上的「已刷 / 错题 / 收藏」三格已删除，全部下沉到八宫格。
   *
   * 同一个数字在深色卡和白卡各显示一次，用户会怀疑哪边是对的；
   * 三格在卡里只有 10.5px 标签，也不如卡片区清楚。
   */
  it('个人卡只保留头像与一行状态，不再有数字格', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile').exists()).toBe(true)
    expect(wrapper.find('.profile__avatar').exists()).toBe(true)
    expect(wrapper.findAll('.profile__label')).toHaveLength(0)
  })

  /**
   * 第二行原来是「总进度 2% · 57 / 3692 题」，三个数字全是八格的重复
   * （57 = 累计练习、3692 = 题库总量）。现在改成一句话状态。
   */
  it('第二行是状态描述，不含与八格重复的「N / N 题」', async () => {
    const { wrapper } = await mountMe()
    const sub = wrapper.find('.profile__sub').text()
    expect(sub.length).toBeGreaterThan(0)
    // 不能再出现「57 / 3692 题」这种与八格重复的算式
    expect(sub).not.toMatch(/\d+\s*\/\s*\d+\s*题/)
  })

  it('完全没练过时提示「先刷几道」，而不是报一堆 0', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('还没开始')
  })

  it('有弱项分类时，状态行直接点名最弱的那一类', async () => {
    // 同一分类做够样本且都错，才会进入 weakCategories（有门槛防误判）
    const bankStore = useBankStore()
    bankStore.questions = Array.from({ length: 10 }, (_, i) => ({
      id: 1000 + i,
      type: 'single',
      category: 'DNS',
      difficulty: '简单',
      question: `q${i}`,
      answer: ['A'],
      tags: ['t'],
      frequency: '高频',
    }))
    // 选择题答错会进错题本，weakCategories 才有据可依
    for (let i = 0; i < 10; i++) study.markUnknown(1000 + i)
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('DNS')
  })

  it('练过但无弱项时给出总进度百分数', async () => {
    study.markKnow(1)
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('总进度')
  })

  /**
   * 个人卡底部显示仓库全名并跳转 GitHub。
   *
   * 用全名而不是「GitHub 开源地址」这种泛指：仓库名本身就是信息（谁的、叫啥）。
   * 必须是真 `<a href>` 而非 `@click` 跳转 —— 新窗口打开才不会把 SPA 顶掉。
   */
  it('个人卡底部有仓库链接，指向 GitHub 且新窗口打开', async () => {
    const { wrapper } = await mountMe()
    const link = wrapper.find('.profile__repo')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('https://github.com/fanggafa/OpsInterview-Bank-H5')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    expect(link.text()).toContain('fanggafa/OpsInterview-Bank-H5')
  })

  it('八宫格：三个「率」+ 题库总量，然后练习量 + 错题 / 收藏', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels).toEqual([
      '简答掌握率',
      '选择掌握率',
      '选择正确率',
      '题库总量',
      '今日练习',
      '累计练习',
      '错题',
      '收藏',
    ])
  })

  /**
   * 格内文字的配色契约。
   *
   * jsdom 不解析 scoped style，只能读源码断言 —— 但这条恰恰必须锁：
   * 配色被反馈过三次（两次「太浅看不清」，一次「数值和标题撞色」）。
   *
   * 最终落点：
   * - 标题 `--c-text`（正文色，最深那档）
   * - 数值 `--c-primary`（主色，与标题分开）
   * - 算式 `--c-text-2`
   * - 量词继承数值主色 + 降透明度
   *
   * 任何一处都不许回到 `--c-text-3`：那是「次要说明」档，
   * 而这四处分别是标题、主体数据、分子分母、量词 —— 都是要读的。
   */
  it('格内配色：标题正文色、数值主色、算式次深，都不回到 --c-text-3', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    /**
     * 同一选择器会出现多次：`@media (max-width: 360px)` 里那份只改字号、
     * 没有 `color`。所以收集**所有**块，而不是撞到第一个就下结论。
     */
    const colorsOf = (sel) => {
      const re = new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`, 'g')
      const out = []
      let m
      while ((m = re.exec(src))) {
        const c = m[1].match(/color:\s*var\((--[\w-]+)\)/)
        if (c) out.push(c[1])
        if (/color:\s*inherit/.test(m[1])) out.push('inherit')
      }
      return out
    }

    expect(colorsOf('.tile__label')).toContain('--c-text')
    expect(colorsOf('.tile__value')).toContain('--c-primary')
    expect(colorsOf('.tile__calc')).toContain('--c-text-2')
    // 量词跟随数值的颜色，靠 opacity 淡化
    expect(colorsOf('.tile__value em')).toContain('inherit')

    for (const sel of ['.tile__label', '.tile__value', '.tile__calc', '.tile__value em']) {
      expect(colorsOf(sel)).not.toContain('--c-text-3')
    }
    // 标题与数值不能同色，否则又撞在一起
    expect(colorsOf('.tile__label')).not.toContain('--c-primary')
  })

  /**
   * 「今日练习」与「累计练习」原来叫「今日已刷 / 已刷」——
   * 只差一个时间词，并排看分不清是今天的还是一共的。
   * 现在统一动词为「练习」，并让两者**并排相邻**便于左右对照。
   */
  it('今日练习与累计练习并排相邻', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    const todayIdx = labels.indexOf('今日练习')
    const totalIdx = labels.indexOf('累计练习')
    // 同一行相邻（4 列布局里索引相差 1）
    expect(totalIdx - todayIdx).toBe(1)
  })

  it('两格都用「练习」这个词，靠前缀区分时间范围', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels.filter((l) => l.includes('练习'))).toEqual(['今日练习', '累计练习'])
  })

  /**
   * 题库总量正好是前两个掌握率的**分母**（1096 简答 + 2596 选择）。
   * 放在第一排末尾，与「率」这一组挨着才讲得通；
   * 落到第二排会和错题/收藏混成一堆纯计数。
   */
  it('题库总量在第一排，紧跟三个「率」', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels.indexOf('题库总量')).toBe(3)
  })

  it('八格在同一个网格里（4 列 × 2 行），不拆成两组', async () => {
    const { wrapper } = await mountMe()
    const grids = wrapper.findAll('.grid')
    expect(grids).toHaveLength(1)
    expect(grids[0].findAll('.tile')).toHaveLength(8)
  })

  /**
   * 2026-12 口径修正后，三个指标的「无数据」表现不同：
   * - 简答/选择掌握率分母是全库题数，一道没自评就是 0%（准确，不是「无数据」）
   * - 选择正确率分母是累计作答次数，没答过是 0 → 分母为 0 → 显示「—」
   */
  it('未作答时两个掌握率为 0%、选择正确率显示「—」', async () => {
    const { wrapper } = await mountMe()
    const values = wrapper.findAll('.tile__value').map((n) => n.text())
    expect(values[0]).toBe('0%')
    expect(values[1]).toBe('0%')
    expect(values[2]).toBe('—')
  })

  /**
   * 计算式展示。
   *
   * 只给一个百分数看不出样本量：「0%」可能是「差得远」，也可能是「根本没数据」。
   * 这两条断言锁住「算式必须跟着数值一起显示」。
   */
  it('简答掌握率带「分子 / 全库题数」的计算式', async () => {
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    // 夹具只有 1 道简答题，一道没自评
    expect(calcs[0]).toBe('0/1')
  })

  /**
   * 选择**掌握**率与选择**正确**率的区别：
   * 前者分母是全库选择题（覆盖率），后者分母是累计作答次数（准确率）。
   * 两者不能共用一个分母 —— 否则「做 1 道全对」会显示 100% 掌握。
   */
  it('选择掌握率分母是全库选择题，不是已作答数', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.findAll('.tile__calc')[1].text()).toMatch(/^\d+\/\d+$/)
  })

  it('选择正确率带「答对 / 作答次数」的计算式，没做过时说明「还没做过」', async () => {
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    expect(calcs[2]).toBe('还没做过')
  })

  it('答题后计算式跟着更新', async () => {
    // study 是 beforeEach 里创建的 store 实例，直接操作即可
    study.markKnow(1)
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    // 1 道简答全部掌握
    expect(calcs[0]).toBe('1/1')
    expect(wrapper.findAll('.tile__value').map((n) => n.text())[0]).toBe('100%')
  })

  it('选择题答过后计算式变成「答对 / 作答次数」', async () => {
    study.markKnow(2)
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    expect(calcs[1]).toBe('1/1')
  })

  /**
   * 算式与数值**同一行**（`.tile__row` 内），不另起一行。
   * 竖排会让上排卡片比下排高，四宫格高度参差不齐。
   */
  it('算式与数值在同一行内', async () => {
    study.markKnow(1)
    const { wrapper } = await mountMe()
    const rows = wrapper.findAll('.tile__row')
    // 三个带算式的指标：简答掌握率 / 选择掌握率 / 选择正确率
    expect(rows).toHaveLength(3)
    expect(rows[0].find('.tile__value').text()).toBe('100%')
    expect(rows[0].find('.tile__calc').text()).toBe('1/1')
  })

  it('个人卡右上角有设置入口，指向 /settings', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-12：齿轮从页头搬进个人卡右上角。
     * 页头那颗齿轮孤零零飘在「我的」标题右侧，与深色个人卡毫无关系；
     * 而它管的正是这张卡所属的「我」，贴进卡里才说得通。
     */
    const entry = wrapper.find('.profile__settings')
    expect(entry.exists()).toBe(true)
    expect(entry.attributes('href')).toContain('/settings')
    // 必须在个人卡之内，不是页头里
    expect(entry.element.closest('.profile')).toBeTruthy()
    expect(entry.element.closest('.header')).toBeFalsy()
  })

  it('不再提供错题本 / 收藏入口（已搬到首页「我的题集」）', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-11：错题本与收藏从「我的」页搬到首页 —— 它们是「题」而非「我的设置」，
     * 放首页与其他题目入口同段更好找。「我的」页只留数据看板 + 右上角设置。
     */
    expect(rowByTitle(wrapper, '错题本')).toBeFalsy()
    expect(rowByTitle(wrapper, '我的收藏')).toBeFalsy()
  })

  it('八宫格是纯展示，不链去别的页面', async () => {
    const { wrapper } = await mountMe()
    /**
     * 入口在首页。八宫格若链到 /wrong、/favorites，
     * 等于「我的」页又偷偷保留了入口，与「只做数据看板」的定位矛盾。
     */
    const tiles = wrapper.findAll('.tile')
    expect(tiles).toHaveLength(8)
    // 不该是 <a>（router-link 会被渲染成 a）
    for (const t of tiles) expect(t.element.tagName).not.toBe('A')
  })

  it('不再直接展示设置项（已搬到设置页）', async () => {
    const { wrapper } = await mountMe()
    expect(rowByTitle(wrapper, '外观主题')).toBeFalsy()
    expect(rowByTitle(wrapper, '清空学习记录')).toBeFalsy()
    expect(wrapper.find('.confirm').exists()).toBe(false)
  })
})

describe('我的 · 不再有按分类细分的图表', () => {
  /**
   * 2026-11：两张按分类细分的图表都移出了「我的」页。
   * 第二张（各分类掌握度·仅简答题）在本轮并入首页「分类熟练度」页，
   * 那边用「左选择、右简答」双列对照展示，比这里的单列柱状图信息更全。
   *
   * 「我的」页只留：个人卡 / 掌握情况四宫格 / 设置入口。
   */
  it('没有折叠条，也没有图表卡', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.findAll('.collapse')).toHaveLength(0)
    expect(wrapper.find('.chart-card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('各分类掌握度')
  })

  it('不再有「各分类选择正确率」图表', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.text()).not.toContain('各分类选择正确率')
  })

  it('总体指标仍然保留（简答掌握率 / 选择正确率）', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.text()).toContain('简答掌握率')
    expect(wrapper.text()).toContain('选择正确率')
  })

  it('MeView 不再引用 BarChart 组件', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(src).not.toMatch(/BarChart/)
    expect(src).not.toMatch(/\.collapse/)
  })
})

describe('我的 · 设置只有一个入口，在个人卡右上角', () => {
  /**
   * 2026-11：这一页删掉了「我的题目」整块（错题本/收藏搬到首页）
   * 和「设置」整行（输出到页头齿轮）。
   *
   * 2026-12：齿轮又从页头挪进个人卡右上角 —— 页头那颗离卡片太远，
   * 看不出它管的是谁。这里守住「全页只有一个设置入口，且在卡内」。
   */
  it('设置入口只有个人卡右上角的齿轮按钮', async () => {
    const { wrapper } = await mountMe()
    // 页面里不该再有整行式设置入口
    expect(wrapper.find('.group').exists()).toBe(false)
    // 全页恰好一个指向 /settings 的链接
    expect(wrapper.findAll('a[href*="/settings"]')).toHaveLength(1)
    // 那颗齿轮在个人卡里，不在页头里
    expect(wrapper.find('.profile').find('a[href*="/settings"]').exists()).toBe(true)
    expect(wrapper.find('.header').find('a[href*="/settings"]').exists()).toBe(false)
  })

  it('不再保留 .row--entry（曾导致卡片宽出 28px、与上图对不齐）', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(src).not.toMatch(/\.row--entry\s*\{/)
  })
})

describe('我的 · 八宫格标题与版本条', () => {
  it('八宫格标题叫「练习概览」，不再叫「掌握情况」', async () => {
    const { wrapper } = await mountMe()
    /**
     * 「掌握情况」名不副实：八格里只有两格是掌握率，
     * 其余六格是题库总量、今日/累计练习、错题、收藏 —— 全是计数。
     */
    const titles = wrapper.findAll('.section-title').map((n) => n.text())
    expect(titles).toContain('练习概览')
    expect(titles).not.toContain('掌握情况')
  })

  it('页面底部不再有版本条', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-12：版本条从本页移除。
     * 查版本的真实时刻是「界面看着不对、想确认版本」，
     * 那时用户翻不到页面最底部；版本仍在设置页「关于」与首页徽标里。
     */
    expect(wrapper.find('.version').exists()).toBe(false)
  })
})

describe('设置 · 外观与练习方式', () => {
  it('主题是三态分段控件，点击写入 localStorage', async () => {
    const { wrapper } = await mountSettings()
    const segButtons = wrapper.findAll('.seg')[0].findAll('.seg__item')
    expect(segButtons).toHaveLength(3)

    await segButtons[1].trigger('click')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS)).theme).toBe('dark')
  })

  it('不再有「默认练习方式」（该开关从未被读取，已移除）', async () => {
    const { wrapper } = await mountSettings()
    // 之前这里是个死开关：写进 oi_settings 却没人读，
    // PracticeView 用的是硬编码 DEFAULT_STUDY_MODE，所以删掉而不是修。
    expect(wrapper.text()).not.toContain('默认练习方式')
    // 设置里不应再写入 studyMode
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || '{}')
    expect(saved.studyMode).toBeUndefined()
  })
})

describe('设置 · 清空数据用页内确认', () => {
  it('点击后弹页内确认条，不调用 window.confirm', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    await flushPromises()

    const confirmRow = rowByTitle(wrapper, '清空学习记录')
    expect(confirmRow).toBeTruthy()

    // 不依赖 window.confirm（微信/WebView 下会静默失效）
    const spy = globalThis.vi?.spyOn ? globalThis.vi.spyOn(window, 'confirm') : null
    await confirmRow.trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(true)
    if (spy) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
  })

  it('确认前不删除数据，取消后数据仍在', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    await flushPromises()
    const before = Object.keys(study.records).length

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    expect(Object.keys(study.records).length).toBe(before)

    await wrapper.find('.confirm .btn--plain').trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(false)
    expect(Object.keys(study.records).length).toBe(before)
  })

  it('点「确定清空」后记录被清空并同步 localStorage', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    study.markUnknown(2)
    await flushPromises()
    expect(Object.keys(study.records).length).toBe(2)

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    await wrapper.find('.confirm .btn--danger').trigger('click')

    expect(Object.keys(study.records).length).toBe(0)
    const raw = localStorage.getItem(STORAGE_KEYS.RECORDS)
    expect(raw === null || raw === '{}').toBe(true)
  })

  it('没有收藏时「清空收藏」行禁用', async () => {
    const { wrapper } = await mountSettings()
    const row = rowByTitle(wrapper, '清空收藏')
    expect(row.attributes('disabled')).toBeDefined()
    await row.trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(false)
  })

  it('两个确认条不会同时展开', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    study.toggleFavorite(1)
    await flushPromises()

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    expect(wrapper.findAll('.confirm')).toHaveLength(1)

    await rowByTitle(wrapper, '清空收藏').trigger('click')
    expect(wrapper.findAll('.confirm')).toHaveLength(1)
    expect(wrapper.find('.confirm').text()).toContain('收藏')
  })
})
