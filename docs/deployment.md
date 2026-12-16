# 部署与运维

> 说明「怎么构建、怎么上线、出问题怎么查」。
> 架构见 [architecture](architecture.md)，协作规范见 [conventions](conventions.md)。

## 先理解：为什么需要 rewrite

项目默认使用 **history 路由**（`createWebHistory`），URL 是 `/bank`、`/question/3` 这样的真实路径。
服务器找不到对应文件时，**必须回退到 `index.html`** 让前端路由接管，否则刷新子页面会 404。

```
用户访问 /bank  →  服务器没有 bank.html  →  [未配置] 404
                                        →  [已配置] 返回 index.html → 前端路由渲染题库页
```

首页 `/` 永远正常，所以**这个坑只在刷新/直接分享子页面时出现**，很容易上线后才发现。

## 构建

```bash
npm install
npm run build          # 产物在 dist/
npm run preview        # 本地预览构建产物（127.0.0.1:5274）
```

构建脚本是 `scripts/build.mjs`（不是直接 `vite build`），它包裹了
`stripSourceData`（从产物里剔除 `questions.json` 源文件）等插件。

## 部署到根路径

直接把 `dist/` 传上去。仓库已带各平台配置：

**Vercel**（`vercel.json`）

```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

**Netlify**（`netlify.toml`）

```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

**Nginx**（完整片段见 `deploy/nginx.conf.snippet`）

```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

> ⚠️ 只写 `root` + `index` 是不够的，必须加 `try_files`，否则刷新 `/bank` 会 404。

**其他静态托管**（GitHub Pages / OSS / COS / 宝塔等）：
找到「404 回退到 index.html」的开关打开；没有该功能的，用 hash 模式。

## 部署到子目录

默认构建产物引用绝对路径 `/assets/...`，**直接放子目录会白屏**。构建时指定 `BASE_PATH`：

```bash
# Linux / macOS
BASE_PATH=/ops/ npm run build

# Windows PowerShell
$env:BASE_PATH='/ops/'; npm run build
```

产物路径变成 `/ops/assets/...`，`index.html`、路由、题库数据会同步适配
（代码里所有资源路径都走 `import.meta.env.BASE_URL`，无需改业务代码）。

Nginx 对应配置：

```nginx
location /ops/ {
    alias /usr/share/nginx/html/ops/;
    try_files $uri $uri/ /ops/index.html;
}
```

## 不想配 rewrite？改用 hash 模式

**不用改源码**，构建时指定环境变量即可：

```bash
VITE_ROUTER_MODE=hash BASE_PATH=/你的子目录/ npm run build
```

URL 变成 `/#/bank`、`/#/question/3`。**任何静态托管、甚至直接双击 html 都能用，零配置**。
代价是 URL 带 `#`，不好看，且部分统计/分享工具处理 hash 不佳。

## GitHub Pages（已配置自动部署）

**线上地址：https://fanggafa.github.io/OpsInterview-Bank-H5/**

`.github/workflows/deploy-pages.yml` 在推送 `main` 后自动发布，
含 `configure-pages` 的 `enablement: true`，**首次部署会自己开启 Pages**。

工作流已处理 Pages 的两个特殊要求：

| 要求 | 处理方式 |
|---|---|
| 项目站点在子路径下 | 自动设 `BASE_PATH=/<仓库名>/` |
| **Pages 不支持服务器端 rewrite** | 自动用 `VITE_ROUTER_MODE=hash` |

> ⚠️ 这一点很关键：已实测确认，history 模式在纯静态托管上，`/bank`、`/question/1`
> 都会直接 404，只有首页能用。所以 Pages 必须用 hash 模式。

**hash 模式的固有行为**：

- ✅ 分享 `.../#/question/3` 可直达详情
- ❌ 分享 `.../bank`（不带 `#`）会 404 —— 不是 bug

## 部署后必须验证的 4 件事

按顺序点一遍，前两条最容易踩：

1. **直接刷新子路由**：打开 `/bank` 后按 F5 → 不能 404
2. **深链接直达**：把 `/question/3` 发给别人打开 → 能正常显示
3. **题库加载**：题库页能看到题
4. **手机真机**：微信内置浏览器打开 → 布局正常、能滑动切题

> `npm run preview` 对所有路径都返回 200，**不能代表线上一定没问题**
> （那是预览服务器的默认行为）。真正要验证的是部署平台上的 rewrite 配置。

## 缓存与更新

| 资源 | 策略 |
|---|---|
| `assets/*`（文件名带 hash） | 长缓存（`expires 1y` + `immutable`） |
| `index.html` | **不要强缓存**，否则引用旧 hash 资源 → 白屏 |
| `data/questions-index.json` 与分片 | 建议 `no-cache`，更新题库后刷新即生效 |

## 其他注意事项

| 事项 | 说明 |
|---|---|
| **HTTPS** | 必须用。微信内打开、`prefers-color-scheme` 都依赖安全上下文 |
| 数据存储 | 学习记录存**用户浏览器本地**，换设备/清缓存即丢失 |
| CDN | 若走 CDN，记得在 CDN 层也配「404 → index.html」 |
| 微信分享 | 卡片标题取 `index.html` 的 `<title>`；自定义需接 JSSDK |
| 多环境 | localStorage key 固定 `oi_*`，同域名下不同部署会共用记录 |

