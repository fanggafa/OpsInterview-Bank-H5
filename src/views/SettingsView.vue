<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  THEMES,
  GLASS_LEVELS,
  GLASS_LABEL,
  STORAGE_KEYS,
  CATEGORIES,
} from '@/utils/constants'
import { useStudyStore } from '@/stores/studyStore'
import { useBankStore } from '@/stores/bankStore'
import { readJSON, writeJSON, isStorageAvailable } from '@/utils/storage'
import { installGuideAll } from '@/utils/installGuide'
import { APP_VERSION, APP_SHA, REPO_LINKS, formatBuiltAt } from '@/utils/version'
import { useAppUpdate } from '@/composables/useAppUpdate'

/**
 * 设置页：把「我的」页里偏配置的项收进来。
 *
 * 从「我的」页拆出来的原因：主页面被主题、数据管理、关于
 * 塞得太长，而这些都不是每天要看的东西。
 *
 * 设置页只做这几件事：外观主题、数据管理、安装到桌面、关于。
 *
 * 2026-11：移除了「默认练习方式」—— 那个开关**从来没有被读取过**
 * （PracticeView 用的是硬编码的 DEFAULT_STUDY_MODE 常量，不读 oi_settings），
 * 属于死开关，还向用户承诺了没实现的行为。
 */

const router = useRouter()
const settings = useSettingsStore()
const study = useStudyStore()
const bank = useBankStore()

const THEME_LABEL = { light: '浅色', dark: '深色', system: '跟随系统' }
const themeOptions = computed(() => THEMES.map((t) => ({ value: t, label: THEME_LABEL[t] })))

/** 液态玻璃强度：通透 / 标准 / 厚重（2027-01 加，写在主题卡片里） */
const glassOptions = computed(() => GLASS_LEVELS.map((g) => ({ value: g, label: GLASS_LABEL[g] })))
const GLASS_DESC = {
  soft: '通透 · 几乎不挡背景，更轻薄',
  standard: '标准 · 默认的液态玻璃',
  strong: '厚重 · 磨砂更浓、边界更沉稳',
}
const glassDesc = computed(() => GLASS_DESC[settings.glass] || GLASS_DESC.standard)

// ---------- 页内二次确认（替代 window.confirm） ----------
/**
 * 为什么不用 window.confirm：
 * 微信内置浏览器、部分安卓 WebView 下 confirm 会静默返回 false，
 * 表现为「点了完全没反应」。页内确认条任何环境都能用。
 */
const confirming = reactive({ records: false, favorites: false })

function askConfirm(kind) {
  confirming.records = false
  confirming.favorites = false
  confirming[kind] = true
}

function cancelConfirm(kind) {
  confirming[kind] = false
}

function confirmClearRecords() {
  study.clearRecords()
  confirming.records = false
  toast('已清空学习记录')
}

function confirmClearFavorites() {
  study.clearFavorites()
  confirming.favorites = false
  toast('已清空收藏')
}

// ---------- 轻提示 ----------
const toastText = ref('')
let toastTimer = null

function toast(text) {
  toastText.value = text
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastText.value = ''
  }, 1800)
}

const favCount = computed(() => study.favorites.length)
const storageOk = computed(() => isStorageAvailable())

/**
 * 版本与构建信息。
 *
 * 早先这里是硬编码的 `const appVersion = '0.3.0'` —— 既不随代码变化，
 * 也和 package.json 对不上，导致「用户手机上是哪个版本」完全无法判断。
 * 现在改为构建期注入（见 `utils/version.js`）。
 */
const builtAtText = computed(() => `构建于 ${formatBuiltAt()}`)

/** 更新：探针 + SW 合并后的唯一入口（见 `useAppUpdate` 的文件头说明） */
const upd = useAppUpdate()

/**
 * 「可以点更新了」= **真有 waiting worker**（新版本已完整下载好）。
 *
 * ## 2026-12 关键修正：不再把「服务器有新版」当成可更新
 *
 * 早先这里是 `needRefresh || remoteState === 'stale'`。`stale` 只说明
 * **服务器上的 sha 变了**，新 SW 可能一个字节都还没下载。把它当可更新，
 * 用户点下去就只能陪着等一轮 25 秒下载，装不上还要硬重置 ——
 * 这正是「手动点更新、转很久、版本没变」的全部来源。
 *
 * 而弹窗那条路之所以一直好用，恰恰是因为它只在 `waiting` 出现时才弹 ——
 * 那一刻新版本**早就装好了**，点一下只是发一条 `skipWaiting`。
 *
 * 现在两边统一到这个判据：只有 `canApplyNow()` 为真，右侧才显示「更新」。
 */
