import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildQueue,
  byStudyMode,
  normalizeStudyMode,
  describeProgress,
  resolveStartIndex,
} from '@/utils/practice'
import { FREQUENCIES, STUDY_MODES, STUDY_MODE_LABEL, STUDY_MODE_DESC } from '@/utils/constants'

/**
 * 练习模式（做题 / 背题）与频率顺序的回归。
 *
 * 背景：
 * 1. 频率原先从高到低（高频在前），看起来像「默认该选高频」；改成低→高。
 * 2. 「背题模式」只刷简答题，用于考前反复背答案。
 * 3. 后来两个模式改为**题型互斥**：做题模式只含选择题、背题模式只含简答题。
 * 4. 随之把「刷题模式」改名为「做题模式」——它现在只含选择题，
 *    「刷题」在运维语感里泛指所有练习，名字会误导。
 */

const QUESTIONS = [
  { id: 1, type: 'short', category: 'A', question: 'q1', answer: 'a1' },
  { id: 2, type: 'single', category: 'A', question: 'q2', answer: ['B'] },
  { id: 3, type: 'short', category: 'A', question: 'q3', answer: 'a3' },
  { id: 4, type: 'multiple', category: 'B', question: 'q4', answer: ['A', 'C'] },
  { id: 5, type: 'short', category: 'B', question: 'q5', answer: 'a5' },
]

const CHOICE_IDS = [2, 4]
const SHORT_IDS = [1, 3, 5]

describe('频率顺序改为 低频 → 中频 → 高频', () => {
  it('枚举顺序由低到高', () => {
    expect(FREQUENCIES).toEqual(['低频', '中频', '高频'])
  })

  it('低频排在高频之前（与难度 简单→困难 的观感一致）', () => {
    expect(FREQUENCIES.indexOf('低频')).toBeLessThan(FREQUENCIES.indexOf('高频'))
  })
})

describe('normalizeStudyMode', () => {
  it('合法值原样返回', () => {
    expect(normalizeStudyMode('practice')).toBe('practice')
    expect(normalizeStudyMode('memorize')).toBe('memorize')
  })

  it('非法/缺失回退 practice', () => {
    expect(normalizeStudyMode('bogus')).toBe('practice')
    expect(normalizeStudyMode(undefined)).toBe('practice')
    expect(normalizeStudyMode(null)).toBe('practice')
  })

  it('两个模式都有展示文案', () => {
    STUDY_MODES.forEach((m) => {
      expect(STUDY_MODE_LABEL[m]).toBeTruthy()
    })
  })
})

describe('buildQueue · 练习模式（题型互斥）', () => {
  it('做题模式只含选择题（简答题留给背题模式）', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'practice', mode: 'sequential' })
    expect(q.map((x) => x.id)).toEqual(CHOICE_IDS)
    expect(q.every((x) => x.type !== 'short')).toBe(true)
  })

  it('背题模式只保留简答题', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'memorize', mode: 'sequential' })
    expect(q.map((x) => x.id)).toEqual(SHORT_IDS)
    expect(q.every((x) => x.type === 'short')).toBe(true)
  })

  it('两个模式的题型不重叠，且并集等于全库', () => {
    const practice = buildQueue(QUESTIONS, { studyMode: 'practice', mode: 'sequential' }).map((x) => x.id)
    const memorize = buildQueue(QUESTIONS, { studyMode: 'memorize', mode: 'sequential' }).map((x) => x.id)
    const overlap = practice.filter((id) => memorize.includes(id))
    expect(overlap).toEqual([])
    expect([...practice, ...memorize].sort()).toEqual(QUESTIONS.map((x) => x.id).sort())
  })

  it('背题模式 + 分类：两个条件同时生效', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'memorize', category: 'B', mode: 'sequential' })
    expect(q.map((x) => x.id)).toEqual([5])
  })

  it('做题模式 + 分类：只留该分类的选择题', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'practice', category: 'A', mode: 'sequential' })
    expect(q.map((x) => x.id)).toEqual([2])
  })

  it('背题模式 + 抽题：仍只含简答题', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'memorize', category: 'A', mode: 'sequential' })
    expect(q.map((x) => x.id)).toEqual([1, 3])
  })

  it('背题模式与错题模式可叠加', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'memorize', mode: 'wrong', wrongIds: [1, 2] })
    // 2 是选择题，被背题模式排除；只剩 1
    expect(q.map((x) => x.id)).toEqual([1])
  })

  it('做题模式与错题模式可叠加', () => {
    const q = buildQueue(QUESTIONS, { studyMode: 'practice', mode: 'wrong', wrongIds: [1, 2] })
    // 1 是简答题，被做题模式排除；只剩 2
    expect(q.map((x) => x.id)).toEqual([2])
  })

  it('缺省 studyMode 时按做题模式（只含选择题）', () => {
    expect(buildQueue(QUESTIONS, { mode: 'sequential' }).map((x) => x.id)).toEqual(CHOICE_IDS)
  })

  it('不修改原数组', () => {
    const copy = QUESTIONS.slice()
    buildQueue(QUESTIONS, { studyMode: 'memorize', mode: 'sequential' })
    expect(QUESTIONS).toEqual(copy)
  })
})