## 故障速查

| 现象 | 原因 | 解决 |
|---|---|---|
| 首页正常，刷新 `/bank` 404 | 缺 rewrite 回退 | 加 `try_files $uri $uri/ /index.html;`，或改 hash 模式 |
| 全白，控制台 `Failed to load module script` | 子目录部署但没设 base | `BASE_PATH=/子目录/ npm run build` |
| 白屏且旧 hash 文件 404 | `index.html` 被强缓存 | 给 `index.html` 设 `no-cache` |
| 题库页一直转圈 / 加载失败 | 索引或分片路径错、未上传，或改了题库没重新生成分片 | 确认 `dist/data/questions-index.json` 与 `dist/data/answers/manifest.json` 存在；本地 `npm run split:data` 再构建；点页面「重试」 |
| CDN 后面仍 404 | CDN 层没配回退 | 在 CDN 的「自定义错误页 / 回源规则」里也做 404→index.html |
| 手机上滑动切题没反应 | 极老内核未触发 pointer 事件 | 用键盘/按钮切题 |
| 深色模式不跟随系统 | 不支持 `prefers-color-scheme` 或非 HTTPS | 手动固定为深色；生产用 HTTPS |

## CI

`.github/workflows/ci.yml` 在每次 push / PR 到 `main` 自动执行，
顺序刻意把编码检查放在最前（编码坏了会污染后面所有步骤的排查）：

```
编码检查 → 题库校验 → 单元测试 → 构建 → BASE_PATH 构建 → 校验产物 → 上传 artifact
```

- Node 20.x 与 22.x 双版本矩阵
- 构建产物在 Actions 页面可直接下载部署
- 同分支新推送自动取消旧任务

### CI 突然变慢怎么排查

**先分清是「步骤变慢」还是「runner 开销」**：

```
runner 开销 = job 总耗时 − 各 steps 耗时之和
```

```bash
curl -s "https://api.github.com/repos/<owner>/<repo>/actions/runs/<run_id>/jobs" \
  | jq -r '.jobs[] | "\(.name)\t\(.started_at)\t\(.completed_at)"'
```

若「步骤之和」明显小于「总耗时」，说明是 runner 排队/启动开销，优化步骤没有意义。

## PWA 离线

目标场景：**通勤/地铁没网时也能刷题**。

**缓存策略：外壳预缓存 + 分片运行时缓存（2026-11 变更）**

| 内容 | 位置 | 体积 |
|---|---|---|
| JS / CSS / HTML / 图标 | **precache**（SW 安装时写入） | 约 1.65 MB（45 条） |
| `questions-index.json` | **precache**（`additionalManifestEntries` 单独加回） | 422 KB |
| **58 个**答案分片 | **runtimeCaching**（`CacheFirst`，缓存名 `answers-shards-<构建时间戳>`） | 约 **6.0 MB**（原始，gzip 后更小） |

> **为什么不再全量预缓存**：早先 `globPatterns` 含 `json`，把当时 **34 个**分片（4.37 MB）
> 也塞进 precache，实测 `precache 81 entries (~6.0 MB)`。
> 后来题量涨到 58 个分片（5.98 MB 原始），这条理由只会更成立。
> 后果是**每次发版后首次使用明显卡顿** —— 用户反馈「更新完立马用非常卡，
> 页面切换、按钮点击都卡顿甚至无反应，过一阵子才正常」：
>
> ① SW 安装时一口气下载 4.37 MB 并写 Cache Storage，主线程与磁盘争用；
> ② 同时首屏还要解析 460 KB 索引；
> ③ `fetchJSON` 用 `cache: 'no-cache'`，每个请求都要跟正在写入的 cache 抢。
>
> 改后 SW 安装只需处理 1.65 MB（**降 73%**），安装瞬间完成。

#### ⚠️ 一次真实事故：用户手机「永远停在 2892 题」

> 用户反馈：手机上题库始终是 2892 题，怎么刷新都不更新。
>
> **根因是两件事叠加**：
>
> **① cacheName 固定 + 保留期 365 天**
>
> 答案分片用的是 `CacheFirst` + 固定缓存名 `answers-shards` + `maxAgeSeconds: 365 天`。
> 分片文件名不带 hash（就是 `answers/<分类>.json`），一旦缓存，
> **一年之内任何请求都命中旧缓存，永远不回源**。
>
> 关键在于：`cleanupOutdatedCaches` 只清理 **precache manifest** 里的旧条目，
> 对 `runtimeCaching` 产生的缓存桶**完全不管**。
> 所以 SW 换了新版本、索引也更新成 30xx 题了，
> 但点进题目读的还是那份 2892 题时期的旧分片 —— **索引与分片对不上**。
>
> **② `registerType: 'prompt'` + `skipWaiting: false`**
>
> 用户不点「立即更新」，新 SW 就永远不接管。而内置的自动检查是**每小时一次**，
> 用户发版后想立刻看新版没有入口。
>
> **修复**：
>
> | 改动 | 作用 |
> |---|---|
> | cacheName 带构建时间戳 `answers-shards-202611270502` | 每次构建 = 全新缓存桶，必然重新拉取 |
> | `maxAgeSeconds` 365 天 → **30 天** | 旧桶不会长期堆积（分片是派生数据，删了会自动重拉） |
> | 新增「检查更新」按钮 | 用户不必等一小时的定时器 |
> | 注入构建版本号（version + sha + 构建时间） | 能判断「手机上是不是旧版本」 |
>
> **教训**：用 `runtimeCaching` 缓存**文件名不带 hash 的静态数据**时，
> cacheName 必须随构建变化，否则 SW 更新对这份数据毫无意义。
> 那个「一年」的保留期设得太随意 —— 因为分片的有效性完全依附于构建版本，
> 长保留期没有任何好处。