const hasUpdate = computed(() => upd.canApplyNow())

/** 服务器上确实有新版，但还没装好 —— 只做告知，不提供可点的更新 */
const pendingUpdate = computed(
  () => !hasUpdate.value && (upd.preparing.value || upd.remoteState.value === 'stale'),
)

/** 远端版本号（有新版本时用于展示「vX.Y.Z」） */
const remoteVersion = computed(() => upd.remoteInfo.value?.version || '')

/**
 * 这一行是否处于「不可点」的状态。
 *
 * ⚠️ **只有 `checking` 算忙**。`downloading` 曾经也算，结果是死锁
 * （见 `onUpdateRowClick` 的注释）：`checkPhase` 停在 `downloading`
 * 后没有任何路径复位它，而 `disabled` 又让点击根本派发不出去，
 * 用户看到的就是「点更新毫无反应」。
 *
 * 下载中允许点击是**正确的语义**：用户此时点它，意思是「别等了」。
 */
const busy = computed(() => upd.checkPhase.value === 'checking')

/**
 * 检查更新行的副标题文案 —— **一个阶段一句话**。
 *
 * 早先这里只有「正在检查… / 已是最新版本」两句话，中间
 * 「发现新版、正在下载」以及「失败了」都没有对应文案，
 * 于是卡住和失败在界面上长得一模一样。
 */
const updateDesc = computed(() => {
  switch (upd.checkPhase.value) {
    case 'checking':
      return '正在检查…'
    case 'preparing':
      /**
       * 用户明确要求的一句话：「没准备好就应该一直显示下载准备中」。
       *
       * 它必须**稳定存在**：无论用户点多少次，都还是这句话 ——
       * 既解释为什么现在没有「更新」按钮，也说明后台正在自己干活。
       */
      return '新版本下载准备中，完成后这里会变成「更新」'
    case 'downloading':
      // 不能只说「正在下载…」：那会让用户以为只能干等，
      // 而这一行此刻是可点的，点下去就会立刻强制更新。
      return '发现新版本，正在下载…点这里立即更新'
    case 'stuck':
      // SW 安装卡死（reg.update() 永不返回）。只有硬重置能恢复。
      return '更新组件卡住了，点这里强制刷新'
    case 'ready':
      return '新版本已就绪，点击更新'
    case 'uptodate':
      /**
       * 检查完必须给个明确交代（2026-12 用户反馈）。
       *
       * 早先这里落回 `'idle'`，副标题又变回「自动检查已开启，也可手动检查」——
       * 和点之前完全一样，用户以为点了没反应。
       * 把 sha 也带上：既证明「真的连上服务器比对过了」，也方便排查。
       */
      return upd.remoteInfo.value?.sha
        ? `已是最新版本 · ${upd.remoteInfo.value.sha}`
        : '已是最新版本'
    case 'unsupported':
      return '当前环境不支持自动更新（如非 HTTPS），可强制刷新'
    case 'failed':
      return upd.checkError.value || '检查失败，请稍后重试'
    default:
      /**
       * 「点过更新，但重载后版本没变」—— 以前这条信息**完全不存在**：
       * 流程只管尽力接管 + reload，从不校验结果，于是更新失败和
       * 更新成功在界面上长得一模一样（都是「有新版本可用」）。
       *
       * 必须放在 `hasUpdate` 之前判断：更新失败时 `hasUpdate` 必然仍为真
       * （远端确实还有新版），若先走它，用户看到的还是「v1.49.0 → v1.50.0」，
       * 完全不知道刚才那一下失败了。
       */
      if (upd.updateFailed.value) return '上次更新未生效，点这里重试'
      /**
       * 后台在准备、或服务器上有新版但还没装好 → 给「准备中」而不是
       * 「v1.50.0 → v1.51.0 + 更新」。后者会让用户去点一个点了没用的按钮。
       */
      if (upd.preparing.value) return '新版本下载准备中，完成后这里会变成「更新」'
      if (pendingUpdate.value) return '发现新版本，正在后台下载…'
      return hasUpdate.value
        ? `v${APP_VERSION} → v${remoteVersion.value || '最新'}`
        : '自动检查已开启，也可手动检查'
  }
})

