<script setup>
/**
 * Ansible Vault 是什么、密钥怎么管（题 6514）。
 *
 * 核心洞察：Vault 只保护静态文件；真正难的是 vault 密码（钥匙）怎么管 ——
 * 生产放 CI Secret 或密钥管理系统，用完即删并定期轮换。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="Ansible Vault：用密码加密敏感文件或变量，支持加密整文件、inline 单值推荐、执行时提供密码；vault 密码管理从明文文件、CI Secret、交互输入到密钥管理系统；生产流程是 CI Secret 写临时文件权限 600、用完即删、定期轮换；四个局限是只保护静态文件、目标机明文、日志泄漏要 no_log、轮换需重加密；大规模用专业密钥管理系统">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">Vault 只锁静态文件；真正难的是「钥匙怎么管」</text>

      <text x="6" y="32" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">Vault 是什么：用密码加密敏感文件或变量</text>
      <rect x="6" y="38" width="328" height="58" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">① 整文件：ansible-vault encrypt / edit / view  secrets.yml</text>
      <text x="14" y="64" font-size="8.5" fill="var(--fig-text)">② 单值 inline（推荐）：encrypt_string 生成 !vault | 块，贴进普通 yml</text>
      <text x="14" y="76" font-size="8.5" fill="var(--fig-text)">　→ 只有那一个值是密文，diff 与 review 都能正常做</text>
      <text x="14" y="88" font-size="8.5" fill="var(--fig-text)">③ 执行时给密码：--ask-vault-pass 或 --vault-password-file</text>

      <text x="6" y="116" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">真正的难点：vault 密码（钥匙）怎么管</text>
      <rect x="6" y="122" width="328" height="64" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="136" font-size="8.5" fill="var(--fig-text)">明文放控制机：❌ 差，仅测试　｜　CI 的 Secret 变量：✅ 好，推荐</text>
      <text x="14" y="148" font-size="8.5" fill="var(--fig-text)">交互输入（--ask-vault-pass）：✅ 好，手工执行</text>
      <text x="14" y="160" font-size="8.5" fill="var(--fig-text)">密钥管理系统（HashiCorp Vault / AWS KMS）：✅ 最好，大规模</text>
      <text x="14" y="172" font-size="8.5" fill="var(--fig-text)">生产：CI Secret → 临时文件 chmod 600 → 用完即删（trap）→ 定期轮换</text>

      <text x="6" y="206" font-size="9.5" font-weight="700" fill="#e5484d">四个必须知道的局限</text>
      <rect x="6" y="212" width="328" height="64" rx="4" fill="#e5484d" opacity=".1" />
      <text x="14" y="226" font-size="8.5" fill="var(--fig-text)">① 只保护静态文件：运行时内存、日志、目标机配置仍可能明文</text>
      <text x="14" y="238" font-size="8.5" fill="var(--fig-text)">② 落到目标机的 config.yml 仍是明文，有权限的用户都能看</text>
      <text x="14" y="250" font-size="8.5" fill="var(--fig-text)">③ debug 会打印变量到日志 → 敏感 task 配 no_log: true</text>
      <text x="14" y="262" font-size="8.5" fill="var(--fig-text)">④ 换密码要重加密所有文件；inline 只影响那几行，轮换更容易</text>

      <rect x="6" y="282" width="328" height="36" rx="4" fill="var(--fig-node-d)" opacity=".1" />
      <text x="14" y="295" font-size="8.5" fill="var(--fig-text)">选型：Ansible Vault = 少量、静态、随代码走的密钥</text>
      <text x="14" y="307" font-size="8.5" fill="var(--fig-text)">HashiCorp Vault / AWS Secrets Manager = 动态、短期、需审计 → 大规模用它</text>
    </svg>
    <figcaption>Vault 只保护静态文件：密钥交给 CI Secret 或密钥管理系统，用完即删并定期轮换</figcaption>
  </figure>
</template>
