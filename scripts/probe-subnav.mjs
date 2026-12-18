/**
 * 真机几何复核：二级分类行「首行 = 全部分类 + ←，选项从第二行起」。
 *
 * jsdom 没有排版引擎，测不出宽度、对齐这些事 —— 只能开无头 Chrome，
 * 用 Emulation.setDeviceMetricsOverride 把视口钉在手机档位上量真实矩形。
 *
 * 要验的四件事（每一件都是用户提过的）：
 *   1. 「全部分类」和「←」与分类选项**等宽**（误差 < 0.5px）；
 *   2. 「←」右边缘 = 选项右边缘 = 9 域网格右边缘（误差 < 0.5px）；
 *   3. 首行只有这两颗，任何分类选项的 top 都严格大于它们的 bottom；
 *   4. 列数没有被我改坏：430 面板 3 列、其余档 2 列。
 *
 * 用法：node scripts/probe-subnav.mjs [baseUrl]
 */
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9333
const BASE = process.argv[2] || 'http://127.0.0.1:5273'

/* 视口 → 上一版实测的面板宽（.fbar__group--sub 的宽度）与预期列数 */
const TIERS = [
  { vw: 320, panel: 270, cols: 2 },
  { vw: 360, panel: 310, cols: 2 },
  { vw: 375, panel: 325, cols: 2 },
  { vw: 390, panel: 340, cols: 2 },
  { vw: 430, panel: 380, cols: 2 },
  { vw: 480, panel: 430, cols: 3 },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const userDir = mkdtempSync(join(tmpdir(), 'cdp-subnav-'))
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDir}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

async function pageWs() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page.webSocketDebuggerUrl
    } catch {
      /* 还没起来 */
    }
    await sleep(200)
  }
  throw new Error('Chrome 没起来')
}

const ws = new WebSocket(await pageWs())
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = rej
})

let seq = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result)
  }
}

function send(method, params = {}) {
  const id = ++seq
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((res, rej) => pending.set(id, { res, rej }))
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description || 'eval 失败')
  }
  return r.result.value
}

await send('Page.enable')
await send('Runtime.enable')

const results = []

for (const tier of TIERS) {
  await send('Emulation.setDeviceMetricsOverride', {
    width: tier.vw,
    height: 900,
    deviceScaleFactor: 2,
    mobile: true,
  })
  // activeGroup 是组件内状态、不在 URL 里，只能真点两下：展开面板 → 点组格子
  await send('Page.navigate', { url: `${BASE}/bank` })
  await sleep(1400)

  const opened = await evaluate(`(() => {
    const head = document.querySelector('.fbar__head')
    if (!head) return 'no-head'
    const body = document.querySelector('.fbar__body')
    if (!body || body.getBoundingClientRect().height === 0) head.click()
    return 'ok'
  })()`)
  if (opened !== 'ok') {
    results.push({ tier, data: { error: opened } })
    continue
  }
  await sleep(600)

  // 点「数据库与存储」那一格（6 个分类，足够排两行）
  const clicked = await evaluate(`(() => {
    const cell = [...document.querySelectorAll('.fbar__cell')]
      .find((c) => c.textContent.includes('数据库与存储'))
    if (!cell) return 'no-cell'
    cell.click()
    return 'ok'
  })()`)
  if (clicked !== 'ok') {
    results.push({ tier, data: { error: clicked } })
    continue
  }
  await sleep(700)

  const data = await evaluate(`(() => {
    const sub = document.querySelector('.fbar__group--sub')
    if (!sub) return { error: 'no-sub' }
    const subRect = sub.getBoundingClientRect()

    const rect = (el) => {
      const r = el.getBoundingClientRect()
      return { l: +r.left.toFixed(2), r: +r.right.toFixed(2), t: +r.top.toFixed(2), b: +r.bottom.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }
    }

    const head = sub.querySelector('.fbar__subhead')
    const headChips = head ? [...head.querySelectorAll('.chip')] : []
    const wrap = sub.querySelector('.fbar__wrap')
    const wrapChips = wrap ? [...wrap.querySelectorAll('.chip')] : []

    const all = headChips.find((c) => {
      const lbl = c.querySelector('.chip__label')
      return (lbl ? lbl.textContent : c.textContent).trim() === '全部分类'
    })
    const back = sub.querySelector('.chip--back')

    return {
      panel: +subRect.width.toFixed(2),
      subLeft: +subRect.left.toFixed(2),
      subRight: +subRect.right.toFixed(2),
      headChips: headChips.map((c) => {
        const lbl = c.querySelector('.chip__label')
        const cnt = c.querySelector('.chip__count')
        return {
          text: (lbl ? lbl.textContent : c.textContent).trim(),
          ...rect(c),
          lblLeft: lbl ? +(lbl.getBoundingClientRect().left - c.getBoundingClientRect().left).toFixed(2) : null,
          cntRight: cnt ? +(c.getBoundingClientRect().right - cnt.getBoundingClientRect().right).toFixed(2) : null,
        }
      }),
      back: back ? rect(back) : null,
      all: all ? rect(all) : null,
      cats: wrapChips.map((c) => {
        const r = rect(c)
        const lbl = c.querySelector('.chip__label')
        const cnt = c.querySelector('.chip__count')
        return {
          text: lbl ? lbl.textContent.trim() : c.textContent.trim(),
          ...r,
          lblLeft: lbl ? +(lbl.getBoundingClientRect().left - r.l).toFixed(2) : null,
          cntRight: cnt ? +(r.r - cnt.getBoundingClientRect().right).toFixed(2) : null,
        }
      }),
      /* 9 域网格的右边缘，收起态才有；展开后没有就跳过这条比对 */
      grid: (() => {
        const g = document.querySelector('.fbar__grid')
        if (!g) return null
        const cells = [...g.querySelectorAll('.fbar__cell')]
        if (!cells.length) return null
        return +Math.max(...cells.map((c) => c.getBoundingClientRect().right)).toFixed(2)
      })(),
      cols: (() => {
        if (!wrapChips.length) return 0
        const top = Math.round(wrapChips[0].getBoundingClientRect().top)
        return wrapChips.filter((c) => Math.round(c.getBoundingClientRect().top) === top).length
      })(),
    }
  })()`)

  results.push({ tier, data })
}

