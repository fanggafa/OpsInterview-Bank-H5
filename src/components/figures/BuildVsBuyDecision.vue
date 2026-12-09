<script setup>
/**
 * 自建可观测性平台 vs 采购 SaaS 的决策框架（题 14053）。
 *
 * 核心洞察：决策要先看「不可妥协的约束」（数据能否出域），
 * 再算三年 TCO（自建的最大成本是人力，SaaS 的陷阱是增长曲线），
 * 最后按能力覆盖度打分。大多数团队的最优解是混合。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 348"
      role="img"
      aria-label="自建 vs SaaS 决策框架：四个硬约束（一票否决）、三年 TCO 对比、能力覆盖度打分；推荐混合方案"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先看硬约束（一票否决），再算 TCO，最后比能力</text>

      <!-- 第一层：硬约束 -->
      <rect x="6" y="20" width="328" height="76" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="6" y="20" width="328" height="76" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="35" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 四个硬约束 —— 有一条成立就不用比了</text>

      <text x="13" y="50" font-size="7" fill="var(--fig-text)">数据合规：能否出域？（金融/医疗/政务通常强制）</text>
      <text x="13" y="63" font-size="7" fill="var(--fig-text)">数据量级：超 10TB/天自建边际成本更低</text>
      <text x="13" y="76" font-size="7" fill="var(--fig-text)">定制深度：需要私有协议或特殊采样？</text>
      <text x="13" y="89" font-size="7" font-weight="700" fill="var(--fig-node-a)">团队能力：有专职 SRE 能维护平台吗？</text>

      <!-- 第二层：TCO -->
      <path d="M170 96 L170 106" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrTco)" />
      <defs>
        <marker id="arrTco" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="122" font-size="8.5" font-weight="700" fill="var(--fig-text)">② 三年 TCO（易被低估的两项）</text>

      <rect x="6" y="130" width="160" height="66" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="13" y="144" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">自建</text>
      <text x="13" y="157" font-size="7" fill="var(--fig-text)">机器 + 存储 + 网络</text>
      <text x="13" y="170" font-size="7" font-weight="700" fill="#e5484d">+ 人力（最易低估）</text>
      <text x="13" y="182" font-size="7" fill="var(--fig-muted)">  初期 2–3 人月，常态 0.5–1 人</text>
      <text x="13" y="192" font-size="7" fill="var(--fig-muted)">  按 50 万/年 × 3 年 = 150 万</text>

      <rect x="174" y="130" width="160" height="66" rx="3" fill="var(--fig-node-c)" opacity=".12" />
      <text x="181" y="144" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">SaaS</text>
      <text x="181" y="157" font-size="7" fill="var(--fig-text)">订阅费 + 接入改造</text>
      <text x="181" y="170" font-size="7" font-weight="700" fill="#e5484d">+ 增长曲线陷阱</text>
      <text x="181" y="182" font-size="7" fill="var(--fig-muted)">  首年 100 万（觉得划算）</text>
      <text x="181" y="192" font-size="7" fill="var(--fig-muted)">  三年 800 万（业务涨 5 倍）</text>

      <!-- 第三层：能力打分 -->
      <text x="6" y="216" font-size="8.5" font-weight="700" fill="var(--fig-text)">③ 能力覆盖度（按真实需求逐项打分 1–5）</text>

      <rect x="6" y="224" width="328" height="46" rx="3" fill="var(--fig-node-a)" opacity=".08" />
      <text x="13" y="238" font-size="7" fill="var(--fig-text)">指标查询与 PromQL 兼容 · 日志检索性能 · 链路瀑布图</text>
      <text x="13" y="250" font-size="7" fill="var(--fig-text)">告警引擎灵活性 · 与现有工具链集成 · 多租户权限</text>
      <text x="13" y="264" font-size="7" font-weight="700" fill="#e5484d">数据导出能力（防止被锁定 —— 必须写进合同）</text>

      <!-- 结论：混合 -->
      <path d="M170 270 L170 280" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrTco)" />

      <rect x="6" y="284" width="328" height="56" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <rect x="6" y="284" width="328" height="56" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="13" y="299" font-size="8" font-weight="700" fill="var(--fig-node-b)">④ 大多数团队的最优解：混合</text>
      <text x="13" y="312" font-size="7" fill="var(--fig-text)">指标：自建 Prometheus/Thanos（量可控，成本低）</text>
      <text x="13" y="324" font-size="7" fill="var(--fig-text)">日志：SaaS（体积大、自建存储贵、查询灵活）</text>
      <text x="13" y="336" font-size="7" fill="var(--fig-text)">链路：看流量定（大流量自建，小流量 SaaS）</text>
    </svg>
    <figcaption>
      先看硬约束（数据能否出域往往一票否决），再算三年 TCO（自建的人力、SaaS 的增长曲线），<br />
      最后按真实需求给能力打分 —— 结论常常是「指标自建 + 日志 SaaS」的混合。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
