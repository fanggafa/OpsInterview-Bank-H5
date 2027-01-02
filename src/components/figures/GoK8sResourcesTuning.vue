<script setup>
/**
 * Kubernetes 里运行 Go 服务的 request/limit 怎么设（题 16044）。
 *
 * 核心洞察：CPU 可压缩、超了被 throttle；内存不可压缩、超了 OOMKilled。
 * request 按稳态设，limit 留余量；Go 服务还要配套 GOMAXPROCS 与 GOMEMLIMIT。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="K8s 运行 Go 服务的资源限制：CPU 可压缩，request 按稳态 P95，limit 慎设或设为 request 的 2 到 3 倍，设了 limit 会在每个 100ms 周期被限流，GOMAXPROCS 要匹配；内存不可压缩，request 按稳态，limit 为峰值 1.3 到 1.5 倍，三层关系实际用量小于 GOMEMLIMIT 小于 limit，GOMEMLIMIT 取 limit 的 0.85 到 0.9，留 10 到 15% 给栈、CGO、mmap；无状态服务多用 Burstable。五个常见错误：只设 limit 不设 request、内存 limit 贴峰值、GOMAXPROCS 不匹配、忘设 GOMEMLIMIT、所有服务复制 1 核 2G。确定方式：观察、VPA Off 推荐、压测拐点。上线必看 CPU 限流、内存工作集、GC 时长三个指标">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">CPU 可压缩、内存不可压缩：request 定调度，limit 定上限</text>

      <rect x="6" y="24" width="160" height="100" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">CPU：超了变慢（throttle）</text>
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">request 按稳态用量设（P95）</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">limit 慎设：不设或 request 的 2~3 倍</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">设了 limit：每 100ms 周期超配额就暂停</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">→ 延迟周期尖刺，GOMAXPROCS 要匹配</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-text)">Go &lt; 1.25 手动设，1.25+ 自动感知</text>
      <text x="14" y="117" font-size="7.5" fill="var(--fig-muted)">request 保底，limit 是突发空间</text>

      <rect x="174" y="24" width="160" height="100" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">内存：超了 OOMKilled</text>
      <text x="182" y="52" font-size="7.5" fill="var(--fig-text)">request 稳态；limit = 峰值 × 1.3~1.5</text>
      <text x="182" y="65" font-size="7.5" fill="var(--fig-text)">用量 &lt; GOMEMLIMIT &lt; limit</text>
      <text x="182" y="78" font-size="7.5" fill="var(--fig-text)">GOMEMLIMIT 取 limit × 0.85~0.9</text>
      <text x="182" y="91" font-size="7.5" fill="var(--fig-text)">留 10~15% 给栈、CGO、mmap 等</text>
      <text x="182" y="104" font-size="7.5" fill="var(--fig-text)">接近上限提前 GC，避免硬撞 limit</text>
      <text x="182" y="117" font-size="7.5" fill="var(--fig-muted)">无状态 Go 多用 Burstable</text>

      <text x="6" y="144" font-size="8.5" font-weight="700" fill="#e5484d">五个常见配置错误</text>
      <rect x="6" y="150" width="328" height="86" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="164" font-size="7.5" fill="var(--fig-text)">① 只设 limit 不设 request → request 默认=limit，按上限占位、失去突发</text>
      <text x="14" y="179" font-size="7.5" fill="var(--fig-text)">② 内存 limit 贴着实测峰值 → 稍有波动就 OOMKilled</text>
      <text x="14" y="194" font-size="7.5" fill="var(--fig-text)">③ GOMAXPROCS 与 CPU limit 不匹配 → CPU 用满但 QPS 低</text>
      <text x="14" y="209" font-size="7.5" fill="var(--fig-text)">④ 忘了 GOMEMLIMIT → 按 GOGC=100 跑，可能一口气冲到 limit</text>
      <text x="14" y="224" font-size="7.5" fill="var(--fig-text)">⑤ 所有服务复制「1 核 2G」→ 轻的浪费、重的不够</text>

      <text x="6" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">怎么确定合适的值</text>
      <rect x="6" y="262" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="276" font-size="7.5" fill="var(--fig-text)">观察：CPU request=P95、limit=P95×2；内存 request=稳态、limit=峰值×1.3</text>
      <text x="14" y="289" font-size="7.5" fill="var(--fig-text)">VPA：updateMode Off 先看一周推荐值　｜　压测：找 P99 开始劣化的拐点</text>

      <text x="6" y="320" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">上线后必看三个指标</text>
      <rect x="6" y="326" width="328" height="44" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="339" font-size="7.5" fill="var(--fig-text)">① container_cpu_cfs_throttled_periods_total　是否被限流</text>
      <text x="14" y="352" font-size="7.5" fill="var(--fig-text)">② container_memory_working_set_bytes　是否逼近 limit</text>
      <text x="14" y="365" font-size="7.5" fill="var(--fig-text)">③ go_gc_duration_seconds　GC 是否过频</text>
    </svg>
    <figcaption>CPU request 按 P95、limit 慎设并配 GOMAXPROCS；内存 limit 留 30% 余量并设 GOMEMLIMIT</figcaption>
  </figure>
</template>
