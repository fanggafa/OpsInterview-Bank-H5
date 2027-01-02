<script setup>
/**
 * Java CPU 持续飙高的五步定位链（题 3102）。
 *
 * 核心洞察：CPU 高就一定是「真在算」，不可能是在等锁或等 IO ——
 * 所以方向只有「找到那段一直在烧算力的代码」，不存在别的分支。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 282" role="img" aria-label="CPU 飙高五步定位：top 找进程、top -Hp 找线程、printf 转十六进制、jstack 按 nid 搜栈、看栈顶定位方法；常见四类根因按栈的特征判别">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">CPU 高就一定是「真在算」，不是在等 —— 所以方向只有一条</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-text)">五步定位，一步不能跳</text>

      <rect x="6" y="38" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">① top 找 PID，先确认真的是 java 进程</text>

      <rect x="6" y="62" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">② top -Hp PID 找该进程里 CPU 最高的线程 TID</text>

      <rect x="6" y="86" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="100" font-size="8.5" fill="var(--fig-text)">③ printf '%x' TID 转十六进制 —— 忘了这步就搜不到</text>

      <rect x="6" y="110" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="124" font-size="8.5" fill="var(--fig-text)">④ jstack PID，按 nid=0x… 搜到对应线程栈</text>

      <rect x="6" y="134" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".14" />
      <text x="14" y="148" font-size="8.5" fill="var(--fig-text)">⑤ 看栈顶几帧，定位到具体类与方法</text>

      <text x="6" y="176" font-size="8.5" font-weight="700" fill="var(--fig-text)">看栈顶长什么样，就知道是哪类根因</text>

      <rect x="6" y="182" width="328" height="20" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="195" font-size="8.5" fill="var(--fig-text)">正则或字符串处理 → 正则回溯，尤其嵌套量词 (a+)+</text>

      <rect x="6" y="204" width="328" height="20" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="217" font-size="8.5" fill="var(--fig-text)">业务代码 while(true) → 逻辑 bug，看循环条件</text>

      <rect x="6" y="226" width="328" height="20" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="239" font-size="8.5" fill="var(--fig-text)">GC task thread 或 VM Thread → GC 频繁，看 jstat</text>

      <rect x="6" y="248" width="328" height="20" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="261" font-size="8.5" fill="var(--fig-text)">C2 CompilerThread → JIT 编译，持续高说明类加载异常多</text>

      <text x="6" y="278" font-size="8.5" fill="var(--fig-muted)">arthas 的 thread -n 3 能把以上手工步骤一步完成</text>
    </svg>
    <figcaption>五步从进程挖到方法，第三步的十六进制转换是最容易漏的一环</figcaption>
  </figure>
</template>
