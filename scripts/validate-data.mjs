/**
 * 题库数据校验：npm run validate:data
 * 校验失败以非零码退出，并列出具体题目 id 与原因。
 *
 * 分类/题型枚举直接复用 src/utils/constants.js（唯一来源），
 * 避免校验脚本与业务代码各维护一份、改一处漏一处。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { CATEGORIES, DIFFICULTIES, FREQUENCIES, QUESTION_TYPES } from '../src/utils/constants.js'
import { PENDING_CATEGORIES } from './pending-categories.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_PATH = resolve(__dirname, '../public/data/questions.json')

const TYPES = QUESTION_TYPES
const PENDING = new Set(PENDING_CATEGORIES)

/**
 * 题库规模上下限。
 *
 * ⚠️ MAX_TOTAL 是「别突然翻倍」的护栏，不是业务上限。已调过三次：
 * 2000 → 3000（做题模式只含选择题）→ 4000（v2.38 补 229 道）
 * → **4500（2027-01，数据库综合补嵌入式库与数据湖两族后总数到 4010）**。
 * 真正的首屏约束在 `tests/splitData.test.js` 的 gzip 断言（索引+最大分片 < 220KB）。
 * 下限保持 90，避免误删导致题库残缺。
 */
const MIN_TOTAL = 90
const MAX_TOTAL = 4500
const MIN_PER_CATEGORY = 6
const MIN_CHOICE_TOTAL = 20
const MAX_QUESTION_LEN = 120
const MIN_ANSWER_LEN = 30
const MIN_TAGS = 2
const MAX_TAGS = 5
const MIN_OPTIONS = 2
const MAX_OPTIONS = 6

const errors = []
const warnings = []

function fail(id, msg) {
  errors.push(`[id=${id}] ${msg}`)
}

function charLen(s) {
  return Array.from(s).length
}

/**
 * 答案排版结构体检。
 *
 * 渲染层（AnswerText）把答案解析成表格 / 列表 / 代码块，
 * 两种写法错误会让页面变成「文字串行、竖线外露」：
 * 1. 代码围栏没闭合 → 后面的正文全被吞进代码块
 * 2. 表格缺分隔行（|---|---|）→ 竖线行被当成普通段落
 * 这两类问题肉眼在题库 JSON 里很难发现，交给校验脚本兜住。
 */
function checkMarkup(text) {
  const problems = []
  const lines = String(text).split('\n')

  const fences = lines.filter((l) => l.trim().startsWith('```')).length
  if (fences % 2 !== 0) {
    problems.push(`代码围栏未闭合（共 ${fences} 个 \`\`\`，必须成对）`)
  }

  // 表格块：连续以 | 开头的行，第二行必须是分隔行（代码块内的行不参与）
  let inFence = false
  let i = 0
  while (i < lines.length) {
    const cur = lines[i]
    if (cur.trim().startsWith('```')) {
      inFence = !inFence
      i++
      continue
    }
    if (inFence || !cur.trim().startsWith('|')) {
      i++
      continue
    }
    const start = i
    while (i < lines.length && !inFence && lines[i].trim().startsWith('|')) {
      if (lines[i].trim().startsWith('```')) break
      i++
    }
    const block = lines.slice(start, i)
    if (block.length >= 2) {
      const sep = block[1].trim()
      const isSep = /^[\s|:-]+$/.test(sep) && sep.includes('-')
      if (!isSep) {
        problems.push(`表格第 ${start + 1}~${i} 行缺少分隔行（应为 |---|---| 形式）`)
      }
    }
  }

  /**
   * 有序列表挤成一整行（用全角序号、且不换行）。
   *
   * 典型坏数据：`1）容量规划：…；2）架构预案：…；3）稳定性检查：…`
   * 全角 `）` 且全在同一行 —— 渲染层 OL_RE 要求「行首 + 半角 [.)] + 空格」，
   * 完全匹配不上，整段被当成一个 paragraph 输出，
   * 几十字连成一坨，手机上极难扫读（用户报过「内容混乱无序」）。
   *
   * 判据：同一行里出现 **3 个及以上** 全角序号（`N）`）。
   * 少于 3 个不做判定 —— 正文里合法引用「（1）」这类不算列表。
   */
  lines.forEach((line, idx) => {
    const marks = line.match(/(\d+)）/g) || []
    if (marks.length >= 3) {
      problems.push(
        `第 ${idx + 1} 行把有序列表挤成了一整行（出现 ${marks.length} 个全角序号「N）」）；` +
          `应改为每项一行、半角序号加空格，如「1. 内容」`,
      )
    }
  })

  return problems
}

