<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Ring from '@/components/Ring.vue'
import EntryCard from '@/components/EntryCard.vue'
/**
 * 新版本提醒横幅。
 *
 * 弹窗（`PwaUpdateDialog`）撤掉之后，这是唯一的主动提醒入口 ——
 * 用户不会主动去设置页看版本，所以提醒必须放在首页首屏。
 */
import UpdateBanner from '@/components/UpdateBanner.vue'
import { useBankStore } from '@/stores/bankStore'
import { useStudyStore } from '@/stores/studyStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { formatPercent, isToday, truncate } from '@/utils/format'
import { pickDailyQuestion } from '@/utils/daily'
import { describeWeakItem } from '@/utils/recommend'
import { STATUS, TYPE_LABEL, categoryColor } from '@/utils/constants'
import { getType } from '@/utils/question'

const bank = useBankStore()
const study = useStudyStore()
const settings = useSettingsStore()
const router = useRouter()

/** 右上角：点击直接切换主题（浅 ⇄ 深），不再跳「我的」页 */
const themeLabel = computed(() => (settings.isDark ? '切换到浅色主题' : '切换到深色主题'))

function toggleTheme() {
  settings.setTheme(settings.isDark ? 'light' : 'dark')
}

onMounted(() => {
  bank.loadIndex().catch(() => {})
})

/** 今日是否有刷题记录 */
const todayDone = computed(() => study.todayReviewedCount > 0)

/** 掌握率只统计简答题（PRD §五.4） */
const masteryText = computed(() => formatPercent(study.masteryRate))
const choiceText = computed(() => formatPercent(study.choiceRate))

/**
 * 每日一记。
 *
 * 替代原来的「按分类刷题」列表：那个列表只是把「我的」页已有的分类进度
 * 再画一遍，而且点任何一个都跳到同一个刷题页（只是带了 category 参数），
 * 信息量低、动作重复。
 *
 * 每日一记给的是「今天来做什么」这一个具体动作：
 * - 同一天固定一题（日期做种子），不是随机刷新
 * - 直接进题目详情页（能看解析、能收藏），与刷题页不重复
 * - 今天答过就显示结果，形成「每天来答一道」的节奏
 */
const daily = computed(() =>
  /**
   * 「每日一记」只抽**简答题**。
   *
   * 它的定位是「看一道题、记一个知识点」：简答题自带完整答案与解析，
   * 适合直接读；选择题的选项在未作答时是空的，当作「每日看点」没内容可看。
   * 早先叫「每日一题」且不限题型，抽到选择题时点开还得先做题才看得到东西。
   */
  pickDailyQuestion(bank.questions, new Date(), { types: ['short'] }),
)

/** 今天这道题的作答状态（只看今天，不把上周的结果算进来） */
const dailyState = computed(() => {
  const q = daily.value
  if (!q) return { label: '今日一记', answered: false, status: null }
  const rec = study.recordOf(q.id)
  if (!rec || !isToday(rec.lastReviewed)) return { label: '今日一记', answered: false, status: null }

  const passed = rec.status === STATUS.KNOW
  const isChoice = getType(q) !== 'short'
  return {
    label: isChoice ? (passed ? '今天答对了' : '今天答错了') : passed ? '今天标记为「会」' : '今天标记为「不会」',
    answered: true,
    status: rec.status,
  }
})

/** 题干摘要：卡片只放一行半，太长会把下面的内容顶出首屏 */
/**
 * 题干摘要。现在它**独占副标题那一行**（不再和「每天一道…」挤在一起），
 * 所以可以放宽截断长度 —— 46 字在手机上只够显示半句，看不出是哪道题。
 */
const dailySummary = computed(() => (daily.value ? truncate(daily.value.question, 70) : ''))

/** 错题本数量：错题复习入口据此决定是否可用 */
const wrongCount = computed(() => study.wrongList.length)

/** 间隔复习：今天到期的题数（roadmap #10） */
const dueCount = computed(() => study.dueCount)

