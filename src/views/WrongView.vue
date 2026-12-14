<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import Pagination from '@/components/Pagination.vue'
import { useBankStore } from '@/stores/bankStore'
import { buildRetryHint } from '@/utils/retryHint'
import { useStudyStore } from '@/stores/studyStore'
import { PAGE_SIZE, WRONG_CLEAR_STREAK, categoryColor } from '@/utils/constants'
import { pageMeta, paginate } from '@/utils/paginate'
import { groupByCategory } from '@/utils/groupByCategory'
import { scrollToTop } from '@/utils/scroll'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const study = useStudyStore()

/** 错误态文案（含重试退避冷却提示） */
const retryHint = computed(() => buildRetryHint(bank))

onMounted(() => bank.loadIndex().catch(() => {}))

/**
 * 错题本由 records 的 inWrong 标记派生。
 *
 * 规则：**只有选择题答错才进入**（简答题靠自评、没有客观对错，不进错题本）；
 * 之后任意方式（刷题、每日一题、复习赛）刷到时，
 * 连续答对满 WRONG_CLEAR_STREAK 次自动移出。
 * 所以列表不再随「最近一次答对」立刻消失，而是等连对攒够。
 */
const list = computed(() => study.wrongList)

/**
 * 按分类分组 —— 与「我的收藏」页同一套规则。
 *
 * 错题本原来是平铺的一长串，用户反馈「都没分类」：想专门补某一类
 * （比如 MySQL）只能一页页翻。分组后按 `CATEGORIES` 的业务优先级排列。
 *
 * ## 汇总视图不分页
 *
 * 早先这里有一套 `GROUP_PAGE_SIZE = 4` + `pageMeta/paginate` 的**按组分页**，
 * 但模板从来没用过它（汇总视图渲染的是 `summaryGroups` 全量）——
 * 那是死代码，2026-12 删掉了。
 *
 * 不分页是对的：汇总视图只列出**有错题的分类**，没做过的分类压根不出现。
 * 全库 32 个分类里同时有错题的通常十几到二十几个，一屏滚动就看完了；
 * 硬切成 4 组一页反而要翻五六页才能比较「哪一类欠得最多」。
 */
const groups = computed(() => groupByCategory(list.value))

/**
 * 当前查看的分类（`?category=` 给定）。
 *
 * 页面分两个视图：
 * - 不带 category → **分类汇总**（每个分类一张卡：分类名 / 错题数 / 连对门槛 / 「查看」按钮）
 * - 带 category   → 该分类的**题目明细**
 *
 * 为什么用 query 而不是新增路由：两个视图是同一个列表的两种粒度，
 * 共用一个页面的加载、错误态与数据源；拆两个路由会让「返回」多一层跳转，
 * 而这里退回汇总只是把 query 去掉。
 */
const activeCategory = computed(() => route.query.category || '')
const inCategory = computed(() => !!activeCategory.value)

/** 当前分类下的题（保持错题本原顺序） */
const categoryList = computed(() => {
  if (!activeCategory.value) return list.value
  return list.value.filter((q) => q.category === activeCategory.value)
})

/**
 * 汇总视图的分组：**按错题数从多到少**排列（2026-12 用户确认）。
 *
 * `groupByCategory` 给的是 `CATEGORIES` 的业务顺序（Linux 基础 → … → 平台工程），
 * 那是题库筛选用的顺序、对「先补哪一类」没有帮助：
 * 哪怕 Kubernetes 错了 15 道、Linux 基础只错 1 道，业务顺序里 Linux 仍排第一。
 *
 * 这里只在本页重排，不动 `groupByCategory` 本身 —— 「我的收藏」页要的是时间/业务顺序，
 * 改公共函数会连带影响它。
 *
 * 并列时的处理：**保持 `CATEGORIES` 的业务顺序**，不按字母重排。
 * 错题数相同时，业务顺序本身就是有意义的（Linux 基础该排在 Nginx 前面），
 * 打乱它反而让人以为排序规则坏了。
 *
 * 实现上不依赖 `sort` 的稳定性（旧引擎不保证）：先把原下标记下来，
 * 并列时按原下标比 —— 效果等同于稳定排序，但显式可见。
 */
