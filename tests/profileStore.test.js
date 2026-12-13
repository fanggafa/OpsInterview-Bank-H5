import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  PROFILE_DEFAULTS,
  PROFILE_LIMITS,
  PROFILE_SCHEMA,
  isValidProfile,
  migrateProfile,
  useProfileStore,
} from '@/stores/profileStore'
import { STORAGE_KEYS } from '@/utils/constants'

/**
 * 个人资料 store：格言 / 名称 / 仓库 / 邮箱。
 *
 * 重点不在「能存能读」，而在三条容易写错的边界：
 * 1. **脏数据不能把整份资料带崩** —— localStorage 里可能是上个版本留下的、
 *    或被手改过的 JSON；校验不过要退回默认，而不是让卡片渲染出 undefined
 * 2. **空值回填默认** —— 输入框留空 = 恢复该行默认，不是存空字符串
 *    （存空的话卡片上那一行会变成空白，用户以为坏了）
 * 3. **超长截断** —— 复制一整段文章粘进格言，卡片会被撑到换三行
 */

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})

describe('profileStore · 默认值', () => {
  /**
   * 2026-12 改：微信 / QQ / 邮箱**默认留空**。
   *
   * 早先这三格填的是作者本人的号和邮箱，于是全新用户一打开「我的」，
   * 个人卡上就挂着别人的微信号和一串 123456789 —— 看着像这号是他的。
   * 格言和仓库是这个题库的自我介绍（本来就是作者的），
   * 联系方式却是「我的」，不该替访客预设。
   */
  it('首次打开：名称 / 格言 / 仓库有默认值，联系方式一律为空', () => {
    const p = useProfileStore()
    expect(p.name).toBe('fanggafa')
    expect(p.motto).toBe('独学而无友，则孤陋而寡闻')
    expect(p.repo).toBe('https://github.com/fanggafa/OpsInterview-Bank-H5')

    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    expect(p.email).toBe('')
    // 空着就不该在卡片上占一行
    expect(p.showWechat).toBe(false)
    expect(p.showQq).toBe(false)
    expect(p.showEmail).toBe(false)
  })

  it('微信 / QQ 与其他几格一样：填了就显示，删了就隐藏', () => {
    const p = useProfileStore()
    // 默认空 → 两面旗初始是灭的
    expect(p.showWechat).toBe(false)
    expect(p.showQq).toBe(false)

    p.setField('wechat', 'my_wechat')
    p.setField('qq', '88888888')
    expect(p.showWechat).toBe(true)
    expect(p.showQq).toBe(true)

    p.setField('wechat', '')
    p.setField('qq', '')
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    expect(p.showWechat).toBe(false)
    expect(p.showQq).toBe(false)
  })

  it('只有微信 / QQ 有值时，卡片不算「空资料」', () => {
    const p = useProfileStore()
    p.clear()
    expect(p.isEmpty).toBe(true)
    // 只剩微信号也该认为「资料填过东西」—— 否则卡片会提示「去填资料」
    p.setField('wechat', 'someone')
    expect(p.isEmpty).toBe(false)
  })

  it('repoLabel 取 URL 末两段，不把整条 URL 贴出来', () => {
    const p = useProfileStore()
    // 卡片上显示 `fanggafa/OpsInterview-Bank-H5` 而不是完整 https://...
    expect(p.repoLabel).toBe('fanggafa/OpsInterview-Bank-H5')
  })

  it('repoLabel 兼容 .git 后缀与非 GitHub 地址', () => {
    const p = useProfileStore()
    p.setField('repo', 'https://github.com/foo/bar.git')
    expect(p.repoLabel).toBe('foo/bar')

    p.setField('repo', 'https://gitlab.com/foo/bar')
    // 不是 GitHub 就退回去掉协议头的整条地址，总比空着强
    expect(p.repoLabel).toBe('gitlab.com/foo/bar')
  })

  it('emailValid 挡掉拼不成的地址', () => {
    const p = useProfileStore()
    // 默认是空串 —— 空着不算「合法邮箱」，本来也不该显示这一行
    expect(p.emailValid).toBe(false)

    p.setField('email', 'hi@foo.dev')
    expect(p.emailValid).toBe(true)

    p.setField('email', 'not-an-email')
    expect(p.emailValid).toBe(false)
  })
})