let raw
try {
  raw = readFileSync(DATA_PATH, 'utf8')
} catch (e) {
  console.error(`✗ 无法读取题库文件：${DATA_PATH}\n  ${e.message}`)
  process.exit(1)
}

let data
try {
  data = JSON.parse(raw)
} catch (e) {
  console.error(`✗ JSON 解析失败：${e.message}`)
  process.exit(1)
}

if (!Array.isArray(data)) {
  console.error('✗ 题库顶层必须是数组')
  process.exit(1)
}

if (data.length < MIN_TOTAL || data.length > MAX_TOTAL) {
  errors.push(`✗ 总题数 ${data.length} 超出约定区间 ${MIN_TOTAL}-${MAX_TOTAL}`)
}

const seenIds = new Set()
const categoryCount = Object.fromEntries(CATEGORIES.map((c) => [c, 0]))
const typeCount = Object.fromEntries(TYPES.map((t) => [t, 0]))

data.forEach((q, index) => {
  const where = q && q.id !== undefined ? q.id : `数组下标 ${index}`
  if (!q || typeof q !== 'object' || Array.isArray(q)) {
    fail(where, '题目必须是对象')
    return
  }

  // id
  const id = q.id
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
    fail(where, `id 必须是正整数，实际为 ${JSON.stringify(id)}`)
  } else {
    if (seenIds.has(id)) fail(id, 'id 重复')
    seenIds.add(id)
    // 说明：早期要求 id 从 1 连续递增；分类扩展后改为「按分类分段编号」
    // （如 DNS 1000-1199），顺序递增不再成立，只保证唯一即可。
  }

  // category
  if (!CATEGORIES.includes(q.category)) {
    fail(where, `category 非法：${JSON.stringify(q.category)}，必须是 ${CATEGORIES.join(' / ')}`)
  } else {
    categoryCount[q.category] += 1
  }

  // 题型（缺省视为 short）
  const type = q.type === undefined ? 'short' : q.type
  if (!TYPES.includes(type)) {
    fail(where, `type 非法：${JSON.stringify(q.type)}，必须是 ${TYPES.join(' / ')}`)
  } else {
    typeCount[type] += 1
  }

  // difficulty
  if (!DIFFICULTIES.includes(q.difficulty)) {
    fail(where, `difficulty 非法：${JSON.stringify(q.difficulty)}，必须是 ${DIFFICULTIES.join(' / ')}`)
  }

  // frequency
  if (!FREQUENCIES.includes(q.frequency)) {
    fail(where, `frequency 非法：${JSON.stringify(q.frequency)}，必须是 ${FREQUENCIES.join(' / ')}`)
  }

  // question
  if (typeof q.question !== 'string' || !q.question.trim()) {
    fail(where, 'question 必须是非空字符串')
  } else if (charLen(q.question) > MAX_QUESTION_LEN) {
    fail(where, `question 长度 ${charLen(q.question)} 超过 ${MAX_QUESTION_LEN} 字`)
  }

  // answer + options（按题型分别校验）
  if (type === 'short') {
    if (typeof q.answer !== 'string' || !q.answer.trim()) {
      fail(where, '简答题 answer 必须是非空字符串')
    } else if (charLen(q.answer) < MIN_ANSWER_LEN) {
      fail(where, `answer 长度 ${charLen(q.answer)} 低于下限 ${MIN_ANSWER_LEN}`)
    } else {
      // 渲染层把答案解析成表格/列表/代码块，结构坏了会出现串行、竖线外露
      checkMarkup(q.answer).forEach((msg) => fail(where, `answer ${msg}`))
    }
    if (q.options !== undefined) {
      fail(where, '简答题不应包含 options 字段')
    }
  } else {
    // 选择题：options 校验
    const keys = []
    if (!Array.isArray(q.options)) {
      fail(where, '选择题必须包含 options 数组')
    } else {
      if (q.options.length < MIN_OPTIONS || q.options.length > MAX_OPTIONS) {
        fail(where, `options 数量 ${q.options.length} 不在 ${MIN_OPTIONS}-${MAX_OPTIONS} 之间`)
      }
      q.options.forEach((opt, i) => {
        if (!opt || typeof opt !== 'object') {
          fail(where, `options[${i}] 必须是对象`)
          return
        }
        const k = opt.key
        if (typeof k !== 'string' || !/^[A-Z]$/.test(k)) {
          fail(where, `options[${i}].key 必须是大写单字母，实际为 ${JSON.stringify(k)}`)
        } else {
          if (keys.includes(k)) fail(where, `options key 重复：${k}`)
          keys.push(k)
        }
        if (typeof opt.text !== 'string' || !opt.text.trim()) {
          fail(where, `options[${i}].text 必须是非空字符串`)
        }
      })
      // key 需从 A 开始连续
      const expected = keys.map((_, i) => String.fromCharCode(65 + i))
      if (keys.length && keys.join('') !== expected.join('')) {
        fail(where, `options key 应为连续的 A/B/C…，实际为 ${keys.join('/')}`)
      }
    }

    // 选择题：answer 必须是 key 数组
    if (!Array.isArray(q.answer)) {
      fail(where, '选择题 answer 必须是 key 数组，如 ["A"] 或 ["A","C"]')
    } else {
      const answers = q.answer.map((a) => String(a).trim().toUpperCase())
      if (!answers.length) {
        fail(where, '选择题 answer 不能为空数组')
      }
      answers.forEach((a) => {
        if (keys.includes(a) === false) {
          fail(where, `answer 中的 "${a}" 不是 options 里的 key`)
        }
      })
      if (new Set(answers).size !== answers.length) {
        fail(where, 'answer 存在重复 key')
      }
      if (type === 'single' && answers.length !== 1) {
        fail(where, `单选题 answer 必须恰好 1 个，实际 ${answers.length} 个`)
      }
      if (type === 'multiple' && answers.length < 2) {
        fail(where, `多选题 answer 至少 2 个，实际 ${answers.length} 个`)
      }
    }

    if (q.explanation !== undefined && typeof q.explanation !== 'string') {
      fail(where, 'explanation 必须是字符串')
    }
    if (typeof q.explanation === 'string' && q.explanation.trim() && charLen(q.explanation) < 10) {
      fail(where, 'explanation 过于简短（<10 字），请写清解析')
    }
  }

  // tags
  if (!Array.isArray(q.tags)) {    fail(where, 'tags 必须是数组')
  } else {
    if (q.tags.length < MIN_TAGS || q.tags.length > MAX_TAGS) {
      fail(where, `tags 数量 ${q.tags.length} 不在 ${MIN_TAGS}-${MAX_TAGS} 之间`)
    }
    q.tags.forEach((t, i) => {
      if (typeof t !== 'string' || !t.trim()) {
        fail(where, `tags[${i}] 必须是非空字符串`)
      } else if (t.startsWith('#')) {
        fail(where, `tags[${i}] 不应带 # 前缀：${t}`)
      }
    })
    const dup = q.tags.filter((t, i) => q.tags.indexOf(t) !== i)
    if (dup.length) fail(where, `tags 存在重复项：${[...new Set(dup)].join(', ')}`)
  }

  // 未知字段提示（不阻断）
  const allowed = ['id', 'type', 'category', 'difficulty', 'question', 'answer', 'options', 'explanation', 'tags', 'frequency']
  Object.keys(q).forEach((k) => {
    if (!allowed.includes(k)) warnings.push(`[id=${where}] 存在未知字段 "${k}"`)
  })
})

