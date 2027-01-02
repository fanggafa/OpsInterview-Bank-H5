<script setup>
/**
 * 一套发布流程与 CI/CD 实现思路（题 10149）。
 *
 * 核心洞察：自动化发布的价值不在「点了就发」，而在每个卡点都可验证、可回滚 ——
 * CI 产出不可变镜像，CD 用灰度与观测指标判断继续还是撤回。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 336" role="img" aria-label="CI/CD 发布链路：CI 提交后 lint、单测、多阶段构建、漏洞扫描并推送 Harbor，禁止 latest 上生产；CD 更新部署清单后灰度验证逐步放量；推送式由 CI 持凭据 kubectl apply，拉取式由 Argo CD 或 Flux 在集群内拉 Git 并持续调和；必须有可回滚与可观测">
      <defs>
        <marker id="arr-10149" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">自动化发布 ≠ 自动出事故：链路、卡点、回滚都要说清</text>

      <text x="6" y="32" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① CI：提交即验证，PR 阶段几分钟内出反馈</text>
      <rect x="6" y="38" width="328" height="40" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">提交代码 → lint + 单测 → 多阶段构建镜像（不可变 tag = git sha）</text>
      <text x="14" y="66" font-size="8.5" fill="var(--fig-text)">漏洞 / 依赖扫描 → 推 Harbor；禁止 latest 上生产</text>

      <path d="M170 78 L170 88" stroke="var(--fig-muted)" stroke-width="1.4" fill="none" marker-end="url(#arr-10149)" />

      <text x="6" y="104" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② CD：更新部署清单 → 灰度 → 验证 → 全量</text>
      <rect x="6" y="110" width="328" height="52" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="124" font-size="8.5" fill="var(--fig-text)">改镜像 tag / 向 GitOps 仓库提交 → 更新部署清单</text>
      <text x="14" y="137" font-size="8.5" fill="var(--fig-text)">先 1 个副本 / 小流量 → 看错误率与延迟 → 50% → 100%</text>
      <text x="14" y="150" font-size="8.5" fill="var(--fig-node-b)">每步都设自动回滚条件：错误率超阈值就撤</text>

      <text x="6" y="184" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">③ 两种 CD 形态：谁持有集群凭据</text>
      <rect x="6" y="190" width="160" height="76" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="205" font-size="9" font-weight="700" fill="var(--fig-node-c)">推送式（传统）</text>
      <text x="14" y="219" font-size="8.5" fill="var(--fig-text)">CI 持 kubeconfig</text>
      <text x="14" y="232" font-size="8.5" fill="var(--fig-text)">直接 kubectl apply</text>
      <text x="14" y="247" font-size="8.5" fill="#e5484d">凭据在 CI；漂移不纠</text>

      <rect x="174" y="190" width="160" height="76" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="182" y="205" font-size="9" font-weight="700" fill="var(--fig-node-a)">拉取式（GitOps）</text>
      <text x="182" y="219" font-size="8.5" fill="var(--fig-text)">Argo CD / Flux 在集群内</text>
      <text x="182" y="232" font-size="8.5" fill="var(--fig-text)">拉 Git 并持续调和</text>
      <text x="182" y="247" font-size="8.5" fill="var(--fig-node-a)">凭据不进 CI；回滚=回退 commit</text>

      <rect x="6" y="274" width="328" height="42" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="287" font-size="9" font-weight="700" fill="#e5484d">必须有的两样东西</text>
      <text x="14" y="299" font-size="8.5" fill="var(--fig-text)">可回滚：镜像 tag 可追溯 + 一条命令能撤回上一版</text>
      <text x="14" y="311" font-size="8.5" fill="var(--fig-text)">可观测：发布期间错误率、延迟当场可见 → 才配谈自动回滚</text>

      <text x="6" y="328" font-size="8.5" fill="var(--fig-muted)">加分点：说清发布失败的判定标准，以及谁来决定回滚</text>
    </svg>
    <figcaption>自动化发布不是自动出事故：不可变镜像 + 灰度验证 + 可回滚 + 可观测，缺一不可</figcaption>
  </figure>
</template>
