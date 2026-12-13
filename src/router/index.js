import { createRouter, createWebHistory, createWebHashHistory } from 'vue-router'
import { useBankStore } from '@/stores/bankStore'

/**
 * 路由：history 模式（部署需 rewrite，见 README）。
 *
 * P2 TODO（未实现）：
 * 1. 零配置部署：可改为 createWebHashHistory，URL 变成 /#/bank 形式。
 * 2. PWA 离线：接入 vite-plugin-pwa 后无需改本文件。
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

export default router
