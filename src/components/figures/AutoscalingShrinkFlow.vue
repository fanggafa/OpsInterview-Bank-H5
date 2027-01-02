<script setup>
/**
 * 弹性伸缩的安全配置与缩容摘流（题 7030）。
 *
 * 核心洞察：坑集中在「缩容」和「触发条件」上 ——
 * 缩容不优雅摘流是最高频的弹性伸缩事故点。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 268" role="img" aria-label="弹性伸缩四个必配参数：minSize、maxSize、desiredCapacity、cooldown；缩容四步优雅摘流：从 SLB 摘除、等 drain、查活跃连接、再销毁">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">坑集中在缩容和触发条件上，不是扩容上</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">四个必须配的参数</text>

      <rect x="6" y="38" width="328" height="42" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">minSize ≥ 2（挂一台还有一台）｜ maxSize 20（防成本失控）</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">desiredCapacity 4（常态台数）｜ cooldown 300 秒</text>
      <text x="14" y="75" font-size="8.5" fill="var(--fig-node-a)">没有 cooldown，指标一抖就反复扩缩</text>

      <text x="6" y="90" font-size="8.5" font-weight="700" fill="#e5484d">缩容必须先优雅摘流（最高频事故点）</text>

      <rect x="6" y="94" width="76" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="44" y="111" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">① 从 SLB 摘除</text>

      <rect x="88" y="94" width="76" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="126" y="111" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">② 等 60 秒 drain</text>

      <rect x="170" y="94" width="76" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="208" y="111" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">③ 查无活跃连接</text>

      <rect x="252" y="94" width="76" height="26" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="290" y="111" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">④ 才是销毁</text>

      <path d="M82 107 L88 107" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />
      <path d="M164 107 L170 107" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />
      <path d="M246 107 L252 107" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <text x="6" y="138" font-size="8.5" font-weight="700" fill="var(--fig-text)">触发条件的四个建议</text>

      <rect x="6" y="144" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="158" font-size="8.5" fill="var(--fig-text)">① 多指标组合：只看 CPU，内存型应用永远不扩</text>

      <rect x="6" y="166" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="180" font-size="8.5" fill="var(--fig-text)">② 扩早缩晚：扩 CPU &gt; 60%，缩 CPU &lt; 20%，阈值留间隔</text>

      <rect x="6" y="188" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="202" font-size="8.5" fill="var(--fig-text)">③ 定时 + 弹性结合：已知高峰用定时，比弹性更快更稳</text>

      <rect x="6" y="210" width="328" height="20" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="224" font-size="8.5" fill="var(--fig-text)">④ 扩容要有预热：新实例先预热再加权重，否则被打挂</text>

      <rect x="6" y="238" width="328" height="22" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="253" font-size="8.5" fill="var(--fig-text)">五个高频坑：minSize 0 ｜ 无 maxSize ｜ 无 cooldown ｜ 不摘流 ｜ 不预热</text>
    </svg>
    <figcaption>min≥2、有上限、有冷却、缩容先摘流、扩容先预热，少一条就会出事故</figcaption>
  </figure>
</template>
