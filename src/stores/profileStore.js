import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { STORAGE_KEYS } from '@/utils/constants'
import { readJSON, writeJSON } from '@/utils/storage'
import { REPO_LINKS } from '@/utils/version'

/**
 * 个人资料：名称 + 格言 + 联系方式。
 *
 * ## 为什么要单独一个 store
 *
 * 这些字段有两个消费方：个人卡（只读展示）和个人资料页（编辑）。
 * 若让 `MeView` 自己持有，`/profile` 改完回到卡片就得靠路由刷新
 * 或事件总线同步 —— 一个 store 就够了。
 *
 * 与 `settingsStore` 分开放：那边是「应用怎么工作」（主题、默认题型），
 * 这边是「我是谁」，重置设置不该把格言一起清掉。
 *
 * ## 默认值：名称 / 格言 / 仓库给作者本人，联系方式一律留空
 *
 * 微信 / QQ / 邮箱**默认是空串**（2026-12 改）。
 * 早先这三格填的是作者本人的号，于是全新用户一打开「我的」，
 * 个人卡上就挂着别人的微信号和一串 123456789 —— 看着像这号是他的。
 * 联系方式跟「皮肤」不同：格言和仓库是这个题库的自我介绍，
 * 而微信号是**我的**，不是每个访客的。所以宁愿空着、那几行不显示，
 * 等他自己去资料页填。
 *
 * 一旦用户动过手（哪怕是删掉某一格），**删掉就是删掉**：
 * 该行在卡片上不渲染，而不是回填默认值。
 * 早先是「空值回默认」，于是想清掉格言的人怎么删都删不掉 ——
 * 删完失焦又变回那句古文，像在跟他较劲。
 * 空白 = 不显示，是用户对「这一行」最直接的表达。
 *
 * ## 老存档要迁移一次，光改默认值不够
 *
 * 只改 `DEFAULTS` 是个**看起来对、实际没效果**的改法：
 * `persist()` 会把六格全写进 `oi_profile`，所以任何曾经点过「保存」
 * （甚至只是碰过任一格）的人，存档里都实实在在躺着
 * `wechat: '123456789'`、`email: 'fanggafa@163.com'`。
 * 那些是**存量数据**，不是默认值 —— 默认值变了它们也不会变。
 *
 * 于是加一次性的 `PROFILE_SCHEMA` 迁移：存档没有版本标记（或低于当前版本）时，
 * 把**恰好等于老作者种子值**的三格清成空串，再写回带版本标记的存档。
 * 只认精确相等的种子值 —— 用户自己填的微信号不会被误删。
 *
 * 迁移跑完一次就打上标记，不会每次启动都扫：否则用户以后真把
 * QQ 填成 `123456789`，下次打开又被清掉，那成了另一个 bug。
 */

/** 格子里的字符串上限。格言要能放下一整句古文，链接要放得下长 URL */
export const PROFILE_LIMITS = {
  motto: 40,
  name: 20,
  link: 200,
  email: 60,
  wechat: 30,
  qq: 20,
}

const DEFAULTS = {
  name: 'fanggafa',
  motto: '独学而无友，则孤陋而寡闻',
  // 联系方式默认留空：微信号 / QQ 号是「我的」，不是每个访客的。
  // 填上作者的号，新用户会以为那是自己的账号。
  wechat: '',
  qq: '',
  email: '',
  repo: 'https://github.com/fanggafa/OpsInterview-Bank-H5',
}

/** 空资料的形状：用户把所有能删的都删了 */
const EMPTY = { name: 'fanggafa', motto: '', wechat: '', qq: '', email: '', repo: '' }

/**
 * 校验：只关心「是不是对象、每个字段是不是字符串且不超长」。
 *
 * 不校验 URL / 邮箱格式 —— 这里的值只用于 `href`，而 `mailto:` 拼错
 * 最多是点不开，没必要为此把整份资料判成脏数据丢掉。
 */
