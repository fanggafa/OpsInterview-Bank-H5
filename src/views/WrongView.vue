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
  set: (v) => router.push({ path: '/wrong', query: { ...route.query, page: v } }),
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

function openCategory(category) {
  page.value = 1
  router.push({ path: '/wrong', query: { category } })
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
        <p class="head__count">
          共 <strong>{{ list.length }}</strong> 道错题 · {{ summaryGroups.length }} 个分类
        </p>

        <p class="rule">
          连对 {{ clearStreak }} 次自动移出 · 任意方式刷到都算
        </p>

        <!--
          一行一个分类：分类色圆点 + 分类名（分类色）+ 错题数（分类色）+「查看」。
          整行是纯信息展示（不可点），唯一操作是右侧「查看」。
        -->
        <ul class="list list--cats">
          <li
            v-for="g in summaryGroups"
            :key="g.category"
            class="cat"
            :style="{ '--cat-color': categoryColor(g.category) }"
          >
            <span class="cat__dot" aria-hidden="true" />
            <span class="cat__name">{{ g.category }}</span>
            <span class="cat__count">{{ g.count }}</span>
            <button class="cat__act" @click="openCategory(g.category)">查看</button>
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
 * 统计文字（仅汇总视图用）。
 *
 * 下边距 6px 而不是 0：下面紧跟 `.rule`（它自己带 16px 下边距）。
 *
 * 明细视图原来也有一个 `.head__count--detail`（`margin: 10px 0 16px`），
 * 2026-12 随那行「共 N 题」一起删掉了 —— 那个数字现在由分页条承担。
 */
.head__count {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--c-text-2);
}
.head__count strong {
  color: var(--c-danger);
  font-size: 15px;
}

/* 规则说明：把「怎么才会移出」写在列表前，省得用户猜 */
.rule {
  margin: 6px 0 16px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--c-text-3);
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

/* ---------- 分类汇总（与「薄弱分类」页同款） ---------- */
.list--cats {
  gap: 0;
  border-radius: var(--radius);
  background: var(--c-card);
  border: 1px solid var(--c-border);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

/**
 * 一行一个分类。单行布局：圆点 / 名称 / 数字 / 按钮 直接是 `.cat` 的 flex 子项。
 *
 * 行高：上下各 12px 显得空旷（23 行要滚很久），收到 7px ——
 * 单行内容只有 13.5px 文字、且有 26px 高的胶囊撑住行盒，
 * 7px 上下留白已经足够不拥挤。
 *
 * `--cat-pill-h` 是行内两个胶囊（错题数 / 查看）共用的高度，
 * 定义在行上、两边各自引用，保证严格等高。
 */
.cat {
  --cat-pill-h: 26px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px 7px 14px;
  border-top: 1px solid var(--c-border);
}
.cat:first-child {
  border-top: 0;
}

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
  /* 圆点小，与 13.5px 的文字基线对齐时略偏上，往下压 1px */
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
  font-size: 13.5px;
  font-weight: 600;
  color: var(--cat-color, var(--c-text));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  /* 名称不顶满：留一点余白，数字才不会被推到最右边去 */
  margin-right: 4px;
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
 * 与 `.cat__act` 共用 `--cat-pill-h`，从根上保证等高。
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
  /* 与「查看」共用的胶囊高度 */
  height: var(--cat-pill-h);
  min-width: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /*
    右边这块间距是「把数字往左挪」的关键：
    `.cat__name` 是 `flex: 1`，会把后续元素整体顶到最右；
    「查看」固定在最右，所以给数字右边留的这段空隙有多大，
    它就向左收多少 —— 10px 时仍嫌靠右，加到 22px。
  */
  margin-right: 22px;
  padding: 0 8px;
  border-radius: var(--cat-pill-h);
  background: var(--c-bg);
  background: color-mix(in srgb, var(--cat-color, var(--c-primary)) 14%, var(--c-card));
  color: var(--cat-color, var(--c-primary));
  /* 字号与分类名一致（13.5px），两边视觉重量对齐 */
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 「查看」：明确文字胶囊，不用难懂的小图标 */
.cat__act {
  flex-shrink: 0;
  /*
    与错题数的胶囊共用 `--cat-pill-h`：两个并排的胶囊必须严格等高，
    各自靠 padding 凑会因为字号不同（13 / 12）差出 2~3px。
    margin-right 也去掉了 —— 行的右内边距已给足，两处都留会叠成 24px。
  */
  height: var(--cat-pill-h);
  display: inline-flex;
  align-items: center;
  padding: 0 11px;
  border-radius: var(--cat-pill-h);
  background: var(--c-primary-weak);
  color: var(--c-primary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}
.cat__act:active {
  opacity: 0.7;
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
