<script setup>
/**
 * 可观测性平台容量规划的三类数据推算（题 14054）。
 *
 * 核心洞察：容量规划要分开算「指标、日志、链路」三类，因为它们的
 * 成本驱动因子完全不同 —— 指标看 series 数（不是样本值），日志看字节数，
 * 链路看 Span 数。混在一起算必然失准。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 352"
      role="img"
      aria-label="容量规划三类数据各自的推算链：指标看活跃 series 与内存、日志看字节数、链路看 Span 数；以及余量建议与预测预警指标"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三类数据的成本驱动因子完全不同，必须分开算</text>

      <!-- 指标 -->
      <rect x="6" y="20" width="328" height="82" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="6" y="20" width="328" height="82" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="35" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 指标 —— 瓶颈是「活跃 series 数」，不是样本值</text>

      <text x="13" y="50" font-size="7" fill="var(--fig-text)">日增磁盘 = 每秒样本数 × 86400 × 约 1.5 字节</text>
      <text x="13" y="62" font-size="7" fill="var(--fig-muted)">  例：50 万样本/s × 86400 × 1.5B ≈ 65 GB/天 → 保留 15 天 ≈ 1 TB</text>
      <text x="13" y="76" font-size="7" font-weight="700" fill="#e5484d">内存（更易成为瓶颈）= series × 约 3–4 KB</text>
      <text x="13" y="88" font-size="7" fill="var(--fig-muted)">  例：200 万 series × 3.5KB ≈ 7 GB，加查询临时内存需 32 GB</text>

      <!-- 日志 -->
      <rect x="6" y="108" width="328" height="60" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <rect x="6" y="108" width="328" height="60" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="13" y="123" font-size="8" font-weight="700" fill="var(--fig-node-b)">② 日志 —— 成本驱动是字节数（通常占可观测性总成本一半以上）</text>
      <text x="13" y="138" font-size="7" fill="var(--fig-text)">日增 = 每日日志字节数 × (1 + 副本数)</text>
      <text x="13" y="150" font-size="7" fill="var(--fig-muted)">保留 30 天 = 日增 × 30；降本最有效的手段是降级别和缩短保留期</text>
      <text x="13" y="162" font-size="7" font-weight="700" fill="var(--fig-node-b)">先确认：最近 7 天的查询占比是多少？可能根本不需要 30 天</text>

      <!-- 链路 -->
      <rect x="6" y="174" width="328" height="46" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <rect x="6" y="174" width="328" height="46" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="13" y="189" font-size="8" font-weight="700" fill="var(--fig-node-c)">③ 链路 —— 看 Span 数 × 属性大小</text>
      <text x="13" y="202" font-size="7" fill="var(--fig-text)">每秒 Span 数 × 平均 Span 字节 × 86400 × 保留天数</text>
      <text x="13" y="214" font-size="7" font-weight="700" fill="var(--fig-node-c)">最有效的降本：尾部采样（错误和慢请求必留，正常请求只留 1%）</text>

      <!-- 余量 -->
      <text x="6" y="238" font-size="8.5" font-weight="700" fill="var(--fig-text)">余量怎么留</text>

      <rect x="6" y="246" width="80" height="30" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="12" y="259" font-size="7" font-weight="700" fill="var(--fig-node-a)">内存 50%</text>
      <text x="12" y="271" font-size="7" fill="var(--fig-muted)">series 会突变</text>

      <rect x="90" y="246" width="80" height="30" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="96" y="259" font-size="7" font-weight="700" fill="var(--fig-node-a)">磁盘 30–40%</text>
      <text x="96" y="271" font-size="7" fill="var(--fig-muted)">compaction 峰值</text>

      <rect x="174" y="246" width="80" height="30" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="180" y="259" font-size="7" font-weight="700" fill="var(--fig-node-a)">网络 50%</text>
      <text x="180" y="271" font-size="7" fill="var(--fig-muted)">故障时重传突增</text>

      <rect x="258" y="246" width="76" height="30" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="264" y="259" font-size="7" font-weight="700" fill="var(--fig-node-a)">并发 2–3×</text>
      <text x="264" y="271" font-size="7" fill="var(--fig-muted)">故障时都来查</text>

      <!-- 预测预警 -->
      <text x="6" y="296" font-size="8.5" font-weight="700" fill="#e5484d">容量预警：用 predict_linear 做趋势预测，不用静态阈值</text>

      <rect x="6" y="304" width="328" height="42" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="13" y="318" font-size="7" fill="var(--fig-text)">predict_linear(prometheus_tsdb_head_series[7d], 30*86400) &gt; 3000000</text>
      <text x="13" y="330" font-size="7" fill="var(--fig-text)">predict_linear(node_filesystem_avail_bytes[6h], 4*3600) &lt; 0</text>
      <text x="13" y="342" font-size="7" font-weight="700" fill="var(--fig-node-c)">「当前用了 80%」没用，要问「按这个趋势多久写满」</text>
    </svg>
    <figcaption>
      指标看 series 与内存、日志看字节、链路看 Span —— 三类分开算再取峰值。<br />
      容量预警用 predict_linear 做趋势外推，比静态水位阈值有用得多。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
