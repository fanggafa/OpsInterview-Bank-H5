import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import StudyHeatmap from '@/components/StudyHeatmap.vue'

/**
 * 学习热力图。
 *
 * 组件只吃一个 `stats` 对象（日期键 → 次数），不碰 store，
 * 所以这里直接用固定日期注入。时间用 `vi.setSystemTime` 钉死，
 * 否则「今天」「当前半年」「未来格子」的断言会随真实日期漂移。
 */

const NOW = new Date('2026-12-13T12:00:00')

function daysAgo(n, from = NOW) {
  const d = new Date(from)
  d.setDate(d.getDate() - n)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function mountHeatmap(stats) {
  return mount(StudyHeatmap, { props: { stats } })
}

/** 网格里的格子（排除图例中的 5 个） */
function gridCells(wrapper) {
  return wrapper.findAll('.heatmap__cell').filter((c) => !c.element.closest('.heatmap__legend'))
}

describe('StudyHeatmap · 半年切换', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('12 月属于下半年，默认显示下半年', () => {
    const wrapper = mountHeatmap({})
    const on = wrapper.find('.heatmap__switch-btn--on')
    expect(on.text()).toBe('下半年')
  })

  it('有上半年 / 下半年两个按钮', () => {
    const wrapper = mountHeatmap({})
    const btns = wrapper.findAll('.heatmap__switch-btn')
    expect(btns).toHaveLength(2)
    expect(btns[0].text()).toBe('上半年')
    expect(btns[1].text()).toBe('下半年')
  })

  it('点「上半年」只显示 1–6 月，点「下半年」只显示 7–12 月', async () => {
    const wrapper = mountHeatmap({})
    const monthTexts = () => wrapper.findAll('.heatmap__month').map((n) => n.text())

    expect(monthTexts()).toEqual(['7月', '8月', '9月', '10月', '11月', '12月'])

    await wrapper.findAll('.heatmap__switch-btn')[0].trigger('click')
    expect(monthTexts()).toEqual(['1月', '2月', '3月', '4月', '5月', '6月'])

    await wrapper.findAll('.heatmap__switch-btn')[1].trigger('click')
    expect(monthTexts()).toEqual(['7月', '8月', '9月', '10月', '11月', '12月'])
  })

  it('半年视图约 26–27 列', () => {
    const wrapper = mountHeatmap({})
    const cells = gridCells(wrapper)
    // 26 或 27 列 × 7 天
    expect([26 * 7, 27 * 7]).toContain(cells.length)
  })

  it('当天在上半年时默认显示上半年', () => {
    vi.setSystemTime(new Date('2026-03-05T12:00:00'))
    const wrapper = mountHeatmap({})
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('上半年')
  })

  /**
   * 统计行是**全年**合计，切上下半年不动它。
   *
   * 这个用例原先叫「统计只算当前半年内的数据」，断言切到上半年后
   * 「10」变成「99」—— 它把 bug 当成规格锁住了。实际表现是：
   * 左侧胶囊写着「2026 年」，右侧却只算一半，切一下就跳数。
   * 用户原话：「这个不应该是全计吗」。
   *
   * 现在的口径：胶囊标哪一年，统计行就是那一年的全年合计。
   * 半年维度的量交给网格本身表达。
   */
  it('统计是全年合计，切换上下半年不改变数字', async () => {
    const wrapper = mountHeatmap({
      [daysAgo(1)]: 10, // 12 月，下半年
      '2026-03-10': 99, // 上半年
      '2025-12-20': 50, // 去年，不属于 2026
    })

    // 下半年：全年 = 10 + 99 = 109
    expect(wrapper.find('.heatmap__num').text()).toBe('109')

    await wrapper.findAll('.heatmap__switch-btn')[0].trigger('click')
    // 切到上半年，数字仍然是全年 109，不能变成只剩上半年的 99
    expect(wrapper.find('.heatmap__num').text()).toBe('109')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('上半年')
  })

  it('切到上半年时，上半年的数已包含在全年里（不会比它小）', async () => {
    const wrapper = mountHeatmap({
      [daysAgo(1)]: 10,
      '2026-03-10': 99,
      '2026-04-01': 1,
    })
    const nums = () => wrapper.findAll('.heatmap__num').map((n) => Number(n.text()))
    const [totalAll, daysAll] = nums()
    expect(totalAll).toBe(110)
    expect(daysAll).toBe(3)

    await wrapper.findAll('.heatmap__switch-btn')[0].trigger('click')
    const [totalAfter, daysAfter] = nums()
    expect(totalAfter).toBe(totalAll)
    expect(daysAfter).toBe(daysAll)
  })

  it('统计行标明口径：当年是「今年」，往年是「全年」', async () => {
    // 当年也有练习 → 默认落在当年，口径才是「今年」
    // （2027-01 起默认落点是「最近一次练习那年」，不再是写死的今年）
    const wrapper = mountHeatmap({ '2026-12-01': 3, '2025-06-01': 3 })
    // 当年只过到今天，「全年」不成立
    expect(wrapper.find('.heatmap__stats-scope').text()).toBe('今年')

    // 翻到去年：365 天都在了，才是真正的「全年」
    await wrapper.findAll('.heatmap__year-btn')[0].trigger('click')
    expect(wrapper.find('.heatmap__stats-scope').text()).toBe('全年')
  })

  /**
   * 胶囊只写年份，半年由右侧按钮高亮表达。
   *
   * 早先是「2026 年下半年」，和按钮上的「下半年」重复了一遍。
   */
  it('年份胶囊只写年份，半年靠按钮高亮表达', async () => {
    const wrapper = mountHeatmap({})
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')

    // 切换后胶囊不变，变的是按钮高亮
    await wrapper.findAll('.heatmap__switch-btn')[0].trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('上半年')
  })
})

