/**
 * 薄弱项推荐：从「统计数字」走到「今天该练这几道」。
 *
 * ## 为什么已有的统计不够
 *
 * `studyStore.weakCategories` 已经能排出「哪几个分类最弱」，
 * 「学习分析」卡片也把它们列出来了。但清单和行动之间还差一步：
 * 用户看到「监控告警 62%」，下一步要自己做的动作是
 * 「打开题库 → 选分类 → 选模式 → 开始刷」，而这一步没有任何引导。
 *
 * 这个模块补的就是那一步：把分类级的结论，落成**具体的题号清单 + 一句话理由**。
 *
 * ## 关键取舍：不推荐「错误率最高」的分类
 *
 * 按错误率排序看起来最自然，但会推荐出非常糟糕的东西。两个反例：
 *
 * - 「虚拟化」刷了 200 题、错 5 题 → 错误率 2.5%，健康。不该推荐。
 * - 「Python」刷了 3 题、错 3 题 → 错误率 100%，排第一。但 3 题不能说明什么，
 *   而且这个分类一共 55 题，真正的问题是「还有 52 题没碰」，不是「错得多」。
 *
 * 所以错误率必须和**样本量**、**覆盖面**一起看。本模块用三个信号加权：
 *
 * 1. `errorRate`（错误率）—— 刷过的题里错的比例，衡量「练了但没练对」
 * 2. `staleRate`（未覆盖率）—— 分类里还有多少题没碰，衡量「根本没练到」
 * 3. `volume`（题量权重）—— 大分类更重要，40 题的分类错了影响面小
 *
 * 三者分别对应三种不同的补救动作，所以输出的建议里会带上 `reason`，
 * 说清楚「为什么推荐这个」—— 用户不认同理由时可以直接忽略，
 * 这比给一个不解释的分数诚实。
 */

import { ratio } from '@/utils/format'
/**
 * 题量从常量来，不在这里再写一个数。
 *
 * 与 `REVIEW_SIZES.weak` 同源：副标题说「抽 25 题」，实际就得真抽 25 题 ——
 * 早先两处各写一份（15 / 15），只是碰巧相等；改题量时漏掉一边就会出现
 * 「卡上说 15，进卷子 25」。`constants.js` 不 import 本模块，无循环依赖。
 */
import { DAILY_DRILL_LIMIT_TEXT, REVIEW_SIZES } from '@/utils/constants'

/**
 * 推荐的三个「理由类型」。
 *
 * 不用分数表达强弱，因为「62 分」这种数没有刻度可依 ——
 * 用户无法判断 62 是高还是低。归类到具体的补救动作才有指导意义。
 */
export const REASON = {
  /** 刷了一定样本、错误率偏高 → 动作：重做错题 */
  WEAK: 'weak',
  /** 几乎没碰过 → 动作：从头刷一遍 */
  UNTOUCHED: 'untouched',
  /** 刷了但没刷完，且有错 → 动作：补齐剩余 */
  INCOMPLETE: 'incomplete',
}

export const REASON_LABEL = {
  [REASON.WEAK]: '错得多',
  [REASON.UNTOUCHED]: '还没练',
  [REASON.INCOMPLETE]: '没刷完',
}

/**
 * 三个理由的**证据强度**排序（数字越小越优先）。
 *
 * 为什么需要这个，而不是只按分数排：
 *
 * - 「错得多」是**实证** —— 用户真的做了、真的错了，这是最强的证据
 * - 「没刷完」是**半实证** —— 练过一部分且已出现错误，缺口值得补
 * - 「还没练」是**推测** —— 一题没碰过，只能说「你还没开始」，
 *   但**不代表你弱**：可能你本来就擅长，只是没时间刷
 *
 * 只按分数排序会踩到一个真实的坑：0 覆盖的大分类靠
 * `(100-0) × volume` 轻松拿到 100 分，把「刷 25 题错 12 题」（52 分）
 * 挤到后面 —— 首页于是天天推荐那个最大的空分类。
 * 实测首个推荐是「安全与跳板机 · 93 题里只碰过 0 题」，就是这么来的。
 *
 * 用**两级排序**解决：先按证据强度分档，同档内再按分数。
 * 比给三个分支乘权重更诚实 —— 权重多少算「一个错误抵三个没练」？
 * 没人说得清。而「确证的问题先于未证的问题」是个能讲明白的规则。
 */
const REASON_RANK = {
  [REASON.WEAK]: 0,
  [REASON.INCOMPLETE]: 1,
  [REASON.UNTOUCHED]: 2,
}

