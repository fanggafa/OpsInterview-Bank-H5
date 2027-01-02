<script setup>
/**
 * max server memory 该留多少给操作系统（题 18523）。
 *
 * 核心洞察：它是「给 OS 留活路」的参数，不是越大越好；
 * 而且它只管缓冲池等主要组件，线程栈、CLR 等在它之外。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="max server memory 管缓冲池上限，线程栈与 CLR 在它之外；设太满会让 OS 换页反而更慢，设太小则缓冲池不足读盘暴增；按物理内存留 1 到 8GB 给 OS，调小是逐步释放">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">它是「给 OS 留活路」的参数，不是越大越好</text>

      <rect x="6" y="20" width="328" height="42" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="34" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">它管什么、不管什么</text>
      <text x="14" y="46" font-size="8.5" fill="var(--fig-text)">上限只约束缓冲池、计划缓存等主要组件</text>
      <text x="14" y="56" font-size="8.5" fill="var(--fig-node-d)">线程栈、CLR、扩展存储过程在它之外，实际占用更高</text>

      <text x="6" y="78" font-size="8.5" font-weight="700" fill="#e5484d">两端都会出事</text>

      <rect x="6" y="84" width="160" height="62" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="98" font-size="8.5" font-weight="700" fill="#e5484d">设太满（如 98%）</text>
      <text x="14" y="110" font-size="8.5" fill="var(--fig-text)">OS 只剩 2%，自身与驱动</text>
      <text x="14" y="121" font-size="8.5" fill="var(--fig-text)">都抢不到内存</text>
      <text x="14" y="132" font-size="8.5" fill="var(--fig-text)">触发换页，整机变慢</text>
      <text x="14" y="142" font-size="8.5" fill="#e5484d">文件系统缓存被挤占</text>

      <rect x="174" y="84" width="160" height="62" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="98" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">设太小</text>
      <text x="182" y="110" font-size="8.5" fill="var(--fig-text)">缓冲池不够，页频繁换出</text>
      <text x="182" y="121" font-size="8.5" fill="var(--fig-text)">逻辑读变物理读</text>
      <text x="182" y="132" font-size="8.5" fill="var(--fig-text)">PAGEIOLATCH 等待升高</text>
      <text x="182" y="142" font-size="8.5" fill="var(--fig-node-b)">性能断崖式下降</text>

      <text x="6" y="170" font-size="8.5" font-weight="700" fill="var(--fig-text)">怎么算：按物理内存留余量</text>

      <rect x="6" y="176" width="328" height="46" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="189" font-size="8.5" fill="var(--fig-text)">≤ 4 GB → 留 1 GB　｜　4~16 GB → 留 1~2 GB</text>
      <text x="14" y="201" font-size="8.5" fill="var(--fig-text)">&gt; 16 GB → 留 4~8 GB（内存越大留越多）</text>
      <text x="14" y="214" font-size="8.5" fill="var(--fig-node-a)">多实例共机必须显式分配，否则先启动的吃光内存</text>

      <text x="6" y="242" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">两个容易误解的细节</text>
      <text x="6" y="258" font-size="8.5" fill="var(--fig-text)">① 调小不会立刻释放，lazy writer 逐步归还，可能要几十分钟</text>
      <text x="6" y="270" font-size="8.5" fill="var(--fig-text)">② 监控看 Page life expectancy（理想 &gt; 1000 秒）与可用内存</text>
      <text x="6" y="287" font-size="8.5" fill="var(--fig-muted)">专用服务器经验值：64 GB 留 6~8 GB，配 56~58 GB</text>
    </svg>
    <figcaption>专用服务器留 10~15% 给 OS；设太满触发换页，设太小读盘暴增，两头都更慢</figcaption>
  </figure>
</template>
