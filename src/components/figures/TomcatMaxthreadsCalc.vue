<script setup>
/**
 * maxThreads 为什么不能盲调大，以及怎么算（题 3031）。
 *
 * 核心洞察：如果瓶颈在 DB，加线程只会让更多线程一起等 DB ——
 * 先搞清「线程在等什么」，再决定加不加。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="maxThreads 不是越大越好：四个代价是内存、上下文切换、下游压力、阻塞无收益；估算三法：QPS 乘耗时、CPU 核数乘等待比、压测找拐点">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先搞清「线程在等什么」，再决定加不加</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="#e5484d">调大之前先看四个代价</text>

      <rect x="6" y="38" width="328" height="54" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">内存：每线程约 1MB 栈，1000 线程就是 1GB</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">切换：线程远超核数时，切换开销把 CPU 吃掉</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">下游：线程越多，同时打向 DB 的请求越多</text>
      <text x="14" y="88" font-size="8.5" fill="#e5484d">无收益：瓶颈在 DB 时，加线程只是更多线程一起等</text>

      <text x="6" y="114" font-size="8.5" font-weight="700" fill="var(--fig-text)">三种估算方法（可靠度递增）</text>

      <rect x="6" y="120" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="135" font-size="8.5" fill="var(--fig-text)">① 按耗时构成：线程 ≈ QPS × 平均响应秒数（500 × 0.2 = 100）</text>

      <rect x="6" y="148" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">② 按密集类型：线程 ≈ 核数 ×（1 + 等待 / 计算）</text>

      <rect x="6" y="176" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="191" font-size="8.5" fill="var(--fig-text)">③ 按压测：阶梯加压，找吞吐不上、延迟陡增的拐点</text>

      <text x="6" y="220" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个参数一起看才有意义</text>

      <rect x="6" y="226" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="239" font-size="8.5" fill="var(--fig-text)">maxThreads 工作线程 ｜ minSpareThreads 保底 ｜ acceptCount 排队</text>
      <text x="14" y="251" font-size="8.5" fill="var(--fig-text)">maxConnections 最大连接 —— maxThreads + acceptCount 才是总接收量</text>
      <text x="14" y="262" font-size="8.5" fill="var(--fig-node-c)">超出就拒绝，表现为客户端超时或 RST</text>

      <text x="6" y="284" font-size="8.5" fill="var(--fig-node-b)">currentThreadsBusy 长期接近上限 = 线程不够或下游慢</text>
      <text x="6" y="296" font-size="8.5" fill="var(--fig-muted)">线程数不高但请求慢 → 瓶颈不在线程，别加</text>
    </svg>
    <figcaption>maxThreads 不是越大越好：瓶颈在 DB 时，加线程只是让更多线程一起等</figcaption>
  </figure>
</template>