/**
 * 运算参数。
 *
 * 这些数字**不是调出来的最优解**，是按题库规模手推的合理值，
 * 改动前请先看下面的推导，别凭感觉调。
 */
export const RECOMMEND_CONFIG = {
  /**
   * 一个分类至少刷过这么多题，错误率才有意义。
   *
   * 取 5 而不是 store 里薄弱榜的 3：那份榜单要「列出所有可疑分类」，
   * 门槛可以松；而这里要「让用户只做这几道」，推荐错了代价更大
   * （用户会去刷一堆其实不该刷的题），所以门槛更严。
   */
  MIN_SAMPLE: 5,

  /**
   * 错误率到这里才算「真的错得多」。
   *
   * 30% 是「选择题瞎蒙」的上限 —— 四选项乱选期望就是 25%，
   * 低于 30% 的错误率可能只是运气差，不足以支撑「你该重做」的结论。
   */
  WEAK_RATE: 30,

  /**
   * 未覆盖率到这里算「还没练」。
   *
   * 80% 的含义是「这个分类你基本没碰过」。设这么高是因为
   * 「刷了 60% 还剩 40%」属于正常进度，不该被当成薄弱项催。
   */
  UNTOUCHED_COVERAGE: 20,

  /**
   * 题量权重从多少题开始吃满分。
   *
   * 直接用题量做乘法会让「K8s 203 题」永久霸榜；
   * 用 `min(1, total / FULL_WEIGHT)` 把权重压在 0–1，
   * 到 60 题就视为「够大了」，再大也不额外加权。
   */
  FULL_WEIGHT: 60,

  /** 一次最多推荐几个分类 —— 超过 3 个用户会直接无视 */
  MAX_ITEMS: 3,

  /**
   * 每个分类推荐几道题。
   *
   * 直接引用 `REVIEW_SIZES.weak`，不再自己写一个数 —— 曾经这里写 15、
   * `REVIEW_SIZES.weak` 也写 15，只是碰巧相等；改一处漏一处就会
   * 「卡上说 15，进卷子 25」。现在只有一个来源。
   */
  QUESTIONS_PER_ITEM: REVIEW_SIZES.weak,

  /**
   * 整体至少刷过这么多题，「还没练」这一档才开始出现。
   *
   * 这条门槛是实测出来的：不加它，**全新用户**打开首页看到的第一张卡
   * 就是「薄弱项推荐 安全与跳板机 · 93 题里只碰过 0 题」——
   * 题库里每个分类都是 0 覆盖，算分时题量最大的分类必然胜出。
   *
   * 但「一题没刷」不叫薄弱，叫还没开始。真正的薄弱需要「练过 + 练得不好」
   * 这两个条件同时成立；一个都没练过的人，任何「你该补这块」的断言都是编的。
   * 所以先让用户自己刷一阵，有了确定会做的和确定不会的，推荐才有依据。
   *
   * 取题量与 `REVIEW_SIZES.dailyDrill` 一致：做完一次每日一刷就算「有基础了」。
   * 必须跟着题量走 —— 题量从 30 降到 25 后若还写死 30，
   * 「刷完一整轮每日一刷」刚好差 5 题，门槛就永远达不到。
   */
  MIN_OVERALL_REVIEWED: REVIEW_SIZES.dailyDrill,
}

/**
 * 给单个分类打分。
 *
 * 分数只用于**排序**，不展示给用户（展示的是 reason 和具体数字）。
 * 这样就不必解释「68.4 分」是什么意思，也不会诱导用户去优化分数。
 *
 * ## 分数的量纲
 *
 * 三个分支各自算出的原始分（未覆盖率 / 错误率 / 缺口率）都是 0–100 的百分数，
 * 乘一个 0–1 的题量权重。分数本身**不跨分支比较** ——
 * 跨分支的优先级由 `REASON_RANK` 决定（见 `recommendWeakItems` 的排序）。
 *
 * 这一点是实测踩出来的：最初只按分数排序，结果首页天天推
 * 「安全与跳板机 · 93 题里只碰过 0 题」。因为 0 覆盖的大分类能拿
 * `(100-0) × volume ≈ 100` 分，而真正在错的分类 50% 错误率只有 50 分 ——
 * 空分类永远赢，「真的在错的地方」永远排不上。
 *
 * @param {{category:string,total:number,reviewed:number,wrong:number}} s
 * @returns {{score:number, reason:string}|null} 无记录或不该推荐时返回 null
 */