/**
 * 间隔复习入口的副标题。
 *
 * 格式与同区块其它卡一致：`功能规格 · 功能规格 · 功能规格`，
 * 三段用「·」分隔、每段不带句点。比如兄弟卡是
 * `错题本抽 15 选择题 · 限时 20 分钟 · 连对 3 次移出`。
 *
 * 三种状态分开说，因为它们对用户意味着完全不同的事：
 * - **今天有到期**：说清有多少题、怎么抽、限不限时
 * - **有日程但今天没到期**：说清还有几道排着，让他知道功能在生效
 * - **一道都没排**：说明还没在新版本刷过题，而不是「今天恰好没有」
 *
 * 第三种最容易被误解成 bug —— 用户打开看到「0 题」会以为坏了，
 * 所以文案要直说「刷过题自动排期」；但**句子结构仍保持三段式**，
 * 不能为了说清这句就换成一句话（早先那样写，夹在兄弟卡中间明显不是一类）。
 *
 * ## 措辞（2026-12 用户反馈后重写）
 *
 * 原文「今天没有到期 · 已排期 1 题」两处都别扭：
 * - 「今天没有到期」不成句 —— 「到期」说的是题，不是「今天」。
 * - 「已排期」是排课系统的说法，用户不知道是谁在排、排到哪。
 */
const dueDesc = computed(() => {
  if (dueCount.value) return `今天到期 ${dueCount.value} 题 · 按遗忘曲线 · 不限时`
  // 「今天不到期」仍需成句：主语是「题」，所以写成「今天没有到期的题」
  if (study.scheduledCount) return `今天不到期 · 另有 ${study.scheduledCount} 题排着 · 到点提醒`
  return '刷过题自动排期 · 越熟间隔越长 · 答错的来得更勤'
})

/** 收藏数量（「我的题集」区块显示） */
const favCount = computed(() => study.favorites.length)

/** 进入复习赛（一次性题组，与刷题页的连续队列不同） */
function startReview(kind) {
  router.push({ path: '/practice', query: { review: kind } })
}

/**
 * 薄弱项推荐（roadmap #13）。
 *
 * 取 `recommendations[0]` 而不是把 3 个推荐全摆到首页：
 * 首页已经有 7 张复习卡片，再摊开 3 个推荐会变成一列菜单。
 * 首页只负责「给一个现在就能开始的动作」，完整清单在「我的 → 学习分析」里。
 */
const topRecommendation = computed(() => study.topRecommendation || null)

/**
 * 推荐卡片的副标题。
 *
 * 两种状态：
 * - 已解锁：与兄弟卡同一套「这功能做什么」的写法
 *   （`从 Nginx 抽 30 题 · 限时 20 分钟 · 连对 3 次移出`），
 *   题量与分类名都在里面，不再另挂一个「挑 30 题」。
 *   2026-12 改成限时自测后，措辞从「不限时」换成了「限时 20 分钟」——
 *   它现在和每日一刷是同一类考试。
 * - 未解锁：说明还差几题 —— 卡片常驻但置灰，用户要知道怎么解锁，
 *   否则一张灰卡和一张坏卡在他眼里没区别。
 */
const weakDesc = computed(() => {
  const it = topRecommendation.value
  if (!it) return `再刷 ${study.weakGate.remaining} 题就有推荐 · 现在 ${study.weakGate.reviewed} 题`
  return describeWeakItem(it)
})

function startWeakDrill() {
  const it = topRecommendation.value
  if (!it) return
  /**
   * 带上 `category`：刷题页据此用 `weakQuestionsOf` 取题。
   * 复用已有的分类参数而不是新造一个，理由见 PracticeView 的取题分支注释。
   */
  router.push({
    path: '/practice',
    query: { review: 'weak', category: it.category },
  })
}

/**
 * 今天的日期，显示在 hero 标题下方。
 *
 * 显示为「年月日」完整日期（如「2026年11月1日」），让「每日」这个语义
 * 在页面上直接看得见，而不是要用户自己点开某处才知道今天是几号。
 */
const dateText = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
})

function openDaily() {
  /**
   * 带 `scope=daily` + `from=/`：
   * - `from=/` 让详情页的返回指向首页（而不是一律回题库）
   * - `scope=daily` 让详情页**只把这一题当成列表**，左右滑动不会切到别的题 ——
   *   「每日一记」的定位就是每天一道题，早先漏了这个参数，
   *   滑一下就跑到了无关题目（用户反馈的 bug）。
   */
  if (daily.value) router.push(`/question/${daily.value.id}?scope=daily&from=/`)
}
</script>

