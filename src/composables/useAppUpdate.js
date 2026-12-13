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

  /**
   * 后台**正在下载**新版本，但还没装好（没有 waiting worker）。
   *
   * ## 为什么需要这个状态（2026-12）
   *
   * 用户的原话：「我手动的点击后，如果没准备好，就应该一直显示
   * 下载准备中类似的反馈，无论后面多次点击获取都应该是这个，
   * 直到准备好了，才显示能更新的反馈词」。
   *
   * 早先「下载」是**点下去才发生的**：`applyUpdate()` 发现没有 waiting
   * worker 就去 `reg.update()` + `waitForInstall()`（25 秒），装不上再
   * `hardReset()` + reload。于是用户点一次就要陪着等一轮下载，
   * 而弹窗那条路之所以好用，恰恰是因为它触发时新版本**早就下载完了**
   * （workbox 在后台装好了，只差 skipWaiting）。
   *
   * 现在把下载**挪到后台**：探针发现服务器上有新版就开始装，`preparing`
   * 为真期间界面只显示「下载准备中」，点多少次都还是这句话、也不会重载；
   * 装好后 `needRefresh` 变真，文案才变成可点的「更新」，
   * 此时点下去就是弹窗那条路 —— 一条 `skipWaiting` 消息，零下载。
   */
  const preparing = ref(false)

  /**
   * 真有 worker 停在 `waiting`（新版本已完整装好、只差接管）。
   *
   * `regRef.waiting` 本身不是响应式的 —— 读它不会触发重渲染，
   * 所以必须有一份 ref 镜像，界面才可能在装好那一刻自动变成「更新」。
   * 由 `waitForInstall()` 的各个出口与 `onNeedRefresh` 共同维护。
   */
  const swWaiting = ref(false)

  /** 加载层（跨刷新存活） */
  const updating = ref(false)
  let updatingSince = 0

  /**
   * 手动检查的阶段性状态，供设置页直接渲染。
   *
   * `'idle' | 'checking' | 'preparing' | 'downloading' | 'ready' | 'uptodate'
   *  | 'unsupported' | 'stuck' | 'failed'`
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
   * **`preparing` 与 `downloading` 的区别**（2026-12）：
   * `downloading` 是「用户点了更新，正在为这次点击下载」（一次点击换一轮
   * 25 秒等待，失败还要硬重置）；`preparing` 是「后台自己在装，装好之前
   * 点也没用」。后者才是现在的常态 —— 用户不该为下载付费等待。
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
    probe()
      .then((r) => {
        /**
         * **发现新版就开始后台下载**，不等用户点。
         *
         * 这是「点更新就能立刻换成新版」的前提：只有 waiting worker 存在，
         * `skipWaiting` 才有意义。旧实现把下载绑在点击上，所以每一次点击
         * 都变成一轮 25 秒的等待 —— 用户的原话是「加载很久之后没有更新成功」。
         */
        if (r && r.outcome === 'stale') prepareUpdate().catch(() => {})
      })
      .catch(() => {})
    probeTimer = setInterval(() => {
      probe()
        .then((r) => {
          if (r && r.outcome === 'stale') prepareUpdate().catch(() => {})
        })
        .catch(() => {})
    }, CHECK_INTERVAL)
  }

  /** 停止周期探测（测试用） */
  function stopWatching() {
    if (probeTimer) clearInterval(probeTimer)
    probeTimer = null
    started = false
  }

  // ------------------------------------------------------------ SW 生命周期

  /** 本次文档真正加载的入口 bundle（`<script src>` + modulepreload） */
  function ownEntryBundles() {
    const urls = []
    document.querySelectorAll('script[src]').forEach((s) => urls.push(s.src))
    document.querySelectorAll('link[rel="modulepreload"]').forEach((l) => urls.push(l.href))
    const out = []
    for (const u of urls) {
      try {
        out.push(new URL(u, window.location.href).pathname)
      } catch {
        // 非法 URL 直接跳过
      }
    }
    return out
  }

  /**
   * 预缓存里的 `index.html` 是不是**旧外壳**。
   *
   * 判据只有一条：它引用的入口 bundle 和本次文档实际加载的那个不一致。
   * 每次构建入口文件名都带内容哈希，所以这是「同一份构建」的精确判据 ——
   * 比时间戳、比版本号都可靠，也不会因为「本来就没部署」而误判。
   *
   * @returns {Promise<boolean>}
   */
  async function isPrecachedShellStale() {
    if (typeof caches === 'undefined') return false
    const own = ownEntryBundles()
    if (!own.length) return false

    let keys = []
    try {
      keys = await caches.keys()
    } catch {
      return false
    }

    for (const name of keys) {
      // 只看预缓存；answers 分片等运行时缓存与外壳无关
      if (!name.includes('precache')) continue
      let cache
      try {
        cache = await caches.open(name)
      } catch {
        continue
      }
      const hit = await matchPrecachedShell(cache)
      if (!hit) continue
      const html = await hit.text().catch(() => '')
      const m = html.match(/<script[^>]+src="([^"]+)"/i)
      if (!m) continue
      let shellPath = ''
      try {
        shellPath = new URL(m[1], window.location.href).pathname
      } catch {
        continue
      }
      // 只认带内容哈希的入口，开发环境的 `/src/main.js` 不参与判断
      if (!/index-[\w-]+\.js$/.test(shellPath)) continue
      if (!own.includes(shellPath)) return true
    }
    return false
  }

  /**
   * 在预缓存里找到外壳 `index.html` 的那条响应。
   *
   * ## 为什么不能直接 `cache.match('index.html')`
   *
   * Workbox 存预缓存时会把 revision 拼进查询串：
   * `/index.html?__WB_REVISION__=aedb5520…`。而 `cache.match` 默认按
   * **整条 URL（含 search）** 精确比对，所以不带 query 的字面量必然 MISS ——
   * 这里曾因此**静默失效**：`isPrecachedShellStale()` 恒为 `false`，
   * v1.4.1 的自愈逻辑一次也没真正跑过，用户看到的现象和修复前一模一样。
   *
   * 两级兜底：
   * 1. `ignoreSearch: true` —— 正常路径，多数浏览器支持
   * 2. 扫 `cache.keys()` 自己挑 —— 上面的选项在个别实现里不生效时仍能命中
   *
   * @returns {Promise<Response|null>}
   */
  async function matchPrecachedShell(cache) {
    const abs = new URL('index.html', window.location.href).href
    for (const target of ['index.html', abs]) {
      for (const opts of [{ ignoreSearch: true }, undefined]) {
        const hit = await cache.match(target, opts).catch(() => null)
        if (hit) return hit
      }
    }
    // 兜底：直接扫键名，认 pathname 以 /index.html 结尾的那些
    let reqs = []
    try {
      reqs = await cache.keys()
    } catch {
      return null
    }
    for (const req of reqs) {
      let pathname = ''
      try {
        pathname = new URL(req.url).pathname
      } catch {
        continue
      }
      if (pathname === '/index.html' || pathname.endsWith('/index.html')) {
        const hit = await cache.match(req).catch(() => null)
        if (hit) return hit
      }
    }
    return null
  }

  /**
   * 自愈：清掉「挡在门口」的旧注册，让下一次导航直达网络。
   *
   * ## 为什么会有这一步
   *
   * `registerType: 'prompt'` + `skipWaiting: false` + `clientsClaim: false`
   * 下，旧 SW 会一直控制页面，导航请求被它从 precache 里直接返回旧
   * `index.html`。于是出现过这样的现象：Ctrl+F5 已经看到新版了，随手一按
   * F5 又退回旧版，还得再点一次「更新」。
   *
   * 硬刷新那一屏本身是**未被控制**的（页面从网络来），旧 SW 只是「躺在
   * 注册表里等着拦下一次导航」。所以此时把它注销掉，再让本次启动正常注册
   * 一个新 worker，普通刷新就能拿到新外壳 —— 全过程不需要 reload。
   *
   * ## 只在两种情况下动手
   *
   * 1. **本页没有控制器**：有控制器说明是「用户正在用的那一屏」，任何
   *    注销都可能让 10 条懒加载路由取到已不存在的旧 chunk。宁可让更新
   *    走正常提示流程，也绝不在这里动手。
   * 2. **预缓存外壳确实是旧的**：没部署新版本时硬刷新不该被牵连。
   *
   * @returns {Promise<'healed'|'fresh'|'controlled'|'no-reg'|'failed'|'unsupported'>}
   */
  async function healStaleShell() {
    if (typeof window === 'undefined') return 'unsupported'
    if (!('serviceWorker' in navigator)) return 'unsupported'
    if (navigator.serviceWorker.controller) return 'controlled'

    let reg = null
    try {
      reg = await navigator.serviceWorker.getRegistration()
    } catch {
      return 'failed'
    }
    if (!reg) return 'no-reg'

    const stale = await isPrecachedShellStale().catch(() => false)
    if (!stale) return 'fresh'

    try {
      await reg.unregister()
    } catch {
      return 'failed'
    }
    return 'healed'
  }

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

    /**
     * 先自愈「旧预缓存挡路」，再注册。
     *
     * 顺序不能反：如果先注册，`registerSW()` 会立刻把这个旧注册原样接管，
     * 下一次普通刷新照样被旧 precache 拦回去。注销之后本次注册会装一个新
     * worker，它的 precache 就是当前这份构建。
     */
    await healStaleShell().catch(() => {})

    try {
      const mod = await import('virtual:pwa-register')
      const registerSW = mod.registerSW
      updateSW = registerSW({
        onNeedRefresh() {
          needRefresh.value = true
          swWaiting.value = true
          preparing.value = false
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
      /**
       * 先亮 `preparing`：「发现新版、正在装」这段真空必须一直有反馈，
       * 而且**不随用户重复点击消失**（用户的核心诉求）。
       */
      checkPhase.value = 'preparing'
      preparing.value = true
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
        swWaiting.value = true
        checkPhase.value = 'ready'
        return { phase: 'ready' }
      }

      if (!awaitInstall) {
        checkPhase.value = 'uptodate'
        return { phase: 'latest' }
      }

      /**
       * 进入真实安装等待：**这段时间界面要显示「下载准备中」**。
       *
       * 用户明确要求「没准备好就一直显示下载准备中，无论后面多次点击
       * 都应该是这个」。`preparing` 就是那个不随点击消失的状态。
       */
      preparing.value = true
      const installed = await waitForInstall(reg, { timeout: APPLY_INSTALL_TIMEOUT })
      preparing.value = false
      if (installed === 'ready') {
        // 兜底：部分环境下 onNeedRefresh 回调比这里晚到
        needRefresh.value = true
        swWaiting.value = true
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
    return !!(needRefresh.value || swWaiting.value || regRef?.waiting)
  }

  /**
   * 「现在能不能一键换上去了」——**界面只能根据这个决定文案**。
   *
   * `preparing`（后台在装）时为假：那时点什么都没用，必须一直显示
   * 「下载准备中」，且**不能重载**（重载会打断安装、还会退回旧外壳）。
   * 只有真的拿到 waiting worker 才为真，此时点一下就是一条
   * `skipWaiting` 消息 —— 跟曾经那个「自己弹出来就能正常更新」的弹窗
   * 走的是同一行代码，零下载。
   */
  function canApplyNow() {
    return hasWaitingWorker()
  }

  /**
   * 后台准备新版本：发现服务器有新版就**先装上**，别等用户点。
   *
   * ## 这一步是整轮修复的核心
   *
   * 用户的诉求是「没准备好就一直显示下载准备中，直到准备好了才显示能更新」。
   * 这句话反过来定义了实现：**下载必须与人分离**。旧实现把下载绑在点击上
   * （`applyUpdate()` 里现下载现等 25 秒），于是「点」这个动作必然伴随长等待，
   * 而弹窗好用正是因为下载早已在后台完成。
   *
   * 现在下载在后台跑：
   *   - 成功 → `swWaiting`/`needRefresh` 变真 → 界面自动变「更新」，点击即接管
   *   - 失败/超时 → `preparing` 落回假，界面退回「有新版本可用」但不可更新，
   *     并保留 `checkPhase` 的失败交代（不伪装成已是最新）
   *
   * 幂等：同一时刻只允许一轮，避免多个入口叠加安装。
   */
  let preparingPromise = null

  async function prepareUpdate() {
    if (preparingPromise) return preparingPromise
    if (canApplyNow()) {
      preparing.value = false
      return 'ready'
    }
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return 'unsupported'
    }

    const task = (async () => {
      preparing.value = true
      // 只在「还没交代过」时才占用阶段文案，别盖掉检查失败等真实结论
      if (checkPhase.value === 'idle') checkPhase.value = 'preparing'
      try {
        const reg = regRef || (await navigator.serviceWorker.getRegistration())
        if (!reg) return 'unsupported'
        regRef = reg
        if (reg.waiting) {
          swWaiting.value = true
          needRefresh.value = true
          return 'ready'
        }
        const updRes = await safeUpdate(reg)
        if (updRes === 'timeout') return 'stuck'
        if (updRes === 'error') return 'failed'
        const installed = await waitForInstall(reg, { timeout: APPLY_INSTALL_TIMEOUT })
        return installed
      } finally {
        // 无论成败都要放下「准备中」：它只是一个**过程**标志，
        // 真结论落在 `swWaiting` / `checkPhase` 上。
        preparing.value = false
      }
    })()
    /**
     * ⚠️ 必须**先把这个 Promise 抓到局部变量**再用。
     * 清理放在 `.finally()` 而不是 async 函数体的 `finally` 块里，
     * 否则清理会比 `await` 更早执行，`preparingPromise` 已被置 null，
     * 下面 `await` 到的就成了 null（幂等锁失效 + 结论丢失）。
     */
    preparingPromise = task.finally(() => {
      preparingPromise = null
    })

    const result = await task
    preparing.value = false
    if (result === 'ready' || canApplyNow()) {
      swWaiting.value = true
      needRefresh.value = true
      checkPhase.value = 'ready'
      return 'ready'
    }
    return result
  }

  /**
   * 应用更新（会重载页面）—— **只在真就绪时才允许**。
   *
   * ## 2026-12 重构：把「下载」与「点击」彻底分开
   *
   * 用户的原话：「如果没准备好，就应该一直显示下载准备中……直到准备好了，
   * 才显示能更新的反馈词，这样再次点击就能如弹窗那个一样，点击直接更新成新版」。
   *
   * 所以这里**不再有「现下载」这条路**。旧实现在没有 waiting worker 时
   * 会 `reg.update()` + `waitForInstall(25s)`，装不上再 `hardReset()` + reload ——
   * 那正是「手动点更新、转很久、版本没变」的全部来源。下载改由
   * `prepareUpdate()` 在后台完成。
   *
   * 现在只有两条路：
   *
   * | 情况 | 做法 |
   * |---|---|
   * | 已有 waiting worker | 发 `skipWaiting`，接管后自动 reload（零下载） |
   * | 还没有 | **不重载、不亮加载层**，只推动后台准备并如实返回状态 |
   *
   * @returns {Promise<'applied'|'preparing'|'unsupported'|'stuck'|'failed'>}
   */
  async function applyUpdate() {
    /**
     * ⚠️ **先读再清**：`needRefresh` / `swWaiting` 就是「已有 waiting worker」
     * 的最强信号。先置 false 会让 `hasWaitingWorker()` 只能靠 `regRef.waiting`，
     * 而 `regRef` 在 SW 尚未注册的极端情况下是 null —— 会把最可靠的那条路
     * 误判成「还没下载」。
     */
    const hadWaiting = hasWaitingWorker()

    /**
     * **没就绪 → 不重载**。
     *
     * 这是本轮最关键的一行语义变化：以前「点了就一定会重载」，于是
     * 没准备好的时候点一下，用户陪着一轮下载、最后大概率原地不动。
     * 现在点只是「再推一把后台准备」，界面继续显示「下载准备中」，
     * 装好之后那条提示自己会变成可点的「更新」。
     */
    if (!hadWaiting) {
      const r = await prepareUpdate()
      if (r === 'ready') {
        // 恰好在这一瞬间装好了：直接续走下面的接管流程
        return applyReadyUpdate()
      }
      return r === 'unsupported' ? 'unsupported' : r === 'stuck' ? 'stuck' : 'preparing'
    }

    return applyReadyUpdate()
  }

  /**
   * 真的换上去了：亮加载层 → 发 `skipWaiting` → 由 `controlling` 触发 reload。
   *
   * 只有「已确认有 waiting worker」才允许调用（`applyUpdate()` 已经保证）。
   */
  async function applyReadyUpdate() {
    needRefresh.value = false
    swWaiting.value = false
    preparing.value = false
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
      return 'applied'
    }

    // 留一点时间让加载层先画出来，再让 SW 接管（接管会触发重载）
    await new Promise((r) => setTimeout(r, 260))

    try {
      await updateSW(true)
    } catch {
      finishUpdating()
      return 'failed'
    }
    return 'applied'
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

  /**
   * 收起提示（横幅上点「稍后」）。
   *
   * 只影响**本次会话的提醒**，不改变更新是否就绪：
   * `needRefresh` / `swWaiting` 保持原样，用户随时还能去设置页更新。
   */
  function dismiss() {
    dismissed.value = true
    // 复位阶段文案：否则设置页会一直停在「正在检查/下载」的措辞上
    if (checkPhase.value === 'checking' || checkPhase.value === 'preparing') {
      checkPhase.value = 'idle'
    }
  }

  /**
   * 是否要显示首页横幅。
   *
   * 条件与「能不能更新」严格分开：
   * - **可更新**（`canApplyNow()`）→ 显示「更新」按钮，点一下即接管
   * - **还在准备**（`preparing`）→ 显示「下载准备中」，说明为什么点不动
   *
   * 两者都只在本会话没被「稍后」关掉时显示。
   */
  const bannerVisible = () =>
    !dismissed.value && (canApplyNow() || preparing.value)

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
    /**
     * 后台正在下载新版本（还没装好）。
     *
     * 界面在它为真时必须显示「下载准备中」一类的反馈，
     * 并且**不能**提供「更新」入口 —— 那时点了也换不上去。
     */
    preparing,
    /** 真有 waiting worker（已装好、只差接管） */
    swWaiting,
    /** 现在点一下就能换上新版本吗（界面据此决定文案与可点性） */
    canApplyNow,
    /** 后台准备新版本：发现新版就先装上，别等用户点 */
    prepareUpdate,
    dismissed,
    bannerVisible,
    register,
    /** 旧预缓存外壳自愈（硬刷新后普通刷新不该退回旧版） */
    healStaleShell,
    isPrecachedShellStale,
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
