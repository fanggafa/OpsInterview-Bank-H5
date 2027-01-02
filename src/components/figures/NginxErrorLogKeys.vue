<script setup>
/**
 * error.log 八个关键字与它们各自指向的根因（题 2027）。
 *
 * 核心洞察：error.log 不是「报错清单」，而是「分诊表」——
 * 每个关键字都能直接指向一个具体的下一步动作。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="Nginx error.log 八个关键字分诊：连接被拒看后端端口、上游超时是 504、无可用上游是熔断、上游早断是 502、请求体过大、权限拒绝、连接数不足、TLS 握手失败">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">error.log 不是报错清单，是分诊表：每个关键字都指向下一步动作</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">后端类：先分清「连不上」还是「没返回」</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="51" font-size="8.5" fill="var(--fig-text)">connect() failed 111 → 后端没监听或进程挂了，去 ss -lntp</text>

      <rect x="6" y="60" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="73" font-size="8.5" fill="var(--fig-text)">upstream timed out 110 → 超 proxy_read_timeout，504</text>

      <rect x="6" y="82" width="328" height="20" rx="4" fill="#e5484d" opacity=".12" />
      <text x="14" y="95" font-size="8.5" fill="var(--fig-text)">no live upstreams → 全部被 max_fails 标记，等 fail_timeout</text>

      <rect x="6" y="104" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="117" font-size="8.5" fill="var(--fig-text)">upstream prematurely closed → 后端半途断开，502</text>

      <text x="6" y="144" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">配置类：改一个参数就能解决</text>

      <rect x="6" y="150" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">too large body → 超 client_max_body_size，调大</text>

      <rect x="6" y="172" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="185" font-size="8.5" fill="var(--fig-text)">open() failed 13 → worker 用户读不了该文件，查权限</text>

      <rect x="6" y="194" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="207" font-size="8.5" fill="var(--fig-text)">worker_connections not enough → 调连接数与 ulimit</text>

      <rect x="6" y="216" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="229" font-size="8.5" fill="var(--fig-text)">SSL_do_handshake() failed → 协议或加密套件不匹配</text>

      <text x="6" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">排查习惯</text>
      <text x="6" y="271" font-size="8.5" fill="var(--fig-text)">按时间 grep 关键字，再配合 access.log 两个耗时字段交叉验证</text>
      <text x="6" y="283" font-size="8.5" fill="var(--fig-text)">request_time 与 upstream_response_time 一起看，能立刻定方向</text>
      <text x="6" y="294" font-size="8.5" fill="var(--fig-muted)">同一秒出现大量 502 与 504 时，先看后端活没活，别先调 Nginx</text>
    </svg>
    <figcaption>八类关键字分两组：后端类的动作是查后端，配置类的动作是改参数</figcaption>
  </figure>
</template>