#### ⚠️ 第二次事故：`revision: null` —— 版本号是新的，题库是旧的

**症状**（比第一次更迷惑）：

```
版本显示 v1.0.0 · ece1d10 · 2026-11-27 13:47   ← 是最新的
题库显示 2892 题                                ← 是旧的
电脑和手机都是如此
```

外壳更新了、版本号更新了，**唯独题库数量还是旧的**。

**根因**：`questions-index.json` 的 precache 条目写的是 `revision: null`。

Workbox 用 `(url, revision)` 作为预缓存条目的缓存键：

| revision | 行为 |
|---|---|
| `null` | 键恒定 → **无论 SW 怎么升级都不重新下载** |
| 内容哈希 | 内容一变就重新下载 |

所以即使 `sw.js` 换了新版、`index-xxx.js` 也换了，浏览器仍然从旧 precache
读那份 2892 题的索引 —— 决定「有多少题」的正是这个文件。

**当初为什么写成 null**：注释里的理由是「避免每次重算 460 KB 的摘要」。
典型的**优化了无关紧要的点，换来一个致命 bug** —— 摘要只在构建时算一次，
成本几乎为零。

**修复**：改用内容哈希。

```js
additionalManifestEntries: [
  {
    url: 'data/questions-index.json',
    revision: hashFile('dist/data/questions-index.json'),   // sha256 前 16 位
  },
],
```

`hashFile` 读的是 `public/data/questions-index.json`（构建开始时 `dist` 还没生成），
文件缺失时退化为构建时间串，保证仍然「每次构建 revision 都会变」。

**审计结果**（修复后）：

```
precache 条目 44 个
revision: null 的 34 个 → 全在 assets/ 下（文件名自带 hash，安全）
data/ 下 revision: null → 0 个 ✓
data/questions-index.json rev="3d1c7ba2e0dd2ff4" ✓
```

**判据（写进 CI）**：凡是 `data/` 下的 precache 条目，**revision 不能是 null**。
`assets/` 下的可以，因为 Vite 产出的文件名本身带内容哈希。

> **两次事故的共同点**：都是「文件名不带 hash 的资源 + Workbox 的缓存键机制」。
> 第一次是 `runtimeCaching` 的 `cacheName`，第二次是 precache 的 `revision`。
> **记住这条规则**：任何不带 hash 的静态资源，其缓存标识必须随构建/内容变化。

#### 版本标识与定位「用户跑的是哪次提交」

页面上的 `v1.0.0 · 9904dbd · 2026-11-27 13:02` 来自构建期注入
（`vite.config.js` 的 `buildVersionInfo()` → `define`）。

**`9904dbd` 是 Git 提交哈希的前 7 位**，不是自定义编号：

```bash
git rev-parse --short HEAD     # 9904dbd8c46134fa52... → 取前 7 位
```

完整的 40 位才是 SHA-1 全值。7 位是**缩写形式**，GitHub 与 git 都支持用它反查：

| 查法 | 命令 / 操作 |
|---|---|
| 网页 | `https://github.com/fanggafa/OpsInterview-Bank-H5/commit/9904dbd` |
| 搜索框 | 粘贴 `9904dbd` |
| 本地 | `git show 9904dbd` |

Git 用前缀匹配展开缩写，并会检测前缀冲突（撞了会要求输更长）。7 位 = 2680 万组合，
个人项目实际不会撞。

**排障流程**：

```bash
# 1. 记下用户报的 sha
# 2. 对比 main 的最新提交
git log origin/main -1 --format='%h %s'

# 一致   → 版本不是问题，转查数据缓存 / localStorage
# 不一致 → 用户是旧版本，引导「检查更新」或卸载重装
```

**为什么不用 `git describe`**：

`actions/checkout@v5` 默认 **`fetch-depth: 1`（浅克隆）**。
`git describe` 需要 tag 历史，浅克隆下会报错；而 `git rev-parse --short HEAD`
只读 HEAD，浅克隆下依然可用。

**边界情况**：

⚠️ **本地有未提交改动时，sha 不准确** —— 它指向的是上一个提交，
但产物已包含未提交内容。CI 构建天然没有这个问题（checkout 的是确定提交）。

⚠️ **构建失败时启用的是上一次的产物**。Pages 部署失败不会自动回滚到上一个成功版本，
用户的 sha 可能对应一个「已构建但未成功部署」的提交 —— 排查时以
Actions 的部署记录为准，而不是只看 sha。

**离线能力如何保证**：分片由 `prewarmCache()` 在**页面空闲时分批**喂给 SW
（`requestIdleCallback`、一次一个、失败跳过），约十几秒内全部就位；
此后用户点开任何分类都命中缓存。索引留在 precache，保证离线也能打开列表与统计。

