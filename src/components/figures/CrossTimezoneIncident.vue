<script setup>
/**
 * 跨时区 / 跨团队故障协作的责任与断层（题 14539）。
 *
 * 核心洞察：跨时区协作最容易出问题的不是技术，而是「责任真空」和「信息断层」。
 * 解法是把「主责时区」定死，并且交接必须是活人对话，不能是文档留言。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label="跨时区协作：主责时区按时段轮转，交接必须语音对话；左侧标出四个高频问题及应对"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">主责时区定死 + 活人交接，是两个核心机制</text>

      <!-- 时区时间条 -->
      <text x="6" y="30" font-size="8.5" font-weight="700" fill="var(--fig-text)">主责时段（按 24 小时切分）</text>

      <!-- 24 小时轴 -->
      <rect x="6" y="38" width="108" height="24" fill="var(--fig-node-a)" opacity=".55" />
      <rect x="114" y="38" width="108" height="24" fill="var(--fig-node-b)" opacity=".55" />
      <rect x="222" y="38" width="112" height="24" fill="var(--fig-node-c)" opacity=".55" />

      <text x="14" y="54" font-size="7" font-weight="700" fill="var(--fig-text)">A 区 00–08</text>
      <text x="122" y="54" font-size="7" font-weight="700" fill="var(--fig-text)">B 区 08–16</text>
      <text x="230" y="54" font-size="7" font-weight="700" fill="var(--fig-text)">C 区 16–24</text>

      <text x="14" y="75" font-size="7" fill="var(--fig-muted)">（示例：每 8 小时一班，覆盖全天）</text>

      <!-- 核心规则 -->
      <rect x="6" y="84" width="328" height="30" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="14" y="98" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">规则：主责时区在岗期间全权负责；非主责时区只做止损，不做根因修复</text>
      <text x="14" y="110" font-size="7" fill="var(--fig-text)">避免「两边都在查，改配置互相冲突」</text>

      <!-- 交接 -->
      <text x="6" y="134" font-size="8.5" font-weight="700" fill="var(--fig-text)">交接方式：灵魂是「活人说一遍」</text>

      <rect x="6" y="142" width="160" height="66" rx="3" fill="#e5484d" opacity=".08" />
      <text x="13" y="156" font-size="7.5" font-weight="700" fill="#e5484d">✗ 文档留言交接</text>
      <text x="13" y="169" font-size="7" fill="var(--fig-text)">「数据库有点慢，你们盯一下」</text>
      <text x="13" y="182" font-size="7" fill="var(--fig-muted)">→ 对方不知道「慢到什么程度」</text>
      <text x="13" y="194" font-size="7" fill="var(--fig-muted)">→ 不知道「已经做了什么」</text>
      <text x="13" y="205" font-size="7" fill="var(--fig-muted)">→ 容易重复操作</text>

      <rect x="174" y="142" width="160" height="66" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="181" y="156" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">✓ 15 分钟语音交接</text>
      <text x="181" y="169" font-size="7" fill="var(--fig-text)">当前状态（哪些告警在响）</text>
      <text x="181" y="182" font-size="7" fill="var(--fig-text)">正在排查的可疑点</text>
      <text x="181" y="194" font-size="7" fill="var(--fig-text)">已做的操作（防重复/冲突）</text>
      <text x="181" y="205" font-size="7" fill="var(--fig-text)">下一步计划 + 谁已知情</text>

      <!-- 四个高频问题 -->
      <text x="6" y="232" font-size="8.5" font-weight="700" fill="#e5484d">四个高频问题</text>

      <rect x="6" y="240" width="160" height="34" rx="3" fill="#e5484d" opacity=".07" />
      <text x="12" y="253" font-size="7.5" font-weight="700" fill="#e5484d">责任推诿</text>
      <text x="12" y="266" font-size="7" fill="var(--fig-text)">→ 服务归属表 + 兜底负责人</text>

      <rect x="174" y="240" width="160" height="34" rx="3" fill="#e5484d" opacity=".07" />
      <text x="180" y="253" font-size="7.5" font-weight="700" fill="#e5484d">信息断层</text>
      <text x="180" y="266" font-size="7" fill="var(--fig-text)">→ 强制语音 + 共享时间线</text>

      <rect x="6" y="278" width="160" height="34" rx="3" fill="#e5484d" opacity=".07" />
      <text x="12" y="291" font-size="7.5" font-weight="700" fill="#e5484d">重复操作</text>
      <text x="12" y="304" font-size="7" fill="var(--fig-text)">→ 单一信息源 + 操作前声明</text>

      <rect x="174" y="278" width="160" height="34" rx="3" fill="#e5484d" opacity=".07" />
      <text x="180" y="291" font-size="7.5" font-weight="700" fill="#e5484d">定级不一致</text>
      <text x="180" y="304" font-size="7" fill="var(--fig-text)">→ 由主责团队定级，他人跟随</text>

      <!-- 底线 -->
      <rect x="6" y="320" width="328" height="20" rx="3" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="334" font-size="7.5" fill="var(--fig-node-c)">宁可多叫醒一个人，也不要等对方上班 —— 前提是有明确的升级规则</text>
    </svg>
    <figcaption>
      跨时区协作的两个机制：主责时区全权负责（避免双重操作），活人语音交接（避免信息断层）。<br />
      比「等对方上班」更便宜的是一次不愉快的电话。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
