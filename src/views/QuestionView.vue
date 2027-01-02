<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import SwipeBoundaryToast from '@/components/SwipeBoundaryToast.vue'
import { useSwipeBoundaryToast } from '@/utils/swipeBoundary'
import QuestionMeta from '@/components/QuestionMeta.vue'
import ChoiceOptions from '@/components/ChoiceOptions.vue'
import AnswerText from '@/components/AnswerText.vue'
import { useBankStore } from '@/stores/bankStore'
import { buildRetryHint } from '@/utils/retryHint'
import { useStudyStore } from '@/stores/studyStore'
import {
  CATEGORIES,
  DIFFICULTIES,
  DIMENSIONS,
  FREQUENCIES,
  STATUS,
  TYPES,
  TYPE_LABEL,
} from '@/utils/constants'
import { useStageSwipe } from '@/composables/useStageSwipe'
import { applyFilters, parseQueryState } from '@/utils/filter'
import { groupCategories } from '@/utils/categoryGroups'
import {
  isShort,
  isMultiple,
  answerSingle,
  toggleOption,
  judgeChoice,
  optionState,
  resultToStatus,
  resultText,
} from '@/utils/question'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const study = useStudyStore()

/**
 * 返回目标：按「从哪儿进来的」决定，而不是一律回题库。
 *
 * 题目详情可以从很多地方进入：题库列表、首页每日一题、收藏、错题本。
 * 早先这里写死 `back-to="/bank"`，导致从**首页每日一题**点进来后，
 * 点返回会跳到题库页 —— 用户明确反馈过这个路径不对。
 *
 * 约定：入口页在跳转时带 `?from=<路径>`，这里只接受白名单内的值，
 * 防止被构造成任意跳转。没带或不在白名单 → 用浏览器历史回退。
 */
const FROM_ROUTES = ['/', '/bank', '/favorites', '/wrong', '/me']

/**
 * 返回目标页允许携带的查询参数白名单。
 *
 * `backQuery` 用来还原列表页的筛选状态，它同样来自 URL、同样可被伪造，
 * 所以**不能整串信任**：只放行这几个已知参数并按值域过滤。
 * 少了这层，`backQuery` 就成了任意参数注入的口子。
 *
 * ⚠️ 注意各常量的形状不同：
 * - `CATEGORIES` / `DIFFICULTIES` / `FREQUENCIES` 是**字符串数组**，直接用
 * - `TYPES` / `DIMENSIONS` 是 `{ value, label }`，要 `.map(x => x.value)`
 *
 * 弄反了不会报错，只会让 `includes()` 永远为 false，**筛选条件被静默丢掉**
 * （频率/难度就踩过这个坑）。
 */
const TYPE_VALUES = TYPES.map((t) => t.value)
const DIMENSION_VALUES = DIMENSIONS.map((d) => d.value)
const BACK_QUERY_ALLOWED = {
  category: CATEGORIES,
  type: TYPE_VALUES,
  dimension: DIMENSION_VALUES,
  frequency: FREQUENCIES,
  difficulty: DIFFICULTIES,
  page: null,
}

/** 把 `backQuery` 清洗成可安全用于跳转的字符串（无效参数直接丢弃） */
function sanitizeBackQuery(raw) {
  if (typeof raw !== 'string' || !raw) return ''
  let params
  try {
    params = new URLSearchParams(raw)
  } catch {
    return ''
  }
  const safe = new URLSearchParams()
  for (const key of Object.keys(BACK_QUERY_ALLOWED)) {
    const value = params.get(key)
    if (!value) continue
    if (key === 'page') {
      const n = Number(value)
      if (Number.isFinite(n) && n > 1) safe.set(key, String(Math.floor(n)))
      continue
    }
    if (BACK_QUERY_ALLOWED[key].includes(value)) safe.set(key, value)
  }
  // 关键词是自由文本，只做长度限制（够显示即可，防止超长注入）
  const q = params.get('q')
  if (typeof q === 'string' && q.trim() && q.length <= 100) safe.set('q', q.trim())
  return safe.toString()
}

