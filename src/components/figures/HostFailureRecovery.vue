<script setup>
/**
 * 宿主机挂掉后 20 台 VM 怎么恢复（题 5016）。
 *
 * 核心洞察：恢复能力取决于「事前做了什么」——
 * 只备份磁盘不备份 XML，磁盘恢复了也起不来。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 298" role="img" aria-label="宿主机故障恢复：先分清硬件还是 OS，再走三条路径（修主机、用备份重建、集群自动接管）；四个事前前提，缺 XML 则磁盘恢复也起不来；fencing 缺失比没集群更危险">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">恢复能力取决于事前做了什么，事后能做的很有限</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：先分清是硬件还是 OS</text>
      <rect x="6" y="38" width="328" height="24" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="53" font-size="7.5" fill="var(--fig-text)">能 SSH 就是 OS 层，重启服务对症；不能就走 IPMI 看控制台</text>

      <text x="6" y="80" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：三条恢复路径（越往下越慢）</text>

      <rect x="6" y="86" width="328" height="28" rx="5" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="99" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">A. 宿主机能修：最快</text>
      <text x="14" y="110" font-size="7.5" fill="var(--fig-text)">修好机器后 virsh start；前提是本地磁盘文件完好</text>

      <rect x="6" y="118" width="328" height="28" rx="5" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="131" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">B. 宿主机报废：用备份重建</text>
      <text x="14" y="142" font-size="7.5" fill="var(--fig-text)">新机器装平台 → 恢复磁盘文件 → 恢复 XML 配置 → 启动</text>

      <rect x="6" y="150" width="328" height="28" rx="5" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="163" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">C. 共享存储 + 集群：最理想</text>
      <text x="14" y="174" font-size="7.5" fill="var(--fig-text)">其他节点自动接管；前提是共享存储 + fencing 配对</text>

      <text x="6" y="196" font-size="8.5" font-weight="700" fill="#e5484d">四个「事前必须有」的前提</text>

      <rect x="6" y="202" width="328" height="46" rx="5" fill="#e5484d" opacity=".1" />
      <text x="14" y="216" font-size="7.5" fill="var(--fig-text)">① VM 配置 XML 备份　② 磁盘备份</text>
      <text x="14" y="228" font-size="7.5" fill="var(--fig-text)">③ 共享存储　④ HA 集群 + fencing</text>
      <text x="14" y="240" font-size="7.5" fill="#e5484d">缺 XML 时，磁盘恢复了也起不来 —— 这是最常见的坑</text>

      <text x="6" y="264" font-size="8.5" font-weight="700" fill="var(--fig-text)">恢复顺序：先依赖，再业务，最后边缘</text>
      <text x="6" y="278" font-size="7.5" fill="var(--fig-text)">DNS / 认证 / 存储网关 → 业务应用 → 边缘服务</text>

      <text x="6" y="292" font-size="7.5" fill="var(--fig-node-b)">fencing 没配对就敢上 HA，比没有集群更危险：双写磁盘会毁数据</text>
    </svg>
    <figcaption>关键不是事后怎么救，而是事前有没有备份 XML 与磁盘、有没有 HA 与 fencing</figcaption>
  </figure>
</template>
