<script setup>
/**
 * 月调用 5000 万次、账单 15 万怎么降（题 13091，单选解析）。
 *
 * 核心洞察：70% 是重复或相似请求 —— 先减用量（语义缓存 + 模型分级），
 * 再谈压缩 token、框架折扣与自建；后者要么省得少、要么门槛高 / 锁承诺。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="AI 调用降本：月 5000 万次、账单 15 万、平均每次 0.003 元，70% 重复或相似即 3500 万次；语义缓存命中可直接省 10.5 万，按 50 到 70 有效率省 5 到 7 万；模型分级：简单用小模型成本二十分之一、中等用中模型三分之一、复杂用大模型全价；缓存要点阈值不低、只缓存事实型、设 TTL；其他选项 B 压缩 token 最多省三成、D 谈框架协议只拿一到三成折扣且锁承诺、C 自建约 6 万月成本且要效果与运维能力">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">5000 万次 / 月、账单 15 万：70% 重复或相似 —— 先减用量再谈单价</text>

      <rect x="6" y="22" width="328" height="62" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="36" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">先算这笔账：平均每次 0.003 元</text>
      <text x="14" y="51" font-size="8.5" fill="var(--fig-text)">5000 万次 → 15 万元/月；70% 重复或相似 = 3500 万次</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">全命中可省 10.5 万/月；按 50~70% 有效率也能省 5~7 万/月</text>
      <text x="14" y="77" font-size="8.5" fill="var(--fig-text)">剩下 30% 里约一半是简单问题 → 换小模型再省约 1.5 万/月</text>

      <text x="6" y="100" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">手段 A（正解）：① 语义缓存（收益最大） + ② 模型分级路由</text>
      <rect x="6" y="108" width="70" height="38" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="123" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 请求</text>
      <text x="14" y="137" font-size="8.5" fill="var(--fig-text)">用户问题</text>
      <path d="M76 127 H90" stroke="var(--fig-muted)" stroke-width="1.3" fill="none" marker-end="url(#arr-13091)" />
      <rect x="90" y="108" width="118" height="38" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="98" y="122" font-size="8.5" fill="var(--fig-text)">② embed + 向量检索</text>
      <text x="98" y="135" font-size="8.5" fill="var(--fig-text)">相似度 &gt; 0.95 ?</text>
      <path d="M208 127 H222" stroke="var(--fig-muted)" stroke-width="1.3" fill="none" marker-end="url(#arr-13091)" />
      <rect x="222" y="108" width="112" height="38" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="230" y="122" font-size="8.5" fill="var(--fig-text)">③ 命中 → 返回缓存</text>
      <text x="230" y="135" font-size="8.5" fill="var(--fig-text)">未命中 → 调 LLM 后写回</text>

      <rect x="6" y="154" width="328" height="44" rx="5" fill="var(--fig-node-c)" opacity=".08" />
      <text x="14" y="168" font-size="8.5" fill="var(--fig-text)">缓存要点：阈值别低（&lt;0.85 易答非所问）· 只缓存事实型 · 设 TTL</text>
      <text x="14" y="180" font-size="8.5" fill="var(--fig-text)">向量比存原文省空间；不缓存个性化回答，避免答非所问</text>
      <text x="14" y="192" font-size="8.5" fill="var(--fig-text)">路由：小模型先答、置信度低再升级（级联）；或规则 / 分类器预判难度</text>

      <text x="6" y="216" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 模型分级：按难度路由，简单问题别用大模型</text>
      <rect x="6" y="222" width="104" height="34" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="236" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">简单 → 小模型</text>
      <text x="14" y="249" font-size="8.5" fill="var(--fig-text)">1/20 价 · 分类抽取</text>
      <rect x="118" y="222" width="104" height="34" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="126" y="236" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">中等 → 中模型</text>
      <text x="126" y="249" font-size="8.5" fill="var(--fig-text)">1/3 价 · 总结改写</text>
      <rect x="230" y="222" width="104" height="34" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="238" y="236" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">复杂 → 大模型</text>
      <text x="238" y="249" font-size="8.5" fill="var(--fig-text)">全价 · 多步推理</text>

      <text x="6" y="274" font-size="8.5" font-weight="700" fill="#e5484d">其他选项为什么不是最优（B / D / C）</text>
      <rect x="6" y="280" width="328" height="64" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="294" font-size="8.5" fill="var(--fig-text)">B 压缩输入输出：方向对，但最多省 ~30%，还伤质量 → 排在 A 之后</text>
      <text x="14" y="307" font-size="8.5" fill="var(--fig-text)">D 谈框架协议：只拿 10~30% 折扣且要长期承诺；先减用量再谈筹码更强</text>
      <text x="14" y="320" font-size="8.5" fill="var(--fig-text)">C 自建开源：量大且稳定才可行；GPU + 人力约 6 万/月，效果与运维是门槛</text>
      <text x="14" y="333" font-size="8.5" fill="var(--fig-text)">本质：A 是「减用量」；B / C / D 要么省得少，要么门槛高或锁承诺</text>

      <text x="6" y="362" font-size="8.5" fill="var(--fig-muted)">优化顺序：拆成本 → 语义缓存 → 模型分级 → Prompt 精简 → 谈折扣 → 评估自建</text>
      <text x="6" y="374" font-size="8.5" fill="var(--fig-muted)">易漏成本：失败重试也计费（5~10%）· 调试调生产 API · 长对话累积 · embedding</text>

      <defs>
        <marker id="arr-13091" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>
    </svg>
    <figcaption>70% 重复先走语义缓存、简单问题路由小模型；压缩 token 与谈折扣只是次优</figcaption>
  </figure>
</template>
