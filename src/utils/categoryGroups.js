/**
 * 分类分组：把 33 个平铺分类在**展示层**收敛成 9 个知识域。
 *
 * ## 为什么需要
 *
 * 分类筛选曾经是一个 2 列网格，33 个分类平铺（早期的 `.chip-grid`）。
 * 数据库的 4 个分类（MySQL / Redis / MongoDB / 数据库综合）散落在中间，
 * 找 Oracle、图库这类内容要先知道它被收在「数据库综合」里，
 * 再在 33 格里翻 —— 分类越多越难找。
 *
 * 现在由 `BankView.vue` 的 `.fbar__grid` 渲染成 **3 列 × 3 行**，
 * 点某个域后下方才出它的二级分类。
 *
 * ## 关键：这**只是展示层**
 *
 * 本模块不参与任何数据写入：
 *
 * - `questions.json` 的 `category` 字段不变
 * - 题目 `id` 不变 → **用户收藏 / 进度不丢**（都按 id 存）
 * - `CATEGORIES` 顺序不变 → 分类颜色（`colorSystem` 按下标取模）不变
 * - `ID_RANGES` 不变 → 不触发重编号（`tests/idContinuity.test.js` 不受影响）
 * - `careerPath.js` 不受影响
 *
 * 换句话说：删掉本文件、把 `BankView` 改回平铺，题库完全不受影响。
 *
 * ## 新增分类时怎么办
 *
 * `tests/categoryGroups.test.js` 会强制要求：`CATEGORIES` 里的**每个**分类
 * 都必须出现在下面某组里，且不能重复。忘了加会红。
 *
 * 这就是「以后 Oracle 等新库往哪放」的答案：**加进「数据库与存储」组**，
 * **知识域总数**不会因为数据库族变多而膨胀。
 *
 * ⚠️ 但组内的**分类数**照样涨。2026-12 数据库族拆分后，这一组从 6 个分类
 * 变成 9 个（MySQL / PostgreSQL / Oracle / SQL Server / Redis / MongoDB /
 * 消息队列 / 存储与备份 / 数据库综合），2 列布局下多出 2 行。
 * 2027-01 再加入「国产数据库」（信创），这一组到 **10 个**。
 */

/**
 * 分组定义。顺序即界面显示顺序。
 *
 * 组内分类按**题量降序**排列（题多的靠前，常用的少翻页）。
 * `CATEGORIES` 本身是历史追加顺序（Redis 还排在 MySQL 前面），
 * 那套顺序服务于配色和存档，不适合当阅读顺序 —— 所以这里另排。
 */
export const CATEGORY_GROUPS = [
  {
    name: '基础与网络',
    hint: '系统底子，出了事最先查的地方',
    categories: ['Linux 基础', '网络基础', 'Shell 脚本', 'DNS'],
  },
  {
    name: 'Web 与中间件',
    hint: '请求从进门到打到后端的那一段',
    categories: ['Nginx', 'Tomcat/JVM', 'LVS/HAProxy', '网关与服务发现'],
  },
  {
    name: '数据库与存储',
    hint: '数据放哪、怎么存、怎么取',
    categories: [
      'MySQL',
      'PostgreSQL',
      'Oracle',
      'SQL Server',
      '国产数据库',
      'Redis',
      'MongoDB',
      '消息队列',
      '存储与备份',
      '数据库综合',
    ],
  },
  {
    name: '容器与云原生',
    hint: '跑起来的地方',
    categories: ['Kubernetes', '虚拟化', 'Docker', '平台工程'],
  },
  {
    name: '自动化与交付',
    hint: '代码怎么变成线上服务',
    categories: ['CI/CD', '自动化与配置管理', 'Git/GitLab'],
  },
  {
    name: '可观测与稳定性',
    hint: '出事前看得见，出事时定得住',
    categories: ['云与高可用', '监控告警', '日志与 ELK', '可观测性', 'SRE 与故障管理'],
  },
  {
    name: '安全与访问控制',
    hint: '谁能进、能进到哪',
    categories: ['安全与跳板机', 'iptables/firewalld'],
  },
  {
    name: 'AI 与编程语言',
    hint: '新工具与写代码的手艺',
    categories: ['AI 与大模型', 'Python', 'Go 语言', 'AIOps 与智能运维'],
  },
  {
    name: '综合场景',
    hint: '跨领域串联，模拟真实面试',
    categories: ['综合场景题'],
  },
]

/**
 * 折起来时先露出的组数。
 *
 * **0 = 全部收起**，只留「全部」那一格（约 27px）。
 * 分类是「需要时才挑」的控件，平时不该占首屏；
 * 早先折叠态露 2 组实测占 207px，比改造前的 27px 多出近 8 倍。
 *
 * 展开后限高 298px ≈ **3 个组**的容量
 * （27 + 10 + 3×80 + 2×10 ≈ 297），其余滑动 —— 所以折叠态露再多组也没意义。
 */
export const COLLAPSED_GROUP_COUNT = 0

/**
 * 分类 → 所在组名。给「当前选中的分类被折起来」时定位用。
 * @type {Map<string, string>}
 */
const CATEGORY_TO_GROUP = new Map(
  CATEGORY_GROUPS.flatMap((g) => g.categories.map((c) => [c, g.name]))
)

/**
 * 分类属于哪个组。
 *
 * 未登记的返回 `null` —— 题库里出现枚举之外的新分类时（`availableCategories`
 * 会把它追加到末尾），调用方用兜底组承接，避免静默消失。
 *
 * @param {string} category
 * @returns {string | null}
 */
export function groupOf(category) {
  return CATEGORY_TO_GROUP.get(category) ?? null
}

/**
 * 按分组整理出**当前实际有题**的分类。
 *
 * @param {string[]} available 题库里实际存在的分类（顺序不重要）
 * @param {(cat: string) => number} [countOf] 取题量，用于组内排序
 * @returns {Array<{name: string, hint: string, categories: string[]}>}
 *   只保留有题的分组；组内按题量降序（无 countOf 时保持声明顺序）
 */
export function groupCategories(available, countOf) {
  const present = new Set(available)
  const out = []

  for (const group of CATEGORY_GROUPS) {
    const cats = group.categories.filter((c) => present.has(c))
    if (!cats.length) continue
    if (countOf) cats.sort((a, b) => countOf(b) - countOf(a))
    out.push({ name: group.name, hint: group.hint, categories: cats })
  }

  // 枚举外的新分类：不隐藏，统一收进兜底组
  const known = new Set(CATEGORY_GROUPS.flatMap((g) => g.categories))
  const extras = available.filter((c) => !known.has(c))
  if (extras.length) {
    out.push({
      name: '未归类',
      hint: '题库里出现了分组表没登记的分类',
      categories: countOf ? extras.sort((a, b) => countOf(b) - countOf(a)) : extras,
    })
  }

  return out
}
