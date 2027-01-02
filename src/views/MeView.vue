<script setup>
import { computed } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import NavChevron from '@/components/NavChevron.vue'
import StudyAnalysis from '@/components/StudyAnalysis.vue'
import StudyHeatmap from '@/components/StudyHeatmap.vue'
import { useStudyStore } from '@/stores/studyStore'
import { useBankStore } from '@/stores/bankStore'
import { useProfileStore } from '@/stores/profileStore'
import { formatPercent, formatPercentPrecise } from '@/utils/format'

/**
 * 「我的」页：只做「看我自己的数据 + 快速进入错题/收藏」。
 *
 * 外观主题、默认练习方式、清空数据这些配置项都移到了 /settings，
 * 页头右上角一个齿轮按钮进入——避免主页面被设置项撑得太长。
 *
 * 卡片上的名称 / 格言 / 微信 / QQ / 邮箱 / 仓库来自 `profileStore`，
 * 在 /profile 页可编辑 —— 这些都算「个人资料」，属于「我是谁」，不属于「应用怎么工作」。
 * 其中微信 / QQ / 邮箱默认留空，那三行只在用户自己填了之后才渲染。
 */

const study = useStudyStore()
const bank = useBankStore()
const profile = useProfileStore()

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
    <AppHeader title="我的" :back="false" />

    <!-- 个人卡：头像 + 状态行 + 仓库链接，右上角齿轮进设置 -->
    <section class="profile">
      <!--
        右上角两个按钮：个人资料 + 设置（2026-12 新增前者）。
        设置齿轮原来独占这个角，个人资料加进来后并排成一小簇，
        间距 8px 让它们是「同一类入口」；都绝对定位，不参与文字排版。

        顺序是「资料 → 设置」：从左到右由轻到重，
        最右边那颗永远是最后才想点的那一个。
      -->
      <div class="profile__actions">
        <router-link to="/profile" class="profile__action" aria-label="个人资料">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path
              d="M12 12.2a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
            <path
              d="M5 20c0-3.4 3.1-5.6 7-5.6s7 2.2 7 5.6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
        </router-link>
        <router-link to="/settings" class="profile__action" aria-label="设置">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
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
      </div>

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
        <p class="profile__name">{{ profile.name }}</p>
      </div>

      <!--
        状态行：紧跟头像下方，**带图标**，与下面信息区三行同一左基准线。

        早先这行没图标、靠 `padding-left: 21px` 假装对齐，
        结果上面一行文字、下面一行图标 + 文字，左边缘看着齐、其实不是一回事。
        给它配一个同尺寸（15px）图标后，四行都是「图标 + 文字」，对齐是结构给的。

        状态是算出来的，不是资料：按原优先级
        （未开始 / 最弱分类 / 全库刷完 / 进度百分数）随机应变。
      -->
      <p class="profile__sub">
        <!--
          状态图标：实心圆点 + 两道向外的短线（「正在发生」的信号）。
          早先画的是折线脉冲，15px 下那根 8 字形的线细得几乎看不见，
          而且和格言的引号块一样是「一堆小笔画」，四行图标反而显得杂乱。
          这里改用「一个大色块 + 两道短线」，缩到 15px 仍有明确形状。
        -->
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <!--
            状态图标：实心圆点 + 四道向外的短线（「正在发生」的信号）。
            早先画的是折线脉冲，15px 下那根 8 字形的线细得几乎看不见。

            用 <g transform> 把图形摆进 16x16 画布，而不是靠外层 viewBox 裁切 ——
            六枚图标共用同一块画布，图形在画布内的大小就由各自的 transform 决定，
            CSS 只需要一条尺寸规则。
          -->
          <g transform="translate(0.5 0.5) scale(0.9375)">
            <circle cx="8" cy="8" r="2.9" fill="currentColor" />
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              d="M8 1.6v1.9M8 12.5v1.9M1.6 8h1.9M12.5 8h1.9"
            />
          </g>
        </svg>
        <span>{{ statusLine }}</span>
      </p>

      <!--
        信息区：**格言 → 邮箱 → 仓库**，三行同构（15px 图标 + 文字）。

        顺序是「我是谁 → 怎么找我 → 看代码」，从最像人的那条排到最像
        资料的那条。格言压在最前，因为它最能代表本人；仓库地址落到最后，
        点它的人最少、又最长，不该挡在前面。

        格言早先紧贴状态行、且字号相同，于是两行看着像同一段话的上下句 ——
        可一个是算出来的结果、一个是用户写的签名。挪进信息区后，
        上面是状态，下面是「我是谁 + 怎么找我」，分组由位置说清。

        引号图标用「两道短杠 + 底横线」的实心块：
        原来那个实心双引号在 15px 下糊成一坨黑，认不出是引号；
        描边款又会糊成「66」。实心大色块在 15px 下形状最稳。

        三行套在一个 .profile__info 里：分隔线只画一条，画在容器上。
        之前挂在仓库行自身，一旦仓库留空、邮箱顶上第一行，线就跟着消失 ——
        一条按「填没填」时有时无的分隔线比没有更让人困惑。
        容器持线：无论隐藏哪几行，线都在；三行全空时整个容器不渲染。
      -->
      <div
        v-if="
          profile.showMotto ||
          profile.showWechat ||
          profile.showQq ||
          profile.showEmail ||
          profile.showRepo
        "
        class="profile__info"
      >
        <p v-if="profile.showMotto" class="profile__motto">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <!--
              15px 下必须用**实心大色块**才认得出。
              试过描边的引号轮廓（弧线 + 圆点），在 15px 里第二笔和横线糊成
              「66」，越看越像两个数字；试过签名横线，又和下面链接图标撞脸。
              最终取「两道粗竖排短杠 + 底横线」：三个实心块，缩到 15px
              仍然是「引号」而不是字符。
            -->
            <g transform="translate(-0.296 0.067) scale(1.03704)">
              <path
                fill="currentColor"
                d="M3.1 3.2h2.6v4.6H3.1zM7.9 3.2h2.6v4.6H7.9zM2.6 10.6h10.8v1.5H2.6z"
              />
            </g>
          </svg>
          <span class="profile__text">{{ profile.motto }}</span>
        </p>

        <!--
          微信：纯文本，不做成链接 —— 微信号不是 URL，`weixin://` 在浏览器里
          跳不动，做成可点的反而点了没反应。用户在微信里搜这一串就够了。
          图标用两个对话气泡：微信的语义是「聊」，也比绿底白勾更中性。
        -->
        <p v-if="profile.showWechat" class="profile__plain profile__wechat">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
            <!-- 官方 WeChat 图形（Simple Icons，CC0），摆进 16x16 画布 -->
            <g transform="translate(1.700 1.700) scale(0.525)">
              <path
                fill="currentColor"
                d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z"
              />
            </g>
          </svg>
          <span class="profile__text">{{ profile.wechat }}</span>
        </p>

        <!--
          QQ：同样纯文本。数字账号做成 `tencent://` 各浏览器支持不一，
          不如让用户直接搜这串号。

          图标用 Simple Icons 的 Tencent QQ 官方路径（CC0，24×24）——
          之前是照着「圆头 + 两只眼睛」手画的近似形，一眼不像。
          品牌图标就得用本体，自己描只会描出个四不像。
          缩到 15px 后眼睛会糊成实心，所以 `fill-rule="evenodd"` 把它们挖空。
        -->
        <p v-if="profile.showQq" class="profile__plain profile__qq">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
            <g transform="translate(1.8 1.8) scale(0.51667)">
              <path
                fill="currentColor"
                fill-rule="evenodd"
                d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673"
              />
            </g>
          </svg>
          <span class="profile__text">{{ profile.qq }}</span>
        </p>

        <!--
          邮箱：与格言 / 仓库同一列，图标同样 15px，`mailto:` 直接唤起邮件客户端。
          格式不成立（没 @ 没点）也不出这一行 —— 点了打不开的链接比不显示更糟。
        -->
        <a
          v-if="profile.showEmail"
          class="profile__repo profile__mail"
          :href="`mailto:${profile.email}`"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <g transform="translate(0 0) scale(1)">
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="1.3"
                d="M1.6 3.4h12.8v9.2H1.6zM1.6 4.2 8 8.8l6.4-4.6"
              />
            </g>
          </svg>
          <span class="profile__text">{{ profile.email }}</span>
        </a>

        <!--
          仓库地址：信息区最后一行。`target="_blank"` 跳外链，不会把 SPA 顶掉。
          空着就不渲染这一行（资料页把链接删掉 = 卡片上不出现）。

          显示 `fanggafa/OpsInterview-Bank-H5` 全名而不用「GitHub 开源地址」这种泛指 ——
          仓库名本身就是信息（谁的、叫啥），泛指文案等于什么都没说。
        -->
        <a
          v-if="profile.showRepo"
          class="profile__repo"
          :href="profile.repo"
          target="_blank"
          rel="noopener noreferrer"
        >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
            <g transform="translate(2 2.146) scale(0.75)">
              <path
                fill="currentColor"
                fill-rule="evenodd"
                d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
              />
            </g>
          </svg>
          <span class="profile__text profile__text--nowrap">{{ profile.repoLabel }}</span>
        </a>
      </div>

      <!--
        资料区全空时的兜底：给一行「去填个人资料」，而不是让卡片默默空着。
        用户删光资料后回到这里只看到头像和状态，会以为页面坏了 ——
        一条可点的入口比空白有用。

        文案**统称为「个人资料」**，不再一一列举「格言、链接和邮箱」：
        可填的有名称 / 格言 / 微信 / QQ / 邮箱 / 仓库六项，
        列三项必然漏三项，而且每加一个字段就得回来改这句话。
      -->
      <router-link v-if="profile.isEmpty" class="profile__empty" to="/profile">
        点这里填个人资料
      </router-link>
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
    <!--
      标题从「掌握情况」改成「练习概览」（2026-12）。
      「掌握情况」名不副实：八格里只有两格是掌握率，
      其余六格是题库总量、今日/累计练习、错题、收藏 —— 全是**计数**。
      叫「掌握情况」会让人以为能从这里看出「哪些题我掌握了」。
      「练习概览」如实覆盖「练了多少 + 掌握到什么程度」。
    -->
    <h2 class="section-title">练习概览</h2>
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
      放在「练习概览」之后、「学习分析」之前 ——
      四宫格是「我练了多少」，学习分析是「我哪块弱」（诊断），
      岗位方向是「针对某个岗位我该补哪块」（带目标的诊断），
      正好是「从现状 → 结论 → 目标」的递进。

      2026-12 用户指出：原来的卡片自带一个大号标题「岗位方向专题」，
      而下面「学习分析」用的是 `.section-title` **区块标题**——
      两种「标题」长得不一样，页面层级看起来是乱的。
      改成区块标题（`.section-title`）+ 卡片只留说明，
      与本页其它区块一致：标题在外、内容在卡里。
    -->
    <h2 class="section-title">岗位方向</h2>
    <router-link to="/career" class="career-entry">
      <div class="career-entry__text">
        <span class="career-entry__desc">按 6 个目标岗位看该练哪些分类、还差多少</span>
      </div>
      <!-- 箭头：项目内唯一写法，见 `components/NavChevron.vue` -->
      <NavChevron class="career-entry__arrow" />
    </router-link>

    <!--
      学习分析：分类覆盖率 + 薄弱排行。
      紧跟在「练习概览」八宫格之后 —— 八宫格是全局结论，这里是它的细分。
    -->
    <StudyAnalysis />

    <!--
      版本标识 2026-12 已从本页移除。
      它原本挂在页面最底部，作用是回答「我手机上这份是不是旧版」——
      但真正需要这个答案的时刻，是「我看到界面不对、想确认版本」，
      而那种时刻用户翻不到页面最底部（热力图 + 学习分析已经好几屏）。
      版本行仍然在设置页「关于」里，且可一键复制「版本 + sha + 构建时间」，
      那才是查版本时该去的地方。首页标题的版本徽标也一直在。
    -->

  </div>
