import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 题库数据质量守卫。
 *
 * 两类问题都是用户实际反馈过的：
 * 1. **答案偏 A**：修复前单选题 63.3% 答案是 A（1089/1720），正常应约 25%。
 *    用户只需一直选 A 就有六成正确率，题目失去区分度。
 * 2. **解析不分段**：873 道解析是单行长文本（706 道单行超 200 字），
 *    要点用 `①②③` 或 `；` 挤在同一段里，手机上根本没法读。
 *
 * 这里的断言是「不能明显退化」的底线，不是精确值 ——
 * 加新题会自然波动，但不能回到偏 A 的老样子。
 */

const DATA = JSON.parse(
  readFileSync(resolve(__dirname, '../public/data/questions.json'), 'utf8'),
)
const list = Array.isArray(DATA) ? DATA : DATA.items || DATA.questions || []
const choice = list.filter((q) => q.type === 'single' || q.type === 'multiple')
const singles = list.filter((q) => q.type === 'single')

describe('题库质量 · 答案分布不能偏 A', () => {
  it('单选题 A 的占比不超过 35%（修复前是 63%）', () => {
    const aCount = singles.filter((q) => (q.answer || [])[0] === 'A').length
    const ratio = aCount / singles.length
    expect(ratio).toBeLessThan(0.35)
  })

  it('单选题四个选项都有人当答案（没有空洞）', () => {
    for (const k of ['A', 'B', 'C', 'D']) {
      const n = singles.filter((q) => (q.answer || [])[0] === k).length
      expect(n).toBeGreaterThan(0)
    }
  })

  it('单选题各选项占比都在 15%~35% 之间（分布均衡）', () => {
    for (const k of ['A', 'B', 'C', 'D']) {
      const n = singles.filter((q) => (q.answer || [])[0] === k).length
      const ratio = n / singles.length
      expect(ratio).toBeGreaterThan(0.15)
      expect(ratio).toBeLessThan(0.35)
    }
  })

  it('多选答案按选项顺序排列（A,B,C 而不是 A,C,B）', () => {
    let unsorted = 0
    for (const q of choice) {
      const keys = (q.options || []).map((o) => o.key)
      const pos = (q.answer || []).map((k) => keys.indexOf(k))
      if (pos.some((p) => p < 0)) continue
      if (pos.join(',') !== [...pos].sort((a, b) => a - b).join(',')) unsorted++
    }
    expect(unsorted).toBe(0)
  })

  it('答案都能对应到实际选项（打散选项后不会悬空）', () => {
    let bad = 0
    for (const q of choice) {
      const keys = (q.options || []).map((o) => o.key)
      for (const a of q.answer || []) if (!keys.includes(a)) bad++
    }
    expect(bad).toBe(0)
  })
})

describe('题库质量 · 解析要能读', () => {
  it('单行超长（>100 字且整段无换行）不超过 60 道（修复前 873 道）', () => {
    const bad = list.filter((q) => {
      if (typeof q.explanation !== 'string' || !q.explanation) return false
      return q.explanation.split('\n').length <= 1 && q.explanation.length > 100
    })
    expect(bad.length).toBeLessThan(60)
  })

  it('最长的单行不超过 250 道题目（修复前 706 道）', () => {
    const bad = list.filter((q) => {
      if (typeof q.explanation !== 'string') return false
      const longest = Math.max(0, ...q.explanation.split('\n').map((l) => l.length))
      return longest > 200
    })
    expect(bad.length).toBeLessThan(250)
  })

  it('解析里不会出现「①②③」连排在同一行（应已拆行）', () => {
    // 允许个别漏网，但不应大面积存在
    const bad = list.filter((q) => {
      if (typeof q.explanation !== 'string') return false
      return /[①②].{0,80}[②③④]/.test(q.explanation.split('\n')[0] || '')
    })
    expect(bad.length).toBeLessThan(20)
  })
})