const summaryGroups = computed(() =>
  groups.value
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.count - a.g.count || a.i - b.i)
    .map(({ g }) => g),
)
const page = computed({
  get: () => Number(route.query.page) || 1,
  /**
   * `replace` 而不是 `push`：翻页是**在同一页里换内容**，不是进入新页面。
   *
   * 2026-12 用户反馈「赛博鬼打墙」：用 `push` 时每翻一页都压一条历史，
   * 翻 5 页再按后退要连按 5 次才出得去，而且中间退到的都是「第 3 页」
   * 这种用户根本不认为自己去过的地方。
   */
  set: (v) => router.replace({ path: '/wrong', query: { ...route.query, page: v } }),
})

function changePage(next) {
  page.value = next
  scrollToTop()
}

/**
 * 明细视图的分页元信息。
 *
 * `visible: true` —— 与题库页的唯一差别：
 * 题库页只有超过一页才显示分页条，因为题库几百题永远有页码；
 * 而错题本的某个分类常常只有 3~5 题，分页条一隐藏，
 * 页面上就再也不出现「共 N 题」这个数字了（顶部那行已删）。
 * 所以这里强制显示：一页时它就是一条「第 1 / 1 页 · 共 5 题」的信息栏，
 * 多页时才真正用于翻页。翻页按钮在单页时自动禁用，不会误导。
 *
 * ⚠️ 定义必须在使用它的 `detailList` / `detailStartIndex` **之前**：
 * `computed` 的回调在首次求值时立即执行，写成「先用后定义」会抛
 * `Cannot access 'detailMeta' before initialization`。
 */
const detailMeta = computed(() => ({
  ...pageMeta(categoryList.value.length, page.value, PAGE_SIZE),
  visible: true,
}))

/** 明细视图的分页：按条分页（分类内题目不再分组） */
const detailList = computed(() => paginate(categoryList.value, detailMeta.value.page, PAGE_SIZE))
const detailStartIndex = computed(() => (detailMeta.value.page - 1) * PAGE_SIZE)

/**
 * 进入某一分类的明细。
 *
 * `replace`：汇总 ↔ 明细是**同一页的两种视图**（共用 `/wrong` 这个路由，
 * 靠 `?category=` 区分），不是「进入下一层」。用 `push` 的话每次
 * 进分类再返回都会在历史里留一条，攒几轮浏览器后退就翻出一堆重复的 `/wrong`。
 * 返回由页头的 `back-to="/wrong"` 走 replace 完成，语义闭合。
 */
function openCategory(category) {
  page.value = 1
  router.replace({ path: '/wrong', query: { category } })
}

/** 题量变化（连对满 3 次移出）后，页码可能越界，由 meta 自动收敛 */
watch(detailMeta, (m) => {
  if (inCategory.value && m.page !== page.value) page.value = m.page
})

/** 题目在错题本里的连对进度（0/3、1/3、2/3） */
function streakOf(id) {
  return study.streakOf(id)
}

const clearStreak = WRONG_CLEAR_STREAK

/**
 * 页头标题。
 *
 * 明细视图把分类名放进标题（「错题本 · Linux基础》）——
 * 早先是在正文里再来一行「‹ Linux基础 共 6 题」，于是页面上出现**两个返回箭头**
 * （页头的 + 正文的），用户第一反应是「为什么有两个返回」。
 * 现在靠标题表达「你在哪一类」，返回箭头只留页头那一个：
 * 在明细里它回汇总列表，在汇总里它回首页。
 */
const headerTitle = computed(() => (inCategory.value ? `错题本 · ${activeCategory.value}` : '错题本'))

/** 页头返回按钮的目标：明细 → 汇总（当前路由），汇总 → 首页 */
const headerBackTo = computed(() => (inCategory.value ? '/wrong' : '/'))