</template>

<style scoped>
/* ---------- 个人卡右上角的入口按钮（资料 / 设置） ---------- */
/*
 * 绝对定位压在卡片右上角，不参与头像 + 文字那行的排版 ——
 * 若放进 `flex` 流里，按钮会把名称和下面两行文字挤窄，
 * 而这三行的长度是变长的（格言可编辑、状态行会带分类名和百分比）。
 *
 * `.profile__actions` 是个 flex 小簇，只管摆两颗按钮的位置；
 * 按钮本身的 34px 触摸区各自独立，挤在一起也不会互相吃掉点击。
 * 间距 8px：够分开、又不至于读成两组不同的东西。
 */
.profile__actions {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}
/*
 * 19px 图标放进 34px 触摸区：视觉上比页头那颗 20px 略小一点，
 * 因为它现在贴在深蓝渐变上、离视线更近；触摸区仍留够 34px，
 * 卡片有 16px 内边距，按钮的实际可点面积约 34×34。
 */
.profile__action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) * 0.25)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(calc(var(--glass-blur) * 0.25)) saturate(var(--glass-bar-saturate));
  color: rgba(255, 255, 255, 0.82);
  transition: background 0.15s, color 0.15s;
}
.profile__action:active {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}

/* ---------- 个人卡 ---------- */
.profile {
  /* 右上角按钮绝对定位的参照物（`.profile__actions` 的 top/right） */
  position: relative;
  margin-top: 10px;
  padding: 16px;
  border-radius: var(--radius);
  background: var(--grad-hero);
  /* 渐变个人卡叠一圈随档位变化的玻璃边缘与上沿高光（inset 不占尺寸） */
  box-shadow: var(--shadow-lift), inset 0 0 0 1px var(--glass-border),
    inset 0 1px 0 var(--glass-highlight);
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
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) * 0.2)) saturate(var(--glass-bar-saturate));
  backdrop-filter: blur(calc(var(--glass-blur) * 0.2)) saturate(var(--glass-bar-saturate));
}
.profile__name {
  margin: 0;
  /*
   * 17.5px：46px 头像旁边的名字原来只有 15.5px，字高不到头像的 1/3，
   * 看着像「头像 + 一行说明」而不是「头像 + 人名」。
   * 名字是人物的主标识，字号应当接近头像的视觉重量。
   * 再大会压过下面的状态行与卡片标题，17.5px 是这两者之间的位置。
   */
  font-size: 17.5px;
  font-weight: 700;
  line-height: 1.25;
}
/*
 * 名称以下五行（格言 / 微信 / QQ / 状态 / 仓库 / 邮箱）共用同一字号与颜色。
 *
 * ## 为什么放在一条规则里
 *
 * 这四行本来各自写了 `font-size: 13px` 和白色的不同透明度
 * （格言状态 0.8、两个链接 0.72）。改一处就得记着改另外三处，
 * 而这种「四个地方存同一个值」的重复，本仓库已经栽过好几次。
 * 现在只在这里写一次，四行永远同步。
 *
 * ## 0.8 是怎么定的
 *
 * 格言一度被单独调淡到 0.62 想弱化层级，结果看起来像禁用态/加载中 ——
 * 同一块里两种白，反而让人以为那行有问题。链接原来 0.72，
 * 与相邻的状态行差 0.08，凑近了看是「脏」而不是「主次」。
 * 层级交给字号（名称 15.5px 加粗 vs 这里 13px 常规）就够了。
 *
 * ## 13px 的下限
 *
 * 手机 390px 宽、DPR 3 时 11.5px 实际只有约 34 个物理像素高，
 * 斜杠和小写字母会糊在一起；再大就会压过名称，卡片变成「链接比名字显眼」。
 */
