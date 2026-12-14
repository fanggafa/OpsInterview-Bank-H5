<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { useBankStore } from '@/stores/bankStore'
import { buildRetryHint } from '@/utils/retryHint'
import { useStudyStore } from '@/stores/studyStore'
import {
  STATUS,
  CATEGORIES,
  PRACTICE_MODES,
  STUDY_MODES,
  STUDY_MODE_LABEL,
  STUDY_MODE_DESC,
  DEFAULT_STUDY_MODE,
  TYPE_LABEL,
  REVIEW_MODES,
  REVIEW_SIZES,
  REVIEW_CHOICE_ONLY,
  TIMED_REVIEW_MODES,
  DAILY_DRILL_LIMIT_SEC,
  WRONG_CLEAR_STREAK,
  SPECIAL_MODE,
  categoryColor,
  STORAGE_KEYS,
} from '@/utils/constants'
import {
  buildQueue,
  byStudyMode,
  pickReviewSet,
  resolveStartIndex,
  sessionMatchesBuild,
  normalizeMode,
  normalizeStudyMode,
  describeProgress,
  summarizeRound,
  drillResult,
} from '@/utils/practice'
import {
  isShort,
  isMultiple,
  correctKeys,
  answerSingle,
  toggleOption,
  judgeChoice,
  optionState,
  resultToStatus,
} from '@/utils/question'
import { useStageSwipe } from '@/composables/useStageSwipe'
import { reviewMeta } from '@/utils/reviewMode'
import { truncate } from '@/utils/format'
import { APP_SHA } from '@/utils/version'
import {
  readSessionJSON,
  writeSessionJSON,
  removeSessionJSON,
} from '@/utils/storage'
import AppHeader from '@/components/AppHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import SwipeBoundaryToast from '@/components/SwipeBoundaryToast.vue'
import { useSwipeBoundaryToast } from '@/utils/swipeBoundary'
import QuestionMeta from '@/components/QuestionMeta.vue'
import ChoiceOptions from '@/components/ChoiceOptions.vue'
import AnswerText from '@/components/AnswerText.vue'
import Ring from '@/components/Ring.vue'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const study = useStudyStore()

/** 错误态文案（含重试退避冷却提示） */
const retryHint = computed(() => buildRetryHint(bank))

/**
 * 是否「专项模式」：选定一个分类，只刷这个分类的题。
 *
 * 判定依据是 URL 上的 `special=1`，而不是「有没有 category」——
 * 普通刷题也允许带 `?category=X`（从题库页带着筛选进来），
 * 那种情况顶栏仍然该显示顺序/随机。两者靠这一个标记区分。
 */
const isSpecial = computed(() => route.query.special === '1')

/**
 * 队列顺序（顺序 / 随机）。
 *
 * 专项模式与普通刷题共用这一组开关，所以这里**不再对 special 做特判**。
 * 唯一的区别是默认值：专项模式写 URL 时带 `mode=random`，
 * 因为「把某个分类过一遍」时随机更不容易被开头的几道题卡住；
 * 但用户点了「顺序」就按顺序走，专项模式照样有这个开关。
 */
const mode = computed(() => normalizeMode(route.query.mode))
const studyMode = computed(() => normalizeStudyMode(route.query.studyMode || DEFAULT_STUDY_MODE))
const category = computed(() =>
  CATEGORIES.includes(route.query.category) ? route.query.category : ''
)


/**
 * 复习赛（从首页直接进入的一次性题组）。
 *
 * - dailyDrill：每日一刷，全库随机 30 题（仅选择题），限时 20 分钟
 * - wrong：每日复习，错题本随机 30 题（仅选择题），限时 20 分钟
 *
 * 与普通刷题的区别：直接出题（跳过「选择练习方式」）、每次进入重新抽、
 * 不写断点进度——它是「今天练这一批」，练完就该结束，
 * 下次进来重新抽一批才有意义。
 */
const reviewKind = computed(() =>
  REVIEW_MODES.includes(route.query.review) ? route.query.review : ''
)
const isReview = computed(() => !!reviewKind.value)
/**
 * 是否「限时自测」型复习赛（每日一刷 / 每日复习）。
 *
 * 两者共用同一套答题流程：强制做题模式、限时倒计时、交卷打分、结果页、
 * 答题中不给看答案、离开前提醒。
 * 早先只有 dailyDrill 走这套，wrong 是普通练习 —— 现在两者定位一致，共用。
 */
const isDrill = computed(() => TIMED_REVIEW_MODES.includes(reviewKind.value))

/**
 * 当前复习赛的元数据（标题 / 空态 / 题源 / 是否保序）。
 *
 * 早先这些差异是**四条平行的 if 链**，都用 `reviewKind.value === '...'` 判别，
 * 加一种复习赛要在四处各插一段。现在统一查 `REVIEW_META` 这张表，
 * 加一种只改表。见 `utils/reviewMode.js` 的说明。
 */
const meta = computed(() => reviewMeta(reviewKind.value))

/**
 * 是否允许查看答案 / 解析。
 *
 * 每日一刷是「自测」，答题过程中**不给看答案** —— 否则边做边看，
 * 分数就没有参考价值了。它只在交卷后（finished）才允许看解析。
 * 其他模式（普通刷题 / 背题）照旧随时可看。
 */
const canRevealAnswer = computed(() => !isDrill.value || finished.value || reviewing.value)

/**
 * 是否处于「交卷后回顾」状态。
 *
 * 每日一刷交卷 → 点逐题回顾 → 回到题卡看解析。
 * 这时题目是**只读**的（不能再选、不能再判分），底部要换成「返回结果」。
 * 用独立标记而不是复用 finished：finished 一旦 true 就会整页渲染结果页，
 * 两者必须分开。
 */
const reviewing = ref(false)

const queue = ref([])
const cursor = ref(0)
/** 本次是否从断点继续（仅用于触发浮层提示，不参与渲染判断） */
const resumed = ref(false)
const ready = ref(false)

/** 「已从上次位置继续」的浮层提示（2 秒后自动消失，不常驻占位） */
const resumeToast = ref('')
let resumeTimer = null

/**
 * 是否已进入「刷题中」。
 *
 * 进入页面先显示选择页（两个居中按钮），选定后才渲染题卡。
 * 从首页分类入口进来时带 category 参数，仍先选择方式——
 * 因为「刷题 / 背题」是不同的队列，必须先定。
 */
const started = ref(false)
const expanded = ref(false)
/**
 * 本轮每题作答快照：`{ [id]: { status, selected } }`。
 *
 * 「status」是 know/unknown（进小结与错题本用的），「selected」是选择题选了哪些键。
 * 为什么要连选项一起存：回到已答过的题时必须**原样恢复**（选了什么、判对判错），
 * 否则回看就变成一道空题、要重做一遍 —— 这是用户实际报过的 bug。
 */
const roundAnswers = ref({})
const finished = ref(false)
const slideDir = ref('')
let animating = false

/** 选择题作答态（每切一题重置） */
const selected = ref([])
const submitted = ref(false)
const passed = ref(false)

const current = computed(() => queue.value[cursor.value] || null)
const total = computed(() => queue.value.length)
const short = computed(() => (current.value ? isShort(current.value) : true))
const multiple = computed(() => (current.value ? isMultiple(current.value) : false))

/**
 * 选择题的「正确答案」文本：只给选项键（如 `B`，多选为 `A、C`）。
 *
 * 为什么不再拼选项原文：选项本身就在上面（做题模式刚选过，屏幕上就是原文），
 * 答案区再抄一遍既重复又占垂直空间 —— 用户要的只是「哪个是对的」。
 */
const choiceAnswerText = computed(() => {
  const q = current.value
  if (!q) return ''
  return correctKeys(q).join('、')
})
const favorite = computed(() => (current.value ? study.isFavorite(current.value.id) : false))

/**
 * 该题在错题本里的连对次数（0 表示不在错题本，不显示）。
 *
 * 复习赛 / 普通刷题 / 每日一题都走同一个 mark()，所以这个数字在哪儿都对。
 * 只有当题真的在错题本里才显示——否则「答对 1/3」会让人以为错题本也收了正常题。
 */
const wrongStreak = computed(() => {
  if (!current.value) return 0
  if (!study.isWrong(current.value.id)) return 0
  return study.streakOf(current.value.id)
})

/**
 * 「本题刚刚毕业」：本次作答让它连对满 3 次、移出了错题本。
 *
 * ## 为什么要单独记这个状态
 *
 * `wrongStreak` 在毕业瞬间就变成 0（`inWrong` 已是 false），题头的
 * 「错题 2/3」胶囊会**静默消失**。用户刚答对一道错题，期待看到
 * 「3/3，摘掉了」，结果什么都消失了 —— 看起来像题被莫名其妙弄没了。
 *
 * roadmap #9 的「闭环」缺的就是这一句：**移出要有个交代**。
 *
 * 只对刚答完的当前题有效，翻页即清空（`goTo` 里重置），
 * 所以不会在别的题上误显示。
 */
const justGraduated = ref(false)
const progressText = computed(() => `第 ${cursor.value + 1} / ${total.value} 题`)
const answeredCount = computed(() => Object.keys(roundAnswers.value).length)
const typeLabel = computed(() => (current.value ? TYPE_LABEL[current.value.type || 'short'] : ''))

/**
 * 选项上的判定标记（对勾 / 叉 / 「漏选」角标）。
 *
 * **必须跟 `canRevealAnswer` 同一条件**，不能只看 `submitted`。
 *
 * 踩过：限时自测（每日一刷 / 每日复习 / 薄弱项）答题中，选项一选完就标出
 * 「错误」「漏选」—— 等于边考边报答案。PRD 3.4「答题过程中不给看答案」
 * 明确要求答题中不显示判定，但早先只把「答案与解析区」收进了
 * `canRevealAnswer`，选项角标漏在外面 —— 用户看到的正是「这题我错了」。
 */
const optionStates = computed(() =>
  submitted.value && canRevealAnswer.value && current.value
    ? optionState(current.value, selected.value, passed.value)
    : {}
)

const roundSummary = computed(() => {
  const answers = Object.values(roundAnswers.value)
  const know = answers.filter((a) => a && STATUS.KNOW === a.status).length
  const unknown = answers.filter((a) => a && STATUS.UNKNOWN === a.status).length

  /**
   * 每日一刷**超时交卷**时，未答的题要算进分母并记为错。
   *
   * 否则「30 题只答了 10 题、全对」会被算成 100% —— 分页上看着完美，
   * 实际是没做完。这类分数必须失真才诚实。
   *
   * 正常答完时 total 就等于队列长度，两种算法一致，不影响原有行为。
   */
  if (isDrill.value && total.value) {
    const unanswered = Math.max(0, total.value - know - unknown)
    return summarizeRound(know, unknown + unanswered)
  }

  return summarizeRound(know, unknown)
})

/**
 * 每日一刷的分数与建议。
 *
 * 两个限时自测都展示分数：它们的定位是「自测」，分数才是存在的意义。
 * 普通刷题是「练」，不需要被打分。
 */
const drill = computed(() => {
  if (!isDrill.value) return null
  return drillResult(roundSummary.value.knowRate, roundSummary.value.total)
})

/**
 * 本轮是否因超时自动交卷。
 *
 * 超时交卷时「正确率」的分母仍是 30（未答的算错），
 * 但用户需要知道「这不是我做完的结果」——成绩单要标出来，
 * 否则会误以为自己答完了只是答错。
 */
const timedOut = ref(false)

// ---------- 队列 ----------

