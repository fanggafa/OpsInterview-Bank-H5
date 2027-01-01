<script setup>
/**
 * 秒杀的五个收敛点（题 12081）。
 *
 * 核心洞察：秒杀不是「把系统做得更强」，而是「让 99% 的请求根本到不了后端」——
 * 每加一层过滤，后面所有组件承受的流量就少一截。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 270" role="img" aria-label="秒杀五层收敛：前端挡脚本、CDN 静态化、网关早限流、Redis 原子扣减防超卖、MQ 异步削峰；另有四个边界必须处理">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">秒杀不是把系统做强，是让 99% 的请求到不了数据库</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五个收敛点，从上到下逐层削减</text>

      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="7.5" fill="var(--fig-text)">① 前端：按钮置灰 + 验证码 + 答题，先把脚本流量挡掉</text>

      <rect x="6" y="70" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="87" font-size="7.5" fill="var(--fig-text)">② CDN + 页面静态化：静态资源与商品详情不落应用</text>

      <rect x="6" y="102" width="328" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="119" font-size="7.5" fill="var(--fig-text)">③ 网关限流：超阈值直接拒 —— 早拒绝才算真限流</text>

      <rect x="6" y="134" width="328" height="26" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="151" font-size="7.5" fill="var(--fig-text)">④ Redis 原子扣减：DECR 得负数即失败，天然防超卖</text>

      <rect x="6" y="166" width="328" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="14" y="183" font-size="7.5" fill="var(--fig-text)">⑤ MQ 异步下单：数据库按它能承受的速度慢慢写</text>

      <text x="6" y="214" font-size="8.5" font-weight="700" fill="#e5484d">四个边界必须处理</text>
      <rect x="6" y="220" width="328" height="42" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="234" font-size="7.5" fill="var(--fig-text)">扣了但消息发失败 / 重复消费 / 超时未支付 / 限流误杀</text>
      <text x="14" y="247" font-size="7.5" fill="var(--fig-text)">对应：补偿、幂等、定时回滚库存、验证码与排队识别</text>
      <text x="14" y="258" font-size="7.5" fill="#e5484d">漏掉任何一个，都会变成「少卖」或「超卖」事故</text>
    </svg>
    <figcaption>库存收敛在 Redis，写压力卸给 MQ；四个边界（补偿/幂等/回滚/误杀）决定它是否真能上生产</figcaption>
  </figure>
</template>
