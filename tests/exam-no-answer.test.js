import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 限时自测「答题中不给看答案」的**源码守卫**。
 *
 * 2026-12 复查时从截图里发现的：每日一刷答题中，选完一个选项，
 * 选项角标立刻标出「错误」「漏选」—— 等于边考边报答案。
 *
 * 根因是「不给看答案」这件事在代码里有**两处独立实现**：
 *
 *   1. 答案与解析区 —— 一直有 `v-if="canRevealAnswer"`
 *   2. 选项判定角标 —— 只看 `submitted`，漏了 `canRevealAnswer`
 *
 * 于是第 1 处守住了、第 2 处漏了。这类「同一规则两处实现、只改了一处」
 * 的问题没法靠单点测试覆盖（每个 v-if 单独看都合理），所以这里守一条
 * **结构约束**：选项状态必须和答案解析同一个条件。
 */

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

describe('限时自测答题中不给看答案', () => {
  const src = read('src/views/PracticeView.vue')

  it('选项判定角标必须接入 canRevealAnswer', () => {
    const fn = src.match(/const optionStates = computed\(\(\)[\s\S]*?\n\)/)
    expect(fn, 'optionStates 找不到').toBeTruthy()
    // 必须同时判 canRevealAnswer，否则限时自测里选题即见对错
    expect(fn[0]).toMatch(/canRevealAnswer\.value/)
    expect(fn[0]).toMatch(/submitted\.value/)
  })

  it('canRevealAnswer 的定义仍然排除「自测答题中」', () => {
    const def = src.match(/const canRevealAnswer = computed\(\(\) => [^\n]*\)/)
    expect(def, 'canRevealAnswer 找不到').toBeTruthy()
    // 自测（isDrill）下必须还要 finished 或 reviewing 才放行
    expect(def[0]).toMatch(/isDrill/)
    expect(def[0]).toMatch(/finished/)
    expect(def[0]).toMatch(/reviewing/)
  })

  it('答案与解析区也用同一个条件（两处不能分叉）', () => {
    /**
     * 解析区必须出现 canRevealAnswer，且至少有 2 处 v-if 用它
     * （选择题一份、简答题一份）。
     *
     * 2026-12：条件后面追加了 `&& hasAnswerData`（渐进式补答案：
     * 分片还没到时不要渲染一个空的「正确答案」框）。所以这里匹配
     * **前缀**而不是等号闭合 —— 允许追加 `&& xxx`，但绝不允许
     * 把它换成别的条件（那样两处就又分叉了）。
     */
    const uses = src.match(/v-if="canRevealAnswer\b/g) || []
    expect(uses.length).toBeGreaterThanOrEqual(2)
  })

  /**
   * 渐进式补答案引入的新风险：答案区多了一个 `hasAnswerData` 条件，
   * 若哪天有人把它写成**独立**的另一个 v-if（`v-if="hasAnswerData"`），
   * 限时自测就能绕过 canRevealAnswer 看到答案。
   * 所以守住：任何出现 hasAnswerData 的 v-if 必须同时带 canRevealAnswer。
   */
  it('hasAnswerData 只能作为 canRevealAnswer 的附加条件，不能单独放行', () => {
    const withAnswer = src.match(/v-if="[^"]*hasAnswerData[^"]*"/g) || []
    expect(withAnswer.length).toBeGreaterThan(0)
    for (const cond of withAnswer) {
      expect(cond, `${cond} 必须同时判 canRevealAnswer`).toMatch(/canRevealAnswer/)
    }
  })

  /**
   * 图标的「判定后置灰 / 只读」也属于同一类：答题中不能让用户
   * 通过界面反馈推断对错。这里只守最直接的那条 —— 选项状态。
   */
  it('限时自测与普通刷题的判定行为必须能区分', () => {
    // optionStates 若写成恒等于 optionState(...)，两种模式就没有区别了
    expect(src).not.toMatch(/const optionStates = computed\(\(\) =>\s*optionState\(/)
  })
})
