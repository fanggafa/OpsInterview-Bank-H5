/**
 * 按 **SemVer 2.0.0 + Conventional Commits** 推算下一个版本号。
 *
 * ## 规则（2026-12 起，本次替换掉旧的「minor = 第几个 PR」）
 *
 * | 提交类型 | 版本位 |
 * |---|---|
 * | `BREAKING CHANGE` 脚注 / `type!:` | **major** |
 * | `feat` | **minor** |
 * | 其余（fix / perf / docs / style / refactor / test / chore / content …） | **patch** |
 *
 * 一个 PR 里有多个提交时**取最高位**：只要有一个 `feat` 就抬 minor，
 * 只要有一个 breaking 就抬 major。
 *
 * ### 为什么「其余一律 patch」，而不是照抄「不触发」
 *
 * Conventional Commits 的对照表里 `docs` / `style` / `refactor` / `test` / `chore`
 * 标的是「不触发」，但那句话描述的是**逐个提交自动发版**的工具行为。
 * 本项目是「一次 PR 合并 = 一次发布」，两条硬约束把它逼成了 patch：
 *
 * 1. 同一版本号不得重复发布，哪怕只改一个字符；
 * 2. 本项目的 patch 定义本来就包含「文案 / 样式修正」。
 *
 * 若照抄「不触发」，纯文档 PR 就会与上一次发布共用同一个版本号 ——
 * 直接违反上面第 1 条。而且这个仓库正是**因为**「文档/小改动不升版」
 * 的旧约定，卡过 40 个 PR 不动版本（题库 2892 → 3692 题、新增 6 个功能，
 * 用户在「我的」页看到的还是 v1.0.0，完全无法判断自己是不是旧版）。
 *
 * 所以：**patch 是地板**，docs 不例外。
 *
 * ## 基线怎么定（这里踩过的坑都绕开了）
 *
 * 基线 = **main 上最后一个真正改过 `package.json` 里 version 的提交**，
 * 它带来的版本就是基线版本。只统计**基线之后**的提交。
 *
 * 这样自举：每个 PR 自己把 version 改成新值并提交，合并后它就成了新基线。
 * 在 `main` 上跑时，基线之后没有提交 → 推算结果就是当前版本 → 「已是最新」。
 * 在功能分支上跑时，基线之后是本分支的提交 → 算出本 PR 该用的版本。
 *
 * ### 三个别用的写法（都实测踩过）
 *
 * 1. **别用 `git log -S` / `-G` 找版本变更。** `-S` 只认字符串出现次数的增减，
 *    而 `"version"` 这个键从初版就存在，它永远只命中最初那一次。
 * 2. **别用 `git log -1 -- package.json`。** 项目里有只改 `package.json`
 *    其它字段（如 scripts）的提交，锚点会落到它们头上。
 * 3. **别用 `git rev-list --count --merges <锚点>..main`。** 锚点是分支上的提交，
 *    它的 merge 还没发生，「合入它的那个 PR」与「比它早合、但不在其祖先链上」
 *    的 PR 都会被多算（实测多算 2 个）。
 *
 * 稳妥做法是最笨的那个：把每个碰过 `package.json` 的提交里的 version 读一遍，
 * 找最近一次真正变化的那条，它就是基线。**只读 diff，不数 merge。**
 *
 * ## 用法
 *
 * ```bash
 * node scripts/next-version.mjs                    # 只打印
 * node scripts/next-version.mjs --write            # 同时写回 package.json
 * node scripts/next-version.mjs --write --type feat # 还没提交时显式指定类型
 * ```
 *
 * 在功能分支上、**还没提交**的时候，`main..HEAD` 是空的，推不出类型 ——
 * 这时要么先提交再跑，要么用 `--type` 显式说明。不猜。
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

const pkgPath = resolve(root, 'package.json')

/** 版本位高低：数字越大越「重」 */
export const BUMP_RANK = { none: 0, patch: 1, minor: 2, major: 3 }

/**
 * 从一条提交信息判断它要求的版本位。
 *
 * 判定依据是**提交标题的前缀** + **正文里是否有 BREAKING CHANGE 脚注**。
 * 注意 `fix!:` 这种带感叹号的写法也算 breaking（Conventional Commits 规定）。
 *
 * @param {string} subject 提交标题
 * @param {string} body 提交正文（可为空）
 * @returns {'major'|'minor'|'patch'|'none'}
 */
