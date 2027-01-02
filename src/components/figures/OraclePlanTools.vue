<script setup>
/**
 * SQL Profile / Plan Baseline / SQL Patch 三者的分工（题 18032）。
 *
 * 核心洞察：Profile 管「估算」，Baseline 管「白名单」，Patch 管「hint」——
 * 用错工具的表现是「设了没用」或「今天好了明天又坏」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="Oracle 三个计划工具分工：SQL Profile 修正行数估算、SQL Plan Baseline 限定可用计划白名单、SQL Patch 注入 hint；三者都是临时措施，根治顺序是先修统计信息再改 SQL 或加索引">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">Profile 管估算、Baseline 管白名单、Patch 管 hint</text>

      <rect x="6" y="20" width="108" height="20" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="60" y="34" font-size="8.5" text-anchor="middle" fill="var(--fig-node-a)">作用对象</text>
      <rect x="118" y="20" width="216" height="20" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="126" y="34" font-size="8.5" fill="var(--fig-node-c)">解决什么 · 关键差异</text>

      <rect x="6" y="44" width="328" height="42" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="58" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">SQL Profile</text>
      <text x="14" y="70" font-size="8.5" fill="var(--fig-text)">改「成本估算」</text>
      <text x="14" y="80" font-size="8.5" fill="var(--fig-node-a)">不能强制指定计划</text>
      <text x="118" y="62" font-size="8.5" fill="var(--fig-text)">优化器把行数估错了，选了个差计划</text>
      <text x="118" y="76" font-size="8.5" fill="var(--fig-text)">修正辅助统计，不改 SQL 文本；估算变了仍会漂</text>

      <rect x="6" y="90" width="328" height="42" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="104" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">Plan Baseline</text>
      <text x="14" y="116" font-size="8.5" fill="var(--fig-text)">限「可用计划集」</text>
      <text x="14" y="126" font-size="8.5" fill="var(--fig-node-b)">计划不再漂移</text>
      <text x="118" y="108" font-size="8.5" fill="var(--fig-text)">同一 SQL 时快时慢，好计划被新计划顶掉</text>
      <text x="118" y="122" font-size="8.5" fill="var(--fig-text)">已验证的好计划进白名单，新计划只待评估</text>

      <rect x="6" y="136" width="328" height="42" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="150" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">SQL Patch</text>
      <text x="14" y="162" font-size="8.5" fill="var(--fig-text)">注入 hint</text>
      <text x="14" y="172" font-size="8.5" fill="var(--fig-node-c)">SQL 文本一变就失效</text>
      <text x="118" y="154" font-size="8.5" fill="var(--fig-text)">第三方应用改不了 SQL，但要临时加提示</text>
      <text x="118" y="168" font-size="8.5" fill="var(--fig-text)">不改文本塞 INDEX / PARALLEL 等 hint</text>

      <text x="6" y="198" font-size="8.5" font-weight="700" fill="var(--fig-text)">决策：先问「现象是什么」</text>

      <rect x="6" y="204" width="328" height="44" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="217" font-size="8.5" fill="var(--fig-text)">行数估算与实际差很多 → SQL Profile</text>
      <text x="14" y="229" font-size="8.5" fill="var(--fig-text)">同一 SQL 时快时慢、计划变了 → Plan Baseline</text>
      <text x="14" y="241" font-size="8.5" fill="var(--fig-text)">想加 hint 但 SQL 改不了 → SQL Patch</text>

      <text x="6" y="266" font-size="8.5" font-weight="700" fill="#e5484d">三者都是临时措施，不是根治</text>
      <text x="6" y="281" font-size="8.5" fill="var(--fig-text)">根治顺序：先修统计信息与直方图 → 再改 SQL 或加索引 → 都不行才上工具</text>
      <text x="6" y="293" font-size="8.5" fill="var(--fig-muted)">选错的表现：设了但没用，或者今天好了明天又坏</text>
    </svg>
    <figcaption>Profile 修估算、Baseline 冻结白名单、Patch 塞 hint；三者都是临时手段，先修统计信息才是根治</figcaption>
  </figure>
</template>
