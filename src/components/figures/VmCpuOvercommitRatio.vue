<script setup>
/**
 * CPU 超分比怎么算、多少算合理（题 5108）。
 *
 * 核心洞察：2:1 本身不是问题，问题是「负载类型匹配吗」——
 * 先拿 CPU Ready 与物理利用率定量，再谈要不要动超分。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 294" role="img" aria-label="超分比等于分配 vCPU 除以物理核，4000 除以 2000 等于 2比1；经验区间按负载类型从 1比1 到 10比1；判断看 CPU Ready 与物理利用率；正确路径是先 rightsizing 再调超分">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">2:1 本身不是问题，问题是「负载类型匹配吗」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">第一步：算超分比</text>
      <rect x="6" y="38" width="328" height="26" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="55" font-size="8.5" fill="var(--fig-text)">超分比 = 分配 vCPU 总数 ÷ 物理核总数 = 4000 ÷ 2000 = 2:1</text>

      <text x="6" y="82" font-size="8.5" font-weight="700" fill="var(--fig-text)">第二步：对照负载类型的经验区间</text>

      <rect x="6" y="88" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="101" font-size="8.5" fill="var(--fig-text)">CPU 密集型（编译 / 转码 / 科学计算）：1:1 ~ 1.5:1</text>

      <rect x="6" y="110" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="123" font-size="8.5" fill="var(--fig-text)">一般业务（Web / API / 中间件）：2:1 ~ 4:1</text>

      <rect x="6" y="132" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="145" font-size="8.5" fill="var(--fig-text)">VDI 桌面虚拟化：6:1 ~ 10:1（用户大部分时间在打字）</text>

      <rect x="6" y="154" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">测试 / 开发环境：4:1 ~ 8:1</text>

      <text x="6" y="196" font-size="8.5" font-weight="700" fill="var(--fig-text)">第三步：用两个指标判是否合理</text>
      <rect x="6" y="202" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="216" font-size="8.5" fill="var(--fig-text)">CPU Ready：低于 5% 健康，5~10% 关注，超 10% 就超分过度</text>
      <text x="14" y="228" font-size="8.5" fill="var(--fig-text)">物理 CPU 平均利用率：15% 还有空间，70% 以上已偏紧</text>

      <text x="6" y="260" font-size="8.5" font-weight="700" fill="#e5484d">正确路径：先 rightsizing，再谈超分比</text>
      <text x="6" y="276" font-size="8.5" fill="var(--fig-text)">800 台里常有三到五成 vCPU 分配虚高，降下来比提超分安全</text>
      <text x="6" y="289" font-size="8.5" fill="var(--fig-node-b)">内存超分是空间赌注，经验只到 1.2:1，不能照搬 CPU 的 2:1</text>
    </svg>
    <figcaption>超分比只是一个数，合不合理要看负载类型、CPU Ready 与实测利用率</figcaption>
  </figure>
</template>
