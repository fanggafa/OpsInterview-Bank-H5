<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { CAREER_PATHS, TIER, TIER_LABEL, careerPathById, careerStats } from '@/utils/careerPath'
import { formatPercent } from '@/utils/format'

/**
 * 岗位方向专题（roadmap #11）。
 *
 * 两种形态共用一个路由：
 * - `/career`            → 列表（五个方向 + 各自的必考题量与我的进度）
 * - `/career?id=sre`     → 某方向的详情（必考/加分分类清单 + 缺口排序）
 *
 * 为什么用 query 而不是 `/career/:id` 子路由：这两个形态共享同一套
 * 「读完题库 → 算统计」的准备逻辑，拆两个路由只会把这段逻辑复制两遍。
 * 用 query 还能天然支持「从列表点进详情再后退」的浏览器行为。
 */

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const study = useStudyStore()

const activeId = computed(() => (typeof route.query.id === 'string' ? route.query.id : ''))
const activePath = computed(() => careerPathById(activeId.value))

/** 该题是否刷过（复习赛 / 普通刷题 / 每日一题都写同一份记录） */
const isReviewed = (id) => (study.recordOf(id)?.times || 0) > 0

/**
 * 取某题的作答记录，供 `careerStats` 算分类正确率。
 *
 * 用 `recordOf` 而不是直接摸 `study.records`：那里存的是**归一化前**的
 * 原始对象，而 `recordOf` 走的是同一套 `normalizeRecord`，
 * 老数据缺 `right` / `wrong` 时才能按 `times` + `status` 反推补上。
 * 直接用原始记录会让老用户的所有分类正确率显示成「没测过」。
 */
const recordOf = (id) => study.recordOf(id)

/** 列表页数据：每个方向的总体进度 */
const overview = computed(() =>
  CAREER_PATHS.map((path) => ({
    path,
    stats: careerStats(path, bank.questions, isReviewed, recordOf),
  }))
)

/** 详情页数据 */
const detail = computed(() =>
  activePath.value ? careerStats(activePath.value, bank.questions, isReviewed, recordOf) : null
)

/**
 * 详情页分「必考」「加分」两段。
 *
 * 为什么不合成一个列表加标签：两段的**行动含义**不同 ——
 * 必考是「没刷完就不该去面试」，加分是「刷完再看」。混在一起
 * 用户还得逐行看标签才知道该先做哪个，那就失去分档的意义了。
 */
const coreGaps = computed(() => (detail.value ? detail.value.gaps.filter((g) => g.tier === TIER.CORE) : []))
const plusGaps = computed(() => (detail.value ? detail.value.gaps.filter((g) => g.tier === TIER.PLUS) : []))

/**
 * 覆盖率文案。
 *
 * `rate` 为 null 表示「这个岗位在题库里没有对应题目」（不该发生，
 * 但空题库、数据加载失败时会），显示「暂无」而不是「0%」——
 * 后者看起来像「一题都没刷」。
 *
 * 注意 `rate` 是 **0–100** 的整数（`careerStats` 用 `ratio()` 算的，
 * 与 `studyStore.progressRate` 同一口径），`formatPercent` 直接吃这个值。
 * 早先 `careerStats` 返回 0–1，喂进来会显示成「1%」——
 * `tests/careerPath.test.js` 有一条守卫钉住这个口径。
 */
function rateText(rate) {
  return rate === null ? '暂无' : formatPercent(rate)
}

/** 进度条宽度：rate 已是 0–100，直接当百分比用 */
function barWidth(rate) {
  return `${rate === null ? 0 : Math.min(100, Math.max(0, rate))}%`
}

/** 点某个方向 → 进详情 */
function openPath(id) {
  router.push({ path: '/career', query: { id } })
}

