---
title: 版本号与分支命名规范
---

# 版本号与分支命名规范

本文件是**版本号、分支命名、发版**三件事的唯一事实来源。
`docs/conventions.md`（分支命名）和 `docs/deployment.md`（发版）只保留指向这里的入口，
避免同一套规则抄两遍、改一处漏一处。

规则参考 [SemVer 2.0.0](https://semver.org/lang/zh-CN/) 与
[Conventional Commits 1.0.0](https://www.conventionalcommits.org/zh-hans/)，
但**按本项目的实际形态做了删改** —— 原规范假设的东西这个仓库没有，
硬套只会得到一份没人执行的文档。所有偏离都在下文标注了理由。

---

## 一、版本号

### 1.1 格式

```
主版本号.次版本号.修订号
MAJOR.MINOR.PATCH
```

三个数字都是非负整数，**没有上限**：`v1.2.100` 合法，`v2.0.0` 之后照常递增。
不带前缀 `v`（`package.json` 里写 `1.0.0`），展示给人看时才加（「我的」页显示 `v1.0.0`）。
不使用预发布后缀（`-beta.1`）和构建元数据（`+20261212`）：本项目没有多环境灰度，
每次合并就是一次正式发布。

> **起点是 `1.0.0`。** 本规范确立时把版本号从 `1.77.1` **重置**回 `1.0.0`，
> 作为这套规则下的首次发布；此前那些 `1.x` 版本号属于旧规则（「minor = 第几个 PR」），
> 不再延续，也**不补打 tag**。
>
> **为什么是 `1.0.0` 而不是 `0.1.0`。**
> SemVer 里 `0.y.z` 表示「公开 API 未稳定、任何版本都可能不兼容」，
> `1.0.0` 则表示**已经定义并承诺了公开接口**。本项目的「公开接口」不是 REST API，
> 而是三样用户实际依赖的东西：
>
> | 接口 | 承诺 |
> | --- | --- |
> | 题库 JSON 结构（`public/data/questions.json`） | 字段名、分类名、题号分配规则不随意改 |
> | `localStorage` 的键与数据结构 | 不静默丢弃用户进度、错题本、收藏 |
> | 路由与分享链接（`/#/practice?review=dailyDrill`） | 已发出去的链接要继续可用 |
>
> 这三样从 `1.0.0` 起视为**已承诺**：改动它们就必须标 `BREAKING CHANGE`，
> 让 MAJOR 递增、并写清迁移方式。若仍挂在 `0.y.z`，规范等于在说
> 「这些随时可破」—— 而实际上用户的书签和进度已经积累了很久，那是不诚实的。
>
> 从 `1.77.1` 回到 `1.0.0` 只是**把旧规则的计数器清掉重记**，不是「降级」：
> 旧数字的语义（第几个 PR）本就与兼容性无关，继续沿用只会让 `v1.82.0`
> 和「承诺了什么都」毫无关系。
>
> **重置不会让脚本报错。** 版本号允许降低 —— 它只是「又一个版本变更点」，
> 脚本读 HEAD 自己的历史，不假设版本单调递增（见 1.4）。

### 1.2 什么时候递增哪一位

**一次 PR 合并 = 一次发布。** 判定依据是这个 PR 里**所有提交的类型**，
多位同时命中时**取最高位**。

| 提交类型 | 版本位 | 说明 |
| --- | --- | --- |
| `BREAKING CHANGE` 脚注、`type!:` | **MAJOR** | 数据格式不兼容、用户数据需迁移、路由/存储键改名 |
| `feat` | **MINOR** | 新增功能，向下兼容 |
| 其余全部 | **PATCH** | 见下方说明 |

递减归零：升 MINOR 时 PATCH 归零，升 MAJOR 时 MINOR 和 PATCH 都归零。
`1.4.7` 升 MINOR 是 `1.5.0`，**不是** `1.5.7`。

### 1.3 「其余全部 PATCH」—— 本规范最重要的一处改写

Conventional Commits 的对照表里，`docs` / `style` / `refactor` / `test` / `chore`
标的是「**不触发**版本变更」。本规范**不采用**这条。

原因是两者描述的发布粒度不同：对照表假设的是「每个提交都可能单独发版」，
标「不触发」的提交干脆不进发布；而本项目是「**一个 PR 合并 = 一次发布**」，
PR 里只要有一个提交，这次发布就真实发生了。此时「不触发」会导致：

- **两个不同的发布共用同一个版本号** —— 直接违反 SemVer 的「同一版本号不得重复发布」；
- 用户装到的两个不同状态无法区分，出问题没法定位。

本项目自己的 patch 定义（见 1.2 表下）本来就包含「文案/样式修正」，
把 `docs` 归入 patch 与之一致。所以：

> **PATCH 是地板。** 任何合并都至少升 PATCH，`docs` 不例外。
> 「不触发」在这里被解释为「不触发 MINOR/MAJOR」，而非「不升版」。

这条不是纸上推演 —— 这个仓库历史上恰恰是「文档/小改动不升版」，
结果连续 40 个 PR 没动过版本号：题库从 2892 涨到 3692 题、新增 6 个功能，
用户在「我的」页看到的还是 `v1.0.0`，完全无法判断手机上那份是不是旧版。

### 1.4 不要手算

```bash
npm run next-version                         # 只打印推算结果
npm run next-version -- --write               # 同时写回 package.json
npm run next-version -- --write --type feat   # 还没提交时显式指定类型
```

**推荐始终带 `--type`**：改完代码、还没提交时 `main..HEAD` 是空的，脚本推不出类型。
早先这里只提示「先提交再跑」，代价是每个 PR 被迫多出**一条只改 `package.json`
的独立提交**（`chore: 版本号 vX.Y.Z`）。那条提交没有信息量 —— 「哪次合并发布了
哪版」已经由 tag 和 PR 标题记录 —— 却把一次改动劈成两截。

所以流程是：

```bash
npm run verify
npm run next-version -- --write --type feat   # 一条命令算出并写入
git add package.json 你的改动文件
git commit -m "feat: …"                        # 版本号和改动同一条提交
```

`--type` 的取值就是提交类型（`feat` / `fix` / `docs` / `content` / `chore` …），
与分支前缀一致。

脚本是幂等的：`--write` 之后再跑（不管带不带 `--type`）都会打印「已经是最新」，
不会又升一级。它把「改过 version 的提交」和 merge commit 都排除在待分类集合之外，
反复跑结果恒定。

> **在 `main` 上 `--type` 不生效**：main 上跑到这里就是「已发布」，
> 附加的 `--type` 不该把已发布的版本再抬一次。

### 1.5 打 tag

每次版本变更随 PR 一起合并，合并后在 `main` 上打**附注标签**：

```bash
git tag -a v1.0.0 -m "v1.0.0：确立版本号与分支命名规范"
git push origin v1.0.0
```

用 `-a`（附注标签）而不是轻量标签：轻量标签只是个提交的别名，没有作者、日期和说明；
附注标签是独立 git 对象，`git show v1.0.0` 能看到这次发布讲了什么。

> ⚠️ **本项目当前没有任何 tag。** 这是从本规范开始新增的约定，历史版本不补打 ——
> 补打出来的 tag 日期是假的，`git describe` 之类的工具会被误导。
> 从 `1.0.0` 起逐个打即可。
>
> 顺带说明：`vite.config.js` 取 sha 用的是 `git rev-parse --short HEAD`，
> **刻意不用 `git describe`** —— CI 是 `fetch-depth: 1` 的浅克隆，没有 tag 历史，
> `git describe` 必失败。这条有测试守着（`tests/version.test.js`）。

### 1.6 版本号出现在哪里

| 位置 | 内容 | 谁能改 |
| --- | --- | --- |
| `package.json` 的 `version` | 唯一真值，脚本读写的就是它 | `npm run next-version -- --write` |
| 「我的」页底部 | `1.0.0`（形如 `vX.Y.Z`，只有版本号） | 构建期注入，不手写 |
| 设置页版本行 | `版本 + sha + 构建时间`，可一键复制 | 同上 |
| git tag | `1.0.0`（形如 `vX.Y.Z`） | 合并后手打（见 1.5） |

**禁止**在源码里硬编码版本字符串 —— 早先设置页写着 `const appVersion = '0.3.0'`，
而 `package.json` 是 `1.0.0`，两个数字都不反映真实情况。
`tests/version.test.js` 守着这条。

### 1.7 关于 PATCH 涨得快

本仓库高峰一天合 10~15 个 PR，严格 SemVer 下 PATCH 会涨得很快 ——
从 `1.0.0` 起，一年后可能到 `1.0.200+` 甚至更高。这**符合规范**
（`1.2.100` 合法，无上限），不必为此改成「小改动攒着一起发」：
攒版本意味着 `main` 上有一段时间的发布没有独立标识，正是 1.3 要避免的问题。

真正值得反思的是**发版节奏**（一天十几次部署），不是版本号本身。
若将来引入发布窗口，再考虑把多个 PR 攒进一次发布；在那之前，
每次合并独立升 PATCH 是唯一自洽的选择。

> **从 `1.0.0` 起步的代价要认。**
> 一旦公开声明了 `1.0.0`，按 SemVer 就**不能再随意破坏兼容性** ——
> 想改题库 JSON 字段、改 `localStorage` 结构、废掉旧分享链接，
> 都必须标 `BREAKING CHANGE`、把 MAJOR 抬到 `2.0.0`，并写迁移方案
> （见 1.1 的接口表）。这正是「承诺」的含义，也是选 `1.0.0` 而非 `0.1.0` 的取舍：
> 用一点自由度换一个对用户有意义的版本号。
>
> 若现阶段觉得这个承诺太重，正确的做法是**回到 `0.y.z`**，
> 而不是在 `1.x` 里悄悄破坏兼容性 —— 后者比版本号低一位糟糕得多。

---

## 二、分支命名

### 2.1 格式

```
<类型>/<简短描述>
```

- 全小写，单词之间用 `-` 连接
- **只用 ASCII**：不用中文、空格、下划线、大写字母
- 描述控制在 2~4 个词，能认出做什么即可，不写句子

```
feat/weak-item-timed-drill      ✓
fix/shuffle-freeze              ✓
docs/version-spec               ✓
Feat/WeakItem                   ✗ 有大写
feat/weak_item                  ✗ 有下划线
feat/薄弱项抽题考试              ✗ 有中文
```

### 2.2 类型前缀

| 前缀 | 用于 | 对应 commit 类型 |
| --- | --- | --- |
| `feat/` | 新功能 | `feat` → MINOR |
| `fix/` | 修 bug | `fix` → PATCH |
| `docs/` | 只改文档 | `docs` → PATCH |
| `chore/` | 构建、依赖、脚本、工具配置 | `chore` → PATCH |
| `refactor/` | 重构，行为不变 | `refactor` → PATCH |
| `style/` | 格式、样式，不改逻辑 | `style` → PATCH |
| `perf/` | 性能优化 | `perf` → PATCH |
| `test/` | 只改测试 | `test` → PATCH |
| `content/` | 题库内容（新增/修正题目、分类、答案） | `content` → PATCH |

> **`content/` 是本项目独有的。** 题库是产品的一等公民，
> 一次「给某分类补 40 道题」既不是 feat 也不是 fix，单列一类最清楚
> （历史上有 29 个 `content/` 分支）。
>
> 上游参考规范用的是 `feature/` / `release/` / `hotfix/` / `bugfix/`，
> 本项目**不采用**：`feat/` 比 `feature/` 短且与 commit 类型同名，更好记；
> `release/` 和 `hotfix/` 见 2.4。
>
> 前缀是**约定不是强制**，历史上出现过 `polish/` 一次，不必回头改名。

### 2.3 分支生命周期

```
main ──┬── feat/xxx ──► PR ──► squash merge ──► 删除分支
       │
       └── （永远只有 main 这一条长期分支）
```

**单主干。** 从 `main` 切出，合回 `main`，然后**立刻删掉**。
没有 `develop`、没有长期 `release/`、没有环境分支。

- `main` 是受保护分支，**不能直接 push**（会报 `GH006`），只能走 PR
- 合并方式固定 **squash**：一个 PR 在 `main` 上留下**一个**普通提交，
  标题就是 PR 标题（因此 PR 标题必须符合 Conventional Commits，见第三节）
- 合并后自动删除远端分支（仓库设置已开），本地记得 `git branch -d` 并 `git remote prune origin`

> ⚠️ **历史例外**：早期 PR 用的是 merge commit（`Merge pull request #N from ...`），
> 所以 `git log` 里能看到 204 个 merge 提交。从规范确立起新 PR 一律 squash。
> 版本脚本对两者都兼容（它排除 merge 提交，也排除改过 version 的提交）。

### 2.4 为什么不设 `release/` 和 `hotfix/`

上游规范里这两个分支服务于**多环境、多渠道、分阶段测试**的团队：
`release/1.2` 从 `develop` 切出、进测试环境、只接受 `bugfix` 合入、测完合回主分支并打 tag。

本项目不具备也不需要这套：

| 上游假设 | 本项目实际 |
| --- | --- |
| 有测试环境/预发环境 | 没有。合并即构建，直接部署 GitHub Pages |
| 多人协作，需冻结发布分支 | 单人仓库，无并行发布 |
| 需要同时维护多个版本 | 只服务最新版，旧版直接丢弃 |
| `hotfix` 绕过正常流程 | 没有「正常流程」可绕 —— 每个 PR 都是直接上线 |

硬引入只会得到一条没人走的分支。若将来真的需要「发布前冻结」，
再补 `release/` 不迟；在那之前，一个 PR 就是一次发布，更简单也更好审计。

### 2.5 清理

合并后**必须清理**遗留分支，否则 `git branch -a` 越来越长，
再切分支时容易切到别人的旧分支上继续改。

```bash
git branch -d feat/xxx                 # 本地
git push origin --delete feat/xxx      # 远端（仓库已开自动删除，通常已没了）
git remote prune origin                # 清掉本地的远端跟踪引用
```

---

## 三、提交信息

### 3.1 格式

```
<type>(<scope>): <subject>

<body>

<footer>
```

- `type` 必填，见 2.2 表
- `scope` 选填，说明影响范围（`ui` / `data` / `pwa` / `api` …）
- `subject` 必填，**中文**，不加句号，说明「做了什么」
- `body` 选填，说明「为什么这么做」—— 尤其是踩过的坑
- `footer` 选填，`BREAKING CHANGE:` 或 `Refs #123`

```
feat(ui): 薄弱项做成抽题考试
fix(pwa): 修复题库分片缓存不失效
docs: 补版本号与分支命名规范
refactor(practice): 复习赛改成表驱动
content: 补齐监控告警分类 40 题
```

### 3.2 BREAKING CHANGE

两种写法等价，任一命中即 MAJOR：

```
refactor(api)!: 存储键改名
```

```
refactor(api): 存储键改名

BREAKING CHANGE: localStorage 的键从 ops-bank-progress 改为
ops-progress-v2，老用户需迁移。
```

### 3.3 提交信息的真正读者

不是「让规范好看」，而是**半年后排查问题的自己**。
本仓库的提交正文里长期写着「为什么」而不只是「改了什么」，例如：

- 为什么基线取 `X.0.0` 而不是「上一次升版本」
- 为什么 `git describe` 在浅克隆下必失败
- 为什么 `reviewMeta` 对未知 kind 返回 `null` 而不是默认值

这些信息在 `git blame` 时是唯一线索。**只写「修复 bug」等于没写。**

---

## 四、发版流程

单个 PR 的完整流程（含 CI 与合并检查）见
[`docs/conventions.md`](./conventions.md) 的「提交与 PR」一节。
这里只列**与版本号相关**的动作：

1. 分支上完成改动，提交（类型决定版本位）
2. `npm run next-version -- --write` → 写回 `package.json`
3. 把 `package.json` 的版本变更**一并提交**（同一个 PR，不单独开 PR）
4. `npm run verify` 全绿 → 提 PR
5. 合并（squash）→ 在 `main` 上 `git tag -a vX.Y.Z -m "..."` 并推送
6. 清理分支（见 2.5）

### 发布前检查清单

| # | 检查 | 怎么验证 |
| --- | --- | --- |
| 1 | 版本号按类型递增了吗 | `npm run next-version` 输出「已经是最新」 |
| 2 | `npm run verify` 全绿 | 本地跑一遍，别只信 CI |
| 3 | 提交类型写对了吗 | 它直接决定版本位，写错就要改 `package.json` |
| 4 | 破坏性变更标了吗 | 有 `BREAKING CHANGE` 才是 MAJOR，漏标会让下游炸 |
| 5 | 合并后打 tag 了吗 | `git tag -l 'v*' \| tail -1` |

---

## 五、与上游参考规范的差异

一次性列清楚，免得以后有人对照上游文档以为漏了：

| 上游规范 | 本项目 | 理由 |
| --- | --- | --- |
| `feature/` `hotfix/` `bugfix/` `release/` | `feat/` `fix/` + `docs/` `chore/` `refactor/` `style/` `perf/` `test/` `content/` | 见 2.2、2.4；且改前缀会让 200+ 个已合并的 merge commit 失去意义 |
| `feature/需求号-简述`（Jira 单号） | 无单号，`feat/简短描述` | 本项目没有工单系统 |
| 分阶段测试环境 → `release/` → 合回主干 | 合并即部署，无中间环境 | 见 2.4 |
| `docs`/`style`/`refactor`/`test`/`chore` **不触发**版本 | **一律 PATCH** | 见 1.3，否则两次发布撞同一版本号 |
| 多环境、多渠道（`v1.2.3-alpha.1`） | 不用预发布后缀 | 只有一个部署目标 |
| 每版本打 tag | 从 v1.0.0 起打，历史不补 | 补打的日期是假的 |

---

## 六、相关文件

| 文件 | 关系 |
| --- | --- |
| `scripts/next-version.mjs` | 版本号推算的唯一实现，本文件 1.2~1.4 的执行者 |
| `tests/version.test.js` | 守着「版本号与推算一致」「不硬编码」「构建期注入」 |
| `docs/conventions.md` | 提交与 PR 的完整流程、CI 检查、合并后自动发生什么 |
| `docs/deployment.md` | 部署、PWA 缓存、版本号如何注入到前端 |
| `src/utils/version.js` | 构建期注入常量的降级读取 |

