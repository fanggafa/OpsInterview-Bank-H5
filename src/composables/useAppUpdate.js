/**
 * 应用更新：**唯一的更新入口**。
 *
 * ## 为什么合并成一个
 *
 * 这里原本是两个 composable —— `usePwaUpdate`（管 SW 生命周期）和
 * `useVersionCheck`（管远端 sha 探针），设置页用 `||` 把两边的结论拼起来。
 * 对用户来说这只是「检查更新」一件小事，却是两套互不知情的状态机，
 * 于是出现了几个很难受的表现：
 *
 * - **一直卡在「正在检查…」**：探针 `fetch` 没有超时，弱网下请求悬着，
 *   界面就永久禁用。实测（playwright 拦掉 version.json）到 25 秒仍在转。
 * - **失败被说成「已是最新」**：`checkUpdate()` 把断网、超时、SW 不支持
 *   全都归为「最新」（旧代码是一句 `catch` 里直接返回 latest），
 *   用户无从判断刚才那次到底成没成。
 * - **点「更新」没有反馈**：弹窗走 `applyUpdate()`（亮加载层），
 *   而设置页在 SW 未就绪时走裸 `window.location.reload()` —— 没有加载层、
 *   没有转圈，用户看到的就是「闪一下，还是旧版本」。
 * - **用 800ms 猜 SW 有没有就绪**：`await sleep(800)` 短了误报「已是最新」，
 *   长了白等。这不是信号，是赌博。
 *
 * 合并后只有一份真相：探针与 SW 都服务于同一个问题
 * 「用户手上这份是不是旧的、能不能现在就换掉」。
 *
 * ## 三层状态，各司其职
 *
 * | 状态 | 来源 | 用途 |
 * |---|---|---|
 * | `remoteState` | `data/version.json` 的 sha 比对 | 服务器上有没有更新（不依赖 SW） |
 * | `needRefresh` | SW 进入 waiting | 新版本**已经下载好**，可以立即接管 |
 * | `updating` | 用户点了更新 | 加载层，跨刷新存活 |
 *
 * ## 超时是必须的
 *
 * `fetch` 没有内建超时。移动端切网、弱信号、CDN 挂住时，请求会悬到浏览器
 * 自己的超时（可能几分钟）。用户在「检查更新」上等 3 秒没反应就会以为卡死。
 * 所以探针用 `AbortController` 硬性掐断，并**把失败原因如实带回**。
 *
 * 注意：自动轮询（5 分钟一次）失败时**必须静默** —— 离线是常态，
 * 把「拿不到」当「有新版」会天天骚扰用户。但用户**主动点**的那次必须说真话，
 * 这两者由返回值区分，而不是由同一个状态位兼任。
 */
import { ref } from 'vue'
import { APP_SHA } from '@/utils/version'

// ---------------------------------------------------------------- 常量

/**
 * 检查间隔：5 分钟。
 *
 * 旧方案每小时一次，用户发版后要等一小时才知道；而「永久停在旧题库」
 * 的那批用户一小时里可能早就关掉 App 了，于是永远等不到那次检查。
 * 5 分钟对流量几乎没有影响（一个 <200 字节的 JSON）。
 */
export const CHECK_INTERVAL = 5 * 60 * 1000

/**
 * 探针超时。
 *
 * 8 秒是「比用户耐心长一点、比浏览器超时短很多」的折中：
 * 正常网络下这个请求 <100ms 就回来了，8 秒还没回来一定是出了问题。
 */
export const PROBE_TIMEOUT = 8000

/**
 * 等 SW 装好的上限。
 *
 * `reg.update()` 之后新 worker 要下载、安装；这个等待是**真实信号**
 * （监听 `updatefound` 与 `statechange`），不是 sleep 猜测。
 * 外壳约 1.6 MB，慢网下可能十几秒，所以给 20 秒；
 * 超时后如实告诉用户「下载中，稍后再试」，而不是假装已是最新。
 */
export const SW_INSTALL_TIMEOUT = 20000

/**
 * `reg.update()` 本身的上限 —— **必须有，否则整个检查会永久挂住**。
 *
 * ## 2026-12 线上真实故障（第三次「手动更新没反应」）
 *
 * 实测线上：`reg.update()` 返回的 Promise **永远不 resolve**
 * （连测 3 次，8 秒 / 15 秒都等不到；同一时刻 `reg.installing`
 * 一直停在 `'installing'`，precache 只装到 75/425 条就卡住）。
 *
 * 而 `checkUpdate()` 里是 `await reg.update()` —— 没有超时保护。
 * 一旦它挂住：
 * 1. `checkPhase` 永远停在 `'checking'`
 * 2. `busy` 恒为 true → 按钮永久 `disabled`
 * 3. 用户看到的就是「点了更新毫无反应」，且**重进页面也一样**
 *    （卡死的 installer 会一直跟着这个 registration）
 *
 * 最关键的对照：`unregister()` 后重新 `register()`，**2 秒就装好了**。
 * 说明卡死状态是可以靠注销打断的 —— 这正是 `hardReset()` 能救回来的原因。
 *
 * 6 秒的取法：正常情况下 `update()` 只发一个 sw.js 请求（线上实测 140ms），
 * 6 秒还没回来一定是卡住了，没必要再让用户等。
 */
export const UPDATE_CALL_TIMEOUT = 6000

