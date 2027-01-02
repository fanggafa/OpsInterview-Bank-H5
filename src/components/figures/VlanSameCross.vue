<script setup>
/**
 * 同 VLAN 走二层、跨 VLAN 必须过三层（题 9516）。
 *
 * 核心洞察：VLAN 隔离的是广播域，不是网段 ——
 * 所以「同 VLAN 不通网关也能通，跨 VLAN 一定过网关」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="VLAN 用逻辑广播域做隔离：Access 口连终端不带标签只承载一个 VLAN，Trunk 口带 802.1Q 标签可承载多个；同 VLAN 二层直接转发，跨 VLAN 必须经单臂路由或三层交换机 SVI">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">VLAN 隔离的是广播域，不是网段 —— 这决定了两条路径</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">两种链路</text>

      <rect x="6" y="38" width="160" height="40" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">Access 口</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">连终端，帧不带标签</text>
      <text x="14" y="74" font-size="8.5" fill="var(--fig-text)">只承载 1 个 VLAN</text>

      <rect x="174" y="38" width="160" height="40" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">Trunk 口</text>
      <text x="182" y="64" font-size="8.5" fill="var(--fig-text)">连交换机，带 802.1Q</text>
      <text x="182" y="74" font-size="8.5" fill="var(--fig-text)">可承载多个 VLAN</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">两条通信路径</text>

      <rect x="6" y="110" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="123" font-size="8.5" fill="var(--fig-text)">同 VLAN：A 与 B 都在 VLAN 10 → 交换机查 MAC 表</text>
      <text x="14" y="135" font-size="8.5" fill="var(--fig-node-c)">二层直接转发，不经过网关</text>

      <rect x="6" y="150" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">跨 VLAN：VLAN 10 → VLAN 20，必须经过三层设备</text>
      <text x="14" y="175" font-size="8.5" fill="var(--fig-node-a)">两种实现：单臂路由的子接口 / 三层交换机的 SVI</text>

      <text x="6" y="204" font-size="8.5" font-weight="700" fill="#e5484d">四个高频故障</text>

      <rect x="6" y="210" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="223" font-size="8.5" fill="var(--fig-text)">① Trunk 口没放通该 VLAN → 该 VLAN 的主机完全不通</text>

      <rect x="6" y="232" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="245" font-size="8.5" fill="var(--fig-text)">② 两端 Native VLAN 不一致 → 无标签帧归错 VLAN</text>

      <rect x="6" y="254" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="267" font-size="8.5" fill="var(--fig-text)">③ MTU：VLAN 标签占 4 字节，大包会被丢</text>

      <rect x="6" y="276" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="289" font-size="8.5" fill="var(--fig-text)">④ 虚机/容器：宿主机网卡要开 promisc 或配 bridge 过滤</text>
    </svg>
    <figcaption>同 VLAN 二层直转不经过网关，跨 VLAN 必须过三层；不通先查 Trunk 放通与 Native VLAN</figcaption>
  </figure>
</template>