function build() {
  clearTimers()
  animating = false
  slideDir.value = ''

  // 复习赛：直接从指定题池里抽一批，跳过队列与断点逻辑
  if (isReview.value) {
    /**
     * 题池 = 来源（错题本 / 到期的 / 某个分类 / 全库）× 练习模式的题型。
     *
     * 来源本身由 `REVIEW_META[kind].collect()` 给出 —— 每种复习赛「从哪抽题」
     * 是它自己的属性，不是页面的分支。这里只负责把上下文递进去。
     *
     * 复习赛也必须遵守「刷题只考选择题、背题只背简答题」：
     * 否则从刷题页进来复习，抽到简答题还得手点「看答案」+ 自评，
     * 节奏跟选择题完全两回事。
     *
     * **限时自测例外**：强制做题模式。它的定位是「自测打分」，
     * 简答题靠自评，分母主观、分数没有可比性，所以不接受 memorize。
     */
    const source = meta.value.collect({
      bank,
      study,
      category: category.value,
    })
    /**
     * 只出选择题的复习赛强制用做题模式。
     *
     * 错题本只收选择题（2026-11 规则），所以从它抽出来的必然是选择题；
     * 若还跟随 URL 的 `studyMode=memorize`，`byStudyMode` 会把这批选择题
     * 再按「只要简答题」筛一遍 —— 结果永远是空队列。
     * 每日一刷同理（它本来就是选择题自测）。
     *
     * 2026-12（roadmap #13）：这里原先判的是 `isDrill`，只覆盖了
     * dailyDrill / wrong 两种。`weak` 虽然打分、但**同样只出选择题**，
     * 却被漏在外面 —— 从带 `studyMode=memorize` 的链接进来就是空队列。
     * `REVIEW_CHOICE_ONLY` 这个常量本来就是为这件事定义的，此前一直没人用，
     * 现在改用它，三种复习赛统一。
     */
    const effectiveStudyMode = REVIEW_CHOICE_ONLY.includes(reviewKind.value)
      ? 'practice'
      : studyMode.value
    const pool = byStudyMode(source, effectiveStudyMode)

    /**
     * 限时自测：优先**恢复刷新前的快照**，而不是重新抽题。
     *
     * 用户报过「考试时一下拉刷新题目就换了」—— 因为每次进入都重新随机抽，
     * 刷新等于重开一轮，之前的作答和剩余时间全没了。
     * 这里先查会话快照：命中就原样恢复；没有才抽新题。
     * 每日一刷与每日复习共用这套逻辑。
     */
    const snap = isDrill.value ? readPracticeSession() : null
    if (snap) {
      // 按 id 还原题序（题库可能已变，找不到的题直接跳过，不致于整组报废）
      const restored = snap.ids
        .map((id) => bank.questionMap.get(id))
        .filter((q) => q && pool.some((p) => p.id === q.id))
      if (restored.length) {
        queue.value = restored
        cursor.value = Math.min(Math.max(0, snap.cursor), restored.length - 1)
        roundAnswers.value = snap.roundAnswers || {}
        started.value = true
        // 每日一刷强制做题模式，答案默认收起
        expanded.value = false
        finished.value = false
        resetChoice()
        restoreChoice(queue.value[cursor.value])
        startedAt.value = snap.startedAt || Date.now()
        elapsedSec.value = snap.elapsedSec || 0
        // 从快照的剩余时间续跑，而不是重置为整轮时长
        startCountdown(snap.remainSec)
        ready.value = true
        return
      }
    }

    /**
     * 抽题：三种复习赛都是随机抽。
     *
     * 它们的语义都是「从一堆里随便挑一套」，顺序没有含义。
     * （`due` 曾按逾期程度保序，打乱会冲掉「最该先补的」；
     * 该模式已于 2026-12 下线，保序分支随之删除。）
     *
     * 题量统一从 `REVIEW_SIZES` 取；题池不足时会全部给出
     * （题库里选择题最少的分类也有 30 道，所以实际不会退化）。
     */
    const size = REVIEW_SIZES[reviewKind.value]
    queue.value = pickReviewSet(pool, { size })
    cursor.value = 0
    resumed.value = false
    // 复习赛直接进入题卡（不显示「选择练习方式」）
    started.value = true
    expanded.value = effectiveStudyMode === 'memorize'
    finished.value = false
    roundAnswers.value = {}
    resetChoice()
    // 计时起点：复习赛进来即开始答题
    startedAt.value = Date.now()
    elapsedSec.value = 0
    // 每日一刷开跑倒计时（其他复习赛 mode 内部会直接 return）
    startCountdown()
    /**
     * 抽完题立刻落一次快照。
     *
     * 不留这一步的话，新抽的题组要等到「第一次作答」或「第一次倒计时 tick」
     * 才被保存 —— 这中间刷新一下，题组就丢了，等于又换一套题。
     */
    savePracticeSession()
    ready.value = true
    return
  }

  /**
   * 刷题页也优先恢复会话快照 —— 保证**刷新后题目不变**。
   *
   * 不恢复的话，随机模式下 buildQueue 会重新洗牌，刷新一次就换一批题：
   * 用户抱怨的「刷新题目变了」就是这个。
   *
   * 只在「已开始答题」且四项条件（mode/studyMode/category/review）全一致时恢复；
   * 否则按正常流程重抽（比如换了模式、换了分类）。
   */
  const snap = readPracticeSession()
  if (snap && started.value) {
    const restored = snap.ids
      .map((id) => bank.questionMap.get(id))
      .filter(Boolean)
    // 题库可能已变（删题/加题），只剩很少几题时不如重抽
    if (restored.length >= Math.min(snap.ids.length, 3)) {
      queue.value = restored
      cursor.value = Math.min(Math.max(0, snap.cursor), restored.length - 1)
      roundAnswers.value = snap.roundAnswers || {}
      resumed.value = false
      expanded.value = studyMode.value === 'memorize'
      finished.value = false
      resetChoice()
      restoreChoice(queue.value[cursor.value])
      startedAt.value = snap.startedAt || Date.now()
      elapsedSec.value = snap.elapsedSec || 0
      ready.value = true
      persistProgress()
      return
    }
  }

  const wrongIds = new Set(study.wrongList.map((q) => q.id))
  const q = buildQueue(bank.questions, {
    mode: mode.value,
    studyMode: studyMode.value,
    category: category.value,
    wrongIds,
  })
  queue.value = q

  const start = resolveStartIndex(
    study.progress,
    { mode: mode.value, studyMode: studyMode.value, category: category.value },
    q.length
  )
  cursor.value = start.index
  resumed.value = start.resumed

  /**
   * 「已从上次位置继续」改成 2 秒的浮层提示，而不是常驻一行。
   *
   * 常驻一行（约 22px）每天都在占位置，但它只在「刚进来」这一瞬有意义，
   * 看完就该消失，把高度还给题目与答案。
   */
  if (start.resumed) {
    resumeToast.value = `已从第 ${start.index + 1} 题继续`
    clearTimeout(resumeTimer)
    resumeTimer = setTimeout(() => {
      resumeToast.value = ''
    }, 2000)
  }

  // 背题模式默认展开答案（它的用途就是「看题背答案」）；
  // 做题模式默认收起，先自己选再看解析
  expanded.value = studyMode.value === 'memorize'
  finished.value = false
  roundAnswers.value = {}
  resetChoice()
  // 计时起点：普通刷题从队列生成（用户点了「做题/背题」）开始算
  startedAt.value = Date.now()
  elapsedSec.value = 0
  // 倒计时只对每日一刷生效（内部判断）
  startCountdown()
  /**
   * 抽完题立刻落一次快照。
   *
   * 不落的话，刷新时读不到快照 → 重新 buildQueue → 随机模式重新洗牌，
   * 题目就变了。用户抱怨的「刷新题目变了」正是缺这一步。
   */
  savePracticeSession()
  ready.value = true
}

function resetChoice() {
  selected.value = []
  submitted.value = false
  passed.value = false
}

onMounted(() => {
  /**
   * 刷新时 URL 里带着 started=1 → 直接回到答题态，不停在「选择练习方式」。
   *
   * 这是用户在刷题页刷新后最直接的抱怨：一刷新就退回选模式，还得再点一次。
   * 复习赛本来就跳过选择页（build 里自己置 started），这里只处理普通刷题。
   */
  const wantStarted = route.query.started === '1' && !isReview.value
  if (wantStarted) started.value = true

  // 刷题要用答案：先取索引，再按当前分类补答案分片。
  // category 为空表示「全部分类」，此时需要全量（用户要跨分类抽题）。
  bank
    .loadIndex()
    .then(() => bank.hydrateCategory(category.value || ''))
    .then(() => build())
    .catch(() => {
      ready.value = true
    })
})

/**
 * 错误态里的「重试」：必须走索引 + 分片路径。
 * 不能再调 bank.retry() —— 那是全量加载，会请求已从部署产物里剔除的
 * questions.json，结果只会 404。
 */
function retryLoad() {
  return bank
    .retryIndex()
    .then(() => bank.hydrateCategory(category.value || ''))
    .then(() => build())
    .catch(() => {})
}

watch([mode, studyMode, category, reviewKind], (next, prev) => {
  if (!bank.questions.length) return
  /**
   * 从复习赛切回普通刷题（`reviewKind` 由有值变空）→ 必须把 started 复位。
   *
   * 踩过：每日一刷答题中点底部「刷题」tab，query 里的 review 被摘掉、
   * watcher 重跑 build() 建出普通队列，但 started 还是 true —— 于是用户
   * 既看不到「选择练习方式」页，又被直接扔进全库第 1 题，
   * 而那一局限时自测连同倒计时被静默丢弃（不弹「退出本轮自测？」）。
   *
   * 普通刷题的语义是「先选练习方式」，所以这里退回选择页。
   * 用 prev/next 比较而不是直接判 !reviewKind：用户在普通刷题里切换
   * mode/studyMode 时 reviewKind 始终为空，不能把那些情况也复位。
   */
  const leftReview = !!prev?.[3] && !next[3]
  if (leftReview) {
    started.value = false
    exited.value = false
    clearPracticeSession()
  }
  // 换分类时要补该分类的答案，否则新队列里的题没有 answer/explanation
  bank
    .hydrateCategory(category.value || '')
    .then(() => build())
    .catch(() => build())
})

// ---------- 定时器管理 ----------

const timers = new Set()

function schedule(fn, ms) {
  const t = setTimeout(() => {
    timers.delete(t)
    fn()
  }, ms)
  timers.add(t)
  return t
}

function clearTimers() {
  timers.forEach((t) => clearTimeout(t))
  timers.clear()
}

// ---------- 导航 ----------

function persistProgress() {
  // 复习赛不写断点：它是一次性题组，下次进来要重新抽
  if (isReview.value) return
  /**
   * mode 兜底：组件卸载时 route.query 可能已被清空（如测试里 router 先失效），
   * 此时 mode.value 会落到默认值，把已存的正确 mode 覆盖掉 —— 下次续刷会因
   * 「模式不一致」而不恢复。所以路由取不到 mode 时，沿用它上次写入的值。
   */
  const rawMode = route.query.mode
  const resolvedMode = PRACTICE_MODES.includes(rawMode)
    ? rawMode
    : (study.progress?.mode ?? mode.value)

  /**
   * 随机模式不写断点。
   *
   * 随机队列每次进入都会重新打乱，按 index 恢复会落到另一道题，续刷没有意义
   * （见 resolveStartIndex 的说明）。这里连断点都不存，是为了避免选择页出现
   * 「上次停在 随机 · 第 N 题」这种点了却回不到原处的误导提示。
   */
  if (resolvedMode === 'random') return

  study.saveProgress({
    mode: resolvedMode,
    studyMode: studyMode.value,
    category: category.value || null,
    index: cursor.value,
  })
}

function goTo(index) {
  if (animating || !total.value) return
  if (index < 0 || index >= total.value) return

  animating = true
  slideDir.value = index > cursor.value ? 'left' : 'right'

  schedule(() => {
    cursor.value = index
    /**
     * 切题后的答案展开状态，三种场景：
     * - **回顾态**（从结果页点进来逐题看）：一律展开。
     *   用户在这一屏就是**专门看解析**的，滑到哪一题都该直接看到答案；
     *   早先这里按 studyMode 走，于是「第一题展开了、滑到第二题又收起」。
     * - 背题模式：每道都直接展开。
     * - 其余（做题中）：收起，先自己答。
     */
    expanded.value = reviewing.value || studyMode.value === 'memorize'
    // 「刚刚移出错题本」只属于上一道题，切题即失效
    justGraduated.value = false
    /**
     * 恢复这题已有的作答，而不是一律清空。
     *
     * 早先这里无条件 resetChoice()，导致「答完 A 进 B、右滑回 A」时
     * A 变成未作答的空题，要重做一遍 —— 用户实际报过的 bug。
     */
    restoreChoice(queue.value[index])
    slideDir.value = ''
    persistProgress()
    // 切题也要更新会话快照，否则刷新会回到旧位置
    savePracticeSession()
    animating = false
  }, 180)
}

/**
 * 按该题在本轮里的作答快照恢复选择题状态。
 *
 * 已答过 → 恢复所选与判定；没答过 → 清空。
 * 简答题没有选项态，走同一函数也只是清空。
 */
function restoreChoice(q) {
  if (!q) {
    resetChoice()
    return
  }
  const snap = roundAnswers.value[q.id]
  if (!snap) {
    resetChoice()
    return
  }
  selected.value = snap.selected ? snap.selected.slice() : []
  submitted.value = true
  passed.value = snap.status === STATUS.KNOW
}

/**
 * 越界提示：已经在第一题还往前滑 / 已经在最后一题还往后滑时，
 * 屏幕中间弹一条「已经是第一题 / 最后一题」。
 *
 * 与详情页共用同一套（`useSwipeBoundaryToast` + `SwipeBoundaryToast`）——
 * 早先只有详情页有提示，刷题页（含每日一刷 / 每日复习）滑到边界静默不动，
 * 用户以为手势失灵。
 */
const { text: boundaryHint, flashFirst, flashLast } = useSwipeBoundaryToast()

function next() {
  if (cursor.value < total.value - 1) {
    goTo(cursor.value + 1)
    return
  }
  // 已经是最后一题：给提示而不是静默不动
  flashLast()
}

function prev() {
  if (cursor.value > 0) {
    goTo(cursor.value - 1)
    return
  }
  // 已经是第一题：给提示而不是静默不动
  flashFirst()
}

/**
 * 本轮用时（秒）。
 *
 * 只在每日一刷展示：自测结果里「用了多久」是有意义的信息
 * （快而准 vs 慢而准，反映的是熟练度不同）。普通刷题不计时。
 *
 * 起点在 build() 里记（队列生成那一刻），终点在 finish() 时冻结 ——
 * 不用响应式计时器，避免每秒重渲染；只在交卷时算一次差值。
 */
const startedAt = ref(0)
const elapsedSec = ref(0)

/** mm:ss */
const elapsedText = computed(() => {
  const s = Math.max(0, elapsedSec.value)
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
})

// ---------- 每日一刷：限时倒计时 ----------

