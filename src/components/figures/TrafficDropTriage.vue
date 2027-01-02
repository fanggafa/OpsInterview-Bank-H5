<script setup>
/**
 * 高峰期流量比预期少的五类原因（题 12095）。
 *
 * 核心洞察：流量变少通常不是故障，而是请求在到达业务前就被拦了 ——
 * 所以要先定位「从哪一层开始掉的」。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 292" role="img" aria-label="流量变少先逐层看 QPS 定位在哪一层减少；五类原因：被限流拒绝、上游没导过来、客户端与网络、性能问题导致伪低流量、业务侧变化">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">流量变少通常不是故障，而是请求在到达业务前被拦了</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：逐层看 QPS，找出从哪开始掉</text>

      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">用户 → DNS → CDN → 负载均衡 → Nginx → 应用 → 业务</text>

      <rect x="6" y="66" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="81" font-size="8.5" fill="var(--fig-text)">对比「Nginx 收到」与「应用处理」：差很多就是被 Nginx 拦了</text>

      <text x="6" y="108" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：五类原因</text>

      <rect x="6" y="114" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="129" font-size="8.5" fill="var(--fig-text)">① 被限流：503 是 limit_req，429 是改过状态码，403 是访问控制</text>

      <rect x="6" y="138" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="153" font-size="8.5" fill="var(--fig-text)">② 上游没导：LB 权重配错、健康检查摘节点、DNS 缓存旧配置</text>

      <rect x="6" y="162" width="328" height="22" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="177" font-size="8.5" fill="var(--fig-text)">③ 客户端与网络：地区故障、客户端缓存旧版、证书过期</text>

      <rect x="6" y="186" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="201" font-size="8.5" fill="var(--fig-text)">④ 伪低流量：服务变慢→客户端超时放弃，看起来就像流量少</text>

      <rect x="6" y="210" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="225" font-size="8.5" fill="var(--fig-text)">⑤ 业务侧变化：入口改版、前端报错（请求根本没发出）</text>

      <text x="6" y="252" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">最快的区分：看状态码分布</text>
      <text x="6" y="268" font-size="8.5" fill="var(--fig-text)">被限流：集中返回 503/429，错误集中在特定 IP，服务本身健康</text>
      <text x="6" y="284" font-size="8.5" fill="var(--fig-text)">服务挂了：连接被拒或超时，错误广泛分布，无固定状态码</text>
    </svg>
    <figcaption>先在链路里定位「从哪层开始掉」；前端 PV 正常而后端 QPS 低，就是中间被拦或前端报错</figcaption>
  </figure>
</template>
