<script setup>
/**
 * 注册中心整体不可用的影响面与降级方案（题 15019）。
 *
 * 核心洞察：注册中心的可用性 = 客户端缓存质量 × 注册中心高可用程度 ——
 * 前者常被忽略，却是故障时真正的保命符。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 364" role="img" aria-label="注册中心不可用：影响面取决于 AP 模式与客户端缓存；服务间调用靠本地缓存基本无影响，新实例注册不上、实例下线仍被调用、新服务启动失败、配置变更失效；Eureka 30 秒拉一次缓存在内存，Nacos 有本地磁盘缓存；降级四招是静态配置兜底、DNS 兜底、延长缓存 TTL、快速恢复；预防靠注册中心集群、客户端磁盘缓存、双端监控与演练；最容易忽略的是注册与配置一体时配置同步失效">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">注册中心可用性 = 客户端缓存质量 × 注册中心高可用程度</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 影响面先分类：AP 模式 + 客户端缓存决定影响大小</text>
      <rect x="6" y="38" width="328" height="68" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">服务间调用：AP 模式用本地缓存 → 基本无影响</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">新实例上线：注册不上去，其他服务发现不了它</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">实例下线：缓存未更新 → 仍在调用 · 请求失败</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">新服务启动：拉不到列表 → 启动失败 · 配置变更（Nacos）失效</text>

      <text x="6" y="122" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 客户端缓存是生命线：必须确认的三件事</text>
      <rect x="6" y="128" width="328" height="50" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="142" font-size="7.5" fill="var(--fig-text)">Eureka：每 30s 拉一次列表缓存在内存 → 挂 5 分钟调用照常</text>
      <text x="14" y="155" font-size="7.5" fill="var(--fig-text)">Nacos：本地磁盘缓存（~/.nacos/）→ 重启应用也能恢复列表</text>
      <text x="14" y="168" font-size="7.5" fill="var(--fig-text)">三问：开了本地缓存吗 · 持久化了吗 · 缓存 TTL 多久失效</text>

      <text x="6" y="196" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 降级四招：先兜底，再恢复</text>
      <rect x="6" y="202" width="328" height="66" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="216" font-size="7.5" fill="var(--fig-text)">① 静态配置兜底：核心服务写死本地地址，只适合少量服务</text>
      <text x="14" y="229" font-size="7.5" fill="var(--fig-text)">② DNS 兜底：改用 K8s Service DNS 或内部 DNS（要提前配两套）</text>
      <text x="14" y="242" font-size="7.5" fill="var(--fig-text)">③ 延长缓存 TTL：故障时切永不过期（风险：可能调到已下线实例）</text>
      <text x="14" y="255" font-size="7.5" fill="var(--fig-text)">④ 快速恢复：Nacos 至少 3 节点 / Eureka 至少 2 节点、跨可用区</text>

      <text x="6" y="286" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">④ 预防：别让降级只停留在纸面</text>
      <rect x="6" y="292" width="328" height="42" rx="5" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="306" font-size="7.5" fill="var(--fig-text)">客户端：开本地缓存 + 磁盘持久化 + 失效策略可配（可临时延长）</text>
      <text x="14" y="319" font-size="7.5" fill="var(--fig-text)">监控两端：中心节点 / 延迟 / 连接数；客户端最后成功拉取超时告警</text>
      <text x="14" y="332" font-size="7.5" fill="var(--fig-text)">定期演练：停 1 个节点验证无感知；停整个中心验证降级有效</text>

      <text x="6" y="350" font-size="7.5" fill="var(--fig-muted)">最容易忽略：注册 + 配置一体（Nacos）挂了，动态配置和降级开关也改不了</text>
    </svg>
    <figcaption>客户端本地缓存是故障时的保命符：四招降级兜底，再让注册中心自身高可用 + 定期演练</figcaption>
  </figure>
</template>
