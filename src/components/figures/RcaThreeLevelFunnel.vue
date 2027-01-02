<script setup>
/**
 * 根因分析的三级收敛流水线（题 15528）。
 *
 * 核心洞察：3000 → 3 不是靠一个算法，而是「聚合 → 关联 → 排序」三级流水线，
 * 每一级的输入是上一级的输出，越往后越依赖数据质量。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 268" role="img" aria-label="根因分析三级收敛：3000 条告警经规则聚合到 200 组，再经拓扑与时间关联到 20 簇，最后多因子排序到 3 个候选根因">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">3000 → 3 靠三级流水线，不靠一个算法</text>

      <rect x="96" y="22" width="148" height="24" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="170" y="38" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-d)">3000 条原始告警</text>

      <path d="M170 46 L170 58" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="46" y="60" width="248" height="30" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="54" y="74" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">第一级：聚合（规则，最可靠）</text>
      <text x="54" y="86" font-size="8.5" fill="var(--fig-text)">按告警名合并 + 抑制规则过滤 → 约 200 组</text>

      <path d="M170 90 L170 102" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="70" y="104" width="200" height="30" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="78" y="118" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">第二级：关联（拓扑 + 时间）</text>
      <text x="78" y="130" font-size="8.5" fill="var(--fig-text)">同一条调用链上的告警聚成一簇 → 约 20 簇</text>

      <path d="M170 134 L170 146" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="94" y="148" width="152" height="30" rx="5" fill="var(--fig-node-c)" opacity=".14" />
      <text x="102" y="162" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">第三级：排序（多因子打分）</text>
      <text x="102" y="174" font-size="8.5" fill="var(--fig-text)">时间先后 / 拓扑位置 / 影响面 → 3 个</text>

      <path d="M170 178 L170 190" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="112" y="192" width="116" height="24" rx="5" fill="var(--fig-node-a)" opacity=".18" />
      <text x="170" y="208" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-a)">3 个候选根因</text>

      <rect x="6" y="226" width="328" height="36" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="240" font-size="8.5" fill="var(--fig-text)">第二级的前提数据：服务拓扑（谁调用谁）+ 时钟同步</text>
      <text x="14" y="252" font-size="8.5" fill="var(--fig-node-c)">没有拓扑就只能靠时间猜，关联准确率会明显下降</text>
    </svg>
    <figcaption>聚合（规则）→ 关联（拓扑+时间）→ 排序（多因子），每级吃上一级的输出</figcaption>
  </figure>
</template>
