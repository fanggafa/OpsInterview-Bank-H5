<script setup>
/**
 * HPA 配了 CPU 70% 却 6 分钟才扩容（题 10181）。
 *
 * 核心洞察：先把 6 分钟拆链逐段计时；CPU 是结果指标，等它涨上来太慢；
 * 换拥塞指标、放宽扩容灵敏度、提前垫底、压缩启动、容量兜底 —— 按性价比排序。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="HPA 扩容滞后排查：链路为采集指标、算期望副本、扩容、拉镜像启动、Ready、挂 Endpoints，每段单独计时；CPU 是结果指标不灵敏，更灵敏的是 QPS、并发连接数、P99、队列堆积；解法按性价比：换指标、放宽扩容灵敏度、提前垫底、压缩启动耗时、容量兜底">
      <defs>
        <marker id="arr-10181" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">Pod 6 分钟才动？先把滞后拆到具体那一段</text>

      <rect x="6" y="22" width="328" height="32" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="35" font-size="8.5" fill="var(--fig-text)">采集指标 → 算期望副本 → 扩容 → 拉镜像/启动 → Ready → 挂 Endpoints</text>
      <text x="14" y="47" font-size="8.5" fill="var(--fig-node-a)">每一段单独计时：Pod 启动就花 3 分钟，HPA 再灵敏也没用</text>

      <text x="6" y="74" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">CPU 是结果指标：等它涨上来太慢</text>
      <rect x="6" y="80" width="328" height="58" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="94" font-size="8.5" fill="var(--fig-text)">流量先涨、队列先积压，CPU 才慢慢爬上来</text>
      <text x="14" y="106" font-size="8.5" fill="var(--fig-text)">线程池 / 限流器把 CPU 压平：流量翻倍，CPU 只涨 30%</text>
      <text x="14" y="118" font-size="8.5" fill="var(--fig-text)">JVM 预热期 CPU 高但处理能力低 → 容易误判「不用扩」</text>
      <text x="14" y="130" font-size="8.5" fill="var(--fig-node-b)">更灵敏：QPS · 并发连接数 · P99 延迟 · 队列堆积（如 Kafka lag）</text>

      <text x="6" y="158" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">解法按性价比排序</text>
      <rect x="6" y="164" width="328" height="86" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="178" font-size="8.5" fill="var(--fig-text)">① 换指标：Prometheus Adapter / KEDA 暴露 QPS、消费 lag</text>
      <text x="14" y="193" font-size="8.5" fill="var(--fig-text)">② 放宽扩容：scaleUp 稳定窗口 0，Percent 100%/60s（缩容留 300s）</text>
      <text x="14" y="208" font-size="8.5" fill="var(--fig-text)">③ 提前垫底：minReplicas 按日常峰值 + CronHPA 提前拉起预热</text>
      <text x="14" y="223" font-size="8.5" fill="var(--fig-text)">④ 压缩启动：小镜像 / Dragonfly P2P / startupProbe / AppCDS</text>
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">⑤ 容量兜底：集群留可调度余量，否则 HPA 想扩也 Pending</text>

      <rect x="6" y="256" width="328" height="36" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="269" font-size="8.5" fill="var(--fig-text)">取舍：指标越灵敏抖动越多 → 配 tolerance（默认 10%）与缩容稳定窗口</text>
      <text x="14" y="281" font-size="8.5" fill="var(--fig-text)">抬高 minReplicas 会降利用率 → 定时扩容 + 预留实例折中更划算</text>
    </svg>
    <figcaption>CPU 是滞后指标：先逐段计时，再换拥塞指标、提前垫底并压缩启动耗时</figcaption>
  </figure>
</template>