describe('StudyHeatmap · 配色与标记', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  /**
   * 六档阈值：0 / 1–25 / 26–50 / 51–75 / 76–100 / 101+。
   *
   * 每档都测**边界上下**，否则差一（把 26 归到 lv1）这种错测不出来。
   */
  it.each([
    [1, 1],
    [25, 1],
    [26, 2],
    [50, 2],
    [51, 3],
    [75, 3],
    [76, 4],
    [100, 4],
    [101, 5],
    [500, 5],
  ])('%i 次落在 lv%i', (count, lv) => {
    const wrapper = mountHeatmap({ [daysAgo(1)]: count })
    const target = gridCells(wrapper).find((c) => c.attributes('title')?.includes(daysAgo(1)))
    expect(target.classes().join(' ')).toContain(`--lv${lv}`)
  })

  it('图例有 0–5 共六个格子', () => {
    const wrapper = mountHeatmap({})
    const legend = wrapper.find('.heatmap__legend')
    expect(legend.findAll('i')).toHaveLength(6)
  })

  it('没有数据的格子是 lv0', () => {
    const wrapper = mountHeatmap({})
    const nonEmpty = gridCells(wrapper).filter((c) => {
      const cls = c.classes().join(' ')
      return !cls.includes('lv0') && !cls.includes('future') && !cls.includes('stub')
    })
    expect(nonEmpty).toHaveLength(0)
  })

  it('今天那格有 today 标记和次数提示', () => {
    const wrapper = mountHeatmap({ [daysAgo(0)]: 5 })
    const today = wrapper.findAll('.heatmap__cell--today')
    expect(today).toHaveLength(1)
    expect(today[0].attributes('title')).toContain('2026-12-13')
    expect(today[0].attributes('title')).toContain('5')
  })

  it('未来日期标 future 且不带 title', () => {
    const wrapper = mountHeatmap({})
    const future = wrapper.findAll('.heatmap__cell--future')
    // 今天 12/13，但下半年画到 12/31 —— 12/14–12/31 共 18 格属于「未来」
    expect(future).toHaveLength(18)

    // 换到年中：周五往后本周还有周六、周日
    vi.setSystemTime(new Date('2026-08-14T12:00:00')) // 周五
    const w2 = mountHeatmap({})
    expect(w2.findAll('.heatmap__cell--future').length).toBe(
      // 8/15 起的每个未来日，直到 12/31
      Math.round((new Date('2026-12-31') - new Date('2026-08-15')) / (24 * 60 * 60 * 1000)) + 1
    )
  })

  it('去除半年前后占位的格子（stub）不显示颜色', () => {
    const wrapper = mountHeatmap({})
    const stubs = wrapper.findAll('.heatmap__cell--stub')
    // 2026 下半年 = 6/29(一) – 1/3(日)，前后各有几天不属于 7–12 月
    expect(stubs.length).toBeGreaterThan(0)
    stubs.forEach((s) => {
      expect(s.classes().join(' ')).toContain('heatmap__cell--lv0')
    })
  })

  it('左侧七行星期标签全标（一 → 日）', () => {
    const wrapper = mountHeatmap({})
    const labels = wrapper.findAll('.heatmap__weekday').map((n) => n.text())
    expect(labels).toEqual(['一', '二', '三', '四', '五', '六', '日'])
  })

  /**
   * 月份 / 星期标签的字号回归。
   *
   * 半年视图一屏只有 6 个月标签，字号小到 9px 时几乎读不出来，
   * 用户反馈过两次「字太小」。这里直接读源码锁住下限 ——
   * jsdom 不解析 scoped style，getComputedStyle 拿到的是 NaN。
   *
   * ## 2026-12：星期列单独降到 11px，下限跟着拆开
   *
   * 两条断言本是同一个 12px 下限，但两者约束的来源不同：
   * 月份标签横跨在上方、是「内容」，掉到 11px 会把「12月」糊掉；
   * 星期列挤在左侧 16px 一列里、只是「刻度」，12px 时「一」的墨迹几乎
   * 顶满列宽、和旁边格子抢注意力。用户明确要求星期列小 1px，
   * 所以把星期列的下限单独放到 11px —— 仍是「能读出来」的尺寸，
   * 不是把下限整体放宽（那样月份标签退回 9px 也不会红）。
   */
  it('月份标签不小于 12px，星期标签不小于 11px', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/components/StudyHeatmap.vue', 'utf8')
    const size = (sel) => {
      const m = src.match(new RegExp(`\\${sel}\\s*\\{[^}]*?font-size:\\s*([\\d.]+)px`))
      return m ? parseFloat(m[1]) : NaN
    }
    expect(size('.heatmap__month')).toBeGreaterThanOrEqual(12)
    expect(size('.heatmap__weekday')).toBeGreaterThanOrEqual(11)
    // 星期列仍须小于月份标签：它只是刻度，不该和内容同权重
    expect(size('.heatmap__weekday')).toBeLessThan(size('.heatmap__month'))
  })

  it('count 不是数字时按 0 处理，不显示 NaN', () => {
    const wrapper = mountHeatmap({ [daysAgo(1)]: null })
    expect(wrapper.find('.heatmap__stats').text()).not.toContain('NaN')
  })
})

