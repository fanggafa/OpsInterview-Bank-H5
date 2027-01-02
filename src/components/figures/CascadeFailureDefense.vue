<script setup>
/**
 * 雪崩的传导过程与五道防线（题 12094）。
 *
 * 核心洞察：雪崩不是因为「算不过来」而挂，而是因为「线程都在等」而挂 ——
 * 所以加机器没用，只是多几百个在等的线程。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="雪崩传导：下游变慢导致调用方线程阻塞、线程池耗尽，逐层向上直到入口不可用；五道防线是超时、熔断、隔离、降级、限流">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">不是因为算不过来而挂，而是因为线程都在等而挂</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">传导链：一层堵住，逐层向上传染</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">D 变慢（比如 DB 慢查询）</text>

      <path d="M170 60 L170 66" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="68" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="83" font-size="8.5" fill="var(--fig-text)">C 调 D 的线程全部阻塞等待</text>

      <path d="M170 90 L170 96" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="98" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="113" font-size="8.5" fill="var(--fig-text)">C 的线程池耗尽，不再处理任何请求</text>

      <path d="M170 120 L170 126" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="6" y="128" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="143" font-size="8.5" fill="var(--fig-text)">B 接着阻塞 → … → 传到入口，整条链不可用</text>

      <text x="6" y="170" font-size="8.5" font-weight="700" fill="var(--fig-text)">五道防线，从外到内</text>

      <rect x="6" y="176" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="189" font-size="8.5" fill="var(--fig-text)">① 超时：每个远程调用都要设，且上游超时 &gt; 下游超时</text>

      <rect x="6" y="200" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="213" font-size="8.5" fill="var(--fig-text)">② 熔断：错误率超阈就快速失败，不再向挂的服务堆请求</text>

      <rect x="6" y="224" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="237" font-size="8.5" fill="var(--fig-text)">③ 隔离：按依赖分独立线程池，或信号量限并发</text>

      <rect x="6" y="248" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="261" font-size="8.5" fill="var(--fig-text)">④ 降级：缓存、默认值、关非核心；⑤ 限流：入口的最后一道闸</text>

      <text x="6" y="284" font-size="8.5" fill="#e5484d">重试会加剧雪崩：限 1~2 次 + 指数退避，别对超时的写操作重试</text>
    </svg>
    <figcaption>雪崩死于线程都在等，加机器只是多几百个在等；防线从外到内是限流、熔断、降级</figcaption>
  </figure>
</template>
