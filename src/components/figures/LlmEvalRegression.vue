<script setup>
/**
 * Prompt / 模型升级后如何确认输出没变差、评测集怎么建（题 13100）。
 *
 * 核心洞察：概率系统要靠固定评测集做回归，而不是人工抽查几个例子 ——
 * 评测集从真实流量分层取、能判分，并与基线按维度对比，不降才灰度。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 380" role="img" aria-label="AI 评测与回归：AI 输出不确定，断言要从精确匹配变成代表性样本上的统计指标；评测集从真实流量抽样、分层覆盖：常见问题防退化、边界问题防崩、历史 badcase 防复发、对抗样本防安全回退；50 到 200 条精心分层、标注要能判分；三种评分方式规则断言、LLM as Judge、人工抽查；上线流程跑固定评测集与基线对比，不降才灰度，任一关键指标下降就拦下，不只看总分；评测集进版本管理、进 CI、线上持续抽样、badcase 持续追加">
      <text x="6" y="12" font-size="9.5" fill="var(--fig-muted)">升级不能靠「看起来还行」：固定评测集回归，不降级才灰度</text>

      <text x="6" y="32" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">为什么必须做评测</text>
      <rect x="6" y="38" width="328" height="42" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="52" font-size="8.5" fill="var(--fig-text)">AI 输出是自然语言且不确定：不能 expect(answer).toBe('重启 nginx')</text>
      <text x="14" y="66" font-size="8.5" fill="var(--fig-text)">断言改成统计：在一批有代表性的样本上算质量分，而不是只看几个例子</text>

      <text x="6" y="100" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">评测集怎么建：从真实流量抽，分层覆盖（50~200 条）</text>
      <rect x="6" y="106" width="160" height="42" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="119" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">常见问题</text>
      <text x="14" y="132" font-size="8.5" fill="var(--fig-text)">高频 query 是大头</text>
      <text x="14" y="144" font-size="8.5" fill="var(--fig-text)">防退化，先保它</text>
      <rect x="174" y="106" width="160" height="42" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="182" y="119" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">边界问题</text>
      <text x="182" y="132" font-size="8.5" fill="var(--fig-text)">超长输入 / 空输入 / 异常语言</text>
      <text x="182" y="144" font-size="8.5" fill="var(--fig-text)">防崩</text>
      <rect x="6" y="152" width="160" height="42" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="14" y="165" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">曾经出错（badcase）</text>
      <text x="14" y="178" font-size="8.5" fill="var(--fig-text)">防复发，最该长期保留</text>
      <text x="14" y="190" font-size="8.5" fill="var(--fig-text)">每次 badcase 都追加进评测集</text>
      <rect x="174" y="152" width="160" height="42" rx="4" fill="var(--fig-node-b)" opacity=".1" />
      <text x="182" y="165" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">对抗样本</text>
      <text x="182" y="178" font-size="8.5" fill="var(--fig-text)">提示词注入 / 诱导性提问</text>
      <text x="182" y="190" font-size="8.5" fill="var(--fig-text)">防安全回退</text>

      <text x="6" y="212" font-size="8.5" fill="var(--fig-text)">来源：从线上日志抽样，不自己编（手写样本更「干净」，分数虚高）</text>
      <text x="6" y="224" font-size="8.5" fill="var(--fig-text)">标注要能判分：唯一答案看关键事实命中；开放问题按准确性 / 完整性 / 可追溯打分</text>

      <text x="6" y="244" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">怎么评：三种方式按成本从低到高结合</text>
      <rect x="6" y="250" width="104" height="42" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="264" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">① 规则断言</text>
      <text x="14" y="277" font-size="8.5" fill="var(--fig-text)">便宜、稳定</text>
      <text x="14" y="288" font-size="8.5" fill="var(--fig-text)">事实命中 / 禁敏感词</text>
      <rect x="118" y="250" width="104" height="42" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="126" y="264" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">② LLM as Judge</text>
      <text x="126" y="277" font-size="8.5" fill="var(--fig-text)">强模型按 rubric</text>
      <text x="126" y="288" font-size="8.5" fill="var(--fig-text)">需与人工标注对齐</text>
      <rect x="230" y="250" width="104" height="42" rx="4" fill="var(--fig-node-c)" opacity=".1" />
      <text x="238" y="264" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">③ 人工抽查</text>
      <text x="238" y="277" font-size="8.5" fill="var(--fig-text)">成本最高</text>
      <text x="238" y="288" font-size="8.5" fill="var(--fig-text)">校准 + 判定高风险</text>

      <text x="6" y="312" font-size="8.5" font-weight="700" fill="var(--fig-node-d)">上线流程：固定评测集跑回归，与基线按维度对比</text>
      <rect x="6" y="318" width="74" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="43" y="335" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">候选版本</text>
      <path d="M80 331 H90" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-13100)" />
      <rect x="90" y="318" width="74" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="127" y="335" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">跑固定评测集</text>
      <path d="M164 331 H174" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-13100)" />
      <rect x="174" y="318" width="74" height="26" rx="4" fill="var(--fig-node-d)" opacity=".12" />
      <text x="211" y="335" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">与基线对比</text>
      <path d="M248 331 H258" stroke="var(--fig-muted)" stroke-width="1.2" fill="none" marker-end="url(#arr-13100)" />
      <rect x="258" y="318" width="76" height="26" rx="4" fill="var(--fig-node-a)" opacity=".15" />
      <text x="296" y="335" font-size="8.5" text-anchor="middle" fill="var(--fig-node-a)">不降 → 灰度</text>

      <text x="6" y="360" font-size="8.5" fill="#e5484d">任一关键指标下降 → 拦下并查 badcase；不要只看总分，某一类可能集体退化</text>
      <text x="6" y="374" font-size="8.5" fill="var(--fig-muted)">运维四件事：评测集进版本管理 · 评测进 CI · 线上持续抽样 · badcase 追加进评测集</text>

      <defs>
        <marker id="arr-13100" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--fig-muted)" />
        </marker>
      </defs>
    </svg>
    <figcaption>评测集从真实流量分层建并进 CI；与基线按维度比，不降才灰度，badcase 持续回灌</figcaption>
  </figure>
</template>
