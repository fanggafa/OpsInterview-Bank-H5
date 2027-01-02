<script setup>
/**
 * P2V 与 V2V 各自的坑（题 5019）。
 *
 * 核心洞察：P2V 最大的坑是「驱动缺失导致启动失败」，
 * V2V 最大的坑是「磁盘格式与驱动转换」——两者都必须先在测试环境验证。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 296" role="img" aria-label="P2V 六个注意点：驱动缺失、分区与 RAID、授权绑定、性能基线、网络 MAC 变化、停机窗口；V2V 四个注意点：磁盘格式、旧工具卸载、先合并快照、网卡类型">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">P2V 是搬进虚拟机，V2V 是跳平台搬家，坑不同</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">P2V：六个注意点</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".14" />
      <text x="14" y="51" font-size="8.5" fill="var(--fig-text)">① 驱动缺失：物理机驱动要换 virtio，首次启动常进不了系统</text>

      <rect x="6" y="60" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="73" font-size="8.5" fill="var(--fig-text)">② 分区与 RAID：多分区 / LVM 要映射，RAID 卡信息会丢</text>

      <rect x="6" y="82" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="95" font-size="8.5" fill="var(--fig-text)">③ 授权绑定：Windows 与商业库可能认硬件，要重新激活</text>

      <rect x="6" y="104" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="117" font-size="8.5" fill="var(--fig-text)">④ 性能基线：原来独占，现在共享，容量要重测</text>

      <rect x="6" y="126" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="139" font-size="8.5" fill="var(--fig-text)">⑤ 网络：MAC 会变，静态绑定与交换机端口安全要改</text>

      <rect x="6" y="148" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="161" font-size="8.5" fill="var(--fig-text)">⑥ 停机：在线 P2V 慢且风险高，离线要窗口</text>

      <text x="6" y="190" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">V2V：四个注意点</text>

      <rect x="6" y="196" width="328" height="52" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="210" font-size="8.5" fill="var(--fig-text)">① 磁盘格式：vmdk 与 qcow2 互转（qemu-img convert）</text>
      <text x="14" y="222" font-size="8.5" fill="var(--fig-text)">② 驱动：VMware Tools 与 virtio 互换，旧工具要先卸</text>
      <text x="14" y="234" font-size="8.5" fill="var(--fig-text)">③ 快照：迁移前先合并，否则转换可能直接失败</text>
      <text x="14" y="246" font-size="8.5" fill="var(--fig-text)">④ 网卡：类型要匹配（e1000 → virtio）</text>

      <text x="6" y="272" font-size="8.5" font-weight="700" fill="#e5484d">两者共同的铁律</text>
      <text x="6" y="286" font-size="8.5" fill="var(--fig-text)">先在测试环境完整跑一遍，验收五项：启动、网络、磁盘性能、服务、数据</text>
    </svg>
    <figcaption>P2V 死在驱动，V2V 死在格式与驱动；两者都先在测试环境验证，别直接在生产做</figcaption>
  </figure>
</template>
