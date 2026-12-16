/** 格式化工具：摘要截断、日期、百分比 */

/**
 * 截断文本为摘要，超出加省略号。
 * 按字符（码点）计算，避免 emoji 被截断成半个。
 * @param {string} text
 * @param {number} [max=50]
 */
export function truncate(text, max = 50) {
  if (!text) return ''
  const chars = Array.from(String(text))
  if (chars.length <= max) return chars.join('')
  return chars.slice(0, max).join('') + '…'
}

/**
 * 百分比格式化：null/NaN 一律返回「—」，不返回 0%。
 * 保留整数。
 */
export function formatPercent(value) {
  if (value === null || value === undefined) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return Math.round(n) + '%'
}

/** 保留整数百分比（0-100 的数值），分母为 0 返回 null */
export function ratio(numerator, denominator) {
  if (!denominator) return null
  return Math.round((numerator / denominator) * 100)
}

/**
 * 未取整的百分比（0-100 的浮点），分母为 0 返回 null。
 *
 * 用于**分母是几千道题**的覆盖率指标：全库 1096 道简答题，
 * 掌握了 3 道是 0.27%，若先 `Math.round` 成整数百分比就变成 0%，
 * 看起来像「一道都没掌握」。格式化时用 `formatPercentPrecise` 保留一位小数。
 */
export function ratioPrecise(numerator, denominator) {
  if (!denominator) return null
  return (numerator / denominator) * 100
}

/**
 * 精细百分比：位数随数值大小自动调整，始终显示成**一个数字**。
 *
 * 分母是几千道题时（简答掌握 3 / 1096 = 0.27%），整数百分比会把
 * 有进度的情况取整成 `0%`，读起来像「一道都没掌握」，所以小比例要多给位：
 *
 * | 数值 | 显示 | 理由 |
 * |---|---|---|
 * | ≥ 10%  | `33%`    | 这个量级一位小数没有信息量 |
 * | 1–10%  | `3.2%`   | 一位小数足够区分 |
 * | < 1%   | `0.27%`  | 两位小数才能反映「背了几十道」的进展 |
 *
 * 早先小于 0.1% 显示成 `<0.1%`，看着像报错占位、不像一个数据值，已改掉。
 * 真正的 0 仍然显示 `0%`（那才是「一道没掌握」）。
 */
export function formatPercentPrecise(value) {
  if (value === null || value === undefined) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  if (n >= 10) return Math.round(n) + '%'
  if (n >= 1) return (Math.round(n * 10) / 10) + '%'
  return (Math.round(n * 100) / 100) + '%'
}

/** 本地时区今天 0:00 的时间戳 */
export function startOfToday(now = Date.now()) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 判断时间戳是否落在今天（本地时区） */
export function isToday(ts, now = Date.now()) {
  if (!ts) return false
  return ts >= startOfToday(now) && ts <= now + 24 * 60 * 60 * 1000
}

/**
 * 时间戳 → `YYYY-MM-DD`（**本地时区**）。
 *
 * 热力图按天分格，日期键必须与用户所处的时区一致 ——
 * 用 `toISOString()` 会切到 UTC，东八区凌晨 0–8 点刷的题会被算到前一天。
 */
export function toDateKey(ts = Date.now()) {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** 相对时间：刚刚 / n 分钟前 / n 小时前 / n 天前 / 日期 */
export function relativeTime(ts, now = Date.now()) {
  if (!ts) return ''
  const diff = now - ts
  if (diff < 0) return '刚刚'
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour} 小时前`
  const day = Math.floor(hour / 24)
  if (day < 7) return `${day} 天前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

/** 洗牌（Fisher-Yates），不修改入参 */
export function shuffle(list) {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/**
 * 把搜索框里的原始输入拆成若干关键词。
 *
 * 按**空白**（空格 / 全角空格 / Tab / 换行）拆分，丢掉空片段。
 * 全角空格 U+3000 必须单独处理：中文输入法在候选词之间打的就是它，
 * `\s` 在 JS 里虽然包含 U+3000，但显式列出来省得以后有人改成 `[ ]`。
 *
 * @param {string} keyword
 * @returns {string[]} 已转小写的片段，可能为空数组
 */
export function splitKeywords(keyword) {
  return String(keyword ?? '')
    .toLowerCase()
    .split(/[\s\u3000]+/)
    .filter(Boolean)
}

/**
 * 关键词匹配：**多词取交集（AND）**，忽略大小写。
 *
 * 匹配范围：题干 + 答案 + 选项 + 解析 + 标签。
 *
 * ## 为什么要分词
 *
 * 早先整个输入当**一个子串**去 `includes`，于是「nginx 负载」这种
 * 「空格分两段」的搜索**必然 0 结果** —— 没有一个题目正文里会出现
 * 连续四个字「nginx 负载」。实测（3692 题）：
 *
 * | 输入 | 旧实现（整串） | 分词 AND |
 * |---|---:|---:|
 * | `nginx 负载` | **0** | 51 |
 * | `主从 延迟` | **0** | 54 |
 * | `缓存 雪崩` | **0** | 18 |
 * | `磁盘 满` | **0** | 253 |
 *
 * 分词后每段仍走子串匹配（不切中文词、不做同义词），
 * 所以是「缩小结果」而不是「猜用户意思」：多打一个词必然不会变多。
 *
 * ## 为什么是 AND 不是 OR
 *
 * OR 看着「更宽容」，实际更难用：输入 `redis 持久化` 会连只提到 Redis
 * 而完全没讲持久化的题一起返回，等于把 273 道 Redis 相关题全倒出来，
 * 用户加词的意图（收窄）被抹掉。AND 的坏处是可能 0 结果，
 * 但那由空态文案明说「这些词必须同时出现」来兜，比结果失准好收拾。
 *
 * 检索场景下「加词 = 收窄」是用户的默认预期，别为了显得智能去违背它。
 *
 * @param {object} question
 * @param {string} keyword
 */
export function matchKeyword(question, keyword) {
  const words = splitKeywords(keyword)
  if (!words.length) return true

  const answerText = Array.isArray(question.answer)
    ? question.answer.join(' ')
    : question.answer || ''

  const optionText = Array.isArray(question.options)
    ? question.options
        .map((o) => `${o.key ?? ''} ${o.text ?? ''}`)
        .join('\n')
    : ''

  const haystack = [
    question.question,
    answerText,
    optionText,
    question.explanation || '',
    ...(question.tags || []),
  ]
    .join('\n')
    .toLowerCase()

  // AND：每个词都要命中
  return words.every((w) => haystack.includes(w))
}
