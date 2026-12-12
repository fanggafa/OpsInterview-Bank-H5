<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import QuestionMeta from '@/components/QuestionMeta.vue'
import { useStudyStore } from '@/stores/studyStore'
import { STATUS, TYPE_LABEL, categoryColor } from '@/utils/constants'
import { truncate } from '@/utils/format'
import { highlightSegments } from '@/utils/highlight'
import { isChoice, getType } from '@/utils/question'

const props = defineProps({
  question: { type: Object, required: true },
  /** 是否显示掌握状态 */
  showStatus: { type: Boolean, default: true },
  /** 列表项序号（可选） */
  index: { type: Number, default: null },
  /** 搜索关键词（用于题干高亮；为空则不高亮） */
  keyword: { type: String, default: '' },
  /**
   * 来源页路径（如 `/bank`、`/favorites`）。
   * 详情页据此决定「返回」跳到哪；不传则详情页用浏览器历史回退。
   */
  from: { type: String, default: '' },
  /**
   * 滑动范围（`wrong` / `favorites`）与对应分类。
   * 详情页据此把左右滑动**限定在那一批题**里；
   * 不传则按全库顺序切（题库页那种浏览场景）。
   */
  scope: { type: String, default: '' },
  category: { type: String, default: '' },
})

const router = useRouter()
const study = useStudyStore()

const status = computed(() => (props.showStatus ? study.statusOf(props.question.id) : null))
const favorite = computed(() => study.isFavorite(props.question.id))
const summary = computed(() => truncate(props.question.question, 50))
/**
 * 题干高亮片段。
 *
 * 顺序很重要：**先截断、再高亮**。
 * 若反过来（先高亮再截断），截断点可能切在一个 <mark> 片段中间，
 * 拼接出来的文本会缺字或多字。截断后的文本才是实际显示的内容，
 * 高亮应基于它来切分。
 */
const summarySegments = computed(() => highlightSegments(summary.value, props.keyword))
const choice = computed(() => isChoice(props.question))
const typeLabel = computed(() => TYPE_LABEL[getType(props.question)])
/** 分类专属色，用于左侧色条与分类徽标 */
const catColor = computed(() => categoryColor(props.question.category))

const statusText = computed(() => {
  if (status.value === STATUS.KNOW) return choice.value ? '答对' : '会'
  if (status.value === STATUS.UNKNOWN) return choice.value ? '答错' : '不会'
  return '未刷'
})

function open() {
  /**
   * 带上「来路」与「滑动范围」。
   *
   * - `from` → 详情页的「返回」回哪一页
   * - `scope` + `category` → 详情页的左右滑动**只在这一批题**里前后切
   *
   * 只带 from 不带 scope 时，详情页会按全库切 ——
   * 用户反馈「这个分类明明 6 题，滑两下就跳到别的分类」就是这个原因。
   */
  const params = new URLSearchParams()
  if (props.from) params.set('from', props.from)
  if (props.scope) {
    params.set('scope', props.scope)
    if (props.category) params.set('category', props.category)
  }
  const suffix = params.toString() ? `?${params.toString()}` : ''
  router.push(`/question/${props.question.id}${suffix}`)
}

function toggleFavorite(e) {
  e.stopPropagation()
  study.toggleFavorite(props.question.id)
}
</script>

