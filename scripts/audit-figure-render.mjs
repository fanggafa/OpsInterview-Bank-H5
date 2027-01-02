/**
 * 插图渲染期审计（真实 bbox + computed style，390 视口，浅色 / 深色两套主题）。
 *
 * 为什么不能只靠 check-figure-text：
 * - 它按字符宽度估算，只看文字有没有超出画布边界；
 * - 看不出文字压出所在卡片、半压色块、被后绘图形遮挡、两段文字互叠；
 * - 也看不出 CSS 变量失效导致的黑底黑字、白字压亮底导致对比度不足。
 *
 * 做法：临时起一个只挂 Vue 插件的 Vite 服务，在单页里挂载全部图组件，
 * Playwright 切浅/深主题后读取每张图真实的 getBoundingClientRect 与 getComputedStyle。
 * 它需要本机有 Playwright Chromium，所以**不放进 verify/CI**，改图后单独跑。
 *
 * 用法：
 *   npm run audit:figures
 *   npm run audit:figures -- NginxLocationMatch.vue MongoReplicaShard
 *   npm run audit:figures -- --section=AI与大模型
 *   npm run audit:figures -- --json=audit.json
 */

import { chromium } from '@playwright/test'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FIG_DIR = path.join(ROOT, 'src/components/figures')
const INDEX_FILE = path.join(FIG_DIR, 'index.js')
const REGISTRY = path.join(ROOT, 'docs/figures-registry.md')
const PAGE_PATH = '/scripts/figure-audit/harness.html'

function usage() {
  console.log('用法：npm run audit:figures -- [组件名|图 id ...] [--section=分类名] [--json=输出文件]')
}

const args = process.argv.slice(2)
const filters = []
const sectionNames = []
let jsonOut = null

for (const arg of args) {
  if (arg === '--help' || arg === '-h') {
    usage()
    process.exit(0)
  }
  if (arg.startsWith('--json=')) {
    jsonOut = arg.slice('--json='.length)
    if (!jsonOut) throw new Error('--json= 后面需要文件路径')
  } else if (arg.startsWith('--section=')) {
    const name = arg.slice('--section='.length)
    if (!name) throw new Error('--section= 后面需要分类名')
    sectionNames.push(name)
  } else if (arg.startsWith('-')) {
    throw new Error(`未知参数 ${arg}`)
  } else {
    filters.push(arg)
  }
}

