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

describe('响应式 · 题库双列（≥900px）', () => {
  const BANK = read('src/views/BankView.vue')

  /**
   * 2026-12：外壳放宽到 939px 后，题库单列每行 73px、一屏只看得到 6 题，
   * 而行的宽度已经到「标题离右侧星标 800px」。空间浪费在行内，不在行数。
   * 改双列后 8 题只占 393px，一屏全部可见。
   */

  it('双列只在 ≥900px 生效，手机档不动', () => {
    /**
     * 断言方式：`grid-template-columns: repeat(2, ...)` 必须出现在
     * 一条 `min-width: 900px` 的 media 块里面。
     *
     * 若有人把双列写成无 media 包裹的裸规则，手机上会立刻变两列 ——
     * 390px 下每列只有 183px，题干会碎成一片。
     */
    const idx = BANK.indexOf('grid-template-columns: repeat(2')
    expect(idx, '题库没有双列规则').toBeGreaterThan(-1)

    // 往前找最近的 @media，确认包在 900px 断点里
    const before = BANK.slice(0, idx)
    const lastMedia = before.lastIndexOf('@media')
    expect(lastMedia, '双列规则应被 @media 包裹').toBeGreaterThan(-1)
    const mediaHead = before.slice(lastMedia)
    expect(mediaHead, '双列必须挂在 min-width: 900px 断点上').toMatch(/min-width:\s*900px/)
    /**
     * 光有宽度不够。2026-12 实测踩到：iPhone 15 Pro Max 横过来是
     * 932×430 —— 宽度过了 900px 会被判成双列，但它只有 430px 高，
     * 一屏只放得下 4 行，卡片只剩 220px 宽，题干挤成 3~4 行，
     * 比单列还难看。加 `orientation: landscape` + `min-height: 500px`
     * 才真正锁住「平板横屏 / 桌面」这个范围。
     */
    expect(mediaHead, '双列必须限定横屏，避免大屏手机横屏误入').toMatch(/orientation:\s*landscape/)
    expect(mediaHead, '双列必须限定最小高度，避免超扁窗口').toMatch(/min-height:\s*500px/)

    // 且在这条 @media 之前不能已经闭合。
    // 此刻应当正好开着两层：`@media {` 和 `.list {`，一个 `}` 都没有。
    const braces = mediaHead.split('').reduce((n, ch) => n + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0)
    expect(braces, '双列规则落在了 @media 块外面').toBe(2)
    expect(mediaHead, '双列规则前不该出现闭合括号').not.toMatch(/\}/)
  })

  it('双列用 grid 而不是 column-count', () => {
    /**
     * `column-count` 是纵向优先（先填满第一列再开第二列），
     * 阅读顺序变成 1↓2↓3 再 4↓5↓6，与 DOM 序号不一致，
     * 键盘 Tab 顺序和读屏都会错位。grid 是横向优先：1 2 / 3 4。
     */
    expect(BANK, '不该用 column-count 做题库双列').not.toMatch(/column-count\s*:/)
    const idx = BANK.indexOf('grid-template-columns: repeat(2')
    expect(BANK.slice(Math.max(0, idx - 400), idx), '双列容器应是 grid').toMatch(/display:\s*grid/)
  })

  it('同排卡片等高 —— 子项要撑满且徽标顶底', () => {
    /**
     * 踩过的坑：grid 会把同一排的 `li` 拉成等高，但卡片是 `li` 里的
     * 普通块级元素，不会自动撑满 —— 实测一行文字的卡片 73px、
     * 两行的 97px，卡片底下漏出 23px 空白，一排看着像错位。
     *
     * 修法三件套，缺一不可：
     * ① `li` 纵向 flex —— 给子项一个可撑满的容器
     * ② 卡片 `height: 100%` —— 跟着 `li` 的等高走
     * ③ 卡片纵向 flex + `qcard__meta { margin-top: auto }` ——
     *    徽标行顶到底部，多余高度落在题干与徽标之间
     */
    expect(BANK, '① li 应纵向 flex').toMatch(/\.list\s*>\s*li\s*\{[^}]*display:\s*flex/)
    expect(BANK, '② 卡片应撑满 li（绑定到 margin-bottom:0 那条规则）').toMatch(
      /:deep\(\*\)[\s\S]{0,300}?height:\s*100%/,
    )
    /**
     * ③ 断言必须绑定到 `.qcard__meta` 那条规则上。
     *
     * 早先这里只写 `/margin-top:\s*auto/` —— 结果**注释里**也写了这串
     * （「让 `qcard__meta` 能用 `margin-top: auto`」），把规则删掉测试
     * 照样绿。变异测试才发现的。
     */
    expect(BANK, '③ 徽标行应顶到底部（绑定 .qcard__meta 规则）').toMatch(
      /:deep\(\.qcard\)\s+\.qcard__meta\s*\{[^}]*margin-top:\s*auto/,
    )
  })

  it('`>` 后面不能再跟 `:deep()` —— 编译器不转换，规则静默失效', () => {
    /**
     * 2026-12 踩坑，代价是「密度改动看起来生效了一半」：
     *
     * `:deep()` 只能是**一条复合选择器的最后一段**。写成
     * `> :deep(.qcard) > :deep(.qcard__meta)` 时，第二个 `:deep` 前面
     * 紧邻 `>`，Vue scoped 编译器**不再转换它**，编译产物里留着字面量
     * `> :deep(.qcard__meta)` —— 匹配不到任何元素，规则静默失败。
     *
     * 实测：卡片内边距 7px 生效了（那条只有一个 `:deep`），
     * 但徽标上边距仍是 8px、题干行高仍是 20.3px，卡片高 85 而非 79，
     * 375×667 只挤出 5 题而不是目标 6 题。
     *
     * 正确写法：`:deep()` 之后用后代选择器（空格）续写。
     *
     * ⚠️ 检查前必须**先剥掉注释**：本文件的注释里就写着这个反例
     * （`` `> :deep(.qcard) > :deep(.qcard__meta)` ``），
     * 不剥离的话测试会匹配到自己的说明文字，永远红或永远绿。
     */
    const code = BANK.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const bad = code.match(/:\s*deep\([^)]*\)\s*>\s*:deep\(/g)
    expect(bad, `发现 ${bad && bad.length} 处 \`> :deep()\`，编译后不生效`).toBeNull()
  })

  it('卡片自带的 margin-bottom 在双列下要归零', () => {
    /**
     * `.qcard` 自己带 `margin-bottom: 8px`（单列行距）。grid 里间距应由
     * `gap` 统一管理，否则纵向 8(gap)+8(margin)=16px、横向只有 8px，
     * 行列间距不均。
     */
    expect(BANK, '双列下应清掉卡片 margin-bottom').toMatch(
      /\.list\s*>\s*li\s*>\s*:deep\(\*\)[\s\S]{0,200}?margin-bottom:\s*0/,
    )
  })
})

