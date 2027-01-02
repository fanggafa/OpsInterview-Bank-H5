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
import { groupCategories, groupOf } from '@/utils/categoryGroups'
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

/** 输入框元素，供放大镜点击时聚焦 */
const searchInputEl = ref(null)

onMounted(() => {
  bank.loadIndex().catch(() => {})
  // 滚动位置恢复（配合路由 scrollBehavior 的 savedPosition 不够，列表是动态渲染的）
  restoreScroll()
  /**
   * 点面板外收起。捕获阶段监听，面板内按钮自己 stopPropagation 也不影响判断。
   */
  document.addEventListener('pointerdown', onDocPointerDown, true)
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

/**
 * 点放大镜：展开筛选面板，同时把光标送进输入框。
 *
 * 用户在搜索区落下手指时想要的是「开始搜」，而这一行同时是筛选入口 ——
 * 先展开分类、再把焦点给输入框，两件事一次完成：想打字直接打，
 * 想点分类就点分类，不用先猜这里能不能展开。
 */
function focusSearch() {
  openPanel()
  // 等 v-show 把面板放出来再聚焦，否则个别浏览器会吞掉 focus
  requestAnimationFrame(() => searchInputEl.value?.focus())
}

/**
 * 选具体分类。
 *
 * 点已选中的分类 = 取消分类筛选（与其它筛选项一致）。
 *
 * **不再收起分类区** —— 左右分栏布局下，右栏整块都在首屏内，
 * 不占额外高度，收起反而是多余动作。
 */
function selectCategory(cat) {
  pushState({ category: state.value.category === cat ? '' : cat })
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
/* ==================== 分类：左侧知识域 → 右侧二级分类 ==================== */

/**
 * 当前在左栏选中的**知识域**（9 组之一）。
 *
 * 空字符串 = 还没选组，此时左栏没有高亮项。
 *
 * ## 为什么是独立状态而不是从 `state.category` 反推
 *
 * 用户可能先点开「数据库与存储」看二级分类，但**还没选具体分类** ——
 * 这时 `state.category` 是空的，左栏却应该有高亮，否则看不出自己在哪一组。
 *
 * 反过来，`state.category` 有值时（刷新页面、点收藏跳进来）要能自动定位到组，
 * 见下面的 `watch` —— 否则左栏无高亮，用户不知道当前分类属于哪个域。
 */
const activeGroup = ref('')

/**
 * 当前展开组的二级分类；没选组时为空。
 */
const groupCategoriesList = computed(() => {
  if (!activeGroup.value) return []
  const group = categoryGroups.value.find((g) => g.name === activeGroup.value)
  return group ? group.categories : []
})

/**
 * 把 33 个分类收敛成 9 个知识域（按题量排序、只保留有题的）。
 * 见 `utils/categoryGroups.js` —— 纯展示层，不动任何数据。
 */
const categoryGroups = computed(() =>
  groupCategories(availableCategories.value, (cat) => categoryCounts.value[cat] || 0)
)

/** 当前选中组的对象（没选时 undefined） */
const activeGroupObj = computed(() =>
  categoryGroups.value.find((g) => g.name === activeGroup.value)
)

/**
 * 一组里所有分类的题量之和。
 *
 * 注意「求和」而不是「去重计数」：一个分类只属于一个组，
 * 所以组内求和不会重复计算，结果就是「这组总共多少题」。
 *
 * @param {{categories: string[]}} group
 */
function groupTotal(group) {
  if (!group) return 0
  return group.categories.reduce((sum, c) => sum + (categoryCounts.value[c] || 0), 0)
}

/**
 * 组级过滤：只选了知识域、没选具体分类时，列表按**整组**过滤。
 *
 * ## 为什么需要
 *
 * 左栏点「数据库与存储」后，右栏会列出 6 个分类，但用户可能就想先看这组所有题。
 * 这时候「全部」项对应 `state.category === ''`。
 *
 * ## 实现方式
 *
 * 不动 `applyFilters`（那是纯函数、被多处复用、有独立测试）——
 * 在它之前把「组内的分类集合」传给一个额外条件：
 * 只保留 `category` 落在该集合内的题。
 *
 * 具体做法见 `list` 计算属性里对 `groupFilter` 的应用。
 */
const groupFilter = computed(() => {
  // 选了具体分类时，按分类过滤就够了，不需要组级条件
  if (state.value.category) return null
  if (!activeGroupObj.value) return null
  return new Set(activeGroupObj.value.categories)
})

/**
 * 当前分类所属的组名（没有选中分类时为空）。
 * 用于左栏高亮 + 刷新后自动展开对应组。
 */
const groupOfSelected = computed(() =>
  state.value.category ? groupOf(state.value.category) : ''
)

/**
 * 刷新 / 从收藏跳进来时，把左栏定位到分类所在的组。
 *
 * `immediate: true` 让首屏就直接高亮，不会先空一帧。
 */
watch(
  groupOfSelected,
  (name) => {
    if (name) activeGroup.value = name
  },
  { immediate: true }
)

/**
 * 左栏点组：切换右栏内容。
 *
 * 再点一次同一个组 = 收起右栏（回到「先选左边」），
 * 与「点已选中的筛选项取消筛选」的既有交互保持一致。
 */
function selectGroup(name) {
  const next = activeGroup.value === name ? '' : name
  activeGroup.value = next
  /**
   * 点组时清掉具体分类：否则「组=数据库与存储」+「分类=MySQL」
   * 两个高亮同时亮着，用户会以为能取交集，而实际过滤按分类走。
   * 想缩小到某个分类，就在组下面那一行再点一次。
   */
  if (next && state.value.category) pushState({ category: '' })
}

/**
 * ## 为什么「选完分类自动收起」被去掉了
 *
 * 这条规则来自上一版：那时分类与四组精调**平铺在同一层**，
 * 选分类就意味着「挑完了」，收起能让列表立刻上移。
 *
 * 改成两级之后，它的语义完全变了 —— 选分类是进第二级之后的
 * **第一个动作**，后面紧跟着就是维度/题型/难度/频率。
 * 一选分类就把面板收起来，等于把接着要用的四组挡在门外：
 * 用户必须再点一次箭头展开，而且展开后还停在原地，
 * 白跑一趟往返。
 *
 * 现在只有用户自己点箭头（或点这一行空白）才收起。
 */

/**
 * 清空分类选择（回到「全部分类」）。
 *
 * 组和具体分类一起清 —— 它们是同一个维度上的两级，
 * 只清一级会留下「组还亮着但列表已经是全部题」的不一致。
 */
function clearCategory() {
  activeGroup.value = ''
  if (state.value.category) pushState({ category: '' })
}

/**
 * 分类行最左边的「←」：**等同于重置**，退回第一级并清空全部条件。
 *
 * ## 为什么不是「只退回分类组」
 *
 * 它原本只清组和分类。可是有两条路会让用户带着别的条件站在这一行上：
 *
 * 1. 深链 / 收藏进来就带着 `?type=single&difficulty=简单`，**没有选过组**；
 * 2. 在第二级里点了维度或难度，然后才按「←」。
 *
 * 这两种情况下只清组根本退不回去 —— `showFacets` 仍为真，分类行原地
 * 不动、网格也不回来，按下去像是坏的（实测确认：点到没反应）。
 * 而按这个箭头的真实意图就是「我不筛了，回到最初的样子」。
 *
 * 直接复用 `resetAll` 而不是再写一份清空逻辑：两个入口（这个箭头和
 * 频率行右端的「重置」）代表同一个动作，各写一遍必然日后漂移。
 *
 * 副作用是连搜索关键词一起清掉 —— 与「重置」完全一致，这是刻意的：
 * 两个入口给出同一个结果，用户不用猜哪个更狠。
 */
function backToGroups() {
  resetAll()
}

function resetAll() {
  // activeGroup 是组件本地状态、不在 URL 里，清 query 清不掉它
  activeGroup.value = ''
  keywordInput.value = ''
  if (debounceTimer) clearTimeout(debounceTimer)
  router.replace({ path: '/bank', query: {} })
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  saveScroll()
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

/**
 * 题目列表 = 组级过滤 → `applyFilters` 的多维筛选。
 *
 * ## 为什么要先做组级过滤这一次预筛
 *
 * 左栏只选了「数据库与存储」而没选具体分类时，需要把这 6 个分类的题都留下。
 * `applyFilters` 的 `category` 只接受**单个**分类字符串（纯函数、有独立单测），
 * 不该为一个展示层需求把它改成支持数组 —— 那会影响收藏页等其它调用方。
 *
 * 所以在这里先按组过滤一次，再交给 `applyFilters` 处理搜索词/维度/题型/难度/频率。
 * 两个条件天然正交，顺序不影响结果；预筛后的数组更小，搜索也更快。
 */
const list = computed(() => {
  const source = groupFilter.value
    ? bank.questions.filter((q) => groupFilter.value.has(q.category))
    : bank.questions
  return applyFilters(source, state.value)
})

/**
 * 错误态文案：原始错误 + 退避冷却 / 不可重试的说明。
 * 逻辑在 `@/utils/retryHint` 里统一实现（多个视图共用）。
 */
const retryHint = computed(() => buildRetryHint(bank))

/** 当前页码（来自 URL，非法值会由 pageMeta 收敛） */
const currentPage = computed(() => {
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
 * 决定两件事：计数文案显示「共 N 题」还是「N 题」、
 * 「重置」按钮是否出现。**新增任何筛选维度都必须加进这里**，
 * 否则会出现「筛了但计数不变、也没有重置按钮」的错觉（题型筛选就漏过一次）。
 */
const hasFilter = computed(
  () =>
    Boolean(state.value.category) ||
    // 只选了知识域（组）也算筛选：列表已按整组过滤，
    // 若不计入，头部会显示 3800 题而列表只有 704 题
    Boolean(activeGroup.value) ||
    Boolean(state.value.type) ||
    Boolean(state.value.dimension) ||
    Boolean(state.value.frequency) ||
    Boolean(state.value.difficulty) ||
    Boolean(state.value.keyword)
)

/**
 * 展开体是否已经进入第二级（分类 + 四组精调）。
 *
 * 正常路径是「点了某个域」。但还有两条路会带着四组筛选进来而没选组：
 *
 * ① 从收藏、薄弱项或分享链接直接进 `?difficulty=简单&type=single`；
 * ② 在第二级里点「←」退回网格 —— 此时四组筛选可能仍然生效。
 *
 * 这两种情况下如果还按「只看 activeGroup」判定，四组控件就会被整个藏起来：
 * 用户身上挂着「难度=简单」，面板里却找不到任何能改或取消难度的地方。
 * 所以只要有任意一组精调生效，也算进入第二级。
 */
const showFacets = computed(
  () =>
    Boolean(activeGroupObj.value) ||
    Boolean(state.value.dimension) ||
    Boolean(state.value.type) ||
    Boolean(state.value.difficulty) ||
    Boolean(state.value.frequency)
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

/* ==================== 维度筛选：照搬分类的实现 ==================== */

onMounted(() => {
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
  window.removeEventListener('resize', onViewportResize)
  window.removeEventListener('orientationchange', onViewportResize)
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
})

/* ==================== 过滤面板 ==================== */

/**
 * 过滤面板是否展开（分类 9 格 + 维度 / 题型 / 难度 / 频率共用这一个开关）。
 *
 * 默认收起：收起时只有 38px 一行（搜索 + 已选条件 + 题数），题目列表紧跟着
 * 出现。题库页的第一诉求是看题，不是调筛选 —— 需要缩小范围时再展开。
 *
 * 不持久化是刻意的：上次展开着离开多半是在挑条件，挑完下次进来还撑着
 * 一大块，又要把题挤下去。每次进入都是紧凑态，最坏只多一次点击。
 */
const panelOpen = ref(false)

/** 面板根节点，用来判断「点的是不是面板外面」 */
const fbarEl = ref(null)

/** 整行、箭头按钮共用的开合动作 */
function togglePanel() {
  panelOpen.value = !panelOpen.value
  /**
   * 收起时把焦点还给页面，否则光标留在已经不可见的输入框里，
   * 移动端键盘会一直停在屏幕上。
   */
  if (!panelOpen.value) searchInputEl.value?.blur()
}

/**
 * 只展开、不切换 —— 键盘 Tab 进输入框（`@focus`）时用。
 *
 * 焦点事件不是用户「点了一下」，它可能在面板已经展开时被各种路径触发
 * （程序化聚焦、读屏器聚焦、浏览器恢复焦点）。那时再 toggle 一次
 * 就会莫名其妙把面板关掉，所以 focus 只保证「开着」。
 */
function openPanel() {
  panelOpen.value = true
}

/**
 * 点搜索框。**它不是固定的开或关，而是看当前处在哪种状态** ——
 * 这一行的含义随「有没有筛选」而变。
 *
 * ## 没筛选时：它是入口
 *
 * 用户落在搜索区就是想「开始挑条件 / 开始搜」。点一下 → 展开分类组、
 * 光标进输入框，可以直接打字，也可以点分类和四组精调。这时**不能**
 * 收起：面板刚打开就没了，等于点了没反应。
 *
 * ## 有筛选时：它是出口
 *
 * 条件已经挑好，用户接下来要看的是**筛选出来的题目**，而展开的面板
 * 正占着 273px 把题目挤出屏幕。这时手指最自然的落点就是搜索框或它
 * 旁边的空白 —— 点一下收起，题目立刻回到视野。同样**不能**再展开，
 * 那样点一下就多开一层，越点越挤。
 *
 * ## 所以不是 toggle
 *
 * toggle 只看「开没开」，不看「筛没筛」，会在没筛选时把刚打开的面板
 * 关掉。这里按 hasFilter 分流，两种状态各自只有一个动作，
 * 点下去的结果永远可预期。
 *
 * 收起时不聚焦：整块都收起来了，光标留在已经缩成 26px 的窄条里
 * 没有意义，还会让移动端弹出键盘挡住题目。
 */
function onSearchClick(e) {
  /**
   * 判据是**按下那一刻**面板开着没有，不是现在。
   *
   * ## 为什么不能用 panelOpen.value
   *
   * 输入框上还挂着 `@focus="openPanel"`，而 focus 在 click **之前**
   * 触发。于是点一下收起态的输入框时，实际顺序是：
   *
   * 1. focus → openPanel → 面板展开
   * 2. click → 看到「开着 + 有筛选」→ 立刻收起
   *
   * 两步互相抵消，表现为「点了完全没反应」，输入框成了死区、连关键词
   * 都输不进去（实测踩到过）。所以必须在 pointerdown 时就把当时的
   * 状态记下来，让 click 去判断用户「按下时看到的是什么」。
   *
   * ## 键盘触发
   *
   * 键盘激活的 click 没有 pointerdown 配对（`e.detail === 0`），
   * 沿用上次按下的快照会是过期值。那种情况一律按「打开」处理 ——
   * 键盘用户按回车时想的就是开始输入。
   */
  const wasOpen = e && e.detail > 0 ? panelOpenBeforePress : panelOpen.value
  if (wasOpen && hasFilter.value) {
    panelOpen.value = false
    searchInputEl.value?.blur()
    return
  }
  // 其余情况都是「打开并把光标放进输入框」
  openPanel()
  requestAnimationFrame(() => searchInputEl.value?.focus())
}

/**
 * 记录按下搜索框那一刻面板是开还是关（见 onSearchClick 的说明）。
 */
let panelOpenBeforePress = false

function onSearchPointerDown() {
  panelOpenBeforePress = panelOpen.value
}

/**
 * 点「空白处」收起 —— 面板外的页面留白，**以及面板内部的留白**。
 *
 * 面板展开时占掉 273px，正是要留给题目的高度。用户看完筛选结果、
 * 目光移到题目上随手一点，就是「我看完了」的意思 —— 这时不该还要
 * 回头去够右上角那个箭头。
 *
 * ## 面板内部的留白也算空白
 *
 * 一开始这里写的是「点落在面板内就跳过」，结果每行 chip 右侧那一大片
 * 空处点了毫无反应（chip 撑不满整行，右边留白很宽）。用户看到的就
 * 是一块「像空白、但点不动」的区域。所以判据从「在不在面板里」
 * 改成「点的是不是控件」：
 *
 * - 点到 chip / 输入框 / 按钮 → 那是**控件**，交给它自己处理；
 * - 点到行的留白、标签、行与行之间的空隙 → 与页面空白一视同仁，收起。
 *
 * ## 两个必须排除的例外
 *
 * 1. `.fbar__head`：整行自己就有 @click="togglePanel"，再抢先收起会
 *    变成「按下收起、松开又展开」，净效果是点不动。
 * 2. 任何 button/input：`pointerdown` 收起会让面板在 `click` 之前
 *    就瘪下去，chip 的点击可能落空。
 *
 * ## 为什么用 document 监听而不是给整页加遮罩
 *
 * 遮罩会挡住题目列表的点击（那正是用户想点的东西），还会让页面
 * 多一层 z-index 战场。捕获阶段监听、判断点击目标，副作用最小。
 */
function onDocPointerDown(e) {
  if (!panelOpen.value) return

  const t = e.target
  if (!(t instanceof Element)) return

  const root = fbarEl.value
  if (root && root.contains(t)) {
    // 头部有它自己的开合语义，别和它抢
    if (t.closest('.fbar__head')) return
    // 真正的控件：chip、输入框、箭头、重置、清空都是 button/input
    if (t.closest('button, input, a, select, textarea, label, [role="button"]')) return
    // 落到这里 = 面板内部的留白（chip 右侧那一大片），按空白处理
  }

  /**
   * 和搜索框同理：只有「开着 + 筛选好了」才收起。
   *
   * 没筛选时，展开态是用来挑条件的，此时点一下别处（比如想看看
   * 某道题长什么样）不该把辛苦打开的面板收掉 —— 那不是「我看完了」，
   * 只是顺手点了下别处。
   */
  if (!hasFilter.value) return
  panelOpen.value = false
  searchInputEl.value?.blur()
}

/**
 * 已选条件，按**面板里的顺序**排（分类 / 组 → 维度 → 题型 → 难度 → 频率）。
 *
 * ## 为什么是对象而不是字符串
 *
 * 搜索行里的每个胶囊点一下要撤掉**它自己那一项**，光有文字还原不出
 * 「该清哪个 query 字段」。`key` 就是那个字段名，`clearChip` 按它分派。
 *
 * ## 为什么关键词不在里面
 *
 * 它就明明白白在输入框里，再列一遍是重复。
 */
const activeChips = computed(() => {
  const chips = []
  if (state.value.category) {
    // 分类名保持最长可见：它是这一串里唯一能唯一定位范围的一段
    chips.push({ key: 'category', label: state.value.category })
  } else if (activeGroup.value) {
    // 探索态（只点了知识域、还没选具体分类）：组名就是当前范围，
    // 不显示的话摘要会写着「全部分类」，而列表其实已按整组过滤
    chips.push({ key: 'group', label: activeGroup.value })
  }
  if (state.value.dimension) chips.push({ key: 'dimension', label: state.value.dimension })
  if (state.value.type) {
    const t = TYPES.find((x) => x.value === state.value.type)
    if (t) chips.push({ key: 'type', label: t.label })
  }
  if (state.value.difficulty) chips.push({ key: 'difficulty', label: state.value.difficulty })
  if (state.value.frequency) chips.push({ key: 'frequency', label: state.value.frequency })
  return chips
})

/**
 * 撤掉某一个条件（点搜索行里的胶囊）。
 *
 * 分类与组是**同一维度的两级**，要一起清 —— 只清一级会留下
 * 「组还亮着但列表已经是全部题」的不一致。
 */
function clearChip(chip) {
  if (chip.key === 'category' || chip.key === 'group') {
    clearCategory()
    return
  }
  pushState({ [chip.key]: '' })
}

/**
 * 已选条件的路径文字：`分类.维度.题型.难度.频率`，例如
 * `网络基础.原理.单选.简单.低频`。
 *
 * ## 为什么是一条路径，而不是一排胶囊
 *
 * 早先是「最多 2 个胶囊 + 其余折成 +N」。问题不在宽度，在**信息藏起来了**：
 * 用户选了 4 项，收起态只看得见 2 项，剩下一项藏在 `+1` 里，
 * 得点开面板才知道自己筛了什么。而收起态正是他绝大多数时候看的状态。
 *
 * 条件之间没有层级差别，拼成一条用 `.` 分隔的路径反而更像「当前范围」，
 * 也比一排各自带边框的胶囊轻 —— 不会和下面真正的筛选 chip 抢注意力。
 *
 * ## 为什么不含知识域（组名）
 *
 * 实测最坏组合 `安全与访问控制.iptables/firewalld.原理.单选.困难.高频`
 * 需要 269px，而条件区在 390/375/360 下分别只有 238/223/208px ——
 * 33 个分类里有 7 个在 390 也放不下，360 下 22 个放不下。
 * 去掉组名后最坏 189px，**三档全部 33 个都放得下**，不用省略号、不用折行。
 * 分类名本身已能唯一定位范围，组名省掉不丢信息。
 *
 * 只选了知识域、还没选具体分类时仍然显示组名（见 activeChips），
 * 那时它是唯一能表达范围的一段。
 */
const pathText = computed(() => activeChips.value.map((c) => c.label).join('.'))

/** 给 aria-label / title 用：读屏念出来要有停顿，不能连成一串 */
const summaryText = computed(() => activeChips.value.map((c) => c.label).join(' · '))

/**
 * 题数：整页只出现**一处**（就在搜索行右端）。
 *
 * 早先搜索框写「筛选出 3 题」、下面筛选摘要行又写「3 题」，
 * 同一行信息说了两遍，还把筛选行撑出第二行的高度。
 */
const resultText = computed(() => {
  if (!hasFilter.value) return `共 ${bank.total} 题`
  return `${list.value.length} 题`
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

    <!--
      过滤面板：**搜索行 + 展开体**（分类 9 格 + 四组 chip），同一张卡片。

      ## 第八版：搜索框与筛选标题行合成一行（2026-12）

      上一版是「搜索框 38px」+「筛选摘要行 38px」两张卡上下紧贴：两行回答的
      是同一件事（我在看什么范围、还剩多少题），题数还各写了一次，白占首屏
      46px。现在只留一行：放大镜 + 输入框 + 已选条件胶囊 + 题数 + 展开箭头。
      整行点一下开合；输入框、胶囊、清空按钮各自 `stop`，不会误触。

      ## 已选条件为什么摆进这一行

      收起面板后，这里是唯一能看见「筛了什么」的地方，胶囊点一下撤掉那一项。
      最多摆 2 个、其余折成「+N」—— 一行还要留输入区，375px 下摆满 5 个胶囊
      会把输入框压到连「DNS」都打不进去。完整条件放进箭头按钮的 aria-label。
    -->
    <div ref="fbarEl" class="fbar" :class="{ 'fbar--open': panelOpen }">
      <div
        class="fbar__head"
        :class="{ 'fbar__head--open': panelOpen, 'fbar__head--on': hasFilter }"
        @click="togglePanel"
      >
        <!--
          放大镜也实现「点一下展开 + 聚焦输入框」。
          它是这一行的视觉入口，用户很自然会点它；只让 16px 的图标
          什么都不发生，等于在搜索区中间挖了个洞。
        -->
        <svg
          class="search__icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
          @pointerdown="onSearchPointerDown"
          @click.stop="onSearchClick"
        >
          <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        <!--
          已选条件：一条路径 `分类.维度.题型.难度.频率`，每段仍可单独撤销。

          ## 为什么在最左边、且顶掉 placeholder

          这一行同时是搜索框和筛选摘要。有筛选时，用户要读的是「我在看什么范围」，
          而不是「这里可以搜索」—— 后者是一句随时能猜到、且永久占位的说明。
          所以路径直接占住放大镜右侧的主要位置，placeholder 不再显示。

          没筛选（或输入框已有文字）时反过来：路径让位，输入框与 placeholder 正常出现。
          输入框里的关键词本身就是条件的一部分，那时不必再挤一条路径进去。

          ## 为什么不是「胶囊 + 其余折成 +N」

          收起态只看得见前 2 项，剩下几项被藏进 +N 里 —— 而收起态
          正是用户绝大多数时候看的状态。路径把全部条件在一行内摊开，
          且不带边框，不会和展开体里真正的筛选 chip 抢视觉层级。
        -->
        <span v-if="activeChips.length && !keywordInput" class="search__path">
          <template v-for="(chip, i) in activeChips" :key="chip.key">
            <span v-if="i" class="search__path-sep" aria-hidden="true">.</span>
            <button
              class="search__path-seg"
              :title="`取消筛选：${chip.label}`"
              @click.stop="clearChip(chip)"
            >
              {{ chip.label }}
            </button>
          </template>
        </span>

        <!--
          placeholder 说「题干 / 答案」而不只是「题干」：
          `matchKeyword` 实际匹配 题干 + 答案 + 选项 + 解析 + 标签 五处，
          只写「题干」会让用户以为搜答案里的词搜不到。
          多词用空格分隔的行为不写进 placeholder（窄屏会被截断），交给空态提示。
        -->
        <input
          ref="searchInputEl"
          :class="['search__input', { 'search__input--yield': activeChips.length && !keywordInput }]"
          type="search"
          inputmode="search"
          enterkeyhint="search"
          placeholder="搜索题干 / 答案"
          aria-label="搜索题目，可用空格分隔多个关键词"
          :value="keywordInput"
          @input="onKeywordInput"
          @pointerdown="onSearchPointerDown"
          @click.stop="onSearchClick"
          @focus="openPanel"
        />

        <button v-if="keywordInput" class="search__clear" aria-label="清空搜索" @click.stop="clearKeyword">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>

        <!-- 题数：整页只出现这一处 -->
        <span class="search__count">{{ resultText }}</span>

        <button
          class="search__toggle"
          :aria-expanded="panelOpen"
          aria-controls="fbar-body"
          :aria-label="summaryText ? `筛选：${summaryText}` : '筛选'"
          @click.stop="togglePanel"
        >
          <svg class="fbar__chev" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 9l6 6 6-6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>

      <div v-show="panelOpen" id="fbar-body" class="fbar__body">
        <!--
          ## 展开体是**两级**的：先挑知识域，再精调

          第一级：9 个知识域铺成 3×3 网格 —— 没选组时面板里**只有这一块**。
          第二级：点了某个域之后，网格**就地换成**该组的分类行，四组精调
          （维度/题型/难度/频率）这时才出现。

          ### 为什么两级互斥、而非三块叠着

          早先三块同时铺开：网格 116px + 分类行 68px + 四组 240px ≈ 440px，
          在 375×667 上展开就把题目全挤出屏幕，展开面板看到的全是筛选器本身。
          更要紧的是层级：9 个域本来就比「维度/题型」高一层（它是浏览入口，
          后者是精调），三块平铺成一样的分量，用户看不出该先动哪个。
          互斥之后第一级只占 116px，四组的出现时机也让层级自己说明了。

          ### 网格为什么不挂标签

          标签列占掉 42px + 8px 间距，每格只剩 93px，
          「可观测与稳定性」+ 题量单行放不下，只能再截断。
          去掉后网格吃满 342px，每格约 110px，名称在左、题量在右，一行放完。

          ### 换回别的组

          分类行最左边是「←」，点一下**重置**：退回网格，四组筛选与分类
          一并清空（与频率行右端的「重置」同一个动作）。

          没有它，进了第二级就再也没法换组 —— 只能先收起面板再重开。
        -->
        <!--
          网格还是分类行，只看**有没有选中组**，不看 showFacets。
          曾经这里写的是 `v-if="!showFacets"`：深链带 ?type=single
          进来时 showFacets 为真、activeGroup 为空，于是渲染出一条没有
          组的「分类行」，里面只有「←」和一颗「全部 0」——
          0 既不是当前题量、也没有任何分类可点，纯噪声。
        -->
        <nav v-if="!activeGroup" class="fbar__group" aria-label="分类筛选">
          <div class="fbar__grid">
            <button
              v-for="group in categoryGroups"
              :key="group.name"
              class="fbar__cell"
              :class="{ 'fbar__cell--on': activeGroup === group.name }"
              :title="`${group.name}：${group.hint}`"
              :aria-pressed="activeGroup === group.name"
              @click="selectGroup(group.name)"
            >
              <span class="fbar__cell-name">{{ group.name }}</span>
              <span class="fbar__cell-count">{{ groupTotal(group) }}</span>
            </button>
          </div>
        </nav>

        <!--
          第二级：该组的分类。**首行只有「全部分类 + ←」，选项从第二行起。**

          2026-12-18 改（用户要求），三点：
            1. 不加左侧标签 —— 首行第一格就是「全部分类」，它自己说明了这层在选什么；
            2. 「全部分类」和「←」都做成和分类选项**等宽**的一整格；
            3. 「←」贴右边缘，与下面每一行选项的右边缘同线。

          因为首行要独占，这里分成两块：`.fbar__subhead`（首行）和
          `.fbar__wrap`（选项网格）。两块**共用同一套网格轨道**（--sub-cols），
          所以首行的两颗和下面每一颗选项严格等宽、右边缘同线。
        -->
        <nav v-else class="fbar__group fbar__group--sub" aria-label="分类筛选">
          <div class="fbar__subhead">
            <button
              class="chip chip--sm"
              :class="{ 'chip--active': !state.category }"
              :title="`全部分类（${groupTotal(activeGroupObj)} 题）`"
              @click="selectCategory('')"
            >
              <span class="chip__label">全部分类</span>
              <span class="chip__count">{{ groupTotal(activeGroupObj) }}</span>
            </button>
            <!--
              「←」在首行最右一格（2026-12-18 改，用户要求）。

              上一版它在分类区的最后一行末尾、只有 31px 宽 —— 用户嫌
              「箭头按钮太小了」。现在它和「全部分类」一样占满一个
              分类格的宽度，右边缘与下面所有 chip 的右边缘同线。

              它和分类选项隔开一整行，不会被误读成这一行的第一个筛选项
              （这正是最早把它挪到行尾的原因，换到首行右端后同样成立）。

              Tab 顺序 = 视觉顺序：全部分类 → ← → 各分类。
            -->
            <button
              class="chip chip--sm chip--back"
              title="重置筛选，返回全部知识域"
              aria-label="重置筛选，返回全部知识域"
              @click="backToGroups"
            >
              <span class="chip__back-arrow" aria-hidden="true">←</span>
              <span class="fbar__sr">重置筛选，返回全部知识域</span>
            </button>
          </div>
          <div class="fbar__wrap">
            <button
              v-for="cat in groupCategoriesList"
              :key="cat"
              class="chip chip--sm"
              :class="{ 'chip--active': state.category === cat }"
              :title="cat"
              @click="selectCategory(cat)"
            >
              <span class="chip__label">{{ cat }}</span>
              <span class="chip__count">{{ categoryCounts[cat] }}</span>
            </button>
          </div>
        </nav>

        <!--
          四组精调：**只有进了第二级才出现**（见上面两级的说明）。

          没选组时把它们藏起来不是为了省高度，而是为了不抢第一级的位置：
          9 个域里挑一个是「我要看哪个领域」，维度/难度是在那之后才有的问题。
        -->
        <nav v-if="showFacets" class="fbar__group" aria-label="维度筛选">
          <span class="fbar__label">维度</span>
          <div class="fbar__wrap">
            <button
              class="chip chip--sm"
              :class="{ 'chip--active': !state.dimension }"
              @click="selectDimension('')"
            >
              全部
            </button>
            <button
              v-for="dim in DIMENSIONS"
              :key="dim.value"
              class="chip chip--sm"
              :class="{ 'chip--active': state.dimension === dim.value }"
              :title="dim.value"
              @click="selectDimension(dim.value)"
            >
              {{ dim.value }}
            </button>
          </div>
        </nav>

        <nav v-if="showFacets" class="fbar__group" aria-label="题型筛选">
          <span class="fbar__label">题型</span>
          <div class="fbar__wrap">
            <button
              class="chip chip--sm"
              :class="{ 'chip--active': !state.type }"
              @click="selectType('')"
            >
              全部
            </button>
            <button
              v-for="t in TYPES"
              :key="t.value"
              class="chip chip--sm"
              :class="{ 'chip--active': state.type === t.value }"
              @click="selectType(t.value)"
            >
              {{ t.label }}
            </button>
          </div>
        </nav>

        <nav v-if="showFacets" class="fbar__group" aria-label="难度筛选">
          <span class="fbar__label">难度</span>
          <div class="fbar__wrap">
            <button
              class="chip chip--sm"
              :class="{ 'chip--active': !state.difficulty }"
              @click="selectDifficulty('')"
            >
              全部
            </button>
            <button
              v-for="diff in DIFFICULTIES"
              :key="diff"
              class="chip chip--sm"
              :class="{ 'chip--active': state.difficulty === diff }"
              @click="selectDifficulty(diff)"
            >
              {{ diff }}
            </button>
          </div>
        </nav>

        <nav v-if="showFacets" class="fbar__group" aria-label="频率筛选">
          <span class="fbar__label">频率</span>
          <div class="fbar__wrap">
            <button
              class="chip chip--sm"
              :class="{ 'chip--active': !state.frequency }"
              @click="selectFrequency('')"
            >
              全部
            </button>
            <button
              v-for="freq in FREQUENCIES"
              :key="freq"
              class="chip chip--sm"
              :class="{ 'chip--active': state.frequency === freq }"
              @click="selectFrequency(freq)"
            >
              {{ freq }}
            </button>
            <button v-if="hasFilter" class="chip chip--sm chip--reset" @click="resetAll">
              重置
            </button>
          </div>
        </nav>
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
          scope="bank"
          :group="groupFilter ? activeGroup : ''"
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
/**
 * 搜索行内部件：放大镜 / 输入框 / 已选条件 / 题数 / 开合按钮。
 *
 * 这一行原本是**两张卡**（.search 搜索框 + .fbar__head 筛选摘要行）上下紧贴。
 * 合并后外框只剩 .fbar__head 一个，下面的规则都只是行内的零件，
 * 不再自带背景、边框、圆角 —— 那些归 .fbar__head 管。
 */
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
 * 已选条件路径：`分类.维度.题型.难度.频率`，收起态唯一能看见「筛了什么」的地方。
 *
 * ## 为什么不是一排胶囊
 *
 * 早先是「最多 2 个胶囊 + 其余折成 +N」。信息被藏起来了 ——
 * 选了 4 项只看得见 2 项，剩下一项要点开面板才知道。
 *
 * ## 宽度
 *
 * 11px 下最坏组合（不含组名）`iptables/firewalld.原理.单选.困难.高频`
 * 实测 189px，而条件区在 390/375/360 下分别是 238/223/208px ——
 * 33 个分类全部 33 种都对得上，三档都不需要省略号或折行。
 * 组名不进路径的原因见 `pathText` 的注释。
 *
 * ## 为什么不用边框胶囊
 *
 * 展开体里已经有真正的筛选 chip（带边框、32px 高）。这一段如果也做成胶囊，
 * 两种「可点的圆角块」会混在一起；现在它是**文字 + 主色**，
 * 读起来是「当前范围」，点一下撤销只是附带的便利。
 */
/*
 * 有筛选且输入框为空时：路径占住这一行，输入框缩成一条可点的窄条。
 *
 * ## 为什么不干脆 display:none
 *
 * 输入框是这一行唯一的搜索入口。整个藏掉之后，用户想在这个筛选范围里
 * 再搜一个词就无从下手 —— 一个「看起来只是摘要」的行会失去搜索能力。
 * 留 26px 可点区域，点进去就展开，功能与视觉都不丢。
 *
 * ## 为什么藏掉 placeholder 的文字
 *
 * 这一行只能容下「路径」或「搜索题干 / 答案」其中一个，两者都出现必然
 * 有一个被截成半句。有筛选时用户要读的是范围，不是「这里可以搜索」；
 * 后者是一句随时能猜到的说明，让位。文字透明但元素仍在，所以点得到。
 */
.search__input--yield {
  flex: 0 1 26px;
  min-width: 26px;
}
.search__input--yield::placeholder {
  color: transparent;
}
/* 点进来就展开：此时 placeholder 已经看不见，让位没有意义了 */
.search__input--yield:focus {
  flex: 1 1 auto;
  min-width: 0;
}
.search__input--yield:focus::placeholder {
  color: var(--c-text-3);
}
.search__path {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  min-width: 0;
  font-size: 11px;
  line-height: 1;
  color: var(--c-primary);
  /* 只要一条，不用 gap —— 分隔符自己带间距，字面更紧、更像一句路径 */
  white-space: nowrap;
}
.search__path-seg {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--c-primary);
  font-family: inherit;
  font-size: 11px;
  line-height: 1;
  /*
   * <button> 的 UA 默认 padding 是 `1px 6px`（实测），
   * 5 段就是 60px 的额外宽度 —— 足够把这一行撑溢出。
   * 这里把它归零，让每段就只是「一段文字」。
   */
  padding: 0;
  background: none;
  border: none;
  /* 撤销提示：文字本身不加装饰，按下时给一点点反馈（不是背景块） */
  transition: opacity 0.15s ease;
}
.search__path-seg:active {
  opacity: 0.55;
}
.search__path-sep {
  flex-shrink: 0;
  /* 圆点两侧各 1px：足够断开又能读成一句路径，再宽就散了 */
  padding: 0 1px;
  color: var(--c-text-3);
  opacity: 0.7;
}

/**
 * 题数：整页只出现这一处，就在搜索行右端。
 *
 * 早先搜索框写「筛选出 3 题」、下面筛选摘要行又写「3 题」，同一件事说两遍。
 * 合并成一行后只留这里，**并且不再画左侧分割线** ——
 * 这一行已经有胶囊、清空按钮两处竖元素，再加一条线会碎成四段。
 */
.search__count {
  flex-shrink: 0;
  margin-left: 2px;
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
  background: var(--glass-bg-strong);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
}

/* ==================== 过滤总面板（分类 + 四项筛选） ==================== */

/**
 * 收回成**一张卡片**，与首页 / 我的页同一套视觉语言。
 *
 * ## 为什么不是两块
 *
 * 上一版是「分类折叠块」+「筛选折叠块」：两个标题行、两条边、两套圆角，
 * 收起态白占 74px。而它们本来就是同一件事 —— 都是「把题缩小到我要的范围」，
 * 分成两张卡片只是历史遗留（分类先做、维度后加、各自带了一套折叠）。
 *
 * ## 为什么不沿用灰色方格
 *
 * 全站唯一一处灰底方块网格，与首页的白色玻璃卡、胶囊按钮不是一个产品。
 * 9 个知识域本来就是「取值」，用 chip 表达最自然，也省掉一层网格容器。
 */
/**
 * 卡片容器：只有一行 + 一个可展开的体。
 *
 * 上一版这里是「.search 搜索卡」+「.fbar 筛选卡」两个盒子，各自带边框圆角，
 * 上下紧贴时那道接缝正好落在视觉中线上，像是排版错误。现在搜索与筛选摘要
 * 合成同一个盒子，上下本来就该是一体的。
 */
/**
 * 上下间距必须对称。
 *
 * 原本只有 `margin-top: 4px`，下面的列表贴到 0 —— 顶上 4px、底下 0px，
 * 在深色主题下尤其明显：搜索行的下边框和第一张卡片的上边框几乎粘在一起，
 * 看着像卡片漏画了一条缝。
 *
 * 4px 是页头与这张卡之间既有的间距，保持它，把下方补齐成同一个数。
 */
.fbar {
  margin-top: 4px;
  margin-bottom: 4px;
  /**
   * 筛选面板专用的两级文字色。
   *
   * 不直接改全局 --c-text-2 / --c-text-3：那两个被 22 个文件、73 处引用，
   * 一动全 App 的视觉层级都要重新校准，风险远大于收益。
   * 但在这个面板里，--c-text-3 是**唯一**用来区分「题量 / 分组标题」的色，
   * 而它在亮色主题下对白卡片只有 2.63:1（AA 要 4.5:1）——
   * 用户说的「字体颜色太淡」正是这里。
   *
   * 所以只给这一块覆盖一个更实的灰阶（对比度对卡片实测）：
   *   --fbar-weak  亮 #525c6b 6.77:1 / 暗 #b4bcc9 8.81:1  —— 题量、分组标题
   *   --fbar-mid   亮 #3f4753 9.39:1 / 暗 #c8cfda 10.75:1 —— 未选中的 chip
   * 层级关系保留（都比组名的 --c-text 浅一档），但全部过 AA 的 4.5:1。
   */
  --fbar-weak: #525c6b;
  --fbar-mid: #3f4753;
  /**
   * 知识域格子的纯视觉装饰变量（2027-01 美化）：
   * 尺寸、间距、字号一律不动，只加背景渐变 / 内高光 / 投影 / 数量胶囊底色。
   */
  --fbar-cell-tint: rgba(10, 132, 255, 0.06);
  --fbar-cell-shine: rgba(255, 255, 255, 0.95);
  --fbar-cell-pill: #eef2f9;
  --fbar-cell-shadow: 0 1px 2px rgba(16, 19, 26, 0.06), 0 4px 10px rgba(10, 132, 255, 0.06);
  --fbar-cell-glow: rgba(10, 132, 255, 0.32);
}

/* 主题靠 <html data-theme> 切换（见 styles.css 顶部），不用 media query */
:root[data-theme='dark'] .fbar {
  --fbar-weak: #b4bcc9;
  --fbar-mid: #c8cfda;
  --fbar-cell-tint: rgba(90, 200, 250, 0.08);
  --fbar-cell-shine: rgba(255, 255, 255, 0.07);
  --fbar-cell-pill: rgba(255, 255, 255, 0.08);
  --fbar-cell-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --fbar-cell-glow: rgba(90, 200, 250, 0.3);
}

/**
 * 搜索行：**收起态下整个筛选器的全部可见部分**。
 *
 * 一行装下：放大镜 + 输入框 + 已选条件胶囊 + 题数 + 开合箭头。
 * 38px —— 输入框要能正常点击输入，32px 在 iOS 上会被 Safari 自动放大页面。
 *
 * 开合挂在这一行上（点任意空白处都能展开），但输入框、胶囊、清空按钮、
 * 箭头都各自 `stop` —— 手势冲突在这一层就切干净，不用靠延时判断。
 */
.fbar__head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 38px;
  padding: 0 10px;
  /* 液态玻璃：半透明底 + 背景模糊 + 上沿高光 + 柔和投影，强度跟随 --glass-* 等级 */
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-align: left;
  font-size: 13px;
  color: var(--c-text-2);
  transition: border-color 0.15s ease;
}
.fbar__head:active {
  border-color: var(--c-primary-weak);
}
/**
 * 有生效筛选：只给外框上主色，**不给文字上色**。
 *
 * 这一行里有输入框和胶囊，它们有自己的颜色语义；如果整行改成主色，
 * 输入框里的字和 placeholder 也会跟着变蓝，看着像链接。
 */
.fbar__head--on {
  border-color: var(--c-primary);
}
/* 展开态：下边框去掉，和展开体连成一片（放在 --on 之后，才能盖掉它的下边） */
.fbar__head--open {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  border-bottom-color: transparent;
}

/**
 * 开合箭头：热区 30px（视觉 16px），够手指点中但不占宽度。
 *
 * 负右边距把热区吃进卡片的 10px 内边距里，
 * 让箭头图标与「题数」的右边缘在视觉上对齐。
 */
.search__toggle {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-right: -6px;
  border-radius: 50%;
  color: var(--c-text-3);
  transition: background 0.15s ease;
}
.search__toggle:active {
  background: var(--glass-bg-strong);
}

/* 箭头：展开时翻转 180° */
.fbar__chev {
  flex-shrink: 0;
  display: block;
  width: 16px;
  height: 16px;
  opacity: 0.5;
  transition: transform 0.2s ease;
}
.fbar__head--open .fbar__chev {
  transform: rotate(180deg);
}
@media (prefers-reduced-motion: reduce) {
  .fbar__chev {
    transition: none;
  }
}

/**
 * 展开体：5 组 chip 从上到下排列。
 *
 * 不再有内部滚动条 —— 之前的「展开限高 + 自绘滚动条 + 浮动箭头」
 * 是为了在 297px 的分栏里塞更多内容，合并后纵向空间够用，
 * 那套机制（含点击空白收起）全部删除。
 */
.fbar__body {
  padding: 10px 12px 12px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-top: none;
  border-bottom-left-radius: 10px;
  border-bottom-right-radius: 10px;
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .fbar__head,
  .fbar__body {
    background: var(--c-card);
  }
}

/**
 * 一组筛选：左侧固定宽度的标签 + 右侧 chip 流。
 *
 * 标签统一 42px 宽并左对齐，5 组的 chip 起始位置因此**严格对齐** ——
 * 之前每组标签宽度随字数变，「维度」「题型」「难度」「频率」四行
 * 的 chip 左边界各差几个像素，看起来像没对齐。
 */
.fbar__group {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.fbar__group + .fbar__group {
  margin-top: 8px;
}

.fbar__label {
  flex: 0 0 42px;
  padding-top: 6px;
  font-size: 11.5px;
  line-height: 1.2;
  /**
   * --fbar-weak：这五行是「维度 / 题型 / 难度 / 频率」的分组标题，
   * 是读面板时的骨架，不是装饰 —— 配 --c-text-3 在亮色下只有 2.63:1。
   */
  color: var(--fbar-weak);
  text-align: left;
  white-space: nowrap;
}
/* 分组标题前的小圆点：纯装饰（绝对不占列宽），给四组精调一点节奏感 */
.fbar__label::before {
  content: '';
  display: inline-block;
  width: 4px;
  height: 4px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--c-primary);
  vertical-align: 2px;
  opacity: 0.7;
}

/**
 * 分类那一行：上边框把「组 → 组内分类」的下钻关系表达出来。
 *
 * ## 标签为什么不单独上色
 *
 * 早先这里把「具体分类」标成主色 + 600 字重，理由是「提醒这是下钻」。
 * 但四行同级标签（维度/题型/难度/频率）都是灰的，只有这一行是蓝的加粗，
 * 在一列里显得像没对齐的标题 —— 而虚线已经说明了上下关系。
 * 现在五个标签完全同一套字重与颜色，靠缩进和虚线区分层级。
 */
.fbar__group--sub {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--c-border);
  /*
   * 不再是 flex 一行 —— 首行（.fbar__subhead）和选项网格（.fbar__wrap）
   * 是上下两块，但**共用下面这一套轨道定义**。
   */
  display: block;
  /*
   * 分类区唯一的轨道定义，首行和选项区都引用它 —— 于是「全部分类」、
   * 「←」和每一颗分类选项宽度恒等，右边缘也自动同线，不用任何手算。
   * 列数仍由 136px 决定（不是写死的两列/三列）。
   */
  --sub-cols: repeat(auto-fill, minmax(min(136px, calc(50% - 3px)), 1fr));
}

/**
 * 分类区（2026-12-18 第四次返工）：**首行固定，选项从第二行起**。
 *
 *      ┌─ 首行（.fbar__subhead）──────────────────────┐
 *      │ (全部分类)                              ( ← ) │
 *      └──────────────────────────────────────────────┘
 *      ┌─ 选项区（.fbar__wrap，网格）──────────────────┐
 *      │ (MySQL 150)(Redis 125)(消息队列 125)          │
 *      │ (存储与备份 117)(MongoDB 107)(数据库综合 80)   │
 *      └──────────────────────────────────────────────┘
 *
 * ## 首行为什么单独一层
 *
 * 用户要求「全部分类和箭头固定在第一行，所有分类选项都从第二行开始」，
 * 且两者都要**和选项等宽**。若和选项共用一张网格，「全部分类」占掉
 * 第 1 格、「←」占掉最后一格，中间那些格子空着 —— 观感是行中间两个洞
 * （全部分类 ｜ 空 ｜ ←）。分成两块后，各自是一张网格、共用同一套轨道，
 * 首行只放两颗、`←` 用 `grid-column: -2 / -1` 钉进最后一列：
 *
 *      (全部分类)  [空]  ( ← )
 *
 * 这一个空格是**有意留的**：它把「选条件」和「退出一级」分开，
 * 又不破坏等宽与右边缘对齐。
 *
 * ## 右边缘为什么自然对齐
 *
 * 两块都用 `--sub-cols`，`1fr` 让轨道铺满整行，两块宽度又都是
 * `.fbar__group--sub` 的宽度 —— 列宽、列位、右边缘三样全由同一套
 * 轨道算出，不需要补偿任何像素。
 */
.fbar__group--sub .fbar__subhead {
  display: grid;
  grid-template-columns: var(--sub-cols);
  gap: 6px;
}

/**
 * 「←」钉在首行最后一列（`-2 / -1`），宽度由轨道给。
 *
 * 为什么不自然排：自然排只会落在第 2 列。3 列面板下它的右边缘就停在
 * 第 2 列右边界（284.7），而下面每颗 chip 的右边缘是 430 ——
 * 就是用户截图里的「箭头没对齐上面的边」。
 */
.fbar__group--sub .chip--back {
  grid-column: -2 / -1;
}

/**
 * 分类选项区：整行铺满的网格，从第二行起。
 *
 * 轨道定义在 `.fbar__group--sub` 的 `--sub-cols` 上，与首行同源 ——
 * 见上方说明。这里只补上两行之间的间距。
 */
.fbar__group--sub .fbar__wrap {
  display: grid;
  grid-template-columns: var(--sub-cols);
  gap: 6px;
  /* 首行独占，选项区从第二行起 */
  margin-top: 6px;
}

/**
 * 分类 chip：文字靠左、数字靠右。
 *
 * `.chip` 全局是 `justify-content: center`。等宽之后居中会让每颗的题量
 * 停在参差的横向位置，扫读对不上列；两端对齐后「等宽 + 左名右数」就是
 * 一张表格。
 *
 * 首行的「全部分类」和选项区里每一颗分类**用同一条规则** —— 它们本来
 * 就是同一类东西（一个筛选项：左边名字、右边题量），只是位置不同。
 * 「←」除外：它中心只有一个箭头，居中才是对的。
 *
 * 其余四行（维度/题型/难度/频率）不受影响，它们仍是自适应宽度 + 居中。
 */
.fbar__group--sub .chip--sm:not(.chip--back) {
  /* 宽高由网格轨道给，这里只保证长名字能省略而不是撑破单元格 */
  min-width: 0;
  justify-content: space-between;
}

/**
 * 返回按钮：一颗只放箭头的 chip，和同排选项等高。
 *
 * 只放箭头、不放文字 —— 写「返回」两个字会占掉一个分类格的宽度。
 * 文字版留给读屏（视觉隐藏），所以这个按钮对两种用户都说得清。
 */
.chip--back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 和其它 chip 一样高（chip--sm 是 27px） */
  padding: 0 8px;
  /* --fbar-weak：--c-text-3 在亮色下仅 2.63:1，箭头会淡到看不出可点 */
  color: var(--fbar-weak);
}
.chip--back:active {
  color: var(--c-primary);
  border-color: var(--c-primary-weak);
}
.chip__back-arrow {
  font-size: 13px;
  line-height: 1;
}

/** 只给读屏的文字 */
.fbar__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/**
 * 分类网格：3 列 × 3 行，**格子与下面四组的 chip 同一套材质**。
 *
 * ## 为什么分类用网格、其它四组用 chip 流
 *
 * 9 个知识域是**同一层级的固定枚举**，且每个都带题量 ——
 * 用 chip 流会排成 5 行不规则的长度（「安全与访问控制」独占一行），
 * 整个面板被撑到 465px，展开后题目被挤出屏幕。
 * 3 列网格把高度锁在 3 行，且 9 格严丝合缝不留半个空位。
 *
 * ## 为什么不再用灰底方格
 *
 * 上一版格子是 `--c-code-bg` 灰底 + 8px 小圆角 + 竖排两行字，
 * 而同一个面板里的四组筛选是「白底 + 细边框 + 药丸」。同一块面板里两套
 * 材质，看着就像两拨人做的。现在格子直接抄 chip 的边框/圆角/底色/字号，
 * 只在**排布**上不同：格子是竖排两行、文字与数字居中。
 *
 * ## 尺寸（2026-12 第三版：组名 14px / 题量 12px，居中，字号分三档）
 *
 * 这一行不挂「分类」标签（标签列要占 42px + 8px 间距），网格吃满整个面板
 * 宽度。真实 padding 链：屏宽 − `.app-main` 左右 12×2 − `.fbar__body`
 * 左右 12×2 − 边框 1×2，再减 3 列的 gap 5×2 就是三格总宽；
 * 每格再减内边距 4×2 与边框 1×2 就是组名可用宽度。
 *
 *   430 屏：面板 380px → 格 123.3px → 组名可用 113.3px
 *   412 屏：面板 362px → 格 117.3px → 组名可用 107.3px
 *   390 屏：面板 340px → 格 110.0px → 组名可用 100.0px
 *   375 屏：面板 325px → 格 105.0px → 组名可用  95.0px
 *   360 屏：面板 310px → 格 100.0px → 组名可用  90.0px
 *
 * ## 为什么改成上下两行
 *
 * 上一版是「组名 10px 在左、题量 9px 在右」单行两端对齐，组名只有 10px ——
 * 手机上明显偏小。但单行布局下**字号被几何关系锁死**：
 * 最长组名是 7 个汉字（「可观测与稳定性」「安全与访问控制」），
 * 汉字在 font-size F 下的宽度**正好是 F**，7 字即 7F。
 * 单行时这 7F 还要和 3 位题量挤同一行（格内可用仅 ~90px），
 * 7F + 间距 + 题量 → F 只能取 10px。取 11px 就截断，
 * 12px 在 375 屏差 11.5px —— 这就是上一版只能这么小的原因。
 *
 * 现在把**题量移到组名下方**，组名独占整格宽度，于是可以用 14px（需 98px）：
 *
 *   430 / 412 / 390 屏：可用 113.3 / 107.3 / 100px ≥ 98px → 14px ✓
 *   375 屏：可用 95px < 98px → 收 13px（需 91px）✓
 *   360 屏：可用 90px < 91px → 收 12px（需 84px）✓
 *
 * 内边距也因此从 6px 收到 4px：6px 时 390 屏只剩 96px，14px 差 2px
 * 就出省略号；收到 4px 才有这 4px 余量。
 *
 * 44px = 13px 档组名行高 15 + 2 间距 + 12px 题量行高 13 + 上下留白 12 + 边框 2；
 * 14px 档实际占用高约 1px，取 44 仍有余量 —— 不贴着算，因为 `line-height`
 * 是小数、不同字体度量会左右浮动 1~2px，贴死容易在某个机型上把题量挤掉。
 *
 * 格子从 28px 增高到 44px，9 个域仍是 3 行，面板只高 48px ——
 * 比改成 2 列（多 2 行、约 70px）划算得多。
 */
.fbar__grid {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.fbar__cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  height: 44px;
  padding: 0 4px;
  /* 玻璃底（随强度档位变化）+ 自上而下的极淡主题色渐变；不支持渐变时回落为纯玻璃底 */
  background-color: var(--glass-bg-strong);
  background-image: linear-gradient(180deg, transparent 0%, var(--fbar-cell-tint) 100%);
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  box-shadow: var(--fbar-cell-shadow), inset 0 1px 0 var(--fbar-cell-shine);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-align: center;
  transition:
    transform 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.fbar__cell:active {
  transform: scale(0.97);
  background: var(--c-primary-soft);
}
/* 选中态与 .chip--active 完全一致：主色实底 + 白字 */
.fbar__cell--on {
  background-color: var(--c-primary);
  background-image: linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0) 55%);
  border-color: var(--c-primary);
  box-shadow: 0 4px 12px var(--fbar-cell-glow), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.fbar__cell-name {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  /**
   * 14px：题量挪到下方后组名独占整格宽度，7 个汉字需 98px。
   * 390 屏可用 100px ✓、412/430 更宽 ✓；
   * 375 屏只有 95px（差 3px）、360 屏 90px，由下面两档媒体查询依次收到 13/12px。
   *
   * 内边距为此从 6px 收到 4px：6px 时 390 屏只剩 96px，14px 差 2px 就截断，
   * 收到 4px 才有这 4px 余量。
   */
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.2px;
  line-height: 1.15;
  /**
   * 用 --c-text 而不是 --c-text-2：组名是这排 9 格里**唯一的主信息**，
   * 但原先和题量、和四周 chip 的灰调混在一起，整块看着像禁用态。
   * 暗色下 --c-text-2 对卡片 7.3:1、--c-text 是 14.9:1。
   */
  color: var(--c-text);
}
.fbar__cell--on .fbar__cell-name {
  color: #fff;
  font-weight: 600;
}

.fbar__cell-count {
  flex-shrink: 0;
  margin-left: 0;
  /* 数量做成小胶囊：比裸露的灰字更像「徽标」，层级更清楚，整体仍在 44px 格内 */
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--fbar-cell-pill);
  font-size: 12px;
  line-height: 1.1;
  /**
   * --fbar-weak：题量是读这排格子时第二重要的信息（「这个域有多少题」
   * 直接决定点不点），配 --c-text-3 在亮色主题下对白卡片只有 2.63:1，
   * 远低于 AA 的 4.5:1，看着像水印。
   */
  color: var(--fbar-weak);
  font-variant-numeric: tabular-nums;
}
.fbar__cell--on .fbar__cell-count {
  color: #fff;
  background: rgba(255, 255, 255, 0.22);
  opacity: 1;
}

/**
 * 组名字号按屏宽分三档，依据是「7 个汉字 = 7×font-size」这条硬约束：
 *
 *   430/412/390 屏：可用 113.3 / 107.3 / 100px，14px 需 98px → 用 14px
 *   389~375 屏    ：可用  99.3 ~ 95px，14px 放不下 → 收 13px（需 91px）
 *   369 及以下    ：可用   90px 以下，13px 放不下 → 收 12px（需 84px）
 *
 * 只把最大档做到 14px，是为了让绝大多数手机拿到最大字号，
 * 同时不给窄屏留省略号 —— 截断的组名（「可观测与稳…」）比小一号难看得多。
 */
@media (max-width: 389px) {
  .app-shell .page .fbar__cell-name {
    font-size: 13px;
  }
}

@media (max-width: 369px) {
  .app-shell .page .fbar__cell-name {
    font-size: 12px;
  }
}

/* chip 流：按内容自适应换行，宽度不够就折行，不设 max-height */
.fbar__wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/**
 * 未选中的 chip（「单选 / 原理 / 中等」这些）在面板里占绝大多数，
 * 全局 `.chip` 用的是 --c-text-2，亮色下 5.8:1 虽然过 AA，
 * 但和旁边白底细边框叠起来整体发灰。这一块统一提到 --fbar-mid。
 * 选中态是主色实底白字，不受影响。
 */
.fbar__wrap .chip:not(.chip--active) {
  color: var(--fbar-mid);
}

.chip__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip__count {
  flex-shrink: 0;
  /**
   * 5px（原 3px）：3px 在 10px 的数字上几乎看不出是间隔，
   * 截图里「自动化与配置管理133」糊成一串。5px 才让人一眼分出
   * 「名称」和「题量」是两个字段。
   */
  margin-left: 5px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  /**
   * 原来的 `opacity: 0.65` 是把已经偏淡的 --c-text-2 再乘一次透明度：
   * 暗色下实际对比度掉到约 4:1，亮色下不到 3:1 —— 数字基本看不清。
   * 改用 --fbar-weak 显式给色，不再叠透明度，档位关系仍在
   * （比 chip 标签浅一档，但都过 AA）。
   */
  color: var(--fbar-weak);
}
/**
 * 选中态（主色实底）上，数字不能再用浅灰 —— 在蓝底上只有 1.29:1，
 * 「全部 394」的 394 糊成一片。
 *
 * 也不用半透明白：实测 82%/85%/90% 分别只有 2.93 / 3.05 / 3.24，
 * 反而比纯白更差（半透明白会和蓝底向中间靠）。直接用纯白 3.65:1，
 * 和标签同色 —— 反正字号小一档，层级靠字号就够了，不靠颜色。
 */
.chip--active .chip__count {
  color: #fff;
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

/**
 * 二级分类与四组精选项（2027-01 美化）：与上方知识域格子用**同一套轻卡片材质**，
 * 只改观感（底色渐变 / 内高光 / 投影 / 选中光晕），**尺寸、高度、字号、内边距、
 * 圆角、间距一律沿用 .chip--sm（27px / 9px / 11.5px / 13px）不动**。
 *
 * 动作类（「←」返回、「重置」）用虚线描边 + 主色，和实线描边的可选筛选项区分开。
 */
.fbar__body .chip {
  background-color: var(--glass-bg-strong);
  background-image: linear-gradient(180deg, transparent 0%, var(--fbar-cell-tint) 100%);
  box-shadow: var(--fbar-cell-shadow), inset 0 1px 0 var(--fbar-cell-shine);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}
.fbar__body .chip:active {
  background: var(--c-primary-soft);
}
.fbar__body .chip--active {
  background-color: var(--c-primary);
  background-image: linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0) 55%);
  border-color: var(--c-primary);
  color: #fff;
  box-shadow: 0 2px 8px var(--fbar-cell-glow), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
.fbar__body .chip--back {
  background-image: none;
  box-shadow: none;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--c-primary) 38%, transparent);
  color: var(--c-primary);
}
.fbar__body .chip--back:active {
  background: var(--c-primary-weak);
}
/* 特异性要压过 `.fbar__wrap .chip:not(.chip--active)` 的灰字，否则「重置」会变成普通灰胶囊 */
.fbar__body .fbar__wrap .chip--reset {
  background-color: var(--c-primary-weak);
  background-image: none;
  box-shadow: none;
  border-color: color-mix(in srgb, var(--c-primary) 38%, transparent);
  color: var(--c-primary);
}

/* ==================== 题目列表 ==================== */

/**
 * 题目列表容器：只做重置（去 ul 默认缩进/项目符号）。
 *
 * 每道题的间距由 `.qcard` 自己的 margin-bottom 给，
 * 大屏双列时再归零交还给 grid 的 gap（见文件末尾媒体查询）。
 */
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
 * ## 纵向空间的账（375×667 实测，v8 搜索与筛选合成一行之后）
 *
 * ```
 * 视口 667
 * ├─ 页头     40 + 8(下边距)
 * ├─ 搜索行   32（含输入框、条件胶囊、题数、开合箭头）
 * ├─ 列表顶   80
 * ├─ 卡片 79 × N
 * └─ TabBar   浮动胶囊，盖住底部约 62px
 * ```
 *
 * 搜索和筛选**共用这一行**：上一版是「搜索卡 38+8」加「摘要行 34+6」，
 * 光这两块就吃掉 86px。合并后列表顶从 118 降到 80。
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

  /* 搜索行：38 → 32（这一行同时是输入框与筛选开关，32px 仍好点） */
  .app-shell .page .fbar__head {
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