describe('StudyHeatmap · 年份切换', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW) // 2026-12-13
  })
  afterEach(() => vi.useRealTimers())

  it('默认落在最近有练习的那一年；可以往前翻', async () => {
    // ⚠️ 2027-01 起默认值不再是「写死的今年」—— 见「跨年」那组，
    // 跨年当天写死今年会落进一个空半年，整张图全灰。
    const wrapper = mountHeatmap({ '2026-12-01': 2, '2025-06-01': 3 })
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')

    await wrapper.findAll('.heatmap__year-btn')[0].trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2025 年')
  })

  it('不能翻到明年（没有数据）', () => {
    const wrapper = mountHeatmap({})
    const next = wrapper.findAll('.heatmap__year-btn')[1]
    expect(next.attributes('disabled')).toBeDefined()
  })

  /**
   * 可回溯范围由**数据**决定，不再钉死「去年」。
   *
   * 日计数改成永久保留后，用户有几年的历史就该翻得到几年 ——
   * 否则数据在 localStorage 里、界面上却够不着。
   */
  it('最早翻到有数据的那一年', async () => {
    const wrapper = mountHeatmap({
      '2026-12-01': 1,
      '2025-06-01': 3,
      '2023-06-01': 5,
    })
    const prev = () => wrapper.findAll('.heatmap__year-btn')[0]

    // 2026 → 2025 → 2024 →（此处无数据）→ 仍可继续往下到 2023
    await prev().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2025 年')
    await prev().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2024 年')
    await prev().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2023 年')

    // 2023 已是最早一年，再往前禁用
    expect(prev().attributes('disabled')).toBeDefined()
  })

  it('一份数据都没有时不给翻（避免翻出一片空白）', () => {
    const wrapper = mountHeatmap({})
    expect(wrapper.findAll('.heatmap__year-btn')[0].attributes('disabled')).toBeDefined()
  })

  /**
   * 翻到早年之后数据被清空，`year` 必须跟着下限回到今年。
   *
   * 不收敛的话栅格会画出整年空白，而左右箭头**同时禁用** ——
   * 人卡在那一年，怎么点都不动。这条锁住那个死锁。
   */
  it('下限回升后，停着的年份被拉回合法区间', async () => {
    const wrapper = mountHeatmap({ '2026-12-01': 1, '2023-06-01': 5 })
    const prev = () => wrapper.findAll('.heatmap__year-btn')[0]

    // 2026 → 2025 → 2024 → 2023
    for (let i = 0; i < 3; i += 1) await prev().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2023 年')

    // 数据被清空：下限回到今年
    await wrapper.setProps({ stats: {} })
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
  })

  it('翻到去年后统计只算去年的数', async () => {
    const wrapper = mountHeatmap({
      '2026-12-13': 10, // 今年
      '2025-12-13': 7, // 去年同一天
    })
    expect(wrapper.find('.heatmap__stats').text()).toContain('10')

    await wrapper.findAll('.heatmap__year-btn')[0].trigger('click')
    expect(wrapper.find('.heatmap__stats').text()).toContain('7')
  })

  it('翻年后再切半年，年份保持不变', async () => {
    const wrapper = mountHeatmap({ '2026-12-01': 1, '2025-06-01': 3 })
    await wrapper.findAll('.heatmap__year-btn')[0].trigger('click')
    await wrapper.findAll('.heatmap__switch-btn')[0].trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2025 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('上半年')
  })
})

