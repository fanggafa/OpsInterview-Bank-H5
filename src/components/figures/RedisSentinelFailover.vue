<script setup>
/**
 * Redis 哨兵的四步故障转移（题 8009）。
 *
 * 核心洞察：主观下线只是「我认为」，客观下线要「大家同意」，
 * 切换由选出来的 Leader 哨兵执行 —— 三层都是为了避免单点误判。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 276" role="img" aria-label="哨兵四步：主观下线、客观下线达到 quorum、选举 Leader 哨兵、Leader 执行切换；选新主按优先级、复制偏移量、runid 依次比较">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">主观只是「我认为」，客观要「大家同意」，切换由 Leader 执行</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四步，前三步都在判断该不该切</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">① 主观下线：单哨兵按 down-after-milliseconds 判定，只代表自己</text>

      <path d="M170 64 L170 70" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="70" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="87" font-size="8.5" fill="var(--fig-text)">② 客观下线：向其他哨兵求证，认为下线的票数 ≥ quorum</text>

      <path d="M170 96 L170 102" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="102" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="14" y="119" font-size="8.5" fill="var(--fig-text)">③ 选 Leader：多数票且 ≥ quorum；一个纪元内每个哨兵只投一票</text>

      <path d="M170 128 L170 134" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="134" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="151" font-size="8.5" fill="var(--fig-text)">④ 执行切换：新主 SLAVE NO ONE，其余从库指向新主</text>

      <text x="6" y="180" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">选新主的四个依据（依次排除）</text>

      <rect x="6" y="186" width="328" height="52" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="199" font-size="8.5" fill="var(--fig-text)">① 排除已下线、响应慢的从库</text>
      <text x="14" y="211" font-size="8.5" fill="var(--fig-text)">② 选 slave-priority 最高的</text>
      <text x="14" y="223" font-size="8.5" fill="var(--fig-text)">③ 优先级相同选复制偏移量最大的（数据最新）</text>
      <text x="14" y="235" font-size="8.5" fill="var(--fig-text)">④ 再相同，选 runid 最小的</text>

      <text x="6" y="256" font-size="8.5" fill="#e5484d">哨兵要奇数且 ≥ 3，否则网络分区时两边各自选出主库</text>
      <text x="6" y="270" font-size="8.5" fill="var(--fig-muted)">只有主库做客观下线判断 —— 从库故障只记主观，不触发切换</text>
    </svg>
    <figcaption>SDOWN → ODOWN（≥ quorum）→ 选 Leader → 切换；哨兵要奇数且至少 3 个</figcaption>
  </figure>
</template>
