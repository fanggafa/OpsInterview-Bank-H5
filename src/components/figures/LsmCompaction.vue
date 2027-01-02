<script setup>
/**
 * LSM 引擎为什么必须合并（题 19018）。
 *
 * 核心洞察：LSM 只追加不覆写，所以「旧版本回收」与「文件数收敛」这两件事
 * 没有别的地方可做，只能靠合并。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 254" role="img" aria-label="LSM 写入全为追加：MemTable 冻结成增量 SSTable 再合并成基线，合并同时回收旧版本并降低读放大">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">LSM 只追加不覆写：旧版本必须靠合并清掉，否则磁盘与读放大都失控</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">写入路径（每一步都是追加）</text>

      <rect x="70" y="38" width="200" height="24" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="78" y="54" font-size="8.5" fill="var(--fig-text)">MemTable（内存，可读写）</text>

      <path d="M170 62 L170 74" fill="none" stroke="var(--fig-stroke)" stroke-width="1.3" />

      <rect x="70" y="76" width="200" height="24" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="78" y="92" font-size="8.5" fill="var(--fig-text)">增量 SSTable（冻结后顺序落盘）</text>

      <path d="M170 100 L170 112" fill="none" stroke="var(--fig-stroke)" stroke-width="1.3" />

      <rect x="70" y="114" width="200" height="24" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="78" y="130" font-size="8.5" fill="var(--fig-text)">基线 SSTable（合并后）</text>

      <text x="6" y="158" font-size="8.5" font-weight="700" fill="var(--fig-text)">合并（compaction）解决两件事</text>

      <rect x="6" y="164" width="328" height="36" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="178" font-size="8.5" fill="var(--fig-text)">① 空间回收：同一主键只留最新版本，旧版本删掉</text>
      <text x="14" y="190" font-size="8.5" fill="var(--fig-text)">② 降低读放大：输出更少文件，查询要碰的文件数变少</text>

      <text x="6" y="218" font-size="8.5" font-weight="700" fill="var(--fig-text)">不合并会怎样</text>

      <rect x="6" y="224" width="328" height="26" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="241" font-size="8.5" fill="var(--fig-text)">几小时：增量文件变多、点查变慢 ｜ 几天：磁盘只增不减 ｜ 长期：读延迟失控</text>
    </svg>
    <figcaption>写入只能追加，所以旧版本回收与文件数收敛只有「合并」一条路</figcaption>
  </figure>
</template>
