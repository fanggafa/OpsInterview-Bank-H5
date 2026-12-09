/**
 * 全局常量：枚举值与文案的唯一来源。
 * 组件内禁止硬编码中文字面量做比较，一律引用此文件。
 */

/**
 * 分类枚举（**顺序即 UI 展示顺序**，题库页筛选条按这个顺序渲染）。
 *
 * 顺序是**人工指定的业务优先级**（不是字母序）：
 * 高频必考的分类放前面（Linux 基础、网络基础、综合场景题领先），
 * 冷门/辅助分类靠后。改顺序只需改这个数组。
 *
 * 由 `tests/categoryOrder.test.js` 守护：顺序被意外改动、或有分类漏登记时，
 * 测试会失败，避免「加分类时忘了更新展示顺序」。
 */
export const CATEGORIES = [
  'Linux 基础',
  '网络基础',
  '综合场景题',
  '虚拟化',
  'DNS',
  'iptables/firewalld',
  'Nginx',
  'Tomcat/JVM',
  'LVS/HAProxy',
  'Redis',
  'MySQL',
  'MongoDB',
  'Git/GitLab',
  'Shell 脚本',
  'Python',
  'CI/CD',
  '自动化与配置管理',
  '消息队列',
  '日志与 ELK',
  'Docker',
  'Kubernetes',
  '存储与备份',
  '云与高可用',
  '监控告警',
  /**
   * 2026-11 新增：可观测性。
   *
   * 从「监控告警」里独立出来 —— 那个分类 98 题几乎全是「怎么配 Prometheus/告警规则」，
   * 而可观测性是另一层能力：**Metrics / Logs / Traces 三支柱怎么协同定位问题**。
   * 尤其是链路追踪，此前几乎没有覆盖。
   *
   * 排在「监控告警」之后：两者相邻，符合「先会配监控，再谈可观测」的学习顺序。
   */
  '可观测性',
  /**
   * 2026-11 新增：SRE 与故障管理。
   *
   * 与「综合场景题」的区别：那个分类 197 题主要是**技术排查**（怎么定位、怎么止损），
   * 而 SRE 是**体系与流程** —— SLO/错误预算怎么定、故障怎么分级、On-call 怎么排、
   * 复盘怎么不流于形式、变更怎么管。这部分此前只有零星几道散落在场景题里。
   *
   * 排在「可观测性」之后：可观测性是「看得见」，SRE 是「看得见之后怎么组织人处理」，
   * 属于能力递进关系。
   */
  'SRE 与故障管理',
  /**
   * 2026-12 新增：网关与服务发现。
   *
   * 与相邻分类的区别：
   * - 「Nginx」「LVS/HAProxy」是**单机/四层负载**，考的是配置与原理
   * - 「Kubernetes」里的 Ingress/Sidecar 只是该编排系统的组件
   * - 本分类是**应用层流量入口的整体方案**：API 网关、服务网格、
   *   注册中心、流量治理（限流/熔断/灰度）、网关侧安全与观测
   *
   * 排在 SRE 之后：网关是「流量怎么进来并安全地分发」，属于基础设施层，
   * 与 SRE 的「进来之后怎么组织人处理故障」形成上下层关系。
   */
  '网关与服务发现',
  '安全与跳板机',
  'AI 与大模型',
]

