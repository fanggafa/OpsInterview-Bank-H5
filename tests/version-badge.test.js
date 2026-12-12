import { describe, expect, it, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import VersionBadge from '@/components/VersionBadge.vue'
import { APP_VERSION } from '@/utils/version'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 首页版本徽标。
 *
 * ## 起因（2026-12 用户要求）
 *
 * 用户原话：「能不能这个版本信息也在首页标题右侧显示一个小标，
 * 这样一打开软件，首页就能看到版本」。
 *
 * 版本号原本只在设置页最底部的「关于」里。那个位置要主动翻才看得到，
 * 而「用户跑的是哪个版本」是排查问题的第一个信息 —— 反馈 bug 时
 * 第一个要问的就是它。放到首屏，一眼可见。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/** `__APP_VERSION__` 在 vitest 环境不存在，`utils/version.js` 降级为 '0.0.0' */
const FALLBACK = '0.0.0'

describe('VersionBadge 组件', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('渲染成 v + 版本号，且带 `v` 前缀', () => {
    const wrapper = mount(VersionBadge)
    const text = wrapper.text()
    expect(text).toMatch(/^v\d+\.\d+\.\d+$/)
  })

  it('显示的就是 APP_VERSION，没有硬编码第二份', () => {
    /**
     * 关键点：徽标必须读构建期注入的版本，不能在组件里另写一个常量。
     * 早先设置页就因为硬编码 `'0.3.0'` 长期与 package.json 不符，
     * 导致「用户手机上到底是哪个版本」根本无法判断。
     */
    const wrapper = mount(VersionBadge)
    expect(wrapper.text()).toBe(`v${APP_VERSION}`)
    // 组件源码里不该出现写死的版本号字面量
    expect(read('src/components/VersionBadge.vue')).not.toMatch(/['"]v?\d+\.\d+\.\d+['"]/)
  })

  it('不是按钮 —— 没有点击行为就不要做成触摸目标', () => {
    /**
     * 做成可点却只是跳「我的」页，会和底栏重复。
     * 纯展示用 `<span>`，避免出现无行为的可点区域。
     */
    const wrapper = mount(VersionBadge)
    expect(wrapper.element.tagName).toBe('SPAN')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('带 title 提示，便于鼠标悬停时看清完整版本', () => {
    const wrapper = mount(VersionBadge)
    expect(wrapper.attributes('title')).toContain(APP_VERSION)
  })

  it('版本号用等宽数字，避免升级后徽标宽度跳动', () => {
    expect(read('src/components/VersionBadge.vue')).toMatch(/font-variant-numeric:\s*tabular-nums/)
  })
})

describe('首页接入', () => {
  it('首页标题里包含版本徽标', () => {
    const home = read('src/views/HomeView.vue')
    // 标题元素内部（而不是页面其它位置）必须出现 <VersionBadge />
    const titleBlock = home.match(/<h1 class="hero__title">[\s\S]*?<\/h1>/)
    expect(titleBlock, '找不到 hero__title').toBeTruthy()
    expect(titleBlock[0], '标题右侧应有版本徽标').toContain('<VersionBadge')
  })

  it('标题是「图标 + 文字 + 徽标」三段式（参考 DeepSeek logo 布局）', () => {
    /**
     * 用户指定参考图：图标、文字、版本徽标横向排成一组。
     * 三者顺序不能乱 —— 徽标放中间或图标放末尾，观感就完全不同了。
     */
    const home = read('src/views/HomeView.vue')
    const block = home.match(/<h1 class="hero__title">[\s\S]*?<\/h1>/)[0]
    const order = ['<AppLogo', 'hero__name', '<VersionBadge'].map((t) => block.indexOf(t))
    expect(order.every((i) => i >= 0), `三段式缺元素：${order}`).toBe(true)
    expect(order, '顺序应为 图标 → 文字 → 徽标').toEqual([...order].sort((a, b) => a - b))
  })

  it('标题用 bottom 对齐 —— 三个元素底边落在一条线上', () => {
    /**
     * 试过三版（375px、3 倍放大截图逐版核对）：
     * 1. 图标 center + 徽标 `align-self: baseline` —— 两者都明显偏上。
     *    flex 一行的基线由最高子项决定，混入 baseline 会带歪 center 的基准。
     * 2. 全部 center —— 中线对上了，但小字号徽标仍「浮在中间」，
     *    底边与标题不平齐，看着没坐实。
     * 3. **全部 bottom** —— 实测底边：logo 57 / name 57 / ver 57，完全齐平。
     *
     * 底边是这组元素的自然基准：图标是方块、文字有字底、徽标是方框，
     * 三者「坐」在同一条线上最稳；中文标题视觉重心本就偏低。
     */
    const home = read('src/views/HomeView.vue')
    const block = home.match(/\.hero__title\s*\{[\s\S]*?\n\}/)
    expect(block, '找不到 .hero__title 样式').toBeTruthy()
    expect(block[0]).toMatch(/display:\s*flex/)
    expect(block[0]).toMatch(/align-items:\s*flex-end/)
    // 不允许退回中线或基线对齐
    expect(block[0]).not.toMatch(/align-items:\s*center/)
    expect(block[0]).not.toMatch(/align-items:\s*baseline/)
  })

  it('长标题 + 徽标在窄屏要能换行，不能挤出容器', () => {
    /**
     * 320px 窄屏下「图标 + 6 汉字 + 徽标」仍有富余，但布局要留好退路：
     * 未来标题变长时 `flex-wrap` 让徽标掉到下一行，而不是撑破卡片。
     */
    const home = read('src/views/HomeView.vue')
    const block = home.match(/\.hero__title\s*\{[\s\S]*?\n\}/)
    expect(block[0]).toMatch(/flex-wrap:\s*wrap/)
  })
})

describe('AppLogo 应用标志', () => {
  it('是应用自己的图标形状（三条横杠），不是另画的', () => {
    /**
     * 用应用自身的图标，是为了让首页与手机桌面上的图标对得上 ——
     * 用户从桌面点进来，一眼认出是同一个东西。
     */
    const logo = read('src/components/AppLogo.vue')
    const rects = logo.match(/<rect /g) || []
    expect(rects.length, '三条横杠').toBe(3)
  })

  it('图标是纯白 currentColor，不照搬 favicon 的蓝底', () => {
    /**
     * favicon 是「蓝底 + 白杠」，而 hero 本身就是蓝色渐变 ——
     * 蓝底叠蓝底会让图标边界消失，只剩几道白杠浮着，像渲染错误。
     * 参考图的做法是图标纯白，靠对比立住形状。
     */
    const logo = read('src/components/AppLogo.vue')
    expect(logo, '应使用 currentColor').toMatch(/fill="currentColor"/)
    expect(logo, '不该有蓝底方块').not.toMatch(/<rect[^>]*width="100"[^>]*height="100"/)
    expect(logo, '应着白色').toMatch(/color:\s*#fff/)
  })

  it('图标对读屏器隐藏 —— 标题文字已经表达了同样的意思', () => {
    const logo = read('src/components/AppLogo.vue')
    expect(logo).toMatch(/aria-hidden="true"/)
  })
})
