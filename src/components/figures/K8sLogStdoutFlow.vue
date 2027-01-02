<script setup>
/**
 * 应用日志输出到 stdout 还是写文件、K8s 下怎么采集（题 6020）。
 *
 * 核心洞察：K8s 下首选 stdout —— 容器运行时落盘，DaemonSet 统一采集；
 * 但 runtime 侧轮转与多行日志是两个必配的坑。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 346" role="img" aria-label="K8s 日志采集：首选应用输出 stdout，容器运行时落盘，DaemonSet 统一采集。写文件的缺点：重启重建文件丢失、要额挂卷管轮转、多副本分散；stdout 能用 kubectl logs 看。日志路径 /var/log/pods 与软链 /var/log/containers，Filebeat 或 Fluent-bit 以 DaemonSet 挂在后者。两个坑：containerd 日志轮转要配在 runtime 侧，否则节点磁盘被日志打满触发 DiskPressure；多行堆栈要么配 multiline，要么应用输出 JSON 把异常堆栈放一个字段。什么时候还是写文件：应用自己读的审计日志、日志量极大需本地轮转、运行时大小限制会截断超大日志，用 emptyDir 或挂载卷加采集器 tail。统一建议：应用输出 JSON 到 stdout，运行时配轮转，DaemonSet 采集，进 Loki 或 Kafka 再到 ES">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">K8s 下输出到 stdout：容器运行时落盘，DaemonSet 统一采集</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">为什么首选 stdout，而不是写文件</text>
      <rect x="6" y="38" width="328" height="58" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">写文件：容器重启 / 重建丢文件 · 要额外挂卷管轮转 · 多副本分散在各 Pod</text>
      <text x="14" y="65" font-size="8.5" fill="var(--fig-text)">stdout：运行时统一收集 → kubectl logs 能看 → 采集器统一采</text>
      <text x="14" y="78" font-size="8.5" fill="var(--fig-text)">路径：/var/log/pods/&lt;ns&gt;_&lt;pod&gt;_&lt;uid&gt;/&lt;container&gt;/0.log</text>
      <text x="14" y="91" font-size="8.5" fill="var(--fig-text)">采集：DaemonSet 挂 /var/log/containers/*.log（软链）</text>

      <text x="6" y="122" font-size="8.5" font-weight="700" fill="#e5484d">两个必配的坑：轮转与多行</text>
      <rect x="6" y="128" width="328" height="72" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="142" font-size="8.5" fill="var(--fig-text)">① 轮转要配在 runtime 侧：containerd 默认日志无限增长！</text>
      <text x="14" y="155" font-size="8.5" fill="var(--fig-text)">　 max_container_log_line_size = 16384 · max_size = 100Mi · max_file = 5</text>
      <text x="14" y="168" font-size="8.5" fill="var(--fig-text)">　 不配 → 节点磁盘被日志打满 → DiskPressure</text>
      <text x="14" y="181" font-size="8.5" fill="var(--fig-text)">② 多行（Java 堆栈）：stdout 一行一个事件，必须 multiline</text>
      <text x="14" y="194" font-size="8.5" fill="var(--fig-text)">　 最稳：应用输出 JSON，异常堆栈作为一个字段 → 根本不用 multiline</text>

      <text x="6" y="224" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">什么时候还是该写文件</text>
      <rect x="6" y="230" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="244" font-size="8.5" fill="var(--fig-text)">应用本身要读自己的日志（审计日志）· 日志量极大需要本地轮转控制</text>
      <text x="14" y="257" font-size="8.5" fill="var(--fig-text)">容器运行时日志有大小限制、超大日志会被截断</text>
      <text x="14" y="270" font-size="8.5" fill="var(--fig-text)">→ 用 emptyDir / 挂载卷 + 采集器 tail 文件</text>

      <text x="6" y="298" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">统一建议（最省事）</text>
      <text x="14" y="313" font-size="8.5" fill="var(--fig-text)">1. 应用输出 JSON 到 stdout　2. 运行时配日志轮转（max_size）</text>
      <text x="14" y="326" font-size="8.5" fill="var(--fig-text)">3. DaemonSet 采集 /var/log/containers/*.log</text>
      <text x="14" y="339" font-size="8.5" fill="var(--fig-text)">4. 直接进 Loki，或经 Kafka → ES</text>
    </svg>
    <figcaption>K8s 下日志输出 JSON 到 stdout、runtime 配轮转、DaemonSet 采软链；堆栈放字段就不需要 multiline</figcaption>
  </figure>
</template>
