<script setup>
/**
 * OceanBase 多副本强一致的实现（题 19008）。
 *
 * 核心洞察：一致性靠「多数派落盘 + 单点读」两条规则；
 * 与 MySQL 半同步的本质差别是「谁有权决定提交」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 250" role="img" aria-label="OceanBase 三副本 Paxos 组：日志落多数派即提交，Leader 由多数派选票产生，默认读走 Leader">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">多数派落盘才算提交；Leader 由 Paxos 选出；默认读也走 Leader</text>

      <rect x="118" y="26" width="104" height="22" rx="5" fill="var(--fig-node-d)" opacity=".14" />
      <text x="126" y="41" font-size="8.5" fill="var(--fig-text)">客户端写入请求</text>

      <path d="M162 48 L65 76" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />
      <path d="M170 48 L170 76" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />
      <path d="M178 48 L275 76" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="16" y="78" width="98" height="42" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="24" y="94" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">副本 A（Leader）</text>
      <text x="24" y="108" font-size="8.5" fill="var(--fig-text)">持有最新日志</text>

      <rect x="121" y="78" width="98" height="42" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="129" y="94" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">副本 B</text>
      <text x="129" y="108" font-size="8.5" fill="var(--fig-text)">同步收日志</text>

      <rect x="226" y="78" width="98" height="42" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="234" y="94" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">副本 C</text>
      <text x="234" y="108" font-size="8.5" fill="var(--fig-text)">异步追平</text>

      <text x="6" y="140" font-size="8.5" font-weight="700" fill="var(--fig-text)">提交规则：多数派落盘即成功</text>

      <rect x="6" y="146" width="328" height="28" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">3 副本里 2 份落盘就返回成功，慢的那份异步追平</text>

      <text x="6" y="194" font-size="8.5" font-weight="700" fill="var(--fig-text)">选主与读的一致性</text>

      <rect x="6" y="200" width="328" height="48" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="214" font-size="8.5" fill="var(--fig-text)">Leader 失联 → 只有拿到多数派选票的副本能当选</text>
      <text x="14" y="226" font-size="8.5" fill="var(--fig-text)">→ 新 Leader 必含全部已提交日志，无需人工比对位点</text>
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">默认读走 Leader，不读落后副本；只读副本仅用于弱读</text>
    </svg>
    <figcaption>2/3 落盘即提交、多数派选出 Leader、默认读走 Leader —— 三条规则守住强一致</figcaption>
  </figure>
</template>
