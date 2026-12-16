<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import Pagination from '@/components/Pagination.vue'
import { useBankStore } from '@/stores/bankStore'
import {
  CATEGORIES,
  DIFFICULTIES,
  DIMENSIONS,
  FREQUENCIES,
  TYPES,
  PAGE_SIZE,
  SEARCH_DEBOUNCE_MS,
} from '@/utils/constants'
import { applyFilters, parseQueryState, toQueryState } from '@/utils/filter'
import { splitKeywords } from '@/utils/format'
import { pageMeta, paginate } from '@/utils/paginate'
import { buildRetryHint } from '@/utils/retryHint'
import { scrollToTop } from '@/utils/scroll'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()

/** 题型筛选的合法枚举（URL 里存的是 `short` / `single` / `multiple`） */
const TYPE_VALUES = TYPES.map((t) => t.value)

/** 能力维度的合法枚举（索引字段 `m`） */
const DIMENSION_VALUES = DIMENSIONS.map((d) => d.value)

/** URL 是筛选态的唯一来源：刷新 / 返回都能恢复 */
const state = computed(() =>
  parseQueryState(
    route.query,
    CATEGORIES,
    FREQUENCIES,
    DIFFICULTIES,
    TYPE_VALUES,
    DIMENSION_VALUES,
  )
)

/** 搜索框本地值（输入时即时响应，防抖后才写 URL） */
const keywordInput = ref(state.value.keyword)
let debounceTimer = null

onMounted(() => {
  bank.loadIndex().catch(() => {})
  // 滚动位置恢复（配合路由 scrollBehavior 的 savedPosition 不够，列表是动态渲染的）
  restoreScroll()
  // 展开分类后，点空白处收起（手机端尤其重要：不用去够那个小箭头）
  document.addEventListener('click', onDocClick, true)
})

/** 外部 URL 变化（如浏览器后退）时，同步回输入框 */
watch(
  () => state.value.keyword,
  (val) => {
    if (val !== keywordInput.value) keywordInput.value = val
  }
)

function pushState(next) {
  const query = toQueryState({ ...state.value, ...next }, 1)
  router.replace({ path: '/bank', query })
}

function onKeywordInput(e) {
  const value = e.target.value
  keywordInput.value = value
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    if (value !== state.value.keyword) pushState({ keyword: value })
  }, SEARCH_DEBOUNCE_MS)
}

function clearKeyword() {
  keywordInput.value = ''
  if (debounceTimer) clearTimeout(debounceTimer)
  pushState({ keyword: '' })
}

function selectCategory(cat) {
  pushState({ category: state.value.category === cat ? '' : cat })
  /**
   * 选中后收起分类区。
   *
   * 展开的目的就是「挑一个分类」，挑完自然该回到紧凑状态 ——
   * 否则选完还占着 15 行，得再点一次箭头，多一步无意义操作。
   * 手机上尤其明显：选完想立刻看题目，却还被分类挡住。
   */
  catsExpanded.value = false
}

/**
 * 题型筛选。点已选中的项会取消（回到「全部题型」），与其它筛选一致。
 *
 * 注意这里传的是 `TYPE_VALUES`（`short` / `single` / `multiple` 原值），
 * 不是展示名「简答」—— URL 与数据字段都按原值走，展示名只在模板里用。
 */
function selectType(type) {
  pushState({ type: state.value.type === type ? '' : type })
}

/**
 * 能力维度筛选（2026-12 新增）。
 *
 * 维度来自标签体系规范化：每题首个标签是「原理/排查/优化/选型/设计/运维/安全/成本」。
 * 与分类正交，可组合出「MySQL 里所有排查题」这类筛选。
 */
function selectDimension(dim) {
  pushState({ dimension: state.value.dimension === dim ? '' : dim })
}

function selectFrequency(freq) {
  pushState({ frequency: state.value.frequency === freq ? '' : freq })
}

function selectDifficulty(diff) {
  pushState({ difficulty: state.value.difficulty === diff ? '' : diff })
}

/**
 * 分类筛选默认折叠，只显示前几个 + 「展开全部」。
 *
 * 23 个分类平铺要占 5-6 行，把搜索框和列表挤到很下面；
 * 折叠后首屏直接看到题目，需要选分类时再展开。
 *
 * 用「限制数量」而不是「CSS 限高」：胶囊宽度随屏幕变化（375px 与 480px
 * 一行能放的个数不同），限高在不同机型下折叠效果不一致；限制数量则确定。
 */
const catsExpanded = ref(false)

/** 折叠时显示的分类数（不含「全部」） */
const COLLAPSED_CAT_COUNT = 1
/**
 * 为什么是 3：2 列网格下，「全部」+ 3 个分类 = 4 格 = **恰好 2 行满格**。
 *
 * 用户要求折叠态只占 2 行。2 列 × 2 行 = 4 格，减去「全部」正好剩 3 格。
 * 展开箭头浮在右下角（绝对定位），不占格子。
 */
const visibleCategories = computed(() => {
  if (catsExpanded.value) return availableCategories.value
  const shown = availableCategories.value.slice(0, COLLAPSED_CAT_COUNT)
  // 选中的分类若被折叠掉，补到最前面，避免「选中了却看不见」
  const selected = state.value.category
  if (selected && !shown.includes(selected)) {
    return [selected, ...shown.slice(0, COLLAPSED_CAT_COUNT - 1)]
  }
  return shown
})

/**
 * 展开 / 收起分类。
 *
 * **展开时把选中的分类滚进可见区** ——
 * 展开态现在有 `max-height` 限高（约 6 行），其余分类靠内部滚动。
 * 如果用户当前选的是第 20 个分类（比如「Kubernetes」），
 * 展开后它可能不在可见范围内，用户会以为「没选中」。
 */
async function toggleCats() {
  catsExpanded.value = !catsExpanded.value
  if (!catsExpanded.value) return
  await nextTick()
  const nav = document.getElementById('bank-cats')
  const active = nav?.querySelector('.chip--active')
  if (active && typeof active.scrollIntoView === 'function') {
    /**
     * `block: 'nearest'` 保证只滚动网格内部，不带动整个页面。
     * 用 'nearest' 而不是 'center'：已经在可见区时不做无谓滚动。
     */
    active.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }
}

/** 是否真的需要「展开」按钮（分类很少时不必出现） */



/**
 * 点空白处收起**展开中的筛选组**（分类 / 维度）。
 *
 * ## 为什么需要
 *
 * 展开后分类区占好几行，手指正停在屏幕中间 —— 此时要收起，
 * 得先把手指移到右侧那个 24px 的小箭头上，很别扭。
 * 点任意空白处收起符合「点外面就关掉」的通用直觉（弹窗、下拉都这样）。
 *
 * ## 两个组共用这一处逻辑（2026-12）
 *
 * 早先只处理 `catsExpanded`，导致**维度展开后点空白处不收起**，
 * 与分类的行为不一致。
 *
 * ## 三个边界
 *
 * ① **点该组内部不收起** —— 那里有 chip 和箭头，各自有自己的 click 逻辑。
 *    箭头靠它自己的 `@click` toggle；若这里也处理会变成「点一次切换两次」。
 * ② **只在展开状态监听** —— 折叠态没有可收起的东西，不必拦事件。
 * ③ **用 capture 阶段** —— 保证在其它 click 处理前判断，
 *    避免某个 handler 先 `stopPropagation` 导致这里收不到。
 */
