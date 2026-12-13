<script setup>
import { computed } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import StudyAnalysis from '@/components/StudyAnalysis.vue'
import StudyHeatmap from '@/components/StudyHeatmap.vue'
import { useStudyStore } from '@/stores/studyStore'
import { useBankStore } from '@/stores/bankStore'
import { formatPercent, formatPercentPrecise } from '@/utils/format'
import { APP_VERSION, REPO_LINKS } from '@/utils/version'

/**
 * 「我的」页：只做「看我自己的数据 + 快速进入错题/收藏」。
 *
 * 外观主题、默认练习方式、清空数据这些配置项都移到了 /settings，
 * 页头右上角一个齿轮按钮进入——避免主页面被设置项撑得太长。
 */

const study = useStudyStore()
const bank = useBankStore()

/**
 * 两个**覆盖率**指标（掌握率）用 `formatPercentPrecise`：
 * 简答掌握率的分母是全库 1096 道，掌握 3 道只有 0.3%，
 * 用整数格式化会显示成 0%（看着像一道都没掌握）。
 *
 * 选择正确率也走 precise：54/56 是 96%，但 1/56 只有 1.8%，
 * 整数化会把早期几道题的进步抹平成 0%。
 */
const masteryText = computed(() => formatPercentPrecise(study.masteryRate))
const choiceMasteryText = computed(() => formatPercentPrecise(study.choiceMasteryRate))
const choiceText = computed(() => formatPercentPrecise(study.choiceRate))

/** 选择题累计作答次数（正确率的分母），0 表示还没做过 */
const choiceAnsweredTotal = computed(() => study.choiceRightTotal + study.choiceWrongTotal)
const favCount = computed(() => study.favorites.length)
const wrongCount = computed(() => study.wrongList.length)
const percentText = computed(() => formatPercent(study.progressRate))

/**
 * 个人卡第二行：**一句话状态**，替代原来的「总进度 2% · 57 / 3692 题」。
 *
 * 原来那行三个数字全部与下面八格重复（57 = 累计练习、3692 = 题库总量、
 * 2% 是两者相除），读过一次八格就再没有信息增量。
 * 卡片这行是整页唯一能写字的地方，而八格只能放数字，
 * 所以这里回答「八格回答不了的问题」—— 当前处于什么阶段、下一步做什么。
 *
 * 优先级从「最该被提醒的」往下排，命中即止：
 * 1. 一条记录都没有 → 引导开始（此时任何指标都是 0，说「你练了 0%」毫无意义）
 * 2. 有弱项分类 → 直接点名最弱的一类（这正是用户来这页想知道的事）
 * 3. 全库刷完 → 恭喜 + 建议复习错题
 * 4. 其余 → 用进度百分数说清「走到哪了」
 */
const statusLine = computed(() => {
  if (study.reviewedCount === 0) return '还没开始，先刷 10 道找找感觉'

  const weakest = study.weakestCategory
  // 弱项门槛由 store 的 weakGate 控制：样本太少时 weakCategories 为空，
  // 此时不点名分类（「做了 1 题错了 1 题」不足以判定一个分类弱）
  if (weakest) {
    return `最弱是「${weakest.category}」，错误率 ${formatPercent(weakest.rate)}`
  }

  if (study.reviewedCount >= bank.total) {
    return study.wrongList.length ? `全库已刷完，还有 ${wrongCount.value} 道错题要回看` : '全库已刷完，保持复习节奏'
  }

  return `总进度 ${percentText.value}，继续往前走`
})

/*
 * 2026-12：个人卡上原有的「已刷 / 错题 / 收藏」三格已删除。
 *
 * 三个数字全部下沉到八宫格（错题、收藏、已刷各占一格）——
 * 同一个数字出现在深色卡和白卡两处，用户会怀疑哪边是对的；
 * 而且三格挤在卡里只有 10.5px 标签，不如卡片区看得清。
 * 「已刷」也不再单独留一份：卡上的「总进度 N / 3692 题」已经说明同一件事。
 */

