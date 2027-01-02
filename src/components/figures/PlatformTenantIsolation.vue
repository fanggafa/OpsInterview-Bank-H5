<script setup>
/**
 * 平台多租户隔离：namespace → 集群 → 云账号三级边界（题 16537）。
 *
 * 核心洞察：三种边界解决不同问题，升级的理由必须是「账单、合规、密钥」这类
 * 真实边界，而不是团队数量、NetworkPolicy 或 HPA 这些 namespace 原生就有的能力。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="平台多租户隔离三级边界：namespace 级是逻辑隔离加 RBAC 与 ResourceQuota，成本最低但共享节点与内核；集群级是故障域与升级窗口隔离，控制面独立，3 节点起，适合版本策略不同或 CRD 只能装一份；云账号级是计费、合规、密钥、配额的真实边界，账单按账号出、KMS 与 VPC 都是账号边界、不共享内核。必须升级到云账号的三个信号：财务要独立账单、合规要审计日志与数据边界可举证、团队要自带 KMS 密钥或独立 VPC。常见错误升级理由：团队数超 50、要自定义 NetworkPolicy 与 ResourceQuota、有 HPA 弹性需求">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">三种边界解决不同问题：升级的理由必须是真实边界，不是团队数量</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 三级边界：从便宜到贵</text>
      <rect x="6" y="40" width="104" height="96" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="12" y="55" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">namespace 级</text>
      <text x="12" y="69" font-size="8.5" fill="var(--fig-text)">逻辑隔离</text>
      <text x="12" y="82" font-size="8.5" fill="var(--fig-text)">RBAC + Quota</text>
      <text x="12" y="95" font-size="8.5" fill="var(--fig-text)">共享节点内核</text>
      <text x="12" y="108" font-size="8.5" fill="var(--fig-text)">成本最低</text>
      <text x="12" y="124" font-size="8.5" fill="var(--fig-node-a)">内部信任</text>

      <rect x="118" y="40" width="104" height="96" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="124" y="55" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">集群级</text>
      <text x="124" y="69" font-size="8.5" fill="var(--fig-text)">故障域隔离</text>
      <text x="124" y="82" font-size="8.5" fill="var(--fig-text)">独立升级窗口</text>
      <text x="124" y="95" font-size="8.5" fill="var(--fig-text)">控制面 3 节点起</text>
      <text x="124" y="108" font-size="8.5" fill="var(--fig-text)">CRD 只装一份</text>
      <text x="124" y="124" font-size="8.5" fill="var(--fig-node-b)">版本策略不同</text>

      <rect x="230" y="40" width="104" height="96" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="236" y="55" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">云账号级</text>
      <text x="236" y="69" font-size="8.5" fill="var(--fig-text)">计费 / 合规边界</text>
      <text x="236" y="82" font-size="8.5" fill="var(--fig-text)">KMS / VPC 边界</text>
      <text x="236" y="95" font-size="8.5" fill="var(--fig-text)">不共享内核</text>
      <text x="236" y="108" font-size="8.5" fill="var(--fig-text)">成本最高</text>
      <text x="236" y="124" font-size="8.5" fill="var(--fig-node-d)">财务独立</text>

      <text x="6" y="158" font-size="9.5" font-weight="700" fill="var(--fig-node-d)">② 必须升级到云账号的三个信号（任一出现）</text>
      <rect x="6" y="164" width="328" height="52" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="178" font-size="8.5" fill="var(--fig-text)">财务要求按团队出独立账单，还要与云厂商折扣返点对齐</text>
      <text x="14" y="191" font-size="8.5" fill="var(--fig-text)">合规要求审计日志与数据边界可举证，共享节点无法证明数据不落同一主机</text>
      <text x="14" y="204" font-size="8.5" fill="var(--fig-text)">团队要自带 KMS 密钥或独立 VPC 网段，同账号内做不到真正密钥隔离</text>

      <text x="6" y="236" font-size="9.5" font-weight="700" fill="#e5484d">③ 常见错误升级理由：这些本来就是 namespace 级的能力</text>
      <rect x="6" y="242" width="328" height="52" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="256" font-size="8.5" fill="var(--fig-text)">团队数超过 50：namespace 数量不是控制面压力主因，压力来自对象总数与 watch</text>
      <text x="14" y="269" font-size="8.5" fill="var(--fig-text)">要自定义 NetworkPolicy 与 ResourceQuota：这本来就是 namespace 级资源</text>
      <text x="14" y="282" font-size="8.5" fill="var(--fig-text)">有 HPA 弹性需求：跨团队争抢用 quota、LimitRange 与优先级调度解决</text>

      <text x="6" y="314" font-size="8.5" fill="var(--fig-muted)">用账号级隔离解决这些需求 = 付最贵的成本换最弱的需求</text>
    </svg>
    <figcaption>namespace → 集群 → 云账号：升级理由只能是账单、合规、密钥这类真实边界，不是团队数量与 HPA</figcaption>
  </figure>
</template>
