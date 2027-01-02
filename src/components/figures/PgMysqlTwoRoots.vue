<script setup>
/**
 * PostgreSQL 与 MySQL 的两条底层设计差异（题 17500）。
 *
 * 核心洞察：PG 的运维特性几乎都能从「多进程模型 + 追加式 MVCC」这两条推出来；
 * 记住根因比记结论更省力。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 232" role="img" aria-label="PostgreSQL 与 MySQL 的差异归结为多进程模型与追加式 MVCC 两条底层设计，并由此推出连接、空间与长事务三类运维差异">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">PG 与 MySQL 的运维差异，几乎都能从这两条底层设计推出来</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">根因一：多进程模型（每连接一个后端进程）</text>

      <rect x="6" y="38" width="328" height="48" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">MySQL：单进程多线程，线程共享内存，连接开销小</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">PG：postmaster 派生，每个连接一个独立进程</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-node-a)">→ 连接数一高就崩；连接池不是优化项，而是生存必需</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-text)">根因二：追加式 MVCC（旧版本留在堆表里）</text>

      <rect x="6" y="110" width="328" height="48" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="124" font-size="8.5" fill="var(--fig-text)">MySQL InnoDB：原地更新，旧值写 UNDO，靠 purge 回收</text>
      <text x="14" y="136" font-size="8.5" fill="var(--fig-text)">PG：新旧版本都留在堆表，靠 xmin / xmax 判可见性</text>
      <text x="14" y="148" font-size="8.5" fill="var(--fig-node-b)">→ VACUUM 必须存在；表会膨胀；长事务是万恶之源</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">两条根因推出的运维差异</text>

      <rect x="6" y="182" width="328" height="44" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="196" font-size="8.5" fill="var(--fig-text)">连接：PG 必须上 PgBouncer；work_mem 按进程 × 按算子算</text>
      <text x="14" y="208" font-size="8.5" fill="var(--fig-text)">空间：PG 盯 dead tuple 与膨胀率；MySQL 盯 undo 空间</text>
      <text x="14" y="220" font-size="8.5" fill="var(--fig-text)">长事务：PG 挡 VACUUM，MySQL 挡 purge —— 两边都怕</text>
    </svg>
    <figcaption>两条根因是多进程模型与追加式 MVCC；连接、空间、长事务的差异都由它们推出</figcaption>
  </figure>
</template>
