<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  DAILY_DRILL_LIMIT_TEXT,
  WRONG_CLEAR_STREAK,
  SPECIAL_MODE,
  categoryColor,
  STORAGE_KEYS,
} from '@/utils/constants'
import { groupCategories } from '@/utils/categoryGroups'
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
import { attachDragScroll } from '@/utils/gestures'
import { reviewMeta } from '@/utils/reviewMode'
import {
  computeStripLayout,
  maxFirstIndex,
  scrollLeftForCursor,
  scrollLeftFromThumb,
  snapScrollLeft,
  thumbGeometry,
} from '@/utils/qstripLayout'
import { truncate } from '@/utils/format'
import { APP_SHA } from '@/utils/version'
import { resolveBackAction } from '@/utils/backNavigation'
import { pickPrewarmTargets } from '@/utils/prewarm'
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
/**
 * 退出确认用的页内弹窗。
 *
 * 与首页的开考确认是同一个组件 —— 遮罩、盒子、动画、按钮排布原本两份逐字重复。
 * 这里只通过 `danger` 把主位让给「继续答题」，破坏性动作降为描边红。
 */
import ConfirmDialog from '@/components/ConfirmDialog.vue'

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
 * 是否显示题号条。
 *
 * 题号条是**卷子级**的控件：它的价值在「一屏装不下的一场题里跳来跳去」。
 * 只有两种模式符合：
 * - 考试卷（`isDrill`，每日一刷 / 每日复习）：25–30 题一场，交卷前要回看、要改；
 * - 专项模式（`isSpecial`）：一次过完一个分类，题量大，跳题有用。
 *
 * 普通刷题/背题不看：那里的语义就是「一题一题往下走」，横向滑一下
 * 就到下一题了，头顶再挂一条要与题干抢注意力的格子反而添乱。
 *
 * 这是修回 `6e1837e` 的越界：那次为考试卷加入题号条时，
 * 直接渲染在 `v-else-if="current"` 里，没加模式守卫 ——
 * 于是普通刷题也长出了一条，用户原话「题号之前也是考试页做的，
 * 怎么也弄到刷题来了？专项模式用题号倒是符合使用场景」。
 */
const showStrip = computed(() => isDrill.value || isSpecial.value)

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
 * 预热窗口：往后看几道题来决定提前下载哪些分片。
 *
 * 取 8 的依据：分片平均 gzip 44 KB，8 道题在随机分布下通常落在 5–7 个
 * 不同分类上（实测随机洗牌后前 30 题跨 18 个分类），约 250–300 KB。
 * 这个量级移动端可以接受；再往上加收益递减，还会跟当前题抢带宽。
 */
const PREWARM_WINDOW = 8


/**
 * 复习赛（从首页直接进入的一次性题组）。
 *
 * - dailyDrill：每日一刷，全库随机 25 题（仅选择题），限时 30 分钟
 * - wrong：每日复习，错题本随机 25 题（仅选择题），限时 30 分钟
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
 * 选择题的选项还没补齐（渐进式加载的中间态）。
 *
 * ## 为什么需要这个状态
 *
 * 题卡现在优先渲染题干（题干在索引里，0.61 MB 那份），选项/答案来自
 * 分类分片，要晚几百毫秒。中间这几百毫秒若照常渲染，用户看到的是一张
 * 「有题干、没有选项」的卡片 —— 而且底部「提交答案」还是可点的，
 * 点下去等于用空选择判错，比等一会儿糟得多。
 *
 * 所以模板据此显示「正在加载选项…」，并把提交按钮一起禁掉。
 *
 * ## 为什么用 `options !== undefined` 而不是 `length`
 *
 * 简答题没有 `options` 字段，选择题一定会有（索引里不存，分片里必有）。
 * 以「字段是否存在」判断「分片到没到」，比判断数组长度更准：
 * 万一某道题真的一个选项都没有，也不会被误判成「还在加载」而永久卡住。
 */
const optionsPending = computed(() => {
  const q = current.value
  if (!q || short.value) return false
  return q.options === undefined
})

/**
 * 这道题的答案数据到了没有（决定「正确答案 / 解析」区要不要渲染）。
 *
 * 选择题看 `options`（选项和答案键同一个分片一起到）；
 * 简答题看 `answer`。两个都缺时**不渲染答案区**，
 * 否则会显示一个空的「正确答案」框 —— 比不显示更像坏了。
 *
 * 这与 `optionsPending` 是两个用途：那个管「选项区占位 + 禁用提交」，
 * 这个管「答案区要不要出现」。简答题没有选项区，但仍需要答案判据。
 */
const hasAnswerData = computed(() => {
  const q = current.value
  if (!q) return false
  if (short.value) return q.answer !== undefined
  return q.options !== undefined
})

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
/**
 * 还差几题没答 —— 交卷确认弹窗要报这个数字。
 *
 * 只数「有实际作答」的题：简答题可能只被打开看了答案没自评，
 * 那种不算答过，跟题号条上的未作答保持一致。
 */
const unansweredCount = computed(() => {
  const done = queue.value.filter((q) => {
    const snap = roundAnswers.value[q.id]
    return !!snap && (!!snap.status || (snap.selected && snap.selected.length > 0))
  }).length
  return Math.max(0, total.value - done)
})
/** 已答数：顶栏进度、退出确认、交卷确认共用这一个口径 */
const answeredCount = computed(() => Math.max(0, total.value - unansweredCount.value))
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
   * 否则「25 题只答了 10 题、全对」会被算成 100% —— 分页上看着完美，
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
 * 超时交卷时卷面分的分母仍是 25（未答的算错），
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

/**
 * 把队列里的题对象换成题库里的最新版本（补完答案后调用）。
 *
 * ## 为什么不能直接再跑一次 build()
 *
 * `build()` 会重抽队列、清空 `roundAnswers`、复位作答态。补答案往往发生在
 * 用户**已经点过选项之后**（后台分片还在陆续到达），重跑 build 会把刚答的
 * 那题悄悄清掉 —— 用户的选择消失、计数回退，比加载慢更难解释。
 *
 * 所以这里只做一件事：按 id 把 queue 里的旧对象换成带 answer/options 的新对象。
 * 游标、作答记录、提交态一概不动。
 */
function refreshQueueFromBank() {
  const map = bank.questionMap
  if (!map || !queue.value.length) return
  const next = queue.value.map((q) => map.get(q.id) || q)
  // 没有实际变化就不换数组，省掉一次无谓的重渲染
  if (next.every((q, i) => q === queue.value[i])) return
  queue.value = next
}

/**
 * 渐进式补答案：**只先补当前这一题所属的分类**，其余后台再说。
 *
 * ## 为什么需要（2026-12 用户反馈「进入刷题模式白屏一会才显示」）
 *
 * 分片方案把答案切成 28 个分片（共 6.29 MB）。全库刷题走
 * `hydrateCategory('')`，语义是「补齐全部分类」→ 必须等 28 个分片全部
 * 下载完，题卡才允许出现。可首屏只用得到**第 1 题那一个分类**
 * （平均约 220 KB，最大 gzip 60 KB）。
 *
 * 更糟的是上一版为了修「选择页加载很久」，把这段等待从选择页挪到了
 * 点「做题模式」之后 —— 选择页是快了，但那 6.29 MB 一秒没少，
 * 只是变成了用户点完按钮后盯着的白屏。这次把等待本身削掉：
 *
 * 1. 索引里已有题干/分类/题型/难度 → 立刻 build()，题卡马上出来；
 * 2. 只补当前题所属的那一个分片 → 选项和解析随即填上；
 * 3. 剩下的分片在后台慢慢补，切到别的分类的题时自然就有了。
 *
 * 拿不到分类时退回整库（宁可慢一次也不能显示一张没有选项的题卡）。
 */
async function hydrateAnswersProgressively() {
  if (!queue.value.length) return

  const first = queue.value[cursor.value] || queue.value[0]
  const cat = (first && first.category) || category.value || ''

  /**
   * 拿不到分类（脏数据）→ 只能整库兜底，否则这题永远没有选项。
   *
   * 这是全库下载的**唯一**兜底路径，所以必须显式 `{ force: true }`：
   * `hydrateAll()` 默认拒绝执行，就是为了让每一处 6.29 MB 的下载都在代码里
   * 看得见，而不是靠某个 `|| ''` 悄悄发生。
   */
  if (!cat) {
    if (!bank.questions.some((q) => q.answer !== undefined)) {
      try {
        await bank.hydrateAll({ force: true })
      } catch {
        // 补答案失败不该挡着答题
      }
      refreshQueueFromBank()
    }
    return
  }

  try {
    await bank.hydrateCategory(cat)
    refreshQueueFromBank()
  } catch {
    // 补答案失败不该挡着答题：题干已经能看，答案等切题或重试时再补
  }

  prewarmUpcomingShards(cat)
}

/**
 * 预热即将用到的那几道题的分类分片。
 *
 * ## 为什么不是「只预热下一题」
 *
 * 顺序模式下索引按分类连续排列，一整个分类共用 1–3 个分片，滑十几题
 * 往往还是同一个分类，预热一道完全够用。
 *
 * 但**随机模式**把 33 个分类打散混在一起：实测随机洗牌后前 30 题横跨
 * **18 个分类**。此时「预热一道」等于什么都没做 —— 用户手一快连滑三题，
 * 每一题都要现场等一次 44 KB 的下载（线上实测单次 700–900 ms），
 * 于是反复看到「正在加载选项…」。这就是 2026-12 用户反馈的
 * 「感觉没问题，就是加载有点慢」的成因。
 *
 * ## 为什么是「前 8 题的不同分类」而不是更多
 *
 * 分片平均 gzip 44 KB。8 道题在随机分布下通常落在 5–7 个不同分类上，
 * 约 250–300 KB —— 移动端可以接受，而且**并发**发出去。
 * 再往上加，收益递减：用户滑得没那么快，而并发抢带宽反而拖慢当前题。
 *
 * ## 为什么必须并发、且不 await
 *
 * 早先是 `hydrateCategory(下一题分类)` 挂在 await 之后 —— 当前题下完
 * 才开始下一题，等于把并行下载做成了串行。现在一次性并发发出，
 * 且**不等待**：题卡已经能看，预热纯粹是给「下一滑」铺路。
 */
function prewarmUpcomingShards(currentCat) {
  const targets = pickPrewarmTargets(queue.value, cursor.value, currentCat, PREWARM_WINDOW)
  if (!targets.length) return

  /**
   * 全部并发发出，每个回来就刷新一次队列（让已到位的选项立刻可点）。
   * 失败一律吞掉：预热是锦上添花，绝不该冒泡成错误提示。
   */
  for (const c of targets) {
    bank
      .hydrateCategory(c)
      .then(() => refreshQueueFromBank())
      .catch(() => {})
  }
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

  /**
   * 选择页**不要**预先下答案（2026-12 又被反馈「部分页面加载很久」）。
   *
   * 早先这里无条件走 `loadIndex().then(() => hydrateCategory(category || ''))`。
   * 而 `hydrateCategory('')` 的语义是「全部分类」= 把 **28 个分片共 6.29 MB**
   * 一次性拉完 —— 只为了显示三个按钮和一句「选择练习方式」。
   *
   * 于是点底部「刷题」tab 就是这个效果：选择页要等 6 MB 下载完才出来
   * （`!ready || bank.loading` 的骨架屏挡在前面），移动端 4G 上十几秒。
   *
   * 现在分开处理：
   * - 选择页：只要索引（题量/分类/题型都在索引里，0.61 MB）→ 立刻可交互
   * - 真开始答题（`startStudy`/`startSpecial`）或刷新回答题态：才补答案
   * - 复习赛（`isReview`）例外：它一进来就是答题态，必须先把答案备齐
   *
   * 从点「做题模式」到看见题卡之间仍要下这批答案 —— 那是必要的；
   * 但「还没决定练什么就先把整库答案拖下来」完全是不必要的等待。
   *
   * ## 2026-12 第二轮：不能等「整库」答案
   *
   * 上一版只做了上面这一步，结果用户点完「做题模式」开始白屏 ——
   * 等待没有消失，只是换了个位置。现在改成**渐进式**：拿到索引就建队列
   * 立刻出题卡，再补当前题所属的那一个分片（见 `hydrateAnswersProgressively`）。
   * 所以这里不再 `await` 整库，`build()` 先行。
   */
  const needAnswers = wantStarted || isReview.value
  const afterIndex = needAnswers
    ? async () => {
        /**
         * 复习赛必须先有答案：它的题池是按「题型 + 来源」筛出来的，
         * 而且一进来就是答题态，没有题干之外的缓冲余地。
         * 普通刷题则允许先出题卡再补答案。
         *
         * 题池本身**跨分类**（错题本 / 薄弱项 / 每日一刷都可能横跨全库），
         * 所以这里是少数几处确实需要整库答案的地方之一 —— 显式 `force`。
         */
        if (isReview.value) {
          await bank.hydrateAll({ force: true })
          build()
          return
        }
        // 先建队列（题库此时只有索引行，但题干/分类/题型齐全）→ 题卡立刻可渲染
        build()
        await hydrateAnswersProgressively()
      }
    : () => build()

  bank
    .loadIndex()
    .then(afterIndex)
    .catch(() => {
      ready.value = true
    })
})

