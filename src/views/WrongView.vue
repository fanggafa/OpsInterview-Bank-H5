<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import NavChevron from '@/components/NavChevron.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import Pagination from '@/components/Pagination.vue'
import { useBankStore } from '@/stores/bankStore'
import { buildRetryHint } from '@/utils/retryHint'
import { useStudyStore } from '@/stores/studyStore'
import { PAGE_SIZE, WRONG_CLEAR_STREAK, categoryColor } from '@/utils/constants'
import { pageMeta, paginate } from '@/utils/paginate'
import { groupByDomain } from '@/utils/groupByCategory'
import { groupOf } from '@/utils/categoryGroups'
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
 * 汇总视图：**知识域 → 分类** 两级（2027-01），仍是同一屏滚动。
 *
 * 错题本原来是平铺的一长串分类；2026-12 按分类聚了一层，
 * 但分类涨到 37 个之后，一张网格里 MySQL 和 Nginx 混着排，
 * 看不出「数据库这块欠了多少、网络欠了多少」这种域级判断。
 *
 * 所以再上一层：每个知识域一行标题（域内错题数汇总），下面直接铺该域的分类卡。
 * 与「我的收藏」页共用 `groupByDomain`，两页口径必须一致。
 *
 * ## 排序规则（用户 2027-01 确认）
 *
 * - **域按 `CATEGORY_GROUPS` 声明顺序固定**：位置稳定才有肌肉记忆，
 *   不会因为今天数据库错得多就整体跳上去；
 * - **域内按错题数降序**：同一域里「欠得最多的那一类」仍然自动浮上来；
 * - 并列时保持 `CATEGORIES` 的业务顺序。
 *
 * ## 汇总视图不分页
 *
 * 早先这里有一套 `GROUP_PAGE_SIZE = 4` + `pageMeta/paginate` 的**按组分页**，
 * 但模板从来没用过它 —— 那是死代码，2026-12 删掉了。
 * 不分页是对的：汇总视图只列出**有错题的分类**，没做过的压根不出现。
 */
const domains = computed(() => groupByDomain(list.value))

/** 分类总数（统计条用） */
const categoryCount = computed(() =>
  domains.value.reduce((n, d) => n + d.categories.length, 0),
)

/** 知识域数量（统计条用，与题库页筛选栏同口径） */
const domainCount = computed(() => domains.value.length)

/**
 * 每个知识域的展开态（2027-01，默认**全部收起**）。
 *
 * 默认收起是为了让汇总页真正变短：37 个分类全铺开要滑两三屏，
 * 收起后每个域只占一行，先看「哪块欠得多」再点开挑具体分类。
 *
 * 用普通对象而不是 Set：模板里 `isDomainOpen(d.name)` 一读即可，
 * 切换时整体替换对象，不依赖 Set 的响应式代理行为。
 *
 * 只存在内存里 —— 汇总 ↔ 明细是同一路由的两种视图（`router.replace`），
 * 组件不重建，所以「点进分类再返回」时展开态还在，不用重新点一遍。
 */
const openDomains = ref({})

/** 该知识域是否已展开 */
function isDomainOpen(name) {
  return !!openDomains.value[name]
}

