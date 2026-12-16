import { describe, expect, it } from 'vitest'
import {
  formatPercent,
  formatPercentPrecise,
  isToday,
  matchKeyword,
  ratio,
  ratioPrecise,
  relativeTime,
  shuffle,
  splitKeywords,
  startOfToday,
  toDateKey,
  truncate,
} from '@/utils/format'

describe('truncate', () => {
  it('短文本原样返回', () => {
    expect(truncate('abc', 50)).toBe('abc')
  })

  it('超长截断并加省略号', () => {
    const text = 'a'.repeat(60)
    const out = truncate(text, 50)
    expect(out).toHaveLength(51)
    expect(out.endsWith('…')).toBe(true)
  })

  it('按码点截断，不切坏 emoji', () => {
    const out = truncate('😀😀😀', 2)
    expect(out).toBe('😀😀…')
  })

  it('空值返回空串', () => {
    expect(truncate('')).toBe('')
    expect(truncate(null)).toBe('')
  })

  it('恰好等于上限时不加省略号', () => {
    expect(truncate('a'.repeat(50), 50)).toBe('a'.repeat(50))
  })
})

describe('formatPercent / ratio', () => {
  it('null 与非法值显示 —', () => {
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent(undefined)).toBe('—')
    expect(formatPercent(NaN)).toBe('—')
    expect(formatPercent('abc')).toBe('—')
  })

  it('保留整数并带百分号', () => {
    expect(formatPercent(66.6)).toBe('67%')
    expect(formatPercent(0)).toBe('0%')
    expect(formatPercent(100)).toBe('100%')
  })

  it('ratio 分母为 0 返回 null', () => {
    expect(ratio(3, 0)).toBeNull()
    expect(ratio(0, 0)).toBeNull()
  })

  it('ratio 正常四舍五入', () => {
    expect(ratio(1, 3)).toBe(33)
    expect(ratio(2, 3)).toBe(67)
    expect(ratio(0, 5)).toBe(0)
  })
})

describe('ratioPrecise / formatPercentPrecise（小比例覆盖率）', () => {
  /**
   * 简答掌握率的分母是全库 1096 道题，掌握 3 道是 0.27%。
   *
   * 用 `ratio` + `formatPercent` 这条链路会先在 `ratio` 里取整成 `0`，
   * 最终显示「0%」—— 用户会读成「一道都没掌握」。所以覆盖率走这条精确链路。
   */
  it('ratioPrecise 不取整', () => {
    expect(ratioPrecise(3, 1096)).toBeCloseTo(0.2737, 3)
    expect(ratioPrecise(1096, 1096)).toBe(100)
    expect(ratioPrecise(0, 1096)).toBe(0)
  })

  it('ratioPrecise 分母为 0 返回 null', () => {
    expect(ratioPrecise(1, 0)).toBeNull()
    expect(ratioPrecise(0, 0)).toBeNull()
  })

  it('小于 1% 保留两位小数，避免 0.27% 被读成 0%', () => {
    expect(formatPercentPrecise(0.2737)).toBe('0.27%')
    // 掌握 1 道 / 1096 道 = 0.091%，两位小数给到 0.09%
    expect(formatPercentPrecise(1 / 1096 * 100)).toBe('0.09%')
  })

  it('1% ~ 10% 保留一位小数', () => {
    expect(formatPercentPrecise(3.2)).toBe('3.2%')
    expect(formatPercentPrecise(9.94)).toBe('9.9%')
  })

  it('大于等于 10% 保留整数（精度没有意义）', () => {
    expect(formatPercentPrecise(33.333)).toBe('33%')
    expect(formatPercentPrecise(100)).toBe('100%')
  })

  it('极小但非零的比例也显示成数字，不用「<0.1%」那种报错感写法', () => {
    // 掌握 1 道 / 3692 道 = 0.027%
    expect(formatPercentPrecise(1 / 3692 * 100)).toBe('0.03%')
    expect(formatPercentPrecise(0.004)).toBe('0%')
  })

  it('真正的 0（一道都没掌握）仍显示 0%', () => {
    expect(formatPercentPrecise(0)).toBe('0%')
  })

  it('null 与非法值显示 —', () => {
    expect(formatPercentPrecise(null)).toBe('—')
    expect(formatPercentPrecise(undefined)).toBe('—')
    expect(formatPercentPrecise(NaN)).toBe('—')
  })
})

describe('startOfToday / isToday', () => {
  it('startOfToday 是当天 0 点', () => {
    const now = new Date(2026, 9, 26, 15, 30, 0).getTime()
    const start = new Date(startOfToday(now))
    expect(start.getHours()).toBe(0)
    expect(start.getMinutes()).toBe(0)
    expect(start.getSeconds()).toBe(0)
  })

  it('今天之内为 true，昨天为 false', () => {
    const now = new Date(2026, 9, 26, 15, 30, 0).getTime()
    const todayEarly = new Date(2026, 9, 26, 0, 0, 1).getTime()
    const yesterday = new Date(2026, 9, 25, 23, 59, 59).getTime()
    expect(isToday(todayEarly, now)).toBe(true)
    expect(isToday(yesterday, now)).toBe(false)
  })

  it('空值返回 false', () => {
    expect(isToday(0)).toBe(false)
    expect(isToday(null)).toBe(false)
  })
})

