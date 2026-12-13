import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import MeView from '@/views/MeView.vue'
import SettingsView from '@/views/SettingsView.vue'
import ProfileView from '@/views/ProfileView.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { useProfileStore } from '@/stores/profileStore'
import { STORAGE_KEYS } from '@/utils/constants'

/**
 * 「我的」页与「设置」页的职责划分：
 *
 * - 我的：个人卡（含右上角设置齿轮）、练习概览八宫格、热力图、学习分析
 * - 设置：外观主题、默认练习方式、清空数据、关于
 *
 * 关键回归仍是「清空必须用页内确认，不能依赖 window.confirm」——
 * 微信内置浏览器下 confirm 会静默返回 false，表现为「点了没反应」。
 */

const FIXTURE = [
  { id: 1, type: 'short', category: 'Linux 基础', difficulty: '简单', question: 'q1', answer: 'a1', tags: ['t1'], frequency: '高频' },
  { id: 2, type: 'single', category: 'MySQL', difficulty: '中等', question: 'q2', answer: ['B'], tags: ['t2'], frequency: '中频', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], explanation: '解析文本够长了' },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/me', component: MeView },
      { path: '/settings', component: SettingsView },
      { path: '/practice', component: MeView },
      { path: '/wrong', component: MeView },
      { path: '/favorites', component: MeView },
      { path: '/profile', component: ProfileView },
    ],
  })
}

let pinia
let study

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  sessionStorage.clear()
  const bank = useBankStore()
  bank.questions = FIXTURE
  bank.loading = false
  bank.error = ''
  study = useStudyStore()
})

async function mountAt(path, component) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

const mountMe = () => mountAt('/me', MeView)
const mountSettings = () => mountAt('/settings', SettingsView)

/**
 * 填上联系方式再挂载。
 *
 * 2026-12 起微信 / QQ / 邮箱的默认值是空串（联系方式是「我的」，
 * 不该替访客预设成作者的号），那么「六行都在」「顺序是 格言 → 微信 → QQ
 * → 邮箱 → 仓库」这类断言就必须自己先把三格填上，再验排版。
 * 依赖默认值等于把这批测试绑在「默认值恰好非空」上 —— 默认值一改就全红，
 * 而它们真正要验的是**有值时的渲染与顺序**。
 */
async function mountMeWithContacts() {
  const profile = useProfileStore()
  profile.setField('wechat', '123456789')
  profile.setField('qq', '123456789')
  profile.setField('email', 'fanggafa@163.com')
  return mountMe()
}

/** 按行标题找行（.row 内 .row__title） */
function rowByTitle(wrapper, title) {
  return wrapper
    .findAll('.row')
    .find((r) => r.find('.row__title').exists() && r.find('.row__title').text() === title)
}