describe('profileStore · 编辑', () => {
  it('setField 改完立即反映到状态上', () => {
    const p = useProfileStore()
    p.setField('motto', '纸上得来终觉浅')
    expect(p.motto).toBe('纸上得来终觉浅')
  })

  it('setField 会去掉首尾空白', () => {
    const p = useProfileStore()
    p.setField('name', '  某位运维  ')
    expect(p.name).toBe('某位运维')
  })

  it('留空 / 纯空白 = 删掉这一格，不回填默认值', () => {
    const p = useProfileStore()
    p.setField('motto', '临时换一句')
    expect(p.motto).toBe('临时换一句')

    p.setField('motto', '   ')
    /**
     * 2026-12 改语义：留空 = **不显示这一行**，不是恢复默认。
     *
     * 早先是「空值回默认」，于是想清掉格言的人怎么删都删不掉 ——
     * 删完失焦又变回那句古文，像在跟他较劲。
     * 现在空就是空，卡片上该行直接不渲染（`showMotto` 为 false）。
     */
    expect(p.motto).toBe('')
    expect(p.showMotto).toBe(false)
  })

  it('名称是唯一例外：留空落回默认名（头像旁不能秃一块）', () => {
    const p = useProfileStore()
    p.setField('name', '')
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
  })

  it('showXxx 三面旗跟着内容走：删哪格就灭哪面', () => {
    const p = useProfileStore()
    // 默认：格言 / 仓库有值，邮箱为空
    expect(p.showMotto).toBe(true)
    expect(p.showRepo).toBe(true)
    expect(p.showEmail).toBe(false)

    p.setField('email', 'hi@foo.dev')
    expect(p.showEmail).toBe(true)

    p.setField('motto', '')
    p.setField('repo', '')
    p.setField('email', '')
    expect(p.showMotto).toBe(false)
    expect(p.showRepo).toBe(false)
    expect(p.showEmail).toBe(false)
  })

  it('邮箱格式不成立时也不显示那一行（点了打不开比不显示更糟）', () => {
    const p = useProfileStore()
    p.setField('email', 'not-an-email')
    expect(p.email).toBe('not-an-email')
    expect(p.showEmail).toBe(false)
  })

  it('超长输入被截断，不会把卡片撑破', () => {
    const p = useProfileStore()
    p.setField('motto', '长'.repeat(200))
    expect(p.motto).toHaveLength(PROFILE_LIMITS.motto)
  })

  it('未知字段被拒绝，不写入任何东西', () => {
    const p = useProfileStore()
    expect(p.setField('avatar', 'x')).toBe(false)
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
  })

  it('reset 把六项一起恢复默认（联系方式回空）', () => {
    const p = useProfileStore()
    p.setField('name', 'a')
    p.setField('motto', 'b')
    p.setField('repo', 'https://github.com/x/y')
    p.setField('email', 'a@b.co')
    p.setField('wechat', 'wx')
    p.setField('qq', '12345')

    p.reset()
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
    // 三格联系方式恢复成**空串**，不是填回作者的号
    expect(p.email).toBe('')
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    expect(p.showEmail).toBe(false)
    expect(p.showWechat).toBe(false)
    expect(p.showQq).toBe(false)
  })
})

