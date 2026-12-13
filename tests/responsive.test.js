import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 响应式布局守卫。
 *
 * ## 为什么需要（2026-12 用户反馈）
 *
 * 用户原话：「在平板打开使用，页面和手机端一样大小」。
 *
 * 实测确认：`--maxw` 恒为 480px，于是**所有比 480px 宽的设备都被切成
 * 480px 居中**：平板竖屏 768 只占 63%、平板横屏 1024 只占 47%、
 * 桌面 1440 只占 33%。全仓**一个宽度断点都没有**
 * （唯一的 `@media` 是 `prefers-reduced-motion`）。
 *
 * 这不是漏写：PRD 里原本写着「桌面端仍 480px 居中」，是有意的决定。
 * 但平板不是桌面也不是手机，它夹在中间 —— 480px 在 768px 屏上
 * 就是「把手机画面摆在中间」，观感很差。
 *
 * ## 这个文件守什么
 *
 * 1. 宽度必须**分级**，不能退回单一常量
 * 2. 手机档必须仍是 480px（既有布局不能被动到）
 * 3. 矮视口必须有压缩（横屏手机只有 375px 高，页头+底栏就吃掉 114px）
 * 4. TabBar 在矮视口要退化为贴底通栏（浮动胶囊会盖住内容）
 *
 * 注意这里**不启动浏览器**：本仓库的布局测试都基于源码断言
 * （见 `layoutRegression.test.js` 的先例，真实浏览器数据写在注释里作证据）。
 * 断点是否真的生效，用 `npm run dev` 手动看比 CI 起浏览器更可靠。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

const STYLES = read('src/assets/styles.css')
const TABBAR = read('src/components/TabBar.vue')

/** 取某个 `@media` 块的内容（含条件行），找不到返回空串 */
function mediaBlock(css, pattern) {
  const re = new RegExp(`@media\\s*\\(${pattern}\\)[^{]*\\{([\\s\\S]*?)\\n\\}`, 'm')
  const m = css.match(re)
  return m ? m[0] : ''
}