describe('我的 · 页面结构', () => {
  /**
   * 2026-12：个人卡上的「已刷 / 错题 / 收藏」三格已删除，全部下沉到八宫格。
   *
   * 同一个数字在深色卡和白卡各显示一次，用户会怀疑哪边是对的；
   * 三格在卡里只有 10.5px 标签，也不如卡片区清楚。
   */
  it('个人卡只保留头像与一行状态，不再有数字格', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile').exists()).toBe(true)
    expect(wrapper.find('.profile__avatar').exists()).toBe(true)
    expect(wrapper.findAll('.profile__label')).toHaveLength(0)
  })

  /**
   * 第二行原来是「总进度 2% · 57 / 3692 题」，三个数字全是八格的重复
   * （57 = 累计练习、3692 = 题库总量）。现在改成一句话状态。
   */
  it('第二行是状态描述，不含与八格重复的「N / N 题」', async () => {
    const { wrapper } = await mountMe()
    const sub = wrapper.find('.profile__sub').text()
    expect(sub.length).toBeGreaterThan(0)
    // 不能再出现「57 / 3692 题」这种与八格重复的算式
    expect(sub).not.toMatch(/\d+\s*\/\s*\d+\s*题/)
  })

  it('完全没练过时提示「先刷几道」，而不是报一堆 0', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('还没开始')
  })

  it('有弱项分类时，状态行直接点名最弱的那一类', async () => {
    // 同一分类做够样本且都错，才会进入 weakCategories（有门槛防误判）
    const bankStore = useBankStore()
    bankStore.questions = Array.from({ length: 10 }, (_, i) => ({
      id: 1000 + i,
      type: 'single',
      category: 'DNS',
      difficulty: '简单',
      question: `q${i}`,
      answer: ['A'],
      tags: ['t'],
      frequency: '高频',
    }))
    // 选择题答错会进错题本，weakCategories 才有据可依
    for (let i = 0; i < 10; i++) study.markUnknown(1000 + i)
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('DNS')
  })

  it('练过但无弱项时给出总进度百分数', async () => {
    study.markKnow(1)
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__sub').text()).toContain('总进度')
  })

  /**
   * 个人卡头部三行：名称 / 状态 / 格言。
   *
   * 格言与状态**必须分属两个元素**：早先只有一行 statusLine，
   * 那句「总进度 2%，继续往前走」既当签名又当进度。
   * 若以后有人图省事把格言拼进状态行，下面这些断言会失败。
   *
   * 2026-12 三处变化：
   * 1. 名称 / 格言改为读 `profileStore`（可在 /profile 编辑）
   * 2. **状态在上、格言在下** —— 状态天天变、该先看到；格言固定，压下面当签名
   * 3. 格言行有了引号图标，`text()` 仍是纯文字（SVG 不产生文本节点）
   */
  it('个人卡名称是 fanggafa', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__name').text()).toBe('fanggafa')
  })

  it('格言独占一行，且不混进状态行', async () => {
    const { wrapper } = await mountMe()
    const motto = wrapper.find('.profile__motto')
    expect(motto.exists()).toBe(true)
    expect(motto.text()).toBe('独学而无友，则孤陋而寡闻')

    // 状态行不重复格言 —— 两行各司其职
    expect(wrapper.find('.profile__sub').text()).not.toContain('独学而无友')
  })

  it('格言是固定文案，不随练习状态变化', async () => {
    const before = (await mountMe()).wrapper.find('.profile__motto').text()

    // 换一种状态：从「还没开始」变成「有进度」
    study.markKnow(1)
    const after = (await mountMe()).wrapper.find('.profile__motto').text()

    expect(after).toBe(before)
    expect(after).toBe('独学而无友，则孤陋而寡闻')
  })

  /**
   * 顺序：状态行在格言**上面**。
   *
   * 这条用 DOM 位置断言，不靠 CSS —— 调换只改模板两行的先后，
   * 样式怎么改都不该影响阅读顺序。
   *
   * 2026-12 格言从「状态正下方」挪进信息区（格言 → 仓库 → 邮箱），
   * 两组之间隔了一条分隔线：上面是算出来的状态，下面是「我是谁 + 怎么找我」。
   */
  it('状态行在格言上方（状态天天变，该先读到）', async () => {
    const { wrapper } = await mountMe()
    const card = wrapper.find('.profile').element
    // 状态行在信息区**之外**、且排在信息区之前 ——
    // 信息区内部现在的第一行是格言，所以不能再把两者放同一个选择器里数。
    const sub = card.querySelector('.profile__sub')
    const info = card.querySelector('.profile__info')
    const firstInfoRow = info.firstElementChild
    expect(firstInfoRow.classList.contains('profile__motto')).toBe(true)
    // DOM 顺序：状态行先于信息区
    expect(sub.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  /**
   * 状态行**带图标**（2026-12），与下面三行同构。
   *
   * 早先它没图标、靠 `padding-left: 21px` 把文字拖到文字列 ——
   * 左边缘看着齐，其实是凑数：改图标尺寸就全乱。
   * 四行都是「15px 图标 + 文字」，对齐才是结构给的。
   */
  it('状态行与格言 / 微信 / QQ / 邮箱 / 仓库各行都有图标', async () => {
    const { wrapper } = await mountMeWithContacts()
    for (const sel of [
      '.profile__sub',
      '.profile__motto',
      '.profile__plain',
      '.profile__repo:not(.profile__mail)',
      '.profile__mail',
    ]) {
      const row = wrapper.find(sel)
      expect(row.exists()).toBe(true)
      const svg = row.find('svg')
      expect(svg.exists()).toBe(true)
      // 尺寸不再写在属性上：CSS 统一给 height: 11px、width: auto。
      // 写死在属性里就得为每枚图形单独算一遍，正是上一轮大小不一的原因。
      expect(svg.attributes('viewBox')).toBeTruthy()
    }
  })

  /**
   * 六枚图标必须共用**同一块画布 + 同一条 CSS 尺寸**。
   *
   * 这条规则是被反复踩出来的，每次都是「盒子一样大，看着却大小不一」：
   *   1. 盒子都写 15px，但每枚图形在盒内占比 0.48 ~ 0.80 —— 同列里一大一小
   *   2. 于是逐个内缩 viewBox 去补 —— 越补越歪，因为每枚空白量不同
   *   3. viewBox 全裁到紧贴墨迹 + CSS 按高度缩放 ——
   *      「等高」不等于「等大」：信封扁、企鹅竖，等高时宽度差一倍
   *   4. 改按墨迹像素面积配平 —— 实测状态图标只有 41.9、企鹅 250.4，差 6 倍，
   *      照此配平会把状态撑到 31px，明显过头
   *
   * 结论：视觉重量不是单一度量算得出来的，靠逐枚调数值永远调不平。
   * 正确做法是**统一画布**：六枚都 `viewBox="0 0 16 16"`，
   * 图形各自用 `<g transform>` 摆进画布（视觉配平收在几何里），
   * CSS 只留一条 `width/height: 15px`。要调某枚的大小，改它的 transform，不改 CSS。
   */
  it('六枚图标共用 16x16 画布，CSS 只留一条尺寸规则', () => {
    const vue = readFileSync(resolve(__dirname, '../src/views/MeView.vue'), 'utf8')
    const style = vue.slice(vue.indexOf('<style'))
    const template = vue.slice(0, vue.indexOf('<style'))

    // CSS：一条共享规则，width 与 height 都是 15px（不是 width:auto + 逐枚高度）
    const iconRule = style.match(
      /\.profile__sub svg,\s*\.profile__motto svg,\s*\.profile__plain svg,\s*\.profile__repo svg \{([^}]*)\}/,
    )
    expect(iconRule).not.toBeNull()
    const body = iconRule[1]
    expect(body).toMatch(/width:\s*15px/)
    expect(body).toMatch(/height:\s*15px/)
    // getBBox 不含描边，紧贴图形时描边会被削掉
    expect(body).toMatch(/overflow:\s*visible/)
    // 不许再出现「按高度定尺」那套（width:auto + 逐枚 height）
    expect(body).not.toMatch(/width:\s*auto/)

    // 共享规则之外，不许再有别的地方给这几枚 svg 单独写尺寸
    const rest = style.replace(iconRule[0], '')
    expect(rest).not.toMatch(/\.profile__(sub|motto|plain|repo)\s+svg\s*\{[^}]*\bheight:/)

    // 模板：信息区与状态行里每枚 svg 都是 0 0 16 16，且图形包在 <g transform> 里
    const rowsAt = template.indexOf('class="profile__sub"')
    const rowsEnd = template.indexOf('profile__empty')
    expect(rowsAt).toBeGreaterThan(-1)
    expect(rowsEnd).toBeGreaterThan(rowsAt)
    const rowsHtml = template.slice(rowsAt, rowsEnd)

    const svgs = [...rowsHtml.matchAll(/<svg([^>]*)>([\s\S]*?)<\/svg>/g)]
    expect(svgs).toHaveLength(6)
    for (const [, attrs, inner] of svgs) {
      expect(attrs).toMatch(/viewBox="0 0 16 16"/)
      // 尺寸只由 CSS 给，属性里不许写死（属性与 CSS 两处定尺必然打架）
      expect(attrs).not.toMatch(/\bwidth="\d+"/)
      expect(attrs).not.toMatch(/\bheight="\d+"/)
      // 图形必须在 <g transform> 里 —— 那才是视觉配平的唯一入口
      expect(inner).toMatch(/<g[^>]*transform="translate\([-\d.]+ [-\d.]+\) scale\([-\d.]+\)"/)
    }
  })

  /**
   * 品牌图标必须用官方路径，不能手画。
   *
   * 微信 / QQ / GitHub 都是有公认形状的品牌标志：自己照着「圆头 + 两只眼睛」
   * 描企鹅，描出来必然是个四不像，用户一眼就看出不对。
   * 官方路径取自 Simple Icons（CC0），改了就不是那个标志了。
   *
   * 这条测试锁住三枚品牌图标的路径特征，防止被重新手画替换。
   */
  it('微信 / QQ / GitHub 用官方路径，不是手画的', () => {
    const vue = readFileSync(resolve(__dirname, '../src/views/MeView.vue'), 'utf8')
    const template = vue.slice(0, vue.indexOf('<style'))

    // 官方 WeChat（Simple Icons）：以 8.691 2.188 起笔
    expect(template).toContain('M8.691 2.188')
    // 官方 Tencent QQ（Simple Icons）：以 21.395 15.035 起笔
    expect(template).toContain('M21.395 15.035')
    // 官方 GitHub octocat：以 8 0C3.58 0 起笔
    expect(template).toContain('M8 0C3.58 0')
  })

  /**
   * 六行必须共用同一个 grid 列宽 —— 文字起点不能跟着图标宽度走。
   *
   * flex + gap 时「文字左边缘 = 图标宽 + gap」，图标一换宽度，整列就歪；
   * 上一轮邮箱 / 仓库两行就因为还留着一条 `.profile__repo { display: flex; gap }`
   * 覆盖了共享规则，比其余四行偏左 4px。
   *
   * 这条测试要求：四条行选择器出现在同一条 grid 规则里，
   * 且 `.profile__repo` 自己的规则块里不许再写 display / gap / grid-template-columns。
   */
  it('六行共用 grid 固定列宽，文字起点不随图标宽度变化', () => {
    const vue = readFileSync(resolve(__dirname, '../src/views/MeView.vue'), 'utf8')
    const style = vue.slice(vue.indexOf('<style'))

    const gridRule = style.match(
      /\.profile__sub,\s*\.profile__motto,\s*\.profile__plain,\s*\.profile__repo \{([^}]*)\}/,
    )
    expect(gridRule).not.toBeNull()
    expect(gridRule[1]).toMatch(/display:\s*grid/)
    // 第一列写死 15px：图标在列内居中，多宽都不影响第二列起点
    expect(gridRule[1]).toMatch(/grid-template-columns:\s*15px 1fr/)

    // 单独那条 .profile__repo 规则不许覆盖排版（只准写链接观感）
    const rest = style.replace(gridRule[0], '')
    const repoBlock = rest.match(/^\s*\.profile__repo\s*\{([^}]*)\}/m)
    if (repoBlock) {
      expect(repoBlock[1]).not.toMatch(/display:/)
      expect(repoBlock[1]).not.toMatch(/align-items:/)
      expect(repoBlock[1]).not.toMatch(/^\s*gap:/m)
      expect(repoBlock[1]).not.toMatch(/grid-template-columns:/)
    }
  })

  /**
   * 卡片下半四行的图标记在 `.profile__mark`（图标容器）而非文字里 ——
   * 顺带锁住「状态行的文字不再靠 padding 假对齐」。
   */
  it('状态行不再用 padding-left 假对齐', () => {
    const vue = readFileSync(resolve(__dirname, '../src/views/MeView.vue'), 'utf8')
    const style = vue.slice(vue.indexOf('<style'))
    const block = style.match(/^\s*\.profile__sub\s*\{([^}]*)\}/m)
    expect(block).not.toBeNull()
    expect(block[1]).not.toMatch(/padding-left/)
  })

  /**
   * 名称 / 格言 / 仓库 / 邮箱四个字段都从 `profileStore` 来，
   * 改 store 就该直接反映到卡片上 —— 这是 /profile 页编辑后不刷新也能生效的前提。
   */
  it('卡片名称 / 格言 / 仓库 / 邮箱都跟着 profileStore 走', async () => {
    const profile = useProfileStore()
    profile.setField('name', '某位运维')
    profile.setField('motto', '纸上得来终觉浅')
    profile.setField('repo', 'https://github.com/foo/bar')
    profile.setField('email', 'hi@foo.dev')

    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__name').text()).toBe('某位运维')
    expect(wrapper.find('.profile__motto').text()).toBe('纸上得来终觉浅')
    const repoLink = wrapper.find('.profile__repo:not(.profile__mail)')
    expect(repoLink.attributes('href')).toBe('https://github.com/foo/bar')
    // 显示名从 URL 里取末两段，不是把整条 URL 贴出来
    expect(repoLink.find('.profile__text').text()).toBe('foo/bar')
    expect(wrapper.find('.profile__mail').attributes('href')).toBe('mailto:hi@foo.dev')
  })

  /**
   * 删掉资料里的一格 → 卡片上那一行**整行不渲染**（2026-12）。
   *
   * 早先是「空值回填默认」，于是想清掉格言的人怎么删都删不掉。
   * 现在空白就是空白：不留图标、不留空隙、不留一条孤零零的分隔线。
   * 状态行不受影响 —— 它是算出来的，不属于资料。
   */
  it('资料删空后卡片只剩头像、名称与状态行，外加一个去填资料的入口', async () => {
    const profile = useProfileStore()
    profile.clear()

    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__avatar').exists()).toBe(true)
    expect(wrapper.find('.profile__name').exists()).toBe(true)
    expect(wrapper.find('.profile__sub').exists()).toBe(true)

    expect(wrapper.find('.profile__motto').exists()).toBe(false)
    expect(wrapper.find('.profile__repo').exists()).toBe(false)
    expect(wrapper.find('.profile__mail').exists()).toBe(false)

    /**
     * 空着的时候不能什么都不给 —— 用户会以为页面坏了。
     * 一条虚线框入口比空白有用。
     */
    const empty = wrapper.find('.profile__empty')
    expect(empty.exists()).toBe(true)
    expect(empty.attributes('href')).toBe('/profile')
  })

  it('资料不空时不出「去填资料」入口', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__empty').exists()).toBe(false)
  })

  it('只删邮箱时仓库行仍在，且邮箱行不留空壳', async () => {
    const profile = useProfileStore()
    profile.setField('email', '')

    const { wrapper } = await mountMe()
    expect(wrapper.find('.profile__mail').exists()).toBe(false)
    expect(wrapper.find('.profile__repo:not(.profile__mail)').exists()).toBe(true)
  })

  /**
   * 个人卡底部显示仓库全名并跳转 GitHub。
   *
   * 用全名而不是「GitHub 开源地址」这种泛指：仓库名本身就是信息（谁的、叫啥）。
   * 必须是真 `<a href>` 而非 `@click` 跳转 —— 新窗口打开才不会把 SPA 顶掉。
   */
  it('个人卡底部有仓库链接，指向 GitHub 且新窗口打开', async () => {
    const { wrapper } = await mountMe()
    // 用 `:not(.profile__mail)` 排除邮箱行 —— 两者共用 `.profile__repo` 排版类，
    // 直接 find('.profile__repo') 拿到的是「第一个」，靠顺序的断言不算断言。
    const link = wrapper.find('.profile__repo:not(.profile__mail)')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('https://github.com/fanggafa/OpsInterview-Bank-H5')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    expect(link.text()).toContain('fanggafa/OpsInterview-Bank-H5')
  })

  /**
   * 邮箱：仓库链接下面一行，`mailto:` 直接唤起邮件客户端。
   *
   * 不用 `target="_blank"` —— `mailto:` 交给系统处理，加 target 没有意义。
   */
  it('仓库链接下面是邮箱，用 mailto 唤起邮件客户端', async () => {
    const { wrapper } = await mountMeWithContacts()
    const mail = wrapper.find('.profile__mail')
    expect(mail.exists()).toBe(true)
    expect(mail.attributes('href')).toBe('mailto:fanggafa@163.com')
    expect(mail.text()).toContain('fanggafa@163.com')
    expect(mail.attributes('target')).toBeUndefined()
  })

  /**
   * 信息区顺序：格言 → 微信 → QQ → 邮箱 → 仓库。
   *
   * 这条锁的是「顺序本身」。顺序是用户指定的，不是随手排的：
   * 从最像人的那条（我是谁）往下排到最像资料的那条（看代码），
   * 而仓库点的人最少、又最长，压在最末不挡路。
   * 纯文本行（微信 / QQ）还必须是 `<p>` 而不是 `<a>` —— 它们没有可跳的地址。
   */
  it('信息区顺序是 格言 → 微信 → QQ → 邮箱 → 仓库', async () => {
    const { wrapper } = await mountMeWithContacts()
    const rows = wrapper.findAll('.profile__info > *')

    expect(rows[0].classes()).toContain('profile__motto')
    expect(rows[0].text()).toContain('独学而无友')

    // 微信 / QQ 只显示号码本身：图标已经说明是哪个，再写「微信」是重复。
    expect(rows[1].classes()).toContain('profile__plain')
    expect(rows[1].text()).toBe('123456789')
    expect(rows[1].element.tagName).toBe('P') // 纯文本，不是链接

    expect(rows[2].classes()).toContain('profile__plain')
    expect(rows[2].text()).toBe('123456789')
    expect(rows[2].element.tagName).toBe('P')

    expect(rows[3].classes()).toContain('profile__mail')
    expect(rows[3].text()).toContain('@')

    expect(rows[4].classes()).toContain('profile__repo')
    expect(rows[4].text()).toContain('OpsInterview-Bank-H5')
  })

  it('微信 / QQ 行不重复写「微信 / QQ」字样（图标已表明身份）', async () => {
    const { wrapper } = await mountMeWithContacts()
    const rows = wrapper.findAll('.profile__plain')
    expect(rows).toHaveLength(2)
    for (const r of rows) {
      expect(r.text()).not.toContain('微信')
      expect(r.text()).not.toContain('QQ')
    }
  })

  it('邮箱行在仓库链接之前，仓库在最末一行', async () => {
    const { wrapper } = await mountMeWithContacts()
    const links = wrapper.findAll('.profile__repo')
    expect(links).toHaveLength(2)
    // 第一个是邮箱、第二个是仓库
    expect(links[0].classes()).toContain('profile__mail')
    expect(links[0].text()).toContain('@')
    expect(links[1].text()).toContain('OpsInterview-Bank-H5')
  })

  /**
   * 名称以下各行共用同一字号与颜色 —— jsdom 不算 scoped CSS，
   * 所以直接读 `MeView.vue` 的 `<style>` 段做静态断言。
   *
   * 这条测试锁的是「不要再各写一份」：曾经各带 `font-size`，
   * 格言 0.62、链接 0.72、状态 0.8，同一块里三种白。
   * 现在值集中在一条共享规则里，谁再单独加一份就会在这里失败。
   *
   * `.profile__plain`（微信 / QQ）**曾经漏在这条规则外**：
   * 换独立类时把它挪了出去，字号掉回浏览器默认 16px、颜色变纯白，
   * 只有它两行明显偏大。所以这里逐个列出、缺一个就失败。
   */
  it('信息区各行共用同一条字号颜色规则', () => {
    const vue = readFileSync(resolve(__dirname, '../src/views/MeView.vue'), 'utf8')
    const style = vue.slice(vue.indexOf('<style'))
    const shared = style.match(
      /\.profile__motto,\s*\.profile__plain,\s*\.profile__sub,\s*\.profile__repo\s*\{([^}]*)\}/,
    )
    expect(shared).not.toBeNull()
    expect(shared[1]).toMatch(/font-size:\s*13px/)
    expect(shared[1]).toMatch(/color:\s*rgba\(255,\s*255,\s*255,\s*0?\.8\)/)

    // 这些行不允许再各写一份 font-size / color（共享规则之外的单选规则里不能出现）。
    // 必须先把共享规则整段挖掉再查：`.profile__repo {` 是那条合并选择器的最后一行，
    // 用锚定行首仍会把它当成「单选规则」匹配到，从而误报。
    const rest = style.replace(shared[0], '')
    for (const sel of ['profile__motto', 'profile__plain', 'profile__sub', 'profile__repo']) {
      const block = rest.match(new RegExp(`^\\s*\\.${sel}\\s*\\{([^}]*)\\}`, 'm'))
      if (!block) continue
      expect(block[1]).not.toMatch(/font-size:/)
      expect(block[1]).not.toMatch(/color:/)
    }
  })

  it('八宫格：三个「率」+ 题库总量，然后练习量 + 错题 / 收藏', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels).toEqual([
      '简答掌握率',
      '选择掌握率',
      '选择正确率',
      '题库总量',
      '今日练习',
      '累计练习',
      '错题',
      '收藏',
    ])
  })

  /**
   * 格内文字的配色契约。
   *
   * jsdom 不解析 scoped style，只能读源码断言 —— 但这条恰恰必须锁：
   * 配色被反馈过三次（两次「太浅看不清」，一次「数值和标题撞色」）。
   *
   * 最终落点：
   * - 标题 `--c-text`（正文色，最深那档）
   * - 数值 `--c-primary`（主色，与标题分开）
   * - 算式 `--c-text-2`
   * - 量词继承数值主色 + 降透明度
   *
   * 任何一处都不许回到 `--c-text-3`：那是「次要说明」档，
   * 而这四处分别是标题、主体数据、分子分母、量词 —— 都是要读的。
   */
  it('格内配色：标题正文色、数值主色、算式次深，都不回到 --c-text-3', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    /**
     * 同一选择器会出现多次：`@media (max-width: 360px)` 里那份只改字号、
     * 没有 `color`。所以收集**所有**块，而不是撞到第一个就下结论。
     */
    const colorsOf = (sel) => {
      const re = new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`, 'g')
      const out = []
      let m
      while ((m = re.exec(src))) {
        const c = m[1].match(/color:\s*var\((--[\w-]+)\)/)
        if (c) out.push(c[1])
        if (/color:\s*inherit/.test(m[1])) out.push('inherit')
      }
      return out
    }

    expect(colorsOf('.tile__label')).toContain('--c-text')
    expect(colorsOf('.tile__value')).toContain('--c-primary')
    expect(colorsOf('.tile__calc')).toContain('--c-text-2')
    // 量词跟随数值的颜色，靠 opacity 淡化
    expect(colorsOf('.tile__value em')).toContain('inherit')

    for (const sel of ['.tile__label', '.tile__value', '.tile__calc', '.tile__value em']) {
      expect(colorsOf(sel)).not.toContain('--c-text-3')
    }
    // 标题与数值不能同色，否则又撞在一起
    expect(colorsOf('.tile__label')).not.toContain('--c-primary')
  })

  /**
   * 「今日练习」与「累计练习」原来叫「今日已刷 / 已刷」——
   * 只差一个时间词，并排看分不清是今天的还是一共的。
   * 现在统一动词为「练习」，并让两者**并排相邻**便于左右对照。
   */
  it('今日练习与累计练习并排相邻', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    const todayIdx = labels.indexOf('今日练习')
    const totalIdx = labels.indexOf('累计练习')
    // 同一行相邻（4 列布局里索引相差 1）
    expect(totalIdx - todayIdx).toBe(1)
  })

  it('两格都用「练习」这个词，靠前缀区分时间范围', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels.filter((l) => l.includes('练习'))).toEqual(['今日练习', '累计练习'])
  })

  /**
   * 题库总量正好是前两个掌握率的**分母**（1096 简答 + 2596 选择）。
   * 放在第一排末尾，与「率」这一组挨着才讲得通；
   * 落到第二排会和错题/收藏混成一堆纯计数。
   */
  it('题库总量在第一排，紧跟三个「率」', async () => {
    const { wrapper } = await mountMe()
    const labels = wrapper.findAll('.tile__label').map((n) => n.text())
    expect(labels.indexOf('题库总量')).toBe(3)
  })

  it('八格在同一个网格里（4 列 × 2 行），不拆成两组', async () => {
    const { wrapper } = await mountMe()
    const grids = wrapper.findAll('.grid')
    expect(grids).toHaveLength(1)
    expect(grids[0].findAll('.tile')).toHaveLength(8)
  })

  /**
   * 2026-12 口径修正后，三个指标的「无数据」表现不同：
   * - 简答/选择掌握率分母是全库题数，一道没自评就是 0%（准确，不是「无数据」）
   * - 选择正确率分母是累计作答次数，没答过是 0 → 分母为 0 → 显示「—」
   */
  it('未作答时两个掌握率为 0%、选择正确率显示「—」', async () => {
    const { wrapper } = await mountMe()
    const values = wrapper.findAll('.tile__value').map((n) => n.text())
    expect(values[0]).toBe('0%')
    expect(values[1]).toBe('0%')
    expect(values[2]).toBe('—')
  })

  /**
   * 计算式展示。
   *
   * 只给一个百分数看不出样本量：「0%」可能是「差得远」，也可能是「根本没数据」。
   * 这两条断言锁住「算式必须跟着数值一起显示」。
   */
  it('简答掌握率带「分子 / 全库题数」的计算式', async () => {
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    // 夹具只有 1 道简答题，一道没自评
    expect(calcs[0]).toBe('0/1')
  })

  /**
   * 选择**掌握**率与选择**正确**率的区别：
   * 前者分母是全库选择题（覆盖率），后者分母是累计作答次数（准确率）。
   * 两者不能共用一个分母 —— 否则「做 1 道全对」会显示 100% 掌握。
   */
  it('选择掌握率分母是全库选择题，不是已作答数', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.findAll('.tile__calc')[1].text()).toMatch(/^\d+\/\d+$/)
  })

  it('选择正确率带「答对 / 作答次数」的计算式，没做过时说明「还没做过」', async () => {
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    expect(calcs[2]).toBe('还没做过')
  })

  it('答题后计算式跟着更新', async () => {
    // study 是 beforeEach 里创建的 store 实例，直接操作即可
    study.markKnow(1)
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    // 1 道简答全部掌握
    expect(calcs[0]).toBe('1/1')
    expect(wrapper.findAll('.tile__value').map((n) => n.text())[0]).toBe('100%')
  })

  it('选择题答过后计算式变成「答对 / 作答次数」', async () => {
    study.markKnow(2)
    const { wrapper } = await mountMe()
    const calcs = wrapper.findAll('.tile__calc').map((n) => n.text())
    expect(calcs[1]).toBe('1/1')
  })

  /**
   * 算式与数值**同一行**（`.tile__row` 内），不另起一行。
   * 竖排会让上排卡片比下排高，四宫格高度参差不齐。
   */
  it('算式与数值在同一行内', async () => {
    study.markKnow(1)
    const { wrapper } = await mountMe()
    const rows = wrapper.findAll('.tile__row')
    // 三个带算式的指标：简答掌握率 / 选择掌握率 / 选择正确率
    expect(rows).toHaveLength(3)
    expect(rows[0].find('.tile__value').text()).toBe('100%')
    expect(rows[0].find('.tile__calc').text()).toBe('1/1')
  })

  it('个人卡右上角有设置入口，指向 /settings', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-12：齿轮从页头搬进个人卡右上角。
     * 页头那颗齿轮孤零零飘在「我的」标题右侧，与深色个人卡毫无关系；
     * 而它管的正是这张卡所属的「我」，贴进卡里才说得通。
     *
     * 2026-12 又加了一颗「个人资料」按钮在它左边，两颗共用 `.profile__action`，
     * 所以这里按 href 精确找齿轮，而不是按类名取第一个。
     */
    const entry = wrapper.find('.profile__action[href*="/settings"]')
    expect(entry.exists()).toBe(true)
    expect(entry.attributes('href')).toContain('/settings')
    // 必须在个人卡之内，不是页头里
    expect(entry.element.closest('.profile')).toBeTruthy()
    expect(entry.element.closest('.header')).toBeFalsy()
  })

  /**
   * 个人资料入口（2026-12 新增）：在设置齿轮**左边**。
   *
   * 顺序有意义 —— 「资料 → 设置」由轻到重，最右边那颗永远是最后才点的。
   * 所以断言不是「有 /profile 链接」而是「它排在 /settings 前面」。
   */
  it('设置左边有个人资料入口，指向 /profile', async () => {
    const { wrapper } = await mountMe()
    const actions = wrapper.findAll('.profile__actions a')
    expect(actions).toHaveLength(2)
    expect(actions[0].attributes('href')).toContain('/profile')
    expect(actions[1].attributes('href')).toContain('/settings')
    // 同样在卡片内
    expect(actions[0].element.closest('.profile')).toBeTruthy()
  })

  it('不再提供错题本 / 收藏入口（已搬到首页「我的题集」）', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-11：错题本与收藏从「我的」页搬到首页 —— 它们是「题」而非「我的设置」，
     * 放首页与其他题目入口同段更好找。「我的」页只留数据看板 + 右上角设置。
     */
    expect(rowByTitle(wrapper, '错题本')).toBeFalsy()
    expect(rowByTitle(wrapper, '我的收藏')).toBeFalsy()
  })

  it('八宫格是纯展示，不链去别的页面', async () => {
    const { wrapper } = await mountMe()
    /**
     * 入口在首页。八宫格若链到 /wrong、/favorites，
     * 等于「我的」页又偷偷保留了入口，与「只做数据看板」的定位矛盾。
     */
    const tiles = wrapper.findAll('.tile')
    expect(tiles).toHaveLength(8)
    // 不该是 <a>（router-link 会被渲染成 a）
    for (const t of tiles) expect(t.element.tagName).not.toBe('A')
  })

  it('不再直接展示设置项（已搬到设置页）', async () => {
    const { wrapper } = await mountMe()
    expect(rowByTitle(wrapper, '外观主题')).toBeFalsy()
    expect(rowByTitle(wrapper, '清空学习记录')).toBeFalsy()
    expect(wrapper.find('.confirm').exists()).toBe(false)
  })
})

describe('我的 · 不再有按分类细分的图表', () => {
  /**
   * 2026-11：两张按分类细分的图表都移出了「我的」页。
   * 第二张（各分类掌握度·仅简答题）在本轮并入首页「分类熟练度」页，
   * 那边用「左选择、右简答」双列对照展示，比这里的单列柱状图信息更全。
   *
   * 「我的」页只留：个人卡 / 掌握情况四宫格 / 设置入口。
   */
  it('没有折叠条，也没有图表卡', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.findAll('.collapse')).toHaveLength(0)
    expect(wrapper.find('.chart-card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('各分类掌握度')
  })

  it('不再有「各分类选择正确率」图表', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.text()).not.toContain('各分类选择正确率')
  })

  it('总体指标仍然保留（简答掌握率 / 选择正确率）', async () => {
    const { wrapper } = await mountMe()
    expect(wrapper.text()).toContain('简答掌握率')
    expect(wrapper.text()).toContain('选择正确率')
  })

  it('MeView 不再引用 BarChart 组件', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(src).not.toMatch(/BarChart/)
    expect(src).not.toMatch(/\.collapse/)
  })
})

describe('我的 · 设置只有一个入口，在个人卡右上角', () => {
  /**
   * 2026-11：这一页删掉了「我的题目」整块（错题本/收藏搬到首页）
   * 和「设置」整行（输出到页头齿轮）。
   *
   * 2026-12：齿轮又从页头挪进个人卡右上角 —— 页头那颗离卡片太远，
   * 看不出它管的是谁。这里守住「全页只有一个设置入口，且在卡内」。
   */
  it('设置入口只有个人卡右上角的齿轮按钮', async () => {
    const { wrapper } = await mountMe()
    // 页面里不该再有整行式设置入口
    expect(wrapper.find('.group').exists()).toBe(false)
    // 全页恰好一个指向 /settings 的链接
    expect(wrapper.findAll('a[href*="/settings"]')).toHaveLength(1)
    // 那颗齿轮在个人卡里，不在页头里
    expect(wrapper.find('.profile').find('a[href*="/settings"]').exists()).toBe(true)
    expect(wrapper.find('.header').find('a[href*="/settings"]').exists()).toBe(false)
  })

  it('不再保留 .row--entry（曾导致卡片宽出 28px、与上图对不齐）', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/MeView.vue'), 'utf8')
    expect(src).not.toMatch(/\.row--entry\s*\{/)
  })
})

describe('我的 · 八宫格标题与版本条', () => {
  it('八宫格标题叫「练习概览」，不再叫「掌握情况」', async () => {
    const { wrapper } = await mountMe()
    /**
     * 「掌握情况」名不副实：八格里只有两格是掌握率，
     * 其余六格是题库总量、今日/累计练习、错题、收藏 —— 全是计数。
     */
    const titles = wrapper.findAll('.section-title').map((n) => n.text())
    expect(titles).toContain('练习概览')
    expect(titles).not.toContain('掌握情况')
  })

  it('页面底部不再有版本条', async () => {
    const { wrapper } = await mountMe()
    /**
     * 2026-12：版本条从本页移除。
     * 查版本的真实时刻是「界面看着不对、想确认版本」，
     * 那时用户翻不到页面最底部；版本仍在设置页「关于」与首页徽标里。
     */
    expect(wrapper.find('.version').exists()).toBe(false)
  })
})

describe('设置 · 外观与练习方式', () => {
  it('主题是三态分段控件，点击写入 localStorage', async () => {
    const { wrapper } = await mountSettings()
    const segButtons = wrapper.findAll('.seg')[0].findAll('.seg__item')
    expect(segButtons).toHaveLength(3)

    await segButtons[1].trigger('click')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS)).theme).toBe('dark')
  })

  it('不再有「默认练习方式」（该开关从未被读取，已移除）', async () => {
    const { wrapper } = await mountSettings()
    // 之前这里是个死开关：写进 oi_settings 却没人读，
    // PracticeView 用的是硬编码 DEFAULT_STUDY_MODE，所以删掉而不是修。
    expect(wrapper.text()).not.toContain('默认练习方式')
    // 设置里不应再写入 studyMode
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || '{}')
    expect(saved.studyMode).toBeUndefined()
  })
})

describe('设置 · 清空数据用页内确认', () => {
  it('点击后弹页内确认条，不调用 window.confirm', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    await flushPromises()

    const confirmRow = rowByTitle(wrapper, '清空学习记录')
    expect(confirmRow).toBeTruthy()

    // 不依赖 window.confirm（微信/WebView 下会静默失效）
    const spy = globalThis.vi?.spyOn ? globalThis.vi.spyOn(window, 'confirm') : null
    await confirmRow.trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(true)
    if (spy) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
  })

  it('确认前不删除数据，取消后数据仍在', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    await flushPromises()
    const before = Object.keys(study.records).length

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    expect(Object.keys(study.records).length).toBe(before)

    await wrapper.find('.confirm .btn--plain').trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(false)
    expect(Object.keys(study.records).length).toBe(before)
  })

  it('点「确定清空」后记录被清空并同步 localStorage', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    study.markUnknown(2)
    await flushPromises()
    expect(Object.keys(study.records).length).toBe(2)

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    await wrapper.find('.confirm .btn--danger').trigger('click')

    expect(Object.keys(study.records).length).toBe(0)
    const raw = localStorage.getItem(STORAGE_KEYS.RECORDS)
    expect(raw === null || raw === '{}').toBe(true)
  })

  it('没有收藏时「清空收藏」行禁用', async () => {
    const { wrapper } = await mountSettings()
    const row = rowByTitle(wrapper, '清空收藏')
    expect(row.attributes('disabled')).toBeDefined()
    await row.trigger('click')
    expect(wrapper.find('.confirm').exists()).toBe(false)
  })

  it('两个确认条不会同时展开', async () => {
    const { wrapper } = await mountSettings()
    study.markKnow(1)
    study.toggleFavorite(1)
    await flushPromises()

    await rowByTitle(wrapper, '清空学习记录').trigger('click')
    expect(wrapper.findAll('.confirm')).toHaveLength(1)

    await rowByTitle(wrapper, '清空收藏').trigger('click')
    expect(wrapper.findAll('.confirm')).toHaveLength(1)
    expect(wrapper.find('.confirm').text()).toContain('收藏')
  })
})