/**
 * 题库页带过来的筛选条件（`backQuery`），解析成与 BankView 相同的筛选态。
 * 校验沿用 `sanitizeBackQuery`，非法值直接丢弃。
 */
function bankScopeFilters() {
  const params = new URLSearchParams(sanitizeBackQuery(route.query.backQuery))
  return parseQueryState(
    {
      category: params.get('category') || '',
      type: params.get('type') || '',
      dimension: params.get('dimension') || '',
      frequency: params.get('frequency') || '',
      difficulty: params.get('difficulty') || '',
      q: params.get('q') || '',
    },
    CATEGORIES,
    FREQUENCIES,
    DIFFICULTIES,
    TYPE_VALUES,
    DIMENSION_VALUES
  )
}

/**
 * 题库页只选了知识域（未选具体分类）时的组内分类集合。
 * 用与 BankView 相同的 `groupCategories()` 从当前题库推导，
 * 「未归类」兜底组也能正确还原。
 */
function bankScopeGroup() {
  const name = route.query.group
  if (typeof name !== 'string' || !name) return null
  const available = Array.from(new Set(bank.questions.map((q) => q.category)))
  const group = groupCategories(available).find((g) => g.name === name)
  return group ? new Set(group.categories) : null
}

const backTo = computed(() => {
  const from = route.query.from
  if (typeof from !== 'string' || !FROM_ROUTES.includes(from)) return ''
  /**
   * 带筛选状态回来：`/bank?category=…&type=…`。
   *
   * 早先只回裸 `/bank`，筛选与页码全丢 —— 用户筛好分类点进一道题，
   * 返回后回到「全部 3692」，得从头再筛一遍。
   */
  const query = sanitizeBackQuery(route.query.backQuery)
  return query ? `${from}?${query}` : from
})

/** 错误态文案（含重试退避冷却提示） */
const retryHint = computed(() => buildRetryHint(bank))

/**
 * 答案是否展开。
 *
 * **从收藏进详情时默认展开**：收藏的定位就是「留一道值得反复看的题」，
 * 用户进来是要回顾内容，不该再点一次「展开参考答案」。
 *
 * 从题库 / 首页进来保持折叠 —— 那里是「做题 / 浏览」场景，
 * 尤其是首页「每日一记」，先想一想再看答案才有意义。
 */
const fromFavorites = computed(() => route.query.from === '/favorites')
const expanded = ref(false)
/** 选择题作答态 */
const selected = ref([])
const submitted = ref(false)
const passed = ref(false)

const id = computed(() => Number(route.params.id))
const question = computed(() => bank.getById(id.value))
const short = computed(() => (question.value ? isShort(question.value) : true))
const multiple = computed(() => (question.value ? isMultiple(question.value) : false))
const status = computed(() => study.statusOf(id.value))
const favorite = computed(() => study.isFavorite(id.value))
const record = computed(() => study.recordOf(id.value))
const typeLabel = computed(() => (question.value ? TYPE_LABEL[question.value.type || 'short'] : ''))

/** 选项状态：仅在已判定后计算，否则全部 idle */
const optionStates = computed(() =>
  submitted.value && question.value ? optionState(question.value, selected.value, passed.value) : {}
)

/**
 * 左右滑动切题的**范围**。
 *
 * 默认是全库顺序（题库页那种「浏览所有题」的场景）。
 * 但**从错题本 / 收藏进来时必须限定在那一批**：
 * 用户在「错题本 · MySQL」里看到「共 6 题」，左右滑动就该在这 6 题里走，
 * 而不是滑两下跳到别的分类、别的来源。
 *
 * URL 由入口带 `?scope=bank|wrong|favorites|daily` 表达：
 * - `bank`：范围 = 题库页当前筛选结果（`backQuery` 里的全部条件，
 *   外加只选知识域时的 `group`）；不按当前页码切，翻页前的题也留在范围内
 * - `wrong` / `favorites`：`category=X` 再按分类收窄
 * 未带 scope 时才回落到全库。
 *
 * **`scope=daily`：单元素列表**。「每日一记」每天的定位就是**只有一道题**，
 * 不应该能左右滑到别的题目去 —— 早先它只带 `from=/` 没带 scope，
 * 于是回落到全库，滑一下就跑到了无关的题目（用户反馈「每日一记不就每天一题么，
 * 怎么还能左右滑动切题」）。现在单独成 scope，滑到边界只弹「已经是第一题/最后一题」。
 */
