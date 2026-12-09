<script setup>
/**
 * 网关路由匹配优先级与三类错误（题 15049）。
 *
 * 核心洞察：匹配规则是「越具体越优先」，但**顺序、尾斜杠、贪婪正则**
 * 这三个细节会让规则静默失效 —— 配置看起来对，流量走错后端。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 356"
      role="img"
      aria-label="路由匹配四级优先级：精确匹配→长前缀→正则→兜底，以及顺序错误、尾斜杠、贪婪正则三类陷阱"
    >
      <!-- 标题 -->
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">同一请求可能命中多条规则，按「具体程度」择优</text>

      <!-- 优先级阶梯 -->
      <text x="6" y="30" font-size="8.5" font-weight="700" fill="var(--fig-text)">匹配优先级（上→下，越靠上越优先）</text>

      <!-- 1. 精确 -->
      <rect x="6" y="38" width="150" height="38" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="6" y="38" width="150" height="38" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="52" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 精确匹配</text>
      <text x="13" y="65" font-size="7" fill="var(--fig-text)">/api/users/me（完全相等）</text>

      <!-- 2. 长前缀 -->
      <rect x="6" y="82" width="150" height="38" rx="4" fill="var(--fig-node-b)" opacity=".16" />
      <rect x="6" y="82" width="150" height="38" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="13" y="96" font-size="8" font-weight="700" fill="var(--fig-node-b)">② 长前缀优先</text>
      <text x="13" y="109" font-size="7" fill="var(--fig-text)">/api/users/* ＞ /api/*</text>

      <!-- 3. 正则 -->
      <rect x="6" y="126" width="150" height="38" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <rect x="6" y="126" width="150" height="38" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="13" y="140" font-size="8" font-weight="700" fill="var(--fig-node-c)">③ 正则匹配</text>
      <text x="13" y="153" font-size="7" fill="var(--fig-text)">~ ^/api/v[0-9]+/</text>

      <!-- 4. 兜底 -->
      <rect x="6" y="170" width="150" height="38" rx="4" fill="var(--fig-muted)" opacity=".14" />
      <rect x="6" y="170" width="150" height="38" rx="4" fill="none" stroke="var(--fig-muted)" stroke-width="1.2" />
      <text x="13" y="184" font-size="8" font-weight="700" fill="var(--fig-muted)">④ 兜底 catch-all</text>
      <text x="13" y="197" font-size="7" fill="var(--fig-text)">/* （必须放最后）</text>

      <!-- 右侧：正确 vs 错误的例子 -->
      <text x="168" y="30" font-size="8.5" font-weight="700" fill="var(--fig-text)">同一个请求的实际命中</text>

      <rect x="168" y="38" width="166" height="76" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <rect x="168" y="38" width="166" height="76" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="175" y="52" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">✓ 正确：长前缀赢</text>
      <text x="175" y="65" font-size="7" fill="var(--fig-text)">请求 /api/users/123</text>
      <text x="175" y="77" font-size="7" fill="var(--fig-muted)">规则 /api/*       → 后端 A</text>
      <text x="175" y="89" font-size="7" fill="var(--fig-muted)">规则 /api/users/* → 后端 B</text>
      <text x="175" y="104" font-size="7" font-weight="700" fill="var(--fig-node-b)">实际走 B（更长前缀）</text>

      <!-- 三类陷阱 -->
      <text x="6" y="228" font-size="8.5" font-weight="700" fill="#e5484d">三类会让规则静默失效的陷阱</text>

      <!-- 陷阱 1 -->
      <rect x="6" y="236" width="328" height="34" rx="4" fill="#e5484d" opacity=".08" />
      <text x="13" y="250" font-size="7.5" font-weight="700" fill="#e5484d">陷① 顺序反了</text>
      <text x="13" y="263" font-size="7" fill="var(--fig-text)">兜底 / 写在 /api/users/ 之前 → 具体规则永远轮不到</text>

      <!-- 陷阱 2 -->
      <rect x="6" y="274" width="328" height="34" rx="4" fill="#e5484d" opacity=".08" />
      <text x="13" y="288" font-size="7.5" font-weight="700" fill="#e5484d">陷② 尾斜杠不一致</text>
      <text x="13" y="301" font-size="7" fill="var(--fig-text)">/api/users ≠ /api/users/ —— 只写一条会漏掉另一种写法</text>

      <!-- 陷阱 3 -->
      <rect x="6" y="312" width="328" height="34" rx="4" fill="#e5484d" opacity=".08" />
      <text x="13" y="326" font-size="7.5" font-weight="700" fill="#e5484d">陷③ 正则贪婪</text>
      <text x="13" y="339" font-size="7" fill="var(--fig-text)">/api/(.*) 会吞掉全部路径段；用 /api/([^/]+) 只匹配一段</text>
    </svg>
    <figcaption>
      匹配优先级：精确 → 长前缀 → 正则 → 兜底。<br />
      顺序、尾斜杠、贪婪正则三处细节会静默改变命中结果 —— 加 X-Matched-Route 响应头可一眼看出走了哪条。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
