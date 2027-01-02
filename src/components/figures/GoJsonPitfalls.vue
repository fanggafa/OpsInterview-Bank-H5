<script setup>
/**
 * Go encoding/json 处理对外接口数据的坑（题 16037，多选解析）。
 *
 * 核心洞察：对外接口最坑的是 int64 精度；time 默认 RFC3339、格式严；
 * omitempty 会吞零值；而 map 非字符串 key 并不会 panic（D 错）。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="Go encoding/json 对外接口四坑：A 大整数精度，int64 订单号在 JS Number 超过 2 的 53 次方丢精度，解法 json 标签 string、json.Number、前端 BigInt；B time.Time 默认序列化为 RFC3339，空格分隔或 Unix 时间戳反序列化报错，时区决定时间点；C omitempty 把 0、空字符串、nil 都省略，用指针区分未设置和零值，Go 1.24 可用 omitzero；D 为什么错：map 的 int 等 key 能正常序列化，不会 panic，不支持的 key 才返回 UnsupportedTypeError；其他注意：未导出字段不序列化、循环引用递归、未知字段默认忽略可用 DisallowUnknownFields、别依赖字段顺序、MarshalIndent 性能差">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">encoding/json 对外接口四坑：A、B、C 正确，D 把行为说反了</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">A 大整数精度（最坑）：int64 → 前端 JS 丢精度</text>
      <rect x="6" y="38" width="328" height="42" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">Go 9007199254740993 → JSON 数字 → 前端 JSON.parse 成 9007199254740992</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-text)">根因：JS Number 安全整数 ±(2^53−1) = 9007199254740991</text>
      <text x="14" y="76" font-size="7.5" fill="var(--fig-node-a)">解法：json:"id,string" / json.Number 保留原文 / 前端 BigInt</text>

      <text x="6" y="102" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">B time.Time：默认 RFC3339，反序列化格式卡得很严</text>
      <rect x="6" y="108" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="122" font-size="7.5" fill="var(--fig-text)">序列化 2026-12-12T06:00:00Z；空格分隔或 Unix 时间戳 → 反序列化报错</text>
      <text x="14" y="135" font-size="7.5" fill="var(--fig-text)">时区决定时间点：+08:00 与 Z 差 8 小时 → 统一时间戳要自定义 MarshalJSON</text>

      <text x="6" y="162" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">C omitempty：0、空串、nil 都被省略，分不清「未设置」</text>
      <rect x="6" y="168" width="328" height="34" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="182" font-size="7.5" fill="var(--fig-text)">age=0 / name="" / nil 指针 → 字段消失；更新成 0 时前端以为「没这字段」</text>
      <text x="14" y="195" font-size="7.5" fill="var(--fig-text)">解法：指针 *int（nil=未传，&amp;0=明确设为 0）；Go 1.24+ 可用 omitzero</text>

      <text x="6" y="222" font-size="8.5" font-weight="700" fill="#e5484d">D 为什么错（多选不要选它）</text>
      <rect x="6" y="228" width="328" height="36" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="242" font-size="7.5" fill="var(--fig-text)">map[int]string{1: "a"} 能正常序列化成 {"1":"a"}，并不 panic</text>
      <text x="14" y="255" font-size="7.5" fill="var(--fig-text)">不支持的 key 类型才报 UnsupportedTypeError（是 error，不是 panic）</text>

      <text x="6" y="282" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">其他值得注意的点</text>
      <rect x="6" y="288" width="328" height="40" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="302" font-size="7.5" fill="var(--fig-text)">未导出字段不序列化 · 循环引用递归到栈溢出 · 未知字段默认忽略</text>
      <text x="14" y="315" font-size="7.5" fill="var(--fig-text)">严格校验用 DisallowUnknownFields · 别依赖字段顺序 · MarshalIndent 性能差</text>

      <text x="6" y="348" font-size="7.5" fill="var(--fig-muted)">排查线索：前端显示的 ID 和后端日志差几位 → 先查 int64 精度</text>
      <text x="6" y="362" font-size="7.5" fill="var(--fig-muted)">对外约定：大整数当字符串传、时间统一格式、零值与未设置分开</text>
    </svg>
    <figcaption>int64 超 2^53 要在 Go 侧转字符串；time 格式严、omitempty 吞零值；map 非字符串 key 不 panic</figcaption>
  </figure>
</template>