.profile__motto,
.profile__plain,
.profile__sub,
.profile__repo {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}
/*
 * 卡片下半四行：状态 +（格言 / 邮箱 / 仓库），**全部是「15px 图标 + 文字」**。
 *
 * 对齐靠结构而不是魔法数字：四行都是 flex、图标都 15px、gap 都 6px，
 * 于是图标落一列、文字落另一列。早先状态行没有图标，
 * 只能靠 `padding-left: 21px`（15 + 6）把文字硬推到文字列 ——
 * 左边缘看着齐，但那不是对齐，是凑数：改图标尺寸就全乱。
 *
 * 上下间距是这么分的：
 * - 状态行紧接头像区（12px），它是「算出来的结果」，单独一句
 * - 信息区容器带分隔线（`border-top`），把状态与「怎么找我 + 我是谁」分开
 * - 格言 / 邮箱 / 仓库三行之间只留 3px：它们是同一组，不该读成三个区块
 * - 格言排最前（最能代表本人），仓库排最后（点的人最少、又最长）
 */
/*
 * 六行统一用 grid：第一列固定 15px 放图标，第二列放文字。
 *
 * 早先是 flex + gap，于是「文字起点 = 图标宽 + gap」——
 * 图标宽随图形比例变化，起点就跟着变，每加一枚图标都要重新对齐。
 * grid 把列宽写死，图标在列内居中、想多宽就多宽，文字起点恒为 21px。
 */