> **预热有三个必须写对的点（都踩过，已由回归测试守住）**：
>
> 1. **URL 必须补 `.json` 后缀**。manifest 里的 `slugs` 是 `dns` 这种裸名，
>    而 `urlPattern` 是 `/\/data\/answers\/.*\.json$/`。早先拼 `${slug}`，
>    请求 `/data/answers/dns` 虽返回 200 但**不匹配缓存规则**，
>    症状是「发出 34 个请求，缓存里只有 manifest.json 一条」。
> 2. **只在页面已被 SW 接管时预热**（`navigator.serviceWorker.controller` 非空）。
>    因为配了 `clientsClaim: false`，**首次访问 controller 恒为 null**，
>    这次会话的所有 fetch 都不经过 SW，运行时缓存规则不生效。
>    所以预热发生在**第二次及以后的页面加载**。
> 3. **用 `requestIdleCallback` + 一次一个**，不要并发打满带宽与主线程 ——
>    否则等于把卡顿从 SW 安装搬到了页面里。

**更新策略：后台准备 + 首页横幅提示 + 加载缓冲层**（`registerType: 'prompt'`）。

新版本安装完成后**不自动接管**。下载不再绑在用户点击上 ——
探针发现服务器 sha 变了就调 `prepareUpdate()` **在后台下载**，
界面按「真的能更新了吗」分成三态：

| 状态 | 判据 | 首页横幅 | 设置页「关于」行 | 点击行为 |
|---|---|---|---|---|
| 无更新 | 探针一致 | 不显示 | 「检查更新」 | 触发检查 |
| **准备中** | `preparing` 为真、`canApplyNow()` 为假 | 「正在下载新版本 · 准备中」（转圈） | 「正在准备新版本」+ 转圈 | **什么都不做**，不重载、不亮加载层 |
| **可更新** | `canApplyNow()` 为真（**真有 waiting worker**） | 「新版本已就绪 · 立即更新」 | 「有新版本可用」+「更新」 | `updateSW(true)` → 立即接管 |

> **关键：判据必须是有没有 waiting worker，不能是"远端 sha 变了"。**
> 早先设置页用 `needRefresh || remoteState === 'stale'` 当"可更新"，
> 而 `stale` 只说明服务器上新了、**新 SW 可能一个字节都没下载** ——
> 用户点下去只能陪跑一轮 25 秒下载再失败，这就是「假转圈」的来源。

点「立即更新」后，`UpdateOverlay` 立刻盖住整屏显示加载动画
（环形转圈 + 「正在更新」+ 底部进度条），作为**发版后首次加载的缓冲**：

- 状态落 `sessionStorage`，**跨刷新保持** —— SW 接管会重载页面，
  新实例读回标记继续显示，直到首屏渲染完成才淡出
- 最短展示 900ms（太短会闪一下、反而像故障），最长 12s 兜底（不把用户困住）
- 尊重 `prefers-reduced-motion`：关掉旋转与横移动画

> **为什么是首页横幅，而不是居中弹窗**（2026-12 反转了 2026-11 的决定）：
>
> 2026-11 曾用居中弹窗，理由是「位置正中，不会被看漏」。但实测它有个
> **致命前提**：只在 workbox 恰好报 `waiting` 时才弹。用户在设置页手动点更新时
> 反而看不到它 —— 那正是他最需要反馈的时刻。
>
> 现在改成**首页首屏横幅**（`UpdateBanner`，挂在 `.page` 最前、hero 之上）：
>
> - **无条件可达**：打开 App 就看到，不用去找设置页
> - **两种措辞**：准备中 / 可更新，与设置页行完全同一套判据
> - **不做视觉干扰**：用主题色浅卡片（`--c-card`/`--c-border`/`--c-primary`），
>   **不是**橙色警示横幅（2026-11 删它的理由之一就是橙得太突兀），
>   非 sticky、不遮内容、可「稍后」收起
> - 「稍后」只作用于本次会话（`dismissed` 是内存 ref），**不改变就绪状态**

#### ⚠️ 存量用户为什么升不上来 —— 版本探针（2026-11 新增）

**"能更新"有一个前提**：新 SW 必须已装好并进入 waiting。
但对**装着旧版本的用户**，这个前提经常不成立：

| 障碍 | 说明 |
|---|---|
| 旧 SW 不主动检查 | 旧代码是**每小时**一次，用户可能几周不重开 App |
| 检查时 App 必须开着 | 关着就不会触发 |
| 提示被「稍后」关掉 | 本次会话不再提示，而用户可能一直不重开新会话 |
| 提示本身被忽略 | 用户可能正专注刷题，随手关掉 |

结果就是：**修复已经发了，用户却一直用着有问题的旧版本，而他自己毫不知情。**

**解法：不依赖 SW 生命周期的静态探针 + 后台下载。**

```
构建时生成 dist/data/version.json
        ↓
前端每 5 分钟 fetch 一次（NetworkOnly，永不缓存）
        ↓
比对 sha 与本地 __APP_SHA__
        ↓
不一致 → 首页横幅出现在"准备中"，同时后台 prepareUpdate() 下载
        ↓
装好（真有 waiting worker）→ 横幅转"立即更新"，设置页同步变"更新"
```