export function bumpOfCommit(subject, body = '') {
  const s = String(subject || '')
  // BREAKING CHANGE 脚注（可能在正文任意位置，约定是大写开头跟冒号或空格）
  if (/^BREAKING[ -]CHANGE:/m.test(body) || /^\s*BREAKING[ -]CHANGE:/m.test(body)) return 'major'
  // type! 或 type(scope)! 形式
  if (/^[a-zA-Z]+(\([^)]*\))?!:/.test(s)) return 'major'
  const m = s.match(/^([a-zA-Z]+)(\([^)]*\))?:/)
  if (!m) return 'patch' // 无前缀的历史提交按最保守的 patch 处理
  const type = m[1].toLowerCase()
  if (type === 'feat') return 'minor'
  /**
   * 其余全部 patch —— 包括 docs / style / refactor / test / chore。
   * 理由见文件头：patch 是地板，否则纯文档 PR 会与上次发布撞版本号。
   * `revert` 同样是 patch：它是一次向下兼容的撤销，不是新功能。
   */
  return 'patch'
}

/**
 * 把一组提交类型折算成本次发布该升哪一位（取最高位）。
 *
 * @param {Array<{'major'|'minor'|'patch'|'none'>|string>} bumps
 * @returns {'major'|'minor'|'patch'|'none'}
 */
export function pickBump(bumps) {
  let best = 'none'
  for (const b of bumps) {
    if ((BUMP_RANK[b] ?? 0) > (BUMP_RANK[best] ?? 0)) best = b
  }
  return best
}

/**
 * 在给定版本上应用一次递增。
 *
 * 严格按 SemVer：抬 minor / major 时，低位**归零**
 * （`1.4.7` 升 minor → `1.5.0`，不是 `1.5.7`）。
 * `none` 原样返回。
 *
 * @param {string} version `x.y.z`（不接受预发布后缀，本项目不用）
 * @param {'major'|'minor'|'patch'|'none'} bump
 * @returns {string}
 */
export function applyBump(version, bump) {
  const m = String(version).match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!m) throw new Error(`版本号格式非法（应为 x.y.z）：${version}`)
  const [major, minor, patch] = m.slice(1).map(Number)
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`
  return `${major}.${minor}.${patch}`
}

/**
 * 读某段历史里「把 version 改成什么」的所有提交，返回 `sha → 新版本号`。
 *
 * 用一次 `git log -p` 拿全部 diff，而不是每个提交开一个 `git show` 进程 ——
 * 逐提交调用在完整历史上要 11 秒，而这段逻辑要跑在测试里（现在 0.3s）。
 *
 * `--format=@@@%H` 把每个提交的标志行换成 `@@@<sha>`，按 `@@@` 切段即可。
 * 只关心 diff 里新增的 `+  "version": "x.y.z"` 行 —— 那正是这次提交把它改成了什么。
 *
 * @param {string} rev 要扫描的起点（如 `HEAD`、`main`）
 */
function versionChanges(rev) {
  const raw = git(['log', '-p', '--format=@@@%H', rev, '--', 'package.json'])
  /** @type {Map<string, string>} */
  const out = new Map()
  for (const block of raw.split('@@@')) {
    if (!block.trim()) continue
    const nl = block.indexOf('\n')
    if (nl < 0) continue
    const sha = block.slice(0, nl).trim()
    if (!/^[0-9a-f]{40}$/.test(sha)) continue
    const m = block.match(/^\+\s*"version":\s*"([^"]+)"/m)
    if (m) out.set(sha, m[1])
  }
  return out
}

/**
 * 取 `ref` 上 `package.json` 的版本号。
 *
 * 用 `git show <ref>:package.json` 而不是读工作区：要的是**那条分支上**的版本，
 * 不是当前检出的文件（分支上可能已经 `--write` 过）。
 *
 * @param {string} ref
 * @returns {string | null}
 */
function versionAt(ref) {
  try {
    const raw = git(['show', `${ref}:package.json`])
    const m = raw.match(/"version":\s*"([^"]+)"/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/**
 * 找 `HEAD` 历史上**最近一次真正改过 version 字段**的提交。
 *
 * 它的作用不是「当基数」（基数是 main 上的版本），而是**排除自己**：
 * 本 PR 那次 `--write` 的提交会被排除在「待分类的提交」之外，
 * 否则它的 `chore:` 前缀会计入一次 patch，让推算咬着尾巴。
 *
 * @returns {{ sha: string, version: string } | null}
 */
function lastVersionBump() {
  const changes = versionChanges('HEAD')
  // `git log` 是新 → 旧，Map 保持插入顺序，所以第一个就是最近那次
  const first = changes.entries().next()
  if (first.done) return null
  const [sha, version] = first.value
  return { sha, version }
}

/**
 * 取某段区间内的提交（标题 + 正文），剔除不代表「本次新改动」的两类：
 *
 * 1. **merge commit** —— `Merge pull request #N` 是发布产物，不是改动。
 *    不排除的话，站在分支上看区间会把「合入上一版的那个 merge」也算进来
 *    （实测多算 1 个，输出里会凭空多一条 patch）。
 * 2. **改过 version 的提交** —— 版本号是推算的**输出**，不能当输入。
 *    不排除的话，`--write` 之后再跑一次就会又升一级（咬尾巴）。
 *
 * 本项目用的是 **merge commit**（不是 squash），所以第 1 条是**必需**的：
 * 每个 PR 在 `main` 上留 `Merge pull request #N`，分支上的原始提交另有其数。
 * 若哪天改成 squash，这条过滤无害（那时压根没有 merge 提交可滤）。
 */