/*
 * 2026-11：移除了两张按分类细分的图表。
 *
 * ① 按分类的选择正确率图表
 * ② 按分类的简答题掌握度图表
 *
 * 第二张是在本轮移除的：它被合并进了首页「分类熟练度」页 ——
 * 那边用「左边选择题、右边简答题」的双列对照展示，
 * 比这里的单列柱状图信息更全，也没必要在两个页面重复同一份数据。
 *
 * 全局的「简答掌握率」「选择正确率」指标（tile）仍然保留 ——
 * 那是用户最关心的一句话结论，不属于「按分类细分」。
 */
</script>

<template>
  <div class="page">
    <AppHeader title="我的" :back="false">
      <template #right>
        <router-link to="/settings" class="me__settings" aria-label="设置">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
            />
            <path
              d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linejoin="round"
            />
          </svg>
        </router-link>
      </template>
    </AppHeader>

    <!-- 个人卡：头像 + 总体进度 + 三格数字 -->
    <section class="profile">
      <div class="profile__top">
        <div class="profile__avatar" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26">
            <path
              d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-3.6 3.4-6 7.5-6s7.5 2.4 7.5 6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </div>
        <div class="profile__info">
          <p class="profile__name">运维刷题备考</p>
          <!--
            第二行原来是「总进度 2% · 57 / 3692 题」，与下面八格完全重复：
            `57` 就是「累计练习」、`3692` 就是「题库总量」、`2%` 是两者相除。
            同一个数字在深色卡和白卡各出现一次，用户会怀疑哪个准。

            改成**一句话状态**：卡片是这页唯一的「有空间写句子」的地方，
            而八格只能放数字。这里回答八格回答不了的问题 ——
            「我现在什么水平、下一步该干嘛」。
          -->
          <p class="profile__sub">{{ statusLine }}</p>
        </div>
      </div>

      <!--
        仓库地址：卡片底部一行。
        放这里而不是设置页「关于」里，是因为用户看到卡片会想「这是谁的、有没有源码」，
        就地给出来不用多跳一层；`target="_blank"` 跳外链，不会把 SPA 顶掉。

        显示 `fanggafa/OpsInterview-Bank-H5` 全名而不用「GitHub 开源地址」这种泛指 ——
        仓库名本身就是信息（谁的、叫啥），泛指文案等于什么都没说。
      -->
      <a class="profile__repo" :href="REPO_LINKS.home" target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <path
            fill="currentColor"
            d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
          />
        </svg>
        <span class="profile__repo-name">fanggafa/OpsInterview-Bank-H5</span>
      </a>
    </section>

    <!--
      数据概览：**一个 8 格网格，2 列 × 4 行**。

      2026-12 从「两种分组各 4 格、各带标题」合并成单个区块 ——
      拆两段时「题集」那个小标题占掉一行高度，却只统领 4 个数字，
      看着像两页内容各开了个头。合成 8 格后阅读顺序是
      「掌握率 → 今日 → 题集计数」，一路往下，不用中途重新找入口。

      每格都等高：三个带算式的格子若算式另起一行，会让整行被撑高、其余格留白。
      算式横向贴着数值（`.tile__row`）解决这个问题。
    -->
    <h2 class="section-title">掌握情况</h2>
    <div class="grid">
      <div class="tile card">
        <span class="tile__label">简答掌握率</span>
        <span class="tile__row">
          <span class="tile__calc">{{ study.shortKnownTotal }}/{{ study.shortTotal }}</span>
          <span class="tile__value">{{ masteryText }}</span>
        </span>
      </div>
      <div class="tile card">
        <span class="tile__label">选择掌握率</span>
        <span class="tile__row">
          <span class="tile__calc">{{ study.choiceKnowCount }}/{{ study.choiceTotal }}</span>
          <span class="tile__value">{{ choiceMasteryText }}</span>
        </span>
      </div>
      <div class="tile card">
        <span class="tile__label">选择正确率</span>
        <span class="tile__row">
          <span class="tile__calc">
            {{ choiceAnsweredTotal ? `${study.choiceRightTotal}/${choiceAnsweredTotal}` : '还没做过' }}
          </span>
          <span class="tile__value">{{ choiceText }}</span>
        </span>
      </div>
      <!--
        题库总量放在第一排末尾：它就是上面两个掌握率的**分母**（1096 + 2596），
        与「率」这一组挨着才讲得通；放到第二排会和错题/收藏混成一堆计数。
      -->
      <div class="tile card">
        <span class="tile__label">题库总量</span>
        <span class="tile__value">{{ bank.total }}<em>题</em></span>
      </div>

      <!--
        「今日练习」= `todayReviewedCount`：`lastReviewed` 落在今天的**去重题数**。

        与热力图今日格同口径（那边 `dailyStats` 也按题去重），
        但两者数据源不同：这个直接扫 `records`，热力图读日计数。
        日计数是「每次作答时」写的，若某天数据被回填或裁掉，
        两者会有轻微差异 —— 都以「题」为单位，量级不会骗人。

        **命名**：原来叫「今日已刷 / 已刷」，两格只差一个时间词，
        放一起根本分不清是「今天的」还是「一共的」。现在统一动词为「练习」，
        前缀 `今日 / 累计` 明确时间范围。

        **顺序**：这两格排在最前，因为它们是「今天做了多少 / 一共做了多少」，
        是打开页面最想知道的一句话；错题和收藏是**派生结果**，跟在后面。
      -->
      <div class="tile card">
        <span class="tile__label">今日练习</span>
        <span class="tile__value">{{ study.todayReviewedCount }}<em>题</em></span>
      </div>
      <div class="tile card">
        <span class="tile__label">累计练习</span>
        <span class="tile__value">{{ study.reviewedCount }}<em>题</em></span>
      </div>
      <div class="tile card">
        <span class="tile__label">错题</span>
        <span class="tile__value">{{ wrongCount }}<em>题</em></span>
      </div>
      <div class="tile card">
        <span class="tile__label">收藏</span>
        <span class="tile__value">{{ favCount }}<em>题</em></span>
      </div>
    </div>

    <!--
      学习热力图（仿 GitHub 贡献图）。

      紧跟四宫格：四宫格是「此刻的存量」（掌握率多少），
      热力图是「这一年的投入」（每天练没练）—— 存量看一次就够，
      投入看的是连续性，放在一起正好构成「现在怎样 / 一路怎么来的」。
    -->
    <div class="heatmap-card card">
      <StudyHeatmap :stats="study.dailyStats" />
    </div>

    <!--
      岗位方向专题入口（roadmap #11）。
      放在「掌握情况」之后、「学习分析」之前 ——
      四宫格是「我练了多少」，学习分析是「我哪块弱」（诊断），
      岗位方向是「针对某个岗位我该补哪块」（带目标的诊断），
      正好是「从现状 → 结论 → 目标」的递进。
    -->
    <router-link to="/career" class="career-entry">
      <div class="career-entry__text">
        <span class="career-entry__title">岗位方向专题</span>
        <span class="career-entry__desc">按 5 个目标岗位看该练哪些分类、还差多少</span>
      </div>
      <svg class="career-entry__arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d="M9 6l6 6-6 6"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </router-link>

    <!--
      学习分析：分类覆盖率 + 薄弱排行。
      紧跟在「掌握情况」四宫格之后 —— 四宫格是全局结论，这里是它的细分。
    -->
    <StudyAnalysis />

    <!--
      版本标识：用户反馈「手机上的题库停在 2892 题，不知道自己是哪个版本」。
      放在「我的」页最底部，一眼能看到当前版本，点进去是设置页（有检查更新与构建时间）。

      **只显示 `v1.42.0`，不带 sha、不带构建日期**：
      早先是 `v1.0.0 · ae245d1 · 2026-11-27 14:22`，
      日期容易被误读成「当前时间」（它长得就像右上角的时钟）；
      而 sha 在每次发版后都会变，对用户毫无意义，属于**噪声**。
      要精确信息时进设置页 —— 那里点版本行可一键复制「版本 + sha + 构建时间」。
    -->
    <router-link to="/settings" class="version">
      <span class="version__label">v{{ APP_VERSION }}</span>
    </router-link>

  </div>