describe('byStudyMode · 复习赛复用的题型过滤', () => {
  it('做题模式只留选择题', () => {
    expect(byStudyMode(QUESTIONS, 'practice').map((x) => x.id)).toEqual(CHOICE_IDS)
  })

  it('背题模式只留简答题', () => {
    expect(byStudyMode(QUESTIONS, 'memorize').map((x) => x.id)).toEqual(SHORT_IDS)
  })

  it('非法模式按做题模式处理', () => {
    expect(byStudyMode(QUESTIONS, 'bogus').map((x) => x.id)).toEqual(CHOICE_IDS)
  })

  it('入参非数组时返回空数组，不抛错', () => {
    expect(byStudyMode(null, 'practice')).toEqual([])
    expect(byStudyMode(undefined, 'memorize')).toEqual([])
  })

  it('与 buildQueue 的题型口径一致', () => {
    const viaBuild = buildQueue(QUESTIONS, { studyMode: 'memorize', mode: 'sequential' }).map((x) => x.id)
    const viaDirect = byStudyMode(QUESTIONS, 'memorize').map((x) => x.id)
    expect(viaBuild).toEqual(viaDirect)
  })
})

describe('练习模式命名（通俗易懂）', () => {
  it('practice 展示为「做题模式」，不再是「刷题模式」', () => {
    expect(STUDY_MODE_LABEL.practice).toBe('做题模式')
    expect(STUDY_MODE_LABEL.memorize).toBe('背题模式')
  })

  it('两个名字字数对仗（便于一眼分辨）', () => {
    expect(STUDY_MODE_LABEL.practice.length).toBe(STUDY_MODE_LABEL.memorize.length)
  })

  it('说明文案直接点明各自的题型', () => {
    expect(STUDY_MODE_DESC.practice).toContain('选择')
    expect(STUDY_MODE_DESC.memorize).toContain('简答')
  })
})

describe('resolveStartIndex · 练习模式参与续刷判定', () => {
  const current = { mode: 'sequential', studyMode: 'practice', category: '' }

  it('练习模式一致才续刷', () => {
    const p = { mode: 'sequential', studyMode: 'practice', category: '', index: 2 }
    expect(resolveStartIndex(p, current, 10)).toEqual({ index: 2, resumed: true })
  })

  it('练习模式变了 → 不续刷（换了队列就不是同一批题）', () => {
    const p = { mode: 'sequential', studyMode: 'memorize', category: '', index: 2 }
    expect(resolveStartIndex(p, current, 10)).toEqual({ index: 0, resumed: false })
  })

  it('老数据没有 studyMode 时按 practice 兼容', () => {
    const p = { mode: 'sequential', category: '', index: 2 }
    expect(resolveStartIndex(p, current, 10)).toEqual({ index: 2, resumed: true })
  })
})

