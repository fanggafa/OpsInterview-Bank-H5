import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 回归：题库页「分类胶囊里的文字撑出边框」。
 *
 * ## 原始 bug
 *
 * 分类网格曾用固定列宽 `grid-template-columns: minmax(104px, 1fr)`，
 * 而分类名长度差异极大（`MySQL` 5 字符 vs `iptables/firewalld` 19 字符），
 * 固定窄列宽容不下长名字 → 文字溢出胶囊边框。
 *
 * ## 这个测试真正要守的是什么
 *
 * 不是「必须用 flex」或「必须用 grid」—— 那是手段，不是目的。
 * 真正要守的是三件事：
 *
 * 1. **列/项宽度不能被内容撑破**（`min-width: 0`，否则 flex/grid 都会溢出）
 * 2. **文字超出时有省略**（`text-overflow: ellipsis`）
 * 3. **文字与计数分属独立容器**，计数不被压缩（`flex-shrink: 0`）
 *
 * ## 分类网格搬进 BankView 之后（2026-12）
 *
 * 分类网格从 styles.css 的 `.chip-grid` 搬进 `BankView.vue` 的 `.fbar__grid`，
 * 四组筛选用 `.fbar__wrap`（flex 换行）。旧的 `.chip-grid*` / `.chip-wrap`
 * 已无使用者并删除，所以这里改为检查 `BankView.vue` 里的新类名，
 * 但**三条约束一个字都没放松**。
 *
 * jsdom 不做布局计算，无法断言实际渲染宽度，因此这里检查源码 CSS 规则。
 */
const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

describe('分类胶囊不再溢出', () => {
  const bankView = read('src/views/BankView.vue')

  it('.fbar__grid 的列宽由容器决定，不被内容撑破', () => {
    const block = bankView.match(/\.fbar__grid\s*\{[^}]*\}/)
    expect(block, '找不到 .fbar__grid').toBeTruthy()
    const rule = block[0]

    /**
     * 必须是「列宽可控」的写法：`minmax(0, 1fr)` ——
     * 那个 0 就是防撑破的关键，换成 `auto` 或固定 px 都会重蹈覆辙。
     */
    expect(rule).toMatch(/display:\s*grid/)
    expect(rule).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('网格子项允许收缩，不会把容器撑破', () => {
    const block = bankView.match(/\.fbar__cell\s*\{[^}]*\}/)
    expect(block, '找不到 .fbar__cell').toBeTruthy()
    expect(block[0]).toMatch(/min-width:\s*0/)
  })

  it('chip 流允许收缩并换行', () => {
    const block = bankView.match(/\.fbar__wrap\s*\{[^}]*\}/)
    expect(block, '找不到 .fbar__wrap').toBeTruthy()
    const rule = block[0]
    expect(rule).toMatch(/display:\s*flex/)
    expect(rule).toMatch(/flex-wrap:\s*wrap/)
    // 不设 max-height：高度由内容决定，不制造内部滚动
    expect(rule).not.toContain('max-height')
  })

  it('基础 .chip 带 min-width:0，子项才能正常收缩', () => {
    const css = read('src/assets/styles.css')
    const block = css.match(/^\.chip\s*\{[^}]*\}/m)
    expect(block).toBeTruthy()
    expect(block[0]).toMatch(/min-width:\s*0/)
  })

  it('分类名与计数分属独立容器，名字超出时可省略', () => {
    // 文字容器：必须能省略，否则会撑出胶囊
    expect(bankView).toMatch(/\.chip__label\s*\{[^}]*text-overflow:\s*ellipsis/)
    expect(bankView).toMatch(/\.chip__label\s*\{[^}]*min-width:\s*0/)
    // 计数：不能被压缩掉
    expect(bankView).toMatch(/\.chip__count\s*\{[^}]*flex-shrink:\s*0/)

    /**
     * 计数与分类名之间要有看得出的间隔（2026-12 改，用户反馈
     * 「分类名和数字没间隔」）。
     *
     * 原先 3px：在 10px 的数字旁几乎分辨不出边界，截图里
     * 「自动化与配置管理133」连成一串。这里锁 5px，防止有人改回去。
     */
    const count = bankView.match(/\.chip__count\s*\{[^}]*\}/)
    expect(count, '找不到 .chip__count').toBeTruthy()
    expect(count[0], '计数与分类名之间至少留 5px').toMatch(/margin-left:\s*5px/)
  })

  it('网格格子里的组名同样可省略，不让长组名撑破格子', () => {
    expect(bankView).toMatch(/\.fbar__cell-name\s*\{[^}]*text-overflow:\s*ellipsis/)
    expect(bankView).toMatch(/\.fbar__cell-name\s*\{[^}]*white-space:\s*nowrap/)
  })
})
