<script setup>
/**
 * 磁盘 util 不高但很慢的六个方向（题 4523）。
 *
 * 核心洞察：「util 低但 await 高」不矛盾 ——
 * 可能是请求根本没排队，而是在等配额、等网络、等重试。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="util 低但 await 高的六个方向：队列深度不足、单盘串行、磁盘老化重试、云盘 IOPS 限流、文件系统与碎片、网络存储 RTT；排查从 iostat 到 smartctl 到网络测试">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">util 低但 await 高并不矛盾：请求没在排队，而在等别的</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">六个方向按出现频率排序</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="51" font-size="7.5" fill="var(--fig-text)">① 队列深度不足：同步 fsync 一次只能一个请求，间隙被当成空闲</text>

      <rect x="6" y="60" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="73" font-size="7.5" fill="var(--fig-text)">② 单盘串行：一块盘只能顺序处理，RAID 0 / 10 才能并行</text>

      <rect x="6" y="82" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="95" font-size="7.5" fill="var(--fig-text)">③ 磁盘老化：坏道重试的典型特征就是 util 不高但超时</text>

      <rect x="6" y="104" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="117" font-size="7.5" fill="var(--fig-text)">④ 云盘 IOPS 限流：请求在等配额，本地看起来完全不忙</text>

      <rect x="6" y="126" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="139" font-size="7.5" fill="var(--fig-text)">⑤ 文件系统层：journal 锁竞争、海量小文件、碎片</text>

      <rect x="6" y="148" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="161" font-size="7.5" fill="var(--fig-text)">⑥ 网络存储：本地盘根本没收到请求，慢在 RTT</text>

      <text x="6" y="190" font-size="8.5" font-weight="700" fill="var(--fig-text)">排查顺序：每一步都能排掉一个方向</text>

      <rect x="6" y="196" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="210" font-size="7.5" fill="var(--fig-text)">1 iostat 看 await 与 util 的关系　2 pidstat -d 定位到进程</text>
      <text x="14" y="222" font-size="7.5" fill="var(--fig-text)">3 strace 看是否大量 fsync　4 smartctl -a 看重映射扇区</text>
      <text x="14" y="234" font-size="7.5" fill="var(--fig-text)">5 网络存储测 RTT　6 云盘查 IOPS 是否触顶</text>

      <text x="6" y="262" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">最容易误判的一项</text>
      <text x="6" y="278" font-size="7.5" fill="var(--fig-text)">「IO 慢但其实在等网络」：本地 util 当然低，因为请求没到这里</text>
    </svg>
    <figcaption>util 低但慢说明请求没在排队：队列深度、盘老化、云盘限流、文件系统、网络延迟逐个排</figcaption>
  </figure>
</template>
