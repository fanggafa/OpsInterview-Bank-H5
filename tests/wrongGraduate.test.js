import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { STATUS, WRONG_CLEAR_STREAK } from '@/utils/constants'

/**
 * 错题重做闭环（roadmap #9）。
 *
 * ## 先厘清「闭环」缺的到底是什么
 *
 * 动手前查了一遍现状，发现**移出机制早就实现了**：
 * `mark()` 里连对满 `WRONG_CLEAR_STREAK`(3) 次会把 `inWrong` 置 false，
 * WrongView 也在显示「连对 N / 3」。所以 #9 的标题「没有连续答对 2 次
 * 才移出的机制」已经过时了。
 *
 * 真正缺的是**最后一环：移出时没有任何交代**。
 * 连对第 3 次的瞬间，题头那个「错题 2/3」胶囊直接消失 ——
 * 用户刚答对，期待看到「3/3，摘掉了」，结果什么都消失了，
 * 看起来像题被莫名其妙弄没了。
 *
 * 所以本轮给 `mark()` 加了 `{ graduated }` 返回值，页面据此显示
 * 「连对 3 次，已移出错题本」。**移出规则一行未改**。
 */

const q = (id, category = 'MySQL') => ({
  id,
  type: 'single',
  category,
  difficulty: '中等',
  frequency: '高频',
  question: `q${id}`,
  answer: ['A'],
  options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }],
  explanation: '解析',
  tags: ['原理'],
})

function setup(questions = [q(1)]) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const bank = useBankStore()
  bank.questions = questions
  const study = useStudyStore()
  return { study, bank }
}

describe('mark() · graduated 返回值', () => {
  it('答错进错题本时不算毕业', () => {
    const { study } = setup()
    const res = study.markUnknown(1)
    expect(res.graduated).toBe(false)
    expect(study.isWrong(1)).toBe(true)
  })

  it('连对第 1、2 次都不算毕业，第 3 次才算', () => {
    const { study } = setup()
    study.markUnknown(1)

    expect(study.markKnow(1).graduated).toBe(false)
    expect(study.isWrong(1)).toBe(true)
    expect(study.streakOf(1)).toBe(1)

    expect(study.markKnow(1).graduated).toBe(false)
    expect(study.isWrong(1)).toBe(true)
    expect(study.streakOf(1)).toBe(2)

    // 第 3 次：这一刻移出
    expect(study.markKnow(1).graduated).toBe(true)
    expect(study.isWrong(1)).toBe(false)
  })

  it('毕业后再答对不重复提示（graduated 只真一次）', () => {
    const { study } = setup()
    study.markUnknown(1)
    for (let i = 0; i < WRONG_CLEAR_STREAK; i++) study.markKnow(1)

    // 已经不在错题本里了，再答对不该再喊「移出」
    expect(study.markKnow(1).graduated).toBe(false)
    expect(study.markKnow(1).graduated).toBe(false)
  })

  it('本来就不在错题本的题，答对多少次都不会「毕业」', () => {
    const { study } = setup()
    // 从没答错过的题：答对只累计 streak，inWrong 一直 false
    for (let i = 0; i < 5; i++) {
      expect(study.markKnow(1).graduated).toBe(false)
    }
    expect(study.isWrong(1)).toBe(false)
  })

  it('毕业后再答错，重新进错题本，并且能再次毕业', () => {
    const { study } = setup()
    study.markUnknown(1)
    for (let i = 0; i < WRONG_CLEAR_STREAK; i++) study.markKnow(1)
    expect(study.isWrong(1)).toBe(false)

    // 又错了 → 回错题本，streak 清零
    expect(study.markUnknown(1).graduated).toBe(false)
    expect(study.isWrong(1)).toBe(true)
    expect(study.streakOf(1)).toBe(0)

    // 再连对 3 次 → 再次毕业（这是第二次，也要提示）
    study.markKnow(1)
    study.markKnow(1)
    expect(study.markKnow(1).graduated).toBe(true)
  })

  it('简答题不会毕业（它根本不进错题本）', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const bank = useBankStore()
    bank.questions = [
      {
        id: 1,
        type: 'short',
        category: 'MySQL',
        difficulty: '中等',
        frequency: '高频',
        question: 'q1',
        answer: '足够长的答案'.repeat(10),
        tags: ['原理'],
      },
    ]
    const study = useStudyStore()

    study.markUnknown(1)
    // 简答题自评「不会」不进错题本
    expect(study.isWrong(1)).toBe(false)
    for (let i = 0; i < 5; i++) {
      expect(study.markKnow(1).graduated).toBe(false)
    }
  })

  it('非法 id 返回 graduated:false，不抛异常', () => {
    const { study } = setup()
    expect(study.markKnow(Number.NaN).graduated).toBe(false)
    expect(study.markUnknown('abc').graduated).toBe(false)
  })
})

describe('mark() · 移出规则本身未改动（回归）', () => {
  it(`仍是「连对 ${WRONG_CLEAR_STREAK} 次」移出，不是 2 次也不是 4 次`, () => {
    const { study } = setup()
    study.markUnknown(1)
    // 连对 2 次还在
    study.markKnow(1)
    study.markKnow(1)
    expect(study.isWrong(1)).toBe(true)
    // 第 3 次移出
    study.markKnow(1)
    expect(study.isWrong(1)).toBe(false)
    expect(WRONG_CLEAR_STREAK).toBe(3)
  })

  it('中途答错会清零连对，从头开始数', () => {
    const { study } = setup()
    study.markUnknown(1)
    study.markKnow(1)
    study.markKnow(1)
    expect(study.streakOf(1)).toBe(2)

    // 答错 → 清零
    study.markUnknown(1)
    expect(study.streakOf(1)).toBe(0)

    // 重新数，第 3 次才毕业
    expect(study.markKnow(1).graduated).toBe(false)
    expect(study.markKnow(1).graduated).toBe(false)
    expect(study.markKnow(1).graduated).toBe(true)
  })

  it('答对不进错题本（只有答错才进）', () => {
    const { study } = setup()
    study.markKnow(1)
    expect(study.isWrong(1)).toBe(false)
    expect(study.streakOf(1)).toBe(1)
  })

  it('status 仍正确写入记录', () => {
    const { study } = setup()
    study.markUnknown(1)
    expect(study.statusOf(1)).toBe(STATUS.UNKNOWN)
    study.markKnow(1)
    expect(study.statusOf(1)).toBe(STATUS.KNOW)
  })
})

describe('页面接线', () => {
  it('PracticeView 接住了 graduated 并渲染提示', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(
      resolve(process.cwd(), 'src/views/PracticeView.vue'),
      'utf8',
    )

    // 两条标记路径（简答自评 / 选择题判定）都要接住返回值
    expect(src).toContain('justGraduated')
    expect(src).toContain('res?.graduated')
    // 提示文案要明确说「移出错题本」
    expect(src).toContain('已移出错题本')
    // 切题时必须清掉，否则会串到下一题
    expect(src).toContain('justGraduated.value = false')
  })
})
