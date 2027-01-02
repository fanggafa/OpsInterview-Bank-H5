<script setup>
/**
 * 出口带宽跑满的三个连带影响（题 9534）。
 *
 * 核心洞察：带宽满不只是「慢」—— 它会伪装成 CPU 或应用问题，
 * 让排查方向从头到尾都错。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 292" role="img" aria-label="出口带宽跑满三个连带影响：发送缓冲堆积让 write 变慢被误判成应用慢、同机其他服务一起变慢、TCP 拥塞降窗导致重传加剧；四个常见元凶与四种解决手段">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">带宽跑满不只是慢，它会把排查方向整个带偏</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="#e5484d">三个连带影响（最容易误判）</text>

      <rect x="6" y="38" width="328" height="40" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="#e5484d">① 伪装成 CPU 或应用问题</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">发送缓冲堆积 → write 变慢 → 线程阻塞 → 请求排队</text>
      <text x="14" y="75" font-size="8.5" fill="var(--fig-text)">表现是「CPU 不高、内存不高，但就是响应慢」</text>

      <rect x="6" y="84" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="98" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">② 拖累同机其他不相关的服务</text>
      <text x="14" y="110" font-size="8.5" fill="var(--fig-text)">一个下载或备份任务占满带宽，全机所有服务一起变慢</text>

      <rect x="6" y="124" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="138" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">③ TCP 拥塞控制被动降窗</text>
      <text x="14" y="150" font-size="8.5" fill="var(--fig-text)">队列满 → 丢包 → 降窗 → 重传增加 → 进一步加剧拥塞</text>

      <text x="6" y="180" font-size="8.5" font-weight="700" fill="var(--fig-text)">先确认是不是真的满</text>
      <rect x="6" y="186" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="201" font-size="8.5" fill="var(--fig-text)">sar -n DEV 1 5 看 txkB/s 是否贴近上限；nethogs 看是哪个进程</text>

      <text x="6" y="228" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">四个常见元凶与对应手段</text>
      <text x="6" y="243" font-size="8.5" fill="var(--fig-text)">备份 / 日志上传没限速 → 用 tc 限速，或把它挪到低峰</text>
      <text x="6" y="255" font-size="8.5" fill="var(--fig-text)">大批量下载、CDN 回源、镜像分发 → 走内网源，从根上减流量</text>
      <text x="6" y="267" font-size="8.5" fill="var(--fig-text)">异常流量与 DDoS → 入口限流与封禁，业务与管理网络分开</text>
      <text x="6" y="285" font-size="8.5" fill="#e5484d">告警要看多时间粒度的峰值，峰值跑满一次就够让业务超时</text>
    </svg>
    <figcaption>带宽满会伪装成应用慢、拖累同机服务、触发 TCP 降窗；看峰值而不是日均</figcaption>
  </figure>
</template>
