import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 「回答正确/错误」横幅与下方答案卡片之间的间距。
 *
 * ## 用户反馈
 *
 *   截图 + 「所有页面，这个回答错误和下面答案卡片太近了，加一下间距，修复一下」
 *
 * 「所有页面」说得很准 —— 这条横幅出现在两个地方，各有各的样式定义：
 *
 * - 刷题页：`.result` 下面是 `.answer__body`（定义在 `styles.css`，两页共用）
 * - 详情页：`.result` 下面是 `.explain`（定义在 `QuestionView.vue`，scoped）
 *
 * 两处原本都是 10px。两个**带底色的色块**上下贴这么近，视觉上会连成一片，
 * 看起来像同一条信息被切成了两半，而不是「本次判定」+「答案与解析」两件事。
 *
 * ## 为什么用读源码而不是渲染断言
 *
 * jsdom 不算布局，`getComputedStyle` 拿不到真实的 margin 叠加结果，
 * 断言「视觉距离」只能靠真实浏览器。这里退一步守住**样式声明本身**：
 * 数值被改小就直接红。仓库里 `bank-tabs.test.js` 的 `.fbar` 间距
 * 也是同一套做法。
 *
 * 注意区分：刷题页**内层**的 `.explain` 是答案卡片**里面**那张「解析」小卡，
 * 它贴着「正确答案」那行，8px 是对的 —— 不该跟着一起放大。
 * 所以下面的断言特意只认 `.answer__body` 与 `QuestionView` 里的 `.explain`。
 */
const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/**
 * 取某个选择器规则块里的某个声明值。
 *
 * 规则块里可能夹着 `/** … *\/` 注释，注释本身带 `{` `}` 不常见但 `*\/`
 * 之后紧跟换行没问题；真正的坑是注释里若写了花括号会把块截断。
 * 这里先剥掉注释再匹配，省得规则块被注释里的字符骗到。
 */
function declOf(css, selector, prop) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`)
  const block = stripped.match(re)
  if (!block) return null
  const m = block[2].match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+);`))
  return m ? m[1].trim() : null
}

const STYLES = read('src/assets/styles.css')
const QUESTION = read('src/views/QuestionView.vue')
const PRACTICE = read('src/views/PracticeView.vue')

/**
 * 「回答正确/错误」横幅的**上方**间距，就是下面答案卡片该对齐的基准。
 *
 * 这条规则不是随手定的 —— 修这个问题的第一版把答案卡片的间距改成 16px，
 * 而横幅自己的 `margin-top` 只有 10px，于是「上紧下松」，用户
 * 「现在有太远了，跟上面那个间距一样不就好了」。
 *
 * **对称比绝对数值重要**：横幅上下等距，它才像一条独立的分隔带。
 * 所以测试守的是「两边相等」，不是「至少多少 px」。
 */
describe('判定横幅与答案卡片的间距应与它上方保持一致', () => {
  it('刷题页：答案卡片上边距 == 横幅上边距', () => {
    const banner = parseInt(declOf(PRACTICE, '.result', 'margin-top'), 10)
    /**
     * 刷题页真正生效的是这条 —— `styles.css` 里的 `.answer__body` 会被它覆盖。
     * 第一次修只改了 `styles.css`，页面看起来一点没变，就是漏了这条。
     */
    const card = parseInt(declOf(PRACTICE, '.qcard-p__scroll .answer__body', 'margin-top'), 10)

    expect(banner, '.result 应有 margin-top').not.toBeNaN()
    expect(card, '`.qcard-p__scroll .answer__body` 应有 margin-top').not.toBeNaN()
    expect(
      card,
      `横幅上间距 ${banner}px、下间距 ${card}px —— 不等就是上紧下松，看着别扭`,
    ).toBe(banner)
  })

  it('详情页：解析块上边距 == 横幅上边距', () => {
    const banner = parseInt(declOf(QUESTION, '.result', 'margin-top'), 10)
    const card = parseInt(declOf(QUESTION, '.explain', 'margin-top'), 10)

    expect(banner, '.result 应有 margin-top').not.toBeNaN()
    expect(card, '`.explain` 应有 margin-top').not.toBeNaN()
    expect(
      card,
      `横幅上间距 ${banner}px、下间距 ${card}px —— 不等就是上紧下松，看着别扭`,
    ).toBe(banner)
  })

  it('全局 `.answer__body` 不能是 0（那是「贴死」的旧值）', () => {
    const v = declOf(STYLES, '.answer__body', 'margin-top')
    expect(v, '.answer__body 应有 margin-top').toBeTruthy()
    expect(parseInt(v, 10), `.answer__body 的 margin-top 是 ${v}，0 会让两块色块贴死`)
      .toBeGreaterThan(0)
  })

  /**
   * 反向守卫：刷题页内层的 `.explain` 在答案卡片**内部**，
   * 贴着「正确答案 A、B、C」那行，属于同一块内容，8px 才合适。
   * 若哪天有人「统一间距」把它也改成和外部一样大，卡片内部会显得松散。
   */
  it('刷题页内层解析卡保持紧凑（它是答案卡片内部，不该跟着放大）', () => {
    const v = declOf(PRACTICE, '.explain', 'margin-top')
    expect(v, 'PracticeView 的 .explain 应有 margin-top').toBeTruthy()
    const px = parseInt(v, 10)
    const outer = parseInt(declOf(PRACTICE, '.qcard-p__scroll .answer__body', 'margin-top'), 10)
    expect(px, `内层 .explain 是 ${px}px，应小于外层卡片间距 ${outer}px`)
      .toBeLessThan(outer)
  })

  /**
   * ## `.graduate` 夹在两条横幅中间（2026-12 自检发现）
   *
   * DOM 顺序：`.result`（回答正确/错误）→ `.graduate`（已移出错题本）→ `.answer`。
   * 父容器 `.qcard-p__scroll` 是普通 block，相邻兄弟的 `margin-top` 会**合并**
   * （取大者，不是相加）。
   *
   * 这条测试特别值得留：**用户从头到尾没报过这个 bug** ——
   * 它只在「同一题连对 3 次、恰好移出错题本」那一瞬间出现，
   * 平时看不到。是自检时顺着 DOM 顺序读出来的。
   *
   * 原来的值是 8px，比别处的 10px 小，`.graduate` 上下都偏紧。
   * 而 `.answer__body` 的 10px **不参与**这里的合并 ——
   * `.answer` 无 margin，`.answer__inner { overflow: hidden }` 形成 BFC，
   * 卡片的 margin 被困在内部。
   */
  it('刷题页：毕业提示与其它横幅间距一致（原来 8px 偏紧）', () => {
    const graduate = parseInt(declOf(PRACTICE, '.graduate', 'margin-top'), 10)
    const banner = parseInt(declOf(PRACTICE, '.result', 'margin-top'), 10)

    expect(graduate, '.graduate 应有 margin-top').not.toBeNaN()
    expect(
      graduate,
      `.graduate 是 ${graduate}px，而 .result 是 ${banner}px —— ` +
        '两者相邻且会合并，不相等就会显得一张紧一张松',
    ).toBe(banner)
  })
})
