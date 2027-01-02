<script setup>
/**
 * 自动化处置的完整流程与熔断点（题 15543）。
 *
 * 核心洞察：自动化的风险不在「执行」，而在「判定该不该执行」——
 * 前置检查、速率限制、失败熔断三道闸门缺一不可。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 278" role="img" aria-label="自动化处置流程：检测信号后判定是否可自愈，再过前置检查与速率检查，执行最小范围操作，60 秒内验证，成功则记录失败则熔断报警">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">风险不在执行，而在「判定该不该执行」—— 三道闸门缺一不可</text>

      <rect x="106" y="22" width="128" height="22" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="170" y="37" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">检测：明确可判定的信号</text>

      <path d="M170 44 L170 54" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="86" y="56" width="168" height="22" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="170" y="71" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">判定：是否属于可自愈类型</text>

      <path d="M170 78 L170 88" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="76" y="90" width="188" height="22" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="170" y="105" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">闸门一：前置检查（5 项条件）</text>

      <path d="M170 112 L170 122" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="76" y="124" width="188" height="22" rx="5" fill="var(--fig-node-b)" opacity=".14" />
      <text x="170" y="139" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">闸门二：速率检查（是否超限）</text>

      <path d="M170 146 L170 156" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="96" y="158" width="148" height="22" rx="5" fill="var(--fig-node-c)" opacity=".14" />
      <text x="170" y="173" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">执行：最小影响范围</text>

      <path d="M170 180 L170 190" fill="none" stroke="var(--fig-stroke)" stroke-width="1.2" />

      <rect x="96" y="192" width="148" height="22" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="170" y="207" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">验证：60 秒内看是否改善</text>

      <path d="M126 214 L86 236" fill="none" stroke="var(--fig-stroke)" stroke-width="1.1" />
      <path d="M214 214 L254 236" fill="none" stroke="#e5484d" stroke-width="1.1" />

      <rect x="20" y="238" width="120" height="26" rx="5" fill="var(--fig-node-a)" opacity=".14" />
      <text x="28" y="248" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">成功且改善 → 记录</text>
      <text x="28" y="259" font-size="8.5" fill="var(--fig-text)">沉淀成可复用的处置记录</text>

      <rect x="200" y="238" width="120" height="26" rx="5" fill="#e5484d" opacity=".12" />
      <text x="208" y="248" font-size="8.5" font-weight="700" fill="#e5484d">失败 → 闸门三熔断</text>
      <text x="208" y="259" font-size="8.5" fill="var(--fig-text)">停手 + 告警，转人工</text>
    </svg>
    <figcaption>前置检查、速率限制、失败熔断三道闸门；判定环节比执行环节更值得花心思</figcaption>
  </figure>
</template>
