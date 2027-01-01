<script setup>
/**
 * 数据库技术栈收敛的三个真实收益（题 17054，多选题解析）。
 *
 * 核心洞察：收益都在「复杂度与一致性」上，不在性能 ——
 * 收敛是用「一点性能或功能」换「大量复杂度」的交易。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="技术栈收敛三个收益：运维统一、知识聚焦、减少同步链路；D 说的性能提升逻辑上不成立，收敛实为用一点性能换大量复杂度">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">收益都在复杂度与一致性上，不在性能上</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">三个真实收益</text>

      <rect x="6" y="38" width="328" height="40" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">A 运维统一</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-text)">备份、监控、告警、权限、升级流程、文档，每种库各一套</text>
      <text x="14" y="75" font-size="7.5" fill="var(--fig-node-a)">从 5 种收到 2 种，以上全部减半</text>

      <rect x="6" y="84" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="98" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">B 知识聚焦</text>
      <text x="14" y="112" font-size="7.5" fill="var(--fig-text)">「会一点」和「能扛生产事故」差距巨大，深度只能靠长期积累</text>

      <rect x="6" y="124" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="138" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">C 减少同步（最实质）</text>
      <text x="14" y="150" font-size="7.5" fill="var(--fig-text)">MySQL→ES 延迟、双写失败、数仓中断，每条链路都是不一致源</text>
      <text x="14" y="161" font-size="7.5" fill="var(--fig-node-c)">收敛后这些链路直接消失，事故面大幅缩小</text>

      <text x="6" y="186" font-size="8.5" font-weight="700" fill="#e5484d">D 为什么错</text>
      <rect x="6" y="192" width="328" height="34" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="206" font-size="7.5" fill="var(--fig-text)">「承担更多负载」不会提升性能，只会增加压力</text>
      <text x="14" y="218" font-size="7.5" fill="#e5484d">收敛的真实代价是「性能或功能可能下降，但可接受」</text>

      <text x="6" y="246" font-size="8.5" font-weight="700" fill="var(--fig-text)">正确的收敛姿势</text>
      <text x="6" y="262" font-size="7.5" fill="var(--fig-text)">新业务用收敛后的栈，存量系统到期淘汰 —— 别为了统一做大迁移</text>
      <text x="6" y="272" font-size="7.5" fill="var(--fig-muted)">每次想引入新库，先问「现有库能不能做」</text>
    </svg>
    <figcaption>收益是运维减半、知识聚焦、同步链路消失；代价是性能或功能略降，不是免费提升</figcaption>
  </figure>
</template>
