import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 返回手势拦截守卫（2026-12 补）。
 *
 * ## 背景：用户报的真实 bug
 *
 * 「每日一刷进入后，移动端（手机平板）侧面返回都不会触发退出提醒，
 * 其他页面似乎有一样的问题」。
 *
 * 实测复现（Playwright `page.goBack()`，等价于手机侧滑返回）：
 *
 * | 操作 | 结果 |
 * | --- | --- |
 * | 点页内返回按钮 | 弹出「退出本轮自测？」✓ |
 * | 手势返回（浏览器后退） | 直接回到 `/`，完全不弹 ✗ |
 *
 * ## 根因
 *
 * 退出确认只写在 `backToPicker()` 里，而它只绑在页内那个返回按钮上。
 * 手势返回走的是**浏览器历史栈**，命中 `popstate` 后页面直接被切走 ——
 * 压根不经过组件里的任何函数。全仓当时**没有任何路由守卫**
 * （`beforeRouteLeave` / `router.beforeEach` / `popstate` 监听全为零）。
 *
 * ## 修法
 *
 * 用 `onBeforeRouteLeave` 把「离开这一页」收拢到**一个拦截点**：
 * 它同时覆盖编程式导航、浏览器后退和手势返回。
 *
 * 这些断言守的就是「拦截点存在且条件正确」—— 布局/行为类的断言
 * 保持纯源码检查（不起浏览器），与 `layoutRegression.test.js` 的惯例一致。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

describe('手势返回拦截', () => {
  it('刷题页注册了路由离开守卫', () => {
    const src = read('src/views/PracticeView.vue')
    expect(src, '必须用 onBeforeRouteLeave 拦截手势返回').toMatch(/onBeforeRouteLeave\s*\(/)
    expect(src, '要 import 进来才能用').toMatch(
      /import\s*\{[^}]*onBeforeRouteLeave[^}]*\}\s*from\s*['"]vue-router['"]/,
    )
  })

  it('守卫与页内返回按钮用同一个拦截条件', () => {
    /**
     * 页内按钮和手势返回是同一个语义。两者的条件必须一致，
     * 否则会出现「点按钮会问、侧滑不问」这种看人下菜碟的行为。
     */
    const src = read('src/views/PracticeView.vue')
    const cond = 'isDrill.value && started.value && !finished.value'
    const hits = src.split(cond).length - 1
    expect(hits, `拦截条件应同时出现在 backToPicker 与守卫里（实际 ${hits} 处）`).toBeGreaterThanOrEqual(2)
  })

  it('确认退出后要放行 —— 否则 doExit 发起的导航又被自己拦回去', () => {
    /**
     * 实测踩过的死循环：点「确定退出」→ doExit() 发起导航 →
     * 守卫又看到「限时自测进行中」把它拦下 → 弹框重现，永远退不出去。
     * 所以必须有一个显式的放行标记，并在守卫最前面消化掉。
     */
    const src = read('src/views/PracticeView.vue')
    expect(src, '需要有放行标记').toMatch(/allowLeave/)
    expect(src, '点「确定退出」时要置位').toMatch(
      /function confirmExitYes\(\)\s*\{[\s\S]{0,200}?allowLeave\s*=\s*true/,
    )
    const guard = src.match(/onBeforeRouteLeave\(\(\)\s*=>\s*\{[\s\S]*?\n\}\)/)
    expect(guard, '找不到守卫主体').toBeTruthy()
    // 放行判断必须在拦截条件之前，否则轮不到它生效
    const allowIdx = guard[0].indexOf('allowLeave')
    const blockIdx = guard[0].indexOf('isDrill.value')
    expect(allowIdx, '放行判断应排在拦截条件之前').toBeLessThan(blockIdx)
  })

  it('守卫要真的取消导航（return false），而不是只弹框', () => {
    /**
     * 只把 confirmExit 置 true 而不 return false 的话，
     * 页面照样会被切走，用户在别的页面看到弹框 —— 等于没修。
     */
    const src = read('src/views/PracticeView.vue')
    const guard = src.match(/onBeforeRouteLeave\(\(\)\s*=>\s*\{[\s\S]*?\n\}\)/)
    expect(guard[0]).toMatch(/confirmExit\.value\s*=\s*true/)
    expect(guard[0]).toMatch(/return false/)
  })

  it('普通刷题不拦 —— 它退出没有损失，多弹一层就是打扰', () => {
    /**
     * 只有**限时自测**（每日一刷 / 错题重练）退出会作废整轮。
     * 这条断言防的是「为了保险把所有离开都拦一遍」的过度修复。
     */
    const src = read('src/views/PracticeView.vue')
    const guard = src.match(/onBeforeRouteLeave\(\(\)\s*=>\s*\{[\s\S]*?\n\}\)/)
    expect(guard[0], '拦截条件必须是限时自测（isDrill）').toMatch(/isDrill\.value/)
  })
})

describe('全局返回处理没有遗漏', () => {
  it('全站导航都走 vue-router，没有裸 location.href 跳转', () => {
    /**
     * 如果某处用 `location.href = ...` 或 `location.replace(...)` 跳转，
     * 那是**整页刷新**，路由守卫拦不到 —— 这类跳转会让确认框失效。
     */
    const files = [
      'src/components/AppHeader.vue',
      'src/views/PracticeView.vue',
      'src/views/QuestionView.vue',
    ]
    for (const f of files) {
      if (!existsSync(resolve(__dirname, '..', f))) continue
      const src = read(f)
      expect(src, `${f} 不应出现整页跳转`).not.toMatch(
        /location\.(href\s*=|replace\s*\(|assign\s*\()/,
      )
    }
  })
})
