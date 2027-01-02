<script setup>
/**
 * OceanBase 与 TiDB 的扩容方式差异（题 19037）。
 *
 * 核心洞察：OceanBase 扩的是「租户额度」（资源隔离），
 * TiDB 扩的是「Region 分布」（集群均衡）—— 一个是调额度，一个是调分布。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 190" role="img" aria-label="OceanBase 通过调整租户 Unit 规格扩容，TiDB 通过加节点并等 PD 搬迁 Region 扩容；两者都只能解决总量不足，解决不了分布不均">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">OceanBase 扩的是「租户额度」，TiDB 扩的是「Region 分布」</text>

      <rect x="6" y="28" width="160" height="22" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="43" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">OceanBase</text>

      <rect x="174" y="28" width="160" height="22" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="182" y="43" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">TiDB</text>

      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">改 Unit 规格（CPU / 内存）</text>
      <text x="14" y="78" font-size="8.5" fill="var(--fig-text)">或加 OBServer 节点</text>
      <text x="14" y="92" font-size="8.5" fill="var(--fig-text)">RootService 搬分区</text>
      <text x="14" y="106" font-size="8.5" fill="var(--fig-text)">租户之间资源硬隔离</text>

      <text x="182" y="64" font-size="8.5" fill="var(--fig-text)">加 TiKV 节点</text>
      <text x="182" y="78" font-size="8.5" fill="var(--fig-text)">PD 自动搬 Region</text>
      <text x="182" y="92" font-size="8.5" fill="var(--fig-text)">加 TiDB Server 只提算力</text>
      <text x="182" y="106" font-size="8.5" fill="var(--fig-text)">集群级，没有租户概念</text>

      <text x="6" y="132" font-size="8.5" font-weight="700" fill="var(--fig-text)">共同前提：扩容只解决「总量不够」</text>

      <rect x="6" y="138" width="328" height="44" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="152" font-size="8.5" fill="var(--fig-text)">热点分区、自增主键、时间分区 —— 加机器后仍集中在一台</text>
      <text x="14" y="164" font-size="8.5" fill="var(--fig-text)">扩容后必须对比「分区 / Region 分布」与慢查询</text>
      <text x="14" y="176" font-size="8.5" fill="var(--fig-node-c)">只看「加了几台」不算验收</text>
    </svg>
    <figcaption>OB 调租户额度、TiDB 调 Region 分布；两者都治不了分布不均</figcaption>
  </figure>
</template>
