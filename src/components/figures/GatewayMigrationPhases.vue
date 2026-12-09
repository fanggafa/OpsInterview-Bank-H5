<script setup>
/**
 * 从直连到统一网关的四阶段迁移路径（题 15009）。
 *
 * 核心洞察：迁移不是「一刀切上线」，而是四个阶段逐步收敛 ——
 * 每阶段都要保留**并行的旧路径**作为回滚点。最危险的不是技术，而是
 * 「全量切换 + 没有回滚验证」。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 372"
      role="img"
      aria-label="四阶段迁移：并行运行→灰度切流→全量→收敛，每阶段保留旧路径作为回滚点"
    >
      <defs>
        <marker id="arrGwMig" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-node-a)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">四阶段推进，每阶段都留着回滚的旧路径</text>

      <!-- 阶段 0：现状 -->
      <rect x="6" y="20" width="328" height="52" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="6" y="20" width="328" height="52" rx="5" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="14" y="35" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">阶段 0 · 现状：服务各自暴露</text>
      <text x="14" y="48" font-size="7.5" fill="var(--fig-text)">用户 → service-a.com:8080 / service-b.com:9090 …</text>
      <text x="14" y="62" font-size="7.5" fill="var(--fig-muted)">问题：鉴权/限流各写一遍，安全边界无法收敛</text>

      <path d="M170 74 L170 84" stroke="var(--fig-node-a)" stroke-width="1.5" marker-end="url(#arrGwMig)" />

      <!-- 阶段 1：并行 -->
      <rect x="6" y="88" width="328" height="62" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="6" y="88" width="328" height="62" rx="5" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="14" y="103" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">阶段 1 · 并行运行（2–3 周）</text>
      <text x="14" y="116" font-size="7.5" fill="var(--fig-text)">旧路径（保留）：用户 → service-a.com:8080 → 服务 A</text>
      <text x="14" y="129" font-size="7.5" fill="var(--fig-text)">新路径（灰度）：用户 → api.company.com/a → 网关 → 服务 A</text>
      <text x="14" y="143" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">关键：不改现有链路，只新增一条路径</text>

      <path d="M170 152 L170 162" stroke="var(--fig-node-a)" stroke-width="1.5" marker-end="url(#arrGwMig)" />

      <!-- 阶段 2：灰度 -->
      <rect x="6" y="166" width="328" height="88" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <rect x="6" y="166" width="328" height="88" rx="5" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="14" y="181" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">阶段 2 · 灰度切流（2–4 周）</text>
      <text x="14" y="194" font-size="7.5" fill="var(--fig-text)">切流顺序（风险从低到高）：</text>

      <!-- 四个切流档位 -->
      <rect x="14" y="200" width="72" height="22" rx="3" fill="var(--fig-node-b)" opacity=".18" />
      <text x="20" y="215" font-size="7" fill="var(--fig-text)">① 内部账号</text>

      <rect x="92" y="200" width="72" height="22" rx="3" fill="var(--fig-node-b)" opacity=".18" />
      <text x="98" y="215" font-size="7" fill="var(--fig-text)">② 单客户 1%</text>

      <rect x="170" y="200" width="72" height="22" rx="3" fill="var(--fig-node-b)" opacity=".18" />
      <text x="176" y="215" font-size="7" fill="var(--fig-text)">③ 5→20→50%</text>

      <rect x="248" y="200" width="72" height="22" rx="3" fill="var(--fig-node-b)" opacity=".18" />
      <text x="254" y="215" font-size="7" fill="var(--fig-text)">④ 全量</text>

      <text x="14" y="236" font-size="7.5" fill="var(--fig-text)">每档观察：错误率 / P99 延迟 / 大客户反馈 / 网关 CPU</text>
      <text x="14" y="249" font-size="7.5" font-weight="700" fill="#e5484d">回退必须演练过，且 1 分钟内可执行</text>

      <path d="M170 256 L170 266" stroke="var(--fig-node-a)" stroke-width="1.5" marker-end="url(#arrGwMig)" />

      <!-- 阶段 3：收敛 -->
      <rect x="6" y="270" width="328" height="46" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="6" y="270" width="328" height="46" rx="5" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="14" y="285" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">阶段 3 · 收敛（1–2 月）</text>
      <text x="14" y="298" font-size="7.5" fill="var(--fig-text)">关闭服务直接暴露 · 下线旧域名（保留 301 一段）</text>
      <text x="14" y="311" font-size="7.5" fill="var(--fig-text)">把鉴权/限流从各服务移除，避免双份维护</text>

      <!-- 失败分支 -->
      <text x="6" y="334" font-size="8.5" font-weight="700" fill="#e5484d">两个最常见的翻车点</text>
      <text x="6" y="347" font-size="7.5" fill="var(--fig-text)">✗ 周末停机一次性全切 —— 出问题没有回滚余地</text>
      <text x="6" y="360" font-size="7.5" fill="var(--fig-text)">✗ 回退方案没演练 —— DNS TTL 60s 让回退比故障更久</text>
    </svg>
    <figcaption>
      迁移的关键不是「一次切完」，而是每阶段都保留可回退的旧路径；<br />
      灰度顺序按影响面从小到大，回退能力必须在切流前就验证过。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
