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

/** 取某个选择器规则块里的某个声明值 */
function declOf(css, selector, prop) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`${esc}\\s*\\{([^}]*)\\}`)
  const block = css.match(re)
  if (!block) return null
  const m = block[1].match(new RegExp(`${prop}\\s*:\\s*([^;]+);`))
  return m ? m[1].trim() : null
}

const STYLES = read('src/assets/styles.css')
const QUESTION = read('src/views/QuestionView.vue')

describe('判定横幅与答案卡片的间距', () => {
  it('刷题页：答案卡片上边距至少 14px（原来 10px 太挤）', () => {
    const v = declOf(STYLES, '.answer__body', 'margin-top')
    expect(v, '.answer__body 应有 margin-top').toBeTruthy()
    const px = parseInt(v, 10)
    expect(px, `.answer__body 的 margin-top 是 ${v}，太小会与「回答错误」横幅粘在一起`)
      .toBeGreaterThanOrEqual(14)
  })

  it('详情页：解析块上边距至少 14px（原来 10px 太挤）', () => {
    const v = declOf(QUESTION, '.explain', 'margin-top')
    expect(v, 'QuestionView 的 .explain 应有 margin-top').toBeTruthy()
    const px = parseInt(v, 10)
    expect(px, `.explain 的 margin-top 是 ${v}，太小会与「回答错误」横幅粘在一起`)
      .toBeGreaterThanOrEqual(14)
  })

  /**
   * 反向守卫：刷题页内层的 `.explain` 在答案卡片**内部**，
   * 贴着「正确答案 A、B、C」那行，属于同一块内容，8px 才合适。
   * 若哪天有人「统一间距」把它也改成 16px，卡片内部会显得松散，这里拦一下。
   */
  it('刷题页内层解析卡保持紧凑（它是答案卡片内部，不该跟着放大）', () => {
    const practice = read('src/views/PracticeView.vue')
    const v = declOf(practice, '.explain', 'margin-top')
    expect(v, 'PracticeView 的 .explain 应有 margin-top').toBeTruthy()
    const px = parseInt(v, 10)
    expect(px, `PracticeView 内层 .explain 是 ${v}，它在答案卡片内部应保持紧凑`)
      .toBeLessThan(14)
  })
})
