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
    // 锚到行首：二级分类行也有 .fbar__wrap（那条是 grid），这里测的是公共规则
    const block = bankView.match(/(^|\n)\.fbar__wrap\s*\{[^}]*\}/)
    expect(block, '找不到公共 .fbar__wrap').toBeTruthy()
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

  /**
   * 分类 chip 等宽、铺满整行、文字靠左题量靠右（2026-12 三次返工）。
   *
   * 136px 不是拍的：无头 Chrome 按真实题量渲染 33 个分类后逐个量宽度，
   * 最宽是「自动化与配置管理 133」= 133.69px（含 9px 内边距、1px 边框、
   * 5px 名称/题量间距）。取整到 136 留 2.3px 余量。
   *
   * 但**列数不写死**：由 136px 能塞下几颗决定（用户要求「3 列，箭头不够
   * 放就默认去下一行」）。420 宽的面板一行放得下 3 颗就是 3 列，310 宽就是
   * 2 列，浏览器自己算。
   *
   * 这里锁四件事，缺一就退回用户截图里那几种错：
   *   1. auto-fill + minmax(136px, 1fr)：等宽、列数自适应、且铺满整行
   *      ——铺满是「箭头能对齐」的前提（见下面的箭头用例）
   *   2. 只作用在二级分类行，别把四组筛选项也撑成方块
   *   3. 内层 min(136px, calc(50% - 3px))：320 档面板只有 270px，
   *      两个 136 需要 278，这一档收到 132 才塞得下第二颗
   *   4. justify-content: space-between：文字在左、数字在右
   */
  it('二级分类 chip 用 auto-fill 等宽网格，列数由 136px 决定', () => {
    const block = bankView.match(/\.fbar__group--sub \.fbar__wrap\s*\{[^}]*\}/)
    expect(block, '找不到二级分类行的网格规则').toBeTruthy()
    const rule = block[0]
    expect(rule, '要用 grid').toMatch(/display:\s*grid/)
    // auto-fill 而不是 auto-fit：空轨道也保留，列线稳定
    expect(rule, '列数要自适应').toMatch(/repeat\(auto-fill,/)
    expect(rule, '等宽基准取 136px').toMatch(/minmax\(min\(136px,/)
    // 1fr 让轨道铺满整行 —— 否则每行右边留白，箭头就对不齐
    expect(rule, '轨道要铺满整行').toMatch(/1fr\)\)/)
    /**
     * 窄屏上限必须留。320px 档面板 270px，两个 136px 需要 278px，
     * 内层 min() 在这一档把基准收到 132px，正好占满一行两颗。
     */
    expect(rule, '窄屏要有 50% 上限').toMatch(/calc\(50% - 3px\)/)
    // 行内间距仍是 6px（不能改回 space-between 那种几十 px）
    expect(rule, '行内间距保持 6px').toMatch(/gap:\s*6px/)
  })

  it('等宽规则只作用于二级分类行，不波及四组筛选项', () => {
    // 四组筛选项仍是自适应宽度：写死 136px 会把「全部/单选」撑成大方块
    expect(bankView).not.toMatch(/\.fbar__wrap \.chip--sm[^{]*\{[^}]*width:\s*136px/)
    // 而二级行的规则必须挂 .fbar__group--sub 前缀
    expect(bankView).toMatch(/\.fbar__group--sub \.chip--sm:not\(\.chip--back\)\s*\{/)
    // 网格不能挂到公共 .fbar__wrap 上，否则四组筛选项全变成网格
    const wrap = bankView.match(/(^|\n)\.fbar__wrap\s*\{[^}]*\}/)
    expect(wrap, '找不到公共 .fbar__wrap').toBeTruthy()
    expect(wrap[0], '公共 chip 流不能是 grid').not.toMatch(/display:\s*grid/)
  })

  /**
   * 文字在左、数字在右（2026-12 改，用户要求）。
   *
   * `.chip` 全局是 `justify-content: center`（内容整体居中）。等宽之后，
   * 居中会让每颗 chip 的题量停在参差的横向位置，扫读时对不上列。
   * 两端对齐后「等宽 + 左名右数」就是一张表格。
   */
  it('二级分类 chip 文字靠左、题量靠右', () => {
    const block = bankView.match(/\.fbar__group--sub \.chip--sm:not\(\.chip--back\)\s*\{[^}]*\}/)
    expect(block, '找不到二级分类 chip 规则').toBeTruthy()
    expect(block[0], '要两端对齐').toMatch(/justify-content:\s*space-between/)
    // 长分类名要能省略，不能撑破单元格
    expect(block[0], '要被网格约束').toMatch(/min-width:\s*0/)
  })

  /**
   * 「←」右边缘必须与上方每一列 chip 的右边缘在同一条竖线上（2026-12 改）。
   *
   * 曾经用 `margin-left: auto`（flex）贴的是**面板**右边缘，而 136×3 = 420
   * 在 430 的面板里还差 10px 没填满，箭头比上面每行 chip 多探出一截 ——
   * 用户截图里的「箭头没对齐上面的边」。
   *
   * 现在的做法：`grid-column: auto / -1` 让箭头从自动位置一直跨到最后一列，
   * `justify-self: end` 把它推到该跨区的右端 = 最后一列右边缘 = 铺满后的
   * 面板右边缘 = 上面 chip 的右边缘。
   *
   * 为什么不写 `grid-column: -2 / -1`：那样箭头固定占最后一列，4 颗 chip
   * 进 3 列时中间那列空出来变成行中间一个洞（Git/GitLab ｜ 空 ｜ ←）。
   */
  it('「←」跨到最后一列并右对齐，右边缘与 chip 同线', () => {
    const block = bankView.match(/\.fbar__group--sub \.chip--back\s*\{[^}]*\}/)
    expect(block, '找不到箭头定位规则').toBeTruthy()
    expect(block[0], '要跨到最后一列').toMatch(/grid-column:\s*auto\s*\/\s*-1/)
    expect(block[0], '要按列右边缘对齐').toMatch(/justify-self:\s*end/)
    // 不许退回 flex 的 auto 外边距（那会贴面板右边缘，重新错位）
    expect(block[0], '不能再靠 margin-left:auto').not.toMatch(/margin-left:\s*auto/)
    // 不许给 chip 流上 space-between（会毁掉 6px 行内间距）
    const wrap = bankView.match(/\.fbar__wrap\s*\{[^}]*\}/)
    expect(wrap[0]).not.toMatch(/justify-content:\s*space-between/)
  })
})
