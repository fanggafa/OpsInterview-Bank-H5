<script setup>
/**
 * 数据归档的执行流程与四个坑（题 17060）。
 *
 * 核心洞察：归档不是「删数据」而是「搬家」——
 * 只要业务还能查到，归档就是纯收益；一旦查不到，就变成事故。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 314" role="img" aria-label="数据归档六步：定边界、建目标表、分批搬、校验、分批删、建查询入口；四个坑是大批量删除、删了业务还在查、外键断裂、统计失效">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">归档不是删数据，是搬家 —— 业务查得到才算成功</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">六步，搬与删必须分开</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">① 定边界与目标存储：时间最可靠，状态要防回退</text>

      <rect x="6" y="62" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="76" font-size="7.5" fill="var(--fig-text)">② 建归档目标表，结构一致或按需裁剪</text>

      <rect x="6" y="86" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="100" font-size="7.5" fill="var(--fig-text)">③ 分批搬迁：按主键范围推进，每次几千到几万行</text>

      <rect x="6" y="110" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="124" font-size="7.5" fill="var(--fig-text)">④ 校验：比对数量与内容，中间隔一道确认</text>

      <rect x="6" y="134" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="148" font-size="7.5" fill="var(--fig-text)">⑤ 分批删除源表，按主键而不是范围全删</text>

      <rect x="6" y="158" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="172" font-size="7.5" fill="var(--fig-text)">⑥ 建归档数据的查询入口，否则等于丢失</text>

      <text x="6" y="198" font-size="8.5" font-weight="700" fill="#e5484d">四个最容易踩的坑</text>

      <rect x="6" y="204" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="219" font-size="7.5" fill="var(--fig-text)">坑一：一条 DELETE 几千万行 —— 锁表、undo 爆、主从延迟</text>

      <rect x="6" y="230" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="245" font-size="7.5" fill="var(--fig-text)">坑二：删了但业务还在查 —— 运营、对账、客诉全部报错</text>

      <rect x="6" y="256" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="271" font-size="7.5" fill="var(--fig-text)">坑三：外键与关联表断裂，要按业务聚合整体搬</text>

      <rect x="6" y="282" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="297" font-size="7.5" fill="var(--fig-text)">坑四：统计只查主库会少算，要改为主库 + 归档库汇总</text>
    </svg>
    <figcaption>搬与删之间必须有校验；边搬边删一旦搬错就是永久丢数据</figcaption>
  </figure>
</template>
