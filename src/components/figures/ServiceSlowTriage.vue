<script setup>
/**
 * 服务变慢的排查与「系统问题 vs 业务问题」判据（题 12071）。
 *
 * 核心洞察：全部实例都慢几乎一定不是应用代码问题；
 * 最有力的判据是同一个请求换一台机器、换一份小数据，还慢不慢。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 288" role="img" aria-label="服务变慢四步：先画范围边界、分层测时间去向、排除系统指标、区分系统与业务；判据是换机器换小数据还慢不慢">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">变慢比宕机难查：没有报错，只能从范围倒推</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：先画范围，再查细节</text>

      <rect x="6" y="38" width="328" height="30" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">全部接口还是某几个？所有实例还是只有一台？</text>
      <text x="14" y="63" font-size="8.5" fill="var(--fig-node-a)">全部实例都慢，几乎一定不是应用代码问题</text>

      <text x="6" y="88" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：用 Nginx 两个字段把范围缩一半</text>

      <rect x="6" y="94" width="328" height="34" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="107" font-size="8.5" fill="var(--fig-text)">$request_time 总耗时（含 Nginx） vs $upstream_response_time 后端耗时</text>
      <text x="14" y="119" font-size="8.5" fill="var(--fig-node-b)">两个都大 = 后端慢；后者小前者大 = 慢在 Nginx 或客户端网络</text>

      <text x="6" y="144" font-size="8.5" font-weight="700" fill="var(--fig-text)">第三步：四个指标都正常时往哪里看</text>
      <rect x="6" y="150" width="328" height="22" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="165" font-size="8.5" fill="var(--fig-text)">连接池耗尽、锁等待、GC 停顿、DNS 解析慢、依赖超时重试</text>

      <text x="6" y="192" font-size="8.5" font-weight="700" fill="#e5484d">第四步：区分系统问题与业务问题</text>

      <rect x="6" y="198" width="160" height="40" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">系统问题</text>
      <text x="14" y="224" font-size="8.5" fill="var(--fig-text)">资源指标异常</text>
      <text x="14" y="234" font-size="8.5" fill="var(--fig-text)">该机器上所有服务都慢</text>

      <rect x="174" y="198" width="160" height="40" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="182" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">业务问题</text>
      <text x="182" y="224" font-size="8.5" fill="var(--fig-text)">资源指标通常正常</text>
      <text x="182" y="234" font-size="8.5" fill="var(--fig-text)">只在特定数据量下慢</text>

      <text x="6" y="256" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">最有力的判据：换变量重测</text>
      <text x="6" y="271" font-size="8.5" fill="var(--fig-text)">换一台机器也慢 → 业务或依赖问题；换机器就正常 → 这台机器有问题</text>
      <text x="6" y="284" font-size="8.5" fill="var(--fig-muted)">同一个请求、换一份小数据，还慢不慢 —— 这一步就能定案</text>
    </svg>
    <figcaption>先画范围再查细节；换机器换数据重测一次，比看多少指标都直接</figcaption>
  </figure>
</template>