/**
 * 错误态里的「重试」：必须走索引 + 分片路径。
 * 不能再调 bank.retry() —— 那是全量加载，会请求已从部署产物里剔除的
 * questions.json，结果只会 404。
 *
 * 重试也要**先出界面再补答案**：用户点重试是因为「刚才什么都没看到」，
 * 这一次必须优先让他看到题卡。
 */
function retryLoad() {
  return bank
    .retryIndex()
    .then(() => {
      build()
      return hydrateAnswersProgressively()
    })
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
  /**
   * 换分类/换模式后重建队列。
   *
   * **先 build 再补答案**，理由同 startStudy：队列本身不依赖答案字段
   * （题型由 `type` 定、分类由 `category` 定，都在索引里），
   * 所以没有理由为「补齐答案」把整张题卡按在骨架屏后面。
   *
   * 早先这里是 `hydrateCategory('').then(build).catch(build)` ——
   * 切一次分类要等 6.29 MB，用户感知就是「点了没反应」。
   */
  build()
  hydrateAnswersProgressively()
})

/**
 * 翻到别的分类的题时按需补答案（渐进式加载的第三块）。
 *
 * ## 为什么需要
 *
 * 进入答题时只补了「当前题那一个分类」的分片，队列里其他分类的题还是
 * 索引行（有题干、没选项）。用户滑到第 5 题，那题属于别的分类 ——
 * 若不在这里补，他会看到一张只有题干的卡，`optionsPending` 一直为真。
 *
 * ## 为什么监听 `current` 而不是 `cursor`
 *
 * 点题号跳题、交卷回顾、恢复快照都会改 `cursor`，但只有 `current` 真正
 * 换了对象才需要补数据。用 `current` 更贴近「这道题要不要下载」这个语义。
 *
 * 已经有 `options`/`answer` 的题直接跳过 —— 因此大多数情况这里什么都不做。
 */
watch(current, (q) => {
  if (!q || !started.value) return
  // 已经有答案数据（选项或简答答案）→ 不用再拉
  if (q.options !== undefined || q.answer !== undefined) return
  const cat = q.category || category.value || ''
  if (!cat) return
  bank
    .hydrateCategory(cat)
    .then(() => refreshQueueFromBank())
    .catch(() => {})
})

/**
 * URL 里的 `started` 掉了 → 回到「选择练习方式」。
 *
 * ## 为什么必须有这一段
 *
 * 把「选择页 → 答题」改成 push 之后，按返回是把历史栈顶那条
 * `/practice?started=1` **弹掉**，回到下面那条 `/practice`。
 * 但 Vue Router 对同一个组件的两次导航**不会重新挂载**（`/practice` → `/practice`
 * 走复用），`onMounted` 不再执行 —— 而 `started` 是内存里的 ref，还是 true。
 *
 * 结果就是：历史已经回退了，界面却仍停在题卡上，看起来「返回没反应」，
 * 第二次按返回才真的退出。这正是用户说的「返回就回到桌面」的另一半成因
 * （另一半是历史栈只有一层，见 startStudy 的说明）。
 *
 * 所以这里以 URL 为准：`started` 不在 URL 里了，界面就必须回到选择页。
 * 反方向（`started` 变成 '1'）不在这里处理 —— 那是 `startStudy`/`startSpecial`
 * 干的活，它们已经把 started 置好了，再复位一次反而会打断刚点下的那一下。
 *
 * 注意**只复位本地状态，不动 URL**：这时 URL 已经是选择页的样子了，
 * 再 replace 一次会在历史里多留一条副本，返回键又变回「按了没反应」。
 */
watch(
  () => route.query.started,
  (next, prev) => {
    if (next === '1') return
    // 首次挂载时 prev 是 undefined，交给 onMounted 决定，别抢跑
    if (prev === undefined) return
    if (!started.value) return
    started.value = false
    // exited 一起置上：否则淡出过程中任何 save 又会把快照写回来
    exited.value = true
    clearPracticeSession()
    resumeToast.value = ''
    clearTimeout(resumeTimer)
  }
)

// ---------- 定时器管理 ----------

const timers = new Set()

/**
 * 正在等待落地的切题定时器；`null` 表示没有在途的切题。
 * 声明在此处（而不是 `goTo` 旁边）是因为 `clearTimers()` 要先用到它。
 */
let slideTimer = null
/** 在途切题的落点（题干 index）；`-1` 表示没有 */
let slidePending = -1

function schedule(fn, ms) {
  const t = setTimeout(() => {
    timers.delete(t)
    fn()
  }, ms)
  timers.add(t)
  return t
}

/**
 * 清空所有在途定时器。
 *
 * **必须连带把切题动画收尾**：切题的落地动作就挂在一个定时器上，
 * 清掉定时器却不管 `animating` / `slideDir`，页面就永久停在
 * 「滑动中」——题卡 `opacity: 0`，点什么都切不动，只能刷新。
 * 这是用户报的「下一题点太快卡黑屏」的成因，所以复位写在这里，
 * 而不是指望每个调用方都记得手动补一次。
 */
