<script setup>
/**
 * 性能优化的四步循环（题 12096）。
 *
 * 核心洞察：没有基线就没有优化，因为你无法证明「变快了」；
 * 一次改多个则无法归因 —— 不知道哪个有效、哪个反而有害。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 268" role="img" aria-label="性能优化四步：建基线、用工具定位瓶颈、判优先级、只改一处再测；算法级收益几十倍而调参只有一成到五成，没有数字的优化不算优化">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先度量 → 再定位 → 只改一处 → 再度量，绝不一次改多个</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四步循环，顺序不能换</text>

      <rect x="6" y="38" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="54" font-size="7.5" fill="var(--fig-text)">① 建基线：QPS / P99 / 资源 / 错误率，固定压测条件</text>

      <path d="M170 62 L170 70" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="72" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="88" font-size="7.5" fill="var(--fig-text)">② 定位：火焰图 / iostat / GC 日志，先用工具看再想方案</text>

      <path d="M170 96 L170 104" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="106" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="122" font-size="7.5" fill="var(--fig-text)">③ 判优先级：算法 &gt; 减 IO &gt; 缓存 &gt; 并发 &gt; 调参</text>

      <path d="M170 130 L170 138" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="140" width="328" height="24" rx="4" fill="var(--fig-node-d)" opacity=".14" />
      <text x="14" y="156" font-size="7.5" fill="var(--fig-text)">④ 只改一处再测；无提升就回退这一处，继续下一个假设</text>

      <text x="6" y="186" font-size="8.5" font-weight="700" fill="var(--fig-text)">收益的天花板差得很远</text>
      <rect x="6" y="192" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="209" font-size="7.5" fill="var(--fig-text)">改算法可能几十倍，调参只有 10~50% —— 先找那 20% 的代码</text>

      <text x="6" y="238" font-size="8.5" font-weight="700" fill="#e5484d">没有数字的优化不算优化</text>
      <rect x="6" y="244" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="259" font-size="7.5" fill="var(--fig-text)">前 P99 800ms / 3000 QPS → 后 300ms / 5500 QPS（同条件）</text>
    </svg>
    <figcaption>一次只改一处才归因得出因果；证明有效必须给同条件的前后量化对比</figcaption>
  </figure>
</template>
