<script setup>
/**
 * GOMAXPROCS 在容器环境下的坑（题 16042）。
 *
 * 核心洞察：它限制的是「同时执行 Go 代码的 P 数」，默认读宿主机核数；
 * 容器 limit 远小于宿主机时，P 数虚高会同时推高线程数、上下文切换与 CFS 限流。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 274" role="img" aria-label="GOMAXPROCS 决定同时执行 Go 代码的 P 数；容器里默认读宿主机核数而非 CPU limit，导致 P 数虚高，引发线程暴涨、上下文切换与 CFS 限流周期尖刺">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">它决定同时执行 Go 代码的 P 数，默认值读的是宿主机核数</text>

      <rect x="6" y="24" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="38" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">它限制什么</text>
      <text x="14" y="50" font-size="7.5" fill="var(--fig-text)">只限制「并行执行 Go 代码的线程数」，不限 goroutine 数，也不限系统调用</text>

      <text x="6" y="74" font-size="8.5" font-weight="700" fill="#e5484d">容器环境的坑：读到的是宿主机核数</text>

      <rect x="6" y="80" width="328" height="34" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="94" font-size="7.5" fill="var(--fig-text)">宿主机 64 核，Pod limit 只有 2 核</text>
      <text x="14" y="106" font-size="7.5" fill="#e5484d">→ GOMAXPROCS = 64，64 个 P 抢 2 核配额</text>

      <text x="6" y="134" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个连锁后果</text>

      <rect x="6" y="140" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="155" font-size="7.5" fill="var(--fig-text)">① 线程数暴涨（每个 P 可能绑一个 M），线程栈内存开销上升</text>

      <rect x="6" y="166" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="181" font-size="7.5" fill="var(--fig-text)">② 上下文切换频繁，CPU 花在切换而非计算 —— 高使用率但 QPS 不高</text>

      <rect x="6" y="192" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="207" font-size="7.5" fill="var(--fig-text)">③ 调度延迟上升，goroutine 就绪后要更久才被调度，P99 变差</text>

      <rect x="6" y="218" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="233" font-size="7.5" fill="var(--fig-text)">④ 触发 CFS 限流：配额在周期内被飞快用完，延迟出现周期性尖刺</text>

      <text x="6" y="258" font-size="7.5" fill="var(--fig-node-a)">正确做法：按容器 limit 设置（或依赖运行时自动识别），并核对其实际值</text>
      <text x="6" y="270" font-size="7.5" fill="var(--fig-muted)">排查第一步永远是：打印实际生效的 GOMAXPROCS，而不是假设它是对的</text>
    </svg>
    <figcaption>默认读宿主机核数 → P 数虚高 → 线程暴涨 + CFS 限流；要按 limit 设</figcaption>
  </figure>
</template>