function onDocClick(e) {
  const inside = (sel) => {
    const el = document.querySelector(sel)
    return !!(el && e.target instanceof Node && el.contains(e.target))
  }

  // 分类
  if (catsExpanded.value && !inside('.bank-filters__group .bank-cats')) {
    catsExpanded.value = false
  }
  // 维度：只认它自己那个容器（:nth-of-type 不可靠，用 nav id 反查）
  if (dimsExpanded.value) {
    const dimsWrap = document.getElementById('bank-dims')?.closest('.bank-cats')
    const hitDims = !!(dimsWrap && e.target instanceof Node && dimsWrap.contains(e.target))
    if (!hitDims) dimsExpanded.value = false
  }
}

function resetAll() {
  keywordInput.value = ''
  if (debounceTimer) clearTimeout(debounceTimer)
  router.replace({ path: '/bank', query: {} })
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  saveScroll()
  document.removeEventListener('click', onDocClick, true)
})

// ---------- 列表滚动位置恢复 ----------

const SCROLL_KEY = 'oi_bank_scroll'

function saveScroll() {
  try {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY || 0))
  } catch (e) {
    /* 忽略 */
  }
}

function restoreScroll() {
  try {
    const raw = sessionStorage.getItem(SCROLL_KEY)
    if (!raw) return
    const top = Number(raw)
    if (!Number.isFinite(top) || top <= 0) return
    // 列表是异步渲染的：等数据就绪后再恢复，避免内容还没插入就滚动
    const tryScroll = (attempt = 0) => {
      requestAnimationFrame(() => {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight
        if (maxScroll > top || attempt >= 10) {
          window.scrollTo(0, Math.min(top, Math.max(0, maxScroll)))
        } else {
          tryScroll(attempt + 1)
        }
      })
    }
    tryScroll()
  } catch (e) {
    /* 忽略 */
  }
}

// ---------- 派生数据 ----------

const list = computed(() => applyFilters(bank.questions, state.value))

/**
 * 错误态文案：原始错误 + 退避冷却 / 不可重试的说明。
 * 逻辑在 `@/utils/retryHint` 里统一实现（多个视图共用）。
 */
const retryHint = computed(() => buildRetryHint(bank))

/** 当前页码（来自 URL，非法值会由 pageMeta 收敛） */const currentPage = computed(() => {
  const n = Number(route.query.page)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1
})

/**
 * 视口变化令牌 —— 只用来让依赖它的 computed 重算。
 *
 * 分页条数依赖窗口尺寸，但 `window.innerWidth` 不是响应式的，
 * 所以拿一个自增计数器当「版本号」，resize 时 `++` 一下把下游全部失效。
 */
const viewportTick = ref(0)

/** 当前是否处于「双列」档（与 CSS 里那条 media query 保持一致） */
const isTwoColumn = ref(false)

/** 双列下列表实际可用的高度（视口高 − 列表顶 − 底部分页条 − TabBar） */
const availableListHeight = ref(0)

const TWO_COL_MEDIA =
  '(min-width: 900px) and (orientation: landscape) and (min-height: 500px)'

/** 读数：是否双列 + 列表可用高度 */
function measureViewport() {
  if (typeof window === 'undefined') return

  /**
   * ⚠️ `matchMedia` 必须做能力检测，不能直接调。
   *
   * jsdom（Vitest 的测试环境）没有实现 `window.matchMedia`，
   * 直接调会抛 `TypeError: window.matchMedia is not a function`，
   * 而这个函数由 `onMounted` 里的 `nextTick` 回调触发 ——
   * 属于**异步未捕获异常**，本地若碰巧有 polyfill 就绿，
   * CI 干净环境必红（2026-12：本地 1565 全过，CI 两个 Node 版本都挂）。
   *
   * 没有 matchMedia 时视为「不是双列」，回落到单列的 `PAGE_SIZE`，
   * 测试与老浏览器都能安全跑。
   */
  if (typeof window.matchMedia === 'function') {
    isTwoColumn.value = window.matchMedia(TWO_COL_MEDIA).matches
  } else {
    isTwoColumn.value = false
  }
  viewportTick.value++

  // 列表顶 = 页头 + 搜索 + 筛选（CSS 里已算好，这里直接量真实位置）
  const listEl = document.querySelector('.app-shell .page .list')
  const tabEl = document.querySelector('.tabbar')
  const pagerEl = document.querySelector('.pager')
  if (!listEl) {
    availableListHeight.value = 0
    return
  }
  const listTop = listEl.getBoundingClientRect().top
  const tabTop = tabEl ? tabEl.getBoundingClientRect().top : window.innerHeight
  const pagerH = pagerEl ? pagerEl.getBoundingClientRect().height : 0
  // 留 8px 余量，避免占满时贴边
  availableListHeight.value = Math.max(0, tabTop - listTop - pagerH - 8)
}

let resizeRaf = 0
function onViewportResize() {
  if (resizeRaf) return
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0
    measureViewport()
  })
}

/**
 * 双列时一页放几条 —— 按**视口高度**算，不是写死。
 *
 * ## 问题
 *
 * 双列若沿用 `PAGE_SIZE = 8`，每列只有 **4 条**，比手机单列还少，
 * 完全没有利用横屏多出来的空间（1440×900 下方空了近 200px 没人用）。
 *
 * ## 为什么不能直接改成 12
 *
 * 1024×768 这类矮横屏（横屏 iPad）放 12 条会溢出：6 排 × 89 + 5 × 10
 * = 584px，而可用高度只有 475px，页面被迫滚动，底部分页条压住最后一张卡。
 *
 * 所以按可用高度实时算：每排（卡片 89 + 间距 10）占 99px，
 * 能塞几排就取几排 × 2 列，再把结果**对齐到 2 的倍数**。
 *
 * 实测：1024×768 → 8；1180×820 → 10；1280×800 → 10；1440×900 及以上 → 12。
 *
 * ## 为什么不监听 resize
 *
 * 用 `visualViewport` 改动太大。横屏/竖屏切换本来就会触发一次路由重算，
 * 这条 computed 依赖 `viewportTick` 即可（组件挂载与 resize 时更新）。
 */
const twoColPageSize = computed(() => {
  void viewportTick.value
  if (!isTwoColumn.value) return PAGE_SIZE
  const rowH = CARD_ROW_HEIGHT
  const gap = 10
  const avail = availableListHeight.value
  if (avail <= 0) return PAGE_SIZE
  const rows = Math.floor((avail + gap) / (rowH + gap))
  // 按 2 的倍数取整，保证每列条数相同，不会出现「左 5 右 4」
  return Math.max(2, Math.min(TWO_COL_MAX, Math.floor(rows) * 2))
})

/** 双列每页最多 12 条 —— 再多一屏就看不完了 */
const TWO_COL_MAX = 12

/**
 * 一排在双列下的固定高度（实测 100px）。
 *
 * 2026-12 由 89 提到 100：题干高度锁成「两行 + 半行呼吸区」，
 * 卡片实际高 100px（20px 内边距 + 47px 题干 + 11px 半行间距 + 12px 徽标 + 8px 间隔）。
 *
 * ⚠️ 这个数必须跟着 `.qcard__summary` 的高度一起改。它是「一屏能放几排」
 * 的唯一依据，写小了就会多算一排 —— 分页条压住最后一张卡、页面凭空多出
 * 滚动（v1.8.0 的 3 行题干事故就是这么来的）。
 *
 * 注意半行间距是 `margin-bottom: 0.5lh` 而不是 `min-height: 2.5lh`：
 * 后者撑高的是盒子、会放跑被 clamp 裁掉的第 3 行，详见 QuestionCard 注释。
 */
const CARD_ROW_HEIGHT = 100

