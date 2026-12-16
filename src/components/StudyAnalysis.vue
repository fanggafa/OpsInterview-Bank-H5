<script setup>
import { computed, ref } from 'vue'
import { useStudyStore } from '@/stores/studyStore'
import { useBankStore } from '@/stores/bankStore'
import { formatPercent } from '@/utils/format'
import { CATEGORIES } from '@/utils/constants'
import { dimensionStats, rankDimensions } from '@/utils/dimensions'
import BarChart from '@/components/BarChart.vue'

/**
 * 「学习分析」区块：回答「我哪块弱」。
 *
 * ## 为什么单独成组件
 *
 * `studyStore` 里 `categoryStats` / `weakCategories` 早就实现且测试完备
 * （`weakRank.test.js`、`weakThreshold.test.js` 共 30+ 用例），但**没有任何
 * 页面渲染它们** —— 2026-11 把分类图表从「我的」页移走、计划并入首页「分类
 * 熟练度」，后来首页改成了「每日一记」，那份图表就没再落地。
 *
 * 于是数据算了几百行、一份没显示。roadmap #8 就是补这个缺口。
 *
 * ## 为什么不做成独立页面
 *
 * 数据量就两小段（32 个分类的覆盖率 + 若干薄弱分类），做独立页要加路由、
 * 加 TabBar 入口，还要处理「从哪来回哪去」。放在「我的」页下面，
 * 与「掌握情况」四宫格上下呼应，看完总览直接往下看细分，是同一件事的两个层次。
 */

const study = useStudyStore()
const bank = useBankStore()

/**
 * 分类覆盖率：**只列刷过的分类**。
 *
 * 32 个分类全列出来会变成一堵墙 —— 没刷过的分类覆盖率恒为 0%，
 * 在「我哪块弱」这个问题上没有任何信息量（弱 ≠ 没开始）。
 * 用户想知道的是「我练过的地方里，哪些还欠着」。
 *
 * 所以按「已刷题数降序」排，投入最多的分类排前面。
 */
const sortedCoverage = computed(() => {
  return study.categoryStats
    .filter((s) => s.reviewed > 0)
    .sort((a, b) => b.reviewed - a.reviewed || b.total - a.total)
    .map((s) => ({
      label: s.category,
      count: s.reviewed,
      total: s.total,
      percent: s.total ? (s.reviewed / s.total) * 100 : null,
    }))
})

/**
 * 两块图默认都只露前 3 个，其余折叠。
 *
 * 早先固定截断 8 个 —— 问题是「8」这个数字没有依据：刷过 17 个分类时
 * 前 8 个就是半张表，卡片被撑得很长，而排在后面的 9 个直接消失，
 * 用户也不知道还有多少没看到。**折叠比截断诚实**。
 *
 * 2026-12 从 5 收到 3：两张卡竖着排，「我的」页还要往下放「掌握情况」，
 * 露 5 个时第一张卡就占掉大半屏，得滑两屏才看得到薄弱排行。
 * 只露 3 个刚好一屏装下两块，剩下的都在下拉箭头后面。
 *
 * **两块共用一个常量** —— 它们上下紧挨着，预览条数不一样会显得一边
 * 被截断得更狠，早先写死两份 5 就是埋这个坑。
 */
const PREVIEW = 3

const coverageExpanded = ref(false)

const coverage = computed(() =>
  coverageExpanded.value
    ? sortedCoverage.value
    : sortedCoverage.value.slice(0, PREVIEW),
)

/** 还有几个被折叠 —— 用于按钮文案，为 0 时按钮不渲染 */
const hiddenCoverageCount = computed(() =>
  Math.max(0, sortedCoverage.value.length - PREVIEW),
)

const coveredCategoryCount = computed(
  () => study.categoryStats.filter((s) => s.reviewed > 0).length,
)

/**
 * 薄弱分类：直接用 store 的 `weakCategories`（已按错误率降序、已过样本门槛）。
 *
 * **不在组件里重算**，因为门槛逻辑（`max(3 题, 33%)` 覆盖率）有过两轮讨论，
 * 重算等于把同一套规则复制两份，迟早不一致。
 *
 * 同样只露 `PREVIEW` 个、其余折叠 —— 刷过的分类一多，薄弱列表也会长到十几条，
 * 和分类覆盖率是同一个问题，所以用同一套折叠逻辑，不搞两种交互。
 */
const weakExpanded = ref(false)

const weakAll = computed(() => study.weakCategories)
const weak = computed(() =>
  weakExpanded.value ? weakAll.value : weakAll.value.slice(0, PREVIEW),
)
const hiddenWeakCount = computed(() =>
  Math.max(0, weakAll.value.length - PREVIEW),
)

