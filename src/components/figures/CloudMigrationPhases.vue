<script setup>
/**
 * 在线迁移到公有云的五个阶段与风险点（题 7135）。
 *
 * 核心洞察：在线迁移的成本在「双向同步 + 对账 + 灰度」，
 * 能不能接受 2~4 小时停机窗口，先问清楚再决定做不做在线。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 276" role="img" aria-label="在线迁云五阶段：调研评估、云上环境就绪、数据同步与双向同步、灰度切流、回滚兜底；核心风险是依赖漏盘、网络未通、过早释放机房资源">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">核心是「数据能追平 + 流量能切回」，不是把机器搬过去</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五阶段，顺序不能换</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">① 调研评估：依赖清单 / 数据量 / 峰值 / 不能动的部分</text>

      <rect x="6" y="68" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="85" font-size="8.5" fill="var(--fig-text)">② 云上环境就绪：VPC、专线、RDS、监控与日志</text>

      <rect x="6" y="98" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="14" y="115" font-size="8.5" fill="var(--fig-text)">③ 数据同步：全量 + 增量，切换期做成双向才有回头路</text>

      <rect x="6" y="128" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="145" font-size="8.5" fill="var(--fig-text)">④ 灰度切流：内部 → 1% → 5% → 10% → 非核心 → 核心</text>

      <rect x="6" y="158" width="328" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="175" font-size="8.5" fill="var(--fig-text)">⑤ 回滚兜底：机房资源不释放，稳定 1~2 周再退</text>

      <text x="6" y="204" font-size="8.5" font-weight="700" fill="#e5484d">三个最容易踩的坑</text>

      <rect x="6" y="210" width="328" height="44" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="224" font-size="8.5" fill="var(--fig-text)">依赖漏盘：漏一个依赖就切不过去，这是迁移失败的头号原因</text>
      <text x="14" y="236" font-size="8.5" fill="var(--fig-text)">专线未通：开通要数周，是整条迁移路径上的关键路径</text>
      <text x="14" y="248" font-size="8.5" fill="var(--fig-text)">过早退机房：切完就释放，出问题回不去，最常见的后悔</text>

      <text x="6" y="270" font-size="8.5" fill="var(--fig-node-c)">能接受 2~4 小时停机时，停机迁移比在线迁移简单可靠得多</text>
    </svg>
    <figcaption>在线迁移真正的成本在双向同步、对账与灰度；能接受停机窗口就别硬做在线</figcaption>
  </figure>
</template>
