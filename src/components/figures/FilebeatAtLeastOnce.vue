<script setup>
/**
 * Filebeat 的「至少一次」与「可能重复」（题 6007）。
 *
 * 核心洞察：先发、后记 offset 保证不丢，代价是失败重发会重复；
 * 真正危险的是四种静默丢数据，而「Filebeat 挂了没人知道」最常见。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 344" role="img" aria-label="Filebeat 至少一次与可能重复：读文件记录 offset 存在 registry，发到输出，收到确认后才更新 offset，失败或超时 offset 未更新会重发所以可能重复，先发后记保证不丢。四种丢数据原因：输出端堵死队列满后丢弃，加 Kafka 缓冲是根治；文件轮转删除太快，用 close_removed clean_removed 和 delaycompress；多行日志被截断，配 multiline 或 JSON 堆栈放一个字段；路径写错或权限不足。重复处理：时间加主机加内容哈希去重，或接受重复，fingerprint 模式可去重。监控 Filebeat 自身：cat indices filebeat 找 output error，关键指标 events dropped，队列 queue.mem.events 默认 4096">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">Filebeat 保证不丢，不保证不重 —— 这是设计取舍，不是 bug</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">工作方式：「先发、后记 offset」—— 不丢的代价是可能重复</text>
      <rect x="6" y="38" width="328" height="66" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">1. 读文件并记录 offset，存在 registry 文件里</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">2. 发到输出（ES / Logstash / Kafka）</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">3. 收到确认后才更新 registry 的 offset</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">4. 发送失败或超时 → offset 未更新 → 重发 → 可能重复</text>

      <text x="6" y="126" font-size="8.5" font-weight="700" fill="#e5484d">四种丢数据的真实原因（比重复更危险）</text>
      <rect x="6" y="132" width="328" height="78" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="146" font-size="7.5" fill="var(--fig-text)">① 输出端堵死：ES 写入慢 → 队列满 → 达到 max 后丢弃；加 Kafka 缓冲是根治</text>
      <text x="14" y="159" font-size="7.5" fill="var(--fig-text)">② 文件轮转 / 删除太快：logrotate 改名后立即删除，还没来得及读完</text>
      <text x="14" y="172" font-size="7.5" fill="var(--fig-text)">　 解法：close_removed / clean_removed + delaycompress、保留足够时间</text>
      <text x="14" y="185" font-size="7.5" fill="var(--fig-text)">③ 多行日志被截断：Java 堆栈默认按行采集 → 配 multiline（时间开头为新事件）</text>
      <text x="14" y="198" font-size="7.5" fill="var(--fig-text)">④ 路径写错 / 权限不足：非 root 读不到 /var/log/xxx，报错没人看</text>

      <text x="6" y="232" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">重复怎么处理 + 别忘了监控 Filebeat 自己</text>
      <rect x="6" y="238" width="328" height="66" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="252" font-size="7.5" fill="var(--fig-text)">重复就是 ES 多了一条文档：按「时间 + 主机 + 内容哈希」去重，或接受重复</text>
      <text x="14" y="265" font-size="7.5" fill="var(--fig-text)">Filebeat fingerprint 模式可去重；日志分析通常不要求精确计数</text>
      <text x="14" y="278" font-size="7.5" fill="var(--fig-text)">监控：GET _cat/indices/filebeat-* 找 output error / harvester 异常</text>
      <text x="14" y="291" font-size="7.5" fill="var(--fig-text)">关键指标：filebeat_output_write_bytes / events_dropped</text>

      <text x="6" y="322" font-size="7.5" fill="var(--fig-muted)">「Filebeat 挂了没人知道」是日志平台最常见的静默故障</text>
      <text x="6" y="335" font-size="7.5" fill="var(--fig-muted)">队列：queue.mem.events 默认 4096 · flush.min_events 512；别直连 ES 裸奔</text>
    </svg>
    <figcaption>先发后记 offset 保证不丢但失败重发会重复；真正要防的是队列丢、轮转丢、多行截断与没人监控</figcaption>
  </figure>
</template>
