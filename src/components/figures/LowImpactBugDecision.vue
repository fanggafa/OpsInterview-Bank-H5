<script setup>
/**
 * 「1% 用户的 bug 要不要修」的决策树（题 12062）。
 *
 * 核心洞察：不能只看影响比例。真正决定优先级的是三个问题的组合：
 * 影响的是谁、有没有绕行方案、修复本身的风险有多大。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 348"
      role="img"
      aria-label="1% 用户 bug 的修不修决策树：按影响对象（付费/VIP）、是否有绕行、修复风险三个问题分流，得出四种处置"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">不能只看 1% 这个数字 —— 要看「是谁」和「有没有退路」</text>

      <!-- 起点 -->
      <rect x="106" y="20" width="128" height="28" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="106" y="20" width="128" height="28" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="118" y="38" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">发现影响 1% 用户的 bug</text>

      <path d="M170 48 L170 60" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrBug)" />
      <defs>
        <marker id="arrBug" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <!-- 问题 1 -->
      <rect x="86" y="62" width="168" height="30" rx="15" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="86" y="62" width="168" height="30" rx="15" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="96" y="81" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">① 影响的是付费/VIP 用户吗？</text>

      <!-- 是 → 左 -->
      <path d="M86 77 L36 77 L36 100" stroke="#e5484d" stroke-width="1.2" fill="none" />
      <text x="48" y="72" font-size="7" font-weight="700" fill="#e5484d">是</text>

      <rect x="6" y="102" width="120" height="44" rx="3" fill="#e5484d" opacity=".12" />
      <text x="12" y="116" font-size="7.5" font-weight="700" fill="#e5484d">立刻修（P1）</text>
      <text x="12" y="129" font-size="7" fill="var(--fig-text)">付费用户受影响</text>
      <text x="12" y="141" font-size="7" fill="var(--fig-text)">有流失风险</text>

      <!-- 否 → 下 -->
      <path d="M170 92 L170 108" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrBug)" />
      <text x="176" y="104" font-size="7" font-weight="700" fill="var(--fig-muted)">否</text>

      <!-- 问题 2 -->
      <rect x="86" y="110" width="168" height="30" rx="15" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="86" y="110" width="168" height="30" rx="15" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="96" y="129" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">② 用户有绕行方案吗？</text>

      <!-- 有 → 右 -->
      <path d="M254 125 L304 125 L304 148" stroke="var(--fig-node-b)" stroke-width="1.2" fill="none" />
      <text x="266" y="120" font-size="7" font-weight="700" fill="var(--fig-node-b)">有</text>

      <rect x="214" y="150" width="120" height="44" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="220" y="164" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">排期修（P2）</text>
      <text x="220" y="177" font-size="7" fill="var(--fig-text)">可绕过，不阻塞</text>
      <text x="220" y="189" font-size="7" fill="var(--fig-text)">但要告知客服话术</text>

      <!-- 无 → 下 -->
      <path d="M170 140 L170 156" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrBug)" />
      <text x="176" y="152" font-size="7" font-weight="700" fill="var(--fig-muted)">无</text>

      <!-- 问题 3 -->
      <rect x="86" y="158" width="168" height="30" rx="15" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="86" y="158" width="168" height="30" rx="15" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="96" y="177" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">③ 修复本身风险高吗？</text>

      <!-- 低 → 左 -->
      <path d="M86 173 L36 173 L36 196" stroke="var(--fig-node-a)" stroke-width="1.2" fill="none" />
      <text x="48" y="168" font-size="7" font-weight="700" fill="var(--fig-node-a)">低</text>

      <rect x="6" y="198" width="120" height="44" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="12" y="212" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">尽快修（P1.5）</text>
      <text x="12" y="225" font-size="7" fill="var(--fig-text)">改动小、可回滚</text>
      <text x="12" y="237" font-size="7" fill="var(--fig-text)">无绕行就该修</text>

      <!-- 高 → 死区 -->
      <path d="M170 188 L170 204" stroke="#e5484d" stroke-width="1.2" fill="none" marker-end="url(#arrBug)" />
      <text x="176" y="200" font-size="7" font-weight="700" fill="#e5484d">高</text>

      <rect x="86" y="206" width="168" height="44" rx="3" fill="#e5484d" opacity=".1" />
      <text x="92" y="220" font-size="7.5" font-weight="700" fill="#e5484d">先做「可绕过」再做修复</text>
      <text x="92" y="233" font-size="7" fill="var(--fig-text)">临时降级 / 隐藏入口 / 客服话术</text>
      <text x="92" y="245" font-size="7" fill="var(--fig-node-c)">→ 把它变成问题 ② 的「有绕行」</text>

      <!-- 三个必问 -->
      <text x="6" y="274" font-size="8.5" font-weight="700" fill="var(--fig-text)">决策前必问的三个数字</text>

      <rect x="6" y="282" width="106" height="34" rx="3" fill="var(--fig-muted)" opacity=".1" />
      <text x="12" y="295" font-size="7" font-weight="700" fill="var(--fig-text)">影响面</text>
      <text x="12" y="307" font-size="7" fill="var(--fig-muted)">1% 是用户数还是订单数？</text>

      <rect x="117" y="282" width="106" height="34" rx="3" fill="var(--fig-muted)" opacity=".1" />
      <text x="123" y="295" font-size="7" font-weight="700" fill="var(--fig-text)">损失</text>
      <text x="123" y="307" font-size="7" fill="var(--fig-muted)">是阻断还是体验变差？</text>

      <rect x="228" y="282" width="106" height="34" rx="3" fill="var(--fig-muted)" opacity=".1" />
      <text x="234" y="295" font-size="7" font-weight="700" fill="var(--fig-text)">修复风险</text>
      <text x="234" y="307" font-size="7" fill="var(--fig-muted)">改动能回滚吗？</text>

      <!-- 底线 -->
      <rect x="6" y="324" width="328" height="20" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="338" font-size="7.5" fill="var(--fig-node-c)">最忌讳的回答：「只有 1%，先不管」—— 要说出判断依据，而不是凭数字大小</text>
    </svg>
    <figcaption>
      1% 不是决策依据。真正决定优先级的是：影响的是谁（付费/VIP？）、有没有退路（能绕开？）、修起来风险多大。<br />
      三者都不利时，先创造「绕行」把它降级，而不是硬修。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
