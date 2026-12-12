import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 布局回归守卫（2026-12 补）。
 *
 * ## 背景
 *
 * 两个真实发生的线上问题：
 *
 * **① 深色模式下首页百分比看不清**
 *
 * 首页 hero 卡片是深色渐变 + 白字（`color: #fff`），环形进度内孔用了
 * `rgba(255,255,255,.95)` 的**半透明白**，环内文字又用了 `--c-text`。
 * 浅色主题下 `--c-text` 是深色，没问题；深色主题下 `--c-text` 变成浅色
 * （#eef1f6），于是**白字落在白底上**，几乎看不见。
 *
 * 根因：hero 是「固定深色」的区域，但内部文字颜色跟随了主题。
 *
 * **② 题号与题干重叠**
 *
 * `.qcard__index` 固定 `width: 20px`。单/双位数够用，但题号到 4 位数
 * （题库 3309 题，最大题号如 3305）时内容需 28px，溢出 8px 压在题干上。
 *
 * 根因：用固定宽度容纳**长度会增长**的内容。
 */

const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8')

/** 去掉 CSS 注释，避免注释里的示例代码被误判 */
const stripCssComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')

/** 取某个选择器的样式块（已去注释） */
function styleBlock(src, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = stripCssComments(src).match(new RegExp(`${esc}\\s*\\{([^}]*)\\}`, 's'))
  return m ? m[1] : ''
}