describe('describeProgress · 带上练习模式', () => {
  it('背题模式文案正确', () => {
    const d = describeProgress({ mode: 'sequential', studyMode: 'memorize', index: 0 })
    expect(d.studyModeLabel).toBe('背题')
    expect(d.studyMode).toBe('memorize')
  })

  it('老数据无 studyMode 时默认做题', () => {
    const d = describeProgress({ mode: 'sequential', index: 0 })
    expect(d.studyModeLabel).toBe('做题')
    expect(d.studyMode).toBe('practice')
  })
})

describe('刷题页练习方式（源码级约束）', () => {
  const view = readFileSync(resolve(process.cwd(), 'src/views/PracticeView.vue'), 'utf8')

  /**
   * ## 断言类名必须**先剥掉 `<style>` 块**（2026-12 排查修）
   *
   * 上面那几条类名断言原先直接扫整个 SFC。但 `.vue` 文件里同一个类名
   * 会出现两次：模板 `<button class="picker__btn">` 和样式 `.picker__btn { }`。
   * 于是 `expect(view).toMatch(/picker__btn/)` 在**把模板里三个按钮的类名全删掉**
   * 之后依然命中 —— 命中的是样式块。实测：删干净模板后 42 个用例仍然全绿。
   *
   * 这类断言守的是「模板里有这个结构」，样式块在不在不影响结论，
   * 所以必须只看模板 + 脚本区。
   */
  const markup = view.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '')

  it('进入时用两个居中按钮选择练习方式（不再是弹出面板）', () => {
    expect(markup).toMatch(/studyModeOptions/)
    expect(markup).toMatch(/class="picker"/)
    /**
     * 用 `class="..."` 里出现的形式，而不是裸类名 ——
     * 裸类名还可能命中文档注释、动态拼接的 `:class`。
     */
    expect(markup).toMatch(/class="picker__btn[^"]*"/)
    // 旧的面板类名应当已经不存在
    expect(markup).not.toMatch(/setup__mode/)
  })

  it('两个模式名来自 constants，不硬编码在模板里', () => {
    expect(markup).toMatch(/STUDY_MODE_LABEL\.practice/)
    expect(markup).toMatch(/STUDY_MODE_LABEL\.memorize/)
  })

  it('普通刷题顶栏不再放模式切换按钮；专项模式才有「选择 / 简答」切换', () => {
    // 旧的独立模式按钮已移除（普通做题 / 背题在上一页选定题型）
    expect(markup).not.toMatch(/practice__mode-btn/)
    // 专项模式顶栏的分段切换保留，走同一个 studyMode
    expect(markup).toMatch(/aria-label="题型"/)
    expect(markup).toMatch(/TYPE_MODE_OPTIONS/)
    // 题卡页不再有整行的练习方式 radiogroup
    expect(markup).not.toMatch(/aria-label="练习方式"/)
  })

  it('背题模式默认展开答案', () => {
    // build 与 goTo 都按 studyMode 决定 expanded 初值
    expect(markup).toMatch(/expanded\.value = studyMode\.value === 'memorize'/)
  })

  it('复习赛也按练习模式收窄题型', () => {
    // 否则从做题页进复习会抽到简答题，节奏完全不同。
    // 每日一刷例外：它强制做题模式（只有选择题才可能算出客观分数）。
    expect(markup).toMatch(/byStudyMode\(source, effectiveStudyMode\)/)
  })

  it('不再有「继续上次」面板入口与「直接开始」（续刷改为自动恢复）', () => {
    expect(markup).not.toMatch(/setup__resume/)
    expect(markup).not.toMatch(/resumeLast/)
    expect(markup).not.toMatch(/startNow/)
  })

  it('首页不再有自己的 continueStudy，也没有刷题/面试快捷入口', () => {
    const home = readFileSync(resolve(process.cwd(), 'src/views/HomeView.vue'), 'utf8')
    expect(home).not.toMatch(/function continueStudy/)
    expect(home).not.toMatch(/class="entries"/)
    expect(home).not.toMatch(/模拟面试/)
  })
})