/**
 * 题干查重（同分类内）。
 *
 * 2026-11 背景：历次批量补题后发现有 **3 组题干一字不差的重复题**
 * （DNS 1011/1100、Git 5515/5602、ELK 6016/6112），人工翻 3000 多题看不出来。
 * 其中 1100 的解析里甚至写着「同 1011 考点」—— 显然是补题时有意重复但没登记。
 *
 * 归一化规则：去掉标点、空白、Markdown 标记后比较前 30 个字。
 * 只比**同分类内**，因为不同分类可能合法地考相似概念（如「端口」在多个分类出现）。
 */
const normQuestion = (s) =>
  String(s || '')
    .replace(/[*`]/g, '')
    .replace(/[\s，。？！、：；（）()【】《》"'"'…—\-/|]/g, '')
    .slice(0, 30)

const byCategory = new Map()
data.forEach((q) => {
  if (!q || typeof q !== 'object' || !q.question) return
  const key = `${q.category}||${normQuestion(q.question)}`
  if (!byCategory.has(key)) byCategory.set(key, [])
  byCategory.get(key).push(q.id)
})

const dupGroups = [...byCategory.entries()].filter(([, ids]) => ids.length > 1)
if (dupGroups.length) {
  dupGroups.forEach(([key, ids]) => {
    const cat = key.split('||')[0]
    errors.push(
      `✗ 分类「${cat}」存在题干重复：id ${ids.join(' / ')}（同一考点只应保留一道，或改写其中一道以增加区分度）`,
    )
  })
}

CATEGORIES.forEach((c) => {
  const count = categoryCount[c]
  if (PENDING.has(c)) {
    // 待填充分类：只要不为空就可以（分批施工中）
    if (count > 0 && count < MIN_PER_CATEGORY) {
      warnings.push(`分类「${c}」正在填充中，当前 ${count} 题（目标 ≥${MIN_PER_CATEGORY}）`)
    }
    return
  }
  if (count < MIN_PER_CATEGORY) {
    errors.push(`✗ 分类「${c}」只有 ${count} 题，低于每类下限 ${MIN_PER_CATEGORY}`)
  }
})

const choiceTotal = typeCount.single + typeCount.multiple
if (choiceTotal < MIN_CHOICE_TOTAL) {
  errors.push(`✗ 选择题只有 ${choiceTotal} 道，低于下限 ${MIN_CHOICE_TOTAL}（需覆盖单选与多选）`)
}
if (typeCount.multiple === 0) {
  errors.push('✗ 缺少多选题（type=multiple）')
}
if (typeCount.single === 0) {
  errors.push('✗ 缺少单选题（type=single）')
}

// 输出统计
console.log('题库统计：')
CATEGORIES.forEach((c) => {
  console.log(`  ${c.padEnd(12, ' ')} ${String(categoryCount[c]).padStart(3)} 题`)
})
console.log(`  ${'总计'.padEnd(12, ' ')} ${String(data.length).padStart(3)} 题`)
console.log(`  ${'简答/单选/多选'.padEnd(7, ' ')} ${typeCount.short} / ${typeCount.single} / ${typeCount.multiple}（选择题 ${choiceTotal} 道）`)

const difficultyCount = DIFFICULTIES.map(
  (d) => `  ${d}: ${data.filter((q) => q.difficulty === d).length}`
)
console.log('难度分布：\n' + difficultyCount.join('\n'))
const frequencyCount = FREQUENCIES.map(
  (f) => `  ${f}: ${data.filter((q) => q.frequency === f).length}`
)
console.log('频率分布：\n' + frequencyCount.join('\n'))

if (warnings.length) {
  console.log(`\n⚠ ${warnings.length} 条提示：`)
  warnings.forEach((w) => console.log('  ' + w))
}

if (errors.length) {
  console.error(`\n✗ 校验失败，共 ${errors.length} 处问题：`)
  errors.forEach((e) => console.error('  ' + e))
  process.exit(1)
}

console.log('\n✓ 题库校验通过')