/**
 * 页头的返回目标：**列表态回「我的」，详情态回列表**。
 *
 * ## 为什么按状态切换（2026-12 用户反馈）
 *
 * 原先页头固定 `back-to="/me"`，于是详情页顶部同时存在两个「返回」：
 * 页头那个箭头（回「我的」）和内容区那个「← 全部方向」（回列表）。
 * 截图里两个箭头上下挨着，用户的原话是「上面都有返回箭头了，这个是多余的」。
 *
 * 问题不是哪个按钮多余，而是页头那个**回错了层级** ——
 * 用户身在「岗位方向 / SRE 运维」这个详情页，返回的下一站是列表，
 * 不是跨越两级直接回「我的」。让页头接管后退语义后，
 * 内容区那个按钮就没有存在意义了。
 *
 * 交给 `AppHeader` 的 `resolveBackAction` 处理，而不是自己写 `replace`：
 * 它会先看 `history.state.back` —— 来路确实就是列表时才真退一步
 * （不留副本），否则 replace 补位（分享/冷启动进来也能动）。
 * 那套判定连同「赛博鬼打墙」的来龙去脉都在 `utils/backNavigation.js` 里，
 * 本页重复实现一遍只会漂移。
 */
const headerBackTo = computed(() => (activePath.value ? '/career' : '/me'))

/** 点某分类的「去练」→ 进该分类的刷题队列 */
function practiceCategory(category) {
  router.push({ path: '/practice', query: { category, studyMode: 'practice' } })
}

/**
 * 低正确率要标红，让人一眼看到「这块我一直在错」。
 *
 * 阈值 60：选择题四选一，纯蒙也有 25%，60% 已经不叫「掌握」了。
 * 只在样本足够（`accuracy !== null`）时才判断，否则会把
 * 「刚刷 3 题错了 2 题」也标成危险。
 *
 * **只染正确率那一段，不染整行**：早先整行 `.cat__num` 一起变红，
 * 截图里「6 / 150 · 还剩 144」也成了红色，读起来像「这 150 题出问题了」。
 * 覆盖率本身没有好坏，它只是进度。
 */
function isWeakAccuracy(g) {
  return g.accuracy !== null && g.accuracy < 60
}
</script>

