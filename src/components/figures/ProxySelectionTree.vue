<script setup>
/**
 * Nginx、HAProxy、LVS 三者如何选型（题 2536）。
 *
 * 核心洞察：三者不是替代关系而是分层关系 ——
 * 先看要不要七层分流，再看性能、健康检查与观测能力。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 384" role="img" aria-label="Nginx、HAProxy、LVS 选型：差异对照表列工作层级、性能上限、七层能力、健康检查、静态资源、统计观测；决策树先问要不要按 URL 域名 Host 分流，是则选 Nginx 或 HAProxy，否则纯四层，流量极大选 LVS，中等用 HAProxy 或 Nginx stream；常见组合有小规模 Nginx 加 Keepalived、中大规模 LVS 加 Keepalived 接 Nginx 集群、云上用 SLB、微服务用 K8s Ingress；容易忽略的是团队维护能力、层次越多故障点越多、云上别自建 LVS">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">三者不是替代关系，而是分层关系：先看要不要七层，再看规模与代价</text>

      <text x="6" y="30" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">核心差异对照</text>
      <rect x="6" y="36" width="328" height="18" rx="3" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="49" font-size="8.5" font-weight="700" fill="var(--fig-text)">维度</text>
      <text x="84" y="49" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">LVS</text>
      <text x="146" y="49" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">HAProxy</text>
      <text x="242" y="49" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">Nginx</text>
      <rect x="6" y="54" width="328" height="18" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="14" y="67" font-size="8.5" fill="var(--fig-text)">工作层级</text>
      <text x="84" y="67" font-size="8.5" fill="var(--fig-text)">四层（内核）</text>
      <text x="146" y="67" font-size="8.5" fill="var(--fig-text)">四 / 七层</text>
      <text x="242" y="67" font-size="8.5" fill="var(--fig-text)">七层为主（可四层）</text>
      <rect x="6" y="72" width="328" height="18" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="14" y="85" font-size="8.5" fill="var(--fig-text)">性能上限</text>
      <text x="84" y="85" font-size="8.5" fill="var(--fig-text)">最高（十万+）</text>
      <text x="146" y="85" font-size="8.5" fill="var(--fig-text)">高（万级）</text>
      <text x="242" y="85" font-size="8.5" fill="var(--fig-text)">高（万级）</text>
      <rect x="6" y="90" width="328" height="18" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="14" y="103" font-size="8.5" fill="var(--fig-text)">七层能力</text>
      <text x="84" y="103" font-size="8.5" fill="var(--fig-text)">无</text>
      <text x="146" y="103" font-size="8.5" fill="var(--fig-text)">强</text>
      <text x="242" y="103" font-size="8.5" fill="var(--fig-text)">强</text>
      <rect x="6" y="108" width="328" height="18" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="14" y="121" font-size="8.5" fill="var(--fig-text)">健康检查</text>
      <text x="84" y="121" font-size="8.5" fill="var(--fig-text)">需 Keepalived</text>
      <text x="146" y="121" font-size="8.5" fill="var(--fig-text)">最强（主动+多协议）</text>
      <text x="242" y="121" font-size="8.5" fill="var(--fig-text)">开源版仅被动</text>
      <rect x="6" y="126" width="328" height="18" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="14" y="139" font-size="8.5" fill="var(--fig-text)">静态资源</text>
      <text x="84" y="139" font-size="8.5" fill="var(--fig-text)">无</text>
      <text x="146" y="139" font-size="8.5" fill="var(--fig-text)">弱</text>
      <text x="242" y="139" font-size="8.5" fill="var(--fig-text)">强（sendfile / 缓存）</text>
      <rect x="6" y="144" width="328" height="18" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="14" y="157" font-size="8.5" fill="var(--fig-text)">统计观测</text>
      <text x="84" y="157" font-size="8.5" fill="var(--fig-text)">弱（ipvsadm）</text>
      <text x="146" y="157" font-size="8.5" fill="var(--fig-text)">强（stats + socket）</text>
      <text x="242" y="157" font-size="8.5" fill="var(--fig-text)">中（stub_status）</text>

      <text x="6" y="186" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">决策树：先问要不要按 URL / 域名 / Host 分流</text>
      <rect x="6" y="192" width="328" height="102" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="206" font-size="8.5" fill="var(--fig-text)">需要按 URL / 域名 / Host 分流？</text>
      <text x="14" y="220" font-size="8.5" fill="var(--fig-text)">├─ 是 → Nginx 或 HAProxy</text>
      <text x="14" y="234" font-size="8.5" fill="var(--fig-text)">│    ├─ 强健康检查 / 丰富统计 / 会话保持 → HAProxy</text>
      <text x="14" y="248" font-size="8.5" fill="var(--fig-text)">│    └─ 静态资源 / 缓存 / 限流 / 兼 Web 服务器 → Nginx</text>
      <text x="14" y="262" font-size="8.5" fill="var(--fig-text)">└─ 否（纯四层 TCP）</text>
      <text x="14" y="276" font-size="8.5" fill="var(--fig-text)">     ├─ 流量极大（十万连接+）/ 极低延迟 → LVS</text>
      <text x="14" y="290" font-size="8.5" fill="var(--fig-text)">     └─ 流量中等、要七层能力 → HAProxy / Nginx stream</text>

      <text x="6" y="314" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">常见组合 + 容易忽略的点</text>
      <rect x="6" y="320" width="328" height="58" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="334" font-size="8.5" fill="var(--fig-text)">小规模：Nginx + Keepalived 双机｜中大：LVS + Keepalived → Nginx → 应用</text>
      <text x="14" y="347" font-size="8.5" fill="var(--fig-text)">云上：直接用云 SLB，自建只留 Nginx　｜　微服务：K8s Ingress</text>
      <text x="14" y="360" font-size="8.5" fill="var(--fig-text)">易忽略：团队维护能力（内核态排障门槛高）· 层次越多故障点越多</text>
      <text x="14" y="373" font-size="8.5" fill="var(--fig-text)">要性能 → LVS · 要七层 + 健康检查 → HAProxy · 要静态资源 → Nginx</text>
    </svg>
    <figcaption>要性能选 LVS、要七层与健康检查选 HAProxy、要 Web 服务器与静态资源选 Nginx；云上先别自建 LVS</figcaption>
  </figure>
</template>