/**
 * 本轮剩余秒数（仅每日一刷有意义）。
 *
 * 与 elapsedSec 的区别：那个是「用了多久」（交卷时算一次差值），
 * 这个是**实时倒计时**，必须每秒跳动。所以用一个独立定时器驱动，
 * 且只在答题中（!finished）运行。
 */
const remainSec = ref(0)
let countdownTimer = null

/** 倒计时是否在跑（只有每日一刷未交卷时） */
const countdownActive = computed(() => isDrill.value && started.value && !finished.value)

/**
 * 倒计时文案 mm:ss。
 * 与用时共用格式化逻辑，避免两处各写一遍补零。
 */
const remainText = computed(() => {
  const s = Math.max(0, remainSec.value)
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
})

/** 剩余不足 1 分钟 → 高亮告警 */
const remainUrgent = computed(() => countdownActive.value && remainSec.value <= 60)

/**
 * 启动倒计时。
 *
 * 用「基准时刻 + 剩余值」而不是「每次 tick 减 1」：
 * 后者在浏览器切后台、定时器被节流时会越走越慢，倒计时就不准了。
 * 这里每次都用 Date.now() 重算，切回前台立即对齐真实时间。
 */
/**
 * 启动倒计时。
 *
 * @param {number} [fromSec] 从多少秒开始（刷新恢复时用快照里的剩余值）。
 *   不传则重置为整轮时长。**恢复时必须传**，否则刷新一次就白送一整轮。
 */
function startCountdown(fromSec) {
  stopCountdown()
  if (!isDrill.value) return
  const startAt = typeof fromSec === 'number' ? Math.max(0, fromSec) : DAILY_DRILL_LIMIT_SEC
  remainSec.value = startAt
  const endAt = Date.now() + startAt * 1000

  countdownTimer = setInterval(() => {
    const left = Math.max(0, Math.round((endAt - Date.now()) / 1000))
    remainSec.value = left
    // 每秒同步剩余时间到快照：刷新时才能接着原来的时钟跑
    savePracticeSession()
    if (left <= 0) {
      stopCountdown()
      // 时间到：自动交卷。已答的照常计分，未答的算错
      if (!finished.value && started.value) {
        timedOut.value = true
        finish()
      }
    }
  }, 1000)
}

function stopCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

// ---------- 每日一刷：刷新不丢快照 ----------

/**
 * 读取会话里的进行中快照。没有 / 损坏 / 不属于当前模式 → null。
 *
 * **普通刷题与每日一刷共用同一套快照**。
 * 早先只有每日一刷存快照，普通刷题刷新后会重新 buildQueue ——
 * 随机模式下就是「换了一批题」，用户抱怨「刷新题目变了」。
 *
 * 恢复条件要严格匹配：mode + studyMode + category + review 全部一致，
 * 否则宁可重抽也不串味。
 *
 * 另外还要校验 `build`（构建标识）：快照里的 `selected` 存的是**选项字母**，
 * 而选项顺序会被洗牌脚本按版本重排 —— 跨版本恢复会把「A」套到另一条文本上，
 * 显示成假的批改结果。详见 `sessionMatchesBuild()` 的注释。
 */
function readPracticeSession() {
  const snap = readSessionJSON(STORAGE_KEYS.PRACTICE_SESSION, null, (v) => {
    return v && typeof v === 'object' && Array.isArray(v.ids) && v.ids.length > 0
  })
  if (!snap) return null
  if (!sessionMatchesBuild(snap, APP_SHA)) return null
  if (snap.review !== reviewKind.value) return null
  if (snap.mode !== mode.value) return null
  if (snap.studyMode !== (isDrill.value ? 'practice' : studyMode.value)) return null
  if ((snap.category || '') !== (category.value || '')) return null
  return snap
}

/**
 * 把当前答题进度写进会话快照。
 *
 * 何时调用：每次作答 / 切题 / 倒计时整秒变化。
 * 频繁写是为了让「刷新」丢的数据尽量少 —— 但 sessionStorage 是纯内存操作，
 * 这点开销可以忽略，不必节流。
 */
function savePracticeSession() {
  // 已主动退出：不再写快照（否则 build 重跑会把刚清掉的写回来）
  if (exited.value) return
  // 交卷后不再保存：成绩单不该能被「刷新回来继续答题」
  if (finished.value || !started.value || !queue.value.length) return
  // 没真正开始答题（还在选择页）时不存
  if (!isReview.value && !started.value) return
  writeSessionJSON(STORAGE_KEYS.PRACTICE_SESSION, {
    // 构建标识：读取时据此判断快照是否跨版本（跨版本丢弃，见 readPracticeSession）
    build: APP_SHA,
    review: reviewKind.value,
    mode: mode.value,
    studyMode: isDrill.value ? 'practice' : studyMode.value,
    category: category.value,
    ids: queue.value.map((q) => q.id),
    cursor: cursor.value,
    roundAnswers: roundAnswers.value,
    startedAt: startedAt.value,
    elapsedSec: elapsedSec.value,
    remainSec: remainSec.value,
  })
}

/** 清掉快照（交卷 / 正常退出时） */
function clearPracticeSession() {
  removeSessionJSON(STORAGE_KEYS.PRACTICE_SESSION)
}

function finish() {
  finished.value = true
  cursor.value = Math.max(0, total.value - 1)
  // 交卷即停表：倒计时和「用时」都不该再走
  stopCountdown()
  // 冻结用时（只在计时已开始时有意义）
  if (startedAt.value) {
    elapsedSec.value = Math.round((Date.now() - startedAt.value) / 1000)
  }
  /**
   * 交卷即清快照。
   *
   * 快照存在的意义是「刷新后能接着答」；已经交卷的轮次不该被恢复，
   * 否则刷新会回到答题态、还能改答案，成绩单就失去意义了。
   */
  clearPracticeSession()
  persistProgress()
}

// ---------- 简答题自评 ----------

function mark(s) {
  const q = current.value
  if (!q) return
  // 接住「本次是否毕业」，供下方提示使用（roadmap #9）
  const res = s === STATUS.KNOW ? study.markKnow(q.id) : study.markUnknown(q.id)
  justGraduated.value = !!res?.graduated
  // 简答题没有选项，selected 保持空
  roundAnswers.value = { ...roundAnswers.value, [q.id]: { status: s, selected: [] } }

  if (cursor.value >= total.value - 1) {
    finish()
    return
  }
  schedule(() => {
    if (!finished.value) goTo(cursor.value + 1)
  }, 160)
}

// ---------- 选择题作答 ----------

function onSelect(key) {
  if (submitted.value || !current.value) return
  if (multiple.value) {
    selected.value = toggleOption(selected.value, key)
  } else {
    const res = answerSingle(current.value, key)
    selected.value = res.selected
    commitResult(res.passed)
  }
}

function submitMultiple() {
  if (!selected.value.length || !current.value) return
  commitResult(judgeChoice(current.value, selected.value))
}

function commitResult(isPassed) {
  const q = current.value
  if (!q) return

  passed.value = isPassed
  submitted.value = true
  /**
   * **答完就展开答案区**（2026-11 修复）。
   *
   * 早先这里没设 `expanded`，于是答完题落在「解析自动显示」那个临时分支里
   * （`v-if="submitted && !expanded"` 的 `.explain`）；
   * 用户再点一次「看答案」，又在 `.answer` 块里把**同一份解析再渲染一遍** ——
   * 界面上出现两个解析块，看起来像多了一个页面（用户反馈「又多做一个页面」）。
   *
   * 现在答完直接 `expanded = true`：答案区立即展开，
   * 走的是同一个 `.answer` 容器，只有一份解析。
   */
  expanded.value = true

  const s = resultToStatus(isPassed)
  // 接住「本次是否毕业」，供下方提示使用（roadmap #9）
  const res = s === STATUS.KNOW ? study.markKnow(q.id) : study.markUnknown(q.id)
  justGraduated.value = !!res?.graduated
  // 连所选的键一起存：回到这题时要原样恢复「当时选了哪几个」
  roundAnswers.value = {
    ...roundAnswers.value,
    [q.id]: { status: s, selected: selected.value.slice() },
  }
  // 每答一题就落快照：刷新后能接着答，而不是从头再来
  savePracticeSession()

  /**
   * 判定后**停在本题**，不自动翻页。
   *
   * 早期版本在判定 1.4 秒后自动进入下一题，本意是「刷得快」，
   * 但用户反馈：「判断对错后不要自动进入下一题，不然我看不了解析，怎么学习呢」——
   * 选择题的价值就在解析里（为什么错、正确答案为什么对），
   * 1.4 秒连滚动到解析都不够。学习场景优先，速度让位。
   *
   * 现在由用户自己看完解析点「下一题 →」（或左滑 / →键）前进。
   */
}

/** 选择题「下一题」手动跳过等待 */
function continueNext() {
  clearTimers()
  if (cursor.value >= total.value - 1) finish()
  else goTo(cursor.value + 1)
}

// ---------- 其它 ----------

function toggleFavorite() {
  if (current.value) study.toggleFavorite(current.value.id)
}

function toggleAnswer() {
  expanded.value = !expanded.value
}

// ---------- 结果页的逐题回顾 ----------

/** 该题在本轮的正确/错误标记（未答返回空串） */
function markTextOf(q) {
  const snap = q ? roundAnswers.value[q.id] : null
  if (!snap) return '—'
  return snap.status === STATUS.KNOW ? '✓' : '✕'
}

function markClassOf(q) {
  const snap = q ? roundAnswers.value[q.id] : null
  if (!snap) return 'rl__mark--none'
  return snap.status === STATUS.KNOW ? 'rl__mark--ok' : 'rl__mark--bad'
}

/**
 * 从结果页点进某一题查看解析。
 *
 * 此时 finished 已经是 true，但要看解析必须回到题卡状态 ——
 * 所以先退出结果态，再把 cursor 定位到该题。
 * 不重做整轮（roundAnswers 保留），用户看完可以再回结果页按钮。
 *
 * **答案区默认展开**（2026-12 修复）：
 * 入口文案写的就是「逐题回顾（点任意题查看解析）」——
 * 用户点进来是为了**看解析**，结果落地后还要再点一次「看答案」，
 * 等于把刚承诺的动作又收回去一次（用户明确反馈过）。
 *
 * 这也和 `commitResult()` 的约定一致：那里的注释写着
 * 「答完就展开答案区」，回顾是答题的延续，不该反过来折叠。
 */
function goToFromResult(index) {
  finished.value = false
  reviewing.value = true
  cursor.value = index
  expanded.value = true
  restoreChoice(queue.value[index])
}

/** 回顾完回到结果页 */
function backToResult() {
  reviewing.value = false
  finished.value = true
}

function restart() {
  roundAnswers.value = {}
  finished.value = false
  cursor.value = 0
  expanded.value = false
  // 新一轮开始，清掉上一轮的超时标记
  timedOut.value = false
  resetChoice()

  // 复习赛：重新抽一批（不是重放同一批，那样第二遍就记住答案了）
  if (isReview.value) {
    /**
     * **必须先清快照再 build()**。
     *
     * build() 现在会优先从会话快照恢复（为了「刷新不丢」），
     * 如果这里不清，点「再来一轮」会恢复上一轮的题组 ——
     * 等于「再考一次」变成了「重看一遍原题」，与需求正好相反。
     */
    clearPracticeSession()
    build()
    return
  }

  study.clearProgress()
  persistProgress()
  if (mode.value === 'random') build()
}

function switchMode(nextMode) {
  if (mode.value === nextMode) return
  study.clearProgress()
  router.replace({ path: '/practice', query: { ...route.query, mode: nextMode } })
}

/** 切换练习模式（刷题 / 背题）：清掉旧进度并按新模式重建队列 */
function switchStudyMode(nextStudyMode) {
  if (studyMode.value === nextStudyMode) return
  study.clearProgress()
  // 先按新模式决定答案展开态，避免路由切换那一瞬还是旧状态
  expanded.value = nextStudyMode === 'memorize'
  router.replace({ path: '/practice', query: { ...route.query, studyMode: nextStudyMode } })
}

// ---------- 键盘 ----------

function onKeydown(e) {
  if (!ready.value || finished.value || !current.value) return
  const tag = (e.target?.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea') return

  /**
   * 左右方向键对**两种题型都有效**（等价于左右滑动切题）。
   *
   * 早先这两个键只在简答题分支里处理，选择题分支只认 A–D / Enter ——
   * 于是做题模式（包括每日一刷）里按 ← 回上一题完全没反应。
   * 滑动手势一直是通的，键盘却不通，属于遗漏。
   */
  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    prev()
    return
  }
  if (e.key === 'ArrowRight') {
    e.preventDefault()
    next()
    return
  }

  if (short.value) {
    if (e.key === ' ') {
      e.preventDefault()
      toggleAnswer()
    } else if (e.key === '1') {
      e.preventDefault()
      mark(STATUS.UNKNOWN)
    } else if (e.key === '2') {
      e.preventDefault()
      mark(STATUS.KNOW)
    }
    return
  }

  // 选择题：A-D 选择、Enter 提交多选
  const key = e.key.toUpperCase()
  const optionKeys = (current.value.options || []).map((o) => o.key)
  if (optionKeys.includes(key)) {
    e.preventDefault()
    onSelect(key)
  } else if (e.key === 'Enter' && multiple.value && !submitted.value) {
    e.preventDefault()
    submitMultiple()
  } else if (e.key === 'ArrowRight' && submitted.value) {
    e.preventDefault()
    continueNext()
  }
}

// ---------- 滑动手势 ----------

