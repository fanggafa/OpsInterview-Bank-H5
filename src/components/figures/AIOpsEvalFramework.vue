<script setup>
/**
 * AIOps 产品评估的五维框架与三步验证（题 15537）。
 *
 * 核心洞察：60% 看能不能接进你的数据，20% 看算法，20% 看成本 ——
 * 实际项目失败几乎都不是「算法不够好」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 280" role="img" aria-label="AIOps 评估五维：数据接入占 60%、算法 20%、集成、成本、可退出性；验证三步是 PoC、影子运行、小范围灰度">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">60% 看数据能不能接进来，20% 看算法，20% 看成本</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五维评估框架（权重递减）</text>

      <rect x="6" y="38" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".16" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 数据接入能力（权重最高）</text>
      <text x="14" y="63" font-size="8.5" fill="var(--fig-text)">支持现有数据源吗？接入要改代码吗？数据要发到厂商云端吗？</text>

      <rect x="6" y="72" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="14" y="86" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 算法有效性</text>
      <text x="14" y="97" font-size="8.5" fill="var(--fig-text)">能压到多少条？误报率？能不能解释「为什么这么判」？</text>

      <rect x="6" y="106" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="120" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 与现有流程集成</text>
      <text x="14" y="131" font-size="8.5" fill="var(--fig-text)">告警通道 / 变更系统 / 工单系统 —— 没有变更数据，效果打对折</text>

      <rect x="6" y="140" width="328" height="30" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="154" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 成本（看三年 TCO）</text>
      <text x="14" y="165" font-size="8.5" fill="var(--fig-text)">隐性成本常被忽略：接入改造、维护调优 0.5~1 人、培训、出域带宽</text>

      <rect x="6" y="174" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="188" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">⑤ 可退出性</text>
      <text x="14" y="199" font-size="8.5" fill="var(--fig-text)">数据能导出吗？配置能迁移吗？被锁定后就没有议价能力</text>

      <text x="6" y="226" font-size="8.5" font-weight="700" fill="var(--fig-text)">验证三步走，每步都有验收线</text>

      <!--
        这三个框是「并列的三个阶段」，不是一条流水线 —— 早先在这里画了两条
        连接横线（y=236），但框本身就并排挨着，渲染出来只是两根悬空短线，
        反而让人以为哪里漏了箭头。并列关系不需要连线，删掉。
      -->

      <rect x="6" y="246" width="112" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">PoC 2~4 周</text>
      <text x="14" y="267" font-size="8.5" fill="var(--fig-text)">历史数据回放</text>

      <rect x="114" y="246" width="112" height="26" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="122" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">影子 1 个月</text>
      <text x="122" y="267" font-size="8.5" fill="var(--fig-text)">不漏 P0/P1</text>

      <rect x="222" y="246" width="112" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="230" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">灰度 1~2 月</text>
      <text x="230" y="267" font-size="8.5" fill="var(--fig-text)">看叫醒次数</text>
    </svg>
    <figcaption>评估重点在工程能力而非算法先进性：失败几乎都是「数据接不进来」或「接进来质量差」</figcaption>
  </figure>
</template>