/** 加载层最短展示时长：太短会闪一下，反而显得卡 */
const MIN_SHOW_MS = 900
/**
 * 加载层最长展示时长：兜底，避免异常时永远转圈。
 *
 * ⚠️ 必须**大于** `APPLY_INSTALL_TIMEOUT`，否则「还在装」的时候
 * 加载层就先超时消失了，用户会看到「转圈 → 消失 → 版本没变」。
 * 线上 precache 8.2 MB，手机装完普遍 15~30 秒，所以给了 35 秒
 * （比 25 秒的安装上限还多 10 秒余量，留给接管与重载）。
 */
const MAX_SHOW_MS = 35000

/**
 * 「点更新」后等新 SW 装好的上限。
 *
 * 比 `SW_INSTALL_TIMEOUT`（20 秒）短，因为用户已经盯着全屏加载层了，
 * 不该无限等；但**不能短到装不完**。
 *
 * ## 2026-12 线上事故：原来是 8000，太短了
 *
 * 原来这个值是按「外壳约 1.6 MB」估的。但实际 precache 是
 * **425 个条目 / 约 8.2 MB**（含题库索引、图标、CSS 等），
 * 手机 4G 下装完普遍要 15~30 秒。于是：
 *
 * 1. 8 秒一到 → `waitForInstall` 返回 `'timeout'`
 * 2. 走兜底 `hardReset()` → 注销 SW + 清空缓存
 * 3. **正在进行的安装被直接打死**，reload 后版本当然没变
 *
 * 用户的现象就是「点了更新，转一会儿回到原页面，版本没变」。
 * 现在给 25 秒（略低于 `SW_INSTALL_TIMEOUT`，点更新反而更宽松 ——
 * 因为此时用户已经明确表达了「我要更新」的意图，值得多等）。
 *
 * 注意 `waitForInstall` 会复用**已经存在**的 `reg.installing`，
 * 不会因为这次重试而重启下载；等待的只是「同一份安装装完」。
 */
export const APPLY_INSTALL_TIMEOUT = 25000

const UPDATING_KEY = 'oi_pwa_updating'

/**
 * 「这次更新应该把我带到哪个版本」的凭据。
 *
 * ## 2026-12 真实故障（第四次「手动更新没反应」）
 *
 * 用户点「更新」→ 加载层转完 → **版本号纹丝不动**（v1.49.0 还是 v1.49.0）。
 * 而整条 `applyUpdate()` 流程里，**没有任何一处验证过更新是否真的生效**：
 * 它只管「尽力让新 SW 接管 → reload」，然后就把页面交还给用户，
 * 至于 reload 之后拿到的是新外壳还是旧外壳，**代码从不检查**。
 *
 * 于是所有失败方式（接管没发生、导航被旧 SW 拦回旧 precache、
 * reload 撞上 HTTP 缓存）都收敛成同一个用户体验：
 * 转了一圈，什么也没变，且**没有任何交代**。
 *
 * 修法是把「意图」落盘：发起更新时记下「我要从哪个 sha 去哪个 sha」，
 * 重载后第一件事就是拿实际加载到的 `APP_SHA` 对照。
 *   - 变了 → 更新确实生效，清掉凭据
 *   - 没变 → 更新**失败**，此时才有资格做补救（而不是假装成功）
 */
const UPDATE_GUARD_KEY = 'oi_pwa_guard'
/** 凭据有效期：超过它就不再归因于「刚才那次更新」 */
const GUARD_TTL = 5 * 60 * 1000
/** 自动补救次数上限：换 URL 绕过缓存只值得试一次 */
const GUARD_MAX_RETRY = 1

// ---------------------------------------------------------------- 单例

/** 全局共享：多个组件同时使用时只注册一次 SW、只起一个定时器 */
let shared = null