| 组件 | 文件 | 职责 |
|---|---|---|
| 版本文件 | `scripts/vite-plugin-version-file.mjs` | 构建后写 `dist/data/version.json` |
| 缓存策略 | `vite.config.js` `runtimeCaching` | `NetworkOnly`，且**排在 answers 规则之前** |
| 探测 + SW + 加载层 | `src/composables/useAppUpdate.js` | **唯一**的更新入口；三态探针 + 后台下载 + SW 生命周期 + 加载层 |
| UI | `src/components/UpdateBanner.vue` | 首页首屏横幅（准备中 / 立即更新，可「稍后」收起） |
| UI | `src/views/SettingsView.vue` | 「关于 → 检查更新」行，按阶段显示检查/准备中/可更新/失败 |

> **合并说明**：更新相关状态机只有 `useAppUpdate` 一处实现。此前拆成
> `useVersionCheck.js`（远端 sha 探针）与 `usePwaUpdate.js`（SW 生命周期）两个
> composable、由设置页用 `||` 拼结论，两套互不知情的状态机直接导致了四个线上症状。
> **别再拆回去。**

**四个关键设计**：

⚠️ **必须 `NetworkOnly`，不能 `NetworkFirst`**
NetworkFirst 在网络失败时回落缓存 → 返回过期版本号 → 前端误判「已是最新」，
恰好掩盖了正需要更新的情况。拿不到就让它失败，前端按 `unknown` 处理。

⚠️ **必须排在 answers 规则之前**
workbox 按数组顺序匹配，先命中先生效。顺序反了会被 `answers` 的规则吃掉。

⚠️ **比较用 `sha` 而不是 `version`**
版本号按 PR 计数自动递增（见下），但**同一版本号下仍可能有多个 sha**
（一个 PR 里可能追加修复提交）。只有 sha 能精确判断「是否同一次构建」，
所以版本检查、SW 更新判定一律以 sha 为准，版本号只用于给人看。

⚠️ **探针必须带超时（`AbortController`）**
`fetch` 没有内建超时。移动端切网、弱信号、CDN 挂住时请求会悬到浏览器
自己的超时（可能几分钟），界面就永久停在「正在检查…」。
实测：拦掉 `version.json` 的请求后，旧实现在 25 秒时仍在转圈。
现在 8 秒硬性 `abort()`，并且**只放弃等待是不够的** —— `Promise.race`
会让请求继续挂在后台占着连接，必须真的 abort。

⚠️ **失败必须说真话，不能伪装成「已是最新」**
旧实现在 `catch` 里直接返回 `'latest'`，于是断网、超时、SW 不支持
全都显示「已是最新版本」。现在三种原因分别对应
「网络超时」「连不上服务器」「当前环境不支持自动更新」，
并给出「重试」。
**但要区分主动与被动**：用户主动点的那次必须报错，
5 分钟一次的自动轮询失败**必须静默**（离线是常态，不能天天弹）。

⚠️ **`unknown` 必须静默**
离线、网络抖动、老版本部署没有这个文件 —— 都会走 `unknown`。
把「拿不到」当成「有新版」会天天骚扰用户。

**版本号规则：见 [`docs/versioning.md`](./versioning.md)**

按**严格 SemVer** 递增，依据是 PR 里的提交类型：`feat` → MINOR，
`BREAKING CHANGE` → MAJOR，其余（含 `fix` / `docs` / `content`）→ PATCH。
完整规则、分支命名、打 tag 流程都在那份文档里，本节不再重复。

这里只留**执行命令**和**历史教训** —— 后者是当初改成机械规则的原因，
换成按提交类型递增之后依然成立：

```
npm run next-version                # 只打印推算结果
npm run next-version -- --write     # 同时写回 package.json
npm run next-version -- --type feat # 还没提交时显式指定类型
```

> **为什么不再用「minor = 第几个 PR」**
>
> 2026-11-27 到 12-12 之间，约定的「版本号人工维护，改 bug 不升版本」
> **连续 40 个 PR 一次都没被执行过**：题库从 2892 涨到 3692 题、新增 6 个功能，
> 版本号一直停在 `1.0.0`。问题不在「忘了改」，而在「人工判断该不该升版本」
> 这个决策本身靠不住。
>
> 12-12 改成机械规则「minor = 第几个 PR」，确实解决了跟不上的问题；
> 但它让版本号变成纯计数器 —— 修一个 typo 和加一个大功能都让 minor +1。
> 现在改成按提交类型递增，既有机械性，也有语义。
>
> **唯一保留的旧教训**：任何需要「逐个判断这个算不算 feature」的规则都会漏，
> 所以判定只看提交类型前缀，不看内容。一个 PR 里有多个提交时取最高位。

**版本号如何进入前端**（这一段与规则无关，长期有效）：

| 位置 | 来源 |
| --- | --- |
| 设置页「关于」`v1.4.3` | `vite.config.js` 构建期注入 `__APP_VERSION__` |
| 首页右上角版本徽标 | 同上（`VersionBadge`） |
| 设置页复制文本 | 版本 + `git rev-parse --short HEAD` + 构建时间 |

> 「我的」页底部原有一条 `v1.0.0 · 62018aa` 版本条，2026-12 已移除：
> 同一个版本号在设置页与首页徽标各有一处，第三处只是重复占位。
> 版本可见性不受影响 —— 设置页那条还能长按复制完整构建信息。

