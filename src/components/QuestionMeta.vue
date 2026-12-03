<script setup>
import { computed } from 'vue'
import DifficultyBadge from '@/components/DifficultyBadge.vue'
import FrequencyBadge from '@/components/FrequencyBadge.vue'
import { TYPE_LABEL, categoryColor } from '@/utils/constants'

/**
 * 题目元信息标签组：**分类 / 维度 / 题型 / 难度 / 频率**。
 *
 * ## 为什么抽成组件
 *
 * 这三个标签在三个页面各写过一遍，只差类名前缀：
 *
 * | 页面 | 类名前缀 |
 * |---|---|
 * | 题库页 `QuestionCard` | `qcard__` |
 * | 详情页 `QuestionView` | `detail__` |
 * | 刷题页 `PracticeView` | `qcard-p__` |
 *
 * 后果是真实的：2026-12 给卡片加「能力维度」标签时**只改了一处**，
 * 详情页和刷题页还是旧的四标签 —— 用户一眼看出不一致。
 *
 * 现在统一由这里渲染，**顺序固定为 分类 → 维度 → 题型 → 难度 → 频率**，
 * 三个页面用同一个 `<QuestionMeta>`，改一处三处生效。
 *
 * ## 类名为什么统一成 `meta__*`
 *
 * 不用各页面的旧前缀，否则又变成三份。新前缀只在这里定义一次；
 * 各页面若需微调（比如详情页的标签大一点），用外层容器选择器覆盖，
 * 而不是复制结构。
 */
const props = defineProps({
  /** 题目对象，需要 category / dimension / type / difficulty / frequency */
  question: { type: Object, required: true },
})

const choice = computed(() => (props.question.type || 'short') !== 'short')

/**
 * 题型展示名。
 *
 * `TYPE_LABEL` 的键是 `short` / `single` / `multiple`（没有 `choice`），
 * 所以直接按 type 取，缺省回退到简答。
 */
const typeLabel = computed(() => TYPE_LABEL[props.question.type || 'short'] || TYPE_LABEL.short)

/** 分类主题色，用于分类标签 */
const catColor = computed(() => categoryColor(props.question.category))
</script>

<template>
  <div class="qmeta">
    <span class="badge qmeta__cat" :style="{ '--qmeta-hue': catColor }">
      {{ question.category }}
    </span>
    <!--
      能力维度：与分类正交（分类=技术栈，维度=能力类型）。

      **配色不用中性灰**（用户反馈「太丑」），而是用与分类不同的固定色相：
      分类已占用该分类的主题色，维度若也用彩色会抢视觉 ——
      但纯灰又显得是「次要信息」。折中：用一个统一的**低饱和蓝紫**，
      既能与灰色系（难度/频率）区分，又不会和分类的随机色相打架。
    -->
    <span v-if="question.dimension" class="badge qmeta__dim">{{ question.dimension }}</span>
    <span class="badge qmeta__type" :class="{ 'qmeta__type--choice': choice }">{{ typeLabel }}</span>
    <DifficultyBadge :difficulty="question.difficulty" />
    <FrequencyBadge :frequency="question.frequency" />
  </div>
</template>

<style scoped>
/**
 * 容器：flex wrap，与各页面原有的 `.qcard__meta` / `.detail__meta` / `.qcard-p__meta` 一致。
 * 间距 6px（原来三处都是 6~8px 不等，这里取中间值统一）。
 */
.qmeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

/* 分类：用该分类的主题色 */
.qmeta__cat {
  color: var(--qmeta-hue, var(--c-primary));
  background: color-mix(in srgb, var(--qmeta-hue, var(--c-primary)) 12%, transparent);
}

/**
 * 维度：紫罗兰 `#a855f7`。
 *
 * ## 为什么选它
 *
 * 分类用掉 13 种色相（200°–350° 蓝→粉），难度占绿(100°)/橙(40°)/红(359°)。
 * 剩下的可用区很窄，紫罗兰（271°）是其中**与分类最常用的
 * blue/indigo/violet 有明确明度差**的一档：
 *
 * | 标签 | 色 | 色相角 |
 * |---|---|---|
 * | 维度 | `#a855f7` | 271° 紫罗兰 |
 * | 简答 | `#0d9488` | 174° 青绿 |
 * | 中频 | `#0891b2` | 192° 青蓝 |
 * | 高频/单选 | 主色蓝 | 210° |
 * | 难度 | 绿/橙/红 | 100/40/359° |
 *
 * 与分类的 `indigo(#6366f1)` 相比，维度更偏品红且更亮，同屏可分辨。
 */
.qmeta__dim {
  color: var(--c-dim);
  background: var(--c-dim-weak);
}

/**
 * 题型：简答用青绿、选择题用主色蓝。
 *
 * 原来简答是 `--c-text-3` 灰色 —— 与难度/频率混在一起成一片灰，
 * 用户反馈「简答的颜色也是灰色」。改成青绿（`--c-short`）后
 * 与维度的蓝紫、频率的紫/蓝灰都能区分开。
 */
.qmeta__type {
  color: var(--c-short);
  background: var(--c-short-weak);
}
.qmeta__type--choice {
  color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
}
</style>
