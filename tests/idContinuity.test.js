import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 题库 id 顺序化守卫（roadmap 第 23 条）。
 *
 * 2026-12 做过一次全库重编号：每个分类区间内按原有 id 升序压成连续编号，
 * 填平历史空洞（当时 31 个分类里 22 个有洞，合计 1581 个空号）。
 *
 * 本测试守住这个性质，防止后续又往区间中间塞号：
 *   - 每个分类的 id 从区间下界开始；
 *   - 中间没有空洞；
 *   - 不超出上界；
 *   - 全库不重复。
 */

const SRC = resolve(__dirname, '../scripts/merge-batch.mjs')
const BANK = resolve(__dirname, '../public/data/questions.json')

function parseRanges() {
  const source = readFileSync(SRC, 'utf8')
  const marker = 'ID_RANGES = '
  const start = source.indexOf(marker)
  const end = source.indexOf('\n}', start) + 2
  // eslint-disable-next-line no-eval
  return eval('(' + source.slice(start + marker.length, end) + ')')
}

const ID_RANGES = parseRanges()
const bank = JSON.parse(readFileSync(BANK, 'utf8'))

describe('题库 id 顺序化', () => {
  it('每个分类的 id 从区间下界开始且连续无空洞', () => {
    const bad = []
    for (const [cat, [lo, hi]] of Object.entries(ID_RANGES)) {
      const ids = bank
        .filter((q) => q.category === cat)
        .map((q) => q.id)
        .sort((a, b) => a - b)
      if (!ids.length) continue

      if (ids[0] !== lo) {
        bad.push(`${cat}: 起始 id 是 ${ids[0]}，应为区间下界 ${lo}`)
        continue
      }
      for (let i = 1; i < ids.length; i++) {
        if (ids[i] !== ids[i - 1] + 1) {
          bad.push(`${cat}: ${ids[i - 1]} 之后是 ${ids[i]}（空洞 ${ids[i] - ids[i - 1] - 1} 个）`)
          break
        }
      }
      if (ids[ids.length - 1] > hi) {
        bad.push(`${cat}: 最大 id ${ids[ids.length - 1]} 超出区间上界 ${hi}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('全库 id 唯一', () => {
    const seen = new Set()
    const dup = []
    for (const q of bank) {
      if (seen.has(q.id)) dup.push(q.id)
      seen.add(q.id)
    }
    expect(dup).toEqual([])
  })

  it('每个分类的用量不超过区间容量', () => {
    const bad = []
    for (const [cat, [lo, hi]] of Object.entries(ID_RANGES)) {
      const n = bank.filter((q) => q.category === cat).length
      if (n > hi - lo + 1) bad.push(`${cat}: ${n} 题 > 容量 ${hi - lo + 1}`)
    }
    expect(bad).toEqual([])
  })
})
