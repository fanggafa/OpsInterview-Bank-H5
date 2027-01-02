<script setup>
/**
 * 存量团队迁移到统一平台的推进方式与双轨期（题 16539）。
 *
 * 核心洞察：迁移的本质是降低切换成本 —— 存量脚本里沉淀的隐性知识要显性化，
 * 所以分层推进、保留双轨回退，而不是一刀切关停旧系统。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="存量团队迁移到统一平台：第 0 层新服务默认走平台；第 1 层选 3 个痛点最强、配合度最高的标杆团队，顺带做出自动转换、双轨并行、一键回滚；第 2 层按依赖复杂度分批，无状态到有状态到特殊链路；第 3 层长尾靠自助迁移工具加旧系统只读收敛。双轨期 4 周，新旧并行，平台失败能一键切回。迁移成功看迁移后 30 天的变更失败率、发布耗时中位数、回流平台工单量是否下降。反模式是一刀切关旧系统、只服务新服务、先做完所有功能再迁移">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">迁移的本质是降低切换成本：隐性知识显性化，必须分层不能一刀切</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 四层推进：新服务先默认，存量按痛点与依赖复杂度分批</text>
      <rect x="6" y="40" width="328" height="96" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="54" font-size="8.5" fill="var(--fig-text)">第 0 层 新服务默认走平台：无历史包袱，直接标准化</text>
      <text x="14" y="68" font-size="8.5" fill="var(--fig-text)">第 1 层 3 个标杆存量团队：痛点最强、配合度最高</text>
      <text x="14" y="82" font-size="8.5" fill="var(--fig-text)">　顺带做出自动转换、双轨并行、一键回滚</text>
      <text x="14" y="96" font-size="8.5" fill="var(--fig-text)">第 2 层 按依赖复杂度分批：无状态 → 有状态 → 特殊链路</text>
      <text x="14" y="110" font-size="8.5" fill="var(--fig-text)">第 3 层 长尾团队：自助迁移工具 + 旧系统只读收敛</text>
      <text x="14" y="126" font-size="8.5" fill="var(--fig-node-a)">存量脚本里藏着只有他知道的：特殊参数、临时兼容、历史凭据、跳过的检查</text>

      <text x="6" y="158" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② 双轨期必须存在：给团队留回退路径</text>
      <rect x="6" y="164" width="328" height="48" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="178" font-size="8.5" fill="var(--fig-text)">每个迁移团队 4 周双轨窗口：新旧并行，平台失败能一键切回</text>
      <text x="14" y="192" font-size="8.5" fill="var(--fig-text)">没有回退路径的强制迁移，会把平台一次缺陷放大成全线发布停滞</text>
      <text x="14" y="206" font-size="8.5" fill="var(--fig-text)">这类事故一次就能毁掉平台信誉 —— 双轨期是保险，不是浪费</text>

      <text x="6" y="236" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">③ 迁移成功的指标 + 三个反模式</text>
      <rect x="6" y="242" width="328" height="52" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="256" font-size="8.5" fill="var(--fig-text)">完成率只是过程指标：看迁移后 30 天变更失败率、发布耗时中位数、回流工单量</text>
      <text x="14" y="270" font-size="8.5" fill="var(--fig-text)">反模式：发 deadline 一刀切关旧 Jenkins；只服务新服务；先做完功能再迁</text>
      <text x="14" y="284" font-size="8.5" fill="var(--fig-text)">一刀切会把平台单点缺陷放大成公司级故障；只服务新服务会让双轨长期并存</text>

      <text x="6" y="314" font-size="8.5" fill="var(--fig-muted)">先做完功能再迁移 = 用半年猜需求，做出来的和存量团队卡住的地方大概率对不上</text>
    </svg>
    <figcaption>新服务默认走平台，存量按痛点与依赖复杂度分层；双轨 4 周可一键切回，成功看迁移后 30 天的失败率与回流工单</figcaption>
  </figure>
</template>
