<script setup>
/**
 * 一条 SQL 在 MySQL 里的执行链路（题 7616）。
 *
 * 核心洞察：权限在连接器校验，执行计划在优化器决定，真正读数据在存储引擎 ——
 * 三层对应三个完全不同的问题现场。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="SQL 执行五层：连接器校验权限、解析器做语法分析、优化器选索引出执行计划、执行器按计划取数、存储引擎从缓冲池或磁盘读页">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">权限在第一层、计划在第三层、真读数据在第五层</text>

      <rect x="96" y="22" width="148" height="20" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="170" y="36" font-size="7.5" text-anchor="middle" fill="var(--fig-text)">客户端发来 SQL</text>

      <path d="M170 42 L170 48" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />

      <rect x="6" y="50" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">① 连接器：认证、权限、连接池 —— 改权限要重连才生效</text>

      <rect x="6" y="78" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="93" font-size="7.5" fill="var(--fig-text)">② 解析器：词法 + 语法 —— 报 syntax error 就在这一层</text>

      <rect x="6" y="106" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="14" y="121" font-size="7.5" fill="var(--fig-text)">③ 优化器：选索引、定 JOIN 顺序 —— EXPLAIN 看到的就是它</text>

      <rect x="6" y="134" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="149" font-size="7.5" fill="var(--fig-text)">④ 执行器：按计划逐行取数，调用引擎接口</text>

      <rect x="6" y="162" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="177" font-size="7.5" fill="var(--fig-text)">⑤ 存储引擎：InnoDB 缓冲池命中就返回，未命中才读盘</text>

      <text x="6" y="204" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">UPDATE 比查询多三步</text>

      <rect x="6" y="210" width="328" height="44" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="223" font-size="7.5" fill="var(--fig-text)">写 undo 记旧值 → 改缓冲池页（脏页）→ 写 redo 两阶段提交</text>
      <text x="14" y="235" font-size="7.5" fill="var(--fig-text)">顺序：redo prepare → 刷脏页 → binlog → redo commit</text>
      <text x="14" y="247" font-size="7.5" fill="var(--fig-node-b)">所以崩溃能恢复：redo 已落盘，脏页没刷完也能重放</text>

      <text x="6" y="272" font-size="7.5" fill="var(--fig-muted)">EXPLAIN 的 rows 与实扫量不符</text>
      <text x="6" y="284" font-size="7.5" fill="var(--fig-text)">→ 优化器靠统计信息估算，过期就不准，可 ANALYZE TABLE</text>
    </svg>
    <figcaption>五层的分工决定了排查入口：报错看解析器、计划差看优化器、读盘多看存储引擎</figcaption>
  </figure>
</template>