export function isValidProfile(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  for (const key of Object.keys(DEFAULTS)) {
    const val = v[key]
    if (val === undefined) continue // 老版本只存了部分字段，缺的用默认值补
    if (typeof val !== 'string') return false
    if (val.length > 400) return false
  }
  return true
}

/** 去掉首尾空白、超长截断；空串**原样保留**（= 不显示这一行） */
function normalize(value, limit) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, limit)
}

/**
 * 存档结构版本。没有这个字段 = 版本 0（本项目最初那批存档）。
 *
 * 只在**结构或种子值发生不兼容变化**时才递增：
 * 加一个字段不算（缺字段的补默认值就够了），
 * 但如果某个默认值从「替用户填好的值」变成「空」，
 * 存量存档里那个值就成了一笔错账，必须迁移。
 */
export const PROFILE_SCHEMA = 1

/**
 * 老版本替用户填进去的「作者种子值」。
 *
 * 迁移只认**精确相等**：这些是我们的值，不是用户的。
 * 用户自己真填了 `123456789` 也不会被误删 —— 前提是迁移**只跑一次**，
 * 迁移完立刻打上 `PROFILE_SCHEMA` 标记，之后永不再扫。
 * 不加这层保护的话，用户以后把 QQ 填成 `123456789`，
 * 下次打开又被清空，就成了另一个更烦人的 bug。
 */
const LEGACY_SEEDS = {
  wechat: '123456789',
  qq: '123456789',
  email: 'fanggafa@163.com',
}

/**
 * 把老存档里「我们替他填的」联系方式清成空串。
 *
 * 为什么必须有这一步：`persist()` 把六格全写进 `oi_profile`，
 * 所以任何曾经保存过资料的人，存档里都实实在在躺着
 * `wechat: '123456789'`。光把 `DEFAULTS` 改成空串，
 * 只对「从没存过」的人生效 —— 老用户看到的还是别人的微信号。
 *
 * 返回迁移后的对象（不写盘，由调用方决定），已是最新版本则原样返回。
 */
export function migrateProfile(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return stored
  // 已经是新版：一个字节都不动
  if (stored.schema >= PROFILE_SCHEMA) return stored

  const next = { ...stored }
  for (const [field, seed] of Object.entries(LEGACY_SEEDS)) {
    // 只清「恰好等于我们的种子值」的那格；用户自己填的留着
    if (next[field] === seed) next[field] = ''
  }
  next.schema = PROFILE_SCHEMA
  return next
}

/**
 * 首次出现才用默认值 —— 只有「完全没存过」才给作者资料。
 * 存过但某格是空串，说明是用户自己删的，必须尊重。
 */
function bootstrap(field, value, limit) {
  if (value === undefined) return DEFAULTS[field]
  return normalize(value, limit)
}