describe('响应式 · 单列密度（矮屏一屏看几题）', () => {
  const BANK = read('src/views/BankView.vue')

  /**
   * 2026-12：375×667 下**只能看到 4 题**，题库又是停留最久的页面，
   * 翻页极频繁。压缩后 6 题（390×844 从 6 → 8）。
   *
   * 纵向空间来自三处：卡片内边距 10→7、徽标上边距 8→5、题干行高 1.45→1.35，
   * 加上搜索/筛选 38→32、页头 48→40。列表顶从 150 降到 126，卡片 91→79。
   */

  it('压缩只在矮屏生效 —— 用 max-height，不是 max-width', () => {
    /**
     * 缺的是**纵向**空间：390×844 已经能看 6 题，不需要压；667 高的才紧。
     * 若按 max-width 触发，高屏手机（430×932）也会被压扁 —— 那是白损失。
     */
    const idx = BANK.indexOf('max-height: 720px')
    expect(idx, '缺少矮屏密度断点').toBeGreaterThan(-1)
    const head = BANK.slice(idx, idx + 80)
    expect(head, '应同时限定窄屏，避免压到平板双列档').toMatch(/max-width:\s*899px/)
  })

  it('卡片三处一起省（内边距 / 徽标边距 / 题干行高）', () => {
    const idx = BANK.indexOf('max-height: 720px')
    const block = BANK.slice(idx, BANK.indexOf('大屏（≥900px）题库列表改', idx))

    // 内边距 10 → 7
    expect(block, '卡片内边距应压到 7px').toMatch(/padding-top:\s*7px/)
    // 徽标上边距 8 → 5
    expect(block, '徽标上边距应压到 5px').toMatch(/\.qcard__meta\s*\{[^}]*margin-top:\s*5px/)
    // 题干行高 1.45 → 1.35，但**不许截断题干**
    expect(block, '题干行高应压到 1.35').toMatch(/\.qcard__summary\s*\{[^}]*line-height:\s*1\.35/)
    expect(block, '不该截断题干（-webkit-line-clamp）').not.toMatch(/line-clamp/)
    expect(block, '不该截断题干（text-overflow）').not.toMatch(/text-overflow/)
  })

  it('页头/搜索/筛选只在矮屏压，且不低于可用下限', () => {
    const idx = BANK.indexOf('max-height: 720px')
    const block = BANK.slice(idx, BANK.indexOf('大屏（≥900px）题库列表改', idx))

    expect(block, '页头应压到 40px').toMatch(/\.header\s*\{[^}]*height:\s*40px/)
    /**
     * v8 把搜索框与筛选摘要合成同一行后，这里只剩一个高度要压：
     * 38 → 32。它同时是输入框与筛选入口，32px 是输入框可用下限。
     */
    expect(block, '搜索行应压到 32px').toMatch(/\.fbar__head\s*\{[^}]*height:\s*32px/)
    // 旧的独立搜索卡已删除，这里不该再出现 .search 规则
    expect(block, '旧的 .search 卡片应已删除').not.toMatch(/\.search\s*\{/)

    /**
     * 下限守卫：40px 页头 / 32px 搜索行都还能点中，再小就违反触摸规范。
     * 这条防的是「为了塞题一路压到 28px」。
     */
    const hdr = Number(block.match(/\.header\s*\{[^}]*height:\s*(\d+)px/)[1])
    expect(hdr, '页头不该低于 36px').toBeGreaterThanOrEqual(36)
    const row = Number(block.match(/\.fbar__head\s*\{[^}]*height:\s*(\d+)px/)[1])
    expect(row, '搜索行不该低于 32px').toBeGreaterThanOrEqual(32)
  })

  it('压缩档不许动字号', () => {
    /**
     * 密度靠间距省，不靠缩字。字号一降，中文在低端机上就糊了。
     */
    const idx = BANK.indexOf('max-height: 720px')
    const block = BANK.slice(idx, BANK.indexOf('大屏（≥900px）题库列表改', idx))
    expect(block, '矮屏压缩不该改 font-size').not.toMatch(/^\s*font-size\s*:/m)
  })
})

describe('响应式 · 双列分页条数（按可用高度自适应）', () => {
  const BANK = read('src/views/BankView.vue')

  /**
   * 2026-12：双列沿用 `PAGE_SIZE = 8` 时，每列只有 **4 条** ——
   * 比手机单列还少，1440×900 下方空出近 200px。用户一眼看出「每列才四题」。
   *
   * 但不能直接写死 12：1024×768 这类矮横屏放 12 条会溢出
   *（6 排 × 89 + 5 × 10 = 584px，可用只有 475px），页面被迫滚动。
   * 所以按可用高度实时算。
   */

  it('分页条数按视口高度算，不是写死的常量', () => {
    expect(BANK, '应有自适应分页 computed').toMatch(/twoColPageSize\s*=\s*computed/)
    expect(BANK, '应按行高与间距推算能放几排').toMatch(/Math\.floor\(\(avail\s*\+\s*gap\)\s*\/\s*\(rowH\s*\+\s*gap\)\)/)
    // 结果必须取 2 的倍数，否则会出现「左 5 右 4」
    /**
     * ⚠️ 必须锚定到 `return` 整行的**结尾**。
     *
     * 早先写成 `/Math\.floor\(rows\)\s*\*\s*2/` —— 把代码改成
     * `Math.floor(rows) * 2 + 1`（不再保证偶数）测试照样绿，
     * 因为正则只匹配了前缀。变异测试发现的。
     */
    expect(BANK, '条数应取 2 的倍数').toMatch(
      /return\s+Math\.max\(\s*2\s*,\s*Math\.min\(\s*TWO_COL_MAX\s*,\s*Math\.floor\(rows\)\s*\*\s*2\s*\)\s*\)\s*$/m,
    )
  })

  it('必须封顶，且单列不受影响', () => {
    expect(BANK, '双列条数应封顶 12').toMatch(/TWO_COL_MAX\s*=\s*12/)
    expect(BANK, '单列应回落到 PAGE_SIZE').toMatch(/if\s*\(!isTwoColumn\.value\)\s*return\s*PAGE_SIZE/)
  })

  it('双列判定条件与 CSS 的 media query 必须一致', () => {
    /**
     * JS 里的 `TWO_COL_MEDIA` 和 CSS 里那条 `@media` 是同一件事的
     * 两处实现，一旦漂移就会出现「CSS 已双列、分页还是 8 条」。
     */
    const m = BANK.match(/TWO_COL_MEDIA\s*=\s*\n?\s*'([^']+)'/)
    expect(m, '缺少 TWO_COL_MEDIA 常量').toBeTruthy()
    const media = m[1]
    expect(media, 'JS 双列判定应含 900px').toMatch(/min-width:\s*900px/)
    expect(media, 'JS 双列判定应含横屏').toMatch(/orientation:\s*landscape/)
    expect(media, 'JS 双列判定应含 min-height').toMatch(/min-height:\s*500px/)

    // CSS 侧同样条件
    const cssIdx = BANK.indexOf('grid-template-columns: repeat(2')
    const before = BANK.slice(0, cssIdx)
    const mediaHead = before.slice(before.lastIndexOf('@media'))
    expect(mediaHead, 'CSS 与 JS 的断点条件必须一致').toMatch(
      /min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)\s*and\s*\(min-height:\s*500px/,
    )
  })

  it('监听 resize / orientationchange 并在卸载时清理', () => {
    expect(BANK, '应监听 resize').toMatch(/addEventListener\('resize'/)
    expect(BANK, '应监听 orientationchange').toMatch(/addEventListener\('orientationchange'/)
    expect(BANK, '卸载时应移除 resize').toMatch(/removeEventListener\('resize'/)
    expect(BANK, '卸载时应移除 orientationchange').toMatch(/removeEventListener\('orientationchange'/)
    // rAF 节流句柄也要取消，否则卸载后仍可能触发一次
    expect(BANK, '应节流并在卸载时取消 rAF').toMatch(/cancelAnimationFrame\(resizeRaf\)/)
  })

  it('matchMedia 必须做能力检测（jsdom 没有它）', () => {
    /**
     * 2026-12 真实事故：本地 1565 个测试全绿，CI 两个 Node 版本都挂。
     *
     * `measureViewport` 由 `onMounted` 里的 `nextTick` 回调触发，
     * 直接调 `window.matchMedia(...)` 在 jsdom 下抛
     * `TypeError: window.matchMedia is not a function` ——
     * 属于**异步未捕获异常**，主测试照样报 pass，只在
     * 「Unhandled Errors」区里以警告形式出现，极易被过滤掉。
     *
     * 所以这里断言：调用点必须在 `typeof window.matchMedia === 'function'`
     * 的分支保护之下，并且有 else 兜底回落单列。
     */
    expect(BANK, 'matchMedia 调用前必须有能力检测').toMatch(
      /typeof\s+window\.matchMedia\s*===\s*'function'/,
    )
    // 兜底分支：没有 matchMedia 时不能是双列（回落到单列 PAGE_SIZE）
    expect(BANK, '缺少 matchMedia 时应回落单列').toMatch(
      /isTwoColumn\.value\s*=\s*false/,
    )
  })
})

describe('响应式 · 题干两行封顶（按行截断，不按字数）', () => {
  const CARD = read('src/components/QuestionCard.vue')

  /**
   * 2026-12 用户反馈「这不就有截断题干的，没显示全」，
   * 追问后又说「只显示 50 字并加省略号了，为什么还会出现三行」。
   *
   * 答案是：**字符数和行数从来不是一回事**。行数取决于题干宽度：
   *
   * | 视口 | 题干宽 | 一行放得下 | 50 字实际占几行 |
   * |---|---|---|---|
   * | 375×667 | 295px | 21.1 字 | **3 行** |
   * | 360×640 | 280px | 20 字 | **3 行** |
   * | 1024×768 双列 | 378px | 24.4 字 | **3 行** |
   * | 1440×900 双列 | 427px | 27.5 字 | 2 行 |
   *
   * 全库实测：375×667 有 130 条超两行、360×640 有 227 条、1024×768 有 15 条。
   * 双列开了 `grid-auto-rows: 1fr`（整页统一 = 最高那排），
   * 一条三行题干就把整页 8 张卡从 89px 拉到 112px，而分页条数按 89px
   * 算 —— 于是「算出来放得下、实际放不下」，分页条压住 TabBar。
   *
   * 修法：删掉 JS 的字数截断，改由 `-webkit-line-clamp: 2` 让浏览器
   * 按真实宽度决定断点。任何宽度都精确两行。
   */

  it('不许再按字数截断题干', () => {
    /**
     * 50 字这个数字在任何单一宽度下都只是「大概两行」，
     * 换个屏就多占一行。字符数无法换算成行数。
     */
    expect(CARD, '不许再用 truncate 截断题干').not.toMatch(
      /truncate\(\s*props\.question\.question/,
    )
    expect(CARD, 'summary 应输出完整题干').toMatch(
      /const summary = computed\(\(\) => props\.question\.question \|\| ''\)/,
    )
  })

  it('题干两行封顶，四个属性齐全', () => {
    /**
     * ⚠️ 必须先剥掉注释再断言。
     *
     * 这条样式块的注释里写了「不用 text-overflow」「缺 -webkit-box-orient
     * 则不工作」这类**反例说明**，直接匹配注释会命中说明文字本身，
     * 出现「注释把测试骗过」或「注释让测试误红」。
     */
    const css = CARD.match(/\.qcard__summary\s*\{([^}]*)\}/)[1].replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )

    // clamp 只在 -webkit-box 布局里生效
    expect(css, 'clamp 需要 display: -webkit-box').toMatch(/display:\s*-webkit-box/)
    expect(css, '缺 -webkit-box-orient 则 clamp 不工作').toMatch(
      /-webkit-box-orient:\s*vertical/,
    )
    expect(css, '应两行封顶').toMatch(/-webkit-line-clamp:\s*2/)
    /**
     * ⚠️ 标准 `line-clamp`（不带 `-webkit-`）在 Chromium 里不被识别，
     * 写了等于白写；旧版曾经断言「必须同时写」，那条断言维护的是
     * 一个并不存在的能力，已删除。需要的是 -webkit- 版本。
     */
    expect(css, '不该写不被识别的标准 line-clamp').not.toMatch(/(^|[^-])line-clamp:\s*2/m)
    // 不带 hidden 的话第 3 行会溢出到徽标上（只是不显示省略号，字还在）
    expect(css, '缺 overflow: hidden 则第 3 行溢出到徽标').toMatch(/overflow:\s*hidden/)
    // 单行的 text-overflow 不适用于多行 clamp
    expect(css, '多行 clamp 不该用 text-overflow').not.toMatch(/text-overflow/)
  })

  it('题干高度恒定两行（短题也占位，不随内容伸缩）', () => {
    /**
     * 断点由宽度决定后，高度就必须固定 —— 否则同一屏里一行题 60px、
     * 两行题 79px 交错，列表高低起伏，双列的等高等高假设也跟着失效。
     *
     * 用 `2lh` 而不是 `2.9em`：矮屏密度块把 line-height 改成 1.35 时，
     * `lh` 单位自动跟着变（2.7 行高），写死 em 会在矮屏多留 6px。
     */
    const css = CARD.match(/\.qcard__summary\s*\{([^}]*)\}/)[1].replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    expect(css, '题干高度应锁定两行（2lh）').toMatch(/min-height:\s*2lh/)
    // 旧引擎回退值，必须存在但会被 2lh 覆盖
    expect(css, '缺少 2lh 的 em 回退').toMatch(/min-height:\s*2\.9em/)
    // 2lh 必须写在回退之后，否则覆盖不到
    const emAt = css.indexOf('2.9em')
    const lhAt = css.indexOf('2lh')
    expect(lhAt, '2lh 必须放在 em 回退之后才能生效').toBeGreaterThan(emAt)
  })

  it('半行呼吸区用 margin-bottom，不许用 min-height 撑高', () => {
    /**
     * ⚠️ 这条守的是一个真实踩过的坑（v1.8.1）。
     *
     * 用户要「两行 + 半行间距」。直觉写法是 `min-height: 2.5lh`，
     * 结果第 3 行露半截压在标签上：
     *
     * - `-webkit-line-clamp` 只裁**内容盒**（仍是 2 行 = 47px）
     * - `min-height` 撑高的是**盒子**（58px）
     * - 多出的 11px 落在盒子底部，而 Chromium 下 clamp 的 display
     *   会被块化成 `flow-root`，溢出的第 3 行不再被 clip 住，
     *   正好落进这 11px 空白里，视觉上「文字压到标签上」
     *
     * 实测三种写法（行高 23.25）：
     *
     * | 写法 | 盒高 | 内容高 | 第 3 行 |
     * |---|---|---|---|
     * | `min-height: 2.5lh` | 58 | 47 | **露出 11px** ✗ |
     * | `padding-bottom: 0.5lh` | 58 | 47 | 被 clip ✓ |
     * | `margin-bottom: 0.5lh` | 47 | 47 | 被 clip ✓ |
     *
     * 选 `margin-bottom`：间距就该用 margin 表达，且不参与内容盒尺寸，
     * clamp 的裁剪区域完全不变。
     */
    const css = CARD.match(/\.qcard__summary\s*\{([^}]*)\}/)[1].replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )

    // 半行间距必须存在
    expect(css, '题干下方应有半行呼吸区').toMatch(/margin-bottom:\s*0\.5lh/)
    // 且不能在 min-height 里把 2 行写成 2.5 行 —— 那样第 3 行会露出来
    expect(css, 'min-height 必须锁 2 行，不能是 2.5lh').toMatch(/min-height:\s*2lh/)
    expect(css, 'min-height 不许写成 2.5lh').not.toMatch(/min-height:\s*2\.5lh/)
    expect(css, 'min-height 不许写成 3.6em（2.5 行的回退值）').not.toMatch(
      /min-height:\s*3\.6em/,
    )
    // lh 版本必须写在 em 回退之后才能覆盖
    const emAt = css.indexOf('margin-bottom: 0.725em')
    const lhAt = css.indexOf('margin-bottom: 0.5lh')
    expect(emAt, '缺少 margin-bottom 的 em 回退').toBeGreaterThan(-1)
    expect(lhAt, 'margin-bottom 的 lh 版本必须在 em 回退之后').toBeGreaterThan(emAt)
  })

  it('题干第二行收在「未刷」左边缘，第一行保持满宽', () => {
    /**
     * 用户先画红竖杠要求「题干第二行以未刷这个为分界开始 …，这样好看点」，
     * 随后纠正「不是啊，第一行正常，就第二行在这个位置」——
     * 是**只缩第二行**，不是整体让出右侧宽度。
     *
     * 题干是 `flex: 1` 撑满整行，而「未刷」在**下一行**被
     * `margin-left: auto` 顶到右边 —— 两者不在同一行、没有布局关联，
     * 所以第二行天然会越过「未刷」左边缘（实测越界 61~63px）。
     *
     * ## 不许用 padding-right
     *
     * 那会**同时缩窄两行**：实测第一行从 24 字掉到 20 字，白白少 4 个字。
     * 已被用户明确否掉。
     *
     * ## 用浮动占位块 + shape-outside
     *
     * 伪元素做成**两行高**的右浮动块，再用 `inset(1lh 0 0 0)` 把它的
     * 上半行裁出形状之外：第一行「看不见」浮块（照常满宽），第二行才被推开。
     *
     * 实测（1024×768，行高 23.25，让出 63px）：
     *
     * | 写法 | 第一行右缘 | 第二行右缘 |
     * | --- | --- | --- |
     * | 无处理 | 478 | 489 |
     * | `padding-right: 64px` | **424**（压窄 ✗） | 427 |
     * | 浮块 + `shape-outside` | **478**（满宽 ✓） | 423 ✓ |
     *
     * 十种视口（360×640 … 1920×1080）实测：第一行字符数与「完全不加处理」
     * 100% 一致，第二行 100% 不越过「未刷」左边缘。
     *
     * 需让宽度（徽标宽由中文决定，是固定 px，不随容器缩放）：
     * 14px 字号 → 61px；15.5px 字号（横屏双列）→ 63px。取 64px 覆盖两者。
     */
    const css = CARD.replace(/\/\*[\s\S]*?\*\//g, '')
    const summaryCss = /\.qcard__summary\s*\{([^}]*)\}/.exec(css)[1]

    // ① 不许再用 padding-right 压窄两行
    expect(summaryCss, 'padding-right 会同时压窄第一行，已被否掉').not.toMatch(
      /padding-right:\s*\d/,
    )

    // ② 必须有 ::before 浮动占位块
    const before = /\.qcard__summary::before\s*\{([^}]*)\}/.exec(css)
    expect(before, '缺少 .qcard__summary::before 浮动占位块').not.toBeNull()
    const beforeCss = before[1].trim()

    expect(beforeCss, '占位块用浮动才能让文字绕排').toMatch(/float:\s*right/)
    expect(
      beforeCss,
      '占位块必须有 content（哪怕是空串），否则伪元素不生成盒子',
    ).toMatch(/content:\s*['"]/)

    // ③ 高度必须正好两行 —— 一行高会退回压窄第一行
    expect(beforeCss, '占位块高度必须是 2lh（撑满两行）').toMatch(/height:\s*2lh/)

    // ④ shape-outside 必须精确裁掉「上半行」，不是随便一个形状
    const shape = /shape-outside:\s*inset\(([^)]*)\)/.exec(beforeCss)
    expect(shape, '缺少 shape-outside：没有它浮块会从第一行就开始挤宽').not.toBeNull()
    const insetParts = shape[1].trim().split(/\s+/)
    expect(insetParts.length, 'shape-outside 应写成 inset(1lh 0 0 0) 四值形式').toBe(4)
    expect(
      insetParts[0],
      'shape-outside 的上边距必须是 1lh（裁掉上半行），否则第一行仍被压窄',
    ).toMatch(/^1lh$/i)
    for (const part of insetParts.slice(1)) {
      expect(part, 'shape-outside 另外三边必须是 0').toMatch(/^0(?:px)?$/i)
    }

    // ⑤ 宽度取 64px，覆盖 14px（61px）与 15.5px（63px）两种字号
    const width = /width:\s*(\d+)px/.exec(beforeCss)
    expect(width, '占位块必须有固定宽度').not.toBeNull()
    const px = parseInt(width[1], 10)
    expect(px, `占位块需 ≥63px 才不会越过徽标，实际 ${px}px`).toBeGreaterThanOrEqual(63)
    expect(px, '占位块过宽浪费题干宽度').toBeLessThanOrEqual(72)
    // 别用百分比 —— 徽标是固定 px 宽，百分比会随容器漂移
    expect(beforeCss, '右侧留白不该用百分比').not.toMatch(/width:\s*\d+%/)
  })

  it('高亮基于完整文本切分（不是截断后的）', () => {
    /**
     * 老代码是「先截断、再高亮」，注释里专门写过顺序不能反。
     * 现在没有截断了，但这条顺序守卫要保留：高亮必须吃 summary
     * （完整文本），不能吃某个截断后的中间变量。
     */
    expect(CARD, '高亮应基于 summary').toMatch(
      /highlightSegments\(\s*summary\.value\s*,\s*props\.keyword\s*\)/,
    )
  })
})

