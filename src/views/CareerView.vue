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

/** 列表页数据：每个方向的总体进度 */
const overview = computed(() =>
  CAREER_PATHS.map((path) => ({
    path,
    stats: careerStats(path, bank.questions, isReviewed),
  }))
)

/** 详情页数据 */
const detail = computed(() =>
  activePath.value ? careerStats(activePath.value, bank.questions, isReviewed) : null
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
 * 从详情返回列表。
 *
 * ## 为什么用 replace 而不是 push
 *
 * 踩过（2026-12 排查「返回一下跳到别的页面」时发现）：这里早先是
 * `router.push('/career')`，于是「进详情 → 返回列表」每次都**多压一层**。
 * 实测：列表 len=3 → 详情A len=4 → 返回 len=5 → 详情B len=6 → 返回 len=7。
 * 此时按浏览器后退，会先弹回**详情B、再弹回详情A** —— 用户点的是「返回」，
 * 却在一个已经离开的详情页之间打转，正是 backNavigation.js 里
 * 记着的那种「赛博鬼打墙」。
 *
 * 返回列表是**同级回退**，不是进入新页面，不该留副本。
 * 也不能直接 `router.back()`：详情页可能被直接分享/冷启动，那时
 * `history.state.back` 为 null，back() 什么都不做（按钮看起来坏了）。
 * replace 两头都照顾到：原地换成列表，且不新增历史。
 */
function backToList() {
  router.replace('/career')
}

/** 点某分类的「去练」→ 进该分类的刷题队列 */
function practiceCategory(category) {
  router.push({ path: '/practice', query: { category, studyMode: 'practice' } })
}
</script>

<template>
  <div class="page">
    <AppHeader :title="activePath ? activePath.name : '岗位方向'" :back="true" back-to="/me" />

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
      <button class="back-link" @click="backToList">← 全部方向</button>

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
          <div class="stat stat--warn">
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
.back-link {
  margin-bottom: 10px;
  padding: 0;
  font-size: 13px;
  color: var(--c-text-2);
  background: none;
  border: none;
  cursor: pointer;
}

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
  white-space: nowrap;
}

.foot {
  margin: 18px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-text-3);
}
</style>
