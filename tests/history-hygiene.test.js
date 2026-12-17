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

  /**
   * 2026-12 用户反馈：「无论进哪个模式，返回一下就进到了每日一刷，
   * 再返回是退出每日一刷」。
   *
   * 根因是 doExit() 退出复习赛时用了 push('/')：
   * `/practice?review=dailyDrill` 这条记录被留在历史栈里。
   * 之后从首页点「刷题」tab（tab 是 replace，不压新条目，新记录继承了
   * 那条 back 指针）进任意模式，按一次返回就弹回那局每日一刷。
   */
  it('退出复习赛用 replace，历史里不留复习赛答题态', () => {
    const src = read('src/views/PracticeView.vue')
    // doExit 的复习赛分支：切出来单独断言，避免误伤其它位置的 push
    const fn = src.match(/function doExit\(\)[\s\S]*?\n\}/)
    expect(fn, 'doExit 找不到').toBeTruthy()
    expect(fn[0]).toMatch(/router\.replace\('\/'\)/)
    expect(fn[0]).not.toMatch(/router\.push\('\/'\)/)
  })

  /**
   * 同一次排查里发现的第二处：每日一刷答题中点底部「刷题」tab，
   * query 里的 review 被摘掉，watcher 重跑 build() 建出普通队列，
   * 但 started 还是 true —— 用户看不到选择页，被直接扔进全库第 1 题，
   * 那一局限时自测连同倒计时被静默丢弃（连「退出本轮自测？」都不弹）。
   */
  it('离开复习赛回到普通刷题时复位 started（否则跳过选择页）', () => {
    const src = read('src/views/PracticeView.vue')
    const w = src.match(/watch\(\[mode, studyMode, category, reviewKind\][\s\S]*?\n\}\)/)
    expect(w, 'watch([mode, studyMode, category, reviewKind]) 找不到').toBeTruthy()
    // 必须识别「从复习赛切换出来」
    expect(w[0]).toMatch(/leftReview/)
    expect(w[0]).toMatch(/started\.value\s*=\s*false/)
  })

  /**
   * 2026-12 全站排查历史栈时发现：岗位方向「详情 → 全部方向」用 push，
   * 每进出一次就多压一层。实测 len 3→4(+返回 5)→6(+返回 7)，
   * 之后按浏览器后退会在两个**已经离开的详情页**之间打转。
   *
   * 2026-12 下旬那个「全部方向」按钮整个删了（用户指出与页头返回重复），
   * 返回动作改由 `AppHeader` 的 `resolveBackAction` 统一处理 ——
   * 它天然满足这里的两条要求：来路是目标时真退一步（不堆历史），
   * 否则 replace 补位。所以守卫从「本页必须写 replace」改为
   * 「本页不能再自己写一套返回逻辑」。
   */
  it('岗位方向详情返回交给 AppHeader，不自己写 push', () => {
    const src = read('src/views/CareerView.vue')
    // 旧实现已移除：既不该留 backToList，也不该有别的 push('/career')
    expect(src).not.toMatch(/function backToList/)
    expect(src).not.toMatch(/router\.push\('\/career'\)/)
    // 页头目标按状态切换，详情回列表、列表回「我的」
    expect(src).toMatch(/activePath\.value \? '\/career' : '\/me'/)
    // 进详情仍然是 push（那是真的进入下一层），不能一起改掉
    const open = src.match(/function openPath\([\s\S]*?\n\}/)
    expect(open, 'openPath 找不到').toBeTruthy()
    expect(open[0]).toMatch(/router\.push/)
  })

  /**
   * 同一次排查：详情页左右滑切题用 push，滑 3 题就压 3 层。
   * 实测 len 3→6，点返回回到题库后，再按浏览器后退会逐条弹回
   * 1002 → 1001 → 1000 —— 用户已经离开详情区了。
   * 切题是「同层横向浏览」，backTo 始终不变，不该留可回退层级。
   */
  it('详情页滑动切题用 replace，不在历史里堆题目', () => {
    const src = read('src/views/QuestionView.vue')
    const fn = src.match(/function go\(q\)[\s\S]*?\n\}/)
    expect(fn, 'go(q) 找不到').toBeTruthy()
    expect(fn[0]).toMatch(/router\.replace\(`\/question\//)
    expect(fn[0]).not.toMatch(/router\.push\(`\/question\//)
  })

  /**
   * 成绩单页的「退出」。
   *
   * 与 doExit() 同一个坑：考试结束时 push('/') 会把
   * `/practice?review=...` 留在历史栈，用户之后按返回又弹回这场考完的试。
   */
  it('成绩单页退出用 replace，不留考试态', () => {
    const src = read('src/views/PracticeView.vue')
    const fn = src.match(/function exitFromResult\(\)[\s\S]*?\n\}/)
    expect(fn, 'exitFromResult 找不到').toBeTruthy()
    expect(fn[0]).toMatch(/router\.replace\('\/'\)/)
    expect(fn[0]).not.toMatch(/router\.push/)
    // 模板里不能再内联 push 退出（注释里提到这句是允许的，只看 <template> 段）
    const tpl = src.slice(src.indexOf('<template>'))
    expect(tpl).not.toMatch(/@click="isReview \|\| isDrill \? router\.push/)
    expect(tpl).toMatch(/@click="exitFromResult"/)
  })
})

