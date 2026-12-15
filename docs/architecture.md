# 架构与数据流

> 说明「代码怎么组织、数据怎么流动、页面怎么协作」。
> 需求与验收见 [PRD](ops-interview-bank-PRD.md)，编码约定见 [conventions](conventions.md)。

## 技术栈与形态

| 项 | 值 |
|---|---|
| 框架 | Vue 3（`<script setup>`）+ Vite + Vue Router + Pinia |
| 语言 | 纯 JavaScript，**不引入 TypeScript** |
| 形态 | SPA，移动端优先，**无后端 / 无登录 / 无 API Key** |
| 路由 | 默认 `createWebHistory`；`VITE_ROUTER_MODE=hash` 时切 hash（GitHub Pages 等无 rewrite 的环境） |
| 部署 | 任意静态托管（GitHub Pages / Vercel / Netlify / Nginx / OSS / COS） |

> **进入二级页要带来源**：跳到 `/question/:id` 时用 `?from=<来源路径>` 传「从哪儿来的」，
> 二级页的返回按钮据此回到该页（而不是写死某个目标）。
> `from` 必须在白名单内，防止被构造成任意跳转；二级页内部再跳转时要**保留** `from`。

> **历史栈规则：只有「进入下一层」才 push**。
>
> 2026-12 用户反馈「赛博鬼打墙」——一直能回退到很久以前进过的页面，而且会在
> 几个页面之间反复弹：「进入 a 退出 b 再进 c 退出到 b，继续退又回到 a」。
> 根因是**同级切换也用了 push**，每点一次就压一层历史。实测 390×844：
> 首页 → 题库 → 我的 → 题库 → 我的，`history.length` 从 2 涨到 6，
> 后退就在 `/bank` 和 `/me` 之间来回跳。
>
> | 动作 | 写法 | 理由 |
> |---|---|---|
> | 切底部 Tab | `replace` | 同级切换，不是下一层 |
> | 收藏/错题本 汇总 ↔ 明细 | `replace` | 同一路由的两种视图（`?category=`） |
> | 错题本翻页 | `replace` | 同页换内容 |
> | 列表 → 题目详情 | `push` | 真·进入下一层，需要能退回来 |
> | 详情页左右滑动切题 | `replace` | 同层横向浏览，`backTo` 不变 |
> | 岗位方向 详情 → 列表 | `replace` | 回到的是自己那张列表，不是上一层 |
> | 考试（复习赛）退出 / 考完 | `replace` | 那一轮已经结束，不该留在历史里 |
> | 页头返回 | 见下 | 不能一律 push，也不能一律 replace |
>
> 2026-12 复查又抓到三处同类问题（都属「同级切换误用 push」）：
>
> | 位置 | 实测症状 |
> |---|---|
> | `CareerView.backToList()` | 反复进出详情，`history.length` 3→7，之后按返回在两个**已离开的详情页**之间打转 |
> | `QuestionView.go(q)` | 滑 3 题 `len` 3→6；回题库后按后退逐条弹回 `1002 → 1001 → 1000` |
> | `PracticeView` 成绩单「退出」 | `push('/')` 把 `/practice?review=…` 留在栈里，按返回又弹回考完的试 |
>
> 判定口诀：**问自己「按返回应该回到哪」**。如果目标是「这一层的另一份内容」
> 或者「刚刚离开的那个同级页」，就是 `replace`；只有目标是「上一层」才 `push`。
> 一个具体的坑：`replace` **不新增条目，而是继承前一条的 `back` 指针** ——
> 所以 `push` 留下的副本会让后面那些 `replace` 出来的记录全部继承错误的 `back`，
> 表现为「进哪个模式，返回一下都跳到那个旧页面」。

> **页头返回**由 `resolveBackAction()`（`src/utils/backNavigation.js`）决定：
> `history.state.back` 就是返回目标 → `router.back()`（真退一步）；
> 否则 `router.replace(backTo)`。两种极端都会出问题：
> 一律 `push` 会无限堆历史；一律 `replace` 会在历史里留下副本，
> 「题库 → 详情 → 返回」后按后退**又停在题库上**——这正是鬼打墙的第二种形态。
> 直接分享链接冷启动时 `state.back` 为 null，`back()` 什么也不做，必须靠 replace 兜底。
>
> 守卫测试：`tests/history-hygiene.test.js`（源码断言）+
> `tests/back-navigation.test.js`（策略纯函数）。

> **从列表进详情还要带「范围」**：`?scope=wrong|favorites&category=X`。
> 详情页据此把左右滑动的上一题/下一题**限定在那一批题**内。
>
> 不带 scope 时按全库顺序切（题库页那种浏览场景）。**二级页内部跳转时要保留 scope**，
> 否则切一次就退回全库 —— 用户会看到「这个分类明明 6 题，滑两下就跑到别的分类」。
>
> 这个坑的本质是「**列表页呈现一批，切题却走另一批**」：
> 列表页从 `study.wrongList` 取题，详情页却从 `bank.questions` 取前后题。
> 凡是「从一个子集进详情、且详情支持前后切换」的场景，都要把子集身份带过去。
>
> **2026-11 补充：`scope=daily` —— 「每日一记」只有一道题。**
> 它曾经漏带 scope，于是和其他无 scope 入口一样回落到全库，滑一下就跑到了无关题目。
> 现在 `scope=daily` 让详情页返回 `[当前题]` 单元素列表，滑动只弹越界提示。
> 用单元素而非空数组：空数组会让 `index = -1`，「第 n / m 题」显示异常。
>
> **新增入口时必须先问一句**：这个入口的「上一题 / 下一题」应该是什么？
> 默认回落全库这件事，会让每一个忘记声明范围的新入口都变成一条越界路径。

> **「返回」只有一种长相**：图标统一是带横线的 `←`（`d="M20 12H5M11 6l-6 6 6 6"`），
> 外观统一是**透明底 + 圆形**，只在 `:active` 给一层淡色反馈。
> 常规页用 `AppHeader`（44×44）；刷题页是 48px 紧凑顶栏，尺寸降到 32×32，
> **但底色/边框/圆角/图标必须与 AppHeader 一致** —— 同一个动作不该在不同页面长出两张脸。

> **跨页面复用的样式放全局 `styles.css`，不要每个页面各写一份**。
>
> 判断标准：**两个页面上同一个功能的「外壳」应该长得一样** → 抽到全局。
> 典型例子是折叠答案区（`.answer` / `.answer__inner` / `.answer__body`）——
> 早先详情页和刷题页各自 scoped 写了一份，内边距悄悄跑偏（12/13 vs 11/12），
> 同一个「展开答案」在两个页面尺寸不同。
>
> 但**不要把「有意不同」的部分也强行统一**：
> 折叠区的**按钮**两页就不一样 —— 详情页是 44px 大条（页面主要操作），
> 刷题页是 28px 小胶囊（题头一行要省空间）。这类差异是设计决定，该留就留。
>
> 只抽样式、不抽结构：这样改动最小，不用碰任何模板。
> 若连结构也要统一（按钮与面板的 DOM 关系），才考虑抽成组件 ——
> 但那要额外处理「按钮在上、面板在下分处两处」的布局差异，成本高得多。