/** 各分类一句话复习建议，用于「我的」页「薄弱分类」文案 */
export const CATEGORY_ADVICE = {
  'Linux 基础':
    '重点补 CPU/内存/IO 排查链路：top → vmstat → iostat → pidstat，并熟记 inode、软硬链接、进程与线程区别。',
  'Shell 脚本':
    '把 set -euo pipefail、引号与变量展开、$? 与管道退出码、find/xargs 组合过一遍，能手写日志清理与批量巡检脚本。',
  网络基础:
    '吃透 TCP 三次握手/四次挥手、TIME_WAIT、tcpdump 抓包定位思路，以及 DNS 解析链路与常见连通性排查顺序。',
  MySQL:
    '重点补索引结构与最左前缀、EXPLAIN 各列含义、慢查询定位、事务隔离级别与锁、主从延迟排查。',
  Redis:
    '熟记五大数据结构与底层编码、过期与淘汰策略、缓存穿透/击穿/雪崩的应对、持久化 RDB/AOF 取舍与主从哨兵。',
  DNS:
    '记住解析链路（浏览器缓存 → hosts → 递归解析器 → 根/顶级/权威），会用 dig +trace 逐跳排查，理解 TTL 与 ndots 的影响。',
  'iptables/firewalld':
    '先分清五链四表与数据包流向，再记常用规则写法（-A/-I、-s、-p、--dport、-j）；conntrack 表满与默认策略是高频坑。',
  Nginx:
    '重点补 location 匹配优先级、proxy_pass 路径拼接规则、upstream 健康检查与负载均衡算法，以及 502/504 的区分排查。',
  'LVS/HAProxy':
    '记牢 LVS 四种模式的差别（NAT/DR/TUN/FULLNAT）与 DR 模式为什么改 MAC 不改 IP；HAProxy 看前端/后端与 ACL。',
  'Tomcat/JVM':
    '补 JVM 内存分区与 GC 基础、堆栈导出的排查流程（jstack/jmap/MAT）、连接器与线程池配置、内存泄漏定位。',
  MongoDB:
    '理解文档模型与内嵌/引用取舍、索引类型与执行计划 explain、副本集选举与读写关注（writeConcern/readConcern）。',
  消息队列:
    '分清 Kafka 的分区/副本/消费者组与 offset 语义，掌握积压排查、顺序性与幂等、消息丢失的三种场景。',
  Docker:
    '补多阶段构建与镜像瘦身、ENTRYPOINT 与 CMD 的 exec/shell 两种形式的差别、Volume 与 Bind Mount 的区别、容器网络模式、Secrets 与资源限制。',
  Kubernetes:
    '重点补 Pod 生命周期与探针、资源 requests/limits、Service/Ingress 转发、RBAC 与 NetworkPolicy、PV/PVC/StorageClass，以及 Pod 异常排查 kubectl describe/logs/events。',
  '存储与备份':
    '区分块/文件/对象存储的适用场景，掌握 rsync 增量同步与 --delete 风险、备份的三二一原则与恢复演练。',
  虚拟化:
    '了解 KVM 的 QEMU 与内核模块分工、CPU/内存超分的影响、VMware 集群与 vMotion，以及「快照不等于备份」。',
  'CI/CD':
    '理清流水线阶段划分、制品与版本策略、灰度与回滚方案、构建缓存与失败重试，能讲清一次发布全链路。',
  'Git/GitLab':
    '掌握分支策略、merge 与 rebase 的差异、冲突解决、GitLab CI 的 stages/job/runner，以及仓库备份与迁移。',
  监控告警:
    '重点补黄金三指标（延迟/流量/错误/饱和度）、Prometheus 指标类型与 PromQL 常用函数、告警收敛与值班响应流程。',
  '日志与 ELK':
    '理清采集（Filebeat）→ 缓冲（Kafka）→ 处理（Logstash）→ 存储检索（ES）的链路，理解 ES 分片/副本与索引生命周期。',
  自动化与配置管理:
    '掌握 Ansible 的 inventory/模块/幂等性、playbook 与 roles 组织，理解为什么幂等是自动化脚本的第一要求。',
  '安全与跳板机':
    '补常见攻击面（SSH 爆破、越权、注入、反弹 shell）、最小权限与基线加固、跳板机审计，以及应急响应取证顺序。',
  '云与高可用':
    '理解 SLB/VPC/安全组的分工、多可用区与异地容灾的 RTO/RPO、弹性伸缩与容量评估，能讲清单点在哪。',
  Python:
    '掌握虚拟环境与依赖锁定、GIL 与多进程/多线程/协程的取舍、内存与常见 OOM、以及线上 Python 服务的排查手段。',
  'AI 与大模型':
    '理解 LLM 推理链路（Token/上下文/量化/GPU 显存）、RAG 与 Agent 的落地方式，以及运维视角的观测、成本、安全与灰度发布。',
  /**
   * 可观测性的复习建议：强调「三支柱协同」而不是单个工具怎么配。
   * 那个能力在「监控告警」分类里已覆盖，这里补的是「怎么串起来定位问题」。
   */
  可观测性:
    '别只会配 Prometheus——重点练三支柱协同：从指标发现异常 → 用日志定位到具体请求 → 用 TraceID 还原完整调用链；并掌握 OpenTelemetry 落地、高基数治理与采样策略。',
  /**
   * SRE 的复习建议：强调「用数据决策」而不是「凭感觉救火」。
   */
  'SRE 与故障管理':
    '重点练「用数据说话」：SLI/SLO/错误预算怎么定与用、故障分级与升级路径、On-call 轮值如何不把人熬废、复盘怎么产出可验证的改进项、变更管理如何兼顾速度与稳定。',
  /**
   * 网关与服务的复习建议：按「流量怎么进来 → 怎么分发 → 怎么治理」组织。
   */
  '网关与服务发现':
    '按「流量入口」这条线串起来：API 网关的职责与选型（Kong/APISIX/Spring Cloud Gateway）→ 限流熔断灰度的实现 → Service Mesh 的 Sidecar 原理与落地阻力 → 注册中心的 CP/AP 取舍 → 网关侧鉴权与 mTLS。注意区分「南北向」与「东西向」流量的治理差异。',
  综合场景题:
    '按「先止损 → 再定位 → 后复盘」的顺序组织回答，量化影响面与耗时，并给出可落地的预防措施。',
}