const stageRef = ref(null)

/**
 * 左右滑动切题。
 *
 * 绑定的骨架（watch 舞台元素 / 变更后重绑 / 卸载解绑）抽在 `useStageSwipe` 里，
 * 与详情页共用同一份 —— 早先两边各写一遍，只有回调内容不同。
 *
 * `sources` 传 `queue` 和 `finished`：换一批题（切模式 / 重开）时舞台元素没变，
 * 只靠 stageRef 的 watch 触发不到重绑；`finished` 则要保证答完后手势立即失效。
 */
useStageSwipe(stageRef, {
  ready: () => !finished.value && !!current.value,
  onLeft: () => next(),
  onRight: () => prev(),
  sources: [queue, finished],
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimers()
  // 倒计时是 interval，必须显式清理，否则组件卸载后仍在跑
  stopCountdown()
  if (total.value) persistProgress()
})

/**
 * 顶栏分段控件的选项：顺序 / 随机（决定队列顺序）。
 *
 * 题型（选择/简答）**不在这里** —— 那是右侧那个做题/背题按钮的事：
 * 做题模式只出选择题、背题模式只出简答题。两者是不同维度，
 * 各有各的控件，不能互换位置。
 */
const modeOptions = computed(() =>
  PRACTICE_MODES.filter((m) => m !== 'wrong').map((m) => ({
    value: m,
    label: m === 'random' ? '随机' : '顺序',
  }))
)

/** 练习模式选项（刷题 / 背题），带说明文案 */
const studyModeOptions = computed(() =>
  STUDY_MODES.map((m) => ({
    value: m,
    label: STUDY_MODE_LABEL[m],
    desc: STUDY_MODE_DESC[m],
  }))
)

/** 当前练习模式下的题量提示（显示在「题目顺序」那一行右侧） */
const queueHint = computed(() => {
  if (!total.value) return '没有符合条件的题目'
  return `本次 ${total.value} 题`
})

/**
 * 上次进度（只在选择页展示，让用户知道继续会接上）。
 *
 * 随机模式的进度一律不展示：随机队列每次重排，按位置「继续」会打开另一道题，
 * 这条提示会变成「点了却回不到原处」的误导。新代码已不再写随机断点，
 * 这里额外过滤是为了兼容升级前留下的旧记录。
 */
const progressInfo = computed(() =>
  study.progress?.mode === 'random' ? null : describeProgress(study.progress),
)

/**
 * 是否弹出「专项模式 → 选分类」弹窗。
 *
 * 纯内存状态，不写 URL：它只是点「专项模式」之后的一个中间步骤，
 * 刷新后回到「选择练习方式」是合理的（此时还没开始刷题，没有东西会丢）。
 */
const pickingCategory = ref(false)

/** 弹窗里选中的分类（点「确定」才真正进入，选错了还能改） */
const pickDraft = ref('')

/**
 * 专项模式的分类列表（带题量）。
 *
 * 以 `CATEGORIES` 枚举顺序为准，只列题库里真的有题的分类 ——
 * 点进去空队列比列表里少一项更让人困惑。
 * 题量显示的是**该分类全部题**，不按题型拆：专项模式进去之后
 * 还能在做题/背题之间切，选之前不需要先决定刷哪种。
 */
const categoryOptions = computed(() => {
  const counts = {}
  bank.questions.forEach((q) => {
    counts[q.category] = (counts[q.category] || 0) + 1
  })
  return CATEGORIES.filter((c) => counts[c]).map((name) => ({ name, count: counts[name] }))
})

/** 打开弹窗时默认为空，不预选任何分类 —— 预选会让人以为已经选好了 */
function openPick() {
  pickDraft.value = ''
  pickingCategory.value = true
}

/** 取消：直接关弹窗，仍停在「选择练习方式」页 */
function cancelPick() {
  pickingCategory.value = false
  pickDraft.value = ''
}

/** 确认：带着选中的分类进入专项模式 */
function confirmSpecial() {
  if (!pickDraft.value) return
  startSpecial(pickDraft.value)
}

/**
 * 进入专项模式：锁定分类并开始答题。
 *
 * 写进 URL 的只有「哪个分类 + 这是专项模式」，顺序和题型也一并给默认值：
 * - `mode=random`：进分类默认随机（进去后仍可切顺序）
 * - `studyMode=practice`：默认选择题（进去后仍可切简答）
 */
function startSpecial(name) {
  if (!name) return
  pickingCategory.value = false
  pickDraft.value = ''
  started.value = true
  exited.value = false
  study.clearProgress()
  router.replace({
    path: '/practice',
    query: {
      ...route.query,
      special: '1',
      category: name,
      mode: SPECIAL_MODE.defaultOrder,
      studyMode: SPECIAL_MODE.defaultStudyMode,
      started: '1',
    },
  })
}

/** 选定练习方式并开始 */
function startStudy(next) {
  started.value = true
  // 重新开始答题：解除「已退出」封锁
  exited.value = false
  /**
   * 从专项模式的分类选择进来 → 清掉专项标记。
   *
   * 选择页上点「做题 / 背题」的语义是「刷全库」，若还留着 `special=1`，
   * 顶栏会继续显示分类专项的题型分段、队列也仍被限制在旧分类里。
   */
  if (route.query.special === '1') {
    const { special, category: _c, ...rest } = route.query
    router.replace({ path: '/practice', query: { ...rest, started: '1' } })
    return
  }
  /**
   * 把「已开始答题」写进 URL。
   *
   * started 只存在内存里，刷新就复位 → 页面回落到「选择练习方式」，
   * 用户抱怨「刷题页一刷新就退回选模式」。写进 URL 后刷新能读回来。
   */
  if (route.query.started !== '1') {
    router.replace({ path: '/practice', query: { ...route.query, started: '1' } })
  }
  if (studyMode.value !== next) {
    switchStudyMode(next)
  } else {
    // 同一模式：直接在当前队列上恢复/继续
    build()
    persistProgress()
  }
}

/**
 * 返回「选择练习方式」页。
 *
 * 不是退出 App、也不是跳题库：刷题页本身有两个阶段（选模式 / 刷题），
 * 返回箭头就应该是「退回上一个阶段」，和用户在浏览器里点后退的预期一致。
 */
/**
 * 退出确认：每日一刷答题中按返回，要先问一句。
 *
 * 为什么只有每日一刷需要：
 * - 它是**限时自测**，退出即整轮作废（快照也会被清），代价比普通刷题大；
 * - 普通刷题是「练」，随时退出没有损失，不需要多一层打扰。
 *
 * 交卷后（finished）也不弹：那时退出已经没有损失。
 */
const confirmExit = ref(false)

/**
 * 已主动退出的标记。
 *
 * doExit() 会先清快照，但紧接着的 router.replace 会触发 build() 重跑，
 * 而 build() 结尾会 savePracticeSession() —— 于是刚清掉的快照又被写回来
 * （里面是重抽的新队列），刷新后又能「恢复」出一轮本不该存在的数据。
 * 这个标记让 save 在退出后彻底闭嘴，直到用户重新点「做题/背题」开始新一轮。
 */
const exited = ref(false)

function backToPicker() {
  // 每日一刷答题中：先弹页内确认（不用 window.confirm —— 微信/部分安卓 WebView
  // 会静默返回 false，表现为「点了没反应」）
  if (isDrill.value && started.value && !finished.value) {
    confirmExit.value = true
    return
  }
  doExit()
}

/**
 * 「这次离开是我放行的」标记 —— 给路由守卫看的。
 *
 * 没有它会出现死循环：用户点「确定退出」→ doExit() 发起导航 →
 * 守卫又看到「限时自测进行中」把它拦下 → 弹框重新出现，永远退不出去。
 * （实测确认过：加守卫后「确定退出」会原地不动，URL 仍停在 /practice。）
 *
 * 所以放行必须**显式**声明，而不是靠 confirmExit 这个 UI 状态去猜 ——
 * 那个 ref 在按钮点完之后已经变回 false，分不出「用户点了确定」
 * 和「用户还没决定」。
 */
let allowLeave = false

/** 用户点「确定退出」：清掉快照再离开，避免下次进来又恢复这一轮 */
function confirmExitYes() {
  confirmExit.value = false
  allowLeave = true
  clearPracticeSession()
  doExit()
}

function confirmExitNo() {
  confirmExit.value = false
}

/**
 * 路由离开守卫 —— 拦住**手势返回 / 浏览器后退 / 安卓物理返回键**。
 *
 * ## 为什么必须有它
 *
 * 用户反馈：每日一刷答题中从屏幕侧边滑动返回，会直接退出，
 * 完全不弹「退出本轮自测？」。原因是 `backToPicker()` 只绑在页内那个
 * 返回按钮上，而手势返回走的是**浏览器历史栈** —— 它压根不经过组件里的
 * 任何函数，直接命中 `popstate`，页面就被切走了。
 *
 * 页内按钮和手势返回是同一个语义（「我要离开这一页」），
 * 所以必须收拢到**同一个拦截点**。路由守卫正好是这个点：
 * 它同时覆盖编程式导航（router.push/back）、浏览器后退和手势返回。
 *
 * ## 为什么不只听 popstate
 *
 * 单独监听 `popstate` 只能知道「历史退了」，拦不住它 —— 页面已经切走了。
 * 守卫能在导航**提交前**拦下，是唯一能「不离开」的位置。
 *
 * ## 为什么不用 beforeunload
 *
 * `beforeunload` 管的是「关闭标签页/刷新」，且浏览器不允许自定义文案；
 * 而这里要拦的是**应用内路由**，两者不是一回事。
 *
 * ## 普通刷题为什么不拦
 *
 * 用户说「其他页面似乎有一样的问题」，但排查后发现：只有**限时自测**
 * 退出才有损失（整轮作废）。普通刷题随时退出都可以，加一层确认
 * 反而变成打扰 —— 这与页内返回按钮的既有判断保持一致（见 backToPicker）。
 */
onBeforeRouteLeave(() => {
  /**
   * 用户已经确认过退出（点了「确定退出」）→ 放行。
   *
   * 这个判断必须在最前面：否则 doExit() 发起的那次导航会被重新拦下，
   * 弹框再次出现，用户永远退不出去（实测踩过）。
   * 放行后立刻清掉标记，避免影响下一次真正的拦截。
   */
  if (allowLeave) {
    allowLeave = false
    return true
  }
  /**
   * 只在「限时自测进行中」拦：每日一刷 / 错题重练这类会作废整轮的。
   *
   * 与 backToPicker 用同一个条件 —— 页内按钮和手势返回必须表现一致，
   * 否则用户会觉得「有时候问有时候不问」。
   */
  if (!(isDrill.value && started.value && !finished.value)) return true
  if (confirmExit.value) {
    // 已经弹着了（用户连点两次返回）：别再叠一层，直接取消这次导航
    return false
  }
  /**
   * 返回 false 取消这次导航，用户留在答题页，同时把确认框弹出来。
   *
   * 这是关键：vue-router 在 popstate 时收到 false 会把历史回滚
   * （内部用 history.go 补回那一步），所以用户看到的是
   * 「页面没动 + 弹了个框」，正是要的效果。不需要我们手动 go(1)。
   */
  confirmExit.value = true
  return false
})

/**
 * 成绩单页的两个动作：再来一轮 / 退出。
 *
 * ## 为什么不用模板里的 `router.push(...)`
 *
 * 早先这里是内联 `@click="isReview || isDrill ? router.push('/') : router.push('/me')"`。
 * 考试退出走 push 会重演 doExit 踩过的那个坑：把 `/practice?review=...`
 * 留在历史栈里，用户之后按返回又弹回这场已经考完的试。
 * 同理，普通刷题结算页的「看掌握情况」回 /me 也是**离开当前这一轮**，
 * 同样不该留副本 —— 只是它不带限时状态，危害小得多。
 */
function exitFromResult() {
  if (isReview.value || isDrill.value) {
    exited.value = true
    clearPracticeSession()
    router.replace('/')
    return
  }
  router.replace('/me')
}

/** 真正的退出动作 */
function doExit() {
  // 复习赛没有「选择练习方式」这一步，返回应当是退出到首页
  if (isReview.value) {
    exited.value = true
    clearPracticeSession()
    /**
     * 必须用 replace，不能 push。
     *
     * 踩过：每日一刷答题中退出 → push('/') 把 `/practice?review=dailyDrill`
     * **留在了历史栈里**。之后从首页点「刷题」tab（tab 是 replace，不压新条目，
     * 于是新记录继承了这条 back 指针）进任意模式，按一次返回就退回那局每日一刷
     * ——用户看到的是「进哪个模式，返回一下都跳去每日一刷，再返才退出」。
     *
     * replace 把当前这条 `/practice?review=...` 原地换成 `/`，
     * 历史里不再残留任何指向复习赛答题态的条目。
     */
    router.replace('/')
    return
  }
  started.value = false
  exited.value = true
  // 先清快照，再改路由 —— 顺序反了的话 build 重跑会把旧的写回来
  clearPracticeSession()
  resumeToast.value = ''
  clearTimeout(resumeTimer)
  /**
   * 回到「选择练习方式」时要从 URL 里摘掉 started。
   * 否则用户刷新一下又被送回答题态，等于「退不出去」。
   *
   * 专项标记和它的分类也要一并摘掉：那两者只在「正在刷专项」时有意义，
   * 退回选择页还留着的话，用户之后点「做题模式」会被 startStudy 当成
   * 「还在专项里」而继续锁在旧分类上。
   */
  if (route.query.started === '1' || route.query.special === '1' || route.query.category) {
    const next = { ...route.query }
    delete next.started
    delete next.special
    delete next.category
    router.replace({ path: '/practice', query: next })
  }
}

