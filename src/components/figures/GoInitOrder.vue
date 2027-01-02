<script setup>
/**
 * Go 的 init 函数初始化顺序与规则（题 16045，单选解析）。
 *
 * 核心洞察：顺序由依赖关系与文件名字典序决定，不是书写顺序；
 * init 不可显式调用，panic 会让整个进程退出 —— A、C、D 都不对。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="Go init 初始化规则：先初始化导入的包（深度优先递归），同包按文件名字典序、同文件按出现顺序，包级变量先于 init，main 包的 init 最后执行；示例 main 导入 A、A 导入 B，执行顺序是 B 变量、B init、A 变量、A init、main 变量、main init、main；A 错：init 里 panic 是整个进程终止不是跳过该包；C 错：同包多个 init 不按书写顺序；D 错：init 不能被显式调用，mypkg.init 编译报错，只能初始化一次。适合放：注册驱动、注册指标、简单常量表；不适合：网络请求、数据库连接、读配置、启动 goroutine">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">init 是编译器调度的：被导入包先初始化，同包按文件名字典序</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">完整顺序：依赖最深的最先初始化</text>
      <rect x="6" y="38" width="328" height="54" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">① 先初始化导入的包（深度优先，递归）　② 同包：按文件名字典序 → 同文件按出现序</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">③ 包级变量先于 init　④ main 包的 init 最后执行</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-node-a)">main → A → B　⇒　B 变量 → B init → A 变量 → A init → main 变量 → main init → main()</text>

      <text x="6" y="112" font-size="8.5" font-weight="700" fill="#e5484d">三个错误选项（A / C / D 都不对）</text>
      <rect x="6" y="118" width="328" height="42" rx="4" fill="#e5484d" opacity=".08" />
      <text x="14" y="132" font-size="8" font-weight="700" fill="#e5484d">A 错：init 里 panic → 整个进程终止，不是跳过该包</text>
      <text x="14" y="146" font-size="7.5" fill="var(--fig-text)">还没轮到任何用户代码注册 recover；配置缺失就该快速失败（exit code 2）</text>
      <rect x="6" y="166" width="328" height="42" rx="4" fill="#e5484d" opacity=".08" />
      <text x="14" y="180" font-size="8" font-weight="700" fill="#e5484d">C 错：同包多个 init 不按书写顺序，跨文件按文件名字典序</text>
      <text x="14" y="194" font-size="7.5" fill="var(--fig-text)">a.go / b.go → 输出 a, b；同文件内才按出现顺序</text>
      <rect x="6" y="214" width="328" height="42" rx="4" fill="#e5484d" opacity=".08" />
      <text x="14" y="228" font-size="8" font-weight="700" fill="#e5484d">D 错：init 不能被显式调用，mypkg.init() 编译报错</text>
      <text x="14" y="242" font-size="7.5" fill="var(--fig-text)">它不属于导出符号，包只初始化一次；要重置就写普通 Init() / Reset()</text>

      <text x="6" y="276" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">该放什么、不该放什么</text>
      <rect x="6" y="282" width="160" height="56" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="296" font-size="8" font-weight="700" fill="var(--fig-node-a)">适合放 init</text>
      <text x="14" y="310" font-size="7.5" fill="var(--fig-text)">注册驱动：import _ "..."</text>
      <text x="14" y="323" font-size="7.5" fill="var(--fig-text)">注册 Prometheus 指标</text>
      <text x="14" y="336" font-size="7.5" fill="var(--fig-text)">构建简单的常量表</text>
      <rect x="174" y="282" width="160" height="56" rx="4" fill="#e5484d" opacity=".08" />
      <text x="182" y="296" font-size="8" font-weight="700" fill="#e5484d">不该放 init</text>
      <text x="182" y="310" font-size="7.5" fill="var(--fig-text)">网络请求、数据库连接、读配置</text>
      <text x="182" y="323" font-size="7.5" fill="var(--fig-text)">启动 goroutine、任何耗时操作</text>
      <text x="182" y="336" font-size="7.5" fill="var(--fig-text)">可能失败的操作（该显式返回 error）</text>

      <text x="6" y="358" font-size="7.5" fill="var(--fig-muted)">陷阱：隐式依赖难测试 · 慢 init 拖慢启动 · 间接依赖检测不到会拿到零值</text>
      <text x="6" y="372" font-size="7.5" fill="var(--fig-muted)">启动即 panic：看栈顶是不是 init（配置缺失、环境变量未设、文件不存在）</text>
    </svg>
    <figcaption>被导入的包先 init；同包按文件名字典序、同文件按出现序；init 不能显式调用，panic 直接退出</figcaption>
  </figure>
</template>