> **带状态的跨页面交互，抽成「逻辑 + 展示」两件套**。
>
> 例子是滑动越界提示（「已经是第一题 / 最后一题」）：
>
> | 文件 | 职责 |
> |---|---|
> | `src/utils/swipeBoundary.js` | `useSwipeBoundaryToast()`：状态与计时 |
> | `src/components/SwipeBoundaryToast.vue` | 纯展示浮层（样式、淡入淡出） |
>
> **为什么拆两个文件**：SFC 的 `<script setup>` 只能导出组件本身，
> 没法额外导出一个函数给页面调用。所以状态逻辑放 utils、展示放组件。
> 这也是本项目里「有状态的共用交互」的统一写法。
>
> **为什么不能只做一个页面**：滑动手势只存在于两个页面
> （详情页 `QuestionView`、刷题页 `PracticeView`），
> 越界提示必须两边都有。早先只有详情页做了，刷题页静默不动 ——
> 用户以为手势失灵。这种「一个页面做了、另一个忘了」的分叉，
> 靠复制只会再发生一次。

> **页头一律走 `AppHeader`，不要自造**。标题样式（16px / 600 / 居中）、
> 返回按钮、右侧槽位都在那一个组件里。
>
> 曾经题库页自己写了一套 `.bank-head`（左边 20px 大标题 + 右边计数），
> 结果全站改标题样式时它没跟着变，一改就是「标题怎么只有这一页不对」。
>
> - **一级页面**（在底部 TabBar 里）用 `:back="false"`，不显示返回箭头 ——
>   没有「上一页」可回，箭头只会让人以为能退到别处。题库就属于这类。
> - 二级页面用 `back-to` 指定目标（见上一条约定）。
> - 标题文案本身不要塞进品牌名（「运维面试题库」属于 hero / 首页，不是页头）。

> **需要「撑满剩余高度」的页面，外层要带 `page--fill`**。
> `.page--fill` 提供 `display: flex; flex-direction: column; flex: 1`，
> 子元素（如滑动区 `.stage`）才能用 `flex: 1` 吃掉剩余空间。
>
> 只给子元素写 `flex: 1`、父级还是普通 `.page`，flex 链在父级就断了 ——
> 子元素高度仍会由内容撑开。详情页曾踩过这个坑：
> 滑动区只有卡片那么大，用户以为「只有卡片那块能左右滑」。
>
> 判断方法：`flex: 1` 不生效时先往上找，看父级是不是 `.page--fill`。

## 目录结构

```
ops-interview-h5/
├── .gitattributes              # 换行符统一为 LF（详见 conventions.md）
├── docs/                       # 文档（见文末索引）
├── public/data/
│   ├── questions.json          # 题库源数据（唯一真相）
│   ├── questions-index.json    # 生成的轻量索引（6 字段，不含 tags）
│   └── answers/                # 生成的答案分片 + manifest.json
├── scripts/                    # 构建/校验/生成脚本（全部 Node .mjs）
├── src/
│   ├── api/dataService.js      # 题库加载封装（缓存 + 错误包装）
│   ├── stores/
│   │   ├── bankStore.js        # 题库数据与 loading/error/empty 三态
│   │   ├── studyStore.js       # 学习记录 / 收藏 / 进度 / 全部统计口径
│   │   └── settingsStore.js    # 主题（light | dark | system）
│   ├── router/index.js         # 9 条路由 + 守卫 + 页面 title
│   ├── views/                  # 页面（9 个 + 404）
│   ├── components/             # TabBar / AppHeader / QuestionCard / AnswerText / Pagination / Ring …
│   │   └── figures/            # 379 张内联 SVG 插图组件（异步 chunk）+ index.js 注册表
│   ├── assets/styles.css       # CSS 变量与全局样式（含深色主题）
│   └── utils/                  # 纯函数工具（见下）
├── tests/                      # vitest（62 个文件 / 998 个用例）
├── deploy/nginx.conf.snippet
├── vercel.json / netlify.toml
└── index.html
```

### `src/utils/` 职责

| 文件 | 职责 |
|---|---|
| `constants.js` | 枚举、存储 key、`PAGE_SIZE`、复习题量、连对门槛、分类顺序 |
| `storage.js` | localStorage 封装（容错 / 配额降级 / 节流落盘） |
| `format.js` | 截断、百分比、相对时间、洗牌、关键词匹配 |
| `question.js` | 题型判定（简答 / 单选 / 多选），`getType()` 带缺省回退 |
| `filter.js` | 题库筛选（分类 / 题型 / 频率 / 难度 / 关键词）+ URL query 序列化。**新增筛选维度要同步改三处**：`applyFilters`、`parseQueryState`/`toQueryState`、以及 `BankView` 的 `hasFilter`（漏了会让计数与「重置」按钮失灵） |
| `paginate.js` | 分页计算 |
| `groupByCategory.js` | 按分类分组（错题本 / 收藏共用）。组顺序跟随 `CATEGORIES`；**两页都在页面层再按题数降序重排**，不改本函数 |
| `practice.js` | 刷题队列（默认随机）、断点续刷（仅顺序）、复习赛抽题 |
| `reviewMode.js` | `REVIEW_META` 复习赛元数据表（标题 / 空态 / 题源 / 是否保序）+ `reviewMeta(kind)`。**加一种复习赛只改这张表**，不要在页面里按 kind 写 if |
| `daily.js` | 每日一记（日期种子 → 稳定选题） |
| `installGuide.js` | 安装引导。**两个入口**：`installGuideAll()` 给设置页列出全部平台（`{ current, installed, groups }`）；`installGuide()` / `installSteps()` 供单平台查询。含 iPadOS 伪装 macOS 的处理 |
| `pinch.js` | 看图缩放（双指 + 滚轮） |
| `gestures.js` | 滑动手势判定（轴锁定 + 阈值 + 速度）。**含横滚区分流**：起点落在 `.js-scroll-x` 容器内且内容超宽时，由脚本同步 `scrollLeft`、不切题（`SCROLL_X_CLASS` 标记被 CSS 与手势层共用） |

> **`CATEGORIES` 是分类顺序的唯一真相源**（业务优先级，非字母序）。
> 凡是要列「所有分类」的地方，都必须按它排序 —— 题库页筛选、我的页掌握度图表、
> 首页与设置页的分类相关展示、`groupByCategory` 的分组顺序都遵守这条。
> **不要**按题库遍历顺序或 id 顺序排，那会让同一批分类在两个页面上排列不同。
| `scroll.js` | 回到顶部（兼容测试环境） |

## 图解的异步加载（首屏性能，别改回同步 import）

`src/components/figures/index.js` 里 **379 张 SVG 图全部用 `defineAsyncComponent` 懒加载**，
每张图是独立 chunk。这不是风格偏好，是实测出来的硬要求。

**改之前是什么样**：379 条同步 `import` 被 Rollup 合并进同一个共享 chunk ——
产出 `gestures-*.js` **1293.9 KB，占全部 JS（1522 KB）的 85%**，而且被首屏同步依赖。
用户打开首页只想看一道题，却必须先下完 379 个 SVG，这是首屏最大的单笔开销。

