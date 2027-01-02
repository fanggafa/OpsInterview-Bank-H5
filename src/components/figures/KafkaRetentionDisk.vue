<script setup>
/**
 * Kafka 磁盘 3 天就写满，但业务只要 24 小时数据（题 4124，单选解析）。
 *
 * 核心洞察：这是配置问题不是容量问题 —— retention.ms 为主 + retention.bytes 兜底；
 * 副本降到 1 是拿可靠性换磁盘，compaction 用错了场景。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 360" role="img" aria-label="Kafka 磁盘降本：先算账，30TB 三天写满是三副本实际占用，单副本约 3.3TB 每天，保留 24 小时只需约 10TB，现有 30TB 只用三分之一。正确配置为 log.retention.hours 等于 24 并设 retention.bytes 按分区大小兜底，keep 检查周期 5 分钟；两者都设取先满足的那个，防止写入暴涨打满或量小时不足 24 小时。topic 级覆盖用 kafka-configs 修改与 describe 查看，注意 retention.ms 只对已关闭 segment 生效。其他选项：A 扩容治标不治本；B 副本从 3 降到 1 会丢数据且无法滚动升级，绝对不能做；D log compaction 只对同 key 保留最新 value，适用于状态快照与 CDC，不适用于事件流。其他降本：zstd 压缩日志可压 60% 到 80%、清僵尸 topic、分层存储，验证用 kafka-log-dirs">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">业务只要 24 小时却按 3 天保留 → 这是配置问题，不是容量问题</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">先算这笔账：30TB 是 3 副本后的实际占用</text>
      <rect x="6" y="38" width="328" height="40" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">30TB / 3 天写满 = 10TB/天（3 副本合计）→ 单副本约 3.3TB/天</text>
      <text x="14" y="65" font-size="8.5" fill="var(--fig-text)">只保留 24 小时：约 3.3TB × 3 副本 ≈ 10TB → 现有 30TB 只用 1/3</text>

      <text x="6" y="98" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">正确配置：retention.ms 为主 + retention.bytes 兜底</text>
      <rect x="6" y="104" width="328" height="62" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="118" font-size="8.5" fill="var(--fig-text)">log.retention.hours=24（等价 retention.ms=86400000）</text>
      <text x="14" y="131" font-size="8.5" fill="var(--fig-text)">log.retention.bytes=10737418240（10GB per partition）</text>
      <text x="14" y="144" font-size="8.5" fill="var(--fig-text)">log.retention.check.interval.ms=300000（5 分钟检查）</text>
      <text x="14" y="157" font-size="8.5" fill="var(--fig-text)">两个都设：只设时间写入暴涨会打满；只设大小量小可能不足 24h</text>

      <text x="6" y="186" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">topic 级覆盖别忘了：别只改全局就以为生效</text>
      <rect x="6" y="192" width="328" height="42" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="206" font-size="8.5" fill="var(--fig-text)">kafka-configs.sh --alter --add-config retention.ms=604800000（如 7 天）</text>
      <text x="14" y="219" font-size="8.5" fill="var(--fig-text)">--describe 查哪些 topic 有覆盖；retention.ms 只对已关闭 segment 生效</text>

      <text x="6" y="254" font-size="8.5" font-weight="700" fill="#e5484d">其他选项为什么不对</text>
      <rect x="6" y="260" width="328" height="66" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="274" font-size="8.5" fill="var(--fig-text)">A 扩容磁盘：治标不治本，3 天写满变 6 天，问题还在</text>
      <text x="14" y="287" font-size="8.5" fill="var(--fig-text)">B 副本 3→1：省 67% 磁盘，但挂一台就永久丢数据、无法滚动升级</text>
      <text x="14" y="300" font-size="8.5" fill="var(--fig-text)">D log compaction：只对同 key 保留最新 value，适用于状态快照 / CDC</text>
      <text x="14" y="313" font-size="8.5" fill="var(--fig-text)">　 事件流不适用；后台合并还消耗 CPU / IO，清理不及时磁盘仍涨</text>

      <text x="6" y="342" font-size="8.5" fill="var(--fig-muted)">再省一点：开 zstd 压缩（日志可压 60~80%）· 清僵尸 topic · 分层存储</text>
      <text x="6" y="355" font-size="8.5" fill="var(--fig-muted)">验证：kafka-log-dirs.sh --describe 看 segment；必要时调小 log.segment.bytes</text>
    </svg>
    <figcaption>业务只要 24 小时就设 retention.ms=24h 并用 retention.bytes 兜底；不要降副本，也别误用 compaction</figcaption>
  </figure>
</template>
