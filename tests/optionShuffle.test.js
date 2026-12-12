import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'

/**
 * 洗牌安全性回归（roadmap #18 / #20）。
 *
 * 这一组测试守的是 `scripts/shuffle-bank-options.mjs` 的安全边界 ——
 * 它只允许洗「解析里没有任何行首字母引用」的题，因为字母有两种含义且
 * 字面上无法区分：
 *   ① 选项引用：`C 错：…`、`- D 是反模式`
 *   ② 技术名词：`**A 记录**做域名→IPv4`、`DNS 是缓存驱动的系统`
 *
 * 曾把 `**A 记录做域名解析**` 改成 `**D 记录**`（语义破坏，实测已中），
 * 所以边界必须由测试守住，不能只靠注释。
 */

const ROOT = resolve(import.meta.dirname, '..')
const bank = JSON.parse(readFileSync(resolve(ROOT, 'public/data/questions.json'), 'utf8'))
const arr = Array.isArray(bank) ? bank : bank.questions
const choice = arr.filter((q) => q.type === 'single' || q.type === 'multiple')
const optText = (o) => String(typeof o === 'string' ? o : (o?.text ?? ''))

const LINE_REF = /^(\s*)(?:[-*]\s+)?(\*{0,2})([A-H](?:[/、,，][A-H])*)(\*{0,2})([\s\S]*)$/
function hasLineRef(exp) {
  let inFence = false
  for (const line of (exp || '').split('\n')) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue }
    if (inFence) continue
    if (LINE_REF.test(line)) return true
  }
  return false
}

describe('选项洗牌 · 数据不变量', () => {
  it('选项 key 必须是连续的 A、B、C…', () => {
    const bad = choice.filter((q) => {
      const keys = (q.options || []).map((o) => String(o.key)).join('')
      const expect = (q.options || []).map((_, i) => 'ABCDEFGH'[i]).join('')
      return keys !== expect
    })
    expect(bad.map((q) => q.id)).toEqual([])
  })

  it('答案字母必须都落在选项范围内', () => {
    const bad = []
    for (const q of choice) {
      const keys = new Set((q.options || []).map((o) => String(o.key)))
      for (const a of q.answer || []) {
        if (!keys.has(String(a))) bad.push(q.id)
      }
    }
    expect(bad).toEqual([])
  })

  it('单选答案唯一，多选答案至少两个', () => {
    const bad = choice.filter((q) => {
      const n = (q.answer || []).length
      return q.type === 'single' ? n !== 1 : n < 2
    })
    expect(bad.map((q) => q.id)).toEqual([])
  })

  it('选项文本不能为空、不能重复', () => {
    const bad = []
    for (const q of choice) {
      const texts = (q.options || []).map((o) => optText(o).trim())
      if (texts.some((t) => !t)) bad.push(`${q.id}:空`)
      if (new Set(texts).size !== texts.length) bad.push(`${q.id}:重复`)
    }
    expect(bad).toEqual([])
  })
})

describe('选项洗牌 · 位置偏差已收敛', () => {
  it('单选答案不应集中在 A（曾经 31.8%）', () => {
    const singles = arr.filter((q) => q.type === 'single' && q.options?.length >= 2)
    const A = singles.filter((q) => String((q.answer || [])[0]) === 'A').length
    const share = A / singles.length
    // 均匀 25%，容差到 3 个百分点；洗牌前是 31.8%
    expect(share).toBeLessThan(0.28)
    expect(share).toBeGreaterThan(0.20)
  })

  it('可洗范围内的分类不应有答案位置集中度超过 70%', () => {
    // ⚠️ 只统计「脚本会处理」的题（解析无行首字母引用）。
    // 带引用的题被有意跳过 —— 网关与服务发现 40 题里 19 题有引用，
    // 剩下 21 题的 B 占比仍高，那是**有意保留**的，不是回归。
    const byCat = new Map()
    const singles = arr.filter(
      (q) => q.type === 'single' && q.options?.length >= 2 && !hasLineRef(q.explanation),
    )
    for (const q of singles) {
      if (!byCat.has(q.category)) byCat.set(q.category, {})
      const m = byCat.get(q.category)
      const a = String((q.answer || [])[0])
      m[a] = (m[a] || 0) + 1
    }
    const bad = []
    for (const [cat, m] of byCat) {
      const total = Object.values(m).reduce((x, y) => x + y, 0)
      if (total < 20) continue // 样本太小无统计意义
      const top = Math.max(...Object.values(m))
      if (top / total > 0.7) bad.push(`${cat}:${((top / total) * 100).toFixed(0)}%`)
    }
    expect(bad).toEqual([])
  })
})