/** 单列 / 双列共用的当前页大小 */
const pageSize = computed(() => twoColPageSize.value)

/** 分页元信息：总页数、区间、上下页可用性 */
const meta = computed(() => pageMeta(list.value.length, currentPage.value, pageSize.value))

/** 当前页的题目切片（配序号继续用全局序号） */
const pagedList = computed(() => paginate(list.value, meta.value.page, pageSize.value))

/** 渲染卡片时的全局序号起点 */
const pageStartIndex = computed(() => (meta.value.page - 1) * pageSize.value)

/**
 * 交给卡片的「回来时用哪套筛选」查询串。
 *
 * 详情页点返回时只跳到 `from`（裸路径 `/bank`），筛选条件会全丢 ——
 * 用户筛好分类点进一道题，回来发现变回「全部」，得重筛一遍。
 * 这里把当前筛选 + 页码序列化后一并带过去，返回时原样还原。
 *
 * 空筛选时返回空串，URL 保持干净（不会多一个 `?backQuery=`）。
 */
const backQuery = computed(() => {
  const query = toQueryState(state.value, currentPage.value)
  /**
   * 这里**只编码一次**，交给 URLSearchParams 出串。
   *
   * 它会把空格写成 `+`，但 `new URLSearchParams()` 解析时也把 `+` 还原成
   * 空格，来回一致。别手动 `encodeURIComponent` —— 那会与本层编码叠加，
   * 变成 `%2520`（解码一次还剩 `%20`），URL 又长又难认。
   */
  return new URLSearchParams(query).toString()
})

/** 翻页：写 URL，并回到列表顶部 */
function changePage(next) {
  const query = toQueryState(state.value, next)
  router.replace({ path: '/bank', query })
  scrollToTop()
}

/** 列表是异步渲染的：等数据就绪后再恢复，避免内容还没插入就滚动 */
watch(
  () => bank.questions.length,
  (len) => {
    if (len > 0) restoreScroll()
  }
)

/**
 * 翻页或改筛选时回到顶部（并清掉缓存的滚动位置），
 * 否则会带着上一页的位置跳到新页的中间，看起来像「滚不到头」。
 */
watch(
  () => [
    state.value.category,
    state.value.frequency,
    state.value.difficulty,
    state.value.keyword,
    currentPage.value,
  ],
  () => {
    try {
      sessionStorage.removeItem(SCROLL_KEY)
    } catch (e) {
      /* 忽略 */
    }
  }
)

/**
 * 是否处于「有筛选」状态。
 *
 * 决定两件事：计数文案显示「共 N 题」还是「筛选出 N 题」、
 * 「重置」按钮是否出现。**新增任何筛选维度都必须加进这里**，
 * 否则会出现「筛了但计数不变、也没有重置按钮」的错觉（题型筛选就漏过一次）。
 */
const hasFilter = computed(
  () =>
    Boolean(state.value.category) ||
    Boolean(state.value.type) ||
    Boolean(state.value.dimension) ||
    Boolean(state.value.frequency) ||
    Boolean(state.value.difficulty) ||
    Boolean(state.value.keyword)
)

/** 各分类题量，用于 Tab 上的角标 */
const categoryCounts = computed(() => {
  const counts = {}
  bank.questions.forEach((q) => {
    counts[q.category] = (counts[q.category] || 0) + 1
  })
  return counts
})

/**
 * 可筛选的分类：以 CATEGORIES 枚举顺序为准（保证顺序稳定），
 * 但只显示题库里真的有题的分类，且补充题库中出现的新分类。
 * 这样以后加分类只改 constants + 题库，无需改页面。
 */
const availableCategories = computed(() => {
  const present = new Set(bank.questions.map((q) => q.category))
  const ordered = CATEGORIES.filter((c) => present.has(c))
  // 枚举之外的新分类追加在末尾，避免被静默隐藏
  const extras = Array.from(present).filter((c) => !CATEGORIES.includes(c))
  return [...ordered, ...extras]
})

/** 是否真的需要「展开」按钮（分类很少时不必出现） */
const catsCollapsible = computed(() => availableCategories.value.length > COLLAPSED_CAT_COUNT)

/* ==================== 维度筛选：照搬分类的实现 ==================== */

/** 维度折叠状态 */
const dimsExpanded = ref(false)

/**
 * 折叠时显示的维度数（不含「全部」）。
 *
 * 维度用 6 列网格、chip 挂 `chip--sm`（与题型/频率/难度同尺寸）。
 * 「全部」+ 5 个 = 6 格 = **恰好 1 行满格**；
 * 8 个维度要展开（点箭头）看全部，展开后限高滚动。
 */
const COLLAPSED_DIM_COUNT = 5

/** 折叠时显示的维度（选中项若被折叠掉，补到最前面，避免「选中了却看不见」） */
const visibleDimensions = computed(() => {
  const all = DIMENSIONS.map((d) => d.value)
  if (dimsExpanded.value) return all
  const shown = all.slice(0, COLLAPSED_DIM_COUNT)
  const selected = state.value.dimension
  if (selected && !shown.includes(selected)) {
    return [selected, ...shown.slice(0, COLLAPSED_DIM_COUNT - 1)]
  }
  return shown
})

/** 维度是否需要展开按钮 */
const dimsCollapsible = computed(() => DIMENSIONS.length > COLLAPSED_DIM_COUNT)

/** 维度展开时是否可滚动（内容超出限高） */
const dimScrollable = ref(false)
const dimThumbHeightPct = ref(100)
const dimThumbOffsetPct = ref(0)

/** 展开/收起维度，并把选中项滚入可见区 */
async function toggleDims() {
  dimsExpanded.value = !dimsExpanded.value
  if (!dimsExpanded.value) return
  await nextTick()
  const nav = document.getElementById('bank-dims')
  const active = nav?.querySelector('.chip--active')
  if (active && typeof active.scrollIntoView === 'function') {
    active.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }
}

/** 重算维度滚动条尺寸/位置 */
function updateDimScrollState() {
  const nav = document.getElementById('bank-dims')
  if (!nav) return
  const { scrollHeight, clientHeight, scrollTop } = nav
  const canScroll = scrollHeight > clientHeight + 2
  dimScrollable.value = canScroll
  if (!canScroll) {
    dimThumbHeightPct.value = 100
    dimThumbOffsetPct.value = 0
    return
  }
  const h = Math.max(14, (clientHeight / scrollHeight) * 100)
  const maxScroll = scrollHeight - clientHeight
  const progress = maxScroll > 0 ? scrollTop / maxScroll : 0
  dimThumbHeightPct.value = h
  dimThumbOffsetPct.value = ((100 - h) / h) * progress * 100
}

function onDimsScroll() {
  updateDimScrollState()
}

watch([dimsExpanded, () => DIMENSIONS.length], async () => {
  await nextTick()
  updateDimScrollState()
})

onMounted(() => {
  document.getElementById('bank-dims')?.addEventListener('scroll', onDimsScroll, { passive: true })
  /**
   * 视口测量：必须在列表渲染**之后**读 `.list` 的真实位置。
   * 首次挂载时数据可能还在加载（列表为空、`.list` 不存在），
   * 所以等一拍 nextTick，再在列表数据变化时补测一次。
   */
  nextTick(measureViewport)
  window.addEventListener('resize', onViewportResize, { passive: true })
  window.addEventListener('orientationchange', onViewportResize, { passive: true })
})

onBeforeUnmount(() => {
  document.getElementById('bank-dims')?.removeEventListener('scroll', onDimsScroll)
  window.removeEventListener('resize', onViewportResize)
  window.removeEventListener('orientationchange', onViewportResize)
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
})

