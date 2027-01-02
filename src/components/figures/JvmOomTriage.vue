<script setup>
/**
 * OOM 先看报错信息，再分区域查（题 3103）。
 *
 * 核心洞察：报错信息里已经写明了是哪一种 OOM ——
 * 第一步不是查代码，而是分流；还有一种根本没报错，是被容器杀了。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="OOM 按报错分五类：heap space 改堆、Metaspace 查动态类、Direct buffer 查 NIO、native thread 查线程数、无报错直接消失是被容器杀；堆内看 FGC 后是否回落，堆外看 pmap 匿名段">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">第一步不是查代码，而是从报错信息里认出是哪一种</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五类报错对应五个方向</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="51" font-size="8.5" fill="var(--fig-text)">Java heap space → 堆内，泄漏或堆太小</text>

      <rect x="6" y="60" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="73" font-size="8.5" fill="var(--fig-text)">Metaspace → 动态代理与热部署生成的类太多</text>

      <rect x="6" y="82" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="95" font-size="8.5" fill="var(--fig-text)">Direct buffer memory → 堆外，NIO / Netty 未释放</text>

      <rect x="6" y="104" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="117" font-size="8.5" fill="var(--fig-text)">unable to create new native thread → 线程数超限</text>

      <rect x="6" y="126" width="328" height="28" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="139" font-size="8.5" fill="#e5484d">没报错、日志戛然而止 → 被 OOMKilled，退出码 137</text>
      <text x="14" y="149" font-size="8.5" fill="var(--fig-text)">JVM 来不及打日志，只能看 dmesg 或 describe</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">堆内：一句话分野「泄漏」还是「用量大」</text>

      <rect x="6" y="182" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">jstat -gcutil 看 Full GC 后老年代降不降</text>
      <text x="14" y="206" font-size="8.5" fill="var(--fig-node-c)">降回去 = 用量大，扩堆或减对象；不降 = 真泄漏，去 dump 里找</text>

      <text x="6" y="230" font-size="8.5" font-weight="700" fill="var(--fig-text)">堆外：堆正常但 RSS 在涨</text>
      <rect x="6" y="236" width="328" height="22" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="251" font-size="8.5" fill="var(--fig-text)">pmap -x 看 anon 段是否持续长；NMT 看分层明细</text>

      <text x="6" y="276" font-size="8.5" font-weight="700" fill="#e5484d">容器场景：两套 OOM 机制，别混</text>
      <text x="6" y="291" font-size="8.5" fill="var(--fig-text)">-Xmx 等于 limit 就必死 —— 堆外还有元空间、线程栈、Direct</text>
    </svg>
    <figcaption>先认报错类型定方向；没有报错的那种最容易被误判成「进程自己退出」</figcaption>
  </figure>
</template>