**改之后**：该 chunk 降到 **96.1 KB**，单张图平均 **3.5 KB**（用到才下，二次渲染走缓存）。
首屏 JS 从约 **1428 KB → 232 KB（-84%）**。

> 2026-12 实测数据，`npm run build` 后可见。回归由 `tests/figures.test.js`
> 的「插图必须保持异步加载」四条用例守护：禁止同步 import、要求 `defineAsyncComponent`、
> 抽查 `__asyncLoader`、要求 `suspensible: false`。

**两条容易踩的注意点**：

1. **`suspensible: false` 不能去掉**。留着默认的 `true` 会让异步组件挂到上层
   `<Suspense>` 上 —— 一张图没加载完就把整页内容一起挂起，表现为白屏；
   而这个场景只该图自己占位。
2. **测试里必须用宏任务等待，不能只 `flushPromises()`**。异步组件的 loader 是真正的
   动态 `import()`，落在宏任务上，而 `flushPromises()` 只清微任务队列。现象是
   `.ans-fig` 已存在但内部仍是 `<!---->` 空占位，`.fig` 永远不出现。
   `tests/answer-readability.test.js` 里的 `waitForFigure()` 用 `setTimeout(0)` 轮询解决。

**新增插图不要手写那一千多行**，跑 `node scripts/async-figures.mjs --write` 重新生成
注册表（脚本幂等，重跑无改动；它同时会校验「登记项都有对应 .vue」「无重复 id」）。

## 数据流

```
public/data/questions.json（源）
   │
   ├── npm run split:data ──► questions-index.json（列表页用）
   │                     └──► answers/<slug>.json + manifest.json（详情/刷题用）
   │
   ▼
bankStore.loadIndex()      → 列表页（首页/题库/收藏/错题/我的）
bankStore.hydrateCategory() → 在索引之上按分类补答案，得到完整题目
   │
   ▼
studyStore（records / favorites / progress）→ localStorage
```

### 两条加载路径

| 场景 | 走哪个 | 拉多少 |
|---|---|---|
| 首页 / 题库列表 / 收藏 / 错题 / 统计 | `loadIndex()` | 只有索引 |
| 题目详情 | `loadIndex()` + `hydrateCategory(该题分类)` | 索引 + 1 个分片 |
| 刷题 / 复习（指定分类） | 同上 | 索引 + 1 个分片 |
| 刷题（全部分类） | `hydrateCategory('')` | 索引 + 全部分片 |

`hydrateCategory` 有守卫：题目已带 `answer` 字段时不再请求分片
（这让测试直接注入 fixture 的模式继续有效）。

## 数据分片

首屏慢的根源是「一次拉全量题库」。列表页其实只需要
`id / type / category / difficulty / frequency / question` 这几个字段。

| 产物 | 内容 |
|---|---|
| `questions-index.json` | 列表页索引（**6 字段，不含 tags**） |
| `answers/<slug>.json` | 分类答案分片（answer / explanation / options / tags） |
| `answers/manifest.json` | 分类 → `slugs` 数组映射 + 每片题数 |

**索引不含 tags 的原因**：列表卡片与筛选都不用它，只有详情页/刷题页显示标签，
而那两个场景本来就要拉答案分片。它曾占索引原始体积约 100 KB，是首屏最大的单笔开销。
代价是**搜索只匹配题干**。

**大分类自动拆片**：`scripts/split-data.mjs` 的 `SPLIT_THRESHOLD = 180 KB`，
超过阈值的分类切成 `<slug>-1` / `<slug>-2`。manifest 统一用 **`slugs` 数组**
（单分片时也是数组），前端 `hydrateAnswers` 并行拉取后合并。

**首屏预算**：`索引 + 最大分片` 的 gzip 总量必须 < 220 KB，
由 `tests/splitData.test.js` 守住。题量继续增长时先看这条。

## 统计口径（全局唯一定义，见 `studyStore` getters）

| 指标 | 定义 | 边界 |
|---|---|---|
| `reviewedCount` | 有效记录中 `times > 0` 的题数（含选择题） | 仅统计题库中存在的 id |
| `progressRate` | `reviewedCount / total` | 总题为 0 → `null`，UI 显示「—」 |
| `masteryRate` | **仅简答题**：`shortKnownTotal / shortTotal`（自评「会」的题 ÷ **全库简答**） | 无简答题 → `null` |
| `choiceMasteryRate` | **仅选择题**：`choiceKnowCount / choiceTotal`（自评「会」的题 ÷ **全库选择**） | 无选择题 → `null` |
| `choiceRate` | **仅选择题**：`choiceRightTotal / (choiceRightTotal + choiceWrongTotal)`（**累计**对错次数） | 没答过 → `null` |
| `todayReviewedCount` | `lastReviewed` 落在本地时区今天的题数 | 含选择题 |
| `dailyStats` | `{ "YYYY-MM-DD": n }`，**n 是当天练过的题目数**（同题重复只算 1） | 永久保留 |
| 分类掌握度 | 该分类内**简答题**的 `know / (know + unknown)` | 该分类无简答 → `null` |

- 百分比统一 `Math.round` 取整；`null` 一律渲染「—」，**不显示 0%**。
  **例外**：分母是几千道题的覆盖率指标（`masteryRate` / `choiceMasteryRate`）走 `ratioPrecise` +
  `formatPercentPrecise`，位数随量级自动调整（≥10% 整数 / 1–10% 一位小数 /
  <1% 两位小数）。掌握 1 / 1096 显示 `0.09%` —— 取整会变成 `0%`，读起来像「一道都没掌握」。
- **掌握率只算简答题，选择题单独算正确率** —— 两者的「会」含义不同，混在一起会让数字失真。
- **三个指标分母不同，这是有意的**（2026-12 定型）：
  - `masteryRate` 的分母是**全库简答题数**，衡量「背到没有」。原口径分母只含已自评的题，
    只背 3 道且都答「会」会显示 100%，用户明确指出这不代表题库掌握程度。
  - `choiceMasteryRate` 与 `masteryRate` **同算法**（覆盖率，分母是全库该类题数），
    所以两个掌握率可以横向比较。它回答的是「2596 道选择题碰过多少」。
  - `choiceRate` 的分子分母都是**累计作答次数**，衡量「做得准不准」，反复刷的题按真实次数加权。
    原口径只看最后一次 `status`，错 4 次后蒙对也算「会」。
- **`choiceMasteryRate` 与 `choiceRate` 必须并存，不要合成一个**：
  只做 56 道且全对时 `choiceRate` = 100%，但全库还有 2540 道没碰过 ——
  单看正确率会误以为选择题已经拿下。覆盖率与正确率各回答一半问题。
- 错题本**由 `inWrong` 标记驱动**：答错 / 自评「不会」进入，之后任意方式连续答对 **3** 次才移出。
- 未知 id 保留在 localStorage（便于题库回滚），但不参与统计与列表展示。

**这几个指标必须在 `studyStore` 的 getters 里算，不允许各地各算。**

## 分类汇总型列表（`WrongView` / `FavoritesView`）

这两页**共用同一套两视图结构与两列分类网格**（2026-12 对齐）。
改任何一页前先看这几条，都是用户逐次确认后定下的，踩回去会立刻被发现。