<template>
  <article class="qcard card" :style="{ '--qcard-hue': catColor }" @click="open">
    <div class="qcard__top">
      <span v-if="index !== null" class="qcard__index">{{ index }}</span>
      <p class="qcard__summary">
        <template v-for="(seg, si) in summarySegments" :key="si">
          <mark v-if="seg.hit" class="qcard__hl">{{ seg.text }}</mark>
          <template v-else>{{ seg.text }}</template>
        </template>
      </p>
    </div>

    <div class="qcard__meta">
      <!--
        分类/维度/题型/难度/频率由 `QuestionMeta` 统一渲染 ——
        详情页、刷题页用的是同一个组件，改一处三处生效。
        （早先三处各写一遍，加维度标签时漏了两处。）
      -->
      <QuestionMeta :question="question" />
      <!--
        「未刷」用 margin-left: auto 顶到右侧，星标紧跟其后 ——
        整张卡片仍是**两行**（题干 / 徽标），不是三行。

        ## 为什么星标从题干那行挪到这里
        原来是「题号 | 题干 | 星标」横排：只有简答题有星标、选择题没有，
        两类卡片的题干可用宽度差 28px，长题目换行点不同，
        **整列右边缘一高一低**（用户反馈「简答题有星，选择题没星，看着很奇怪」）。

        星标挪下来之后，题干拿到整行宽度，所有卡片右边缘天然齐平。
        顺带与详情页、刷题页统一：那两处的星标本来就在 meta 行。
      -->
      <span v-if="showStatus" class="badge qcard__status" :class="`qcard__status--${status || 'none'}`">
        {{ statusText }}
      </span>
      <span v-else class="qcard__meta-spacer" />
      <!--
        **只有简答题能收藏**：收藏的定位是「留一道值得反复看的题」——
        简答题自带完整答案可读；选择题的价值在选项里，脱离作答场景意义不大。
        所以选择题不渲染星标（不是禁用，省得用户以为是权限问题）。
        但下面会补一个等宽占位，保证「未刷」与简答卡对齐。
      -->
      <button
        v-if="!isChoice(props.question)"
        class="qcard__star"
        :class="{ 'qcard__star--on': favorite }"
        :aria-label="favorite ? '取消收藏' : '收藏'"
        :aria-pressed="favorite"
        @click="toggleFavorite"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"
            :fill="favorite ? 'currentColor' : 'none'"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!--
        ## ⚠️ 选择题必须留等宽占位，否则「未刷」不对齐
        选择题不渲染星标，但星标占 28px。若什么都不留，
        选择题的「未刷」会往右顶一格，与简答题的「未刷」错开，
        整列右端参差（用户反馈「虽然选择题没有星星，但是未刷还是可以列对齐的」）。

        这里放一个与星标**完全同尺寸、同外边距**的透明占位，
        让两类卡片的「未刷」落在同一竖线上。
        改 `.qcard__star` 的 width/height/margin 时必须同步改这里。
      -->
      <span v-else class="qcard__star-slot" aria-hidden="true" />

      <!--
        右下角插槽：给「贴在卡片右下角」的小标记用（目前只有错题本的连对进度）。

        为什么不把连对进度做成 prop：那是**错题本独有**的规则，
        而这张卡片题库页、收藏页、复习页都在用 —— 做成 prop 等于把一个
        只在某一页成立的业务概念塞进公共组件。插槽让需要的人自己带内容。

        位置：放在星标/占位**之后**，即这一行的最右端（卡片右下角）。
      -->
      <span v-if="$slots.corner" class="qcard__corner">
        <slot name="corner" />
      </span>
    </div>
  </article>
</template>
<style scoped>
.qcard {
  position: relative;
  padding: 10px 12px 10px 14px;
  margin-bottom: 8px;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.14s ease;
  overflow: hidden;
}
/* 左侧分类色条：一眼区分不同分类 */
.qcard::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 2px 2px 0;
  background: var(--qcard-hue, var(--c-primary));
  opacity: 0.85;
}
.qcard:active {
  transform: scale(0.995);
}

