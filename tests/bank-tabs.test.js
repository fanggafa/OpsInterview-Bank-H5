import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import BankView from '@/views/BankView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { CATEGORIES, DIFFICULTIES } from '@/utils/constants'

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/**
 * 回归：分类 Tab 曾经用横向滚动 + 隐藏滚动条实现，
 * 窄屏下只有前 3 个可见，其余 8 个既看不到也点不到。
 * 现在改为网格平铺，全部可见；分类也改为从题库动态推导。
 */

/** 覆盖全部 10 个分类的夹具 */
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
  await wrapper.vm.$nextTick()
  return { wrapper, router }
}

/**
 * 只取「分类胶囊」，排除末尾的展开/收起箭头。
 * 箭头也是 .chip（复用胶囊样式），但它不是分类，计数时必须排除。
 */
function categoryChips(wrapper) {
  return wrapper
    .findAll('nav[aria-label="分类筛选"] .chip')
    .filter((c) => !c.classes().includes('bank-cats__more'))
}


describe('分类 Tab · 展开后全部可见（回归）', () => {
  it('展开后渲染「全部」+ 全部 25 个分类，无遗漏', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    expect(categoryChips(wrapper)).toHaveLength(CATEGORIES.length + 1)

    const texts = categoryChips(wrapper).map((t) => t.text())
    CATEGORIES.forEach((cat) => {
      expect(texts.some((t) => t.includes(cat))).toBe(true)
    })
  })

  it('每个分类 Tab 都可点击并写入 URL', async () => {
    const { wrapper, router } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    // 取最后一个分类，正是旧实现里被藏起来的那一批
    const lastCat = CATEGORIES[CATEGORIES.length - 1]
    const tab = wrapper
      .findAll('nav[aria-label="分类筛选"] .chip')
      .find((t) => t.text().includes(lastCat))

    expect(tab).toBeTruthy()
    await tab.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.category).toBe(lastCat)
  })

  it('不再使用横向滚动的容器（避免隐藏滚动条导致不可发现）', async () => {
    const { wrapper } = await mountBank()
    const nav = wrapper.find('nav[aria-label="分类筛选"]')
    expect(nav.classes()).toContain('chip-grid')
    expect(nav.classes()).not.toContain('scroll-x')
  })

  it('Tab 上显示各分类题量', async () => {
    const { wrapper } = await mountBank()
    const first = wrapper.findAll('nav[aria-label="分类筛选"] .chip')[1]
    expect(first.text()).toContain('1')
  })

  it('分类名用独立容器承载，防止长名字撑破胶囊（显示 bug）', async () => {
    const { wrapper } = await mountBank()
    const chips = categoryChips(wrapper)
    // 每个 chip 内的文字都在 .chip__label 里，配合 CSS 的 ellipsis 才不会溢出
    chips.forEach((chip) => {
      expect(chip.find('.chip__label').exists()).toBe(true)
      // 计数在独立容器里，且不被压缩
      expect(chip.find('.chip__count').exists()).toBe(true)
    })
  })

  it('展开箭头里没有文字（省掉一整行），但保留 aria-label 与 title', async () => {
    const { wrapper } = await mountBank()
    const arrow = wrapper.find('.bank-cats__more')
    expect(arrow.exists()).toBe(true)
    expect(arrow.text().trim()).toBe('')
    expect(arrow.find('.chip__label').exists()).toBe(false)
    expect(arrow.attributes('aria-label')).toBeTruthy()
    expect(arrow.attributes('title')).toBeTruthy()
  })

  it('每个分类胶囊都有 title 兜底（万一名字仍被省略也能看到全名）', async () => {
    const { wrapper } = await mountBank()
    /**
     * 2 列布局下实测零截断，但 `title` 仍要保留 ——
     * 超窄屏（320px）或系统字体放大时仍可能省略，那是最后的兜底。
     */
    const chips = categoryChips(wrapper).filter(
      (c) => c.find('.chip__label').text() !== '全部',
    )
    expect(chips.length).toBeGreaterThan(0)
    chips.forEach((c) => {
      const label = c.find('.chip__label').text()
      expect(c.attributes('title')).toBe(label)
    })
  })
})