.profile__sub,
.profile__motto,
.profile__plain,
.profile__repo {
  display: grid;
  grid-template-columns: 15px 1fr;
  align-items: center;
  column-gap: 6px;
}
.profile__sub {
  margin: 12px 0 2px;
}
.profile__motto {
  margin: 3px 0 0;
}
/*
 * 纯文本行（微信 / QQ）：不可点，所以不该有链接的交互感 ——
 * 去掉 `.profile__repo` 那点 hover/active 变化就够了，排版沿用同一套
 * flex + 15px 图标 + 6px 间距，四行仍然对齐到同一条基准线。
 * 文字用 `--nowrap` 之外的默认行为：微信号可能很长，允许省略号。
 */
/*
 * 纯文本行（微信 / QQ）：不可点，所以自带一套 flex 排版，
 * 不再借用 .profile__motto 这个类 —— 借用会让「格言那行是否渲染」
 * 的测试同时命中微信 / QQ，断言就不再指向它以为的那个元素。
 * 布局值与 .profile__motto 一致：15px 图标 + 6px 间距 + 3px 上边距，
 * 五行仍然对齐到同一条基准线。
 */
.profile__plain {
  margin: 3px 0 0;
  cursor: default;
}
/*
 * 图标：**只按高度定尺**（11px），宽度 auto 随图形比例。
 *
 * viewBox 现在紧贴各自墨迹（见模板注释），所以「盒子高 = 墨迹高」，
 * 六枚墨迹高度都是 11px，视觉重量才一致 —— 之前每枚图形在盒内占比不同，
 * 状态占 80%、格言才 56%，同列里看着一大一小。
 *
 * overflow: visible 是必须的：getBBox 量的是几何路径、不含描边，
 * 状态那枚圆点带 1.5 描边、短线带圆头，紧贴 bbox 会被削掉。
 */
