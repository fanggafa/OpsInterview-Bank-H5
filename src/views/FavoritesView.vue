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

function openCategory(category) {
  page.value = 1
  router.push({ path: '/favorites', query: { category } })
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
        <p class="head__count">
          共 <strong>{{ list.length }}</strong> 道收藏 · {{ summaryGroups.length }} 个分类
        </p>

        <!--
          一行一个分类：分类色圆点 + 分类名（分类色）+ 收藏数（分类色）+「查看」。
          与错题本同款单行布局，整行纯信息展示（不可点），唯一操作是右侧「查看」。

          收藏数用分类色（与错题本同一套单行布局），分类色由 `--cat-color` 提供。
          两页的结构一致，但配色各自保留（收藏金 / 错题红）。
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
/* ---------- 分类汇总（与错题本 `WrongView` 同款单行布局） ---------- */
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
 * 行高：上下各 12px 显得空旷，收到 7px ——
 * 单行内容只有 13.5px 文字、且有 26px 高的胶囊撑住行盒，
 * 7px 上下留白已经足够不拥挤。
 *
 * `--cat-pill-h` 是行内两个胶囊（收藏数 / 查看）共用的高度，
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

/* 圆点：与分类名同色，构成「这一行属于哪一类」的一组标记 */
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
 * 分类名用**分类色**（不再是正文色）。
 *
 * 去掉进度条后，若名称退回正文色，整行就只剩一个数字有色 ——
 * 扫视时反而找不到「这是哪一类」的锚点。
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
  /* 与「查看」共用的胶囊高度 */
  height: var(--cat-pill-h);
  min-width: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /*
    右边这段间距是「把数字往左挪」的关键：
    `.cat__name` 是 `flex: 1`，会把后续元素整体顶到最右；
    「查看」固定在最右，所以给数字右边留的这段空隙有多大，它就向左收多少。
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
    与收藏数的胶囊共用 `--cat-pill-h`，保证严格等高。
    margin-right 也不留 —— 行的右内边距已给足，两处都留会叠成 24px。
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
 * 下边距 16px：原来没有下边距，文字紧贴下面的分类卡片，
 * 卡片顶边看起来像被文字压着（截图里就是这个症状）。
 *
 * 明细视图原来也有一个 `.head__count--detail`，2026-12 随那行「共 N 题」
 * 一起删掉了（与错题本一致）—— 那个数字现在由分页条承担。
 */
.head__count {
  margin: 0 0 16px;
  font-size: 13px;
  color: var(--c-text-2);
}
.head__count strong {
  /* 收藏页仍是金色（错题本是红色），两页配色各自保留，不为对齐而统一 */
  color: var(--c-warning);
  font-size: 15px;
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