describe('模拟面试已移除（源码级约束）', () => {
  /**
   * 只匹配**功能标识符**，不匹配裸词 `interview`。
   *
   * 最初这里是 `/interview/i`，在 2026-12 挂掉 —— 个人卡要显示仓库名
   * `fanggafa/OpsInterview-Bank-H5`，而仓库名里天然含 "Interview"。
   * 裸词匹配把「仓库叫什么」和「有没有面试功能」混为一谈，属于误报。
   *
   * 真正要防的是这几个具体标识符复活：`/interview` 路由、`Interview*View`
   * 组件、`interviewStore`，以及「模拟面试」这四个中文字。
   */
  const INTERVIEW_FEATURE = /模拟面试|['"/]interview|Interview(Setup|Run|Result)View|interviewStore/

  it('路由里不再注册面试相关页面', () => {
    const router = readFileSync(resolve(process.cwd(), 'src/router/index.js'), 'utf8')
    expect(router).not.toMatch(INTERVIEW_FEATURE)
  })

  it('首页与「我的」页都不再有面试入口', () => {
    const home = readFileSync(resolve(process.cwd(), 'src/views/HomeView.vue'), 'utf8')
    const me = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(home).not.toMatch(INTERVIEW_FEATURE)
    expect(me).not.toMatch(INTERVIEW_FEATURE)
  })
})

describe('统计页已移除（并入「我的」）', () => {
  it('StatsView 文件已不存在', () => {
    const views = readdirSync(resolve(process.cwd(), 'src/views'))
    expect(views).not.toContain('StatsView.vue')
  })

  it('路由里不再注册 /stats', () => {
    const router = readFileSync(resolve(process.cwd(), 'src/router/index.js'), 'utf8')
    expect(router).not.toMatch(/'\/stats'/)
  })

  it('底部 Tab 变成 4 项，不再有「统计」', () => {
    const constants = readFileSync(resolve(process.cwd(), 'src/utils/constants.js'), 'utf8')
    expect(constants).toMatch(/TAB_ITEMS = \[[\s\S]*?\]/)
    expect(constants).not.toMatch(/path: '\/stats'/)
    const tabCount = (constants.match(/path: '\/[a-z]*'/g) || []).length
    expect(tabCount).toBe(4)
  })

  it('「我的」页不再承载按分类细分的图表（已并入「分类熟练度」页）', () => {
    /**
     * 2026-11：两张按分类细分的图表都移出了「我的」页 ——
     * ① 「各分类选择正确率」（早先移除）
     * ② 「各分类掌握度（仅简答题）」（本轮移除，并入首页「分类熟练度」页）
     *
     * 「我的」页只留数据看板（总体指标 + 四宫格），
     * 按分类的细节统一去「分类熟练度」页看，避免两处重复同一份数据。
     *
     * 断言「没有渲染代码」而不是「文案里不出现这几个字」——
     * 注释里说明「移除了什么」是合理的文档，不该被禁。
     */
    const me = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(me).not.toMatch(/import BarChart/)
    expect(me).not.toMatch(/<BarChart/)
    expect(me).not.toMatch(/categoryMastery/)
    expect(me).not.toMatch(/expandedMastery/)
  })

  it('错题本与收藏入口在首页，「我的」页不再提供', () => {
    /**
     * 2026-11：这两个入口从「我的」页搬到首页。
     * 它们是「题」而不是「我的设置」，放首页与其他题目入口同段更好找，
     * 「我的」页只留数据看板 + 右上角设置齿轮。
     */
    const home = readFileSync(resolve(process.cwd(), 'src/views/HomeView.vue'), 'utf8')
    expect(home).toMatch(/to="\/wrong"/)
    expect(home).toMatch(/to="\/favorites"/)

    const me = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(me).not.toMatch(/to="\/wrong"/)
    expect(me).not.toMatch(/to="\/favorites"/)
  })
})
