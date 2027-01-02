<script setup>
/**
 * 日志智能分析的数据流（题 15521）。
 *
 * 核心洞察：从「海量日志」到「异常线索」靠的不是更强的搜索，
 * 而是采集后就分三路 —— 存储检索、模板化、实时检测，各管一件事。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 254" role="img" aria-label="日志智能分析数据流：应用日志经采集器脱敏结构化后进 Kafka 缓冲，再分三路：热存储检索、模板聚类、实时检测，最终汇到告警与关联分析">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">采集后立刻分三路 —— 存储、模板化、实时检测，各管一件事</text>

      <rect x="90" y="22" width="160" height="22" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="98" y="37" font-size="8.5" fill="var(--fig-text)">应用日志（非结构化）</text>

      <path d="M170 44 L170 54" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="70" y="56" width="200" height="22" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="78" y="71" font-size="8.5" fill="var(--fig-text)">采集器：脱敏 + 初步结构化</text>

      <path d="M170 78 L170 88" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="118" y="90" width="104" height="22" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="170" y="105" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">Kafka 缓冲与解耦</text>

      <path d="M138 112 L60 136" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />
      <path d="M170 112 L170 136" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />
      <path d="M202 112 L280 136" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />

      <rect x="6" y="138" width="108" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="152" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">热存储</text>
      <text x="14" y="164" font-size="8.5" fill="var(--fig-text)">ES / Loki 查询</text>

      <rect x="120" y="138" width="100" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="128" y="152" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">模板聚类</text>
      <text x="128" y="164" font-size="8.5" fill="var(--fig-text)">百万条 → 几百模板</text>

      <rect x="226" y="138" width="108" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="234" y="152" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">实时检测</text>
      <text x="234" y="164" font-size="8.5" fill="var(--fig-text)">规则 + 统计</text>

      <path d="M60 172 L120 196" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />
      <path d="M170 172 L170 196" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />
      <path d="M280 172 L220 196" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />

      <rect x="60" y="198" width="220" height="24" rx="5" fill="var(--fig-node-c)" opacity=".16" />
      <text x="170" y="214" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-c)">告警 / 关联分析 / 人工排查</text>

      <text x="6" y="240" font-size="8.5" fill="var(--fig-node-b)">模板化的价值：把「User 12345 login」这类变体归成一个模板，趋势才看得见</text>
    </svg>
    <figcaption>采集后分三路：热存储管检索、模板聚类管趋势、实时检测管告警</figcaption>
  </figure>
</template>