describe('选项洗牌 · 安全边界（脚本必须守住）', () => {
  it('含真正的「以上/都对」收尾选项时，该选项仍在最后一位', () => {
    // ⚠️ 正则要比脚本里的更严：`全部 5 个`、`全部重启` 是选项**内容**，
    // 不是「以上都对」这种收尾选项，不该被这条断言约束。
    // 只有「以上/都对 + 至多一个语气词」才算收尾。
    const TAIL_ONLY = /^(以上(都|全|均|皆)?(正确|对|错|是|否)?|上述(都|全|均|皆)?(正确|对|错)?|全都(正确|对|错)|全对|都正确|都选|均正确)[。.！!～~]*$/
    const bad = []
    for (const q of choice) {
      const opts = q.options || []
      for (let i = 0; i < opts.length; i++) {
        if (!TAIL_ONLY.test(optText(opts[i]).trim())) continue
        if (i !== opts.length - 1) bad.push(`${q.id}@${i}:"${optText(opts[i])}"`)
      }
    }
    expect(bad).toEqual([])
  })

  it('洗牌脚本必须保留「解析含行首字母就跳过」这道闸门', () => {
    const src = readFileSync(resolve(ROOT, 'scripts/shuffle-bank-options.mjs'), 'utf8')
    // 闸门存在
    expect(src).toContain('hasLineRef')
    // 且确实用于跳过，而不是只定义
    expect(src).toMatch(/if\s*\(\s*hasLineRef\(/)
    // 幂等算法不得改回自增 LCG
    expect(src).toContain('hashedOrder')
    expect(src).not.toContain('1103515245')
  })

  it('带行首字母引用的题，其选项顺序应保持「未被脚本改动」的原样', () => {
    // 反向验证：这些题若被洗过，说明闸门失效。
    // 判据：题内所有行首引用字母，仍都能对应到选项中语义相符的位置 —— 无法自动判定，
    // 所以退一步只锁定数量：含引用的题必须仍存在（闸门没把它们吃掉）
    const withRef = choice.filter((q) => hasLineRef(q.explanation)).length
    expect(withRef).toBeGreaterThan(1000)
  })
})

/**
 * 洗牌冻结（2026-12-13）：存量题永久锁定，脚本只作用于新增题。
 *
 * 这组测试守的是「再也不要有全库洗牌」这条决定，以及它背后的原因：
 * 人工校正解析字母引用要求选项顺序稳定，而全库洗牌每隔一阵就推翻它。
 */
describe('选项洗牌 · 存量题冻结', () => {
  const freeze = JSON.parse(readFileSync(resolve(ROOT, 'docs/shuffle-freeze.json'), 'utf8'))
  const frozen = new Set(freeze.ids)

  it('冻结清单必须存在且覆盖全库选择题', () => {
    // 清单是快照：此后新增的题不在里面（这是设计意图），所以只要求
    // 「清单里的题都还在库里」而不是「库里每道题都在清单里」。
    const bankIds = new Set(arr.map((q) => q.id))
    const missing = freeze.ids.filter((id) => !bankIds.has(id))
    expect(missing).toEqual([])
    expect(freeze.count).toBe(freeze.ids.length)
    expect(freeze.count).toBeGreaterThan(2500)
  })

  it('冻结清单里的题必须是选择题（不含无选项的简答题）', () => {
    const byId = new Map(arr.map((q) => [q.id, q]))
    const bad = freeze.ids.filter((id) => {
      const q = byId.get(id)
      return !q || !Array.isArray(q.options) || q.options.length < 2
    })
    expect(bad).toEqual([])
  })

  it('冻结清单覆盖台账里仍是选择题的全部成员（冻结是更严的上位集合）', () => {
    const ledgerSrc = readFileSync(resolve(ROOT, 'docs/shuffle-ledger.json'), 'utf8')
    const ledger = JSON.parse(ledgerSrc.replace(/^\uFEFF/, ''))
    const byId = new Map(arr.map((q) => [q.id, q]))
    // ⚠️ 台账里有 128 个 id 现在是**简答题**（type=short，无选项）——
    // 它们历史上是选择题、进过台账，后来整题改写成了简答题。
    // 冻结清单只收录「有 ≥2 个选项」的题，所以这些 id 不在其中是**正确的**，
    // 不算漏。这里只校验仍在选择题形态下的台账成员。
    const leaked = (ledger.questions || [])
      .map((x) => x.id)
      .filter((id) => {
        const q = byId.get(id)
        const stillChoice = q && Array.isArray(q.options) && q.options.length >= 2
        return stillChoice && !frozen.has(id)
      })
    expect(leaked).toEqual([])
  })

  it('洗牌脚本必须以冻结清单为第一道闸门，且缺失时中止', () => {
    const src = readFileSync(resolve(ROOT, 'scripts/shuffle-bank-options.mjs'), 'utf8')
    // 加载了冻结清单
    expect(src).toContain('shuffle-freeze.json')
    // 用了它跳过
    expect(src).toMatch(/frozenIds\.has\(/)
    // 缺失时 process.exit(1)，不静默放行
    expect(src).toMatch(/process\.exit\(1\)/)
    // 冻结判断必须排在台账判断之前（更严的闸门先过）
    const frozenAt = src.indexOf('frozenIds.has')
    const ledgerAt = src.indexOf('ledgerIds.has')
    expect(frozenAt).toBeGreaterThan(-1)
    expect(ledgerAt).toBeGreaterThan(-1)
    expect(frozenAt).toBeLessThan(ledgerAt)
  })

  it('答案分布允许有偏差，但不该退回到「答案集中在 A」', () => {
    // 明确记录这个取舍：目标是「位置不可猜」，不是「精确 25%」。
    // 冻结时实测 A 27.1% / B 23.6% / C 24.6% / D 24.7%。
    const singles = arr.filter((q) => q.type === 'single' && q.options?.length >= 2)
    const cnt = {}
    for (const q of singles) {
      const k = String((q.answer || [])[0])
      cnt[k] = (cnt[k] || 0) + 1
    }
    const total = singles.length
    for (const k of ['A', 'B', 'C', 'D']) {
      const share = (cnt[k] || 0) / total
      // 上下界都比「均匀 25%」宽到 5 个百分点：
      // 这是有意放宽的，不再为凑分布去洗存量题。
      expect(share).toBeGreaterThan(0.20)
      expect(share).toBeLessThan(0.30)
    }
  })
})
