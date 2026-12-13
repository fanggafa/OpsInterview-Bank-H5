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
 * ## 默认值就是作者本人，但**只在首次出现**
 *
 * localStorage 里完全没这份记录时，填好作者的格言 / 仓库 / 邮箱 ——
 * 这本来是个单人维护的题库，空着反而要用户自己去找。
 *
 * 一旦用户动过手（哪怕是删掉某一格），**删掉就是删掉**：
 * 该行在卡片上不渲染，而不是回填默认值。
 * 早先是「空值回默认」，于是想清掉格言的人怎么删都删不掉 ——
 * 删完失焦又变回那句古文，像在跟他较劲。
 * 空白 = 不显示，是用户对「这一行」最直接的表达。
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
  wechat: '123456789',
  qq: '123456789',
  email: 'fanggafa@163.com',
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
 * 首次出现才用默认值 —— 只有「完全没存过」才给作者资料。
 * 存过但某格是空串，说明是用户自己删的，必须尊重。
 */
function bootstrap(field, value, limit) {
  if (value === undefined) return DEFAULTS[field]
  return normalize(value, limit)
}

export const useProfileStore = defineStore('profile', () => {
  const stored = readJSON(STORAGE_KEYS.PROFILE, null, isValidProfile)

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
