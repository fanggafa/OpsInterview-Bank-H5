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
 * 所以改成机械规则：`minor` = 当前版本落地之后的第几个 PR（含当前这个）。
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

const versionAt = (sha) => {
  const m = git(['show', `${sha}:package.json`]).match(/"version":\s*"([^"]+)"/)
  return m ? m[1] : null
}

/** 最近一次 version 真正发生变化的提交（新值、旧值） */
function findLastBump() {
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

  /**
   * 从**新往旧**找第一处相邻不等，即最近一次版本变更。
   *
   * `shas` 本身是新的在前（`git log` 的默认顺序），所以从 `i = 0`
   * 往后走才是「由近及远」。一开始写成 `i--` 从尾部起，结果每次都会
   * 命中仓库最早期那次版本变更（0.1.0），推算出 0.64.0 这种离谱结果。
   */
  for (let i = 0; i < shas.length - 1; i++) {
    const cur = versionOf.get(shas[i])
    const older = versionOf.get(shas[i + 1])
    if (cur && older && cur !== older) return { sha: shas[i], from: older, to: cur }
  }
  return null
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
  const bump = findLastBump()
  if (!bump) throw new Error('没找到任何版本变化点（浅克隆？）')

  const landing = findLandingMerge(bump.sha)
  if (!landing) throw new Error(`没找到把 ${bump.to} 合进 main 的那个 merge commit`)

  /**
   * 从「版本落地之后」开始数已合并的 PR，再加 1 代表当前这个待合的 PR。
   * 因为当前 PR 还没合，`landing..main` 数不到它，所以要 +1。
   */
  const mergedAfter = Number(git(['rev-list', '--count', '--merges', `${landing}..main`]))
  const ordinal = mergedAfter + 1
  return {
    next: `${bump.to.split('.')[0]}.${ordinal}.0`,
    base: bump.to,
    landing,
    mergedAfter,
    ordinal,
    bump,
  }
}

/** 只在直接运行时打印，被 import 时不产生副作用 */
function main() {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const r = computeNextVersion()

  console.log(`当前 package.json   v${pkg.version}`)
  console.log(`当前基线版本        v${r.base}（由 ${r.bump.sha.slice(0, 7)} 设下，${r.landing.slice(0, 7)} 合入 main）`)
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
      readFileSync(pkgPath, 'utf8').replace(/"version":\s*"[^"]+"/, `"version": "${r.next}"`)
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