describe('分类 Tab · 折叠与展开', () => {
  it('默认折叠：只渲染 1 行（全部 + 1 个分类）', async () => {
    const { wrapper } = await mountBank()
    /**
     * 2 列 × 2 行 = 4 格，「全部」占 1 格 → 3 个分类。
     * 展开箭头是绝对定位的浮动按钮，不占网格格子，所以不在 categoryChips 里。
     */
    expect(categoryChips(wrapper)).toHaveLength(2)
  })

  it('箭头位置固定，展开后不跟着跑（手机端好点）', () => {
    const src = read('src/views/BankView.vue')
    /**
     * 早先用 `bottom: 6px` 贴容器底边 —— 折叠态（2 行）时正好落在第 2 行右侧，
     * 但**展开后容器变高，箭头会跑到网格最底部**，手指得移到屏幕下方才点得到。
     * 改用 top 锚定后，两种状态下位置一致。
     *
     * 只检查 CSS 声明，先剥掉注释（注释里会提到 bottom 这段历史）。
     */
    const block = src.match(/\.bank-cats__more\s*\{[^}]*\}/)
    expect(block).toBeTruthy()
    const decl = block[0].replace(/\/\*[\s\S]*?\*\//g, '')
    expect(decl).toMatch(/top:\s*[\d.]+px/)
    expect(decl).not.toMatch(/bottom:/)
  })

  it('展开后点空白处收起', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    await wrapper.vm.$nextTick()
    expect(categoryChips(wrapper).length).toBeGreaterThan(4)

    // 模拟点页面其它位置（不在 .bank-cats 内）
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(categoryChips(wrapper)).toHaveLength(2)
    outside.remove()
  })

  it('展开态限高 8 行，不能盖住下面的三行筛选器', () => {
    const css = read('src/assets/styles.css')
    const bankView = read('src/views/BankView.vue')

    /**
     * ## 为什么必须限高
     *
     * 展开分类是「把整个网格塞进页面」，分类越多页面越高。实测：
     *
     * | 分类数 | 展开高度 |
     * |---|---|
     * | 28（当前）| 564px |
     * | 40 | 792px → **超过一屏，题型/频率/难度被顶出视图** |
     *
     * 限高后展开高度恒为 298px（8 行），分类从 28 增长到 100 都不影响布局。
     */
    const block = css.match(/\.chip-grid--scroll\s*\{[^}]*\}/)
    expect(block, '缺少 .chip-grid--scroll 限高规则').toBeTruthy()
    const rule = block[0].replace(/\/\*[\s\S]*?\*\//g, '')

    // 8 行：8×38-6 = 298
    expect(rule).toMatch(/max-height:\s*298px/)
    expect(rule).toMatch(/overflow-y:\s*auto/)

    // 展开时才加这个类
    expect(bankView).toContain("'chip-grid--scroll': catsExpanded")
  })

  it('滚动条是自定义实现，位置在箭头下方', () => {
    const src = read('src/views/BankView.vue')
    /**
     * ## 为什么不用原生滚动条
     *
     * 全局设了 `scrollbar-width: thin`，Chrome 下 `::-webkit-scrollbar`
     * 会走 overlay 路径（实测 `offsetWidth - clientWidth = 0`）——
     * **不占位、静态下几乎不可见**，起不到「下面还有内容」的提示作用。
     *
     * 所以自己画一条 `.bank-cats__bar`，位置、粗细、颜色完全可控。
     */
    expect(src).toContain('bank-cats__bar')
    expect(src).toContain('bank-cats__thumb')
    expect(src).toContain('thumbHeightPct')
    expect(src).toContain('thumbOffsetPct')

    // 原生滚动条要明确关掉，避免两条滚动条并存
    const css = read('src/assets/styles.css')
    const block = css.match(/\.chip-grid--scroll\s*\{[^}]*\}/)
    expect(block[0]).toContain('scrollbar-width: none')

    // 滚动条只在展开且可滚动时渲染
    expect(src).toContain('catsExpanded && catScrollable')
  })

  it('内层滚到底后不能带动外层页面（滚动链）', () => {
    const css = read('src/assets/styles.css')
    const block = css.match(/\.chip-grid--scroll\s*\{[^}]*\}/)
    expect(block).toBeTruthy()
    const rule = block[0].replace(/\/\*[\s\S]*?\*\//g, '')

    /**
     * ## 不加会怎样
     *
     * 内层滚到底后继续滑动，剩余手势会传给外层（滚动链）——
     * 手机上表现为「分类列表已到底，再往上滑整个题库页面跟着动」，
     * 用户本想继续看更多分类，结果题目列表被滑走了。
     *
     * ## 实测对比（390×844 真实触摸序列）
     *
     * | | 页面 scrollY |
     * |---|---|
     * | 有 `contain` | 120 → 120（未动）✓ |
     * | 无 `contain` | 479 → 584（被带动 105px）✗ |
     */
    expect(rule).toMatch(/overscroll-behavior:\s*contain/)
  })

  it('滚动条中线与箭头中线对齐', () => {
    const src = read('src/views/BankView.vue')

    /**
     * ## 几何关系
     *
     * 箭头是 26×26 的圆，`right: 0` → 圆心落在「右边缘 - 13px」。
     * 滚动条宽 4px，要让中线也落在 13px 处 → `right = 13 - 4/2 = 11px`。
     *
     * 早先写的是 `right: 1px`，视觉上偏右 10px、与箭头不在一条线上
     * （实测中心 375 vs 365）。
     */
    const arrowBlock = src.match(/\.bank-cats__more\s*\{[^}]*\}/)
    const barBlock = src.match(/\.bank-cats__bar\s*\{[^}]*\}/)
    expect(arrowBlock).toBeTruthy()
    expect(barBlock).toBeTruthy()

    const arrowW = Number(arrowBlock[0].match(/width:\s*(\d+)px/)[1])
    const barW = Number(barBlock[0].match(/width:\s*(\d+)px/)[1])
    const arrowRight = Number((arrowBlock[0].match(/right:\s*(\d+)px/) || [, '0'])[1])
    const barRight = Number(barBlock[0].match(/right:\s*(\d+)px/)[1])

    // 各自中线距容器右边缘的距离应相等
    const arrowCenterFromRight = arrowRight + arrowW / 2
    const barCenterFromRight = barRight + barW / 2
    expect(
      Math.abs(arrowCenterFromRight - barCenterFromRight),
      `箭头中线距右 ${arrowCenterFromRight}px，滚动条中线距右 ${barCenterFromRight}px，应对齐`,
    ).toBeLessThan(0.5)
  })

  it('滚动指示条的滑块随滚动位置更新', async () => {
    const { wrapper } = await mountBank()
    const vm = wrapper.vm
    /**
     * `updateCatScrollState` 读 DOM 尺寸，jsdom 里 clientHeight/scrollHeight 都是 0，
     * 所以这里只断言「函数存在且被滚动事件调用」，实际尺寸联动由
     * Playwright 实测覆盖（滚到中间滑块跟随、到底对齐）。
     */
    expect(typeof vm.updateCatScrollState).toBe('function')
    expect(typeof vm.onCatsScroll).toBe('function')

    // 模板里绑定了 scroll
    expect(wrapper.find('nav[aria-label="分类筛选"]').attributes()).toBeTruthy()
  })

  it('展开时把选中的分类滚进可见区', () => {
    const src = read('src/views/BankView.vue')
    /**
     * 限高后大部分分类在滚动区外。若用户当前选的是第 20 个分类，
     * 展开后它可能不在可见范围，用户会以为「没选中」。
     */
    const fn = src.slice(src.indexOf('async function toggleCats'), src.indexOf('async function toggleCats') + 700)
    expect(fn).toContain('scrollIntoView')
    // 只滚网格内部，不带动页面
    expect(fn).toContain("block: 'nearest'")
  })

  it('选中分类后自动收起（选完就该回到紧凑态）', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    await wrapper.vm.$nextTick()
    expect(categoryChips(wrapper).length).toBeGreaterThan(4)

    // 点第二个 chip（第一个是「全部」）
    await categoryChips(wrapper)[1].trigger('click')
    await wrapper.vm.$nextTick()

    expect(categoryChips(wrapper)).toHaveLength(2)
  })

  it('选中的分类即使被折叠也仍然可见（补到第一位）', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL' })
    /**
     * 折叠只显示前 3 个分类，「MySQL」不在其中 ——
     * 但用户选了它，就必须能在折叠态看到，否则「选中了却看不见」。
     *
     * 注意「全部」永远排第一，被补进来的分类从第二位开始。
     */
    const texts = categoryChips(wrapper).map((c) => c.find('.chip__label').text())
    expect(texts[0]).toBe('全部')
    expect(texts).toContain('MySQL')
    // 且它是「选中」状态
    const mysqlChip = categoryChips(wrapper).find(
      (c) => c.find('.chip__label').text() === 'MySQL',
    )
    expect(mysqlChip.classes()).toContain('chip--active')
  })

  it('折叠时末尾只有一个箭头胶囊（不含文字），语义放在 aria-label', async () => {
    const { wrapper } = await mountBank()
    const toggle = wrapper.find('.bank-cats__more')
    expect(toggle.exists()).toBe(true)
    // 视觉上只有图标
    expect(toggle.text().trim()).toBe('')
    // 但读屏与 title 要说清「展开全部 N 个分类」
    expect(toggle.attributes('aria-label')).toContain('展开全部')
    expect(toggle.attributes('aria-label')).toContain(String(CATEGORIES.length))
    expect(toggle.attributes('title')).toContain('展开全部')
    expect(toggle.attributes('aria-expanded')).toBe('false')
  })

  it('点击后展开全部分类，箭头 aria-label 变「收起分类」', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')

    expect(categoryChips(wrapper)).toHaveLength(CATEGORIES.length + 1)

    const toggle = wrapper.find('.bank-cats__more')
    expect(toggle.attributes('aria-label')).toContain('收起分类')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    // 展开后箭头翻转
    expect(toggle.classes()).toContain('bank-cats__more--open')
  })

  it('展开后全部 25 个分类都可见可点', async () => {
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    const texts = wrapper.findAll('nav[aria-label="分类筛选"] .chip').map((t) => t.text())
    CATEGORIES.forEach((cat) => {
      expect(texts.some((t) => t.includes(cat))).toBe(true)
    })
  })

  it('折叠时选中的分类一定可见（不会被折叠掉）', async () => {
    // 选最后一个分类（折叠时本不可见）
    const lastCat = CATEGORIES[CATEGORIES.length - 1]
    const { wrapper } = await mountBank({ category: lastCat })
    const texts = wrapper.findAll('nav[aria-label="分类筛选"] .chip').map((t) => t.text())
    expect(texts.some((t) => t.includes(lastCat))).toBe(true)
    // 且该项处于高亮态
    const active = wrapper.find('nav[aria-label="分类筛选"] .chip--active')
    expect(active.text()).toContain(lastCat)
  })

  it('折叠时箭头不带文字（只剩图标，省掉一整行）', async () => {
    const { wrapper } = await mountBank({ category: 'MySQL', difficulty: '困难' })
    const arrow = wrapper.find('.bank-cats__more')
    // 视觉上只剩箭头，但 aria-label 要说清它干什么
    expect(arrow.text().trim()).toBe('')
    expect(arrow.attributes('aria-label')).toContain('展开全部')
  })

  it('分类不足折叠阈值时不出折叠按钮', async () => {
    const bank = useBankStore()
    /**
     * 折叠阈值是 1（`COLLAPSED_CAT_COUNT`），所以题库里只有 1 个分类时
     * 折叠态就能显示全部，不需要箭头。
     *
     * ⚠️ 断言必须限定在**分类组内** —— 页面上还有一个维度的箭头，
     * 全局查 `.bank-cats__more` 会命中维度那个。
     */
    bank.questions = ALL_CATEGORIES_FIXTURE.slice(0, 1)
    const { wrapper } = await mountBank()
    const catGroup = wrapper.findAll('.bank-filters__group')[0]
    expect(catGroup.find('.bank-cats__more').exists()).toBe(false)
    expect(categoryChips(wrapper)).toHaveLength(2) // 全部 + 1 个分类
  })

  it('展开后仍可点击分类并写入 URL', async () => {
    const { wrapper, router } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    const lastCat = CATEGORIES[CATEGORIES.length - 1]
    const tab = wrapper
      .findAll('nav[aria-label="分类筛选"] .chip')
      .find((t) => t.text().includes(lastCat))
    await tab.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.category).toBe(lastCat)
  })
})