/* ==================== 筛选面板 ==================== */

/**
 * 筛选面板是否展开 —— 分类/题型/维度/频率/难度**全部**收进这个面板。
 *
 * 收起态只占一行 34px，无论加多少筛选项首屏高度都不变。
 */
const filtersOpen = ref(false)

/**
 * 已选筛选的摘要（收起态显示在那一行）。
 *
 * ⚠️ **新增任何筛选维度都必须加进这里**，否则面板收起来后
 * 用户看不见自己筛了这一项 —— 会出现「明明筛了 Linux 基础，
 * 顶部却像是没筛分类」的情况（分类就漏过一次）。
 *
 * 顺序按维度「由粗到细」：分类 → 题型 → 维度 → 频率 → 难度，最后是关键词。
 * 与展开面板里五组的上下顺序一致，读摘要时能和面板对上号。
 */
const activeFilterSummary = computed(() => {
  const parts = []
  // 分类：URL 里存的是分类全名，直接显示
  if (state.value.category) parts.push(state.value.category)
  if (state.value.type) {
    const t = TYPES.find((x) => x.value === state.value.type)
    if (t) parts.push(t.label)
  }
  if (state.value.dimension) parts.push(state.value.dimension)
  if (state.value.frequency) parts.push(state.value.frequency)
  if (state.value.difficulty) parts.push(state.value.difficulty)
  // 关键词加引号，不然会与筛选词混在一起看不出是搜索词
  if (state.value.keyword) parts.push(`「${state.value.keyword}」`)
  return parts
})

/**
 * 展开态的自定义滚动指示条。
 *
 * ## 为什么不用原生滚动条
 *
 * 实测 Chrome 下 `::-webkit-scrollbar` 因全局 `scrollbar-width: thin`
 * 走了 overlay 路径：`offsetWidth - clientWidth = 0`，**不占位、几乎不可见**。
 * 而这条滚动条的作用恰恰是「提示下面还有内容」，看不见就完全失去意义。
 *
 * ## 实现要点
 *
 * - 只在 `catsExpanded && catScrollable` 时渲染
 * - `thumbHeightPct` / `thumbOffsetPct` 由「可视高度 / 内容高度」与滚动位置算出
 * - 滚动事件用 passive 监听，不阻塞滚动
 */
const catScrollable = ref(false)
const thumbHeightPct = ref(100)
const thumbOffsetPct = ref(0)

/** 重新计算「是否可滚动」与滑块尺寸/位置 */
function updateCatScrollState() {
  const nav = document.getElementById('bank-cats')
  if (!nav) return
  const { scrollHeight, clientHeight, scrollTop } = nav
  const canScroll = scrollHeight > clientHeight + 2
  catScrollable.value = canScroll
  if (!canScroll) {
    thumbHeightPct.value = 100
    thumbOffsetPct.value = 0
    return
  }
  /**
   * 滑块高度 = 可视/内容 比例，最小 12% 保证还能看见、能拖。
   *
   * `thumbOffsetPct` 是**相对滑块自身高度的位移百分比**（CSS translateY 语义）：
   * 滑块可移动的总距离 = 轨道高 - 滑块高，
   * 换算成「滑块高度的倍数」= (100 - h) / h * 滚动进度。
   */
  const h = Math.max(12, (clientHeight / scrollHeight) * 100)
  const maxScroll = scrollHeight - clientHeight
  const progress = maxScroll > 0 ? scrollTop / maxScroll : 0
  thumbHeightPct.value = h
  thumbOffsetPct.value = ((100 - h) / h) * progress * 100
}

/** 展开/收起、分类数量变化时重算 */
watch([catsExpanded, () => availableCategories.value.length], async () => {
  await nextTick()
  updateCatScrollState()
})

/** 网格滚动时更新指示条（passive：不阻塞滚动） */
function onCatsScroll() {
  updateCatScrollState()
}

onMounted(() => {
  const nav = document.getElementById('bank-cats')
  nav?.addEventListener('scroll', onCatsScroll, { passive: true })
})

onBeforeUnmount(() => {
  document.getElementById('bank-cats')?.removeEventListener('scroll', onCatsScroll)
})

/**
 * 展开筛选面板时重算两个滚动条。
 *
 * 面板收起时两组都是 `display:none`，`clientHeight` 为 0，
 * 滚动条尺寸算不出来；展开后要补算一次。
 */
watch(filtersOpen, async () => {
  await nextTick()
  updateCatScrollState()
  updateDimScrollState()
})


const resultText = computed(() => {
  if (!hasFilter.value) return `共 ${bank.total} 题`
  return `筛选出 ${list.value.length} 题`
})

/**
 * 空态说明：多词搜索是 AND，要把这点讲明白。
 *
 * 只输入一个词时沿用原来的通用建议；两个词以上则点名「这些词必须同时出现」——
 * 否则用户看着自己刚敲的词，猜不出是「哪个词拖累了结果」。
 */
const emptyDesc = computed(() => {
  const words = splitKeywords(state.value.keyword)
  if (words.length >= 2) {
    return `「${words.join('」「')}」必须同时出现在同一道题里。减少关键词，或清空筛选试试。`
  }
  return '换个关键词，或清空分类 / 频率 / 难度筛选试试。'
})
</script>

