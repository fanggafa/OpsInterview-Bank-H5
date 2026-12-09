<script setup>
/**
 * 影子流量的数据流与五个坑（题 15039）。
 *
 * 核心洞察：影子流量的价值是「零风险验证」，但代价是要处理
 * 数据隔离、副作用、响应对比三件事。图上用 ✗ 标出五个必须处理的位置。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label="影子流量：真实请求走老版本返回用户，同时复制一份打到新版本，响应被丢弃只用于对比，五处需特殊处理"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">真实流量照常返回，复制的一份只用于验证新版本</text>

      <!-- 客户端 -->
      <rect x="6" y="24" width="60" height="34" rx="4" fill="var(--fig-node-a)" opacity=".16" />
      <rect x="6" y="24" width="60" height="34" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="12" y="38" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">客户端</text>
      <text x="12" y="51" font-size="7" fill="var(--fig-muted)">真实流量</text>

      <!-- 网关（分流点） -->
      <rect x="86" y="24" width="70" height="34" rx="4" fill="var(--fig-node-b)" opacity=".16" />
      <rect x="86" y="24" width="70" height="34" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="92" y="38" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">网关</text>
      <text x="92" y="51" font-size="7" fill="var(--fig-muted)">复制请求</text>

      <!-- 客户端 → 网关 -->
      <path d="M66 41 L84 41" stroke="var(--fig-node-a)" stroke-width="1.2" fill="none" />

      <!-- 老版本（正常路径） -->
      <rect x="176" y="18" width="72" height="46" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <rect x="176" y="18" width="72" height="46" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="182" y="32" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">老版本</text>
      <text x="182" y="44" font-size="7" fill="var(--fig-text)">正常处理</text>
      <text x="182" y="56" font-size="7" fill="var(--fig-text)">响应返回用户</text>

      <path d="M156 36 L174 36" stroke="var(--fig-node-a)" stroke-width="1.2" fill="none" />

      <!-- 新版本（影子） -->
      <rect x="176" y="76" width="72" height="46" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <rect x="176" y="76" width="72" height="46" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" stroke-dasharray="3 3" />
      <text x="182" y="90" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">新版本</text>
      <text x="182" y="102" font-size="7" fill="var(--fig-text)">处理复制请求</text>
      <text x="182" y="114" font-size="7" fill="var(--fig-text)">响应丢弃</text>

      <path d="M156 52 L168 52 L168 99 L174 99" stroke="var(--fig-node-c)" stroke-width="1.2" fill="none" stroke-dasharray="3 3" />

      <!-- 对比 -->
      <rect x="264" y="44" width="70" height="52" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <rect x="264" y="44" width="70" height="52" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="270" y="58" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">响应对比</text>
      <text x="270" y="70" font-size="7" fill="var(--fig-text)">只比关键字段</text>
      <text x="270" y="82" font-size="7" fill="var(--fig-text)">容忍时间戳/ID</text>
      <text x="270" y="92" font-size="7" fill="var(--fig-muted)">差异需人工抽检</text>

      <path d="M248 40 L262 55" stroke="var(--fig-node-b)" stroke-width="1" fill="none" />
      <path d="M248 99 L262 85" stroke="var(--fig-node-b)" stroke-width="1" fill="none" stroke-dasharray="2 2" />

      <!-- 五个坑 -->
      <text x="6" y="150" font-size="8.5" font-weight="700" fill="#e5484d">五个必须处理的位置</text>

      <rect x="6" y="158" width="160" height="40" rx="3" fill="#e5484d" opacity=".08" />
      <text x="12" y="171" font-size="7.5" font-weight="700" fill="#e5484d">✗ 坑1 写操作污染数据</text>
      <text x="12" y="183" font-size="7" fill="var(--fig-text)">镜像 POST 会真的创建订单</text>
      <text x="12" y="193" font-size="7" fill="var(--fig-muted)">→ 只镜像 GET/HEAD，或连独立库</text>

      <rect x="174" y="158" width="160" height="40" rx="3" fill="#e5484d" opacity=".08" />
      <text x="180" y="171" font-size="7.5" font-weight="700" fill="#e5484d">✗ 坑2 打垮新版本</text>
      <text x="180" y="183" font-size="7" fill="var(--fig-text)">100% 镜像 = 新版本承受全量</text>
      <text x="180" y="193" font-size="7" fill="var(--fig-muted)">→ 只镜 5–10% + 独立限流</text>

      <rect x="6" y="204" width="160" height="40" rx="3" fill="#e5484d" opacity=".08" />
      <text x="12" y="217" font-size="7.5" font-weight="700" fill="#e5484d">✗ 坑3 超时拖垮连接池</text>
      <text x="12" y="229" font-size="7" fill="var(--fig-text)">镜像请求挂着 30s 不退</text>
      <text x="12" y="239" font-size="7" fill="var(--fig-muted)">→ 超时设短(5s)，池独立</text>

      <rect x="174" y="204" width="160" height="40" rx="3" fill="#e5484d" opacity=".08" />
      <text x="180" y="217" font-size="7.5" font-weight="700" fill="#e5484d">✗ 坑4 副作用重复</text>
      <text x="180" y="229" font-size="7" fill="var(--fig-text)">发短信、调支付、写 MQ</text>
      <text x="180" y="239" font-size="7" fill="var(--fig-muted)">→ x-shadow 头 + 跳过副作用</text>

      <rect x="6" y="250" width="328" height="40" rx="3" fill="#e5484d" opacity=".08" />
      <text x="12" y="263" font-size="7.5" font-weight="700" fill="#e5484d">✗ 坑5 响应对比全是差异</text>
      <text x="12" y="275" font-size="7" fill="var(--fig-text)">时间戳、随机数、字段顺序都不同 —— 直接 diff 无法用</text>
      <text x="12" y="285" font-size="7" fill="var(--fig-muted)">→ 只比业务 ID / 状态码 / 核心数值</text>

      <!-- 适用判断 -->
      <text x="6" y="308" font-size="8" font-weight="700" fill="var(--fig-node-c)">值得做的场景</text>
      <text x="6" y="321" font-size="7" fill="var(--fig-text)">核心接口重构（验证等价性）· 数据库迁移 · 性能优化验证</text>
      <text x="6" y="333" font-size="7" fill="var(--fig-muted)">不值得：简单新增接口、前端改动、小改动（成本大于收益）</text>
    </svg>
    <figcaption>
      影子流量让新版本「先跑一遍真实流量，但不影响用户」。<br />
      五处必须处理：写操作污染、容量、超时、副作用、响应比对基准。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