| 项 | 约定 |
|---|---|
| 汇总布局 | **两列网格**（2026-12 由单列改）。一格：分类色圆点 / 分类名 / 题数 / `›` 箭头 |
| 汇总交互 | **整格可点**，没有「查看」按钮（两列太窄塞不下按钮，会挤掉分类名） |
| 汇总排序 | **按题数降序**；并列保持 `CATEGORIES` 业务顺序（不按字母重排） |
| 汇总分页 | **没有**（分类十几到二十几个，两列一屏能看完；收藏页原「4 组/页」已删） |
| 明细计数 | 顶部**没有**「共 N 题」，总量只在底部分页条上 |
| 主题色 | 错题本红 / 收藏金 —— **配色不统一，这是唯一能一眼分辨两页的线索** |

**为什么改两列**：单列 32 个分类 = 32 行 × 40px ≈ 1623px，移动端要滑 2 屏多，
分类越多滑得越久（用户原话「高度还是太高了，涉及的分类越多，移动端滑动成本越高」）。
两列后实测列表 **1623px → 721px**，整页 1726px → 844px，正好一屏。

**为什么不做进度条**：试过两版都被否 —— ① 以「题数最多的分类」为满格，
分母随最大值浮动、1~6 这种小区间里长度肉眼分不出来，而右侧本来就写着题数；
② 「连对进度」条是把规则套到了不该套的地方。这两页**不引入任何百分比计算**。

**为什么两页排序相同**：错题本是「该补哪一类」的行动清单，收藏是「哪类留得最多」，
都是数量多的更该先看到。配色则相反 —— 结构一致时颜色是唯一的区分手段，所以保留差异。

**统计条是胶囊，不是一行裸文字**：`共 <大号金色 288> 道收藏 · 32 个分类` 这种写法
（数字跳级到 15px、其余 13px、中间用 `·` 串联）用户评价是「现在展示的好丑」——
看着像半句话断在页面上。现在是浅底胶囊、两个数字各配单位词、1px 竖线分隔，
数字与正文只差 1px（14 vs 13），`width: fit-content` + `margin: 0 auto` 居中。
**两页必须同时改**：位置、字号、间距共享同一条规则。

**三个容易踩的坑**：

1. **网格选择器必须是 `.list.list--cats`（0,2,0）**。文件末尾的 `.list` 规则带
   `display: flex; flex-direction: column`，同特异性下它更靠后，会把网格整个覆盖回单列。
   这个坑踩过一次，**而且只在浏览器里量高度才看得出来，测试完全测不到**。
   列宽用 `minmax(0, 1fr)` 而不是 `1fr`，否则长分类名会把列撑宽、顶破网格。
2. **分类数为奇数时右下角会空一格**。试过末格 `grid-column: span 2` 横跨两列 ——
   用户否掉了（「跨两列更奇怪了」：末行突然变成一整条，与上面所有格子的节奏都不同）。
   现在的做法是 `:has(> .cat:last-child:nth-child(odd))::after` 生成一个卡片色填充格，
   空槽看起来就是网格该有的收尾，而不是「少了一格」。
3. **`detailMeta` 必须定义在使用它的 `detailList` 之前**。`computed` 回调首次求值立即执行，
   写成「先用后定义」直接抛 `Cannot access 'detailMeta' before initialization`。

**另外两条别踩**：

- **分页条在不足一页时仍强制显示**（`visible: true`）。默认规则是「不超过一页就隐藏」，
  而这两页顶上那行计数已删，一隐藏页面上就再没有「共 N 题」了。
  题库页保持默认行为不动 —— 它几百题永远有页码，碰不到这条。
- **错题本明细要传 `:show-status="false"`**。进错题本的题必然是错的
  （连对满 3 次就移出了），那个「答错」徽标是恒真信息，每张卡写一遍等于重复页面标题。
  收藏页不用传：收藏不涉及对错。

**右侧箭头的图标要复用，不要新造**：用 `M9 6l6 6-6 6` 这个 SVG（与「我的」页
`.career-entry__arrow` 同一份）。分类名 12.5px 是实测下限 —— 13px 时最长的
`iptables/firewalld` 每格差 2px 被截成省略号，箭头再占宽一点就又截了。

**连对进度进卡片右下角**：用 `QuestionCard` 的 `corner` 插槽，不要做成 prop ——
「连对」是错题本独有规则，而这张卡题库页 / 收藏页 / 复习页都在用。
早先它是卡片下面独立一行，上距卡片 4px、下距下一张卡 10px，
两个间距都归一个元素管，视觉上卡片被撑成两段（用户原话「上面的间距和下面一样」）。

> 两页的行内布局、`.cat*` 类名与 CSS 是**刻意复制**的一份（各 ~120 行）。
> 没有抽成公共组件：除配色外两边还会各自长东西（错题本已长过连对进度、
> 收藏可能加「全部取消」），抽出去后 props 会越加越多。
> 若要抽，先确认真的没有分叉需求再动。

## 本地存储

| key | 结构 |
|---|---|
| `oi_records` | `{ [id]: { status: "know"\|"unknown", times, lastReviewed, streak, inWrong, right, wrong } }` |
| `oi_favorites` | `[id, ...]`（按收藏先后 push，展示倒序） |
| `oi_settings` | `{ theme: "light"\|"dark"\|"system", studyMode }` |
| `oi_progress` | `{ mode, studyMode, category, index, updatedAt }`（**仅顺序模式写**） |
| `oi_daily_stats` | `{ "YYYY-MM-DD": n }`，n = 当天练过的**题目数**（同题重复只算 1），**永久保留**（2026-12 起不再裁 400 天） |
| `oi_daily_stats_backfilled` | `"1"`：历史回填已执行的标记，防止每次启动重复累加 |

> **`right` / `wrong` 是累计对错次数**（2026-12 新增，选择题正确率的分母）。
> 老记录没有这两个字段，`normalizeRecord` 按**保守假设**补齐：除最后一次外都算答错
> （`wrong = times - 1`）。精确历史已不可知，往低估可控 —— 继续刷会自然修正，
> 往高估则会让人误以为已经掌握。这段归一化逻辑不要删，删了老用户正确率会突然虚高。

> **`oi_daily_stats` 为什么要单独存**：`oi_records` 每题只有一个 `lastReviewed`，
> 同一道题刷 10 次也只留最后一次 —— 够算「今天刷了几题」，画不出「这一年每天练了多少」，
> 而热力图要的正是逐日历史。
>
> 口径是**题目数**（同题当天重复只算 1），与 `todayReviewedCount` 一致；
> 早期版本按「每次作答 +1」，会让「练习 35 题」实际表示 35 次作答，已修正。
>
> **历史回填**（`backfillDailyStatsOnce`，仅在 `oi_daily_stats` 为空时跑一次）：
> 这个键是后来才加的，之前所有作答都没写进去，老用户升级后热力图会显示
> 「练习 0 题」而顶部「今日练习」却有数。回填从 `records.lastReviewed` 反推，
> **只能得到下界** —— 每题只剩最后一个时间戳，补不出同一题跨多日的历史；
> 宁可少算（继续使用会自然修正），不虚构没发生的练习。

### sessionStorage（会话级，关标签页即清）

