/**
 * 复习赛的「元数据表」—— 每种复习赛（每日一刷 / 每日复习 / 间隔复习 / 薄弱项自测）
 * 的全部差异都集中在这一张表里。
 *
 * ## 为什么要有这张表
 *
 * 这些差异原先散在 `PracticeView.vue` 的**四条平行 if 链**里，用的是同一个判别式：
 *
 * ```js
 * if (reviewKind.value === 'wrong') return '每日复习'
 * if (reviewKind.value === 'due') return '间隔复习'
 * if (reviewKind.value === 'weak') return ...
 * ```
 *
 * 顶栏标题、空态标题、空态说明、题源，各一条。加一种复习赛要在四个地方各插一段，
 * 漏一处不会被任何测试拦住 —— 表现为「顶栏写对了，空态还是上一个模式的文案」。
 * 2026-12 加 `weak` 时就是这么一路插过来的，插入本身没错，但**结构性风险**是真的：
 * 第五种复习赛进来时，没人记得住有四处要改。
 *
 * 现在改成查表：加一种 = 在 `REVIEW_META` 里加一项。
 * `tests/review-meta.test.js` 守着「`REVIEW_MODES` 与 `REVIEW_META` 的键必须完全一致」，
 * 漏加会直接红。
 *
 * ## 各字段的含义
 *
 * - `title(ctx)`：顶栏标题，也是结果页「<标题>完成」的前缀。**统一是函数**，
 *   因为薄弱项要把分类名拼进去；其余几种忽略入参返回常量。
 * - `emptyTitle` / `emptyDesc`：题池抽不出题时的空态。每种模式的**空的原因不一样**，
 *   文案必须分开 —— 「错题本是空的」和「题库还没有题」是两回事，
 *   说错了用户会以为题库加载失败。
 * - `collect(ctx)`：题源。接收存好的上下文（而不是在页面里直接闭包引用），
 *   这样这段筛选逻辑可以脱离组件单测。
 * - `ordered`：抽题时**是否保持原有顺序**。
 *   只有 `due` 是 true —— `dueIds` 已按逾期程度排好序（逾期越久越靠前），
 *   打乱会把「最该先补的」冲掉。其余三种都是随机的，
 *   因为它们的语义是「从一堆里随便挑 30 个」，顺序没有含义。
 *
 * 注意 `ordered` 只影响**抽题**，不影响题量：都从 `REVIEW_SIZES` 取。
 */

/**
 * @typedef {Object} ReviewContext
 * @property {Object} bank 题库 store（用到 `questions` / `questionMap`）
 * @property {Object} study 学习记录 store（用到 `isWrong` / `dueIds`）
 * @property {string} category 当前分类名（可能为空串）
 */

export const REVIEW_META = {
  dailyDrill: {
    title: () => '每日一刷',
    emptyTitle: '题库还没有题',
    emptyDesc: '换一个分类，或到题库页浏览全部题目。',
    /** 全库随机 —— 每日一刷要的是「今天抽一套代表样本」 */
    collect: ({ bank }) => bank.questions.slice(),
    ordered: false,
  },

  wrong: {
    title: () => '每日复习',
    emptyTitle: '错题本是空的',
    emptyDesc: '答错的选择题会进入错题本，连对 3 次才移出。',
    collect: ({ bank, study }) => bank.questions.filter((q) => study.isWrong(q.id)),
    ordered: false,
  },

  due: {
    title: () => '间隔复习',
    emptyTitle: '今天没有要复习的题',
    emptyDesc: '按遗忘曲线排期：答对的题间隔 1→3→7→16→35→75 天，到期才会出现在这里。',
    /**
     * 只取「今天该复习」的题。
     *
     * 这里**不能打乱**（`ordered: true`）—— `study.dueIds` 已按逾期程度排好序，
     * 打乱会把最该先补的题冲掉。
     */
    collect: ({ bank, study }) =>
      study.dueIds.map((id) => bank.questionMap.get(id)).filter(Boolean),
    ordered: true,
  },

  weak: {
    /**
     * 带上分类名 —— 这是它和另外几种复习赛最需要区分的点：
     * 用户点的是「监控告警」这一项，顶栏就该写着「薄弱 · 监控告警」，
     * 否则做完一轮都不知道自己在补哪一块。
     */
    title: ({ category }) => (category ? `薄弱 · ${category}` : '薄弱推荐'),
    emptyTitle: '这个分类没有选择题',
    emptyDesc: '这个分类下只有简答题，或者题库还没加载完。',
    /**
     * 只从这个推荐分类里抽题。
     *
     * 分类从 URL 的 `category` 来 —— 复用已有的分类参数，
     * 不再新增一个 `weakCategory` 之类的参数名：
     * 两者语义完全一样（「这个练习轮次针对哪个分类」），
     * 多一个参数只会让 URL 和解析逻辑各多一处分支。
     *
     * 2026-12 改版：题源从「`pickWeakQuestions` 排好的固定清单」换成
     * 「整个分类的选择题」，抽题改随机（`ordered: false`）——
     * 它现在是限时自测，每次进来都该是新的一套。
     */
    collect: ({ bank, category }) =>
      bank.questions.filter((q) => q.category === category && q.type !== 'short'),
    ordered: false,
  },
}

/**
 * 取某种复习赛的元数据。
 *
 * 传非法 kind（空串 / 未知值）返回 `null`，调用方据此走「不是复习赛」的分支 ——
 * 而不是硬塞一个默认项。默认项会把「不是复习赛」也当成每日一刷，
 * 普通刷题的顶栏就会写上「每日一刷」。
 *
 * @param {string} kind 复习赛类型（`REVIEW_MODES` 之一）
 * @returns {typeof REVIEW_META[keyof typeof REVIEW_META] | null}
 */
export function reviewMeta(kind) {
  return Object.prototype.hasOwnProperty.call(REVIEW_META, kind) ? REVIEW_META[kind] : null
}
