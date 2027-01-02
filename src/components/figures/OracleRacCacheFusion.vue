<script setup>
/**
 * RAC 的 Cache Fusion 与「加节点反而更慢」（题 18000）。
 *
 * 核心洞察：RAC 扩展的是「高可用 + 读扩展」，写扩展接近零；
 * 跨节点争用同一批块时，块在私有网络上来回传，节点越多越慢。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 236" role="img" aria-label="RAC 两节点各有 buffer cache，数据块只有一份在共享存储；跨节点访问经 Cache Fusion 走私有网络，热点块来回传递会随节点数变慢">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">RAC 扩的是高可用与读扩展，写扩展几乎为零；跨节点块争用是它的固有代价</text>

      <rect x="16" y="26" width="110" height="40" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="24" y="42" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">节点 1</text>
      <text x="24" y="56" font-size="8.5" fill="var(--fig-text)">buffer cache</text>

      <rect x="214" y="26" width="110" height="40" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="222" y="42" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">节点 2</text>
      <text x="222" y="56" font-size="8.5" fill="var(--fig-text)">buffer cache</text>

      <path d="M126 46 L214 46" fill="none" stroke="#e5484d" stroke-width="1.4" stroke-dasharray="4 3" />
      <!--
        连线标签必须落在两卡之间的**空隙内**（x 126–214，宽 88）。
        早先写成单行「Cache Fusion（私有网络）」从 x=132 起，实测宽约 89px，
        右端压到节点 2 卡片的左上角 —— 截图里一眼能看出字被卡片盖住。
        现在拆两行，并用 text-anchor="middle" 居中在空隙中线上。
      -->
      <text x="170" y="40" font-size="8.5" text-anchor="middle" fill="#e5484d">Cache Fusion</text>
      <text x="170" y="58" font-size="8.5" text-anchor="middle" fill="#e5484d">私有网络</text>

      <rect x="76" y="92" width="188" height="30" rx="5" fill="var(--fig-node-c)" opacity=".14" />
      <text x="84" y="111" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">共享存储：数据块只有一份</text>

      <path d="M71 66 L120 92" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />
      <path d="M269 66 L220 92" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />

      <text x="6" y="146" font-size="8.5" font-weight="700" fill="var(--fig-text)">三种访问路径的代价</text>

      <rect x="6" y="152" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="169" font-size="8.5" fill="var(--fig-text)">本节点已持有该块 → 本地缓存，与单机相同</text>

      <rect x="6" y="182" width="328" height="26" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="199" font-size="8.5" fill="var(--fig-text)">别的节点持有 → 经私有网络传块，几十微秒起</text>

      <text x="6" y="224" font-size="8.5" fill="var(--fig-node-c)">热点块在两节点来回 ping-pong，节点越多越慢——这是「加节点反而更慢」的根因</text>
    </svg>
    <figcaption>块只有一份在共享存储；跨节点访问走 Cache Fusion，热点争用会让加节点变成负收益</figcaption>
  </figure>
</template>
