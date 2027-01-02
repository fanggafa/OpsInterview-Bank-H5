<script setup>
/**
 * 向量索引为什么必须「近似」以及主流 ANN 的取舍（题 17026）。
 *
 * 核心洞察：B+ 树要求可全序比较，回答不了「哪个最相似」；
 * 精确 KNN 是 O(n)，所以用 ANN 换速度，代价体现为召回率。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 234" role="img" aria-label="B+ 树只能回答等于与区间，向量检索要算相似度；精确 KNN 是线性扫描，因此用 HNSW、IVF、PQ 等近似索引换速度，代价是召回率">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">传统索引回答「等于 / 区间」，向量检索回答「最像的 K 个」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">B+ 树：要求可全序比较</text>
      <rect x="6" y="38" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="57" font-size="8.5" fill="var(--fig-text)">能答 1 &lt; 2 &lt; 3、'a' &lt; 'b' → 等于 / 大于 / 区间都能走索引</text>

      <text x="6" y="88" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">向量索引：高维距离，无全序</text>
      <rect x="6" y="94" width="328" height="44" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="108" font-size="8.5" fill="var(--fig-text)">768 维向量只能算余弦相似度或欧氏距离</text>
      <text x="14" y="120" font-size="8.5" fill="var(--fig-text)">精确 KNN 要遍历全部向量（O(n)），数据一大就不可用</text>
      <text x="14" y="132" font-size="8.5" fill="var(--fig-node-b)">→ 用 ANN（近似最近邻）换速度，代价是少算一点准确率</text>

      <text x="6" y="158" font-size="8.5" font-weight="700" fill="var(--fig-text)">主流 ANN 索引怎么选</text>

      <rect x="6" y="164" width="328" height="16" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="175" font-size="8.5" fill="var(--fig-text)">HNSW：多层图，查询最快召回高，内存占用大（主流首选）</text>

      <rect x="6" y="184" width="328" height="16" rx="3" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">IVF：聚类分桶只搜近桶，省内存，需训练，召回看 nprobe</text>

      <text x="6" y="214" font-size="8.5" fill="var(--fig-text)">PQ：向量压缩编码，大幅省内存但有精度损失</text>

      <text x="6" y="230" font-size="8.5" fill="#e5484d">召回率 = ANN 结果 ∩ 真实 TopK / K —— 这是向量库特有的调优维度</text>
    </svg>
    <figcaption>B+ 树答不了「最相似」；ANN 用召回率换速度，HNSW 最快但吃内存</figcaption>
  </figure>
</template>
