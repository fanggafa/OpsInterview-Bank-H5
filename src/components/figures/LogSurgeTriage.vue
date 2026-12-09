<script setup>
/**
 * 日志暴涨的止血决策树（题 14056）。
 *
 * 核心洞察：磁盘快满时**先止血再查根因** —— 但止血手段要按「代价」排序，
 * 而且删日志前必须确认「中心存储已经有了」，否则删掉的是故障证据。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 372"
      role="img"
      aria-label="日志暴涨止血决策树：先判磁盘水位，>90% 立即扩容或降采集量，<90% 走按服务降级；止血后再按四个高频原因定位"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">先止血，再查因 —— 顺序错了会把证据删掉</text>

      <!-- 起点 -->
      <rect x="110" y="20" width="120" height="30" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="110" y="20" width="120" height="30" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1.2" />
      <text x="122" y="39" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">日志暴涨 / 磁盘告警</text>

      <path d="M170 50 L170 62" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" />
      <path d="M170 62 L170 68" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrLogTree)" />
      <defs>
        <marker id="arrLogTree" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <!-- 判断点 -->
      <rect x="96" y="68" width="148" height="26" rx="13" fill="var(--fig-node-c)" opacity=".16" />
      <rect x="96" y="68" width="148" height="26" rx="13" fill="none" stroke="var(--fig-node-c)" stroke-width="1.2" />
      <text x="108" y="85" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">磁盘水位 &gt; 90%？</text>

      <!-- 左分支：是 → 紧急止血 -->
      <path d="M96 81 L30 81 L30 100" stroke="#e5484d" stroke-width="1.2" fill="none" />
      <text x="46" y="76" font-size="7" font-weight="700" fill="#e5484d">是</text>

      <rect x="6" y="102" width="152" height="76" rx="4" fill="#e5484d" opacity=".09" />
      <rect x="6" y="102" width="152" height="76" rx="4" fill="none" stroke="#e5484d" stroke-width="1" />
      <text x="12" y="116" font-size="7.5" font-weight="700" fill="#e5484d">立即止血（5 分钟内）</text>
      <text x="12" y="130" font-size="7" fill="var(--fig-text)">① 扩容日志盘 / 挂新盘</text>
      <text x="12" y="142" font-size="7" fill="var(--fig-text)">② 采集端丢弃 DEBUG/INFO</text>
      <text x="12" y="154" font-size="7" fill="var(--fig-text)">③ 删最老的日志（先确认已同步）</text>
      <text x="12" y="168" font-size="7" font-weight="700" fill="#e5484d">⚠ 不能删掉未同步的</text>

      <!-- 右分支：否 → 精准降级 -->
      <path d="M244 81 L310 81 L310 100" stroke="var(--fig-node-b)" stroke-width="1.2" fill="none" />
      <text x="266" y="76" font-size="7" font-weight="700" fill="var(--fig-node-b)">否</text>

      <rect x="182" y="102" width="152" height="76" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <rect x="182" y="102" width="152" height="76" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="188" y="116" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">有时间做精准处理</text>
      <text x="188" y="130" font-size="7" fill="var(--fig-text)">① 找出「谁在写」</text>
      <text x="188" y="142" font-size="7" fill="var(--fig-text)">   du -sh /var/log/* | sort -rh</text>
      <text x="188" y="154" font-size="7" fill="var(--fig-text)">② 只降那个服务的级别</text>
      <text x="188" y="168" font-size="7" fill="var(--fig-muted)">避免影响其他服务的排查能力</text>

      <!-- 汇合 -->
      <path d="M82 178 L82 192 L170 192" stroke="var(--fig-muted)" stroke-width="1" fill="none" />
      <path d="M258 178 L258 192 L170 192" stroke="var(--fig-muted)" stroke-width="1" fill="none" />
      <path d="M170 192 L170 204" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arrLogTree)" />

      <!-- 第二阶段：定位 -->
      <text x="6" y="220" font-size="8.5" font-weight="700" fill="var(--fig-text)">止血后：按四个高频原因定位</text>

      <rect x="6" y="228" width="160" height="46" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="12" y="242" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">① 错误循环刷屏</text>
      <text x="12" y="254" font-size="7" fill="var(--fig-text)">同一异常重复百万次</text>
      <text x="12" y="266" font-size="7" fill="var(--fig-muted)">验证：grep -c \"某错误\" x.log</text>

      <rect x="174" y="228" width="160" height="46" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="180" y="242" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">② 级别被误调</text>
      <text x="180" y="254" font-size="7" fill="var(--fig-text)">DEBUG 被打开忘了关</text>
      <text x="180" y="266" font-size="7" fill="var(--fig-muted)">验证：查最近配置变更</text>

      <rect x="6" y="280" width="160" height="46" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="12" y="294" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">③ 请求量真实上涨</text>
      <text x="12" y="306" font-size="7" fill="var(--fig-text)">各服务等比例增长</text>
      <text x="12" y="318" font-size="7" fill="var(--fig-muted)">验证：对比 QPS 指标</text>

      <rect x="174" y="280" width="160" height="46" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="180" y="294" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">④ 单条日志带大对象</text>
      <text x="180" y="306" font-size="7" fill="var(--fig-text)">一条几 MB（如 request.body）</text>
      <text x="180" y="318" font-size="7" fill="var(--fig-muted)">验证：awk '{print length($0)}'</text>

      <!-- 治本 -->
      <text x="6" y="344" font-size="8" font-weight="700" fill="var(--fig-node-b)">治本：错误限流（同错误只记第一次+计数）· 结构化裁剪 · 水位告警设 70%</text>
      <text x="6" y="360" font-size="7.5" fill="var(--fig-muted)">复盘必问：为什么告警没提前发现？保留期 30 天真有必要吗？</text>
    </svg>
    <figcaption>
      磁盘快满时先止血 —— 但删日志前必须确认中心存储已有副本，<br />
      否则删掉的正是排查故障需要的证据。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