</template>

<style scoped>
/* ---------- 个人卡 ---------- */
.profile {
  margin-top: 10px;
  padding: 16px;
  border-radius: var(--radius);
  background: var(--grad-hero);
  box-shadow: var(--shadow-lift);
  color: #fff;
}
.profile__top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.profile__avatar {
  flex-shrink: 0;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.32);
}
.profile__info {
  min-width: 0;
}
.profile__name {
  margin: 0 0 3px;
  font-size: 15.5px;
  font-weight: 700;
}
.profile__sub {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}
/*
 * 仓库链接：卡片底部一条，与上方信息用一条淡分隔线断开。
 *
 * 白字 0.72 透明度：卡片是深蓝渐变，纯白会抢主体（名字 + 状态），
 * 太淡又对不起它是个可点的链接 —— 0.72 是「看得见但不喧宾」的位置。
 *
 * 字号 13px 与 `.profile__sub` 齐平：11.5px 在手机上（390px 宽、DPR 3）
 * 实际只有 ~34 个物理像素高，斜杠和小写字母会糊在一起看不清；
 * 再大就会压过 15.5px 的名称，卡片变成「链接比名字显眼」。
 *
 * `width: 100%` 让分隔线横贯整张卡片，而图标 + 文字仍靠 `align-items` 居中；
 * 图标与文字用 `gap: 6px` 固定距离，不随字号变化。
 */
