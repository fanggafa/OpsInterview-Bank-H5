<script setup>
/**
 * 开源模型与闭源模型的区别与选型（题 13007）。
 *
 * 核心洞察：核心差别不在能力高低，而在「谁能控制部署与数据边界」——
 * 选型从数据能否出域的硬约束开始问，再算成本、能力与定制需求。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 364" role="img" aria-label="开源模型与闭源模型对比：开源可私有化、数据不出域、前期 GPU 投入大、可微调量化、自运维、版本固定；闭源只能调 API、数据出域需评估合规、按 token 付费、参数由厂商开放、厂商 SLA、可能静默升级；选型四问：数据能否出企业、调用量大小、需要多强能力、是否深度定制；场景取舍与私有化人力成本">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">核心差别不在「能力高低」，而在「谁能控制部署与数据边界」</text>

      <rect x="6" y="24" width="160" height="118" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">开源模型（Llama / Qwen）</text>
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">可私有化部署在自己机房</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">数据不出企业（合规关键）</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">成本：前期 GPU 投入大，边际成本低</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">可控：可改参数、可微调、可量化</text>
      <text x="14" y="104" font-size="7.5" fill="var(--fig-text)">稳定：自己运维、自己负责</text>
      <text x="14" y="117" font-size="7.5" fill="var(--fig-text)">版本固定，行为稳定</text>
      <text x="14" y="131" font-size="7.5" fill="var(--fig-node-a)">→ 敏感数据 / 深度定制 / 量大</text>

      <rect x="174" y="24" width="160" height="118" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">闭源模型（GPT-4 / Claude）</text>
      <text x="182" y="52" font-size="7.5" fill="var(--fig-text)">只能调 API 或厂商托管</text>
      <text x="182" y="65" font-size="7.5" fill="var(--fig-text)">数据会出域，需评估合规</text>
      <text x="182" y="78" font-size="7.5" fill="var(--fig-text)">按 token 付费，用多少花多少</text>
      <text x="182" y="91" font-size="7.5" fill="var(--fig-text)">只能用厂商开放的参数</text>
      <text x="182" y="104" font-size="7.5" fill="var(--fig-text)">厂商 SLA，能力更强迭代快</text>
      <text x="182" y="117" font-size="7.5" fill="var(--fig-text)">厂商可能静默升级，行为变化</text>
      <text x="182" y="131" font-size="7.5" fill="var(--fig-node-b)">→ 复杂推理 / 量小 / 要快</text>

      <text x="6" y="164" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">选型四问：从硬约束问到成本与能力</text>
      <rect x="6" y="170" width="328" height="86" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="186" font-size="7.5" fill="var(--fig-text)">① 数据能不能出企业？不能 → 只能私有化（开源）</text>
      <text x="14" y="203" font-size="7.5" fill="var(--fig-text)">② 调用量多大？量大 → 私有化边际成本更低；量小 → API 更划算</text>
      <text x="14" y="220" font-size="7.5" fill="var(--fig-text)">③ 要多强的能力？复杂推理 / 长文本 → 闭源通常更好</text>
      <text x="14" y="237" font-size="7.5" fill="var(--fig-text)">④ 是否需要深度定制？要微调 / 可控解码 → 开源</text>

      <text x="6" y="278" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">运维视角：现实取舍与一个容易忽略的成本</text>
      <rect x="6" y="284" width="328" height="52" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="298" font-size="7.5" fill="var(--fig-text)">内部文档问答（敏感）→ 私有化开源 + RAG</text>
      <text x="14" y="311" font-size="7.5" fill="var(--fig-text)">代码补全 → 闭源或内网开源　｜　日志分析 → 先脱敏再调 API，否则私有化</text>
      <text x="14" y="324" font-size="7.5" fill="var(--fig-text)">对外产品 → 常混用：简单任务用小开源模型，复杂任务走闭源</text>

      <text x="6" y="352" font-size="7.5" fill="var(--fig-muted)">容易忽略的成本：私有化不止买卡 —— 升级、显存调优、并发压测、故障处理的人力常被低估</text>
    </svg>
    <figcaption>不在能力高低，而在部署与数据边界：四问定方向 —— 敏感先脱敏或私有化，量小优先 API</figcaption>
  </figure>
</template>
