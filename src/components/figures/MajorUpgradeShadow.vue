<script setup>
/**
 * 不停机完成大版本升级（JDK 8 → 17、Spring Boot 2 → 3）（题 10528）。
 *
 * 核心洞察：不停机、可对比、可回退 —— 五个阶段里最关键的是
 * 双版本并行（schema 两版兼容）与影子流量对比验证；旧版本留足回滚窗口。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 350" role="img" aria-label="大版本升级五阶段：评估准备；旧版本主力与新版本灰度双版本并行，共用同一数据库且 schema 两版兼容；流量 5% 到 20% 到 50% 到 100% 渐进；影子流量对比验证功能、性能、稳定性、业务指标；旧版本保留至少一周后下线。四个高频坑：CMS 参数被移除、javax 改 jakarta、基础镜像、监控指标名变化">
      <defs>
        <marker id="arr-10528" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">不停机、可对比、可回退 —— 五阶段，不是一次切换</text>

      <rect x="6" y="22" width="328" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="35" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 评估准备（2~4 周）</text>
      <text x="14" y="48" font-size="8.5" fill="var(--fig-text)">扫不兼容变更（jdeprscan / migration 报告）；开升级分支，不阻塞主干</text>

      <rect x="6" y="60" width="328" height="74" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="73" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 双版本并行（关键）</text>
      <rect x="14" y="80" width="140" height="22" rx="4" fill="var(--fig-node-a)" opacity=".15" />
      <text x="22" y="95" font-size="8.5" fill="var(--fig-text)">旧版本（主力）</text>
      <rect x="186" y="80" width="140" height="22" rx="4" fill="var(--fig-node-c)" opacity=".15" />
      <text x="194" y="95" font-size="8.5" fill="var(--fig-text)">新版本（灰度）</text>
      <path d="M84 102 V112" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10528)" />
      <path d="M256 102 V112" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10528)" />
      <rect x="14" y="112" width="312" height="18" rx="3" fill="var(--fig-node-b)" opacity=".15" />
      <text x="170" y="125" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">两套共用同一个数据库：schema 必须两版兼容（Expand-Contract）</text>

      <rect x="6" y="138" width="328" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="151" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 流量渐进：5% → 观察 24h → 20% → 50% → 100%</text>
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">观察期要够长：GC 行为的变化可能要跑几十小时才显现</text>

      <rect x="6" y="176" width="328" height="58" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="189" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 对比验证（最重要）：影子流量双跑，只比对不响应用户</text>
      <text x="14" y="202" font-size="8.5" fill="var(--fig-text)">功能：真实生产流量同时打新旧版本 → 比对响应</text>
      <text x="14" y="214" font-size="8.5" fill="var(--fig-text)">性能：同 QPS 比 P99 / CPU / 内存　｜　稳定：3~7 天错误率 / 重启 / GC</text>
      <text x="14" y="226" font-size="8.5" fill="var(--fig-text)">业务：转化率、下单量是否一致 —— 影子流量是最有效的验证手段</text>

      <rect x="6" y="238" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="251" font-size="8.5" fill="var(--fig-text)">⑤ 收尾：旧版本保留 ≥1 周（可秒级回滚）→ 下线旧集群 → 更新文档与监控</text>

      <rect x="6" y="264" width="328" height="64" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="277" font-size="8.5" font-weight="700" fill="#e5484d">四个高频坑</text>
      <text x="14" y="290" font-size="8.5" fill="var(--fig-text)">JDK 8 的 -XX:+UseConcMarkSweepGC 在 17 已移除 → 启动直接失败</text>
      <text x="14" y="302" font-size="8.5" fill="var(--fig-text)">Spring Boot 3 的 javax→jakarta 包名变更 → 依赖库不兼容要升级</text>
      <text x="14" y="314" font-size="8.5" fill="var(--fig-text)">Dockerfile 基础镜像要换　·　JVM 指标名变了 → 看板失效</text>

      <text x="6" y="340" font-size="8.5" fill="var(--fig-muted)">时间预算：大版本升级的实际耗时通常是预估的 2~3 倍，要从容安排</text>
    </svg>
    <figcaption>五阶段：双版本并行 + 影子流量对比验证，旧版本留足回滚窗口；耗时常是预估的 2~3 倍</figcaption>
  </figure>
</template>
