<script setup>
/**
 * CI/CD 版本管理：SemVer 与 commit hash 的关系（题 10513）。
 *
 * 核心洞察：两者互补 —— 版本号给人看，commit hash 给机器追溯；
 * 镜像 tag 推荐 2.4.1-a1b2c3d 两者兼得，latest 是灾难。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="版本管理：SemVer 的 MAJOR 是不兼容变更、MINOR 是向下兼容新功能、PATCH 是向下兼容修复，另有 rc、beta、SNAPSHOT 预发布；commit hash 用于机器追溯；镜像 tag 用 2.4.1-a1b2c3d 两者兼得，latest 无法确定版本且会频繁重拉、多节点不一致；Conventional Commits 加 semantic-release 自动递增；镜像 label、部署 annotate、配置一起回滚">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">版本号给人看，commit hash 给机器追溯 —— 两者互补</text>

      <text x="6" y="32" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">语义化版本 SemVer：MAJOR.MINOR.PATCH</text>
      <rect x="6" y="38" width="104" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">MAJOR</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">不兼容的 API 变更</text>
      <rect x="118" y="38" width="104" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="126" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">MINOR</text>
      <text x="126" y="64" font-size="8.5" fill="var(--fig-text)">向下兼容的新功能</text>
      <rect x="230" y="38" width="104" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="238" y="52" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">PATCH</text>
      <text x="238" y="64" font-size="8.5" fill="var(--fig-text)">向下兼容的 bug 修复</text>

      <rect x="6" y="78" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".08" />
      <text x="14" y="93" font-size="8.5" fill="var(--fig-text)">预发布：2.5.0-rc.1 候选 · 2.5.0-beta.3 内测 · SNAPSHOT 快照（不进生产）</text>

      <text x="6" y="126" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">commit hash：内部部署、回滚、审计靠它</text>
      <rect x="6" y="132" width="328" height="40" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="146" font-size="8.5" fill="var(--fig-text)">一个 hash 只对应一次提交，不可变；对外发版才用 SemVer</text>
      <text x="14" y="159" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">最佳实践：2.4.1-a1b2c3d —— 版本给人、hash 给机器，两者都打</text>

      <text x="6" y="192" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">镜像 tag：只选不可变，别用 latest / dev</text>
      <rect x="6" y="198" width="328" height="38" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="212" font-size="8.5" fill="var(--fig-node-a)">✓ :a1b2c3d 唯一可追溯　　✓ :2.4.1 语义版本</text>
      <text x="14" y="224" font-size="8.5" fill="var(--fig-node-a)">✓ :2.4.1-a1b2c3d 两者兼得（推荐）　　✗ :latest / :dev 可变</text>

      <rect x="6" y="242" width="328" height="56" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="255" font-size="8.5" font-weight="700" fill="#e5484d">为什么 latest 是灾难</text>
      <text x="14" y="268" font-size="8.5" fill="var(--fig-text)">① 答不出生产在跑哪个版本　② 同 tag 内容会变，回滚 latest 无意义</text>
      <text x="14" y="280" font-size="8.5" fill="var(--fig-text)">③ K8s 默认 Always 拉取，频繁重拉　④ 多节点可能拉到不同版本</text>
      <text x="14" y="292" font-size="8.5" fill="var(--fig-text)">生产禁 latest，回滚要回到确定的 digest / tag</text>

      <rect x="6" y="304" width="328" height="52" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="318" font-size="8.5" fill="var(--fig-text)">自动递增：semantic-release 读 Conventional Commits</text>
      <text x="14" y="330" font-size="8.5" fill="var(--fig-text)">fix → PATCH　·　feat → MINOR　·　BREAKING CHANGE → MAJOR</text>
      <text x="14" y="342" font-size="8.5" fill="var(--fig-text)">三件事：镜像 label 记 commit · 部署 annotate version · 回滚连配置一起</text>

      <text x="6" y="370" font-size="8.5" fill="var(--fig-muted)">版本号给人看，commit hash 给机器追溯；镜像 tag 建议两者都打</text>
    </svg>
    <figcaption>版本号给人看、commit hash 给机器追溯；镜像 tag 用 2.4.1-a1b2c3d 两者兼得</figcaption>
  </figure>
</template>
