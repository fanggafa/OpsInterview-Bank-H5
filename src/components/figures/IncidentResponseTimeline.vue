<script setup>
/**
 * P0 故障 30 分钟处理时间轴（题 14518）。
 *
 * 核心洞察：故障处置的每一分钟都有明确目标 —— 前 5 分钟是「确认 + 定级」，
 * 接下来是「止损优先于定位」，15 分钟一次固定同步。顺序错了，技术再好也会拖长恢复。
 */
</script>

<template>
  <figure class="fig">
    <svg
      viewBox="0 0 340 348"
      role="img"
      aria-label="P0 故障处理时间轴：0-5 分钟确认定级、5-15 分钟止损、15-25 分钟定位修复、25-30 分钟恢复验证，全程每 15 分钟同步"
    >
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">30 分钟四个阶段，止损永远优先于定位根因</text>

      <!-- 时间轴主线 -->
      <line x1="10" y1="34" x2="10" y2="316" stroke="var(--fig-muted)" stroke-width="1.5" />

      <!-- 阶段 1：0-5 分钟 -->
      <circle cx="10" cy="42" r="4" fill="var(--fig-node-a)" />
      <text x="22" y="40" font-size="8" font-weight="700" fill="var(--fig-node-a)">0–5 分钟 · 确认与定级</text>
      <text x="22" y="53" font-size="7.5" fill="var(--fig-text)">① 确认告警真实性（不是误报）</text>
      <text x="22" y="65" font-size="7.5" fill="var(--fig-text)">② 看影响面：多少用户、哪个功能、是否影响钱</text>
      <text x="22" y="77" font-size="7.5" fill="var(--fig-text)">③ 定级 P0，拉起故障群 + 指定 IC</text>
      <text x="22" y="89" font-size="7" font-weight="700" fill="#e5484d">不要在这一步就深挖根因</text>

      <!-- 阶段 2：5-15 分钟 -->
      <circle cx="10" cy="110" r="4" fill="var(--fig-node-b)" />
      <text x="22" y="108" font-size="8" font-weight="700" fill="var(--fig-node-b)">5–15 分钟 · 止损（最高优先级）</text>
      <text x="22" y="121" font-size="7.5" fill="var(--fig-text)">按「成本从低到高」尝试：</text>

      <rect x="22" y="126" width="148" height="20" rx="3" fill="var(--fig-node-b)" opacity=".14" />
      <text x="28" y="140" font-size="7" fill="var(--fig-text)">① 回滚最近变更（最快，先看有无发布）</text>

      <rect x="22" y="150" width="148" height="20" rx="3" fill="var(--fig-node-b)" opacity=".14" />
      <text x="28" y="164" font-size="7" fill="var(--fig-text)">② 切流量 / 摘异常实例</text>

      <rect x="22" y="174" width="148" height="20" rx="3" fill="var(--fig-node-b)" opacity=".14" />
      <text x="28" y="188" font-size="7" fill="var(--fig-text)">③ 关功能开关 / 降级</text>

      <rect x="22" y="198" width="148" height="20" rx="3" fill="var(--fig-node-b)" opacity=".14" />
      <text x="28" y="212" font-size="7" fill="var(--fig-text)">④ 扩容 / 重启（最慢，最后考虑）</text>

      <!-- 阶段 3：15-25 分钟 -->
      <circle cx="10" cy="236" r="4" fill="var(--fig-node-c)" />
      <text x="22" y="234" font-size="8" font-weight="700" fill="var(--fig-node-c)">15–25 分钟 · 定位与修复</text>
      <text x="22" y="247" font-size="7.5" fill="var(--fig-text)">止损后再找根因；边查边同步，不要沉默</text>
      <text x="22" y="259" font-size="7.5" fill="var(--fig-text)">按「指标 → 链路 → 日志」收敛定位范围</text>

      <!-- 阶段 4：25-30 分钟 -->
      <circle cx="10" cy="278" r="4" fill="var(--fig-node-c)" />
      <text x="22" y="276" font-size="8" font-weight="700" fill="var(--fig-node-c)">25–30 分钟 · 恢复验证</text>
      <text x="22" y="289" font-size="7.5" fill="var(--fig-text)">确认指标真的回落（不是暂时回升）</text>
      <text x="22" y="301" font-size="7.5" fill="var(--fig-text)">留观察窗口，准备二次止损预案</text>
      <text x="22" y="313" font-size="7.5" fill="var(--fig-text)">在群里宣布恢复 + 约定复盘时间</text>

      <!-- 右侧：同步节奏 -->
      <rect x="176" y="34" width="158" height="58" rx="4" fill="var(--fig-node-a)" opacity=".1" />
      <rect x="176" y="34" width="158" height="58" rx="4" fill="none" stroke="var(--fig-node-a)" stroke-width="1" />
      <text x="182" y="48" font-size="7.5" font-weight="700" fill="var(--fig-node-a)">同步节奏（贯穿全程）</text>
      <text x="182" y="61" font-size="7" fill="var(--fig-text)">每 15 分钟主动同步一次</text>
      <text x="182" y="73" font-size="7" fill="var(--fig-text)">即使没进展也要报「下一步是 X」</text>
      <text x="182" y="85" font-size="7" fill="var(--fig-muted)">由 CL 负责，不打断 IC 排查</text>

      <!-- 右侧：常见错误 -->
      <rect x="176" y="100" width="158" height="94" rx="4" fill="#e5484d" opacity=".08" />
      <rect x="176" y="100" width="158" height="94" rx="4" fill="none" stroke="#e5484d" stroke-width="1" />
      <text x="182" y="114" font-size="7.5" font-weight="700" fill="#e5484d">拖长恢复的四种做法</text>
      <text x="182" y="128" font-size="7" fill="var(--fig-text)">✗ 先查根因再止损</text>
      <text x="182" y="142" font-size="7" fill="var(--fig-text)">✗ 一个人同时指挥和排查</text>
      <text x="182" y="156" font-size="7" fill="var(--fig-text)">✗ 多头信息，没人掌握全局</text>
      <text x="182" y="170" font-size="7" fill="var(--fig-text)">✗ 沉默排查，干系人不断来问</text>
      <text x="182" y="186" font-size="7" font-weight="700" fill="#e5484d">每一条都在消耗排查者的注意力</text>

      <!-- 右侧：角色 -->
      <rect x="176" y="204" width="158" height="76" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <rect x="176" y="204" width="158" height="76" rx="4" fill="none" stroke="var(--fig-node-b)" stroke-width="1" />
      <text x="182" y="218" font-size="7.5" font-weight="700" fill="var(--fig-node-b)">三个角色（P0 必须分开）</text>
      <text x="182" y="232" font-size="7" fill="var(--fig-text)">IC 指挥：定优先级、拍板回滚</text>
      <text x="182" y="246" font-size="7" fill="var(--fig-text)">TL 技术：带人排查、定方案</text>
      <text x="182" y="260" font-size="7" fill="var(--fig-text)">CL 沟通：内外同步、更新状态页</text>
      <text x="182" y="274" font-size="7" fill="var(--fig-muted)">IC 不亲自排查，否则失去全局</text>

      <!-- 右侧：事后 -->
      <rect x="176" y="290" width="158" height="42" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <rect x="176" y="290" width="158" height="42" rx="4" fill="none" stroke="var(--fig-node-c)" stroke-width="1" />
      <text x="182" y="304" font-size="7.5" font-weight="700" fill="var(--fig-node-c)">48 小时内完成</text>
      <text x="182" y="317" font-size="7" fill="var(--fig-text)">时间线还原 + 改进项（有 owner 和日期）</text>
    </svg>
    <figcaption>
      故障处置的核心是「止损 &gt; 定位」：先让用户能用，再找为什么坏。<br />
      三件事最容易被跳过 —— 定级（决定叫醒谁）、同步（避免反复打扰）、复盘（防止重演）。
    </figcaption>
  </figure>
</template>

<style scoped>
@import './figure-base.css';
</style>
