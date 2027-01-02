<script setup>
/**
 * 线上服务突然不可用的排查顺序（题 12070）。
 *
 * 核心洞察：先止损恢复，再定位根因 ——
 * 大部分突发不可用跟变更有关，回滚是第一选项，因为它不需要理解根因。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 292" role="img" aria-label="服务不可用五步：确认范围、判断是否变更、分层定位、先止损、定位根因；分层定位可以跳过某层直接测下层，回滚是第一选项">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先止损恢复，再定位根因 —— 顺序反了就是延长故障</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五步：止损排在第 ④ 步</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">① 确认范围：全部还是部分、哪些功能、从何时开始</text>

      <rect x="6" y="66" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="81" font-size="8.5" fill="var(--fig-text)">② 看是否变更：发布、配置、扩容、证书 —— 大部分都是它</text>

      <rect x="6" y="94" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="109" font-size="8.5" fill="var(--fig-text)">③ 分层定位：DNS → 入口 → 网关 → 应用 → 中间件 → DB</text>

      <rect x="6" y="122" width="328" height="22" rx="4" fill="#e5484d" opacity=".14" />
      <text x="14" y="137" font-size="8.5" fill="var(--fig-text)">④ 先止损：回滚 / 摘节点 / 限流降级 / 切备集群</text>

      <rect x="6" y="150" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="165" font-size="8.5" fill="var(--fig-text)">⑤ 定位根因：恢复之后再做，按指标分类而不是翻日志</text>

      <text x="6" y="192" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">分层定位的关键技巧：跳层直测</text>
      <rect x="6" y="198" width="328" height="30" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="211" font-size="8.5" fill="var(--fig-text)">直连应用能通、经网关不通 → 问题就在网关到应用这一段</text>
      <text x="14" y="222" font-size="8.5" fill="var(--fig-text)">不用一层一层往下查，二分定位比逐层快得多</text>

      <text x="6" y="246" font-size="8.5" font-weight="700" fill="#e5484d">最难的一类：指标全正常但服务不可用</text>
      <text x="6" y="261" font-size="8.5" fill="var(--fig-text)">往 DNS 与证书、上游限流封禁、连接池耗尽、健康检查误摘去查</text>
      <text x="6" y="278" font-size="8.5" fill="var(--fig-node-b)">回滚永远是第一选项：不需要理解根因，只要把时间倒回去</text>
    </svg>
    <figcaption>先止损再定位；回滚不需要理解根因，只要能把时间倒回去</figcaption>
  </figure>
</template>