const scopedList = computed(() => {
  const scope = route.query.scope

  /**
   * 每日一记：**只含当前这一题**。
   *
   * 用单元素数组而不是直接 `[]` —— 空数组会让 `index` 为 -1，
   * 详情页的「第 n / m 题」之类的进度显示会异常。
   * 单元素列表下 `prevQuestion` 与 `nextQuestion` 都是 null，
   * 越界提示正常生效，滑动不会跳走。
   */
  if (scope === 'daily') return question.value ? [question.value] : []

  /**
   * 题库页筛选结果：与 BankView 的 list 用同一套规则（先按知识域预筛，
   * 再走 applyFilters）。列表页呈现的是一批，滑动就必须是同一批 ——
   * 早先这里不认 scope=bank、直接回落到全库，筛完 Go 语言 + 简答（8 题）
   * 滑一下就会出现选择题。
   */
  if (scope === 'bank') {
    const filters = bankScopeFilters()
    const group = filters.category ? null : bankScopeGroup()
    const source = group
      ? bank.questions.filter((q) => group.has(q.category))
      : bank.questions
    const list = applyFilters(source, filters)
    // 当前题不在筛选结果里（如手改 URL）→ 停在原地，不退回全库
    if (!list.some((q) => q.id === id.value) && question.value) return [question.value]
    return list
  }

  if (scope !== 'wrong' && scope !== 'favorites') return bank.questions

  const source = scope === 'wrong' ? study.wrongList : study.favoriteList
  const category = route.query.category
  // 带分类时再按分类收窄（列表页就是按分类进的明细）
  const list =
    typeof category === 'string' && category ? source.filter((q) => q.category === category) : source

  /**
   * 兜底：这题可能刚被「连对移出」或「取消收藏」，已不在这批里。
   * 此时把当前题补进去（单元素列表），滑动自然停在原地，
   * 不会退回全库乱跳。
   */
  if (!list.some((q) => q.id === id.value) && question.value) return [question.value]
  return list
})

const index = computed(() => scopedList.value.findIndex((q) => q.id === id.value))
const prevQuestion = computed(() => (index.value > 0 ? scopedList.value[index.value - 1] : null))
const nextQuestion = computed(() =>
  index.value >= 0 && index.value < scopedList.value.length - 1 ? scopedList.value[index.value + 1] : null
)

/**
 * 左右滑动切题（替代底部的「上一题 / 下一题」按钮）。
 *
 * 用与刷题页相同的 attachSwipe：
 * - 左滑 → 下一题，右滑 → 上一题
 * - 只在「答案已收起」时才响应，避免横向拖动时误切题（如滑动查看宽表格）
 * - 首尾不循环（没有上一题/下一题时就停在原地）
 *
 * CSS 侧必须同时给 .stage 及其所有子孙设 touch-action: pan-y，
 * 否则移动端横向手势会被浏览器的纵向滚动吞掉（这个坑踩过一次）。
 */
const stageRef = ref(null)

/**
 * 边界提示：划到第一题 / 最后一题还继续滑时，**屏幕中间弹一个轻量提示**。
 *
 * 逻辑与浮层都在共用件里（`src/utils/swipeBoundary.js` +
 * `src/components/SwipeBoundaryToast.vue`）—— 刷题页（每日一刷 / 每日复习）
 * 也要用同一套，不必各写一遍。
 */
const { text: boundaryHint, flashFirst, flashLast } = useSwipeBoundaryToast()

/** 越界时按「有没有下一题」判断是哪一端 */
function flashBoundaryHint() {
  if (nextQuestion.value) flashFirst()
  else flashLast()
}

/**
 * 绑定骨架（watch 舞台元素 / 卸载解绑）抽在 `useStageSwipe` 里，
 * 与刷题页共用同一份 —— 早先两边各写一遍，只有回调内容不同。
 */