/** 难度枚举 + 颜色（CSS 变量在样式里，这里保留语义供 JS 判断） */
export const DIFFICULTIES = ['简单', '中等', '困难']

/**
 * 分类 → 主题色键（对应 styles.css 里的 --hue-*）。
 * 各分类有独立颜色，标签点、进度条、插图分支都用它，避免整站一片灰。
 * 键名固定，新增分类时在此登记；未登记的会退化为主色。
 */
export const CATEGORY_HUE = {
  'Linux 基础': 'blue',
  'Shell 脚本': 'cyan',
  '网络基础': 'sky',
  DNS: 'indigo',
  'iptables/firewalld': 'orange',
  Nginx: 'emerald',
  'LVS/HAProxy': 'teal',
  'Tomcat/JVM': 'amber',
  MySQL: 'sky',
  Redis: 'rose',
  MongoDB: 'lime',
  消息队列: 'violet',
  Docker: 'cyan',
  Kubernetes: 'blue',
  '存储与备份': 'fuchsia',
  '虚拟化': 'indigo',
  'CI/CD': 'violet',
  'Git/GitLab': 'orange',
  监控告警: 'emerald',
  '日志与 ELK': 'teal',
  '自动化与配置管理': 'fuchsia',
  '安全与跳板机': 'rose',
  '云与高可用': 'sky',
  Python: 'lime',
  'AI 与大模型': 'indigo',
  /**
   * 可观测性用 slate（青灰）—— 与「监控告警」的 emerald（翠绿）和
   * 「日志与 ELK」的 teal（青）都能区分开，又同属「冷色系」的观测类。
   */
  可观测性: 'slate',
  /**
   * SRE 用 orange —— 与「可观测性」的 slate（青灰）明显区分，
   * 且橙色在 UI 里常用于「流程/警示」，与故障管理的语义相符。
   */
  'SRE 与故障管理': 'orange',
  /**
   * 网关与服务发现用 purple（271°，紫罗兰）。
   *
   * 13 种已有色相覆盖 25°–350°，其中 260°–290° 之间只有 violet(258) 和
   * fuchsia(292) 两个端点。purple 落在中间，与两者都有 ~15° 的差，
   * 且与「维度标签」的玫红 `#ec4899`(330°) 距离足够。
   *
   * 语义上：紫色常代表「入口/中枢」，与网关的定位相符。
   */
  '网关与服务发现': 'purple',
  综合场景题: 'amber',
}

