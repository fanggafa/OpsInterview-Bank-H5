<script setup>
/**
 * 日志平台从 ELK 迁走的真实驱动力（题 17038）。
 *
 * 核心洞察：驱动力永远是成本，不是功能 ——
 * 而多数团队对日志的真实需求，根本用不上倒排索引。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="ELK 的三重成本是存储、内存与运维；三种替代方案 ClickHouse 降存储、Loki 只索引标签、ELK 保留全文检索；决策按查询形态选">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">迁移的驱动力永远是成本，不是功能</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="#e5484d">ELK 的三重成本（日志量一涨就顶不住）</text>

      <rect x="6" y="38" width="328" height="44" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">存储：原始数据 + 倒排索引 + 副本，常是原日志的 3~6 倍</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">内存：高基数维度（如 trace_id）极易把堆打爆</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">运维：分片规划、reindex、升级、扩容，每项都要专人</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-text)">三种替代方案的取舍</text>

      <rect x="6" y="110" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="126" font-size="8.5" fill="var(--fig-text)">ClickHouse：存储降 5~10 倍、聚合快；代价是放弃全文相关性</text>

      <rect x="6" y="138" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="154" font-size="8.5" fill="var(--fig-text)">Loki：只索引标签不索引正文，成本低一个数量级，查询弱</text>

      <rect x="6" y="166" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="182" font-size="8.5" fill="var(--fig-text)">ELK：正文模糊搜索 + 复杂聚合仍是它最强的地方</text>

      <text x="6" y="210" font-size="8.5" font-weight="700" fill="var(--fig-text)">决策看查询形态</text>

      <rect x="6" y="216" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="230" font-size="8.5" fill="var(--fig-text)">要正文模糊搜索 + 复杂聚合 → 仍用 ELK</text>
      <text x="14" y="242" font-size="8.5" fill="var(--fig-text)">以维度过滤 + 时间范围为主 → Loki（有 Grafana 更顺）</text>
      <text x="14" y="254" font-size="8.5" fill="var(--fig-text)">需要强聚合统计（错误率趋势、TopN）→ ClickHouse</text>

      <text x="6" y="280" font-size="8.5" fill="var(--fig-node-b)">被忽略的事实：多数团队只按 service + level + 时间过滤</text>
      <text x="6" y="292" font-size="8.5" fill="var(--fig-muted)">这种需求下倒排索引是过度设计，没人要给日志做相关性排序</text>
    </svg>
    <figcaption>代价在存储、内存与运维；若只按维度与时间过滤，倒排索引就是过度设计</figcaption>
  </figure>
</template>