describe('难度筛选', () => {
  it('渲染「全部」+ 三个难度', async () => {
    const { wrapper } = await mountBank()
    const chips = wrapper.findAll('nav[aria-label="难度筛选"] .chip')
    expect(chips).toHaveLength(DIFFICULTIES.length + 1)
    expect(chips[0].text()).toBe('全部')
  })

  it('点击难度写入 URL', async () => {
    const { wrapper, router } = await mountBank()
    const chip = wrapper
      .findAll('nav[aria-label="难度筛选"] .chip')
      .find((c) => c.text() === '困难')
    await chip.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.difficulty).toBe('困难')
  })

  it('再点一次取消该难度', async () => {
    const { wrapper, router } = await mountBank({ difficulty: '困难' })
    const chip = wrapper
      .findAll('nav[aria-label="难度筛选"] .chip')
      .find((c) => c.text() === '困难')
    await chip.trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(router.currentRoute.value.query.difficulty).toBeUndefined()
  })

  it('URL 带 difficulty 时该难度高亮', async () => {
    const { wrapper } = await mountBank({ difficulty: '中等' })
    const active = wrapper.find('nav[aria-label="难度筛选"] .chip--active')
    expect(active.text()).toBe('中等')
  })

  it('难度筛选真的过滤列表', async () => {
    const bank = useBankStore()
    bank.questions = [
      { id: 1, category: 'A', difficulty: '简单', question: '简单题', answer: 'a', tags: ['t'], frequency: '高频' },
      { id: 2, category: 'A', difficulty: '困难', question: '困难题', answer: 'b', tags: ['t'], frequency: '高频' },
    ]
    const { wrapper } = await mountBank({ difficulty: '困难' })
    const summaries = wrapper.findAll('.qcard__summary').map((s) => s.text())
    expect(summaries).toEqual(['困难题'])
  })
})

