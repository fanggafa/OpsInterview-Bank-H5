/**
 * 图注长度检查：`figcaption` 最多两行。
 *
 * ## 为什么需要这一条
 *
 * 图注是 CSS 固定 12px，**不随 SVG 缩放**；而图内标注是画布里的绝对字号，
 * 会跟着 340 宽的 viewBox 一起缩小。390 视口下出血后缩放刚好是 1.0，
 * 图内正文 7.5px、图注 12px —— 图注仍然是整张图最粗最大的那一行。
 *
 * 宽度已经到顶（再宽就超出屏幕），12px 又是可读下限（answer-readability.test.js
 * 守着「图注 ≥ 12px」，因为 11px 在手机上读不清），所以唯一还能收的就是**行数**：
 *
 *   三行图注 ≈ 52px 高，两行 ≈ 35px —— 视觉重量直接降三分之一。
 *
 * 2027-01-02 全库实测：453 张里 6 张一行、374 张两行、**73 张三行及以上**。
 * 那 73 张就是这条守卫要拦的对象。
 *
 * ## 判据怎么来的
 *
 * 复刻 check-figure-text.mjs 的字符宽度估算（宁严勿松），按 390 视口实测的
 * 可用宽度 330px 折行（.fig 340 宽 − 横向 padding 4×2 − 边框 1×2）。
 * 估算偏保守：真机上偶尔能挤进两行的，这里可能判三行 —— 宁可让人再压一句。
 *
 * 用法：
 *   node scripts/check-figure-caption.mjs           报告 + 退出码
 *   node scripts/check-figure-caption.mjs --list    只列超长的
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = 'src/components/figures'
/** 与 figure-base.css 的 .fig figcaption 保持一致 */
const FONT = 12
/** 390 视口实测：.fig 340 − padding 4×2 − border 1×2 */
const LINE_W = 330
/** 上限：两行 */
const MAX_LINES = 2

/**
 * 单字符宽度（以 font-size 为 1em 基准），与 check-figure-text.mjs 同源。
 */
function charWidth(ch) {
  if (/[\u3000-\u9fff\u3001-\u303f\uff00-\uffef\u2190-\u21ff\u2500-\u257f\u25a0-\u25ff]/.test(ch)) return 1
  if (ch === ' ') return 0.32
  if (/[ilj.,:;'!|`]/.test(ch)) return 0.32
  if (/[mwMW@%]/.test(ch)) return 0.82
  if (/[A-Z0-9#&$]/.test(ch)) return 0.62
  if (/[a-z]/.test(ch)) return 0.55
  return 0.6
}

function widthOf(text) {
  let w = 0
  for (const ch of text) w += charWidth(ch) * FONT
  return w
}

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
}

const LIST_ONLY = process.argv.includes('--list')
const failures = []

for (const file of readdirSync(DIR)) {
  if (!file.endsWith('.vue')) continue
  const src = readFileSync(join(DIR, file), 'utf8')

  const m = src.match(/<figcaption>([\s\S]*?)<\/figcaption>/)
  if (!m) {
    failures.push({ file, lineNo: 0, lines: 0, kind: '缺 figcaption', text: '', w: 0 })
    continue
  }

  // 去掉内部标签（如 <strong>），合并空白
  const text = decodeEntities(m[1].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()
  const w = widthOf(text)
  const lines = Math.ceil(w / LINE_W)

  if (lines > MAX_LINES) {
    const lineNo = src.slice(0, m.index).split('\n').length
    failures.push({ file, lineNo, lines, kind: `${lines} 行`, text, w })
  }
}

if (failures.length === 0) {
  console.log(`✓ 全部图注都不超过 ${MAX_LINES} 行`)
  process.exit(0)
}

failures.sort((a, b) => b.lines - a.lines || b.w - a.w)

if (LIST_ONLY) {
  for (const f of failures) console.log(`${f.kind}\t${f.file}\t${f.text}`)
  process.exit(1)
}

console.error(`✗ 有 ${failures.length} 张图的图注超过 ${MAX_LINES} 行（手机上会占掉整图 1/4 的高度）\n`)
for (const f of failures) {
  const limit = Math.round((f.w - MAX_LINES * LINE_W) / FONT)
  console.error(
    `  ${String(f.lineNo).padStart(4)}  ${f.kind}  ${f.file}\n` +
      `        超出约 ${limit} 个全角字：「${f.text.slice(0, 40)}${f.text.length > 40 ? '…' : ''}」`
  )
}
console.error(`\n修法：把结论句压到 ${MAX_LINES} 行以内（约 ${Math.floor(LINE_W / FONT)} 个全角字/行）。`)
console.error('图注是「一句话结论」，不是第二个正文 —— 细节留给图内标注和答案正文。')
process.exit(1)
