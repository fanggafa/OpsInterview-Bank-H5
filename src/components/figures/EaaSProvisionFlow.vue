<script setup>
/**
 * 自助开环境（EaaS）的实现：编排、幂等与回收（题 16536）。
 *
 * 核心洞察：超时不等于失败 —— 脏状态来自「以为失败又重试」；
 * 用确定性命名 + 声明式收敛 + 步骤状态机 + 补偿，把重试变成幂等续跑。
 */
</script>

<template>
  <figure class="fig">
    <svg viewBox="0 0 340 326" role="img" aria-label="自助开环境 EaaS 的实现：五步依次创建 namespace、配额、RDS、DNS 记录、证书；第 3 步超时失败后用户重试会产生脏状态，因为超时不等于失败。四个必要设计：确定性命名、声明式 apply 收敛、步骤状态机从失败步续跑、超时后先 describe 查证再决定创建或跳过。回滚用补偿不用事务，跨系统进不了同一事务，正向登记补偿动作，失败时逆序补偿且补偿本身也要幂等。回收靠 TTL 标签清理与 webhook 销毁两条路都要有">
      <text x="6" y="14" font-size="10" fill="var(--fig-muted)">超时不等于失败：脏状态来自「以为失败又重试」</text>

      <text x="6" y="34" font-size="9.5" font-weight="700" fill="var(--fig-node-a)">① 五步编排：跨 K8s、数据库、DNS、CA</text>
      <rect x="6" y="40" width="62" height="26" rx="3" fill="var(--fig-node-a)" opacity=".12" />
      <text x="37" y="57" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">① ns</text>
      <rect x="74" y="40" width="62" height="26" rx="3" fill="var(--fig-node-a)" opacity=".12" />
      <text x="105" y="57" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">② 配额</text>
      <rect x="142" y="40" width="62" height="26" rx="3" fill="#e5484d" opacity=".14" />
      <text x="173" y="57" font-size="8.5" text-anchor="middle" fill="#e5484d">③ RDS 超时</text>
      <rect x="210" y="40" width="56" height="26" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="238" y="57" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">④ DNS</text>
      <rect x="272" y="40" width="62" height="26" rx="3" fill="var(--fig-node-b)" opacity=".12" />
      <text x="303" y="57" font-size="8.5" text-anchor="middle" fill="var(--fig-text)">⑤ 证书</text>

      <text x="6" y="84" font-size="8.5" fill="var(--fig-text)">第 3 步超时：调用方认为失败，服务端其实还在创建 → 用户重试 → 第二份资源</text>

      <text x="6" y="108" font-size="9.5" font-weight="700" fill="var(--fig-node-b)">② 四个必要设计：让重试变成幂等续跑</text>
      <rect x="6" y="114" width="328" height="64" rx="5" fill="var(--fig-node-b)" opacity=".1" />
      <text x="14" y="128" font-size="8.5" fill="var(--fig-text)">确定性命名：资源名由申请单 id 派生，如 env-8842-db，重复 apply 落同一对象</text>
      <text x="14" y="141" font-size="8.5" fill="var(--fig-text)">声明式收敛：每步 create-or-update；云 API 先 describe 再 reconcile</text>
      <text x="14" y="154" font-size="8.5" fill="var(--fig-text)">步骤状态机：pending / running / done / failed 落库，重试从第一个非 done 续跑</text>
      <text x="14" y="167" font-size="8.5" fill="var(--fig-text)">查证代替假设：超时后先 describe 一次确认是否存在，再决定 create 还是跳过</text>

      <text x="6" y="198" font-size="9.5" font-weight="700" fill="var(--fig-node-c)">③ 回滚用补偿，不用分布式事务</text>
      <rect x="6" y="204" width="328" height="52" rx="5" fill="var(--fig-node-c)" opacity=".1" />
      <text x="14" y="218" font-size="8.5" fill="var(--fig-text)">跨 K8s、数据库、DNS、CA 的调用进不了同一个事务 → 用 saga 思路</text>
      <text x="14" y="231" font-size="8.5" fill="var(--fig-text)">正向每步登记补偿动作（删 DNS 记录、释放实例），失败时逆序补偿</text>
      <text x="14" y="244" font-size="8.5" fill="var(--fig-text)">补偿本身也必须幂等；超时后先查证再补偿，避免误删别人资源</text>

      <text x="6" y="278" font-size="8.5" fill="var(--fig-muted)">回收比创建更容易被忽略：MR 关闭、流水线失败、成员离职都会留下孤儿环境</text>
      <text x="6" y="292" font-size="8.5" fill="var(--fig-muted)">两条路都要有：TTL 标签清理任务 + MR webhook 触发销毁，不能只靠信任</text>
      <text x="6" y="306" font-size="8.5" fill="var(--fig-muted)">反模式：全局排他锁（只解决并发不解决部分失败，还把吞吐压成串行）</text>
    </svg>
    <figcaption>超时不等于失败：确定性命名 + 声明式收敛 + 步骤状态机 + 逆序补偿，把重试变成幂等续跑</figcaption>
  </figure>
</template>