function scoreCategory(s, config) {
  const { MIN_SAMPLE, WEAK_RATE, UNTOUCHED_COVERAGE, FULL_WEIGHT } = config

  if (!s || !s.total) return null

  const uncovered = s.total - s.reviewed
  const coverage = (s.reviewed / s.total) * 100
  const errorRate = s.reviewed ? ratio(s.wrong, s.reviewed) : null

  /**
   * 题量权重：0–1。
   * 分母 FULL_WEIGHT 是「够大」的阈值，见 RECOMMEND_CONFIG 的说明。
   */
  const volume = Math.min(1, s.total / FULL_WEIGHT)

  /**
   * ① 还没练：覆盖率低于阈值。
   *
   * 这一档**不需要看错误率** —— 没刷过的题谈不上错误率。
   * 但要求「真的有很多题没碰」（uncovered 至少 MIN_SAMPLE 道），
   * 否则一个只有 6 题的分类刷了 5 题也算「覆盖率 17%」，
   * 只剩 1 题没做，不值当专门推荐。
   */
  if (coverage < UNTOUCHED_COVERAGE && uncovered >= MIN_SAMPLE) {
    return {
      // 未覆盖率越高、分类越大，越该推
      score: (100 - coverage) * volume,
      reason: REASON.UNTOUCHED,
    }
  }

  /**
   * ② 错得多：样本够、错误率过线。
   *
   * 分数 = 错误率 × 题量权重。错误率是主项，
   * 但同样 50% 的错误率，在 100 题的分类里比在 10 题的分类里更值得处理。
   */
  if (s.reviewed >= MIN_SAMPLE && errorRate != null && errorRate >= WEAK_RATE) {
    return {
      score: errorRate * volume,
      reason: REASON.WEAK,
    }
  }

  /**
   * ③ 没刷完：覆盖率过半但仍有明显缺口，且已经错过题。
   *
   * 单独一档是因为动作不同 —— 不是「重做错题」，而是「把剩下的补齐」。
   * 没错过题的分类不给这一档：说明刷过的部分都对了，
   * 剩下的只是没时间刷，催他反而是噪音。
   */
  if (coverage >= UNTOUCHED_COVERAGE && uncovered >= MIN_SAMPLE && s.wrong > 0) {
    return {
      // 缺口占全分类的比例 × 题量权重
      score: (uncovered / s.total) * 100 * volume,
      reason: REASON.INCOMPLETE,
    }
  }

  return null
}

/**
 * 生成推荐清单。
 *
 * @param {Array} questions 题库全量
 * @param {Object} records 学习记录 `{ [id]: { times, inWrong, status, ... } }`
 * @param {Object} [options]
 * @param {Object} [options.config] 覆盖默认参数（测试用）
 * @returns {Array} 推荐项数组，按分数降序；无可推荐时为空数组
 */