/** 右侧的动作文字 */
const updateAction = computed(() => {
  if (upd.checkPhase.value === 'checking') return '…'
  if (upd.checkPhase.value === 'preparing') return '准备中'
  if (upd.checkPhase.value === 'failed') return '重试'
  if (upd.checkPhase.value === 'stuck') return '刷新'
  // 上次更新没生效：右侧给「重试」，让用户一眼看出这一行还有事要做
  if (upd.updateFailed.value && upd.checkPhase.value === 'idle') return '重试'
  // 已是最新：再点一次就是「重新检查」，给个明确的可点提示
  if (upd.checkPhase.value === 'uptodate') return '再查'
  // 下载中也显示「更新」：此时点它 = 立刻更新（不再等下载等下去）
  if (hasUpdate.value || upd.checkPhase.value === 'downloading') return '更新'
  // 还在后台装：不给「更新」，否则用户会去点一个换不上去的按钮
  if (upd.preparing.value || pendingUpdate.value) return '准备中'
  return '›'
})

/**
 * 点这一行要做什么。
 *
 * ## 为什么 `downloading` 不能拦点击（2026-12 线上「手动更新没反应」）
 *
 * 早先这里只看 `busy`（`checking || downloading`），第一行就 `return`。
 * 但 `checkPhase` 一旦被置成 `'downloading'`，**没有任何路径会把它复位**：
 * 复位只发生在 `dismiss()` 和下一次 `checkUpdate()` 开头，
 * 而进入这两条路的点击都被这行 `return` 挡掉了。
 *
 * 于是卡死：检查更新等到 `waitForInstall` 超时 → `'downloading'` →
 * 界面停在「发现新版本，正在下载…」、右侧显示「…」→
 * 用户再点多少次都毫无反应。用户的原话正是「手动更新就是没反应，
 * 还得等自动弹出的」—— 弹窗走 `needRefresh` → `applyUpdate()`，
 * 不经过 `busy`，所以那条路是通的。
 *
 * 现在只把 `checking` 当作真正的独占态（探针还在飞，重复点没意义）；
 * `downloading` 允许点击，并且**直接去更新** ——
 * 用户此时点这一行，本意就是「别等了，现在就更新」。
 */
function onUpdateRowClick() {
  // 只有「正在检查」是真正不能再点的：探针在飞，重复触发只会叠加请求
  if (upd.checkPhase.value === 'checking') return
  /**
   * `downloading`：用户已经等过一轮下载了（上一轮 `waitForInstall` 超时），
   * 此刻点这一行的意思是「别等了，现在就换上去」。
   * 所以直接走强制刷新，不再排一次 `reg.update()` + 25 秒等待 ——
   * 那等于让用户把刚才等过的又等一遍。
   */
  if (upd.checkPhase.value === 'downloading') {
    upd.forceReload()
    return
  }
  /**
   * `stuck`：`reg.update()` 自己挂死了（SW 安装卡死，实测永不返回）。
   * 这不是「等一等就好」，只有注销重装能恢复（实测重新注册 2 秒就成）。
   * 所以这里也直接强制刷新 —— 用户点的意思就是「把它弄好」。
   */
  if (upd.checkPhase.value === 'stuck') {
    upd.forceReload()
    return
  }
  /**
   * ⚠️ **没就绪时点这一行，绝不重载**（2026-12）。
   *
   * 用户的要求：「没准备好就应该一直显示下载准备中，无论后面多次点击
   * 获取都应该是这个，直到准备好了，才显示能更新的反馈词」。
   *
   * 所以这里只推一把后台准备，**不亮加载层、不 reload** ——
   * 旧实现在这里调 `applyUpdate()`，而它会现下载 + 等 25 秒 + 硬重置重载，
   * 用户看到的就是「转很久、版本没变」，还得再点一次。
   */
  if (upd.preparing.value || pendingUpdate.value) {
    upd.prepareUpdate()
    return
  }
  /**
   * 「上次更新未生效」：用户点这一行就是想再试一次更新，
   * 而不是想再做一次「检查」。所以先清掉失败标记，再走完整更新流程。
   */
  if (upd.updateFailed.value) {
    upd.updateFailed.value = false
    if (hasUpdate.value) onApplyUpdate()
    else upd.prepareUpdate()
    return
  }
  if (hasUpdate.value) onApplyUpdate()
  else onCheckUpdate()
}

