<script setup>
/**
 * 日志与链路一键跳转的字段链路（题 14057）。
 *
 * 核心洞察：跳转能成立的前提是**两侧都有 trace_id 且字段名一致**。
 * 两个最容易出问题的细节：时间范围要对齐（否则跳过去是空结果）、
 * 采样要与日志侧一致（否则日志有 ID 但链路查不到）。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 330"
      role="img"
      aria-label="日志与链路通过共享 trace_id 互跳；三个前提：字段名统一、时间范围对齐、采样决策一致"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">两侧共享同一个 trace_id，才能互相定位</text>

      <!-- 请求入口 -->
      <rect x="112" y="20" width="116" height="26" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="112" y="20" width="116" height="26" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="124" y="37" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">一次请求进入系统</text>

      <path d="M170 46 L170 58" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" />

      <!-- trace_id 生成 -->
      <rect x="100" y="58" width="140" height="24" rx="12" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="100" y="58" width="140" height="24" rx="12" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="112" y="74" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">网关生成 trace_id: abc123</text>

      <!-- 分叉到两侧 -->
      <path d="M170 82 L170 92" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" />
      <path d="M90 92 L250 92" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" />
      <path d="M90 92 L90 104" stroke="var(--fig-node-a)" stroke-width="1.2" fill="none" />
      <path d="M250 92 L250 104" stroke="var(--fig-node-c)" stroke-width="1.2" fill="none" />

      <!-- 左侧：日志 -->
      <rect x="6" y="104" width="168" height="92" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <rect x="6" y="104" width="168" height="92" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="12" y="118" font-size="8" font-weight="700" fill="var(--fig-node-a)">日志系统（Loki / ES）</text>
      <text x="12" y="132" font-size="7" fill="var(--fig-text)">{</text>
      <text x="18" y="144" font-size="7" fill="var(--fig-text)">"ts": "2026-12-10T01:20:00Z",</text>
      <text x="18" y="156" font-size="7" font-weight="700" fill="var(--fig-node-c)">"trace_id": "abc123",</text>
      <text x="18" y="168" font-size="7" fill="var(--fig-text)">"msg": "order created"</text>
      <text x="12" y="180" font-size="7" fill="var(--fig-text)">}</text>
      <text x="12" y="191" font-size="7" fill="var(--fig-muted)">关键是 trace_id 要建索引</text>

      <!-- 右侧：链路 -->
      <rect x="180" y="104" width="154" height="92" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="180" y="104" width="154" height="92" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="186" y="118" font-size="8" font-weight="700" fill="var(--fig-node-c)">链路系统（Tempo / Jaeger）</text>
      <text x="186" y="132" font-size="7" fill="var(--fig-text)">Trace abc123</text>
      <text x="192" y="145" font-size="7" fill="var(--fig-text)">├ gateway    12ms</text>
      <text x="192" y="157" font-size="7" fill="var(--fig-text)">├ order-svc  95ms ← 慢</text>
      <text x="192" y="169" font-size="7" fill="var(--fig-text)">│ └ mysql   180ms ← 根因</text>
      <text x="192" y="181" font-size="7" fill="var(--fig-text)">└ user-svc    8ms</text>
      <text x="186" y="191" font-size="7" fill="var(--fig-muted)">自带 trace_id 索引</text>

      <!-- 互跳箭头 -->
      <path d="M174 148 L178 148" stroke="var(--fig-node-b)" stroke-width="1.5" fill="none" />
      <text x="140" y="210" font-size="7" fill="var(--fig-node-b)">← 一键跳转 →</text>

      <!-- 三个前提 -->
      <text x="6" y="230" font-size="8.5" font-weight="700" fill="var(--fig-text)">跳转成立的三个前提</text>

      <rect x="6" y="238" width="328" height="26" rx="3" fill="var(--fig-node-b)" opacity=".1" />
      <text x="12" y="255" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">① 字段名统一</text>
      <text x="86" y="255" font-size="7" fill="var(--fig-text)">全用 trace_id，不要混用 traceId / X-B3-TraceId</text>

      <rect x="6" y="268" width="328" height="26" rx="3" fill="#e5484d" opacity=".09" />
      <text x="12" y="285" font-size="7.5" font-weight="700" fill="#e5484d">② 时间范围对齐</text>
      <text x="100" y="285" font-size="7" fill="var(--fig-text)">URL 必须带起止时间 ±余量，否则跳过去是空</text>

      <rect x="6" y="298" width="328" height="26" rx="3" fill="#e5484d" opacity=".09" />
      <text x="12" y="315" font-size="7.5" font-weight="700" fill="#e5484d">③ 采样一致</text>
      <text x="86" y="315" font-size="7" fill="var(--fig-text)">链路采样 1%、日志全量 → 有 ID 但查不到 Trace</text>
    </svg>
    <figcaption>
      日志与链路靠同一个 trace_id 关联；两侧都要建索引，跳转 URL 要带时间范围。<br />
      最容易踩的坑：链路采样了但日志没标，用户点过去看到「查无此 Trace」。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
