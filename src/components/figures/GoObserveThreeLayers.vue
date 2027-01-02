<script setup>
/**
 * Go 服务的三层性能观测（题 16043）。
 *
 * 核心洞察：运行时指标、业务指标、依赖指标各回答不同问题 ——
 * 只看业务指标会「知道慢了但不知道为什么」，只看运行时指标会「知道有问题但不知道影响谁」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="Go 服务三层观测：运行时指标反映进程内部、业务指标反映服务质量、依赖指标反映下游；三层合起来才能从现象追到原因">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三层各答不同问题，缺一层就会「知道慢了但不知为什么」</text>

      <rect x="6" y="22" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 运行时指标（Go 自带）</text>
      <text x="14" y="48" font-size="8.5" fill="var(--fig-text)">回答「进程内部发生了什么」—— goroutine、堆、GC、线程、fd</text>

      <rect x="6" y="56" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="70" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 业务指标（自定义）</text>
      <text x="14" y="82" font-size="8.5" fill="var(--fig-text)">回答「用户感受到什么」—— QPS、延迟分位、错误率、业务成功率</text>

      <rect x="6" y="90" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="104" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 依赖指标</text>
      <text x="14" y="116" font-size="8.5" fill="var(--fig-text)">回答「是不是别人的锅」—— 下游延迟、DB 连接、缓存命中</text>

      <text x="6" y="142" font-size="8.5" font-weight="700" fill="var(--fig-text)">运行时指标里最该盯的四个</text>

      <rect x="6" y="148" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">goroutines：持续单调增长 = 泄漏，锯齿 = 正常</text>

      <rect x="6" y="174" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="189" font-size="8.5" fill="var(--fig-text)">heap alloc：锯齿正常，只涨不落 = 泄漏</text>

      <rect x="6" y="200" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="215" font-size="8.5" fill="var(--fig-text)">GC 停顿分布：P99 停顿变大要警惕（看的是尾部不是均值）</text>

      <rect x="6" y="226" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="241" font-size="8.5" fill="var(--fig-text)">threads / open_fds：暴涨意味着 syscall 阻塞或 GOMAXPROCS 过大</text>

      <text x="6" y="264" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">怎么用它们定位</text>
      <text x="6" y="277" font-size="8.5" fill="var(--fig-text)">业务指标报警 → 运行时指标判性质 → 依赖指标定归属 → 再抓 profile 看现场</text>
      <text x="6" y="290" font-size="8.5" fill="var(--fig-muted)">顺序反了就会「抓了半天 profile，发现是下游 DB 慢」</text>
    </svg>
    <figcaption>运行时答「进程内」、业务答「用户侧」、依赖答「谁的锅」，三层串起来才定位得到</figcaption>
  </figure>
</template>