<template>
  <div class="page">
    <!--
      ========== 新版本提醒横幅 ==========

      用户的原话：「用户不可能一直去设置页面看更新，所以应该在首页加个横幅」。
      所以它放在**首屏最顶部**，进页面即在视野内，无需滚动。

      之所以必须有它：旧的提醒方式是居中弹窗（PwaUpdateDialog），
      那是临时方案 —— 只在 workbox 恰好报 `waiting` 时才弹，
      弹不弹得出来取决于本次会话有没有跑完一轮后台检查。
      弹窗已撤掉，这里成为**唯一的主动提醒入口**。

      组件内部只有两种措辞（准备中 / 已就绪），
      并且**准备中时点击不会重载**，只会点亮后台下载 —— 见 UpdateBanner.vue。
    -->
    <UpdateBanner />

    <!-- 头部：渐变主卡 -->
    <header class="hero">
      <div class="hero__glow" aria-hidden="true" />
      <div class="hero__top">
        <div>
          <h1 class="hero__title">运维面试题库</h1>
          <!--
            日期放在标题下方：早先它挂在「每日一记」卡片右上角，
            但那个位置属于「每日一记」这个区块，日期其实是「今天」的属性，
            应该跟着页面标题走。改到标题下方，也让「每日」这个语义一眼可见。
          -->
          <p class="hero__date">{{ dateText }}</p>
          <p class="hero__sub">
            {{ todayDone ? `今天已经刷了 ${study.todayReviewedCount} 题，继续保持` : '碎片时间，背完这些题' }}
          </p>
        </div>
        <button
          class="hero__btn"
          :aria-label="themeLabel"
          :title="themeLabel"
          @click="toggleTheme"
        >
          <!-- 深色模式显示太阳（点了变浅色），浅色模式显示月亮 -->
          <svg v-if="settings.isDark" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.8" />
            <path
              d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
          <svg v-else viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path
              d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7z"
              fill="currentColor"
            />
          </svg>
        </button>
      </div>

      <div class="hero__stats">
        <div class="hero__ring">
          <Ring :percent="study.progressRate" :size="82" label="总进度" />
        </div>
        <div class="hero__side">
          <div class="hero__stat">
            <span>已刷</span>
            <strong>{{ study.reviewedCount }}<em> / {{ bank.total }}</em></strong>
          </div>
          <div class="hero__stat">
            <span>简答掌握</span>
            <strong>{{ masteryText }}</strong>
          </div>
          <div class="hero__stat">
            <span>选择正确</span>
            <strong>{{ choiceText }}</strong>
          </div>
        </div>
      </div>
    </header>

    <!--
      ========== 背题区 ==========
      首页按**使用方式**分成两个区块：背题（读题看答案记住）、刷题（成组做判对错）。

      不用「简答题 / 选择题」当标题 —— 那是题型名，读起来像目录、很生硬；
      「背题 / 刷题」是 App 里本来就在用的说法（背题模式 / 刷题），用户熟悉。

      背题 = 每日一记（每天读一道、记一个知识点）+ 我的收藏（收藏只收简答题）。
    -->
    <h2 class="section-title">背一背题</h2>

    <!--
      每日一记：给一个「今天具体记什么」的动作。
      只抽简答题 —— 它能直接读答案解析，符合「记」的定位。

      **与其它卡片同构**：图标 + 标题 + 副标题 + 行尾箭头（见 EntryCard）。
      早先是「左上状态胶囊 + 纯文字标题 + 题干」的独立版式，
      和下面几张卡放在一起明显是两个东西：没图标、标题跟题干挤在一行、
      卡片间距也不同。现在统一成同一套骨架，只在内部多一行题干。
    -->
    <div class="reviews">
      <EntryCard
        v-if="daily"
        tone="daily"
        variant="review--daily"
        :disabled="false"
        @click="openDaily"
      >
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v13a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 20V7A2.5 2.5 0 0 1 5 4.5zM6.5 9.5h8M6.5 13h8M6.5 16.5h4.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>每日一记</template>
        <template #badge>
          <!-- 已作答时把状态贴在标题后面，不占额外一行 -->
          <span v-if="dailyState.answered" class="review__state">{{ dailyState.label }}</span>
        </template>
        <!--
          只显示题干，不要副标题。
          题干才是用户真正关心的（今天记哪道题），
          副标题那种「每天一道 · 看完答案再自评」是说明文案，纯占地方。
        -->
        <template #question>{{ dailySummary }}</template>
      </EntryCard>

      <EntryCard tag="router-link" to="/favorites" tone="fav">
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>我的收藏</template>
        <template #desc>已收藏 {{ favCount }} 题 · 简答题点星标即可收藏</template>
      </EntryCard>
    </div>

    <!--
      ========== 刷题区 ==========
      每日一刷（30 题自测）+ 复习巩固（错题本 / 错题复习 / 薄弱分类）。
      这几项**都只涉及选择题**：错题本只收选择题，薄弱分类也只统计选择题。
    -->
    <h2 class="section-title">刷一刷题</h2>

    <!-- 用 .reviews 包住，与下面几张卡共用同一个 gap —— 卡片间距才一致 -->
