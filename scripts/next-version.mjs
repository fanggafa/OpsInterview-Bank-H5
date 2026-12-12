/**
 * 按「合并的 PR 数」推算下一个版本号。
 *
 * ## 为什么要这个脚本
 *
 * 2026-11-27 设下 `1.0.0`，当时的约定是「版本号人工维护，改 bug 不升版本」。
 * 之后 41 个 PR 合进 main，版本号一次都没动过 —— 题库从 2892 涨到 3692 题、
 * 新增 6 个功能，用户在「我的」页看到的 `v1.0.0` 完全无法帮他判断
 * 手机上那份是不是旧版。
 *
 * 结论：**「该不该升版本」这个判断一旦留给人，就一定会漏。**
 * 所以改成机械规则：`minor` = 从 `major.0.0` 落地算起的第几个 PR（含当前这个）。
 *
 * ## 基线是 `X.0.0`，不是「上一次升版本」
 *
 * 这里踩过一个会让版本号**倒退**的坑：
 *
 * 一开始把基线取成「最近一次版本变化」，于是 `1.41.0` 落地后，
 * 基线自己变成了 `1.41.0` —— 计数器归零，下一个 PR 被算成 `1.1.0`。
 * 规则若是「自上版本以来的序号」，那每升一次版本序号就重置，
 * 这个数字永远在 1 附近打转，等于没升。
 *
 * 正确的基线是**当前 major 的起点 `X.0.0`**：它只在「数据格式破坏性变更」
 * 时才前进，此前一直不动，序号于是单调递增。这样 `1.41.0` 之后自然接 `1.42.0`。
 *
 * ## 怎么算的
 *
 * 三个坑，都踩过了：
 *
 * 1. **别用 `git log -S` / `-G` 找上次改版本的提交。** `-S` 只认字符串出现次数
 *    的增减，而 `"version"` 这个键从初版就存在，它永远只命中最初那一次。
 * 2. **别用 `git log -1 -- package.json`。** 项目里有只改 `package.json` 其它字段
 *    （如 scripts）的提交，锚点会落到它们头上。
 * 3. **别用 `git rev-list --count --merges <锚点>..main`。** 锚点是分支上的提交，
 *    它的 merge 还没发生，所以「合入 1.0.0 的那个 PR 自己」以及「比它早合、
 *    但不在它的祖先链上」的 PR 都会被多算进去（实测多算 2 个）。
 *
 * 稳妥做法是最笨的那个：先把每个碰过 package.json 的提交里的 version 读一遍，
 * 找最近一次真正变化的位置；再找出**把该版本合进 main 的那个 merge commit**，
 * 从它之后开始数。
 *
 * 用法：
 *   node scripts/next-version.mjs          # 只打印
 *   node scripts/next-version.mjs --write  # 同时写回 package.json
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const git = (args, opts = {}) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  }).trim()

/** 每个提交（碰过 package.json 的）当时生效的版本号 */
function versionHistory() {
  const shas = git(['log', '--format=%H', 'main', '--', 'package.json']).split('\n').filter(Boolean)
  if (shas.length < 2) return null

  /**
   * 一次 `git log -p` 拿全部 diff，而不是每个提交开一个 `git show` 进程 ——
   * 逐提交调用在完整历史上要 11 秒，而这段逻辑要跑在测试里，必须够快（现在 0.3s）。
   *
   * 解析要点：`--format=@@@%H` 把每个提交的标志行换成 `@@@<sha>`，
   * 于是按 `@@@` 切段即可。只关心 diff 里新增的 `+  "version": "x.y.z"` 行 ——
   * 那正是**这次提交把版本改成了什么**。
   */
  const raw = git(['log', '-p', '--format=@@@%H', 'main', '--', 'package.json'])

  /** @type {Map<string, string>} 只在「真的改了 version」的提交里出现 */
  const changedAt = new Map()
  for (const block of raw.split('@@@')) {
    if (!block.trim()) continue
    const nl = block.indexOf('\n')
    const sha = block.slice(0, nl).trim()
    // 匹配 diff 中新增的 version 行（`+` 开头，未转义）
    const m = block.match(/^\+\s*"version":\s*"([^"]+)"/m)
    if (m) changedAt.set(sha, m[1])
  }
  if (changedAt.size === 0) return null

  /**
   * 只有改过 version 的提交才会出现在 diff 里，其余提交的 version
   * 等于**它之后最近一次变更所留下的值**。
   *
   * 所以按时间正序（旧 → 新）扫：遇到改过 version 的提交就更新当前值，
   * 没改过的提交沿用当前值 —— 这样每个提交都得到「它那时的版本」。
   */
  const ordered = [...shas].reverse()
  const versionOf = new Map()
  let current = null
  for (const sha of ordered) {
    if (changedAt.has(sha)) current = changedAt.get(sha)
    if (current) versionOf.set(sha, current)
  }

  /** 所有真正发生变化的点，按时间正序 */
  const bumps = []
  for (let i = 1; i < ordered.length; i++) {
    const prev = versionOf.get(ordered[i - 1])
    const cur = versionOf.get(ordered[i])
    if (prev && cur && prev !== cur) bumps.push({ sha: ordered[i], from: prev, to: cur })
  }

  return { shas, versionOf, bumps, changedAt }
}

