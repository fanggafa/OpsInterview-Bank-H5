<script setup>
/**
 * 云厂商区域级故障的三条处置路径（题 7038）。
 *
 * 核心洞察：这一刻「有没有异地容灾」决定一切 ——
 * 有的切过去，没有的只能等，事后必须回答为什么没做。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 254" role="img" aria-label="区域级故障三步：十分钟内确认范围、按有无异地容灾分三条路径处置、恢复后做数据校验补齐积压并复盘">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">区域级故障时，有没有异地容灾决定了你能做什么</text>

      <rect x="6" y="22" width="328" height="28" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="35" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">第一步：10 分钟内确认范围</text>
      <text x="14" y="46" font-size="7.5" fill="var(--fig-text)">看厂商 Status Page ｜ 排除自身问题 ｜ 确认涉及哪些 AZ 与产品</text>

      <path d="M170 50 L170 58" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <text x="6" y="74" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：三条处置路径</text>

      <rect x="6" y="80" width="328" height="30" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="93" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">A. 有异地容灾（最好情况）</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-text)">先健康检查再切 GSLB，确认异步复制的 RPO 内丢了什么</text>

      <rect x="6" y="112" width="328" height="30" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="125" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">B. 只有同区域多 AZ（AZ 全挂则无效）</text>
      <text x="14" y="136" font-size="7.5" fill="var(--fig-text)">只能等厂商恢复：降级关非核心、公告说明、准备恢复后校验</text>

      <rect x="6" y="144" width="328" height="30" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="157" font-size="7.5" font-weight="700" fill="#e5484d">C. 什么都没准备（最常见）</text>
      <text x="14" y="168" font-size="7.5" fill="var(--fig-text)">也只能等，但要透明沟通、记时间线、留 SLA 索赔证据</text>

      <text x="6" y="192" font-size="8.5" font-weight="700" fill="var(--fig-text)">第三步：恢复后的三个必做</text>

      <rect x="6" y="198" width="328" height="34" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="211" font-size="7.5" fill="var(--fig-text)">① 数据校验：故障期间有没有错乱或丢失</text>
      <text x="14" y="223" font-size="7.5" fill="var(--fig-text)">② 补齐积压（MQ 积压、定时任务漏跑）　③ 复盘为什么没做异地容灾</text>

      <text x="6" y="248" font-size="7.5" fill="var(--fig-muted)">单区域部署等于把业务押在一家公司的某个机房上</text>
    </svg>
    <figcaption>有容灾的切过去、没有的只能等；事后复盘必须回答「为什么没做异地容灾」</figcaption>
  </figure>
</template>
