<script setup>
/**
 * P99 延迟暴涨但 CPU 只有 20% 该怎么分流（题 16040）。
 *
 * 核心洞察：「延迟高 + CPU 低」几乎排除了「算得慢」，
 * 只剩三类：在等、被 GC 卡、被调度拖 —— 先看延迟形态再决定抓哪个。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 286" role="img" aria-label="P99 高但 CPU 低指向三类原因：在等锁或网络、被 GC 辅助标记暂停、被调度拖住；先按延迟形态分流再选工具">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">延迟高但 CPU 低 —— 基本排除了「算得慢」，只剩三类</text>

      <rect x="6" y="22" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">P99 从 50ms → 800ms，CPU 仅 20%</text>

      <text x="6" y="62" font-size="8.5" font-weight="700" fill="var(--fig-text)">三类原因（按出现频率排序）</text>

      <rect x="6" y="68" width="328" height="28" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="81" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 在等（waiting）</text>
      <text x="14" y="92" font-size="8.5" fill="var(--fig-text)">等锁、等 channel、等网络、等磁盘 —— 最常见的 80%</text>

      <rect x="6" y="102" width="328" height="28" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="115" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 被 GC 卡住</text>
      <text x="14" y="126" font-size="8.5" fill="var(--fig-text)">辅助标记（mark assist）会暂停业务 goroutine，CPU 反而低</text>

      <rect x="6" y="136" width="328" height="28" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="149" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 被调度拖住</text>
      <text x="14" y="160" font-size="8.5" fill="var(--fig-text)">GOMAXPROCS 太小，或 P 被系统调用占满、就绪却等不到调度</text>

      <text x="6" y="186" font-size="8.5" font-weight="700" fill="var(--fig-text)">按延迟形态分流（30 秒内能判断方向）</text>

      <text x="14" y="204" font-size="8.5" fill="var(--fig-text)">周期性尖刺 → GC、定时任务、缓存刷新</text>
      <text x="14" y="220" font-size="8.5" fill="var(--fig-text)">持续抬高且平稳 → 锁竞争、连接池耗尽、依赖变慢</text>
      <text x="14" y="236" font-size="8.5" fill="var(--fig-text)">阶梯式抬升 → 连接泄漏、goroutine 堆积</text>
      <text x="14" y="252" font-size="8.5" fill="var(--fig-text)">只有部分实例 → 单机问题（磁盘、网络、邻居干扰）</text>

      <text x="6" y="274" font-size="8.5" fill="#e5484d">先看形态，再抓 profile —— 抓错对象的 profile 只会浪费时间</text>
    </svg>
    <figcaption>高延迟低 CPU 只有「等 / GC / 调度」三条路；形态决定先查哪一条</figcaption>
  </figure>
</template>