<template>
  <div class="page">
    <AppHeader :title="activePath ? activePath.name : '岗位方向'" :back="true" :back-to="headerBackTo" />

    <!-- ========== 列表 ========== -->
    <template v-if="!activePath">
      <p class="lead">
        「运维」在 2026 年已经不是一个岗位，而是一族岗位。选一个方向，
        看看它要求哪些分类、你还差多少。
      </p>

      <div class="paths">
        <button v-for="item in overview" :key="item.path.id" class="path" @click="openPath(item.path.id)">
          <div class="path__head">
            <span class="path__name">{{ item.path.name }}</span>
            <span class="path__rate">{{ rateText(item.stats.total.rate) }}</span>
          </div>
          <p class="path__tagline">{{ item.path.tagline }}</p>
          <div class="path__bar" role="img" :aria-label="`已刷 ${item.stats.total.done} / ${item.stats.total.total} 题`">
            <span class="path__bar-fill" :style="{ width: barWidth(item.stats.total.rate) }" />
          </div>
          <p class="path__meta">
            必考 {{ item.stats.core.total }} 题（还剩 {{ item.stats.core.left }}）
            · 加分 {{ item.stats.plus.total }} 题
          </p>
        </button>
      </div>
    </template>

    <!-- ========== 详情 ========== -->
    <template v-else>
      <!--
        「← 全部方向」按钮 2026-12 删除：页头返回箭头已按状态指向列表
        （见 `headerBackTo`），内容区再来一个就是同一个动作在一屏里出现两次。
        用户截图指出「上面都有返回箭头了，这个是多余的」。
      -->

      <section class="hero">
        <h2 class="hero__name">{{ activePath.name }}</h2>
        <p class="hero__tagline">{{ activePath.tagline }}</p>
        <ul class="hero__focus">
          <li v-for="f in activePath.focus" :key="f">{{ f }}</li>
        </ul>

        <div class="hero__stats">
          <div class="stat">
            <span class="stat__num">{{ detail.core.total }}</span>
            <span class="stat__label">必考题</span>
          </div>
          <div class="stat" :class="{ 'stat--warn': detail.core.done > 0 && detail.core.left > 0 }">
            <span class="stat__num">{{ detail.core.left }}</span>
            <span class="stat__label">必考未刷</span>
          </div>
          <div class="stat">
            <span class="stat__num">{{ rateText(detail.total.rate) }}</span>
            <span class="stat__label">整体覆盖</span>
          </div>
        </div>
      </section>

      <EmptyState
        v-if="!detail.total.total"
        title="题库里没有对应题目"
        desc="这个方向引用的分类在当前题库里都是空的，可能是数据没加载完。"
      />

      <template v-else>
        <!--
          必考放在前面，且**不做折叠**：这一段的定位是「没刷完就不该去面试」，
          藏起来等于把最重要的信息藏起来。加分可以短一点。
        -->
        <section class="group">
          <h3 class="group__title">
            <span class="tier tier--core">{{ TIER_LABEL.core }}</span>
            <span class="group__hint">必须拿下 · {{ coreGaps.length }} 个分类</span>
          </h3>
          <ul class="cats">
            <li v-for="g in coreGaps" :key="g.category" class="cat">
              <button class="cat__main" @click="practiceCategory(g.category)">
                <span class="cat__name">{{ g.category }}</span>
                <span class="cat__num">
                  <template v-if="g.left">{{ g.done }} / {{ g.total }} · 还剩 {{ g.left }}</template>
                  <template v-else>已刷完 {{ g.total }} 题</template>
                  <span
                    v-if="g.accuracy !== null"
                    class="cat__acc"
                    :class="{ 'cat__acc--weak': isWeakAccuracy(g) }"
                  > · 正确率 {{ formatPercent(g.accuracy) }}</span>
                </span>
              </button>
              <div class="cat__bar" role="img" :aria-label="`已刷 ${g.done} / ${g.total} 题`">
                <span class="cat__bar-fill" :style="{ width: `${(g.done / g.total) * 100}%` }" />
              </div>
            </li>
          </ul>
        </section>

        <section v-if="plusGaps.length" class="group">
          <h3 class="group__title">
            <span class="tier tier--plus">{{ TIER_LABEL.plus }}</span>
            <span class="group__hint">有余力再补 · {{ plusGaps.length }} 个分类</span>
          </h3>
          <ul class="cats">
            <li v-for="g in plusGaps" :key="g.category" class="cat">
              <button class="cat__main" @click="practiceCategory(g.category)">
                <span class="cat__name">{{ g.category }}</span>
                <span class="cat__num">
                  <template v-if="g.left">{{ g.done }} / {{ g.total }} · 还剩 {{ g.left }}</template>
                  <template v-else>已刷完 {{ g.total }} 题</template>
                  <span
                    v-if="g.accuracy !== null"
                    class="cat__acc"
                    :class="{ 'cat__acc--weak': isWeakAccuracy(g) }"
                  > · 正确率 {{ formatPercent(g.accuracy) }}</span>
                </span>
              </button>
              <div class="cat__bar" role="img" :aria-label="`已刷 ${g.done} / ${g.total} 题`">
                <span class="cat__bar-fill" :style="{ width: `${(g.done / g.total) * 100}%` }" />
              </div>
            </li>
          </ul>
        </section>

        <p class="foot">
          分档依据是 roadmap §2.2 的各岗位能力要求，不是按题量平均分的。
          「必考」表示面试一定会问，答不上来直接出局。
        </p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.lead {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-text-2);
}

/* ---------- 列表 ---------- */
.paths {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.path {
  display: block;
  width: 100%;
  padding: 14px;
  text-align: left;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  cursor: pointer;
}

.path:active {
  opacity: 0.75;
}

.path__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.path__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--c-text);
}