/*
 * 六枚图标共用同一块 16x16 画布，所以这里只需要一条尺寸规则。
 *
 * 走过的弯路（记下来免得再犯）：
 *   1. 盒子都写 15px，但每枚图形在盒内占比 0.48 ~ 0.80，同列看着一大一小
 *   2. 逐个内缩 viewBox 去补 —— 越补越歪，因为每枚空白量都不同
 *   3. viewBox 全裁到紧贴墨迹 + CSS 按高度缩放 ——
 *      「等高」不等于「等大」：信封扁、企鹅竖，等高时宽度差一倍
 *   4. 改按墨迹像素面积配平 —— 实测状态图标只有 41.9、企鹅 250.4，
 *      相差 6 倍，照此配平会把状态撑到 31px，明显过头
 *
 * 教训：视觉重量不是单一度量能算出来的。状态那枚「点 + 四道短线」
 * 墨迹像素虽少，形状却很明确，等高看着就正常；信封同理。
 * 所以正确做法是**统一画布**：六枚都是 viewBox="0 0 16 16"，
 * 图形各自用 <g transform> 摆进画布，视觉配平收在几何里，
 * CSS 只留这一条尺寸 —— 不再为任何一枚单独写数值。
 */
.profile__sub svg,
.profile__motto svg,
.profile__plain svg,
.profile__repo svg {
  justify-self: center;
  width: 15px;
  height: 15px;
  overflow: visible;
}
/*
 * 文字单元格：允许收缩（长邮箱在 320px 下要能省略号），但不许把图标挤扁。
 */
