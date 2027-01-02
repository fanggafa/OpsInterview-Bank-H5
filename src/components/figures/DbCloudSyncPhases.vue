<script setup>
/**
 * 机房数据库在线同步到云 RDS 的三阶段与切换顺序（题 7137）。
 *
 * 核心洞察：切换步骤里「等增量延迟归零」不能省 ——
 * 只剩几十毫秒延迟就切，就会丢数据。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 284" role="img" aria-label="机房库同步到云 RDS 三阶段：全量初始化、增量追平、切换；切换七步顺序中必须等延迟归零并做三层校验，双向同步要防循环复制">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">全量 + 增量追平，切换期做双向才有后路</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个阶段</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">① 全量初始化：用一致性快照，别用 lock-all-tables</text>

      <rect x="6" y="66" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="81" font-size="8.5" fill="var(--fig-text)">② 增量同步：从全量开始时的位点 / GTID 接着追</text>

      <rect x="6" y="94" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="109" font-size="8.5" fill="var(--fig-text)">③ 切换：停写 → 追平 → 校验 → 切读 → 观察 → 回滚窗</text>

      <text x="6" y="136" font-size="8.5" font-weight="700" fill="#e5484d">切换七步，第 ②③ 步不能省</text>

      <rect x="6" y="142" width="328" height="54" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="155" font-size="8.5" fill="var(--fig-text)">① 停写或置只读　② 等延迟归零（Seconds_Behind_Master = 0）</text>
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">③ 三层校验：行数 → 抽样逐字段 → CHECKSUM 校验和</text>
      <text x="14" y="179" font-size="8.5" fill="var(--fig-text)">④ 切连接串　⑤ 观察 30 分钟　⑥ 留反向同步　⑦ 稳定后下线</text>
      <text x="14" y="191" font-size="8.5" fill="#e5484d">只剩几十毫秒延迟就切，就会丢数据</text>

      <text x="6" y="218" font-size="8.5" font-weight="700" fill="var(--fig-text)">双向同步必须防的两件事</text>

      <rect x="6" y="224" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="240" font-size="8.5" fill="var(--fig-text)">循环复制：A → B 又同步回 A，无限往复；靠来源标记或工具内建防循环</text>

      <rect x="6" y="252" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="268" font-size="8.5" fill="var(--fig-text)">写冲突：两边同时改同一行；切换期改回单向，切完即停反向</text>
    </svg>
    <figcaption>三阶段加七步切换；等延迟归零与三层校验不能省，双向同步必须防循环</figcaption>
  </figure>
</template>
