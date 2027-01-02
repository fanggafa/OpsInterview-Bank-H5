<script setup>
/**
 * 快照为什么不能替代备份（题 5003）。
 *
 * 核心洞察：快照是「时间点视图」，不是「独立副本」——
 * 它与原盘共享底层数据块，所以和原盘共存亡。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 264" role="img" aria-label="快照是写时复制的时间点视图，与原盘共享底层块；同一存储、依赖原盘、拖慢性能、非一致快照、防不了勒索五个理由说明它不能替代备份">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">快照是「时间点视图」，不是「独立副本」</text>

      <rect x="6" y="22" width="328" height="32" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">本质：写时复制 COW</text>
      <text x="14" y="48" font-size="8.5" fill="var(--fig-text)">新写入落到增量文件，原数据不动 —— 但它与原盘共享底层块</text>

      <text x="6" y="74" font-size="8.5" font-weight="700" fill="#e5484d">五个不能替代备份的理由</text>

      <rect x="6" y="80" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="93" font-size="8.5" fill="var(--fig-text)">① 同一存储：阵列或宿主机故障，快照与原盘一起丢</text>

      <rect x="6" y="102" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="115" font-size="8.5" fill="var(--fig-text)">② 依赖原盘：原盘损坏，快照引用的块也跟着没了</text>

      <rect x="6" y="124" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="137" font-size="8.5" fill="var(--fig-text)">③ 拖慢性能：快照链越长，读要穿越多层</text>

      <rect x="6" y="146" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="159" font-size="8.5" fill="var(--fig-text)">④ 不是一致备份：运行中 VM 有一半状态在内存，要先 quiesce</text>

      <rect x="6" y="168" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="181" font-size="8.5" fill="var(--fig-text)">⑤ 防不了勒索：拿到管理口就能删快照，离线或不可变才算数</text>

      <text x="6" y="206" font-size="8.5" font-weight="700" fill="var(--fig-text)">正确的组合：两种都要，分工不同</text>

      <rect x="6" y="212" width="160" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="226" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">快照：短期后悔药</text>
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">留 1~3 天，验证完就删</text>

      <rect x="174" y="212" width="160" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="182" y="226" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">备份：长期安全网</text>
      <text x="182" y="238" font-size="8.5" fill="var(--fig-text)">独立介质 + 多时间点 + 异地</text>

      <text x="6" y="258" font-size="8.5" fill="var(--fig-muted)">两者取舍不是省钱问题，而是「出事那天能不能救回来」</text>
    </svg>
    <figcaption>快照与原盘共存亡，只能当短期后悔药；备份要独立存储、多时间点、异地，才叫安全网</figcaption>
  </figure>
</template>