.path__rate {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary);
}

.path__tagline {
  margin: 4px 0 10px;
  font-size: 12px;
  color: var(--c-text-2);
}

.path__bar,
.cat__bar {
  height: 5px;
  border-radius: 3px;
  background: var(--glass-bg-strong);
  overflow: hidden;
}

.path__bar-fill,
.cat__bar-fill {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: var(--c-primary);
  transition: width 0.25s ease;
}

.path__meta {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--c-text-2);
}

/* ---------- 详情 ---------- */
/*
 * `.back-link` 2026-12 删除：那个「← 全部方向」按钮已移除
 * （返回动作交给页头箭头，见 `headerBackTo`），类名不再有元素使用。
 */

.hero {
  padding: 16px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}

.hero__name {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--c-text);
}

.hero__tagline {
  margin: 4px 0 10px;
  font-size: 13px;
  color: var(--c-text-2);
}

.hero__focus {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;
}

.hero__focus li {
  padding: 3px 9px;
  font-size: 12px;
  color: var(--c-primary);
  background: var(--c-primary-weak);
  border-radius: 20px;
}

.hero__stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--c-border);
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: center;
}

.stat__num {
  font-size: 18px;
  font-weight: 700;
  color: var(--c-text);
}

.stat__label {
  font-size: 11px;
  color: var(--c-text-2);
}

/* 必考未刷：用警示色，这是本页唯一「需要行动」的数字 */
.stat--warn .stat__num {
  color: var(--c-danger);
}

/**
 * 但「一题都没开始」不算警示（2026-12 改）。
 *
 * 刚进页面的新人，必考未刷 = 全部必考题，567 这个数字原本是刺眼的红色，
 * 而它描述的其实是**正常起点**，不是「你落后了」。红色留给
 * 「已经开始、但还没刷完」——那才是真的需要继续行动的状态。
 *
 * 「刷完了」（left = 0）也不标红，此时这个格子显示 0，数字本身说明一切。
 */

.group {
  margin-top: 18px;
}

.group__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
}

.tier {
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
}

.tier--core {
  color: #fff;
  background: var(--c-primary);
}

.tier--plus {
  color: var(--c-text-2);
  background: var(--glass-bg-strong);
}

.group__hint {
  font-weight: 400;
  color: var(--c-text-2);
}

.cats {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cat {
  padding: 10px 12px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-sm);
}

.cat__main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 0 0 8px;
  text-align: left;
  background: none;
  border: none;
  cursor: pointer;
}

.cat__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--c-text);
}

.cat__num {
  font-size: 12px;
  color: var(--c-text-2);
  /* 内容变长了（多了「正确率 62%」那段），窄屏上宁可换行也不要撑破卡片 */
  text-align: right;
}

/**
 * 正确率那一段。
 *
 * 单独包一层 `<span>` 而不是整行染色 —— 覆盖率（「6 / 150 · 还剩 144」）
 * 只是进度、没有好坏，染成红色会让人以为题量出了问题。
 * 颜色只加在真正表示「做得对不对」的那三个字上。
 */
.cat__acc {
  /*
   * 分隔符 `·` 写在上面的模板文本里（前面带一个空格），
   * 这里不再加 margin —— 两者都加会变成「还剩 144 ·  正确率」两个空格。
   */
}

/**
 * 正确率偏低（< 60%）时标红。
 *
 * 用 `--c-danger` 而不是加图标 / 加背景：这一行已经有两个数字，
 * 再加视觉元素会把 `.cat` 那 10px 内边距填满，反而看不清数字。
 * 只改颜色，视线扫下来时低正确率的行自己会浮出来。
 */
.cat__acc--weak {
  color: var(--c-danger);
  font-weight: 600;
}

.foot {
  margin: 18px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-text-3);
}
</style>
