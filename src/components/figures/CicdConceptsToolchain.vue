<script setup>
/**
 * 什么是 CI/CD 以及常用工具链（题 10611）。
 *
 * 核心洞察：CI 管「改动是否可靠」，CD 管「交付到哪一步停」；
 * 持续交付与持续部署只差最后一跳是否人工审批。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 312" role="img" aria-label="CI 是每次提交自动构建加测试并快速反馈；CD 持续交付自动产出可部署制品并部署到预发，人工点发布；CD 持续部署通过验证后自动上生产无需人工；典型流水线：lint、单测、构建镜像、镜像扫描、推制品库、部署预发、集成 E2E、审批、生产灰度；工具链按环节列出；关键设计是快速反馈、可追溯、可回滚、质量门禁">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">CI 管「改动是否可靠」，CD 管「交付到哪一步停」</text>

      <rect x="6" y="22" width="104" height="78" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">CI 持续集成</text>
      <text x="14" y="50" font-size="8.5" fill="var(--fig-text)">每次提交自动</text>
      <text x="14" y="62" font-size="8.5" fill="var(--fig-text)">构建 + 测试</text>
      <text x="14" y="74" font-size="8.5" fill="var(--fig-text)">→ 快速反馈</text>

      <rect x="118" y="22" width="104" height="78" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="126" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">CD 持续交付</text>
      <text x="126" y="50" font-size="8.5" fill="var(--fig-text)">自动产出制品</text>
      <text x="126" y="62" font-size="8.5" fill="var(--fig-text)">并部署到预发</text>
      <text x="126" y="74" font-size="8.5" fill="var(--fig-text)">人工点发布</text>

      <rect x="230" y="22" width="104" height="78" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="238" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">CD 持续部署</text>
      <text x="238" y="50" font-size="8.5" fill="var(--fig-text)">验证通过后</text>
      <text x="238" y="62" font-size="8.5" fill="var(--fig-text)">自动上生产</text>
      <text x="238" y="74" font-size="8.5" fill="var(--fig-text)">无需人工（要求高）</text>

      <text x="6" y="120" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">典型流水线阶段：从代码到生产</text>
      <text x="6" y="136" font-size="8.5" fill="var(--fig-text)">lint → 单测 → 构建镜像 → 镜像扫描 → 推制品库</text>
      <text x="6" y="148" font-size="8.5" fill="var(--fig-text)">→ 部署预发 → 集成/E2E → 审批 → 生产（灰度）</text>

      <text x="6" y="170" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">工具链：每个环节都有成熟工具</text>
      <rect x="6" y="176" width="328" height="58" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="190" font-size="8.5" fill="var(--fig-text)">代码托管：GitLab / GitHub / Gitea</text>
      <text x="14" y="202" font-size="8.5" fill="var(--fig-text)">流水线：GitLab CI / Jenkins / GitHub Actions / Argo Workflows</text>
      <text x="14" y="214" font-size="8.5" fill="var(--fig-text)">制品库：Harbor / Nexus / Artifactory　编排：Docker / Kubernetes</text>
      <text x="14" y="226" font-size="8.5" fill="var(--fig-text)">部署：Argo CD / Flux / Helm / Ansible　质量门禁：SonarQube / Trivy</text>

      <rect x="6" y="240" width="328" height="46" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="253" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">四条关键设计</text>
      <text x="14" y="266" font-size="8.5" fill="var(--fig-text)">快速反馈 5~10 分钟 · 可追溯（digest + commit SHA）· 可回滚=换 tag 不重建</text>
      <text x="14" y="278" font-size="8.5" fill="var(--fig-text)">质量门禁：测试失败、漏洞超阈值、镜像未签名 → 一律阻断</text>

      <text x="6" y="300" font-size="8.5" fill="var(--fig-muted)">案例：每周手工发版 → GitLab CI + Argo CD：发版 2h→15min，回滚 30min→1min</text>
    </svg>
    <figcaption>CI 每次提交自动构建测试；持续交付停人工审批，持续部署自动上生产；制品必须可追溯可回滚</figcaption>
  </figure>
</template>
