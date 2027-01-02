<script setup>
/**
 * Go 服务的日志设计：三层日志 + 必填字段（题 16049）。
 *
 * 核心洞察：日志是给机器查的，不是给人读的 ——
 * 结构化是前提，字段统一是前提的前提，否则跨服务聚合无从谈起。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="Go 日志分三层：访问日志、应用日志、系统日志；格式必须是结构化 JSON；每条日志需带 time、level、msg、trace_id 等基础字段">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">日志是给机器查的，不是给人读的 —— 结构化是前提</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个层次（不要混成一份）</text>

      <rect x="6" y="38" width="328" height="26" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">① 访问日志：每个请求一条，用于统计与排查慢请求</text>

      <rect x="6" y="70" width="328" height="26" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="87" font-size="8.5" fill="var(--fig-text)">② 应用日志：业务关键节点与错误，要能看出「哪一步失败」</text>

      <rect x="6" y="102" width="328" height="26" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="119" font-size="8.5" fill="var(--fig-text)">③ 系统日志：启动、配置加载、健康检查结果</text>

      <text x="6" y="148" font-size="8.5" font-weight="700" fill="var(--fig-text)">格式：结构化 JSON（不是拼接字符串）</text>

      <rect x="6" y="154" width="328" height="34" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="168" font-size="8.5" fill="var(--fig-text)">{"level":"INFO","msg":"request done","status":200,</text>
      <text x="14" y="180" font-size="8.5" fill="var(--fig-text)">"duration_ms":12.5,"trace_id":"abc123"}</text>

      <text x="6" y="206" font-size="8.5" font-weight="700" fill="var(--fig-text)">每条日志都必须有的字段</text>

      <text x="14" y="222" font-size="8.5" fill="var(--fig-text)">time（带时区）/ level / msg —— 三个基础项</text>
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">trace_id / span_id —— 与链路追踪打通的唯一钥匙</text>
      <text x="14" y="254" font-size="8.5" fill="var(--fig-text)">service / env / instance —— 跨服务聚合与定位实例</text>

      <text x="6" y="276" font-size="8.5" fill="#e5484d">没有 trace_id 的日志，在微服务里等于「只有半句话」</text>
    </svg>
    <figcaption>三层分开记，统一 JSON，必带 trace_id —— 否则跨服务聚合做不起来</figcaption>
  </figure>
</template>