/**
 * 薄弱项的醒目程度：错误率越高越红。
 *
 * 用 terracotta（危）与 amber（警示）两档而不是三档 —— 薄弱分类本来就
 * 只剩「比较弱」和「非常弱」，多一档反而分不清。
 */
const toneOf = (rate) => (rate >= 50 ? 'danger' : 'warn')

/**
 * 正确率配色 —— **方向与 `toneOf` 相反，不能复用**。
 *
 * `toneOf` 服务于「薄弱排行」，那里的数值是**错误率**，越高越糟，所以
 * ≥50% 给 danger。而维度卡显示的是**正确率**，90% 是好成绩，
 * 直接套 `toneOf` 会把「优化正确率 92%」染成红色 —— 语义完全反过来。
 *
 * 分档按「还得多练 → 基本掌握」：
 * - < 50%：danger，错得比对得多
 * - < 80%：warn，有基础但不稳
 * - ≥ 80%：ok，用正文色而非绿色 —— 项目里绿色只用于「掌握」这类确定性状态，
 *   而正确率是估计值，不该给出「已完成」的暗示
 */
const accTone = (acc) => (acc >= 80 ? 'ok' : acc >= 50 ? 'warn' : 'danger')

/**
 * 维度视角：回答「我这类题做得行不行」。
 *
 * **与分类视角不重复**，两者回答的问题不同：
 * - 分类覆盖率：「MySQL 这 150 题我刷了多少」—— 说的是**投入**
 * - 维度正确率：「优化这件事我做得好不好」—— 说的是**能力**
 *
 * 优化 / 成本这两个维度是「中级运维」到「资深 / 架构」的分水岭
 * （roadmap §1.3），但它们散落在 MySQL、Nginx、K8s 等所有分类里，
 * 分类视角**根本看不见**。用户刷完一堆分类，也不知道自己优化题答得怎样。
 *
 * 统计逻辑放 `utils/dimensions.js`（纯函数、有独立测试），
 * 组件只负责取数和渲染 —— 门槛规则不在这里重算，
 * 与 `weakCategories` 的处理原则一致。
 */
const dimAll = computed(() =>
  rankDimensions(dimensionStats(bank.questions, study.recordOf)),
)

const dimExpanded = ref(false)
const dims = computed(() =>
  dimExpanded.value ? dimAll.value : dimAll.value.slice(0, PREVIEW),
)
const hiddenDimCount = computed(() => Math.max(0, dimAll.value.length - PREVIEW))

/**
 * 已经能下结论的维度数 —— 卡片右上角的口径说明。
 *
 * 只说「几个维度有数据」而不说「一共八个」：八个是固定值没信息量，
 * 用户要知道的是「我聊过的维度多不多」。
 */
const measurableDimCount = computed(
  () => dimAll.value.filter((d) => d.accuracy !== null).length,
)

const hasAnyRecord = computed(() => study.reviewedCount > 0)
</script>

