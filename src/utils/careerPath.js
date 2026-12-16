import { ratio } from '@/utils/format'

/**
 * 岗位方向专题（roadmap #11）。
 *
 * ## 为什么需要
 *
 * 题库按**技术分类**组织（Kubernetes / Redis / DNS …），这是「知识的结构」。
 * 但用户面对的问题是「我要面试 SRE，该练哪些」—— 那是**岗位的结构**。
 * 两者不是一一映射：一个 SRE 岗要练的东西横跨十来个分类，
 * 而「MySQL」这个分类在应用运维和 DBA 眼里的重要度完全不同。
 *
 * 所以这一层不新增题目，只提供**视角**：把 32 个分类按岗位重新加权，
 * 告诉用户「这块在这个岗位上有多重要，你练到什么程度了」。
 *
 * ## 权重怎么定（这是本文件唯一需要judgement的地方）
 *
 * 三档，不是百分比：
 *
 * - `core`（必考）：这个岗位面试**一定会问**，答不上来直接出局
 * - `plus`（加分）：会了明显更好，不会也能靠 core 撑住
 * - 不在列表里 = 基本不问
 *
 * 为什么不用百分比权重：百分比会暗示「0.8 分 vs 0.3 分」这种精确度，
 * 但岗位要求本来就是模糊的，精确权重是假精确。三档足够表达
 * 「这块必须练 / 这块有余力再练」，且用户一眼能判断优先级。
 *
 * 权重依据是 `docs/roadmap-2026.md` §2.2 的「五个目标岗位能力要求」，
 * 那里逐岗位写了必备与 2026 新增项。不是拍脑袋分的。
 *
 * ## 与「分类熟练度」的区别
 *
 * `StudyAnalysis.vue` 回答「我哪块最弱」（按错误率降序，与岗位无关）；
 * 本页回答「针对这个岗位，我哪块最该补」（按权重 × 覆盖率）。
 * 前者是诊断，后者是**带目标的**诊断。
 */

/**
 * 权重档位。
 *
 * `weight` 只用于排序与「缺口」计算，**不要**在 UI 上显示成百分比或分数。
 */
export const TIER = {
  CORE: 'core',
  PLUS: 'plus',
}

/** 档位文案 */
export const TIER_LABEL = {
  [TIER.CORE]: '必考',
  [TIER.PLUS]: '加分',
}
/**
 * 五个目标岗位。
 *
 * 顺序与 roadmap §2.1 的表格一致（应用 → DevOps → K8s → SRE → AIOps），
 * 这个顺序也是「从传统到新兴」的演化顺序。
 *
 * `categories` 里的分类名必须与 `constants.js` 的 `CATEGORIES` 完全一致，
 * 否则统计会静默漏掉 —— `tests/careerPath.test.js` 会守着这条。
 */