describe('profileStore · 持久化与容错', () => {
  it('改完写进 localStorage（用独立的 PROFILE key）', () => {
    const p = useProfileStore()
    p.setField('motto', '存下来的一句')

    const raw = localStorage.getItem(STORAGE_KEYS.PROFILE)
    expect(raw).toBeTruthy()
    expect(JSON.parse(raw).motto).toBe('存下来的一句')
  })

  it('重新建 store 能读回上次的值', () => {
    useProfileStore().setField('name', '第二次打开')

    // 新的 pinia 实例 = 重新进入应用
    setActivePinia(createPinia())
    expect(useProfileStore().name).toBe('第二次打开')
  })

  it('资料与设置分开存，改资料不影响主题', () => {
    // 两者若共用一个 key，清主题就会顺手把格言抹掉
    expect(STORAGE_KEYS.PROFILE).not.toBe(STORAGE_KEYS.SETTINGS)
  })

  it('JSON 损坏时退回默认，不抛错', () => {
    localStorage.setItem(STORAGE_KEYS.PROFILE, '{ this is not json')
    // eslint-disable-next-line no-new
    expect(() => useProfileStore()).not.toThrow()
    expect(useProfileStore().motto).toBe(PROFILE_DEFAULTS.motto)
  })

  it('字段类型不对时退回默认', () => {
    localStorage.setItem(
      STORAGE_KEYS.PROFILE,
      JSON.stringify({ name: 123, motto: '合法的一句' }),
    )
    const p = useProfileStore()
    // 整份被判脏 → 全部回默认（不做「半份合并」，避免状态难以预测）
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
  })

  it('老版本只存了部分字段时，缺的用默认值补', () => {
    localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify({ motto: '只存了格言' }))
    const p = useProfileStore()
    expect(p.motto).toBe('只存了格言')
    // 缺的字段按新的默认值补 —— 联系方式补成空串，不是补回作者的号
    expect(p.email).toBe('')
    expect(p.wechat).toBe('')
    expect(p.name).toBe('fanggafa')
  })
})

describe('isValidProfile', () => {
  it('接受正常对象与缺字段的对象', () => {
    expect(isValidProfile(PROFILE_DEFAULTS)).toBe(true)
    expect(isValidProfile({ motto: 'x' })).toBe(true)
    expect(isValidProfile({})).toBe(true)
  })

  it('拒绝 null / 数组 / 字符串 / 类型不对的字段', () => {
    expect(isValidProfile(null)).toBe(false)
    expect(isValidProfile([])).toBe(false)
    expect(isValidProfile('x')).toBe(false)
    expect(isValidProfile({ name: 1 })).toBe(false)
    expect(isValidProfile({ email: {} })).toBe(false)
  })

  it('拒绝超长字段（被手改过的脏数据）', () => {
    expect(isValidProfile({ motto: 'x'.repeat(500) })).toBe(false)
  })
})

describe('profileStore · 存储不可用', () => {
  it('写不进去也不抛错（隐私模式）', () => {
    const p = useProfileStore()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => p.setField('motto', '存不进去的一句')).not.toThrow()
    // 内存里仍然生效，只是没落盘 —— 本次会话照样能用
    expect(p.motto).toBe('存不进去的一句')
    spy.mockRestore()
  })
})

describe('profileStore · 默认值只在「从没存过」时出现', () => {
  it('首次打开：格言 / 仓库是作者资料，联系方式为空', () => {
    const p = useProfileStore()
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
    expect(p.email).toBe('')
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
  })

  it('删光之后再打开，仍然是空的（不回填默认）', () => {
    const p = useProfileStore()
    p.setField('motto', '')
    p.setField('repo', '')
    p.setField('email', '')

    // 重新进应用
    setActivePinia(createPinia())
    const next = useProfileStore()
    expect(next.motto).toBe('')
    expect(next.repo).toBe('')
    expect(next.email).toBe('')
    // 存档里确实存了空串，而不是压根没这个 key（否则会被当成「从没存过」）
    expect(localStorage.getItem(STORAGE_KEYS.PROFILE)).toContain('"motto":""')
  })

  it('clear() 保留名称、清掉其余五项；reset() 六项全回默认', () => {
    const p = useProfileStore()
    // 先都填上，确认 clear 是真的清、reset 是真的回
    p.setField('motto', 'x')
    p.setField('repo', 'https://github.com/x/y')
    p.setField('email', 'a@b.co')
    p.setField('wechat', 'wx')
    p.setField('qq', '12345')

    p.clear()
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
    expect(p.motto).toBe('')
    expect(p.repo).toBe('')
    expect(p.email).toBe('')
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    expect(p.isEmpty).toBe(true)

    p.reset()
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
    // 联系方式恢复成空 —— 默认值本身就是空，reset 不会凭空造出号码
    expect(p.email).toBe('')
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    // 格言 / 仓库回来了，所以不再是「空资料」
    expect(p.isEmpty).toBe(false)
  })
})

