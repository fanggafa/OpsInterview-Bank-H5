<script setup>
/**
 * GitLab Merge Request 的质量门禁（题 5513）。
 *
 * 核心洞察：门禁是「不让问题进入 main」，不是「卡人」——
 * 先立「main 禁止直接 push」，再先松后紧地加 CI、审批、覆盖率与安全扫描。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 308" role="img" aria-label="GitLab MR 质量门禁：先立规矩 main 禁止直接 push 只能走 MR；五个基础门禁是 CI 必须通过、至少一人 Approve、禁止自己 approve、讨论全部解决、源分支不能落后；可选但有用的是新增代码覆盖率与不新增 Critical 的安全扫描；落地三条是先松后紧、要快、要准；最该先加的三条挡住九成低级问题；Push Rules 可禁删 tag、禁 force push、commit 信息正则、禁大文件">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">门禁是「不让问题进入 main」，不是「卡人」</text>

      <rect x="6" y="22" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="39" font-size="8.5" fill="var(--fig-text)">先立规矩：main 禁止直接 push、禁止 force push —— 只能通过 MR 合入</text>

      <text x="6" y="66" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">五个基础门禁</text>
      <rect x="6" y="72" width="328" height="74" rx="4" fill="var(--fig-node-a)" opacity=".08" />
      <text x="14" y="86" font-size="8.5" fill="var(--fig-text)">① CI 必须通过：Pipelines must succeed</text>
      <text x="14" y="99" font-size="8.5" fill="var(--fig-text)">② 至少 1 人 Approve（代码 review）</text>
      <text x="14" y="112" font-size="8.5" fill="var(--fig-text)">③ 禁止自己 approve（单人仓库除外）</text>
      <text x="14" y="125" font-size="8.5" fill="var(--fig-text)">④ 所有讨论已解决：All discussions resolved</text>
      <text x="14" y="138" font-size="8.5" fill="var(--fig-text)">⑤ 源分支不能落后：要求 rebase，防止合并后冲突</text>

      <text x="6" y="164" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">可选但有用：覆盖率 + 安全扫描</text>
      <rect x="6" y="170" width="328" height="42" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="184" font-size="8.5" fill="var(--fig-text)">覆盖率：卡「新增代码覆盖率」，不卡总覆盖率（老代码包袱不拦新提交）</text>
      <text x="14" y="196" font-size="8.5" fill="var(--fig-text)">安全扫描：SAST + Secret Detection，卡「不新增 Critical」——零漏洞不可达</text>

      <text x="6" y="232" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">落地三条 + 最该先加的三条</text>
      <rect x="6" y="238" width="328" height="48" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="251" font-size="8.5" fill="var(--fig-text)">先松后紧（一次别加太多）· 要快（CI >10 分钟会被跳过）· 要准（误报多会麻木）</text>
      <text x="14" y="263" font-size="8.5" fill="var(--fig-text)">先加这三条挡住 90%：main 禁止直推 + CI 必须通过 + 至少 1 人 Approve</text>

      <text x="6" y="298" font-size="8.5" fill="var(--fig-muted)">Push Rules（Premium）：禁删 tag · 禁 force push · commit 信息正则 · 禁大文件</text>
    </svg>
    <figcaption>main 只接受通过验证的合并：先卡禁止直推 + CI 通过 + 至少 1 人 Approve，再逐步加覆盖率与安全扫描</figcaption>
  </figure>
</template>
