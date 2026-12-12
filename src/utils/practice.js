/**
 * 刷题队列构建的纯函数。
 *
 * 模式（PRD §二.2）：
 * - sequential：按题库顺序，全量
 * - random：打乱题库顺序，全量
 * - wrong：仅「最近一次自评为 unknown」的题，按题库顺序
 *
 * 队列只由「题库 + 筛选条件 + 模式」决定，与学习记录无关的快照；
 * 断点续刷由 index 定位，不重新构建队列，保证题序稳定。
 */
import { PRACTICE_MODES, STUDY_MODES } from '@/utils/constants'
import { shuffle } from '@/utils/format'
import { isShort } from '@/utils/question'

/**
 * 归一化模式，非法值回退 **random**。
 *
 * 默认用随机而不是顺序：
 * 连续刷题时，固定的顺序会让「每天从同一批题开始」，
 * 前面的题反复刷、后面的题永远刷不到；随机能让覆盖更均匀。
 * 「顺序」仍保留为可选项（做题模式页顶部可切换），用于按分类系统过一遍。
 */
export function normalizeMode(mode) {
  return PRACTICE_MODES.includes(mode) ? mode : 'random'
}

/** 归一化练习模式，非法值回退 practice */
export function normalizeStudyMode(studyMode) {
  return STUDY_MODES.includes(studyMode) ? studyMode : 'practice'
}

/**
 * 按分类过滤题目。category 为空表示全部。
 */
function byCategory(questions, category) {
  if (!category) return questions.slice()
  return questions.filter((q) => q.category === category)
}

/**
 * 按练习模式过滤题目。
 *
 * - practice（做题模式）：**只有选择题**
 * - memorize（背题模式）：**只有简答题**
 *
 * 两个模式的题型互斥，不再有交集。用户要求：
 * 「刷题模式改成全部为选择题，只有背题模式才是简答题」。
 *
 * 这样划分的道理：选择题「点一下就判对错」，是快节奏的做；
 * 简答题要自己讲出来再对照答案自评，节奏慢，是背。
 * 混在一个队列里，两种节奏会互相打断。
 *
 * 导出供复习赛复用（复习赛不走 buildQueue，但题型规则必须一致）。
 */
export function byStudyMode(questions, studyMode) {
  const list = Array.isArray(questions) ? questions : []
  if (normalizeStudyMode(studyMode) === 'memorize') return list.filter((q) => isShort(q))
  return list.filter((q) => !isShort(q))
}

/**
 * 构建刷题队列。
 *
 * @param {Array} questions 题库全量
 * @param {Object} options
 * @param {string} [options.mode='sequential'] 队列模式（题从哪来）
 * @param {string} [options.studyMode='practice'] 练习模式（怎么练）
 * @param {string} [options.category=''] 分类（空=全部）
 * @param {Set<number>|number[]} [options.wrongIds] 错题 id 集合（mode=wrong 时必传）
 * @param {() => number} [options.random] 注入随机源，便于测试
 * @returns {Array} 题目数组
 */
export function buildQueue(
  questions,
  { mode = 'random', studyMode = 'practice', category = '', wrongIds = [], random } = {}
) {
  const normalized = normalizeMode(mode)
  // 先按练习模式收窄（背题模式只看简答），再按分类
  const scoped = byCategory(byStudyMode(questions, studyMode), category)

  if (normalized === 'wrong') {
    const idSet = wrongIds instanceof Set ? wrongIds : new Set(wrongIds)
    return scoped.filter((q) => idSet.has(q.id))
  }

  if (normalized === 'random') {
    // 允许注入随机源以固定测试结果
    if (typeof random === 'function') {
      const arr = scoped.slice()
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[arr[i], arr[j]] = [arr[j], arr[i]]
      }
      return arr
    }
    return shuffle(scoped)
  }

  return scoped
}

/**
 * 复习赛：从指定题池里随机抽固定题量的一次性题组。
 *
 * 与 buildQueue 的区别：
 * - buildQueue 是「连续刷」的全量队列（可按分类/模式收窄，可断点续刷）
 * - 复习赛是「今天练这一批」，抽完即止、每次进入重新随机、不记进度
 *
 * @param {Array} questions 题池（已按来源筛好，如错题本或全库）
 * @param {Object} options
 * @param {number} options.size 抽多少题
 * @param {() => number} [options.random] 注入随机源，便于测试
 * @returns {Array} 题目数组（题池不足时返回全部）
 */
export function pickReviewSet(questions, { size = 15, random } = {}) {
  const pool = Array.isArray(questions) ? questions : []
  if (!pool.length) return []

  const want = Math.max(0, Number(size) || 0)
  if (!want) return []

  /**
   * 洗牌后取前 want 个；题池不足时自然返回全部。
   * random 允许注入，测试里用它把结果固定住。
   * shuffle() 返回新数组（不改入参），所以要接住返回值。
   */
  let arr
  if (typeof random === 'function') {
    arr = pool.slice()
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
  } else {
    arr = shuffle(pool)
  }

  return arr.slice(0, Math.min(want, arr.length))
}

