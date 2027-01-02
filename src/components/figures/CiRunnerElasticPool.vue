<script setup>
/**
 * 自建 GitLab Runner 夜间闲置、白天排队怎么优化（题 5603）。
 *
 * 核心洞察：错配的是「包月买满 50 台」，不是机器数量 ——
 * 保留少量常驻 + 弹性池按峰谷扩缩，让最贵的等待时间与利用率同时改善。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 322" role="img" aria-label="CI Runner 降本：先算账，白天 10 小时 50 台跑满、夜间 14 小时利用率不足一成，平均利用率 47%；包月 50 台每月 4 万元，弹性按需 27,360 元，每月省 12,640 元即 32%；方案是 10 台常驻池加 0 到 60 台弹性池，Kubernetes Executor 每个 job 起 Pod 跑完销毁并配 Cluster Autoscaler；升规格、全串行、减机器都不对；验收看利用率大于 60%、排队小于 2 分钟">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">白天排队、夜间闲置：错配的是包月，不是机器数量</text>

      <text x="6" y="32" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">先算账：平均利用率只有 47%</text>
      <rect x="6" y="38" width="328" height="64" rx="4" fill="var(--fig-node-a)" opacity=".08" />
      <rect x="14" y="46" width="146" height="24" rx="3" fill="var(--fig-node-a)" opacity=".22" />
      <text x="87" y="61" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">白天 10h：50 台跑满</text>
      <rect x="166" y="52" width="156" height="18" rx="3" fill="var(--fig-node-b)" opacity=".22" />
      <text x="244" y="64" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">夜间 14h：&lt;10% 在跑</text>
      <text x="14" y="86" font-size="8.5" fill="var(--fig-text)">包月 50 × 800 = 40,000 元/月；弹性折合 23.75 台 → 27,360 元/月</text>
      <text x="14" y="98" font-size="8.5" fill="var(--fig-node-a)">→ 每月省 12,640 元（32%）：白天 50 台 × 10h + 夜间 5 台 × 14h</text>

      <text x="6" y="120" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">方案：常驻池保底 + 弹性池按需扩缩</text>
      <rect x="6" y="126" width="328" height="76" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <rect x="12" y="134" width="150" height="44" rx="4" fill="var(--fig-node-a)" opacity=".15" />
      <text x="20" y="147" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">常驻池 10 台</text>
      <text x="20" y="159" font-size="8.5" fill="var(--fig-text)">日常构建、快速任务</text>
      <text x="20" y="171" font-size="8.5" fill="var(--fig-text)">不做冷启动等待</text>
      <rect x="170" y="134" width="152" height="44" rx="4" fill="var(--fig-node-c)" opacity=".15" />
      <text x="178" y="147" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">弹性池 0~60 台</text>
      <text x="178" y="159" font-size="8.5" fill="var(--fig-text)">高峰自动扩；长任务走这里</text>
      <text x="178" y="171" font-size="8.5" fill="var(--fig-text)">Spot 容忍回收（省 70%）</text>
      <text x="14" y="194" font-size="8.5" fill="var(--fig-text)">Kubernetes Executor：每个 job 起一个 Pod，跑完销毁；配 Cluster Autoscaler</text>

      <text x="6" y="222" font-size="9.5" font-weight="700" fill="#e5484d">其他选项为什么不行</text>
      <rect x="6" y="228" width="328" height="60" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="242" font-size="8.5" fill="var(--fig-text)">A 升规格 16C32G：单价翻倍，25 台成本不变；大规格调度粗、碎片更重</text>
      <text x="14" y="254" font-size="8.5" fill="var(--fig-text)">B 全串行：10 个 job 并行 5 分钟 → 串行 50 分钟，最糟</text>
      <text x="14" y="266" font-size="8.5" fill="var(--fig-text)">C 减到 20 台：白天本就要 50 台，排队 ×2.5；省 2.4 万 vs 等人损失 14.5 万</text>
      <text x="14" y="278" font-size="8.5" fill="var(--fig-text)">D 弹性 Runner：保留少量常驻，白天按需扩、夜间自动缩 —— 正解</text>

      <text x="6" y="300" font-size="8.5" fill="var(--fig-muted)">验收：Runner 利用率 > 60% · 平均排队 &lt; 2 分钟</text>
      <text x="6" y="312" font-size="8.5" fill="var(--fig-muted)">再配合依赖缓存、rules:changes 过滤，减少无效构建</text>
    </svg>
    <figcaption>弹性 Runner：常驻池保底 + 弹性池按峰谷扩缩（含 Spot），把包月 47% 的利用率换成用多少付多少</figcaption>
  </figure>
</template>
