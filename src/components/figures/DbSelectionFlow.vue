<script setup>
/**
 * 数据库选型的六步决策流程（题 17046）。
 *
 * 核心洞察：顺序是「先定数据模型，再定一致性，然后规模与访问模式，
 * 最后才是产品对比」—— 顺序错了会得出错误结论。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 306" role="img" aria-label="数据库选型六步：数据模型、一致性要求、规模与增长、访问模式、非功能约束、小规模验证；顺序反了会得出错误结论">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先定模型，再定一致性，最后才是产品对比</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">六步，顺序不能换</text>

      <rect x="6" y="38" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 数据模型是什么</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">强关系→关系型｜文档→文档库｜宽表→列存｜向量→向量库</text>

      <rect x="6" y="78" width="328" height="34" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="92" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">② 一致性要求有多强</text>
      <text x="14" y="104" font-size="8.5" fill="var(--fig-text)">必须强一致→关系型+事务；可最终一致→缓存/异步</text>

      <rect x="6" y="118" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="132" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">③ 规模与增长预期</text>
      <text x="14" y="144" font-size="8.5" fill="var(--fig-text)">千万以下单机就够，别提前分库分表；要问三年后多少</text>

      <rect x="6" y="158" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="172" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">④ 访问模式</text>
      <text x="14" y="184" font-size="8.5" fill="var(--fig-text)">主键点查→KV｜多条件筛选→关系型+索引｜批量聚合→列存</text>

      <rect x="6" y="198" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">⑤ 非功能约束</text>
      <text x="14" y="224" font-size="8.5" fill="var(--fig-text)">运维能力、生态、托管、成本、迁移成本、招人难易</text>

      <rect x="6" y="238" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="252" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">⑥ 小规模验证</text>
      <text x="14" y="264" font-size="8.5" fill="var(--fig-text)">造真实分布的数据 + 跑真实查询，榜单与你几乎无关</text>

      <rect x="6" y="280" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="294" font-size="8.5" fill="#e5484d">「团队不会运维」是否决项，不是加分项</text>
    </svg>
    <figcaption>先模型、再一致性、后规模与访问模式，最后才比产品；跳步会得出错误结论</figcaption>
  </figure>
</template>
