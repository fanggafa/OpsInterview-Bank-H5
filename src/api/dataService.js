/**
 * 题库数据服务：运行时只加载「分片数据」，不再请求 7.3 MB 的 questions.json。
 *
 * 两套接口：
 *   - fetchIndex()           列表页索引（gzip 151 KB，是全量 2580 KB 的 5.7%）
 *   - fetchAnswerShard(slug) 按分类拉答案分片（57 个，最大 gzip 60 KB）
 *   - hydrateAnswers()       把答案合并进索引行，得到完整题目对象
 *   - fetchAllSharded()      索引 + 全部分片（等价于旧的「一次拉全量」）
 *
 * 分片由 `npm run split:data` 生成（见 scripts/split-data.mjs）。
 *
 * 注意：`public/data/questions.json` 仍留在仓库里，但它是**编辑期数据源**
 * （merge-batch / fig.mjs / 各 check 脚本都读它），构建时会被剔除，不部署。
 *
 * 已完成与未完成的扩展点：
 * 1. 云同步 / 登录：**未做**，且与产品定位（无后端、无登录）冲突，不作为待办。
 * 2. 每日一题：**已实现** —— 首页「每日一记」由 `src/utils/daily.js` 以日期为种子取样。
 * 3. 离线 / PWA：**已实现** —— vite-plugin-pwa 已接入，本文件的 fetch 由 Service Worker 拦截。
 */

const BASE = import.meta.env.BASE_URL
const INDEX_URL = `${BASE}data/questions-index.json`
const ANSWERS_DIR = `${BASE}data/answers`

/**
 * 单次请求的超时预算。
 *
 * 选 15 秒的依据：索引在 gzip 后 151 KB，4G 弱网（约 100 KB/s）约 1.5 秒，
 * 2G/极弱网（约 20 KB/s）约 7.6 秒 —— 留约一倍余量取 15 秒。
 * 超过这个时间基本可以判定「网络卡死」而不是「慢」，继续等没有意义，
 * 不如快速失败让用户看到重试入口。
 */
export const REQUEST_TIMEOUT_MS = 15000

/**
 * 带超时的 JSON 请求。
 *
 * 为什么要超时：浏览器原生 fetch **没有超时**（默认等到天荒地老）。
 * 弱网或中间设备挂住时会一直转圈，用户既看不到错误也用不上重试按钮。
 *
 * 用 AbortController 主动中断，并把中断包装成可重试的错误。
 *
 * @param {string} url
 * @param {string} label 用于错误文案（如「题库索引」）
 * @param {number} timeoutMs
 * @returns {Promise<any>} 解析后的 JSON
 */
async function fetchJSON(url, label, timeoutMs = REQUEST_TIMEOUT_MS) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = ctrl
    ? setTimeout(() => ctrl.abort(), timeoutMs)
    : null

  let res
  try {
    res = await fetch(url, {
      cache: 'no-cache',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    })
  } catch (err) {
    // 中断 → 超时；其他 → 网络异常。两者都可重试
    const aborted = err && (err.name === 'AbortError' || err.code === 20)
    if (aborted) {
      throw new DataError(
        `${label}请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请检查网络后重试`,
        err,
        { retryable: true, timeout: true },
      )
    }
    throw new DataError(`网络异常，无法加载${label}`, err, { retryable: true })
  } finally {
    if (timer) clearTimeout(timer)
  }

  if (!res.ok) {
    // 5xx / 429 通常是临时故障 → 可重试；4xx（除 408/429）重试无意义
    const retryable = res.status >= 500 || res.status === 408 || res.status === 429
    throw new DataError(`${label}加载失败（HTTP ${res.status}）`, undefined, { retryable })
  }

  try {
    return await res.json()
  } catch (err) {
    // 解析失败说明拿到的不是预期数据，重试通常无效
    throw new DataError(`${label}格式错误，无法解析`, err, { retryable: false })
  }
}