export function recommendWeakItems(questions, records, options = {}) {
  const config = { ...RECOMMEND_CONFIG, ...(options.config || {}) }
  const list = Array.isArray(questions) ? questions : []
  const rec = records && typeof records === 'object' ? records : {}

  if (!list.length) return []

  /**
   * 只统计选择题。
   *
   * 与 `weakCategories` 保持一致：简答题靠自评「会/不会」，没有客观对错，
   * 混进来会让错误率失去意义（自评「不会」不等于「做错了」）。
   */
  const stats = new Map()
  list.forEach((q) => {
    if (!q || q.type === 'short') return
    if (!stats.has(q.category)) {
      stats.set(q.category, { category: q.category, total: 0, reviewed: 0, wrong: 0 })
    }
    const s = stats.get(q.category)
    s.total += 1
    const r = rec[q.id]
    // 已刷：有记录且实际刷过，或已进错题本（与 weakCategories 同一判定）
    if (r && (r.times > 0 || r.inWrong)) s.reviewed += 1
    if (r && r.inWrong) s.wrong += 1
  })

  const scored = []
  stats.forEach((s) => {
    const hit = scoreCategory(s, config)
    if (!hit) return
    scored.push({
      ...s,
      reason: hit.reason,
      score: hit.score,
      coverage: Math.round((s.reviewed / s.total) * 100),
      errorRate: s.reviewed ? ratio(s.wrong, s.reviewed) : null,
      uncovered: s.total - s.reviewed,
    })
  })

  /**
   * 整体样本门槛：刷得太少时**一条都不推荐**。
   *
   * 放在排序前判，而不是在 scoreCategory 里判 —— 这是「全局条件」而非
   * 「单个分类的条件」：哪怕某个分类自己刷了 50 题，只要整体才刷了 55 题，
   * 那个分类的「弱」也只是因为其它分类还没开始，推荐它没意义。
   * 详见 RECOMMEND_CONFIG.MIN_OVERALL_REVIEWED 的说明。
   */
  const totalReviewed = Array.from(stats.values()).reduce((n, s) => n + s.reviewed, 0)
  if (totalReviewed < config.MIN_OVERALL_REVIEWED) return []

  /**
   * 排序：**先按证据强度分档，同档内再按分数降序**，最后用分类名兜底。
   *
   * 为什么是两级而不是单一分数：见 REASON_RANK 的说明 ——
   * 「确证的问题」（真的在错）应当先于「未证的问题」（只是没练），
   * 而这两类的原始分不可通约，硬凑成一个数只能靠拍权重。
   *
   * 同分时给一个确定的字典序兜底 —— 否则数据不变时顺序也可能抖动，
   * 用户对照「上次推的那几道做完了没」会以为清单变了。
   */
  scored.sort(
    (a, b) =>
      REASON_RANK[a.reason] - REASON_RANK[b.reason] ||
      b.score - a.score ||
      a.category.localeCompare(b.category, 'zh-Hans-CN'),
  )

  return scored.slice(0, config.MAX_ITEMS).map((s) => ({
    category: s.category,
    reason: s.reason,
    reasonLabel: REASON_LABEL[s.reason],
    total: s.total,
    reviewed: s.reviewed,
    wrong: s.wrong,
    uncovered: s.uncovered,
    coverage: s.coverage,
    errorRate: s.errorRate,
  }))
}

/**
 * 「还差多少题才够推荐」—— 给首页置灰卡片用。
 *
 * 单独一个函数而不是让 `recommendWeakItems` 返回 `{items, gate}`：
 * 那个函数的契约是「给我一个推荐清单」，改成对象会让所有调用点
 * （store、测试、将来的其它入口）都得拆一次包，为了一个纯展示的数字不值得。
 *
 * 门槛的判定必须和 `recommendWeakItems` **完全一致**（同样只数选择题、
 * 同样把「有记录且刷过 或 进了错题本」算作已刷），否则会出现
 * 「卡片说还差 3 题，实际点了能推荐」或者反过来 —— 两边各写一份统计迟早会漂。
 * 所以这里把已刷数算出来，门槛值也从同一份 config 取。
 *
 * @param {Array} questions 题库
 * @param {Object} records 学习记录
 * @param {Object} [options] 同 recommendWeakItems
 * @returns {{reviewed:number, required:number, remaining:number, unlocked:boolean}}
 */
export function weakRecommendGate(questions, records, options = {}) {
  const config = { ...RECOMMEND_CONFIG, ...(options.config || {}) }
  const list = Array.isArray(questions) ? questions : []
  const rec = records && typeof records === 'object' ? records : {}
  const required = config.MIN_OVERALL_REVIEWED

  let reviewed = 0
  for (const q of list) {
    if (!q || q.type === 'short') continue
    const r = rec[q.id]
    if (r && (r.times > 0 || r.inWrong)) reviewed += 1
  }

  return {
    reviewed,
    required,
    remaining: Math.max(0, required - reviewed),
    unlocked: reviewed >= required,
  }
}

/**
 * 从某个分类里挑出「现在最该做」的若干道题。
 *
 * 优先级：
 * 1. 在错题本里的题（已经错过，最该重做）
 * 2. 刷过但最近没刷的题（有遗忘风险）
 * 3. 没刷过的题（补齐覆盖）
 *
 * 都不用随机 —— 推荐清单要能「说了就算」，每次打开都是同一批，
 * 用户才能对照「上次推的这几道我做完了没」。这一点和「每日一刷」正好相反：
 * 那个是「今天测一次」，每次不同才有意义。
 *
 * @param {Array} questions 题库全量
 * @param {string} category 分类名
 * @param {Object} records 学习记录
 * @param {Object} [options]
 * @param {number} [options.size] 取几道，默认 QUESTIONS_PER_ITEM
 * @returns {Array} 题目数组
 */
