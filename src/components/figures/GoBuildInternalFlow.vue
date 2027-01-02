<script setup>
/**
 * Go 开源组件编译并部署到内网的完整流程（题 16041）。
 *
 * 核心洞察：生产只认 release tag + 校验和；静态编译（CGO_ENABLED=0）、
 * 依赖离线化、非 root 镜像、有状态组件的持久化与备份，缺一不可。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="Go 开源组件（如 etcd）内网编译部署流程：一固定 release tag 不用 main；二处理依赖 vendor 或内网 GOPROXY；三静态编译 CGO_ENABLED=0 GOOS=linux GOARCH=amd64，-s -w 去符号、-X 注入版本；四用 file 与 --version 验证产物；五多阶段构建镜像，运行在 distroless nonroot；六配置部署：持久卷、奇数节点、端口双向、探针与优雅退出。运维三件事：版本可追溯、配置外置、备份。常见坑：CGO、没固定版本、依赖公网、缺 CA 证书、时区差 8 小时、以 root 运行">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">接手 Go 开源组件的完整链路：固定版本 → 编译 → 镜像 → 部署验证</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">①~⑥ 从源码到内网部署（生产只认 release tag + 校验和）</text>
      <rect x="6" y="38" width="328" height="150" rx="5" fill="var(--fig-node-a)" opacity=".08" />
      <text x="14" y="54" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">① 固定版本</text>
      <text x="80" y="54" font-size="8.5" fill="var(--fig-text)">checkout v3.5.15（release tag，不用 main）+ verify-tag</text>
      <text x="14" y="78" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">② 处理依赖</text>
      <text x="80" y="78" font-size="8.5" fill="var(--fig-text)">vendor 离线或自建 GOPROXY；看 go.mod 的 go 版本要求</text>
      <text x="14" y="102" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">③ 编译产物</text>
      <text x="80" y="102" font-size="8.5" fill="var(--fig-text)">CGO_ENABLED=0；跨平台 GOOS/GOARCH；-s -w -X 写版本</text>
      <text x="14" y="126" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">④ 验证产物</text>
      <text x="80" y="126" font-size="8.5" fill="var(--fig-text)">file 确认 statically linked；./etcd --version 核对版本与 SHA</text>
      <text x="14" y="150" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">⑤ 构建镜像</text>
      <text x="80" y="150" font-size="8.5" fill="var(--fig-text)">多阶段：golang 编译 → distroless:nonroot（非 root）</text>
      <text x="14" y="174" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">⑥ 配置部署</text>
      <text x="80" y="174" font-size="8.5" fill="var(--fig-text)">挂持久卷、奇数节点3/5/7、2379/2380 双向通；探针+优雅退出</text>

      <text x="6" y="208" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">运维必做三件事</text>
      <rect x="6" y="214" width="104" height="44" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="14" y="227" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">① 版本可追溯</text>
      <text x="14" y="240" font-size="8.5" fill="var(--fig-text)">version 注入日志/指标</text>
      <text x="14" y="252" font-size="8.5" fill="var(--fig-text)">线上跑哪个版本一眼看到</text>
      <rect x="118" y="214" width="104" height="44" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="126" y="227" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">② 配置外置</text>
      <text x="126" y="240" font-size="8.5" fill="var(--fig-text)">配置文件 / 环境变量</text>
      <text x="126" y="252" font-size="8.5" fill="var(--fig-text)">覆盖默认值，镜像可复用</text>
      <rect x="230" y="214" width="104" height="44" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="238" y="227" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">③ 备份策略</text>
      <text x="238" y="240" font-size="8.5" fill="var(--fig-text)">etcdctl snapshot save</text>
      <text x="238" y="252" font-size="8.5" fill="var(--fig-text)">定期 + 异地 + 演练恢复</text>

      <text x="6" y="280" font-size="8.5" font-weight="700" fill="#e5484d">常见坑</text>
      <rect x="6" y="286" width="328" height="64" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="300" font-size="8.5" fill="var(--fig-text)">CGO → 容器启动失败 → CGO_ENABLED=0；没固定版本 → 不同人编出不同二进制</text>
      <text x="14" y="313" font-size="8.5" fill="var(--fig-text)">依赖公网 → vendor / 内网 proxy；缺 CA 证书 → x509；</text>
      <text x="14" y="326" font-size="8.5" fill="var(--fig-text)">时区差 8h → 拷 zoneinfo / 设 TZ</text>
      <text x="14" y="339" font-size="8.5" fill="var(--fig-text)">以 root 运行 → 安全扫描不过 → 用 distroless:nonroot</text>

      <text x="6" y="364" font-size="8.5" fill="var(--fig-muted)">验收：静态链接 · --version 正确 · 容器启动无报错 · 探针正常</text>
      <text x="6" y="377" font-size="8.5" fill="var(--fig-muted)">数据目录持久化 · 非 root（UID 65532）· SIGTERM 能优雅退出</text>
    </svg>
    <figcaption>固定 release tag、CGO_ENABLED=0 静态编译、多阶段镜像；版本注入与备份让线上可追溯可恢复</figcaption>
  </figure>
</template>
