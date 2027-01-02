<script setup>
/**
 * 推行 SRE 的三阶段演进阶梯（题 14526）。
 *
 * 核心洞察：从「重开发轻运维」到 SRE 实践不能一步到位。
 * 三阶段的划分依据不是「做了多少事」，而是「团队的痛点转移了」——
 * 每个阶段解决的问题不同，跳级会失败。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 348"
      role="img"
      aria-label="推行 SRE 三阶段阶梯：第一阶段止血（降告警噪音），第二阶段体系化（SLO与流程），第三阶段自动化；左侧标出各阶段解决的痛点"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">阶梯式推进：每阶段的痛点变了，才进入下一阶段</text>

      <!-- 阶梯 1 -->
      <rect x="6" y="228" width="108" height="96" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <rect x="6" y="228" width="108" height="96" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="13" y="244" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">阶段一 · 止血</text>
      <text x="13" y="258" font-size="8.5" fill="var(--fig-text)">解决：被叫醒太频繁</text>
      <text x="13" y="271" font-size="8.5" fill="var(--fig-muted)">· 清理无效告警</text>
      <text x="13" y="283" font-size="8.5" fill="var(--fig-muted)">· 关键服务补监控</text>
      <text x="13" y="295" font-size="8.5" fill="var(--fig-muted)">· 建值班轮值与 Runbook</text>
<text x="13" y="311" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">标志：夜间叫醒 &lt;1次/周</text>

      <!-- 阶梯 2 -->
      <rect x="116" y="150" width="108" height="174" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <rect x="116" y="150" width="108" height="174" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="123" y="166" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">阶段二 · 体系化</text>
      <text x="123" y="180" font-size="8.5" fill="var(--fig-text)">解决：不知道该多稳</text>
      <text x="123" y="193" font-size="8.5" fill="var(--fig-muted)">· 定 SLI / SLO</text>
      <text x="123" y="205" font-size="8.5" fill="var(--fig-muted)">· 错误预算驱动发布</text>
      <text x="123" y="217" font-size="8.5" fill="var(--fig-muted)">· 故障分级 + 应急流程</text>
      <text x="123" y="229" font-size="8.5" fill="var(--fig-muted)">· 无责复盘机制</text>
      <text x="123" y="241" font-size="8.5" fill="var(--fig-muted)">· 变更管理与灰度</text>
      <text x="123" y="259" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">标志：能回答「这次发布</text>
      <text x="123" y="271" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">安全吗」有数据依据</text>
      <text x="123" y="289" font-size="8.5" fill="var(--fig-muted)">能力：故障应变</text>
      <text x="123" y="301" font-size="8.5" fill="var(--fig-muted)">从个人 → 组织</text>
      <text x="123" y="317" font-size="8.5" fill="var(--fig-muted)">· 复盘行动项闭环</text>

      <!-- 阶梯 3 -->
      <rect x="226" y="60" width="108" height="264" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <rect x="226" y="60" width="108" height="264" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="233" y="76" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">阶段三 · 自动化与左移</text>
      <text x="233" y="90" font-size="8.5" fill="var(--fig-text)">解决：人还是瓶颈</text>
      <text x="233" y="103" font-size="8.5" fill="var(--fig-muted)">· Toil 识别与自动化</text>
      <text x="233" y="115" font-size="8.5" fill="var(--fig-muted)">· 容量规划与压测</text>
      <text x="233" y="127" font-size="8.5" fill="var(--fig-muted)">· 故障演练常态化</text>
      <text x="233" y="139" font-size="8.5" fill="var(--fig-muted)">· 混沌工程</text>
      <text x="233" y="151" font-size="8.5" fill="var(--fig-muted)">· SRE 进需求评审</text>
      <text x="233" y="163" font-size="8.5" fill="var(--fig-muted)">· 自愈与弹性</text>
<text x="233" y="181" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">标志：运维工作占比下降</text>
      <text x="233" y="193" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">团队有时间做改进</text>
      <text x="233" y="211" font-size="8.5" fill="var(--fig-muted)">能力：从救火</text>
      <text x="233" y="223" font-size="8.5" fill="var(--fig-muted)">→ 预防</text>
      <text x="233" y="245" font-size="8.5" fill="var(--fig-muted)">· 可靠性进架构设计</text>
      <text x="233" y="257" font-size="8.5" fill="var(--fig-muted)">· 成本优化（FinOps）</text>
      <text x="233" y="275" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">标志：故障率</text>
      <text x="233" y="287" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">趋势性下降</text>
      <text x="233" y="305" font-size="8.5" fill="var(--fig-muted)">· 多活与容灾</text>
      <text x="233" y="317" font-size="8.5" fill="var(--fig-muted)">· 平台化自助</text>

      <!-- 阶梯连线 -->
      <path d="M114 300 L116 300" stroke="var(--fig-muted)" stroke-width="1.5" fill="none" />
      <path d="M224 240 L226 240" stroke="var(--fig-muted)" stroke-width="1.5" fill="none" />

      <!-- 顶部说明 -->
      <text x="6" y="34" font-size="8.5" font-weight="700" fill="var(--fig-text)">为什么不能跳级</text>
      <rect x="6" y="42" width="214" height="66" rx="4" fill="#e5484d" opacity=".08" />
<text x="13" y="56" font-size="8.5" fill="var(--fig-text)">✗ 一上来就推 SLO：告警很吵，团队没精力理解 SLO</text>
      <text x="13" y="69" font-size="8.5" fill="var(--fig-text)">✗ 先做自动化：流程都没定，自动化只是加速混乱</text>
      <text x="13" y="82" font-size="8.5" fill="var(--fig-text)">✗ 先做演练：基础监控不全，演练发现不了问题</text>
      <text x="13" y="97" font-size="8.5" font-weight="700" fill="#e5484d">顺序错了，团队会认定「SRE 是额外负担」而抵触</text>

      <!-- 底部：突破口 -->
      <text x="6" y="340" font-size="8.5" fill="var(--fig-muted)">突破口：从「一次真实故障的复盘」切入，用他们自己的痛证明价值</text>
    </svg>
    <figcaption>
      三阶段的分界不是「做了多少事」，而是「团队痛点变了」：<br />
      从「被叫醒太频繁」→「不知道该多稳」→「人还是瓶颈」。
    </figcaption>
  </figure>
</template>