async function onCheckUpdate() {
  // checkUpdate 内部已把超时、断网、SW 不支持分类带回，
  // 这里不再包一层 try/catch 把失败吞成「已是最新」。
  await upd.checkUpdate()
}

/**
 * 执行更新 —— **一律先亮加载层**。
 *
 * 早先这里是分叉的：SW 就绪走 `applyUpdate()`（有加载层），
 * 未就绪走裸 `location.reload()`（没有加载层）。
 * 用户在手机上点完只看到闪一下、版本还是旧的，完全不知道发生了什么。
 *
 * 现在统一交给 `applyUpdate()`：先亮层，再尽力让 SW 接管；
 * 真拿不到更新器时它内部才退化为裸重载 —— 那时加载层也已经亮着了。
 */
function onApplyUpdate() {
  upd.applyUpdate()
}

/**
 * 复制完整版本信息。
 *
 * 版本行只显 `v1.42.0`（sha 日常是噪声），但排查问题需要精确到提交，
 * 所以点一下把「版本 + sha + 构建时间」一起复制走，方便直接贴给别人。
 */
const copied = ref(false)

async function copyVersionInfo() {
  const text = `运维面试题库 v${APP_VERSION} · ${APP_SHA} · 构建于 ${formatBuiltAt()}`
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      // 非 HTTPS / 旧浏览器兜底：临时 textarea + execCommand
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch {
    copied.value = false
  }
}

/**
 * 安装引导：**列出全部平台**（iOS / 安卓 / 电脑），并标出当前设备。
 *
 * 2026-11 改版：早先按 UA 只显示当前平台那一套，导致「在电脑上打开时看不出
 * 手机上也能装成 App」—— 而题库正是碎片时间在手机上用的。
 * 现在一次全列（有下拉可收起，不占位置），任何设备打开都能看到移动端的安装方式。
 *
 * 平台与「是否已装好」都在浏览器里读，所以包在 computed 里延迟取，
 * 避免 SSR / 测试环境下直接访问 navigator 报错。
 */
const guide = computed(() => {
  if (typeof navigator === 'undefined') return installGuideAll({})
  const mm = typeof window !== 'undefined' && window.matchMedia
  return installGuideAll({
    ua: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    standalone: !!(mm && window.matchMedia('(display-mode: standalone)').matches),
    navStandalone: !!navigator.standalone,
  })
})

/** 当前平台的组（用来生成收起状态下的副标题） */
const currentGroup = computed(
  () => guide.value.groups.find((g) => g.platform === guide.value.current) || null,
)

/** 安装引导是否展开（默认收起，避免设置页被一大段步骤撑长） */
const guideOpen = ref(false)
</script>

