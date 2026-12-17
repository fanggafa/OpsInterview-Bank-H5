import { describe, it, expect } from 'vitest'
import { pickPrewarmTargets } from '@/utils/prewarm'

/**
 * 预热窗口的选片逻辑 —— **直接测生产代码**，不是复刻副本。
 *
 * ## 为什么这条测试必须有
 *
 * 随机模式下前 30 题横跨 18 个分类（实测），而旧实现只预热**一道**，
 * 等于几乎什么都没做。用户连滑三题就要串行等三次 44 KB 下载
 * （线上实测单次 700–900 ms），这就是「加载有点慢」的来源。
 *
 * 断言的核心：窗口内不同分类要被挑出来、重复分类去重、
 * 已有答案的题不占名额、缺分类的脏数据不中断遍历。
 */

const q = (id, category, extra = {}) => ({ id, category, ...extra })

describe('预热窗口：随机模式下提前铺路', () => {
  it('窗口内每个不同分类都被选中（去重）', () => {
    const queue = [
      q(1, 'Python'),
      q(2, 'MySQL'),
      q(3, 'Kubernetes'),
      q(4, 'MySQL'), // 重复
      q(5, 'Redis'),
    ]
    expect(pickPrewarmTargets(queue, 0, 'Python')).toEqual(['MySQL', 'Kubernetes', 'Redis'])
  })

  it('跳过已经有选项的题 —— 它们不用再下载', () => {
    const queue = [
      q(1, 'Python'),
      q(2, 'MySQL', { options: [{ key: 'A', text: 'a' }] }),
      q(3, 'Redis'),
    ]
    expect(pickPrewarmTargets(queue, 0, 'Python'), 'MySQL 已有选项，不该占名额').toEqual([
      'Redis',
    ])
  })

  it('已有 answer 但无 options 的题也跳过（简答题已补过）', () => {
    const queue = [q(1, 'Python'), q(2, 'MySQL', { answer: 'x' }), q(3, 'Redis')]
    expect(pickPrewarmTargets(queue, 0, 'Python')).toEqual(['Redis'])
  })

  it('跳过缺分类的脏数据行，不因此中断', () => {
    const queue = [q(1, 'Python'), q(2, ''), q(3, 'Redis')]
    expect(pickPrewarmTargets(queue, 0, 'Python')).toEqual(['Redis'])
  })

  it('窗口上限是 8：更远的题不预热（避免一次拉太多）', () => {
    const queue = [q(0, '当前')]
    for (let i = 1; i <= 20; i += 1) queue.push(q(i, `cat-${i}`))

    const got = pickPrewarmTargets(queue, 0, '当前', 8)
    expect(got.length, '最多 8 个').toBe(8)
    expect(got, '从前 8 题里取').toEqual([
      'cat-1',
      'cat-2',
      'cat-3',
      'cat-4',
      'cat-5',
      'cat-6',
      'cat-7',
      'cat-8',
    ])
    expect(got, '更远的 cat-9 不该进窗口').not.toContain('cat-9')
  })

  it('当前分类不重复预热（它已经被 hydrateCategory 拉过了）', () => {
    const queue = [q(1, 'MySQL'), q(2, 'MySQL'), q(3, 'Redis')]
    expect(pickPrewarmTargets(queue, 0, 'MySQL')).toEqual(['Redis'])
  })

  it('从中途 cursor 起算，只看后面的题', () => {
    const queue = [q(0, 'A'), q(1, 'B'), q(2, 'C'), q(3, 'D')]
    expect(pickPrewarmTargets(queue, 1, 'B')).toEqual(['C', 'D'])
  })

  it('队列末尾没有更多题时返回空，不报错', () => {
    expect(pickPrewarmTargets([q(1, 'X')], 0, 'X')).toEqual([])
    expect(pickPrewarmTargets([], 0, 'X')).toEqual([])
    expect(pickPrewarmTargets(null, 0, 'X')).toEqual([])
    expect(pickPrewarmTargets([q(1, 'X')], -1, 'X')).toEqual([])
  })

  it('currentCat 为空时也照常工作（不把空串塞进 seen）', () => {
    const queue = [q(1, 'A'), q(2, 'B')]
    expect(pickPrewarmTargets(queue, 0, '')).toEqual(['B'])
  })

  /**
   * 量化改动带来的差别。
   */
  it('随机队列前 8 题跨 5 个新分类时，旧实现只 1 个、新实现全拿到', () => {
    const queue = [
      q(1, 'A'),
      q(2, 'B'),
      q(3, 'C'),
      q(4, 'D'),
      q(5, 'E'),
      q(6, 'F'),
      q(7, 'A'),
      q(8, 'B'),
    ]
    const oldBehavior = queue[1].category ? [queue[1].category] : []
    const newBehavior = pickPrewarmTargets(queue, 0, 'A', 8)

    expect(oldBehavior, '旧实现只预热下一题').toEqual(['B'])
    expect(newBehavior, '新实现覆盖窗口内不同分类（A 是当前分类，B 重复）').toEqual([
      'B',
      'C',
      'D',
      'E',
      'F',
    ])
    expect(newBehavior.length).toBeGreaterThan(oldBehavior.length)
  })
})
