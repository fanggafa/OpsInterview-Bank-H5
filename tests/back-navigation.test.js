import { describe, it, expect } from 'vitest'
import { resolveBackAction } from '@/utils/backNavigation'

/**
 * 返回导航策略。
 *
 * 这些用例背后是一次真实故障（2026-12「赛博鬼打墙」）：返回用 push 时
 * 每点一次都堆历史，用 replace 时又留下副本 —— 两种都不对。
 * 正确判定依赖 `history.state.back`，所以把它做成纯函数单独测。
 */
describe('resolveBackAction', () => {
  it('来路正是返回目标时真退一步（back）', () => {
    expect(resolveBackAction('/bank', { back: '/bank' })).toEqual({ type: 'back' })
  })

  it('来路带 query 也算同一页，仍然 back', () => {
    // 题库页带筛选进详情；返回目标是 /bank?category=Linux
    expect(resolveBackAction('/bank?category=Linux', { back: '/bank' })).toEqual({ type: 'back' })
  })

  it('尾部斜杠不影响判定', () => {
    expect(resolveBackAction('/bank/', { back: '/bank' })).toEqual({ type: 'back' })
  })

  it('没有来路（直接分享 / 冷启动）时 replace 兜底', () => {
    // back() 在无历史时什么也不做，页面会卡住 —— 必须 replace
    expect(resolveBackAction('/bank', { back: null })).toEqual({ type: 'replace', to: '/bank' })
    expect(resolveBackAction('/bank', null)).toEqual({ type: 'replace', to: '/bank' })
  })

  it('来路与目标不是同一页时 replace 到目标，不 back', () => {
    // 从刷题页进详情，但页面声明回到 /bank —— back 会把用户送到刷题页
    expect(resolveBackAction('/bank', { back: '/practice' })).toEqual({
      type: 'replace',
      to: '/bank',
    })
  })

  it('没声明 backTo 时有历史就 back', () => {
    expect(resolveBackAction('', { back: '/me' })).toEqual({ type: 'back' })
  })

  it('没声明 backTo 且没历史时回首页', () => {
    expect(resolveBackAction('', { back: null })).toEqual({ type: 'replace', to: '/' })
    expect(resolveBackAction('', null)).toEqual({ type: 'replace', to: '/' })
  })
})