<template>
  <div class="page">
    <AppHeader title="设置" />

    <!-- 外观 -->
    <h2 class="section-title">外观</h2>
    <div class="group card">
      <div class="row row--stack">
        <div class="row__main">
          <span class="row__icon row__icon--indigo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17">
              <path
                d="M15 3.5a7.5 7.5 0 1 0 5.5 12.4A8.5 8.5 0 0 1 15 3.5z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <div class="row__text">
            <span class="row__title">主题</span>
            <span class="row__desc">浅色 / 深色 / 跟随系统</span>
          </div>
        </div>
        <div class="seg">
          <button
            v-for="opt in themeOptions"
            :key="opt.value"
            class="seg__item"
            :class="{ 'seg__item--on': settings.theme === opt.value }"
            @click="settings.setTheme(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <!-- 玻璃质感：和主题同属外观，放在同一张卡片里 -->
      <div class="row row--stack">
        <div class="row__main">
          <span class="row__icon row__icon--teal" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17">
              <path
                d="M12 3.5c3.2 4 5.5 6.8 5.5 9.9a5.5 5.5 0 0 1-11 0c0-3.1 2.3-5.9 5.5-9.9z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <div class="row__text">
            <span class="row__title">玻璃质感</span>
            <span class="row__desc">{{ glassDesc }}</span>
          </div>
        </div>
        <div class="seg" role="radiogroup" aria-label="玻璃质感">
          <button
            v-for="opt in glassOptions"
            :key="opt.value"
            class="seg__item"
            :class="{ 'seg__item--on': settings.glass === opt.value }"
            role="radio"
            :aria-checked="settings.glass === opt.value"
            @click="settings.setGlass(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 数据管理 -->
    <h2 class="section-title">数据管理</h2>
    <div class="group card">
      <button class="row" @click="askConfirm('records')">
        <span class="row__icon row__icon--amber" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M6.5 7l.8 11.6A1.5 1.5 0 0 0 8.8 20h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <div class="row__text">
          <span class="row__title">清空学习记录</span>
          <span class="row__desc">已刷状态、掌握率、进度一并清除</span>
        </div>
        <span class="row__value">{{ study.reviewedCount }} 题</span>
        <span class="row__chev" aria-hidden="true">›</span>
      </button>

      <div v-if="confirming.records" class="confirm" role="alertdialog">
        <p class="confirm__text">
          确定清空全部学习记录？<br />
          <span class="muted">此操作不可恢复。</span>
        </p>
        <div class="confirm__actions">
          <button class="btn btn--plain btn--sm" @click="cancelConfirm('records')">取消</button>
          <button class="btn btn--danger btn--sm" @click="confirmClearRecords">确定清空</button>
        </div>
      </div>

      <button
        class="row"
        :disabled="!favCount"
        :class="{ 'row--disabled': !favCount }"
        @click="askConfirm('favorites')"
      >
        <span class="row__icon row__icon--rose" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <div class="row__text">
          <span class="row__title">清空收藏</span>
          <span class="row__desc">手动标记的重点题</span>
        </div>
        <span class="row__value">{{ favCount }} 题</span>
        <span class="row__chev" aria-hidden="true">›</span>
      </button>

      <div v-if="confirming.favorites" class="confirm" role="alertdialog">
        <p class="confirm__text">确定清空全部收藏？（{{ favCount }} 题）</p>
        <div class="confirm__actions">
          <button class="btn btn--plain btn--sm" @click="cancelConfirm('favorites')">取消</button>
          <button class="btn btn--danger btn--sm" @click="confirmClearFavorites">确定清空</button>
        </div>
      </div>
    </div>

    <!--
      安装到桌面：给用户一个「怎么变成 App」的入口。

      2026-11：展开后**列出全部平台**（手机两个 + 电脑），而不只是当前平台。
      这样在电脑网页上打开也能看到「手机上可以装成 App」，
      知道可以换到手机上用 —— 题库本来就是碎片时间在手机上用的。
      默认收起（`guideOpen = false`），不占设置页高度。
    -->
    <h2 class="section-title">安装到桌面</h2>
    <div class="group card">
      <button class="row row--btn" @click="guideOpen = !guideOpen">
        <div class="row__text">
          <span class="row__title">装成 App，离线也能刷题</span>
          <span class="row__desc">
            {{
              guide.installed
                ? '已在独立形态运行，可离线刷题'
                : 'iPhone / 安卓 / 电脑，各端的安装步骤'
            }}
          </span>
        </div>
        <span class="row__chev" :class="{ 'row__chev--open': guideOpen }" aria-hidden="true">›</span>
      </button>

      <div v-if="guideOpen" class="guide">
        <p v-if="guide.installed" class="guide__done">
          ✓ 已装好。当前就在独立形态里运行，断网也能刷题。
        </p>

        <!--
          三个平台全部列出，每个一块：
          标题行 = 平台名 + （当前设备时）一枚「当前设备」标记。
          当前设备那块不折叠，其它两块也全展开 —— 用户既然点开了，
          就是想看到「别的设备怎么装」，不用再一层层点。
        -->
        <section
          v-for="g in guide.groups"
          :key="g.platform"
          class="guide__group"
        >
          <h3 class="guide__group-title">
            {{ g.label }}
            <span v-if="g.platform === guide.current" class="guide__tag">当前设备</span>
          </h3>

          <p v-if="g.warning" class="guide__warn">⚠️ {{ g.warning }}</p>

          <ol class="guide__steps">
            <li v-for="(s, i) in g.steps" :key="i">{{ s }}</li>
          </ol>

          <!-- 安卓特有：失败时的备选路径（这块来自真实踩坑） -->
          <p v-if="g.fallback" class="guide__fallback">{{ g.fallback }}</p>

          <p class="guide__note">{{ g.note }}</p>
        </section>
      </div>
    </div>

    <!-- 关于 -->
    <h2 class="section-title">关于</h2>
    <div class="group card">
      <!--
        版本：只显 `v1.42.0`。
        sha 与构建时间日常是噪声，但排查问题时要精确到提交，
        所以点一下复制「版本 + sha + 构建时间」整串，方便直接贴给别人。
      -->
      <button class="row" :class="{ 'row--static': false }" @click="copyVersionInfo()">
        <div class="row__text">
          <span class="row__title">版本</span>
          <span class="row__desc">{{ copied ? '已复制完整信息' : builtAtText }}</span>
        </div>
        <span class="row__value">v{{ APP_VERSION }}</span>
      </button>
      <div class="row row--static">
        <div class="row__text"><span class="row__title">存储方式</span></div>
        <span class="row__value">{{ storageOk ? '本机 localStorage' : '不可用' }}</span>
      </div>
      <div class="row row--static">
        <div class="row__text"><span class="row__title">题库</span></div>
        <span class="row__value">{{ bank.total }} 题 · {{ CATEGORIES.length }} 分类</span>
      </div>

      <!--
        检查更新。
        有新版本时这一行**直接变成可执行的动作**（右侧「更新」按钮），
        而不是再额外加一行 —— 用户找到这里就是为了把版本更新掉，
        两行说同一件事只会让「关于」区块变长。

        副标题按阶段变化（检查中 / 下载中 / 可更新 / 失败原因），
        忙的时候禁用点击 —— 早先这行在弱网下会永久停在「正在检查…」。
      -->
      <button
        class="row"
        :class="{ 'row--accent': hasUpdate && !busy }"
        :disabled="busy"
        @click="onUpdateRowClick()"
      >
        <div class="row__text">
          <span class="row__title">
            {{ hasUpdate ? '有新版本可用' : pendingUpdate ? '正在准备新版本' : '检查更新' }}
            <span v-if="hasUpdate && remoteVersion" class="row__badge">v{{ remoteVersion }}</span>
          </span>
          <span class="row__desc">{{ updateDesc }}</span>
        </div>
        <span
          v-if="updateAction === '更新' || updateAction === '重试' || updateAction === '刷新' || updateAction === '再查'"
          class="row__value row__value--act"
          >{{ updateAction }}</span
        >
        <span v-else-if="busy || updateAction === '准备中'" class="row__value">
          <span class="spin" aria-hidden="true"></span>
        </span>
        <span v-else class="row__value">{{ updateAction }}</span>
      </button>

      <!-- 开源地址：直接跳转，方便 star / 反馈问题 -->
      <a class="row" :href="REPO_LINKS.home" target="_blank" rel="noopener noreferrer">
        <div class="row__text">
          <span class="row__title">GitHub 开源地址</span>
          <span class="row__desc">查看源码、提交问题、给个 Star ⭐</span>
        </div>
        <span class="row__value">›</span>
      </a>
    </div>

    <p class="foot muted">数据只存在本机浏览器，清除浏览器数据或换设备会丢失。</p>

    <Transition name="toast">
      <div v-if="toastText" class="toast" role="status">{{ toastText }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.group {
  padding: 0 14px;
  overflow: hidden;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 10px 0;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
  color: var(--c-text);
}
.row:last-child {
  border-bottom: none;
}
.row:active {
  background: var(--glass-bg-strong);
}
.row--static {
  cursor: default;
}
.row--static:active {
  background: none;
}
.row--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.row--stack {
  flex-direction: column;
  align-items: stretch;
  gap: 9px;
}
.row__main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.row__icon {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.row__icon--indigo {
  color: var(--c-primary);
  background: var(--c-primary-weak);
}
.row__icon--teal {
  color: var(--c-tag-teal, #0d9488);
  background: rgba(13, 148, 136, 0.12);
}
.row__icon--amber {
  color: var(--c-warning);
  background: rgba(250, 173, 20, 0.14);
}
.row__icon--rose {
  color: var(--c-danger);
  background: var(--c-danger-weak);
}
.row__text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.row__title {
  font-size: 13.5px;
  font-weight: 500;
}
.row__desc {
  font-size: 10.5px;
  color: var(--c-text-3);
}
.row__value {
  flex-shrink: 0;
  font-size: 12.5px;
  color: var(--c-text-3);
}

/**
 * 「有新版本」状态的强调样式。
 *
 * 用主题色（`--c-primary`）而不是橙色 —— 橙色是为了在首页抢注意力，
 * 但在设置页里它是**一个正常的操作项**，跟主题色一致才不会突兀。
 */
.row--accent .row__title {
  color: var(--c-primary);
  font-weight: 700;
}
.row__value--act {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
}
/*
 * 行内小转圈：检查/下载中时替代右侧文字。
 * 用纯 CSS 的 conic-gradient + mask，不用 SVG —— 只有 14px，SVG 反而更重。
 * 必须尊重 reduced-motion：前庭功能敏感的用户看旋转会不适。
 */
.spin {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: conic-gradient(from 0deg, transparent 0%, var(--c-primary) 100%);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 0);
  mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 0);
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
    /* 不转的时候画成实心圆环，仍然表意「进行中」 */
    background: var(--c-primary);
    opacity: 0.55;
  }
}
/* 版本号小徽标，贴在标题后面 */.row__badge {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--c-primary-weak);
  color: var(--c-primary);
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  vertical-align: middle;
}
.row__chev {
  flex-shrink: 0;
  font-size: 16px;
  color: var(--c-text-3);
  line-height: 1;
  transition: transform 0.18s ease;
}
.row__chev--open {
  transform: rotate(90deg);
}