function clearTimers() {
  timers.forEach((t) => clearTimeout(t))
  timers.clear()
  slideTimer = null
  slidePending = -1
  resetSlide()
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

/**
 * 切题动画的「落地」与「复位」。
 *
 * 抽出 `commitSlide` / `resetSlide` 是因为它们各有**三条**调用路径，
 * 任何一条漏掉，页面就会永久停在 `animating = true` / `stage--left` 上 ——
 * 题卡 `opacity: 0` 却再也切不动，正是用户报的「卡黑屏」。
 */
function resetSlide() {
  animating = false
  slideDir.value = ''
}

/** 把某一题的作答态装载到当前屏（切题动画落地那一刻做的事） */
function commitSlide(index) {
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
  persistProgress()
  // 切题也要更新会话快照，否则刷新会回到旧位置
  savePracticeSession()
}

/**
 * 跳到第 index 题。
 *
 * 动画是「先把当前屏淡出（`slideDir` 挂上 `stage--left/right`），
 * 180ms 后换题并复位」。这个 180ms 的落地动作就挂在定时器上，
 * 所以它必须和 `clearTimers()` 协同 —— 见那边的说明。
 */
function goTo(index) {
  if (!total.value) return
  if (index < 0 || index >= total.value) return
  /**
   * 切题途中又点「下一题」：**先把在途那一次落地，再接新的**。
   *
   * 这是「下一题点太快卡黑屏」的真凶。早先这里是
   * `if (animating) return`，而 `continueNext()` 会先 `clearTimers()`
   * 把上一次的落地定时器清掉 —— 于是第二次点击既没能推进（被挡回），
   * 又让那一次落地永远不会发生：`animating` 永远是 `true`、
   * `slideDir` 永远是 `'left'`，题卡停在 `opacity: 0`，
   * 此后的每一次点击都撞在 `animating` 上，只能刷新。
   *
   * 现在先补落地（连点表现为一路往前翻，不会吞掉中间的题），
   * 再复位动画状态、重新起一次。
   */
  if (slideTimer !== null) {
    clearTimeout(slideTimer)
    timers.delete(slideTimer)
    slideTimer = null
    if (slidePending >= 0) commitSlide(slidePending)
  }
  slidePending = -1
  resetSlide()

  if (index === cursor.value) return

  animating = true
  slideDir.value = index > cursor.value ? 'left' : 'right'
  slidePending = index

  slideTimer = schedule(() => {
    slideTimer = null
    slidePending = -1
    commitSlide(index)
    resetSlide()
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
  /**
   * `submitted` 在这里的语义是「已定格」：判定过、选项该锁住。
   *
   * 考试卷的中途选择只有 `selected`、没有 `status`（对错要到交卷才算），
   * 所以不能无脑置 true —— 那会让回到旧题时选项变灰、改不了答案。
   */
  submitted.value = !!snap.status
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

/**
 * 前后翻页的起点：有在途切题时从它的落点算，否则从当前屏算。
 *
 * 连按方向键 / 快速滑动时，第一下之后 `cursor` 还没变（要等 180ms 落地），
 * 每一步都按 `cursor ± 1` 算会算出同一个目标 —— 表现为「狂按只走一题」。
 */
function stepFrom(delta) {
  const base = slidePending >= 0 ? slidePending : cursor.value
  return { base, target: base + delta }
}

function next() {
  const { base, target } = stepFrom(1)
  if (base < total.value - 1) {
    goTo(target)
    return
  }
  // 已经是最后一题：给提示而不是静默不动
  flashLast()
}

function prev() {
  const { base, target } = stepFrom(-1)
  if (base > 0) {
    goTo(target)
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

/**
 * 考试卷结算：把本轮每个「只选了没判」的草稿判成对/错并记账。
 *
 * 逐题口径：
 * - 有选择 → `judgeChoice` 判对错，`study.markKnow/markUnknown` 记一次；
 * - 没选择（跳过 / 超时没答）→ 卷面上记为 unknown（成绩单要算错），
 *   但**不碰 study** —— 没答不等于答错，不该被塞进错题本。
 *   早先未答只在 `roundSummary` 里按分母补足，没有污染错题本，
 *   这条口径必须保持不变：超时交卷一轮就变成往错题本灌 25 道题。
 *
 * **幂等**：已带 `status` 的题不再重复结算（超时交卷后再点一次交卷、
 * 或者简答题自己 `mark()` 过的题，都不会被记第二遍）。
 */
function gradePaper() {
  const next = { ...roundAnswers.value }
  // 当前这题如果正好在本次结算里毕业，题卡上的「已移出错题本」提示要接住
  const currentId = current.value ? current.value.id : null
  queue.value.forEach((q) => {
    const snap = next[q.id]
    if (snap && snap.status) return

    if (snap && snap.selected && snap.selected.length) {
      const s = resultToStatus(judgeChoice(q, snap.selected))
      const res = s === STATUS.KNOW ? study.markKnow(q.id) : study.markUnknown(q.id)
      if (q.id === currentId) justGraduated.value = !!res?.graduated
      next[q.id] = { status: s, selected: snap.selected.slice() }
      return
    }

    // 没答：卷面算错（成绩单分母不变），但不进错题本
    next[q.id] = { status: STATUS.UNKNOWN, selected: [] }
  })
  roundAnswers.value = next
}

/**
 * 交卷前的确认。
 *
 * 不是为了多一次点击，是为了防误触：手机上「交卷」和「下一题」并排，
 * 一手滑就整卷结束、成绩单立刻盖住题目，退不回去。
 * 弹窗里带上「已答 N / 共 M」，让用户自己判断该不该交。
 */
const confirmSubmitPaper = ref(false)

function askSubmitPaper() {
  confirmSubmitPaper.value = true
}

function submitPaperYes() {
  confirmSubmitPaper.value = false
  clearTimers()
  finish()
}

function submitPaperNo() {
  confirmSubmitPaper.value = false
}

function finish() {
  /**
   * 考试卷：**交卷这一刻才结算对错**。
   *
   * 平时点选项只记「选了哪几个」（`recordChoiceDraft`），不写 status ——
   * 否则每改一次答案就重复累加 `times/right/wrong`，错题本也会被中途改写。
   * 这里一次性把整卷判完：超时自动交卷和用户主动交卷走的是同一条路，
   * 不会出现「超时交卷的题全算没答」。
   */
  if (isDrill.value && !reviewing.value) gradePaper()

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

/**
 * 当前题的自评状态（`know` / `unknown` / 空串）。
 *
 * 模板里「不会 / 会」两个按钮靠它打 `--on` 高亮，表示这题已经表过态了。
 *
 * 早先模板写了 `status === 'know'` 但脚本里**根本没有这个变量** ——
 * Vue 只在控制台报警（「Property status was accessed during render but is
 * not defined on instance」），界面上表现为：点了「会」，按钮不会亮，
 * 也看不出刚才点的是哪个。补齐定义即可，逻辑本来就该是这样。
 */
const status = computed(() => {
  const q = current.value
  if (!q) return ''
  return roundAnswers.value[q.id]?.status || ''
})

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

/**
 * 点选项就是作答（2026-12 改，用户明确要求）。
 *
 * ## 考试卷（每日一刷 / 每日复习）与普通刷题是两条路
 *
 * 考试卷的语义是**卷子**：选中即落笔，可以随时跳到别的题，交卷前想改几遍都行。
 * 所以这里：
 * - 不判定、不锁死（`submitted` 始终 false，`ChoiceOptions` 因此不禁用选项）；
 * - 只把「选了哪几个」写进本轮快照，题号条据此变色；
 * - 不碰 `study.markKnow/markUnknown` —— 对错要到交卷时统一结算，
 *   否则每改一次选择就重复记一次 `times/right/wrong`，错题本还会提前被改写。
 *
 * 普通刷题（非考试）仍然是「先选 → 提交答案 → 锁定并看解析」：
 * 它不是卷子，是一题一题的练习，用户在那里的预期是「答完立刻知道对不对」。
 *
 * ## 为什么早先不是这样
 *
 * 早先那版把两种模式统一成「先选 → 点提交答案」，考试里于是就出现了
 * 「没提交就不能去下一题」「题号条要提交了才变色」的怪现象 ——
 * 真实考试不要求你先按一个确认键才允许翻页。用户否掉了那版。
 */
function onSelect(key) {
  const q = current.value
  if (!q) return
  // 交卷后（成绩单 / 逐题回顾）题目只读
  if (reviewing.value || finished.value) return

  if (isDrill.value) {
    selected.value = multiple.value
      ? toggleOption(selected.value, key)
      : answerSingle(q, key).selected
    recordChoiceDraft(q)
    return
  }

  if (submitted.value) return
  if (multiple.value) {
    selected.value = toggleOption(selected.value, key)
    return
  }
  /**
   * 单选：点选即判定，不停在「已选等提交」这一步。
   *
   * ## 这是修回 v1.11.11 之前的回归
   *
   * 初版的单选就是「点一下立刻出对错」。`6e1837e`（考试页题号条那次）
   * 为了让考试卷「选中即落笔、不判定」，把这一段改写成统一的
   * `selected.value = answerSingle(...)`，**顺带把普通刷题的单选也
   * 变成了「先选 → 再点提交答案」**。那次改动本意只动考试卷，
   * 却改了普通刷题与专项模式共用的这一段。
   *
   * 单选只有一次点击机会，选完就已经表达了全部意图；再要求按一次
   * 「提交答案」是多余的一步，也不符合用户「点击选项作答」的预期。
   * 多选题必须留「提交答案」（要选好几个），那支按钮因此只在
   * `multiple` 时渲染。
   */
  const res = answerSingle(q, key)
  selected.value = res.selected
  commitResult(res.passed)
}

/**
 * 把考试卷当前的选择写进本轮快照（不判定）。
 *
 * 两道题之间共用 `selected`，所以每次点选都要落一次 —— 中途切题、
 * 下拉刷新、退出重进都靠它恢复。多选全部取消时删掉这条记录，
 * 让题号条回到「未作答」：用户取消选择就等于这题还没答。
 */
function recordChoiceDraft(q) {
  const next = { ...roundAnswers.value }
  if (!selected.value.length) {
    delete next[q.id]
  } else {
    next[q.id] = {
      // 考试中不记录对错（交卷时统一结算）；简答题自评过的保留原状态
      status: next[q.id]?.status || '',
      selected: selected.value.slice(),
    }
  }
  roundAnswers.value = next
  // 每答一题就落快照：刷新后能接着答，而不是从头再来
  savePracticeSession()
}

/** 「提交答案」：普通刷题的单选/多选共用（考试卷没有这一步） */
function submitAnswer() {
  if (!selected.value.length || !current.value) return
  commitResult(judgeChoice(current.value, selected.value))
}

/**
 * 题卡的客观状态：给底部操作区与题号条共用。
 *
 * - `done`：本题已作答（本轮有记录），题号条据此上色
 * - `answered`：已提交，底部要显示「下一题 →」而不是「提交答案」
 * 两者在同一轮里通常一致，但回顾态（`reviewing`）下 `answered` 恒为真而
 * `done` 只反映当时是否真的答过 —— 分开命名是为了不把两件事混成一个变量。
 */
const answeredIds = computed(() => new Set(Object.keys(roundAnswers.value)))

/**
 * 题号条用的「这题答过没有」。
 *
 * 单独抽成函数是为了**统一 id 的类型**：`roundAnswers` 是对象，
 * 键一律是字符串（`11` 存进去也变 `'11'`）；而 `q.id` 在数据里是数字。
 * 直接 `set.has(q.id)` 永远查不到 —— 表现为「答完了格子不变色」。
 *
 * 不走 `computed` 缓存：一轮 25 题、每次切题重算一遍也就 25 次 `has`。
 */
function isAnswered(q) {
  return answeredIds.value.has(String(q.id))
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

/**
 * 「下一题」的起点：有在途切题时**从它的落点算**，而不是从当前屏算。
 *
 * 连点「下一题」时，第一下之后 `cursor` 还没变（要等 180ms 落地），
 * 若每次都按 `cursor + 1` 算，第二下算出来的目标和第一下相同，
 * 表现为「狂点半天只前进一题」。用户抱怨的「点太快」正是这种。
 */
function nextIndexFrom() {
  return (slidePending >= 0 ? slidePending : cursor.value) + 1
}

/** 选择题「下一题」手动跳过等待 */
function continueNext() {
  /**
   * **不在这里 `clearTimers()`**。
   *
   * 早先它在最前面清表，把正在等落地的切题定时器一起清掉了，
   * 于是连点时页面卡在「滑动中」（`opacity: 0`）且再也切不动 ——
   * 用户报的「下一题点太快，整个页面直接卡黑屏了」。
   * 现在收尾交给 `goTo()` 自己处理（它会先把在途那一次落地），
   * 这里只在真正要结束本轮时才清。
   */
  /**
   * 考试卷的「下一题」**只是翻页**，到末题就停住。
   *
   * 早先末题这支按钮兼任「完成本轮」，点一下就出成绩单 ——
   * 考试里没有「答到最后一题自动交卷」这种事，交卷是用户的决定。
   * 现在它永远是「下一题 →」，末题置灰；交卷是旁边那支独立按钮。
   */
  if (isDrill.value && !reviewing.value) {
    if (cursor.value >= total.value - 1) {
      flashLast()
      return
    }
    goTo(nextIndexFrom())
    return
  }

  if (cursor.value >= total.value - 1) {
    clearTimers()
    finish()
  } else {
    goTo(nextIndexFrom())
  }
}

/**
 * 考试卷第底部的「上一题」。
 *
 * 与 `continueNext()` 对称，但**只服务考试卷**：普通刷题的底部按钮
 * 在未判定前是「提交答案」，没有回退这一步 —— 那里的「上一题」走
 * 左滑 / ← 键 / 题号条，语义上是「回去看已判定过的题」，不该和
 * 提交按钮抢同一个位置。
 *
 * 起点同样优先取在途落点（`stepFrom` 的 `base`），否则连点「上一题」
 * 会和连点「下一题」一样卡在同一个目标上。
 */
function continuePrev() {
  const { base, target } = stepFrom(-1)
  if (base <= 0) {
    flashFirst()
    return
  }
  goTo(target)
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

// 注：switchStudyMode / applyStudyMode 定义在 startStudy 旁边 —— 两者共用
// 状态复位逻辑，放一起才看得出「同一处改动要同时满足 replace 和 push 两种需求」。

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

  // 选择题：A-D 选择、Enter 提交（考试卷里 Enter 只是翻页）
  const key = e.key.toUpperCase()
  const optionKeys = (current.value.options || []).map((o) => o.key)
  if (optionKeys.includes(key)) {
    e.preventDefault()
    onSelect(key)
  } else if (e.key === 'Enter' && isDrill.value) {
    // 考试卷没有「提交答案」这一步，Enter 改为「翻到下一题」
    e.preventDefault()
    continueNext()
  } else if (e.key === 'Enter' && !submitted.value) {
    /**
     * Enter 提交**只对多选题有意义**。
     *
     * 单选已经回到「按 A-D 就判定」（见 `onSelect`），选中即作答，
     * 没有待确认的状态，按 Enter 自然什么都不用做。
     *
     * 曾经这里写着「单选改成先选后提交之后，键盘流也需要一个确认键」——
     * 那是 `6e1837e` 引入的回归带来的补丁：因为单选被改成了先选后提交，
     * 才不得不补一个 Enter。单选判定改回即时之后，这个补丁也跟着不需要了。
     */
    if (multiple.value) {
      e.preventDefault()
      submitAnswer()
    }
  } else if (e.key === 'ArrowRight' && submitted.value) {
    e.preventDefault()
    continueNext()
  }
}

// ---------- 滑动手势 ----------

const stageRef = ref(null)

/**
 * 题号条的容器。
 *
 * 用途只有一个：切题后把当前格子滚进可视区。
 * 25 题的条子不可能全部塞进手机宽度，用户跳到第 20 题之后，
 * 若条子不跟着走，下一次看到的就是一堆「已经划过去」的旧题号。
 */
const stripRef = ref(null)
/** 外层行（条子 + 交卷）的引用：量的是它的宽度，不是条子的 */
const stripBarRef = ref(null)
/** 滑动栏的轨道：可见的横向滚动条，滑块位置由它反推 */
const scrollbarRef = ref(null)

/**
 * 条子的实测排版（格宽 / 间距 / 一屏几整格）。
 *
 * 为什么要算：用户报了「11 显示不全」，然后自己给出了答案
 * 「就显示 10 题吧…交卷横向可以做大一点，做到 11 左边框线的位置」。
 * 半格的根因是滚动区宽度 = 剩下的所有宽度，而格子是固定 30px + 6px 间距，
 * 除不尽就必然切在第 11 格中间。CSS 的 flex / grid 摊的是缝隙，
 * 没有「整格」这个概念，所以只能量到实际宽度后用 JS 解出整格数。
 * 计算本身在 `utils/qstripLayout.js`，那里有完整推导，也能单测。
 */
const stripLayout = ref(null)

/**
 * 量一次宽度并重算排版。
 *
 * 量 `.qstrip-bar`（整行）而不是 `.qstrip`（滚动区）：
 * 条子自己的宽度就是这里算出来的结果，拿它当输入会自我循环。
 */
function measureStrip() {
  const bar = stripBarRef.value
  const el = stripRef.value
  if (!bar || !el) return
  // jsdom 没有布局，clientWidth 恒为 0；返回 null 让调用方退回纯 CSS 表现
  const width = bar.clientWidth
  if (!width) return
  // 题号到三位数后格子会被内容撑宽，实测一格才能保证最右一格不被切
  const firstCell = typeof el.querySelector === 'function' ? el.querySelector('.qstrip__cell') : null
  const cellW = firstCell && typeof firstCell.getBoundingClientRect === 'function'
    ? firstCell.getBoundingClientRect().width
    : 0
  const next = computeStripLayout(width, total.value, {
    submit: isDrill.value && !reviewing.value,
    cell: cellW,
  })
  const prev = stripLayout.value
  if (
    prev &&
    next &&
    prev.cell === next.cell &&
    prev.gap === next.gap &&
    prev.visible === next.visible &&
    prev.width === next.width &&
    prev.submit === next.submit
  ) {
    return // 没变就别写，否则每次滚动都触发一次重排
  }
  stripLayout.value = next
  nextTick(() => {
    syncStripScroll()
    updateStripFade()
    measureScrollbar()
  })
}

/** 视口变化：先重算排版，再校正滚动位置与渐隐 */
function onViewportResize() {
  measureStrip()
  updateStripFade()
  // 轨道宽度跟视口一起变，滑块长度要重算
  nextTick(measureScrollbar)
}

/**
 * 把条子的滚动位置对齐到整格。
 *
 * 两个时机调：
 * 1. **切题后** —— 当前题滚出视野才挪屏，且挪整屏（不把当前题怼到左边缘，
 *    那样看不出上下文）；
 * 2. **手指拖完松手后**（`@scrollend`，以及无 `scrollend` 的浏览器的防抖兜底）——
 *    随便拖到哪儿都吸附到最近的格线，停手时永远不出现半格。
 *
 * 这就是用户要的「滑动条」手感：从第 25 题往回拖，一路可以拖到第 1 题，
 * 停在哪一格就以那一格为屏首。
 */
function snapStrip() {
  const el = stripRef.value
  const layout = stripLayout.value
  if (!el || !layout || typeof el.scrollLeft !== 'number') return
  const target = snapScrollLeft(el.scrollLeft, layout, total.value)
  if (Math.abs(target - el.scrollLeft) > 0.5) el.scrollLeft = target
  // scrollLeft 被浏览器取整/吸附过，滑块位置要跟着落到同一个值
  syncScrollbar()
}

/** 切题后让当前题落在视野内（只在真的滚出去时挪，且挪整屏） */
function syncStripScroll() {
  const el = stripRef.value
  const layout = stripLayout.value
  if (!el || !layout || typeof el.scrollLeft !== 'number') return
  const target = scrollLeftForCursor(cursor.value, el.scrollLeft, layout, total.value)
  if (Math.abs(target - el.scrollLeft) > 0.5) el.scrollLeft = target
  syncScrollbar()
}

/** 滚动结束的防抖兜底：不支持 `scrollend` 的浏览器靠它吸附 */
let snapTimer = null

/**
 * 滑动栏的实测轨道宽度与当前滑块几何。
 *
 * 用户原话：「滑动太生硬了，搞成滑动栏吧」。
 * 前两轮只做到「按住格子能拖」，没有任何可见提示：看不出右边还有题、
 * 不知道自己滑到哪、更不能一把拉到底。这条可见滑块一次解决三件事。
 */
const scrollbarTrack = ref(0)
const scrollbarLeft = ref(0)
/** 悬浮/拖动时高亮滑块 */
const scrollbarActive = ref(false)

/**
 * 当前滑块几何（一屏装完时为 null）。
 *
 * 轨道宽度优先用实测值；还没量到时退回条子的排版宽度
 * （两者本来就同宽），这样滑块**首帧就有几何**，
 * 不会出现「栏出来了但滑块是空的」那一下闪烁。
 */
const thumb = computed(() =>
  thumbGeometry(
    scrollbarTrack.value || stripLayout.value?.width || 0,
    stripLayout.value,
    total.value,
    scrollbarLeft.value
  )
)

/**
 * 要不要渲染滑动栏 —— 唯一判据是「条子确实溢出了」。
 *
 * 这里**不能**依赖 `thumb`：滑块几何要轨道宽度，轨道宽度又要量
 * 一个只有渲染出来才存在的元素 —— 先判 `thumb` 就成了死循环，
 * 元素永远不出现（当初那版就是这么哑掉的）。
 * 溢出与否是纯布局问题（`maxFirstIndex > 0`），不量 DOM 也知道。
 */
const showScrollbar = computed(() => !!stripLayout.value && maxFirstIndex(stripLayout.value, total.value) > 0)

/** 量一次轨道宽度（它和条子同宽，但独立量，避免跟 `--qstrip-width` 耦合） */
function measureScrollbar() {
  const el = scrollbarRef.value
  if (!el || typeof el.clientWidth !== 'number' || !el.clientWidth) {
    scrollbarTrack.value = 0
    return
  }
  scrollbarTrack.value = el.clientWidth
}

/**
 * 滑动栏一出现就量轨道宽度。
 *
 * 不能只靠 `measureStrip()` 里那次 `measureScrollbar()`：
 * 那一次跑的时候 `showScrollbar` 可能刚变 true、元素还没上屏，
 * `scrollbarRef` 是 `null`，轨道宽度就永远是 0，滑块永远不显示。
 */
watch(showScrollbar, (on) => {
  if (on) nextTick(measureScrollbar)
})

/**
 * 拖动滑块：把滑块左边缘换算回条子的 `scrollLeft`。
 *
 * 用 `pointercapture` 而不是全局监听：手/鼠标滑出轨道也不断线，
 * 且松手自动收尾，不会漏掉 `pointerup` 让滑块粘在指针上。
 */
let thumbDrag = null

function onThumbDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const el = scrollbarRef.value
  const g = thumb.value
  if (!el || !g) return
  e.preventDefault()
  scrollbarActive.value = true
  thumbDrag = {
    pointerId: e.pointerId,
    grabX: e.clientX - (el.getBoundingClientRect().left + g.thumbLeft),
    track: el.getBoundingClientRect().left,
    width: g.thumbWidth,
  }
  if (typeof e.target.setPointerCapture === 'function') {
    e.target.setPointerCapture(e.pointerId)
  }
}

function onThumbMove(e) {
  if (!thumbDrag || e.pointerId !== thumbDrag.pointerId) return
  const travel = scrollbarTrack.value - thumbDrag.width
  if (travel <= 0) return
  const wantLeft = e.clientX - thumbDrag.track - thumbDrag.grabX
  const left = Math.min(Math.max(wantLeft, 0), travel)
  const target = scrollLeftFromThumb(
    scrollbarTrack.value,
    stripLayout.value,
    total.value,
    left,
    thumbDrag.width
  )
  const el = stripRef.value
  if (el && typeof el.scrollLeft === 'number') el.scrollLeft = target
}

function onThumbUp(e) {
  if (!thumbDrag || e.pointerId !== thumbDrag.pointerId) return
  thumbDrag = null
  scrollbarActive.value = false
  if (typeof e.target.releasePointerCapture === 'function') {
    try {
      e.target.releasePointerCapture(e.pointerId)
    } catch {
      /* 已经释放过，忽略 */
    }
  }
  snapStrip()
}

/**
 * 点轨道空白处：把滑块中心移到点击处（一步跳过去，而不是翻一屏）。
 *
 * 手机上轨道只有十几像素高，点空白是最省力的用法 ——
 * 用户要「滑动栏」，指的就是这种滚动条式交互。
 */
function onTrackDown(e) {
  const el = scrollbarRef.value
  const g = thumb.value
  if (!el || !g) return
  const rect = el.getBoundingClientRect()
  const x = e.clientX - rect.left
  // 点在滑块自己身上交给 onThumbDown，不然会先跳一下再跟着拖
  if (x >= g.thumbLeft && x <= g.thumbLeft + g.thumbWidth) return
  const left = Math.min(Math.max(x - g.thumbWidth / 2, 0), rect.width - g.thumbWidth)
  const target = scrollLeftFromThumb(el.clientWidth, stripLayout.value, total.value, left, g.thumbWidth)
  const strip = stripRef.value
  if (strip && typeof strip.scrollLeft === 'number') strip.scrollLeft = target
  snapStrip()
}

function onStripScroll() {
  updateStripFade()
  syncScrollbar()
  if (snapTimer) clearTimeout(snapTimer)
  snapTimer = setTimeout(snapStrip, 140)
}

/** 把条子的 `scrollLeft` 反映到滑块位置上 */
function syncScrollbar() {
  const el = stripRef.value
  if (!el || typeof el.scrollLeft !== 'number') return
  if (!scrollbarTrack.value) measureScrollbar()
  scrollbarLeft.value = el.scrollLeft
}

function onStripScrollEnd() {
  if (snapTimer) clearTimeout(snapTimer)
  snapStrip()
  syncScrollbar()
}

/**
 * 条子的尺寸监听。
 *
 * `window.resize` 只覆盖视口变化；方向切换、字体加载、交卷按钮出现/消失
 * 都会让整行宽度变而视口不变，光靠 resize 会漏，那就又切半格了。
 */
let stripObserver = null
function watchStripSize() {
  if (stripObserver || typeof ResizeObserver === 'undefined') return
  const bar = stripBarRef.value
  if (!bar) return
  stripObserver = new ResizeObserver(() => measureStrip())
  stripObserver.observe(bar)
}

/**
 * 条子的**拖动滚动**绑定。
 *
 * `overflow-x: auto` 在桌面浏览器里用鼠标拖是不滚的（原生拖拽滚动只给触摸
 * 和触控板），而这里又把滚动条藏了 —— 于是鼠标用户完全没有横滑手段，
 * 拖上去 `scrollLeft` 一动不动。用户原话：「滑动呢？滑不了啊」。
 *
 * 三星手机那种触摸场景本来就能原生横滚，`attachDragScroll` 内部会跳过触摸，
 * 不跟浏览器抢。
 *
 * 松手后要吸附：拖动过程中不能让位（那会跟手），只能等 `pointerup`。
 */
let detachStripDrag = null
function watchStripDrag() {
  if (detachStripDrag) return
  const el = stripRef.value
  if (!el) return
  detachStripDrag = attachDragScroll(el, { onEnd: snapStrip })
}

/**
 * 条子元素出现/消失时重绑拖动。
 *
 * 不能在 `onMounted` 里只绑一次：题卡是 `v-else-if="current"`，
 * 首帧题库还没读完，`.qstrip` 根本不存在，`stripRef` 是 `null`，
 * 那一次绑定就静默丢失了 —— 之后元素再出现也没人补绑。
 * 表现正是「条子看得见，但鼠标拖不动」。
 */
watch(stripRef, () => {
  if (detachStripDrag) {
    detachStripDrag()
    detachStripDrag = null
  }
  nextTick(watchStripDrag)
})

/*
 * 题目数量 / 交卷按钮一出现就重算。
 *
 * 首帧挂载时 `queue` 常常还是空的（题库异步读），`computeStripLayout`
 * 对 `total = 0` 返回 `null`，条子就退回纯 CSS。之后再没人叫它 ——
 * `.qstrip-bar` 的宽度一点没变，ResizeObserver 不会回调。
 * 所以必须由「题数」和「这一行有没有交卷」来触发。
 */
watch(
  () => [total.value, isDrill.value && !reviewing.value],
  () => nextTick(measureStrip)
)

/**
 * 把当前题号滚到条子中间附近。
 *
 * 用 `scrollIntoView({ inline: 'center' })` 而不是手算 scrollLeft：
 * 格子的实际宽度由字号和内边距决定（两位数题号更宽），
 * 手算就得在这里复制一份排版常数，改样式必漏。
 *
 * `block: 'nearest'` 是必须的 —— 默认 `block: 'start'` 会把整个页面
 * 竖向滚一下，题号条自己就把题目顶出了屏幕。
 *
 * jsdom 没有布局也没有 `scrollIntoView`，测试挂载时这里必须安然跳过；
 * 真机上 `scrollIntoView` 一定存在，所以只判存在性，不做降级垫片。
 */
function scrollStripToCursor() {
  // 有实测排版时走整格对齐（不会切半格）；没有（jsdom）再退回 scrollIntoView
  if (stripLayout.value) {
    syncStripScroll()
    return
  }
  const el = stripRef.value
  if (!el || typeof el.querySelector !== 'function') return
  const cell = el.querySelector('.qstrip__cell--on')
  if (!cell || typeof cell.scrollIntoView !== 'function') return
  cell.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' })
}

watch(cursor, () => {
  // 等 v-for 把 `--on` 类打上去再滚，否则查到的是上一题
  nextTick(() => {
    scrollStripToCursor()
    updateStripFade()
  })
})

/**
 * 条子两端要不要加「还有更多」的渐隐提示。
 *
 * 早先它还兼职遮半格：用户报了「题号条会有只显示半个的情况」，
 * 那时切边没法避免（滚动区宽度除不尽），只好把切到的那半格淡出，
 * 让它读起来是「往那边还有」而不是「画错了」。
 *
 * **现在半格本身已经不出现了** —— `measureStrip()` 把条子宽度取成整数格，
 * 右边缘永远落在格线上。遮罩因此降级为纯粹的进度提示：
 * 哪一侧还有没滚到的格子就淡一下。仍然保留，因为它比任何文字都直接。
 *
 * 左右各判一次：初始状态右边有、滑到末尾时左边有。
 */
const stripFade = ref({ before: false, after: false })

function updateStripFade() {
  const el = stripRef.value
  if (!el || typeof el.scrollLeft !== 'number') return
  const max = el.scrollWidth - el.clientWidth
  if (max <= 1) {
    // 一屏装得下：两侧都不切边，不该有任何遮罩
    if (stripFade.value.before || stripFade.value.after) {
      stripFade.value = { before: false, after: false }
    }
    return
  }
  const before = el.scrollLeft > 1
  const after = el.scrollLeft < max - 1
  if (before !== stripFade.value.before || after !== stripFade.value.after) {
    stripFade.value = { before, after }
  }
}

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
  // 首屏要测量：条子宽度是算出来的，量不到就不知道一屏放几格
  nextTick(() => {
    measureStrip()
    watchStripSize()
    watchStripDrag()
    updateStripFade()
  })
  window.addEventListener('resize', onViewportResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onViewportResize)
  // ResizeObserver 是原生对象，组件卸载后仍会回调到已销毁的 ref
  if (stripObserver) {
    stripObserver.disconnect()
    stripObserver = null
  }
  if (detachStripDrag) {
    detachStripDrag()
    detachStripDrag = null
  }
  clearTimers()
  // 倒计时是 interval，必须显式清理，否则组件卸载后仍在跑
  stopCountdown()
  if (total.value) persistProgress()
})

/**
 * 顶栏分段控件的选项：顺序 / 随机（决定队列顺序）。
 *
 * 题型（选择/简答）**不在这里** —— 它是专项模式顶栏右侧的 `TYPE_MODE_OPTIONS`：
 * 写进同一个 `studyMode`（practice=选择、memorize=简答）。
 * 两者是不同维度，各有各的控件，不能互换位置。
 */
const modeOptions = computed(() =>
  PRACTICE_MODES.filter((m) => m !== 'wrong').map((m) => ({
    value: m,
    label: m === 'random' ? '随机' : '顺序',
  }))
)

/**
 * 专项模式顶栏的题型切换：选择 ↔ 简答。
 *
 * 普通做题 / 背题模式在上一页已经选定了题型，题卡页不再提供切换；
 * 只有专项模式在同一个分类里还保留「选择题 / 简答题」两种刷法，
 * 由这组按钮切换（值仍是 `studyMode`，与队列构建同一口径）。
 */
const TYPE_MODE_OPTIONS = [
  { value: 'practice', label: '选择' },
  { value: 'memorize', label: '简答' },
]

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
 * 弹窗里当前展开的知识域（空字符串 = 停在「分组层」）。
 *
 * 2027-01 加的这层：分类已 37 个，平铺一屏根本看不到「数据库与存储」里
 * 到底有哪几个库，用户要逐格扫。先出 9 个知识域、点开才出分类，
 * 每屏最多 10 格 —— 分组表复用题库页的 `CATEGORY_GROUPS`，两处口径一致。
 */
const pickGroup = ref('')

/** 各分类的题量（题库里实际存在的分类才有） */
const pickCounts = computed(() => {
  const counts = {}
  bank.questions.forEach((q) => {
    counts[q.category] = (counts[q.category] || 0) + 1
  })
  return counts
})

/**
 * 专项模式的分组列表（9 个知识域，带汇总题量）。
 *
 * 用 `groupCategories` 而不是自己遍历 `CATEGORY_GROUPS`：那个函数已经处理了
 * 「只保留真的有题的分组」「组内按题量降序」两件事，题库页看到的顺序与这里一致。
 * 空分组直接不出现 —— 点进去没有分类比少一个入口更让人困惑。
 */
const groupOptions = computed(() => {
  const counts = pickCounts.value
  return groupCategories(
    CATEGORIES.filter((c) => counts[c]),
    (c) => counts[c] || 0
  ).map((g) => ({
    name: g.name,
    hint: g.hint,
    categories: g.categories,
    count: g.categories.reduce((sum, c) => sum + (counts[c] || 0), 0),
  }))
})

/** 当前展开的分组；没展开时为 null（模板据此决定渲染哪一层） */
const pickGroupInfo = computed(
  () => groupOptions.value.find((g) => g.name === pickGroup.value) || null
)

/**
 * 展开的那个分组里的分类（带题量）。
 *
 * 题量显示的是**该分类全部题**，不按题型拆：专项模式进去之后
 * 还能在「选择 / 简答」之间切，选之前不需要先决定刷哪种。
 */
const groupCategoryOptions = computed(() => {
  const info = pickGroupInfo.value
  if (!info) return []
  const counts = pickCounts.value
  return info.categories.map((name) => ({ name, count: counts[name] || 0 }))
})

/** 打开弹窗时默认为空：不预选分类，也从分组层开始 */
function openPick() {
  pickDraft.value = ''
  pickGroup.value = ''
  pickingCategory.value = true
}

/** 取消：直接关弹窗，仍停在「选择练习方式」页 */
function cancelPick() {
  pickingCategory.value = false
  pickDraft.value = ''
  pickGroup.value = ''
}

/**
 * 展开一个分组。
 *
 * 同时清空 `pickDraft` —— 否则会出现「上一步选过 A 分类、退回来点开另一个分组」
 * 的尴尬局面：选中态看不见，但「确定」是亮的，点下去进的是看不见的那题池。
 */
function openGroup(name) {
  pickGroup.value = name
  pickDraft.value = ''
}

/** 退回分组层，同样清掉草稿 */
function backToGroups() {
  pickGroup.value = ''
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
  pickGroup.value = ''
  started.value = true
  exited.value = false
  study.clearProgress()
  /**
   * **push 而不是 replace** —— 见 startStudy 里的说明。
   * 「选择页 → 开始刷专项」同样是往下走一层，需要一层历史兜住返回。
   *
   * 这里改了 category/mode/studyMode 三项，`watch([mode, studyMode, category, ...])`
   * 会跑 `hydrateCategory` + `build()` 重建队列 —— 所以不用自己调 build。
   */
  router.push({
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

/**
 * 切换练习模式的**本地状态**（不动路由）。
 *
 * 抽出来是因为有两个调用方，但它们对路由的需求相反：
 * - 答题中顶栏的模式切换 `switchStudyMode`：同级切换 → `replace`
 * - 选择页点「做题 / 背题」`startStudy`：进入下一层 → `push`
 *
 * 而且 `startStudy` 还要把 `started=1` 一并写进去，两次导航会打架
 * （详见那边的说明），所以状态复位和导航必须能分开调。
 */
function applyStudyMode(nextStudyMode) {
  study.clearProgress()
  // 先按新模式决定答案展开态，避免路由切换那一瞬还是旧状态
  expanded.value = nextStudyMode === 'memorize'
}

/**
 * 答题中切换练习模式（刷题 / 背题）：清掉旧进度并按新模式重建队列。
 *
 * 这里用 `replace` 是对的：刷题中在两种模式之间来回切是**同级切换**，
 * 不是进入下一层。压历史会让「返回」变得不可预期。
 */
function switchStudyMode(nextStudyMode) {
  if (studyMode.value === nextStudyMode) return
  applyStudyMode(nextStudyMode)
  router.replace({ path: '/practice', query: { ...route.query, studyMode: nextStudyMode } })
}

/** 选定练习方式并开始 */
function startStudy(next) {
  started.value = true
  // 重新开始答题：解除「已退出」封锁
  exited.value = false

  /**
   * **一次性算好目标 query，只导航一次。**
   *
   * 踩过（2026-12，改 push 时引入）：这里是先 `push({started:'1'})`、
   * 紧接着 `switchStudyMode` 里再 `replace({...route.query, studyMode})`。
   * 两次导航都在同一个 tick 里发出，而第二次读到的 `route.query`
   * **还是第一次生效前的旧值**（少了 `started`）—— 于是刚写进去的
   * `started=1` 被 replace 抹掉，用户选完模式又被弹回选择页。
   *
   * 更糟的是 `push` 之后跟一次 `replace`，在部分浏览器里会把刚压上的
   * 那一层顶掉，返回键又回到「无路可退」。修法就是合并成一次导航。
   */
  const query = { ...route.query, started: '1' }

  /**
   * 从专项模式的分类选择进来 → 清掉专项标记。
   *
   * 选择页上点「做题 / 背题」的语义是「刷全库」，若还留着 `special=1`，
   * 顶栏会继续显示分类专项的题型分段、队列也仍被限制在旧分类里。
   */
  if (query.special === '1') {
    delete query.special
    delete query.category
  }

  const modeChanged = studyMode.value !== next
  if (modeChanged) {
    applyStudyMode(next)
    query.studyMode = next
  }

  /**
   * 把「已开始答题」写进 URL，并**压一层历史**。
   *
   * started 只存在内存里，刷新就复位 → 页面回落到「选择练习方式」，
   * 用户抱怨「刷题页一刷新就退回选模式」。写进 URL 后刷新能读回来。
   *
   * ## 为什么这里是 push 而不是 replace（2026-12 bug）
   *
   * 用户反馈：「不管进什么模式，只要一返回就回到桌面去了」。
   *
   * 根因不在刷题页，而在**历史栈只有一层**：底部四个 tab 各自用
   * `replace` 切（同级切换，刻意不压历史，见 tests/history-hygiene），
   * 于是用户点「刷题」tab 进来时，历史栈里就只有 `/practice` 一条，
   * `history.length === 1`、没有可退回的条目。
   * 再从选择页点「做题模式」时如果还是 replace，栈**依然只有一层** ——
   * 这时按返回（页内箭头 / 安卓物理返回 / 侧滑手势）就是「无路可退」，
   * 浏览器/WebView 于是把整个应用弹掉，用户看到的就是「回到桌面」。
   *
   * 修法：把「选择页 → 开始答题」当成**进入下一层**，用 push 压一层。
   * 栈变成 `["/practice", "/practice?started=1"]`，返回就落到「选择练习方式」。
   * 这与 `resolveBackAction` 的既定原则一致：同级切换不压历史，
   * 进入下一层要压。
   *
   * 不能靠 TabBar 改 push 来修 —— 那会让四个 tab 越切越深，
   * 重现「赛博鬼打墙」（history.length 2→6）。
   */
  const needsNav = route.query.started !== '1' || route.query.special === '1' || modeChanged
  if (needsNav) router.push({ path: '/practice', query })

  if (modeChanged) {
    /**
     * 模式变了 → 交给 `watch([mode, studyMode, category, reviewKind])`：
     * 它会补答案再 `build()` 重建队列。
     *
     * 这里不能自己再 build 一次 —— 会和 watcher 撞在一起，
     * 同一个 tick 里建两遍队列，随机模式还会洗出不同结果。
     */
    return
  }

  /**
   * 模式没变 → 没有 watcher 会跑，必须自己出队列 + 补答案。
   *
   * **先 build 再补答案**（2026-12 用户反馈「进入刷题模式白屏一会才显示」）：
   * 索引里已经有题干/分类/题型/难度，足够渲染第一张卡；
   * 答案/选项/解析随后补进来即可，`refreshQueueFromBank` 会就地替换对象。
   *
   * 早先这里是 `hydrateCategory('').then(build)` —— 即「等 28 个分片
   * 共 6.29 MB 全部到齐才允许出现题卡」，移动端就是一段白屏。
   */
  build()
  persistProgress()
  hydrateAnswersProgressively()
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
   *
   * ## 能退就退，退不了才 replace（2026-12）
   *
   * `startStudy`/`startSpecial` 现在用 push 进入答题态，历史栈是
   * `["/practice", "/practice?started=1"]`。此时返回的正确动作是**弹掉栈顶**
   * （`router.back()`），落到下面那条 `/practice` 上。
   *
   * 如果这里仍然硬 replace，历史就变成 `["/practice", "/practice"]` ——
   * 两条一模一样的记录。用户之后按一次设备返回，「退了一步」却还是选择页，
   * 看起来像返回键坏了（这正是 utils/backNavigation 里说的「赛博鬼打墙」）。
   *
   * 用 `resolveBackAction` 判断：来路确实是 `/practice` 才真退一步，
   * 否则（例如直接从外部链接/冷启动进来）replace 补位。
   * 界面状态的复位交给上面那个 `route.query.started` watcher。
   */
  const action = resolveBackAction('/practice', window.history.state)
  if (action.type === 'back') {
    router.back()
    return
  }
  const next = { ...route.query }
  delete next.started
  delete next.special
  delete next.category
  router.replace({ path: '/practice', query: next })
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

      布局：左「返回」· 中进度 + 进度条 · 右「顺序胶囊」；专项模式右侧另有「选择 / 简答」题型切换。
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

      <!-- 题目顺序：整体一个圆角胶囊，中间分割（外框沿用旧版模式切换按钮的圆角外观）。复习赛不显示 -->
      <div
        v-if="!isReview"
        class="ptop__seg"
        role="radiogroup"
        aria-label="题目顺序"
      >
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

      <!--
        专项模式：题型切换（选择 / 简答）。
        普通做题 / 背题模式在上一页已选定题型，这里不再放切换按钮；
        只有专项模式还在同一个分类里保留两种题型，才需要这组开关。
        复习赛是抽出来的一场卷，不显示。
      -->
      <div
        v-if="isSpecial && !isReview"
        class="ptop__seg ptop__type"
        role="radiogroup"
        aria-label="题型"
      >
        <button
          v-for="opt in TYPE_MODE_OPTIONS"
          :key="opt.value"
          class="ptop__seg-item"
          :class="{ 'ptop__seg-item--on': studyMode === opt.value }"
          role="radio"
          :aria-checked="studyMode === opt.value"
          @click="switchStudyMode(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>

      <!--
        每日一刷的倒计时：放在顶栏**最右端**。
        它是「限时」这件事的唯一提示，需要一眼能看到；
        复习赛本身没有顺序胶囊和题型切换，右侧正好留出位置。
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
          <span class="picker__desc">只刷一个分类 · 顺序随机自选 · 选择简答自选</span>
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
      分类多（37 个、还会继续涨）所以分两层：先出 9 个知识域，点开才出它的分类；
      中间区域仍给固定最大高度 + 内部滚动，标题栏和底部按钮始终可见。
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
          <h2 id="catmask-title" class="catbox__title">
            {{ pickGroupInfo ? pickGroupInfo.name : '选择分类' }}
          </h2>
          <p class="catbox__desc">
            <template v-if="pickGroupInfo">{{ pickGroupInfo.hint }} · 只刷选中的这个分类</template>
            <template v-else>先选一个知识域，再选里面的具体分类</template>
          </p>
        </div>

        <!-- 第一层：知识域。点一下才展开它们下面的分类 -->
        <div v-if="!pickGroupInfo" class="cat-grid">
          <button
            v-for="g in groupOptions"
            :key="g.name"
            class="cat-chip cat-chip--group"
            @click="openGroup(g.name)"
          >
            <span class="cat-chip__dot" aria-hidden="true" />
            <span class="cat-chip__name">{{ g.name }}</span>
            <span class="cat-chip__count">{{ g.count }}</span>
            <span class="cat-chip__chev" aria-hidden="true">›</span>
          </button>
        </div>

        <!-- 第二层：该知识域下的分类，在这里才真正选中 -->
        <template v-else>
          <div class="cat-grid">
            <button
              v-for="c in groupCategoryOptions"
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
        </template>

        <div class="catbox__actions">
          <!--
            左键随层级切换（2027-01）：
            - 分组层 = 「取消」，退出弹窗（回到选择练习方式）
            - 分类层 = 「‹ 返回」，退到分组层

            不能两处都用「取消」：站在分类层按「取消」会一步退到刷题页，
            刚点开的知识域白选了，还得重新点进来再找一遍。
            点遮罩仍是整窗退出 —— 那是「我反悔了」的手势，与「退一级」不同。
          -->
          <button class="btn btn--ghost" @click="pickGroupInfo ? backToGroups() : cancelPick()">
            {{ pickGroupInfo ? '‹ 返回' : '取消' }}
          </button>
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
      交卷确认（仅限时自测）。

      「交卷」在每一题都能点，代价是容易误触 —— 点错就直接跳到成绩单，
      题目全被盖住。所以先问一句，并把「已答 N / 共 M」摆出来：
      用户扫一眼就知道还有没有漏题。
    -->
    <ConfirmDialog
      :open="confirmSubmitPaper"
      title="确认交卷？"
      :desc="
        unansweredCount
          ? `还有 ${unansweredCount} 题未作答，未答按答错计分。交卷后本轮结束，不能再改。`
          : '全部题目已作答。交卷后本轮结束，不能再改。'
      "
      icon="alert"
      confirm-text="确认交卷"
      cancel-text="继续答题"
      @confirm="submitPaperYes"
      @cancel="submitPaperNo"
    >
      <div class="exit-stats">
        <div class="exit-stat">
          <span class="exit-stat__num">{{ answeredCount }}<span class="exit-stat__slash">/</span>{{ total }}</span>
          <span class="exit-stat__label">已答</span>
        </div>
        <div class="exit-stat">
          <span class="exit-stat__num">{{ remainText }}</span>
          <span class="exit-stat__label">剩余</span>
        </div>
      </div>
    </ConfirmDialog>

    <!--
      退出确认（仅限时自测答题中）。
      页内对话框而不是 window.confirm：微信内置浏览器 / 部分安卓 WebView 下
      confirm 会静默返回 false，表现为「点了完全没反应」。

      弹窗本体在 ConfirmDialog 组件里 —— 首页的开考确认用的是同一个组件。
    -->
    <ConfirmDialog
      :open="confirmExit"
      title="退出本轮自测？"
      desc="退出后本轮成绩作废，需要重新开始。"
      icon="alert"
      danger
      confirm-text="确定退出"
      cancel-text="继续答题"
      @confirm="confirmExitYes"
      @cancel="confirmExitNo"
    >
      <!-- 进度与剩余时间做成两个小指标，比塞进一句话里好读 -->
      <div class="exit-stats">
        <div class="exit-stat">
          <span class="exit-stat__num">{{ answeredCount }}<span class="exit-stat__slash">/</span>{{ total }}</span>
          <span class="exit-stat__label">已答</span>
        </div>
        <div class="exit-stat">
          <span class="exit-stat__num">{{ remainText }}</span>
          <span class="exit-stat__label">剩余</span>
        </div>
      </div>
    </ConfirmDialog>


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
        每日一刷：贴合「测试结果」的样式（卷面分 / 答对题数 / 用时）。
        其他模式保留原来的环形图（它们不是考试，不需要这种成绩单感）。
      -->
      <template v-if="isDrill">
        <h2 class="done__title">🏆 测试结果</h2>

        <!-- 超时交卷要标出来：否则用户会以为「我做完了只是错得多」 -->
        <p v-if="timedOut" class="done__timeout">⏰ 时间到，已自动交卷（未答的题按错计）</p>

        <!--
          主数字是**卷面分**，不是百分比。
          25 题 × 4 分 = 100 分，两者数值恒等 —— 同时显示等于把同一个数写两遍，
          所以只留分数：它更像一场考试的结论，百分比在这个位置反而抽象。
          分母固定 100，不随题量变，所以「68 分」在任何一轮里含义都相同。
        -->
        <div class="hero-score">
          <p class="hero-score__num">
            {{ roundSummary.knowRate }}<span class="hero-score__unit">分</span>
          </p>
          <p class="hero-score__label">卷面分（满分 100）</p>
        </div>

        <div class="score">
          <div class="score__cell">
            <strong class="score__num">{{ roundSummary.know }}<span class="score__of">/{{ roundSummary.total }}</span></strong>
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
      <!--
        题号条：横向滚动的一排题号，点一下直接跳到那一题。

        为什么需要它：原来只有「左滑 / 右滑」一种切题方式，25 题的卷子里
        想回头看第 3 题就要滑 20 多次 —— 而且滑的过程中根本不知道
        哪些题答过、哪些还没答。这一条把「跳到任意题」和「作答进度」
        合成一个控件：**已答的格子填色，没答的留白，当前题高亮描边**。

        **「交卷」钉在条子最右边**（只有考试卷有）。用户原话：
        「题号条会有只显示半个的情况，交卷按钮我觉得可以题号条最右边，
        这样两个问题都解决了」。两件事因此各归各位：
        ① 交卷是「这一卷」级别的动作，和题号条（卷子进度）同源，放在一起更近；
        ② 交卷从底部拿走后，底部不再有「小灰下一题 + 大块交卷」那种
           与点击习惯相反的一行（用户原话「底部这个感觉不符合点击使用习惯」）。
        交卷在滚动容器**外面**：它是被钉住的，不能跟着格子一起滑走。

        `js-scroll-x` 只打真正的滚动容器 `.qstrip`（`utils/gestures.js`）：
        ① CSS 上放开 `touch-action`，否则 `.stage *` 的 `pan-y` 会禁掉横滑；
        ② 手势判定据此让出横向滑动，手指在条上左右拖**滚条子而不是切题**。
        注意本元素在 `.stage` 之外（顶栏与题卡之间），上面的规则其实不作用于它，
        但标记仍要打：语义一致，且万一以后挪进舞台也不会突然失灵。
      -->
      <!--
        `--qstrip-gap` / `--qstrip-width` 由 `measureStrip()` 实测后写入：
        条子宽度取整数格，右边缘永远落在格线上，
        因此不会再有「只显示半个」的格子。没有实测值时退回 CSS 里的默认值。
      -->
      <div
        v-if="showStrip"
        ref="stripBarRef"
        class="qstrip-wrap"
        :style="{
          '--qstrip-gap': stripLayout ? `${stripLayout.gap}px` : null,
          '--qstrip-width': stripLayout ? `${stripLayout.width}px` : null,
        }"
      >
        <!-- 上排：条子 + 交卷（横排，交卷钉在右边） -->
        <div class="qstrip-bar">
          <nav
            ref="stripRef"
            class="qstrip js-scroll-x"
            :class="{
              'qstrip--fade-l': stripFade.before,
              'qstrip--fade-r': stripFade.after,
            }"
            aria-label="题目列表"
            @scroll.passive="onStripScroll"
            @scrollend="onStripScrollEnd"
          >
            <button
              v-for="(q, i) in queue"
              :key="q.id"
              class="qstrip__cell"
              :class="{
                'qstrip__cell--on': i === cursor,
                'qstrip__cell--done': isAnswered(q),
              }"
              :aria-current="i === cursor ? 'true' : undefined"
              :aria-label="`第 ${i + 1} 题${isAnswered(q) ? '，已作答' : '，未作答'}`"
              @click="goTo(i)"
            >
              {{ i + 1 }}
            </button>
          </nav>
          <!--
            `actions__submit` 这个类必须留着：交卷是各模式共用的一支主按钮选择器
            （普通刷题是「提交答案 / 下一题」，回顾态是「返回结果」），
            测试也按它点交卷。回顾态下不渲染，否则会和底部「返回结果」重复。
          -->
          <button
            v-if="isDrill && !reviewing"
            class="btn btn--primary qstrip__submit actions__submit"
            @click="askSubmitPaper"
          >
            交卷
          </button>
        </div>

        <!--
          滑动栏：一条**看得见**的横向滚动条。
          用户原话：「滑动太生硬了，搞成滑动栏吧」。

          前两轮只做到「按住格子能拖」（触摸原生 + 鼠标靠 attachDragScroll），
          但那个交互没有任何可见的东西：看不出右边还有题、不知道自己滑到哪、
          更不能一把拉到末尾。25 题要滑十几格时，一格一格拖过去很累 ——
          「生硬」说的就是这个。

          一条真的滑块同时解决三件事：轨道还在＝右边还有题（看得见）、
          滑块位置＝当前屏（知道在哪）、拖滑块或点轨道＝直达任意处（能跳）。

          `v-if="showScrollbar"`：一屏就装完时没有可滚的余地，
          这时候露一条满格轨道纯属噪音。

          无障碍：`role="scrollbar"` + `aria-valuenow/min/max`，
          键盘用户按 ←/→ 本来就能切题（见 onKeydown），这里只做读屏可感知。
        -->
        <div
          v-if="showScrollbar"
          ref="scrollbarRef"
          class="qstrip-scrollbar"
          :class="{ 'qstrip-scrollbar--active': scrollbarActive }"
          role="scrollbar"
          aria-label="题号条滑动栏"
          aria-orientation="horizontal"
          :aria-valuemin="0"
          :aria-valuemax="thumb ? thumb.maxScroll : 0"
          :aria-valuenow="Math.round(Math.min(scrollbarLeft, thumb ? thumb.maxScroll : 0))"
          @pointerdown="onTrackDown"
        >
          <div
            class="qstrip-scrollbar__thumb"
            :style="thumb ? { left: `${thumb.thumbLeft}px`, width: `${thumb.thumbWidth}px` } : null"
            @pointerdown.stop="onThumbDown"
            @pointermove="onThumbMove"
            @pointerup="onThumbUp"
            @pointercancel="onThumbUp"
          ></div>
        </div>
      </div>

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
              <!--
                选项还没补上时的占位（2026-12 渐进式加载配套）。

                题卡现在**先渲染题干**（索引里就有），选项随后由当前分类的
                分片补进来。这中间有几百毫秒：若什么都不画，用户会看到一张
                题干下面空荡荡、却又能点「提交答案」的卡片，比骨架屏更像坏了。
                所以这里明确说一句「正在加载选项」，而不是留白。
              -->
              <div v-if="optionsPending" class="options-loading" role="status" aria-live="polite">
                <span class="options-loading__dot" aria-hidden="true" />
                <span>正在加载选项…</span>
              </div>
              <ChoiceOptions
                v-else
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

                另外：答案还没补到时也不渲染（`hasAnswerData`）。
                用户截图里的空框「正确答案 ␣」就是因为这里照常渲染，
                而 `choiceAnswerText` 拿不到 options，只能给空字符串 ——
                看起来像一个加载失败的缺陷。宁可不显示，也不显示空的。
              -->
              <div
                v-if="canRevealAnswer && hasAnswerData"
                class="answer"
                :class="{ 'answer--open': expanded }"
              >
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
              <div
                v-if="canRevealAnswer && hasAnswerData"
                class="answer"
                :class="{ 'answer--open': expanded }"
              >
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
        <template v-else-if="isDrill">
          <!--
            考试卷（每日一刷 / 每日复习）：**选中即作答**，底部不再是判定入口。

            交卷已经搬到题号条最右边（见上方 `.qstrip-bar`），所以底部只剩翻页。
            这同时修掉了用户指出的「不符合点击使用习惯」：早先这里是
            「小灰下一题（96px）+ 大块交卷」并排 —— 常用的前进动作用手指最难够，
            一屏只点一次的交卷反而占了大半个拇指区。现在正相反：
            下一题铺满、够高、拇指自然落点（`≥48px`），交卷退到条子尾部。

            翻页不强求先作答（跳过的题由题号条标出来）。

            **两支按钮**：翻页是双向的。早先这里只有「下一题 →」，
            用户翻到中间想回看上一题只能去条子上点题号 —— 而在条子上
            找相邻题号比点一下按钮费力得多。位置也一样：到了中间题目，
            「上一题」和「下一题」都是常用动作，两端各占一半才对称。
            首题 / 末题分别置灰并改文案，不留「点了没反应」的灰按钮。
          -->
          <button
            class="btn actions__paper-prev"
            :disabled="cursor <= 0"
            @click="continuePrev"
          >
            {{ cursor <= 0 ? '已是第一题' : '← 上一题' }}
          </button>
          <button
            class="btn actions__paper-next"
            :disabled="cursor >= total - 1"
            @click="continueNext"
          >
            {{ cursor >= total - 1 ? '已是最后一题' : '下一题 →' }}
          </button>
        </template>
        <template v-else>
          <!--
            普通刷题 / 专项模式：**单选点选即判定**，所以这里没有「提交答案」；
            只有多选题需要这一支（要凑齐几个选项才表达完整意图）。

            这是修回 `6e1837e` 的回归：那次把 `v-if="multiple && !submitted"`
            改成了 `v-if="!submitted"`，单选于是也长出「提交答案」，
            与「点击选项作答」的预期冲突。单选走 onSelect → commitResult，
            提交后同样落到下面这支「下一题 → / 完成本轮」。
          -->
          <button
            v-if="multiple && !submitted"
            class="btn btn--primary actions__submit"
            :disabled="!selected.length || optionsPending"
            @click="submitAnswer"
          >
            <template v-if="optionsPending">正在加载选项…</template>
            <template v-else>提交答案{{ selected.length ? `（已选 ${selected.length}）` : '' }}</template>
          </button>
          <button v-else class="btn btn--primary actions__submit" @click="continueNext">
            {{ cursor >= total - 1 ? '完成本轮' : '下一题 →' }}
          </button>
        </template>
      </div>

      <p class="tips muted">
        <template v-if="short">左滑下一题 · 右滑上一题 · 空格看答案 · 1 不会 / 2 会</template>
        <template v-else-if="isDrill">左滑下一题 · 右滑上一题 · 点题号跳题 · 选完可随时改 · 交卷出成绩</template>
        <template v-else>左滑下一题 · 右滑上一题 · 点题号跳题 · A–D 选择 · Enter 提交</template>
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
  border: 1.5px solid var(--glass-border);
  /* 选择练习方式的三个入口：玻璃卡片按钮 */
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-align: left;
  transition: transform 0.14s ease, border-color 0.14s ease;
}
.picker__btn:active {
  transform: scale(0.985);
}
.picker__btn--practice {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 14%, var(--glass-bg));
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
  border-color: var(--glass-border);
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
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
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
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) * 0.1)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(calc(var(--glass-blur) * 0.1)) saturate(var(--glass-bar-saturate));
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
  /* 专项分类弹窗：厚玻璃底 + 背景模糊 + 上沿高光 */
  background: var(--glass-bg-strong);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), 0 12px 32px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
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
  border: 1px solid var(--glass-border);
  border-left: 3px solid var(--chip-hue, var(--c-primary));
  background: var(--glass-bg-strong);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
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

/**
 * 分组层的格子（2027-01）。
 *
 * 形状、行高、圆点全部沿用分类格（`.cat-chip`）—— 用户要求「这个样式不变」，
 * 加的只是一层导航，不是一套新视觉。两处差别：
 * 1. 不传 `--chip-hue`，左侧竖条与圆点落到 `--c-primary`：
 *    知识域没有自己的身份色，借分类色会让人误以为「这个组属于那个分类」；
 * 2. 右侧多一个 `›`，明确「点下去还有一层」。
 */
.cat-chip--group .cat-chip__name {
  letter-spacing: 0.2px;
}
.cat-chip__chev {
  flex-shrink: 0;
  font-size: 13px;
  line-height: 1;
  color: var(--c-text-3);
  transform: translateY(-0.5px);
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
 * 布局：左返回 · 中进度 · 右「顺序胶囊」（专项模式另有「选择 / 简答」题型切换）。
 *
 * 设计取舍（第一版被反馈「太丑」后重做）：
 * - 返回用箭头（←）而不是 ✕：✕ 暗示「关闭/丢弃」，而这里是「退回上一阶段」
 * - 顺序不再是裸文字，做成有底色的分段胶囊，与题型切换同一套视觉语言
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
  /* 与 AppHeader / TabBar 同一套：投影 + inset 玻璃边缘 + 上沿高光，全部随档位变化 */
  box-shadow: var(--glass-shadow), inset 0 0 0 1px var(--glass-border),
    inset 0 1px 0 var(--glass-highlight);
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
 * 复习赛没有顺序/题型切换，中间换成「每日复习 · 第 3/25 题」这种标题 + 进度。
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

/*
 * 顶栏分段切换：整体一个圆角胶囊，中间分割（用户：「还是顺序|随机 一整个，分割开
 * 但是外框改成那种圆角的」）。
 *
 * 「顺序 / 随机」与专项模式的「选择 / 简答」共用 .ptop__seg：
 * - 整体一个全圆角胶囊（外框沿用旧版「模式切换」按钮的圆角外观，30px 高、999px 圆角）
 * - 配色还原为原来的分段胶囊：卡片底 + 细边框、未选中灰色文字、选中段实心主色 + 白字
 * - 内部两段用 2px 间隙分割
 */
.ptop__seg {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 30px;
  padding: 2px;
  border-radius: 999px;
  /* 与全局 chip / 分段一致：玻璃底 + 玻璃描边 + 上沿高光 + 模糊，随玻璃档位变化 */
  background: var(--glass-bg-strong);
  border: 1px solid var(--glass-border);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}
.ptop__seg-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: 0;
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  color: var(--c-text-3);
  white-space: nowrap;
  transition: transform 0.12s ease, background 0.12s ease, color 0.12s ease;
}
.ptop__seg-item:active {
  transform: scale(0.96);
}
.ptop__seg-item--on {
  color: #fff;
  background: var(--c-primary);
}
/* 窄屏（≤380px）两组分段同时在场时收紧内边距与顶栏间距，给中间的进度文字留位置 */
@media (max-width: 380px) {
  .ptop {
    gap: 8px;
  }
  .ptop__seg-item {
    padding: 0 8px;
  }
  .ptop__type .ptop__seg-item {
    padding: 0 7px;
  }
}

/* ---------- 退出确认框里的两个小指标 ---------- */
/*
 * 盒子本体（遮罩 / 图标 / 标题 / 按钮）在 ConfirmDialog 组件里，
 * 这里只剩「已答 3/30 · 剩余 19:32」这两个数字格 —— 它们是退出确认独有的。
 * 早先整套弹窗在这里各写一份，与首页的开考确认逐字重复。
 */
.exit-stats {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}
.exit-stat {
  flex: 1;
  padding: 9px 6px;
  border-radius: 10px;
  background: var(--glass-bg);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.exit-stat__num {
  font-size: 15px;
  font-weight: 700;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}
.exit-stat__slash {
  margin: 0 2px;
  font-weight: 400;
  color: var(--c-text-3);
}
.exit-stat__label {
  font-size: 11px;
  color: var(--c-text-3);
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
  background: var(--glass-bg-strong);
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

/**
 * 答案卡片的实际间距就在这条上（2026-12 修「太近」）。
 *
 * 这里原本是 `margin-top: 0`，注释写着「答案展开时去掉上边距，紧贴题干下方，
 * 省出一行空间」。但答案卡片**上面紧挨着的往往不是题干**，而是
 * 「✓ 回答正确 / ✕ 回答错误」那条带底色的横幅 —— 于是横幅与
 * 「正确答案 A、B、C」直接贴在一起，中间一点缝都没有。
 *
 * ## 取 10px 而不是更大：与横幅自己的上间距对齐
 *
 * 第一版改成了 16px，用户当场发现「现在有太远了，跟上面那个间距一样不就好了」。
 * 说得对 —— `.result` 的 `margin-top` 是 10px，如果它下面留 16px，
 * 横幅就变成上紧下松，看着别扭。**对称比绝对数值更重要**：
 * 横幅上下都是 10px，它才像一条独立的分隔，而不是往上贴着内容、往下甩开答案。
 *
 * 这条选择器比 `styles.css` 里的 `.answer__body` 更具体（多一个
 * `.qcard-p__scroll` 祖先），所以**只改那边是没用的** —— 刷题页真正生效的是这里。
 */
.qcard-p__scroll .answer__body {
  margin-top: 10px;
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
 * 「正在加载选项…」占位（渐进式加载用）。
 *
 * 高度**刻意贴近真实的四个选项区**（约 4 × 52px + 间距）：
 * 若只放一行小字，选项到齐的瞬间卡片会突然长高一大截，正文被顶得跳一下。
 * 留出接近的高度，换来的是一次几乎看不见的切换。
 *
 * 不用骨架条（`.skeleton`）：那会让这一屏看起来「整页还在加载」，
 * 而实际上题干、题号条、标签都已经可读可点了 —— 只差选项。
 */
.options-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 196px;
  margin-top: 12px;
  color: var(--c-text-3);
  font-size: 13px;
  letter-spacing: 0.02em;
}

.options-loading__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-primary);
  animation: options-loading-pulse 1.1s ease-in-out infinite;
}

@keyframes options-loading-pulse {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}

/* 尊重「减少动态效果」：只留静态圆点，不做脉冲 */
@media (prefers-reduced-motion: reduce) {
  .options-loading__dot {
    animation: none;
    opacity: 0.6;
  }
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
  /* 主色淡染的玻璃胶囊：底色跟 --glass-bg 走，边缘高光跟 --glass-highlight 走 */
  background: color-mix(in srgb, var(--c-primary) 12%, var(--glass-bg));
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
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
/**
 * 错题「毕业」提示。
 *
 * ## 它夹在两条横幅中间（2026-12 修）
 *
 * DOM 顺序是 `.result`（回答正确/错误）→ `.graduate`（已移出错题本）→
 * `.answer`（正确答案卡片）。父容器 `.qcard-p__scroll` 是**普通 block**，
 * 相邻兄弟的 `margin-top` 会**合并**（取大者，不是相加）：
 *
 * | 相邻对 | 各自 margin-top | 实际间距 |
 * |---|---|---|
 * | `.result` → `.graduate` | 10 / 8 | **8px** |
 * | `.graduate` → `.answer` | 8 / 0 | **8px** |
 *
 * 别处都是 10px，只有这一段是 8px，`.graduate` 上下都偏紧。
 * 取 10px 与其它间距对齐。
 *
 * ⚠️ `.answer__body` 的 10px **不参与**这里的计算：`.answer` 自身没有 margin，
 * 且 `.answer__inner { overflow: hidden }` 形成 BFC，卡片的 `margin-top`
 * 被困在内部，所以 `.graduate` 到卡片的间距由 `.graduate` 自己决定。
 */
.graduate {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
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
  /* 解析小卡：玻璃底 + inset 边缘 / 高光（不占尺寸），随档位变化 */
  background: var(--glass-bg);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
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
  box-shadow: var(--glass-shadow), inset 0 0 0 1px var(--glass-border),
    inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-bar-saturate));
}
.actions__btn {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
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
/*
 * 考试卷底部：**「← 上一题」+「下一题 →」两支各占一半**。
 *
 * 用户原话「底部这个感觉不符合点击使用习惯」指的是：
 * 早先这里是一支 96px 的小灰「下一题」加一块大「交卷」，
 * 高频的前进动作挤在左边角落、颜色还最弱，而一屏只点一次的
 * 交卷反而占了右半边的大拇指区。位置和频率完全反了。
 *
 * 交卷搬去题号条尾部之后，这里只剩翻页 —— 先是一支铺满整行，
 * 但用户随后指出「到中间题目，应该是上下题切换的，现在只有下一题」：
 * 翻页本能是双向的，回看上一题的频率不低于前进，单支按钮把
 * 「回去检查一下」这件常事逼到条子上找相邻题号。
 *
 * 现在两支各占一半（`flex: 1`），左退右进，与手势方向一致：
 * - `min-height: 48px`：比全局 `.btn` 的 44px 再高一档，
 *   这是考试页唯一的底部操作区，值得给足触控面积
 * - 用 `.btn--plain` 那套观感（卡片底 + 描边）而不是主色实心：
 *   翻页是过程动作，终局动作（交卷）才该是实心主色，
 *   两者都用主色会分不清哪个是「结束」
 * - 首题 / 末题分别置灰并改文案，不再是一支点了没反应的灰按钮
 */
.actions__paper-prev,
.actions__paper-next {
  flex: 1;
  min-height: 48px;
  font-size: 15px;
  font-weight: 600;
  color: var(--c-text);
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}
.actions__paper-prev:active,
.actions__paper-next:active {
  background: var(--c-primary-weak);
}
.actions__paper-prev:disabled,
.actions__paper-next:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  color: var(--c-text-3);
}
.actions__paper-prev:disabled:active,
.actions__paper-next:disabled:active {
  background: var(--glass-bg);
}
/*
 * 题号条这一行：左边是横滑的格子区，右边钉着「交卷」。
 *
 * 早先 `.qstrip` 自己既当容器又当滚动区，直接铺满整行，
 * 于是格子被右边缘切掉半格（用户原话「题号条会有只显示半个的情况」），
 * 而「交卷」只能待在底部操作栏里。
 *
 * 拆成这一层之后两件事一起解决：
 * - 右侧让出交卷的位置，滚动区有了明确右边界
 * - 交卷和卷面进度放在同一行，语义上本该如此
 *
 * `min-width: 0` 是关键：flex 子项默认 `min-width: auto`，
 * 不写这一条滚动区会被内容撑开而不产生 `overflow`，条子就永远不滚。
 *
 * `gap: 6px` 必须与 `utils/qstripLayout.js` 的 `BAR_GAP` 相等。
 * 它与 `.qstrip` 的 `padding-right`（也是 6px）相加正好两个格缝，
 * 于是交卷左边界落在「第 n+1 格线 + 6px」——
 * 用户原话「交卷按钮左边向右边回缩 6 个 px」。
 */
.qstrip-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 2px;
  min-width: 0;
}

