<script setup>
/**
 * 进程内存持续增长的四步定位（题 8506）。
 *
 * 核心洞察：第一步不是查代码，而是确认「真增长还是缓存假象」——
 * 只看一次 top 的数值没有任何意义。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="进程内存增长四步：先确认 RSS 是否单调上升、再看内存构成是堆还是 mmap 与 malloc arena、再按语言选工具定位代码、最后排除 tmpfs 与共享页">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">第一步不是查代码，而是确认「真增长还是缓存假象」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">① 先看趋势，不看单点</text>
      <rect x="6" y="38" width="328" height="30" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">pidstat -r -p PID 1 持续看 RSS 走势</text>
      <text x="14" y="63" font-size="7.5" fill="var(--fig-node-a)">单调上升=真泄漏；有峰有谷=正常，只看一次 top 无意义</text>

      <text x="6" y="88" font-size="8.5" font-weight="700" fill="var(--fig-text)">② 看内存构成</text>
      <rect x="6" y="94" width="328" height="42" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="108" font-size="7.5" fill="var(--fig-text)">smaps_rollup 汇总，pmap -x 看各段映射大小</text>
      <text x="14" y="120" font-size="7.5" fill="var(--fig-text)">堆区持续增长 → 应用层泄漏</text>
      <text x="14" y="131" font-size="7.5" fill="var(--fig-node-b)">堆不大但 RSS 大 → mmap / malloc arena / 共享内存</text>

      <text x="6" y="156" font-size="8.5" font-weight="700" fill="var(--fig-text)">③ 按语言抓证据</text>
      <rect x="6" y="162" width="328" height="42" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="176" font-size="7.5" fill="var(--fig-text)">C/C++ → valgrind、gdb　｜　Java → jmap -histo、NMT</text>
      <text x="14" y="188" font-size="7.5" fill="var(--fig-text)">Go → pprof heap　｜　Python → tracemalloc、objgraph</text>
      <text x="14" y="199" font-size="7.5" fill="var(--fig-node-c)">通用兜底：bpftrace 统计 malloc 调用栈</text>

      <text x="6" y="224" font-size="8.5" font-weight="700" fill="#e5484d">④ 排除系统级因素（最容易漏）</text>
      <rect x="6" y="230" width="328" height="42" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="244" font-size="7.5" fill="var(--fig-text)">tmpfs 与 /dev/shm 是真占用，常被误当成 cache</text>
      <text x="14" y="256" font-size="7.5" fill="var(--fig-text)">smaps 的 file 段是共享文件缓存，内存紧张时可回收</text>
      <text x="14" y="267" font-size="7.5" fill="var(--fig-text)">线程数暴涨：每线程默认 8MB 栈，看 /proc/PID/task</text>

      <text x="6" y="290" font-size="7.5" fill="var(--fig-muted)">容器里 RSS 含共享页，cgroup 的 memory.current 才是真占用</text>
    </svg>
    <figcaption>先判趋势再判构成：RSS 单调涨才是泄漏，堆不大但 RSS 大涨要查堆外与 arena</figcaption>
  </figure>
</template>
