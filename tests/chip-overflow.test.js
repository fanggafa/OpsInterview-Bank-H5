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
    /**
     * 轨道定义只在 `.fbar__group--sub` 的 `--sub-cols` 上写一次，
     * 首行（全部分类 + ←）和选项区都引用它 —— 两块因此严格等宽。
     * 所以这里查的是那个变量，而不是某一条规则里的字面量。
     */
    const block = bankView.match(/--sub-cols:\s*([^;]+);/)
    expect(block, '找不到分类区轨道定义').toBeTruthy()
    const rule = block[1]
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
    // 两块共用同一套轨道（首行 + 选项区），否则等宽就断了
    expect(bankView, '首行要用同一套轨道').toMatch(
      /\.fbar__group--sub \.fbar__subhead\s*\{[^}]*grid-template-columns:\s*var\(--sub-cols\)/,
    )
    expect(bankView, '选项区要用同一套轨道').toMatch(
      /\.fbar__group--sub \.fbar__wrap\s*\{[^}]*grid-template-columns:\s*var\(--sub-cols\)/,
    )
    // 行内间距仍是 6px（不能改回 space-between 那种几十 px）
    expect(bankView, '行内间距保持 6px').toMatch(/gap:\s*6px/)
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
   *
   * 选择器是 `.fbar__group--sub .chip--sm:not(.chip--back)` —— 首行的
   * 「全部分类」和选项区的分类**共用这一条**（2026-12-18 用户要求
   * 「全部分类可以也一样，左边文字右边数字」）。只排除「←」：
   * 它中心只有一个箭头，居中才对。
   */
  it('二级分类 chip 文字靠左、题量靠右', () => {
    const block = bankView.match(/\.fbar__group--sub \.chip--sm:not\(\.chip--back\)\s*\{[^}]*\}/)
    expect(block, '找不到二级分类 chip 规则').toBeTruthy()
    expect(block[0], '要两端对齐').toMatch(/justify-content:\s*space-between/)
    // 长分类名要能省略，不能撑破单元格
    expect(block[0], '要被网格约束').toMatch(/min-width:\s*0/)
    // 这条规则必须同时覆盖首行的「全部分类」（不能只挂在 .fbar__wrap 上）
    expect(block[0], '首行也要左名右数').not.toMatch(/fbar__wrap/)
  })

  /**
   * 「←」和分类选项**等宽**并贴右边缘（2026-12-18 改，用户要求）。
   *
   * 上一版箭头只有 31px 一个小方块，用户嫌「箭头按钮太小了」；
   * 这一版把它做成和右边那列 chip 一模一样的宽度，且钉在首行最右。
   *
   * 宽度不能写死像素：列数由面板宽度决定（2 列 / 3 列），轨道宽随列数变。
   * 所以箭头不自己定宽度，而是**直接落进首行那张网格**，宽度由
   * `--sub-cols` 的轨道给 —— 与选项区的轨道完全同源，任一档面板、
   * 任一列数下都和选项等宽、右边缘同线。
   */
  it('「←」与分类选项等宽并贴右边缘', () => {
    const block = bankView.match(/(^|\n)\.fbar__group--sub \.chip--back\s*\{[^}]*\}/)
    expect(block, '找不到箭头定位规则').toBeTruthy()
    const rule = block[0]
    /**
     * `grid-column: -2 / -1`：钉进首行的最后一列。
     *
     * 为什么不自然排：自然排只会落在第 2 列，3 列面板下右边缘停在
     * 284.7，而下面 chip 的右边缘是 430 —— 就是用户截图里的
     * 「箭头没对齐上面的边」。钉到最后一列后两者同为轨道右边界。
     */
    expect(rule, '要钉进最后一列').toMatch(/grid-column:\s*-2\s*\/\s*-1/)
    // 宽度交给轨道，不能写死像素或自己算百分比
    expect(rule, '宽度不能写死').not.toMatch(/width:\s*\d+px/)
    expect(rule, '宽度不能自己算').not.toMatch(/width:\s*calc\(/)
    // 不该再靠外边距把自己推到右边（那是 flex 时代的做法）
    expect(rule, '不该靠 auto 外边距').not.toMatch(/margin-left:\s*auto/)
    // 首行的网格轨道必须和选项区同源，否则等宽断掉
    expect(bankView, '首行要用同一套轨道').toMatch(
      /\.fbar__group--sub \.fbar__subhead\s*\{[^}]*grid-template-columns:\s*var\(--sub-cols\)/,
    )
    // 不许给 chip 流上 space-between（会毁掉 6px 行内间距）
    const wrap = bankView.match(/\.fbar__wrap\s*\{[^}]*\}/)
    expect(wrap[0]).not.toMatch(/justify-content:\s*space-between/)
  })

  /**
   * 首行独占：「全部分类 + ←」在选项区**上面**，选项从第二行起
   * （2026-12-18 改，用户要求「全部分类和箭头固定在第一行，
   * 所有分类选项都从第二行开始」）。
   *
   * 首行不再挂左侧标签 —— 第一格就是「全部分类」，它自己说明了
   * 这一层在选什么，标签是冗余的。
   */
  it('首行独立承载「全部分类 + ←」，选项网格另起一行', () => {
    expect(bankView).toMatch(/class="fbar__subhead"/)
    // 首行第一格是「全部分类」，不再是「全部」
    expect(bankView, '首行要写「全部分类」').toMatch(/全部分类/)
    // 二级行不再有左侧标签
    expect(bankView, '不再挂分类标签').not.toMatch(/<span class="fbar__label">分类<\/span>/)
    // 首行是网格，与选项区共用同一套轨道
    const head = bankView.match(/\.fbar__group--sub \.fbar__subhead\s*\{[^}]*\}/)
    expect(head, '找不到首行容器规则').toBeTruthy()
    expect(head[0], '首行是网格').toMatch(/display:\s*grid/)
    // 选项区与首行分开一块，并且有上间距（否则两行会粘在一起）
    const wrap = bankView.match(/\.fbar__group--sub \.fbar__wrap\s*\{[^}]*\}/)
    expect(wrap[0], '选项区要和首行拉开').toMatch(/margin-top:\s*6px/)
    // 二级行本身不再是 flex 一行
    const sub = bankView.match(/\.fbar__group--sub\s*\{[^}]*\}/)
    expect(sub[0], '二级行改为上下两块').toMatch(/display:\s*block/)
  })
})