<template>
  <div class="page">
    <!--
      页头统一走 AppHeader —— 全站的标题/返回/右侧槽位都在那一处，
      本页不该再自造一套 `.bank-head`（那正是「标题没跟着一起变」的根因）。

      题库是底部 TabBar 的**一级页面**，没有「上一页」可回 ——
      所以 `:back="false"`，不显示返回箭头（它在这里只会让人误以为能退到别处）。
      题数不占页头，而是放进搜索框末尾（见下方），页头只留标题。
    -->
    <AppHeader title="题库" :back="false" />

    <!-- 搜索框 -->
    <div class="search">
      <svg class="search__icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
        <path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <!--
        placeholder 说「题干 / 答案」而不只是「题干」：
        `matchKeyword` 实际匹配 题干 + 答案 + 选项 + 解析 + 标签 五处，
        只写「题干」会让用户以为搜答案里的词搜不到。
        多词用空格分隔的行为不写进 placeholder（窄屏会被截断），
        交给下面空态里的提示。
      -->
      <input
        class="search__input"
        type="search"
        inputmode="search"
        enterkeyhint="search"
        placeholder="搜索题干 / 答案"
        aria-label="搜索题目，可用空格分隔多个关键词"
        :value="keywordInput"
        @input="onKeywordInput"
      />
      <!-- 题数：贴在搜索框最右侧，省一行高度 -->
      <span class="search__count">{{ resultText }}</span>
      <button v-if="keywordInput" class="search__clear" aria-label="清空搜索" @click="clearKeyword">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <!--
      筛选面板：五个筛选组（分类 / 题型 / 维度 / 频率 / 难度）全部收在这里。

      ## 为什么收进来
      五组筛选平铺时高度随选项数增长（维度已经占 2 行），
      把题目列表推出首屏。收进面板后，收起态只占一行 34px。

      ## 关键：组内样式完全不动
      面板只是**外层包装**，里面每一组的 DOM 与样式保持原样 ——
      分类仍是 2 列网格 + 浮动箭头 + 自定义滚动条，
      维度也照这套做成一样的。
    -->
    <div class="bank-filters">
      <button
        class="bank-filters__summary"
        :class="{ 'bank-filters__summary--open': filtersOpen }"
        :aria-expanded="filtersOpen"
        aria-controls="bank-filter-panel"
        @click="filtersOpen = !filtersOpen"
      >
        <span class="bank-filters__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path
              d="M4 6h16M7 12h10M10 18h4"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <span class="bank-filters__text">
          <template v-if="activeFilterSummary.length">
            {{ activeFilterSummary.join(' · ') }}
          </template>
          <template v-else>筛选</template>
        </span>
        <span v-if="hasFilter" class="bank-filters__count">已筛 {{ list.length }} 题</span>
        <svg
          class="bank-filters__chev"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <div v-show="filtersOpen" id="bank-filter-panel" class="bank-filters__panel">

    <!--
      分类 Tab：**2 列等宽网格**，折叠显示 7 个（恰好 4 行满格）。

      为什么是 2 列而不是 3 列：3 列能省一行，但会把
      `iptables/firewalld` 和 `Tomcat/JVM` 截断成 `iptables/fi...`，
      用户根本认不出是哪个分类。2 列让所有名字完整可读。
      详见 styles.css 里 `.chip-grid` 的注释。
    -->
    <div class="bank-filters__group">
      <span class="bank-filters__label">分类</span>
      <div class="bank-cats">
        <nav
          id="bank-cats"
          class="chip-grid bank-tabs"
          :class="{ 'chip-grid--scroll': catsExpanded }"
          aria-label="分类筛选"
          @scroll.passive="onCatsScroll"
        >
        <button
          class="chip chip--sm"
          :class="{ 'chip--active': !state.category }"
          @click="selectCategory('')"
        >
          <span class="chip__label">全部</span><span class="chip__count">{{ bank.total }}</span>
        </button>
        <button
          v-for="cat in visibleCategories"
          :key="cat"
          class="chip chip--sm"
          :class="{ 'chip--active': state.category === cat }"
          :title="cat"
          @click="selectCategory(cat)"
        >
          <span class="chip__label">{{ cat }}</span><span class="chip__count">{{ categoryCounts[cat] }}</span>
        </button>
      </nav>

      <!--
        展开/收起箭头：**浮动在右上角**（第 1 行位置），不占网格格子。

        用户要求：展开时箭头在上一行，**滚动条显示在箭头下方** ——
        右侧形成一条纵向操作栏（上箭头、下滑动条），
        既方便连续点击，也能直观看出「下面还有内容」。
      -->
      <button
        v-if="catsCollapsible"
        class="bank-cats__more"
        :class="{ 'bank-cats__more--open': catsExpanded }"
        :aria-expanded="catsExpanded"
        aria-controls="bank-cats"
        :aria-label="catsExpanded ? '收起分类' : `展开全部 ${availableCategories.length} 个分类`"
        :title="catsExpanded ? '收起分类' : `展开全部 ${availableCategories.length} 个分类`"
        @click="toggleCats"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <!--
        滚动指示条：**只在展开且内容超出时显示**，位置在箭头正下方。

        ## 为什么自己画而不用原生滚动条
        Chrome 下 `::-webkit-scrollbar` 因全局 `scrollbar-width: thin`
        会走 overlay 路径（实测 `offsetWidth - clientWidth = 0`）——
        **不占位、静态下几乎看不见**，起不到「下面还有内容」的提示作用。

        自己画一条：位置/粗细/颜色完全可控，且能真实反映滚动进度。
      -->
      <div
        v-if="catsExpanded && catScrollable"
        class="bank-cats__bar"
        aria-hidden="true"
      >
        <div
          class="bank-cats__thumb"
          :style="{ height: `${thumbHeightPct}%`, transform: `translateY(${thumbOffsetPct}%)` }"
        />
      </div>
      </div>
    </div>

    <!--
      题型筛选：单选 / 多选 / 简答。
      放在频率与难度**之前** —— 题型是「这道题要不要我自己判对错」这种最前置的区分，
      比频率、难度更影响用户在不在这一页停留。
    -->
    <!--
      能力维度筛选（2026-12 新增）。

      与「分类」正交：分类是「考哪个技术栈」，维度是「考哪种能力」。
      组合起来可以筛「MySQL 里所有排查题」这类精确范围。

      维度来自标签体系规范化 —— 每道题的首个标签就是能力维度，
      已放进索引的 `m` 字段（只存一个词，索引仅 +41KB）。
    -->
    <!--
      维度筛选：**结构完全照搬分类筛选**。

      分类是「2 列网格 + 折叠 2 行 + 浮动箭头 + 自定义滚动条」，
      维度也做成一样 —— 用户明确要求「维度筛选做成跟分类筛选一样的效果」。

      维度目前 8 个，折叠显示 3 个（2 列下「全部」+3 = 4 格 = 2 行满格），
      展开后限高滚动。以后加维度只需改 constants 的 DIMENSIONS，UI 自动适应。
    -->
    <div class="bank-filters__group">
      <span class="bank-filters__label">维度</span>
      <div class="bank-cats">
        <nav
          id="bank-dims"
        class="chip-grid chip-grid--dims bank-tabs"
        :class="{ 'chip-grid--scroll': dimsExpanded }"
        aria-label="能力维度筛选"
        @scroll.passive="onDimsScroll"
      >
        <button
          class="chip chip--sm"
          :class="{ 'chip--active': !state.dimension }"
          @click="selectDimension('')"
        >
          全部
        </button>
        <button
          v-for="dim in visibleDimensions"
          :key="dim"
          class="chip chip--sm"
          :class="{ 'chip--active': state.dimension === dim }"
          :title="dim"
          @click="selectDimension(dim)"
        >
          {{ dim }}
        </button>
      </nav>

      <!--
        展开/收起箭头：与分类同款，但**垂直位置单独修正**。

        箭头 `top: 4px` 是按分类 chip 高 32px 算的（(32-24)/2）。
        维度 chip 挂 `chip--sm` 只有 27px，同一个 4px 会让箭头中心
        比 chip 中心低 2.5px —— 用户反馈「维度的箭头横向没对齐」
        （其实是纵向偏低）。维度用 `--sm` 修正到 (27-24)/2 = 1.5px。
      -->
      <button
        v-if="dimsCollapsible"
        class="bank-cats__more bank-cats__more--sm"
        :class="{ 'bank-cats__more--open': dimsExpanded }"
        :aria-expanded="dimsExpanded"
        aria-controls="bank-dims"
        :aria-label="dimsExpanded ? '收起维度' : `展开全部 ${DIMENSIONS.length} 个维度`"
        :title="dimsExpanded ? '收起维度' : `展开全部 ${DIMENSIONS.length} 个维度`"
        @click="toggleDims"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <!-- 滚动指示条：与分类同款，位置在箭头正下方 -->
      <div
        v-if="dimsExpanded && dimScrollable"
        class="bank-cats__bar"
        aria-hidden="true"
      >
        <div
          class="bank-cats__thumb"
          :style="{ height: `${dimThumbHeightPct}%`, transform: `translateY(${dimThumbOffsetPct}%)` }"
        />
      </div>
      </div>
    </div>

    <div class="bank-filters__group">
      <span class="bank-filters__label">题型</span>
      <nav class="chip-wrap bank-tabs" aria-label="题型筛选">
      <button
        class="chip chip--sm"
        :class="{ 'chip--active': !state.type }"
        @click="selectType('')"
      >全部</button>
      <button
        v-for="t in TYPES"
        :key="t.value"
        class="chip chip--sm"
        :class="{ 'chip--active': state.type === t.value }"
        @click="selectType(t.value)"
      >
        {{ t.label }}
      </button>
      </nav>
    </div>

    <!-- 频率筛选 -->
    <div class="bank-filters__group">
      <span class="bank-filters__label">难度</span>
      <nav class="chip-wrap bank-tabs" aria-label="难度筛选">
      <button
        class="chip chip--sm"
        :class="{ 'chip--active': !state.difficulty }"
        @click="selectDifficulty('')"
      >全部</button>
      <button
        v-for="diff in DIFFICULTIES"
        :key="diff"
        class="chip chip--sm"
        :class="{ 'chip--active': state.difficulty === diff }"
        @click="selectDifficulty(diff)"
      >
        {{ diff }}
      </button>
      </nav>
    </div>

    <div class="bank-filters__group">
      <span class="bank-filters__label">频率</span>
      <nav class="chip-wrap bank-tabs" aria-label="频率筛选">
      <button
        class="chip chip--sm"
        :class="{ 'chip--active': !state.frequency }"
        @click="selectFrequency('')"
      >全部</button>
      <button
        v-for="freq in FREQUENCIES"
        :key="freq"
        class="chip chip--sm"
        :class="{ 'chip--active': state.frequency === freq }"
        @click="selectFrequency(freq)"
      >
        {{ freq }}
      </button>
      <button v-if="hasFilter" class="chip chip--sm chip--reset" @click="resetAll">重置</button>
      </nav>
    </div>
      </div>
    </div>

    <!-- 三态 -->
    <div v-if="bank.loading" class="list" aria-busy="true">
      <div v-for="i in 5" :key="i" class="skeleton card" />
    </div>

    <EmptyState
      v-else-if="bank.error"
      variant="error"
      title="题库加载失败"
      :desc="retryHint"
      :action="retryHint ? '重试' : ''"
      :action-disabled="bank.inCooldown"
      @action="bank.retryIndex().catch(() => {})"
    />

    <EmptyState
      v-else-if="bank.isEmpty"
      variant="search"
      title="题库为空"
      desc="题库数据为空，请运行 npm run split:data 后重试。"
    />

    <!--
      空态文案要区分「为什么空」：
      多词是 AND 语义，用户多打一个词就 0 结果，却看不出是自己加的词导致的 ——
      这时直接点名「这几个词必须同时出现」，比笼统的「换个关键词」有用得多。
    -->
    <EmptyState
      v-else-if="!list.length"
      variant="search"
      title="没有匹配的题目"
      :desc="emptyDesc"
      action="重置筛选"
      @action="resetAll"
    />

    <ul v-else class="list">
      <li v-for="(q, i) in pagedList" :key="q.id">
        <QuestionCard
          :question="q"
          :index="pageStartIndex + i + 1"
          :keyword="state.keyword"
          from="/bank"
          :back-query="backQuery"
        />
      </li>
    </ul>

    <!-- 分页：每页 PAGE_SIZE 条，超过一页才显示 -->
    <Pagination v-if="list.length" :meta="meta" unit="题" @change="changePage" />
  </div>