<template>
  <section class="analysis">
    <h2 class="section-title">学习分析</h2>

    <!-- 空态：一题没刷时不展示两张空图（比分两处「暂无数据」友好） -->
    <div v-if="!hasAnyRecord" class="card analysis__empty">
      <p class="analysis__empty-title">还没有刷题记录</p>
      <p class="analysis__empty-desc">
        刷几道题后，这里会显示你各分类的覆盖率和相对薄弱的环节。
      </p>
    </div>

    <template v-else>
      <!--
        两块卡片：标题在**卡片里**。

        早先纠结过「标题放卡片外」还是「卡片内」——先做成卡片外
        （对齐「掌握情况 + 四宫格」那套），实际看截图**卡片外的小标题
        和卡片之间空得太开、整体反而松散**，不如标题跟在卡片顶边内协调。
        所以最终定为卡片内：`<h3>` + 右侧口径说明，用一条极淡的分隔线
        和下面的数据分开。
      -->
      <!-- ① 分类覆盖率 -->
      <div class="card analysis__card">
        <div class="analysis__head">
          <h3 class="analysis__label">分类覆盖率</h3>
          <!--
            「已涉猎 N / 32」而不是只写 N —— 分母必须露出来，
            否则 8 个分类刷满会误以为进度很高，实际只占题库的四分之一。
          -->
          <span class="analysis__hint">已涉猎 {{ coveredCategoryCount }} / {{ CATEGORIES.length }} 个分类</span>
        </div>

        <BarChart :items="coverage" empty-text="还没有刷过的分类" />

        <!--
          折叠按钮只在「真的有被藏起来的分类」时出现。
          刷过的分类不足 PREVIEW 个却给一个「展开」按钮，点了没反应，比不给更糟。
        -->
        <button
          v-if="hiddenCoverageCount > 0"
          type="button"
          class="analysis__toggle"
          :aria-expanded="coverageExpanded"
          @click="coverageExpanded = !coverageExpanded"
        >
          <span>{{ coverageExpanded ? '收起' : `展开其余 ${hiddenCoverageCount} 个分类` }}</span>
          <svg
            class="analysis__chevron"
            :class="{ 'analysis__chevron--up': coverageExpanded }"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
          >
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
      <!-- ② 薄弱排行 -->
      <div class="card analysis__card">
        <div class="analysis__head">
          <h3 class="analysis__label">薄弱排行</h3>
          <span class="analysis__hint">按错误率</span>
        </div>

        <!--
          空态分两种说法，因为「没有薄弱项」有两种完全不同的原因：
          刷够了且全对 = 值得高兴；刷得不够 = 样本不足，不该给结论。
          都写「暂无数据」会让第二种情况看起来像第一种。
        -->
        <p v-if="!weakAll.length" class="analysis__note">
          {{
            study.reviewedCount < 3
              ? '刷题量还不够，多刷几道再来看。'
              : '暂无明显薄弱分类 —— 已刷的题错误率都很低。'
          }}
        </p>

        <ul v-else class="weak-list">
          <li v-for="w in weak" :key="w.category" class="weak-item">
            <div class="weak-item__head">
              <span class="weak-item__name">{{ w.category }}</span>
              <span class="weak-item__rate" :class="`weak-item__rate--${toneOf(w.rate)}`">
                {{ formatPercent(w.rate) }}
              </span>
            </div>
            <div class="weak-item__track">
              <div
                class="weak-item__fill"
                :class="`weak-item__fill--${toneOf(w.rate)}`"
                :style="{ width: Math.min(100, w.rate) + '%' }"
              />
            </div>
            <!--
              把「错几道 / 刷了几道」和「总题量」都写出来，是为了让用户自己
              判断这个结论可不可信：刷 4 题错 3 题 = 75% 和刷 100 题错 75 题
              = 75% 是完全不同的两件事。
            -->
            <p class="weak-item__meta">
              错 {{ w.wrong }} / 刷 {{ w.reviewed }} · 该分类共 {{ w.total }} 题
            </p>
          </li>
        </ul>

        <!-- 与分类覆盖率同一套折叠交互：默认 5 个，其余点开看 -->
        <button
          v-if="hiddenWeakCount > 0"
          type="button"
          class="analysis__toggle"
          :aria-expanded="weakExpanded"
          @click="weakExpanded = !weakExpanded"
        >
          <span>{{ weakExpanded ? '收起' : `展开其余 ${hiddenWeakCount} 个分类` }}</span>
          <svg
            class="analysis__chevron"
            :class="{ 'analysis__chevron--up': weakExpanded }"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
          >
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
      <!-- ③ 维度正确率 -->
      <div class="card analysis__card">
        <div class="analysis__head">
          <h3 class="analysis__label">维度正确率</h3>
          <!--
            露「能下结论的维度数」而不是「刷过的维度数」：
            「8 个维度里我答得怎样」才是用户要看的，
            刷过但样本不足的维度算进来会让人高估自己的进度。
          -->
          <span class="analysis__hint">
            {{ measurableDimCount }} / {{ dimAll.length }} 个维度样本足够
          </span>
        </div>

        <p v-if="!dimAll.length" class="analysis__note">
          刷题量还不够，多刷几道再来看。
        </p>

        <!--
          维度行复用薄弱排行的**视觉**，但类名独立（`dim-item__*`）。
          用同一套 `.weak-item__*` 会让「薄弱分类有几个」这类断言
          把维度行也算进去 —— 两张卡的条数毫无关系，不该共用一个选择器。
        -->
        <ul v-else class="dim-list">
          <li v-for="d in dims" :key="d.value" class="dim-item">
            <div class="dim-item__head">
              <span class="dim-item__name">{{ d.label }}</span>
              <span
                v-if="d.accuracy !== null"
                class="dim-item__rate"
                :class="`dim-item__rate--${accTone(d.accuracy)}`"
              >
                正确率 {{ formatPercent(d.accuracy) }}
              </span>
              <!--
                样本不足时说清「为什么没有正确率」，而不是留空 ——
                空着会被读成「0%」或「页面坏了」。
              -->
              <span v-else class="dim-item__rate dim-item__rate--none">
                样本不足
              </span>
            </div>
            <div class="dim-item__track">
              <div
                class="dim-item__fill"
                :class="d.accuracy !== null ? `dim-item__fill--${accTone(d.accuracy)}` : ''"
                :style="{ width: `${d.accuracy !== null ? Math.min(100, d.accuracy) : 0}%` }"
              />
            </div>
            <!--
              把分母写出来：同样是 60%，刷 5 次和刷 100 次不是一回事。
              正确率只统计选择题（简答是自评，无客观对错），
              所以这里写「选择 N 次」而不是笼统的「作答 N 次」。
            -->
            <p class="dim-item__meta">
              选择题答 {{ d.answered }} 次 · 该维度共 {{ d.total }} 题
            </p>
          </li>
        </ul>

        <button
          v-if="hiddenDimCount > 0"
          type="button"
          class="analysis__toggle"
          :aria-expanded="dimExpanded"
          @click="dimExpanded = !dimExpanded"
        >
          <span>{{ dimExpanded ? '收起' : `展开其余 ${hiddenDimCount} 个维度` }}</span>
          <svg
            class="analysis__chevron"
            :class="{ 'analysis__chevron--up': dimExpanded }"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
          >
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
    </template>
  </section>
