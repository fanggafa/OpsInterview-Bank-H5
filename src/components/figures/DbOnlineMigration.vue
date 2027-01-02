<script setup>
/**
 * 不停机迁移的四阶段（题 17056）。
 *
 * 核心洞察：难点不在「搬数据」，而在「保证搬对 + 随时能退」——
 * 所以校验与回滚方案的权重，远高于迁移工具本身。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 272" role="img" aria-label="不停机迁移四个阶段：双写上线、全量搬加增量追平、数据校验、灰度切读切写；切写放最后因为切写后回滚要靠反向同步">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">四阶段顺序不能换：难点是「搬对」和「能退」，不是搬数据</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">① 双写上线</text>
      <rect x="6" y="38" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">应用同时写旧库和新库，跨库无事务，只能做到最终一致</text>
      <text x="14" y="66" font-size="8.5" fill="var(--fig-node-a)">任一方失败要记日志 + 异步补偿，绝不能静默忽略</text>

      <path d="M170 72 L170 82" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <text x="6" y="96" font-size="8.5" font-weight="700" fill="var(--fig-text)">② 全量搬 + 增量追平</text>
      <rect x="6" y="102" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="117" font-size="8.5" fill="var(--fig-text)">记下全量开始时的 binlog 位点 A，搬完再重放 A 之后的变更</text>
      <text x="14" y="130" font-size="8.5" fill="var(--fig-node-b)">这是全程最容易出错的一步：漏一段位点，数据就永久错一截</text>

      <path d="M170 136 L170 146" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <text x="6" y="160" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 数据校验（权重最高）</text>
      <rect x="6" y="166" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="181" font-size="8.5" fill="var(--fig-text)">四层：条数 → 关键字段哈希 → 随机抽样 → 业务聚合指标</text>
      <text x="14" y="194" font-size="8.5" fill="var(--fig-node-c)">「条数一致」远远不够 —— 内容错了，条数也可能一样</text>

      <path d="M170 200 L170 210" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <text x="6" y="224" font-size="8.5" font-weight="700" fill="var(--fig-text)">④ 灰度切读 → 全量读 → 切写</text>
      <rect x="6" y="230" width="328" height="30" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="245" font-size="8.5" fill="var(--fig-text)">1% → 10% → 50% → 100%，每步看错误率、慢查询、下单成功率</text>
      <text x="14" y="256" font-size="8.5" fill="var(--fig-node-d)">切读能秒级回退；切写之后旧库停更，回滚要靠反向同步</text>
    </svg>
    <figcaption>切写必须放最后且留一周观察期；能接受 5 分钟停写时，停机迁移成本低一个数量级</figcaption>
  </figure>
</template>
