import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CELL_W,
  GAP_W,
  PAD_L,
  PAD_R,
  MIN_SUBMIT,
  BAR_GAP,
  MIN_THUMB,
  computeStripLayout,
  maxFirstIndex,
  firstVisibleIndex,
  scrollLeftForCursor,
  scrollLeftFromThumb,
  snapScrollLeft,
  thumbGeometry,
} from '../src/utils/qstripLayout.js'

const src = readFileSync(resolve(__dirname, '../src/views/PracticeView.vue'), 'utf8')

/** 去掉注释再断言，免得注释里的同名文本把测试喂饱 */
const stripComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * 抠出某条选择器的规则体（去注释后）。
 *
 * 必须锚定行首：`.qstrip__cell` 在脚本里也出现过（`querySelector('.qstrip__cell--on')`），
 * 直接 `indexOf` 会抓到那段 JS，断言的就不是样式了。
 */
const block = (text, selector) => {
  const clean = stripComments(text)
  const re = new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`)
  const m = re.exec(clean)
  if (!m) return ''
  const open = clean.indexOf('{', m.index)
  const close = clean.indexOf('}', open)
  if (open < 0 || close < 0) return ''
  return clean.slice(open + 1, close)
}
describe('题号条排版计算', () => {
  it('常量与 CSS 保持同一套数字', () => {
    /**
     * 这些数字在两处出现：JS 用来算宽度，CSS 用来画格子。
     * 一旦两边跑偏，条子宽度就与实际格子对不上 —— 立刻又出现半格。
     * 所以直接从 PracticeView.vue 的样式里把值抠出来比对。
     */
    expect(block(src, '.qstrip__cell')).toMatch(new RegExp(`min-width:\\s*${CELL_W}px`))
    expect(block(src, '.qstrip')).toMatch(new RegExp(`gap:\\s*var\\(--qstrip-gap,\\s*${GAP_W}px\\)`))
    expect(block(src, '.qstrip')).toMatch(new RegExp(`padding:\\s*6px ${PAD_R}px 6px ${PAD_L}px`))
    expect(block(src, '.qstrip-bar')).toMatch(new RegExp(`gap:\\s*${BAR_GAP}px`))
    expect(block(src, '.qstrip__submit')).toMatch(new RegExp(`min-width:\\s*${MIN_SUBMIT}px`))
    // 右侧留白必须够放下渐隐，否则渐隐会压到最后一格
    expect(PAD_R).toBeGreaterThanOrEqual(GAP_W)
  })

  it('390px 视口：条宽恰为 8 个整格，不切半格', () => {
    /**
     * 390px 是 iPhone 13/14 的逻辑宽，也是用户截图那台设备附近的值。
     * 实测 `.qstrip-bar` clientWidth = 366。
     * 8 整格 = 2 + 8*30 + 7*6 = 284；再加右内边距 6 = 290。
     */
    const L = computeStripLayout(366, 25, { submit: true, cell: 30 })
    expect(L).not.toBeNull()
    expect(L.visible).toBe(8)
    expect(L.width).toBe(PAD_L + 8 * CELL_W + 7 * GAP_W + PAD_R)
    // 条子（含右留白） + 行间距 + 交卷 = 整行，一个像素都不多
    expect(L.width + BAR_GAP + L.submit).toBeCloseTo(366, 2)
    expect(L.submit).toBeGreaterThanOrEqual(MIN_SUBMIT)
  })

  it('480px 视口：正好 10 个整格，交卷左边界在第 11 格线右侧一个格缝', () => {
    /**
     * 用户「就显示 10 题吧」的那一版：实测 `.qstrip-bar` clientWidth = 456。
     * 10 整格 = 2 + 10*30 + 9*6 = 356 (+6 右留白 = 362)。
     * 第 11 格的左边框线 = PAD_L + 10*(CELL+GAP) = 362；
     * 交卷左边 = 条子右边 + BAR_GAP = (362+6) + 6 = 374，即线 + 6px。
     * 「回缩 6 个 px」正是这么来的。
     */
    const L = computeStripLayout(456, 25, { submit: true, cell: 30 })
    expect(L.visible).toBe(10)
    expect(L.width).toBe(PAD_L + 10 * CELL_W + 9 * GAP_W + PAD_R)

    // 第 11 格的左边框线（相对条子内容框）；条子右边界恰好落在同一条线上
    const cell11Line = PAD_L + 10 * (CELL_W + GAP_W)
    expect(L.width).toBeCloseTo(cell11Line, 2)

    // 交卷左边界 = 条子右边界 + 行间距 = 那条线再往右一个格缝
    const submitLeft = L.width + BAR_GAP
    expect(submitLeft - cell11Line).toBe(GAP_W)
  })

  it('宽度越窄越少格，但永远不出现半格', () => {
    // 逐像素扫一遍：任何宽度下 width 都必须等于「整数格 + 双侧内边距」
    for (let bar = 320; bar <= 520; bar++) {
      const L = computeStripLayout(bar, 25, { submit: true, cell: 30 })
      if (!L) continue
      const expectW = PAD_L + L.visible * CELL_W + (L.visible - 1) * GAP_W + PAD_R
      expect(L.width, `barWidth=${bar}`).toBe(expectW)
      expect(L.submit, `barWidth=${bar}`).toBeGreaterThanOrEqual(MIN_SUBMIT)
      // 条子 + 间距 + 交卷不能超出外层，否则交卷会被挤掉
      expect(L.width + BAR_GAP + L.submit).toBeLessThanOrEqual(bar + 0.01)
    }
  })

  it('题数少于能放的格数时，只铺题数那么多', () => {
    const L = computeStripLayout(456, 3, { submit: true, cell: 30 })
    expect(L.visible).toBe(3)
    expect(L.width).toBe(PAD_L + 3 * CELL_W + 2 * GAP_W + PAD_R)
  })

  it('没有交卷时零头摊进间距，条子铺满整行', () => {
    // 普通刷题 / 背题 / 回顾态：右侧没有按钮，多出来的宽度别浪费
    const L = computeStripLayout(456, 300, { submit: false, cell: 30 })
    expect(L.submit).toBe(0)
    expect(L.width).toBeCloseTo(456, 2)
    expect(L.gap).toBeGreaterThan(GAP_W)
    // 摊完仍然正好铺满：左内边距 + n 格 + (n-1) 缝 + 右内边距
    expect(PAD_L + L.visible * CELL_W + (L.visible - 1) * L.gap + PAD_R).toBeCloseTo(456, 1)
  })

  it('三位数题号把格子撑宽时按实测格宽算，不会切掉最后一格', () => {
    const L = computeStripLayout(456, 1200, { submit: true, cell: 38 })
    expect(L.cell).toBe(38)
    expect(L.width).toBe(PAD_L + L.visible * 38 + (L.visible - 1) * GAP_W + PAD_R)
    expect(L.width).toBeLessThanOrEqual(456 - BAR_GAP - MIN_SUBMIT + 0.01)
  })

  it('非法输入返回 null，调用方据此跳过（jsdom / 首帧未布局）', () => {
    expect(computeStripLayout(0, 25)).toBeNull()
    expect(computeStripLayout(-1, 25)).toBeNull()
    expect(computeStripLayout(NaN, 25)).toBeNull()
    expect(computeStripLayout(456, 0)).toBeNull()
    expect(computeStripLayout(456, NaN)).toBeNull()
    // 窄到放不下交卷 + 一格
    expect(computeStripLayout(60, 25, { submit: true, cell: 30 })).toBeNull()
  })

  it('吸附永远落在整格边界，且不超过最右整屏', () => {
    const L = computeStripLayout(456, 25, { submit: true, cell: 30 })
    const maxFirst = maxFirstIndex(L, 25)
    expect(maxFirst).toBe(25 - L.visible)
    const maxLeft = maxFirst * L.step

    expect(snapScrollLeft(0, L, 25)).toBe(0)
    // 手指停在半路 → 吸到最近的格线（36 的倍数）
    expect(snapScrollLeft(517, L, 25) % L.step).toBeCloseTo(0, 2)
    // 拖过头 → 锁在最右整屏，不会滚出一个只剩半格的尾巴
    expect(snapScrollLeft(99999, L, 25)).toBeCloseTo(maxLeft, 2)
    expect(snapScrollLeft(-50, L, 25)).toBe(0)
  })

  it('切到第 1 题时条子回到最左，切到最后一题时停在最右整屏', () => {
    const L = computeStripLayout(456, 25, { submit: true, cell: 30 })
    const maxLeft = maxFirstIndex(L, 25) * L.step

    // 当前题在视野内 → 不动，避免每切一题条子都跳
    expect(scrollLeftForCursor(2, 0, L, 25)).toBe(0)
    // 从尾屏点回第 1 题（用户的「25 号题滑动后直接切到 1 号题」）
    expect(scrollLeftForCursor(0, maxLeft, L, 25)).toBe(0)
    // 从头跳到第 25 题
    expect(scrollLeftForCursor(24, 0, L, 25)).toBeCloseTo(maxLeft, 2)
    // 无论怎么算都不越界
    for (let c = 0; c < 25; c++) {
      const left = scrollLeftForCursor(c, 0, L, 25)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left).toBeLessThanOrEqual(maxLeft + 0.01)
      expect(left % L.step).toBeCloseTo(0, 2)
    }
  })

  it('firstVisibleIndex 把越界的屏号夹回合法区间', () => {
    const L = computeStripLayout(456, 25, { submit: true, cell: 30 })
    expect(firstVisibleIndex(-3, 0, L, 25)).toBe(0)
    expect(firstVisibleIndex(99, 0, L, 25)).toBe(maxFirstIndex(L, 25))
    // 布局缺失时退化为 0，不抛错
    expect(firstVisibleIndex(5, 100, null, 25)).toBe(0)
  })

  it('条宽与交卷宽度都来自实测布局，而不是写死的像素', () => {
    /**
     * 这一条守的是「接线」：`stripLayout` 算得再对，
     * 只要模板没把 `--qstrip-width` 写进去，CSS 就仍然按 auto 走，半格照旧。
     */
    const tpl = stripComments(src)
    expect(tpl).toContain("'--qstrip-width': stripLayout ? `${stripLayout.width}px` : null")
    expect(tpl).toContain("'--qstrip-gap': stripLayout ? `${stripLayout.gap}px` : null")
    expect(tpl).toContain('width: var(--qstrip-width, auto)')
    // 交卷吃掉剩余宽度，不是写死 62px
    const submitRule = block(src, '.qstrip__submit')
    expect(submitRule).toMatch(/flex:\s*1 1 auto/)
    expect(submitRule).toMatch(/min-width:\s*62px/)
    // 只有 min-width（下限），没有把宽度钉死的 width —— 否则留白全浪费了
    expect(submitRule).not.toMatch(/(?:^|[^-])width:\s*62px/)
  })

  it('首帧 / 改题数 / 改窗口尺寸都会重算，不会停在未测量的状态', () => {
    /**
     * 实测踩过的坑：挂载那一刻 `queue` 还是空的，
     * `computeStripLayout` 对 total=0 返回 null，条子退回纯 CSS；
     * 之后 `.qstrip-bar` 宽度没变，ResizeObserver 不会回调，
     * 变量一直是空的 —— 必须由「题数」和「有没有交卷」触发。
     */
    expect(src).toContain('watch(')
    expect(src).toMatch(/\(\)\s*=>\s*\[total\.value,\s*isDrill\.value && !reviewing\.value\]/)
    expect(src).toContain('nextTick(measureStrip)')
    // 窗口尺寸变化也要重算
    expect(src).toContain("window.addEventListener('resize', onViewportResize)")
    expect(src).toContain('new ResizeObserver')
  })

  it('两端渐隐不压暗完整格子：留白足够宽', () => {
    /**
     * 渐隐曾经压在第 10 格上，把整格染灰 —— 在整格布局下又像「被切掉一半」。
     * 现在 `.qstrip` 有 6px 右留白专门给渐隐，因此渐隐宽度不得超过 PAD_R。
     */
    expect(PAD_R).toBeGreaterThanOrEqual(6)
    const fadeR = block(src, '.qstrip--fade-r')
    expect(fadeR).toMatch(/calc\(100% - 6px\)/)
    // 只剩很轻的一层，不能是 transparent 那种整段抹掉
    expect(fadeR).toMatch(/rgba\(0, 0, 0, 0\.\d+\)/)
  })
})

/**
 * 滑动栏（可见的横向滚动条）。
 *
 * 用户原话：「滑动太生硬了，搞成滑动栏吧」。
 * 前两轮做的是「按住格子拖」，能滚但**看不见**：不知道右边还有没有题、
 * 不知道自己在哪、更不能一把拉到底。这条栏就是把这个隐形交互变成可见的。
 */
describe('题号条滑动栏', () => {
  /** 用户那台机器的实测值：条子 362px，一屏 10 格，25 题 */
  const L = computeStripLayout(456, 25, { submit: true })
  const TRACK = 362

  it('滑块长度按「一屏占总量的比例」算', () => {
    const g = thumbGeometry(TRACK, L, 25, 0)
    // 10 / 25 = 0.4，362 * 0.4 ≈ 144.8
    expect(g.thumbWidth).toBeCloseTo(TRACK * (L.visible / 25), 1)
    expect(g.thumbWidth).toBeGreaterThan(MIN_THUMB)
    expect(g.maxScroll).toBe(maxFirstIndex(L, 25) * L.step)
  })

  it('滚到最右时滑块右边缘正好贴住轨道右端，不差半个滑块', () => {
    /**
     * 这是滑块位置必须用「可用行程（track - thumb）」而不是
     * 「比例 × track」缩放的原因：后者到最右会差出半个滑块的长度，
     * 看起来就像「永远没滑到底」。
     */
    const g = thumbGeometry(TRACK, L, 25, maxFirstIndex(L, 25) * L.step)
    expect(g.thumbLeft + g.thumbWidth).toBeCloseTo(TRACK, 1)
  })

  it('位置随滚动单调递增，两端都夹住', () => {
    const maxLeft = maxFirstIndex(L, 25) * L.step
    const a = thumbGeometry(TRACK, L, 25, 0).thumbLeft
    const b = thumbGeometry(TRACK, L, 25, maxLeft / 2).thumbLeft
    const c = thumbGeometry(TRACK, L, 25, maxLeft).thumbLeft
    expect(a).toBe(0)
    expect(b).toBeGreaterThan(a)
    expect(c).toBeGreaterThan(b)
    // 越界的 scrollLeft 不能把滑块甩出轨道
    expect(thumbGeometry(TRACK, L, 25, -999).thumbLeft).toBe(0)
    expect(thumbGeometry(TRACK, L, 25, 99999).thumbLeft).toBe(c)
  })

  it('一屏装得下就不该有滑动栏（没有可滚余地）', () => {
    // 8 格装 8 题：maxFirstIndex 为 0
    const small = computeStripLayout(456, 8, { submit: true })
    expect(maxFirstIndex(small, 8)).toBe(0)
    expect(thumbGeometry(TRACK, small, 8, 0)).toBeNull()
    // 轨道太窄 / 布局缺失同样返回 null，而不是算出负数
    expect(thumbGeometry(0, L, 25, 0)).toBeNull()
    expect(thumbGeometry(TRACK, null, 25, 0)).toBeNull()
  })

  it('滑块最小宽度有下限，题量很大时也抓得住', () => {
    const huge = computeStripLayout(456, 500, { submit: true })
    const g = thumbGeometry(TRACK, huge, 500, 0)
    expect(g.thumbWidth).toBe(MIN_THUMB)
  })

  it('拖动滑块能反解出条子的 scrollLeft，且与 thumbGeometry 互逆', () => {
    const maxLeft = maxFirstIndex(L, 25) * L.step
    const g = thumbGeometry(TRACK, L, 25, 0)
    const travel = TRACK - g.thumbWidth
    // 拖到最右
    expect(scrollLeftFromThumb(TRACK, L, 25, travel, g.thumbWidth)).toBeCloseTo(maxLeft, 1)
    // 拖到最左
    expect(scrollLeftFromThumb(TRACK, L, 25, 0, g.thumbWidth)).toBe(0)
    // 往返一致：某一 scrollLeft 的滑块位置，反解回来还是它
    const probe = maxLeft / 3
    const pos = thumbGeometry(TRACK, L, 25, probe)
    expect(scrollLeftFromThumb(TRACK, L, 25, pos.thumbLeft, pos.thumbWidth)).toBeCloseTo(probe, 0)
    // 行程为 0 时不能除零
    expect(scrollLeftFromThumb(TRACK, L, 25, 10, TRACK)).toBe(0)
  })

  it('模板与样式都真的接了这条栏（不是只有纯函数）', () => {
    const tpl = stripComments(src)
    // 轨道与滑块都在，且滑块几何来自 thumbGeometry
    expect(tpl).toContain('qstrip-scrollbar')
    expect(tpl).toContain('qstrip-scrollbar__thumb')
    expect(tpl).toContain('thumb.thumbLeft')
    expect(tpl).toContain('thumb.thumbWidth')
    // 交互三件套：拖滑块、点轨道、松手吸附
    expect(tpl).toContain('@pointerdown.stop="onThumbDown"')
    expect(tpl).toContain('@pointerdown="onTrackDown"')
    expect(tpl).toMatch(/@pointerup="onThumbUp"/)
    // 轨道与条子同宽：否则滑块比例和位置全错（实测 456 vs 362 的坑）
    expect(block(src, '.qstrip-scrollbar')).toMatch(/width:\s*var\(--qstrip-width,\s*100%\)/)
    // 外观：细滑块 + 轻轨道
    expect(block(src, '.qstrip-scrollbar__thumb')).toMatch(/background:\s*var\(--c-primary\)/)
    expect(block(src, '.qstrip-scrollbar')).toMatch(/background:\s*var\(--c-primary-weak\)/)
  })

  it('滚动栏要细：不能用占高度换命中率', () => {
    /**
     * 用户反馈：「滚动栏太粗了，占了好多高度，优化一下」。
     *
     * 早先轨道占 14px（滑块 6px 居中）—— 等于在题号条和题卡之间
     * 硬塞了一行，把首屏题干往下推。一条辅助指示器不该有这个版面权重。
     *
     * 现在轨道与滑块同为 6px，命中区靠 `::before` 向上下各溢出 7px。
     * 这条断言同时锁住两件事：**视觉要细**，**可点区不能跟着变细**
     * （否则修完变粗又变成点不中）。
     */
    const track = block(src, '.qstrip-scrollbar')
    expect(track, '缺少 .qstrip-scrollbar 样式').toBeTruthy()
    const h = Number(/height:\s*(\d+)px/.exec(track)?.[1])
    expect(h, '轨道不该超过 6px').toBeLessThanOrEqual(6)

    // 滑块与轨道等高贴合，不能靠 50% + 负 margin 居中一个等高的东西
    const thumb = block(src, '.qstrip-scrollbar__thumb')
    expect(thumb).toMatch(/height:\s*100%/)
    expect(thumb).not.toMatch(/top:\s*50%/)

    // 命中区由伪元素向外扩，且总高要够手指点
    const hit = block(src, '.qstrip-scrollbar::before')
    expect(hit, '缺少命中区伪元素').toBeTruthy()
    const inset = /inset:\s*-(\d+)px\s+0/.exec(hit)
    expect(inset, '命中区应上下各溢出').toBeTruthy()
    expect(h + Number(inset[1]) * 2).toBeGreaterThanOrEqual(18)

    // 整块垂直足迹（轨道高 + 上外边距）要压下来
    const mt = Number(/margin:\s*(\d+)px\s+0\s+0/.exec(track)?.[1] ?? 0)
    expect(h + mt).toBeLessThanOrEqual(10)
  })

  it('滑动栏不能挤进横排行里（那会把它的宽度拉满整行）', () => {
    /**
     * 踩过的坑：把轨道塞进 `.qstrip-bar`（flex 行）后，它成为第三个 flex 项，
     * 宽度被拉到 456（整行）而条子只有 362 —— 滑块比例、位置全部算错。
     * 所以必须有 `.qstrip-wrap` 这层纵向容器，且轨道在 `.qstrip-bar` 之外。
     */
    const tpl = stripComments(src)
    expect(block(src, '.qstrip-wrap')).toMatch(/flex-direction:\s*column/)
    // `.qstrip-bar` 仍是横排行（交卷钉在条子右边）
    expect(block(src, '.qstrip-bar')).toMatch(/display:\s*flex/)
    expect(block(src, '.qstrip-bar')).not.toMatch(/flex-direction:\s*column/)
    const wrapIdx = tpl.indexOf('class="qstrip-wrap"')
    const barIdx = tpl.indexOf('class="qstrip-bar"')
    const sbIdx = tpl.indexOf('class="qstrip-scrollbar"')
    expect(wrapIdx).toBeGreaterThan(-1)
    expect(barIdx).toBeGreaterThan(wrapIdx)
    // 轨道在 `.qstrip-bar` 闭合之后才出现
    expect(sbIdx).toBeGreaterThan(barIdx)
  })
})

