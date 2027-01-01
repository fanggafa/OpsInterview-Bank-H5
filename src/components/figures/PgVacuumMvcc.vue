<script setup>
/**
 * PostgreSQL 的 UPDATE 是追加式写入，VACUUM 为什么必须存在（题 17541）。
 *
 * 核心洞察：UPDATE 不覆盖原行，旧版本留在页里 —— 不做 VACUUM，
 * 空间不会自己回来，最终会撞上事务 ID 回卷。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 252" role="img" aria-label="PostgreSQL 的 UPDATE 追加新版本、旧版本留在页里，需靠 VACUUM 回收空间并防止事务 ID 回卷">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">PG 的 UPDATE 不覆盖原行：旧版本留在页里，只能靠 VACUUM 回收</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">一次 UPDATE 在页里发生了什么</text>

      <rect x="6" y="38" width="328" height="50" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">UPDATE users SET name='x' WHERE id=1;</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-text)">旧行留在原页，只标记 xmax；新行追加写到别的位置</text>
      <text x="14" y="76" font-size="7.5" fill="var(--fig-node-b)">行数没变，表文件却一直涨 —— 这就是「膨胀」</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-text)">VACUUM 做的三件事</text>

      <rect x="6" y="110" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="126" font-size="7.5" fill="var(--fig-text)">① 回收 dead tuple 的空间（标记可复用，不还给操作系统）</text>

      <rect x="6" y="140" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="156" font-size="7.5" fill="var(--fig-text)">② 更新统计信息，供优化器生成执行计划</text>

      <rect x="6" y="170" width="328" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="186" font-size="7.5" fill="var(--fig-text)">③ 冻结老事务 ID，防止 XID wraparound（回卷）</text>

      <text x="6" y="214" font-size="8.5" font-weight="700" fill="#e5484d">最危险的后果：事务 ID 回卷</text>

      <rect x="6" y="220" width="328" height="28" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="234" font-size="7.5" fill="var(--fig-text)">长期不 VACUUM → 库会直接拒绝写入</text>
      <text x="14" y="245" font-size="7.5" fill="#e5484d">database is not accepting commands to avoid wraparound</text>
    </svg>
    <figcaption>UPDATE 追加新版本、旧版本留在页里；VACUUM 负责回收空间、更新统计与防回卷</figcaption>
  </figure>
</template>