const headerTitle = computed(() => {
  /**
   * 复习赛（考试）页头的标题。
   *
   * 答题中用的是上面那个带倒计时的 `ptop` 顶栏，会显示 `reviewTitle`；
   * 但**成绩单页**走的是这边这个普通 `AppHeader`，早先没有这一支，
   * 于是「测试结果」挂在一个写着「刷题」的页头下面 —— 用户做完一场考试，
   * 抬头看到「刷题」，等于告诉他刚才那局就是刷题页。
   */
  if (isReview.value && meta.value) return meta.value.title({ category: category.value })
  return category.value ? category.value : '刷题'
})

/**
 * 复习赛的顶栏标题。
 *
 * 从 `REVIEW_META` 查（薄弱项要把分类名拼进去，所以传上下文）。
 * 不是复习赛时 `meta` 为 null，此时模板不会渲染这个标题，
 * 这里返回空串只是兜底 —— 不硬塞「每日一刷」，否则普通刷题会显示错标题。
 */
const reviewTitle = computed(() =>
  meta.value ? meta.value.title({ category: category.value }) : ''
)

/**
 * 空态文案：复习赛和普通刷题的原因不一样，提示也要分开。
 *
 * 每种复习赛「为什么抽不出题」是它的固有属性，查表即可：
 * 「错题本是空的」和「题库还没有题」是完全不同的意思，
 * 说错了用户会以为题库加载失败。
 */
const emptyTitle = computed(() => {
  if (meta.value) return meta.value.emptyTitle
  return mode.value === 'wrong' ? '暂无错题' : '该分类下暂无题目'
})

const emptyDesc = computed(() => {
  if (meta.value) return meta.value.emptyDesc
  if (mode.value === 'wrong') {
    return `答错的选择题会自动进入错题本；之后任意方式连对 ${WRONG_CLEAR_STREAK} 次自动移出。`
  }
  // 做题模式只含选择题、背题模式只含简答题，空态要说清是「这个模式的题型没了」，
  // 否则用户会以为整个分类没题。
  return studyMode.value === 'memorize'
    ? '该分类下没有简答题，试试做题模式或换一个分类。'
    : '该分类下没有选择题，试试背题模式或换一个分类。'
})
</script>

<template>
  <div class="page practice page--fill">
    <!--
      刷题中的紧凑顶栏（44px）。

      布局：左「返回」· 中进度 + 进度条 · 右模式切换；题目顺序做成中段的分段胶囊。
      返回 = 回到「选择练习方式」页（不是回题库，也不是退出 App）。
      复习赛没有选择页，返回直接回首页，顶栏也换成标题 + 进度（不需要顺序切换）。
    -->
    <header v-if="started && !finished" class="ptop" :class="{ 'ptop--review': isReview }">
      <button
        class="ptop__back"
        :aria-label="isReview ? '返回首页' : '返回选择练习方式'"
        @click="backToPicker"
      >
        <!-- 标准返回箭头：横线 + 箭头头。比单个 chevron 更像「返回」，
             视觉重量也能压住右侧的块状元素，不再显得孤立突兀 -->
        <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
          <path
            d="M20 12H5M11 6l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      <!-- 复习赛：显示标题，不做顺序/模式切换（这批题是抽出来的，改顺序没意义） -->
      <span v-if="isReview" class="ptop__review-title">{{ reviewTitle }}</span>

      <div class="ptop__center">
        <span class="ptop__count">{{ progressText }}</span>
        <div
          class="ptop__bar"
          role="progressbar"
          :aria-valuenow="answeredCount"
          :aria-valuemin="0"
          :aria-valuemax="total"
        >
          <div class="ptop__fill" :style="{ width: total ? (answeredCount / total) * 100 + '%' : '0%' }" />
        </div>
      </div>

      <!-- 题目顺序：分段胶囊（当前项高亮）。复习赛不显示 -->
      <div v-if="!isReview" class="ptop__seg" role="radiogroup" aria-label="题目顺序">
        <button
          v-for="opt in modeOptions"
          :key="opt.value"
          class="ptop__seg-item"
          :class="{ 'ptop__seg-item--on': mode === opt.value }"
          role="radio"
          :aria-checked="mode === opt.value"
          @click="switchMode(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>

      <!-- 模式切换：点一下切到另一种练习方式（做题↔背题，即选择↔简答）。复习赛不显示 -->
      <button
        v-if="!isReview"
        class="practice__mode-btn practice__mode-btn--compact"
        :class="`practice__mode-btn--${studyMode}`"
        :aria-label="`当前${STUDY_MODE_LABEL[studyMode]}，点击切换`"
        :title="`点击切换到${STUDY_MODE_LABEL[studyMode === 'practice' ? 'memorize' : 'practice']}`"
        @click="switchStudyMode(studyMode === 'practice' ? 'memorize' : 'practice')"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            v-if="studyMode === 'practice'"
            d="M13 3 5 14h5l-1 7 8-11h-5l1-7z"
            fill="currentColor"
          />
          <path
            v-else
            d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5v-13zM14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14V4z"
            fill="currentColor"
          />
        </svg>
        <span class="practice__mode-text">{{ STUDY_MODE_LABEL[studyMode] }}</span>
      </button>

      <!--
        每日一刷的倒计时：放在顶栏**最右端**。
        它是「限时」这件事的唯一提示，需要一眼能看到；
        复习赛本身没有顺序胶囊和模式切换，右侧正好留出位置。
        剩余 ≤1 分钟转告警色。
      -->
      <span
        v-if="countdownActive"
        class="ptop__countdown"
        :class="{ 'ptop__countdown--urgent': remainUrgent }"
        role="timer"
        :aria-label="`剩余时间 ${remainText}`"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M12 7.5V12l3 1.8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        {{ remainText }}
      </span>
    </header>

    <AppHeader v-else :title="headerTitle" :back="false" />

    <!-- 选择页：三个居中按钮，选定后才进入刷题 -->
    <section v-if="!started && !finished" class="picker">
      <h1 class="picker__title">选择练习方式</h1>
      <p class="picker__tip muted">
        做题 / 背题按题型刷全库，专项模式只刷你选中的那个分类
      </p>

      <button class="picker__btn picker__btn--practice" @click="startStudy('practice')">
        <span class="picker__icon picker__icon--practice" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24">
            <path d="M13 3 5 14h5l-1 7 8-11h-5l1-7z" fill="currentColor" />
          </svg>
        </span>
        <span class="picker__body">
          <span class="picker__name">{{ STUDY_MODE_LABEL.practice }}</span>
          <span class="picker__desc">{{ STUDY_MODE_DESC.practice }}</span>
        </span>
      </button>

      <button class="picker__btn picker__btn--memorize" @click="startStudy('memorize')">
        <span class="picker__icon picker__icon--memorize" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24">
            <path
              d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5v-13zM14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14V4z"
              fill="currentColor"
            />
          </svg>
        </span>
        <span class="picker__body">
          <span class="picker__name">{{ STUDY_MODE_LABEL.memorize }}</span>
          <span class="picker__desc">{{ STUDY_MODE_DESC.memorize }}</span>
        </span>
      </button>

      <!-- 专项模式：弹出选分类弹窗，点「确定」再进刷题 -->
      <button class="picker__btn picker__btn--special" @click="openPick">
        <span class="picker__icon picker__icon--special" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24">
            <path
              d="M4 5.5h7v5H4v-5zm0 8h7v5H4v-5zM13 5.5h7v5h-7v-5zm0 8h7v5h-7v-5z"
              fill="currentColor"
              opacity=".9"
            />
          </svg>
        </span>
        <span class="picker__body">
          <span class="picker__name">专项模式</span>
          <span class="picker__desc">只刷一个分类 · 顺序随机自选 · 做题背题自选</span>
        </span>
      </button>

      <p v-if="progressInfo" class="picker__resume muted">
        上次停在 {{ progressInfo.studyModeLabel }} · {{ progressInfo.category }} ·
        {{ progressInfo.positionText }}
      </p>
    </section>

    <!--
      专项模式的分类选择弹窗。
      做成弹窗而不是独立一屏：它只是「点专项模式」这个动作的下一步，
      不该把用户带离选择页 —— 后悔时点遮罩或「取消」就还在原地。
      分类多（32 个）所以中间区域给固定最大高度 + 内部滚动，
      标题栏和底部按钮始终可见，不会滚到找不着「确认」。
    -->
    <div
      v-if="pickingCategory && !started"
      class="catmask"
      role="dialog"
      aria-modal="true"
      aria-labelledby="catmask-title"
      @click.self="cancelPick"
    >
      <div class="catbox">
        <div class="catbox__head">
          <h2 id="catmask-title" class="catbox__title">选择分类</h2>
          <p class="catbox__desc">只刷选中的这个分类，进去后可切顺序/随机和做题/背题</p>
        </div>

        <div class="cat-grid">
          <button
            v-for="c in categoryOptions"
            :key="c.name"
            class="cat-chip"
            :class="{ 'cat-chip--on': pickDraft === c.name }"
            :style="{ '--chip-hue': categoryColor(c.name) }"
            :aria-pressed="pickDraft === c.name"
            @click="pickDraft = c.name"
          >
            <span class="cat-chip__dot" aria-hidden="true" />
            <span class="cat-chip__name">{{ c.name }}</span>
            <span class="cat-chip__count">{{ c.count }}</span>
          </button>
        </div>

        <div class="catbox__actions">
          <button class="btn btn--ghost" @click="cancelPick">取消</button>
          <!-- 没选分类时禁用：确认后要立刻进答题态，空选中没有可进的题池 -->
          <button class="btn btn--primary" :disabled="!pickDraft" @click="confirmSpecial">
            确定
          </button>
        </div>
      </div>
    </div>

    <!-- 刷题中：只在 started 之后渲染 -->
    <template v-if="started">
    <!-- 注意：题目顺序、进度条都收进了顶部 ptop 栏，这里不再单独占行 -->
    <!-- 「续刷」提示改为浮层，2 秒后自动消失，不占常驻高度 -->
    <Transition name="toast">
      <div v-if="resumeToast && !finished" class="resume-toast" role="status">{{ resumeToast }}</div>
    </Transition>

    <!--
      退出确认（仅每日一刷答题中）。
      页内对话框而不是 window.confirm：微信内置浏览器 / 部分安卓 WebView 下
      confirm 会静默返回 false，表现为「点了完全没反应」。
    -->
    <div v-if="confirmExit" class="exit-mask" role="alertdialog" aria-modal="true">
      <div class="exit-box">
        <div class="exit-box__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22">
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
            <path
              d="M12 7.6v5.2M12 16.2v.6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
        </div>

        <p class="exit-box__title">退出本轮自测？</p>
        <p class="exit-box__desc">退出后本轮成绩作废，需要重新开始。</p>

        <!-- 进度与剩余时间做成两个小指标，比塞进一句话里好读 -->
        <div class="exit-box__stats">
          <div class="exit-box__stat">
            <span class="exit-box__stat-num">{{ answeredCount }}<span class="exit-box__stat-slash">/</span>{{ total }}</span>
            <span class="exit-box__stat-label">已答</span>
          </div>
          <div class="exit-box__stat">
            <span class="exit-box__stat-num">{{ remainText }}</span>
            <span class="exit-box__stat-label">剩余</span>
          </div>
        </div>

        <div class="exit-box__actions">
          <!-- 主操作是「继续答题」：退出是破坏性的次要动作，不给它主色 -->
          <button class="btn btn--primary" @click="confirmExitNo">继续答题</button>
          <button class="btn btn--danger-outline" @click="confirmExitYes">确定退出</button>
        </div>
      </div>
    </div>


    <!-- loading -->
    <div v-if="!ready || bank.loading" class="skeleton card" aria-busy="true" />

    <EmptyState
      v-else-if="bank.error"
      variant="error"
      title="题库加载失败"
      :desc="retryHint"
      action="重试"
      :action-disabled="bank.inCooldown"
      @action="retryLoad"
    />

    <EmptyState
      v-else-if="!total"
      variant="wrong"
      :title="emptyTitle"
      :desc="emptyDesc"
      action="去题库"
      @action="router.push('/bank')"
    />

    <!-- 完成小结 -->
    <section v-else-if="finished" class="done card">
      <!--
        每日一刷：贴合「测试结果」的三栏样式（正确率 / 答对题数 / 用时）。
        其他模式保留原来的环形图（它们不是考试，不需要这种成绩单感）。
      -->
      <template v-if="isDrill">
        <h2 class="done__title">🏆 测试结果</h2>

        <!-- 超时交卷要标出来：否则用户会以为「我做完了只是错得多」 -->
        <p v-if="timedOut" class="done__timeout">⏰ 时间到，已自动交卷（未答的题按错计）</p>

        <div class="score">
          <div class="score__cell">
            <strong class="score__num">{{ roundSummary.knowRate }}<span class="score__pct">%</span></strong>
            <span class="score__label">正确率</span>
          </div>
          <div class="score__div" aria-hidden="true" />
          <div class="score__cell">
            <strong class="score__num">{{ roundSummary.know }}/{{ roundSummary.total }}</strong>
            <span class="score__label">答对题数</span>
          </div>
          <div class="score__div" aria-hidden="true" />
          <div class="score__cell">
            <strong class="score__num">{{ elapsedText }}</strong>
            <span class="score__label">用时</span>
          </div>
        </div>

        <div class="drill">
          <p class="drill__score">
            <span class="drill__level">{{ drill.level }}</span>
          </p>
          <p class="drill__advice">{{ drill.advice }}</p>
        </div>
      </template>

      <template v-else>
        <Ring :percent="roundSummary.knowRate" :size="96" label="掌握" />
        <h2 class="done__title">{{ isReview ? `${reviewTitle}完成` : '本轮完成' }}</h2>
        <p class="done__desc">
          共 {{ roundSummary.total }} 题 · 对 <strong class="ok">{{ roundSummary.know }}</strong> ·
          错 <strong class="bad">{{ roundSummary.unknown }}</strong>
        </p>
      </template>

      <!-- 逐题回顾：点任意一行回到该题查看解析（交卷后已解锁） -->
      <div class="review-list">
        <p class="review-list__title">逐题回顾（点任意题查看解析）</p>
        <ol class="review-list__items">
          <li v-for="(q, i) in queue" :key="q.id">
            <button class="rl__row" @click="goToFromResult(i)">
              <span class="rl__no">{{ i + 1 }}</span>
              <span class="rl__mark" :class="markClassOf(q)">{{ markTextOf(q) }}</span>
              <span class="rl__q">{{ truncate(q.question, 28) }}</span>
              <span class="rl__arrow" aria-hidden="true">›</span>
            </button>
          </li>
        </ol>
      </div>

      <div class="done__actions">
        <button class="btn btn--plain" @click="restart">
          {{ isDrill ? '再来一轮' : isReview ? '再来一批' : '再来一轮' }}
        </button>
        <!--
          退出考试必须用 replace，不能用 push。
          与 doExit() 同一个理由：push('/') 会把 `/practice?review=...`
          留在历史栈，之后按返回会弹回这场已经结束的考试。
        -->
        <button class="btn btn--primary" @click="exitFromResult">
          {{ isReview || isDrill ? '退出' : '看掌握情况' }}
        </button>
      </div>
    </section>

    <!-- 沉浸式题卡 -->
    <template v-else-if="current">
      <div ref="stageRef" class="stage" :class="slideDir ? `stage--${slideDir}` : ''">
        <article class="card qcard-p">
          <!-- 题头：滚动区外的固定信息 -->
          <div class="qcard-p__meta">
            <!--
              分类/维度/题型/难度/频率由 `QuestionMeta` 统一渲染，
              与题库页、详情页同一个组件（早先三处各写一遍，加维度时漏了两处）。
            -->
            <QuestionMeta :question="current" />
            <!--
              **不再显示历史的「答对 / 答错」标签**。
              它标的是这道题以前的状态，但这里是答题语境：没作答时顶着一个「答错」，
              作答后又和下方「回答正确/错误」并排 —— 两处语义打架，用户会误以为
              「这题我刚答错了」。当前对错由下方 result 负责，题头不需要重复。
              （题库列表里的状态标签保留：那里是筛选/浏览场景，只有一个标签，没有歧义。）
            -->
            <!--
              错题本的连对进度：只在「本来在错题本、且还没毕业」时显示。
              题头这一行空间有限，所以是极小的「错题 2/3」胶囊；
              不显示会让用户看着题一直在、不知道为什么答对了还没移出。
            -->
            <span v-if="wrongStreak" class="badge qcard-p__wrong">
              错题 {{ wrongStreak }} / {{ WRONG_CLEAR_STREAK }}
            </span>
            <!--
              收藏星标：选择题、简答题都有（2026-12 起不再只限简答题）。
              放在题目自己这一行，与「顶部导航」无关。
            -->
            <button
              class="qcard-p__fav"
              :class="{ 'qcard-p__fav--on': favorite }"
              :aria-label="favorite ? '取消收藏' : '收藏这道题'"
              :aria-pressed="favorite"
              @click="toggleFavorite"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"
                  :fill="favorite ? 'currentColor' : 'none'"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>

          <!--
            题卡分三段（自上而下）：
            ① 题头 meta：分类/难度/频率 + 收藏（固定不滚）
            ② 题干区：题目 + 标签，以及简答题右侧的「看答案」按钮（固定不滚）
            ③ 滚动区：只有答案 / 选项 / 解析会随手指滚动

            为什么这样切：之前题干也在滚动区里，向下看答案时题目会被顶出去，
            用户失去上下文。现在题目始终钉在顶部，「下滑看答案」只让答案区滚动。
          -->
          <div class="qcard-p__head">
            <h2 class="qcard-p__q">{{ current.question }}</h2>

            <!-- 题脚：标签 + 看答案按钮。
               两种题型都有「看答案」按钮，所以这行恒显示；
               没有标签时只有按钮，靠右对齐（见 .qcard-p__qfoot 的 justify-content）。 -->
          <div class="qcard-p__qfoot">
              <ul v-if="current.tags?.length" class="qcard-p__tags">
                <li v-for="tag in current.tags" :key="tag" class="qcard-p__tag">#{{ tag }}</li>
              </ul>
              <!--
                看答案按钮与标签同一行，靠最右。
                每日一刷答题中**不显示**（canRevealAnswer=false）：
                自测场景边做边看答案，分数就失去意义了。
              -->
              <button
                v-if="canRevealAnswer"
                class="qcard-p__toggle"
                :aria-expanded="expanded"
                @click="toggleAnswer"
              >
                <span>{{ expanded ? '收起答案' : '看答案' }}</span>
                <svg
                  class="qcard-p__chev"
                  :class="{ 'qcard-p__chev--up': expanded }"
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          <!-- 可滚动的答案/选项区 -->
          <div class="qcard-p__scroll">
            <!-- 选择题 -->
            <template v-if="!short">
              <ChoiceOptions
                :question="current"
                :selected="selected"
                :states="optionStates"
                :submitted="submitted"
                class="qcard-p__options"
                @select="onSelect"
              />

              <!--
                判定结果与解析只在「可看答案」时展示。
                每日一刷答题中两者都藏起来：既不能看答案，也不该立刻知道对错
                （否则可以回去改，分数同样失真）。交卷后统一展示。
              -->
              <div
                v-if="submitted && canRevealAnswer"
                class="result"
                :class="passed ? 'result--ok' : 'result--bad'"
              >
                <span class="result__icon">{{ passed ? '✓' : '✕' }}</span>
                <span>{{ passed ? '回答正确' : '回答错误' }}</span>
              </div>

              <!--
                错题「毕业」提示（roadmap #9 闭环的最后一环）。

                连对满 3 次时题头的「错题 2/3」胶囊会消失，但那是**静默**的 ——
                用户刚答对，期待看到「3/3，摘掉了」，结果什么都没了。
                这一行就是给那个瞬间一个交代。

                文案不用「毕业」这种内部叫法：「移出错题本」是用户已知的概念
                （练习页开头就在讲这条规则）。
              -->
              <div v-if="justGraduated" class="graduate" role="status">
                <span class="graduate__icon" aria-hidden="true">✓</span>
                <span>
                  连对 {{ WRONG_CLEAR_STREAK }} 次，已移出错题本
                </span>
              </div>

              <!--
                2026-11：删掉了这里的「解析自动显示」临时分支
                （早先是 `v-if="submitted && canRevealAnswer && current.explanation && !expanded"`）。

                它和下面 `.answer` 块里的解析是**同一份内容**，只是展开状态不同；
                答完题没自动展开时走这里，用户再点「看答案」又走 `.answer`，
                于是界面上出现两个解析块 —— 看起来像多了个页面。

                现在 `commitResult()` 直接 `expanded = true`，只保留 `.answer` 一个出口。
              -->

              <!--
                看答案展开区：正确答案 + 解析。
                每日一刷答题中**整块不渲染**（不是仅收起）——
                否则 devtools / 无障碍树里仍能读到答案，等于没藏住。
              -->
              <div v-if="canRevealAnswer" class="answer" :class="{ 'answer--open': expanded }">
                <div class="answer__inner">
                  <div class="answer__body">
                    <!-- 标签与答案同行：答案只是一个字母，单独占一行太浪费 -->
                    <p class="answer__key">
                      <span class="explain__label answer__key-label">正确答案</span>
                      <span class="answer__key-value">{{ choiceAnswerText }}</span>
                    </p>
                    <div v-if="current.explanation" class="explain">
                      <p class="explain__label">解析</p>
                      <AnswerText :answer="current.explanation" />
                    </div>
                  </div>
                </div>
              </div>
            </template>

            <!-- 简答题：答案（同样遵守「每日一刷答题中不看答案」） -->
            <template v-else>
              <div v-if="canRevealAnswer" class="answer" :class="{ 'answer--open': expanded }">
                <div class="answer__inner">
                  <div class="answer__body">
                    <AnswerText :answer="current.answer" />
                  </div>
                </div>
              </div>
            </template>
          </div>
        </article>
      </div>

      <!-- 吸底操作区 -->
      <div class="actions">
        <!-- 交卷后回顾：题目只读，只给「返回结果」 -->
        <template v-if="reviewing">
          <button class="btn btn--primary actions__submit" @click="backToResult">返回结果</button>
        </template>
        <template v-else-if="short">
          <button
            class="btn actions__btn actions__btn--unknown"
            :class="{ 'actions__btn--on': status === 'unknown' }"
            @click="mark('unknown')"
          >
            不会
          </button>
          <button
            class="btn actions__btn actions__btn--know"
            :class="{ 'actions__btn--on': status === 'know' }"
            @click="mark('know')"
          >
            会
          </button>
        </template>
        <template v-else>
          <button
            v-if="multiple && !submitted"
            class="btn btn--primary actions__submit"
            :disabled="!selected.length"
            @click="submitMultiple"
          >
            提交答案{{ selected.length ? `（已选 ${selected.length}）` : '' }}
          </button>
          <button v-else-if="submitted" class="btn btn--primary actions__submit" @click="continueNext">
            {{ cursor >= total - 1 ? '完成本轮' : '下一题 →' }}
          </button>
          <p v-else class="actions__hint">
            点击选项即作答，判定后可慢慢看解析
          </p>
        </template>
      </div>

      <p class="tips muted">
        <template v-if="short">左滑下一题 · 右滑上一题 · 空格看答案 · 1 不会 / 2 会</template>
        <template v-else>左滑下一题 · 右滑上一题 · A–D 选择<template v-if="multiple"> · Enter 提交</template></template>
      </p>
    </template>
    </template>

    <!-- 越界提示：与详情页同一个组件（居中浮层，1.6 秒自动消失） -->
    <SwipeBoundaryToast :text="boundaryHint" />
  </div>