/**
 * 「选择练习方式 → 开始答题」必须**压一层历史**。
 *
 * ## 用户反馈（2026-12）
 *
 * 「刷题页不管进什么模式，因为 tabbar 在，只有一返回就回到桌面去了，这是 bug」。
 *
 * ## 根因：历史栈只有一层
 *
 * 底部四个 tab 各自用 `replace` 切（同级切换，刻意不压历史 —— 见上面那组守卫）。
 * 于是用户点「刷题」tab 进来时，栈里就只有 `/practice` 一条：
 * `history.length === 1`，没有任何可退回的条目。
 *
 * 此时从选择页点「做题模式」若仍然是 `replace`，栈**依然只有一层**。
 * 按返回（页内箭头 / 安卓物理返回 / 侧滑手势）就是「无路可退」——
 * 浏览器 / WebView 于是把整个应用弹掉，用户看到的就是「回到桌面」。
 *
 * ## 修法
 *
 * 把「选择页 → 答题」当成**进入下一层**，用 `push` 压一层：
 * 栈变成 `["/practice", "/practice?started=1"]`，返回就落回「选择练习方式」。
 * 这与 `resolveBackAction` 的既定原则一致：同级切换不压历史，进入下一层要压。
 *
 * **绝不能靠把 TabBar 改成 push 来修** —— 那会让四个 tab 越切越深，
 * 重现上面的「赛博鬼打墙」。所以这组断言和上面那组必须同时成立。
 *
 * 这些行为在 jsdom 里测不出来（`history.length` 在 jsdom 中不可靠），
 * 只能对源码断言。
 */