/**
 * 汇总视图**不再有进度条**，所以也不再有 `maxGroupCount` / `toneOf`。
 *
 * 演进过程（2026-12，用户逐次确认）：
 * ① 最早是「错题数 / 最大错题数」的相对比例横条 —— 用户觉得它的作用尴尬：
 *    分母跟着最大值浮动、1~6 这种小区间里几段长度肉眼分不出来，
 *    而且右侧本来就写着题数，条只是把同一个数字再画一遍。
 * ② 中途试过换成「连对进度」（错题数 × 3 为分母）—— 那是理解偏差，用户否掉。
 * ③ 现在是**单行纯文字**：圆点 + 分类名 + 错题数 + 查看，彻底去掉条。
 *
 * 于是这个页面不再需要任何比例计算，只是把分组后的题数显示出来。
 */
</script>

<template>
  <div class="page">
    <AppHeader :title="headerTitle" :back-to="headerBackTo" />

    <div v-if="bank.loading" class="skeleton card" aria-busy="true" />

    <EmptyState
      v-else-if="bank.error"
      variant="error"
      title="题库加载失败"
      :desc="retryHint"
      action="重试"
      :action-disabled="bank.inCooldown"
      @action="bank.retryIndex().catch(() => {})"
    />

    <template v-else>
      <EmptyState
        v-if="!list.length"
        variant="wrong"
        title="错题本是空的"
        desc="答错的选择题会进入这里；之后任意方式连续答对 3 次即自动移出。"
        action="去刷题"
        @action="router.push('/practice')"
      />

      <!-- ========== 明细视图：某个分类下的错题 ========== -->
      <template v-else-if="inCategory">
        <!--
          这里原来有一行 `共 N 题`，已删除。

          它和底部分页条的信息重复：分页条自己就写着
          「第 x / y 页 · 显示 a–b，共 N 题」，页数和总量都齐了。
          顶部那行只在「不足一页」时才有独占价值，而那种情况下
          连分页条都不出现 —— 留着一行搬不走的数字反而更碍事（用户原话「作用不大」）。
          现在总量只在分页条上出现一次。

          注意：`Pagination` 在 `meta.visible` 为 false（即只有一页）时整体隐藏，
          这是组件的既定行为，题库页也一样 —— 保持两页行为一致，不为错题本破例。
        -->

        <ul class="list">
          <li v-for="(q, i) in detailList" :key="q.id">
            <!-- scope/category 让详情页的左右滑动只在本批题内切，不会串到别的分类 -->
            <QuestionCard
              :question="q"
              :index="detailStartIndex + i + 1"
              from="/wrong"
              scope="wrong"
              :category="activeCategory"
              :show-status="false"
            >
              <!--
                连对进度：让「还差几次移出」看得见，不然用户会疑惑答对了为什么还留着。

                放在卡片**右下角**（卡片自带的 corner 插槽），不再单独占一行。
                早先它是卡片下面的一条独立文字，于是每张卡都被撑成两段、
                卡片之间多出一条空白 —— 用户反馈「这串字体上面的间距和下面一样」，
                指的就是那行文字既不属于上面那张卡、也不属于下面那张卡。
              -->
              <template #corner>
                <span class="progress-hint">
                  <span class="progress-dots" aria-hidden="true">
                    <span
                      v-for="n in clearStreak"
                      :key="n"
                      class="progress-dot"
                      :class="{ 'progress-dot--on': n <= streakOf(q.id) }"
                    />
                  </span>
                  连对 {{ streakOf(q.id) }} / {{ clearStreak }}
                </span>
              </template>
            </QuestionCard>
          </li>
        </ul>

        <Pagination :meta="detailMeta" unit="题" @change="changePage" />
      </template>

      <!-- ========== 汇总视图：每个分类一行，右侧「查看」进明细 ========== -->
      <template v-else>
        <!--
          去掉了右侧的「错题复习」按钮。
          它做的事和「从错题本重新抽一批」是同一个入口，但放在这一页里
          反而与「点进某个分类补那一类」的动作抢注意力 —— 用户反映「没啥用」。
          真正需要「抽一批来练」的场景从首页「复习巩固」进。
        -->
        <!--
          统计条（2026-12 改版，与收藏页同款）。
          早先是「共 <大号红色 288> 道错题 · 32 个分类」一行裸文字，
          数字跳级、用「·」串联，看着像半句话断在页面上。
          现在是一条浅底胶囊，两个数字各配单位词、竖线分隔。
        -->
        <p class="stats">
          <span class="stats__item"><strong>{{ list.length }}</strong> 道错题</span>
          <span class="stats__sep" aria-hidden="true" />
          <span class="stats__item"><strong>{{ summaryGroups.length }}</strong> 个分类</span>
        </p>

        <p class="rule">
          连对 {{ clearStreak }} 次自动移出 · 任意方式刷到都算
        </p>

        <!--
          两列网格（2026-12 改，与收藏页同款）。早先是「一行一个分类」的单列长列表：
          分类越多滑得越久 —— 用户反馈「高度太高，滑动成本太高」。

          一格只放「圆点 / 名称 / 数字 / 箭头」，去掉「查看」按钮 ——
          两列里横向空间只有一半，按钮会把分类名挤掉；改成整格可点。
        -->
        <ul class="list list--cats">
          <li
            v-for="g in summaryGroups"
            :key="g.category"
            class="cat"
            :style="{ '--cat-color': categoryColor(g.category) }"
            @click="openCategory(g.category)"
          >
            <span class="cat__dot" aria-hidden="true" />
            <span class="cat__name">{{ g.category }}</span>
            <span class="cat__count">{{ g.count }}</span>
            <!--
              右箭头：与「我的」页「岗位方向专题」复用同一个 SVG
              （`M9 6l6 6-6 6`），项目内保持统一。
              去掉按钮后光靠格子本身看不出能点，箭头是列表里
              「能进下一级」的通用暗示。
            -->
            <svg class="cat__chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M9 6l6 6-6 6"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
}
/**
 * 统计条（2026-12 改版，与收藏页同款）。
 *
 * 早先是「共 <15px 红色 288> 道错题 · 32 个分类」一行裸文字：
 * 数字比正文大两号、其余 13px，中间用「·」串起来，
 * 截图里看着像半句话断在页面上（用户原话「现在展示的好丑」）。
 *
 * 现在做成一条**浅底胶囊**：两个数字各自紧贴自己的单位词，
 * 中间用一条 1px 竖线分隔。
 *
 * 下边距 6px 而不是收藏页的 14px：下面紧跟 `.rule`（它自己带 6px 上边距）。
 */