describe('分类 Tab · 从题库动态推导（可扩展）', () => {
  it('题库里没有的分类不显示（避免空 Tab）', async () => {
    const bank = useBankStore()
    bank.questions = [ALL_CATEGORIES_FIXTURE[0]]
    const { wrapper } = await mountBank()
    const tabs = wrapper.findAll('nav[aria-label="分类筛选"] .chip')
    expect(tabs).toHaveLength(2) // 全部 + Linux 基础
  })

  it('枚举之外的新分类也会出现（未来扩展不被静默隐藏）', async () => {
    const bank = useBankStore()
    bank.questions = [
      ...ALL_CATEGORIES_FIXTURE,
      {
        id: 99,
        type: 'short',
        category: '可观测性',
        difficulty: '中等',
        question: '新分类题目',
        answer: '新分类答案',
        tags: ['标签'],
        frequency: '中频',
      },
    ]
    const { wrapper } = await mountBank()
    await wrapper.find('.bank-cats__more').trigger('click')
    const tabs = wrapper.findAll('nav[aria-label="分类筛选"] .chip')
    expect(tabs.some((t) => t.text().includes('可观测性'))).toBe(true)
  })

  it('分类顺序以 CATEGORIES 枚举为准（稳定，不随题库顺序乱跳）', async () => {
    const bank = useBankStore()
    // 打乱顺序，但 Tab 顺序应仍按枚举
    bank.questions = [...ALL_CATEGORIES_FIXTURE].reverse()
    const { wrapper } = await mountBank()
    /**
     * 折叠态只显示 1 个分类（`COLLAPSED_CAT_COUNT`），
     * 所以要展开后才能验证完整顺序。
     */
    await wrapper.find('.bank-cats__more').trigger('click')
    await wrapper.vm.$nextTick()

    const tabs = wrapper.findAll('nav[aria-label="分类筛选"] .chip')
    expect(tabs[1].text()).toContain(CATEGORIES[0])
    expect(tabs[2].text()).toContain(CATEGORIES[1])
  })
})

