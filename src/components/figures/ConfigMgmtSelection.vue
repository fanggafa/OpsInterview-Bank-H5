<script setup>
/**
 * 配置管理工具 Ansible / Puppet / Chef / Salt 怎么选（题 6525）。
 *
 * 核心洞察：没有绝对最好的工具 —— 小到中规模 Ansible，2000+ 台要强一致看 Salt/Puppet；
 * 容器与 K8s 时代，应用配置大量交给 GitOps，OS 基线交给 Packer 镜像。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 314" role="img" aria-label="配置管理工具对比：Ansible 无 agent、YAML、学习低、大规模一般、模块保证幂等、生态最活跃；Puppet 有 agent、自有 DSL、学习中、大规模好、强制幂等、生态成熟但下降；Chef 是 agent、Ruby、学习高、生态下降；Salt 是 agent 或 SSH、YAML 加 Python、学习中、大规模极好用 ZeroMQ、生态中等；选择看规模与团队：小于 500 台 Ansible，大于 2000 台 Salt 或 Puppet，Ruby 团队 Chef，K8s 为主用 GitOps；混合顺序是 Terraform 建资源、Packer 烤镜像、少量 Ansible、K8s 管应用">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">没有绝对最好的工具：先看规模与团队，再谈选型</text>

      <rect x="6" y="22" width="40" height="22" rx="3" fill="var(--fig-node-a)" opacity=".12" />
      <text x="9" y="37" font-size="8.5" font-weight="700" fill="var(--fig-text)">对比项</text>
      <text x="84" y="37" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-a)">Ansible</text>
      <text x="159" y="37" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-b)">Puppet</text>
      <text x="233" y="37" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-c)">Chef</text>
      <text x="303" y="37" font-size="8.5" font-weight="700" text-anchor="middle" fill="var(--fig-node-d)">Salt</text>

      <rect x="6" y="46" width="328" height="19" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="9" y="59" font-size="8.5" font-weight="700" fill="var(--fig-text)">架构</text>
      <text x="52" y="59" font-size="8.5" fill="var(--fig-text)">无 agent</text>
      <text x="128" y="59" font-size="8.5" fill="var(--fig-text)">agent</text>
      <text x="202" y="59" font-size="8.5" fill="var(--fig-text)">agent</text>
      <text x="276" y="59" font-size="8.5" fill="var(--fig-text)">agent/SSH</text>

      <rect x="6" y="67" width="328" height="19" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="9" y="80" font-size="8.5" font-weight="700" fill="var(--fig-text)">语言</text>
      <text x="52" y="80" font-size="8.5" fill="var(--fig-text)">YAML</text>
      <text x="128" y="80" font-size="8.5" fill="var(--fig-text)">自有 DSL</text>
      <text x="202" y="80" font-size="8.5" fill="var(--fig-text)">Ruby</text>
      <text x="276" y="80" font-size="8.5" fill="var(--fig-text)">YAML+Py</text>

      <rect x="6" y="88" width="328" height="19" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="9" y="101" font-size="8.5" font-weight="700" fill="var(--fig-text)">学习</text>
      <text x="52" y="101" font-size="8.5" fill="var(--fig-text)">低</text>
      <text x="128" y="101" font-size="8.5" fill="var(--fig-text)">中</text>
      <text x="202" y="101" font-size="8.5" fill="var(--fig-text)">高</text>
      <text x="276" y="101" font-size="8.5" fill="var(--fig-text)">中</text>

      <rect x="6" y="110" width="328" height="19" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="9" y="123" font-size="8.5" font-weight="700" fill="var(--fig-text)">大规模</text>
      <text x="52" y="123" font-size="8.5" fill="var(--fig-text)">一般</text>
      <text x="128" y="123" font-size="8.5" fill="var(--fig-text)">好</text>
      <text x="202" y="123" font-size="8.5" fill="var(--fig-text)">好</text>
      <text x="276" y="123" font-size="8.5" fill="var(--fig-text)">极好</text>

      <rect x="6" y="132" width="328" height="19" rx="3" fill="var(--fig-node-a)" opacity=".06" />
      <text x="9" y="145" font-size="8.5" font-weight="700" fill="var(--fig-text)">幂等</text>
      <text x="52" y="145" font-size="8.5" fill="var(--fig-text)">模块保证</text>
      <text x="128" y="145" font-size="8.5" fill="var(--fig-text)">强制</text>
      <text x="202" y="145" font-size="8.5" fill="var(--fig-text)">强制</text>
      <text x="276" y="145" font-size="8.5" fill="var(--fig-text)">强制</text>

      <rect x="6" y="154" width="328" height="19" rx="3" fill="var(--fig-node-b)" opacity=".06" />
      <text x="9" y="167" font-size="8.5" font-weight="700" fill="var(--fig-text)">生态</text>
      <text x="52" y="167" font-size="8.5" fill="var(--fig-text)">最活跃</text>
      <text x="128" y="167" font-size="8.5" fill="var(--fig-text)">成熟但降</text>
      <text x="202" y="167" font-size="8.5" fill="var(--fig-text)">下降</text>
      <text x="276" y="167" font-size="8.5" fill="var(--fig-text)">中等</text>

      <rect x="6" y="178" width="328" height="34" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="191" font-size="8.5" fill="var(--fig-text)">Ansible 大规模吃力：SSH 开销大、控制端成瓶颈（要调 forks / ControlPersist）</text>
      <text x="14" y="203" font-size="8.5" fill="var(--fig-text)">Salt 用 ZeroMQ 长连接，几千台秒级响应；代价是必须装 agent</text>

      <text x="6" y="228" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">怎么选：先问规模、团队与是否在迁 K8s</text>
      <rect x="6" y="234" width="328" height="58" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="248" font-size="8.5" fill="var(--fig-text)">· &lt; 500 台、想快上手 → Ansible　　· &gt; 2000 台、强一致 → Salt / Puppet</text>
      <text x="14" y="260" font-size="8.5" fill="var(--fig-text)">· 已有 Ruby 团队 → Chef　　· 以 K8s 为主 → 都不太需要（用 GitOps）</text>
      <text x="14" y="272" font-size="8.5" fill="var(--fig-text)">格局变了：应用 → GitOps；OS 基线 → Packer 镜像；基础设施 → Terraform</text>
      <text x="14" y="284" font-size="8.5" fill="var(--fig-text)">混合：Terraform 建资源 → Packer 烤镜像 → 少量 Ansible → K8s 管应用</text>

      <text x="6" y="306" font-size="8.5" fill="var(--fig-muted)">本质：团队有多少人能写 Ruby/DSL、机器规模多大、是否正在迁 K8s</text>
    </svg>
    <figcaption>小到中规模选 Ansible；2000+ 台强一致看 Salt/Puppet；K8s 时代多数场景交给 GitOps 与镜像</figcaption>
  </figure>
</template>
