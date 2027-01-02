<script setup>
/**
 * 平台自建、商业采购、开源二开的决策框架与 TCO（题 16535）。
 *
 * 核心洞察：小团队先买通用能力，人力留给编排与策略这类差异化部分；
 * 隐性成本比显性投入更决定成败 —— 开源只是 License 免费，二开的人力往往更贵。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="平台自建、商业采购、开源二开的取舍：三条路各有显性与隐性成本，自研显性 3 人 12 个月、隐性需求排不完；商业采购显性 License 加实施、隐性定制要等排期；开源二开显性零 License、隐性插件维护、版本升级、前端人力。三个决策变量：差异化程度决定自建哪一层，成熟度决定买通用能力，团队结构决定要不要碰二开。200 人研发 3 人平台组的最稳组合是通用买、差异化自建，两周做 PoC 验证集成点，不要三线并行">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">小团队先买通用能力，人力留给编排与策略这类差异化部分</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 三条路的成本结构：隐性成本比显性更贵</text>
      <rect x="6" y="40" width="104" height="90" rx="4" fill="var(--fig-node-a)" opacity=".12" />
      <text x="12" y="54" font-size="8.5" font-weight="700" fill="var(--fig-node-a)">自研</text>
      <text x="12" y="68" font-size="8.5" fill="var(--fig-text)">显性：3 人 × 12 月</text>
      <text x="12" y="81" font-size="8.5" fill="var(--fig-text)">隐性：需求永远</text>
      <text x="12" y="93" font-size="8.5" fill="var(--fig-text)">排不完，第二年</text>
      <text x="12" y="105" font-size="8.5" fill="var(--fig-text)">才追平</text>
      <text x="12" y="121" font-size="8.5" fill="var(--fig-node-a)">适合：差异化</text>

      <rect x="118" y="40" width="104" height="90" rx="4" fill="var(--fig-node-b)" opacity=".12" />
      <text x="124" y="54" font-size="8.5" font-weight="700" fill="var(--fig-node-b)">商业采购</text>
      <text x="124" y="68" font-size="8.5" fill="var(--fig-text)">显性：License</text>
      <text x="124" y="81" font-size="8.5" fill="var(--fig-text)">+ 实施费</text>
      <text x="124" y="93" font-size="8.5" fill="var(--fig-text)">隐性：定制等</text>
      <text x="124" y="105" font-size="8.5" fill="var(--fig-text)">排期，集成受限</text>
      <text x="124" y="121" font-size="8.5" fill="var(--fig-node-b)">适合：通用能力</text>

      <rect x="230" y="40" width="104" height="90" rx="4" fill="var(--fig-node-c)" opacity=".12" />
      <text x="236" y="54" font-size="8.5" font-weight="700" fill="var(--fig-node-c)">开源二开</text>
      <text x="236" y="68" font-size="8.5" fill="var(--fig-text)">显性：0 License</text>
      <text x="236" y="81" font-size="8.5" fill="var(--fig-text)">隐性：插件维护</text>
      <text x="236" y="93" font-size="8.5" fill="var(--fig-text)">版本升级跟不</text>
      <text x="236" y="105" font-size="8.5" fill="var(--fig-text)">上，缺前端人力</text>
      <text x="236" y="121" font-size="8.5" fill="var(--fig-node-c)">适合：有前端</text>

      <text x="6" y="154" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② 三个决策变量</text>
      <rect x="6" y="160" width="328" height="52" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="174" font-size="8.5" fill="var(--fig-text)">差异化程度：编排策略、配额模型是否构成竞争力 → 构成就自建这层</text>
      <text x="14" y="187" font-size="8.5" fill="var(--fig-text)">成熟度：服务目录、环境开通是通用能力 → 优先买或用开源</text>
      <text x="14" y="200" font-size="8.5" fill="var(--fig-text)">团队结构：有没有前端 / 全栈人力 → 没有就别碰二次开发</text>

      <text x="6" y="232" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">③ 200 人研发、3 人平台组的选法</text>
      <rect x="6" y="238" width="328" height="52" rx="5" fill="var(--fig-node-a)" opacity=".1" />
      <text x="14" y="252" font-size="8.5" fill="var(--fig-text)">通用买：目录 + 环境开通交给商业产品</text>
      <text x="14" y="265" font-size="8.5" fill="var(--fig-text)">差异化自建：三人组精力放在编排、策略与度量</text>
      <text x="14" y="278" font-size="8.5" fill="var(--fig-text)">两周内做 PoC 只验集成点：对接现有 CI、读 K8s、单点登录</text>

      <text x="6" y="312" font-size="8.5" fill="var(--fig-muted)">反模式：三线并行各跑三个月 = 三个人各做一个 demo，最后还得再选半年</text>
    </svg>
    <figcaption>通用能力买、差异化自建：开源只是 License 免费，隐性人力往往更贵；用两周 PoC 验证集成点后一次决策</figcaption>
  </figure>
</template>