describe('toDateKey', () => {
  it('输出 YYYY-MM-DD，月日补零', () => {
    expect(toDateKey(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05')
    expect(toDateKey(new Date(2026, 11, 13, 12).getTime())).toBe('2026-12-13')
  })

  /**
   * 必须走**本地时区**。用 `toISOString()` 会切到 UTC，
   * 东八区凌晨 0–8 点刷的题会被算到前一天，热力图整列错位。
   */
  it('用本地时区而不是 UTC（凌晨也不例外）', () => {
    // 本地 2026-12-13 01:00，在 UTC+8 下 UTC 时间还是 12-12 17:00
    const localEarlyMorning = new Date(2026, 11, 13, 1, 0, 0).getTime()
    expect(toDateKey(localEarlyMorning)).toBe('2026-12-13')
  })

  it('不传参数时用当前时间', () => {
    expect(toDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('relativeTime', () => {
  const now = new Date(2026, 9, 26, 12, 0, 0).getTime()

  it('一分钟内为刚刚', () => {
    expect(relativeTime(now - 30 * 1000, now)).toBe('刚刚')
  })

  it('分钟/小时/天', () => {
    expect(relativeTime(now - 5 * 60 * 1000, now)).toBe('5 分钟前')
    expect(relativeTime(now - 3 * 3600 * 1000, now)).toBe('3 小时前')
    expect(relativeTime(now - 2 * 24 * 3600 * 1000, now)).toBe('2 天前')
  })

  it('超过 7 天显示日期', () => {
    const ts = new Date(2026, 8, 1, 10, 0, 0).getTime()
    expect(relativeTime(ts, now)).toBe('9月1日')
  })

  it('空值返回空串', () => {
    expect(relativeTime(0, now)).toBe('')
  })
})

describe('shuffle', () => {
  it('不修改原数组', () => {
    const src = [1, 2, 3, 4]
    shuffle(src)
    expect(src).toEqual([1, 2, 3, 4])
  })

  it('元素集合不变', () => {
    const src = [1, 2, 3, 4, 5]
    expect(shuffle(src).sort()).toEqual([1, 2, 3, 4, 5])
  })
})

describe('matchKeyword', () => {
  const q = {
    question: '简述 TCP 三次握手',
    answer: 'SYN 与 ACK 的交互过程',
    tags: ['网络', '握手'],
  }

  it('空关键词匹配全部', () => {
    expect(matchKeyword(q, '')).toBe(true)
    expect(matchKeyword(q, '   ')).toBe(true)
  })

  it('命中题干/答案/标签，忽略大小写', () => {
    expect(matchKeyword(q, 'tcp')).toBe(true)
    expect(matchKeyword(q, 'syn')).toBe(true)
    expect(matchKeyword(q, '网络')).toBe(true)
  })

  it('未命中返回 false', () => {
    expect(matchKeyword(q, 'redis')).toBe(false)
  })
})

describe('matchKeyword · 多词 AND', () => {
  const q = {
    question: 'Kubernetes 的 Service 有哪几种类型',
    answer: 'ClusterIP / NodePort / LoadBalancer / ExternalName',
    tags: ['Kubernetes', '网络'],
  }

  it('空格分段，每段都要命中', () => {
    expect(matchKeyword(q, 'kubernetes nodeport')).toBe(true)
  })

  it('任一段未命中就返回 false', () => {
    // redis 不在本题里 → 整条不匹配，哪怕前半段命中
    expect(matchKeyword(q, 'kubernetes redis')).toBe(false)
  })

  it('顺序无关：正着反着都能搜到', () => {
    expect(matchKeyword(q, 'kubernetes service')).toBe(true)
    expect(matchKeyword(q, 'service kubernetes')).toBe(true)
  })

  it('全角空格也能分段（中文输入法默认打的）', () => {
    // U+3000，不是普通空格
    expect(matchKeyword(q, 'kubernetes\u3000service')).toBe(true)
  })

  it('多个空白只当一次分隔，不产生空片段', () => {
    expect(matchKeyword(q, '  kubernetes    service  ')).toBe(true)
    // 空片段若被当成「必须命中空串」会恒真；若被当成关键词会是空串恒真，
    // 两种都退化成 bug —— 这里确保结果与单词时一致
    expect(matchKeyword(q, '   ')).toBe(true)
    expect(matchKeyword(q, '\u3000\u3000')).toBe(true)
  })

  it('多打一个词只会收窄结果，不会变多', () => {
    // 单词命中
    expect(matchKeyword(q, 'nodeport')).toBe(true)
    // 加一个本题没有的词 → 不命中
    expect(matchKeyword(q, 'nodeport 不存在的词')).toBe(false)
  })
})

describe('splitKeywords', () => {
  it('按空白拆分并转小写', () => {
    expect(splitKeywords('  Nginx   负载 ')).toEqual(['nginx', '负载'])
  })

  it('全角空格与 Tab 都能拆', () => {
    expect(splitKeywords('a\u3000b\tc')).toEqual(['a', 'b', 'c'])
  })

  it('空输入返回空数组', () => {
    expect(splitKeywords('')).toEqual([])
    expect(splitKeywords('   ')).toEqual([])
    expect(splitKeywords(null)).toEqual([])
    expect(splitKeywords(undefined)).toEqual([])
  })
})
