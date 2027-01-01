<script setup>
/**
 * PG 磁盘 40% → 95% 的分支排查（题 17539）。
 *
 * 核心洞察：第一步不是「找大表」，而是「分清哪类文件在涨」——
 * pg_wal、表/索引、临时文件三类的成因和处置完全不同。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 302" role="img" aria-label="PG 磁盘暴涨先按目录分流：pg_wal 是归档失败或复制槽积压、base 是膨胀或真实增长、pgsql_tmp 是超大排序；再按 dead_pct 区分膨胀与增长，最后排除长事务与日志未轮转">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">第一步不是找大表，而是分清哪类文件在涨</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：du -sh 把目录分开看</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="7.5" fill="var(--fig-text)">pg_wal → 归档卡住 / 复制槽未消费 / max_wal_size 过大</text>

      <rect x="6" y="62" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="77" font-size="7.5" fill="var(--fig-text)">base → 表膨胀 / 大表真实增长 / 临时表</text>

      <rect x="6" y="86" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="101" font-size="7.5" fill="var(--fig-text)">base/pgsql_tmp → 有查询在做超大排序，work_mem 不够</text>

      <rect x="6" y="110" width="328" height="22" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="125" font-size="7.5" fill="var(--fig-text)">pg_tblspc → 表空间挂载的那块盘，单独扩容</text>

      <text x="6" y="150" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">第二步：涨的是膨胀还是真实数据</text>

      <rect x="6" y="156" width="328" height="46" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="170" font-size="7.5" fill="var(--fig-text)">dead_pct 高于 30% → 膨胀，用 pg_repack 在线整理</text>
      <text x="14" y="182" font-size="7.5" fill="var(--fig-text)">n_live_tup 一起涨 → 真实增长，做归档或分区表</text>
      <text x="14" y="194" font-size="7.5" fill="var(--fig-text)">只有索引涨、表没涨 → 索引膨胀，REINDEX</text>

      <text x="6" y="220" font-size="8.5" font-weight="700" fill="#e5484d">最容易漏的三个隐蔽原因</text>

      <rect x="6" y="226" width="328" height="46" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="240" font-size="7.5" fill="var(--fig-text)">长事务与长快照挡住 VACUUM：查 idle in transaction</text>
      <text x="14" y="252" font-size="7.5" fill="var(--fig-text)">pg_dump 正在跑，它持快照，同样挡住回收</text>
      <text x="14" y="264" font-size="7.5" fill="var(--fig-text)">log_directory 下的日志没轮转，也会吃掉磁盘</text>

      <text x="6" y="286" font-size="7.5" fill="var(--fig-node-c)">应急换空间：确认归档成功后再 pg_archivecleanup，废弃槽直接 drop</text>
      <text x="6" y="297" font-size="7.5" fill="var(--fig-muted)">复发靠监控：pg_wal 目录大小、复制槽积压、归档失败时间</text>
    </svg>
    <figcaption>先按四类文件分流，再判膨胀与真实增长；长事务和 pg_dump 是最易漏的隐性原因</figcaption>
  </figure>
</template>