</template>

<style scoped>
.practice {
  /* 沉浸式：作为 .page--fill 的 flex 子项撑满高度，滚动交给内部卡片 */
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  padding-bottom: 0;
  /* 续刷提示用 absolute 定位在顶栏下方 */
  position: relative;
}

.practice__fav {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-3);
  border-radius: 50%;
}

/**
 * 右上角的模式切换按钮。
 *
 * 早期版本做得太小（30px 高、细边框），用户反馈「确实有点小」——
 * 看不出它是可点的，更像一个状态标签。现在：
 * - 高度 38px（接近 44px 的触控建议下限，且不与页头 52px 冲突）
 * - 有实色底 + 主色文字，视觉上明确是「按钮」
 * - 左侧带模式图标（闪电 / 书本），一眼看出当前在哪种模式
 */
.practice__mode-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 38px;
  padding: 0 12px 0 13px;
  border-radius: 19px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: transform 0.12s ease;
}
.practice__mode-btn:active {
  transform: scale(0.96);
}
/* 做题模式：主色（靛蓝） */
.practice__mode-btn--practice {
  color: var(--c-primary);
  background: var(--c-primary-weak);
  border-color: color-mix(in srgb, var(--c-primary) 32%, transparent);
}
/* 背题模式：青色，与刷题明确区分 */
.practice__mode-btn--memorize {
  color: var(--c-tag-teal, #0d9488);
  background: rgba(13, 148, 136, 0.12);
  border-color: rgba(13, 148, 136, 0.3);
}
.practice__mode-text {
  font-weight: 600;
}
.practice__mode-chev {
  opacity: 0.75;
}

/* ---------- 选择页（进入刷题前的两个居中按钮） ---------- */
.picker {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 20px 6px 40px;
}
.picker__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--c-text);
}
.picker__tip {
  margin: 0 0 10px;
  font-size: 12px;
  text-align: center;
}
.picker__btn {
  width: 100%;
  max-width: 340px;
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 17px 18px;
  border-radius: 14px;
  border: 1.5px solid var(--c-border);
  background: var(--c-card);
  box-shadow: var(--shadow-card);
  text-align: left;
  transition: transform 0.14s ease, border-color 0.14s ease;
}
.picker__btn:active {
  transform: scale(0.985);
}
.picker__btn--practice {
  border-color: var(--c-primary);
  background: var(--c-primary-weak);
}
.picker__icon {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.picker__icon--practice {
  background: var(--grad-indigo);
}
.picker__icon--memorize {
  background: var(--grad-teal);
}
.picker__btn--special {
  border-color: var(--c-border);
}
.picker__icon--special {
  background: var(--grad-amber);
}
.picker__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.picker__name {
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
}
.picker__desc {
  font-size: 11.5px;
  color: var(--c-text-3);
}
.picker__resume {
  margin: 12px 0 0;
  padding: 8px 14px;
  border-radius: 20px;
  background: var(--c-card);
  border: 1px solid var(--c-border);
  font-size: 11px;
  line-height: 1.6;
  text-align: center;
}

/**
 * 专项模式的分类选择弹窗。
 *
 * 32 个分类放进弹窗，中间区域给固定最大高度 + 内部滚动：
 * 分类全列出来（不折叠、不分页）找起来最快，但要保证标题和底部
 * 「取消 / 确定」始终可见 —— 否则滑到底找不着确认按钮，
 * 会以为自己点错了。
 */
.catmask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 边距压到 14px：两列分类名的宽度全靠这里挤出来。
     20px 时单列 153px，长名字必须截断；14px 时单列约 166px，
     配合下方 12px 字号，32 个分类名全部完整显示。 */
  padding: 14px;
  background: rgba(0, 0, 0, 0.5);
  animation: exitFadeIn 0.16s ease-out;
}
.catbox {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 420px;
  /* 留出上下边距，弹窗永远不顶到屏幕边缘 */
  max-height: calc(100vh - 80px);
  border-radius: 16px;
  background: var(--c-card);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  animation: exitPop 0.18s ease-out;
  overflow: hidden;
}
.catbox__head {
  flex-shrink: 0;
  padding: 16px 18px 12px;
  text-align: center;
}
.catbox__title {
  margin: 0 0 5px;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
}
.catbox__desc {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--c-text-3);
}
.cat-grid {
  /*
   * 可滚动区域：默认露出**整数 8 行**（两列 = 16 个分类），其余靠滚动。
   *
   * 行高与 gap 提成变量，max-height 直接用它们算 —— 改 padding 或字号时
   * 只改这里一处，不会出现「改了行高、8 行就不整了」的错位。
   *
   * flex 用 `0 1 auto` 而不是 `1`：既不让它把弹窗撑高（撑了底部按钮就被挤出屏幕），
   * 又允许它在小屏上被压缩（catbox 有 max-height 兜底，压缩后自己的
   * overflow-y 接管滚动）。
   */
  --chip-h: 38px;
  --chip-gap: 9px;
  --grid-pad-y: 4px;
  flex: 0 1 auto;
  min-height: 0;
  /*
   * 8 行 + 7 个行间距 + 上下 padding（底部多留 14 是为了最后一行不贴边）。
   * padding 必须算进来：只算行的话可视区会少 14px，
   * 第 8 行只露出半截，看着像「少了一行」。
   */
  max-height: calc(var(--chip-h) * 8 + var(--chip-gap) * 7 + var(--grid-pad-y) + 14px);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--chip-gap);
  /* 左右 12px → 10px：2026-12 加圆点后名字槽不够，这 4px 全给分类名 */
  padding: var(--grid-pad-y) 10px 14px;
}
.cat-chip {
  /*
   * 单行横排：分类名在左、题量靠右。
   *
   * 早先 13px 字号 + 18px 边距时横排会截断（单列只有 153px，
   * 名字只剩 65px，`iptables/firewalld` 变成 `iptables/fire...`）。
   * 现在靠三件事把名字的位置腾出来，横排就不再需要截断：
   * 字号降到 12px、遮罩边距 20→14px、网格横内距 18→12px。
   * 单行也比竖排省约 6px 高度，8 行累计省 48px。
   *
   * 若以后要调字号/边距，务必重跑「无截断」那条断言 ——
   * 这里一旦变窄，最先被截掉的就是最长的那几个分类名。
   */
  display: flex;
  align-items: center;
  /* 分类名吃掉剩余空间（flex: 1），题量靠右；不再依赖 space-between */
  gap: 5px;
  min-width: 0;
  /* 显式定高：上面的 8 行计算依赖它，不写死的话字体一变高度就飘 */
  height: var(--chip-h);
  /*
   * 左右 9px → 8px：给新加的圆点腾位置。
   *
   * 2026-12 加圆点前量过余量，最长分类名 `iptables/firewalld`
   * 在 360px 屏上只剩 5.6px 富余，而圆点连间隙要 ~10px ——
   * 直接从 padding 里抠，两边各省 1px（共 2px）、gap 6 → 5px 再省 1px。
   * 剩下几 px 由 `.cat-chip__name` 的字号 vw 自适应吸收。
   * 改这里务必重跑「分类名不截断」实测（360 / 375 / 390 / 414 四档）。
   */
  padding: 0 8px;
  border-radius: 12px;
  /* 左边一道分类色相，与题库页的分类标记同源，扫一眼就能定位 */
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--chip-hue, var(--c-primary));
  background: var(--c-card);
  box-shadow: var(--shadow-card);
  text-align: left;
  transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
}
.cat-chip:active {
  transform: scale(0.97);
}
/* 选中态：整框描边 + 底色，与左侧那道分类色相叠加，一眼能看出选了哪个 */
.cat-chip--on {
  border-color: var(--c-primary);
  background: var(--c-primary-weak);
}
.cat-chip__name {
  /*
   * 字号随屏宽自适应：390px 及以上 12px，360px 这类小屏收到约 11px。
   *
   * 固定 12px 时，360px 屏上名字只剩 103px，而 `iptables/firewalld`
   * （最长分类名，18 个字符）需要 118px —— 会被截成 `iptables/fire...`。
   * 用 vw 让它跟着可用宽度缩，各种屏都不截断，也不用为小屏单独写媒体查询。
   * 下限 11px、上限 12px 都夹住：再小在手机上就看不清了。
   *
   * 2026-12 加圆点后，名字槽又窄了约 10px。字号系数 3.05vw → 2.95vw、
   * 下限 11px → 10.8px 把这点宽度吸收掉，实测四档
   * （360/375/390/414）仍然零截断。
   *
   * 下限为什么敢动：360px 屏上 11px 只差 0.4px 就截断，
   * 而 10.8px 换回 1.4px 余量、肉眼几乎看不出差别。
   * 再往下（10.5px）在小屏上就偏小了。
   *
   * 改这一处务必重跑「无截断」断言（360 / 390 / 414 三档）。
   */
  flex: 1;
  min-width: 0;
  font-size: clamp(10.8px, 2.95vw, 12px);
  font-weight: 600;
  line-height: 1.25;
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/**
 * 圆点：与分类名、左侧竖条同色，三处一起构成「这一格属于哪一类」。
 *
 * 2026-12 用户要求「这个刷题选分类的弹窗也在字体前加个圆点吧」——
 * 收藏页与错题本的分类卡片（`.cat__dot`）早就有了，这里补上保持一致。
 *
 * 尺寸取 6px（收藏页是 7px）：弹窗里每格只有 150~177px，
 * 7px 在 11px 字号旁边显得重，6px 与竖条的视觉重量刚好。
 * `flex-shrink: 0` 必须有 —— 否则长分类名会把这个点压扁成一条。
 */
.cat-chip__dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--chip-hue, var(--c-primary));
  /* 圆点小，与 11~12px 的文字基线对齐时略偏上，往下压 1px */
  transform: translateY(1px);
}
.cat-chip__count {
  flex-shrink: 0;
  font-size: 10.5px;
  line-height: 1.2;
  color: var(--c-text-3);
}
/*
 * 320px 这类极窄屏（iPhone SE 一代）兜底改单列。
 *
 * 双列时名字只剩 83px，`iptables/firewalld`（118px）、`自动化与配置管理`、
 * `AIOps 与智能运维` 三个都会被截。单列后名字有 250px 左右，全都放得下。
 * 「8 行」的口径不变 —— 只是每行从两个变成一个。
 */
