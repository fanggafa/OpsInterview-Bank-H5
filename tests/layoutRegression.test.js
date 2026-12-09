import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 布局回归守卫（2026-12 补）。
 *
 * ## 背景
 *
 * 两个真实发生的线上问题：
 *
 * **① 深色模式下首页百分比看不清**
 *
 * 首页 hero 卡片是深色渐变 + 白字（`color: #fff`），环形进度内孔用了
 * `rgba(255,255,255,.95)` 的**半透明白**，环内文字又用了 `--c-text`。
 * 浅色主题下 `--c-text` 是深色，没问题；深色主题下 `--c-text` 变成浅色
 * （#eef1f6），于是**白字落在白底上**，几乎看不见。
 *
 * 根因：hero 是「固定深色」的区域，但内部文字颜色跟随了主题。
 *
 * **② 题号与题干重叠**
 *
 * `.qcard__index` 固定 `width: 20px`。单/双位数够用，但题号到 4 位数
 * （题库 3309 题，最大题号如 3305）时内容需 28px，溢出 8px 压在题干上。
 *
 * 根因：用固定宽度容纳**长度会增长**的内容。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/** 去掉 CSS 注释，避免注释里的示例代码被误判 */
const stripCssComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')

/** 取某个选择器的样式块（已去注释） */
function styleBlock(src, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = stripCssComments(src).match(new RegExp(`${esc}\\s*\\{([^}]*)\\}`, 's'))
  return m ? m[1] : ''
}

describe('布局回归 · 深色模式下的固定深色区域', () => {
  it('首页环形进度：环内文字必须是固定色，不能跟随主题', () => {
    const src = read('src/views/HomeView.vue')

    // hero 是固定深色渐变 + 白字
    expect(src).toContain('color: #fff')
    expect(src).toContain('--grad-hero')

    const ringText = styleBlock(src, '.hero__ring :deep(.ring__text)')
    expect(ringText, '缺少 .ring__text 覆盖').toBeTruthy()
    expect(ringText, '环内百分比不能用 --c-text（深色主题下与白底冲突）').not.toContain('var(--c-text)')

    // 孔背景必须是实色白，不能半透明（会透出 hero 渐变）
    const holeVar = stripCssComments(src).match(/--ring-hole-bg:\s*([^;]+);/)?.[1]?.trim()
    expect(holeVar, '缺少 --ring-hole-bg').toBeTruthy()
    expect(holeVar, '孔背景不能用 rgba 半透明白').not.toMatch(/rgba\(/)
  })

  it('环形 label 也不能用会变色的 token', () => {
    const src = read('src/views/HomeView.vue')
    const label = styleBlock(src, '.hero__ring :deep(.ring__label)')
    expect(label, '缺少 .ring__label 覆盖').toBeTruthy()
    expect(label).not.toContain('var(--c-text-3)')
  })
})

describe('布局回归 · 题号宽度自适应', () => {
  it('题目卡片题号不能用固定 width', () => {
    const block = styleBlock(read('src/components/QuestionCard.vue'), '.qcard__index')
    expect(block, '缺少 .qcard__index 样式').toBeTruthy()

    expect(block, '题号必须用 min-width 而非固定 width（4 位题号会溢出）').toMatch(/min-width:/)
    expect(block, '题号需要 white-space: nowrap 防止折行').toMatch(/white-space:\s*nowrap/)
    // 禁止裸 width（min-width / max-width 不算）
    expect(block, '题号不能有固定 width').not.toMatch(/(?<![-\w])width:\s*\d+px/)
  })

  it('刷题页序号同样自适应', () => {
    const block = styleBlock(read('src/views/PracticeView.vue'), '.rl__no')
    expect(block, '缺少 .rl__no 样式').toBeTruthy()
    expect(block).toMatch(/min-width:/)
    expect(block, '序号不能有固定 width').not.toMatch(/(?<![-\w])width:\s*\d+px/)
  })

  it('答案解析的序号列已用 min-width（既有实现，防回退）', () => {
    const block = styleBlock(read('src/components/AnswerText.vue'), '.ans-list__num')
    expect(block).toMatch(/min-width:/)
  })
})