/** 点标题切换展开 / 收起 */
function toggleDomain(name) {
  openDomains.value = { ...openDomains.value, [name]: !openDomains.value[name] }
}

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
// 2027-01：明细标题带上知识域（「错题本 · 数据库与存储 · MySQL」）。
// 汇总页按域分组之后，「我在哪个域里」是需要一眼看出来的信息 ——
// 否则从汇总点进来，页头只剩一个分类名，看不出它属于哪一块。
// 域用 `groupOf` 查，与汇总页的分组来源是同一张表。
const headerTitle = computed(() => {
  if (!inCategory.value) return '错题本'
  const domain = groupOf(activeCategory.value)
  return domain
    ? `错题本 · ${domain} · ${activeCategory.value}`
    : `错题本 · ${activeCategory.value}`
})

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
          <span class="stats__item"><strong>{{ domainCount }}</strong> 个知识域</span>
          <span class="stats__sep" aria-hidden="true" />
          <span class="stats__item"><strong>{{ categoryCount }}</strong> 个分类</span>
        </p>

        <p class="rule">
          连对 {{ clearStreak }} 次自动移出 · 任意方式刷到都算
        </p>

        <!--
          汇总视图：**知识域 → 分类** 两级，域可折叠（2027-01）。

          分类涨到 37 个之后，一张网格里 MySQL 和 Nginx 混着排，
          看不出「数据库这块欠了多少、网络欠了多少」这种域级判断。
          现在每个知识域一行标题（域内错题数汇总），点标题才展开它的分类。

          **默认全部收起**：37 个分类全铺开要滑两三屏，收起后 9 个域各占一行，
          第一屏就能看完全貌、知道该从哪块补起。要挑具体分类再点开那一域。

          为什么不做成「点域换一屏」的三级下钻：那要多一次返回、URL 也要多一层参数，
          而这里只需要「先看全貌、再展开局部」—— 折叠在同页内就能做到，
          且展开态留在内存里，点进分类再返回时不用重新展开。

          两列网格（2026-12 改）。早先是「一行一个分类」的单列长列表：
          分类越多滑得越久 —— 用户反馈「高度太高，滑动成本太高」。
          一格只放「圆点 / 名称 / 数字 / 箭头」，整格可点。
        -->
        <section
          v-for="d in domains"
          :key="d.name"
          class="domain"
          :class="{ 'domain--open': isDomainOpen(d.name) }"
        >
          <button
            class="cat cat--domain"
            :aria-expanded="isDomainOpen(d.name)"
            @click="toggleDomain(d.name)"
          >
            <span class="cat__dot" aria-hidden="true" />
            <span class="cat__name">{{ d.name }}</span>
            <span class="cat__count">{{ d.count }}</span>
            <!--
              箭头与下面分类卡**用同一个组件**（`NavChevron`），不另写一个字符。

              早先这里是灰色文字 `›`，而分类卡是「24px 淡色圆底 + 主色 SVG」——
              一屏之内两种箭头顶在一起，用户一眼就看出来「箭头也没对标」。
              现在外包一层只为做 90° 旋转（收起指右、展开指下），
              箭头本身完全由 `NavChevron` 决定，与列表行尾那套不可能再分叉。
            -->
            <span
              class="cat__toggle"
              :class="{ 'cat__toggle--open': isDomainOpen(d.name) }"
            >
              <NavChevron />
            </span>
          </button>
          <ul v-if="isDomainOpen(d.name)" class="list list--cats">
            <li
              v-for="g in d.categories"
              :key="g.category"
              class="cat"
              :style="{ '--cat-color': categoryColor(g.category) }"
              @click="openCategory(g.category)"
            >
              <span class="cat__dot" aria-hidden="true" />
              <span class="cat__name">{{ g.category }}</span>
              <span class="cat__count">{{ g.count }}</span>
              <!--
                右箭头：项目内唯一写法，见 `components/NavChevron.vue`
                （24px 淡色圆底 + 主色 chevron）。
                早先这里是 16px 裸 chevron，用户原话「箭头都很丑」——
                一根灰细线既说不清是不是按钮，也和首页入口卡的箭头对不上。
              -->
              <NavChevron />
            </li>
          </ul>
        </section>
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
  /* 统计胶囊也走玻璃：半透明底 + 内描边 + 上沿高光，用 inset 阴影不占尺寸 */
  background: var(--glass-bg);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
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
 * 知识域标题：**直接复用 `.cat`，不另写一套**（2027-01，与收藏页同款）。
 *
 * 用户连着指出三次：「样式应该跟分类的统一」「箭头也没对标」
 * 「那就加圆点对齐啊……复用啊，别总是新写一套代码」。
 * 前两版都是自造一套 `.domain__*`（先是浅底细线、后是锁高 46px 的仿卡），
 * 结果每改一处就要再抄一遍圆点、胶囊、箭头，永远对不齐。
 *
 * 现在域标题就是一张**满宽的 `.cat` 卡**：圆点 / 名称 / 数字胶囊 / 箭头
 * 全部走同一批类名、同一份样式，样式只有下面这几条覆盖。顺带白捡三件事：
 *
 * - 高度天然一致（`.cat` 靠「上下 9px 内距 + 26px 胶囊」撑出 46px，
 *   域标题里也是那个胶囊，不需要再写死一个数）；
 * - 左竖条与数字自动回退到主色（模板没传 `--cat-color`，
 *   `.cat` 里的 `var(--cat-color, var(--c-primary))` 兜底就是主色）；
 * - 以后改分类卡的任何细节，域标题自动跟着变，不可能再分叉。
 *
 * 只覆盖两处，因为「域标题」确实和「分类格」不同：
 * 1. `width: 100%` —— 它独占一行，不在两列网格里；
 * 2. 名字 14.5px（分类是 12.5px）—— 层级要在字级上就看得出来。
 */
