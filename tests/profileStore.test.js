import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  PROFILE_DEFAULTS,
  PROFILE_LIMITS,
  isValidProfile,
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
  it('首次打开填好作者本人的资料', () => {
    const p = useProfileStore()
    expect(p.name).toBe('fanggafa')
    expect(p.motto).toBe('独学而无友，则孤陋而寡闻')
    expect(p.wechat).toBe('123456789')
    expect(p.qq).toBe('123456789')
    expect(p.email).toBe('fanggafa@163.com')
    expect(p.repo).toBe('https://github.com/fanggafa/OpsInterview-Bank-H5')
  })

  it('微信 / QQ 与其他几格一样：填了就显示，删了就隐藏', () => {
    const p = useProfileStore()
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
    expect(p.showMotto).toBe(true)
    expect(p.showRepo).toBe(true)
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

  it('reset 把四项一起恢复默认', () => {
    const p = useProfileStore()
    p.setField('name', 'a')
    p.setField('motto', 'b')
    p.setField('repo', 'https://github.com/x/y')
    p.setField('email', 'a@b.co')

    p.reset()
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
    expect(p.email).toBe(PROFILE_DEFAULTS.email)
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
    expect(p.email).toBe(PROFILE_DEFAULTS.email)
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
  it('首次打开：四项都是作者资料', () => {
    const p = useProfileStore()
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.repo).toBe(PROFILE_DEFAULTS.repo)
    expect(p.email).toBe(PROFILE_DEFAULTS.email)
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

  it('clear() 保留名称、清掉其余三项；reset() 四项全回默认', () => {
    const p = useProfileStore()
    p.clear()
    expect(p.name).toBe(PROFILE_DEFAULTS.name)
    expect(p.motto).toBe('')
    expect(p.repo).toBe('')
    expect(p.email).toBe('')
    expect(p.isEmpty).toBe(true)

    p.reset()
    expect(p.motto).toBe(PROFILE_DEFAULTS.motto)
    expect(p.isEmpty).toBe(false)
  })
})
