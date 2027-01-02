<script setup>
/**
 * 堡垒机如何做「权限审批」与「即时回收」（题 11515）。
 *
 * 核心洞察：权限不是给一次就永久，而是按需申请 + 到期自动收回；
 * 「禁用账号但在线会话仍在」最容易被忽略，强制登出必须用。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 342" role="img" aria-label="堡垒机权限审批与即时回收：四种授权模式是长期授权、有效期授权、临时授权、审批制。落地三件事：用户到用户组到资产到资产组按组授权不逐人逐机；命令过滤 rm -rf 等分拒绝、二次确认、仅记录，先观察两周再切拒绝；会话审计录像回放、命令记录、文件上传下载记录。即时回收四个场景：离职禁用账号冻结授权并删 SSH 公钥；项目结束批量回收；临时授权到期系统自动失效；疑似入侵立即禁用、强制登出所有会话、轮转凭据。定期审计四件事：导出 prod 权限清单、禁用 90 天未登录账号、查未回收临时授权、验证普通办公网直连生产 SSH 应连不上">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">权限不是给一次就永久，而是「按需申请 + 到期自动收回」</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">四种授权模式：默认有效期授权，高风险走审批制</text>
      <rect x="6" y="38" width="328" height="56" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="7.5" fill="var(--fig-text)">长期授权：永久有效 —— 仅极少数核心岗位</text>
      <text x="14" y="65" font-size="7.5" fill="var(--fig-text)">有效期授权：指定起止时间 —— 推荐，最常用</text>
      <text x="14" y="78" font-size="7.5" fill="var(--fig-text)">临时授权：申请后 N 小时内有效 —— 故障处理、临时任务</text>
      <text x="14" y="91" font-size="7.5" fill="var(--fig-text)">审批制：申请 → 审批 → 限时生效 —— 高风险主机</text>

      <text x="6" y="120" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">落地三件事：按组授权 + 命令过滤 + 会话审计</text>
      <rect x="6" y="126" width="328" height="56" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="140" font-size="7.5" fill="var(--fig-text)">用户 → 用户组 → 资产 → 资产组：权限授给「用户组 + 资产组」</text>
      <text x="14" y="153" font-size="7.5" fill="var(--fig-text)">命令过滤：rm -rf / mkfs / dd / DROP DATABASE → 拒绝 / 二次确认 / 仅记录</text>
      <text x="14" y="166" font-size="7.5" fill="var(--fig-text)">先「观察模式」跑两周再切拒绝，否则会拦正常运维</text>
      <text x="14" y="179" font-size="7.5" fill="var(--fig-text)">会话审计：全量录像可回放 + 命令记录 + 文件上传下载记录</text>

      <text x="6" y="208" font-size="8.5" font-weight="700" fill="#e5484d">即时回收：四个场景的动作</text>
      <rect x="6" y="214" width="328" height="58" rx="5" fill="#e5484d" opacity=".08" />
      <text x="14" y="228" font-size="7.5" fill="var(--fig-text)">离职：禁用账号 → 冻结所有授权 → 检查并删除其 SSH 公钥</text>
      <text x="14" y="241" font-size="7.5" fill="var(--fig-text)">项目结束：批量回收相关资产组授权　｜　临时授权到期：系统自动失效</text>
      <text x="14" y="254" font-size="7.5" fill="var(--fig-text)">疑似入侵：立即禁用 + 强制登出所有会话 + 轮转凭据</text>
      <text x="14" y="267" font-size="7.5" fill="var(--fig-text)">禁用了账号但在线会话仍在 —— 「断开所有会话」必须用</text>

      <text x="6" y="296" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">定期审计四件事：第 4 条最重要</text>
      <rect x="6" y="302" width="328" height="40" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="316" font-size="7.5" fill="var(--fig-text)">导出 prod 权限清单人工 review · 禁用 90 天未登录账号 · 查未回收的临时授权</text>
      <text x="14" y="329" font-size="7.5" fill="var(--fig-text)">从普通办公网机器尝试直连生产 SSH —— 应该连不上，否则审计全失效</text>
    </svg>
    <figcaption>按需申请、到期自动失效：离职删 SSH 公钥、可疑账号强制登出并轮转凭据，定期验证无法绕过堡垒机</figcaption>
  </figure>
</template>
