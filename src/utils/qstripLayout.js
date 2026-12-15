/**
 * 题号条的排版计算（纯函数，不碰 DOM）。
 *
 * ## 要解决的问题
 *
 * 用户原话：「11 显示不全」「就显示 10 题吧，就按当前间距」
 * 「交卷横向可以做大一点，做到 11 左边框线的位置」。
 *
 * 根因很直接：滚动区拿的是「剩下的所有宽度」，而格子和间距是固定像素
 * （30 + 6 = 36），两者一除必然除不尽，右边缘就会切在第 11 格的中间。
 * 实测那个场景：条子可用宽 378px，10 整格要 356px，多出来的 22px
 * 正好把第 11 格切开一半 —— 就是用户截图里那个半格。
 *
 * CSS 解决不了这件事：`flex` / `grid` 只会把缝隙摊开，
 * 摊开的缝又会被下一格吃掉 —— 它们没有「整格」这个概念。
 * 只有先量到容器实际宽度，才能算出「这一屏正好放几个整格」。
 *
 * ## 怎么算
 *
 * 1. 格宽、间距**保持现值不动**（30 / 6），用户要求「按当前间距」；
 * 2. 由可用宽度反解一屏能放下的**最大整格数** `visible`；
 * 3. 条子宽度取整数格之和 —— 于是右边缘永远落在格子边界上，
 *    无论滚到哪一屏都不会出现半格；
 * 4. 剩下的零头不回填给条子（回填就又要切格子了）：
 *    - 有「交卷」时（每日一刷这类考试卷）：零头全给交卷，
 *      它的左边界因此恰好落在「第 n+1 格本该开始」的那条线上，
 *      也就是用户画红线的地方；
 *    - 没有交卷时（普通刷题 / 背题 / 回顾态）：零头摊进**间距**，
 *      让这几格均匀铺满整行，右边缘同样不切格子。
 *
 * 抽成独立模块的第二个好处：这段数学能直接单测，
 * 不用挂载组件、不用伪造 `clientWidth`。
 */

/** 格子宽度：与 CSS `.qstrip__cell` 的 `min-width` 保持一致 */
export const CELL_W = 30
/** 格子间距：与 CSS `.qstrip` 的 `gap` 保持一致 */
export const GAP_W = 6
/** 条子左侧内边距：与 CSS `.qstrip` 的 `padding-left` 保持一致 */
export const PAD_L = 2
/**
 * 条子右侧内边距：与 CSS `.qstrip` 的 `padding-right` 保持一致。
 *
 * 它**不是** 0，因为两端渐隐（`.qstrip--fade-l/-r`）要有一块只属于自己的留白。
 * 早先这里是 0：条子右边界正好压在最后一格的边框上，渐隐便只能盖在格子上，
 * 30px 的格子被压暗右侧 6px —— 在整格布局下，那一格看起来又像「被切掉一半」，
 * 正是用户最初抱怨的观感。留 6px 之后，渐隐全落在留白里，格子一点不变色。
 *
 * 交卷的落点仍然对得上：交卷左边 = 条子右边 + 行间距
 * = `(R_n + PAD_R) + BAR_GAP`；取 `PAD_R = GAP_W`、`BAR_GAP = GAP_W`，
 * 就得到 `R_n + 2 * GAP_W`，也就是「第 n+1 格线 + 一个格缝」——
 * 用户要的那个位置（先压线，再回缩 6px）。
 */
export const PAD_R = GAP_W
/** 「交卷」的最小宽度：低于它文字会挤，与 CSS 的 `min-width` 对齐 */
export const MIN_SUBMIT = 62
/**
 * 条子与「交卷」之间的行间距：与 CSS `.qstrip-bar` 的 `gap` 保持一致。
 *
 * 取一个格缝。它与 `PAD_R` 相加正好等于两个格缝，于是交卷左边界落在
 * 「第 n+1 格线 + 6px」处（用户原话「交卷按钮左边向右边回缩 6 个 px」），
 * 交卷和最后一格之间因此有两个格缝的呼吸感，不会粘在一起。
 *
 * 改这里必须同步改 CSS `.qstrip-bar` 的 `gap`，`tests/qstripLayout.test.js` 会守住。
 */
export const BAR_GAP = GAP_W

/**
 * 滑动栏滑块的最小宽度（px）。
 *
 * 25 题、一屏 10 格时滑块本该是轨道的 40%，手指很好抓；
 * 但题量再大（或条子很窄）时按比例算出的滑块会细成一条线，
 * 鼠标抓不住、手指也压不准。给一个下限，宁可比例略微失真。
 */
export const MIN_THUMB = 28