/**
 * 老存档迁移（`PROFILE_SCHEMA`）。
 *
 * 这一组守的是「**光改默认值不够**」这件事：
 * `persist()` 把六格全写进 `oi_profile`，所以任何保存过资料的人，
 * 存档里都实实在在躺着 `wechat: '123456789'`。
 * 那些是存量数据、不是默认值 —— 默认值改了它们也不会变，
 * 于是老用户打开「我的」还是看到别人的微信号。
 */
describe('profileStore · 老存档迁移', () => {
  it('存档里是我们当初填的种子值 → 清成空串', () => {
    localStorage.setItem(
      STORAGE_KEYS.PROFILE,
      JSON.stringify({
        name: 'fanggafa',
        motto: '独学而无友，则孤陋而寡闻',
        wechat: '123456789',
        qq: '123456789',
        email: 'fanggafa@163.com',
        repo: 'https://github.com/fanggafa/OpsInterview-Bank-H5',
      }),
    )

    const p = useProfileStore()
    expect(p.wechat).toBe('')
    expect(p.qq).toBe('')
    expect(p.email).toBe('')
    expect(p.showWechat).toBe(false)
    expect(p.showQq).toBe(false)
    expect(p.showEmail).toBe(false)
    // 其余不动
    expect(p.motto).toBe('独学而无友，则孤陋而寡闻')
    expect(p.repo).toBe('https://github.com/fanggafa/OpsInterview-Bank-H5')
  })

  it('用户自己填的联系方式一个都不许删', () => {
    localStorage.setItem(
      STORAGE_KEYS.PROFILE,
      JSON.stringify({
        name: '某位运维',
        motto: '自己写的格言',
        // 全都不等于种子值 —— 全是用户自己填的
        wechat: 'my_real_wechat',
        qq: '88888888',
        email: 'me@example.com',
        repo: 'https://github.com/foo/bar',
      }),
    )

    const p = useProfileStore()
    expect(p.wechat).toBe('my_real_wechat')
    expect(p.qq).toBe('88888888')
    expect(p.email).toBe('me@example.com')
  })

  it('迁移只跑一次：用户后来自己把 QQ 填成 123456789 不会被再清掉', () => {
    // 先来一份老存档，触发迁移
    localStorage.setItem(
      STORAGE_KEYS.PROFILE,
      JSON.stringify({ wechat: '123456789', qq: '123456789', email: 'fanggafa@163.com' }),
    )
    useProfileStore()

    // 迁移动过之后，标记必须落盘
    const afterMigrate = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE))
    expect(afterMigrate.schema).toBe(PROFILE_SCHEMA)
    expect(afterMigrate.qq).toBe('')

    /**
     * 现在用户**主动**把 QQ 填成这个数。
     * 这是他的真实选择，重启后必须还在 ——
     * 否则迁移就成了「每次启动都偷改用户数据」。
     */
    const p1 = useProfileStore()
    p1.setField('qq', '123456789')

    setActivePinia(createPinia())
    const p2 = useProfileStore()
    expect(p2.qq).toBe('123456789')
  })

  it('已经是新版本存档就原样返回，不做任何改写', () => {
    const stored = { schema: PROFILE_SCHEMA, name: 'x', wechat: '123456789' }
    expect(migrateProfile(stored)).toBe(stored)
  })

  it('没存过（null）不因迁移而被写成「存过一份空的」', () => {
    // 从没存过：迁移不该写盘，否则「首次出现」的默认值语义就丢了
    useProfileStore()
    expect(localStorage.getItem(STORAGE_KEYS.PROFILE)).toBeNull()

    // 所以下一次打开仍然能拿到作者默认的格言 / 仓库
    setActivePinia(createPinia())
    const p = useProfileStore()
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
  })

  it('脏数据不会被迁移逻辑带崩', () => {
    localStorage.setItem(STORAGE_KEYS.PROFILE, '{ not json')
    expect(() => useProfileStore()).not.toThrow()
    expect(useProfileStore().motto).toBe(PROFILE_DEFAULTS.motto)

    // 非对象也直接放过，交给 isValidProfile 那层处理
    expect(migrateProfile(null)).toBeNull()
    expect(migrateProfile('x')).toBe('x')
    expect(migrateProfile([])).toEqual([])
  })
})
