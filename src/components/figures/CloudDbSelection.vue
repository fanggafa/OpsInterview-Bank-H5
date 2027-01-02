<script setup>
/**
 * 云上数据库的三条路线与四个选型判断（题 7040）。
 *
 * 核心洞察：多数场景用 RDS 就够 ——
 * 需要特殊定制才自建（且必须有 DBA），单表超亿才考虑云原生。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 272" role="img" aria-label="云数据库三条路线：RDS 托管适合多数场景、ECS 自建需有 DBA、云原生适合单表超一亿；四个选型判断看数据量、QPS、DBA、特殊需求">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三条路线按「运维投入 vs 性能与成本」权衡，多数场景 RDS 就够</text>

      <rect x="6" y="24" width="328" height="40" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① RDS 托管 —— 多数场景首选</text>
      <text x="14" y="50" font-size="8.5" fill="var(--fig-text)">厂商管高可用、备份、升级；不能登机器，规格与插件有上限</text>
      <text x="14" y="61" font-size="8.5" fill="var(--fig-node-a)">同规格约为自建 ECS 的 1.5~2 倍，买的是省下来的运维人力</text>

      <rect x="6" y="70" width="328" height="40" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="84" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② ECS 自建 —— 完全可控</text>
      <text x="14" y="96" font-size="8.5" fill="var(--fig-text)">适合特定版本分支、特殊插件、需要 SUPER 权限的场景</text>
      <text x="14" y="107" font-size="8.5" fill="var(--fig-node-b)">团队没有 DBA 就别自建，运维负担会压垮人</text>

      <rect x="6" y="116" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="130" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 云原生（PolarDB / TiDB / OB）</text>
      <text x="14" y="142" font-size="8.5" fill="var(--fig-text)">存算分离、一写多读、水平扩展，能突破单机上限</text>
      <text x="14" y="153" font-size="8.5" fill="var(--fig-node-c)">成本高、迁移复杂、生态不如 MySQL —— 别为未来提前上</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个选型判断（按顺序问）</text>

      <rect x="6" y="182" width="328" height="42" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="196" font-size="8.5" fill="var(--fig-text)">① 数据量多大？（&lt; 2TB 用 RDS 足够）　② QPS 多高？</text>
      <text x="14" y="208" font-size="8.5" fill="var(--fig-text)">③ 有 DBA 吗？（没有就别自建）　④ 有版本/插件/权限需求吗？</text>
      <text x="14" y="220" font-size="8.5" fill="var(--fig-node-d)">还要多问一句：将来能不能迁走，避免被单一形态锁死</text>

      <text x="6" y="248" font-size="8.5" font-weight="700" fill="#e5484d">只有单表超 1 亿行、QPS 很高时，才值得付云原生的代价</text>
      <text x="6" y="264" font-size="8.5" fill="var(--fig-text)">NoSQL 侧：Redis / MongoDB 建议托管，副本集与集群运维太重</text>
    </svg>
    <figcaption>多数用 RDS 省心，要定制才自建（得有 DBA），超亿行高并发才上云原生</figcaption>
  </figure>
</template>