function commitsSince(revRange, versionShas) {
  if (!revRange) return []
  const raw = git(['log', '--no-merges', '--format=%H%x00%s%x00%b%x01', revRange])
  return raw
    .split('\x01')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [sha, subject, ...rest] = chunk.split('\x00')
      return {
        sha: (sha || '').trim(),
        subject: subject || '',
        body: rest.join('\x00') || '',
      }
    })
    .filter((c) => c.sha && !versionShas.has(c.sha))
}

/**
 * 推算当前应有的版本号。
 *
 * 导出是为了让 `tests/version.test.js` 复用同一份逻辑 ——
 * 规则只能有一处实现，否则脚本和测试会各自漂移。
 *
 * ## 模型：只看 HEAD 自己的历史，不看 main
 *
 * 基数 = **HEAD 历史里最近一次改过 version 的提交所写入的值**（`V_last`），
 * 待分类提交 = 该提交之后的改动。两者都从 HEAD 的 `git log` 得出，不比较 main。
 *
 * 这样可以自洽地覆盖四种状态：
 *
 * | 状态 | 待分类提交 | 结果 |
 * |---|---|---|
 * | 在 main 上，刚发布完 | 0 | `V_last`（就是当前版本） |
 * | 分支上刚改完代码，还没设版本 | N | `applyBump(V_last, 最高位)` |
 * | 分支上已 `--write` 并提交 | 0 | `V_last`（幂等，不会二次递增） |
 * | 分支上**刻意降版**（如 1.77.1 → 0.1.0） | 0 | `0.1.0`（尊重人工决定） |
 *
 * 早先的写法以 `main` 上的版本为基数，硬编码了「版本只增不减」的假设；
 * 一旦需要重置版本号（本次 0.1.0 就是），它会算回 1.77.x 并与人工设定打架。
 * 改成只读 HEAD 之后，重置只是「又一个版本变更点」，无需特判。
 *
 * @param {{ type?: string }} [opts] `type` 用于「还没提交」时显式指定本 PR 的类型
 * @returns {{
 *   next: string,
 *   base: string,
 *   baseSha: string,
 *   commits: Array<{subject: string, bump: string}>,
 *   bump: string,
 *   onMain: boolean,
 *   reason: string,
 * }}
 */