`package.json` 的 `version` 是唯一真值，其它地方一律读它，**禁止硬编码**
（早先设置页写着 `const appVersion = '0.3.0'`，而 `package.json` 是 `1.0.0`，
两个数字都不反映真实情况，测 `tests/version.test.js` 守着这条）。

**同时做的两处提速**：

| 项 | 改动 | 原因 |
|---|---|---|
| SW `registration.update()` | 1 小时 → **5 分钟** | 拉一次 sw.js 并比对字节，命中缓存时几乎零成本 |
| 横幅「稍后」 | 保持会话级（`dismissed` 是内存 ref） | 冷启动天然重置，无需额外处理 |

**对存量用户的实际效果**：

只要他**打开一次 App**，首页横幅就会出现（先「正在下载新版本」，
装好变「立即更新」），设置页「关于」同步显示 —— 不需要点对某个 URL 参数，
也不需要自己想起来去设置页看。

> 横幅是可关闭的：点「稍后」只收起本次会话的提示，
> **不改变就绪状态**，用户随时还能去设置页更新。
>
> 仍然**不用浏览器原生 `confirm()`**：样式不可控，且微信内会被拦。
> 项目里所有二次确认一律用页内 UI。
>
> 为什么不自动更新：用户可能正在刷题，SW 立刻接管会强制重载页面、丢失作答状态。

**更新的三阶段（用户必须始终知道现在在干嘛）**：

| 阶段 | 界面 | 触发条件 |
|---|---|---|
| 检查中 | 行内转圈 +「正在检查…」，禁用点击 | 点了「检查更新」 |
| 下载中 | 行内转圈 +「发现新版本，正在下载…」，禁用点击 | 远端 sha 已变，但新 SW 还没装好 |
| 可更新 | 「有新版本可用 vX.Y.Z」+ 右侧「更新」按钮 | `reg.waiting` 存在（新版本已下载完） |
| 失败 | 如实写原因 + 右侧「重试」 | 超时 / 断网 / 环境不支持 |

> ⚠️ **不能用 `sleep` 猜 SW 装好没**。旧实现是 `await reg.update()` 之后
> 死等 800ms，看 `onNeedRefresh` 有没有来 —— 短了误报「已是最新」，
> 长了白等。外壳约 1.6 MB，慢网下安装要十几秒，固定等待必然出错。
> 现在监听 `updatefound` + worker 的 `statechange`，并轮询
> `reg.waiting` / `reg.installing` 兜底，20 秒上限。

> ⚠️ **下载与接管必须分开，否则每次点击都要重等一轮**。
>
> 2026-12 的教训：把下载塞进 `applyUpdate()`（没有 waiting worker 就
> `reg.update()` + 等 25 秒 + 失败硬重置）之后，用户点一次就得陪跑一轮长等待，
> 抱怨变成「转很久，版本还是没变」。
>
> 现在职责清晰：
>
> - `prepareUpdate()` —— **只管下载**，探针发现 sha 变了就自动跑，幂等（并发只跑一份）
> - `applyUpdate()` —— **只管接管**，先读 `hasWaitingWorker()`；没就绪就
>   调一次 `prepareUpdate()` 并**如实返回**（不下载、不重载、不亮加载层）
> - `applyReadyUpdate()` —— 真有 waiting worker 时亮加载层 + `updateSW(true)`
>
> 设置页行与首页横幅共用这套判据，**两张脸不能各说各话**。

**关键实现细节**：

- SW 注册放在 `app.mount()` **之后**，不与首屏抢带宽与主线程
- `virtual:pwa-register` 用**动态 import** —— 它是构建期生成的虚拟模块，
  静态 import 会让单元测试崩溃；无 SW 环境时 `register()` 静默跳过
- 图标由 `scripts/gen-icons.mjs` **手写 PNG 编码器**生成（项目没有 sharp/canvas）
- **与 `stripSourceData` 的顺序是对的**：`sw.js` 里已确认不含 `questions.json`

**CI 与部署工作流都加了 PWA 产物断言**：检查 `sw.js` / `manifest.webmanifest` /
三个图标（含 iOS 的 `apple-touch-icon.png`）存在，并按新架构校验三条：

| 断言 | 防的是什么 |
|---|---|
| `questions-index.json` 在 precache | 离线能打开但列表空白 |
| `answers-shards` + `CacheFirst` 存在 | 离线能打开但点进去没答案 |
| **`url:"data/answers/` 不得出现在 precache** | 分片漏回 precache → 发版后首次使用卡顿 |

> 第三条件之所以要**反向**断言，是因为早先的 `grep -q 'answers' dist/sw.js`
> 在分片移出 precache 后**仍然通过** —— 它命中的只是缓存名 `answers-shards`，
> 等于什么都没验证。这类「假通过」的断言比没有断言更危险。

### 读预缓存必须带 `ignoreSearch`（2026-12 二次回归）

Workbox 存预缓存时把 revision 拼进查询串，键名实际是
`index.html?__WB_REVISION__=aedb5520…`。而 `cache.match('index.html')`
默认按**整条 URL（含 search）** 精确比对 —— 不带 query 的字面量**必然 MISS**。