/**
 * 取分类对应的 CSS 颜色表达式。
 * @param {string} category
 * @returns {string} 如 var(--hue-blue)
 */
export function categoryColor(category) {
  const hue = CATEGORY_HUE[category]
  return hue ? `var(--hue-${hue})` : 'var(--c-primary)'
}

/** 题型枚举（v1.3） */
export const QUESTION_TYPES = ['short', 'single', 'multiple']

/** 题型展示标签 */
export const TYPE_LABEL = {
  short: '简答',
  single: '单选',
  multiple: '多选',
}

/**
 * 题库页的「能力维度」筛选项（2026-12 新增）。
 *
 * ## 维度从哪来
 *
 * 标签体系规范化后，**每道题的首个标签就是能力维度**。
 * 这个维度与「分类」正交 —— 分类回答「考哪个技术栈」，
 * 维度回答「考哪种能力」：
 *
 * | 分类 | × | 维度 |
 * |---|---|---|
 * | Redis / MySQL / Nginx | | 原理 / 排查 / 优化 / 选型 / 设计 / 运维 / 安全 / 成本 |
 *
 * 所以可以组合出「MySQL 里所有排查题」这类精确筛选。
 *
 * ## 为什么维度的顺序是这样
 *
 * 按**练习频率**排：排查与原理是日常最主要的两类（合计约 1400 题），
 * 放前面；成本最少（34 题），放最后。
 *
 * 数据源：`scripts/normalize-tags.mjs` 的 `DIMENSIONS`。
 * 新增维度要同时改那里，否则筛选出来的题会缺。
 */
export const DIMENSIONS = [
  { value: '排查', label: '排查' },
  { value: '原理', label: '原理' },
  { value: '优化', label: '优化' },
  { value: '选型', label: '选型' },
  { value: '设计', label: '设计' },
  { value: '运维', label: '运维' },
  { value: '安全', label: '安全' },
  { value: '成本', label: '成本' },
]

/**
 * 题库页的「题型」筛选项。
 *
 * 顺序与 `TYPE_LABEL` 的展示一致，**单选 / 多选在前、简答在后** ——
 * 选择题是「点一下就判定」的高频练习形式，放前面更顺手。
 *
 * 值是题目数据里的 `type` 原值（不是展示名），
 * 这样筛选时能直接和 `q.type` 比较，不必做反查映射。
 */
export const TYPES = [
  { value: 'single', label: TYPE_LABEL.single },
  { value: 'multiple', label: TYPE_LABEL.multiple },
  { value: 'short', label: TYPE_LABEL.short },
]

/** 题型对应的判定结果文案 */
export const CHOICE_RESULT_LABEL = {
  correct: '答对',
  wrong: '答错',
}

export const DIFFICULTY_COLOR = {
  简单: '#52C41A',
  中等: '#FAAD14',
  困难: '#F5222D',
}

/**
 * 频率枚举。
 *
 * 顺序按「考察频率由低到高」排列：低频 → 中频 → 高频。
 * 原先是从高到低（高频在前），筛选条上看起来像「默认就该选高频」，
 * 与「全部频率」的先后关系也反直觉；改成低→高后，
 * 视觉上从左到右是「越来越常考」，和难度（简单→中等→困难）一致。
 */
export const FREQUENCIES = ['低频', '中频', '高频']

/** 自评状态 */
export const STATUS = {
  KNOW: 'know',
  UNKNOWN: 'unknown',
}

/** 刷题队列模式（题从哪来） */
export const PRACTICE_MODES = ['sequential', 'random', 'wrong']

/**
 * 复习赛（从首页直接进入的一次性题组）。
 *
 * - dailyDrill：每日一刷，从全库随机抽 30 题**选择题**，限时 20 分钟，刷完给分数与建议
 * - wrong：每日复习，从错题本里随机抽 30 题**选择题**，同样限时 20 分钟、刷完给分数
 *
 * 两个都是「抽固定题量 → 限时作答 → 交卷打分」的一次性自测，
 * 所以**共用同一套答题流程**（倒计时、交卷、结果页、离开提醒）。
 * 区别只在题来源：每日一刷从全库抽，每日复习从错题本抽。
 *
 * 与 PRACTICE_MODES 分开：那三个是「连续刷」的队列来源，没有题量与时限。
 */
