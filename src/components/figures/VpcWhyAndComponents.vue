<script setup>
/**
 * VPC 解决的三件事与四个核心组件（题 7136）。
 *
 * 核心洞察：VPC 不是「可选的安全加固」，是所有云资源的网络底座 ——
 * 没有它，机器之间只能走公网：延迟高、带宽贵、暴露面巨大。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 278" role="img" aria-label="VPC 解决网络隔离、IP 规划与访问控制；不能直接用公网因为内网流量免费且延迟低、公网 IP 是扫描目标、且无法做子网分层隔离；四组件是 VPC、子网、路由表、安全组">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">VPC 不是可选加固，是所有云资源的网络底座</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">它解决三件事</text>

      <rect x="6" y="38" width="328" height="44" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">① 网络隔离：不同业务放不同 VPC，天然不通</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">② IP 规划：自己定义 10.0.0.0/16，不与别人冲突</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">③ 访问控制：安全组 + 网络 ACL + 路由表</text>

      <text x="6" y="102" font-size="8.5" font-weight="700" fill="#e5484d">为什么不能直接把机器挂公网</text>

      <rect x="6" y="108" width="328" height="46" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="122" font-size="8.5" fill="var(--fig-text)">① 没内网就只能走公网：延迟高、按 GB 计费、全程暴露</text>
      <text x="14" y="134" font-size="8.5" fill="var(--fig-text)">② 每个公网 IP 都是扫描目标，SSH 爆破是入侵头号原因</text>
      <text x="14" y="146" font-size="8.5" fill="var(--fig-text)">③ 无法做子网分层 —— 没有纵深防御的余地</text>

      <text x="6" y="174" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个核心组件（一次请求怎么走）</text>

      <rect x="6" y="180" width="76" height="24" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="44" y="196" font-size="8.5" text-anchor="middle" fill="var(--fig-node-a)">VPC</text>

      <rect x="88" y="180" width="76" height="24" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="126" y="196" font-size="8.5" text-anchor="middle" fill="var(--fig-node-b)">子网 vSwitch</text>

      <rect x="170" y="180" width="76" height="24" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="208" y="196" font-size="8.5" text-anchor="middle" fill="var(--fig-node-c)">路由表</text>

      <rect x="252" y="180" width="76" height="24" rx="4" fill="var(--fig-node-d)" opacity=".14" />
      <text x="290" y="196" font-size="8.5" text-anchor="middle" fill="var(--fig-node-d)">安全组</text>

      <rect x="6" y="212" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="225" font-size="8.5" fill="var(--fig-text)">公网 → EIP/SLB → web 子网 → 内网 → app 子网 → 内网 → db 子网</text>
      <text x="14" y="239" font-size="8.5" fill="var(--fig-node-c)">db 子网路由表里没有公网路由 —— 这就是纵深防御</text>

      <text x="6" y="262" font-size="8.5" fill="var(--fig-text)">网段一旦创建不可改，规划时要留余量，并避开与机房冲突的段</text>
      <text x="6" y="274" font-size="8.5" fill="var(--fig-muted)">安全组默认拒绝：不配规则就是全拒，所以新 ECS 常「连不上」</text>
    </svg>
    <figcaption>VPC 解决隔离、IP 规划与访问控制；没有它只能走公网，贵且没有纵深防御</figcaption>
  </figure>
</template>
