<script setup>
/**
 * Terraform 的 state 为什么必须「远程存储 + 加锁」（题 6508）。
 *
 * 核心洞察：state 是 Terraform 的「记忆」——记录它管着哪些真实资源。
 * 放本地有四个致命问题（协作、丢失、并发覆盖、敏感信息），
 * 正确做法是远程后端 + 分布式锁，坏了再用备份与 rm/import 救。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 348" role="img" aria-label="Terraform state 的作用与治理：state 记录配置里的资源对应的真实资源 ID，没有 state 就会重复创建；本地 state 四个致命问题：无法协作、容易丢失、无锁并发覆盖、含敏感信息；正确做法是远程后端加分布式锁，如 S3 加 DynamoDB 锁表，配合加密、分环境 key、versioning 与备份；坏了用 state list、state pull 备份、state rm 加 import 修复">
      <defs>
        <marker id="arr-6508" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">state 是 Terraform 的「记忆」：记录它管着哪些真实资源</text>

      <rect x="6" y="24" width="154" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="83" y="39" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-a)">配置 .tf：要一台 aws_instance</text>
      <text x="83" y="51" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">名字：web</text>
      <path d="M160 41 H180" stroke="var(--fig-muted)" stroke-width="1.4" fill="none" marker-end="url(#arr-6508)" />
      <rect x="180" y="24" width="154" height="34" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="257" y="39" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-b)">state：我管着 i-0abc123</text>
      <text x="257" y="51" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">真实资源 ID + 全部属性</text>

      <text x="6" y="72" font-size="8.5" fill="var(--fig-text)">没有 state → 不知道哪些资源归自己管 → plan 每次都想重新创建</text>

      <text x="6" y="94" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">本地 state 的四个致命问题</text>
      <rect x="6" y="100" width="160" height="42" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="113" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 无法协作</text>
      <text x="14" y="126" font-size="8.5" fill="var(--fig-text)">B 没 state → 以为全要新建</text>
      <text x="14" y="138" font-size="8.5" fill="var(--fig-text)">重复创建 → 冲突</text>

      <rect x="174" y="100" width="160" height="42" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="182" y="113" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 容易丢失（最惨）</text>
      <text x="182" y="126" font-size="8.5" fill="var(--fig-text)">笔记本坏 / 误删 state 文件</text>
      <text x="182" y="138" font-size="8.5" fill="var(--fig-text)">以为没建过 → 重建、泄漏双份</text>

      <rect x="6" y="148" width="160" height="42" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="161" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 无锁 → 并发破坏</text>
      <text x="14" y="174" font-size="8.5" fill="var(--fig-text)">两个 CI 同时 apply，基于旧 state</text>
      <text x="14" y="186" font-size="8.5" fill="var(--fig-text)">后写覆盖先写 → 资源状态错乱</text>

      <rect x="174" y="148" width="160" height="42" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="182" y="161" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 含敏感信息</text>
      <text x="182" y="174" font-size="8.5" fill="var(--fig-text)">state 含密码、私钥等明文</text>
      <text x="182" y="186" font-size="8.5" fill="var(--fig-text)">容易被误提交进 Git</text>

      <text x="6" y="212" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">正确做法：远程后端 + 分布式锁</text>
      <rect x="6" y="218" width="328" height="54" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="232" font-size="8.5" fill="var(--fig-text)">远程后端：S3 / GCS / Azure Blob / Terraform Cloud / PostgreSQL</text>
      <text x="14" y="244" font-size="8.5" fill="var(--fig-text)">加锁：S3 + DynamoDB 锁表；第二个人 apply 会报 state locked</text>
      <text x="14" y="256" font-size="8.5" fill="var(--fig-text)">四要点：encrypt=true · 按环境分 key · 开 versioning · 定期备份</text>

      <text x="6" y="290" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">state 坏了怎么救</text>
      <rect x="6" y="296" width="328" height="44" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="310" font-size="8.5" fill="var(--fig-text)">terraform state list / state pull &gt; backup.json（先备份当前 state）</text>
      <text x="14" y="322" font-size="8.5" fill="var(--fig-text)">state rm &lt;addr&gt; + import &lt;addr&gt; &lt;id&gt;：移出/导入，不删真实资源</text>
    </svg>
    <figcaption>state 是资源的映射：远程存储防丢防泄密，加锁防并发写坏；先备份再用 state rm / import</figcaption>
  </figure>
</template>