.domain + .domain {
  margin-top: 10px;
}
.cat--domain {
  width: 100%;
  margin: 0 0 8px;
  /* button 默认居中，`.cat` 没管这个属性，域标题必须自己左对齐 */
  text-align: left;
}
.cat--domain .cat__name {
  font-size: 14.5px;
}
/**
 * 展开态：**域卡片把分类包在里面**（2027-01 用户要求）。
 *
 * 早先域标题与分类网格是两个并列的块、各带自己的边框，展开后看上去
 * 是「一张卡 + 下面四张卡」——用户原话「感官上他们有隔阂，独立的不像是一起的」。
 *
 * 现在展开时容器自己接管卡片外观（描边 / 圆角 / 阴影 / 底色），
 * 域标题退化成**卡片内的标题行**（去掉自己的边框与阴影），
 * 分类网格作为它的内容缩进在里面。收起时仍是独立一张卡，不受影响。
 *
 * 为什么外层要 `overflow: hidden`：域标题行没有圆角，不裁一下，
 * 它 46px 的方角会顶破容器的圆角。
 */
.domain--open {
  margin-bottom: 8px;
  border: 1px solid var(--glass-border);
  border-radius: var(--radius);
  /* 展开态域容器：玻璃卡片（半透明底 + 模糊 + 上沿高光 + 柔和投影） */
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  overflow: hidden;
}
.domain--open .cat--domain {
  margin: 0;
  /* 容器已经有整圈描边，标题行只保留左侧那道分类色相条 */
  border: 0;
  border-left: 3px solid var(--c-primary);
  border-bottom: 1px solid var(--c-border);
  border-radius: 0;
  box-shadow: none;
  background: transparent;
}
/* 分类网格缩进在容器内：左右 8px，底部 8px（顶部由标题行的分隔线给出） */
.domain--open .list.list--cats {
  padding: 8px;
}
/**
 * 展开控件的外层：只负责 90° 旋转，箭头本体是 `NavChevron` 组件。
 *
 * 类名叫 `cat__toggle` 而不是 `cat__chev`：这个 span 里**没有任何箭头绘制**，
 * 它只是一个旋转容器。`cat__chev` 是被删掉的那套手写箭头样式名，
 * `tests/navChevron.test.js` 守着它不许复活 —— 那条守卫是对的，不该绕过，
 * 所以这里换个语义准确的类名，而不是去改测试。
 *
 * 颜色、圆底、尺寸全部由组件决定，这里只有布局与旋转两条。
 * `inline-flex` 必须写：`<span>` 是行内元素，直接包一个 24px 圆块会撑歪基线。
 */
.cat__toggle {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.16s ease;
}
.cat__toggle--open {
  transform: rotate(90deg);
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
  border: 1px solid var(--glass-border);
  border-left: 3px solid var(--cat-color, var(--c-primary));
  /* 分类卡片：与题库 / 收藏同一套液态玻璃 */
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  cursor: pointer;
}

/* 按下时整格给一层底色，补上「这里有反应」的确认（与卡片外框共存） */
.cat:active {
  background: var(--glass-bg-strong);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .domain--open,
  .cat {
    background: var(--c-card);
  }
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
  background: var(--glass-bg-strong);
  background: color-mix(in srgb, var(--cat-color, var(--c-primary)) 14%, var(--glass-bg));
  color: var(--cat-color, var(--c-primary));
  /* 字号与分类名一致（12.5px），两边视觉重量对齐 */
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/*
 * 右侧箭头由 `components/NavChevron.vue` 提供（24px 淡色圆底 + 主色 chevron）。
 *
 * 早先这里是一条 `.cat__chev`（16px 裸 chevron、`--c-text-3` 灰）——
 * 用户原话「我的收藏和错题本这个箭头都很丑」。裸线那版的问题不是线条
 * 本身，而是它和首页入口卡的箭头**同一功能两种画法**，且这版明显更弱：
 * 灰线在深色卡片上几乎看不见，也不像可点。
 * 收到组件里之后，样式随组件走，这里不再留死样式。
 */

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