/* ---------- 安装引导 ---------- */
.guide {
  padding: 4px 0 12px;
  border-top: 1px solid var(--c-border);
}
.guide__done {
  margin: 12px 0 0;
  font-size: 13px;
  color: var(--c-success);
  line-height: 1.6;
}
.guide__warn {
  margin: 12px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-warning);
}
.guide__steps {
  margin: 10px 0 0;
  padding-left: 20px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--c-text);
}
.guide__steps li {
  margin-bottom: 4px;
}
.guide__fallback {
  margin: 10px 0 0;
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--c-danger-weak);
  font-size: 12px;
  line-height: 1.65;
  color: var(--c-danger);
}
.guide__note {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-text-2);
}

/**
 * 平台分组：三个平台各自成块，块之间用细分隔线分开。
 *
 * 用分隔线而不是给每块加卡片边框 —— 它们在同一个 `.group.card` 里，
 * 再加边框会出现「卡中卡」的嵌套感。
 */
.guide__group {
  padding: 14px 0 4px;
}
.guide__group + .guide__group {
  border-top: 1px solid var(--c-border);
}

/**
 * 平台名 + 「当前设备」标记。
 *
 * 标记用小圆角胶囊，颜色走主色 —— 它只是「提示你在哪一端」，
 * 不是警告，不该用警示色。
 */
