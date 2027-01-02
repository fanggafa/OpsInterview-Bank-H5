<script setup>
/**
 * 指标异常检测：先按曲线形态分类，再选算法（题 15514）。
 *
 * 核心洞察：没有一种算法能通吃所有指标 —— 周期型用静态阈值必然误报，
 * 稀疏型数据量根本不够建模。形态决定算法，这是第一决策。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 260" role="img" aria-label="五类指标形态与对应算法：平稳型用 EWMA 加三西格玛，周期型用同比加残差，长尾型用分位数，突跳型用阈值加持续时间，稀疏型不做自动检测">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先按曲线形态分类，再选算法 —— 一种算法打不了天下</text>

      <rect x="6" y="22" width="112" height="20" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">指标形态</text>
      <rect x="126" y="22" width="208" height="20" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="134" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">对应算法与理由</text>

      <text x="14" y="56" font-size="8.5" fill="var(--fig-text)">平稳型 CPU / 内存 / 连接数</text>
      <text x="134" y="56" font-size="8.5" fill="var(--fig-text)">EWMA + 3σ，简单有效、计算省</text>

      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">周期型 QPS / 订单量 / 登录数</text>
      <text x="134" y="76" font-size="8.5" fill="var(--fig-text)">同比（上周同时段）+ 残差检测</text>

      <text x="14" y="96" font-size="8.5" fill="var(--fig-text)">长尾型 延迟 / 队列深度</text>
      <text x="134" y="96" font-size="8.5" fill="var(--fig-text)">分位数阈值（P99 / P999）</text>

      <text x="14" y="116" font-size="8.5" fill="var(--fig-text)">突跳型 错误率 / 5xx 数</text>
      <text x="134" y="116" font-size="8.5" fill="var(--fig-text)">简单阈值 + 持续时间判断</text>

      <text x="14" y="136" font-size="8.5" fill="var(--fig-text)">稀疏型 低频业务指标</text>
      <text x="134" y="136" font-size="8.5" fill="var(--fig-node-c)">不做自动检测，用累计值告警</text>

      <text x="6" y="162" font-size="8.5" font-weight="700" fill="var(--fig-text)">为什么不能只用静态阈值</text>

      <rect x="6" y="168" width="328" height="30" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="182" font-size="8.5" fill="var(--fig-text)">周期型指标的峰值每天准时来一次 → 静态阈值每天误报一次</text>
      <text x="14" y="194" font-size="8.5" fill="#e5484d">误报积累几周后，值班人开始忽略所有告警</text>

      <rect x="6" y="206" width="328" height="44" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="220" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">落地顺序：先规则，再统计，最后才是模型</text>
      <text x="14" y="232" font-size="8.5" fill="var(--fig-text)">规则层覆盖约 60% 场景，可解释、无冷启动、误报可控</text>
      <text x="14" y="244" font-size="8.5" fill="var(--fig-text)">大多数团队做到规则 + 统计两层就够了，不必上模型</text>
    </svg>
    <figcaption>形态决定算法：周期型必须去掉周期，稀疏型根本不该自动检测</figcaption>
  </figure>
</template>