.profile__text {
  min-width: 0;
}
/*
 * 仓库 / 邮箱链接：与上方两行同一左基准线。
 *
 * 分隔线要横贯整张卡片，所以缩进若要用，就必须是 `padding-left` 而不是 `margin-left`：
 * border-box 下 `padding-left` 只把内容往里推，`border-top` 仍从元素左边缘起算，
 * 整条线照样横贯；换成 margin 则线也跟着缩进，断在头像右边很难看。
 *
 * 字号与颜色由上面那条共享规则给出（13px / 0.8），这里只管排版。
 */
/*
 * 信息区容器：分隔线画在这里，而不是某一行的身上。
 *
 * 早先 border-top 挂在仓库行上，于是「仓库留空、邮箱顶上第一行」时
 * 那条线就跟着仓库一起消失了 —— 一条按内容是否填写而时有时无的分隔线，
 * 比没有分隔线更让人困惑。容器持有边框，无论隐藏哪几行，线都还在；
 * 三行全空时整个容器连同线一起不渲染。
 */
.profile__info {
  display: flex;
  flex-direction: column;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.18);
}
.profile__repo {
  /*
   * 只补链接本身的观感（下划线、hover、可点区域），
   * **排版交给上面那条 grid 共享规则** —— 这里再写 display/gap 会把它覆盖掉，
   * 邮箱与仓库两行的图标就退回 flex 左对齐，比其余四行偏左 4px。
   */
  width: 100%;
  text-decoration: none;
  transition: color 0.15s;
}
/*
 * 邮箱行：紧跟在仓库链接下面，不重复那条分隔线。
 * 上边距压到 2px —— 两行是并列的联系方式，不该读成两个区块。
 */
.profile__mail {
  margin-top: 3px;
}
.profile__repo:active {
  color: #fff;
}
/*
 * 「资料全空」时的入口：虚线框、与上面几行同字号，
 * 看着像「这里本该有内容」而不是又一个链接。
 */