| key | 结构 | 用途 |
|---|---|---|
| `oi_practice_session` | `{ review, mode, studyMode, category, ids, cursor, roundAnswers, startedAt, elapsedSec, remainSec }` | 刷题进行中快照：**刷新不丢**题组 / 当前位置 / 作答（每日一刷另含倒计时） |
| `oi_bank_scroll` | 数字字符串（`window.scrollY`） | 题库列表的滚动位置：进详情再返回时回到原处。卸载时写、挂载后恢复 |

**普通刷题与每日一刷共用这一份快照**。

> 早先只有每日一刷存快照，普通刷题刷新后会重新 `buildQueue` —— 随机模式下就是
> 「换了一批题」，用户抱怨的「刷新题目变了」正是这个。

恢复条件是**严格匹配**：`review` / `mode` / `studyMode` / `category` 四项全一致才恢复，
否则宁可重抽也不串味（比如用户换了模式或分类）。

另外两个容易踩的点：

- **抽完题要立刻写一次快照**：不写的话，新题组要等第一次作答才落盘，这中间刷新就丢题
- **「已退出」后不再写快照**：`doExit()` 先清快照，但紧接着的 `router.replace` 会让
  `build()` 重跑、把刚清掉的写回来 —— 用一个 `exited` 标记挡住

**为什么用 sessionStorage 而不是 localStorage**：这个快照只该活在当前标签页。
用 localStorage 的话第二天打开还是昨天的题，等于把「一次性自测」变成「跨天续做」。

存储封装在 `storage.js` 里另开一套（`readSessionJSON` / `writeSessionJSON` / `removeSessionJSON`），
容错策略与 localStorage 版一致（解析失败回退并清脏数据）。

- 写入采用 ≥200ms 节流，并在 `visibilitychange(hidden)` / `pagehide` 时强制落盘。
- JSON 损坏自动回退默认值并清理脏数据；配额超限时静默降级，不阻塞使用。
- `streak` / `inWrong` 是后加字段：`normalizeRecord()` 读取时补齐，
  旧数据按「最近一次是否答错」推断 `inWrong` —— 升级后错题本不会被凭空清空。

**`oi_bank_scroll` 为什么要在 `requestAnimationFrame` 里重试恢复**：列表是异步渲染的，
`onMounted` 时文档高度还不够，直接 `scrollTo` 会被浏览器夹到当前可滚范围内（等于白设）。
所以在 rAF 里反复试到高度足够或次数用尽。

> 筛选状态走 URL（`?category=…`）而不是 storage，因此**刷新也能保持**；
> 滚动位置只在本次会话内有效，关标签页即清。两者配合才是完整的「返回原处」。

## 视觉材质：液态玻璃（Liquid Glass）

2026-11 全站改用 iOS 26 的液态玻璃质感。核心是三层，**缺一层都出不来效果**：

| 层 | 实现 | 缺了会怎样 |
|---|---|---|
| **① 背景光晕** | `body` 的 `background-image` 铺三团错位径向渐变 | 纯色背景上 `backdrop-filter` 只是「模糊一层」，看着像半透明白卡 |
| **② 玻璃材质** | 半透明底 + `backdrop-filter: blur + saturate` + 上沿内高光 | 没有 `saturate` → 灰白毛玻璃；没有内高光 → 像半透明塑料 |
| **③ 材质复用** | 全部走 `--glass-*` token，`.card` / `.review` / TabBar / AppHeader 共用 | 各写一套 → 换主题时要改好几处，容易走样 |

关键 token（`src/assets/styles.css`）：

```css
--glass-bg: rgba(255,255,255,.42);       /* 浅色卡片：透明度是玻璃感的关键参数 */
--glass-bg-strong: rgba(255,255,255,.62);/* 需要稍实一点的容器 */
--glass-bar-bg: rgba(255,255,255,.58);   /* 页头 / 底栏：贴边条状 + 压着文字 */
--glass-border: rgba(255,255,255,.75);   /* 白色细边是玻璃唯一能看清的形状来源 */
--glass-highlight: rgba(255,255,255,.95);/* 上沿反光 */
--glass-blur: 20px;
--glass-saturate: 190%;
--glass-glow-1/2/3;                      /* 三团光晕色，随主题切换 */
```

### 必须遵守的几条

> **1. 光晕要画在 `body` 的背景层，不能用 `body::before` + `z-index:-1`。**
> `body` 自己有不透明的 `background-color`，伪元素会被它压住、完全不可见
> （实测卡片仍是死白一片，排查了很久）。

> **2. `.app-shell` 背景必须是 `transparent`。**
> 它早先写着 `background: var(--c-bg)`，会把 `body` 的光晕整个盖掉 ——
> 玻璃体下方又变回纯色，效果消失。

> **3. `-webkit-backdrop-filter` 必须和无前缀版本并排写。**
> iOS Safari 16 以下只认带前缀的，而本项目主要跑在手机浏览器 / 微信里。

> **4. 必须有不支持 `backdrop-filter` 的降级。**
> 用 `@supports not (...)` 退回接近实色的底 —— 宁可不好看，不能读不清。

> **5. 深色玻璃的底色是「白色低透明度」(`rgba(255,255,255,.08)`)，不是黑色。**
> 黑色叠在深背景上会让卡片糊成一片、失去层次；白色 8% 微提亮，才像「玻璃浮在暗处」。

> **6. 页头 / 底栏 / 刷题顶栏是「浮动圆角胶囊」，不是通栏条。**
>
> 这是本轮返工最多次的一处，踩了五个坑，全部记下来：
>
> | 坑 | 现象 | 正确做法 |
> |---|---|---|
> | 通栏 + 白色内高光当边 | 深色下那 1px 亮线成了刺眼的一条，整条像贴上去的板子 | 不加边框/内高光，圆角胶囊 |
> | 透明度提到 86% 求「标题清晰」 | 变成不透明实色板子，玻璃感丢失 | 55%（浅）/ 10%（深） |
> | `bottom: 0` 贴底、`margin-bottom: 0` | 与下方搜索框粘连成一片 | 底部留白 10~12px |
> | `margin: 0 -16px` 通栏但父级 padding 是 12px | 比视口宽 8px（实测 398 > 390），右侧被切、边缘有接缝 | 留白，不要通栏 |
> | **`margin: 0 12px` 叠加父级 padding 12px** | 页头左右各内缩 12px（实测 left=24 / right=366），而搜索框、卡片、TabBar 都是 12 / 378 —— 截图上一眼看出页头比下面窄一圈 | **左右 margin 必须是 0**，与内容区同宽 |
>
> **最后一条**是用户第二次指出的：「页头效果 ok 了，但怎么没有对齐两边的边框，底栏就是对的」。
> 底栏是 `position: fixed` + `calc(100% - 24px)`，天然对齐；页头在 `.app-main`
> （`padding: 0 12px`）里，再叠加 12px margin 就多缩了一圈。
>
> **记住这条通用规则**：`.app-main` 已经有左右 12px 内边距，
> 里面任何元素想与其它内容对齐，**左右 margin 必须是 0**，不要再自己加。
>
> **形态**：`border-radius: 16px` + 左右贴齐内容区 + 上下留白 + `--glass-shadow` 柔和投影。
> **饱和度单独调低**（`--glass-bar-saturate: 130%`）：卡片用 190% 是对的，
> 但条状区域面积大，190% 会把背后那团蓝光拉成一整块深蓝板子（深色下尤其丑）。
>
> **所有「条状固定区域」都要一起改**，否则会剩下突兀的实色块：
> `AppHeader`（页面标题）、`TabBar`（底部导航）、`PracticeView` 的 `.ptop`（刷题顶栏）
> 与 `.actions`（吸底操作区）。刷题页那两块曾漏改，用户截图指出才发现。