</template>

<style scoped>
.analysis {
  margin-top: 4px;
}

.analysis__card {
  padding: 14px;
  margin-bottom: 8px;
}

/**
 * 卡片内的标题行：左边标题、右边口径说明。
 *
 * 两者用 `baseline` 对齐 —— 说明文字是给标题做注解的，
 * 跟着标题的字脚走才对，居中对齐会显得浮。
 *
 * 底部用**一条极淡的分隔线**而不是留白：标题和下面的数据是
 * 「这张卡里的两个部分」，连线比空当更能说明从属关系。
 */
.analysis__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--c-border);
}
.analysis__label {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
}
.analysis__hint {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}

.analysis__note {
  margin: 0;
  padding: 10px 0 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-text-3);
}

/**
 * 折叠按钮：铺满卡片宽度、靠中，与上面的条形图区分开。
 *
 * 用 `border-top` 而不是加 margin —— 它是这张卡片的「页脚」，
 * 一条细线比一段空白更能说明「上面那些是同一组」。
 */
.analysis__toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  margin-top: 10px;
  padding: 9px 0 1px;
  border: none;
  border-top: 1px solid var(--c-border);
  background: none;
  font-size: 12px;
  font-family: inherit;
  color: var(--c-primary);
  cursor: pointer;
}
.analysis__toggle:active {
  opacity: 0.65;
}
.analysis__chevron {
  flex: none;
  transition: transform 0.2s ease;
}
.analysis__chevron--up {
  transform: rotate(180deg);
}
/* ---------- 空态 ---------- */
.analysis__empty {
  padding: 20px 16px;
  text-align: center;
}
.analysis__empty-title {
  margin: 0 0 5px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}
.analysis__empty-desc {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--c-text-3);
}

/* ---------- 薄弱排行 与 维度正确率（共用同一套视觉） ---------- */
/*
 * 两张卡的条目结构完全一样（名称 / 数值 / 进度条 / 说明），
 * 所以样式规则共用，选择器并列写。
 *
 * **但类名必须分开**：`.weak-item` 的条数被测试断言为「最多 3 个薄弱分类」，
 * 维度行若也叫 `.weak-item`，两张卡的条数就混在一起，断言失去意义。
 * 视觉可以共享，语义不能。
 */
.weak-list,
.dim-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.weak-item__head,
.dim-item__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}
.weak-item__name,
.dim-item__name {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  color: var(--c-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.weak-item__rate,
.dim-item__rate {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.weak-item__rate--danger,
.dim-item__rate--danger {
  color: var(--c-danger);
}
.weak-item__rate--warn,
.dim-item__rate--warn {
  color: var(--c-warning);
}
.weak-item__rate--ok,
.dim-item__rate--ok {
  color: var(--c-primary);
}
/*
 * 样本不足：用正文第三级灰，不加粗。
 * 它不是「成绩」，只是一个占位说明 —— 与旁边那个加粗的数字明显区分开，
 * 免得被读成「这一项的正确率是 0」。
 */
.weak-item__rate--none,
.dim-item__rate--none {
  font-weight: 500;
  color: var(--c-text-3);
}

.weak-item__track,
.dim-item__track {
  height: 6px;
  border-radius: 3px;
  background: var(--c-bg);
  overflow: hidden;
}
.weak-item__fill,
.dim-item__fill {
  height: 100%;
  border-radius: 3px;
  transition: width 0.35s ease;
}
.weak-item__fill--danger,
.dim-item__fill--danger {
  background: var(--c-danger);
  opacity: 0.9;
}
.weak-item__fill--warn,
.dim-item__fill--warn {
  background: var(--c-warning);
  opacity: 0.9;
}
/*
 * 正确率 ≥80%：用主色调而不是绿色。
 * 绿色在本项目里表示「已掌握」这种确定状态（四宫格、熟练度），
 * 而正确率只是根据已有作答算出的估计值，不该暗示「这块完成了」。
 */
.weak-item__fill--ok,
.dim-item__fill--ok {
  background: var(--c-primary);
  opacity: 0.9;
}

.weak-item__meta,
.dim-item__meta {
  margin: 5px 0 0;
  font-size: 10.5px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}
</style>