/** 向下取两位小数，避免浮点误差让条子多出 1px 又切掉半格 */
const floor2 = (n) => Math.floor(n * 100) / 100

/**
 * 一屏能放几个整格：解 `inner >= n * cell + (n - 1) * gap`。
 *
 * @param {number} inner 条子内部的可用宽度（已扣掉内边距、交卷与行间距）
 * @param {number} total 总题数
 * @param {number} cell 格宽
 * @param {number} gap 间距
 */
function fitCells(inner, total, cell, gap) {
  if (inner <= 0) return 0
  const n = Math.floor((inner + gap) / (cell + gap))
  return Math.max(0, Math.min(n, Math.floor(total)))
}

/**
 * @param {number} barWidth 外层 `.qstrip-bar` 的可用宽度（`clientWidth`）
 * @param {number} total 题号总格数
 * @param {{submit?: boolean, cell?: number}} [opts]
 *   `submit` 这一行右侧是否还有「交卷」；
 *   `cell` 实测格宽（题号到三位数时格子会被内容撑宽，此时按实测值算，
 *   否则按 30px 算出来的条宽会把最后一格切掉）。
 * @returns {{cell: number, gap: number, visible: number, step: number,
 *            width: number, submit: number} | null}
 *   `cell` 格宽、`gap` 间距、`visible` 一屏整格数、
 *   `step` 相邻两格位移量（格宽 + 间距，吸附用）、
 *   `width` 条子应有的总宽、`submit` 留给「交卷」的宽度。
 *   宽度或题数非法（jsdom / 首帧未布局）时返回 `null`，调用方据此跳过。
 */
export function computeStripLayout(barWidth, total, opts = {}) {
  if (!Number.isFinite(barWidth) || barWidth <= 0) return null
  if (!Number.isFinite(total) || total <= 0) return null

  const withSubmit = opts.submit !== false
  const reserve = withSubmit ? MIN_SUBMIT : 0
  const rowGap = withSubmit ? BAR_GAP : 0

  const cell = Number.isFinite(opts.cell) && opts.cell > 0 ? opts.cell : CELL_W
  const gap = GAP_W

  const room = barWidth - rowGap - reserve
  if (room <= 0) return null

  const inner = room - PAD_L - PAD_R
  const visible = fitCells(inner, total, cell, gap)
  if (visible <= 0) return null

  if (withSubmit) {
    // 固定间距：条子只取整格，零头全留给交卷，交卷左边界压在第 visible+1 格的线上
    const width = floor2(PAD_L + cell * visible + gap * (visible - 1) + PAD_R)
    return {
      cell,
      gap,
      visible,
      step: floor2(cell + gap),
      width,
      submit: floor2(barWidth - width - rowGap),
    }
  }

  /*
   * 没有交卷：条子铺满整行，零头摊进间距。
   *
   * 摊进间距而不是格宽，是因为用户明确说过「间距还可以大点」——
   * 格子变胖没有额外好处，间距变大才更好点。
   * `visible` 已取最大整格数，因此这里算出的间距天然落在
   * `[GAP_W, GAP_W + cell/(visible-1))` 区间，不会夸张。
   */
  const bigGap = visible > 1 ? floor2((inner - cell * visible) / (visible - 1)) : gap
  return {
    cell,
    gap: bigGap,
    visible,
    step: floor2(cell + bigGap),
    width: floor2(barWidth),
    submit: 0,
  }
}

/**
 * 条子最多能滚到第几屏（返回该屏首格的 index）。
 *
 * 上限锁在 `total - visible`，于是最右一屏同样恰好是整格，
 * 不会滚出一个「只剩半格」的尾屏。
 */
export function maxFirstIndex(layout, total) {
  if (!layout) return 0
  return Math.max(0, Math.floor(total) - layout.visible)
}

/**
 * 当前题要落在第几屏（返回该屏首格的 index）。
 *
 * 只在当前题真的滚出视野时才挪屏，否则每切一题条子都会跳一下。
 * 返回值一定落在 `[0, maxFirstIndex]` 上，
 * 于是 `first * step` 永远是一个**整格边界**。
 */
export function firstVisibleIndex(cursor, scrollLeft, layout, total) {
  if (!layout || !layout.step) return 0
  const maxFirst = maxFirstIndex(layout, total)
  if (maxFirst === 0) return 0

  // 用位移量反推屏号：scrollLeft 可能被浏览器取整或被吸附微调，取最近的边界
  let first = Math.round((scrollLeft || 0) / layout.step)
  if (cursor < first) first = cursor
  else if (cursor > first + layout.visible - 1) first = cursor - layout.visible + 1

  if (first < 0) first = 0
  if (first > maxFirst) first = maxFirst
  return first
}

