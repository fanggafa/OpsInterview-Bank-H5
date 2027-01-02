<script setup>
/**
 * 向量数据库选型的五层框架（题 17030）。
 *
 * 核心洞察：第一问不是「哪个性能好」，而是「我能不能不加这个组件」——
 * 引入新组件的真实成本在运维与一致性，不在软件本身。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="向量库选型五层：能不能不加、规模与性能、过滤能力、运维与生态、功能细节；性能榜单意义有限，只能用真实数据压测">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">第一问不是「哪个性能好」，而是「能不能不加」</text>

      <rect x="6" y="20" width="328" height="44" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="34" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 能不能不加（先看这条）</text>
      <text x="14" y="46" font-size="8.5" fill="var(--fig-text)">已有 PG → pgvector；已有 ES → dense_vector；离线实验 → FAISS</text>
      <text x="14" y="58" font-size="8.5" fill="var(--fig-node-a)">新组件的成本在运维与一致性，不在软件本身</text>

      <rect x="6" y="70" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="84" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 规模与性能</text>
      <text x="14" y="97" font-size="8.5" fill="var(--fig-text)">千万以下 pgvector 够用｜千万到亿上专用库｜亿级要量化压缩</text>

      <rect x="6" y="110" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="124" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 过滤能力（最容易被低估）</text>
      <text x="14" y="137" font-size="8.5" fill="var(--fig-text)">先向量召回再过滤是错的：筛掉九成，TopK 就剩不下几条</text>

      <rect x="6" y="150" width="328" height="34" rx="5" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="164" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 运维与生态</text>
      <text x="14" y="177" font-size="8.5" fill="var(--fig-text)">Milvus 最强但依赖最重｜Qdrant 较轻｜pgvector 几乎零新增运维</text>

      <rect x="6" y="190" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="204" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">⑤ 功能细节</text>
      <text x="14" y="217" font-size="8.5" fill="var(--fig-text)">稀疏向量、多字段、元数据更新、增量删除是否支持</text>

      <text x="6" y="244" font-size="8.5" font-weight="700" fill="#e5484d">性能榜单的意义有限</text>
      <text x="6" y="260" font-size="8.5" fill="var(--fig-text)">它极度依赖维度、数据分布、过滤条件与召回率要求</text>
      <text x="6" y="276" font-size="8.5" fill="var(--fig-text)">用自己的真实数据压测，比看任何排名都准</text>
      <text x="6" y="290" font-size="8.5" fill="var(--fig-muted)">多数业务的答案是「先复用现在的库」，而不是新增一套服务</text>
    </svg>
    <figcaption>先问能不能不加；规模、过滤、运维三者平衡，性能榜单几乎不反映你的真实负载</figcaption>
  </figure>
</template>