useStageSwipe(stageRef, {
  ready: () => !!question.value,
  onLeft: () => go(nextQuestion.value),
  onRight: () => go(prevQuestion.value),
})

onMounted(async () => {
  // 从收藏进来 → 答案默认展开（收藏是「反复看」的场景，不该再点一次）
  expanded.value = fromFavorites.value

  // 详情页需要答案，但不必拉全量：先取索引（含分类），再只补这道题所属的分类分片。
  try {
    await bank.loadIndex()
    const cat = bank.getById(id.value)?.category
    /**
     * 早先这里是 `hydrateCategory(cat || '')` —— 而空串的语义是「补齐全部
     * 28 个分片（6.29 MB）」。分类为空说明这道题连索引里都没有，
     * 拉全库也补不到它，所以直接不发请求。
     */
    if (cat) await bank.hydrateCategory(cat)
  } catch {
    // 错误态由 bankStore 的 error 渲染
  }
})

/**
 * 错误态里的「重试」：走索引 + 分片路径。
 * 不能调 bank.retry() —— 那是全量加载，会请求已从部署产物剔除的 questions.json。
 */
async function retryLoad() {
  try {
    await bank.retryIndex()
    const cat = bank.getById(id.value)?.category
    if (cat) await bank.hydrateCategory(cat)
  } catch {
    // 失败仍由 bankStore 的 error 呈现
  }
}

/** 切题时重置作答态与折叠态 */
watch(id, () => {
  /**
   * 收藏场景下切题也保持展开 —— 用户是在「翻看收藏的题」，
   * 每切一道就收起、再让他点一次「展开」，没有道理。
   * 其他来源切题一律收起（避免边翻边看答案）。
   */
  expanded.value = fromFavorites.value
  resetChoice()
  // 切到的题可能属于别的分类 —— 补一次，避免答案字段缺失
  const cat = bank.getById(id.value)?.category
  if (cat) bank.hydrateCategory(cat).catch(() => {})
})

function resetChoice() {
  selected.value = []
  submitted.value = false
  passed.value = false
}

function toggleAnswer() {
  expanded.value = !expanded.value
}

function toggleFavorite() {
  study.toggleFavorite(id.value)
}

// ---------- 简答题自评 ----------

function mark(s) {
  if (s === STATUS.KNOW) study.markKnow(id.value)
  else study.markUnknown(id.value)
}

// ---------- 选择题作答 ----------

function onSelect(key) {
  if (submitted.value) return
  if (multiple.value) {
    selected.value = toggleOption(selected.value, key)
  } else {
    // 单选：点即判定
    const res = answerSingle(question.value, key)
    selected.value = res.selected
    commitResult(res.passed)
  }
}

/** 多选：点「提交答案」才判定 */
function submitMultiple() {
  if (!selected.value.length) return
  commitResult(judgeChoice(question.value, selected.value))
}

function commitResult(isPassed) {
  passed.value = isPassed
  submitted.value = true
  // 答对记 know、答错记 unknown，复用既有 records
  const s = resultToStatus(isPassed)
  if (s === STATUS.KNOW) study.markKnow(id.value)
  else study.markUnknown(id.value)
}

/** 重做本题 */
function retry() {
  resetChoice()
}

