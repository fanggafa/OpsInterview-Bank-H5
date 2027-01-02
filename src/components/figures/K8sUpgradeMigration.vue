<script setup>
/**
 * K8s 集群版本升级与迁移、存储问题（题 10160）。
 *
 * 核心洞察：考的不是版本号，而是迁移方法论 —— 逐个小版本升；
 * 跨度大或换运行时用「新建集群 + 搬 workload」的蓝绿法；
 * PV/PVC 只是声明，数据要靠存储层同步，而不是搬 PV。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="K8s 升级与迁移：逐个小版本升级不能跳 minor；原地升级不可回滚，新建集群加搬 workload 可回滚更稳妥；新建集群迁移六步：建集群、验基础能力、搬无状态、搬有状态、灰度切流量、下线旧集群；存储上 CSI 驱动要兼容目标版本、新集群重建 PV/PVC、数据靠存储层同步而不是搬 PV">
      <defs>
        <marker id="arr-10160" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>

      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">考的是迁移方法论：逐版升级、蓝绿迁移、存储怎么保</text>

      <text x="6" y="32" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 版本约束：逐个小版本升，不能跳 minor</text>
      <rect x="6" y="38" width="328" height="22" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="53" font-size="8.5" fill="var(--fig-text)">跨 N 个版本 = N 次升级（例：1.18 → 1.19 → … → 1.26）</text>

      <text x="6" y="80" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② 两条路：原地升级 vs 新建集群（蓝绿）</text>
      <rect x="6" y="86" width="160" height="68" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="100" font-size="9" font-weight="700" fill="var(--fig-node-b)">原地升级（kubeadm）</text>
      <text x="14" y="114" font-size="8.5" fill="var(--fig-text)">逐版本升现有集群</text>
      <text x="14" y="126" font-size="8.5" fill="var(--fig-text)">省资源、配置不变</text>
      <text x="14" y="140" font-size="8.5" fill="#e5484d">不可回滚、耗时数小时</text>

      <rect x="174" y="86" width="160" height="68" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="182" y="100" font-size="9" font-weight="700" fill="var(--fig-node-a)">新建集群 + 搬 workload</text>
      <text x="182" y="114" font-size="8.5" fill="var(--fig-text)">按目标版本建好，逐步搬业务</text>
      <text x="182" y="126" font-size="8.5" fill="var(--fig-text)">可回滚（旧集群还在）</text>
      <text x="182" y="140" font-size="8.5" fill="#e5484d">要双份资源、数据要同步</text>

      <text x="6" y="168" font-size="8.5" fill="var(--fig-node-a)">生产更稳妥的是蓝绿：跨大版本或换运行时（Docker → containerd）尤其如此</text>

      <text x="6" y="190" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">③ 新建集群迁移六步</text>

      <rect x="6" y="198" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="12" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">① 建新集群</text>
      <text x="12" y="225" font-size="8.5" fill="var(--fig-text)">目标版本 + 运行时</text>

      <rect x="120" y="198" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="126" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">② 验基础能力</text>
      <text x="126" y="225" font-size="8.5" fill="var(--fig-text)">网络/存储/监控/权限</text>

      <rect x="234" y="198" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="240" y="212" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 搬无状态</text>
      <text x="240" y="225" font-size="8.5" fill="var(--fig-text)">先验证没问题</text>

      <path d="M106 215 H120" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10160)" />
      <path d="M220 215 H234" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10160)" />

      <rect x="6" y="240" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="12" y="254" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">④ 搬有状态</text>
      <text x="12" y="267" font-size="8.5" fill="var(--fig-text)">最关键，见下方存储</text>

      <rect x="120" y="240" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="126" y="254" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">⑤ 灰度切流量</text>
      <text x="126" y="267" font-size="8.5" fill="var(--fig-text)">按比例 / 按租户</text>

      <rect x="234" y="240" width="100" height="34" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="240" y="254" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">⑥ 下线旧集群</text>
      <text x="240" y="267" font-size="8.5" fill="var(--fig-text)">观察稳定之后</text>

      <path d="M106 257 H120" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10160)" />
      <path d="M220 257 H234" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10160)" />
      <path d="M284 232 V236 H56 V240" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-10160)" />

      <text x="6" y="296" font-size="9.5" font-weight="700" fill="var(--fig-node-d)">④ 存储：PV/PVC 是声明，不是数据本身</text>
      <rect x="6" y="302" width="328" height="58" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="316" font-size="8.5" fill="var(--fig-text)">先确认 CSI 驱动支持目标版本；旧集群 in-tree 存储要迁到 CSI</text>
      <text x="14" y="328" font-size="8.5" fill="var(--fig-text)">新集群重建 PV/PVC 重新挂载；数据靠 DB 主从、导出导入或共享存储同步</text>
      <text x="14" y="340" font-size="8.5" fill="var(--fig-text)">别靠搬 PV；验存储要实际读写校验（不只看挂载成功）</text>

      <text x="6" y="372" font-size="8.5" fill="var(--fig-muted)">易踩：API 移除（kubent/pluto 先扫）· 运行时切换 · kube-proxy 模式 · 证书过期</text>
    </svg>
    <figcaption>逐个小版本升；跨度大用新建集群蓝绿，数据靠存储层同步而不是搬 PV</figcaption>
  </figure>
</template>
