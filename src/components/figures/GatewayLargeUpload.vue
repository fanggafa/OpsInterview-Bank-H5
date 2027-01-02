<script setup>
/**
 * 100MB 大文件过网关会遇到什么问题（题 15033，单选解析）。
 *
 * 核心洞察：网关默认有 body 大小限制、会缓冲整个 body、超时可能中断；
 * 更优的解法是预签名 URL 直传对象存储，不让文件过网关。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 346" role="img" aria-label="大文件过网关：三个必须处理的配置。一是 body 大小限制，Nginx 默认 1MB，50MB 直接 413，设 client_max_body_size 100m；二是缓冲策略，默认把整个 body 缓冲到内存或磁盘再转发，并发上传打满磁盘，改成 proxy_request_buffering off 流式转发；三是超时，100MB 除以 10Mbps 上行等于 80 秒，大于 60 秒 read timeout 会中断，超时提到 300 秒。更优方案是预签名 URL 直传对象存储：客户端拿 URL 直传 OSS，只把 file_id 发后端。A 说 chunked 不受大小限制是错的，B 说只有带宽问题不完整，D 说网关自动压缩是错的；只有安全扫描、合规统一入口或小于 10MB 才需要过网关">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">100MB 过网关不是透明转发：默认配置直接拦住你</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">①~③ 三个必须处理的配置（Nginx 默认值会踩坑）</text>
      <rect x="6" y="38" width="328" height="76" rx="5" fill="var(--fig-node-a)" opacity=".08" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">① body 大小限制：默认 1MB → 50MB 直接 413 Request Entity Too Large</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">　 设 client_max_body_size 100m;</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">② 缓冲策略（最关键）：默认把整个 body 缓冲到内存 / 磁盘再转发后端</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">　 并发上传打满磁盘，用户要等全部传完后端才开始处理</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-text)">　 改流式转发：proxy_request_buffering off; 边收边转</text>

      <text x="6" y="130" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">③ 超时：算一笔账就知道 60s 不够</text>
      <rect x="6" y="136" width="328" height="42" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="150" font-size="7.5" fill="var(--fig-text)">100MB ÷ 10Mbps 上行 = 80 秒 &gt; proxy_read_timeout 60s → 传输被中断</text>
      <text x="14" y="163" font-size="7.5" fill="var(--fig-text)">proxy_send_timeout / proxy_read_timeout / client_body_timeout 提到 300s</text>

      <text x="6" y="198" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">更优：不让文件过网关 —— 预签名 URL 直传对象存储</text>
      <rect x="6" y="204" width="328" height="58" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="218" font-size="7.5" fill="var(--fig-text)">① 客户端 → 网关 → 后端：我要上传 avatar.jpg</text>
      <text x="14" y="231" font-size="7.5" fill="var(--fig-text)">② 后端生成预签名 URL（有效期 15 分钟）并返回</text>
      <text x="14" y="244" font-size="7.5" fill="var(--fig-text)">③ 客户端 → 直传 OSS（不经过网关）→ ④ 上报 file_id 给后端</text>
      <text x="14" y="257" font-size="7.5" fill="var(--fig-text)">好处：网关只处理小 JSON；文件走对象存储专线；后端不碰文件流</text>

      <text x="6" y="282" font-size="8.5" font-weight="700" fill="#e5484d">A / B / D 为什么不对</text>
      <rect x="6" y="288" width="328" height="42" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="302" font-size="7.5" fill="var(--fig-text)">A 说 chunked 不受大小限制：错，默认配置先拒绝（413）</text>
      <text x="14" y="315" font-size="7.5" fill="var(--fig-text)">B 说只有带宽问题：不完整，还有大小限制、缓冲、超时</text>
      <text x="14" y="328" font-size="7.5" fill="var(--fig-text)">D 说网关自动压缩：错，二进制不会压，压缩大文件反而耗 CPU</text>

      <text x="6" y="342" font-size="7.5" fill="var(--fig-muted)">何时确实要过网关：需安全扫描 / 合规统一入口 / 文件小于 10MB</text>
    </svg>
    <figcaption>网关默认 1MB 上限、整包缓冲、60s 超时三处都会拦大文件；推荐预签名 URL 直传对象存储</figcaption>
  </figure>
</template>