.qcard__top {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.qcard__index {
  /**
   * 题号列宽自适应。
   *
   * 原来固定 width: 20px —— 单/双位数够用，但题号到 4 位数（如 3305）
   * 时内容需 28px，溢出 8px 压到题干上（实测题号右边界与题干左边界重叠）。
   *
   * 改成 min-width + 内容自适应：
   * - 短题号（1~2 位）保持 20px 的视觉对齐
   * - 长题号（3 位以上）自动撑开，最多到 34px 后换行（实际不会到这里）
   */
  flex-shrink: 0;
  min-width: 20px;
  font-size: 12px;
  color: var(--c-text-3);
  line-height: 1.5;
  padding-top: 1px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/**
 * 题干摘要。
 *
 * ## ⚠️ `min-width: 0` 不能删（2026-12 用户反馈「文字挡住收藏星星」）
 *
 * flex 项默认 `min-width: auto`，意思是**不能窄于内容的 min-content 宽度**。
 * 对中文长句没影响（每个字都能断），但题干里会出现**无法断行的长 ASCII 串**：
 *
 * ```
 * HAProxy 的 frontend/backend/listen/global/defaults 五个配置段分别管什么？
 * ```
 *
 * `frontend/backend/listen/global/defaults` 是 39 个字符且没有空格，
 * min-content 宽度 ≈ 281px（14px 字号下）。在 320px 屏上这已经超过
 * 题干可用宽度（约 276px），于是 flex 项**拒绝收缩**、被撑到内容宽度，
 * 把右侧的收藏星标整个挤出卡片 —— 而卡片是 `overflow: hidden`，
 * 星星就这样被裁掉了。用户看到的就是「文字到右侧都把星星挡住了」。
 *
 * `min-width: 0` 解除这个限制，让盒子老老实实待在 flex 分配到的宽度里；
 * 再配合 `overflow-wrap: anywhere` 让超长串在必要时从中间断开。
 */
.qcard__summary {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  color: var(--c-text);
  font-weight: 500;
  /**
   * 长串断行：优先在空格处断（`normal`），实在没有空格才从任意位置断。
   * 不用 `word-break: break-all` —— 那会把正常英文单词也拆开，
   * 中文题干里夹的 `nginx`、`iptables` 会被切成 `ngi|nx`，很难读。
   */
  overflow-wrap: anywhere;
}

/**
 * 搜索命中高亮。
 *
 * 用半透明底色而非纯色块：题目文字本身有颜色，实色底 + 白字在浅色/深色主题下
 * 都可能对比不足。半透明黄底与文字保持原有对比关系，两套主题都清晰。
 */
.qcard__hl {
  background: color-mix(in srgb, var(--c-warning) 32%, transparent);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
  font-weight: 600;
}

/**
 * 卡片右下角的插槽容器（错题本的连对进度用）。
 *
 * `margin-left: 4px` 与前面的星标/占位拉开一点距离，免得两个胶囊贴在一起。
 */
.qcard__corner {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  margin-left: 4px;
}

/**
 * 徽标行：分类/维度/题型/难度/频率 + 「未刷」+ 收藏星标。
 *
 * 「未刷」靠 `margin-left: auto` 顶到右侧，星标紧跟其后。
 */
.qcard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}
/* showStatus=false 时的占位，把星标继续顶到右侧 */
.qcard__meta-spacer {
  flex: 1;
}

.qcard__star {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-3);
  border-radius: 50%;
  /**
   * 负外边距让**点击热区**（30px）比图标视觉尺寸（20px）大，
   * 又不把这一行撑高。
   *
   * 这里**不能**再写 `margin-left: auto` —— 「未刷」已经用 auto
   * 吃掉全部剩余空间，两个 auto 会平分，星标就跑到行中间了。
   */
  margin: -7px -7px -7px 0;
}
/**
 * 星标图标固定 20px 见方。
 *
 * 尺寸写在 CSS 里而不是 svg 的 width/height 属性：
 * 属性值会作为 flex 项的初始尺寸参与收缩，实测被压成 18×20，
 * 看起来就是「星星偏小、还有点扁」。用 CSS + `flex: none`
 * 才能保证严格的正方形。
 */
.qcard__star svg {
  width: 20px;
  height: 20px;
  flex: none;
  display: block;
}
.qcard__star--on {
  color: var(--c-warning);
}
/**
 * 选择题的星标占位。
 *
 * ⚠️ 尺寸与外边距必须与 `.qcard__star` **完全一致** ——
 * 它用来「假装这里有个星标」，好让简答卡与选择题的「未刷」
 * 落在同一条竖线上。改星标时记得同步这里。
 */
.qcard__star-slot {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  margin: -7px -7px -7px 0;
}

/**
 * 分类/维度/题型/难度/频率的样式已移入 `QuestionMeta` 组件。
 *
 * 这里只保留卡片特有的「掌握状态」标签样式。
 * 早先三处各写一套（`qcard__` / `detail__` / `qcard-p__`），
 * 加维度时漏改两处，所以统一收进组件。
 */

.qcard__status {
  /**
   * 把「未刷」推到右侧，星标紧跟其后。
   *
   * 这样「徽标…（空隙）…未刷 ★」一眼一行，
   * 星标永远在卡片右下角，不占题干的宽度。
   */
  margin-left: auto;
  color: var(--c-text-3);
  background: var(--c-bg);
}
.qcard__status--know {
  color: var(--c-success);
  background: var(--c-success-weak);
}
.qcard__status--unknown {
  color: var(--c-danger);
  background: var(--c-danger-weak);
}
</style>
