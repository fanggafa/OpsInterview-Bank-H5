/**
 * 「接下来要翻的几道题，该提前下载哪些分类分片」的纯逻辑。
 *
 * 抽出来单独放，是因为它值得被直接测试：随机模式下题库按分类完全打散，
 * 预热窗口选得好不好，直接决定用户滑动时看到多少次「正在加载选项…」。
 * 放在 5000 行的 PracticeView 里则只能靠复刻一份逻辑去测 —— 那种测试
 * 测的是副本，不是真正跑的代码。
 *
 * @typedef {{ id: number, category?: string, answer?: unknown, options?: unknown }} QueueItem
 */

/**
 * 从队列里挑出「值得现在就去下载」的分类。
 *
 * 规则：
 * - 只往后看 `window` 道题（更远的题用户未必会滑到，提前拉是浪费流量）
 * - 跳过当前分类（它已经被拉过了）
 * - 跳过已经带 `options` / `answer` 的题（无需再下载）
 * - 跳过缺分类的脏数据行，但**不因此中断**遍历
 * - 分类去重：同一个分类只拉一次
 *
 * @param {QueueItem[]} queue 题目队列
 * @param {number} cursor 当前题下标
 * @param {string} currentCat 当前题分类（已知已拉取）
 * @param {number} window 往后看多少道题
 * @returns {string[]} 需要预热的分类名
 */
export function pickPrewarmTargets(queue, cursor, currentCat, window = 8) {
  if (!Array.isArray(queue) || !queue.length) return []
  if (typeof cursor !== 'number' || cursor < 0) return []

  const from = cursor + 1
  const end = Math.min(from + window, queue.length)
  const seen = new Set(currentCat ? [currentCat] : [])
  const targets = []

  for (let i = from; i < end; i += 1) {
    const q = queue[i]
    if (!q || !q.category) continue
    if (q.options !== undefined || q.answer !== undefined) continue
    if (seen.has(q.category)) continue
    seen.add(q.category)
    targets.push(q.category)
  }

  return targets
}
