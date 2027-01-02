# 运维面试题库 H5（OpsInterview Bank）

面向运维工程师的面试题库刷题工具：手机浏览器 / 微信内打开，利用碎片时间背题自测。

- 技术栈：Vue 3 + Vite + Vue Router + Pinia（纯 JavaScript，无 TypeScript）
- 形态：SPA，移动端优先，**无后端、无登录、无 API Key**，可部署到任意静态托管
- 题库：**4030 题**（1175 简答 + 2568 单选 + 287 多选），**37 个分类**；含 **489 张内联 SVG 图解**
- 线上演示：**https://fanggafa.github.io/OpsInterview-Bank-H5/**

> **装到手机桌面**：iPhone 用 **Safari** 打开后「添加到主屏幕」；Android 用 **Chrome** 的「安装应用」。
> 装完是全屏应用、可离线刷题。详细步骤见 [deployment](docs/deployment.md#安装到手机桌面)。
>
> ⚠️ 必须打开**根地址**（GitHub Pages 不支持 rewrite，站点用 hash 路由，`.../bank` 这种子路径会 404）。

> 只想部署出去用？看 [deployment](docs/deployment.md) 的 hash 模式一节，一行改动零配置上线。

---

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:5273
```

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器（127.0.0.1:5273） |
| `npm run build` | 生产构建到 `dist/` |
| `npm run preview` | 预览构建产物（127.0.0.1:5274） |
| `npm run test` | 运行 vitest（91 个文件 / 1677 个用例） |
| `npm run validate:data` | 校验题库结构（枚举 / id / 题数 / 字段） |
| `npm run split:data` | 由 `questions.json` 生成索引 + 答案分片 |
| `npm run next-version` | 按提交类型推算下个版本号（见 [versioning](docs/versioning.md)） |
| `npm run check:encoding` | 编码守卫（防中文被写坏） |
| `npm run check:import-case` | 导入路径大小写检查 |
| `npm run check:figures` | 插图文字溢出检查 |
| `npm run check:figure-sfc` | 插图结构检查（SFC 完整性 + 文字压字） |
| `npm run check:figure-caption` | 图注行数检查（不超过 2 行） |
| `npm run check:figure-placement` | 插图挂载检查（图是否被正确引用） |
| `npm run check:registry-counts` | 插图注册表计数校验（汇总表 = 分类标题 = 表体 = 实际文件数） |
| `npm run audit:figures` | 插图渲染期审计（真实 bbox 压框 / 重叠 / 对比度；需 Playwright Chromium，不进 verify） |
| **`npm run verify`** | **提交前跑这个**：编码 + 题库 + 插图 + 测试 + 构建 全流程 |

环境要求：Node.js ≥ 18。

部署到子目录时用 `BASE_PATH=/子目录/ npm run build`（详见 [deployment](docs/deployment.md)）。

---

## 功能一览

| 页面 | 说明 |
|---|---|
| `/` 首页 | 总进度环、三个指标、**每日一题**、**每日一刷**（25 题 / 30 分钟限时自测，给分数与建议）、**每日复习 / 薄弱项推荐**、错题本入口 |
| `/bank` 题库 | **搜索与筛选合成一行**（放大镜 + 输入框 + 已选条件胶囊 + 题数 + 开关）；展开后 9 个知识域 3×3 网格（轻卡片材质：渐变底 + 高光 + 投影，尺寸不变）+ 维度 / 题型 / 难度 / 频率；防抖搜索、分页（页码进 URL）；**≥900px 横屏双列** |
| `/question/:id` | 简答折叠答案 + 自评；选择题选项判定 + 解析；**左右滑动切题（范围跟随入口与题库筛选）** |
| `/practice` | 两步：**先选做题 / 背题，再出题卡**；**默认随机**（可切顺序），滑动 + 键盘，**仅顺序模式**自动续刷；普通模式顶栏无模式切换，**专项模式**用弹窗选分类（**先知识域再分类两层**），顶栏右侧「选择 \| 简答」整体胶囊切换题型 |
| `/practice?review=dailyDrill\|wrong\|weak` | **独立路由页（无 TabBar）**：每日一刷（全库 25 题）/ 每日复习（错题本 25 题）/ 薄弱项自测（指定分类内 25 题）—— 三种均限时 **30 分钟**并给卷面分。均不写断点 |
| `/wrong` 错题本 | **知识域汇总（默认可折叠）→ 分类 → 明细**；域内按错题数降序；**连对 3 次才移出**，进度在卡片右下角 |
| `/favorites` 收藏 | **知识域汇总（默认可折叠）→ 分类 → 明细**（金色）；域内按收藏数降序；明细按收藏时间倒序，分页 |
| `/me` | 个人卡（含设置齿轮、仓库链接）、**八宫格练习概览**、**学习热力图**、入口 |
| `/profile` 个人资料 | 资料卡信息可编辑，**留空即隐藏** |
| `/settings` | 外观主题 + **玻璃质感三档（通透 / 标准 / 厚重）**、清空数据、**安装到桌面**、关于 |
| `/career` 岗位方向 | 37 个分类按 6 个岗位方向分两档（`core` 必考 / `plus` 加分） |

共 **10 条业务路由** + 404。底部 TabBar 4 项（首页 / 刷题 / 题库 / 我的）。

**详细需求与验收标准**：[PRD](docs/ops-interview-bank-PRD.md)

---

## 文档索引

文档按职责拆分，**不要把内容全塞进 README**：

| 文档 | 职责 |
|---|---|
| [PRD](docs/ops-interview-bank-PRD.md) | 需求规格、功能边界、验收标准、明确不做的项 |
| [architecture](docs/architecture.md) | 目录结构、数据流、分片、本地存储、统计口径、渲染 |
| [conventions](docs/conventions.md) | 编码约定、测试要求、提交与 PR 流程、编码守卫 |
| [deployment](docs/deployment.md) | 部署（rewrite / hash / 子目录）、CI、PWA、故障速查 |
| [question-authoring](docs/question-authoring.md) | 出题格式、编号段、字段约束、校验规则 |
| [figure-authoring](docs/figure-authoring.md) | 插图 SVG 规范、颜色变量、字号下限、溢出修复 |
| [figures-registry](docs/figures-registry.md) | 379 张插图的完整注册表（按分类分组） |
| [roadmap-2026](docs/roadmap-2026.md) | 2026 岗位需求分析、题库缺口、工具功能缺口与排期 |

**改动前的必读顺序**：要改交互 → PRD；要加题 → question-authoring；
要画图 → figure-authoring；要提交 → conventions；要上线 → deployment；
规划下一轮做什么 → roadmap-2026。

---

## 目录结构

```
ops-interview-h5/
├── docs/                       # 文档（见上方索引）
├── public/data/
│   ├── questions.json          # 题库源数据（唯一真相）
│   ├── questions-index.json    # 生成的轻量索引（6 字段）
│   └── answers/                # 生成的答案分片 + manifest.json
├── scripts/                    # 构建/校验/生成脚本（Node .mjs）
├── src/
│   ├── api/dataService.js      # 题库加载封装
│   ├── stores/                 # bankStore / studyStore / settingsStore
│   ├── router/index.js         # 10 条业务路由 + 404
│   ├── views/                  # 页面（10 个 + 404）
│   ├── components/             # 通用组件 + figures/（379 张插图）
│   ├── assets/styles.css       # CSS 变量与全局样式
│   └── utils/                  # 纯函数工具
├── tests/                      # vitest（91 个文件 / 1677 个用例）
├── deploy/nginx.conf.snippet
├── vercel.json / netlify.toml
└── index.html
```

**详细结构说明**（含每个 utils 文件的职责）：[architecture](docs/architecture.md#目录结构)

---

## 几个关键约定（速查）

| 项 | 约定 |
|---|---|
| **默认题序** | **随机**；「顺序」是可选项 |
| **断点续刷** | **仅顺序模式**；随机模式不写断点、不显示「上次停在」 |
| **掌握率** | **只算简答题**，选择题单独算正确率 |
| **搜索** | 只匹配题干（标签已移出索引） |
| **加题方式** | 不许直接改 `questions.json`，写 batch 文件跑 `merge-batch.mjs` |
| **插图字号** | 最小 7px，不许为了塞下而缩小 |
| **`<path>` 线条** | 必须 `fill="none"`，否则会填成黑块 |
| **全程无 `v-html`** | 安全底线，不要为了渲染方便破例 |

**为什么这样定**：[architecture](docs/architecture.md) 与各规范文档里有理由与踩坑记录。

---

## 常见问题

| 问题 | 答案 |
|---|---|
| 学习记录会丢吗 | 存在**浏览器 localStorage**，换设备 / 清缓存即丢失（无后端，属预期） |
| 需要后端吗 | 不需要。纯静态托管即可 |
| 能离线用吗 | 能，已实现 PWA 全量预缓存 |
| 怎么装到手机桌面 | iPhone：Safari → 添加到主屏幕；Android：Chrome → 安装应用。见 [deployment](docs/deployment.md#安装到手机桌面) |
| 题库怎么加题 | 见 [question-authoring](docs/question-authoring.md) |
| 部署后刷新 404 | 缺 rewrite 回退，见 [deployment](docs/deployment.md#先理解为什么需要-rewrite) |
| 提交被拒 `GH006` | `main` 有保护，必须走 PR，见 [conventions](docs/conventions.md#提交与-pr) |

---

## 许可

个人学习项目，题库内容仅用于面试复习。
