<script setup>
/**
 * 从零建设 AIOps 的三年路线图（题 15549）。
 *
 * 核心洞察：先能看见 → 再能判断 → 后能行动 / 能回答；
 * 第一年不碰智能算法，只做数据工程，而且每年都要有可见的业务价值。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 384" role="img" aria-label="AIOps 三年路线图：第一年打基础做能看见，不碰算法只做数据工程，Q1 数据基础、Q2 可查可用、Q3 告警治理、Q4 变更打通，衡量标签统一率 40% 到 100%、trace id 覆盖 50% 到 95%、查询 30 到 10 分钟、告警准确率 15% 到 40%、夜间叫醒 8 到 3 次每周；第二年智能化做能判断，告警降噪、异常检测、根因辅助 Top3 命中超 60%、知识沉淀，定位小于 5 分钟、叫醒小于 1 次每周；第三年自动化与智能助手，渐进自动化建议到确认执行加五道防线、LLM 助手只读、容量与成本、SLO 体系，自愈覆盖 30%、成功率超 85%、定位小于 3 分钟；贯穿原则是每年可见业务价值、团队 2 到 4 人、三个失败时点、不要做清单、小团队直接买 SaaS">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三年路线：先能看见 → 再能判断 → 后能行动 / 能回答</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">第一年：打基础（能看见）—— 不碰智能算法，只做数据工程</text>
      <rect x="6" y="38" width="328" height="78" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">Q1 数据基础：日志统一 JSON、指标统一标签、APM 覆盖超 80%、时钟差小于 100ms</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">Q2 可查可用：按 service + trace_id 3 次点击查到完整链路；统一入口、脱敏、采样</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">Q3 告警治理：清历史告警、聚合抑制、分级通知；告警量降 50%、准确率 15% → 40%</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">Q4 变更打通：CI/CD、配置中心、K8s 变更接入，告警详情页看得到 24h 相关变更</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-node-a)">衡量：标签统一 40→100% · trace_id 50→95% · 查询 30→10min · 叫醒 8→3 次/周</text>

      <text x="6" y="134" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">第二年：智能化（能判断）—— 在好数据上引入算法，从能查到能提示</text>
      <rect x="6" y="140" width="328" height="66" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="154" font-size="7.5" fill="var(--fig-text)">Q1 告警降噪：基于拓扑关联，单次故障告警 50 → 少于 5 条，准确率超 60%</text>
      <text x="14" y="167" font-size="7.5" fill="var(--fig-text)">Q2 异常检测：按指标形态选算法、持续性与多指标校验；误报少于 10 条/天</text>
      <text x="14" y="180" font-size="7.5" fill="var(--fig-text)">Q3 根因辅助：拓扑自动构建、多信号时间轴对齐、Top3 候选 + 证据链，命中超 60%</text>
      <text x="14" y="193" font-size="7.5" fill="var(--fig-text)">Q4 知识沉淀：案例结构化入库 + 语义检索；衡量：定位 10→5min 内 · 叫醒少于 1 次/周</text>

      <text x="6" y="224" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">第三年：自动化与智能助手（能行动 / 能回答）—— 从提示人到辅助执行</text>
      <rect x="6" y="230" width="328" height="78" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="244" font-size="7.5" fill="var(--fig-text)">Q1 渐进自动化：白名单严格 → 建议模式 → 确认执行；五道防线，自愈成功率超 85%</text>
      <text x="14" y="257" font-size="7.5" fill="var(--fig-text)">Q2 LLM 助手（只读）：自然语言查日志指标、告警转业务语言、提取行动项</text>
      <text x="14" y="270" font-size="7.5" fill="var(--fig-text)">Q3 容量与成本：容量模型、K8s 装箱率、资源利用率 +20%、观测成本降 30%</text>
      <text x="14" y="283" font-size="7.5" fill="var(--fig-text)">Q4 体系化：SLO 与错误预算、演练常态化、AIOps 自身监控与 SLO（达标超 95%）</text>
      <text x="14" y="296" font-size="7.5" fill="var(--fig-node-c)">衡量：夜间叫醒少于 0.5 次/周 · 自愈覆盖 30%（低风险）· 定位小于 3min</text>

      <text x="6" y="326" font-size="8.5" font-weight="700" fill="#e5484d">贯穿三年的原则与三个最容易失败的时点</text>
      <rect x="6" y="332" width="328" height="46" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="346" font-size="7.5" fill="var(--fig-text)">每年都要有可见业务价值；团队 2~4 人且配 1 个有产品思维的人</text>
      <text x="14" y="359" font-size="7.5" fill="var(--fig-text)">失败时点：第 6 个月没效果 · 第 18 个月算法不明显（历史回放证明）· 第 30 个月出事故</text>
      <text x="14" y="372" font-size="7.5" fill="var(--fig-text)">不要做：第一年上 ML · 追求全自动根因 · 给 AI 执行权限 · 拿接入数据源数当 KPI</text>
    </svg>
    <figcaption>第一年只做数据工程见效果，第二年算法辅助判断，第三年渐进自动化与只读 LLM 助手</figcaption>
  </figure>
</template>
