<script setup>
/**
 * 故障处理中引入 LLM 助手：三条红线 + 能力分级（题 15535）。
 *
 * 核心洞察：不是「能不能做」，而是「按什么顺序放开权限」——
 * 从只答知识，到只读查询，再到给建议，每一级的风险面不同。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 256" role="img" aria-label="LLM 助手三条红线：不执行变更、不发送敏感数据、不做最终决策；能力按三级逐月放开：问答、只读查询、分析建议">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先划红线，再按级别放开能力 —— 顺序反了就是生产事故</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="#e5484d">三条红线（任何一级都不能破）</text>

      <rect x="6" y="38" width="328" height="46" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">① 不执行任何变更 —— 只读、只建议，操作由人手动做</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">② 不发敏感数据 —— 收集前脱敏，确认供应商不拿数据训练</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">③ 不做最终决策 —— 只输出「候选 / 建议 / 待确认清单」</text>

      <text x="6" y="106" font-size="8.5" font-weight="700" fill="var(--fig-text)">能力分级：逐级放开</text>

      <rect x="6" y="112" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="126" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">第一级：问答（第 1 个月）</text>
      <text x="14" y="139" font-size="8.5" fill="var(--fig-text)">答「这个告警什么意思」「以前遇到过吗」；接历史复盘 + Runbook</text>

      <rect x="6" y="152" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="166" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">第二级：只读查询（第 2 个月）</text>
      <text x="14" y="179" font-size="8.5" fill="var(--fig-text)">生成 PromQL / 日志查询语句，人确认后执行；结果可验证</text>

      <rect x="6" y="192" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="206" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">第三级：分析建议（第 3 个月）</text>
      <text x="14" y="219" font-size="8.5" fill="var(--fig-text)">给根因候选 Top 3，每个附证据链与验证方式</text>

      <text x="6" y="246" font-size="8.5" fill="var(--fig-muted)">分级的意义：每一级都能单独验收 —— 上一级效果不好就不要开下一级</text>
    </svg>
    <figcaption>三条红线不改，能力按月逐级放开；每级都能单独验收再进下一级</figcaption>
  </figure>
</template>
