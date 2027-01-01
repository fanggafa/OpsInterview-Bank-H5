<script setup>
/**
 * PostgreSQL 与 MySQL 的 MVCC 实现差异（题 17010）。
 *
 * 核心洞察：PG 把旧版本留在表里、靠 VACUUM 回收；
 * MySQL 把旧版本放 undo、靠 purge 回收 —— 决定了「谁更容易膨胀」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 226" role="img" aria-label="PostgreSQL 追加式 MVCC 把旧版本留在表内靠 VACUUM 回收，MySQL InnoDB 原地更新把旧值写入 undo 靠 purge 回收；两者膨胀位置与长事务表现不同">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">旧版本放哪，决定了膨胀发生在哪、长事务拖垮的是谁</text>

      <rect x="6" y="26" width="160" height="22" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="41" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">PostgreSQL</text>

      <rect x="174" y="26" width="160" height="22" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="182" y="41" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">MySQL InnoDB</text>

      <text x="14" y="62" font-size="7.5" fill="var(--fig-text)">UPDATE 不覆盖：追加新版本</text>
      <text x="14" y="76" font-size="7.5" fill="var(--fig-text)">旧版本留在表文件的页里</text>
      <text x="14" y="90" font-size="7.5" fill="var(--fig-text)">可见性靠 xmin / xmax 比对</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-node-a)">回收者：VACUUM</text>

      <text x="182" y="62" font-size="7.5" fill="var(--fig-text)">原地更新，旧值写进 undo</text>
      <text x="182" y="76" font-size="7.5" fill="var(--fig-text)">版本链靠 roll_ptr 串联</text>
      <text x="182" y="90" font-size="7.5" fill="var(--fig-text)">可见性沿 undo 链回溯</text>
      <text x="182" y="104" font-size="7.5" fill="var(--fig-node-b)">回收者：purge 线程</text>

      <text x="6" y="132" font-size="8.5" font-weight="700" fill="var(--fig-text)">膨胀位置不同，监控指标也不同</text>

      <rect x="6" y="138" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="157" font-size="7.5" fill="var(--fig-text)">PG：表膨胀 + 扫描变慢 → 盯 n_dead_tup、膨胀率</text>

      <rect x="6" y="172" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="191" font-size="7.5" fill="var(--fig-text)">MySQL：undo 膨胀 + 版本链变长 → 盯 history_list_length</text>

      <text x="6" y="220" font-size="7.5" fill="#e5484d">长事务两边都怕：PG 挡住 VACUUM、MySQL 挡住 purge，只是表现不同</text>
    </svg>
    <figcaption>PG 旧版本留在表里等 VACUUM、MySQL 放 undo 等 purge；长事务两边都拖垮</figcaption>
  </figure>
</template>