export function computeNextVersion(opts = {}) {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const onMain = (() => {
    try {
      return git(['rev-parse', '--abbrev-ref', 'HEAD']) === 'main'
    } catch {
      return false
    }
  })()

  const bump0 = lastVersionBump()
  if (!bump0) throw new Error('没找到任何版本变化点（浅克隆？）')

  /**
   * 区间 = 「最近一次改版本之后」到 HEAD。
   * 那个改版本的提交本身被排除（见 commitsSince 的注释），
   * 所以设完版本再追加改动，只会按**新增的那些改动**算。
   */
  const allChanges = versionChanges('HEAD')
  const commits = commitsSince(`${bump0.sha}..HEAD`, allChanges)
  const classified = commits.map((c) => ({ ...c, bump: bumpOfCommit(c.subject, c.body) }))

  const base = bump0.version
  let bump = pickBump(classified.map((c) => c.bump))
  let reason = classified.length
    ? `按 ${classified.length} 个提交判定：${classified.map((c) => c.bump).join(' / ')}`
    : ''

  /**
   * `pkg.version !== base` 说明**工作区里的 version 已经被改过**
   * （典型是跑过一次 `--write` 还没提交）。这是幂等闸门：
   * 已经升过一次就不许再升，否则反复跑会一路抬版本号。
   */
  const versionAlreadyWritten = pkg.version !== base

  if (!classified.length) {
    /**
     * 没有待分类的提交时，若调用方用 `--type` 显式给了类型，就按它算。
     *
     * 这是「把版本号并进同一条提交」的关键：改完代码还没提交时 `main..HEAD`
     * 是空的，脚本推不出类型 —— 早先只提示「先提交再跑」，结果就是被迫多出
     * 一条只改 `package.json` 的 `chore: 版本号 vX.Y.Z` 独立提交，
     * 每个 PR 都被撑成两条提交。
     *
     * 注意**不要**受 `dirty` 影响：「改完代码还没提交」正是要用 `--type` 的场合。
     * `onMain` 时不算，main 上跑到这里就是「已发布」，`--type` 不该改动它。
     */
    if (opts.type && !onMain && !versionAlreadyWritten) {
      const typed = bumpOfCommit(`${opts.type}: placeholder`)
      return {
        next: applyBump(base, typed),
        base,
        baseSha: bump0.sha,
        commits: classified,
        bump: typed,
        onMain,
        reason: `按 --type ${opts.type} 判定（尚无提交，取显式类型）`,
      }
    }

    /**
     * 没有待分类的提交 → HEAD 上的版本就是权威值，原样返回。
     * 这正是幂等的来源：算完写回并提交后，再跑一次仍得到同一个数字。
     *
     * 提示语要区分「版本已定稿」和「还没提交」：后者推不出类型，需要提醒。
     * 用**工作区是否干净**判断，而不是比较版本号 —— 版本提交本身就是基线，
     * `pkg.version === base` 恒真，分不出这两种情况（踩过）。
     */
    const dirty = (() => {
      try {
        return git(['status', '--porcelain', '--untracked-files=no']).length > 0
      } catch {
        return false
      }
    })()

    if (onMain) {
      reason = '在 main 上：基线之后没有新提交，当前版本即最终版本'
    } else if (versionAlreadyWritten) {
      reason = `版本已定为 v${pkg.version}，无需再升`
    } else if (dirty) {
      reason = '有未提交的改动 —— 加 --type feat（或 fix/content）即可显式指定类型'
    } else {
      reason = `版本已定为 v${base}，无需再升`
    }
    return {
      /**
       * `versionAlreadyWritten` 时权威值是**工作区里的 pkg.version**，不是 `base`。
       * `base` 来自 git HEAD 上最近一次版本变更，跑过 `--write` 但还没提交时
       * 它仍是旧值 —— 直接返回 `base` 会让脚本提示「应为 v1.10.2」，
       * 与文件里已写好的 v1.11.0 打架，看起来像 `--write` 没生效（踩过）。
       */
      next: versionAlreadyWritten ? pkg.version : base,
      base,
      baseSha: bump0.sha,
      commits: classified,
      bump: 'none',
      onMain,
      reason,
    }
  }

  return {
    next: applyBump(base, bump),
    base,
    baseSha: bump0.sha,
    commits: classified,
    bump,
    onMain,
    reason,
  }
}

/** 只在直接运行时打印，被 import 时不产生副作用 */
function main() {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const write = process.argv.includes('--write')
  const typeArg = (() => {
    const i = process.argv.indexOf('--type')
    return i >= 0 ? process.argv[i + 1] : undefined
  })()

  const r = computeNextVersion({ type: typeArg })

  console.log(`当前 package.json   v${pkg.version}`)
  console.log(`基线（最近一次改版本）v${r.base}（${r.baseSha.slice(0, 7)}）`)
  console.log(`基线之后的提交      ${r.commits.length} 个`)
  if (r.commits.length) {
    r.commits.forEach((c) => console.log(`  [${c.bump.padEnd(5)}] ${c.subject.slice(0, 60)}`))
  }
  console.log(`判定                ${r.bump}${r.reason ? `（${r.reason}）` : ''}`)
  console.log(`按规则应为          v${r.next}`)

  if (r.next === pkg.version) {
    console.log('✓ 已经是最新，无需改动')
    return
  }

  console.log(`! 当前值 v${pkg.version} 与规则不符`)

  if (write) {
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