// 组件文件 -> 图 id（用于按 id 过滤与结果展示）
const indexSrc = fs.readFileSync(INDEX_FILE, 'utf8')
const compFile = new Map()
for (const m of indexSrc.matchAll(/const\s+(\w+)\s*=\s*defineAsyncComponent\(\{\s*loader:\s*\(\)\s*=>\s*import\('\.\/([^']+)'\)/g)) {
  compFile.set(m[1], m[2])
}
const idByFile = new Map()
for (const m of indexSrc.matchAll(/^\s*'([a-z0-9-]+)':\s*(\w+),?\s*$/gm)) {
  const file = compFile.get(m[2])
  if (file) idByFile.set(file, m[1])
}

// 注册表：按「图挂在哪」分节，用于按分类圈定试跑范围
const sectionFiles = new Map()
{
  const lines = fs.readFileSync(REGISTRY, 'utf8').split(/\r?\n/)
  let current = null
  for (const line of lines) {
    const h = line.match(/^## (.+?)（\d+ 张）/)
    if (h) {
      current = h[1]
      if (!sectionFiles.has(current)) sectionFiles.set(current, [])
      continue
    }
    if (!current) continue
    const r = line.match(/^\| `([a-z0-9-]+)` \|/)
    if (!r) continue
    for (const [file, id] of idByFile) {
      if (id === r[1]) sectionFiles.get(current).push(file)
    }
  }
}

const allFiles = fs.readdirSync(FIG_DIR).filter((f) => f.endsWith('.vue')).sort()
let targets = allFiles
if (sectionNames.length) {
  const union = new Set()
  for (const name of sectionNames) {
    const files = sectionFiles.get(name)
    if (!files) throw new Error(`注册表里没有分类「${name}」；可用：${[...sectionFiles.keys()].join('、')}`)
    files.forEach((f) => union.add(f))
  }
  targets = targets.filter((f) => union.has(f))
}
if (filters.length) {
  const unknown = []
  const matched = new Set()
  for (const f of filters) {
    const name = f.endsWith('.vue') ? f : `${f}.vue`
    let hit = targets.filter((t) => t === name || idByFile.get(t) === f)
    if (!hit.length) unknown.push(f)
    hit.forEach((t) => matched.add(t))
  }
  if (unknown.length) throw new Error(`找不到图组件 / id：${unknown.join('、')}`)
  targets = targets.filter((f) => matched.has(f))
}
if (!targets.length) throw new Error('筛选结果为空，没有可审计的图')

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

const STRICT_KEYS = ['tightCard', 'tightLine', 'graze']
const FAIL_KEYS = ['overflowSvg', 'overflowCard', 'overlap', 'partial', 'severe', ...STRICT_KEYS]
const LABELS = {
  overflowSvg: '文字超出画布',
  overflowCard: '文字压出所在卡片',
  overlap: '文字互相重叠',
  partial: '文字半压 / 被后绘图形遮挡',
  severe: '对比度 < 2.0',
  tightCard: '卡片留白不足（底 <2px / 左右 <1.5px）',
  tightLine: '卡内行距过紧（<1.15×字号）',
  graze: '文字与其它图形净空不足（<1px）',
}

// 严格判据的存量基线：只减不增。新图或新改动不得新增；已修掉的从列表移除。
const BASELINE_FILE = path.join(ROOT, 'scripts/figure-audit/strict-baseline.json')
const baseline = fs.existsSync(BASELINE_FILE)
  ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'))
  : { tight: [] }
const baselineTight = new Set(baseline.tight || [])

let server
let browser
let exitCode = 0

try {
  const port = await getFreePort()
  server = await createServer({
    configFile: false,
    root: ROOT,
    plugins: [vue()],
    logLevel: 'error',
    // 只让依赖扫描看审计页；否则会去扫根目录的 App，而这里刻意没启用 @ 别名。
    optimizeDeps: { entries: ['scripts/figure-audit/harness.html'] },
    server: { host: '127.0.0.1', port, strictPort: false },
  })
  await server.listen()
  const base = server.resolvedUrls?.local?.[0]
  if (!base) throw new Error('Vite 审计服务启动后没有拿到本地地址')

  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))

  await page.goto(new URL(PAGE_PATH, base).href, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 })
  const mounted = await page.locator('.cell').count()
  if (mounted !== allFiles.length) throw new Error(`页面挂载了 ${mounted} 张图，预期 ${allFiles.length} 张`)

  const t0 = Date.now()
  const results = await page.evaluate((files) => window.__audit(files), targets)
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1)
  if (pageErrors.length) throw new Error(`页面运行时报错：\n${pageErrors.join('\n')}`)
  if (results.length !== targets.length) throw new Error(`期望审计 ${targets.length} 张，实际返回 ${results.length} 张`)

  const out = results.map((r) => ({ ...r, id: idByFile.get(r.file) || null }))
  if (jsonOut) fs.writeFileSync(path.resolve(ROOT, jsonOut), JSON.stringify(out, null, 1), 'utf8')

  const errors = out.filter((r) => r.error)
  const ok = out.filter((r) => !r.error)
  const failFiles = new Map(FAIL_KEYS.map((k) => [k, new Set()]))
  const knownFiles = new Map(STRICT_KEYS.map((k) => [k, new Set()]))
  const details = []
  let lowContrastItems = 0
  let textCount = 0

  for (const r of ok) {
    textCount += r.light?.nText || 0
    for (const [themeName, theme] of [['浅', 'light'], ['深', 'dark']]) {
      const res = r[theme]
      if (!res) {
        errors.push({ file: r.file, error: `缺少 ${themeName} 色主题结果` })
        continue
      }
      if (Math.abs(res.scale - 1) > 0.002) {
        errors.push({ file: r.file, error: `${themeName}色 SVG 实际宽不是 340（scale=${res.scale}）` })
      }
      for (const key of FAIL_KEYS) {
        for (const item of res.bad?.[key] || []) {
          if (STRICT_KEYS.includes(key) && baselineTight.has(r.file)) {
            knownFiles.get(key).add(r.file)
            continue
          }
          failFiles.get(key).add(r.file)
          details.push(`${r.file} [${themeName}色] ${LABELS[key]}：${item}`)
        }
      }
      lowContrastItems += (res.bad?.lowContrast || []).length
    }
  }

  const totalBad = errors.length + [...failFiles.values()].reduce((sum, set) => sum + set.size, 0)
  console.log(`审计范围：${targets.length} 张图 · 390 视口 · 浅色/深色 · 用时 ${elapsed}s${jsonOut ? ` · JSON ${jsonOut}` : ''}`)
  console.log(`文字：${textCount} 段（每主题）`)
  for (const key of FAIL_KEYS) {
    const known = knownFiles.get(key)?.size || 0
    console.log(`  ${LABELS[key]}：${failFiles.get(key).size} 张${known ? `（另有基线内存量 ${known} 张，不阻断）` : ''}`)
  }
  console.log(`  提示：2.0 ≤ 对比度 < 4.5 的文字 ${lowContrastItems} 处（浅+深，属于既有插图风格，不计失败）`)

  if (totalBad > 0) {
    exitCode = 1
    console.error(`\n✗ 渲染期审计失败：${errors.length} 个错误，${details.length} 处问题`)
    for (const e of errors) console.error(`  ${e.file || '?'}：${e.error}`)
    for (const d of details) console.error(`  ${d}`)
  } else {
    console.log('\n✓ 渲染期审计通过：无越界、无压框、无重叠、无半压遮挡、无严重低对比度、无新增贴边 / 行距过紧')
  }
} catch (e) {
  exitCode = 1
  console.error(`✗ 渲染期审计无法完成：${e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  if (server) await server.close().catch(() => {})
}

process.exit(exitCode)
