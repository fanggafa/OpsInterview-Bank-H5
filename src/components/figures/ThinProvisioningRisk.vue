<script setup>
/**
 * 精简置备省成本，但四个风险与三条配套管理（题 5110）。
 *
 * 核心洞察：存储满了不是「变慢」，是「写不进去」——
 * 这是不可逆的灾难，所以承诺比上限比省下的钱更重要。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 286" role="img" aria-label="精简置备的收益与四个风险：超分配导致池满不可逆、空间只增不减、首次分配性能抖动、快照放大；配套三件事是物理使用率监控、定期 unmap、承诺比上限">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">省的是「现在」的钱，风险是「未来某天」的灾难</text>

      <rect x="6" y="22" width="160" height="44" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">厚置备 Thick</text>
      <text x="14" y="49" font-size="8.5" fill="var(--fig-text)">建 1TB 立即占 1TB</text>
      <text x="14" y="61" font-size="8.5" fill="var(--fig-text)">100 台共需 100TB</text>

      <rect x="174" y="22" width="160" height="44" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="182" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">精简置备 Thin</text>
      <text x="182" y="49" font-size="8.5" fill="var(--fig-text)">写多少才占多少</text>
      <text x="182" y="61" font-size="8.5" fill="var(--fig-node-b)">同样场景只需 20TB</text>

      <text x="6" y="88" font-size="8.5" font-weight="700" fill="#e5484d">四个风险（第一个最致命）</text>

      <rect x="6" y="94" width="328" height="42" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="108" font-size="8.5" font-weight="700" fill="#e5484d">① 超分配：承诺 100TB，池子只有 50TB</text>
      <text x="14" y="120" font-size="8.5" fill="var(--fig-text)">池子写满时所有虚机一起写入失败 —— 不是变慢，是写不进去</text>
      <text x="14" y="131" font-size="8.5" fill="var(--fig-text)">数据库损坏、日志丢失，且不可逆</text>

      <rect x="6" y="142" width="328" height="30" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="156" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 空间只增不减</text>
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">虚机内删 10TB，存储上一点没少 —— 要 TRIM + unmap 才回收</text>

      <rect x="6" y="178" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="192" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 首次分配性能抖动</text>
      <text x="14" y="203" font-size="8.5" fill="var(--fig-text)">新建虚机或首次大量写入时，分配新块比覆盖写慢</text>

      <rect x="6" y="214" width="328" height="30" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="228" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 快照放大</text>
      <text x="14" y="239" font-size="8.5" fill="var(--fig-text)">空间不足时快照合并失败，删不掉 —— 死锁，VMware 常见事故</text>

      <text x="6" y="262" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">必须配套的三件事</text>
      <text x="6" y="278" font-size="8.5" fill="var(--fig-text)">物理使用率监控（70/80/90 三档）+ 定期 unmap + 承诺比上限 2.5:1</text>
    </svg>
    <figcaption>少了「物理使用率监控 / 定期 unmap / 承诺比上限」任何一件，精简置备就从优化变成定时炸弹</figcaption>
  </figure>
</template>