/** 索引缓存（分片方案的列表数据） */
let indexCache = null
/** 分片缓存：slug -> 答案行数组 */
const shardCache = new Map()
/** 分片清单缓存（分类 → slug 映射） */
let manifestCache = null
/** 全量（索引 + 全部答案）缓存 */
let allCache = null

/**
 * 在途请求（promise 记忆化）。
 *
 * ## 为什么光有缓存不够
 *
 * 缓存是**请求完成后**才写进去的（`indexCache = rows.map(...)` 在 await 之后），
 * 所以「同时」发起的两个调用都会看到 `indexCache === null`，各自打一次网络。
 * 而首页启动恰恰就是同时发起的：
 *
 * - `main.js` 预热 → `bank.loadIndex()`
 * - 路由 `afterEach` → `bank.load()`
 * - 页面 `onMounted` → 又是 `loadIndex()` + `hydrateCategory()`
 *
 * 实测（索引 + manifest + 28 个分片全部计数）：索引 **2 次**、manifest **2 次**、
 * 每个分片 **2 次** —— 也就是说移动端把 5.2 MB 的答案分片下载了两遍，
 * 正是用户说的「更新后部分页面又要加载很久」。
 *
 * 记忆化把「同一个 URL 的并发请求」折叠成一次：后来者直接复用前一个
 * promise。失败时立刻清掉占位，否则一次网络抖动会被永久记成失败。
 */
let indexInflight = null
let manifestInflight = null
let allInflight = null
/** 分片在途请求：slug -> promise */
const shardInflight = new Map()

/** 清空缓存（题目更新或重试时使用） */
export function clearCache() {
  indexCache = null
  allCache = null
  manifestCache = null
  shardCache.clear()
  // 在途请求也要一起作废：否则 force 重试会复用到那份注定失败的旧 promise
  indexInflight = null
  manifestInflight = null
  allInflight = null
  shardInflight.clear()
}

/**
 * 把列式索引还原成「一行一题」的对象数组。
 *
 * 索引为什么是列式：题干独占 gzip 的 78.5%，其余六个字段合计只有 18 KB，
 * 所以能省的只有那六个字段 —— 按字段拆成并列数组（字段名只写一次），
 * 再把值域极小的枚举列（t/c/d/f/m）换成字典下标。
 * 实测索引 gzip 159.6 → 140.8 KB，见 scripts/split-data.mjs 里 `INDEX_VERSION` 注释。
 *
 * 兼容：v1 是对象数组（`[{i,t,c,d,f,q,m}]`），v2 是列式（`{v,k,dict}`）。
 * 按「有没有 v 字段」判断而非只认 v2 —— 旧版本的 SW 缓存仍在客户端时，
 * 只认 v2 会让列表页整页空白，这是最糟的失败方式。
 *
 * ⚠️ 纯函数，导出给测试直接喂两种格式。
 *
 * @param {any} payload 索引文件解析后的内容
 * @returns {Array<object>} 一行一题
 */
export function decodeIndex(payload) {
  // v2：列式 + 枚举字典
  if (payload && !Array.isArray(payload) && Array.isArray(payload.v)) {
    const [ids, questions, types, cats, diffs, freqs, dims] = payload.v
    const dict = payload.dict || {}
    const n = Array.isArray(ids) ? ids.length : 0
    const out = new Array(n)
    for (let r = 0; r < n; r++) {
      out[r] = {
        id: ids[r],
        type: dict.t ? dict.t[types[r]] : types[r],
        category: dict.c ? dict.c[cats[r]] : cats[r],
        difficulty: dict.d ? dict.d[diffs[r]] : diffs[r],
        frequency: dict.f ? dict.f[freqs[r]] : freqs[r],
        question: questions[r],
        dimension: dict.m ? dict.m[dims[r]] : dims[r] || '',
      }
    }
    return out
  }
  // v1：对象数组（向后兼容）
  if (Array.isArray(payload)) {
    return payload.map((r) => ({
      id: r.i,
      type: r.t,
      category: r.c,
      difficulty: r.d,
      frequency: r.f,
      question: r.q,
      dimension: r.m || '',
    }))
  }
  return []
}

