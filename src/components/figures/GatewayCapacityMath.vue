<script setup>
/**
 * 10 万 QPS 网关的容量推导与六个设计点（题 15048）。
 *
 * 核心洞察：网关的架构是被「容量估算」推出来的 ——
 * 实例数、连接池、fd 三个数一算出来，架构基本就定了。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 292" role="img" aria-label="10 万 QPS 网关容量推导：从 QPS、请求大小、后端延迟推出带宽、实例数、连接池与文件描述符；架构分四层 GSLB、L4、无状态网关、后端">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先算三个数，架构就被推出来了：实例数、连接池、文件描述符</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四层架构（网关必须无状态）</text>

      <rect x="96" y="38" width="148" height="20" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="170" y="52" font-size="7.5" text-anchor="middle" fill="var(--fig-text)">DNS / GSLB 智能解析</text>

      <path d="M170 58 L170 64" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />

      <rect x="96" y="66" width="148" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="170" y="80" font-size="7.5" text-anchor="middle" fill="var(--fig-text)">L4 负载均衡（抗 DDoS）</text>

      <path d="M120 86 L60 96" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />
      <path d="M170 86 L170 96" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />
      <path d="M220 86 L280 96" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />

      <rect x="16" y="98" width="88" height="22" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="60" y="113" font-size="7.5" text-anchor="middle" fill="var(--fig-node-b)">网关 · AZ-A</text>

      <rect x="126" y="98" width="88" height="22" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="170" y="113" font-size="7.5" text-anchor="middle" fill="var(--fig-node-b)">网关 · AZ-B</text>

      <rect x="236" y="98" width="88" height="22" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <text x="280" y="113" font-size="7.5" text-anchor="middle" fill="var(--fig-node-b)">网关 · AZ-C</text>

      <path d="M60 120 L170 132" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />
      <path d="M280 120 L170 132" fill="none" stroke="var(--fig-stroke)" stroke-width="1" />

      <rect x="96" y="134" width="148" height="20" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="170" y="148" font-size="7.5" text-anchor="middle" fill="var(--fig-node-c)">后端服务集群</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个推导公式</text>

      <rect x="6" y="182" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="198" font-size="7.5" fill="var(--fig-text)">实例数 = 峰值 QPS / 单实例能力 / 目标利用率 = 100K/20K/0.5 = 10</text>

      <rect x="6" y="210" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="226" font-size="7.5" fill="var(--fig-text)">连接池 = QPS × 后端延迟 × 安全系数 = 100K × 0.05 × 2 = 10K</text>

      <rect x="6" y="238" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="254" font-size="7.5" fill="var(--fig-text)">fd = 客户连接 + 后端连接×2 + 余量 = 10K + 20K + 50K = 80K</text>

      <text x="6" y="280" font-size="7.5" fill="#e5484d">压测值 × 0.4 ≈ 真实能力：要 250K 压测通过，才敢保证 100K 生产</text>
    </svg>
    <figcaption>容量估算不是文档装饰：实例数、连接池、fd 一旦算出，架构形状就定了</figcaption>
  </figure>
</template>
