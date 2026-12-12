import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useBankStore } from '@/stores/bankStore'
import { STATUS, STORAGE_KEYS, WRONG_CLEAR_STREAK, CATEGORIES } from '@/utils/constants'
import { readJSON, writeJSON, writeJSONThrottled } from '@/utils/storage'
import { isToday, ratio } from '@/utils/format'
import { nextSchedule, isDue, pickDueIds, DAY_MS } from '@/utils/spaced'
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
 * 记录结构：{ status, times, lastReviewed, streak, inWrong, level, dueAt }
 * - streak：自上次答错以来「连续答对」的次数，答错即归零
 * - inWrong：是否在错题本里（答错进入，连续对满 3 次移出）
 * - level / dueAt：间隔重复的档位与下次复习时间（roadmap #10）
 *
 * 老数据没有这些字段（旧版本只有 status/times/lastReviewed），
 * 读取时按「最近一次是不是答错」补出来，避免升级后错题本凭空清空。
 *
 * **间隔重复字段缺省时不编造日程**：见下方 `level` 的处理。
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
   * 间隔重复字段：**老记录不补默认日程**。
   *
   * 如果这里给老记录编一个「今天复习」，那么功能上线的瞬间，
   * 所有历史刷过的题会一次性涌进「待复习」——那不是复习计划，是数据事故。
   *
   * 所以老记录保持 `dueAt: null`（= 不在日程里），
   * 只有**上线后新作答的题**才会按自己的作答结果进入日程。
   * 这对用户是合理预期：「我今天开始用的复习功能，从我今天的作答开始算」。
   */
  const level = Number.isFinite(r.level) ? Math.max(0, Math.floor(r.level)) : null
  const dueAt = Number.isFinite(r.dueAt) ? r.dueAt : null

  return { status: r.status, times, lastReviewed, streak, inWrong, level, dueAt }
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

  /** 掌握率 = 简答答对 / (简答答对 + 简答答错)；分母为 0 返回 null */
  const masteryRate = computed(() =>
    ratio(shortKnowCount.value, shortKnowCount.value + shortUnknownCount.value)
  )

  /** 选择题正确率（独立指标，展示在「我的」页） */
  const choiceRate = computed(() =>
    ratio(choiceKnowCount.value, choiceKnowCount.value + choiceUnknownCount.value)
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

  // ---------- 间隔重复（roadmap #10） ----------

  /**
   * 到期待复习的题 id，**逾期越久越靠前**。
   *
   * 排序规则值得记下来：不是「按题号」也不是「按随机」，
   * 而是按 `dueAt` 升序 —— 逾期 5 天的题比今天刚该复习的题更该先做，
   * 因为它已经处于更高的遗忘风险中。这也是 Anki 等工具的默认行为。
   */
  const dueIds = computed(() => {
    const now = Date.now()
    const ids = pickDueIds(records.value, effectiveIds.value, now)
    // 只保留选择题：复习赛只抽选择题，简答题进了队列也到不了
    return ids.filter((id) => {
      const q = bank.questionMap.get(id)
      return q && !isShort(q)
    })
  })

  /** 待复习题数（首页入口与角标用） */
  const dueCount = computed(() => dueIds.value.length)

  /**
   * 已排入日程的题数。
   *
   * 与 `dueCount` 分开：这个数是「复习功能覆盖了多少题」，
   * 用来在「一道都没排」时给出不同文案 —— 那说明用户还没在新版本刷过题，
   * 而不是「今天正好没有要复习的」。两者该说的话不一样。
   */
  const scheduledCount = computed(() => {
    let n = 0
    effectiveIds.value.forEach((id) => {
      const r = records.value[id]
      if (r && Number.isFinite(r.dueAt)) {
        const q = bank.questionMap.get(id)
        if (q && !isShort(q)) n += 1
      }
    })
    return n
  })

  /** 某题的下次复习时间戳（无日程返回 null） */
  function dueAtOf(id) {
    const r = records.value[Number(id)]
    return r && Number.isFinite(r.dueAt) ? r.dueAt : null
  }

  /** 某题是否今天到期 */
  function isDueToday(id) {
    const r = records.value[Number(id)]
    return isDue(r, Date.now())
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

    /**
     * 间隔重复日程：每题作答都重算，答对升档、答错回 0 档。
     * `prev` 传上一次的 `{ level }`，所以「答对几次」会累积成更长的间隔。
     */
    const sched = nextSchedule(prev, status === STATUS.KNOW)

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
        /**
         * 间隔重复：**只有选择题进日程**。
         *
         * 与错题本同一条理由 —— 简答题靠自评「会/不会」，是主观信号，
         * 拿它驱动「几天后再看」会把日程建立在自我感觉上。
         * 而复习赛（due）本身只抽选择题，简答题进了日程也永远不会被抽到，
         * 徒增一个永不消费的待办数。所以源头就不写，保持 `dueAt: null`。
         *
         * 老记录（`level` 为 null）遇上答对时，`nextSchedule` 会从 0 档起算，
         * 不会因为「历史上答对过很多次」直接跳到高档位 —— 见 normalizeRecord 的说明。
         */
        level: shortAnswer ? null : sched.level,
        dueAt: shortAnswer ? null : sched.dueAt,
      },
    }
    persistRecords()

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
   * **收藏只收简答题**：收藏的定位是「留一道值得反复看的题」——
   * 简答题自带完整答案可读，适合反复看；选择题的价值在选项里，
   * 单独收进来脱离作答场景意义不大，因此选择题的收藏按钮已从三个页面移除。
   *
   * 这里在源头再拦一道：选择题即使被调用也不会写进 favorites，
   * 免得以后某个页面漏删按钮又把选择题塞进来。
   */
  function toggleFavorite(id) {
    const key = Number(id)
    if (!Number.isFinite(key)) return

    const q = bank.questionMap.get(key)
    // 已取消收藏时不拦：允许把历史误收的选择题清出去
    const favorited = favorites.value.includes(key)
    if (!favorited && q && !isShort(q)) return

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

  function clearRecords() {
    records.value = {}
    progress.value = null
    writeJSON(STORAGE_KEYS.RECORDS, {})
    writeJSON(STORAGE_KEYS.PROGRESS, null)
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
    shortIds,
    choiceIds,
    shortKnowCount,
    shortUnknownCount,
    choiceKnowCount,
    choiceUnknownCount,
    shortTotal,
    choiceTotal,
    choiceRate,
    todayReviewedCount,
    categoryStats,
    wrongList,
    weakCategories,
    weakestCategory,
    recommendations,
    topRecommendation,
    weakGate,
    favoriteList,
    dueIds,
    dueCount,
    scheduledCount,
    // helpers
    recordOf,
    statusOf,
    isFavorite,
    isWrong,
    streakOf,
    dueAtOf,
    isDueToday,
    getMastery,
    weakQuestionsOf,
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