.stats {
  /*
    居中但不拉满：`width: fit-content` + `margin: 0 auto`。
    直接用 `display: flex` 会让它撑满整行，变成一条通栏横条，
    和「只有两个数字」的内容量不匹配。
  */
  display: flex;
  width: fit-content;
  align-items: center;
  /* 顶部 12px：原来上边距是 0，胶囊紧贴页头，看着像被压住了。
     下边距 14px：原来 6px 时下面那行规则说明贴着胶囊。 */
  margin: 12px auto 14px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--c-bg);
  font-size: 13px;
  color: var(--c-text-2);
  line-height: 1;
}
.stats__item {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
}
.stats__item strong {
  /* 错题本用红色（收藏页是金色），两页配色各自保留 */
  color: var(--c-danger);
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* 竖线分隔：只起分隔作用，宽度压到 1px、高度低于文字行高 */
.stats__sep {
  width: 1px;
  height: 11px;
  margin: 0 10px;
  background: var(--c-border);
}

/* 规则说明：把「怎么才会移出」写在列表前，省得用户猜。
   上下边距拉大到 14px：上方是居中的胶囊、下方是卡片，
   6px 时它挤在两者之间，两头都贴得太近。 */
.rule {
  margin: 0 0 16px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--c-text-3);
  /* 与上方统计条同轴心：胶囊居中了，这行还左对齐会显得错位 */
  text-align: center;
}