describe('无障碍 · 全局动画降级', () => {
  it('styles.css 必须有 prefers-reduced-motion 归零块', () => {
    /**
     * 系统开启「减少动态效果」时，全站的 transition / animation 都要归零。
     *
     * 这条曾经**悄悄消失过**：移除 `.chip-grid` 家族时按行范围删除，
     * 把紧邻的这块一起带走了，而 1704 条测试一条都没红 ——
     * 因为它不体现在任何断言里，只体现在用户的系统设置里。
     *
     * 归零用 0.001ms 而不是 0：部分浏览器把 0 当作「未声明」，
     * 仍走默认时长，所以要留一个趋近于零的值 + !important。
     */
    expect(STYLES, '全局 prefers-reduced-motion 块被删了').toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)/,
    )

    // 通配选择器必须覆盖伪元素，否则 ::before/::after 的动画还在跑
    const block =
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(STYLES)
    expect(block, '块写在了但取不到内容，检查格式').not.toBeNull()
    const body = block[1]
    expect(body, '缺少 *, *::before, *::after 通配').toMatch(/\*::before/)
    expect(body, '缺少 *, *::before, *::after 通配').toMatch(/\*::after/)
    expect(body, 'transition 没归零').toMatch(/transition-duration:\s*0\.001ms\s*!important/)
    expect(body, 'animation 没归零').toMatch(/animation-duration:\s*0\.001ms\s*!important/)
  })
})