/**
 * 跨年：默认落点必须跟着**数据**走，不能跟着「今天」走。
 *
 * ## 这个 bug 的实际形状（2027-01-01 用户手机上报）
 *
 * 统计行明明写着「全年 练习 72 题 · 坚持 6 天」，网格却一格不亮 ——
 * 看起来像「更新之后颜色都丢了」。实际一条数据没少：
 *
 * - 原写法默认落在「today 那年 + today 那个半年」→ 2027 上半年，
 *   而这半年刚开始，必然全空；
 * - 用户手动点「‹」退到 2026，`shiftYear` 只改年份、不动 `half`，
 *   还停在 1–6 月，而记录全在 7–12 月 → 依然全空。
 *
 * 修法：默认与翻年都跳到「那一年最近出现练习的那半年」。
 */
describe('StudyHeatmap · 跨年（2027-01 修复）', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T10:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  /** 2026-11 / 2026-12 的真实记录，2027 一条没有 */
  const CROSS_YEAR = {
    '2026-03-10': 3,
    '2026-11-15': 4,
    '2026-12-20': 2,
  }

  it('默认落在最后一次练习那半年，而不是空的新年', () => {
    const wrapper = mountHeatmap(CROSS_YEAR)
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('下半年')
  })

  it('默认视图里能看到已练习的格子（不再整屏全灰）', () => {
    const wrapper = mountHeatmap(CROSS_YEAR)
    const colored = gridCells(wrapper).filter((c) => {
      const cls = c.classes().join(' ')
      return !cls.includes('lv0') && !cls.includes('future') && !cls.includes('stub')
    })
    expect(colored.length).toBeGreaterThanOrEqual(2)
  })

  /**
   * 「›」不能再把人带进空年份。
   *
   * 上限从 `today.getFullYear()` 收敛到「有数据的最晚年」之后，
   * 停在 2026 时「›」必须是禁用的 —— 否则点一下就是整屏全灰的 2027。
   */
  it('停在最后有数据的那一年时，「›」禁用（不翻进空年份）', () => {
    const wrapper = mountHeatmap(CROSS_YEAR)
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.findAll('.heatmap__year-btn')[1].attributes('disabled')).toBeDefined()
  })

  it('翻年时半年跟着那一年自己的数据走', async () => {
    // 2025 只有上半年数据，2026 只有下半年数据
    const wrapper = mountHeatmap({
      '2025-06-01': 3,
      '2026-11-15': 4,
      '2026-12-20': 2,
    })
    const prev = () => wrapper.findAll('.heatmap__year-btn')[0]
    const next = () => wrapper.findAll('.heatmap__year-btn')[1]

    // 默认落在 2026 下半年
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('下半年')

    // 退到 2025：半年要跟着跳回上半年，否则还是停在空的 7–12 月
    await prev().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2025 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('上半年')

    // 再回到 2026：半年跟着跳回下半年
    await next().trigger('click')
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('下半年')
  })

  it('数据晚到（异步回填）时自动跟到有练习的那半年', async () => {
    // 挂载时 stats 还是空的 → 落到「今年 + 当前半年」
    const wrapper = mountHeatmap({})
    expect(wrapper.find('.heatmap__scope').text()).toBe('2027 年')

    // 回填到达
    await wrapper.setProps({ stats: CROSS_YEAR })
    expect(wrapper.find('.heatmap__scope').text()).toBe('2026 年')
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('下半年')
  })

  it('用户手动切过半年后，数据晚到不再抢走他的位置', async () => {
    const wrapper = mountHeatmap({})
    // 用户先手动点「下半年」
    await wrapper.findAll('.heatmap__switch-btn')[1].trigger('click')
    // 随后回填到达：年份可以跟，但不该把用户选的半年改回去
    await wrapper.setProps({ stats: { '2026-11-15': 4 } })
    expect(wrapper.find('.heatmap__switch-btn--on').text()).toBe('下半年')
  })

  it('一份数据都没有时仍落在今年，两个箭头都禁用', () => {
    const wrapper = mountHeatmap({})
    expect(wrapper.find('.heatmap__scope').text()).toBe('2027 年')
    expect(wrapper.findAll('.heatmap__year-btn')[0].attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('.heatmap__year-btn')[1].attributes('disabled')).toBeDefined()
  })
})

describe('StudyHeatmap · 边界', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('1 月时看下半年提示「这一半年还没到」', async () => {
    vi.setSystemTime(new Date('2026-01-15T12:00:00'))
    const wrapper = mountHeatmap({})
    // 1 月默认上半年，此时下半年全部未到
    await wrapper.findAll('.heatmap__switch-btn')[1].trigger('click')
    expect(wrapper.find('.heatmap__hint').text()).toBe('这一半年还没到')
  })

  it('没有数据时全年都是 0 次 / 0 天，不报错', () => {
    vi.setSystemTime(NOW)
    const wrapper = mountHeatmap({})
    const scope = wrapper.find('.heatmap__scope').text()
    const stats = wrapper.find('.heatmap__stats').text()
    expect(scope).toContain('2026')
    expect(stats).toContain('0')
    expect(stats).not.toContain('NaN')
  })
})