.guide__group-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--c-text);
  display: flex;
  align-items: center;
  gap: 8px;
}
.guide__tag {
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--c-primary);
  background: var(--c-primary-weak);
}

.seg {
  display: flex;
  padding: 3px;
  gap: 3px;
  border-radius: 9px;
  /* 轨道也走玻璃：半透明底 + 内高光 + 背景模糊；用 inset 阴影画边，不占尺寸 */
  background: var(--glass-bg);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
}
.seg__item {
  flex: 1;
  height: 32px;
  padding: 0 12px;
  border-radius: 7px;
  font-size: 12.5px;
  color: var(--c-text-2);
}
.seg__item--on {
  background: var(--c-primary);
  color: #fff;
  font-weight: 500;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--c-primary) 35%, transparent),
    inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.confirm {
  padding: 11px 0 13px;
  border-bottom: 1px solid var(--c-border);
}
.confirm__text {
  margin: 0 0 9px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text);
}
.confirm__actions {
  display: flex;
  gap: 8px;
}
.btn--sm {
  height: 34px;
  padding: 0 14px;
  border-radius: var(--radius-sm);
  font-size: 13px;
}
.btn--danger {
  background: var(--c-danger);
  color: #fff;
  font-weight: 500;
}

.foot {
  margin: 16px 2px 8px;
  font-size: 10.5px;
  line-height: 1.7;
  text-align: center;
}

.toast {
  position: fixed;
  left: 50%;
  bottom: calc(var(--tabbar-h) + var(--safe-bottom) + 16px);
  transform: translateX(-50%);
  padding: 8px 16px;
  border-radius: 18px;
  font-size: 12.5px;
  color: #fff;
  background: rgba(0, 0, 0, 0.78);
  z-index: 60;
  pointer-events: none;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(6px);
}
</style>