describe('选择练习方式 → 答题要压一层历史，返回才落回选择页', () => {
  const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

  it('startStudy 用 push 进入答题态', () => {
    const src = read('src/views/PracticeView.vue')
    const fn = src.match(/function startStudy\(next\)[\s\S]*?\n\}/)
    expect(fn, 'startStudy 找不到').toBeTruthy()

    // 必须把 started=1 写进 URL，且是 push（压一层）
    expect(fn[0]).toMatch(/router\.push\(\{\s*path:\s*'\/practice'/)
    expect(fn[0]).toMatch(/started:\s*'1'/)
    // 不能退回 replace —— 那会让历史栈只剩一层，返回直接退出 App
    expect(
      fn[0],
      'startStudy 不能用 replace：历史栈只有一层时，返回会把整个 App 弹掉（回到桌面）',
    ).not.toMatch(/router\.replace\(\{\s*path:\s*'\/practice'/)
  })

  it('startSpecial（专项模式）同样用 push', () => {
    const src = read('src/views/PracticeView.vue')
    const fn = src.match(/function startSpecial\(name\)[\s\S]*?\n\}/)
    expect(fn, 'startSpecial 找不到').toBeTruthy()

    expect(fn[0]).toMatch(/router\.push\(/)
    expect(fn[0]).toMatch(/started:\s*'1'/)
    expect(
      fn[0],
      'startSpecial 不能用 replace：理由同 startStudy',
    ).not.toMatch(/router\.replace\(/)
  })

  /**
   * `doExit()`（退回选择页）必须**真退一步**，而不是原地 replace。
   *
   * 「选择页 → 答题」push 之后，栈是 `["/practice", "/practice?started=1"]`。
   * 若退出仍硬 replace，栈就变成 `["/practice", "/practice"]` —
   * 两条一模一样的记录，用户再按一次设备返回「退了一步」却还是选择页，
   * 看起来像返回键坏了。
   *
   * 所以普通刷题那一支要经 `resolveBackAction` 判断：来路确实是 `/practice`
   * 才 `back()`，否则才 replace 补位（例如从外部链接冷启动进来）。
   */
  it('doExit 退回选择页时优先真·退一步（back），不是原地 replace', () => {
    const src = read('src/views/PracticeView.vue')
    const fn = src.match(/function doExit\(\)[\s\S]*?\n\}/)
    expect(fn, 'doExit 找不到').toBeTruthy()

    expect(
      fn[0],
      'doExit 要用 resolveBackAction 判断能不能真退一步',
    ).toMatch(/resolveBackAction\('\/practice'/)
    expect(fn[0], 'doExit 要有 router.back() 分支').toMatch(/router\.back\(\)/)
    // 复习赛那一支保持 replace('/', )（另一个坑，见上一组用例）
    expect(fn[0]).toMatch(/router\.replace\('\/'\)/)
  })

  /**
   * 反向守卫：TabBar 必须**继续**用 replace。
   *
   * 这一条和上面的 push 是配套的。如果为了修「返回退出 App」而把 TabBar
   * 改成 push，四个 tab 越切越深，历史栈 2→6，「赛博鬼打墙」立刻复发。
   */
  it('TabBar 不能被顺手改成 push（否则鬼打墙复发）', () => {
    const src = read('src/components/TabBar.vue')
    expect(src).toMatch(/<router-link[\s\S]{0,300}?\breplace\b/)
    expect(
      src,
      'TabBar 切 tab 是同级切换，压历史会让四个 tab 越切越深',
    ).not.toMatch(/<router-link[\s\S]{0,300}?\bpush\b/)
  })

  /**
   * URL 里的 `started` 掉了 → 界面必须回到选择页。
   *
   * push 之后按返回会**弹掉栈顶**，但 Vue Router 对同一个组件的两次导航
   * 不会重新挂载（`/practice` → `/practice` 走复用），`onMounted` 不再执行 ——
   * 而 `started` 是内存里的 ref，还是 true。
   *
   * 结果是历史回退了、界面却仍停在题卡上，看起来「返回没反应」，
   * 第二次按返回才真的退出。这是 Bug 2 的另一半成因。
   */
  it('URL 里的 started 消失时要复位界面（否则返回后仍停在题卡）', () => {
    const src = read('src/views/PracticeView.vue')
    const w = src.match(/watch\(\s*\(\)\s*=>\s*route\.query\.started,[\s\S]*?\n\)/)
    expect(w, 'route.query.started 的 watcher 找不到').toBeTruthy()

    expect(w[0]).toMatch(/started\.value\s*=\s*false/)
    expect(w[0]).toMatch(/clearPracticeSession\(\)/)
    // 首次挂载交给 onMounted，别抢跑
    expect(w[0]).toMatch(/prev === undefined/)
    // **不能动 URL**：这时 URL 已经是选择页的样子，再 replace 会多留一条副本
    expect(
      w[0],
      '这个 watcher 不能改 URL —— 再 replace 一次会在历史里多留副本，返回键又变回「按了没反应」',
    ).not.toMatch(/router\.(replace|push)\(/)
  })
})
