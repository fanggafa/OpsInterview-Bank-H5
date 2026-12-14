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
import { PAGE_SIZE, categoryColor } from '@/utils/constants'
import { pageMeta, paginate } from '@/utils/paginate'
import { groupByCategory } from '@/utils/groupByCategory'
import { scrollToTop } from '@/utils/scroll'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const study = useStudyStore()

/** 错误态文案（含重试退避冷却提示） */
const retryHint = computed(() => buildRetryHint(bank))

const page = ref(1)

onMounted(() => bank.loadIndex().catch(() => {}))

/** 收藏列表：按收藏时间倒序（store 已处理） */
const list = computed(() => study.favoriteList)

/**
 * 按分类分组。
 *
 * 用户反馈「收藏都没分类」—— 平铺一长串，想复习某一类只能一页页翻。
 * 这里先把同一分类的题聚成一组（组顺序复用 `CATEGORIES` 的业务优先级）。
 *
 * 分组，并给每组算出「全局起始序号」—— 这样跨组的编号是连续的（1、2、3…），
 * 不会每组都从 1 开始。用 reduce 一次算完，避免再写一层嵌套循环。
 */
const groups = computed(() => {
  let acc = 0
  return groupByCategory(list.value).map((g, i) => {
    const startIndex = acc
    acc += g.count
    return { ...g, key: i, startIndex }
  })
})

/**
 * 汇总视图的分类顺序：**按收藏数从多到少**（与错题本一致）。
 *
 * 早先这里是「4 个分类一页」的分组分页，翻页才看得到后面的分类。
 * 收藏的分类数与错题本同理 —— 通常只有十几个，一屏能看完，
 * 分页反而让人以为「分类只有这些」。于是去掉分页，改成按数量排序：
 * 收藏最多的先浮上来，剩下的往下排，一眼看到全貌。
 *
 * 并列时**保持 `CATEGORIES` 的业务顺序**，不按字母重排。
 * 实现上不依赖 `sort` 的稳定性（旧引擎不保证）：先把原下标记下来，
 * 并列时按原下标比 —— 效果等同于稳定排序，但显式可见。
 */
const summaryGroups = computed(() =>
  groups.value
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.count - a.g.count || a.i - b.i)
    .map(({ g }) => g),
)

/**
 * 当前查看的分类（`?category=` 给定）—— 与错题本同一套两视图结构：
 * - 不带 category → **分类汇总**（每分类一行：分类色圆点 / 名称 / 收藏数 /「查看」）
 * - 带 category   → 该分类的**题目明细**
 */
const activeCategory = computed(() => route.query.category || '')
const inCategory = computed(() => !!activeCategory.value)

/** 当前分类下的收藏（保持收藏时间倒序） */
const categoryList = computed(() => {
  if (!activeCategory.value) return list.value
  return list.value.filter((q) => q.category === activeCategory.value)
})

/**
 * 明细视图的分页元信息。
 *
 * `visible: true` —— 与题库页的唯一差别（与错题本同款）：
 * 题库页只有超过一页才显示分页条，因为题库几百题永远有页码；
 * 而收藏的某个分类常常只有 1~3 题，分页条一隐藏，
 * 页面上就再也不出现「共 N 题」这个数字了（顶部那行统计只能再由它承担）。
 * 所以这里强制显示：一页时它就是一条「第 1 / 1 页 · 共 3 题」的信息栏，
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
const detailList = computed(() => paginate(categoryList.value, detailMeta.value.page, PAGE_SIZE))
const detailStartIndex = computed(() => (detailMeta.value.page - 1) * PAGE_SIZE)

/**
 * 进入某一分类的明细。
 *
 * `replace`：汇总 ↔ 明细是**同一页的两种视图**（共用 `/favorites`，
 * 靠 `?category=` 区分），不是「进入下一层」。用 `push` 的话
 * 进分类、返回、再进分类，历史里会一条条攒下重复的 `/favorites`，
 * 浏览器后退时就会在同一个页面上反复弹（用户反馈的「赛博鬼打墙」）。
 */
function openCategory(category) {
  page.value = 1
  router.replace({ path: '/favorites', query: { category } })
}

/**
 * 页头标题：明细视图把分类名写进标题（「我的收藏 · 网络基础」）。
 *
 * 早先正文里还有一行「‹ 网络基础 共 1 题」，页头再加一个返回箭头 ——
 * 一屏出现两个返回箭头，用户第一反应是「为什么有两个返回」。
 * 现在靠标题表达「在哪一类」，箭头只留页头那一个。
 */
