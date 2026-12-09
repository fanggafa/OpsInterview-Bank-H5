<script setup>
/**
 * 引入 API 网关的延迟代价与可靠性收益（题 15029）。
 *
 * 核心洞察：网关的延迟开销是**固定 2ms**，相对真实接口耗时只占个位数百分比；
 * 而它换来的是「把分散的鉴权/限流风险」收敛到一处。用数据说话，而不是讲道理。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label="网关引入的 2ms 延迟在 80ms 总耗时中只占 2.5%；换来四道防线；以及网关自身高可用的五个措施"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">2ms 是固定开销，占比取决于接口本身有多慢</text>

      <!-- 左：延迟构成 -->
      <text x="6" y="30" font-size="8.5" font-weight="700" fill="var(--fig-text)">延迟构成（一个 80ms 的订单接口）</text>

      <!-- 堆叠条 -->
      <rect x="6" y="38" width="15" height="20" fill="var(--fig-node-c)" opacity=".85" />
      <rect x="21" y="38" width="225" height="20" fill="var(--fig-node-a)" opacity=".55" />
      <rect x="246" y="38" width="56" height="20" fill="var(--fig-node-b)" opacity=".55" />
      <rect x="302" y="38" width="32" height="20" fill="var(--fig-muted)" opacity=".5" />

      <text x="6" y="72" font-size="7" fill="var(--fig-node-c)">网关 2ms</text>
      <text x="58" y="72" font-size="7" fill="var(--fig-node-a)">订单服务处理 + DB + Redis + 调库存 ≈ 75ms</text>
      <text x="252" y="72" font-size="7" fill="var(--fig-node-b)">其他</text>

      <!-- 占比结论 -->
      <rect x="6" y="80" width="328" height="40" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="6" y="80" width="328" height="40" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="14" y="95" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">网关占 2.5%（2ms / 80ms）</text>
      <text x="14" y="108" font-size="7" fill="var(--fig-text)">若 P99 要求 200ms，2ms 完全可接受；只有极快接口（&lt;10ms）需单独评估</text>

      <!-- 中：量化对比 -->
      <text x="6" y="136" font-size="8.5" font-weight="700" fill="var(--fig-text)">场景 / 网关开销 / 是否可接受</text>

      <rect x="6" y="144" width="328" height="20" rx="2" fill="var(--fig-node-a)" opacity=".1" />
      <text x="12" y="158" font-size="7" fill="var(--fig-text)">接口 80ms（常规业务）</text>
      <text x="196" y="158" font-size="7" fill="var(--fig-text)">+2ms → 占 2.5%</text>
      <text x="292" y="158" font-size="7" font-weight="700" fill="var(--fig-node-a)">✓ 可接受</text>

      <rect x="6" y="168" width="328" height="20" rx="2" fill="var(--fig-node-a)" opacity=".1" />
      <text x="12" y="182" font-size="7" fill="var(--fig-text)">接口 200ms（含多次下游）</text>
      <text x="196" y="182" font-size="7" fill="var(--fig-text)">+2ms → 占 1%</text>
      <text x="292" y="182" font-size="7" font-weight="700" fill="var(--fig-node-a)">✓ 可忽略</text>

      <rect x="6" y="192" width="328" height="20" rx="2" fill="#e5484d" opacity=".09" />
      <text x="12" y="206" font-size="7" fill="var(--fig-text)">接口 8ms（纯缓存查询）</text>
      <text x="196" y="206" font-size="7" fill="var(--fig-text)">+2ms → 占 25%</text>
      <text x="286" y="206" font-size="7" font-weight="700" fill="#e5484d">⚠ 需评估</text>

      <!-- 右：可靠性的账 -->
      <text x="6" y="232" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">「多一个故障点」的正确算法</text>

      <rect x="6" y="240" width="160" height="56" rx="3" fill="var(--fig-muted)" opacity=".1" />
      <text x="12" y="254" font-size="7.5" font-weight="700" fill="var(--fig-muted)">无网关</text>
      <text x="12" y="266" font-size="7" fill="var(--fig-text)">N 个服务各自暴露</text>
      <text x="12" y="278" font-size="7" fill="var(--fig-text)">鉴权/限流散落 N 份</text>
      <text x="12" y="290" font-size="7" font-weight="700" fill="#e5484d">出错概率 ×N</text>

      <rect x="174" y="240" width="160" height="56" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="180" y="254" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">有网关</text>
      <text x="180" y="266" font-size="7" fill="var(--fig-text)">1 个入口（多实例）</text>
      <text x="180" y="278" font-size="7" fill="var(--fig-text)">策略集中一处</text>
      <text x="180" y="290" font-size="7" font-weight="700" fill="var(--fig-node-b)">影响面 100% 但概率低</text>

      <!-- 五道防线 -->
      <text x="6" y="314" font-size="8" font-weight="700" fill="var(--fig-node-c)">让网关自身可靠：多实例跨 AZ · 无状态可重启 · 配置热加载 · 独立监控 · 降级预案</text>
      <text x="6" y="330" font-size="7.5" fill="var(--fig-muted)">网关 SLO 应比业务更高（如业务 99.9% → 网关 99.99%），因为它影响所有业务</text>
    </svg>
    <figcaption>
      网关的 2ms 是固定开销，相对真实接口耗时通常只占 1–3%；<br />
      而它把「N 份分散的鉴权/限流实现」收敛成 1 份 —— 故障概率下降，影响面上升但可控。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