export const REVIEW_MODES = ['dailyDrill', 'wrong']

/**
 * 复习赛题量。
 *
 * 两个都是 30 题：每日复习原先只抽 10 题，与「每日一刷 30 题」的体感差太多 ——
 * 同样是「每天一次自测」，题量差三倍会让人觉得「复习随便点两下就完了」。
 * 统一成 30 题后，两者的分数才有可比性。
 */
export const REVIEW_SIZES = { dailyDrill: 30, wrong: 30 }

/**
 * 限时自测型的复习赛（走完整「倒计时 → 交卷 → 结果页」流程）。
 *
 * 2026-11：先前只有 dailyDrill 走这套流程，wrong 是「随便练练」的普通练习。
 * 现在两者定位一致（每天限时自测一次），所以共用。
 */
export const TIMED_REVIEW_MODES = ['dailyDrill', 'wrong']

/**
 * 限时时长（秒）：20 分钟。
 *
 * 按「30 题 × 每题约 40 秒」算 —— 选择题点选即判定，比简答题快得多。
 * 20 分钟足够认真读完题干和选项，又不至于松到没有压力。
 *
 * 超时即自动交卷 —— 已答的题照常计入成绩，未答的算错（与「跳过」语义一致，
 * 避免留空还能拿到高分）。
 */
export const DAILY_DRILL_LIMIT_SEC = 20 * 60

/**
 * 只出选择题的复习赛。
 *
 * 两个限时自测都定位为「自测打分」：选择题点选即判定、有客观对错，才可能给出
 * 可信的分数与建议。简答题要自评，分数没有可比性。
 * 所以它们不跟随 URL 里的 studyMode，强制用做题模式。
 */
export const REVIEW_CHOICE_ONLY = ['dailyDrill', 'wrong']

/**
 * 错题本的「毕业」门槛：连续/累计答对满 3 次即自动移出。
 *
 * 之所以不是「答对一次就移出」：错题本的价值是「还没真掌握」的题，
 * 蒙对一次就移出，等于把最该复习的题漏掉了。三次是一个常见的最低熟练度。
 */
export const WRONG_CLEAR_STREAK = 3

/**
 * 熟练度等级（「分类熟练度」页用）。
 *
 * ## 为什么用等级而不是百分比
 *
 * 该页原先并排两列百分比（选择题熟练度 / 简答题掌握度），用户反馈「很矛盾」：
 * 两者口径不同（客观点选判定 vs 主观自评），并排摆两个数会诱导用户横向比较，
 * 而它们本来不可比。
 *
 * 改成**等级制单指标**后，页面只表达「这块练到什么程度」这一个结论。
 * 这也是成熟学习产品（Khan Academy 等）的常见做法：一个技能一个掌握度等级。
 *
 * ## 门槛
 *
 * | 百分比 | 等级 | 说明 |
 * |---|---|---|
 * | 没有样本 | 未开始 | 还没刷过 |
 * | **0%** | **未掌握** | 刷了但全错 —— 不能说「已入门」 |
 * | 1~49% | 入门 | 有对的，但不到一半 |
 * | 50~79% | 熟练 | 过半 |
 * | >= 80% | 精通 | 基本拿下 |
 *
 * 把 0% 单列成「未掌握」而不是「入门」：全错的人看到「入门」会困惑 ——
 * 明明一道都没答对，怎么就已经入门了。
 */
export const PROFICIENCY_LEVELS = [
  { key: 'none', label: '未开始', min: null },
  { key: 'fail', label: '未掌握', min: 0, max: 0 },
  { key: 'entry', label: '入门', min: 1 },
  { key: 'skilled', label: '熟练', min: 50 },
  { key: 'mastered', label: '精通', min: 80 },
]

/** 「精通」门槛（百分制） */
export const PROFICIENCY_MASTERED = 80