function go(q) {
  /**
   * 划到边界时**给出提示**，而不是静默 return。
   *
   * 早先 `if (!q) return` 直接返回：用户滑到最后一题继续往后滑，
   * 界面毫无反应，会以为手势失灵或页面卡住了。
   * 这里闪一下底部提示条，明确告诉用户「已经到头了」。
   */
  if (!q) {
    flashBoundaryHint()
    return
  }
  /**
   * 切题时要**同时保留 from 与 scope/category**。
   *
   * - 丢 `from` → 「返回」的目标没了
   * - 丢 `scope`/`category` → 切到下一题后滑动范围变回全库，
   *   于是一路滑下去会串到别的分类、别的来源（正是用户报的 bug）
   */
  const params = new URLSearchParams()
  // 注意：`from` 仍传裸路径，筛选状态单独走 `backQuery`。
  // 若这里把带 query 的 backTo 整个塞进 from，白名单校验会对不上。
  const from = route.query.from
  if (typeof from === 'string' && FROM_ROUTES.includes(from)) params.set('from', from)
  const backQuery = sanitizeBackQuery(route.query.backQuery)
  if (backQuery) params.set('backQuery', backQuery)
  const scope = route.query.scope
  if (scope === 'bank' || scope === 'wrong' || scope === 'favorites' || scope === 'daily') {
    params.set('scope', scope)
    const category = route.query.category
    if (typeof category === 'string' && category) params.set('category', category)
    const group = route.query.group
    if (scope === 'bank' && typeof group === 'string' && group) params.set('group', group)
  }
  const suffix = params.toString() ? `?${params.toString()}` : ''
  /**
   * 用 replace 而不是 push。
   *
   * ## 为什么（2026-12 排查「返回鬼打墙」时改的）
   *
   * 早先是 `router.push`，滑一次切题就压一层历史。实测：
   * 题库(len=2) → 详情A(3) → 左滑3题(6)，此时点「返回」回到题库，
   * 但再按浏览器后退会**逐条弹回 1002 → 1001 → 1000**，
   * 要连退 4 次才真正离开详情区 —— 用户明明已经回到题库了。
   *
   * 左右滑切题是「在同一个详情页里横向浏览」，不是逐层深入：
   * `backTo` 自始至终都是同一个目标（题库/收藏/错题本），切到第几题
   * 都不改变「从哪来、退回哪」。所以它不该在历史里留下可回退的层级。
   *
   * 也不能改成 `router.back()`：那是「退回列表」，语义完全不同。
   */
  router.replace(`/question/${q.id}${suffix}`)
}

const statusText = computed(() => {
  if (short.value) {
    if (status.value === STATUS.KNOW) return '已标记为「会」'
    if (status.value === STATUS.UNKNOWN) return '已标记为「不会」'
    return '尚未自评'
  }
  if (status.value === STATUS.KNOW) return '最近一次「答对」'
  if (status.value === STATUS.UNKNOWN) return '最近一次「答错」'
  return '尚未作答'
})
</script>