/**
 * 连对进度：小圆点 + 数字，停在卡片右下角。
 *
 * 早先它是卡片**下面**的一行独立文字（`margin: -4px 0 10px`），
 * 结果是每张卡都被它撑成两段：上面距卡片 4px、下面距下一张卡 10px，
 * 两个间距又都归它一个元素管，视觉上「上面和下面一样空」。
 * 现在它进了卡片内部的 corner 插槽，卡片恢复成整块，间距全由卡片自身控制。
 */
.progress-hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.progress-dots {
  display: inline-flex;
  gap: 3px;
}
.progress-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--c-border);
}
.progress-dot--on {
  background: var(--c-success);
}

/* ---------- 分类汇总（与收藏页 `FavoritesView` 同款两列网格） ---------- */
/**
 * 两列网格（2026-12）。
 *
 * 早先是单列「一行一个分类」，分类越多滑得越久 ——
 * 用户反馈「高度太高，滑动成本太高」。两列后行数减半、高度减半。
 *
 * **选择器必须是 `.list.list--cats`（0,2,0）**：
 * 文件末尾的 `.list` 规则带 `display: flex; flex-direction: column`，
 * 同特异性下它更靠后，会把网格整个覆盖回单列 —— 这个坑踩过一次，
 * 而且只在浏览器里量高度才看得出来，测试完全测不到。
 *
 * `minmax(0, 1fr)` 而不是 `1fr`：`1fr` 的最小值是 `auto`，
 * 长分类名（如 `iptables/firewalld`）会把列撑宽、顶破网格 ——
 * 加 `minmax(0, …)` 才能让 `text-overflow: ellipsis` 生效。
 *
 * **2026-12：外框改成「每格一张独立卡片」**，与刷题页分类选择器
 * （`PracticeView` 的 `.cat-chip`）以及收藏页统一。用户看完那边直接要求
 * 「给我的收藏和错题本也做这个外框样」。
 *
 * 早先是「一张大表 + 1px 缝隙透出容器底色当网格线」。那种做法在
 * **连续表格**里是对的，但它和刷题页的卡片风格是两套语言：这里是
 * 一整块被切成格子，那里是各自独立的一叠卡片。
 *
 * 换成独立卡片后要连带去掉三样东西，否则会叠出双重边框：
 *   - 容器的 `background` / `border` / `box-shadow`（缝隙与描边的来源）
 *   - `overflow: hidden`（不再需要夹住子格，且会切掉卡片阴影）
 *   - 奇数时那个 `::after` 填充格（没有容器底色了，空槽本来就没东西可露）
 *
 * `gap` 由 1px 提到 8px：卡片之间要留出缝，阴影才不会被邻居压住。
 */
.list.list--cats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 0;
}

/**
 * 一格一个分类：圆点 / 名称 / 数字 / 箭头 四个 flex 子项。
 *
 * 行高：上下各 9px + 26px 胶囊 = 44px，符合移动端最小点击区。
 *
 * **外框与刷题页 `.cat-chip` 同款**：圆角 + 1px 描边 + 卡片色底 + 轻阴影，
 * 左边一道 3px 的分类色竖条（`--cat-color` 由模板内联给出）。
 * 竖条用 `border-left` 而不是 `::before`，这样它自然吃圆角、
 * 不用额外处理 `overflow: hidden`。
 *
 * 左边距 7px → 9px：多了描边和竖条之后，同样的数值看起来会偏挤。
 */
.cat {
  --cat-pill-h: 26px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 9px 5px 9px 9px;
  border-radius: var(--radius);
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--cat-color, var(--c-primary));
  background: var(--c-card);
  box-shadow: var(--shadow-card);
  cursor: pointer;
}

/* 按下时整格给一层底色，补上「这里有反应」的确认（与卡片外框共存） */
.cat:active {
  background: var(--c-bg);
}

/**
 * 2026-12 已删除「奇数时给右下角空槽补填充格」的 `::after`。
 *
 * 那段是为「一张大表 + 缝隙当网格线」服务的：空槽会露出容器的边框色，
 * 看着像一块突兀的空洞。现在每格自己带描边和圆角、容器不再有任何底色，
 * 空槽就是页面背景，本来就没东西可露 —— 保留它反而会多出一块
 * 无描边的色块，比空着更怪。
 */

