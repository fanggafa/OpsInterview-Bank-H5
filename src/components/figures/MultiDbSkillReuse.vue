<script setup>
/**
 * 多库运维：哪些能力可复用、哪些必须逐库学（题 17075）。
 *
 * 核心洞察：可复用的是方法论与工程能力，必须学的是内部机制与专属工具 ——
 * 认清这条分界线，多库运维才不至于每换一个库就从零开始。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 248" role="img" aria-label="多库运维分界：排障方法论、容量、高可用、备份变更、可观测安全可复用；内部机制、专属工具、调优参数、各自的坑必须逐库学">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">横向方法能复用，纵向机制只能逐库学 —— 认不清这条线就会重复踩坑</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">可复用的：方法论与工程能力</text>
      <rect x="6" y="38" width="328" height="80" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">① 排障五步：现象 → 影响面 → 时间轴 → 分层 → 验证</text>
      <text x="14" y="66" font-size="7.5" fill="var(--fig-text)">② 容量规划：留 30% 余量，验证挂一台仍能撑住</text>
      <text x="14" y="80" font-size="7.5" fill="var(--fig-text)">③ 高可用：冗余 + 检测 + 切换 + 脑裂防护 + 演练</text>
      <text x="14" y="94" font-size="7.5" fill="var(--fig-text)">④ 备份与变更：RPO/RTO 定义、评审 → 灰度 → 回滚</text>
      <text x="14" y="108" font-size="7.5" fill="var(--fig-text)">⑤ 可观测与安全：同一套体系能接所有库</text>

      <text x="6" y="138" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">必须逐库学的：机制与专属工具</text>
      <rect x="6" y="144" width="328" height="80" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="158" font-size="7.5" fill="var(--fig-text)">① 机制：InnoDB 的 B+ 树 / PG 的 VACUUM / Redis 单线程</text>
      <text x="14" y="172" font-size="7.5" fill="var(--fig-text)">② 工具：EXPLAIN ANALYZE、SLOWLOG、explain()</text>
      <text x="14" y="186" font-size="7.5" fill="var(--fig-text)">③ 参数：名字与含义完全不同，经验不能直接迁移</text>
      <text x="14" y="200" font-size="7.5" fill="var(--fig-text)">④ 各自的坑：无主键表、长事务、大 key、分片键</text>
      <text x="14" y="214" font-size="7.5" fill="var(--fig-node-b)">机制不懂，就无法解释「为什么慢」</text>

      <text x="6" y="240" font-size="7.5" fill="var(--fig-node-c)">T 型能力：人人会横向方法，每种库指定一名 owner 深挖纵向</text>
    </svg>
    <figcaption>方法可复用以提高效率，机制必须深挖以保证安全；两者缺一都不成</figcaption>
  </figure>
</template>
