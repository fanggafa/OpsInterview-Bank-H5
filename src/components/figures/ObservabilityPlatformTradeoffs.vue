<script setup>
/**
 * 统一可观测性平台的四对矛盾（题 14028）。
 *
 * 核心洞察：统一平台不是「把所有团队的工具收走」，而是要在四对矛盾中找平衡。
 * 每对矛盾都有「偏一边会怎样」的具体后果 —— 把后果画出来，比讲原则有用。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 348"
      role="img"
      aria-label="统一平台的四对矛盾：统一vs灵活、完整vs成本、自助vs管控、通用vs深度；每对给出偏一侧的后果与平衡做法"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">四对矛盾，每对都能说出「偏一边会怎样」</text>

      <!-- 矛盾 1 -->
      <rect x="6" y="20" width="328" height="66" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <rect x="6" y="20" width="328" height="66" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="13" y="35" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 统一 vs 灵活</text>
      <text x="13" y="49" font-size="7" fill="var(--fig-text)">偏统一：所有团队用同一套看板 → 业务团队说「看不到我关心的」→ 私下自建</text>
      <text x="13" y="61" font-size="7" fill="var(--fig-text)">偏灵活：每个团队都能自定义 → 无法横向对比 → 平台方跟不上维护</text>
      <text x="13" y="76" font-size="7" font-weight="700" fill="var(--fig-node-a)">平衡：标准模板 + 有限自定义（如只允许改面板布局，不允许改指标定义）</text>

      <!-- 矛盾 2 -->
      <rect x="6" y="92" width="328" height="66" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <rect x="6" y="92" width="328" height="66" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="13" y="107" font-size="8" font-weight="700" fill="var(--fig-node-b)">② 完整 vs 成本</text>
      <text x="13" y="121" font-size="7" fill="var(--fig-text)">偏完整：什么都采、保留 90 天 → 成本失控 → 被迫大砍一刀</text>
      <text x="13" y="133" font-size="7" fill="var(--fig-text)">偏成本：采样过狠、保留太短 → 真出故障时数据不够用</text>
      <text x="13" y="148" font-size="7" font-weight="700" fill="var(--fig-node-b)">平衡：分级保留（热 7 天全量 / 温 30 天降采样）+ 尾部采样保错误</text>

      <!-- 矛盾 3 -->
      <rect x="6" y="164" width="328" height="66" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="6" y="164" width="328" height="66" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="13" y="179" font-size="8" font-weight="700" fill="var(--fig-node-c)">③ 自助 vs 管控</text>
      <text x="13" y="193" font-size="7" fill="var(--fig-text)">偏自助：开发随便加标签 → 高基数爆炸 → 整个平台变慢</text>
      <text x="13" y="205" font-size="7" fill="var(--fig-text)">偏管控：每个仪表盘都要审批 → 平台团队成瓶颈 → 开发绕开</text>
      <text x="13" y="220" font-size="7" font-weight="700" fill="var(--fig-node-c)">平衡：自助建看板 + 采集侧强制约束（标签白名单、基数上限告警）</text>

      <!-- 矛盾 4 -->
      <rect x="6" y="236" width="328" height="66" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <rect x="6" y="236" width="328" height="66" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="13" y="251" font-size="8" font-weight="700" fill="var(--fig-node-a)">④ 通用 vs 深度</text>
      <text x="13" y="265" font-size="7" fill="var(--fig-text)">偏通用：一套视图覆盖所有业务 → 谁都觉得「不够用」</text>
      <text x="13" y="277" font-size="7" fill="var(--fig-text)">偏深度：为每个业务定制 → 平台方疲于应付 → 通用能力不演进</text>
      <text x="13" y="292" font-size="7" font-weight="700" fill="var(--fig-node-a)">平衡：平台提供「积木」（通用指标 + 标准仪表盘），业务自己组装</text>

      <!-- 底线 -->
      <rect x="6" y="310" width="328" height="34" rx="4" fill="#e5484d" opacity=".09" />
      <text x="13" y="325" font-size="7.5" font-weight="700" fill="#e5484d">最重要的前提：先解决「平台团队 vs 业务团队」的归属问题</text>
      <text x="13" y="338" font-size="7" fill="var(--fig-text)">没有明确分工时，任何技术方案都会在实践中变形</text>
    </svg>
    <figcaption>
      统一平台的难点不在技术选型，而在「统一到什么程度」的持续权衡。<br />
      四对矛盾的共同解法：平台提供标准化的「积木」，把组装权交给业务团队。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