> **7. 底部留白要连动改三处。**
> TabBar 改成浮动胶囊后底部多出 10px，`.app-main` 的 `padding-bottom`
> 与 `.app-main--full` 的 `height` 都要同步扣掉这 10px，否则最后一屏内容被胶囊压住。

> **7. 页头的负外边距必须与父容器内边距同值。**
> `.app-main` 是 `padding: 0 12px`，页头就只能是 `margin: 0 -12px`。
> 早先写成 `-16px`，实测页头宽 **398px > 390px 视口**（x 变成 -4），
> 右侧被切、左侧溢出，标题看着偏、边缘还有一条割裂感很强的接缝。

### 主色与配套渐变

改玻璃质感时一并换了主色：靛蓝 `#4f7cff`（偏紫偏灰，在玻璃上显脏）
→ **iOS 系统蓝 `#0a84ff`**（浅色）/ `#5ac8fa`（深色，深底上更像发光）。
成功/警告/危险三色也同步换成 iOS 语义色。

> **换主色时必须一起换 `--grad-hero`。**
> 首页 hero 主卡的渐变早先是 `#4f7cff → #7b6cf6 → #a06af5`（靛蓝→紫→品红），
> 只改 `--c-primary` 不改它，会得到「按钮是蓝的、主卡还是紫的」的割裂观感
> —— 用户直接反馈「这不是没改颜色吗」。
>
> 现在浅色 `#0a84ff → #3e9bff → #64d2ff`、深色 `#0b5ed7 → #1470c8 → #1a86b8`，
> 都保持在蓝色到天蓝之间，**只做同色族的深浅变化，不跑色相**。

> 同理 `--shadow-lift`、`--c-table-zebra` 这些带主色成分的变量也要一起换，
> 否则会残留旧靛蓝的痕迹。

### 滚动条

浏览器默认滚动条又粗又白（桌面 Chrome 约 15px，实白底 + 灰滑块），
放在液态玻璃页面上格外突兀 —— 用户反馈「太粗了，颜色也不搭」。

改用细滚动条，**浅色/深色各一套**：

```css
--scrollbar-size: 6px;
--scrollbar-thumb: rgba(10,132,255,.32);   /* 浅色：主色系半透明 */
--scrollbar-thumb-hover: rgba(10,132,255,.5);
--scrollbar-track: transparent;
/* 深色改为 rgba(90,200,250,.28)，用浅蓝低透明度，不扎眼又看得见 */
```

两套写法都要给：`::-webkit-scrollbar`（Chrome/Safari/微信内核）
与 `scrollbar-width` / `scrollbar-color`（Firefox 与新版标准）。

> 只给 webkit 写法，Firefox 会退回粗默认滚动条；只给标准属性，
> 老内核（微信常见）不生效。

## 安全设计

**全程不使用 `v-html`**：

- 插图按**白名单 id** 取 Vue 组件渲染
- 文本片段走普通插值（Vue 自动转义）
- 答案走「白名单语法」解析成真实 DOM 块（标题/列表/表格/代码块/引用）

因此题库内容（哪怕被人恶意改动）无法注入脚本。

**URL 参数同样按白名单处理**：路由里所有「跳转目标」和「还原状态」的参数都来自地址栏，
用户可以随便改，所以不能整串信任。

| 参数 | 校验方式 | 不校验的后果 |
|---|---|---|
| `?from=` | 只接受 `FROM_ROUTES` 内的**裸路径** | 可构造任意站外跳转 |
| `?backQuery=` | `BACK_QUERY_ALLOWED` 逐项枚举校验；`page` 限整数 >1；`q` 限 100 字 | 任意参数注入到返回目标 |

`from` 与 `backQuery` **必须分开**：`from` 走整串白名单匹配，
拼上 query 就匹配不上，返回目标会静默失效。

## 渲染：答案的结构化排版

答案不是一堆纯文本，而是按白名单语法解析成 DOM 块：