</template>

<style scoped>
/**
 * 页头：标题居中 + 计数在下方。
 *
 * 原来是 `display: flex; justify-content: space-between; align-items: baseline`
 * —— 标题贴左、计数贴右，与全站其它页面（标题居中）不同。
 */
/* 搜索框 */
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 10px;
  background: var(--c-card);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  margin-bottom: 8px;
}
.search__icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--c-text-3);
  /* 与右侧输入文字垂直居中：SVG 默认按基线对齐，会偏上一点点 */
  display: block;
}
.search__input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: none;
  font-size: 14px;
  color: var(--c-text);
  font-family: inherit;
}
.search__input::placeholder {
  color: var(--c-text-3);
}
/* 去掉 iOS search 输入框的取消按钮 */
.search__input::-webkit-search-cancel-button {
  display: none;
}
/**
 * 题数：贴在搜索框最右侧。
 *
 * 早先是页头右侧单独一行（`justify-content: space-between` 把标题挤到左边），
 * 既多占一行、又让页头与全站居中的标题不一致。
 * 现在放进搜索框尾部 —— 搜索时它顺带告诉你「筛出了多少题」，语义也更顺。
 * 左侧加一条细分割线，与输入区隔开。
 */
.search__count {
  flex-shrink: 0;
  padding-left: 8px;
  margin-left: 2px;
  border-left: 1px solid var(--c-border);
  font-size: 11.5px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.search__clear {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-3);
  border-radius: 50%;
  background: var(--c-bg);
}

/* Tab */
.bank-tabs {
  margin-bottom: 6px;
}

/* ---------- 筛选面板 ---------- */
/**
 * 收起态：一行摘要，高度恒定 34px。
 *
 * 五组筛选平铺时高度随选项数增长（维度已占 2 行），
 * 收进面板后收起只占一行，**无论多少筛选项首屏高度不变**。
 */
.bank-filters {
  margin-bottom: 6px;
}
.bank-filters__summary {
  width: 100%;
  /**
   * 与上方搜索框**同高**（38px）。
   *
   * 早先这里是 34px，而搜索框是 38px —— 两条紧贴的栏高度差 4px，
   * 圆角弧度也不同（这里 999px 胶囊、搜索框 8px 圆角），
   * 摆在一起看着像「没对齐的两块拼图」。用户反馈「应该是一样高的边框」，
   * 现在两条栏统一到 38px。
   */
  height: 38px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-card);
  color: var(--c-text-2);
  font-size: 12.5px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.bank-filters__summary:active {
  background: var(--c-primary-weak);
}
.bank-filters__summary--open {
  border-color: var(--c-primary);
  color: var(--c-primary);
}
/**
 * 两栏的图标统一 16px，且都用 `display: block` 消掉 SVG 的基线间隙。
 *
 * 早先搜索图标 18px、筛选图标 14px（还是内联 width 写死的），
 * 和各自旁边 14px / 12.5px 的文字摆在一起，高度与视觉重量都对不上。
 * 现在尺寸只由 CSS 决定，HTML 里不再写死 width/height ——
 * 以后改一处就够，不会出现「改了筛选漏了搜索」。
 */
.bank-filters__icon {
  flex-shrink: 0;
  display: flex;
  color: var(--c-text-3);
}
.bank-filters__icon svg {
  width: 16px;
  height: 16px;
  display: block;
}
.bank-filters__summary--open .bank-filters__icon {
  color: var(--c-primary);
}
.bank-filters__text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  font-weight: 600;
}
.bank-filters__count {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}
.bank-filters__chev {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  display: block;
  color: var(--c-text-3);
  transition: transform 0.2s ease;
}
.bank-filters__summary--open .bank-filters__chev {
  transform: rotate(180deg);
  color: var(--c-primary);
}
/**
 * 展开态：五组筛选。
 *
 * **这里不设限高** —— 面板内部要放五组，各自还有折叠与滚动，
 * 外层再限高会形成「滚动套滚动」，体验很差。
 * 面板本身跟随内容高度，交给页面滚动。
 */
.bank-filters__panel {
  margin-top: 6px;
}

/**
 * 一组筛选（组名 + 内容）。
 *
 * ## 2026-12 改版：组名从「上方」移到「左侧」
 *
 * 原来组名独占一行，五组加起来多占 5 行（约 100px）。
 * 改成左置后，组名与筛选项同行，**整块节省约 100px 高度**。
 *
 * 左侧固定宽度 34px（「分类」两个字 + 余量），保证五组的 chip 起点对齐。
 * 组名与内容顶部对齐（`padding-top` 补偿 chip 的圆角视觉重心）。
 */
