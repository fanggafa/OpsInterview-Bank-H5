import { createApp, h, defineComponent } from 'vue'
import '../../src/assets/styles.css'

const modules = import.meta.glob('../../src/components/figures/*.vue', { eager: true })
const comps = Object.entries(modules)
  .map(([file, mod]) => ({ file: file.split('/').pop(), comp: mod.default }))
  .sort((a, b) => a.file.localeCompare(b.file))

const App = defineComponent({
  render() {
    return h(
      'div',
      { id: 'grid' },
      comps.map((c) => h('div', { class: 'cell', 'data-file': c.file }, [h(c.comp)])),
    )
  },
})

createApp(App).mount('#app')

function parseColor(s) {
  if (!s || s === 'none') return null
  const m = s.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const p = m[1].split(',').map((x) => parseFloat(x))
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
}

function blend(fg, bg, a) {
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  }
}

function luminance(c) {
  const f = (v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
}

function contrast(a, b) {
  const l1 = luminance(a)
  const l2 = luminance(b)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * 单张图的渲染期测量。
 *
 * 为什么必须用渲染后的 bbox：SVG 的 <text> 没有静态布局信息，
 * check-figure-text.mjs 只能按字符宽度估算画布边界，看不出文字压出卡片、
 * 半压色块、被后绘图形遮挡或两段文字互叠。
 */
function measureFigure(fig, isDark) {
  const svg = fig.querySelector('svg')
  if (!svg) return null
  const svgBox = svg.getBoundingClientRect()
  const vb = svg.viewBox.baseVal
  const scale = svgBox.width / vb.width
  // 图容器背景是渐变，取两端中点近似；只用于判断「基本看不清」的严重低对比。
  const baseBg = isDark ? { r: 24, g: 29, b: 40 } : { r: 245, g: 248, b: 255 }
  const all = [...svg.querySelectorAll('*')]
  const shapes = []
  const texts = []
  const mctx = document.createElement('canvas').getContext('2d')
  const toSvgX = (v) => +((v - svgBox.left) / scale).toFixed(1)
  const toSvgY = (v) => +((v - svgBox.top) / scale).toFixed(1)

  all.forEach((el, i) => {
    const tag = el.tagName.toLowerCase()
    if (tag === 'rect' || tag === 'circle' || tag === 'ellipse' || tag === 'polygon') {
      const cs = getComputedStyle(el)
      const fill = parseColor(cs.fill)
      const stroke = parseColor(cs.stroke)
      const op = parseFloat(cs.opacity) * parseFloat(cs.fillOpacity)
      const b = el.getBoundingClientRect()
      shapes.push({
        i,
        tag,
        fill,
        stroke,
        op,
        l: b.left,
        r: b.right,
        t: b.top,
        b: b.bottom,
        w: b.width,
        h: b.height,
        sx: toSvgX(b.left),
        sy: toSvgY(b.top),
        sw: +(b.width / scale).toFixed(1),
        sh: +(b.height / scale).toFixed(1),
        fillAttr: el.getAttribute('fill') || '',
      })
    } else if (tag === 'text') {
      const cs = getComputedStyle(el)
      const fill = parseColor(cs.fill) || { r: 0, g: 0, b: 0 }
      const op = parseFloat(cs.opacity) * parseFloat(cs.fillOpacity)
      const b = el.getBoundingClientRect()
      const s = (el.textContent || '').replace(/\s+/g, ' ').trim()
      // 真实墨迹范围：canvas measureText 的 ascent/descent 比 bbox 更贴近字形。
      // bbox 含整行行高，直接拿 bbox 判「贴边」会把正常排版误报成贴边。
      mctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      const tm = mctx.measureText(s)
      const asc = tm.actualBoundingBoxAscent || 0
      const desc = tm.actualBoundingBoxDescent || 0
      const yAttr = parseFloat(el.getAttribute('y'))
      const baseY = Number.isFinite(yAttr) ? svgBox.top + yAttr * scale : b.bottom - desc
      texts.push({
        i,
        s,
        fill,
        op,
        l: b.left,
        r: b.right,
        t: b.top,
        b: b.bottom,
        fs: parseFloat(cs.fontSize),
        fillRaw: el.getAttribute('fill') || '',
        x: el.getAttribute('x') || '',
        y: el.getAttribute('y') || '',
        anchor: el.getAttribute('text-anchor') || 'start',
        sx1: toSvgX(b.left),
        sx2: toSvgX(b.right),
        sy1: toSvgY(b.top),
        sy2: toSvgY(b.bottom),
        baseY,
        inkT: baseY - asc,
        inkB: baseY + desc,
      })
    }
  })

  const bad = {
    overflowSvg: [],
    overflowCard: [],
    overlap: [],
    partial: [],
    severe: [],
    lowContrast: [],
    tightCard: [],
    tightLine: [],
    graze: [],
  }
  const geo = []
  let minContrast = 99

  for (const tx of texts) {
    if (tx.r > svgBox.right + 1.5) bad.overflowSvg.push(`右溢 ${(tx.r - svgBox.right).toFixed(1)}px 「${tx.s.slice(0, 40)}」`)
    if (tx.l < svgBox.left - 1.5) bad.overflowSvg.push(`左溢 ${(svgBox.left - tx.l).toFixed(1)}px 「${tx.s.slice(0, 40)}」`)
    if (tx.b > svgBox.bottom + 1.5) bad.overflowSvg.push(`下溢 ${(tx.b - svgBox.bottom).toFixed(1)}px 「${tx.s.slice(0, 40)}」`)
    if (tx.t < svgBox.top - 1.5) bad.overflowSvg.push(`上溢 ${(svgBox.top - tx.t).toFixed(1)}px 「${tx.s.slice(0, 40)}」`)

    const cx = (tx.l + tx.r) / 2
    const cy = (tx.t + tx.b) / 2
    let bg = baseBg
    for (const sh of shapes) {
      if (sh.i >= tx.i) break
      if (sh.w < 2 || sh.h < 2 || !sh.fill) continue
      if (cx < sh.l || cx > sh.r || cy < sh.t || cy > sh.b) continue
      const a = Math.max(0, Math.min(1, (sh.op ?? 1) * (sh.fill.a ?? 1)))
      if (a <= 0.01) continue
      bg = blend(sh.fill, bg, a)
    }
    const a = Math.max(0, Math.min(1, (tx.op ?? 1) * (tx.fill.a ?? 1)))
    const c = contrast(blend(tx.fill, bg, a), bg)
    if (c < minContrast) minContrast = c
    if (c < 2.0) bad.severe.push(`对比 ${c.toFixed(1)} 「${tx.s.slice(0, 40)}」 fill=${tx.fillRaw}`)
    else if (c < 4.5) bad.lowContrast.push(`对比 ${c.toFixed(1)} 「${tx.s.slice(0, 40)}」 fill=${tx.fillRaw}`)

    const cards = shapes
      .filter((sh) => sh.i < tx.i && sh.w >= 24 && sh.h >= 12)
      .filter((sh) => cx >= sh.l - 1 && cx <= sh.r + 1 && cy >= sh.t - 1 && cy <= sh.b + 1 && (sh.fill || sh.op > 0))
      .sort((p, q) => p.w * p.h - q.w * q.h)
    const host = cards[0]
    tx.host = host || null
    if (host) {
      const ov = []
      if (tx.r > host.r + 1.5) ov.push({ dir: 'R', px: +(tx.r - host.r).toFixed(1) })
      if (tx.l < host.l - 1.5) ov.push({ dir: 'L', px: +(host.l - tx.l).toFixed(1) })
      if (tx.b > host.b + 2) ov.push({ dir: 'B', px: +(tx.b - host.b).toFixed(1) })
      if (tx.t < host.t - 2) ov.push({ dir: 'T', px: +(host.t - tx.t).toFixed(1) })
      const label = { R: '压右框', L: '压左框', B: '压下框', T: '压上框' }
      for (const o of ov) bad.overflowCard.push(`${label[o.dir]} ${o.px}px 「${tx.s.slice(0, 40)}」`)
      if (ov.length) {
        geo.push({
          kind: 'card',
          dir: ov.map((o) => o.dir + o.px).join(','),
          text: tx.s.slice(0, 40),
          tx: { x: tx.x, y: tx.y, fs: tx.fs, anchor: tx.anchor, box: [tx.sx1, tx.sy1, tx.sx2, tx.sy2] },
          host: { tag: host.tag, x: host.sx, y: host.sy, w: host.sw, h: host.sh },
        })
      }

      // 严格留白：按真实墨迹框，卡片内文字到底边 ≥2px、到左右边 ≥1.5px。
      const padB = (host.b - tx.inkB) / scale
      const padR = (host.r - tx.r) / scale
      const padL = (tx.l - host.l) / scale
      const short = tx.s.slice(0, 40)
      if (padB < 2) bad.tightCard.push(`底部留白 ${padB.toFixed(1)}px（需 ≥2）「${short}」`)
      if (padR < 1.5) bad.tightCard.push(`右侧留白 ${padR.toFixed(1)}px（需 ≥1.5）「${short}」`)
      if (padL < 1.5) bad.tightCard.push(`左侧留白 ${padL.toFixed(1)}px（需 ≥1.5）「${short}」`)
    }
  }

  // 文字与图形「部分相交 / 被后绘图形遮挡」：中心点在图形外时 overflowCard 抓不到。
  for (const tx of texts) {
    // SVG text 的 bbox 含上下行距，按字号/行高收缩成近似墨迹框后再判。
    const bh = tx.b - tx.t
    const ink = { l: tx.l + 0.5, r: tx.r - 0.5, t: tx.t + bh * 0.28, b: tx.b - bh * 0.12 }
    const tw = ink.r - ink.l
    const th = ink.b - ink.t
    const tArea = tw * th
    for (const sh of shapes) {
      if (sh.i === tx.i || sh.w < 4 || sh.h < 4) continue
      if (!sh.fill && !sh.stroke) continue
      if (sh.op === 0) continue
      if (sh.w * sh.h < 40) continue
      const ix = Math.min(ink.r, sh.r) - Math.max(ink.l, sh.l)
      const iy = Math.min(ink.b, sh.b) - Math.max(ink.t, sh.t)
      if (ix <= 0 || iy <= 0) continue
      const inter = ix * iy
      const contained = ink.l >= sh.l - 1 && ink.r <= sh.r + 1 && ink.t >= sh.t - 1 && ink.b <= sh.b + 1
      if (contained) continue
      if (inter < 8 || inter / tArea < 0.06) continue
      const hit = Math.min(ix, tw) * Math.min(iy, th)
      if (hit < 8) continue
      const dir = sh.i > tx.i ? `被后绘图形遮挡 ${hit.toFixed(0)}px²` : `半压图形 ${hit.toFixed(0)}px²`
      bad.partial.push(`${dir} 「${tx.s.slice(0, 40)}」`)
      geo.push({
        kind: 'partial',
        dir,
        text: tx.s.slice(0, 40),
        tx: { x: tx.x, y: tx.y, fs: tx.fs, anchor: tx.anchor, box: [tx.sx1, tx.sy1, tx.sx2, tx.sy2] },
        host: { tag: sh.tag, x: sh.sx, y: sh.sy, w: sh.sw, h: sh.sh, fillAttr: sh.fillAttr },
      })
    }
  }

  // 与其它图形上下贴边 / 压边：真实墨迹到图形边的净空 < 1px 即算过紧。
  for (const tx of texts) {
    const short = tx.s.slice(0, 40)
    for (const sh of shapes) {
      if (sh.w * sh.h < 40) continue
      if (!sh.fill && !sh.stroke) continue
      if (sh.op === 0) continue
      const contained = tx.l >= sh.l - 1 && tx.r <= sh.r + 1 && tx.inkT >= sh.t - 1 && tx.inkB <= sh.b + 1
      if (contained) continue
      const ix = Math.min(tx.r, sh.r) - Math.max(tx.l, sh.l)
      if (ix <= 2) continue
      const gapBelow = (tx.inkT - sh.b) / scale
      const gapAbove = (sh.t - tx.inkB) / scale
      if (gapBelow > -6 && gapBelow < 1) bad.graze.push(`距上方图形 ${gapBelow.toFixed(1)}px（需 ≥1）「${short}」`)
      if (gapAbove > -6 && gapAbove < 1) bad.graze.push(`距下方图形 ${gapAbove.toFixed(1)}px（需 ≥1）「${short}」`)
    }
  }

  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]
      const b = texts[j]
      const x = Math.min(a.r, b.r) - Math.max(a.l, b.l)
      const y = Math.min(a.b, b.b) - Math.max(a.t, b.t)
      if (x > 4 && y > 3) {
        bad.overlap.push(`${x.toFixed(1)}×${y.toFixed(1)}px 「${a.s.slice(0, 30)}」×「${b.s.slice(0, 30)}」`)
        geo.push({
          kind: 'overlap',
          text: a.s.slice(0, 30),
          tx: { x: a.x, y: a.y, fs: a.fs, box: [a.sx1, a.sy1, a.sx2, a.sy2] },
          other: b.s.slice(0, 30),
          tx2: { x: b.x, y: b.y, fs: b.fs, box: [b.sx1, b.sy1, b.sx2, b.sy2] },
        })
      }
    }
  }

  // 同一卡片内相邻文字行：按基线间距判，需 ≥ 字号 × 1.15。
  // 8.5px 字号下 9px 行距（1.06×）不合格，10px（1.18×）合格。
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]
      const b = texts[j]
      const overlapX = Math.min(a.r, b.r) - Math.max(a.l, b.l)
      if (overlapX <= 4) continue
      if (!a.host && !b.host) continue
      const dy = Math.abs(a.baseY - b.baseY) / scale
      if (dy <= 0) continue
      const ratio = dy / Math.max(a.fs, b.fs)
      if (ratio < 1.15) {
        bad.tightLine.push(`行距 ${dy.toFixed(1)}px = ${ratio.toFixed(2)}×字号（需 ≥1.15）「${a.s.slice(0, 22)}」×「${b.s.slice(0, 22)}」`)
      }
    }
  }

  return {
    nText: texts.length,
    minFont: texts.length ? Math.min(...texts.map((t) => t.fs)) : null,
    minContrast: +minContrast.toFixed(2),
    scale: +scale.toFixed(3),
    bad,
    geo,
  }
}

window.__audit = (files) => {
  const wanted = files ? new Set(files) : null
  const cells = [...document.querySelectorAll('.cell')].filter((c) => !wanted || wanted.has(c.dataset.file))
  const out = []
  for (const cell of cells) {
    const file = cell.dataset.file
    const fig = cell.querySelector('figure.fig')
    if (!fig) {
      out.push({ file, error: 'no figure' })
      continue
    }
    document.documentElement.dataset.theme = 'light'
    const light = measureFigure(fig, false)
    document.documentElement.dataset.theme = 'dark'
    const dark = measureFigure(fig, true)
    document.documentElement.dataset.theme = 'light'
    out.push({ file, light, dark })
  }
  return out
}

window.__ready = true
