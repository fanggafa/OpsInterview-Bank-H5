<script setup>
/**
 * 哪些因素会让服务发现变得不可靠（题 15028，多选解析）。
 *
 * 核心洞察：可靠性 = 列表新鲜度 × 健康判断准确性 × 网络可达性；
 * A/B/C 都在破坏它，D（实例数超过 10 个）不是问题。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 292" role="img" aria-label="服务发现可靠性公式：列表新鲜度乘健康判断准确性乘网络可达性。A 健康检查间隔过长，60 秒才发现故障期间请求全失败，典型 5 到 10 秒配合 unhealthy threshold 2；B 客户端缓存过期，注册中心已更新但客户端没刷新，缓解靠缩短拉取、重试摘除熔断、优雅下线四步；C 注册中心与客户端网络分区；D 实例数超过 10 个不是问题，现代注册中心能处理，可用分片订阅或标签过滤；常被忽略的是时钟漂移，需 NTP 同步">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">可靠性 = 列表新鲜度 × 健康判断准确性 × 网络可达性</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">三个正确选项：都在破坏这条公式</text>
      <rect x="6" y="38" width="328" height="54" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">A 健康检查间隔过长：实例 t=0 挂掉，60s 后才发现 → 60 秒请求全失败</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">间隔 5~10s 更合适，配合 unhealthy_threshold=2 → 10~20s 内发现</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">本质是权衡：间隔短损失小，但注册中心 / 后端压力更大</text>

      <rect x="6" y="98" width="328" height="54" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="112" font-size="7.5" fill="var(--fig-text)">B 客户端缓存过期：注册中心已更新，客户端没刷新 → 打到已下线实例</text>
      <text x="14" y="125" font-size="7.5" fill="var(--fig-text)">缓解：缩短拉取间隔（增加中心压力）· 失败重试 + 摘除（熔断器）</text>
      <text x="14" y="138" font-size="7.5" fill="var(--fig-text)">优雅下线：先从中心注销 → 等缓存刷新周期 → 处理存量 → 停进程</text>

      <rect x="6" y="158" width="328" height="42" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="172" font-size="7.5" fill="var(--fig-text)">C 网络分区：拉不到更新，一直用旧列表 → 新扩容发现不了、已下线还在调</text>
      <text x="14" y="185" font-size="7.5" fill="var(--fig-text)">缓解：多可用区部署 · 拉取失败要告警（不能默默失败）· 静态配置兜底</text>

      <text x="6" y="214" font-size="8.5" font-weight="700" fill="#e5484d">D 为什么错：实例数超过 10 个不是可靠性问题</text>
      <rect x="6" y="220" width="328" height="36" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="234" font-size="7.5" fill="var(--fig-text)">1000 个实例现代注册中心也能处理；列表大只影响带宽与内存，可做分片订阅</text>
      <text x="14" y="247" font-size="7.5" fill="var(--fig-text)">真正相关的是「列表新鲜度」与「健康判断」，不是实例数量</text>

      <text x="6" y="272" font-size="7.5" fill="var(--fig-muted)">还有一个常被忽略：时钟漂移 —— TTL 判断依赖时间，各节点必须 NTP 同步</text>
      <text x="6" y="285" font-size="7.5" fill="var(--fig-muted)">记住：不可靠 = 列表不新鲜 × 健康判断不准 × 网络不可达</text>
    </svg>
    <figcaption>问发现为什么不靠谱，先查列表新鲜度、健康判断与网络可达性；实例多不多并不是问题</figcaption>
  </figure>
</template>
