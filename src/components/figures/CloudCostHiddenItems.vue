<script setup>
/**
 * 云上七个看不见的收费项与成本排查四步（题 7029）。
 *
 * 核心洞察：成本失控的元凶通常不是「机器贵」，
 * 而是流量、快照、日志、闲置资源这些不看单价就看不见的项。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 262" role="img" aria-label="云成本七个隐形收费项：公网与跨区流量、NAT 网关、闲置资源、快照、日志、对象存储请求数；排查四步按产品、标签、时间、无主资源拆开">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">失控的通常不是机器贵，而是流量、快照、日志与闲置资源</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">七个看不见的收费项</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">公网出流量：约 0.8 元/GB，图片与下载最易失控</text>

      <rect x="6" y="60" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="74" font-size="8.5" fill="var(--fig-text)">跨 AZ / 跨地域流量：做了双活后，应用与 DB 之间都收费</text>

      <rect x="6" y="82" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="96" font-size="8.5" fill="var(--fig-text)">NAT 网关、闲置 EIP、未挂载云盘 —— 不用也收费</text>

      <rect x="6" y="104" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="118" font-size="8.5" fill="var(--fig-text)">快照积少成多可能比实例还贵；日志按写入量 + 存储计费</text>

      <rect x="6" y="126" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="140" font-size="8.5" fill="var(--fig-text)">对象存储请求数：高频小文件的 LIST / GET 按万次计费</text>

      <text x="6" y="162" font-size="8.5" font-weight="700" fill="var(--fig-text)">成本排查四步（按这个顺序拆）</text>

      <rect x="6" y="168" width="328" height="46" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="182" font-size="8.5" fill="var(--fig-text)">① 按产品类型拆：先看哪一类在涨　② 按标签拆：看谁在花</text>
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">③ 按时间趋势看：哪一天开始涨，对应什么变更</text>
      <text x="14" y="208" font-size="8.5" fill="var(--fig-text)">④ 找无主资源：未挂载盘、未绑定 EIP、旧快照、闲置实例</text>

      <text x="6" y="234" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">三个立竿见影的动作</text>
      <rect x="6" y="238" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="252" font-size="8.5" fill="var(--fig-text)">非生产定时关机省 60% ｜ 清无主资源省 10~20% ｜ 静态资源走 CDN</text>
    </svg>
    <figcaption>没有标签就无法分摊、没人负责，这是成本失控的根本原因</figcaption>
  </figure>
</template>
