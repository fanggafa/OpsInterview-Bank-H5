<script setup>
/**
 * 逃逸分析的三种状态与三个优化（题 3028）。
 *
 * 核心洞察：逃逸状态决定能开到多激进 ——
 * 不逃逸可以栈上分配甚至完全不创建对象，逃逸了就什么都不行。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 272" role="img" aria-label="逃逸分析三状态：不逃逸可做全部优化、方法逃逸不能栈上分配、线程逃逸必须同步；两个优化是栈上分配与标量替换，另有锁消除；只在 C2 编译后生效">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">逃逸到哪一步，决定能开到多激进</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">三种逃逸状态（从上到下越来越保守）</text>

      <rect x="6" y="38" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".16" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">不逃逸：只在方法内用</text>
      <text x="14" y="63" font-size="8.5" fill="var(--fig-text)">可做全部优化 —— 不建对象、不上锁</text>

      <rect x="6" y="72" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="86" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">方法逃逸：作为返回值或参数传出</text>
      <text x="14" y="97" font-size="8.5" fill="var(--fig-text)">分配跑不掉了，但锁消除仍可能做</text>

      <rect x="6" y="106" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="120" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">线程逃逸：被其他线程访问</text>
      <text x="14" y="131" font-size="8.5" fill="var(--fig-text)">必须同步，优化空间最小</text>

      <text x="6" y="158" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个可做的优化</text>

      <rect x="6" y="164" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="179" font-size="8.5" fill="var(--fig-text)">① 栈上分配：不进堆，方法结束自动回收，GC 压力变小</text>

      <rect x="6" y="190" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="205" font-size="8.5" fill="var(--fig-text)">② 标量替换：拆成基本类型字段，实际根本不创建对象</text>

      <rect x="6" y="216" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="231" font-size="8.5" fill="var(--fig-text)">③ 锁消除：不逃逸对象上的 synchronized 可以直接去掉</text>

      <text x="6" y="256" font-size="8.5" font-weight="700" fill="#e5484d">它只是 JIT 优化，不是语言保证</text>
      <text x="6" y="268" font-size="8.5" fill="var(--fig-text)">只在 C2 编译后生效，所以要拿预热后的数据评估，且不能依赖它</text>
    </svg>
    <figcaption>不逃逸才能栈上分配与标量替换；但这是 JIT 优化，不是语言保证</figcaption>
  </figure>
</template>
