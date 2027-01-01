<script setup>
/**
 * Go 服务「偶发超时」的三类形态与 pprof 四条查法（题 16007）。
 *
 * 核心洞察：偶发超时先按「超时出现的规律」分三类，形态决定查什么 ——
 * 不看形态直接抓 profile，往往抓到的是无关热点。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="Go 偶发超时按形态分三类：固定比例、周期性尖刺、随流量上升；对应查 pprof 的 CPU、goroutine、heap、trace 四项">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">偶发超时先按规律分三类，形态决定查什么 —— 别一上来就抓 profile</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：确认属于哪一类</text>

      <rect x="6" y="38" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">① 固定比例超时</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-text)">与流量无关，多为资源竞争、GC 停顿或慢依赖</text>

      <rect x="6" y="74" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="88" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">② 周期性尖刺</text>
      <text x="14" y="100" font-size="7.5" fill="var(--fig-text)">固定间隔出现，多为定时任务、GC 周期、连接池重建</text>

      <rect x="6" y="110" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="124" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">③ 随流量上升</text>
      <text x="14" y="136" font-size="7.5" fill="var(--fig-text)">容量不足、连接池耗尽、锁竞争，压力越大越明显</text>

      <text x="6" y="160" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：按顺序查四件事</text>

      <rect x="6" y="166" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="182" font-size="7.5" fill="var(--fig-text)">① CPU profile（30s）：找热点函数，排掉「算得慢」</text>

      <rect x="6" y="194" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="210" font-size="7.5" fill="var(--fig-text)">② goroutine profile：看有多少卡在锁 / channel / 网络</text>

      <rect x="6" y="222" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="238" font-size="7.5" fill="var(--fig-text)">③ heap profile：区分「真泄漏」与「分配压力大」</text>

      <rect x="6" y="250" width="328" height="24" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="266" font-size="7.5" fill="var(--fig-text)">④ trace：看调度延迟、GC 停顿与阻塞事件的时间线</text>

      <text x="6" y="290" font-size="7.5" fill="#e5484d">安全：pprof 只监听 127.0.0.1，通过 port-forward 访问，别开到业务端口</text>
    </svg>
    <figcaption>三类形态对应不同根因；先看形态再抓 profile，顺序反了容易查错方向</figcaption>
  </figure>
</template>