/*
 * 题号条这一整块（上排格子 + 下排滑动栏）。
 *
 * 为什么分成两层：滑动栏要**和条子同宽**，而条子本身在横排行里
 * 只占「整行减去交卷」的宽度 —— 把滑动栏塞进同一个 flex 行，
 * 它就会被当成第三个 flex 项拉满整行（实测 456 vs 362），
 * 滑块的比例和位置全算错。拆成纵向两层后宽度天然对齐。
 */
.qstrip-wrap {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
}

/*
 * 滑动栏：题号条下方那条**看得见**的横向滚动条。
 *
 * 为什么需要它（用户原话「滑动太生硬了，搞成滑动栏吧」）：
 * 前两轮让「按住格子能拖」能滚了，但那是**隐形**交互 ——
 * 看不出右边还有题、不知道自己滑到哪、更不能一把拉到末尾。
 * 25 题要滑十几格时，一格一格拖过去很累，用户说的「生硬」就是它。
 *
 * 宽度与条子对齐（`--qstrip-width`）：它描述的是"条子这个窗口"，
 * 而不是整行 —— 轨道越过交卷会让人以为交卷也在这条可滚的东西里。
 *
 * **高度只有 6px**（用户反馈「滚动栏太粗了，占了好多高度，优化一下」）：
 * 早先轨道占 14px，等于在题号条和题卡之间硬生生加了一行，
 * 把首屏的题干往下推 —— 一条辅助指示器不该有这么大的版面话语权。
 * 现在轨道与滑块同为 6px，垂直足迹从 16px 降到 8px（含外边距）。
 *
 * 触摸命中区**不靠占高度**：`::before` 向上下各溢出 7px，
 * 伪元素跟着父元素收指针事件，于是视觉 6px、可点 20px 两不误。
 * 这是这次能同时做到「细」和「好点」的关键 —— 以前是靠撑高轨道换命中率。
 */
