<script setup>
/**
 * AZ 故障时的连锁反应与提高存活率的五件事（题 7023）。
 *
 * 核心洞察：存活率取决于「最短的那块板」——
 * 只要有一个组件是单 AZ，双 AZ 就是伪高可用。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="AZ 故障时该区资源救不回来只能靠另一区顶上；伪高可用五种情形都源于某个组件单 AZ；提高存活率五件事：盘点单 AZ、无状态化与容量、依赖双 AZ、数据层跨 AZ、演练">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">故障 AZ 里的东西基本救不回来，只能靠另一个 AZ 顶上</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">连锁反应</text>
      <rect x="6" y="38" width="328" height="42" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">该 AZ 的 ECS 全部失联；RDS 主实例切到另一 AZ 的备</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">SLB 自动摘除该 AZ 的后端 —— 这三件是平台自动做的</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-node-a)">但只读实例、单 AZ 内部服务、单 AZ 数据库，平台救不了</text>

      <text x="6" y="102" font-size="8.5" font-weight="700" fill="#e5484d">伪高可用的五种情形</text>
      <rect x="6" y="108" width="328" height="46" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="122" font-size="8.5" fill="var(--fig-text)">应用双 AZ，但数据库单 AZ ｜ 某内部服务（认证/配置）单 AZ</text>
      <text x="14" y="134" font-size="8.5" fill="var(--fig-text)">对象存储是单 AZ 冗余 ｜ NAS/文件存储单 AZ ｜ 备份只在同一 AZ</text>
      <text x="14" y="147" font-size="8.5" fill="#e5484d">任何一个单 AZ 组件，都会让整套双活退回单点</text>

      <text x="6" y="174" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">提高存活率的五件事（按收益排序）</text>

      <rect x="6" y="180" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">① 逐项盘点单 AZ 组件：ECS / RDS / Redis / NAS / MQ / 内部服务</text>

      <rect x="6" y="206" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="221" font-size="8.5" fill="var(--fig-text)">② 应用无状态化，且另一 AZ 容量要能承接 2 倍流量</text>

      <rect x="6" y="232" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="247" font-size="8.5" fill="var(--fig-text)">③ 内部依赖也双 AZ ｜ ④ 数据层确认跨 AZ ｜ ⑤ 演练验证</text>

      <text x="6" y="272" font-size="8.5" fill="var(--fig-node-d)">「容量只按 1x 准备」是双 AZ 最常见的漏洞：平时各跑一半，挂一个就超载</text>
    </svg>
    <figcaption>存活率取决于最短的那块板：逐项盘点单 AZ 组件，并让另一 AZ 能承接全量流量</figcaption>
  </figure>
</template>