describe('题库质量 · 题干不能重复', () => {
  /**
   * 2026-11 发现 **6 组题干一字不差的重复题**（补题时没做同分类查重）：
   * DNS 1011/1100、Git 5515/5602、ELK 6016/6112、
   * CI/CD 10519/10600、监控 11041/11103、监控 11049/11109。
   *
   * 其中 1100 的解析里甚至写着「同 1011 考点」—— 显然是有意重复但没登记。
   *
   * 归一化规则与 `scripts/validate-data.mjs` 保持一致：
   * 去掉标点、空白、Markdown 标记后取前 30 字，只在**同分类内**比较
   * （不同分类合法地考相似概念，如「端口」在多个分类出现）。
   */
  const norm = (s) =>
    String(s || '')
      .replace(/[*`]/g, '')
      .replace(/[\s，。？！、：；（）()【】《》"'"'…—\-/|]/g, '')
      .slice(0, 30)

  it('同一分类内不存在题干重复的题', () => {
    const seen = new Map()
    const dups = []
    for (const q of list) {
      if (!q || !q.question) continue
      const key = `${q.category}||${norm(q.question)}`
      if (seen.has(key)) {
        dups.push(`${q.category}: ${seen.get(key)} / ${q.id}`)
      } else {
        seen.set(key, q.id)
      }
    }
    expect(dups).toEqual([])
  })
})

describe('题库质量 · 选项不能泄露答案', () => {
  /**
   * 2026-12 审计发现的两个「选项本身就把答案标出来」的问题：
   *
   * 1. **选项里的 `**…**` 会原样显示星号**。渲染层 `ChoiceOptions.vue` 用
   *    `{{ opt.text }}` 纯文本插值，不走 Markdown 解析，所以界面上看到的是字面的
   *    `**加粗**`；更糟的是手写时**只给正确项加粗**（新增批次里 30/36 道如此），
   *    等于把答案直接标出来。
   * 2. **新批次没走 id 种子洗牌**，AIOps 单选 35/35、Go 13/13 全是 B，
   *    用户只要一直选 B 就有 100% 正确率。
   *
   * 全库层面的 A 占比守卫（本文件上半部分）拦不住这类问题：全库 A 仍是 32.8%，
   * 所以必须**按分类**做分布检查。
   */
  it('选项文本里不能含 Markdown 强调标记（界面会显示成星号）', () => {
    /**
     * ⚠️ **只查 `**`，不查 `__`**。
     *
     * 起初这里同时禁止了 `__`，结果修复脚本按这条规则去剥，把 Python 的魔术方法名
     * `__init__` / `__new__` / `__enter__` / `__exit__` / `__repr__` / `__eq__`
     * 和 Prometheus 的 `$__rate_interval` 一起剥成了 `init` / `new` / `enter`……
     * （4 道题、8 个选项被误伤，已从 HEAD 恢复）。
     *
     * 题库里的 `__…__` 是**技术术语的合法写法**，而真正会显示成字面星号的是 `**`。
     */
    const bad = []
    for (const q of choice) {
      for (const o of q.options || []) {
        if (/\*\*/.test(o.text || '')) bad.push(`${q.id}:${o.key}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('每个分类的单选答案都不能集中在某一项（单分类 ≥20 题时才检查）', () => {
    /**
     * 这里曾经有一份「已知欠账白名单」（`KNOWN_SKEW`），只登记了 `网关与服务发现`：
     * 该分类 40 道单选里 38 道答案是 B。
     *
     * 根因不是漏洗，而是**刻意不洗** —— 40 题的解析全都含选项编号引用
     * （`**A 的问题**：…`、`**C/D 都是错的**`），而解析里 `**A 记录**` 这种
     * 技术名词与选项引用字面无法区分，自动重映射会把它改成 `**D 记录**`
     * （语义破坏，已实测复现）。所以带引用的题一律跳过，位置偏差就留下来了。
     *
     * 2026-12-12 已手工改写该分类全部 45 道选择题（单选 40 + 多选 5）的解析，
     * 把字母引用换成选项内容的概括，之后整批参与洗牌。洗后分布：
     *   A 13(33%) / B 11(28%) / C 8(20%) / D 8(20%)
     *
     * **白名单已删除。** 现在任何分类一旦偏 B 都会立刻被拦下，
     * 新增分类没有豁免通道。
     */

    const byCat = new Map()
    for (const q of singles) {
      if (!byCat.has(q.category)) byCat.set(q.category, [])
      byCat.get(q.category).push(q)
    }
    const skewed = []
    for (const [cat, qs] of byCat) {
      if (qs.length < 20) continue
      const dist = {}
      for (const q of qs) {
        const k = (q.answer || [])[0]
        dist[k] = (dist[k] || 0) + 1
      }
      for (const [k, n] of Object.entries(dist)) {
        // 单分类内任一选项占比超过 70% 视为「可以靠位置猜」
        if (n / qs.length > 0.7) {
          skewed.push(`${cat}: ${k} 占 ${n}/${qs.length}（${Math.round((n / qs.length) * 100)}%）`)
        }
      }
    }
    expect(skewed).toEqual([])
  })
})

describe('题库质量 · 解析不能否定正确答案', () => {
  /**
   * 2026-12 审计发现：解析里的选项字母会**整体错位**。
   *
   * 最典型的 #3066（堆外内存定位）字母全部串位 —— 解析把正确答案 C 说成
   * 「C错在仅看到引用对象数量」，而那句其实是 A 的问题；把 B 说成「GC 日志不含
   * 堆外」，那其实是 D 的问题。
   *
   * 学生看到的现象是「答案明明选对了，解析却说这个选项是错的」，比没有解析更糟。
   * 已修 6 题（#2061 / #2077 / #3066 / #3071 / #4049 / #10098），
   * 这条测试防止以后再写回去。
   *
   * ⚠️ **必须排除「问错误的是」这类反向题干** ——
   * 题干问「下列说法错误的是」时，正确答案本身就该被解析否定
   * （#12522 Python with、#13048 AI 网关都是这种），不能算矛盾。
   */
  const NEG_HEAD =
    /^(\s*)(?:[-*]\s+)?(\*{0,2})([A-H])(\*{0,2})\s*(?:项|选项)?\s*(?:错|是错|不对|错误|错的|不准确|无关|不成立)/

  /** 题干在问「哪个是错的」——此时正确答案被解析否定是正常的 */
  const isNegatedPrompt = (q) => /(错误|不对|不正确|不成立|不属于|不包括|除外)/.test(q.question || '')

  it('解析不能把正确答案本身说成错的', () => {
    const contradictions = []
    for (const q of singles) {
      if (isNegatedPrompt(q)) continue
      const ans = String((q.answer || [])[0] || '')
      if (!ans) continue
      let inFence = false
      for (const line of (q.explanation || '').split('\n')) {
        if (/^\s*```/.test(line)) {
          inFence = !inFence
          continue
        }
        if (inFence) continue
        const m = NEG_HEAD.exec(line)
        if (m && m[3] === ans) {
          contradictions.push(`${q.id}（正确答案 ${ans}）：${line.trim().slice(0, 60)}`)
        }
      }
    }
    expect(contradictions).toEqual([])
  })
})

describe('题库质量 · 洗牌台账必须覆盖所有洗过的题', () => {
  /**
   * 已洗过的题若被再洗一次，解析里的字母引用会全部错位（见 docs/question-authoring.md
   * 的「洗牌台账」一节）。台账是唯一的防线，所以它必须存在、可解析、且不漏题。
   *
   * 这里断言的是**结构与规模**，不是精确题数 —— 删题、加题都会让它正常浮动。
   * 但如果台账被误删、被清空，或者算法退化成「只认某几次洗牌」，
   * 覆盖率会立刻掉下来，这条测试就会拦下。
   */
  const LEDGER_PATH = resolve(__dirname, '../docs/shuffle-ledger.json')

  const loadLedger = () => {
    const raw = readFileSync(LEDGER_PATH, 'utf8')
    return JSON.parse(raw.replace(/^\uFEFF/, ''))
  }

  it('台账文件存在且结构完整', () => {
    const led = loadLedger()
    expect(led.version).toBeGreaterThanOrEqual(1)
    expect(Array.isArray(led.questions)).toBe(true)
    expect(led.questions.length).toBeGreaterThan(2000)
    for (const e of led.questions.slice(0, 50)) {
      expect(typeof e.id).toBe('number')
      expect(typeof e.sig).toBe('string')
      expect(e.sig.length).toBeGreaterThanOrEqual(8)
    }
  })

  it('台账里的题必须真的在题库中，且 id 不重复', () => {
    const led = loadLedger()
    const ids = led.questions.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)

    const bankIds = new Set(list.map((q) => q.id))
    const missing = ids.filter((id) => !bankIds.has(id))
    // 题目被删除属正常，但不应大面积消失（那说明题库被整体替换了）
    expect(missing.length).toBeLessThan(ids.length * 0.1)
  })

  it('台账覆盖的选择题占比不能明显下降', () => {
    const led = loadLedger()
    const covered = new Set(led.questions.map((e) => e.id))
    const hits = choice.filter((q) => covered.has(q.id)).length
    // 历史上洗过 2354 题、在库 2294 题，选择题总数约 2600 —— 覆盖率应远高于五成
    expect(hits / choice.length).toBeGreaterThan(0.5)
  })
})