const headerTitle = computed(() =>
  inCategory.value ? `我的收藏 · ${activeCategory.value}` : '我的收藏',
)

/** 页头返回目标：明细 → 汇总（当前路由），汇总 → 首页 */
const headerBackTo = computed(() => (inCategory.value ? '/favorites' : '/'))

function changePage(next) {
  page.value = next
  scrollToTop()
}

/**
 * `maxGroupCount` / `toneOf` 随进度条一起删除了。
 *
 * 汇总行现在是**单行纯文字**（与错题本一致），这一页不再需要任何比例计算 ——
 * 早先的进度条以「收藏最多的分类」为满格，分母跟着最大值浮动，
 * 而右侧本来就写着数字，条只是把同一个数再画一遍。
 */

/** 取消收藏后总量减少，页码可能越界 */
watch(detailMeta, (m) => {
  if (m.page !== page.value) page.value = m.page
})

/**
 * 「清空收藏」只放在设置页，**本页不再提供**。
 *
 * 早先右上角有个「全部取消」，但它紧贴列表、又是破坏性操作，很容易误触；
 * 而设置页本来就有「清空数据」的统一入口（含二次确认）。两处都放 = 多一个误触点。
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
        variant="favorites"
        title="还没有收藏"
        desc="在题目卡片或详情页点击星标，就会出现在这里，方便反复看。"
        action="去题库"
        @action="router.push('/bank')"
      />

      <!-- ========== 明细视图：某个分类下的收藏 ========== -->
      <template v-else-if="inCategory">
        <!--
          顶部原来有一行「共 N 题」，已删除（与错题本一致）。

          它和底部分页条的信息重复：分页条自己就写着
          「第 x / y 页 · 显示 a–b，共 N 题」，页数和总量都齐了。
          现在总量只在分页条上出现一次。

          分页条本身在「不足一页」时也会显示（见 `detailMeta` 的 `visible: true`），
          所以不会出现「删掉顶部计数后页面上没有任何总量」的空档。
        -->

        <ul class="list">
          <li v-for="(q, i) in detailList" :key="q.id">
            <!-- scope/category 让详情页的左右滑动只在本批题内切，不会串到别的分类 -->
            <QuestionCard
              :question="q"
              :index="detailStartIndex + i + 1"
              from="/favorites"
              scope="favorites"
              :category="activeCategory"
            />
          </li>
        </ul>

        <Pagination :meta="detailMeta" unit="题" @change="changePage" />
      </template>

      <!-- ========== 汇总视图：每个分类一行，右侧「查看」进明细 ========== -->
      <template v-else>
        <!--
          统计条（2026-12 改版）。
          早先是「共 <大号金色 288> 道收藏 · 32 个分类」一行裸文字：
          数字跳级到 15px、其余 13px，中间用「·」串起来，看起来像半句话断在页面上。
          现在是一条浅底胶囊：两个数字各自配单位词，中间用竖线分隔，
          视觉上成为一个「统计条」而不是一句没说完的话。
        -->
        <p class="stats">
          <span class="stats__item"><strong>{{ list.length }}</strong> 道收藏</span>
          <span class="stats__sep" aria-hidden="true" />
          <span class="stats__item"><strong>{{ summaryGroups.length }}</strong> 个分类</span>
        </p>

        <!--
          两列网格（2026-12 改）。早先是「一行一个分类」的单列长列表：
          32 个分类 = 32 行 × 40px ≈ 1623px，移动端要滑 2 屏多，
          分类越多滑得越久 —— 用户反馈「高度太高，滑动成本太高」。

          改成两列后行数减半、高度减半（实测 1623px → 706px，正好一屏）。
          一格只放「圆点 / 名称 / 数字 / 箭头」，去掉「查看」按钮 ——
          两列里横向空间只有一半，按钮会把分类名挤掉；改成整格可点，
          移动端本来也更好点。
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
/* ---------- 分类汇总（与错题本 `WrongView` 同款两列网格） ---------- */
/**
 * 两列网格（2026-12）。
 *
 * 早先是单列「一行一个分类」，32 个分类 ≈ 1623px，移动端滑 2 屏多。
 * 两列后行数减半、整页高度减半（实测 1623px → 706px，正好一屏）。
 *
 * **选择器必须是 `.list.list--cats`（0,2,0）**：
 * 文件末尾的 `.list` 规则带 `display: flex; flex-direction: column`，
 * 同特异性下它更靠后，会把网格整个覆盖回单列 —— 这个坑踩过一次，
 * 而且只在浏览器里量高度才看得出来，测试完全测不到。
 *
 * `minmax(0, 1fr)` 而不是 `1fr`：`1fr` 的最小值是 `auto`，
 * 长分类名（如 `iptables/firewalld`）会把列撑宽、顶破网格 ——
 * 加 `minmax(0, …)` 才能让下面的 `text-overflow: ellipsis` 生效。
 *
 * **2026-12：外框改成「每格一张独立卡片」**，与刷题页分类选择器
 * （`PracticeView` 的 `.cat-chip`）统一。用户看完那边直接要求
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

/* 圆点：与分类名同色，构成「这一行属于哪一类」的一组标记 */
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
 * 分类名用**分类色**（不再是正文色）。
 *
 * 去掉进度条后，若名称退回正文色，整行就只剩一个数字有色 ——
 * 扫视时反而找不到「这是哪一类」的锚点。
 */