/**
 * 拉取列表页索引（分片方案用）。
 *
 * 返回字段是压缩过的短名，这里还原成与题库一致的字段名，
 * 让上层代码不用关心存储格式：
 *   i→id  t→type  c→category  d→difficulty  f→frequency  q→question  g→tags
 *
 * @returns {Promise<Array<{id:number, type:string, category:string,
 *   difficulty:string, frequency:string, question:string, tags:string[]}>>}
 */
export async function fetchIndex({ force = false } = {}) {
  if (indexCache && !force) return indexCache
  // 同一次启动里可能有多处同时要索引（main.js 预热 / 路由 afterEach / 页面 mounted）
  // → 复用同一个在途请求，不要再打一遍网络
  if (indexInflight && !force) return indexInflight

  indexInflight = (async () => {
    const payload = await fetchJSON(INDEX_URL, '题库索引')
    const rows = decodeIndex(payload)
    if (rows.length === 0) {
      throw new DataError('题库索引为空，请先运行 npm run split:data', undefined, {
        retryable: false,
      })
    }

    // decodeIndex 已经还原成与题库一致的字段名（id/type/category/
    // difficulty/frequency/question/dimension），这里只补 tags 占位。
    indexCache = rows.map((r) => ({
      ...r,
      // 索引不再包含 tags（体积考虑），标签改由答案分片提供；
      // 这里给空数组占位，hydrate 时再补。
      tags: [],
    }))
    return indexCache
  })()

  try {
    return await indexInflight
  } finally {
    // 成功与否都清掉占位：成功时 indexCache 已经填好，
    // 失败时清掉才能让下一次重试真正重发请求
    indexInflight = null
  }
}

/**
 * 按分类 slug 拉取答案分片。
 *
 * @param {string} slug 分类 slug（见 public/data/answers/manifest.json）
 * @returns {Promise<Array<{id:number, answer:string|string[], explanation?:string, options?:Array}>>}
 */
export async function fetchAnswerShard(slug) {
  if (shardCache.has(slug)) return shardCache.get(slug)
  // 同一个分片可能被并发要两次（全量加载 + 页面按分类补齐）→ 复用同一请求
  if (shardInflight.has(slug)) return shardInflight.get(slug)

  const p = (async () => {
    const rows = await fetchJSON(`${ANSWERS_DIR}/${slug}.json`, `「${slug}」答案分片`)
    if (!Array.isArray(rows)) {
      throw new DataError(`答案分片格式错误：${slug}`, undefined, { retryable: false })
    }

    const out = rows.map((r) => ({
      id: r.i,
      answer: r.a,
      ...(r.e ? { explanation: r.e } : {}),
      ...(r.o ? { options: r.o } : {}),
      ...(r.g ? { tags: r.g } : {}),
    }))
    shardCache.set(slug, out)
    return out
  })()

  shardInflight.set(slug, p)
  try {
    return await p
  } finally {
    shardInflight.delete(slug)
  }
}

/** 拉取分类 → slug 的映射表 */
export async function fetchAnswersManifest() {
  /**
   * 这里**必须**有记忆化。
   *
   * 早先它连缓存都没有：`hydrateAnswers` 每次都调，而启动时有
   * 全量加载和页面补齐两条路径并行 —— manifest 就被请求两遍。
   * 它只有几 KB，但多一次 RTT 就是多一次串行等待（后面拉分片要等它）。
   */
  if (manifestCache) return manifestCache
  if (manifestInflight) return manifestInflight

  manifestInflight = (async () => {
    const data = await fetchJSON(`${ANSWERS_DIR}/manifest.json`, '分片清单')
    manifestCache = data
    return data
  })()

  try {
    return await manifestInflight
  } finally {
    manifestInflight = null
  }
}