.bank-filters__group {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  /* 行距：原来是 10px，收紧到 7px（组名左置后不再需要那么大的分隔） */
  margin-bottom: 7px;
}
.bank-filters__group:last-child {
  margin-bottom: 0;
}
.bank-filters__label {
  flex-shrink: 0;
  width: 34px;
  /* 与 chip 文字基线对齐（chip 高 32px、字号 13px，约 8px 上边距视觉居中） */
  padding-top: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text-2);
  text-align: right;
  line-height: 1;
}

/**
 * 分类区容器：为右下角的「展开」浮动按钮提供定位上下文。
 *
 * 布局诉求（用户描述）：
 *
 * ```
 * 第 1 行:  全部        Linux基础
 * 第 2 行:  网络基础    综合场景题      ⌄
 * ```
 *
 * 所以箭头**贴在容器右下角**，不参与网格排版。
 * 为了让箭头不压住第 2 行的第 2 格，容器右侧留出 32px
 * （网格宽度 = 容器宽 - 32px），两列各约 165px，长名字仍能完整显示。
 */
.bank-cats {
  position: relative;
  /**
   * 右侧留出箭头的宽度，避免遮挡最右侧的 chip。
   *
   * ⚠️ 这个 padding 是**滚动条不被挤压**的关键：
   * 滚动条绝对定位在这 32px 内，不占用 nav 的内容宽度，
   * 所以展开态和折叠态的列宽完全一致。
   */
  padding-right: 28px;
  /* 组名左置后，本组占满剩余宽度 */
  flex: 1;
  min-width: 0;
}
.bank-cats__more {
  position: absolute;
  /**
   * **固定在第 1 行的垂直位置**。
   *
   * 为什么不是 `bottom: 6px`：那样折叠态（2 行）时落在第 2 行右侧看着没问题，
   * 但**展开后容器变高、`bottom` 锚点会让箭头跑到网格最底部**，
   * 手指要移到屏幕下方才点得到收起。
   *
   * ## 尺寸 26 → 24px（2026-12）
   *
   * 箭头占掉右侧 26px 后，nav 只剩 292px —— 放不下「6 列 × 45px + 5 × 6px = 300px」。
   * 收到 24px 后同时把 `.bank-cats` 的 `padding-right` 从 32 收到 24（箭头正好填满），
   * nav 达到 **300px，6 列刚好放下**。
   *
   * ## 垂直位置：现在两组统一 1.5px
   *
   * 分类 chip 原本是 `.chip`（32px），`top: 4px`；2026-12 统一成 `chip--sm`
   * （27px，与其他四组一致）后，正确值变为 `(27-24)/2 = 1.5px`。
   *
   * 分类与维度 chip 高度相同，箭头位置也应相同 —— 所以
   * `.bank-cats__more--sm` 现在只是语义标记，不再需要覆盖 `top`。
   */
  top: 1.5px;
  right: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid var(--c-border);
  background: var(--c-card);
  color: var(--c-text-3);
  cursor: pointer;
  transition:
    transform 0.2s ease,
    background 0.15s ease;
  -webkit-tap-highlight-color: transparent;
  z-index: 1;
}
.bank-cats__more:active {
  background: var(--c-primary-weak);
  border-color: var(--c-primary);
  color: var(--c-primary);
}
/* 展开后箭头翻转，提示「点它收起」 */
.bank-cats__more--open {
  transform: rotate(180deg);
}

/**
 * 维度组的箭头：**垂直位置单独修正**。
 *
 * 分类 chip 高 32px → 箭头 `top: (32-24)/2 = 4px` 才垂直居中。
 * 维度 chip 挂 `chip--sm` 只有 27px，沿用 4px 会让箭头中心比 chip 中心
 * **低 2.5px**（用户反馈「维度的箭头横向没对齐」，实为纵向偏低）。
 *
 * 这里 top = (27-24)/2 = **1.5px**。
 */
.bank-cats__more--sm {
  top: 1.5px;
}

/**
 * 展开态的滚动指示条：位于箭头**正下方**，构成右侧纵向操作栏。
 *
 * ## 水平对齐：中线必须与箭头一致
 *
 * 箭头是 26×26 的圆，`right: 0` → 圆心在 `右边缘 - 13px`。
 * 滚动条宽 4px，要让它的中线也落在 13px 处，
 * 则 `right = 12 - 4/2 = 10px`。
 *
 * ## 垂直范围
 *
 * 箭头高 24、`top: 4px` → 底部 28px，滚动条起点 = 28 + 4 间距 = **32px**。
 * 底部留 2px 不贴边。
 */
.bank-cats__bar {
  position: absolute;
  top: 32px;
  bottom: 2px;
  /* 中线对齐箭头：箭头宽 24 → 中线距右 12；滚动条宽 4 → 12 - 2 = 10 */
  right: 10px;
  width: 4px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-text-3) 14%, transparent);
  /* 只是提示，不拦截网格的滚动手势 */
  pointer-events: none;
  overflow: hidden;
}
.bank-cats__thumb {
  width: 100%;
  border-radius: 2px;
  background: var(--c-text-3);
  opacity: 0.55;
  /* 高度与位移由 JS 按滚动进度算 */
  transition:
    transform 0.08s linear,
    height 0.12s ease;
}
/* 尊重「减少动效」偏好：滑块跟随滚动时不要有拖影 */
@media (prefers-reduced-motion: reduce) {
  .bank-cats__thumb {
    transition: none;
  }
}

/* 分类名较长，网格内字号略小，保证 8 字分类名能完整显示 */
.bank-tabs .chip {
  font-size: 12.5px;
}
/**
 * chip 内的文字容器：长度超出时省略，不撑破胶囊。
 * 不设 min-width:0 的话，flex 子项会被内容撑开（这就是分类名溢出边框的原因）。
 */
.chip__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip__count {
  flex-shrink: 0;
  margin-left: 3px;
  font-size: 10px;
  opacity: 0.65;
}
.chip--sm {
  height: 27px;
  padding: 0 9px;
  font-size: 11.5px;
  border-radius: 13px;
  width: auto;
}
/**
 * 重置按钮：清空全部五组筛选。
 *
 * 位置固定在**末行（频率行）最右侧**，不跟着筛选项走。
 * 早先它挂在「难度」组里，紧跟「全部/简单/中等/困难」后面 ——
 * 夹在难度与频率两行之间，看着像难度这一个维度的重置，
 * 而它实际清的是全部条件。放末行并靠右，才不会被误认成某一组的附属按钮。
 */
.chip--reset {
  /* 推到行尾：与上方各行的 chip 右边界尽量靠拢 */
  margin-left: auto;
  color: var(--c-primary);
  border-style: dashed;
}

/* 列表 */
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