export function useAppUpdate() {
  if (shared) return shared

  // ------------------------------------------------------------ 状态

  /** 远端探测结果：'latest' | 'stale' | 'unknown' */
  const remoteState = ref('unknown')
  /** 服务器上的版本信息（拿到才有值） */
  const remoteInfo = ref(null)

  /** 新版本已下载好、等待接管（SW 进入 waiting） */
  const needRefresh = ref(false)
  const offlineReady = ref(false)
  /** 用户选了「稍后」→ 本次会话不再提示 */
  const dismissed = ref(false)

  /** 加载层（跨刷新存活） */
  const updating = ref(false)
  let updatingSince = 0

  /**
   * 手动检查的阶段性状态，供设置页直接渲染。
   *
   * `'idle' | 'checking' | 'downloading' | 'ready' | 'uptodate' | 'unsupported' | 'failed'`
   *
   * 分出 `downloading` 是关键：从「发现服务器上有新版」到「新版本下载完、
   * 可以点更新」中间有一段几秒到十几秒的真空期。旧实现在这段真空里
   * 什么都不显示，用户以为点坏了。
   *
   * **分出 `uptodate` 也是必要的**（2026-12 用户反馈「手动更新只检测没啥
   * 别的反应，甚至新版本都不显示是否获取到了」）：早先「检查完、已是最新」
   * 直接回到 `'idle'`，于是副标题又变回「自动检查已开启，也可手动检查」——
   * 和**点之前一模一样**。用户盯着看了半天，界面上没有任何变化，
   * 自然认为「点了没反应」。
   *
   * 检查完就该有个交代：要么「有新版本」，要么「已是最新」。
   * 沉默不是中性的，它会被读成「坏了」。
   */
  const checkPhase = ref('idle')
  /** 失败原因（人话），成功时为空 */
  const checkError = ref('')

  /**
   * 上一次「点更新」**最终没有生效**（重载后 sha 没变）。
   *
   * 与 `checkError` 分开：`checkError` 描述「检查/下载」阶段的失败，
   * 而这个标记来自**重载之后**的校验结果，说明「你以为更新了，其实没更新」。
   * 这是此前完全不存在的信息 —— 以前更新失败是彻底无声的。
   */
  const updateFailed = ref(false)

  let updateSW = null
  let regRef = null
  let killWatch = null
  let probeTimer = null
  let started = false
  /**
   * 是否正在做「更新失败后的硬重置」。
   *
   * 置位期间禁止 `register()` 把 SW 重新装回去 ——
   * 否则那次「绕过缓存」的导航又会落回旧 SW 的旧 precache。
   * 详见 `register()` 里的说明与实测记录。
   */
  let resetting = false

  // ------------------------------------------------------------ 加载层

  /** 读回「上次是否点了更新」（刷新后继续展示加载层） */
  function restoreUpdatingFlag() {
    if (typeof sessionStorage === 'undefined') return false
    try {
      const raw = sessionStorage.getItem(UPDATING_KEY)
      if (!raw) return false
      const at = Number(raw)
      // 超过 2 分钟的标记视为失效（用户可能中途关掉了页面）
      if (!Number.isFinite(at) || Date.now() - at > 2 * 60 * 1000) {
        sessionStorage.removeItem(UPDATING_KEY)
        return false
      }
      updatingSince = at
      updating.value = true
      return true
    } catch {
      return false
    }
  }

  /** 结束更新态（加载层淡出） */
  function finishUpdating() {
    updating.value = false
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.removeItem(UPDATING_KEY)
      } catch {
        /* 存储不可用时忽略 */
      }
    }
  }

  /** 应用就绪后调用：确保加载层至少停留 `MIN_SHOW_MS`，避免一闪而过 */
  function markReady() {
    if (!updating.value) return
    const shown = Date.now() - (updatingSince || Date.now())
    const wait = Math.max(0, MIN_SHOW_MS - shown)
    setTimeout(finishUpdating, wait)
  }

  /**
   * 记下「这次更新想改到哪个版本」，供重载后校验。
   *
   * @param {string} [targetSha] 远端 sha；拿不到就不写目标，只记原版本
   */
  function writeUpdateGuard(targetSha) {
    if (typeof sessionStorage === 'undefined') return
    try {
      sessionStorage.setItem(
        UPDATE_GUARD_KEY,
        JSON.stringify({
          from: APP_SHA,
          to: targetSha || '',
          at: Date.now(),
          retried: 0,
        }),
      )
    } catch {
      /* 存储不可用时忽略：本次会话退化为「不做校验」 */
    }
  }

  /** 读回更新凭据；过期或损坏返回 null */
  function readUpdateGuard() {
    if (typeof sessionStorage === 'undefined') return null
    try {
      const raw = sessionStorage.getItem(UPDATE_GUARD_KEY)
      if (!raw) return null
      const g = JSON.parse(raw)
      if (!g || typeof g.at !== 'number') return null
      if (Date.now() - g.at > GUARD_TTL) {
        sessionStorage.removeItem(UPDATE_GUARD_KEY)
        return null
      }
      return g
    } catch {
      return null
    }
  }

  /** 清掉更新凭据 */
  function clearUpdateGuard() {
    if (typeof sessionStorage === 'undefined') return
    try {
      sessionStorage.removeItem(UPDATE_GUARD_KEY)
    } catch {
      /* 忽略 */
    }
  }

  /**
   * 校验「刚才那次更新到底成没成」——**这是整条流程此前完全缺失的一环**。
   *
   * 必须在应用启动、`APP_SHA` 可用之后立刻调用。
   *
   * 三种结局：
   *  1. 没有凭据 → 用户不是从「点更新」过来的，什么都不做
   *  2. sha 变了 → 成功，清凭据（正常收尾）
   *  3. sha 没变 → **更新失败**。此时才做一次真正的绕过缓存的补救：
   *     给 URL 加 `?v=<时间戳>` 重新导航。
   *
   * 为什么第 3 步要换 URL 而不是再 `reload()`：实测（无 SW 干扰的纯净
   * 环境）证明 `location.reload()` 本身会回源，所以问题不在纯 HTTP 缓存；
   * 真正的坑是**旧 SW 仍控制页面时，导航请求会被它从 precache 里
   * 直接返回旧 `index.html`（实测回源 0 次）**。换一个 URL 是唯一
   * 能让导航必然重新走网络、且不依赖 SW 状态的手段。
   *
   * 只补一次（`GUARD_MAX_RETRY`）：如果连绕过缓存都还是旧版，
   * 说明不是客户端能自愈的问题，继续循环只会让用户更困惑。
   *
   * @returns {'none'|'landed'|'failed'|'retried'}
   */
  function verifyUpdateLanded() {
    const g = readUpdateGuard()
    if (!g) return 'none'

    /**
     * 目标 sha 就是原 sha → 本来就「没有更新可装」，
     * 这不是失败，不能把它算进补救流程（否则会白白多做一次导航）。
     */
    if (g.to && g.from && g.to === g.from) {
      clearUpdateGuard()
      return 'none'
    }

    // 版本没变 → 先排除「凭据本来就是当前版本」的退化情况
    if (g.from && g.from === APP_SHA) {
      /**
       * `from === APP_SHA` 说明**页面根本没换过**。
       * 这有两种可能：更新失败，或凭据来自一次未完成的重载。
       * 用 retried 计数区分：还没补救过就补救一次，补救过就认输。
       */
      if (g.retried >= GUARD_MAX_RETRY) {
        clearUpdateGuard()
        updateFailed.value = true
        return 'failed'
      }
      g.retried += 1
      if (typeof sessionStorage !== 'undefined') {
        try {
          sessionStorage.setItem(UPDATE_GUARD_KEY, JSON.stringify(g))
        } catch {
          /* 忽略 */
        }
      }
      /**
       * 补救期间继续保持加载层：否则用户会看到
       * 「加载层消失 → 页面又跳一下」的二次困惑。
       */
      updatingSince = Date.now()
      updating.value = true
      armUpdatingTimeout()

      /**
       * 置位 `resetting` **必须在 `hardReset()` 之前**：
       * `register()` 是异步的，它的回调可能就在这几毫秒里落地。
       */
      resetting = true
      /**
       * 安全阀：万一那个 `replace()` 因为任何原因没走成（被拦截、
       * 用户手快关掉标签），`resetting` 不能永久为真 ——
       * 否则本次会话再也不会注册 SW，离线能力白白丢掉。
       */
      setTimeout(() => {
        resetting = false
      }, 10000)

      hardReset()
        .catch(() => {})
        .finally(() => {
          if (typeof window === 'undefined') return
          /**
           * 换 URL 而不是 reload：见本函数注释。
           * hash 路由下 `?v=` 位于 `#` 之前，仍是同一个路由，不会丢页面。
           */
          const u = new URL(window.location.href)
          u.searchParams.set('v', String(Date.now()))
          window.location.replace(u.toString())
        })
      return 'retried'
    }

    // sha 变了（或首次记录时没有 from）→ 更新确实生效
    clearUpdateGuard()
    return 'landed'
  }

  /**
   * 硬重置：注销 SW + 清空所有 Cache Storage，然后重载。
   *
   * ## 为什么裸 `location.reload()` 不够（2026-12 真实故障）
   *
   * 页面被旧 SW 控制时，**导航请求会被旧 SW 拦截**：
   * 它从 precache 里取那份旧的 `index.html` 返回，页面于是又加载回
   * 旧的 `index-xxxx.js`。重载一百次，版本号都不会变。
   *
   * 实测（子路径 + hash 路由，模拟线上 Pages）：
   *
   * | 做法 | 结果 |
   * |---|---|
   * | `location.reload()` | 仍是旧 bundle `index-Bsu3Cglq.js` |
   * | 注销 SW + 清 cache + reload | 新 bundle `index-CCYqgFJv.js` ✅ |
   *
   * 所以「装不上新 SW」时唯一诚实的兜底是**先解除旧 SW 的拦截**，
   * 让下一次加载真的走网络。代价是失去离线能力，但重新注册会在
   * 本次加载后立刻发生（`register()` 在应用启动时执行），
   * 用户不会察觉。
   *
   * @returns {Promise<boolean>} 是否成功做了清理（失败时调用方仍应 reload）
   */
  async function hardReset() {
    let cleaned = false
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(regs.map((r) => r.unregister()))
        cleaned = true
      }
    } catch {
      /* 注销失败不阻断：接着清缓存 */
    }
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        // 全清：precache 与 answers-shards 都要走，否则旧索引还会被读回来
        await Promise.all(keys.map((k) => caches.delete(k)))
        cleaned = true
      }
    } catch {
      /* 缓存 API 不可用时忽略 */
    }
    return cleaned
  }

  /**
   * 兜底：无论如何不超过 `MAX_SHOW_MS`，到点**强制刷新**而不是干等着。
   *
   * 早先这里只是 `finishUpdating()` —— 转圈转满 12 秒然后加载层消失，
   * 页面还是原来那个。用户点了「更新」，得到的却是「什么也没发生」，
   * 这正是被反馈的「假转圈」。
   *
   * 后来改成到点 `location.reload()`，但**这仍然是错的**：
   * 旧 SW 仍控制页面时，reload 会把旧的 `index.html` 再从 precache
   * 返回一遍（详见 `hardReset()` 的说明与实测表）。
   *
   * 现在改成硬重置 —— 真的能把用户带到新版本。
   */
  function armUpdatingTimeout() {
    if (!updating.value) return
    setTimeout(() => {
      if (!updating.value) return
      /**
       * reload 之后新页面会重新走 `restoreUpdatingFlag()`；
       * 这里先把标记清掉，避免刷新后加载层又被读回来、
       * 用户陷入「刷新 → 转圈 → 再刷新」的死循环。
       */
      finishUpdating()
      if (typeof window === 'undefined') return
      hardReset()
        .catch(() => {})
        .finally(() => window.location.reload())
    }, MAX_SHOW_MS)
  }

  // ------------------------------------------------------------ 远端探针

  /**
   * 探测一次远端版本，并把**失败原因**如实带回。
   *
   * @returns {Promise<{ outcome: 'stale'|'latest'|'unsupported'|'timeout'|'offline'|'bad', info?: object }>}
   */
  async function probe() {
    // 本地开发（无 git 信息）不参与判断，否则永远显示「有新版本」
    if (!APP_SHA || APP_SHA === 'unknown' || APP_SHA === 'dev') {
      return { outcome: 'unsupported' }
    }

    /**
     * `AbortController` 是这里唯一可靠的超时手段 ——
     * `fetch` 自己没有 timeout 选项，`Promise.race` 只放弃等待、
     * 请求仍在后台挂着（连接不释放）。
     */
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = ctrl ? setTimeout(() => ctrl.abort(), PROBE_TIMEOUT) : null

    try {
      const base = import.meta.env.BASE_URL || '/'
      const res = await fetch(`${base}data/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
      })
      if (!res.ok) return { outcome: 'bad' }
      const info = await res.json()
      if (!info || typeof info.sha !== 'string') return { outcome: 'bad' }

      remoteInfo.value = info
      const fresh = info.sha === APP_SHA
      remoteState.value = fresh ? 'latest' : 'stale'
      return { outcome: fresh ? 'latest' : 'stale', info }
    } catch (e) {
      /**
       * 区分「超时/断网」与「文件不对」，但**两种都不升级成 stale** ——
       * `remoteState` 保持 unknown，自动轮询据此静默。
       */
      const aborted = e && (e.name === 'AbortError' || e.name === 'TimeoutError')
      return { outcome: aborted ? 'timeout' : 'offline' }
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  /** 启动周期探测（幂等） */
  function startWatching() {
    if (started) return
    started = true
    // 首次探测失败静默（离线启动是常态）
    probe().catch(() => {})
    probeTimer = setInterval(() => {
      probe().catch(() => {})
    }, CHECK_INTERVAL)
  }

  /** 停止周期探测（测试用） */
  function stopWatching() {
    if (probeTimer) clearInterval(probeTimer)
    probeTimer = null
    started = false
  }

  // ------------------------------------------------------------ SW 生命周期

  /**
   * 注册 SW。
   *
   * 延迟到「首屏渲染之后」再注册：注册本身会占用一点带宽与主线程，
   * 让它别和首屏抢资源。
   */
  async function register() {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator)) return
    /**
     * ⚠️ 正在做「更新失败后的硬重置」时**绝不能再注册**。
     *
     * 实测（本地复刻）：`verifyUpdateLanded()` 注销 SW 之后马上下发
     * `location.replace(?v=...)`，但应用启动时的 `register()` 是异步的
     * （要 `await import('virtual:pwa-register')`），它的回调恰好在
     * 注销**之后**落地，把旧 `sw.js` 又注册了回来 —— 于是那次本该
     * 「绕过缓存」的导航，又被这个刚复活的旧 SW 用旧 precache 拦掉，
     * 页面第三次加载回来仍是旧外壳。守卫明明发现了失败，却救不回来。
     */
    if (resetting) return

    try {
      const mod = await import('virtual:pwa-register')
      const registerSW = mod.registerSW
      updateSW = registerSW({
        onNeedRefresh() {
          needRefresh.value = true
          dismissed.value = false
          checkPhase.value = 'ready'
        },
        onOfflineReady() {
          offlineReady.value = true
        },
        onRegisteredSW(_url, registration) {
          if (!registration) return
          regRef = registration
          // 定期催 SW 去检查（与远端探针互为补充，见文件头说明）
          const timer = setInterval(
            () => {
              registration.update().catch(() => {})
            },
            CHECK_INTERVAL,
          )
          killWatch = () => clearInterval(timer)
        },
      })
    } catch {
      // 生产构建才生成 virtual 模块；开发环境或未启用时走这里，静默跳过
    }
  }

  /**
   * 等待新 SW 装好，返回真实结论而不是猜。
   *
   * 路径：`reg.update()` 发现新版本 → `updatefound` → installing worker
   * 下载安装 → `state === 'installed'` 且停留为 `reg.waiting`
   * （因为 `skipWaiting: false`，不会自动接管）。
   *
   * 之所以不用 `sleep(800)`：外壳 1.6 MB，慢网下安装要十几秒，
   * 固定等待必然会误报。
   *
   * @param {object} [opts]
   * @param {number} [opts.timeout] 等待上限，缺省用 `SW_INSTALL_TIMEOUT`
   * @returns {Promise<'ready'|'none'|'failed'|'timeout'>}
   */
  function waitForInstall(reg, { timeout = SW_INSTALL_TIMEOUT } = {}) {
    if (reg.waiting) return Promise.resolve('ready')

    return new Promise((resolve) => {
      let settled = false
      const done = (v) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        clearInterval(poll)
        reg.removeEventListener?.('updatefound', onFound)
        resolve(v)
      }

      const timer = setTimeout(() => done('timeout'), timeout)

      /**
       * 兜底轮询：`updatefound` 在部分浏览器上触发时机不稳
       * （尤其在 `reg.update()` 已经拿到 installing 的情况下），
       * 直接读注册对象的状态最可靠。
       */
      const poll = setInterval(() => {
        if (reg.waiting) return done('ready')
        const w = reg.installing
        if (w && w.state === 'installed') return done(reg.waiting ? 'ready' : 'none')
        if (w && w.state === 'redundant') return done('failed')
      }, 250)

      function onFound() {
        const w = reg.installing
        if (!w) return
        w.addEventListener('statechange', () => {
          if (w.state === 'installed') done(reg.waiting ? 'ready' : 'none')
          else if (w.state === 'redundant') done('failed')
        })
      }

      reg.addEventListener?.('updatefound', onFound)
      // updatefound 可能在我们挂监听之前就发生了
      onFound()
    })
  }

  /**
   * 带超时保护的 `reg.update()`。
   *
   * 线上实测它会**永不 resolve**（SW 安装卡死时），而裸 `await` 会把
   * 调用方一起拖死 —— `checkUpdate()` 就因此永久停在 `'checking'`。
   *
   * 注意这里**不能**只 `Promise.race` 了事：`update()` 本身无法取消，
   * 它挂着的 Promise 仍留在内存里。所以超时后要如实把结论告诉调用方，
   * 让上层走「硬重置」那条能真正恢复的路。
   *
   * @returns {Promise<'ok'|'timeout'|'error'>}
   */
  function safeUpdate(reg, { timeout = UPDATE_CALL_TIMEOUT } = {}) {
    if (!reg || typeof reg.update !== 'function') return Promise.resolve('error')
    return new Promise((resolve) => {
      let settled = false
      const done = (v) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(v)
      }
      const timer = setTimeout(() => done('timeout'), timeout)
      try {
        reg.update().then(
          () => done('ok'),
          () => done('error'),
        )
      } catch {
        done('error')
      }
    })
  }

  /**
   * 检查更新（手动入口）。
   *
   * 顺序：**先探测远端，再问 SW**。
   * 因为 SW 的 `update()` 只是「去看有没有新 sw.js」，
   * 如果远端 sha 已经变了但新 SW 还没装好，只问 SW 会得到「已是最新」的错误结论。
   *
   * @returns {Promise<{ phase: string, error?: string }>}
   */
  async function checkUpdate() {
    checkPhase.value = 'checking'
    checkError.value = ''

    // ① 远端探针：给出「服务器上到底有没有更新」
    const probed = await probe()

    if (probed.outcome === 'timeout') {
      checkPhase.value = 'failed'
      checkError.value = '网络超时，请检查网络后重试'
      return { phase: 'failed', error: checkError.value }
    }
    if (probed.outcome === 'offline') {
      checkPhase.value = 'failed'
      checkError.value = '连不上服务器，请检查网络后重试'
      return { phase: 'failed', error: checkError.value }
    }
    if (probed.outcome === 'unsupported') {
      // 本地开发环境：没有可比对的 sha，只能问 SW
      const r = await checkViaSW()
      return r
    }

    // ② 远端确实有新版本 → 催 SW 去下载，并等真实结果
    if (probed.outcome === 'stale') {
      checkPhase.value = 'downloading'
      const r = await checkViaSW({ awaitInstall: true })
      if (r.phase === 'ready') return r

      /**
       * `stuck`：`reg.update()` 自身超时 —— SW 安装卡死。
       * 这不是「下载慢」，再等下去也不会好；只有硬重置能恢复
       * （实测注销后重新注册 2 秒就装好了）。
       */
      if (r.phase === 'stuck') {
        checkPhase.value = 'stuck'
        checkError.value = '更新组件卡住了，点这里强制刷新'
        return { phase: 'stuck', error: checkError.value }
      }

      /**
       * 远端有新版但 SW 没装好（拿不到 registration、或安装失败）。
       * 这时**不能**说「已是最新」—— 服务器上确实有更新的东西，
       * 只能说「新版本还在下载」。
       */
      checkPhase.value = 'failed'
      checkError.value =
        r.phase === 'unsupported'
          ? '当前环境不支持自动更新，可下拉刷新或用浏览器刷新'
          : '新版本正在下载，稍后再试'
      return { phase: 'failed', error: checkError.value }
    }

    // ③ 远端与本地一致 → 仍问一次 SW，防止探针文件滞后
    const r = await checkViaSW()
    return r
  }

  /** 催 SW 检查一次，可选等待安装完成 */
  async function checkViaSW({ awaitInstall = false } = {}) {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      checkPhase.value = 'unsupported'
      return { phase: 'unsupported' }
    }
    try {
      const reg = regRef || (await navigator.serviceWorker.getRegistration())
      // 没注册过 SW：不一定是坏事（开发环境 / HTTP），如实上报
      if (!reg) {
        checkPhase.value = 'unsupported'
        return { phase: 'unsupported' }
      }
      regRef = reg

      /**
       * ⚠️ 必须走 `safeUpdate`，不能裸 `await reg.update()`。
       * 线上实测它会永不 resolve，直接拖死整个 `checkUpdate()`。
       */
      const updRes = await safeUpdate(reg)
      if (updRes === 'timeout') {
        /**
         * 卡死了。这时候**不能再等 `waitForInstall`** —— 那个 installer
         * 可能已经卡了几天，再给它 20 秒也不会动。
         * 如实上报 `stuck`，由上层决定是否硬重置。
         */
        checkPhase.value = 'stuck'
        return { phase: 'stuck' }
      }

      if (needRefresh.value) {
        checkPhase.value = 'ready'
        return { phase: 'ready' }
      }

      if (!awaitInstall) {
        checkPhase.value = 'uptodate'
        return { phase: 'latest' }
      }

      const installed = await waitForInstall(reg)
      if (installed === 'ready') {
        // 兜底：部分环境下 onNeedRefresh 回调比这里晚到
        needRefresh.value = true
        checkPhase.value = 'ready'
        return { phase: 'ready' }
      }
      if (installed === 'timeout') {
        checkPhase.value = 'downloading'
        return { phase: 'downloading' }
      }
      checkPhase.value = 'uptodate'
      return { phase: 'latest' }
    } catch {
      checkPhase.value = 'failed'
      checkError.value = '检查更新失败，请稍后重试'
      return { phase: 'failed', error: checkError.value }
    }
  }

  /**
   * 是否真的有「已下载好、等着接管」的新版本。
   *
   * ## 为什么必须分清这个（2026-12 用户反馈的假转圈）
   *
   * 设置页的 `hasUpdate` 是**两个条件取或**：
   * `needRefresh`（SW 已就绪）**或** `remoteState === 'stale'`（服务器 sha 变了）。
   *
   * 问题在于：`stale` 只说明「服务器上有新东西」，**不代表新 SW 已经下载完**。
   * 而底层 `updateSW(true)`（vite-plugin-pwa 的 `updateServiceWorker`）实现是：
   *
   * ```js
   * const updateServiceWorker = async (_reloadPage = true) => {
   *   await registerPromise
   *   if (!auto) sendSkipWaitingMessage?.()   // 只是 wb.messageSkipWaiting()
   * }
   * ```
   *
   * `messageSkipWaiting()` 只是往 **waiting 状态** 的 worker 发一条消息。
   * **没有 waiting worker 时这条消息静默丢弃** —— 不报错、不 reject、
   * 不触发 reload。于是 `applyUpdate` 里的 `.catch()` 永远等不到，
   * 加载层干转到 `MAX_SHOW_MS`（12 秒）自己消失，页面根本没换版本。
   *
   * 用户的描述是准确的：「点击更新还是假转圈，没真下载更新」。
   *
   * 修法：**没就绪就先真的去下载并等它装好**，别发注定落空的消息。
   */
  function hasWaitingWorker() {
    return !!(needRefresh.value || regRef?.waiting)
  }

  /**
   * 应用更新（会重载页面）。
   *
   * **任何路径都必须先亮加载层**。早先设置页在「SW 未就绪」时直接
   * `window.location.reload()`，没有加载层 —— 用户点完看到闪一下、
   * 版本还是旧的，完全不知道发生了什么。
   *
   * 现在分两条路，但都先亮层：
   *
   * | 情况 | 做法 |
   * |---|---|
   * | 已有 waiting worker（弹窗那条路） | 发 skipWaiting，接管后自动 reload |
   * | 还没有（设置页点了「更新」但没下载完） | 先 `reg.update()` 真下载，等装好再 skipWaiting；装不上就 reload 兜底 |
   *
   * @returns {Promise<void>}
   */
  async function applyUpdate() {
    /**
     * ⚠️ **先读再清**：`needRefresh` 就是「已有 waiting worker」的最强信号，
     * 一旦先把它置 false，后面 `hasWaitingWorker()` 就只能靠 `regRef.waiting`，
     * 而 `regRef` 在 SW 尚未注册的极端情况下是 null —— 会把
     * 「弹窗那条最可靠的路」误判成「还没下载」，平白多等一轮下载。
     */
    const hadWaiting = hasWaitingWorker()
    needRefresh.value = false
    updatingSince = Date.now()
    updating.value = true
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(UPDATING_KEY, String(updatingSince))
      } catch {
        /* 存储不可用时忽略：加载层在本次重载内仍会显示 */
      }
    }
    armUpdatingTimeout()

    /**
     * **落盘更新凭据**：这是「更新到底成没成」的唯一判据。
     * 必须在任何一次 reload 之前写好，因为 reload 之后内存全丢。
     */
    writeUpdateGuard(remoteInfo.value?.sha)

    if (!updateSW) {
      // 连更新器都没有（虚拟模块加载失败）：同样不能裸 reload，
      // 旧 SW 会把旧外壳再发一遍。详见 `hardReset()`。
      await hardReset().catch(() => {})
      window.location.reload()
      return
    }

    // 留一点时间让加载层先画出来，再让 SW 接管（接管会触发重载）
    await new Promise((r) => setTimeout(r, 260))

    // ① 已经有下载好的新版本：直接让它接管
    if (hadWaiting) {
      try {
        await updateSW(true)
      } catch {
        finishUpdating()
      }
      return
    }

    /**
     * ② 还没有新版本：**必须真的去下载**。
     *
     * 这里的 `reg.update()` → `waitForInstall()` 是设置页那条路的必经步骤。
     * 早先直接 `updateSW(true)`，消息发给一个不存在的 waiting worker，
     * 于是「转圈 12 秒 + 版本没变」。
     */
    try {
      const reg = regRef || (await navigator.serviceWorker.getRegistration())
      if (reg) {
        regRef = reg
        /**
         * ⚠️ 同样必须带超时。`reg.update()` 挂死时若裸 await，
         * `armUpdatingTimeout()` 的兜底虽然还会到点触发，
         * 但用户要在加载层上白等满 `MAX_SHOW_MS`（35 秒）——
         * 而这本来就是「卡死」的情况，没有任何理由再等。
         */
        const updRes = await safeUpdate(reg)
        if (updRes === 'ok') {
          // 点更新后的等待要比「检查更新」更急：用户已经盯着全屏加载层了
          const installed = await waitForInstall(reg, { timeout: APPLY_INSTALL_TIMEOUT })
          if (installed === 'ready') {
            needRefresh.value = true
            // 新 SW 已就位，让它接管（会触发 reload）
            await updateSW(true)
            return
          }
        }
      }
    } catch {
      /* 落到下面的兜底重载 */
    }

    /**
     * ③ 下载没成功（超时 / 安装失败 / 拿不到 registration）。
     *
     * ⚠️ 这里**不能只 reload**。旧 SW 还在控制页面时，reload 会让它
     * 从 precache 里把旧的 `index.html` 原样返回一遍 ——
     * 用户盯着转圈等了 8 秒，页面「刷新」了，版本号却纹丝不动。
     * 这正是被反馈的「手动更新还是不行」。
     *
     * 所以走**硬重置**：注销旧 SW、清空缓存，再重载。
     * 这样导航请求不再被拦截，浏览器一定会拿到服务器上的新外壳。
     * 应用启动时 `register()` 会重新注册 SW，离线能力随即恢复。
     */
    await hardReset().catch(() => {})
    window.location.reload()
  }

  /**
   * 强制刷新：不等 SW，直接注销 + 清缓存 + 重载。
   *
   * 给「下载早就超时了，用户又点了一次更新」这种情况用 ——
   * 此时再排一次 `reg.update()` + 等待毫无意义（那份安装已经证明装不完），
   * 用户想要的是「换个新版本」，最快达成的方式就是硬重置后重新拉一次外壳。
   *
   * 依然**先亮加载层**，否则用户点了只看到页面闪一下。
   *
   * @returns {Promise<void>}
   */
  async function forceReload() {
    updatingSince = Date.now()
    updating.value = true
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(UPDATING_KEY, String(updatingSince))
      } catch {
        /* 存储不可用时忽略 */
      }
    }
    armUpdatingTimeout()
    // 强制刷新也要能事后校验：否则「点了刷新还是旧版」依然无声
    writeUpdateGuard(remoteInfo.value?.sha)
    await hardReset().catch(() => {})
    window.location.reload()
  }

  /** 稍后再说 */
  function dismiss() {
    dismissed.value = true
    checkPhase.value = 'idle'
  }

  /** 是否要显示弹窗 */
  const promptVisible = () => needRefresh.value && !dismissed.value

  /**
   * 空闲时**分批预热答案分片**到 SW 缓存。
   *
   * 答案分片（57 个、gzip 约 2.4 MB）已从 precache 移出、改走 `CacheFirst`
   * 运行时缓存。但产品承诺「装好之后全程离线可刷」，所以主动把它们喂给 SW ——
   * 关键是**时机**：等页面空闲、且用户没有正在进行的手势时，逐个 fetch。
   *
   * 几个刻意的细节：
   * - **用 `requestIdleCallback`**：把工作排到空闲帧；不支持时退回 `setTimeout`
   * - **一次只取一个**：并发会让带宽和主线程一起打满
   * - **失败静默跳过**：预热是锦上添花
   * - **只跑一次**：避免路由切换时重复触发
   */
  let prewarmed = false

  async function prewarmCache() {
    if (prewarmed) return
    if (typeof window === 'undefined' || typeof fetch !== 'function') return
    if (!('serviceWorker' in navigator)) return

    /**
     * **必须由 SW 控制本页面才能预热**。
     *
     * 我们配了 `clientsClaim: false`（配合 prompt 模式不让 SW 抢行接管），
     * 后果是**首次访问时 controller 恒为 null** —— 这次会话的所有 fetch
     * 都不经过 SW，运行时缓存规则形同虚设。
     * 实测：SW 已 activated、`getRegistration()` 有值，但 controller 为 null，
     * 分片请求返回 200 却始终不进 `answers-shards` 缓存区。
     * 所以正确的时机是**下一次页面加载**：那时页面已由 SW 接管。
     */
    if (!navigator.serviceWorker.controller) return

    prewarmed = true

    /** 空闲调度：优先 requestIdleCallback，退化为 setTimeout */
    const idle = (fn) => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(fn, { timeout: 3000 })
      } else {
        setTimeout(fn, 300)
      }
    }

    let shards = []
    try {
      const base = import.meta.env.BASE_URL || '/'
      /**
       * `data/answers/manifest.json` → `{ 分类名: { slugs: ['a.json', ...] } }`。
       * 大分类会被拆成多片，所以要摊平所有 `slugs`。
       */
      const res = await fetch(`${base}data/answers/manifest.json`)
      if (!res.ok) return
      const manifest = await res.json()
      const slugs = Object.values(manifest || {}).flatMap((meta) => {
        if (!meta) return []
        if (Array.isArray(meta.slugs)) return meta.slugs
        return meta.slug ? [meta.slug] : []
      })
      shards = [...new Set(slugs)]
    } catch {
      return
    }
    if (!shards.length) return

    let i = 0
    const step = () => {
      if (i >= shards.length) return
      const slug = shards[i++]
      const base = import.meta.env.BASE_URL || '/'
      /**
       * **必须补 `.json` 后缀**：manifest 里的 `slugs` 是 `dns` 这种裸名。
       * 而 `runtimeCaching` 的 `urlPattern` 是 `/\/data\/answers\/.*\.json$/`。
       * 早先直接拼 `${slug}`，请求 `/data/answers/dns` —— 服务器返回 200
       * （静态托管兜底），但**不匹配缓存规则**，分片根本没进缓存。
       */
      fetch(`${base}data/answers/${slug}.json`, { cache: 'no-store' })
        .catch(() => {})
        .finally(() => idle(step))
    }
    idle(step)
  }

  shared = {
    // 远端探针
    remoteState,
    remoteInfo,
    probe,
    startWatching,
    stopWatching,
    // SW 生命周期
    needRefresh,
    offlineReady,
    dismissed,
    promptVisible,
    register,
    applyUpdate,
    forceReload,
    dismiss,
    checkUpdate,
    checkPhase,
    checkError,
    updateFailed,
    verifyUpdateLanded,
    clearUpdateGuard,
    prewarmCache,
    // 加载层
    updating,
    restoreUpdatingFlag,
    markReady,
    armUpdatingTimeout,
    finishUpdating,
    hardReset,
    // 常量与清理
    CHECK_INTERVAL,
    PROBE_TIMEOUT,
    SW_INSTALL_TIMEOUT,
    APPLY_INSTALL_TIMEOUT,
    _stopWatch: () => {
      if (killWatch) killWatch()
      if (probeTimer) clearInterval(probeTimer)
    },
  }

  return shared
}
