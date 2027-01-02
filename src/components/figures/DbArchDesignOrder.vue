<script setup>
/**
 * 新业务数据库架构的七步设计顺序（题 17071）。
 *
 * 核心洞察：顺序反了就是返工 —— 没搞清 SLA 和数据特征就选产品，
 * 后面每一步都要推倒重来。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 274" role="img" aria-label="数据库架构七步设计顺序：需求、选型、高可用、备份容灾、容量、可观测、演进路径；顺序反了会返工">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先定需求再选产品：这个顺序反了，后面每一步都要返工</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">七步设计顺序</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">① 需求：数据特征 / 量级 / 读写比 / 一致性 / RPO / RTO</text>

      <rect x="6" y="68" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="85" font-size="8.5" fill="var(--fig-text)">② 选型：关系型为主，缓存与搜索按需补充，组件越少越好</text>

      <rect x="6" y="98" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="115" font-size="8.5" fill="var(--fig-text)">③ 高可用：按 99.9 / 99.95 / 99.99 的目标倒推方案</text>

      <rect x="6" y="128" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="145" font-size="8.5" fill="var(--fig-text)">④ 备份容灾：先定 RPO / RTO，再定频率与异地份数</text>

      <rect x="6" y="158" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="175" font-size="8.5" fill="var(--fig-text)">⑤ 容量：按峰值 × 1.5，且挂一台节点仍能扛全量</text>

      <rect x="6" y="188" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="205" font-size="8.5" fill="var(--fig-text)">⑥ 可观测：上线前就要有，不能等出事再补</text>

      <rect x="6" y="218" width="328" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="235" font-size="8.5" fill="var(--fig-text)">⑦ 演进：每个阶段的触发条件提前写明，别等撞墙</text>

      <rect x="6" y="250" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="264" font-size="8.5" fill="#e5484d">没有具体数字的需求清单，任何架构设计都是空谈</text>
    </svg>
    <figcaption>顺序是需求→选型→高可用→备份→容量→观测→演进；跳步的下场是返工</figcaption>
  </figure>
</template>