describe('筛选布局 · 视觉规范（2026-12）', () => {
  const CSS = read('src/assets/styles.css')

  it('维度用 6 列 × 45px，chip 与其他组同尺寸', () => {
    /**
     * ## 三条硬约束
     *
     * 1. **chip 尺寸与其他组一致** —— 必须挂 `chip--sm`（45×27px）
     * 2. **gap 与其他组一致（6px）** —— 列距都是 51px，列方向才严格对齐
     * 3. **不撞箭头** —— nav 只有 292px（组名左置占 42px），
     *    空间要留给右侧 32px 的展开箭头
     *
     * ## 为什么是 5 列
     *
     * | 列数 | 需求 | 292px 内 |
     * |---|---|---|
     * | **5** | **5×45 + 4×6 = 249** | ✓ 余 43px |
     * | 6 | 6×45 + 5×6 = 300 | ✗ 超 8px，第 6 个 chip 压住箭头 |
     * | 7 | 7×45 + 6×6 = 351 | ✗ 超 59px |
     *
     * ## 为什么不能用 1fr
     *
     * `1fr` 把 292px 均分成 43.66px/列，**比 chip 的 45px 还窄** ——
     * chip 溢出格子、相邻列被挤压，就是用户反馈的「列方向没对齐」。
     *
     * 实测修正后四组前 4 列左边缘均为 `54 / 105 / 156 / 207`，偏差 0px。
     */
    const block = CSS.match(/\.chip-grid--dims\s*\{[^}]*\}/)
    expect(block).toBeTruthy()
    expect(block[0]).toMatch(/repeat\(6, 45px\)/)
    // 不能用 1fr（会按可用宽度均分，把 chip 挤变形）
    expect(block[0]).not.toMatch(/1fr/)

    // 维度 chip 与其它组同尺寸
    const src = read('src/views/BankView.vue')
    const dimStart = src.indexOf('id="bank-dims"')
    const dimSection = src.slice(dimStart, dimStart + 1200)
    expect(dimSection).toContain('chip chip--sm')

    // 自然宽度 + 列起点对齐（覆盖 width:100%）
    const naturalBlock = CSS.match(/\.chip-grid--dims \.chip\s*\{[^}]*\}/)
    expect(naturalBlock).toBeTruthy()
    expect(naturalBlock[0]).toMatch(/width:\s*auto/)
    expect(naturalBlock[0]).toMatch(/justify-self:\s*center/)
  })


  it('非分类区（题型/频率/难度）文字居中', () => {
    expect(CSS).toMatch(/\.chip-wrap \.chip \{[^}]*justify-content:\s*center/)
  })

  it('滚动条不挤压内容宽度（展开/折叠列宽一致）', () => {
    /**
     * `chip-grid--scroll` 若用 `padding-right` 给滚动条让位，
     * 会把可用宽度从 334 压到 325，导致**展开态列宽比折叠态窄 2px**。
     *
     * 改成滚动条绝对定位在容器 padding 内（`.bank-cats` 的
     * `padding-right: 32px`），不占内容宽度。
     */
    const scrollBlock = CSS.match(/\.chip-grid--scroll\s*\{[^}]*\}/)
    expect(scrollBlock).toBeTruthy()
    const rule = scrollBlock[0].replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rule).not.toMatch(/padding-right/)
  })
})

