<script setup>
/**
 * 四种 GC 算法与分代回收的设计动机（题 3004）。
 *
 * 核心洞察：没有一种算法全胜 —— 三种基础算法各自牺牲一项
 * （碎片 / 空间 / STW），分代就是用「对象存活率不同」把它们组合起来。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="三种基础 GC 算法各自牺牲一样：标记清除有碎片、标记复制浪费一半空间、标记整理移动成本高；分代按存活率组合：新生代用复制，老年代用整理">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三种基础算法各牺牲一项，分代就是用存活率把它们组合起来</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个基础算法的取舍</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">标记-清除：不移动，但留下碎片，大对象可能分配失败</text>

      <rect x="6" y="68" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="85" font-size="8.5" fill="var(--fig-text)">标记-复制：无碎片且分配简单，代价是浪费一半空间</text>

      <rect x="6" y="98" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="115" font-size="8.5" fill="var(--fig-text)">标记-整理：无碎片，代价是移动对象，STW 更长</text>

      <text x="6" y="142" font-size="8.5" font-weight="700" fill="var(--fig-text)">分代：不是第四种算法，而是组合策略</text>

      <rect x="6" y="148" width="160" height="44" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="162" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">新生代：复制算法</text>
      <text x="14" y="174" font-size="8.5" fill="var(--fig-text)">绝大多数对象朝生夕灭</text>
      <text x="14" y="186" font-size="8.5" fill="var(--fig-text)">存活少，复制代价低</text>

      <rect x="174" y="148" width="160" height="44" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="162" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">老年代：整理或清除</text>
      <text x="182" y="174" font-size="8.5" fill="var(--fig-text)">少数对象活得很久</text>
      <text x="182" y="186" font-size="8.5" fill="var(--fig-text)">存活多，不能靠复制</text>

      <text x="6" y="212" font-size="8.5" font-weight="700" fill="var(--fig-text)">对象怎么走</text>
      <rect x="6" y="218" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="232" font-size="8.5" fill="var(--fig-text)">新对象进 Eden → Minor GC 把存活对象复制到 Survivor，年龄 +1</text>
      <text x="14" y="244" font-size="8.5" fill="var(--fig-text)">年龄到阈值（默认 15）就晋升老年代；大对象可直接进老年代</text>
      <text x="14" y="256" font-size="8.5" fill="var(--fig-text)">动态年龄：Survivor 里同年龄对象总和过半，该年龄以上直接晋升</text>

      <text x="6" y="280" font-size="8.5" fill="var(--fig-node-b)">为什么新生代不用整理：存活少时复制比搬大量存活对象便宜得多</text>
    </svg>
    <figcaption>三种算法各牺牲碎片、空间或 STW；分代按存活率分别选用，是组合而非新算法</figcaption>
  </figure>
</template>
