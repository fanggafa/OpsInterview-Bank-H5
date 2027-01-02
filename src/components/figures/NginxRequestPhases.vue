<script setup>
/**
 * 一个请求在 Nginx 里的处理链路与 phase 顺序（题 2103）。
 *
 * 核心洞察：phase 的顺序决定了很多「为什么」——
 * 比如 deny 能拦住 proxy_pass，是因为 ACCESS 在 CONTENT 之前。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 300" role="img" aria-label="Nginx 请求处理：master 已监听、worker 用 epoll 收事件，解析后匹配 server 与 location，再依次走各 phase，最后转发上游或返回静态文件；每个 worker 单线程，阻塞操作会拖住整个 worker">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">phase 的顺序决定了很多「为什么」，不只是流程好看</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">请求怎么进来</text>

      <rect x="6" y="38" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">① master 早已 bind/listen，worker 用 epoll 收到可读事件</text>

      <rect x="6" y="68" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="83" font-size="8.5" fill="var(--fig-text)">② 读并解析请求行 / 头 / 体，按 Host + 端口匹配 server 块</text>

      <rect x="6" y="98" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="113" font-size="8.5" fill="var(--fig-text)">③ 按 URI 匹配 location（最长前缀 / 正则 / 精确）</text>

      <text x="6" y="142" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">关键：按 phase 顺序处理（共 11 个，这里列主要的）</text>

      <rect x="6" y="148" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="163" font-size="8.5" fill="var(--fig-text)">POST_READ 读完头（realip 取真实 IP）→ SERVER_REWRITE</text>

      <rect x="6" y="178" width="328" height="24" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="193" font-size="8.5" fill="var(--fig-node-b)">FIND_CONFIG 选 location → REWRITE 改写 URI</text>

      <rect x="6" y="208" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="223" font-size="8.5" fill="var(--fig-node-a)">ACCESS 访问控制（allow/deny、auth）→ CONTENT 生成内容</text>

      <rect x="6" y="238" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="253" font-size="8.5" fill="var(--fig-text)">LOG 记录日志；CONTENT 里要么 proxy_pass，要么读静态文件</text>

      <text x="6" y="278" font-size="8.5" font-weight="700" fill="#e5484d">为什么 deny 能拦住 proxy_pass</text>
      <text x="6" y="292" font-size="8.5" fill="var(--fig-text)">因为 ACCESS 在 CONTENT 之前 —— 顺序就是答案</text>
    </svg>
    <figcaption>请求按 phase 依次处理，ACCESS 在 CONTENT 之前，所以访问控制总能拦住代理转发</figcaption>
  </figure>
</template>