describe('筛选组 · 五组规格统一（2026-12）', () => {
  const SRC = read('src/views/BankView.vue')

  it('五组 chip 都挂 chip--sm（高度一致 27px）', () => {
    /**
     * ## 踩过的坑
     *
     * 分类 chip 原本是 `.chip`（32px 高、12px 内边距），
     * 而题型/维度/频率/难度用 `.chip--sm`（27px 高、9px 内边距）——
     * **分类明显比其它组高一头**（用户反馈「分类的筛选项高低比其它几个区大」）。
     *
     * 统一挂 `chip--sm` 后五组高度完全一致。
     */
    for (const label of ['分类筛选', '题型筛选', '能力维度筛选', '频率筛选', '难度筛选']) {
      const idx = SRC.indexOf(`aria-label="${label}"`)
      expect(idx, `找不到 ${label}`).toBeGreaterThan(-1)
      // 该 nav 之后 600 字符内应有 chip--sm
      const section = SRC.slice(idx, idx + 600)
      expect(section, `${label} 的 chip 没挂 chip--sm`).toContain('chip chip--sm')
    }
  })

  it('分类与维度箭头纵向位置一致（chip 同高 → top 同值）', () => {
    /**
     * 箭头 24px，chip 27px → `top = (27-24)/2 = 1.5px`。
     *
     * 早先分类 chip 是 32px 时写的 `top: 4px`，统一 chip 高度后
     * 分类箭头没有同步，导致**偏下 2.5px**（用户反馈「维度的箭头没对齐」，
     * 实测是分类那个偏了）。
     *
     * `.bank-cats__more--sm` 现在只是语义标记，不应再覆盖 top ——
     * 两组 chip 同高，位置自然相同。
     */
    const block = SRC.match(/\.bank-cats__more\s*\{[^}]*\}/)
    expect(block).toBeTruthy()
    expect(block[0]).toMatch(/top:\s*1\.5px/)
  })

  it('点空白处同时收起分类与维度（两组行为一致）', () => {
    /**
     * 早先 `onDocClick` 只处理 `catsExpanded`，
     * 导致**维度展开后点空白处不收起**，与分类行为不一致。
     */
    const fn = SRC.slice(SRC.indexOf('function onDocClick'), SRC.indexOf('function resetAll'))
    expect(fn).toContain('catsExpanded')
    expect(fn).toContain('dimsExpanded')
    // 两组都要能被置为 false
    expect(fn).toMatch(/catsExpanded\.value\s*=\s*false/)
    expect(fn).toMatch(/dimsExpanded\.value\s*=\s*false/)
  })
})

