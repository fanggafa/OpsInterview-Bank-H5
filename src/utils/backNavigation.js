/**
 * 返回导航策略：**能 back 就 back，不能才 replace**。
 *
 * ## 为什么不能一律 `router.back()`
 *
 * 详情页可以被**直接分享**（用户把 `/question/123?from=/bank` 发出去，
 * 或者从 PWA 桌面图标冷启动）。这时 `history.state.back` 是 null，
 * 调 `back()` 什么也不会发生 —— 页面卡在原地，看起来像「返回按钮坏了」。
 * 所以必须有 `replace(backTo)` 兜底。
 *
 * ## 为什么也不能一律 `replace(backTo)`
 *
 * `replace` 不会消耗历史里的那一层。用户「题库 → 详情」后点返回，
 * 历史变成 `[…, /bank, /bank]` —— 再按浏览器后退，**又停在同一个题库页上**。
 * 用户反馈的「赛博鬼打墙 / 退一步回到刚才那一页」正是这么来的。
 * `back()` 才是真正「退一步」：回到那条历史记录上，不多留副本。
 *
 * ## 为什么还要比对路径
 *
 * `from` 是页面自己拼的，可能与真实来路不一致
 * （例如从刷题页进详情但 `from=/bank`）。若 `state.back` 明确指向的
 * 是另一个页面，直接 `back()` 会把用户送到他没预期的地方 ——
 * 这时宁可 `replace` 到 `backTo`，牺牲一层历史也要去对页面。
 *
 * @param {string} backTo 页面声明的返回目标（空字符串表示没有）
 * @param {{ back?: string|null }|null} state 当前的 `history.state`
 * @returns {{ type: 'push', to: string } | { type: 'back' } | { type: 'push', to: string }}
 */
export function resolveBackAction(backTo, state) {
  const target = typeof backTo === 'string' ? backTo : ''
  const back = state && typeof state.back === 'string' ? state.back : ''

  // 没有声明目标：只能靠历史
  if (!target) return back ? { type: 'back' } : { type: 'replace', to: '/' }

  // 有声明目标，且历史里那条正是它（允许带 query 差异）→ 真·退一步
  if (back && sameRoute(back, target)) return { type: 'back' }

  // 其余情况一律 replace：去对页面，且不新增历史
  return { type: 'replace', to: target }
}

/** 两个路径是否指向同一页面（忽略 query / hash / 尾斜杠） */
function sameRoute(a, b) {
  return normalize(a) === normalize(b)
}

function normalize(url) {
  const path = String(url).split(/[?#]/)[0]
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}
