<script setup>
/**
 * SQL Server 聚集索引与非聚集索引的存储差异（题 18520）。
 *
 * 核心洞察：聚集索引叶子就是整行数据；非聚集索引叶子是「索引键 + 聚集键」，
 * 取其余列必须做一次 Key Lookup。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 240" role="img" aria-label="聚集索引叶子节点就是完整数据行，一步到位；非聚集索引叶子只有索引键加聚集键，取其余列需要 Key Lookup 回表">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">聚集索引的叶子是「整行」，非聚集索引的叶子是「索引键 + 聚集键」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">聚集索引（每表只能 1 个）</text>
      <rect x="6" y="38" width="328" height="46" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">叶子节点：OrderId=1 ｜ Amount=100 ｜ Status='PAID'</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">叶子节点就是数据行本身，物理顺序由它决定</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-node-a)">→ 按聚集键查询一步到位，天然覆盖，不需要回表</text>

      <text x="6" y="104" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">非聚集索引（最多 999 个）</text>
      <rect x="6" y="110" width="328" height="46" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="124" font-size="8.5" fill="var(--fig-text)">叶子节点：Status='PAID' ｜ OrderId=1</text>
      <text x="14" y="136" font-size="8.5" fill="var(--fig-text)">只有索引键 + 聚集键（堆表则是 RID）</text>
      <text x="14" y="148" font-size="8.5" fill="var(--fig-node-b)">→ 取 Amount 这类非键列，必须 Key Lookup 回表</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">两个直接推论</text>

      <rect x="6" y="182" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="199" font-size="8.5" fill="var(--fig-text)">宽聚集键会被复制进每个非聚集索引，索引体积随之膨胀</text>

      <rect x="6" y="212" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="227" font-size="8.5" fill="var(--fig-text)">回表是每行一次随机 IO —— 大量 Key Lookup 是慢查询的常见成因</text>
    </svg>
    <figcaption>聚集叶子是整行、非聚集叶子是索引键 + 聚集键；取非键列必须回表</figcaption>
  </figure>
</template>