export const CAREER_PATHS = [
  {
    id: 'app-ops',
    name: '应用运维',
    tagline: '保证业务系统稳定运行',
    /**
     * 从「保证机器不宕」→「保证业务可用」。
     * 所以核心是业务链路相关的每一层：OS、网络、Web 服务器、中间件、排障。
     */
    focus: ['故障定位速度', '变更风险控制', '容量意识'],
    categories: {
      'Linux 基础': TIER.CORE,
      网络基础: TIER.CORE,
      Nginx: TIER.CORE,
      'Tomcat/JVM': TIER.CORE,
      综合场景题: TIER.CORE,
      监控告警: TIER.CORE,
      'LVS/HAProxy': TIER.PLUS,
      DNS: TIER.PLUS,
      'iptables/firewalld': TIER.PLUS,
      Redis: TIER.PLUS,
      MySQL: TIER.PLUS,
      MongoDB: TIER.PLUS,
      数据库综合: TIER.PLUS,
      '消息队列': TIER.PLUS,
      '日志与 ELK': TIER.PLUS,
      'Shell 脚本': TIER.PLUS,
      Docker: TIER.PLUS,
      Kubernetes: TIER.PLUS,
      '存储与备份': TIER.PLUS,
    },
  },
  {
    id: 'devops',
    name: 'DevOps 运维',
    tagline: '研发效率与交付流水线',
    /**
     * 从「写脚本」→「建平台、定标准」。
     * 核心是交付链路本身：CI/CD、配置管理、Git 工作流、容器化。
     */
    focus: ['流水线设计', '环境一致性', '研发效率度量'],
    categories: {
      'CI/CD': TIER.CORE,
      自动化与配置管理: TIER.CORE,
      'Git/GitLab': TIER.CORE,
      'Shell 脚本': TIER.CORE,
      Docker: TIER.CORE,
      Kubernetes: TIER.CORE,
      平台工程: TIER.CORE,
      'Linux 基础': TIER.PLUS,
      网络基础: TIER.PLUS,
      Python: TIER.PLUS,
      'Go 语言': TIER.PLUS,
      监控告警: TIER.PLUS,
      安全与跳板机: TIER.PLUS,
      '云与高可用': TIER.PLUS,
      可观测性: TIER.PLUS,
    },
  },
  {
    id: 'k8s',
    name: 'K8s 运维',
    tagline: '容器平台的运维与治理',
    /**
     * 从「会用 kubectl」→「能治理集群」。
     * 核心是集群 + 它依赖的一切：网络、存储、镜像、调度。
     */
    focus: ['集群稳定性', '资源效率', '多租户隔离'],
    categories: {
      Kubernetes: TIER.CORE,
      Docker: TIER.CORE,
      网络基础: TIER.CORE,
      网关与服务发现: TIER.CORE,
      '存储与备份': TIER.CORE,
      'Linux 基础': TIER.CORE,
      可观测性: TIER.CORE,
      '云与高可用': TIER.PLUS,
      监控告警: TIER.PLUS,
      'CI/CD': TIER.PLUS,
      安全与跳板机: TIER.PLUS,
      平台工程: TIER.PLUS,
      '自动化与配置管理': TIER.PLUS,
      'iptables/firewalld': TIER.PLUS,
      虚拟化: TIER.PLUS,
    },
  },
  {
    id: 'sre',
    name: 'SRE 运维',
    tagline: '可靠性工程与体系',
    /**
     * 从「救火」→「用工程手段降低救火」。
     * 核心是体系与方法论，而不是某个具体组件 —— 但排查能力仍是底子。
     */
    focus: ['体系设计', '数据驱动决策', '组织推动力'],
    categories: {
      'SRE 与故障管理': TIER.CORE,
      可观测性: TIER.CORE,
      监控告警: TIER.CORE,
      综合场景题: TIER.CORE,
      '云与高可用': TIER.CORE,
      'Linux 基础': TIER.CORE,
      网络基础: TIER.PLUS,
      Kubernetes: TIER.PLUS,
      '日志与 ELK': TIER.PLUS,
      '存储与备份': TIER.PLUS,
      自动化与配置管理: TIER.PLUS,
      'Shell 脚本': TIER.PLUS,
      '消息队列': TIER.PLUS,
      MySQL: TIER.PLUS,
      Redis: TIER.PLUS,
      MongoDB: TIER.PLUS,
      数据库综合: TIER.PLUS,
    },
  },
  {
    id: 'aiops',
    name: 'AIOps 运维',
    tagline: '用 AI 治理运维数据与决策',
    /**
     * 这是**最年轻**的方向，也是唯一一个「监控数据是前提」的岗位：
     * 没有干净的指标/日志，异常检测和根因分析都无从谈起。
     * 所以除了 AI 专类，监控与可观测性是硬前提。
     */
    focus: ['告警治理效果', '数据质量意识', 'LLM 落地的边界感'],
    categories: {
      'AIOps 与智能运维': TIER.CORE,
      'AI 与大模型': TIER.CORE,
      监控告警: TIER.CORE,
      可观测性: TIER.CORE,
      '日志与 ELK': TIER.CORE,
      Python: TIER.CORE,
      'Linux 基础': TIER.PLUS,
      网络基础: TIER.PLUS,
      'SRE 与故障管理': TIER.PLUS,
      '消息队列': TIER.PLUS,
      '云与高可用': TIER.PLUS,
      自动化与配置管理: TIER.PLUS,
      Kubernetes: TIER.PLUS,
      存储与备份: TIER.PLUS,
    },
  },
  {
    id: 'dba',
    name: 'DBA 运维',
    tagline: '数据库的稳定、性能与数据安全',
    /**
     * 为什么单列一个岗位（2026-12-16 补）。
     *
     * 此前这一方向在 roadmap §2.1 里只标了「⚪ 部分覆盖（三库共 368 题）」，
     * 没有单独开路径。但数据库题现在是 **462 道**（MySQL 150 / Redis 125 /
     * MongoDB 107 / 数据库综合 80），已超过「AI 与编程语言」（295）和
     * 「安全与访问控制」（239）—— 那两个方向都已有路径，数据库却没有，
     * 用户按岗位找题时会整块看不到自己最该练的东西。
     *
     * 更关键的是能力结构不同：应用运维把 MySQL/Redis 当**依赖**看
     * （连不上怎么办、慢了怎么查），DBA 把数据库本身当**主体**看
     * （索引怎么设计、复制怎么配、备份怎么验证可恢复）。
     * 同一批题，站的角度不一样，所以值得单独一条路径。
     */
    focus: ['数据不丢的底线', '慢查询与容量', '备份可恢复性'],
    categories: {
      MySQL: TIER.CORE,
      Redis: TIER.CORE,
      MongoDB: TIER.CORE,
      数据库综合: TIER.CORE,
      '存储与备份': TIER.CORE,
      'Linux 基础': TIER.PLUS,
      网络基础: TIER.PLUS,
      综合场景题: TIER.PLUS,
      '云与高可用': TIER.PLUS,
      监控告警: TIER.PLUS,
      'SRE 与故障管理': TIER.PLUS,
      'Shell 脚本': TIER.PLUS,
      Python: TIER.PLUS,
      '消息队列': TIER.PLUS,
    },
  },
]

