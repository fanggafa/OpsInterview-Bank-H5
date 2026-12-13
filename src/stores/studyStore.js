import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useBankStore } from '@/stores/bankStore'
import { STATUS, STORAGE_KEYS, WRONG_CLEAR_STREAK, CATEGORIES } from '@/utils/constants'
import { readJSON, writeJSON, writeJSONThrottled } from '@/utils/storage'
import { isToday, ratio, ratioPrecise, toDateKey } from '@/utils/format'
import { recommendWeakItems, pickWeakQuestions, weakRecommendGate } from '@/utils/recommend'

/**
 * 学习记录 / 收藏 / 刷题进度。
 * 统计口径见 PRD §五.4，全部在此实现，页面只读 getters。
 */

import { isShort } from '@/utils/question'

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * 单条记录校验 + 归一化。
 *
 * 记录结构：{ status, times, lastReviewed, streak, inWrong, right, wrong }
 * - streak：自上次答错以来「连续答对」的次数，答错即归零
 * - inWrong：是否在错题本里（答错进入，连续对满 3 次移出）
 * - right / wrong：**累计**答对、答错次数（2026-12 新增）
 *
 * 为什么要累计对错，而不是只看 status：
 * 正确率原先用 `status` 算，而 status 只记**最后一次**作答结果 ——
 * 同一道题错 4 次、最后一次蒙对，它就算「已掌握」，正确率虚高。
 * 累计值让反复刷的题按真实作答次数加权。
 *
 * 老数据没有这些字段（旧版本只有 status/times/lastReviewed），
 * 按 times 与 status 反推补齐，并把差值吞掉（见下方注释）。
 */
function normalizeRecord(r) {
  if (!isPlainObject(r)) return null
  if (r.status !== STATUS.KNOW && r.status !== STATUS.UNKNOWN) return null

  const times = Number.isFinite(r.times) ? Math.max(0, r.times) : 1
  const lastReviewed = Number.isFinite(r.lastReviewed) ? r.lastReviewed : 0
  const streak = Number.isFinite(r.streak) ? Math.max(0, r.streak) : 0

  /**
   * inWrong 缺省时回退推断：
   * 只有「最近一次答错」的老记录才进错题本（与旧行为一致），
   * 已经连续答对足够多次的老记录不会凭空复活成错题。
   */
  const inWrong =
    typeof r.inWrong === 'boolean'
      ? r.inWrong
      : r.status === STATUS.UNKNOWN

  /**
   * 累计对错缺省时按老数据反推：
   * 老记录只存了「最后一次结果 + 总次数」，精确的历史对错分布已不可知。
   * 取**保守**假设 —— 除了最后一次，其余 `times - 1` 次都当作答错。
   *
   * 为什么不把它们都当答对：那会让老用户正确率凭空变好看；
   * 为什么不按 50% 折中：编造一个没发生过的数字更难解释。
   * 往低估是可控的（继续刷会自然修正），往高估会让人误以为已经掌握。
   */
  const impliedWrong = Math.max(0, times - 1)
  const right = Number.isFinite(r.right)
    ? Math.max(0, r.right)
    : r.status === STATUS.KNOW
      ? 1
      : 0
  const wrong = Number.isFinite(r.wrong)
    ? Math.max(0, r.wrong)
    : r.status === STATUS.UNKNOWN
      ? times
      : impliedWrong

  /**
   * 旧版本存在 localStorage 里的 `level` / `dueAt`（间隔重复的档位与下次复习时间）
   * **有意丢弃**：该功能已下线，这两个字段不再有任何读的地方。
   * 不清理 localStorage 本身就是安全的 —— 这里只挑已知字段重建对象，
   * 残留字段会在下次写入时自然消失，不需要一次迁移去改用户数据。
   */
  return { status: r.status, times, lastReviewed, streak, inWrong, right, wrong }
}

const isValidFavorites = (v) => Array.isArray(v) && v.every((id) => typeof id === 'number')

/** 读取时整批归一化，兼容旧结构（旧数据没有 streak / inWrong） */
function readRecords() {
  const raw = readJSON(STORAGE_KEYS.RECORDS, {})
  if (!isPlainObject(raw)) return {}
  const out = {}
  Object.entries(raw).forEach(([key, value]) => {
    const rec = normalizeRecord(value)
    if (rec) out[key] = rec
  })
  return out
}