.qstrip-scrollbar {
  position: relative;
  width: var(--qstrip-width, 100%);
  max-width: 100%;
  height: 6px;
  margin: 2px 0 0;
  border-radius: 999px;
  background: var(--c-primary-weak);
  opacity: 0.5;
  transition: opacity 0.15s ease;
  touch-action: none;
}
.qstrip-scrollbar--active {
  opacity: 1;
}
/*
 * 命中区：向上下各溢出 7px（总高 20px），视觉上仍然只有 6px。
 * 整条轨道都能点，不必精确找滑块。
 */
.qstrip-scrollbar::before {
  content: '';
  position: absolute;
  inset: -7px 0;
  border-radius: inherit;
}

/*
 * 滑块。
 *
 * `left` / `width` 由 `thumbGeometry()` 算出：
 * 长度按「一屏占全量的比例」，位置用**可用行程**（轨道 − 滑块）缩放 ——
 * 于是滚到最右时滑块右边缘正好贴住轨道右端，不会差半个滑块。
 *
 * 高度与轨道同为 6px 并直接贴合（`top: 0`），
 * 不再用 `top: 50%` + 负外边距去居中一个和轨道等高的东西 ——
 * 那会在 6px 轨道里留出 3px 的错位，滑块看起来"浮"在轨道上。
 * 拖动时不能选中文本，也不需要原生拖拽（`touch-action: none` 已挡）。
 */
