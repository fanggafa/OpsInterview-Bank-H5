<script setup>
/**
 * 可观测性治理的三阶段与量化指标（题 14059）。
 *
 * 核心洞察：治理不是「砍成本」一件事。三个阶段分别解决「成本、规范、价值」，
 * 每个阶段有明确的量化目标，否则会被当成"平台团队在削减我们的工具"。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label="可观测性治理三阶段：快速见效（砍成本）→建立规范（元数据与检查清单）→从数据到回答业务问题；各阶段含量化目标"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三阶段：先省钱（建立信任）→ 定规范 → 创造价值</text>

      <!-- 阶段 0 -->
      <rect x="6" y="20" width="328" height="42" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <rect x="6" y="20" width="328" height="42" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="13" y="35" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">阶段零 · 现状盘点（1–2 周）：先算清三笔账</text>
      <text x="13" y="48" font-size="7" fill="var(--fig-text)">成本账（各类数据月成本 + 分团队）· 使用账（仪表盘/告警访问次数）· 质量账（标签规范率抽样）</text>

      <path d="M170 62 L170 72" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrGov)" />
      <defs>
        <marker id="arrGov" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <!-- 阶段 1 -->
      <rect x="6" y="76" width="328" height="80" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="6" y="76" width="328" height="80" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="13" y="91" font-size="8" font-weight="700" fill="var(--fig-node-a)">① 快速见效（1 个月）：砍掉明显无效的部分</text>

      <text x="13" y="106" font-size="7" fill="var(--fig-text)">· 三月零访问的仪表盘 → 归档（不删）</text>
      <text x="13" y="118" font-size="7" fill="var(--fig-text)">· 三月零触发的告警 → 删除（说明阈值不合理）</text>
      <text x="13" y="130" font-size="7" fill="var(--fig-text)">· 日志生产默认 INFO，DEBUG 仅临时开（24h 自动回滚）</text>
      <text x="13" y="142" font-size="7" fill="var(--fig-text)">· 保留期从 30 天 → 7 天（先确认最近 7 天查询占比）</text>
      <text x="220" y="106" font-size="7" font-weight="700" fill="var(--fig-node-a)">量化目标：</text>
      <text x="220" y="118" font-size="7" fill="var(--fig-text)">日志量 ↓50%</text>
      <text x="220" y="130" font-size="7" fill="var(--fig-text)">series ↓30%</text>
      <text x="220" y="142" font-size="7" fill="var(--fig-text)">月成本 ↓30%</text>

      <path d="M170 156 L170 166" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrGov)" />

      <!-- 阶段 2 -->
      <rect x="6" y="170" width="328" height="76" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <rect x="6" y="170" width="328" height="76" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1.2" />
      <text x="13" y="185" font-size="8" font-weight="700" fill="var(--fig-node-b)">② 建立规范（2–3 个月）：防成本反弹</text>

      <text x="13" y="200" font-size="7" fill="var(--fig-text)">· 强制标签：service / team / env（采集侧注入）</text>
      <text x="13" y="212" font-size="7" fill="var(--fig-text)">· 命名规范：指标 subsystem_metric_unit</text>
      <text x="13" y="224" font-size="7" fill="var(--fig-text)">· 新服务接入检查清单（标签 / SLO / 基数）</text>
      <text x="238" y="200" font-size="7" font-weight="700" fill="var(--fig-node-b)">量化目标：</text>
      <text x="238" y="212" font-size="7" fill="var(--fig-text)">达标率 100%</text>
      <text x="238" y="224" font-size="7" fill="var(--fig-text)">规范率 &gt;95%</text>

      <path d="M170 246 L170 256" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrGov)" />

      <!-- 阶段 3 -->
      <rect x="6" y="260" width="328" height="72" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <rect x="6" y="260" width="328" height="72" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="13" y="275" font-size="8" font-weight="700" fill="var(--fig-node-c)">③ 从「有数据」到「能回答」（持续）：这才是价值所在</text>

      <text x="13" y="290" font-size="7" fill="var(--fig-text)">✗ 旧问题：「CPU 使用率多少？」</text>
      <text x="13" y="302" font-size="7" font-weight="700" fill="var(--fig-node-c)">✓ 新问题：「新用户从注册到首单，每步转化率和耗时？」</text>
      <text x="13" y="314" font-size="7" fill="var(--fig-text)">· 三支柱联动（指标→链路→日志一键跳转）· 黄金路径看板</text>
      <text x="13" y="326" font-size="7" fill="var(--fig-text)">· 每季度「假装故障」演练，暴露盲区就补埋点</text>
      <text x="220" y="290" font-size="7" font-weight="700" fill="var(--fig-node-c)">量化目标：</text>
      <text x="220" y="302" font-size="7" fill="var(--fig-text)">MTTD &lt; 5 分钟</text>
      <text x="220" y="314" font-size="7" fill="var(--fig-text)">MTTR ↓30%</text>
      <text x="220" y="326" font-size="7" fill="var(--fig-text)">告警准确率 &gt;80%</text>
    </svg>
    <figcaption>
      治理的顺序很重要：先砍成本建立信任，再定规范防反弹，最后才谈「用数据回答业务问题」。<br />
      每阶段都要有量化目标，否则无法证明有效、很快会失去支持。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
