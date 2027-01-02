<script setup>
/**
 * 每小时遍历 50 万台机器、跑一次要 50 分钟（题 9146）。
 *
 * 核心洞察：这是结构性问题，不是「脚本写得不够快」——
 * 串行与全量遍历两件事各自解决一个维度，换语言、换工具都不动它们。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 312" role="img" aria-label="50 分钟一次的结构性问题：先算是 83% 时间在跑、串行与全量遍历是两个根本原因，并行加增量能降到 2 到 5 分钟；换语言、压缩、换文本工具都不解决">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">50 分钟不是「脚本慢」，是结构问题 —— 先算这笔账</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">先算这笔账</text>

      <rect x="6" y="38" width="328" height="30" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">50 万台 × 6ms 串行 = 3000 秒 = 50 分钟</text>
      <text x="14" y="63" font-size="8.5" fill="#e5484d">每小时跑一次 → 83% 的时间都在跑，下一轮已排不上</text>

      <text x="6" y="86" font-size="8.5" font-weight="700" fill="var(--fig-text)">两个根本问题，都是结构性的</text>

      <rect x="6" y="92" width="328" height="32" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="105" font-size="8.5" fill="var(--fig-text)">① 串行：一次只处理一台，50 万次 SSH 往返挨个等</text>
      <text x="14" y="116" font-size="8.5" fill="var(--fig-node-a)">→ xargs -P 200 并行约 8 分钟；快 6 倍，但仍不够</text>

      <rect x="6" y="128" width="328" height="32" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="141" font-size="8.5" fill="var(--fig-text)">② 全量遍历（更致命）：每小时从头扫，99% 已处理过</text>
      <text x="14" y="152" font-size="8.5" fill="var(--fig-node-b)">→ 记 offset，只读新增部分（tail -c +N），别重复劳动</text>

      <rect x="6" y="166" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="180" font-size="8.5" fill="var(--fig-node-c)">并行 + 增量之后：50 分钟 → 2~5 分钟</text>

      <text x="6" y="206" font-size="8.5" font-weight="700" fill="#e5484d">其他三个选项为什么不解决</text>

      <rect x="6" y="212" width="328" height="50" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="225" font-size="8.5" fill="var(--fig-text)">D 换编译型语言：瓶颈是 50 万次网络往返，不是 CPU 计算</text>
      <text x="14" y="237" font-size="8.5" fill="var(--fig-text)">A 压缩归档：省的是磁盘，不是时间，统计还要先解压</text>
      <text x="14" y="249" font-size="8.5" fill="var(--fig-text)">B awk 换 grep：差异通常 2 倍以内，而目标是 10 倍</text>

      <text x="6" y="280" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">架构上根本不该这么干</text>
      <text x="6" y="294" font-size="8.5" fill="var(--fig-text)">50 万台 SSH 拉日志 ≈ 50TB/小时，网络先扛不住；应改 agent 上报</text>
      <text x="6" y="306" font-size="8.5" fill="var(--fig-muted)">判断线：100 台以内可接受；超 1000 台或每小时一次 → 必须改架构</text>
    </svg>
    <figcaption>串行与全量遍历各自吃掉一个维度；换语言、压缩、换文本工具都不动这两处</figcaption>
  </figure>
</template>