const isValidProgress = (v) =>
  isPlainObject(v) &&
  typeof v.index === 'number' &&
  (v.studyMode === undefined || typeof v.studyMode === 'string')

export const useStudyStore = defineStore('study', () => {
  const bank = useBankStore()

  /** @type {Ref<Record<number, {status:string, times:number, lastReviewed:number, streak:number, inWrong:boolean}>>} */
  const records = ref(readRecords())
  /** @type {Ref<number[]>} */
  const favorites = ref(readJSON(STORAGE_KEYS.FAVORITES, [], isValidFavorites))
  /** @type {Ref<{mode:string, category:string|null, index:number, updatedAt:number}|null>} */
  const progress = ref(readJSON(STORAGE_KEYS.PROGRESS, null, (v) => v === null || isValidProgress(v)))

  /**
   * 按天累计的作答次数：`{ "2026-12-13": 27 }`。
   *
   * `records` 里每题只有一个 `lastReviewed`，一道题刷 10 次也只留最后一次 ——
   * 够算「今天刷了几题」，但画不出「这一年每天刷了多少」。热力图要逐日历史，
   * 所以单独维护一份只增不减的日计数。
   *
   * 只保留最近 400 天：热力图最多显示一年，更早的没必要占存储。
   */
  const dailyStats = ref(
    readJSON(STORAGE_KEYS.DAILY_STATS, {}, (v) => {
      if (!isPlainObject(v)) return false
      return Object.entries(v).every(([k, n]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(n))
    })
  )

  // ---------- 基础读取 ----------

  function recordOf(id) {
    return records.value[id] || null
  }

  function statusOf(id) {
    const r = records.value[id]
    return r ? r.status : null
  }

  function isFavorite(id) {
    return favorites.value.includes(Number(id))
  }

  /**
   * 有效记录：仅保留题库中存在的 id。
   * 未知 id 保留在 localStorage（便于题库回滚），但不参与统计与展示。
   */
  const effectiveIds = computed(() => {
    const ids = Object.keys(records.value).map(Number)
    if (!bank.total) return new Set()
    return new Set(ids.filter((id) => bank.questionMap.has(id)))
  })

  const reviewedIds = computed(() =>
    Array.from(effectiveIds.value).filter((id) => (records.value[id]?.times || 0) > 0)
  )

  // ---------- 统计（PRD §五.4） ----------

  /** 已刷题数 */
  const reviewedCount = computed(() => reviewedIds.value.length)

  /** 总进度 = 已刷 / 总题；总题为 0 返回 null */
  const progressRate = computed(() => ratio(reviewedCount.value, bank.total))

  const knowCount = computed(
    () => Array.from(effectiveIds.value).filter((id) => records.value[id].status === STATUS.KNOW).length
  )

  const unknownCount = computed(
    () =>
      Array.from(effectiveIds.value).filter((id) => records.value[id].status === STATUS.UNKNOWN)
        .length
  )

  // ---------- 简答题 / 选择题分开统计（v1.3，PRD §五.4） ----------

  /** 简答题的有效记录 id（掌握率只统计这些） */
  const shortIds = computed(() =>
    Array.from(effectiveIds.value).filter((id) => {
      const q = bank.questionMap.get(id)
      return q && isShort(q)
    })
  )

  /** 选择题的有效记录 id */
  const choiceIds = computed(() =>
    Array.from(effectiveIds.value).filter((id) => {
      const q = bank.questionMap.get(id)
      return q && !isShort(q)
    })
  )

  const shortKnowCount = computed(
    () => shortIds.value.filter((id) => records.value[id].status === STATUS.KNOW).length
  )

  const shortUnknownCount = computed(
    () => shortIds.value.filter((id) => records.value[id].status === STATUS.UNKNOWN).length
  )

  const choiceKnowCount = computed(
    () => choiceIds.value.filter((id) => records.value[id].status === STATUS.KNOW).length
  )

  const choiceUnknownCount = computed(
    () => choiceIds.value.filter((id) => records.value[id].status === STATUS.UNKNOWN).length
  )

  const shortTotal = computed(() => bank.questions.filter((q) => isShort(q)).length)
  const choiceTotal = computed(() => bank.questions.filter((q) => !isShort(q)).length)

  /** 累计答对 / 答错次数（分母，含重复作答） */
  const shortRightTotal = computed(() =>
    shortIds.value.reduce((sum, id) => sum + (records.value[id].right || 0), 0)
  )
  const shortWrongTotal = computed(() =>
    shortIds.value.reduce((sum, id) => sum + (records.value[id].wrong || 0), 0)
  )
  const choiceRightTotal = computed(() =>
    choiceIds.value.reduce((sum, id) => sum + (records.value[id].right || 0), 0)
  )
  const choiceWrongTotal = computed(() =>
    choiceIds.value.reduce((sum, id) => sum + (records.value[id].wrong || 0), 0)
  )

  /** 自评「会」的简答题数量（分子，去重按题算） */
  const shortKnownTotal = computed(
    () => shortIds.value.filter((id) => records.value[id].status === STATUS.KNOW).length
  )

  /**
   * 简答掌握率 = 自评「会」的简答题数 ÷ **全库简答题数**（1096）。
   *
   * ## 为什么分母是全库而不是「已自评的题」（2026-12 修正）
   *
   * 旧口径是 `答对 ÷ (答对 + 答错)`，分母只含**已经作答过的题** ——
   * 结果只背了 3 道简答题、且都自评「会」，首页就显示「简答掌握 100%」。
   * 用户直接指出这不像「题库的掌握程度」：题库有 1096 道简答题，
   * 掌握 3 道显然是 0.3%，不是 100%。
   *
   * 指标名叫「掌握率」，就该回答「全库这些题里我掌握了多大比例」，
   * 没做过的题等同于没掌握。现在分母固定为全库题数，数字不再虚高。
   *
   * 分子仍按**题**去重（自评会就 +1），不按累计次数 ——
   * 同一道题反复答对不能让它占两份分子。
   */
  const masteryRate = computed(() => ratioPrecise(shortKnownTotal.value, shortTotal.value))

  /**
   * 选择**掌握**率 = 最近一次自评「会」的选择题数 ÷ 全库选择题数（2596）。
   *
   * ## 与「选择正确率」是两个不同的问题
   *
   * - 选择**正确**率 = 累计答对 ÷ 累计作答：衡量**做得准不准**（准确率），
   *   刷得越多越稳，但**永远到不了 100%**（做过 500 题全对也只是这 500 题）。
   * - 选择**掌握**率 = 已掌握 ÷ 全库：衡量**覆盖到没有**（覆盖率），
   *   和简答掌握率同一算法，两个掌握率可以横向比较。
   *
   * 用户需要「覆盖率」这个视角，是因为正确率再高也不知道「我还有多少没做」——
   * 16/56 全对是 100%，可全库有 2596 道选择题。
   *
   * ## 为什么分母是全库
   *
   * 与简答掌握率一致：没做过的题等同于没掌握。
   * 若分母用「已作答的题」，做 1 道对了就显示 100%，正是简答
   * 早期被诟病的那个错误（2026-12 修过一次，不能在选择上再犯）。
   *
   * 分子按题去重，不按累计次数 —— 同一题反复答对不能占两份。
   */
  const choiceMasteryRate = computed(() =>
    ratioPrecise(choiceKnowCount.value, choiceTotal.value)
  )

  /**
   * 选择正确率 = 累计答对次数 ÷ 累计作答次数。
   *
   * ## 与简答掌握率口径不同的原因
   *
   * 简答是「自评会/不会」，衡量的是**覆盖**（背到没有）；
   * 选择题有客观对错，衡量的是**准确率**（做得准不准）。
   * 这两件事不能用同一个公式，否则其中一个必然是错的：
   * - 用「答对 ÷ 全库选择题」会把「还没刷」和「做错了」混为一谈，
   *   刷得少就永远接近 0，看不出进步；
   * - 用「答对 ÷ 已作答」对简答又不成立（见上）。
   *
   * 分母为 0（还没做过选择题）返回 null，页面显示「—」。
   */
  const choiceRate = computed(() =>
    ratio(choiceRightTotal.value, choiceRightTotal.value + choiceWrongTotal.value)
  )

  /** 今日已刷题数（lastReviewed 落在本地时区今天） */
  const todayReviewedCount = computed(() => {
    const now = Date.now()
    return reviewedIds.value.filter((id) => isToday(records.value[id].lastReviewed, now)).length
  })

  /** 各分类掌握度：[{ category, total, reviewed, know, unknown, mastery }] */
  const categoryStats = computed(() => {
    const stats = new Map()
    bank.questions.forEach((q) => {
      if (!stats.has(q.category)) {
        stats.set(q.category, {
          category: q.category,
          total: 0,
          shortTotal: 0,
          choiceTotal: 0,
          know: 0,
          unknown: 0,
          reviewed: 0,
        })
      }
      const s = stats.get(q.category)
      s.total += 1
      if (isShort(q)) s.shortTotal += 1
      else s.choiceTotal += 1
    })

    Array.from(effectiveIds.value).forEach((id) => {
      const q = bank.questionMap.get(id)
      if (!q) return
      const s = stats.get(q.category)
      if (!s) return
      const st = records.value[id].status
      // 掌握度只累计简答题；选择题单独统计
      if (isShort(q)) {
        if (st === STATUS.KNOW) s.know += 1
        else if (st === STATUS.UNKNOWN) s.unknown += 1
      }
      if (records.value[id].times > 0) s.reviewed += 1
    })

    return Array.from(stats.values()).map((s) => ({
      ...s,
      mastery: ratio(s.know, s.know + s.unknown),
    }))
  })

  /**
   * 错题本：inWrong 为真的题。
   *
   * 判定与「最近一次是否答错」解耦了：答错时进入，之后答对不会立刻移出，
   * 要连续答对满 WRONG_CLEAR_STREAK（3）次才移出。
   *
   * 为什么这样改：用户反馈「之前刷题肯定有做错的题目，所以从错题本抽 10 题
   * 来复习用；答错和自评不会的都记录进去，但是之后任意方式刷到后，
   * 累计三次都对就自动从错题本里面剔除」——
   * 一次性答对就移出会把「刚背下来的题」过早清掉，三次才算真的过了。
   */
  const wrongList = computed(() => bank.questions.filter((q) => isWrong(q.id)))

  /**
   * 薄弱环节：按分类统计错题的**错误率**，降序排列（不截断，详情页要全列）。
   *
   * 两条计算规则，都是为了让「弱」这个判断可信：
   *
   * 1. **分母是已刷题数，不是分类总题数**。
   *    某分类 30 题只刷 5 题、错 3 题：按总数算是 10%（看着挺健康），
   *    按已刷数算是 60%（这才是真实水平）。分母必须是有记录的题。
   *
   * 2. **样本不足不进榜（门槛 3 题）**。
   *    只刷 1 题就错 → 100%，会排到第一，但那是样本不足不是真弱。
   *    刷题量少时宁可不返回数据，也不给误导结论。
   *
   * 返回项同时带 reviewed / total，界面可显示「已刷 5/30」，
   * 让用户知道这份错误率是在多大样本上得出的。
   */
  /**
   * 参赛门槛：一个分类要**刷过该分类题量的 33%**才参与排行。
   *
   * 为什么不再用「刷过 3 题」：3 题在 100+ 题的分类里只占 3%，
   * 刷三道全错就把这个分类判成 100% 薄弱，结论站不住。
   * 按比例才有可比性 —— 大分类和小分类都得刷够三成，才算「真的刷过」。
   *
   * 仍保留一个**下限 3 题**：很小的分类（如 32 题的 Python）刷到 33% 是 11 题，
   * 但如果某分类只有 6 题，33% 才 2 题，2 题的样本同样不可信。
   * 所以门槛取 max(3 题, 33%)。
   */
  const MIN_SAMPLE = 3
  const MIN_COVERAGE = 0.33
  const weakCategories = computed(() => {
    const stats = new Map()

    /**
     * **只统计选择题**。
     *
     * 简答题靠自评「会/不会」，没有客观对错；把它算进薄弱分类会造成两个问题：
     * ① 分母虚高 —— 简答题答过之后 `total` 变大，33% 门槛跟着抬高；
     * ② 语义混乱 —— 自评「不会」并不等于「这题做错了」。
     *
     * 而错题本已限定只收选择题，这里的 `wrong` 天然只来自选择题；
     * 但仍显式过滤一遍，避免 `total`/`reviewed` 把简答题的刷题记录算进来。
     */
    bank.questions.forEach((q) => {
      if (q.type === 'short') return
      if (!stats.has(q.category)) {
        stats.set(q.category, { category: q.category, total: 0, reviewed: 0, wrong: 0 })
      }
      const s = stats.get(q.category)
      s.total += 1
      const r = records.value[q.id]
      // 已刷：有记录且实际刷过（times>0），或已进错题本
      if (r && (r.times > 0 || r.inWrong)) s.reviewed += 1
      if (r && r.inWrong) s.wrong += 1
    })

    return Array.from(stats.values())
      .filter((s) => {
        if (s.wrong === 0) return false
        const need = Math.max(MIN_SAMPLE, Math.ceil(s.total * MIN_COVERAGE))
        return s.reviewed >= need
      })
      .map((s) => {
        const need = Math.max(MIN_SAMPLE, Math.ceil(s.total * MIN_COVERAGE))
        return { ...s, rate: ratio(s.wrong, s.reviewed), need }
      })
      .sort((a, b) => b.rate - a.rate || b.wrong - a.wrong)
  })

  /** 薄弱环节里错误率最高的那个分类（首页卡片用它显示摘要） */
  const weakestCategory = computed(() => weakCategories.value[0] || null)

  /**
   * 薄弱项推荐（roadmap #13）：从「哪几个分类弱」走到「今天该练这几道」。
   *
   * 与 `weakCategories` 的分工：
   * - `weakCategories` 是**清单**，回答「哪些分类值得看一眼」，按错误率排
   * - `recommendations` 是**行动**，回答「现在打开刷哪几道」，按混合权重排
   *
   * 两者不共用一个排序，因为「值得看一眼」和「值得花半小时」不是一回事：
   * 一个刷了 3 题错 3 题的分类错误率 100%、最值得看，
   * 但推荐它去刷并不合理（样本太少，可能只是运气）。详见 `utils/recommend.js`。
   */
  const recommendations = computed(() => {
    return recommendWeakItems(bank.questions, records.value)
  })

  /** 首页摘要用：推荐清单里的第一个分类，没有则为 null */
  const topRecommendation = computed(() => recommendations.value[0] || null)

  /**
   * 「还差多少题才够推荐」—— 首页置灰卡片用。
   *
   * 2026-12 用户反馈「看不到薄弱项卡片了」：一张卡悄无声息地不显示，
   * 用户无法区分「功能没做好」「坏了」和「还没解锁」。
   * 现在卡片常驻，不够门槛时置灰并写明还差几题。
   */
  const weakGate = computed(() => weakRecommendGate(bank.questions, records.value))

  /**
   * 取某个推荐分类「现在该做的题」。
   *
   * 用函数而不是 computed：推荐项最多 3 个，各自要取 10 题，
   * 全部预先算出来是 30 次过滤 —— 而用户通常只会点开其中一个。
   */
  function weakQuestionsOf(category, size) {
    return pickWeakQuestions(bank.questions, category, records.value, { size })
  }

  /** 某题是否在错题本 */
  function isWrong(id) {
    const r = records.value[Number(id)]
    return !!(r && r.inWrong)
  }

  /** 某题当前连续答对了几次（错题本卡片上展示进度） */
  function streakOf(id) {
    const r = records.value[Number(id)]
    return r ? r.streak || 0 : 0
  }

  /** 收藏列表：按收藏时间倒序（存储为 push 顺序，展示时反转） */
  const favoriteList = computed(() =>
    favorites.value
      .slice()
      .reverse()
      .map((id) => bank.questionMap.get(id))
      .filter(Boolean)
  )

  // ---------- 写入 ----------

  function persistRecords() {
    writeJSONThrottled(STORAGE_KEYS.RECORDS, records.value)
  }

  function persistFavorites() {
    writeJSONThrottled(STORAGE_KEYS.FAVORITES, favorites.value)
  }

  function persistProgress() {
    writeJSONThrottled(STORAGE_KEYS.PROGRESS, progress.value)
  }

  /**
   * 今日作答次数 +1，并顺手裁掉 400 天以前的数据。
   *
   * 计数发生在**每次作答**（`mark`），不是每题首次作答 ——
   * 热力图表达的是「投入了多少次练习」，同一道题反复刷也是练。
   */
  const MAX_DAILY_AGE_DAYS = 400

  /**
   * 从 `records` 回填历史日计数（**只跑一次**）。
   *
   * ## 为什么需要
   *
   * `oi_daily_stats` 是 2026-12 才加的键。在此之前的所有作答都没写进去，
   * 于是老用户升级后热力图显示「练习 0 次 · 坚持 0 天」——
   * 明明「今日已刷」有数，热力图却说我一次没练过。
   *
   * ## 能补多少
   *
   * `records` 里每题只留**最后一次** `lastReviewed`，所以：
   * - 补得回「哪天练过、练了多少道**不同的题**」
   * - 补不回「同一道题跨多日的历史」（同一个 id 只剩最后一个时间戳）
   *
   * 因此回填值是**下界**：宁可少算，也不虚构没发生的练习。
   * 反复刷同一题的老用户，历史密度会被低估 —— 这比反向虚高好。
   *
   * ## 只跑一次
   *
   * 用 `MIGRATED_KEY` 标记。若不做标记，每次启动都会把同一批
   * `lastReviewed` 再加一遍，日计数会随启动次数线性膨胀。
   */
  const MIGRATED_KEY = 'oi_daily_stats_backfilled'

  function backfillDailyStatsOnce() {
    try {
      if (localStorage.getItem(MIGRATED_KEY)) return
    } catch {
      // 隐私模式下 localStorage 可能抛错，直接跳过回填（不影响新计数）
      return
    }

    // 只在「一份日计数都没有」时回填，避免覆盖真实数据
    if (Object.keys(dailyStats.value).length === 0) {
      const cutoffKey = toDateKey(Date.now() - MAX_DAILY_AGE_DAYS * 24 * 60 * 60 * 1000)
      const next = {}
      Object.values(records.value).forEach((rec) => {
        if (!rec?.lastReviewed) return
        const key = toDateKey(rec.lastReviewed)
        if (key < cutoffKey) return
        next[key] = (next[key] || 0) + 1
      })
      if (Object.keys(next).length > 0) {
        dailyStats.value = next
        writeJSONThrottled(STORAGE_KEYS.DAILY_STATS, next)
      }
    }

    try {
      localStorage.setItem(MIGRATED_KEY, '1')
    } catch {
      // 写不进标记也不影响：下次启动会再判一次「已有数据则跳过」
    }
  }

  /**
   * 当天练过的题目数 +1，并顺手裁掉 400 天以前的数据。
   *
   * 计数口径是**题目**：同一道题当天反复刷只算 1 题。
   * 与「今日已刷」`todayReviewedCount`（去重后的题目数）保持一致 ——
   * 两个数字都在说「今天练了多少题」，口径必须相同，否则首页和热力图对不上。
   *
   * @param {number} [lastReviewed] 这道题上一次作答的时间戳，用来判断今天是否已计过
   */
  function bumpDailyStats(lastReviewed) {
    // 今天已经练过这道题：不重复计入（按题去重）
    if (lastReviewed && toDateKey(lastReviewed) === toDateKey()) return

    const key = toDateKey()
    const next = { ...dailyStats.value, [key]: (dailyStats.value[key] || 0) + 1 }

    // 裁掉过老的数据（热力图最多显示一年，留 400 天富余）
    const cutoff = Date.now() - MAX_DAILY_AGE_DAYS * 24 * 60 * 60 * 1000
    const cutoffKey = toDateKey(cutoff)
    Object.keys(next).forEach((k) => {
      if (k < cutoffKey) delete next[k]
    })

    dailyStats.value = next
    writeJSONThrottled(STORAGE_KEYS.DAILY_STATS, next)
  }

  /**
   * 记录一次作答。
   *
   * 错题本规则（三条路径都适用——刷题、每日一题、复习赛，只要调到这里）：
   * - 答错 / 自评「不会」→ 进错题本，连续答对清零
   * - 答对 / 自评「会」→ 连续答对 +1；若本来在错题本且已经连对满 3 次，移出
   *
   * 注意移出后不再重算：已经「毕业」的题，即使后来又答对，
   * streak 继续累加但不影响任何展示（inWrong 已经是 false）。
   *
   * ## 返回值（2026-12，roadmap #9）
   *
   * 返回 `{ graduated }`，表示**本次作答恰好让这道题移出错题本**。
   * 早先 `mark()` 没有返回值，页面无法知道「刚刚毕业了」——
   * 结果是连对第 3 次时题头的「错题 2/3」胶囊**静默消失**，
   * 用户不知道自己已经把这道题摘掉了，闭环缺最后一环。
   *
   * 只在「上一刻还在错题本、这一刻不在」时为 true，
   * 所以毕业后继续答对不会重复提示。
   */
  function mark(id, status) {
    const key = Number(id)
    if (!Number.isFinite(key)) return { graduated: false }

    const prev = records.value[key]
    const prevStreak = prev?.streak || 0
    const prevInWrong = !!prev?.inWrong
    /**
     * **错题本只收选择题**。
     *
     * 规则：简答题只在「背题模式」出现（看题背答案、自评会/不会），
     * 它没有客观对错、也不参与错题复习与薄弱统计 ——
     * 进了错题本既复习不了（错题复习只抽选择题），还会污染薄弱分类的分母。
     *
     * 所以在源头拦住：简答题无论怎么自评，都不会被写进 inWrong。
     * 上游都自动正确（错题本列表、错题复习、薄弱分类统计都不用再各自过滤）。
     */
    const q = bank.questionMap.get(key)
    const shortAnswer = q ? isShort(q) : false

    let streak
    let inWrong

    if (status === STATUS.UNKNOWN) {
      // 答错：选择题进错题本、连对计数清零；简答题不进错题本
      streak = 0
      inWrong = !shortAnswer
    } else {
      // 答对：连对 +1
      streak = prevStreak + 1
      if (prevInWrong) {
        // 在错题本里的题，连对满 3 次才毕业
        inWrong = streak < WRONG_CLEAR_STREAK
      } else {
        // 本来就不在错题本：保持不在（答对不会把题送进错题本）
        inWrong = false
      }
    }

    records.value = {
      ...records.value,
      [key]: {
        status,
        times: (prev?.times || 0) + 1,
        lastReviewed: Date.now(),
        streak,
        inWrong,
        // 累计对错：正确率的分母，让反复刷的题按真实作答次数加权
        right: (prev?.right || 0) + (status === STATUS.KNOW ? 1 : 0),
        wrong: (prev?.wrong || 0) + (status === STATUS.UNKNOWN ? 1 : 0),
      },
    }
    persistRecords()

    /**
     * 日计数按**题目**算，不按作答次数。
     *
     * 热力图旁边写的是「练习 N 题」—— 若同一道题刷 3 次算 3 题，
     * 这个数字就是次数而不是题数，量词与统计口径对不上。
     * 所以只有「这道题今天第一次出现」才 +1：`prev.lastReviewed`
     * 不是今天就说明它今天还没进过账。
     */
    bumpDailyStats(prev?.lastReviewed)

    // 本次作答是否让这道题「毕业」（上一刻在错题本、这一刻不在）
    return { graduated: prevInWrong && !inWrong }
  }

  function markKnow(id) {
    return mark(id, STATUS.KNOW)
  }

  function markUnknown(id) {
    return mark(id, STATUS.UNKNOWN)
  }

  /**
   * 收藏 / 取消收藏。
   *
   * ## 选择题也能收藏（2026-12 用户要求推翻旧规则）
   *
   * 早先限定「只收简答题」，理由是「选择题的价值在选项里」。
   * 但用户明确要求「题库选择题怎么没有收藏星星，刷题和考试页面也没有」——
   * 实际使用中，收藏是一个**待办标记**：看到一道值得回头再做的选择题，
   * 想留个记号，跟它有没有完整答案无关。旧规则把这个记号禁掉了。
   *
   * 现在两种题型都能收藏，路径完全一致。
   */
  function toggleFavorite(id) {
    const key = Number(id)
    if (!Number.isFinite(key)) return

    const favorited = favorites.value.includes(key)
    if (favorited) {
      favorites.value = favorites.value.filter((f) => f !== key)
    } else {
      favorites.value = [...favorites.value, key]
    }
    writeJSON(STORAGE_KEYS.FAVORITES, favorites.value)
  }

  /** 保存刷题进度（「继续上次刷题」） */
  function saveProgress({ mode, studyMode, category = null, index = 0 }) {
    progress.value = {
      mode: mode || 'sequential',
      // 练习模式要一起存：否则「继续上次」无法恢复上次是在刷题还是背题
      studyMode: studyMode || 'practice',
      category: category || null,
      index: Math.max(0, Number(index) || 0),
      updatedAt: Date.now(),
    }
    persistProgress()
  }

  function clearProgress() {
    progress.value = null
    writeJSON(STORAGE_KEYS.PROGRESS, null)
  }

  /**
   * 清空学习记录。
   *
   * 热力图日计数**必须一起清**，否则会出现自相矛盾的画面：
   * 「已刷 0 题 / 错题 0 题」，热力图却还挂着之前几百次练习的绿格子 ——
   * 用户会以为清空没生效，或者热力图是假的。
   */
  function clearRecords() {
    records.value = {}
    progress.value = null
    dailyStats.value = {}
    writeJSON(STORAGE_KEYS.RECORDS, {})
    writeJSON(STORAGE_KEYS.PROGRESS, null)
    writeJSON(STORAGE_KEYS.DAILY_STATS, {})
    // 清空后重新允许回填：否则下次启动会认为「已经迁移过」而不再补
    try {
      localStorage.removeItem(MIGRATED_KEY)
    } catch {
      // 隐私模式下忽略
    }
  }

  function clearFavorites() {
    favorites.value = []
    writeJSON(STORAGE_KEYS.FAVORITES, [])
  }

  /** 供详情页/刷题页统一取掌握状态文案 */
  function getMastery() {
    return {
      knowCount: knowCount.value,
      unknownCount: unknownCount.value,
      reviewedCount: reviewedCount.value,
      masteryRate: masteryRate.value,
      progressRate: progressRate.value,
      shortKnowCount: shortKnowCount.value,
      shortUnknownCount: shortUnknownCount.value,
      choiceKnowCount: choiceKnowCount.value,
      choiceUnknownCount: choiceUnknownCount.value,
      choiceRate: choiceRate.value,
    }
  }

  return {
    records,
    favorites,
    progress,
    // getters
    effectiveIds,
    reviewedIds,
    reviewedCount,
    progressRate,
    knowCount,
    unknownCount,
    masteryRate,
    choiceMasteryRate,
    shortIds,
    choiceIds,
    shortKnowCount,
    shortUnknownCount,
    choiceKnowCount,
    choiceUnknownCount,
    shortTotal,
    choiceTotal,
    // 两个掌握度指标的分子分母（页面用来显示计算式，如「3 / 1096 题」）
    shortKnownTotal,
    choiceRightTotal,
    choiceWrongTotal,
    choiceRate,
    todayReviewedCount,
    dailyStats,
    categoryStats,
    wrongList,
    weakCategories,
    weakestCategory,
    recommendations,
    topRecommendation,
    weakGate,
    favoriteList,
    // helpers
    recordOf,
    statusOf,
    isFavorite,
    isWrong,
    streakOf,
    getMastery,
    weakQuestionsOf,
    // 一次性历史回填（老用户升级后热力图才不会显示「练习 0 次」）
    backfillDailyStatsOnce,
    // actions
    markKnow,
    markUnknown,
    toggleFavorite,
    saveProgress,
    clearProgress,
    clearRecords,
    clearFavorites,
  }
})