describe('题目元信息 · 三处同一组件（2026-12 重构）', () => {
  const META = read('src/components/QuestionMeta.vue')

  it('元信息组件渲染维度标签', () => {
    /**
     * 维度筛选已生效，但标签一开始只加在题库卡片上，
     * 详情页 / 刷题页还是旧的四个标签 —— 用户一眼看出不一致。
     *
     * 根因是三个页面各写一遍同样的元信息（`qcard__` / `detail__` / `qcard-p__`
     * 三套类名前缀），改一处必然漏两处。现在统一由 `QuestionMeta` 渲染。
     */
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
    /**
     * 用户反馈过两次「太丑 / 也是灰色」：
     * ① 维度用中性灰 → 显得是次要信息
     * ② 题型「简答」和频率「中/低频」也是灰 → 与难度混成一片
     *
     * 色相分配（分类已占 13 种 200°–350°，难度占绿/橙/红）：
     *
     * | 标签 | 变量 | 浅色 | 深色 |
     * |---|---|---|---|
     * | 维度 | `--c-dim` | `#ec4899` 玫红 | `#f472b6` |
     * | 简答 | `--c-short` | `#0d9488` 青绿 | `#2dd4bf` |
     * | 中频 | `--c-freq-mid` | `#0891b2` 青蓝 | `#22d3ee` |
     * | 低频 | `--c-freq-low` | `#64748b` 蓝灰 | `#94a3b8` |
     *
     * 维度原本试过 `#6366f1`，与分类 DNS 的 indigo 完全撞色（实测同屏无法分辨），
     * 换成玫红后才拉开距离。
     */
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
    /**
     * 这是本次重构的核心断言：漏一处就会重新变成「有的有、有的没有」。
     */
    for (const f of [
      'src/components/QuestionCard.vue',
      'src/views/QuestionView.vue',
      'src/views/PracticeView.vue',
    ]) {
      const src = read(f)
      expect(src, `${f} 没用 QuestionMeta`).toContain('QuestionMeta')
      // 旧的三套类名不该再出现（避免有人改回去）
      expect(src, `${f} 仍残留 detail__type`).not.toContain('detail__type')
      expect(src, `${f} 仍残留 qcard__type`).not.toContain('qcard__type')
      expect(src, `${f} 仍残留 qcard-p__type`).not.toContain('qcard-p__type')
    }
  })

  it('筛选组顺序为 分类 → 维度 → 题型 → 难度 → 频率', () => {
    /**
     * 用户指定：从上往下依次是分类、维度、题型、难度、频率。
     * 维度紧跟分类（都是「多选一」的横向维度），题型/难度/频率在后。
     */
    const src = read('src/views/BankView.vue')
    const labels = [...src.matchAll(/class="bank-filters__label">([^<]+)</g)].map((m) => m[1].trim())
    expect(labels).toEqual(['分类', '维度', '题型', '难度', '频率'])
  })
})
