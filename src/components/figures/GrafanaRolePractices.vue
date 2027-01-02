<script setup>
/**
 * Grafana 在监控体系里的位置与七条最佳实践（题 11115）。
 *
 * 核心洞察：它不采集数据，只做「查询 + 展示 + 告警」——
 * 所以看板慢先查数据源，不是查 Grafana 本身。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 312" role="img" aria-label="Grafana 位于展示与探索层，不采集只查询；七条最佳实践包括分层看板、面板数量、统一时间窗、发布标记、变量、JSON 进 Git、权限收敛；三个常见坑">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">它不采集数据，只做查询与展示 —— 所以看板慢先查数据源</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">它在体系里的位置</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">采集 → 存储 → 展示与探索（Grafana）→ 告警</text>

      <text x="6" y="82" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">七条最佳实践</text>

      <rect x="6" y="88" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="101" font-size="8.5" fill="var(--fig-text)">① 分层：健康结论 → 黄金四指标 → 明细可下钻</text>

      <rect x="6" y="110" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="123" font-size="8.5" fill="var(--fig-text)">② 一屏 8~12 个面板，太多没人看</text>

      <rect x="6" y="132" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="145" font-size="8.5" fill="var(--fig-text)">③ 统一时间窗与刷新频率，匹配数据粒度而非全设 5s</text>

      <rect x="6" y="154" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">④ 用 annotation 标发布与变更，看曲线什么时候变的</text>

      <rect x="6" y="176" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="189" font-size="8.5" fill="var(--fig-text)">⑤ 用变量 $service / $instance 让一套看板复用</text>

      <rect x="6" y="198" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="211" font-size="8.5" fill="var(--fig-text)">⑥ 看板 JSON 进 Git（provisioning），别只手改</text>

      <rect x="6" y="220" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="233" font-size="8.5" fill="var(--fig-text)">⑦ 权限收敛：只读给业务方，编辑只给少数人</text>

      <text x="6" y="260" font-size="8.5" font-weight="700" fill="#e5484d">三个常见坑</text>
      <text x="6" y="275" font-size="8.5" fill="var(--fig-text)">直接查原始高基数数据 → 加载慢，还会把数据源打挂</text>
      <text x="6" y="287" font-size="8.5" fill="var(--fig-text)">每人自建一套看板 → 同名十几个、口径不一致</text>
      <text x="6" y="299" font-size="8.5" fill="var(--fig-muted)">去重与抑制交给 Alertmanager，别指望 Grafana 全做</text>
    </svg>
    <figcaption>它只管展示与告警；分层看板、口径统一、JSON 进 Git 是三条最见收益的做法</figcaption>
  </figure>
</template>
