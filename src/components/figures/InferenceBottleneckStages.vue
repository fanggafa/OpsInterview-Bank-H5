<script setup>
/**
 * 大模型推理的瓶颈在哪、怎么优化（题 13024）。
 *
 * 核心洞察：分两阶段看 —— prefill 吃算力，decode 吃显存带宽；
 * 所以优化 decode 要减少数据搬运（量化、批处理），而不是盲目加算力。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 376" role="img" aria-label="大模型推理两阶段：prefill 一次算完 prompt 注意力，瓶颈是算力 FLOPS，优化看 TTFT；decode 逐 token 生成，瓶颈是显存带宽，看输出 tokens/s；四个主要瓶颈与对策：显存容量、显存带宽、KV Cache 膨胀、调度效率；五个手段：量化、连续批处理、控制上下文、vLLM 或 SGLang、投机解码；排查顺序 TTFT、tokens per second、显存与 KV、排队深度">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">推理分两阶段：prefill 是算力瓶颈，decode 是显存带宽瓶颈</text>

      <rect x="6" y="24" width="160" height="94" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">prefill（处理输入）</text>
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">一次算完整个 prompt 的注意力</text>
      <text x="14" y="64" font-size="7.5" fill="var(--fig-node-a)">瓶颈：算力（FLOPS）</text>
      <text x="14" y="76" font-size="7.5" fill="var(--fig-text)">长 prompt 慢 → 算力不足</text>
      <text x="14" y="88" font-size="7.5" fill="var(--fig-text)">优化：更好的框架 / 限制长度</text>
      <text x="14" y="100" font-size="7.5" fill="var(--fig-text)">首 token 延迟看 TTFT</text>
      <text x="14" y="112" font-size="7.5" fill="var(--fig-muted)">量化、减长度也受益</text>

      <rect x="174" y="24" width="160" height="94" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="182" y="38" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">decode（生成输出）</text>
      <text x="182" y="52" font-size="7.5" fill="var(--fig-text)">逐个 token 生成（自回归）</text>
      <text x="182" y="64" font-size="7.5" fill="var(--fig-node-b)">瓶颈：显存带宽（逐 token 搬权重 / KV）</text>
      <text x="182" y="76" font-size="7.5" fill="var(--fig-text)">输出 tokens/s 上不去 → 带宽不够</text>
      <text x="182" y="88" font-size="7.5" fill="var(--fig-text)">优化：量化 / 更大 batch / 更快的卡</text>
      <text x="182" y="100" font-size="7.5" fill="var(--fig-text)">GPU 利用率不高也可能是带宽到顶</text>
      <text x="182" y="112" font-size="7.5" fill="var(--fig-muted)">加算力解决不了「等搬数据」</text>

      <text x="6" y="142" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">四个主要瓶颈与对策</text>
      <rect x="6" y="148" width="328" height="18" rx="3" fill="var(--fig-node-c)" opacity=".08" />
      <text x="14" y="160" font-size="7.5" fill="var(--fig-text)">显存容量：装不下 / 并发上不去 → 量化、减 max-model-len、多卡</text>
      <rect x="6" y="168" width="328" height="18" rx="3" fill="var(--fig-node-c)" opacity=".08" />
      <text x="14" y="180" font-size="7.5" fill="var(--fig-text)">显存带宽：输出 token/s 低 → 量化（少读字节）、更快卡、批处理</text>
      <rect x="6" y="188" width="328" height="18" rx="3" fill="var(--fig-node-c)" opacity=".08" />
      <text x="14" y="200" font-size="7.5" fill="var(--fig-text)">KV Cache 膨胀：长上下文 / 高并发 OOM → PagedAttention、限并发</text>
      <rect x="6" y="208" width="328" height="18" rx="3" fill="var(--fig-node-c)" opacity=".08" />
      <text x="14" y="220" font-size="7.5" fill="var(--fig-text)">调度效率：GPU 空转等请求 → 连续批处理、合理 max-num-seqs</text>

      <text x="6" y="246" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">最有效的五个手段（按性价比）</text>
      <rect x="6" y="252" width="328" height="64" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="266" font-size="7.5" fill="var(--fig-text)">① 量化 INT8 / INT4：减少要读的字节数，decode 变快</text>
      <text x="14" y="279" font-size="7.5" fill="var(--fig-text)">② 提高批大小（continuous batching）：把等带宽的时间填满</text>
      <text x="14" y="292" font-size="7.5" fill="var(--fig-text)">③ 控制上下文长度：prefill 与 KV 都受益　④ 用 vLLM / SGLang 而非自研</text>
      <text x="14" y="305" font-size="7.5" fill="var(--fig-text)">⑤ 投机解码：小模型草稿 + 大模型校验，提速但增显存</text>

      <text x="6" y="332" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">排查顺序：先定哪一阶段受限，再选手段</text>
      <rect x="6" y="338" width="328" height="32" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="351" font-size="7.5" fill="var(--fig-text)">① 看 TTFT：判断 prefill 是否慢　② 看输出 tokens/s：判断 decode 是否受限</text>
      <text x="14" y="364" font-size="7.5" fill="var(--fig-text)">③ 看显存占用与 KV Cache：容量够不够　④ 看排队深度：是否调度 / 并发问题</text>
    </svg>
    <figcaption>prefill 吃算力、decode 吃显存带宽：先看 TTFT 与 tokens/s 分流，再量化与批处理</figcaption>
  </figure>
</template>
