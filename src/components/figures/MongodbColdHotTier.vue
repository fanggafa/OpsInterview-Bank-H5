<script setup>
/**
 * MongoDB SSD 成本高的正解：归档 + 冷热分离（题 3606）。
 *
 * 核心洞察：MongoDB 删数据不会自动归还磁盘 ——
 * 只 delete 不 compact，成本一点都不会降。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="2TB 三副本六 TB 冷热账：归档后降到约两千五百元每月；归档三步是先导出到对象存储再删再 compact；降副本会失去多数派，换机械盘 IOPS 不够，压缩只是补充">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">删除不等于回收 —— 不 compact，磁盘一点都不会少</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">先把账算清</text>

      <rect x="6" y="38" width="328" height="44" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">现状：2 TB × 3 副本 = 6 TB，SSD 约 1 元/GB → 约 6100 元/月</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">其中 60% 是一年前的历史订单，完全不该留在热库</text>
      <text x="14" y="74" font-size="8.5" fill="#e5484d">归档后约 2500 元/月，降幅近六成</text>

      <text x="6" y="100" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">归档三步，第三步最常被忘</text>

      <rect x="6" y="106" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="119" font-size="8.5" fill="var(--fig-text)">① 导出到对象存储，确认可读（mongoexport 或 mongodump）</text>

      <rect x="6" y="130" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="143" font-size="8.5" fill="var(--fig-text)">② 确认归档可读后再删除（顺序反了就是不可逆丢数据）</text>

      <rect x="6" y="154" width="328" height="28" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="167" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 回收空间：compact 或副本集滚动 compact</text>
      <text x="14" y="178" font-size="8.5" fill="var(--fig-node-c)">WiredTiger 的删除只是标记，不 compact 磁盘不会归还</text>

      <text x="6" y="202" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">冷热分离是更完整的答案</text>

      <rect x="6" y="208" width="328" height="34" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="221" font-size="8.5" fill="var(--fig-text)">热库 SSD 存最近 3~6 个月；温库低配或 HDD 存半年到两年</text>
      <text x="14" y="233" font-size="8.5" fill="var(--fig-text)">冷库存对象存储；入口按时间路由，对上层屏蔽差异</text>

      <text x="6" y="258" font-size="8.5" font-weight="700" fill="var(--fig-text)">另外三个选项为什么不是首选</text>
      <text x="6" y="273" font-size="8.5" fill="var(--fig-text)">降副本到 2：失去多数派，挂一台就无法选主，是可用性妥协</text>
      <text x="6" y="285" font-size="8.5" fill="var(--fig-text)">换机械盘：随机读 IOPS 差两个数量级，索引查询慢到不可用</text>
      <text x="6" y="297" font-size="8.5" fill="var(--fig-text)">开压缩：只能省三成多，且不解决「历史数据不该在热库」</text>
    </svg>
    <figcaption>归档要三步：先导出、确认可读再删、最后 compact；只删不 compact 空间不会归还</figcaption>
  </figure>
</template>