export function pickWeakQuestions(questions, category, records, options = {}) {
  const config = { ...RECOMMEND_CONFIG, ...(options.config || {}) }
  const size = Number(options.size) || config.QUESTIONS_PER_ITEM
  const list = Array.isArray(questions) ? questions : []
  const rec = records && typeof records === 'object' ? records : {}

  const inCategory = list.filter((q) => q && q.category === category && q.type !== 'short')
  if (!inCategory.length) return []

  /**
   * 分组而不是整体排序。
   *
   * 整体排序需要一个能横向比较「错题」和「没刷过」的数值，而这两者
   * 的紧迫性没法用同一个数衡量（错题是「已证明不会」，没刷过是「未知」）。
   * 分组后按组优先，语义清楚，也便于解释。
   */
  const buckets = [
    [], // 错题本里
    [], // 刷过但没进错题本
    [], // 完全没刷过
  ]

  inCategory.forEach((q) => {
    const r = rec[q.id]
    if (r && r.inWrong) buckets[0].push(q)
    else if (r && r.times > 0) buckets[1].push(q)
    else buckets[2].push(q)
  })

  /**
   * 每组内部按 id 升序：保证结果稳定、可复现。
   * 不按「最近刷题时间」排 —— 那会让清单随每次作答而变动，
   * 用户还没做完就先看到题目被换掉了。
   */
  buckets.forEach((b) => b.sort((a, b2) => Number(a.id) - Number(b2.id)))

  return buckets.flat().slice(0, size)
}

/**
 * 把推荐项变成卡片副标题，直接给界面用。
 *
 * 放在这里而不是组件里，是因为文案必须和判定逻辑挨着 ——
 * 「为什么推荐」和「推荐了什么」分开维护时，两边很容易脱节。
 *
 * ## 语体：说「这个功能做什么」，不说「你缺什么」
 *
 * 同区块的卡片逐段都是**功能自身的规格**，没有一句是在评价用户：
 *
 * - `随机抽取 25 选择题 · 限时 30 分钟 · 给评测建议`
 * - `错题本抽 25 选择题 · 限时 30 分钟 · 连对 3 次移出`
 * - `从薄弱项抽 25 题 · 限时 30 分钟 · 连对 3 次移出`
 *
 * 推荐卡前两版都写反了：`共 85 题 · 一道没刷`、`练过 30 题 · 错了 15 题`——
 * 主语是「你」，内容是「你没做到什么」。单看还行，放在上面几张卡中间
 * 立刻显出不是一类东西：别人在介绍功能，只有它在念用户的进度。
 *
 * ## 三段（2026-12 改版后）
 *
 * 1. `从薄弱项抽 25 题` —— 题源写功能名，不写具体分类名。
 *    早先这里写的是 `从 监控告警 抽 30 题`（用户当初要求「把分类写出来」），
 *    2026-12 用户又要求改回笼统的说法 —— 分类名在**卡片标题**里已经带色显示了，
 *    副标题再写一遍是同一件事说两遍，而且长分类名会把整行挤到换行。
 * 2. `限时 30 分钟` —— 它已是限时自测，与每日一刷 / 每日复习同一类。
 *    早先这里写的是 `不限时`（当时它是练习、不打分），改版后不再成立。
 * 3. `连对 3 次移出` —— 只对**本来就在错题本里**的题有意义，但那正是
 *    「薄弱项」的主要来源（错题优先挑出来的），所以如实写出来。
 *
 * @param {Object} item recommendWeakItems 的一项
 * @param {number} [size] 一次抽多少题，由调用方从 REVIEW_SIZES 传入
 * @returns {string} 完整副标题
 */
export function describeWeakItem(item, size = REVIEW_SIZES.weak) {
  if (!item) return ''
  const { total } = item
  // 缺题量时直接给空串：宁可这张卡没有副标题，也不能显示「从薄弱项抽 NaN 题」
  if (!Number.isFinite(total) || total <= 0) return ''
  const want = Number.isFinite(size) && size > 0 ? size : REVIEW_SIZES.weak

  /*
    题量比一次抽的还少时退化成「共 N 题」，避免出现「从 8 题里抽 25 道」。
    这种情况现在只剩「分类选择题不足 25 道」，题库实测不会发生
    （最少的平台工程也有 30 道，25 道任何分类都凑得齐），但题库是内容不是代码，随时可能变。
  */
  const take = Math.min(want, total)
  const source = take >= total ? `从薄弱项抽全部 ${total} 题` : `从薄弱项抽 ${take} 题`

  return `${source} · 限时 ${DAILY_DRILL_LIMIT_TEXT} · 连对 3 次移出`
}