/** 按 id 取岗位（非法 id 返回 null） */
export function careerPathById(id) {
  return CAREER_PATHS.find((p) => p.id === id) || null
}

/**
 * 算某个岗位方向的「覆盖情况」。
 *
 * 这里**不用百分比作为主指标**，改用「还剩多少必考题没刷」——
 * 理由：百分比在分母大（K8s 203 题）时会显得永远推不动，
 * 而「必考里还差 12 题」是一个可以今天就开始消化的数。
 *
 * @param {Object} path `CAREER_PATHS` 里的一项
 * @param {Array} questions 题库全量
 * @param {(id:number)=>boolean} isReviewed 该题是否刷过
 * @returns {{core:object, plus:object, total:object, gaps:Array}}
 */
export function careerStats(path, questions, isReviewed) {
  const list = Array.isArray(questions) ? questions : []
  const inPath = list.filter((q) => path.categories[q.category])

  const bucket = (tier) => {
    const items = inPath.filter((q) => path.categories[q.category] === tier)
    const done = items.filter((q) => isReviewed(q.id)).length
    return {
      total: items.length,
      done,
      left: items.length - done,
      /** 覆盖率：0–100 的整数，分母为 0 时返回 null（不显示「0%」以免被当成「一题都没做」） */
      rate: ratio(done, items.length),
    }
  }

  const core = bucket(TIER.CORE)
  const plus = bucket(TIER.PLUS)

  /**
   * 分类缺口：按「必考优先、缺口大优先」排。
   *
   * 排序键是 `tier 权重 → 剩余题数降序 → 分类名`。
   * 最后那个分类名是为了**结果稳定** —— 剩余数相同时不能靠对象遍历顺序，
   * 否则同样的数据每次进页面顺序都不一样。
   */
  const gaps = Object.keys(path.categories)
    .map((category) => {
      const items = inPath.filter((q) => q.category === category)
      const done = items.filter((q) => isReviewed(q.id)).length
      return {
        category,
        tier: path.categories[category],
        total: items.length,
        done,
        left: items.length - done,
      }
    })
    .filter((g) => g.total > 0)
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier === TIER.CORE ? -1 : 1
      if (b.left !== a.left) return b.left - a.left
      return a.category.localeCompare(b.category, 'zh-Hans-CN')
    })

  return {
    core,
    plus,
    total: {
      total: inPath.length,
      done: core.done + plus.done,
      left: core.left + plus.left,
      rate: ratio(core.done + plus.done, inPath.length),
    },
    gaps,
  }
}