| 写法 | 渲染结果 | 用途 |
|---|---|---|
| `# 标题` ~ `######` | 带层级标题块 | 分段小标题 |
| `- 项` / `* 项` | 真 `<ul>` | 要点罗列 |
| `1. 项` | 真 `<ol>` | 有先后的步骤 |
| 两空格缩进的 `- 项` | 二级缩进 | 子要点 |
| `\| 表头 \|` + `\|---\|` + 数据行 | **真 `<table>`** | 对照表（最常用） |
| ` ```lang ` 围栏 | `<pre><code>` | 命令、配置、代码 |
| `**强调**` | `<strong>` | 关键结论 |
| `` `行内代码` `` | 等宽高亮 | 命令、参数 |
| `---` | 分隔线 | 分节 |
| `> 引用` | 引用块 | 补充说明 |

**两条硬性约束**（`npm run validate:data` 会拦）：

1. **代码围栏必须成对闭合** —— 少一个会把后面的正文全吞进代码块
2. **表格必须有分隔行**（第二行 `|---|---|`）—— 缺了会渲染成一长串 `|`

这两类错误在 JSON 里肉眼难发现，但页面上会表现为「文字挤成一条 / 竖线外露」，所以交给脚本兜住。

### 答案区只能有一个渲染出口

刷题页答完选择题后，解析由 `.answer` 块统一渲染（判定结果 → 正确答案 → 解析）。

**不要为「自动展示」再加第二个渲染分支。** 曾经有过一个
`v-if="submitted && canRevealAnswer && current.explanation && !expanded"` 的临时 `.explain` 分支，
本意是「答完就显示解析、省一次点击」。但只要 `expanded` 没同步展开，就会出现：

1. 答完 → 走临时分支，展示解析；
2. 用户再点「看答案」→ `.answer` 块展开，**同一份解析再渲染一遍**。

界面上两个解析块并存，看起来像多跳了一个页面（2026-11 用户反馈）。

**规则**：答案/解析的内容只在一个容器里渲染，展开与否只控制该容器的
`answer--open` 状态，不要另起分支复制内容。答完题的正确做法是在
`commitResult()` 里直接 `expanded = true`。

> 对应回归测试会断言源码里不再出现那个分支。**注意**：断言前必须先剥离注释 ——
> 修复说明里引用了旧分支原文，直接正则匹配整份文件会误判成「代码里还有」。

## 状态管理与组件协作

```
settingsStore ──► <html data-theme> ──► CSS 变量（含插图配色）
bankStore     ──► 题目数据 ──► views/components
studyStore    ──► 记录/收藏/进度 ──► 统计 getters ──► 首页与「我的」
```

**答题结果统一映射到 `know` / `unknown`**，所以「今日练习数」无需按题型特殊处理。

> **但题型决定「进不进哪些集合」** —— 这条规则在 `studyStore` 里集中实现，
> 页面不要各自再判一遍：
>
> | 集合 | 只收 | 拦截点 |
> |---|---|---|
> | 错题本 `inWrong` | **选择题** | `mark()`：简答题答错也不写 `inWrong` |
> | 收藏 `favorites` | **不限题型**（2026-12 起） | `toggleFavorite()`：不做题型判断 |
> | 薄弱分类统计 | **选择题** | `weakCategories`：`total` / `reviewed` 跳过简答题 |
>
> **为什么在 store 而不在页面**：错题本列表、错题复习、首页计数、薄弱统计
> 都从这些集合派生。源头拦住，下游自动全对；
> 在页面过滤则每个下游都要记得写一遍，漏一个就是 bug（这个坑踩过）。
>
> **收藏曾是唯一的反例，现已取消**：早先 `toggleFavorite()` 会拦下选择题，
> 理由是「选择题的价值在选项里」。2026-12 用户要求选择题、刷题页、考试页
> 也能收藏后，这条拦截连同三处 UI 的题型条件一并删除。
> 现在只有错题本和薄弱统计按题型过滤 —— 它们过滤的是**答题结果**，
> 而收藏是用户主动打的标记，与题型无关。

## 复习赛：一张元数据表管三种模式

三种复习赛（`REVIEW_MODES`）的**全部差异**集中在 `src/utils/reviewMode.js` 的
`REVIEW_META` 一张表里，页面只查表，不按 kind 写分支：

| kind | 标题 | 题源（`collect`） | 空态标题 |
|---|---|---|---|
| `dailyDrill` | 每日一刷 | 全库 | 题库还没有题 |
| `wrong` | 每日复习 | 错题本 | 错题本是空的 |
| `weak` | 薄弱 · <分类> | 该分类的选择题 | 这个分类没有选择题 |

> **2026-12 下线 `due`（间隔复习）**：它与错题本题池部分重叠，
> 首页文案「另有 N 题排着 · 到点提醒」里的提醒从未实现，
> 用户确认「删了吧，没用」。连同 `src/utils/spaced.js`、
> `studyStore` 的 `dueIds` / `dueCount` / `scheduledCount`
> 与首页那张卡片一并移除。旧链接 `?review=due` 现在按普通刷题处理
> （`reviewMeta('due')` 返回 `null`）。

### 为什么要这张表

这些差异原先是散在 `PracticeView.vue` 里的**四条平行 if 链**，用同一个判别式：

```js
if (reviewKind.value === 'wrong') return '每日复习'
```

顶栏标题、空态标题、空态说明、题源，各一条。加一种复习赛要在**四个地方**各插一段，
漏一处不会被任何测试拦住 —— 表现是「顶栏写对了，空态还是上一个模式的文案」。
2026-12 加 `weak` 时就是这么一路插过来的：插入本身没错，但结构性风险是真的。

现在加一种 = 在 `REVIEW_META` 里加一项。`tests/review-meta.test.js` 守着三条：
键与 `REVIEW_MODES` 完全一致、每种模式字段齐全、各模式空态文案互不相同。

### 两条容易写错的规则

> **`reviewMeta()` 对非法 kind 返回 `null`，不塞默认项。**
> 页面用「`meta` 是否存在」判断是不是复习赛。若这里回退到 `dailyDrill`，
> 普通刷题的顶栏就会写上「每日一刷」—— 用户从题库点进来发现标题是错的。

> **抽题一律随机，没有「保序」模式了。**
> 早先 `ordered` 字段只对 `due` 为 true（`dueIds` 按逾期程度降序，
> 打乱会把「最该先补的」冲掉）。`due` 下线后三种模式的语义都是
> 「从一堆里随便挑 N 个」，顺序没有含义，该字段一并删除 ——
> 留一个恒为 `false` 的开关只会让人以为还存在保序模式。
> 题量一律从 `REVIEW_SIZES` 取。

## 专项模式：只刷一个分类

选择页第三个入口。**行为与普通刷题完全一致**，区别只有题池锁在一个分类里：

| 维度 | 控件 | 默认值 |
|---|---|---|
| 出题顺序 | 顶栏「顺序 / 随机」分段 | 随机 |
| 题型 | 顶栏右侧「做题 / 背题」按钮 | 做题（选择题） |

默认值在 `SPECIAL_MODE`（`constants.js`）。

> **两组开关是不同维度，不要合并。** 「做题 = 只出选择题、背题 = 只出简答题」
> 本身就是题型开关，无需再加「选择 / 简答」—— 同一个状态摆两遍，两处都能点、
> 状态互相追，390px 也放不下。

> **判定用 `?special=1`，不要用「有没有 category」。** 普通刷题也允许
> `?category=X`（从题库页带着筛选进来），那种情况顶栏该是普通刷题的样子。

**选分类是弹窗**，不是独立一屏：它只是「点专项模式」的下一步，不该带离选择页。
32 个分类全列出（不折叠不分页），弹窗固定露出 8 行（两列 = 16 个），其余内部滚动；
标题和底部「取消 / 确定」始终可见。

- 未选分类时「确定」**置灰禁用**，选中后变实心蓝。灰底灰字而不是降透明度 ——
  「淡蓝按钮」看着仍像可点。该规则只在 `.catbox__actions` 作用域内，
  不动全局 `.btn`：答题页/详情页的 `.actions__submit:disabled`（`.45` 淡蓝）另有约定。
- 8 行由 `--chip-h`、`--chip-gap` 算出（`calc(38px * 8 + 9px * 7 + padding)`），
  不写死像素。`.cat-chip` 必须显式 `height`，否则字体一变高度就飘、8 行整不齐。

**分类名不能截断**，这是弹窗唯一的硬约束。390px 下单列约 165px，
减去色相条、内边距、题量后名字只剩 118px，靠三件事撑住：
遮罩边距 14px、网格横向内边距 12px、字号 `clamp(11px, 3.05vw, 12px)`。

> 字号必须用 `vw`：固定 12px 时 360px 屏名字只剩 103px，最长的
> `iptables/firewalld` 要 118px，会被截成 `iptables/fire...`。
> 320px 极窄屏用 `@media (max-width: 340px)` 改单列兜底（每行两个变一个，8 行口径不变）。
> 动这几处必须重跑 320 / 360 / 390 / 430 四档「无截断」断言。

**分类列表只列真有题的分类**（按 `CATEGORIES` 顺序），题量显示该分类**全部题**，
不按题型拆 —— 进去还能切做题/背题。所以「Linux 基础 196」进去是 113 题是对的：
196 是分类总数，113 是选择题（102 单选 + 11 多选），简答 83。这是全站既有口径。

**返回要清干净**：`doExit()` 摘掉 `started` / `special` / `category`。
留着 `special` 的话，之后点「做题模式」会被 `startStudy()` 当成还在专项里，
继续锁在旧分类上。

## 限时自测：三种复习赛共用一套流程

`TIMED_REVIEW_MODES`（`constants.js`）里的 kind 才走「倒计时 → 交卷 → 结果页」：

| kind | 入口 | 题量 |
|---|---|---|
| `dailyDrill` | 每日一刷 | 30 |
| `wrong` | 每日复习 | 30 |
| `weak` | 薄弱项推荐 | 30 |

（题源见上一节的 `REVIEW_META` 表 —— 这里**只列「限时」这一个维度**，
不再重复题源，否则同一件事要维护两处。）

页面里判断「是不是自测」只认这一个集合（`isDrill`），**不要逐个 kind 罗列**。
早先 `isDrill` 等价于 `review === 'dailyDrill'`，加 `wrong` 时漏改了几处判断，
表现是「每日复习没有倒计时、答题中能看答案」—— 同一个功能两套行为。

### 考试页要「长得像考试」：藏掉 TabBar

三种复习赛复用 `/practice` 路由，但用户点进去的是**一场考试**，不是来刷题的。
所以 `App.vue` 除了判 `isDrill`，还有一层壳级的 `isExam`：

```js
const isExam = computed(
  () => route.path === '/practice' && REVIEW_MODES.includes(route.query.review)
)
const showTab = computed(() => TAB_ROUTES.includes(route.path) && !isExam.value)
```

> **这不只是观感**。点底部「刷题」tab 是从 `/practice?review=dailyDrill` 跳到
> `/practice` —— **同路径内只改 query，Vue Router 不触发 `onBeforeRouteLeave`**。
> 于是退出确认被整个绕过，一整轮限时自测被静默作废（点「首页」tab 同理）。
> 藏掉 TabBar 等于把这条「不告而别」的路径封死，考试页只剩
> 「左上角退出（带确认）」和「交卷」两个出口。
>
> 判据用 `REVIEW_MODES` 而不是 `TIMED_REVIEW_MODES`：目前两个集合内容相同，
> 但语义上「是不是考试页」跟「限不限时」是两件事，将来若有不限时的复习赛，
> 它同样不该显示 TabBar。

### 入口侧也要一道确认：别让人被误触拽进考试

出口有确认（`onBeforeRouteLeave` → `confirmExit`），入口原先没有：首页三张复习卡
点了就 `router.push('/practice?review=…')`，直接开考、起 20 分钟倒计时。

卡片是整块可点区域，首页又需要滚动 —— 手一滑就进去了。所以 `HomeView` 加一层
`pendingExam`：点卡片只记录要进哪个模式，弹窗确认后才真的跳。

```js
const pendingExam = ref(null)   // null = 没有弹窗；三种模式共用这一个状态