.profile__empty {
  display: block;
  margin-top: 12px;
  padding: 9px 11px;
  border: 1px dashed rgba(255, 255, 255, 0.38);
  border-radius: 9px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.78);
  text-align: center;
  text-decoration: none;
}
.profile__empty:active {
  background: rgba(255, 255, 255, 0.1);
}
.profile__text--nowrap {
  /* 仓库全名在 320px 下也不能折行断成两截 */
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
 * 标题用**最深那档** `--c-text`，不再靠颜色分层级。
 *
 * 字号受**最长标签**约束，不是受数值约束：实测 390px 屏 4 列时格内可用 73px，
 * 「简答掌握率」在 13px 时墨迹约 65px，到底了；再大就会顶出格子，
 * 所以 ≤360px 另行降级到 11px（见下方媒体查询）。
 *
 * 两轮反馈的教训：
 * ① 最初 `--c-text-3`（浅色 #97a0b0 落在白卡上约 2.6:1）——
 *    看着像灰掉的占位符，完全读不出来。
 * ② 提到 `--c-text-2`（约 6:1）仍被反馈「还是很浅、看不清」。
 *
 * 问题不在对比度数值，在**这类标签的定位判断错了**：
 * 它不是我原先以为的「次要说明文字」，而是每个格子的**标题** ——
 * 用户是靠它判断「这一格里 3692 这个数是题库总量还是别的」。
 * 读不出来的标题，比没有标题更糟。所以直接给到与正文同档的 `--c-text`。
 *
 * 层级没有因此塌掉：标题 13px / 500 用正文色，数值 20px / 700 用主色 ——
 * **靠字号、字重、色相三重区分**，不再靠四档灰度硬撑
 * （灰度差在深色屏上尤其弱，这也正是前两次调灰度都失败的根因）。
 */
.tile__label {
  font-size: 13px;
  font-weight: 500;
  color: var(--c-text);
  white-space: nowrap;
}
/*
 * 数值用**主色**，与标题的正文色分开。
 *
 * 标题提到 `--c-text` 之后两者同色，扫一眼只剩「一片白字 + 一堆数字」，
 * 格子的结构靠字号差硬撑。而这张卡的回答本来是「我练了多少」——
 * 数值才是主体，标题只是它的标签。用主色把主体点亮，
 * 标题退成白／黑的正文色，层级反而比降灰度更清楚。
 *
 * 但不能直接用满饱和的 `--c-primary`：`#0a84ff` 在 20px 粗体下
 * 饱和得发刺，八格数字并排像八道描边，比正文还费眼。
 * 用 `color-mix` 掺一档正文灰 —— 色相还是那个蓝，
 * 但饱和度降下来，读起来是「蓝字」而不是「亮蓝块」。
 * 不掺白：白会把它推淡成灰蓝，反而丢了「这是重点」的意思。
 */
.tile__value {
  font-size: 20px;
  font-weight: 700;
  /* 兜底：不支持 color-mix 时退回纯主色，绝不会变色块 */
  color: var(--c-primary);
  color: color-mix(in srgb, var(--c-primary) 80%, var(--c-text-2));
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
   *
   * 颜色跟随数值的主色（用 `currentColor` 的淡化表达）：
   * 「3692」是蓝的、「题」却是灰的，读起来像两段不相干的字。
   * 这里不透明主色 + 0.72 的透明度，既同属一个蓝，
   * 又明显轻于数字，不会把量词抬成第二个主体。
   */
  margin-left: 3px;
  font-size: 12px;
  font-style: normal;
  font-weight: 400;
  color: inherit;
  opacity: 0.72;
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
/*
 * 算式（「0/1096」这种）：比标题浅一档，但不回到最淡那档。
 *
 * 11px 加 `--c-text-3` 是这页最难读的一处 —— 它恰恰是掌握率的分子分母，
 * 用户要判断「16/2596 到底刷了多少」全靠它。
 * 提到 `--c-text-2` 后既读得清，又仍明显轻于下方的百分数。
 */
.tile__calc {
  font-size: 11px;
  line-height: 1.25;
  color: var(--c-text-2);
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
  /*
   * 顶部 margin 已交给上面的 `.section-title`（它有 `margin: 16px 0 8px`），
   * 这里只留底部一点空隙与「学习分析」分隔。
   * 原先 `margin: 12px 0 4px` 是给「卡片自带标题」那个版本配的 ——
   * 现在标题在外面，再留 12px 顶部会变成一条突兀的空白。
   */
  margin: 0 0 4px;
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
/*
 * `.career-entry__title` 2026-12 删除：卡片内的大号标题已移到卡片外的
 * `.section-title`，这个类不再有元素使用。留着是死代码 ——
 * 下次有人改这个卡片的字号时，会以为改了「标题」其实什么也没改。
 */
.career-entry__desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--c-text-2);
}
/*
 * 箭头视觉由 `components/NavChevron.vue` 提供（24px 淡色圆底 + 主色 chevron），
 * 这里只保留**本卡内的定位**（推到最右、不被压缩）。
 *
 * 早先这里直接写 `color: var(--c-text-3)` 把箭头压成灰色 —— 灰箭头表达的是
 * 「不可用」，而这个入口恰恰是要用户点进去的，语义反了。
 */
.career-entry__arrow {
  flex: none;
  margin-left: auto;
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
