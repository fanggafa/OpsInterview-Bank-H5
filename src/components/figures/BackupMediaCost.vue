<script setup>
/**
 * 备份系统的四种介质成本对比与分层组合（题 4616）。
 *
 * 核心洞察：按「恢复频率」分层，而不是选一种介质打天下 ——
 * 全部放标准层贵三倍，全放磁带则恢复慢到不可用。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="250TB 保留一年的四种介质成本：对象存储标准、归档层、自建 Ceph、磁带库，3 年 TCO 从 110 万降到 8 万；推荐按恢复频率分三层">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">单一介质都不划算：按恢复频率分层才是答案</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四种介质的账（250TB / 3 年 TCO）</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="55" font-size="7.5" fill="var(--fig-text)">对象存储标准层</text>
      <text x="150" y="55" font-size="7.5" fill="#e5484d">110 万 ｜ 1476 元/TB ｜ 秒级</text>

      <rect x="6" y="68" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="85" font-size="7.5" fill="var(--fig-text)">对象存储归档层</text>
      <text x="150" y="85" font-size="7.5" fill="var(--fig-node-a)">30 万 ｜ 404 元/TB ｜ 分钟级</text>

      <rect x="6" y="98" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="115" font-size="7.5" fill="var(--fig-text)">自建 Ceph / NAS</text>
      <text x="150" y="115" font-size="7.5" fill="var(--fig-node-b)">16 万 ｜ 217 元/TB ｜ 秒级</text>

      <rect x="6" y="128" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="145" font-size="7.5" fill="var(--fig-text)">磁带库 LTO-9</text>
      <text x="150" y="145" font-size="7.5" fill="var(--fig-node-c)">8~20 万 ｜ 45~80 元 ｜ 小时级</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">推荐：按恢复频率分三层</text>

      <rect x="6" y="182" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="196" font-size="7.5" fill="var(--fig-text)">最近 30 天 → 标准层（最可能真被恢复）</text>
      <text x="14" y="208" font-size="7.5" fill="var(--fig-text)">30 天到 1 年 → 归档层（偶尔恢复）</text>
      <text x="14" y="220" font-size="7.5" fill="var(--fig-text)">超过 1 年 → 磁带（合规留存）</text>

      <text x="6" y="250" font-size="8.5" font-weight="700" fill="#e5484d">容易漏算的额外成本</text>
      <text x="6" y="266" font-size="7.5" fill="var(--fig-text)">出网流量：恢复 10TB 约 5000 元，一次灾难可能几十万</text>
      <text x="6" y="278" font-size="7.5" fill="var(--fig-text)">人力：自建 Ceph 一个人 25 万/年，摊下来比存储本身还贵</text>
      <text x="6" y="290" font-size="7.5" fill="var(--fig-text)">还有演练成本与合规要求（异地保存、不可篡改）</text>
    </svg>
    <figcaption>全部放标准层贵三倍，全放磁带恢复太慢；按恢复频率分三层能省三分之二</figcaption>
  </figure>
</template>
