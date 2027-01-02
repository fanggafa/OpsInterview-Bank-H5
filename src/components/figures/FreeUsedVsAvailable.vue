<script setup>
/**
 * used 高不等于内存不够（题 8664）。
 *
 * 核心洞察：used 含 page cache 与可回收 slab，available 才是
 * 「不干扰系统能腾出来」的估算 —— 看错指标就会去清缓存，反而更慢。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="used 包含 page cache 与可回收 slab，available 才是能腾出来的量；四个关键判读是 Shmem 不可回收、SReclaimable 健康、Dirty 是真风险、PSI 反映用户感知卡顿">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">used 高不等于内存不够，看错指标就会去清缓存</text>

      <rect x="6" y="20" width="328" height="44" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="34" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">两个指标的分母不一样</text>
      <text x="14" y="47" font-size="8.5" fill="var(--fig-text)">used = 进程占用 + page cache + 可回收 slab</text>
      <text x="14" y="58" font-size="8.5" fill="var(--fig-node-a)">available ≈ free + 可回收 cache 与 slab，才是真实余量</text>

      <text x="6" y="84" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个关键判读</text>

      <rect x="6" y="90" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="103" font-size="8.5" fill="var(--fig-text)">Shmem 高 → tmpfs 与 /dev/shm 是真占用，不可回收</text>

      <rect x="6" y="112" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="125" font-size="8.5" fill="var(--fig-text)">SReclaimable 占比高 → 文件缓存多，属于健康状态</text>

      <rect x="6" y="134" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="147" font-size="8.5" fill="var(--fig-text)">Dirty 长期高 → 回写跟不上，这才是真风险</text>

      <rect x="6" y="156" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="169" font-size="8.5" fill="var(--fig-text)">PSI memory full 超 10 → 已经卡了，必须处理</text>

      <text x="6" y="196" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">要不要动手</text>

      <rect x="6" y="202" width="328" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="215" font-size="8.5" fill="var(--fig-text)">PSI 正常、available 偏紧但平稳 → 不动，缓存本来就该这么用</text>
      <text x="14" y="227" font-size="8.5" fill="var(--fig-text)">Shmem 或 AnonPages 单边上涨 → 查泄漏</text>

      <text x="6" y="254" font-size="8.5" font-weight="700" fill="#e5484d">为什么清缓存是坏主意</text>
      <text x="6" y="269" font-size="8.5" fill="var(--fig-text)">drop_caches 清掉的是「未来还能省的 IO」，业务立刻回源磁盘</text>
      <text x="6" y="281" font-size="8.5" fill="var(--fig-text)">清完之后 P99 往往更差；调低 swappiness 还会加速 OOM</text>
      <text x="6" y="292" font-size="8.5" fill="var(--fig-muted)">推荐 cgroup v2 的 memory.high 配合 PSI 告警，替代人工清缓存</text>
    </svg>
    <figcaption>used 含缓存所以偏高是正常的；看 available 与 PSI，Shmem 涨才是真占用</figcaption>
  </figure>
</template>
