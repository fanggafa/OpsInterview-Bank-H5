<script setup>
/**
 * 磁盘 IO 高的四步定位（题 8508）。
 *
 * 核心洞察：不能只看 %util —— 现代 NVMe 支持深度队列，
 * 100% util 但 await 很小反而是健康的，要以 await 与 aqu-sz 为主。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 302" role="img" aria-label="磁盘 IO 高四步定位：iostat 看是哪块盘且以 await 与队列长度为主、pidstat 定位进程、strace 与 bpftrace 定位文件、六个常见元凶排查">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">别看 %util 一个数就下结论，它会把正常 NVMe 判成故障</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四步：全局 → 磁盘 → 进程 → 文件</text>

      <rect x="6" y="38" width="328" height="30" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">① iostat -x 1 5 看是哪块盘在忙</text>
      <text x="14" y="63" font-size="7.5" fill="var(--fig-node-a)">以 await 与 aqu-sz 为主，util 只作参考</text>

      <rect x="6" y="74" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="90" font-size="7.5" fill="var(--fig-text)">② pidstat -d 1 5 定位到进程，iotop -o 更直观</text>

      <rect x="6" y="104" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="120" font-size="7.5" fill="var(--fig-text)">③ lsof、strace、bpftrace 定位到具体文件</text>

      <text x="6" y="150" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个指标的门槛与陷阱</text>

      <rect x="6" y="156" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="169" font-size="7.5" fill="var(--fig-text)">%util：机械盘超 70% 要注意；NVMe 常年 100% 也可能正常</text>

      <rect x="6" y="178" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="191" font-size="7.5" fill="var(--fig-text)">await：机械盘超 20ms、SSD 超 5ms 就是有问题</text>

      <rect x="6" y="200" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="213" font-size="7.5" fill="var(--fig-text)">aqu-sz：持续大于 2 说明在排队，不是盘本身慢</text>

      <text x="6" y="240" font-size="8.5" font-weight="700" fill="#e5484d">六个常见元凶</text>

      <rect x="6" y="246" width="328" height="46" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="259" font-size="7.5" fill="var(--fig-text)">日志暴涨｜慢查询全表扫｜备份压缩在跑</text>
      <text x="14" y="271" font-size="7.5" fill="var(--fig-text)">swap 换页（伪装成 IO 的内存问题）｜碎片｜容器镜像层写</text>
      <text x="14" y="283" font-size="7.5" fill="#e5484d">si/so 非 0 时先当内存问题查，别一直盯着磁盘</text>
    </svg>
    <figcaption>iostat 定盘、pidstat 定进程、strace 定文件；单看 %util 会误判，await 与队列长度才说明问题</figcaption>
  </figure>
</template>