/**
 * 单列密度压缩（矮视口）—— 一屏看得见几道题
 *
 * ## 问题
 *
 * 375×667 下**只能看到 4 题**（390×844 是 6 题，667×375 横屏只有 2 题）。
 * 题库是停留时间最长的页面，一屏 4 题意味着翻页极频繁。
 *
 * ## 纵向空间的账（375×667 实测）
 *
 * ```
 * 视口 667
 * ├─ 页头     48 + 12(下边距)   ← 压到 40 + 8
 * ├─ 搜索框   38 + 8            ← 压到 32 + 6
 * ├─ 筛选栏   38 + 6            ← 压到 32 + 6
 * ├─ 列表顶   150  → 124        （省 26px）
 * ├─ 卡片 91 → 79 × N           （每张省 12px）
 * └─ TabBar   浮动胶囊，盖住底部约 62px
 * ```
 *
 * 卡片 91px 的构成与压法：内边距 10/10 → 7/7（省 6）、徽标上边距 8 → 5（省 3）、
 * 题干行高 1.45 → 1.35（两行省 3，且**不截断**）。
 *
 * ## 为什么这些值不能再往下压
 *
 * - 内边距 7px 是卡片「浮起」观感的下限，再低会贴边；
 * - 题干行高 1.35 对 14px 字号仍有 19px 行距，中文不拥挤；
 * - 徽标行 20px 高由标签自身 `padding` 决定，压它会让徽章变形。
 *
 * 若还想更多，唯一的路是**把题干截成 1 行**（91→64px，能到 6~7 题），
 * 但那会砍掉长题干一半内容，需要点进详情才看得全 —— 属产品取舍，未采用。
 *
 * ## 为什么用 `max-height` 而不是 `max-width`
 *
 * 缺的是**纵向**空间。同样是手机宽度，844 高的机器已经能看 8 题，
 * 不需要压；而 667/640 高的才紧。按高度触发能精准命中「矮屏」，
 * 不会把高屏手机也一起压扁。
 *
 * 540px 这个界线沿用 `styles.css` 里既有的矮视口断点（页头/底栏压缩同一处）。
 * 但题库自己的问题从 667 高就开始了，所以另开 **720px** 一档。
 */
@media (max-height: 720px) and (max-width: 899px) {
  /* 卡片：内边距 + 徽标上边距 + 题干行高，三处一起省出 12px */
  .app-shell .page .list > li > :deep(.qcard) {
    padding-top: 7px;
    padding-bottom: 7px;
    margin-bottom: 5px;
  }
  /**
   * ⚠️ `:deep()` 只能用**一次**，且必须是一条复合选择器的最后一段。
   *
   * 写成 `> :deep(.qcard) > :deep(.qcard__meta)` 时，第二个 `:deep` 前面
   * 紧跟着 `>`，Vue 的 scoped 编译器**不再转换它** —— 编译结果是字面量
   * `> :deep(.qcard__meta)`，匹配不到任何元素，规则静默失效
   * （实测徽标上边距仍是 8px，卡片高 85 而非 79）。
   *
   * 正确写法：`:deep()` 之后用**后代选择器**（空格）续写。
   */
  .app-shell .page .list > li > :deep(.qcard) .qcard__meta {
    margin-top: 5px;
  }
  /**
   * 行高 1.45 → 1.35：14px 字号下从 20.3px 变 18.9px，两行省 2.8px。
   * 仍远高于「中文正文建议 1.2 倍」的下限，不挤。
   */
  .app-shell .page .list > li > :deep(.qcard) .qcard__summary {
    line-height: 1.35;
  }

  /* 搜索框与筛选栏：38 → 32，仍是 44px 触摸热区（有透明外扩） */
  .app-shell .page .search {
    height: 32px;
  }
  .app-shell .page .bank-filters {
    height: 32px;
  }
  /**
   * 页头 48 → 40。
   *
   * 这是**全站共用**组件，本该谨慎 —— 但它只在 `max-height: 720px` 且
   * 窄屏时生效，高屏手机与平板不受影响。40px 仍高于 iOS 建议的 36px
   * 最小可视高度，标题 17px 在其中垂直居中不显局促。
   */
  .app-shell .page .header {
    height: 40px;
    margin-bottom: 8px;
  }
}

/**
 * 大屏（≥900px）题库列表改**双列**。
 *
 * ## 为什么值得单独做
 *
 * 题库是停留时间最长的页面。横屏下单列每行 73px，一屏只看得到 6 题；
 * 而外壳放宽到 939px 后，单列的行宽已经到了「标题离右侧星标 800px」的程度 ——
 * 空间浪费在行内，而不是行数不够。改双列后一屏能看 10~12 题。
 *
 * ## 为什么用 grid 而不是 `column-count`
 *
 * `column-count` 是纵向优先（先填满第一列再开第二列），阅读顺序变成
 * 1↓2↓3 再 4↓5↓6，与 DOM 顺序不一致，键盘 Tab 和读屏都会错位。
 * grid 是横向优先：1 2 / 3 4，和列表序号完全对应。
 *
 * ## 卡片自带的 `margin-bottom: 8px` 必须清掉
 *
 * `.qcard` 自己带 `margin-bottom: 8px`（单列时的行间距）。在 grid 里
 * 间距应由 `gap` 统一管理，否则纵向是 8(gap)+8(margin)=16px、
 * 横向只有 8px，行列不均。这里用 `> li > :deep(*)` 把子项 margin 归零，
 * 交还给 `gap`。
 *
 * 为什么是 `:deep()`：单子项在 `QuestionCard` 组件内部，父组件的
 * scoped 选择器默认进不去（同 `QuestionView` 横滚区那个坑）。
 *
 * ## 为什么条件是「横屏 + 足够宽」，不能只写 `min-width: 900px`
 *
 * 只按宽度判会误伤**大屏手机横屏**：iPhone 15 Pro Max 横过来是
 * 932×430，宽度过了 900px，但它只有 430px 高 —— 双列一屏只放得下
 * 4 行(8题里的前 4 题)，还不如图库单列看得多，且每张卡片只剩 220px 宽，
 * 题干被挤成 3~4 行，比竖屏更难看。
 *
 * 加 `orientation: landscape` 解决手机横屏问题，再加 `min-height`
 * 兜住「横向但很扁」的窗口（比如 1024×400 的开发者工具里的预览）。
 */
@media (min-width: 900px) and (orientation: landscape) and (min-height: 500px) {
  .app-shell .page .list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    /**
     * 所有排**统一高度**，不只是「同排等高」。
     *
     * grid 默认 `grid-auto-rows: auto` —— 每一排各自按内容定高，于是
     * 两行题干的排是 89px、一行题干的排是 65px，整列看下来高低起伏
     * （实测 1440×900：89/89 89/89 **65/65** 89/89，第 3 排凹进去一截）。
     * 用户一眼就看出「这个列表没对齐」。
     *
     * `1fr` 会把所有隐式行拉成同一高度（取最高的那排），四排全是 89px。
     */
    grid-auto-rows: 1fr;
    gap: 10px;
  }
  /**
   * 同一排的两张卡片必须**等高**。
   *
   * grid 默认会把同一排的 `li` 拉成等高，但卡片本身（`article.qcard`）
   * 是 `li` 里的普通块级元素，不会自动撑满 —— 结果一行文字的卡片
   * 只有 73px、两行的 97px，卡片底下漏出 23px 空白，一排看着像错位。
   *
   * 所以这里把 `li` 和卡片都设成纵向 flex + 撑满：
   * - `li > :deep(*)` 高度 100%：卡片跟着 `li` 的等高撑开
   * - 卡片内部 `display: flex`：让 `qcard__meta` 能用 `margin-top: auto`
   *   顶到卡片底部，于是「题干在上、徽标在下」的骨架对齐，
   *   多余的高度落在题干与徽标之间的空白里，视觉上不突兀。
   */
  .app-shell .page .list > li {
    display: flex;
    flex-direction: column;
  }
  .app-shell .page .list > li > :deep(*),
  .app-shell .page .list > .skeleton {
    margin-bottom: 0;
    height: 100%;
  }
  .app-shell .page .list > li > :deep(.qcard) {
    display: flex;
    flex-direction: column;
  }
  .app-shell .page .list > li > :deep(.qcard) .qcard__meta {
    margin-top: auto;
  }
}
.skeleton {
  height: 76px;
  margin-bottom: 8px;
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
</style>