/**
 * 断点快照是否属于**当前这次构建**（而不是上一次部署的残留）。
 *
 * ## 为什么需要它（2026-12 真实风险）
 *
 * 快照里的 `roundAnswers[id].selected` 存的是**选项字母**（`['A']`），
 * 而答案位会被 `scripts/shuffle-bank-options.mjs` 按哈希重排 ——
 * 同一个 id 的 `A` 选项，换一版题库后指向的是另一条文本。
 *
 * 于是跨版本恢复快照会显示一个**假的批改结果**：
 *
 * ```
 * 旧版：15012 的 A = 固定窗口  → 用户选了 A
 * 新版：15012 的 A = 滑动窗口  → 恢复后显示「你选了滑动窗口 ✗ 正确答案是固定窗口」
 * ```
 *
 * 这不是数据损坏（学习记录存的是 status，与字母无关），
 * 但用户会看到一次莫名其妙的「我明明选对了却判错」。
 *
 * ## 为什么旧快照一律作废
 *
 * 引入 `build` 字段之前写的快照**没有该字段**，`undefined !== buildTag` 自然判否。
 * 这是**故意**的：本字段首次上线时，任何已存在的快照都必然来自重排前的题库，
 * 恢复它正好会触发上面那个假批改。宁可让用户重抽一轮（本来跨版本也要重抽），
 * 也不要显示错误答案。
 *
 * @param {Object|null} snap 会话快照
 * @param {string} buildTag 当前构建标识（`APP_SHA`）
 * @returns {boolean} 是否为当前构建写入的快照
 */
export function sessionMatchesBuild(snap, buildTag) {
  if (!snap || typeof snap !== 'object') return false
  // 没有构建标识 = 旧版快照 = 题库可能已重排，不能恢复
  if (typeof snap.build !== 'string' || !snap.build) return false
  if (typeof buildTag !== 'string' || !buildTag) return false
  return snap.build === buildTag
}

/**
 * 解析断点续刷的位置。
 *
 * 规则（PRD §二.2）：
 * - 无 progress → 从 0 开始，非续刷
 * - progress 的 mode/studyMode/category 与本次一致 → 从 progress.index 续刷
 * - 不一致 → 从 0 开始（换了队列就不是同一批题了）
 *
 * @param {Object|null} progress
 * @param {{mode: string, studyMode?: string, category: string}} current
 * @param {number} queueLength
 * @returns {{index: number, resumed: boolean}}
 */
export function resolveStartIndex(progress, current, queueLength) {
  const none = { index: 0, resumed: false }
  if (!progress || !queueLength) return none

  /**
   * 随机模式不做断点续刷。
   *
   * 随机队列每次进入都重新打乱，同一个 index 指向的是**另一道题** ——
   * 按位置恢复等于「打开一个和上次完全无关的题」，续刷语义不成立。
   * 随机模式的价值就是「每次不一样」，所以从第 1 题重新开始才是对的。
   *
   * （顺序模式不受影响：队列稳定，同 index 就是同一道题。）
   */
  if (normalizeMode(current.mode) === 'random') return none

  if (normalizeMode(progress.mode) !== normalizeMode(current.mode)) return none
  if (normalizeStudyMode(progress.studyMode) !== normalizeStudyMode(current.studyMode)) return none
  if ((progress.category || '') !== (current.category || '')) return none

  const saved = Number(progress.index)
  if (!Number.isInteger(saved) || saved <= 0) return none
  if (saved >= queueLength) return none

  return { index: saved, resumed: true }
}

/**
 * 「继续上次刷题」入口的文案与目标。
 * 无进度时返回 null。
 */
export function describeProgress(progress) {
  if (!progress) return null
  const modeLabel =
    progress.mode === 'random' ? '随机' : progress.mode === 'wrong' ? '错题' : '顺序'
  const studyModeLabel = normalizeStudyMode(progress.studyMode) === 'memorize' ? '背题' : '做题'
  return {
    category: progress.category || '全部题目',
    modeLabel,
    studyModeLabel,
    studyMode: normalizeStudyMode(progress.studyMode),
    mode: normalizeMode(progress.mode),
    index: Number(progress.index) || 0,
    positionText: `第 ${(Number(progress.index) || 0) + 1} 题`,
  }
}

/**
 * 本轮完成小结数据。
 * @param {number} know 会
 * @param {number} unknown 不会
 */
export function summarizeRound(know, unknown) {
  const total = know + unknown
  return {
    know,
    unknown,
    total,
    knowRate: total ? Math.round((know / total) * 100) : null,
  }
}

/**
 * 每日一刷的「分数 + 建议」。
 *
 * 分数直接用正确率（0–100），不换算成别的花样 —— 用户关心的是
 * 「我这次对了几成」，而不是某个抽象评分。
 *
 * 建议按分数段给一句**可执行**的话，不说「继续加油」这种空话：
 * 分数越低越要指向「回去补哪类内容」，分数高则指向「保持手感」。
 *
 * @param {number} rate 0–100 的正确率
 * @param {number} total 本次题量
 * @returns {{ rate: number, level: string, advice: string }|null}
 */
export function drillResult(rate, total) {
  if (rate == null || !total) return null

  const r = Math.round(rate)

  if (r >= 90) {
    return {
      rate: r,
      level: '优秀',
      advice: '准确率已经很稳。保持每周刷一轮的手感，重点看错题里那些「蒙对」的题。',
    }
  }
  if (r >= 75) {
    return {
      rate: r,
      level: '良好',
      advice: '主干知识扎实。去看错题所属的分类，那里通常是一两个固定盲点。',
    }
  }
  if (r >= 60) {
    return {
      rate: r,
      level: '及格',
      advice: '基础面够用但细节不牢。回到「题库」按错题分类成组刷，比随机刷更能补短板。',
    }
  }
  if (r >= 40) {
    return {
      rate: r,
      level: '偏弱',
      advice: '知识面有明显缺口。先按分类顺序刷一遍，别用随机刷掩盖盲区。',
    }
  }
  return {
    rate: r,
    level: '薄弱',
    advice: '基础还没建立起来。先挑 2~3 个高频分类（Linux基础 / 网络基础 / MySQL）顺序刷一轮再回来测。',
  }
}
