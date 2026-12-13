import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 历史栈语义的**源码守卫**。
 *
 * 2026-12 用户反馈「赛博鬼打墙」：一直能回退到很久以前进过的页面，
 * 而且会在几个页面之间反复弹。根因是**同级切换用了 push** ——
 * 每点一次 Tab、每翻一页、每次进分类明细，都往历史里压一层。
 *
 * 这些行为在 jsdom 里测不出来（`history.length` 在 jsdom 中不可靠，
 * 而且需要真实路由跳转），所以这里对源码做断言：
 * 这些位置**必须是 replace**，不能回退成 push。
 *
 * 别把这类断言当成形式主义：它锁的是「一个已经害用户踩过坑的决定」，
 * 有人改回 push 时会立刻红。
 */
describe('导航历史不被污染', () => {
  const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

  it('TabBar 切 Tab 用 replace，不压历史', () => {
    const src = read('src/components/TabBar.vue')
    // router-link 上必须出现 replace
    expect(src).toMatch(/<router-link[\s\S]{0,300}?\breplace\b/)
  })

  it('收藏页进入分类明细用 replace', () => {
    const src = read('src/views/FavoritesView.vue')
    expect(src).toMatch(/router\.replace\(\{\s*path:\s*'\/favorites'/)
    expect(src).not.toMatch(/router\.push\(\{\s*path:\s*'\/favorites'/)
  })

  it('错题本进入分类明细用 replace', () => {
    const src = read('src/views/WrongView.vue')
    expect(src).toMatch(/router\.replace\(\{\s*path:\s*'\/wrong'/)
    expect(src).not.toMatch(/router\.push\(\{\s*path:\s*'\/wrong'/)
  })

  it('错题本翻页用 replace', () => {
    const src = read('src/views/WrongView.vue')
    // page 的 setter 里必须是 replace
    expect(src).toMatch(/set:\s*\(v\)\s*=>\s*router\.replace\(\{\s*path:\s*'\/wrong'/)
  })

  it('页头返回不再用 push（push 会让后退退不干净）', () => {
    const src = read('src/components/AppHeader.vue')
    expect(src).not.toMatch(/router\.push\(props\.backTo\)/)
    expect(src).toMatch(/resolveBackAction/)
  })
})