这个坑真实发生过：v1.4.1 的「硬刷新后 F5 不退回旧版」自愈逻辑因此
`isPrecachedShellStale()` 恒为 `false`，整条分支一次也没执行，用户看到的
现象和修复前一模一样。**代码写对了，取数取不到。**

所以凡是读预缓存里的外壳，一律走 `matchPrecachedShell()`：
先 `ignoreSearch: true`，再扫 `cache.keys()` 按 pathname 兜底。

> **教训**：v1.4.1 配的测试全在比源码字符串（`toContain('healStaleShell')`），
> 只证明「代码里有这段」，不证明「这段跑得出正确结论」。
> 现在补的用例用**带 revision 的真实键名**驱动，并在旧实现上验证过会红。

测试：`tests/pwaUpdate.test.js`。

### 配图分块不得进预缓存（2026-12 题库页卡加载）

用户反馈：「题库页面一直在加载中，加载特别久才显示」。

**不是**加载逻辑的问题，是**预缓存条目爆炸**：预缓存涨到 425 条，
其中 **379 条是配图组件的异步 chunk**（`defineAsyncComponent`，每张 SVG 一个，约 3 KB）。
GitHub Pages 实测安装速率约 12 条/秒 → **425 条约需 150 秒**装完。

这 150 秒里 `clientsClaim:false` 导致 `controller` 恒为 null，
**没有任何 SW 缓存可用**，同时上百个预缓存请求在抢 6 个并发连接。
用户此刻点「题库」，索引与路由 chunk 全排在 379 个小请求后面。

实测对照（线上）：安装高峰点「题库」**约 16 秒**才出列表；安装完成后同样操作 **341 ms**。

**修法**：配图落到 `assets/fig/`（`chunkFileNames` 按 `components/figures/` 分流），
`globIgnores: ['**/assets/fig/**']` 排除出预缓存，改走 `runtimeCaching` 的
CacheFirst（`figures-chunks`）—— 用到才下，带 hash 的文件名让 CacheFirst 完全安全。

预缓存 **425 → 46 条（439 KiB）**；模拟 450 ms 延迟实测安装 **2.4 秒**，
安装期间点「题库」**346 ms**。

> **教训**：预缓存条目数本身就是性能指标。`defineAsyncComponent` 会把每个组件
> 拆成独立 chunk，379 个组件就是 379 次预缓存请求 —— 拆得越细，安装越慢。
> 判断标准不是「文件多大」，而是「**首屏是否真的需要**」。

测试：`tests/pwaUpdate.test.js`（`配图分块不得回到预缓存`），并断言构建产物 `sw.js` 里不含 `assets/fig/`。

### 路由不许给「只要索引」的页面拉全量（2026-12 题库页第三次回归）

修完预缓存后用户仍反馈「移动端更新完，题库加载还是挺久」。

**这次的元凶是 `router.afterEach`**：

```js
if (to.name !== 'home') bank.load()   // ← 只要不是首页
```

`bank.load()` = 索引 + **全部 58 个答案分片（原始约 5.2 MB）**。
而 `/bank` 列表页只渲染题干/分类/难度，答案一个都不读；
`/favorites`、`/wrong` 也只是按 id 过滤索引。

移动端实测（4G + 4x CPU 降速）：

| | 修复前 | 修复后 |
|---|---|---|
| 点「题库」→ 列表出现 | **6087 ms** | **1007 ms** |
| 期间答案分片请求 | 59 个 | **0 个** |
| SW 接管后再次进入 | — | **326 ms** |

而索引本身 TTFB 只有 **441 ms**、解析 **8 ms** —— 6 秒里绝大部分是在等分片。

**修法**：`ANSWER_ROUTES`（`question` / `practice`）才 `load()`，其余走 `loadIndex()`。

> **注意 `CareerView` 不在其中**：它只用 `category` 和 `id` 算统计
> （`careerStats` 只读 `q.category` / `q.id`），索引完全够用。
> 判断依据是「这个页面读不读 `answer/explanation/options`」，不是「看起来复不复杂」。

> **教训**：`afterEach` 里那句 `bank.load()` 写得像「顺手预热」，
> 实际是每次导航都拉 5.2 MB。这类「通用兜底加载」最容易变成性能黑洞 ——
> 兜底应该按**页面真实需要**分级，而不是一刀切。

测试：`tests/routerDataLoad.test.js`（直接驱动路由，断言 `load` / `loadIndex` 的调用）。

## 安装到手机桌面

**线上地址**：https://fanggafa.github.io/OpsInterview-Bank-H5/

> ⚠️ **必须打开根地址**。GitHub Pages 不支持服务器端 rewrite，站点用的是 **hash 路由**，
> 所以 `https://…/OpsInterview-Bank-H5/#/bank` 可用，
> 而 `https://…/OpsInterview-Bank-H5/bank`（不带 `#`）会 404。

**应用内已有引导**：设置页 →「安装到桌面」，会按平台自动给出对应步骤
（实现在 `src/utils/installGuide.js`）。本节是同一套内容的展开说明。

### iPhone / iPad（必须用 Safari）

1. **Safari** 打开上面的地址（Chrome / 微信内打开**不能**添加）
2. 点底部分享按钮（方框 + 向上箭头）
3. 下滑找到「**添加到主屏幕**」
4. 改名称（默认「运维题库」）→ 点「添加」