/**
 * 找当前 major 的基线 `X.0.0` —— 取**最早**那个设下 `major.0.0` 的提交。
 *
 * 「最早」而不是「最近」很关键：`1.0.0` 之后每次升 minor 都符合
 * 「最近一次变化」，取最近就会像旧实现那样把基线跟着版本一起往前挪，
 * 计数器随即归零（表现为版本号倒退到 `1.1.0`）。
 */
function findAnchor(hist, major) {
  const target = `${major}.0.0`
  const hit = hist.bumps.find((b) => b.to === target)
  return hit || null
}

/**
 * 找出「把 `bump.sha` 合进 main 的那个 merge commit」——
 * 即 main 上最老的、以 bump.sha 为祖先的合并提交。
 *
 * 用 `--ancestry-path` 一次算出来，而不是逐个 merge 试 `merge-base --is-ancestor`：
 * 后者在 167 个合并上要起 167 个 git 进程，实测十几秒。
 */
function findLandingMerge(bumpSha) {
  // main 上以 bumpSha 为祖先的最老的合并提交
  const out = git(['rev-list', '--merges', '--reverse', '--ancestry-path', `${bumpSha}..main`])
    .split('\n')
    .filter(Boolean)
  return out[0] || null
}

const pkgPath = resolve(root, 'package.json')

/**
 * 推算当前应有的版本号。导出是为了让 `tests/version.test.js` 复用同一份逻辑 ——
 * 规则只能有一处实现，否则脚本和测试会各自漂移。
 *
 * @returns {{ next: string, base: string, landing: string, mergedAfter: number, ordinal: number, bump: object }}
 */
export function computeNextVersion() {
  const hist = versionHistory()
  if (!hist || !hist.bumps.length) throw new Error('没找到任何版本变化点（浅克隆？）')

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const major = String(pkg.version).split('.')[0]

  const anchor = findAnchor(hist, major)
  if (!anchor) throw new Error(`没找到 ${major}.0.0 这个基线版本`)

  const landing = findLandingMerge(anchor.sha)
  if (!landing) throw new Error(`没找到把 ${anchor.to} 合进 main 的那个 merge commit`)

  /**
   * 从「基线版本落地之后」开始数已合并的 PR，再加 1 代表当前这个待合的 PR。
   * 因为当前 PR 还没合，`landing..main` 数不到它，所以要 +1。
   */
  const mergedAfter = Number(git(['rev-list', '--count', '--merges', `${landing}..main`]))
  const ordinal = mergedAfter + 1
  return {
    next: `${major}.${ordinal}.0`,
    base: anchor.to,
    landing,
    mergedAfter,
    ordinal,
    bump: anchor,
  }
}

/** 只在直接运行时打印，被 import 时不产生副作用 */
function main() {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const r = computeNextVersion()

  console.log(`当前 package.json   v${pkg.version}`)
  console.log(
    `基线版本            v${r.base}（由 ${r.bump.sha.slice(0, 7)} 设下，${r.landing.slice(0, 7)} 合入 main）`,
  )
  console.log(`基线之后已合并      ${r.mergedAfter} 个 PR`)
  console.log(`含当前这个         第 ${r.ordinal} 个`)
  console.log(`按规则应为          v${r.next}`)

  if (pkg.version === r.next) {
    console.log('✓ 已经是最新，无需改动')
    return
  }

  console.log(`! 当前值 v${pkg.version} 与规则不符`)

  if (process.argv.includes('--write')) {
    writeFileSync(
      pkgPath,
      readFileSync(pkgPath, 'utf8').replace(/"version":\s*"[^"]+"/, `"version": "${r.next}"`),
    )
    console.log(`✓ 已写入 package.json → v${r.next}`)
  } else {
    console.log('  加 --write 可自动写回')
  }
}

// 仅在 `node scripts/next-version.mjs` 直接执行时运行
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
