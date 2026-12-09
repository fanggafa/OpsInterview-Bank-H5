<script setup>
/**
 * 故障应急响应的五阶段流程（题 14521）。
 *
 * 核心洞察：每个阶段都有**明确的产出物**，没有产出物就意味着这个阶段白做。
 * 最容易断的是「定级后没人接手」和「恢复后没人复盘」两处。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 356"
      role="img"
      aria-label="故障应急响应五阶段：触发→定级→止损→恢复→复盘，每阶段有明确产出物与责任人；两处最易断裂"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">每阶段必须有产出物 —— 没有产出物就等于白做</text>

      <!-- 阶段 1 -->
      <rect x="6" y="22" width="70" height="52" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="6" y="22" width="70" height="52" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="12" y="36" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">① 触发</text>
      <text x="12" y="48" font-size="7" fill="var(--fig-text)">告警 / 客诉</text>
      <text x="12" y="60" font-size="7" fill="var(--fig-muted)">产出：</text>
      <text x="12" y="70" font-size="7" fill="var(--fig-text)">故障单</text>

      <path d="M76 48 L86 48" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrIcr)" />
      <defs>
        <marker id="arrIcr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <!-- 阶段 2 -->
      <rect x="90" y="22" width="70" height="52" rx="4" fill="var(--fig-node-b)" opacity=".16" />
      <rect x="90" y="22" width="70" height="52" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="96" y="36" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">② 定级</text>
      <text x="96" y="48" font-size="7" fill="var(--fig-text)">P0/P1/P2</text>
      <text x="96" y="60" font-size="7" fill="var(--fig-muted)">产出：</text>
      <text x="96" y="70" font-size="7" fill="var(--fig-text)">影响面 + IC</text>

      <path d="M160 48 L170 48" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrIcr)" />

      <!-- 阶段 3 -->
      <rect x="174" y="22" width="70" height="52" rx="4" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="174" y="22" width="70" height="52" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="180" y="36" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">③ 止损</text>
      <text x="180" y="48" font-size="7" fill="var(--fig-text)">回滚/切流</text>
      <text x="180" y="60" font-size="7" fill="var(--fig-muted)">产出：</text>
      <text x="180" y="70" font-size="7" fill="var(--fig-text)">操作记录</text>

      <path d="M244 48 L254 48" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrIcr)" />

      <!-- 阶段 4 -->
      <rect x="258" y="22" width="76" height="52" rx="4" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="258" y="22" width="76" height="52" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="264" y="36" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">④ 恢复</text>
      <text x="264" y="48" font-size="7" fill="var(--fig-text)">验证指标</text>
      <text x="264" y="60" font-size="7" fill="var(--fig-muted)">产出：</text>
      <text x="264" y="70" font-size="7" fill="var(--fig-text)">恢复确认</text>

      <!-- 阶段 5（下一行） -->
      <path d="M296 74 L296 88 L166 88 L166 100" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrIcr)" />

      <rect x="96" y="102" width="140" height="46" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <rect x="96" y="102" width="140" height="46" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="104" y="116" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">⑤ 复盘（48 小时内）</text>
      <text x="104" y="128" font-size="7" fill="var(--fig-text)">时间线 + 根因 + 改进项</text>
      <text x="104" y="140" font-size="7" font-weight="700" fill="var(--fig-node-a)">产出：有 owner 和日期的行动项</text>

      <!-- 两处断裂 -->
      <text x="6" y="170" font-size="8.5" font-weight="700" fill="#e5484d">两处最容易断裂的地方</text>

      <rect x="6" y="178" width="160" height="58" rx="3" fill="#e5484d" opacity=".09" />
      <text x="12" y="192" font-size="7.5" font-weight="700" fill="#e5484d">✗ 断点 1：定级后没人接手</text>
      <text x="12" y="204" font-size="7" fill="var(--fig-text)">「已经升级到 P0 了」</text>
      <text x="12" y="216" font-size="7" fill="var(--fig-text)">但没指定 IC → 各团队都在等</text>
      <text x="12" y="228" font-size="7" fill="var(--fig-muted)">→ 定级时同步指定负责人</text>

      <rect x="174" y="178" width="160" height="58" rx="3" fill="#e5484d" opacity=".09" />
      <text x="180" y="192" font-size="7.5" font-weight="700" fill="#e5484d">✗ 断点 2：恢复后没人复盘</text>
      <text x="180" y="204" font-size="7" fill="var(--fig-text)">「恢复了，散了」</text>
      <text x="180" y="216" font-size="7" fill="var(--fig-text)">同一个根因下个月再来一次</text>
      <text x="180" y="228" font-size="7" fill="var(--fig-muted)">→ 恢复当场约定复盘时间</text>

      <!-- 三个角色的持续职责 -->
      <text x="6" y="256" font-size="8.5" font-weight="700" fill="var(--fig-text)">三个角色贯穿全流程</text>

      <rect x="6" y="264" width="106" height="44" rx="3" fill="var(--fig-node-b)" opacity=".1" />
      <text x="12" y="278" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">IC 指挥</text>
      <text x="12" y="290" font-size="7" fill="var(--fig-text)">定优先级 · 拍板</text>
      <text x="12" y="301" font-size="7" fill="var(--fig-muted)">不亲自排查</text>

      <rect x="117" y="264" width="106" height="44" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="123" y="278" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">TL 技术</text>
      <text x="123" y="290" font-size="7" fill="var(--fig-text)">带人定位 · 定方案</text>
      <text x="123" y="301" font-size="7" fill="var(--fig-muted)">对技术结论负责</text>

      <rect x="228" y="264" width="106" height="44" rx="3" fill="var(--fig-node-a)" opacity=".1" />
      <text x="234" y="278" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">CL 沟通</text>
      <text x="234" y="290" font-size="7" fill="var(--fig-text)">每 15 分钟同步</text>
      <text x="234" y="301" font-size="7" fill="var(--fig-muted)">不打断排查</text>

      <!-- 关键原则 -->
      <rect x="6" y="318" width="328" height="32" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="333" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">贯穿全流程的一条原则：止损优先于定位根因</text>
      <text x="14" y="345" font-size="7" fill="var(--fig-text)">先让用户能用（回滚/切流/降级），再花时间查为什么坏</text>
    </svg>
    <figcaption>
      五阶段各自的产出物：故障单 → 影响面+IC → 操作记录 → 恢复确认 → 有 owner 的行动项。<br />
      两个最常见的断点：定级后没指定负责人、恢复后没人推动复盘。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