.qstrip-scrollbar__thumb {
  position: absolute;
  top: 0;
  height: 100%;
  border-radius: 999px;
  background: var(--c-primary);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}
.qstrip-scrollbar__thumb:active {
  cursor: grabbing;
}

/*
 * 横滑的格子区。
 *
 * 布局要点：
 * - 宽度由 `--qstrip-width` 实测写入，**恰好等于整数格之和** ——
 *   这是「不再出现半个格子」的全部要害：右边缘永远落在格线上。
 *   没有实测值时（首帧 / jsdom）退回 `auto`，靠 flex 收缩到可用宽度，
 *   所以未测量时也不会撑破整行。
 * - `flex-grow: 0`：宽度不许被拉伸。拉伸就会多出零头，零头又要切格子。
 * - `flex-shrink: 1`：只在**没有**实测宽度时才起作用（内容宽于容器就收缩）。
 *   有实测宽度时「条子 + 行间距 + 交卷最小宽」正好等于整行，不存在收缩空间。
 * - `--qstrip-gap` 与 `--qstrip-cell` 由实测写入：普通刷题（右侧没有交卷）
 *   时零头摊进间距，用户说过「间距还可以大点」。
 * - `overflow-x: auto` 且 `overflow-y: hidden`：只横滑，不纵向晃动。
 * - `scrollbar-width: none` + `::-webkit-scrollbar { display: none }`：
 *   手机上滚动条本身就是个碍眼的东西，而这里横滑是「多出来的题」，
 *   不需要滚动条提示。
 * - `scroll-snap-type` 不启用：吸附由 `snapStrip()` 在滚动停下后做
 *   （`scrollend` / 140ms 防抖），CSS 吸附会在拖动过程中抢滚动位置，
 *   手指会感觉被拽。
 * - `-webkit-overflow-scrolling: touch`：iOS 惯性滚动。
 * - `touch-action: pan-x`：条子上只认横滑，竖滑交给页面。
 * - `cursor: grab` / `user-select: none`：桌面端靠鼠标拖动（`attachDragScroll`）
 *   横滑，指针得先说明「这里能拖」，拖动时也不能拉出一片蓝色选区。
 *   `grab` 只挂在条子上，不挂整页 —— 条子里没有可读内容，拖动就是滚动。
 *
 * 内边距：左 2px 只为首格不贴边；右 6px **专门留给渐隐**。
 *
 * 右侧这 6px 不是随手留的。它是 0 的时候，条子右边界正好压在最后一格的
 * 边框上，两端渐隐没有属于自己的留白，只能盖在格子上 ——
 * 30px 的格子被压暗右侧 6px，在整格布局下看起来又像「被切掉一半」，
 * 正是用户抱怨的那个观感。留出来之后渐隐全落在空白里，格子一点不变色。
 *
 * 交卷的落点仍然对：`.qstrip-bar` 的 `gap` 取 6px，
 * 与这里的 `padding-right` 相加是两个格缝，
 * 交卷左边界 = 第 n+1 格线 + 6px（用户要的「回缩 6px」）。
 */
