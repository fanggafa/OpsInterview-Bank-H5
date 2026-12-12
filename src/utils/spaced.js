/**
 * 间隔重复（SM-2 简化版）—— roadmap #10。
 *
 * ## 为什么需要
 *
 * 现有的错题本只是「一直留着，直到连对 3 次」，它回答不了两个问题：
 * ① **什么时候该复习这道题？** 现在只能靠用户自己想起来进错题本。
 * ② **已经掌握的题什么时候会忘？** 答对三次就永久移出，但三个月后大概率忘了，
 *    而系统对此一无所知。
 *
 * 间隔重复解决的就是「何时复习」：答对的题间隔越拉越长（1→3→7→16→35 天…），
 * 答错的题立刻回到 1 天。这样每天只需复习「该复习的那一小批」，
 * 而不是在「全刷一遍」和「彻底忘光」之间二选一。
 *
 * ## 算法选型：SM-2 简化版，不引入 ease factor
 *
 * 完整 SM-2 用 `ease`（1.3–2.5）动态调节间隔，并为每次作答打分 0–5。
 * 这里**故意不用**：
 *
 * - 本项目只有两种作答结果 —— 选择题对/错、简答题自评会/不会。
 *   没有 0–5 的粒度，硬套 ease 只能二值化，反而把一个简单规则包装成黑盒。
 * - ease 调整出的间隔（1.3 倍 vs 2.5 倍）在「几十道题的题量」下体感差异很小，
 *   但**理解成本很高** —— 用户看到「下次复习：程序算的某天」无法自证。
 *
 * 所以用**固定档位**：`INTERVALS = [1, 3, 7, 16, 35, 75]` 天。
 * 连续答对每多一次，进下一档；答错立刻回第 0 档（1 天）。
 * 档位用尽后停在最后一档（75 天），不再拉长 —— 备考场景下三个月不碰
 * 基本等于放弃这道题，无限拉长没有意义。
 *
 * ## 与错题本的关系（两条独立轨道）
 *
 * - **错题本**（`inWrong`）：只管「这题我错过、还没连对 3 次」，是**状态**
 * - **间隔重复**（`dueAt` / `level`）：管「什么时候该再看一眼」，是**日程**
 *
 * 两者共享 `streak` 计数但不互相决定：
 * 一道题可以「已从错题本毕业」但仍在间隔重复的日程里（答对 3 次后间隔 7 天），
 * 这正是想要的 —— 毕业只是「不再算错题」，不等于「永不再看」。
 */

/**
 * 间隔档位（天）。
 *
 * 1 → 3 → 7 → 16 → 35 → 75：前密后疏，符合遗忘曲线。
 * 备考周期通常 1–3 个月，所以前四档（1/3/7/16）是主力，
 * 35 与 75 只对「真的很熟」的题生效。
 */
export const INTERVALS = [1, 3, 7, 16, 35, 75]

/** 一天的毫秒数 */
export const DAY_MS = 24 * 60 * 60 * 1000

/** 档位上限（用尽后停在最后一档） */
export const MAX_LEVEL = INTERVALS.length - 1

/**
 * 根据作答结果算出新的间隔日程。
 *
 * @param {Object} prev 上一次的日程 `{ level, dueAt }`，没有则传 null
 * @param {boolean} correct 本次是否答对
 * @param {number} [now] 当前时间戳（测试注入）
 * @returns {{ level: number, dueAt: number, intervalDays: number }}
 */
export function nextSchedule(prev, correct, now = Date.now()) {
  let level
  if (correct) {
    // 答对：升一档；首次答对从 0 档（1 天）开始
    level = prev && Number.isFinite(prev.level) ? Math.min(prev.level + 1, MAX_LEVEL) : 0
  } else {
    // 答错：立刻回到第 0 档
    level = 0
  }

  const intervalDays = INTERVALS[level]
  return {
    level,
    dueAt: now + intervalDays * DAY_MS,
    intervalDays,
  }
}

/**
 * 一道题是否「今天该复习」。
 *
 * @param {Object|null} rec 学习记录
 * @param {number} [now]
 * @returns {boolean}
 */
export function isDue(rec, now = Date.now()) {
  if (!rec) return false
  if (!Number.isFinite(rec.dueAt)) return false
  return rec.dueAt <= now
}

/**
 * 把「距下次复习还有多久」转成人类可读文案。
 *
 * @param {number} dueAt
 * @param {number} [now]
 * @returns {string}
 */
export function describeDue(dueAt, now = Date.now()) {
  if (!Number.isFinite(dueAt)) return ''
  const diff = dueAt - now
  if (diff <= 0) return '今天该复习'
  const days = Math.ceil(diff / DAY_MS)
  if (days <= 1) return '明天复习'
  return `${days} 天后复习`
}

/**
 * 从学习记录里挑出「该复习」的题 id，按逾期程度降序（逾期越久越靠前）。
 *
 * **只挑选择题**：与复习赛的定位一致（自测打分要有客观对错）。
 * 简答题靠自评，混进限时自测会让分数失去可比性 —— 这条规则在
 * `studyStore.mark()` 里已经贯彻（简答题不进错题本），这里再对齐一次。
 *
 * @param {Record<string, {dueAt?:number, times?:number}>} records
 * @param {Set<number>|null} allowedIds 只允许这些 id（用于过滤已删除的题）
 * @param {number} [now]
 * @returns {number[]} 按逾期程度降序的 id 数组
 */
export function pickDueIds(records, allowedIds, now = Date.now()) {
  if (!records) return []
  const out = []
  Object.entries(records).forEach(([key, rec]) => {
    const id = Number(key)
    if (!Number.isFinite(id)) return
    if (allowedIds && !allowedIds.has(id)) return
    if (!isDue(rec, now)) return
    out.push({ id, dueAt: rec.dueAt })
  })
  // 逾期越久越靠前（dueAt 越小越紧急）
  out.sort((a, b) => a.dueAt - b.dueAt || a.id - b.id)
  return out.map((x) => x.id)
}