/**
 * 让当前题可见时，条子应该停在哪一屏（换算成 `scrollLeft`）。
 *
 * 切题后调它：只在当前题滚出视野时才挪屏，挪就挪整屏。
 */
export function scrollLeftForCursor(cursor, scrollLeft, layout, total) {
  if (!layout || !layout.step) return 0
  return floor2(firstVisibleIndex(cursor, scrollLeft, layout, total) * layout.step)
}

/**
 * 把 `scrollLeft` 吸附到最近的整格边界。
 *
 * 手指拖完不可能正好停在格线上，不吸附的话下一次重排就会露出半格。
 * 上限锁在 `maxFirst * step`，保证最右一屏仍是整格。
 * 这就是用户说的「滑动条」：随便拖，松手后停在一个格子上，不会卡在半格。
 */
export function snapScrollLeft(scrollLeft, layout, total) {
  if (!layout || !layout.step) return 0
  const maxLeft = maxFirstIndex(layout, total) * layout.step
  let left = Math.round((scrollLeft || 0) / layout.step) * layout.step
  if (left > maxLeft) left = maxLeft
  if (left < 0) left = 0
  return floor2(left)
}

/**
 * 滑动栏（可见的横向滚动条）的几何。
 *
 * ## 为什么要有这条栏
 *
 * 用户原话：「滑动太生硬了，搞成滑动栏吧」。
 *
 * 前两轮我们让「按住格子拖」能滚（触摸原生 + 鼠标靠
 * `attachDragScroll`），但那个交互**没有任何可见的东西**：
 * 看不出条子还能往右、也不知道自己滑到哪了、更不能「一把拉到末尾」。
 * 25 题要滑 15 格以上时，一格一格拖过去很累，用户说的「生硬」就是这个。
 *
 * 一条真的滑块一次解决三件事：**看得见**（轨道还在＝右边还有题）、
 * **知道位置**（滑块在哪）、**能跳**（拖滑块或点轨道直达任意处）。
 *
 * ## 几何
 *
 * 滑块长度按「可见比例」算：`track * visible / total`。
 * 两边都取整会让最右端差几像素、滑块露不出「到底了」，
 * 所以滑块长度设下限 `MIN_THUMB`，位置则用**可用行程**
 * `track - thumb` 去缩放，保证 `scrollLeft = maxLeft` 时滑块右边缘
 * 正好贴住轨道右端（而不是差半个滑块）。
 *
 * @param {number} track 轨道可用宽度
 * @param {object|null} layout `computeStripLayout()` 的结果
 * @param {number} total 总题数
 * @param {number} scrollLeft 当前滚动位置
 * @returns {{thumbLeft: number, thumbWidth: number, maxScroll: number} | null}
 *   轨道太窄或没溢出时返回 `null`（不渲染滑动栏）
 */
export function thumbGeometry(track, layout, total, scrollLeft, opts = {}) {
  if (!layout || !layout.step) return null
  if (!Number.isFinite(track) || track <= 0) return null

  const minThumb = Number.isFinite(opts.minThumb) ? opts.minThumb : MIN_THUMB
  const n = Math.max(1, Math.floor(total))
  const maxLeft = maxFirstIndex(layout, total) * layout.step
  // 一屏就装完：没有可滚的余地，滑动栏没有存在意义
  if (maxLeft <= 0) return null

  const ratio = Math.min(1, layout.visible / n)
  const thumbWidth = Math.max(Math.min(minThumb, track), floor2(track * ratio))
  // 滑块行程：`track - thumb`。用它缩放位置，两端才能严丝合缝贴住
  const travel = track - thumbWidth
  const clamped = Math.min(Math.max(scrollLeft || 0, 0), maxLeft)
  const thumbLeft = floor2(travel * (clamped / maxLeft))

  return { thumbLeft, thumbWidth, maxScroll: maxLeft }
}

/**
 * 拖动滑块时，反推条子该滚到哪。
 *
 * @param {number} track 轨道宽度
 * @param {object|null} layout
 * @param {number} total
 * @param {number} thumbLeft 滑块左边缘（已被夹在 `[0, track - thumb]`）
 * @param {number} thumbWidth 滑块宽度
 */
export function scrollLeftFromThumb(track, layout, total, thumbLeft, thumbWidth) {
  if (!layout || !layout.step) return 0
  const travel = track - thumbWidth
  if (!Number.isFinite(travel) || travel <= 0) return 0
  const maxLeft = maxFirstIndex(layout, total) * layout.step
  const ratio = Math.min(Math.max(thumbLeft / travel, 0), 1)
  return floor2(maxLeft * ratio)
}