<template>
  <div class="page page--fill">
    <AppHeader title="题目详情" :back-to="backTo" />

    <div v-if="bank.loading" class="skeleton card" aria-busy="true" />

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
      v-else-if="!question"
      variant="search"
      title="题目不存在"
      desc="该题可能已从题库移除，请返回题库重新选择。"
      action="回题库"
      @action="router.replace('/bank')"
    />

    <template v-else>
      <div ref="stageRef" class="stage">
      <article class="card detail">
        <div class="detail__meta">
          <QuestionMeta :question="question" />
          <!-- 收藏星标：选择题、简答题都有（2026-12 起不再只限简答题） -->
          <button
            class="detail__star"
            :class="{ 'detail__star--on': favorite }"
            :aria-label="favorite ? '取消收藏' : '收藏这道题'"
            :aria-pressed="favorite"
            @click="toggleFavorite"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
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

        <h2 class="detail__question">{{ question.question }}</h2>

        <ul v-if="question.tags?.length" class="detail__tags">
          <li v-for="tag in question.tags" :key="tag" class="detail__tag">#{{ tag }}</li>
        </ul>

        <!-- 选择题：选项作答 -->
        <template v-if="!short">
          <ChoiceOptions
            :question="question"
            :selected="selected"
            :states="optionStates"
            :submitted="submitted"
            class="detail__options"
            @select="onSelect"
          />

          <button
            v-if="multiple && !submitted"
            class="btn btn--primary detail__submit"
            :disabled="!selected.length"
            @click="submitMultiple"
          >
            提交答案{{ selected.length ? `（已选 ${selected.length}）` : '' }}
          </button>

          <div v-if="submitted" class="result" :class="passed ? 'result--ok' : 'result--bad'">
            <span class="result__icon">{{ passed ? '✓' : '✕' }}</span>
            <span class="result__text">
              {{ passed ? '回答正确' : '回答错误' }}
            </span>
            <button class="result__retry" @click="retry">重做</button>
          </div>

          <div v-if="submitted && question.explanation" class="explain">
            <p class="explain__label">解析</p>
            <AnswerText :answer="question.explanation" />
          </div>
        </template>

        <!-- 简答题：折叠答案 -->
        <template v-else>
          <button
            class="answer-toggle"
            :aria-expanded="expanded"
            aria-controls="answer-panel"
            @click="toggleAnswer"
          >
            <span>{{ expanded ? '收起参考答案' : '展开参考答案' }}</span>
            <svg
              class="answer-toggle__chevron"
              :class="{ 'answer-toggle__chevron--up': expanded }"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>

          <div id="answer-panel" class="answer" :class="{ 'answer--open': expanded }">
            <div class="answer__inner">
              <div class="answer__body">
                <AnswerText :answer="question.answer" />
              </div>
            </div>
          </div>
        </template>
      </article>
      </div>

      <p class="status-hint muted">
        {{ statusText }}
        <template v-if="record && record.times"> · 已作答 {{ record.times }} 次</template>
      </p>

      <!-- 简答题才有自评按钮；选择题由选项判定 -->
      <div v-if="short" class="actions">
        <button
          class="btn actions__btn actions__btn--unknown"
          :class="{ 'actions__btn--on': status === STATUS.UNKNOWN }"
          @click="mark(STATUS.UNKNOWN)"
        >
          不会
        </button>
        <button
          class="btn actions__btn actions__btn--know"
          :class="{ 'actions__btn--on': status === STATUS.KNOW }"
          @click="mark(STATUS.KNOW)"
        >
          会
        </button>
      </div>

      <!-- 滑动切题提示（常驻说明；越界时另有居中弹层） -->
      <p class="swipe-hint muted">左右滑动切换上一题 / 下一题</p>
    </template>

    <!--
      越界提示：居中浮层，1.6 秒自动消失。
      组件放在 .page 里而不是 .stage 里，避免跟着滑动区一起被 transform 影响。
    -->
    <SwipeBoundaryToast :text="boundaryHint" />
  </div>
</template>

<style scoped>
.skeleton {
  height: 200px;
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

.detail {
  padding: 12px 14px;
  margin-top: 10px;
}

.detail__meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
/**
 * 分类/维度/题型/难度/频率的样式已移入 `QuestionMeta` 组件。
 * 详情页只负责这一行里的**收藏星标**（其它页面没有）。
 */
.detail__star {
  margin-left: auto;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-3);
  border-radius: 50%;
}
.detail__star--on {
  color: var(--c-warning);
}
.detail__star:active {
  background: var(--c-primary-weak);
}

.detail__question {
  margin: 12px 0 0;
  font-size: 16px;
  line-height: 1.6;
  font-weight: 600;
  color: var(--c-text);
}

.detail__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 10px 0 0;
}
.detail__tag {
  font-size: 11.5px;
  color: var(--c-primary);
  background: var(--c-primary-weak);
  padding: 3px 7px;
  border-radius: 4px;
}

.detail__options {
  margin-top: 14px;
}
.detail__submit {
  width: 100%;
  margin-top: 12px;
}
.detail__submit:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 判定结果 */
.result {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  font-size: 13.5px;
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
  font-size: 15px;
  font-weight: 700;
}
.result__text {
  flex: 1;
}
.result__retry {
  font-size: 12.5px;
  font-weight: 500;
  color: inherit;
  opacity: 0.85;
  text-decoration: underline;
  min-height: 32px;
  padding: 0 4px;
}

/* 解析 */
.explain {
  /**
   * 12px：与上面 `.result`（回答错误横幅）的 `margin-top: 12px` 对齐。
   *
   * 第一版改成 16px，比横幅自己的上间距还大，用户看出「现在有太远了，
   * 跟上面那个间距一样不就好了」。横幅上下等距才像一条独立分隔，
   * 而不是上紧下松。
   */
  margin-top: 12px;
  padding: 10px 12px;
  /* 解析小卡：玻璃底 + inset 边缘 / 高光（不占尺寸），随档位变化 */
  background: var(--glass-bg);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  border-radius: var(--radius-sm);
}
.explain__label {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--c-text-2);
}

