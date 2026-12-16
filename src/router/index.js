import { createRouter, createWebHistory, createWebHashHistory } from 'vue-router'
import { useBankStore } from '@/stores/bankStore'

/**
 * 路由：history 模式（部署需 rewrite，见 README）。
 *
 * 关于零配置部署：本项目用 history 模式 + GitHub Pages 的 404 回退。
 * 想彻底免 rewrite 可改为 createWebHashHistory（URL 变成 /#/bank），
 * 但那会让所有已有分享链接失效，**不是随手可改的开关**。
 *
 * PWA 离线已接入 vite-plugin-pwa（见 vite.config.js），本文件无需配合。
 */

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: '运维面试题库' },
  },
  {
    path: '/bank',
    name: 'bank',
    component: () => import('@/views/BankView.vue'),
    meta: { title: '题库' },
  },
  {
    path: '/question/:id',
    name: 'question',
    component: () => import('@/views/QuestionView.vue'),
    meta: { title: '题目详情', parent: '/bank' },
  },
  {
    path: '/practice',
    name: 'practice',
    component: () => import('@/views/PracticeView.vue'),
    meta: { title: '刷题' },
  },
  {
    path: '/favorites',
    name: 'favorites',
    component: () => import('@/views/FavoritesView.vue'),
    // 收藏 / 错题本都从「我的」进入，所属 Tab 因而指向 /me
    meta: { title: '收藏', parent: '/me' },
  },
  {
    path: '/wrong',
    name: 'wrong',
    component: () => import('@/views/WrongView.vue'),
    meta: { title: '错题本', parent: '/me' },
  },
  {
    path: '/me',
    name: 'me',
    component: () => import('@/views/MeView.vue'),
    meta: { title: '我的' },
  },
  {
    /**
     * 个人资料：编辑卡片上的六项 —— 名称 / 格言 / 微信 / QQ / 邮箱 / 仓库。
     * 从「我的」卡片右上角进入（页面结构见 MeView 的 `.profile__actions`），
     * 返回也回「我的」，与 /settings 同级。
     */
    path: '/profile',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { title: '个人资料', parent: '/me' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { title: '设置', parent: '/me' },
  },
  {
    path: '/career',
    name: 'career',
    component: () => import('@/views/CareerView.vue'),
    /**
     * 岗位方向专题。
     *
     * 列表与详情共用一个路由（详情是 `?id=sre`）——
     * 两者共享「读题库 → 算统计」这段准备逻辑，拆两个路由要复制两遍。
     * parent 指向 /me：从「我的」进来，返回也回「我的」。
     */
    meta: { title: '岗位方向', parent: '/me' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
]

/**
 * 路由模式由环境变量决定，避免「为部署改源码、事后忘记改回」的坑：
 * - 默认：history 模式（需要服务器 rewrite，如 Nginx/Vercel/Netlify）
 * - VITE_ROUTER_MODE=hash：hash 模式（零配置，适合 GitHub Pages 等不支持 rewrite 的托管）
 */
const USE_HASH = import.meta.env.VITE_ROUTER_MODE === 'hash'

const router = createRouter({
  history: USE_HASH
    ? createWebHashHistory()
    : createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

const APP_NAME = '运维面试题库'

/**
 * 哪些路由**真的需要答案**（answer/explanation/options）。
 *
 * 2026-12 修复「移动端题库加载特别久」：
 * 早先这里是 `if (to.name !== 'home') bank.load()` —— 只要不是首页，
 * 就拉**索引 + 全部 58 个答案分片（原始约 5.2 MB）**。
 *
 * 但 `/bank` 列表页只渲染摘要字段（题干/分类/难度），答案一个都用不到；
 * `/favorites`、`/wrong` 也只是按 id 过滤索引。于是在 4G 上点「题库」，
 * 要等 5.2 MB 分片跑完才出列表 —— 实测 **6 秒以上**，
 * 而索引本身 TTFB 只有 441ms。
 *
 * 现在按路由区分（见 `ANSWER_ROUTES`）：
 * - 在 `ANSWER_ROUTES` 里（`question` 详情、`practice` 刷题）→ `load()`（全量）
 * - 其余非首页路由 → `loadIndex()`（只要摘要，体积约为全量的 1/8）
 *
 * 具体页面若后来又需要答案，自己调 `hydrateCategory()` 补即可 ——
 * `QuestionView` / `PracticeView` 本来就是这么做的。
 */
const ANSWER_ROUTES = new Set(['question', 'practice'])

router.afterEach((to) => {
  const title = to.meta?.title
  document.title = title ? `${title} · ${APP_NAME}` : APP_NAME

  // 非首页进入时确保题库就绪（失败由页面自身展示 error 态）
  if (to.name === 'home') return

  const bank = useBankStore()
  if (ANSWER_ROUTES.has(to.name)) {
    bank.load().catch(() => {})
  } else {
    bank.loadIndex().catch(() => {})
  }
})

/**
 * 懒加载 chunk 取不到时，**不要让路由静默卡死**。
 *
 * 2026-12 用户反馈：「更新了 1.4.5，移动端点击题库还是加载很久，
 * 但一刷新当前页面就出来了」。
 *
 * 这个「刷新就好」是决定性线索 —— 说明数据没问题、网络也没问题，
 * 卡的是**切换那一下**：SPA 的每个视图是 `() => import('@/views/xxx.vue')`，
 * 构建后变成带 hash 的独立 chunk（如 `BankView-DyBrN88f.js`）。
 * 发版后旧 hash 的文件被新部署覆盖，正在运行的旧页面再去 import 就 404。
 *
 * 实测（线上 v1.4.5，把 BankView chunk 拦成 404）：
 * 点「题库」→ **URL 停在 `#/` 不动、没有骨架屏、也没有任何报错**，
 * 25 秒后仍然如此；用户看到的就是「点了没反应 / 一直在加载」。
 * 而刷新会重新取 index.html，拿到新 chunk 名，于是「一刷新就出来了」。
 *
 * 修法：捕获这类 chunk 加载错误，直接硬跳一次（`location.replace`）
 * 去取新版本。**只自动重试一次**（`RELOAD_FLAG` 挡住死循环）——
 * 万一重试后还是失败（真的断网），就交给页面正常报错，不能无限刷新。
 */
const RELOAD_FLAG = 'dsh:chunk-reload-at'

/** 判断是不是「chunk 取不到」这一类错误 */
export function isChunkLoadError(error) {
  const msg = String(error?.message || error || '')
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /ChunkLoadError/i.test(msg)
  )
}

/**
 * 构造「重试一次」的跳转地址。
 * hash 模式：`/app/#/bank`；history 模式：`/app/bank`。
 */
export function buildChunkReloadUrl(to, { useHash, baseUrl } = {}) {
  const target = to?.fullPath || window.location.hash.slice(1) || '/'
  const base = (baseUrl || '/').replace(/\/$/, '')
  return useHash ? `${base}/#${target}` : `${base}${target}`
}

/**
 * chunk 取不到时的处理：**最多自动跳一次**。
 *
 * @returns {string|null} 需要跳转的地址；null 表示不跳
 *   （不是 chunk 错误，或 60 秒内已经重试过）。
 */
export function handleChunkLoadError(error, to, options = {}) {
  if (!isChunkLoadError(error)) return null

  const { useHash, baseUrl, now = Date.now(), storage } = options
  const store = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : null)

  let last = 0
  try {
    last = Number(store?.getItem(RELOAD_FLAG) || 0)
  } catch {
    // 隐私模式下 sessionStorage 可能不可用，当作没重试过
  }

  // 60 秒内只自动重试一次，避免「取不到 chunk → 刷新 → 还是取不到」死循环
  if (now - last < 60_000) return null

  try {
    store?.setItem(RELOAD_FLAG, String(now))
  } catch {
    // 存不进去也不影响本次跳转；最坏情况是下次可能再跳一次
  }

  return buildChunkReloadUrl(to, { useHash, baseUrl })
}

router.onError((error, to) => {
  const url = handleChunkLoadError(error, to, {
    useHash: USE_HASH,
    baseUrl: import.meta.env.BASE_URL,
  })
  // 带上原目标路由，刷新后直接落到用户想去的页面，而不是退回首页
  if (url) window.location.replace(url)
})

export default router