<div class="reviews">
      <EntryCard tone="drill" @click="startReview('dailyDrill')">
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M8 3.5h8l1 3.5H7l1-3.5zM12 7v6m-3-3h6M5 10h14l-1.2 9.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 10z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>每日一刷 30 题</template>
        <template #desc>随机抽取 30 选择题 · 限时 20 分钟 · 给评测建议</template>
      </EntryCard>

      <!--
        复习区：按「复习 → 错题 → 薄弱」的顺序排。
        每日复习（原「错题复习」）放最前面 —— 它是「现在就练一批」的动作，
        错题本则是「看看有哪些题要补」的清单，先练再翻清单更顺手。

        **与每日一刷同处一个 .reviews 容器**：早先它们各用一个 .reviews，
        两个容器相邻却没有外边距，结果「每日一刷」和「每日复习」之间是 0px，
        而组内其它卡片是 8px —— 看着就是「间距不对」。
        同一个区块内的卡片，本该共用一个 gap。
      -->
      <!-- 每日复习：从错题本里抽一批来练（原「错题复习」） -->
      <EntryCard tone="review" :disabled="!wrongCount" @click="startReview('wrong')">
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M4 9a8 8 0 1 1 1.6 5.2M4 4v5h5M9 12l2.5 2.5L16 10"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>每日复习 30 题</template>
        <template #desc>
          {{ wrongCount ? `错题本抽 ${Math.min(wrongCount, 30)} 选择题 · 限时 20 分钟 · 连对 3 次移出` : '错题本为空' }}
        </template>
      </EntryCard>

      <!--
        间隔复习（roadmap #10）：按遗忘曲线挑「今天该复习」的题。
        放在「每日复习」之后、「错题本」之前 ——
        它和每日复习都是「现在就练一批」的动作，错题本是清单，先练再翻清单。
      -->
      <EntryCard tone="due" :disabled="!dueCount" @click="startReview('due')">
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M12 7.5V12l3 1.8M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>间隔复习{{ dueCount ? ` ${dueCount} 题` : '' }}</template>
        <template #desc>{{ dueDesc }}</template>
      </EntryCard>

      <!--
        薄弱项推荐（roadmap #13）：把「哪块弱」直接变成「现在练这几道」。

        位置：在「间隔复习」之后、「错题本」之前 —— 与前面两张一致的逻辑，
        动作类卡片（点了就开练）在前，清单类卡片（错题本）在后。

        **卡片常驻，刷题量不够时置灰**（2026-12 用户反馈后改）。
        早先是「没推荐就整卡不渲染」，理由是「摆一张暂无推荐的空卡更让人困惑」。
        但实际效果更糟：卡片凭空出现又凭空消失，用户无法区分
        「功能没做好」「出 bug 了」和「我还没解锁」—— 实测就被问了一次
        「为什么我看不到薄弱项卡片了」。现在一直显示，没解锁就灰着写明还差几题。

        分类名用**该分类自己的色相**上色（与题库页、分析页一致）——
        一眼就知道指的是哪块，不用读完文字才认出来。
      -->
      <EntryCard
        tone="weak"
        :disabled="!topRecommendation"
        @click="startWeakDrill"
      >
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </template>
        <template #title>
          薄弱项推荐
          <span
            v-if="topRecommendation"
            class="review__cat"
            :style="{ color: categoryColor(topRecommendation.category) }"
          >{{ topRecommendation.category }}</span>
        </template>
        <template #desc>{{ weakDesc }}</template>
      </EntryCard>

      <!-- 错题本：清单（点了去看有哪些题），不是练习 -->
      <EntryCard tag="router-link" to="/wrong" tone="wrong">
        <template #icon>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path
              d="M12 7v6M12 16.5v.5M4.5 12a7.5 7.5 0 1 0 15 0 7.5 7.5 0 0 0-15 0z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
        </template>
        <template #title>错题本</template>
        <template #desc>
          {{ wrongCount ? `已收集 ${wrongCount} 题 · 记录答对次数 · 连对 3 次移出` : '0 题 · 选择题答错会进这里' }}
        </template>
      </EntryCard>
    </div>

    <p class="home-foot">
      共 {{ bank.total }} 题（简答 {{ study.shortTotal }} · 选择 {{ study.choiceTotal }}）
      · 记录保存在本机
    </p>
  </div>
