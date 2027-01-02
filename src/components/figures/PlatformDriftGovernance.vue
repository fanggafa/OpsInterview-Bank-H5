<script setup>
/**
 * 平台配置漂移治理：GitOps、准入控制与紧急变更通道（题 16538）。
 *
 * 核心洞察：防漂移不是目的，让「期望状态」始终唯一且可追溯才是 ——
 * 紧急变更也必须留痕，事后把仓库重新变成唯一事实来源。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="平台配置漂移治理：三种漂移来源是手工 kubectl edit、绕过 CI 的本地 apply、Operator 或 HPA 改写字段。治理三层：Git 单一事实源加 Argo CD auto-sync 与 selfHeal 每三分钟比对回写；准入控制 Kyverno 或 Gatekeeper 在 apiserver 校验；紧急变更走 hotfix 分支或临时 ignoreDifferences 事后必须补回 Git。坑：关掉 selfHeal 会让 OutOfSync 永久挂着；调长周期只是推迟覆盖；prune 会删掉手工塞进同一 Application 的资源。监控 OutOfSync 时长、紧急通道次数与漂移原因 Top3">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">防漂移不是目的：让「期望状态」始终唯一且可追溯</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 漂移从哪来：三条路径都会让 live 状态偏离 Git</text>
      <rect x="6" y="40" width="328" height="48" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="54" font-size="8.5" fill="var(--fig-text)">手工 kubectl edit / patch：直接改集群里的 live 状态</text>
      <text x="14" y="68" font-size="8.5" fill="var(--fig-text)">绕过 CI 的 kubectl apply -f 本地文件：没经过流水线校验</text>
      <text x="14" y="82" font-size="8.5" fill="var(--fig-text)">Operator / HPA 改写字段：副本数等需 ignoreDifferences</text>

      <text x="6" y="108" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② 治理三层：源头唯一 + 入口拦截 + 紧急出口</text>
      <rect x="6" y="114" width="328" height="86" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="128" font-size="8.5" fill="var(--fig-text)">Git 单一事实源：Argo CD auto-sync + selfHeal，约每 3 分钟比对回写</text>
      <text x="14" y="142" font-size="8.5" fill="var(--fig-text)">准入控制：Kyverno / Gatekeeper 在 apiserver 校验，绕过 CI 也拦得住</text>
      <text x="14" y="156" font-size="8.5" fill="var(--fig-text)">紧急通道：改 hotfix 分支 → 同步 → 事后合并回主干</text>
      <text x="14" y="170" font-size="8.5" fill="var(--fig-text)">临时 ignoreDifferences / sync 注解可用，但事后必须回收</text>
      <text x="14" y="184" font-size="8.5" fill="var(--fig-node-b)">核心：紧急变更也要留痕，让仓库重新成为唯一事实来源</text>

      <text x="6" y="218" font-size="9.5" font-weight="700" fill="#e5484d">③ 四个坑 + 三个要看的指标</text>
      <rect x="6" y="224" width="328" height="66" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">关掉 selfHeal：漂移永久保留，OutOfSync 一直挂着，集群≠仓库</text>
      <text x="14" y="252" font-size="8.5" fill="var(--fig-text)">调长同步周期：只是把覆盖推迟，漂移在窗口内依然存在</text>
      <text x="14" y="266" font-size="8.5" fill="var(--fig-text)">prune 误删：手工塞进同一 Application 的资源照样会被删掉</text>
      <text x="14" y="280" font-size="8.5" fill="var(--fig-text)">监控：OutOfSync 持续时长 · 紧急通道次数 · 漂移原因 Top3</text>

      <text x="6" y="314" font-size="8.5" fill="var(--fig-muted)">密钥不进 Git 明文：用 Sealed Secrets、SOPS 或 External Secrets</text>
    </svg>
    <figcaption>Git 单一事实源 + selfHeal 纠偏 + 准入控制拦绕过；紧急变更走 hotfix 或临时注解，事后必须补回 Git</figcaption>
  </figure>
</template>
