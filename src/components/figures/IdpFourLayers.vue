<script setup>
/**
 * 内部开发者平台（IDP）的四层架构与边界（题 16531）。
 *
 * 核心洞察：门户只收意图，编排层把意图翻译成可审阅的发布计划，执行层落地，
 * 观测层回灌；判断归属看「变更是谁的责任」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="IDP 四层架构：门户层是表单、服务目录、文档、申请入口，典型是 Backstage 或自研门户，不直接调 K8s API；编排层把意图翻译成标准发布计划，典型是自研编排服务或 Argo Workflows，计划是可审阅的中间产物；执行层是 Argo CD、Tekton、Crossplane、Terraform，不承载交互与审批；观测层是 Prometheus、Loki、Tempo、Grafana，把结果回灌给开发者。边界判据是变更是谁的责任；门户与执行层合并会省一跳但换引擎要重写门户">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">门户只收意图，编排翻译计划，执行落地，观测回灌</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 四层职责：每层只做自己该做的事</text>

      <rect x="6" y="40" width="328" height="46" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="54" font-size="9" font-weight="700" fill="var(--fig-node-a)">门户层｜表单、服务目录、文档、申请入口</text>
      <text x="14" y="67" font-size="8.5" fill="var(--fig-text)">典型：Backstage / 自研门户；只承载「意图」</text>
      <text x="14" y="80" font-size="8.5" fill="var(--fig-text)">边界：不直接调 K8s API，不写发布策略</text>

      <rect x="6" y="90" width="328" height="46" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="104" font-size="9" font-weight="700" fill="var(--fig-node-b)">编排层｜把意图翻译成标准发布计划</text>
      <text x="14" y="117" font-size="8.5" fill="var(--fig-text)">策略、配额、依赖、审批、模板渲染；典型：编排服务 / Argo Workflows</text>
      <text x="14" y="130" font-size="8.5" fill="var(--fig-text)">边界：不直接操作集群；计划是可审阅的中间产物</text>

      <rect x="6" y="140" width="328" height="46" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="154" font-size="9" font-weight="700" fill="var(--fig-node-c)">执行层｜真正操作集群与云资源</text>
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">典型：Argo CD / Tekton / Crossplane / Terraform</text>
      <text x="14" y="180" font-size="8.5" fill="var(--fig-text)">边界：不承载交互与审批逻辑，可被整体替换</text>

      <rect x="6" y="190" width="328" height="46" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="204" font-size="9" font-weight="700" fill="var(--fig-node-d)">观测层｜指标、日志、链路与 SLO 看板</text>
      <text x="14" y="217" font-size="8.5" fill="var(--fig-text)">典型：Prometheus / Loki / Tempo / Grafana，把结果回灌给开发者</text>
      <text x="14" y="230" font-size="8.5" fill="var(--fig-text)">边界：不做资源创建，只回答「现在怎么样」</text>

      <text x="6" y="258" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">② 边界判据：变更是谁的责任</text>
      <rect x="6" y="264" width="328" height="38" rx="4" fill="var(--fig-node-a)" opacity=".08" />
      <text x="14" y="278" font-size="8.5" fill="var(--fig-text)">发布规范属于编排层策略；门户只负责采集参数</text>
      <text x="14" y="292" font-size="8.5" fill="var(--fig-text)">门户直接调 K8s API = 策略与交互焊死，改规范就要发门户版本</text>

      <text x="6" y="316" font-size="8.5" fill="var(--fig-muted)">门户与执行层合并：省一跳，但换执行引擎要重写门户，可用性也绑在一起</text>
    </svg>
    <figcaption>门户只收意图、编排出可审阅的计划、执行层落地、观测层回灌；发布规范属于编排层策略，不在门户里写</figcaption>
  </figure>
</template>
