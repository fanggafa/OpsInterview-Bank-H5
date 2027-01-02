<script setup>
/**
 * 死锁检测与「卡住但不是死锁」的区分（题 3030）。
 *
 * 核心洞察：jstack 能自己报出真死锁，告诉你谁持锁、谁在等、等哪个对象；
 * 如果它没报而应用卡住，方向完全变了 —— 得去数线程状态。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 280" role="img" aria-label="死锁检测：jstack 直接报告 Java 级死锁并给出持有与等待关系；若未报死锁则统计线程状态分流：BLOCKED 多锁竞争、WAITING 在 socket 是下游慢、RUNNABLE 但 CPU 低是 IO 或 GC">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先看 jstack 报不报死锁，报与不报是两条完全不同的路</text>

      <rect x="6" y="22" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" fill="var(--fig-text)">jstack PID 抓快照，隔几秒再抓一次对比</text>

      <path d="M120 42 L88 62" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />
      <path d="M220 42 L252 62" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />

      <rect x="16" y="64" width="148" height="42" rx="5" fill="#e5484d" opacity=".1" />
      <text x="24" y="78" font-size="8.5" font-weight="700" fill="#e5484d">报了死锁（当场定案）</text>
      <text x="24" y="90" font-size="8.5" fill="var(--fig-text)">直接告诉你谁持有、谁在等</text>
      <text x="24" y="100" font-size="8.5" fill="var(--fig-text)">以及等在哪个对象上</text>

      <rect x="176" y="64" width="148" height="42" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="184" y="78" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">没报（要自己分流）</text>
      <text x="184" y="90" font-size="8.5" fill="var(--fig-text)">卡住不等于死锁</text>
      <text x="184" y="100" font-size="8.5" fill="var(--fig-text)">数各状态线程数才是下一步</text>

      <text x="6" y="132" font-size="8.5" font-weight="700" fill="var(--fig-text)">没报死锁时的四类分流</text>

      <rect x="6" y="138" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="151" font-size="8.5" fill="var(--fig-text)">BLOCKED 多 → 锁竞争，不是死锁但锁粒度有问题</text>

      <rect x="6" y="160" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="173" font-size="8.5" fill="var(--fig-text)">WAITING 停在 socketRead → 下游慢，不是锁问题</text>

      <rect x="6" y="182" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">线程都在 pool 的 take → 线程池耗尽或任务堆积</text>

      <rect x="6" y="204" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="217" font-size="8.5" fill="var(--fig-text)">栈全正常但应用无响应 → 看 GC 停顿是否为长时间 STW</text>

      <text x="6" y="244" font-size="8.5" font-weight="700" fill="var(--fig-text)">从根源上把它变成可观测的失败</text>
      <text x="6" y="259" font-size="8.5" fill="var(--fig-text)">统一多把锁的获取顺序；tryLock 带超时，超时就放弃</text>
      <text x="6" y="276" font-size="8.5" fill="#e5484d">重启前一定要先 dump，否则现场直接丢了</text>
    </svg>
    <figcaption>jstack 报了就直接定案；没报的话「卡住」有四种完全不同的原因</figcaption>
  </figure>
</template>