/* 折叠答案 */
.answer-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 44px;
  margin-top: 14px;
  padding: 10px 12px;
  /* 折叠答案按钮：玻璃底 + 上沿高光 + 背景模糊 */
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 500;
  color: var(--c-primary);
}
.answer-toggle__chevron {
  transition: transform 0.2s ease;
}
.answer-toggle__chevron--up {
  transform: rotate(180deg);
}

.status-hint {
  margin: 10px 0 0;
  text-align: center;
  font-size: 12px;
}

/* 自评按钮（仅简答题） */
.actions {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: 10px;
  margin: 14px -12px 0;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  /* 吸底自评栏：与刷题页操作栏同一套玻璃条材质 */
  background: var(--glass-bar-bg);
  border-top: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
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

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .answer-toggle {
    background: var(--c-card);
  }
  .actions {
    background: var(--c-bg);
  }
}

/**
 * 滑动切题的舞台。
 *
 * **`flex: 1` 是关键**：滑动事件绑在这个容器上，它必须撑满「页头以下、
 * 提示文字以上」的全部剩余空间，用户才能在屏幕任意位置左右滑动切题。
 *
 * 早先这里只写了 `touch-action`、没有布局 —— 容器高度由内容撑开，
 * 于是**可滑动区域只有卡片那一小块**（用户反馈「只有卡片那点地方能滑」）。
 * 刷题页的 `.stage` 一直有 `flex: 1`，所以那边一直是正常的。
 *
 * 前提是外层 `.page` 带 `page--fill`（纵列 flex），否则 flex 链在父级就断了。
 *
 * `touch-action: pan-y` 必须同时给自身与**所有子孙**：
 * 手指通常落在卡片文字上，不设的话横向手势会被浏览器的纵向滚动吞掉（踩过一次）。
 *
 * **但横向滚动区必须例外**（2026-11 修复）：
 * `.stage *` 把 `pan-y` 强加给所有子孙，等于**禁掉了表格/代码块的原生横向滚动** ——
 * 用户在宽表格上左右滑，浏览器拒绝滚动，手势就落到切题上，内容永远滑不出来
 * （用户原话：「触控到滚动条比较难，因为很细，题目的内容滑不出来，
 * 变成了滑动到上下一题」）。
 *
 * 所以给横滚区单独恢复 `pan-x`：在它里面横滑 → 滚内容；在外面横滑 → 切题。
 */
.stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.stage * {
  touch-action: pan-y;
}

/**
 * 横滚区例外：允许浏览器接管横向滚动。
 *
 * 与刷题页（`PracticeView`）保持同一套写法 —— 那边早就处理对了，
 * 详情页漏了这条，于是同一个 Bug 只在详情页出现。
 *
 * ## 两个必须写对的点（都踩过）
 *
 * **① 必须用 `:deep()`**：横滚区在子组件 `AnswerText` 内部，
 * 父组件的普通选择器选不中（实测不加 `:deep()` 时容器值仍是 `pan-y`）。
 *
 * **② 必须连子孙一起放开**（关键）：`touch-action` **不继承**，
 * 只给容器设 `pan-x pan-y` 时，容器里的 `<code>` / `<table>` 仍是上一层
 * `.stage *` 定的 `pan-y`。手指按在**文字**上 = 触摸起点在那个 `code` 上，
 * 横向照样被禁 —— 表现就是「只有拖到滚动条本身才能横滑」，
 * 而滚动条很细、手机上几乎摸不到（用户原话：还是没滑动内容，左右都一样）。
 *
 * 用 `pan-x pan-y` 而不是单 `pan-x` —— 单写 `pan-x` 会禁掉纵向滚动，
 * 用户在宽表格上想上下翻页就翻不动了。
 */
.stage :deep(.js-scroll-x),
.stage :deep(.js-scroll-x *) {
  touch-action: pan-x pan-y;
}

.swipe-hint {
  margin: 10px 0 8px;
  padding-bottom: 8px;
  font-size: 11.5px;
  text-align: center;
}

</style>
