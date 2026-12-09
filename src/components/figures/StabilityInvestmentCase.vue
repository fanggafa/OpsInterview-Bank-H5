<script setup>
/**
 * 向管理层争取稳定性投入的论证链（题 14543）。
 *
 * 核心洞察：技术语言说服不了管理层。必须走「风险量化 → 期望损失 → ROI → 分期」
 * 这条链，每一步都要有数字。最后用「不做的话会发生什么」收尾。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 344"
      role="img"
      aria-label="争取稳定性投入的四步论证链：风险量化→期望损失→ROI测算→分期方案；以及三个常犯错误"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">从技术语言翻译成业务语言：每一步都要有数字</text>

      <!-- 步骤 1 -->
      <rect x="6" y="22" width="160" height="64" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <rect x="6" y="22" width="160" height="64" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="37" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 风险量化</text>
      <text x="13" y="50" font-size="7" fill="var(--fig-text)">列出已知单点及其影响</text>
      <text x="13" y="62" font-size="7" fill="var(--fig-muted)">DB 无主从 → 中断 40 分钟</text>
      <text x="13" y="74" font-size="7" fill="var(--fig-muted)">单可用区 → 整机房不可用</text>

      <path d="M166 54 L178 54" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrRoi)" />
      <defs>
        <marker id="arrRoi" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <!-- 步骤 2 -->
      <rect x="182" y="22" width="152" height="64" rx="4" fill="var(--fig-node-b)" opacity=".14" />
      <rect x="182" y="22" width="152" height="64" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="189" y="37" font-size="8" font-weight="700" fill="var(--fig-node-b)">② 期望损失</text>
      <text x="189" y="50" font-size="7" fill="var(--fig-text)">概率 × 单次损失</text>
      <text x="189" y="62" font-size="7" fill="var(--fig-muted)">DB 风险 40% × 200 万 = 80 万</text>
      <text x="189" y="74" font-size="7" fill="var(--fig-muted)">机房风险 20% × 500 万 = 100 万</text>

      <path d="M86 86 L86 98" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrRoi)" />
      <path d="M258 86 L258 98" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrRoi)" />

      <!-- 步骤 3 -->
      <rect x="6" y="102" width="328" height="58" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <rect x="6" y="102" width="328" height="58" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="13" y="117" font-size="8" font-weight="700" fill="var(--fig-node-c)">③ ROI 测算</text>
      <text x="13" y="130" font-size="7" fill="var(--fig-text)">投入：一次性 80 万 + 年运维 30 万 = 110 万/年</text>
      <text x="13" y="142" font-size="7" fill="var(--fig-text)">可消除的期望损失：330 万/年</text>
      <text x="13" y="154" font-size="7" font-weight="700" fill="var(--fig-node-c)">净收益 +220 万/年，回收期 &lt; 6 个月</text>

      <path d="M170 160 L170 172" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrRoi)" />

      <!-- 步骤 4 -->
      <rect x="6" y="176" width="328" height="52" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="6" y="176" width="328" height="52" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="191" font-size="8" font-weight="700" fill="var(--fig-node-a)">④ 分期方案（一次性要一大笔容易被拒）</text>
      <text x="13" y="204" font-size="7" fill="var(--fig-text)">一期 20 万（消除最大单点）→ 二期 50 万（多可用区）→ 三期 40 万（容量模型）</text>
      <text x="13" y="220" font-size="7" fill="var(--fig-muted)">每期结束汇报「风险降低了多少」，逐步建立信任</text>

      <!-- 三个坑 -->
      <text x="6" y="248" font-size="8.5" font-weight="700" fill="#e5484d">三个会让提案被拒的做法</text>

      <rect x="6" y="256" width="106" height="52" rx="3" fill="#e5484d" opacity=".09" />
      <text x="12" y="270" font-size="7" font-weight="700" fill="#e5484d">✗ 只讲技术风险</text>
      <text x="12" y="282" font-size="7" fill="var(--fig-text)">「DB 没有主从」</text>
      <text x="12" y="294" font-size="7" fill="var(--fig-muted)">→ 对方听不懂，觉得</text>
      <text x="12" y="304" font-size="7" fill="var(--fig-muted)">   是工程师想折腾</text>

      <rect x="117" y="256" width="106" height="52" rx="3" fill="#e5484d" opacity=".09" />
      <text x="123" y="270" font-size="7" font-weight="700" fill="#e5484d">✗ 要「全面稳定性</text>
      <text x="123" y="282" font-size="7" fill="var(--fig-text)">   建设」</text>
      <text x="123" y="294" font-size="7" fill="var(--fig-muted)">→ 目标太大</text>
      <text x="123" y="304" font-size="7" fill="var(--fig-muted)">   无法评估预算</text>

      <rect x="228" y="256" width="106" height="52" rx="3" fill="#e5484d" opacity=".09" />
      <text x="234" y="270" font-size="7" font-weight="700" fill="#e5484d">✗ 故障后才提</text>
      <text x="234" y="282" font-size="7" fill="var(--fig-text)">「刚出了事故，</text>
      <text x="234" y="294" font-size="7" fill="var(--fig-text)">  所以要投钱」</text>
      <text x="234" y="304" font-size="7" fill="var(--fig-muted)">→ 显得在借机要资源</text>

      <!-- 收尾 -->
      <rect x="6" y="316" width="328" height="24" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="332" font-size="7.5" fill="var(--fig-text)">收尾用具体场景：「下次大促再出一次 P0，按上次 35 分钟算，约 8 万笔订单失败」</text>
    </svg>
    <figcaption>
      说服管理层的关键不是讲技术风险，而是把风险翻译成「期望损失 vs 投入」的对比；<br />
      并且平时就要维护「稳定性风险台账」，随时能拿出数字。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