.cat__name {
  flex: 1;
  min-width: 0;
  /* 12.5px：两列后每格只有 182px，13px 时最长的 `iptables/firewalld` 差 2px 被截 */
  font-size: 12.5px;
  font-weight: 600;
  /*
   * 正常文本色，不是分类色。
   *
   * 曾经写的是 var(--cat-color)：整格从圆点到名字到数字全是同一个色相，
   * 扫一眼分不清「哪个是标识、哪个是要读的字」。12 个分类色里
   * 还有几个偏亮（黄、青），作为 12.5px 正文长时间看会累。
   *
   * 现在分类色只留在三个真正的标识位上：圆点、左侧竖条、数字胶囊。
   * 名字回到正常文本色，与刷题页分类弹窗（.cat-chip__name 用 --c-text）一致。
   */
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 0;
}

/**
 * 收藏数：分类色数字 + **淡色底框**（与错题本同款）。
 *
 * 只写一个裸数字时，它孤零零挂在行右侧，看起来像浮在布局外的一截。
 * 给它一个浅底胶囊之后，数字成为**行内的一个实体**：
 * 左边缘有了明确的起点，右侧与「查看」之间也自然分开了两组东西。
 *
 * 高度必须与「查看」严格一致：两个胶囊并排，差 2~3px 会非常刺眼。
 * 靠 padding 各自凑是凑不齐的（两边字号不同），所以共用 `--cat-pill-h`。
 *
 * 底色用 `color-mix` 把分类色按 14% 混进卡片底色 ——
 * 分类色本身是一个 12 色相变量（`--hue-0` … `--hue-11`），
 * 不能直接加透明度当背景（那是另一个色相）。
 * 兜底：不支持 `color-mix` 时退回 `--c-bg`，数字本身还是分类色。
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
  /* 与分类名一致，两边视觉重量对齐 */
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

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
}
/**
 * 统计条（2026-12 改版）。
 *
 * 早先是「共 <15px 金色 288> 道收藏 · 32 个分类」一行裸文字：
 * 数字比正文大两号、其余 13px，中间用「·」串起来，
 * 截图里看着像半句话断在页面上（用户原话「现在展示的好丑」）。
 *
 * 现在做成一条**浅底胶囊**：两个数字各自紧贴自己的单位词，
 * 中间用一条 1px 竖线分隔 —— 视觉上成为一个完整的统计条，
 * 而不是一串用圆点拼起来的碎片。
 *
 * 数字只比正文大 1px（14 vs 13）：早先 15 vs 13 的跳级太抢眼，
 * 而这行本来就是次要信息，不该比分类名更醒目。
 */
.stats {
  /*
    居中但不拉满：`width: fit-content` + `margin: 0 auto`。
    直接用 `display: flex` 会让它撑满整行，变成一条通栏横条，
    和「只有两个数字」的内容量不匹配。
    （错题本 `WrongView` 是同一条规则，两页必须一致。）
  */
  display: flex;
  width: fit-content;
  align-items: center;
  /* 顶部 12px：原来上边距是 0，胶囊紧贴页头，看着像被压住了。
     下 16px 而不是错题本的 14px：这一页统计条下面直接就是卡片，
     没有 `.rule` 那行文字过渡，留白要更大一点才不贴。 */
  margin: 12px auto 16px;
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
  /* 收藏页用金色（错题本是红色），两页配色各自保留 */
  color: var(--c-warning);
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
