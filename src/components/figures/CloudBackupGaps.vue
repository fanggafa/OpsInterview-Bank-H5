<script setup>
/**
 * 云自动备份的四个局限与必须自己补的五件事（题 7011）。
 *
 * 核心洞察：「开了备份」和「能恢复」是两件事 ——
 * 没演练过的备份等于没有备份。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 282" role="img" aria-label="云自动备份的四个局限：可能与实例同 AZ、保留期短、只能整实例恢复、无法自证可用；必须自己补跨区域、恢复演练、多时间点、逻辑兜底与超期告警">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">开了备份 ≠ 能恢复：云自动备份只解决了「有备份」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">云自动备份的四个局限</text>

      <rect x="6" y="38" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="54" font-size="7.5" fill="var(--fig-text)">① 备份可能与实例在同一个 AZ —— AZ 故障时一起丢</text>

      <rect x="6" y="66" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="82" font-size="7.5" fill="var(--fig-text)">② 保留期默认 7 天、最长约 35 天，想久留要开归档</text>

      <rect x="6" y="94" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="110" font-size="7.5" fill="var(--fig-text)">③ 只有实例级备份：恢复不了单表，大实例要几小时</text>

      <rect x="6" y="122" width="328" height="24" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="138" font-size="7.5" fill="var(--fig-text)">④ 你无法验证它 —— 厂商说成功，不等于恢复得出来</text>

      <text x="6" y="166" font-size="8.5" font-weight="700" fill="var(--fig-text)">必须自己补的五件事</text>

      <rect x="6" y="172" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="186" font-size="7.5" fill="var(--fig-text)">① 跨区域备份 ② 每季度真恢复演练 ③ 多时间点保留</text>
      <text x="14" y="198" font-size="7.5" fill="var(--fig-text)">④ 逻辑备份兜底单表恢复 ⑤ 备份时间超期就告警</text>
      <text x="14" y="210" font-size="7.5" fill="var(--fig-node-c)">少一件，备份就只是「文件在」，不是「能恢复」</text>

      <text x="6" y="232" font-size="8.5" font-weight="700" fill="var(--fig-text)">3-2-1 原则在云上</text>

      <rect x="6" y="238" width="328" height="42" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="252" font-size="7.5" fill="var(--fig-text)">3 份副本：生产 + 云自动备份 + 逻辑备份</text>
      <text x="14" y="264" font-size="7.5" fill="var(--fig-text)">2 种介质：块存储快照 + 对象存储 dump</text>
      <text x="14" y="276" font-size="7.5" fill="var(--fig-text)">1 份异地，0 错误 —— 靠演练而不是靠厂商承诺</text>
    </svg>
    <figcaption>云备份只给了「有备份」；跨区域、多时间点、逻辑兜底、超期告警、真恢复演练一件都不能少</figcaption>
  </figure>
</template>