export const useProfileStore = defineStore('profile', () => {
  /**
   * 读存档 → **先过一遍迁移** → 再喂给各字段。
   *
   * 顺序不能反：迁移的职责就是把存档里那笔「我们替他填的号」清掉，
   * 放在 `bootstrap` 之后就白做了（旧值已经被读进 ref 了）。
   * 迁移结果**立即落盘**，这样标记写进去，下次启动不再重复扫。
   */
  const raw = readJSON(STORAGE_KEYS.PROFILE, null, isValidProfile)
  const stored = migrateProfile(raw)
  if (stored !== raw && stored) {
    // 只在真的发生迁移时写一次盘；`null`（从没存过）不写，
    // 否则「从没存过」会被提前固化成「存过一份空的」
    writeJSON(STORAGE_KEYS.PROFILE, stored)
  }

  const name = ref(bootstrap('name', stored?.name, PROFILE_LIMITS.name))
  const motto = ref(bootstrap('motto', stored?.motto, PROFILE_LIMITS.motto))
  const wechat = ref(bootstrap('wechat', stored?.wechat, PROFILE_LIMITS.wechat))
  const qq = ref(bootstrap('qq', stored?.qq, PROFILE_LIMITS.qq))
  const email = ref(bootstrap('email', stored?.email, PROFILE_LIMITS.email))
  const repo = ref(bootstrap('repo', stored?.repo, PROFILE_LIMITS.link))

  /** 仓库的显示名：`fanggafa/OpsInterview-Bank-H5`，取 URL 末两段 */
  const repoLabel = computed(() => {
    const url = repo.value.replace(/\/+$/, '')
    if (!url) return ''
    const m = url.match(/github\.com\/([^/]+\/[^/]+)/i)
    if (m) return m[1].replace(/\.git$/, '')
    // 不是 GitHub 就整条显示，总比空着强
    return url.replace(/^https?:\/\//, '')
  })

  /** 邮箱是否像样：至少有个 @ 和点，拼不成 `mailto:` 就不出这一行 */
  const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value))

  /** 卡片上到底该渲染哪几行 —— 空的不渲染，模板直接 v-if 这几面旗 */
  const showMotto = computed(() => motto.value.length > 0)
  const showWechat = computed(() => wechat.value.length > 0)
  const showQq = computed(() => qq.value.length > 0)
  const showRepo = computed(() => repo.value.length > 0)
  const showEmail = computed(() => emailValid.value)

  /** 是否已经是「空资料」（可隐藏的项都没填），用于资料页提示 */
  const isEmpty = computed(
    () => !motto.value && !wechat.value && !qq.value && !email.value && !repo.value
  )

  function persist() {
    writeJSON(STORAGE_KEYS.PROFILE, {
      schema: PROFILE_SCHEMA,
      name: name.value,
      motto: motto.value,
      wechat: wechat.value,
      qq: qq.value,
      email: email.value,
      repo: repo.value,
    })
  }

  /**
   * 保存一格。**空值 = 不显示这一行**，不回填默认值。
   *
   * 名称是唯一的例外：它没有「隐藏」的语义（头像旁边总得有个名字），
   * 空着就落回默认名字，否则卡片头部会秃一块。
   */
  function setField(field, value) {
    if (!(field in DEFAULTS)) return false
    const limit = PROFILE_LIMITS[field === 'repo' ? 'link' : field] ?? 200
    let next = normalize(value, limit)
    if (field === 'name' && !next) next = DEFAULTS.name

    if (field === 'name') name.value = next
    else if (field === 'motto') motto.value = next
    else if (field === 'wechat') wechat.value = next
    else if (field === 'qq') qq.value = next
    else if (field === 'email') email.value = next
    else if (field === 'repo') repo.value = next
    persist()
    return true
  }

  /** 全部恢复默认（资料页「恢复默认」按钮） */
  function reset() {
    name.value = DEFAULTS.name
    motto.value = DEFAULTS.motto
    wechat.value = DEFAULTS.wechat
    qq.value = DEFAULTS.qq
    email.value = DEFAULTS.email
    repo.value = DEFAULTS.repo
    persist()
  }

  /** 全部清空（只留名称）—— 资料页「清空资料」按钮 */
  function clear() {
    name.value = EMPTY.name
    motto.value = EMPTY.motto
    wechat.value = EMPTY.wechat
    qq.value = EMPTY.qq
    email.value = EMPTY.email
    repo.value = EMPTY.repo
    persist()
  }

  return {
    name,
    motto,
    wechat,
    qq,
    email,
    repo,
    repoLabel,
    emailValid,
    showMotto,
    showWechat,
    showQq,
    showRepo,
    showEmail,
    isEmpty,
    setField,
    reset,
    clear,
  }
})

/** 供测试与资料页展示用 */
export const PROFILE_DEFAULTS = DEFAULTS

/** 项目自己的仓库地址（资料被清空时提示「原链接」用） */
export const OFFICIAL_REPO = REPO_LINKS.home