@media (max-width: 340px) {
  .cat-grid {
    grid-template-columns: 1fr;
  }
}
.catbox__actions {
  flex-shrink: 0;
  display: flex;
  gap: 10px;
  padding: 12px 18px 16px;
  border-top: 1px solid var(--c-border);
}
.catbox__actions .btn {
  flex: 1;
}
/*
 * 没选分类时「确定」置灰，不是一个淡蓝按钮。
 *
 * 只降透明度的话，禁用中的主按钮看上去仍然是「蓝按钮，只是淡了点」，
 * 用户会当成可点的去戳，戳了没反应更困惑。这里把底色和文字一起换成
 * 中性灰 —— 形状还在、色相没了，「现在是灰的 = 现在不能点」不用猜。
 *
 * 只写在弹窗作用域内，不动全局 `.btn`：
 * 答题页提交、详情页提交各有自己的 `.actions__submit:disabled`
 * （opacity: .45 的淡蓝），它们的行为不该被这次改动带跑。
 */
.catbox__actions .btn--primary:disabled {
  background: var(--c-border);
  color: var(--c-text-3);
  cursor: not-allowed;
  /* 盖掉 .btn:active 的 0.75，否则按下去还会「亮一下」 */
  opacity: 1;
  pointer-events: none;
}

/**
 * 刷题中的紧凑顶栏（48px）。
 *
 * 布局：左返回 · 中进度 · 右「顺序胶囊 + 模式切换」。
 *
 * 设计取舍（第一版被反馈「太丑」后重做）：
 * - 返回用箭头（←）而不是 ✕：✕ 暗示「关闭/丢弃」，而这里是「退回上一阶段」
 * - 顺序不再是裸文字，做成有底色的分段胶囊，与模式按钮同一套视觉语言
 * - 进度「第 17 / 1430 题」+ 细进度条合并成一块，不再挤成两行
 * - 顶栏底色与页面一致、底部一条 1px 分隔线，边界清晰不显脏
 */
/**
 * 刷题中紧凑顶栏（48px）。
 *
 * ## 2026-11 统一为玻璃
 *
 * 早先是实色 `--c-bg` + 一条 `--c-border` 下边框 —— 全站换成液态玻璃后，
 * 它成了页面里唯一一块突兀的实色板子（用户截图反馈「这种也要优化啊」）。
 *
 * 现在与 `AppHeader` 用同一套材质和形态：
 * - 半透明玻璃底 + `blur` + 低饱和（`--glass-bar-saturate`）
 * - 圆角 16px、下方留白，浮在题卡之上
 * - **去掉 `border-bottom`**：玻璃的边界是模糊过渡，不是一条灰线
 */
.ptop {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 48px;
  margin: 0 0 8px;
  padding: 0 12px;
  border-radius: 16px;
  background: var(--glass-bar-bg);
  box-shadow: var(--glass-shadow);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .ptop {
    background: var(--c-card);
  }
}
/**
 * 返回按钮。
 *
 * 反馈「箭头很突兀」的原因：原来是无底色的细 chevron（`<`），
 * 竖在三个「有底色的块状元素」旁边，显得单薄又孤立。
 *
 * 现在：
 * - 换成带横线的标准返回箭头（←），视觉重量与其它元素匹配
 * - 加一个与「顺序胶囊」同款淡底色圆角方块，让它成为「一排控件」中的一员
 * - 颜色用 text-2（不是更浅的 text-3），避免被当成禁用态
 */
/**
 * 返回按钮。
 *
 * **与全站 AppHeader 的返回按钮统一**：同一个动作不该在不同页面长出两张脸。
 * 之前这里是有底色的圆角方块 + 描边，而 AppHeader 是透明圆形，
 * 两个页面来回切时会觉得「返回键不一样」。
 *
 * 统一后：透明底 + 圆形 + 同款图标，只有 :active 给一层淡色反馈。
 * 尺寸保留 32（这是紧凑顶栏 48px 高，用 44 会顶满、失去紧凑感）。
 */
.ptop__back {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text);
  background: transparent;
  border: 0;
  border-radius: 50%;
}
.ptop__back:active {
  background: var(--c-primary-weak);
  color: var(--c-primary);
}

/**
 * 复习赛的顶栏标题。
 *
 * 复习赛没有顺序/模式切换，中间换成「每日复习 · 第 3/30 题」这种标题 + 进度。
 * 标题用 13px 600，比进度文字重一档，让它成为这一行的视觉主体。
 */
.ptop__review-title {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
}
/*
 * 每日一刷的倒计时。
 * 等宽数字（tabular-nums）避免 59→58 时宽度跳动；
 * 剩余 ≤1 分钟转危险色，给出「该收尾」的信号。
 */
.ptop__countdown {
  flex-shrink: 0;
  /* 顶栏最右端：把剩余空间全推到自己左边，紧贴右边界 */
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--c-primary-weak);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--c-primary);
  font-variant-numeric: tabular-nums;
}
.ptop__countdown--urgent {
  background: var(--c-danger-weak);
  color: var(--c-danger);
}
/* 复习态：靠左的标题要让出一部分宽度给进度条，间距收紧一点 */
.ptop--review {
  gap: 8px;
}