</template>

<style scoped>
/* ---------- 渐变主卡 ---------- */
.hero {
  position: relative;
  overflow: hidden;
  margin-top: 10px;
  padding: 16px 16px 14px;
  border-radius: 16px;
  background: var(--grad-hero);
  box-shadow: var(--shadow-lift);
  color: #fff;
}
/* 右上角光晕 */
.hero__glow {
  position: absolute;
  top: -46px;
  right: -30px;
  width: 150px;
  height: 150px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0) 68%);
  pointer-events: none;
}
.hero__top {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.hero__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.2px;
}
.hero__sub {
  margin: 5px 0 0;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.82);
}
/* 日期：跟在标题下方，比副标题更淡，不抢主标题 */
.hero__date {
  margin: 4px 0 0;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.6);
  font-variant-numeric: tabular-nums;
}
.hero__btn {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(4px);
}
.hero__btn:active {
  background: rgba(255, 255, 255, 0.28);
}

.hero__stats {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 14px;
  padding: 11px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(6px);
}
.hero__ring {
  /* 环形内孔用「实心白」而非白色半透明：
     半透明在深色主题下会透出 hero 的渐变，导致白色百分比文字看不清。
     这里是白色 hero 卡片上的固定孔洞，不随主题变化。 */
  --ring-hole-bg: #fff;
  --ring-color: var(--c-primary);
  --ring-track: rgba(255, 255, 255, 0.35);
}
/* hero 卡片整体是深色渐变 + 白字，所以环内文字必须固定为深色，
   不能用 --c-text（深色主题下它是浅色，会白字白底看不清） */
.hero__ring :deep(.ring__text) {
  color: #10131a;
  font-weight: 700;
}
.hero__ring :deep(.ring__label) {
  color: #6b7280;
}
.hero__side {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.hero__stat {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}
.hero__stat strong {
  font-size: 14px;
  font-weight: 700;
  color: #fff;
  font-variant-numeric: tabular-nums;
}
.hero__stat em {
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.66);
}

/* ---------- 复习入口 ---------- */
.reviews {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/**
 * 推荐卡标题后面的分类名。
 *
 * **这条样式必须留在 HomeView，不能搬进 EntryCard**：
 * 那个 `<span>` 写在 HomeView 的插槽里，模板归属是父组件；
 * 而 `<style scoped>` 只把 data 属性加到**自己模板**的元素上，
 * 子组件的 scoped 样式管不到插槽内容。放在 EntryCard 里是一条死规则
 * （实测在 EntryCard 写 `font-size: 12px`，渲染出来仍是 14px）。
 *
 * 字号比标题小一档（14px → 12px）：一行里两个同样大、同样粗的词，
 * 眼睛分不出哪个是功能名、哪个是它指向的分类。
 */
.review__cat {
  font-size: 12px;
  font-weight: 600;
}

.home-foot {
  margin: 16px 0 8px;
  text-align: center;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--c-text-3);
}
</style>