function startReview(kind) {
  pendingExam.value = kind     // 只记录，不跳转
}
function confirmExamStart() {
  const kind = pendingExam.value
  if (!kind) return
  pendingExam.value = null
  router.push({ path: '/practice', query: { review: kind } })   // weak 另带 category
}
```

> **确认框必须写清代价**（题量 / 限时 / 中途退出作废），不能只问「确定吗」。
> 用户点这张卡是想考试的，他需要确认的是「这一场是不是我想进的那场」，
> 而不是被问一次「你确定你点了吗」。
>
> **三种模式共用一套状态 + 一份文案表**（`EXAM_CONFIRM`），不要各写一个 `ref`
> 和一段 `if`。它们的弹窗结构完全相同、只有文案不同；拆成三份的结果必然是
> 改一处漏两处 —— 和上面 `optionStates` 的翻车是同一类错误。
> 守卫测试因此**遍历三张卡**断言都走到同一个弹窗，而不是分别断言三处各有一个。

用的仍是**页内对话框**，不是 `window.confirm` —— 与退出确认同因：
微信内置浏览器 / 部分安卓 WebView 下 `confirm` 会静默返回 `false`，
表现为「点了完全没反应」。

配套的两处细节：

| 位置 | 问题 | 现状 |
|---|---|---|
| `headerTitle` | 成绩单走普通 `AppHeader`（答题中才走 `ptop`），早先没有复习赛分支，于是「测试结果」头顶写着「刷题」 | 按 `meta.title({ category })` 显示模式名 |
| 退出回首页 | `doExit()` / `exitFromResult()` 若用 `push`，会把考试态留在历史栈，之后按返回又弹回考完的试 | 统一 `router.replace('/')` |
| `optionStates` | 选项判定角标只看 `submitted`，没接 `canRevealAnswer` —— 限时自测答题中立刻标「错误 / 漏选」 | 与解析区**共用同一个条件** |

> **最后一条是「同一规则两处实现」的典型翻车**。「答题中不给看答案」在代码里
> 天然分叉成两处：解析区用 `v-if="canRevealAnswer"` 早就守住了，选项角标却在
> 另一个 `computed` 里自己判 `submitted`。单看每一处都合理，合起来就是
> 「解析藏住了、选项没藏住」。所以守卫测试（`tests/exam-no-answer.test.js`）
> 断言的是**两处条件相同**，而不是分别断言各自看起来对。


> 已下线的 `due`（间隔复习）曾刻意不在此列：它不限时、不打分。
> 理由本身成立（「按遗忘曲线到期的都做」和「限时抽一批考自己」是两件事），
> 但结果是四张并列的卡片里三种一样、一种特殊 —— 见 roadmap「#10 为什么撤掉」。

### `weak` 的两次定位变化

2026-12 之前，`weak` 是「推荐清单」：`pickWeakQuestions` 按
**错题 → 刷过 → 没碰过** 分组、组内按 id 升序，取 15 道，
整轮不限时、不打分。当时的理由是「清单要能说了就算，每次打开都是同一批」。

用户随后要求「薄弱项做成每日一刷那种抽题考试」，定位就变了：

| 项 | 清单（旧） | 考试（新） |
|---|---|---|
| 题量 | 15 | **30** |
| 抽题 | 固定顺序 | **随机** |
| 限时 / 打分 | 无 | **20 分钟 / 有** |

`pickWeakQuestions` 本身**保留**：决定「推荐哪个分类」的仍是
`recommendWeakItems`（错题率 / 未覆盖率 / 完成度三档评分），
那套逻辑一字未动；只是「进去之后抽哪些题」改由 `REVIEW_META.weak.collect()`
给题池、`pickReviewSet` 随机抽取 —— 与每日一刷完全同一条路。

> 一个容易犯的错：`utils/recommend.js` 的副标题文案曾经自己写死一个数字
> （`QUESTIONS_PER_ITEM: 15`），与 `REVIEW_SIZES.weak` 各存一份，
> 只是碰巧相等。改题量时漏掉一边，就会出现「卡上说 15、卷子给 30」。
> 现在文案直接引用 `REVIEW_SIZES.weak`，只有一个来源。

## 文档索引

| 文档 | 职责 |
|---|---|
| [PRD](ops-interview-bank-PRD.md) | 需求规格、功能边界、验收标准 |
| **本文** | 架构、数据流、存储、统计口径 |
| [conventions](conventions.md) | 编码约定、测试要求、提交与 PR 规范 |
| [deployment](deployment.md) | 部署、CI、PWA、故障速查 |
| [question-authoring](question-authoring.md) | 出题格式、编号段、校验规则 |
| [figure-authoring](figure-authoring.md) | 插图 SVG 规范、颜色变量、修溢出 |
| [figures-registry](figures-registry.md) | 379 张插图完整注册表 |