/* 中间：进度文字 + 细进度条，纵向两行但很紧凑 */
.ptop__center {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.ptop__count {
  font-size: 12px;
  color: var(--c-text-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  /* 与下方进度条居中对齐，而不是靠左顶着「每日一刷」标题 */
  text-align: center;
}
.ptop__bar {
  height: 3px;
  background: var(--c-border);
  border-radius: 2px;
  overflow: hidden;
}
.ptop__fill {
  height: 100%;
  background: var(--c-primary);
  border-radius: 2px;
  transition: width 0.3s ease;
}

/* 题目顺序：分段胶囊（有底色，当前项高亮） */
.ptop__seg {
  flex-shrink: 0;
  display: flex;
  padding: 2px;
  gap: 2px;
  border-radius: 10px;
  background: var(--c-card);
  border: 1px solid var(--c-border);
}
.ptop__seg-item {
  height: 26px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 12px;
  color: var(--c-text-3);
  white-space: nowrap;
}
.ptop__seg-item--on {
  color: #fff;
  background: var(--c-primary);
  font-weight: 500;
}

/* 紧凑模式按钮：与顶栏同高 */
.practice__mode-btn--compact {
  height: 30px;
  padding: 0 11px;
  font-size: 12px;
  gap: 4px;
}

/* ---------- 退出确认框 ---------- */
.exit-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.5);
  /* 淡入，避免突然糊一屏黑 */
  animation: exitFadeIn 0.16s ease-out;
}
@keyframes exitFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.exit-box {
  width: 100%;
  max-width: 300px;
  padding: 0 20px 18px;
  border-radius: 16px;
  background: var(--c-card);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  text-align: center;
  animation: exitPop 0.18s ease-out;
}
@keyframes exitPop {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
/* 顶部警示图标：露在盒子边缘外，形成视觉锚点 */
.exit-box__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  margin: -23px auto 10px;
  border-radius: 50%;
  background: var(--c-danger-weak);
  color: var(--c-danger);
}
.exit-box__title {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
}
.exit-box__desc {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text-2);
}
/* 两个小指标：比把数字塞进句子里好读 */
.exit-box__stats {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}
.exit-box__stat {
  flex: 1;
  padding: 9px 6px;
  border-radius: 10px;
  background: var(--c-bg);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.exit-box__stat-num {
  font-size: 15px;
  font-weight: 700;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}
.exit-box__stat-slash {
  margin: 0 2px;
  font-weight: 400;
  color: var(--c-text-3);
}
.exit-box__stat-label {
  font-size: 11px;
  color: var(--c-text-3);
}
.exit-box__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.exit-box__actions .btn {
  width: 100%;
}

/* 续刷浮层提示：2 秒后消失，不占常驻高度 */
.resume-toast {
  position: absolute;
  top: 58px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 16px;
  font-size: 11.5px;
  color: #fff;
  background: rgba(0, 0, 0, 0.72);
  z-index: 20;
  pointer-events: none;
  white-space: nowrap;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}

.skeleton {
  flex: 1;
  margin-top: 10px;
  background: linear-gradient(90deg, var(--c-card) 25%, var(--c-bg) 37%, var(--c-card) 63%);
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}
@keyframes shimmer {
  0% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0 50%;
  }
}

/* 舞台：占满剩余高度 */
.stage {
  flex: 1;
  display: flex;
  margin-top: 10px;
  min-height: 0;
  transition: transform 0.18s ease, opacity 0.18s ease;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: grab;
}
/**
 * 关键：touch-action 不继承。
 * 手指通常落在卡片内容区（.qcard-p__scroll 等子元素）上，
 * 若子元素是默认的 auto，浏览器会自行接管横向手势并派发 pointercancel，
 * 导致 JS 手势收不到完整 move → 手机上滑不动。
 * 这里让舞台内所有元素都只允许纵向平移。
 */
.stage,
.stage * {
  touch-action: pan-y;
}

/**
 * 例外：横滚区自身要能横向滚动。
 * 继续用 pan-y 会让表格/代码块横滑不动（内容被截断看起来像排版崩了）。
 *
 * 用 `js-scroll-x` 标记统一选择器（答案渲染里已打在 `.ans-table-wrap` /
 * `.ans-pre__body` 上），**同一套标记同时服务于两件事**：
 * ① CSS 放开 `touch-action`
 * ② 手势判定（`utils/gestures.js`）据此让出横向滑动，不切题
 *
 * **必须连子孙一起放开**（关键）：`touch-action` 不继承，
 * 只给容器设值时，里面的 `<code>` / `<table>` 仍是上一层 `.stage *` 的 `pan-y`。
 * 手指按在文字上时起点就在那个子元素上，横向照样被禁 ——
 * 表现是「只有拖到滚动条本身才能横滑」，而滚动条细到手机上摸不着。
 */
.stage :deep(.js-scroll-x),
.stage :deep(.js-scroll-x *) {
  touch-action: pan-x pan-y;
}
.stage:active {
  cursor: grabbing;
}
.stage--left {
  transform: translateX(-24px);
  opacity: 0;
}
.stage--right {
  transform: translateX(24px);
  opacity: 0;
}

/* 卡片：内部纵向滚动，不在整页留白 */
.qcard-p {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 12px 14px;
  overflow: hidden;
}
.qcard-p__meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  flex-shrink: 0;
}
/* 收藏按钮固定在题头行末尾（题目自己的收藏，与顶部导航无关） */
.qcard-p__fav {
  flex-shrink: 0;
  margin-left: auto;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--c-text-3);
}
.qcard-p__fav:active {
  background: var(--c-bg);
}
.qcard-p__fav--on {
  color: var(--c-warning);
}
/* 分类/维度/题型/难度/频率的样式已移入 QuestionMeta 组件 */
/* 错题本连对进度：用 warning 色，和结果条的绿/红区分开 */
.qcard-p__wrong {
  color: var(--c-warning);
  background: rgba(250, 173, 20, 0.14);
}

/**
 * 滚动区：只有这一块会随手指滚动。
 *
 * 题干固定在 .qcard-p__head 里不参与滚动，
 * 所以「向下滑看答案」时题目始终留在顶部。
 */
.qcard-p__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-top: 10px;
}

/* 答案展开时去掉上边距，紧贴题干下方，省出一行空间 */
.qcard-p__scroll .answer__body {
  margin-top: 0;
}

/**
 * 题干区（固定不滚，但有高度上限）。
 *
 * flex-shrink: 0 保证它不被下方滚动区挤压；
 * 同时给一个 max-height，避免「超长题干」把答案区挤得只剩几行——
 * 超过上限时题干自己内部滚动，仍然「标题始终可见」，只是不会无限占屏。
 *
 * 上限取 38vh：iPhone SE 级小屏（约 570px 可视高）下约 216px，
 * 够放 4-5 行 16px 的题干；再长就内部滚。
 */
.qcard-p__head {
  flex-shrink: 0;
  max-height: 38vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-top: 2px;
}
/* 题干 + 标签 与「看答案」按钮同一行：标签左、按钮右 */
.qcard-p__qfoot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.qcard-p__q {
  margin: 10px 0 0;
  font-size: 16px;
  line-height: 1.6;
  font-weight: 600;
  color: var(--c-text);
}

.qcard-p__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
  min-width: 0;
  flex: 1;
}
.qcard-p__tag {
  font-size: 11.5px;
  color: var(--c-primary);
  background: var(--c-primary-weak);
  padding: 3px 7px;
  border-radius: 4px;
}

.qcard-p__options {
  margin-top: 12px;
}

/**
 * 「看答案」按钮（简答题）。
 *
 * 从原来的「整行大按钮」改成行内小胶囊，与标签同行、靠最右：
 * - 省掉一整行（44px + 12px margin），答案区多显示一行
 * - 语义更清楚：「看本题答案」属于这道题，不是独立功能
 */
.qcard-p__toggle {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 3px;
  height: 28px;
  /* 始终贴最右：无标签时（只有按钮）也靠右，不依赖前面的标签撑开 */
  margin-left: auto;
  padding: 0 9px 0 11px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--c-primary) 30%, transparent);
  background: var(--c-primary-weak);
  font-size: 12px;
  font-weight: 500;
  color: var(--c-primary);
  white-space: nowrap;
}
.qcard-p__toggle:active {
  transform: scale(0.96);
}
.qcard-p__chev {
  display: flex;
  align-items: center;
  opacity: 0.8;
  transition: transform 0.2s ease;
}
.qcard-p__chev--up {
  transform: rotate(180deg);
}

/* 判定结果 */
.result {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 500;
}
.result--ok {
  color: var(--c-success);
  background: var(--c-success-weak);
}
.result--bad {
  color: var(--c-danger);
  background: var(--c-danger-weak);
}
.result__icon {
  font-weight: 700;
}

/**
 * 错题「毕业」提示。
 *
 * 比 `.result`（回答正确/错误）弱一档：那行是本次判定，这行是**附加的好消息**。
 * 所以不加底色块，改成左侧细描边 + 主色文字，避免两条同样醒目的横幅抢注意力。
 */
.graduate {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 7px 10px;
  border-left: 3px solid var(--c-primary);
  border-radius: var(--radius-sm);
  background: var(--c-primary-weak);
  font-size: 12.5px;
  color: var(--c-primary);
}
.graduate__icon {
  font-weight: 700;
}

.explain {
  margin-top: 8px;
  padding: 10px;
  background: var(--c-bg);
  border-radius: var(--radius-sm);
}
.explain__label {
  margin: 0 0 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--c-text-2);
}

/*
 * 吸底操作区：**玻璃**，与顶栏同一套材质。
 *
 * 早先是实色 `--c-bg` + `border-top` 灰线，在玻璃化之后成了页面里另一块
 * 突兀的实色板子。上下两端都应该是玻璃，中间题卡浮着，整页才统一。
 *
 * 去掉 `border-top`：玻璃的边界是模糊过渡，不是一条灰线。
 * 下方的安全区内边距保留 —— 操作按钮必须避开 iPhone 的 Home 指示条。
 */
.actions {
  flex-shrink: 0;
  display: flex;
  gap: 10px;
  margin: 8px 0 0;
  padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
  border-radius: 16px;
  background: var(--glass-bar-bg);
  box-shadow: var(--glass-shadow);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
}
.actions__btn {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  border: 1px solid var(--c-border);
  background: var(--c-card);
}
.actions__btn--unknown {
  color: var(--c-danger);
}
.actions__btn--unknown.actions__btn--on {
  background: var(--c-danger-weak);
  border-color: var(--c-danger);
}
.actions__btn--know {
  color: var(--c-success);
}
.actions__btn--know.actions__btn--on {
  background: var(--c-success-weak);
  border-color: var(--c-success);
}
.actions__submit {
  flex: 1;
}
.actions__submit:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
/* 提示文案样式（单选等待点击时占位，不可点） */
.actions__hint {
  flex: 1;
  margin: 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--c-text-3);
  align-self: center;
}

.tips {
  flex-shrink: 0;
  margin: 6px 0 0;
  text-align: center;
  font-size: 11px;
}

/* 完成小结 */
.done {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 18px;
  margin-top: 16px;
}
.done__title {
  margin: 14px 0 5px;
  font-size: 17px;
  color: var(--c-text);
}
/* 超时提示：醒目但不刺眼，说明「这不是做完的结果」 */
.done__timeout {
  margin: 0 0 4px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--c-warning-weak);
  font-size: 12px;
  color: var(--c-warning);
}
.done__desc {
  margin: 0;
  font-size: 13px;
  color: var(--c-text-2);
}
.done__desc .ok {
  color: var(--c-success);
}
.done__desc .bad {
  color: var(--c-danger);
}

/* ---------- 每日一刷：成绩三栏（正确率 / 答对题数 / 用时） ---------- */
.score {
  display: flex;
  align-items: stretch;
  justify-content: space-around;
  width: 100%;
  margin-top: 18px;
  padding: 6px 0 14px;
}
.score__cell {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.score__num {
  font-size: 30px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}
.score__pct {
  font-size: 18px;
  font-weight: 700;
  margin-left: 1px;
}
.score__label {
  font-size: 12px;
  color: var(--c-text-3);
}
.score__div {
  width: 1px;
  align-self: center;
  height: 40px;
  background: var(--c-border);
}

/* ---------- 结果页：逐题回顾 ---------- */
.review-list {
  width: 100%;
  margin-top: 18px;
}
.review-list__title {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--c-text-3);
}
.review-list__items {
  margin: 0;
  padding: 0;
  list-style: none;
  /* 题多时不把结果页撑得无限长 */
  max-height: 300px;
  overflow-y: auto;
}
.rl__row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 9px 4px;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
  font-size: 13px;
  color: var(--c-text);
}
.rl__row:active {
  background: var(--c-primary-weak);
}
.rl__no {
  flex-shrink: 0;
  /* 与题号同理：min-width 兜住 2 位序号的对齐，长序号自动撑开不压到文字 */
  min-width: 22px;
  font-size: 11.5px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.rl__mark {
  flex-shrink: 0;
  width: 16px;
  text-align: center;
  font-weight: 700;
}
.rl__mark--ok {
  color: var(--c-success);
}
.rl__mark--bad {
  color: var(--c-danger);
}
.rl__mark--none {
  color: var(--c-text-3);
}
.rl__q {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rl__arrow {
  flex-shrink: 0;
  font-size: 15px;
  color: var(--c-text-3);
}

/* ---------- 每日一刷：分数与建议 ---------- */
.drill {
  width: 100%;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--c-primary-weak);
  text-align: center;
}
.drill__score {
  margin: 0;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 4px;
}
.drill__num {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--c-primary);
}
.drill__unit {
  font-size: 13px;
  color: var(--c-text-2);
}
.drill__level {
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--c-primary);
  /* 与主色同底的文字必须用高对比度前景，深色主题下也成立 */
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
}
.drill__advice {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text-2);
}
.done__actions {
  display: flex;
  gap: 10px;
  width: 100%;
  margin-top: 18px;
}
.done__actions .btn {
  flex: 1;
}
</style>