.qstrip {
  flex: 0 1 auto;
  width: var(--qstrip-width, auto);
  min-width: 0;
  display: flex;
  gap: var(--qstrip-gap, 6px);
  padding: 6px 6px 6px 2px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}
.qstrip:active {
  cursor: grabbing;
}
.qstrip::-webkit-scrollbar {
  display: none;
}

/*
 * 两端「还有更多」的渐隐。
 *
 * 早先它还兼职遮半格 —— 那时切边没法避免，只好把切到的半格淡出，
 * 让截断读起来是「往那边还有」。现在半格本身不会出现了
 * （条子宽度取整格），这个职责任务完成了，遮罩只剩「那边还有题」的提示。
 *
 * **因此它必须极轻，且绝不能压暗一个完整格子。**
 * 条子的 `padding-right` 是 0（要的就是右边界压在最后一格的框线上），
 * 所以遮罩**必然**盖住最后一格的右侧 —— 宽度和浓度都必须收着来：
 * 只盖一个格缝（6px）、末端只压到 0.8 不透明度。
 * 早先那条 `18px → transparent` 会盖掉 30px 格子的右侧近半，
 * 看起来又像「被切掉一半」—— 正是用户最初抱怨的观感。
 *
 * 左右分开两条类名，由 `updateStripFade()` 按实际滚动位置挂：
 * 只有真的还有没滚到的格子才蒙，滚到那一端就撤掉 ——
 * 否则最边上那格会被无端罩上一层灰。
 */
