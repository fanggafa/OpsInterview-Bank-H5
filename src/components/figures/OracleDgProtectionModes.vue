<script setup>
/**
 * Data Guard 三种保护模式的取舍（题 18020）。
 *
 * 核心洞察：三种模式的差别只有一个 —— 提交时要不要等备库 ACK，
 * 以及等不到时主库怎么办（挂住 / 降级 / 根本不等）。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 244" role="img" aria-label="Data Guard 最大保护模式必须等同步备库确认否则主库挂住，最大可用模式等不到时自动降级为异步，最大性能模式完全不等">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">差别只有一句：提交时等不等备库 ACK，等不到时主库怎么办</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="#e5484d">最大保护 MAXIMUM PROTECTION</text>
      <rect x="6" y="38" width="328" height="44" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">等至少一个同步备库写完 redo（SYNC + AFFIRM）</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-text)">数据零丢失，但备库拿不到确认时主库会一直挂着</text>
      <text x="14" y="76" font-size="7.5" fill="#e5484d">→ 备库故障会变成主库故障，把高可用做成了单点</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">最大可用 MAXIMUM AVAILABILITY（生产常用）</text>
      <rect x="6" y="110" width="328" height="44" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="124" font-size="7.5" fill="var(--fig-text)">同样等 ACK，但超时（NET_TIMEOUT）后自动降级为异步</text>
      <text x="14" y="136" font-size="7.5" fill="var(--fig-text)">主库继续可写并告警，备库恢复后自动切回同步</text>
      <text x="14" y="148" font-size="7.5" fill="var(--fig-node-b)">→ 代价：降级期间那段 redo 可能丢，靠归档补传</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">最大性能 MAXIMUM PERFORMANCE</text>
      <rect x="6" y="182" width="328" height="38" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="196" font-size="7.5" fill="var(--fig-text)">完全不等，异步传输（ASYNC）</text>
      <text x="14" y="210" font-size="7.5" fill="var(--fig-text)">主库不受影响，可能丢最后一段 redo</text>

      <text x="6" y="236" font-size="7.5" fill="var(--fig-muted)">选型口诀：金融账务选「最大可用」而非「最大保护」；后者前提是备库比主库更可靠</text>
    </svg>
    <figcaption>三模式只差「等不等 ACK」：最大保护会挂主库、最大可用会降级、最大性能不等</figcaption>
  </figure>
</template>