describe('布局回归 · 深色模式下的固定深色区域', () => {
  it('首页环形进度：环内文字必须是固定色，不能跟随主题', () => {
    const src = read('src/views/HomeView.vue')

    // hero 是固定深色渐变 + 白字
    expect(src).toContain('color: #fff')
    expect(src).toContain('--grad-hero')

    const ringText = styleBlock(src, '.hero__ring :deep(.ring__text)')
    expect(ringText, '缺少 .ring__text 覆盖').toBeTruthy()
    expect(ringText, '环内百分比不能用 --c-text（深色主题下与白底冲突）').not.toContain('var(--c-text)')

    // 孔背景必须是实色白，不能半透明（会透出 hero 渐变）
    const holeVar = stripCssComments(src).match(/--ring-hole-bg:\s*([^;]+);/)?.[1]?.trim()
    expect(holeVar, '缺少 --ring-hole-bg').toBeTruthy()
    expect(holeVar, '孔背景不能用 rgba 半透明白').not.toMatch(/rgba\(/)
  })

  it('环形 label 也不能用会变色的 token', () => {
    const src = read('src/views/HomeView.vue')
    const label = styleBlock(src, '.hero__ring :deep(.ring__label)')
    expect(label, '缺少 .ring__label 覆盖').toBeTruthy()
    expect(label).not.toContain('var(--c-text-3)')
  })
})

describe('布局回归 · 题号宽度自适应', () => {
  it('题目卡片题号不能用固定 width', () => {
    const block = styleBlock(read('src/components/QuestionCard.vue'), '.qcard__index')
    expect(block, '缺少 .qcard__index 样式').toBeTruthy()

    expect(block, '题号必须用 min-width 而非固定 width（4 位题号会溢出）').toMatch(/min-width:/)
    expect(block, '题号需要 white-space: nowrap 防止折行').toMatch(/white-space:\s*nowrap/)
    // 禁止裸 width（min-width / max-width 不算）
    expect(block, '题号不能有固定 width').not.toMatch(/(?<![-\w])width:\s*\d+px/)
  })

  it('刷题页序号同样自适应', () => {
    const block = styleBlock(read('src/views/PracticeView.vue'), '.rl__no')
    expect(block, '缺少 .rl__no 样式').toBeTruthy()
    expect(block).toMatch(/min-width:/)
    expect(block, '序号不能有固定 width').not.toMatch(/(?<![-\w])width:\s*\d+px/)
  })

  it('答案解析的序号列已用 min-width（既有实现，防回退）', () => {
    const block = styleBlock(read('src/components/AnswerText.vue'), '.ans-list__num')
    expect(block).toMatch(/min-width:/)
  })
})

describe('布局回归 · 题库顶部两条栏等高对齐', () => {
  /**
   * 用户反馈：「这图标和文字都对齐一下，应该是一样高的边框吧，
   * 那就文字图标大小也统一」。
   *
   * 早先搜索框 38px、筛选栏 34px，两条紧贴的栏差 4px；
   * 图标一个 18px、一个 14px（还是内联 width 写死的）。
   * 摆在一起像两块没对齐的拼图。
   */
  const bank = () => read('src/views/BankView.vue')

  it('搜索框与筛选摘要**等高**', () => {
    const src = bank()
    const search = styleBlock(src, '.search')
    const filters = styleBlock(src, '.bank-filters__summary')
    expect(search, '缺少 .search 样式').toBeTruthy()
    expect(filters, '缺少 .bank-filters__summary 样式').toBeTruthy()

    const hOf = (block) => {
      const m = block.match(/height:\s*(\d+)px/)
      return m ? Number(m[1]) : null
    }
    expect(hOf(search), '搜索框没有显式高度').not.toBeNull()
    expect(hOf(filters), '筛选摘要没有显式高度').not.toBeNull()
    expect(hOf(filters), '两条栏高度必须一致').toBe(hOf(search))
  })

  it('两栏图标同为 16px，且尺寸只由 CSS 决定', () => {
    const src = bank()
    const searchIcon = styleBlock(src, '.search__icon')
    expect(searchIcon).toMatch(/width:\s*16px/)
    expect(searchIcon).toMatch(/height:\s*16px/)

    // 筛选图标没有独立类样式，尺寸挂在父级的 svg 选择器上
    expect(src).toMatch(/\.bank-filters__icon svg\s*\{[^}]*width:\s*16px/)
    expect(src).toMatch(/\.bank-filters__icon svg\s*\{[^}]*height:\s*16px/)

    // 箭头也统一到 16px，避免第三个尺寸
    const chev = styleBlock(src, '.bank-filters__chev')
    expect(chev).toMatch(/width:\s*16px/)
  })

  it('两条栏的图标不在 HTML 里写死尺寸（改 CSS 一处即可）', () => {
    const src = bank()
    /**
     * 只约束本次改动的三个图标：搜索图标、筛选图标、筛选箭头。
     * 页面里还有别的 svg（清空按钮、面板内各组的小图标），
     * 它们各有各的尺寸语境，不在本回归的范围内。
     */
    const iconTags = src.match(/<svg[^>]*class="[^"]*(?:search__icon|bank-filters__chev)[^"]*"[^>]*>/g) || []
    expect(iconTags.length, '没找到带 class 的栏内图标').toBeGreaterThan(0)
    for (const t of iconTags) {
      // (?<![-\w]) 排除 stroke-width 这类带前缀的属性
      expect(t, `图标写死了尺寸，CSS 就管不到它了：${t}`).not.toMatch(/(?<![-\w])width="\d+"/)
      expect(t, `图标写死了尺寸，CSS 就管不到它了：${t}`).not.toMatch(/(?<![-\w])height="\d+"/)
    }

    // 筛选图标是父级 span 包 svg 的结构，同样不能写死
    const filterIconBlock = src.match(/<span class="bank-filters__icon"[\s\S]{0,300}?<\/span>/)?.[0]
    expect(filterIconBlock, '没找到 .bank-filters__icon 结构').toBeTruthy()
    expect(filterIconBlock, '筛选图标写死了尺寸').not.toMatch(/(?<![-\w])width="\d+"/)
  })

  it('图标用 display:block 消掉 SVG 基线间隙，才能与文字真正居中', () => {
    const src = bank()
    expect(styleBlock(src, '.search__icon')).toMatch(/display:\s*block/)
    expect(styleBlock(src, '.bank-filters__chev')).toMatch(/display:\s*block/)
    expect(src).toMatch(/\.bank-filters__icon svg\s*\{[^}]*display:\s*block/)
  })
})

describe('布局回归 · 题干长串会挡住收藏星标', () => {
  /**
   * 用户反馈：「文字到右侧都挡住收藏的星星了，普遍存在」。
   *
   * ## 根因不是间距不够，是 flex 项拒绝收缩
   *
   * `.qcard__summary` 是 `.qcard__top`（flex）的子项，默认 `min-width: auto`
   * ——**不能窄于内容的 min-content 宽度**。
   *
   * 中文长句每字可断，没问题；但题库里有**无法断行的长 ASCII 串**：
   *
   * ```
   * HAProxy 的 frontend/backend/listen/global/defaults 五个配置段分别管什么？
   * ```
   *
   * `frontend/backend/listen/global/defaults` 共 39 字符，14px 字号下
   * min-content ≈ 281px，已超过 320px 屏上题干的可用宽度（≈276px）。
   * 于是题干盒子**拒绝收缩**、被撑到内容宽度，把右侧 28px 的星标挤到卡片外，
   * 而卡片是 `overflow: hidden` —— 星标就这样被裁掉了。
   *
   * 实测（playwright，注入 60 个 A）：修复前题干盒宽被撑到 591px，
   * 星标被完全挤出；修复后盒宽收敛到 278px，星标稳定可见。
   */
  const card = () => read('src/components/QuestionCard.vue')

  it('题干必须 min-width: 0（否则长串会把星标挤出去）', () => {
    const block = styleBlock(card(), '.qcard__summary')
    expect(block, '缺少 .qcard__summary 样式').toBeTruthy()
    expect(block, 'flex 子项缺 min-width:0 会拒绝收缩到内容宽度以下').toMatch(/min-width:\s*0/)
  })

  it('超长不可断串要能硬断行', () => {
    const block = styleBlock(card(), '.qcard__summary')
    expect(block, '长 token 需要 overflow-wrap 才能断行').toMatch(/overflow-wrap:\s*anywhere/)
    // 不能用 break-all：会把正常英文单词也切开
    expect(block, '不要用 word-break: break-all（会拆断正常单词）').not.toMatch(
      /word-break:\s*break-all/,
    )
  })

  it('题目数据里确实存在会被撑爆的长串（这不是假想问题）', () => {
    /**
     * 读 `public/` 而不是 `dist/`：CI 的步骤顺序是
     * check:encoding → validate:data → **test** → build，
     * test 跑的时候 `dist/` 还不存在，读它会让 CI 挂掉（本地却因为
     * 手动 build 过而通过 —— 这种「只在 CI 挂」的坑最难查）。
     * `dist/` 里的这份本来就是 build 从 `public/` 复制过去的。
     */
    const idx = JSON.parse(read('public/data/questions-index.json'))
    // 找出最长的不可断 ASCII 串
    let longest = ''
    for (const q of idx) {
      for (const t of q.q.match(/[A-Za-z0-9_\-./:]{8,}/g) || []) {
        if (t.length > longest.length) longest = t
      }
    }
    // 39 字符 × 约 7.2px ≈ 281px，已超过 320px 屏的题干可用宽度
    expect(longest.length, `最长不可断串太短？实测为 "${longest}"`).toBeGreaterThanOrEqual(30)
  })
})

describe('布局回归 · 星标不能在题干行（简答/单选右边缘要齐平）', () => {
  /**
   * 用户反馈：「简答题有星星、选择题没星星，排版看着很奇怪」，
   * 并指出「未刷、星星和字一行」才是想要的版式。
   *
   * ## 根因：星标占用了题干行的宽度
   *
   * 原来是「题号 | 题干 | 星标」横排。只有简答题渲染星标，
   * 于是两类卡片的题干可用宽度**差 28px**（星标宽度），
   * 长题目换行点不同，整列右边缘一高一低。
   *
   * 修法：星标移到徽标行（与「未刷」同行、靠右），
   * 题干拿到整行宽度。顺带与详情页、刷题页统一 ——
   * 那两处的星标本来就在 meta 行。
   *
   * 实测（playwright，390px 视口）：修复后 8 张卡片
   * 题干右边缘全为同一个值，单选卡与简答卡完全齐平。
   */
  const cardSrc = () => read('src/components/QuestionCard.vue')

  it('题干行里不能有星标（星标必须在 .qcard__meta 内）', () => {
    const src = cardSrc()
    const topBlock = src.match(/<div class="qcard__top">([\s\S]*?)<div class="qcard__meta">/)
    expect(topBlock, '没找到 .qcard__top 结构').toBeTruthy()
    expect(topBlock[1], '.qcard__top 里不应再出现星标').not.toContain('qcard__star')

    const metaBlock = src.match(/<div class="qcard__meta">([\s\S]*?)<\/div>\s*<\/article>/)
    expect(metaBlock, '没找到 .qcard__meta 结构').toBeTruthy()
    expect(metaBlock[1], '星标应在 .qcard__meta 内').toContain('qcard__star')
  })

  it('星标与「未刷」同一行：靠 margin-left: auto 顶到右侧', () => {
    const src = cardSrc()
    // 「未刷」用 auto 吃掉剩余空间，把星标挤到行尾
    expect(styleBlock(src, '.qcard__status')).toMatch(/margin-left:\s*auto/)
    // 星标自己不能再写 auto，否则两个 auto 平分空隙、星标跑到中间
    const star = styleBlock(src, '.qcard__star')
    expect(star, '星标不能也用 margin-left: auto').not.toMatch(/margin-left:\s*auto/)
  })

  it('星标保留足够大的点击热区（图标 20px，热区 30px）', () => {
    const block = styleBlock(cardSrc(), '.qcard__star')
    expect(block, '点击热区会退化到图标大小').toMatch(/width:\s*30px/)
    expect(block, '点击热区会退化到图标大小').toMatch(/height:\s*30px/)
    expect(block, '热区过大时会撑高徽标行').toMatch(/margin:\s*-7px/)

    // 图标本身 20px 见方，由 CSS 控制（属性值会被 flex 压成 18×20）
    const icon = styleBlock(cardSrc(), '.qcard__star svg')
    expect(icon, '缺少星标图标的尺寸样式').toBeTruthy()
    expect(icon, '星标图标应为 20px').toMatch(/width:\s*20px/)
    expect(icon, '星标图标应为 20px').toMatch(/height:\s*20px/)
    expect(icon, '图标要防止被 flex 压窄').toMatch(/flex:\s*none/)
  })

  it('选择题要有等宽占位，否则「未刷」不对齐', () => {
    const src = cardSrc()
    // 模板里必须有占位分支
    expect(src, '选择题缺少星标占位').toContain('qcard__star-slot')

    // 占位的尺寸/外边距必须与星标一致，否则「未刷」还是错位
    const slot = styleBlock(src, '.qcard__star-slot')
    const star = styleBlock(src, '.qcard__star')
    expect(slot, '缺少 .qcard__star-slot 样式').toBeTruthy()

    const pick = (block, prop) => block.match(new RegExp(`${prop}:\\s*([^;]+);`))?.[1]?.trim()
    for (const prop of ['width', 'height']) {
      expect(pick(slot, prop), `占位与星标的 ${prop} 必须一致`).toBe(pick(star, prop))
    }
    // margin 整体比对（负外边距也要一样，否则行高会差）
    expect(pick(slot, 'margin'), '占位与星标的外边距必须一致').toBe(pick(star, 'margin'))
  })
})