.qstrip--fade-r {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 6px), rgba(0, 0, 0, 0.8));
  mask-image: linear-gradient(to right, #000 calc(100% - 6px), rgba(0, 0, 0, 0.8));
}
.qstrip--fade-l {
  -webkit-mask-image: linear-gradient(to left, #000 calc(100% - 6px), rgba(0, 0, 0, 0.8));
  mask-image: linear-gradient(to left, #000 calc(100% - 6px), rgba(0, 0, 0, 0.8));
}
/* 两端都要蒙时（中间滚到一半）：一条渐变同时收拾两边 */
.qstrip--fade-l.qstrip--fade-r {
  -webkit-mask-image: linear-gradient(
    to right,
    rgba(0, 0, 0, 0.8),
    #000 6px,
    #000 calc(100% - 6px),
    rgba(0, 0, 0, 0.8)
  );
  mask-image: linear-gradient(
    to right,
    rgba(0, 0, 0, 0.8),
    #000 6px,
    #000 calc(100% - 6px),
    rgba(0, 0, 0, 0.8)
  );
}

/*
 * 「交卷」——钉在条子右端，不参与横滑。
 *
 * 宽度 **吃满条子剩下的全部空间**（`flex: 1`）：
 * 条子取整格之后必然有零头，零头给交卷，它的左边界就正好落在
 * 「第 n+1 格本该开始」的框线上 —— 也就是用户画红线的那个位置。
 * 零头不给条子（给了又要切半格），也不留空（留空就是一条缝）。
 *
 * 高度对齐格子（30px + 上下 6px 内边距 ≈ 42px 的条子），
 * 所以压掉全局 `.btn` 的 44px 下限，改 36px：
 * 条子这一行不该被一支按钮撑高，那样会让题卡位置上下跳。
 *
 * 用实心主色（`btn--primary`）：它是整页唯一的终局动作，
 * 底部那支「下一题」是过程动作 —— 一个实心一个描边，主次才分得开。
 */
.qstrip__submit {
  flex: 1 1 auto;
  min-width: 62px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  font-size: 13.5px;
  font-weight: 600;
}
.qstrip__submit:active {
  opacity: 0.8;
}

/**
 * 单个题号。
 *
 * 尺寸：宽 30px、高 30px —— 与顶栏 `.ptop__seg` 同高。
 * 30px 是「一行 25 格横滑」与「手指点得准」的折中：
 * 再窄（24px）会连点两格，再宽则一屏只能看到十几格、翻找变慢。
 *
 * **不用固定 `width`**：题号会随题量增长（三位数），
 * 按 `docs/conventions.md` 的约定用 `min-width` + `nowrap`，
 * 两位数、三位数自动撑开而不是溢出。
 */
.qstrip__cell {
  flex-shrink: 0;
  min-width: 30px;
  height: 30px;
  padding: 0 6px;
  border-radius: 9px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  color: var(--c-text-3);
  font-size: 12.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .picker__btn,
  .picker__resume,
  .catbox,
  .actions__paper-prev,
  .actions__paper-next {
    background: var(--c-card);
  }
}

/*
 * 已作答：填色 + 主色字。
 *
 * **只表示「答过了」，不表示对错** —— 考试中途露出对错等于泄题，
 * 所以已答格与未答格的区别只有「填色 / 留白」，没有绿红。
 * 对错要等交卷后在成绩单里看。
 *
 * 填充用 `--c-primary-soft`（0.22 / 深色 0.28）而不是 `--c-primary-weak`：
 * 后者是给大块按钮铺底调的，落在 30px 的小格子上几乎看不见 ——
 * 用户反馈「已作答的题，颜色显示太淡了，加深一点点」。
 * 同时把字色从主色提到更实的 `--c-primary` 并加粗一档，
 * 填色和字色一起加深，才不会「底深了字还是飘的」。
 */
.qstrip__cell--done {
  background: var(--c-primary-soft);
  border-color: transparent;
  color: var(--c-primary);
  font-weight: 600;
}

/* 当前题：实心主色，与「已答」的淡蓝形成层级（实心 > 淡色 > 留白） */
.qstrip__cell--on {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: #fff;
  font-weight: 600;
}

/* 当前题同时已作答时，实心样式优先（上面两条的顺序已保证，这里只留注释说明意图） */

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

/* ---------- 每日一刷：成绩单 ---------- */
/**
 * 卷面分做主视觉。
 *
 * 三栏等宽并排时，主数字与「用时」同字号，读者扫一眼不知道该看哪个 ——
 * 而这两件事的分量差得远：一个是「考得怎么样」，一个是「花了多久」。
 * 拆成「大号主数字 + 下方两栏辅助」后视线有唯一落点。
 *
 * 主数字显示的是**分数**而不是百分比：25 题 × 4 分，两者数值恒等，
 * 同时显示就是把同一个数写两遍。留分数是因为它更像一场考试的结论。
 */
.hero-score {
  margin-top: 14px;
  text-align: center;
}
.hero-score__num {
  margin: 0;
  font-size: 52px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -1px;
  color: var(--c-text);
  /* 等宽数字：否则 1 和 8 宽度不同，数字跳动时版面会抖 */
  font-variant-numeric: tabular-nums;
}
.hero-score__unit {
  margin-left: 2px;
  font-size: 22px;
  font-weight: 600;
  color: var(--c-text-3);
}
.hero-score__label {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--c-text-3);
  letter-spacing: 0.5px;
}

.score {
  display: flex;
  align-items: stretch;
  justify-content: space-around;
  width: 100%;
  margin-top: 18px;
  padding: 14px 0 0;
  border-top: 1px solid var(--c-border);
}
.score__cell {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}
.score__num {
  font-size: 19px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}
/* 「/30」这部分是上下文，不该跟答对数抢分量 */
.score__of {
  font-size: 13px;
  font-weight: 400;
  color: var(--c-text-3);
}
.score__label {
  font-size: 11.5px;
  color: var(--c-text-3);
}
.score__div {
  width: 1px;
  align-self: center;
  height: 28px;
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
/* ---------- 等级与建议 ---------- */
/**
 * 等级区块：与上方的成绩单拉开一档。
 *
 * 早先是整块主色淡底，与上方三栏挤在一起，看着像成绩单的第四栏。
 * 现在去掉底色，改用左侧竖线 + 等级胶囊 —— 身份是「教练点评」而不是「又一个数字」。
 */
.drill {
  width: 100%;
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  border-left: 3px solid var(--c-primary);
  background: var(--c-primary-weak);
  text-align: left;
}
.drill__score {
  margin: 0;
  display: flex;
  align-items: center;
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
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--c-primary);
  /* 与主色同底的文字必须用高对比度前景，深色主题下也成立 */
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.3px;
}
.drill__advice {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.65;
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