describe('响应式 · 外壳宽度分级', () => {
  it('--maxw 不再是唯一的 480px，而是分级定义', () => {
    /**
     * 直接断言「存在多个 `--maxw` 赋值」。
     * 若有人把分级改回单个常量，这里会红。
     *
     * 注意取值既可能是纯 px（480 / 640），也可能是 `min(88vw, 1000px)`
     * 这类表达式（大屏档），所以这里只要求**有 3 档赋值**，
     * 不强行把它们都解析成数字 —— 具体的数值约束在下一条里按档校验。
     */
    const assignments = [...STYLES.matchAll(/--maxw:\s*([^;]+);/g)].map((m) => m[1].trim())
    expect(assignments.length, '--maxw 应有分级的多档取值').toBeGreaterThanOrEqual(3)
  })

  it('手机档仍是 480px —— 既有布局不受影响', () => {
    /**
     * `:root` 里的基础值就是手机档（最小屏不该被 media query 放大）。
     * 375px 屏上 480px 的上限根本用不到，等于「满宽」，
     * 所以这里必须是 480 而不是被顺手改成 640。
     */
    const rootBlock = STYLES.match(/:root\s*\{[\s\S]*?\n\}/)
    expect(rootBlock, '找不到 :root').toBeTruthy()
    expect(rootBlock[0], '手机档基础值应为 480px').toMatch(/--maxw:\s*480px/)
  })

  it('存在 600px 与 900px 两档断点', () => {
    expect(mediaBlock(STYLES, 'min-width:\\s*600px'), '缺 600px 断点').toBeTruthy()
    expect(mediaBlock(STYLES, 'min-width:\\s*900px'), '缺 900px 断点').toBeTruthy()
  })

  it('每档断点都真的设了更宽的 --maxw', () => {
    /**
     * 600px 档是纯 px（640），900px 档是 `min(88vw, 1000px)`。
     * 两档都要比手机档的 480 宽，否则「放宽」就没发生。
     */
    const six = mediaBlock(STYLES, 'min-width:\\s*600px')
    const m6 = six.match(/--maxw:\s*(\d+)px/)
    expect(m6, '600px 断点里没设 px 型 --maxw').toBeTruthy()
    expect(Number(m6[1]), '600px 档应放宽到 480 以上').toBeGreaterThan(480)

    const nine = mediaBlock(STYLES, 'min-width:\\s*900px')
    expect(nine, '900px 断点里没设 --maxw').toMatch(/--maxw:/)
    // 大屏档必须是可伸缩的 vw 表达式，而不是又一个写死的 px
    expect(nine, '大屏档应使用 vw 自适应').toMatch(/--maxw:\s*min\(\s*\d+vw/)
    const cap = nine.match(/--maxw:\s*min\(\s*\d+vw\s*,\s*(\d+)px\s*\)/)
    expect(cap, '大屏档缺少像素上限').toBeTruthy()
    expect(Number(cap[1]), '大屏上限应明显宽于手机档').toBeGreaterThan(720)
  })

  it('大屏档每档都比前一档宽（480 < 640 < 88vw 上限）', () => {
    const rootBlock = STYLES.match(/:root\s*\{[\s\S]*?\n\}/)
    const phone = Number(rootBlock[0].match(/--maxw:\s*(\d+)px/)[1])
    const tablet = Number(mediaBlock(STYLES, 'min-width:\\s*600px').match(/--maxw:\s*(\d+)px/)[1])
    const wideCap = Number(
      mediaBlock(STYLES, 'min-width:\\s*900px').match(/--maxw:\s*min\(\s*\d+vw\s*,\s*(\d+)px\s*\)/)[1],
    )
    expect(phone).toBeLessThan(tablet)
    expect(tablet).toBeLessThan(wideCap)
  })

  it('长文有独立的 --measure，且窄于外壳上限', () => {
    /**
     * 外壳放宽到 1000px 后，长段落如果跟着铺满，一行能排 60+ 汉字，
     * 换行容易串行。所以长文单独用 `--measure` 收窄。
     *
     * 反过来也要守住：`--measure` 不能比手机档还窄，否则题干在
     * 手机上会被压成一条细缝。
     */
    const measure = STYLES.match(/--measure:\s*(\d+)px/)
    expect(measure, '没有定义 --measure').toBeTruthy()
    const val = Number(measure[1])
    expect(val, '--measure 应在 600~800 的舒适行宽区间').toBeGreaterThanOrEqual(600)
    expect(val, '--measure 应在 600~800 的舒适行宽区间').toBeLessThanOrEqual(800)

    const rootBlock = STYLES.match(/:root\s*\{[\s\S]*?\n\}/)
    const phone = Number(rootBlock[0].match(/--maxw:\s*(\d+)px/)[1])
    expect(val, '--measure 不应窄于手机档').toBeGreaterThanOrEqual(phone)
  })

  it('大屏字号覆盖必须写够三档特异性', () => {
    /**
     * 踩坑记录：组件 `<style scoped>` 编译成 `.cls[data-v-xxx]`，
     * 特异性是 (0,2,0)。此时只写 `.app-shell .cls`（也是 0,2,0）
     * 会打平、靠源码顺序定胜负 —— dev 模式下 Vite 注入顺序和生产不同，
     * 实测直接失效。
     *
     * 所以大屏块里覆盖字号的每条规则都必须带三层前缀
     * （`.app-shell .page .xxx` 或 `.app-shell .review__text .xxx`）。
     */
    const block = mediaBlock(STYLES, 'min-width:\\s*900px[\\s\\S]*?大屏字号')
    // 抓到文件末尾的大屏块：从「大屏排版」标记开始
    const start = STYLES.indexOf('大屏排版')
    expect(start, '找不到大屏排版块').toBeGreaterThan(-1)
    const bigBlock = STYLES.slice(start)

    // 所有设置 font-size 的规则选择器
    const ruleRe = /([.\w\s,>:()\-]+)\{[^}]*font-size:/g
    const sels = [...bigBlock.matchAll(ruleRe)]
      .map((m) => m[1].trim())
      .filter((s) => s.startsWith('.'))

    expect(sels.length, '大屏块里应有若干 font-size 规则').toBeGreaterThan(0)
    for (const sel of sels) {
      const parts = sel.split(/\s+/).filter((p) => p.startsWith('.'))
      expect(
        parts.length,
        `选择器 "${sel}" 特异性不足三档，会被 scoped 规则压过`,
      ).toBeGreaterThanOrEqual(3)
    }
  })

  it('用 width 而不是 device-width', () => {
    /**
     * `device-width` 认的是设备物理尺寸，桌面缩放 / 平板分屏都会让它失效，
     * 是移动端适配里最常见的一个坑。
     */
    expect(STYLES).not.toMatch(/@media[^{]*device-width/)
  })
})

describe('响应式 · 矮视口（横屏）', () => {
  it('存在矮视口断点并压缩了页头与底栏高度', () => {
    const block = mediaBlock(STYLES, 'max-height:\\s*540px')
    expect(block, '缺 max-height 断点').toBeTruthy()
    expect(block, '应压缩 --tabbar-h').toMatch(/--tabbar-h:\s*\d+px/)
    expect(block, '应压缩 --app-header-h').toMatch(/--app-header-h:\s*\d+px/)
  })

  it('压缩后的高度确实比默认小', () => {
    /**
     * 写成变量比对，而不是钉死「44px」——
     * 具体数值可以调，但「必须更小」这个关系不能变。
     */
    const defTab = Number(STYLES.match(/--tabbar-h:\s*(\d+)px/)[1])
    const compact = mediaBlock(STYLES, 'max-height:\\s*540px')
    const compactTab = Number(compact.match(/--tabbar-h:\s*(\d+)px/)[1])
    expect(compactTab, '矮屏下底栏应更矮').toBeLessThan(defTab)
  })

  it('不压缩字号 —— 可读性不该为高度让步', () => {
    const compact = mediaBlock(STYLES, 'max-height:\\s*540px')
    expect(compact, '矮屏断点里不应改 font-size').not.toMatch(/font-size\s*:/)
  })
})

describe('响应式 · TabBar 横屏退化', () => {
  it('矮视口下 TabBar 退化为贴底通栏', () => {
    /**
     * 2026-12 实测：667×375 下浮动胶囊（`position: fixed` 不占文档流）
     * 把「每日一记」卡片切掉，后面入口全看不见。
     * 横屏时用户横向空间已宽裕，纵向每一像素都更值钱。
     */
    const block = mediaBlock(TABBAR, 'max-height:\\s*540px')
    expect(block, 'TabBar 缺矮视口适配').toBeTruthy()
    // 贴左贴底
    expect(block, '应 left: 0').toMatch(/left:\s*0/)
    expect(block, '应 bottom: 0').toMatch(/bottom:\s*0/)
    // 取消居中变换（否则仍会偏一半）
    expect(block, '应取消 translateX 居中').toMatch(/transform:\s*none/)
    // 宽度放开：竖屏时它跟着 --maxw 收窄，通栏时留着会右侧缺角
    expect(block, '应放开 max-width').toMatch(/max-width:\s*none/)
  })

  it('默认（竖屏）仍是浮动胶囊', () => {
    /**
     * 防止为了修横屏把竖屏的胶囊也改掉 —— 那是精心调过的视觉（见组件注释）。
     */
    const base = TABBAR.match(/\.tabbar\s*\{[\s\S]*?\n\}/)
    expect(base, '找不到 .tabbar 基础样式').toBeTruthy()
    expect(base[0], '竖屏应保持浮动').toMatch(/position:\s*fixed/)
    expect(base[0], '竖屏应保留圆角').toMatch(/border-radius:/)
    expect(base[0], '竖屏应保留居中').toMatch(/translateX\(-50%\)/)
  })
})
