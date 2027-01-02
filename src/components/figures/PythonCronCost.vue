<script setup>
/**
 * Python 定时任务每天跑 8 小时、其余 16 小时空闲怎么降本（题 12567，单选解析）。
 *
 * 核心洞察：包月按 24 小时付费，利用率只有 33% —— 用按量或定时启停让
 * 计费时长对齐运行时长才是正解；关机仍收的磁盘与 IP 费是真实坑。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 338" role="img" aria-label="Python 定时任务降本：8C16G 包月约 800 元每月，24 小时乘 30 天等于 720 小时，实际使用 240 小时，利用率 33%；按量约 1.6 元每小时，240 小时是 384 元，比包月省 52%，利用率低于 40% 时按量通常更便宜。三个递进方案：定时启停、直接改按量、弹性任务可断点续跑用 Spot；其他选项 B 函数计算有单次时长与内存限制还要改代码，C 降规格可能跑不完超时，D 多进程并行在包月下不省钱。真实坑：关机后仍收云盘、弹性 IP、快照、镜像费用，500GB SSD 约 250 元每月，不需要保留数据就直接销毁实例">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">每天只跑 8 小时却按 24 小时包月付费 → 闲置 16 小时是浪费</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">先算这笔账：利用率只有 33%</text>
      <rect x="6" y="38" width="328" height="54" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">8C16G 包月约 800 元/月，24h × 30 天 = 720 小时在线</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">实际使用 8h × 30 = 240 小时 → 利用率 = 240 / 720 = 33%</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">按量约 1.6 元/小时：240 × 1.6 = 384 元/月 → 比包月省 52%</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-node-a)">经验判断：利用率低于 40% 时，按量通常比包月便宜</text>

      <text x="6" y="120" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">三个递进的方案</text>
      <rect x="6" y="126" width="328" height="66" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="140" font-size="7.5" fill="var(--fig-text)">① 定时启停：08:00 开机、16:00 关机 —— 最省事，注意关机仍收磁盘与 IP 费</text>
      <text x="14" y="153" font-size="7.5" fill="var(--fig-text)">② 直接改按量：任务时长不固定时更灵活；固定时长也可用定时启停</text>
      <text x="14" y="166" font-size="7.5" fill="var(--fig-text)">③ 弹性任务：能断点续跑（offset / checkpoint）→ 用完即销毁</text>
      <text x="14" y="179" font-size="7.5" fill="var(--fig-text)">　 进一步用 Spot / 抢占式实例（按量 10~30%），代价是随时可能被回收</text>

      <text x="6" y="208" font-size="8.5" font-weight="700" fill="#e5484d">其他选项为什么不对</text>
      <rect x="6" y="214" width="328" height="66" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="228" font-size="7.5" fill="var(--fig-text)">B 函数计算：单次时长上限（约 15 分钟~15 小时）、内存受限、要改代码</text>
      <text x="14" y="241" font-size="7.5" fill="var(--fig-text)">C 降规格 4C8G：包月省一半，但运行时间可能翻倍，还可能跑不完超时</text>
      <text x="14" y="254" font-size="7.5" fill="var(--fig-text)">D 改多进程并行：包月下跑 4 小时和 8 小时付一样钱 → 缩时不省钱</text>
      <text x="14" y="267" font-size="7.5" fill="var(--fig-text)">A 才是正解：只在任务运行时间段内计费并释放</text>

      <text x="6" y="300" font-size="7.5" fill="var(--fig-muted)">容易踩的坑：关机后仍在收费 —— 云盘（系统盘 / 数据盘）· 弹性 IP · 快照 · 镜像</text>
      <text x="6" y="313" font-size="7.5" fill="var(--fig-muted)">500GB SSD 约 250 元/月，关机只省计算费 → 实际节省远低于预期</text>
      <text x="6" y="326" font-size="7.5" fill="var(--fig-muted)">对策：不用保留数据就直接销毁实例（保留镜像）；要保留就换更便宜的存储</text>
    </svg>
    <figcaption>利用率只有 33%：改按量或定时启停让计费对齐运行时长；关机仍收的磁盘与 IP 费要算清</figcaption>
  </figure>
</template>