/**
 * 按分类加载答案，并把答案合并进索引行 —— 返回**完整的题目对象**。
 *
 * 这是切换分片方案的核心入口：调用方拿到的东西与原来 `fetchQuestions()`
 * 返回的数组元素结构完全一样（含 answer / explanation / options），
 * 所以视图层不用改。
 *
 * @param {Array} indexRows fetchIndex() 的结果
 * @param {string} category 分类名（空字符串 = 加载全部分类）
 * @returns {Promise<Array>} 合并了答案的完整题目数组
 */
export async function hydrateAnswers(indexRows, category = '') {
  if (!manifestCache) manifestCache = await fetchAnswersManifest()

  // 要加载哪些分类的 slug（manifest 里是 slugs 数组，大分类会被拆成多片）
  const targets = category
    ? [[category, manifestCache[category]]]
    : Object.entries(manifestCache)

  if (category && !manifestCache[category]) {
    throw new DataError(`未知分类：${category}`)
  }

  // 并行拉取所需分片（每个分类可能有多个份片）
  const shards = await Promise.all(
    targets
      .filter(([, meta]) => meta)
      .map(async ([cat, meta]) => {
        const slugs = Array.isArray(meta.slugs) ? meta.slugs : [meta.slug]
        const parts = await Promise.all(slugs.map((s) => fetchAnswerShard(s)))
        const merged = new Map()
        for (const rows of parts) for (const r of rows) merged.set(r.id, r)
        return [cat, merged]
      }),
  )

  const byCat = new Map(shards)
  return indexRows.map((row) => {
    const m = byCat.get(row.category)
    const ans = m && m.get(row.id)
    if (!ans) return row
    const full = { ...row, answer: ans.answer }
    if (ans.explanation) full.explanation = ans.explanation
    if (ans.options) full.options = ans.options
    // 标签来自分片（索引里已不存）
    if (ans.tags) full.tags = ans.tags
    return full
  })
}

/**
 * 一次性加载「索引 + 全部答案」，语义等价于旧的「一次拉全量」。
 *
 * 主要用于：刷题/复习这类需要跨分类抽题、且立刻要用答案的场景。
 */
export async function fetchAllSharded({ force = false } = {}) {
  if (allCache && !force) return allCache
  /**
   * `allInflight` 与 `indexInflight` 是两层不同的去重，缺一不可：
   *
   * 刷题页启动时会同时出现「路由器 afterEach 调 load()」和
   * 「页面 onMounted 调 loadIndex()+hydrateCategory()」两条路径。
   * 前者走 fetchAllSharded，后者走 fetchIndex/hydrateAnswers ——
   * 若只有 allInflight，索引和分片各自仍会被请求两遍（实测就是这个结果）。
   * 所以 indexInflight / manifestInflight / shardInflight 才是真正的兜底，
   * allInflight 只是让「重复调 load()」不再重复拼装整份数组。
   */
  if (allInflight && !force) return allInflight

  allInflight = (async () => {
    const idx = await fetchIndex({ force })
    allCache = await hydrateAnswers(idx)
    return allCache
  })()

  try {
    return await allInflight
  } finally {
    allInflight = null
  }
}

export class DataError extends Error {
  /**
   * @param {string} message 给用户看的文案
   * @param {unknown} cause 原始错误
   * @param {{retryable?: boolean, timeout?: boolean}} meta
   *   retryable：重试是否可能有用（网络/超时/5xx 为 true，解析失败/4xx 为 false）
   *   timeout：是否由超时中断导致（界面可据此提示「网络较慢」）
   */
  constructor(message, cause, meta = {}) {
    super(message)
    this.name = 'DataError'
    this.cause = cause
    this.retryable = meta.retryable !== false
    this.timeout = Boolean(meta.timeout)
  }
}