/*
  单行：圆点 + 分类名 + 错题数 + 查看。
  去掉进度条后不再需要两段布局，整行一条 baseline 对齐就够。
*/
.cat__dot {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--cat-color, var(--c-primary));
  /* 圆点小，与 12.5px 的文字基线对齐时略偏上，往下压 1px */
  transform: translateY(1px);
}
/**
 * 分类名用**分类色**：圆点与名称同色，构成「这一行属于哪一类」的一组标记。
 *
 * 早先名称是 `--c-text`（正文灰白），只有条和数字带颜色。
 * 现在没有条了，若名称也退回正文色，整行就只剩一个数字有色 ——
 * 用户扫视时反而找不到「这是哪一类」的锚点。
 */
.cat__name {
  flex: 1;
  min-width: 0;
  /* 12.5px：两列后每格只有 182px，13px 时最长的 `iptables/firewalld` 差 2px 被截 */
  font-size: 12.5px;
  font-weight: 600;
  /*
   * 正常文本色，不是分类色 —— 与收藏页、刷题页分类弹窗保持一致。
   *
   * 分类色只留在圆点、左侧竖条、数字胶囊这三个标识位上。
   * 名字是要读的字，染成 12 种色相里的某一种反而更难扫读，
   * 亮色（黄、青）在 12.5px 下也偏刺眼。
   */
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 0;
}
/**
 * 错题数：分类色数字 + **淡色底框**。
 *
 * ## 为什么要框起来
 *
 * 只写一个裸数字时，它孤零零挂在行右侧，看起来像浮在布局外的一截 ——
 * 用户的原话是「太右了」。给它一个浅底胶囊之后，数字成为**行内的一个实体**：
 * 左边缘有了明确的起点，右侧与「查看」之间也自然分开了两组东西。
 *
 * ## 为什么高度要跟「查看」严格一致
 *
 * 两个胶囊并排在同一行里，高度差 2~3px 会非常刺眼（用户原话「别扭」）。
 * 靠 padding 各自凑是凑不齐的：两边字号不同（13.5 vs 12），
 * 行盒高度自然也不同。所以这里改成**同一个固定高度 + inline-flex 居中**，
 * 与分类名的文字基线对齐，靠 `--cat-pill-h` 与格子高度配合。
 *
 * ## 底色怎么取
 *
 * 分类色本身是一个 12 色相变量（`--hue-0` … `--hue-11`），不能直接加透明度当背景
 * （那是另一个色相）。
 * 这里用 `color-mix` 把分类色按 14% 混进卡片底色，得到同色系的浅底，
 * 深浅两种主题下都会自动跟着卡片背景走。
 *
 * 兜底：不支持 `color-mix` 的老浏览器退回 `background: var(--c-bg)`，
 * 数字本身还是分类色，不影响辨识。
 */
.cat__count {
  flex-shrink: 0;
  /* 与右侧箭头留 2px 呼吸：不留的话胶囊会贴着箭头，两个元素粘成一团 */
  margin-right: 2px;
  height: var(--cat-pill-h);
  min-width: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  border-radius: var(--cat-pill-h);
  background: var(--c-bg);
  background: color-mix(in srgb, var(--cat-color, var(--c-primary)) 14%, var(--c-card));
  color: var(--cat-color, var(--c-primary));
  /* 字号与分类名一致（12.5px），两边视觉重量对齐 */
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/**
 * 右侧箭头：与「我的」页「岗位方向专题」（`.career-entry__arrow`）
 * 用的是同一个 SVG 图标（`M9 6l6 6-6 6`），项目内保持统一。
 *
 * 只负责提示「这一格能点进去」—— 先去掉了「查看」按钮、改成整格可点，
 * 光靠格子本身看不出能点（用户原话「不知道是能点击的状态」）。
 * 颜色取最弱一级，不与分类名抢视觉重量。
 */
.cat__chev {
  flex-shrink: 0;
  color: var(--c-text-3);
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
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