.profile__repo {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.18);
  width: 100%;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.72);
  text-decoration: none;
  transition: color 0.15s;
}
.profile__repo:active {
  color: #fff;
}
.profile__repo-name {
  /* 仓库全名在 320px 下也不能折行断成两截 */
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 版本条 ---------- */
/*
 * 底部版本标识：刻意做得不显眼（小字、淡色、无背景），
 * 它的作用是「需要时可查」，不该抢视觉焦点。
 * 但仍然做成可点击（进设置页），因为用户往往是从这里去找「检查更新」。
 */
.version {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin: 18px 0 4px;
  padding: 6px;
  font-size: 11px;
  color: var(--c-text-3);
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}
.version:active {
  opacity: 0.65;
}
.version__label {
  font-weight: 600;
}
/* ---------- 八宫格 ---------- */
/*
 * **2 行 × 4 列**（2026-12）。
 *
 * 从 2×4（2 列 4 行）改过来：八格里六格是「一个数字 + 单位」，
 * 竖着排要多滚两屏才看完，横着四列能一屏收进 —— 这些数字都很短，
 * 不需要 179px 的宽度。
 *
 * 4 列下每格约 84px（390px 屏减掉页边距和 gap）：
 * 标签 11.5px、数值 17px 刚好放得下；算式挪到数值下方单独一行，
 * 因为 `16/2596` 在 84px 里和 `0.62%` 挤同一行会互相压。
 */
.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  /*
   * 两行等高。
   *
   * 第一行三格带算式（标签 + 算式 + 数值 = 三行），第二行只有两行，
   * 默认 `auto` 时实测 78px vs 72px —— 上下两排卡片高矮不一，
   * 一眼能看出来。`1fr` 让两行都取较高的那个高度。
   */
  grid-auto-rows: 1fr;
  gap: 6px;
}
.tile {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 3px;
  /* 八格必须等高：带算式的格多一行，不锁高度会参差不齐 */
  min-height: 72px;
  /* 4 列下每格只有 87px，左右各 10px 内边距吃掉 20px，
     压到 7px 才够放大字号（实测文字墨迹只需 52px，问题一直在内边距）
     minmax(0,1fr) 保证不撑破网格 */
  padding: 9px 7px;
  color: var(--c-text);
}

/* 图表卡（分类掌握度） */
.chart-card {
  padding: 14px 14px 8px;
}

/* 热力图卡：与其他卡保持同一间距节奏 */
.heatmap-card {
  margin-top: 8px;
  padding: 0;
}

/* 页头右上角的设置入口 */
.me__settings {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-2);
  border-radius: 50%;
}
.me__settings:active {
  background: var(--c-primary-weak);
}

/**
 * 设置入口行（单独一张卡）。
 *
 * 注意：`.row` 的左右 padding 是 0——它原本设计为放在 `.group` 里，
 * 由 `.group` 提供 14px 内边距。这里的行是「独立一张卡」，没有 group 包着，
 * 所以必须自己补上左右 14px，否则图标会贴着卡片左边缘（截图里就是这样）。
 */
/* 设置入口现在用 .group 包裹（与「我的题目」同一容器），
   不需要单独的 .row--entry —— 曾用「独立 card + 自己加 padding」的方式，
   结果卡片比上面那张宽出 28px（2×14px），与截图里对不齐的现象一致。 */