### Android —— **优先用手机自带浏览器**

> 🧑‍💻 **这条规则来自一次真实踩坑**（国行小米 + Chrome）：
> 点「安装应用」后 Chrome 弹「正在安装…」，随后静默消失，桌面和应用抽屉都没有图标，
> 却生成了一个 **`.mht` 文件**。
>
> 原因是 Chrome 的「安装」**不在本机完成**：它把站点信息上传到 Google 服务器
> 铸出 WebAPK 再下载回来。国行设备即使装了 GMS，也常因连不上 Google 服务而失败，
> 且失败时系统 Intent 会被降级成「保存网页」——于是产出 `.mht`。

**推荐：手机自带浏览器**

1. 用**自带浏览器**打开上面的地址
2. 菜单 →「**添加到屏幕**」或「**添加到桌面**」
3. 确认 → 桌面立刻出现图标

自带浏览器是**本机直接建快捷方式**，不经过系统安装流程、不依赖 Google，一定能成。

**备选：Chrome**（若菜单同时给出「安装」与「创建快捷方式」）

- 选「**创建快捷方式**」（本机建，成功率高）
- **不要**选「安装」——那条要走 Google 服务器

**其他备选**：Firefox 的「添加到主屏幕」，同样不依赖 Google。

**代价**：走「快捷方式」路径时打开会带浏览器地址栏，不是全屏。
**但离线照样可用**（Service Worker 在工作，数据已预缓存）。

### 安装后的行为

| 项 | 表现 |
|---|---|
| 运行形态 | **「安装应用」路径**：全屏，无地址栏（`display: standalone`）<br>**「创建快捷方式」路径**：带浏览器地址栏，是普通网页 |
| 离线 | **两条路径都可用**（Service Worker 已注册，索引与全部分片已预缓存） |
| 更新 | 不自动重载；新版本**后台下载**，首页横幅先显示「正在下载新版本 · 准备中」（可稍后收起），装好变「立即更新」，点一下即换新版 |

> 安卓上「全屏」与「一定能装上」是两个取舍：全屏需要走 Chrome 的 WebAPK（依赖 Google），
> 而快捷方式一定能装但带地址栏。**对刷题来说离线能力才是关键，两条路径都有。**

### 为什么需要 `apple-touch-icon.png`

**iOS 只认 `apple-touch-icon`，不看 web manifest 的 `icons`。**
缺它时 iOS 会拿页面截图缩成桌面图标，看起来像「快捷方式」而不是应用。

该图标由 `scripts/gen-icons.mjs` 生成：180×180、**不透明**、**不加圆角**
（iOS 会自己加圆角遮罩，我们自己再圆角会出现双层毛边）。

CI 已加断言：产物里必须有 `dist/apple-touch-icon.png`，且 `index.html` 里必须有引用。

---

## 懒加载 chunk 失效时，路由不能静默卡死

> 2026-12 用户反馈：「更新了 1.4.5，移动端点击题库还是加载很久，
> 但**一刷新当前页面就出来了**」。

「刷新就好」是决定性线索 —— 说明**数据和网络都没问题**，卡的是切换那一下。

### 症状

每个视图都是 `() => import('@/views/xxx.vue')`，构建后是带 hash 的独立 chunk
（如 `BankView-DyBrN88f.js`）。发版后旧 hash 的文件被新部署删掉，
**还在运行的旧页面**再去 import 就 404。

线上 v1.4.5 实测（把 BankView chunk 拦成 404）：

| 操作 | 结果 |
|---|---|
| 点「题库」 | URL 停在 `#/` 不动，**无骨架屏、无任何报错**，25 秒后依然如此 |
| 刷新当前页 | 重新取 `index.html` → 拿到新 chunk 名 → 秒开 |

用户看到的正是「点了没反应 / 一直在加载」，所以会去刷新 —— 于是「刷新就好了」。

### 修法

`router.onError` 捕获 chunk 加载失败 → `location.replace()` 硬跳一次去取新版本。

关键约束：**60 秒内只自动重试一次**（`sessionStorage` 里的 `dsh:chunk-reload-at`）。
不加这个闸门，真断网时会变成「刷新 → 取不到 → 再刷新」的无限循环，比卡住更糟。

跳转地址带上原目标路由，用户刷新后直接落到想去的页面，而不是退回首页：

- hash 模式（线上 GitHub Pages）：`/OpsInterview-Bank-H5/#/bank`
- history 模式：`/app/bank`

本地实测（拦第一次 404、放行第二次）：点「题库」→ **368ms 进入列表**
（修复前永久卡住）。

### 相关代码

- `src/router/index.js`：`isChunkLoadError()` / `buildChunkReloadUrl()` / `handleChunkLoadError()`
- `tests/routerChunkFallback.test.js`：7 个用例，覆盖错误识别、地址拼接、60 秒闸门、隐私模式

> **为什么不用 `vi.mock` 驱动 `router.push()` 来测**：
> vitest 会把 mock 工厂抛出的异常替换成它自己的错误文本
> （`No "__vccOpts" export is defined`），真实 chunk 错误根本到不了 `onError` ——
> 那种写法看着在测行为，实际测的是 vitest 的包装层。所以直接测真正做决策的纯函数。
