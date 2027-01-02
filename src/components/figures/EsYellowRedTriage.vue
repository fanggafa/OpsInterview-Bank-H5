<script setup>
/**
 * ES 集群状态为什么 yellow、red 又意味着什么（题 6004）。
 *
 * 核心洞察：yellow 多半是副本放不下（主分片全在，数据不丢但无冗余），
 * red 是主分片丢了（部分数据不可用）—— 先查清哪个索引哪个分片，别急着重启。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 324" role="img" aria-label="ES 集群三色状态：green 主分片和副本都正常，yellow 主分片全部已分配但有副本未分配，red 有主分片未分配部分数据不可用。yellow 四个常见原因：单节点集群副本无处放、节点数少于副本数、磁盘水位 low 85% high 90% flood 95%、分配规则 include exclude 感知属性限制。排查三条命令：cluster health、cat shards、cluster allocation explain 直接列出候选节点与拒绝理由。red 处置顺序：先确认节点挂了还是数据损坏，节点能恢复就等回来，永久丢失可用 allocate empty primary 接受丢数据或用 snapshot 恢复，数据损坏用 snapshot restore。red 时不要急着重启集群">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三色状态直接反映分片分配：green 全好 · yellow 缺副本 · red 缺主分片</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">yellow 的四个常见原因（生产上头号原因是磁盘水位）</text>
      <rect x="6" y="38" width="328" height="72" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">① 单节点集群：replicas=1 但只有 1 个节点，副本无处放（开发环境设 0 变绿）</text>
      <text x="14" y="65" font-size="8.5" fill="var(--fig-text)">② 节点数少于副本数：3 分片 × 2 副本需要至少 3 个数据节点</text>
      <text x="14" y="78" font-size="8.5" fill="var(--fig-text)">③ 磁盘水位：low 85% 不再分配 · high 90% 开始迁走 · flood 95% 索引只读</text>
      <text x="14" y="91" font-size="8.5" fill="var(--fig-text)">④ 分配规则：include / exclude 与感知属性 → 没有满足条件的节点</text>
      <text x="14" y="104" font-size="8.5" fill="var(--fig-node-a)">yellow = 数据不丢但无冗余；red = 有主分片未分配，部分数据不可用</text>

      <text x="6" y="134" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">排查三条命令：allocation/explain 最有用</text>
      <rect x="6" y="140" width="328" height="46" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="154" font-size="8.5" fill="var(--fig-text)">GET _cluster/health　看状态与 unassigned_shards</text>
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">GET _cat/shards?v&amp;h=index,shard,prirep,state,node,unassigned.reason</text>
      <text x="14" y="180" font-size="8.5" fill="var(--fig-text)">GET _cluster/allocation/explain　直接列出候选节点与每个拒绝理由</text>

      <text x="6" y="210" font-size="8.5" font-weight="700" fill="#e5484d">red 的处置顺序：先查清哪个索引的哪个主分片丢了</text>
      <rect x="6" y="216" width="328" height="68" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="230" font-size="8.5" fill="var(--fig-text)">1. 先确认是节点挂了还是数据损坏</text>
      <text x="14" y="243" font-size="8.5" fill="var(--fig-text)">2. 节点能恢复 → 等它回来（分片会自动重新分配）</text>
      <text x="14" y="256" font-size="8.5" fill="var(--fig-text)">3. 节点永久丢失 → allocate_empty_primary 或 snapshot 恢复</text>
      <text x="14" y="269" font-size="8.5" fill="var(--fig-text)">4. 数据损坏 → 用 snapshot restore；接受丢数据才走空主分片</text>

      <text x="6" y="304" font-size="8.5" fill="var(--fig-muted)">red 时不要急着重启集群 —— 先确认丢的是哪个索引的哪个主分片</text>
      <text x="6" y="317" font-size="8.5" fill="var(--fig-muted)">一句话：yellow 是副本放不下，red 是主分片丢了要靠快照恢复</text>
    </svg>
    <figcaption>yellow 是副本放不下（单节点或磁盘水位），通常读写不受影响；red 是主分片丢了要靠快照恢复</figcaption>
  </figure>
</template>