/*
 * 字号受**最长标签**约束，不是受数值约束。
 *
 * 实测（390px 屏、4 列）：格内可用 67px，而「简答掌握率」5 个字
 * 在 10.5px 时墨迹只有 52px —— 右边一直空着 15px，说明还能再大。
 * 12px 时该标签约 59px，仍在 73px 可用宽度内（内边距收到 7px）。
 */
.tile__label {
  font-size: 13px;
  color: var(--c-text-3);
  white-space: nowrap;
}
.tile__value {
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  white-space: nowrap;
}
.tile__value em {
  /*
   * 与数字之间留 3px。
   *
   * 原来 1px，实测「57题」的数字与「题」几乎黏在一起 ——
   * 20px 粗体数字旁边紧跟 12px 细体单位，1px 的间隙视觉上等于没有。
   */
  margin-left: 3px;
  font-size: 12px;
  font-style: normal;
  font-weight: 400;
  color: var(--c-text-3);
}
/*
 * 小屏降级（≤360px）：4 列在 320px 下每格只有 56px 可用，
 * 13px 的「简答掌握率」需要 65px，会顶出格子。
 * 这里只降标签与数值，不动列数 —— 分栏一旦变化，
 * 八格的阅读顺序就乱了。
 */
@media (max-width: 360px) {
  .tile__label {
    font-size: 11px;
  }
  .tile__value {
    font-size: 17px;
  }
  .tile__value em {
    font-size: 10px;
  }
  .tile__calc {
    font-size: 10px;
  }
}
/**
 * 数值 + 算式：4 列下**竖排，且算式在上、数值在下**。
 *
 * 2 列时两者能同排（`1.1%  12/1096`），横向省下一行；
 * 但 4 列每格只有约 84px，`0.62%` 加 `16/2596` 挤在一行必然互相压。
 *
 * 算式放上方还有个对齐全的好处：八格里只有三格带算式，
 * 剩下的（今日已刷 / 错题 / 收藏 / 已刷 / 题库总量）没有这一行。
 * 数值在下时靠 `justify-content: space-between` 压到底部，
 * 于是**八个大数字落在同一条基线上**；反过来的话，
 * 带算式的三格数值会往上顶，与另五格错开一行。
 */
.tile__row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}
.tile__calc {
  font-size: 11px;
  line-height: 1.25;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ---------- 岗位方向入口 ---------- */
/*
 * 用 `.card` 同一套**液态玻璃材质**，而不是自己写实色底 + 实色边。
 *
 * 最初写成 `background: var(--c-card); border: 1px solid var(--c-border)`，
 * 结果这张卡在深色主题下是一块**死板的深灰砖**，和上下那些半透明、
 * 带高光的卡片完全不是一种东西 —— 截图里一眼就能看出它「不是这套 UI 的」。
 * 材质在 `styles.css` 里只维护一份（`.card` / `.glass`），这里必须复用。
 *
 * 另外当时用了 `--r-lg` / `--r-md` / `--c-card-hover` 三个**根本不存在**的变量
 * （本项目的圆角只有 `--radius` 和 `--radius-sm`），
 * 导致圆角退化成 0、按下态完全没有反馈。
 */
.career-entry {
  display: flex;
  align-items: center;
  gap: 12px;
  /* 与上方四宫格、下方「学习分析」拉开距离 —— 原先没有 margin，
     卡片直接贴在上面的格子底下，看起来像第四格的附属物 */
  margin: 12px 0 4px;
  padding: 14px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  text-decoration: none;
}
.career-entry:active {
  opacity: 0.75;
}
.career-entry__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.career-entry__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
}
.career-entry__desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--c-text-2);
}
.career-entry__arrow {
  flex: none;
  margin-left: auto;
  color: var(--c-text-3);
}

/* ---------- 分组列表 ---------- */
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
  background: var(--c-bg);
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
.row__icon--teal {
  color: var(--c-tag-teal, #0d9488);
  background: rgba(13, 148, 136, 0.12);
}
.row__icon--indigo {
  color: var(--c-primary);
  background: var(--c-primary-weak);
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
.row__chev {
  flex-shrink: 0;
  font-size: 16px;
  color: var(--c-text-3);
  line-height: 1;
}

/* ---------- 分段选择 ---------- */

/* ---------- 页内确认条 ---------- */

/* ---------- 页脚 ---------- */

/* ---------- 轻提示 ---------- */
</style>

