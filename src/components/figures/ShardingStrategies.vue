<script setup>
/**
 * 分库分表的两个方向、四种策略与五个新问题（题 7618）。
 *
 * 核心洞察：分片键只能选一个维度，另一维度就得广播查询 ——
 * 没有完美分片键，这正是「能不拆就不拆」的根本原因。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="分库分表：垂直按业务或列拆、水平按行拆；四种分片策略是范围、哈希、一致性哈希、按业务键；分片键只能选最频繁的一个维度，并会引入五个新问题">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">分片键只能选一个维度，另一维度就得广播查询</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">两个方向</text>

      <rect x="6" y="38" width="160" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">垂直拆分</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">按业务或列拆，解耦降压力</text>

      <rect x="174" y="38" width="160" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">水平拆分</text>
      <text x="182" y="64" font-size="8.5" fill="var(--fig-text)">按行拆，解决单表过大</text>

      <text x="6" y="92" font-size="8.5" font-weight="700" fill="var(--fig-text)">四种分片策略</text>

      <rect x="6" y="98" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="111" font-size="8.5" fill="var(--fig-text)">范围：易扩容、范围查询快，但新数据全挤进最后一片</text>

      <rect x="6" y="120" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="133" font-size="8.5" fill="var(--fig-text)">哈希：数据均匀，但扩容要迁移大量数据</text>

      <rect x="6" y="142" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="155" font-size="8.5" fill="var(--fig-text)">一致性哈希：扩容只影响相邻段，实现复杂</text>

      <rect x="6" y="164" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="177" font-size="8.5" fill="var(--fig-text)">按业务键：同维度数据同片，跨维度要扫全部分片</text>

      <text x="6" y="202" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">分片键选谁：查询最频繁的那个维度</text>
      <rect x="6" y="208" width="328" height="28" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="221" font-size="8.5" fill="var(--fig-text)">选 user_id → 查某用户快，按订单号查要扫全部片</text>
      <text x="14" y="232" font-size="8.5" fill="var(--fig-node-c)">反过来同理，没有完美分片键</text>

      <text x="6" y="256" font-size="8.5" font-weight="700" fill="#e5484d">引入的五个新问题</text>
      <rect x="6" y="262" width="328" height="30" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="275" font-size="8.5" fill="var(--fig-text)">跨片 JOIN ｜ 跨片事务 ｜ 跨片分页排序 ｜ 全局唯一 ID ｜ 扩容迁移</text>
      <text x="14" y="287" font-size="8.5" fill="#e5484d">能不拆就不拆：先索引 → SQL → 读写分离 → 归档 → 分区表</text>
    </svg>
    <figcaption>分片键只能覆盖一个维度；先把索引、读写分离、归档、分区表做完再考虑拆</figcaption>
  </figure>
</template>