/**
 * 把 0~100 的熟练度百分比换算成等级对象。
 *
 * @param {number|null} pct 百分比；null 表示没有有效样本
 * @returns {{key:string,label:string}}
 */
export function proficiencyLevel(pct) {
  if (pct === null || pct === undefined) return PROFICIENCY_LEVELS[0]
  const n = Number(pct)
  if (!Number.isFinite(n)) return PROFICIENCY_LEVELS[0]

  // 0% 单独归「未掌握」：刷了但全错，不能算入门
  if (n <= 0) return PROFICIENCY_LEVELS[1]

  let picked = PROFICIENCY_LEVELS[2]
  for (const lv of PROFICIENCY_LEVELS) {
    if (lv.min !== null && lv.min <= n && (lv.max === undefined || n <= lv.max)) picked = lv
  }
  return picked
}


/**
 * 练习模式（怎么练）——与上面的「队列模式」是两个正交维度：
 *
 * - practice（做题模式）：**只有选择题**，点选项即判定，快节奏
 * - memorize（背题模式）：**只有简答题**，以「看题背答案」为主
 *
 * 两个模式的题型互斥。选择题考「记住细节」，简答题考「能自己讲出来」；
 * 前者点一下就出结果，后者要讲完再自查，节奏完全不同，
 * 混在一个队列里会互相打断。
 *
 * 为什么把 practice 叫「做题模式」而不是「刷题模式」：它现在只含选择题，
 * 而「刷题」在运维人的语感里泛指所有练习，名字会误导。
 * 「做题 / 背题」两字对仗，一眼看出差别：一个动手选，一个开口背。
 */
export const STUDY_MODES = ['practice', 'memorize']

export const DEFAULT_STUDY_MODE = 'practice'

/** 练习模式展示文案 */
export const STUDY_MODE_LABEL = {
  practice: '做题模式',
  memorize: '背题模式',
}

export const STUDY_MODE_DESC = {
  practice: '只有选择题 · 点选项即判定',
  memorize: '只有简答题 · 看题背答案',
}

/** 主题枚举 */
export const THEMES = ['light', 'dark', 'system']

export const DEFAULT_THEME = 'system'

/** localStorage key（统一 oi_ 前缀） */
export const STORAGE_KEYS = {
  RECORDS: 'oi_records',
  FAVORITES: 'oi_favorites',
  SETTINGS: 'oi_settings',
  PROGRESS: 'oi_progress',
  /**
   * 刷题进行中的会话快照（普通刷题与每日一刷共用）。
   *
   * 存的是「这一轮抽到哪些题 + 每题答了什么 + 当前位置（+ 每日一刷的剩余时间）」。
   * 用 sessionStorage 而不是 localStorage：换标签页 / 关掉浏览器就重开一轮，
   * 只有「手滑刷新」才恢复 —— 这才是用户抱怨的那个场景。
   */
  PRACTICE_SESSION: 'oi_practice_session',
}

/**
 * 底部 TabBar（5 项）。
 *
 * 首页必须在里面：否则从首页进到其他 Tab 后，底部栏没有回首页的入口
 * （只有浏览器后退键，在 PWA/微信里体验很差）。
 */
export const TAB_ITEMS = [
  { path: '/', label: '首页', icon: 'home' },
  { path: '/practice', label: '刷题', icon: 'practice' },
  { path: '/bank', label: '题库', icon: 'bank' },
  { path: '/me', label: '我的', icon: 'me' },
]

/** 搜索防抖毫秒 */
export const SEARCH_DEBOUNCE_MS = 300

/** 题干摘要截断长度 */
export const SUMMARY_LENGTH = 50

/**
 * 列表每页条数。
 *
 * 10 条：手机一屏约看 2-3 张卡片，10 条约 3-4 屏，扫一遍就能到底；
 * 15 条时要滚很久才见底，容易误以为「列表只有这些、没有下一页」。
 */
export const PAGE_SIZE = 8

/** 分页快捷跳页的候选步长（「上一页/下一页」之外的首页末页） */
export const PAGE_JUMP_EDGE = true