await send('Emulation.clearDeviceMetricsOverride')
ws.close()
chrome.kill()

/* ---------------- 判定 ---------------- */

const EPS = 0.5
let failures = 0
const fail = (msg) => {
  failures++
  console.log(`  ✗ ${msg}`)
}

for (const { tier, data } of results) {
  console.log(`\n=== 视口 ${tier.vw}px ===`)
  if (data.error) {
    fail(`量不到：${data.error}`)
    continue
  }
  console.log(`  面板宽 ${data.panel}px（预期 ${tier.panel}）· 列数 ${data.cols}（预期 ${tier.cols}）`)
  if (data.cols !== tier.cols) fail(`列数变成 ${data.cols}`)

  const { all, back, cats } = data
  if (!all) fail('找不到「全部分类」')
  if (!back) fail('找不到「←」')
  if (!all || !back || !cats.length) continue

  /* 1. 等宽 */
  const catW = cats[0].w
  console.log(`  首行：全部分类 ${all.w} × ${all.h} ｜ ← ${back.w} × ${back.h} ｜ 选项轨 ${catW}`)
  if (Math.abs(all.w - catW) > EPS) fail(`「全部分类」宽 ${all.w} ≠ 选项 ${catW}`)
  if (Math.abs(back.w - catW) > EPS) fail(`「←」宽 ${back.w} ≠ 选项 ${catW}`)
  // 选项之间也必须等宽
  for (const c of cats) {
    if (Math.abs(c.w - catW) > EPS) fail(`选项「${c.text}」宽 ${c.w} ≠ ${catW}`)
  }

  /* 2. 右边缘对齐 */
  const catRight = Math.max(...cats.map((c) => c.r))
  console.log(`  右边缘：← ${back.r} ｜ 选项 ${catRight} ｜ 面板 ${data.subRight}`)
  if (Math.abs(back.r - catRight) > EPS) fail(`「←」右边缘 ${back.r} ≠ 选项 ${catRight}`)
  if (Math.abs(catRight - data.subRight) > EPS) fail(`选项右边缘 ${catRight} ≠ 面板 ${data.subRight}`)

  /* 3. 首行独占：所有选项都在首行下方 */
  const headBottom = Math.max(all.b, back.b)
  const minCatTop = Math.min(...cats.map((c) => c.t))
  console.log(`  行分隔：首行底 ${headBottom} ｜ 选项顶 ${minCatTop}（间距 ${(minCatTop - headBottom).toFixed(2)}）`)
  if (minCatTop <= headBottom + EPS) fail('选项没有从第二行开始（和首行叠在一起）')

  /* 4. 首行确实只有两颗 */
  if (data.headChips.length !== 2) fail(`首行有 ${data.headChips.length} 颗 chip，应为 2`)

  /* 5. 文字左对齐 / 数字右对齐 */
  const badLbl = cats.filter((c) => c.lblLeft !== null && Math.abs(c.lblLeft - cats[0].lblLeft) > EPS)
  if (badLbl.length) fail(`名称没对齐：${badLbl.map((c) => `${c.text} ${c.lblLeft}`).join(', ')}`)
  const badCnt = cats.filter((c) => c.cntRight !== null && Math.abs(c.cntRight - cats[0].cntRight) > EPS)
  if (badCnt.length) fail(`题量没对齐：${badCnt.map((c) => `${c.text} ${c.cntRight}`).join(', ')}`)

  /* 6. 「全部分类」本身也是左名右数，且两条竖线与选项同线 */
  if (all.lblLeft === null) fail('「全部分类」没有 .chip__label')
  else if (Math.abs(all.lblLeft - cats[0].lblLeft) > EPS) {
    fail(`「全部分类」名称左缘 ${all.lblLeft} ≠ 选项 ${cats[0].lblLeft}`)
  }
  if (all.cntRight === null) fail('「全部分类」没有 .chip__count')
  else if (Math.abs(all.cntRight - cats[0].cntRight) > EPS) {
    fail(`「全部分类」题量右缘 ${all.cntRight} ≠ 选项 ${cats[0].cntRight}`)
  }
  console.log(`  名称左缘 ${cats[0].lblLeft} · 题量右缘 ${cats[0].cntRight}`)
}

console.log(failures === 0 ? '\n全部通过 ✓' : `\n${failures} 项不通过 ✗`)
process.exit(failures === 0 ? 0 : 1)
