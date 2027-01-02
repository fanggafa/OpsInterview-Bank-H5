<script setup>
import { computed, ref, watch } from 'vue'

/**
 * 学习热力图（仿 GitHub 贡献图）。
 *
 * 一列一周、一行一天（周一到周日），按**半年**分屏显示：
 * 上半年 1–6 月、下半年 7–12 月，用标题行右侧的按钮切换。
 *
 * ## 为什么按半年分屏
 *
 * 一整年 53 列挤在 390px 屏上，每格只有 4px 宽 —— 只能看出「像条形码的密度纹理」，
 * 单格根本读不出信息。拆成半年后降到 26–27 列，格子回到 ~12px 的正方形，
 * 既保持了「一眼看全」的整体感，又让每天的浓淡真正可辨。
 * 年份不拆（只切上下半年）：跨年的「去年下半年」和「今年上半年」连着看并不连续，
 * 拼在一年里反而更容易误读成同一年。
 *
 * ## 为什么从周一开始
 *
 * 中文语境里「周一到周日」比 GitHub 的周日起算更自然。
 * 左侧七行全标（一 → 日），隔行标虽然清爽但会让人数格子找周几。
 */

const props = defineProps({
  /** `{ "2026-12-13": 27 }`，本地时区日期键 → 当天作答次数 */
  stats: { type: Object, required: true },
})

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']
const DAY_MS = 24 * 60 * 60 * 1000

/** 当天是周几（0=周一 … 6=周日） */
function weekdayIndex(d) {
  // JS 的 getDay()：0=周日、1=周一 … 6=周六 → 换算成「周一是 0」
  return (d.getDay() + 6) % 7
}

function toKey(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const today = new Date()
today.setHours(0, 0, 0, 0)
const todayKey = toKey(today)

/** 月份（0–11）落在哪个半年：1 = 上半年，2 = 下半年 */
function halfOfMonth(month) {
  return month < 6 ? 1 : 2
}

/** 当前日期落在哪个半年 */
const currentHalf = halfOfMonth(today.getMonth())

/**
 * 最近一次有练习的日期键（`YYYY-MM-DD`），没有则空串。
 *
 * 只认次数 > 0 的键：回填或人工写入的 0 值不该把视图拉过去。
 */
const latestPracticeKey = computed(() => {
  let latest = ''
  for (const [k, n] of Object.entries(props.stats)) {
    if (!(n > 0)) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue
    if (k > latest) latest = k
  }
  return latest
})

/**
 * 默认落点：**最近一次练习所在的那一年 / 那半年**。
 *
 * ## 为什么不是「今年 + 当前半年」（2027-01 修）
 *
 * 那是原来的写法，跨年当天就会翻车：2027-01-01 打开时默认落在
 * 「2027 上半年」—— 这半年刚开始，一格数据都没有，整张图全灰；
 * 而用户的练习记录全在 2026 下半年。手机端表现是「练习 72 题 ·
 * 坚持 6 天」挂在上面、下面一片空白，看起来就像「更新之后颜色都丢了」。
 *
 * 数据其实一条没少（`dailyStats` 里 51 个键都在），纯属视图落在了空半年。
 *
 * 现在的规则：有数据就落到最后一次练习那天所在的年 / 半年；
 * 一次都没练过才退回「今年 + 当前半年」。
 */
const anchor = (() => {
  const k = latestPracticeKey.value
  if (k) {
    return {
      year: Number(k.slice(0, 4)),
      half: halfOfMonth(Number(k.slice(5, 7)) - 1),
    }
  }
  return { year: today.getFullYear(), half: currentHalf }
})()

/** 当前显示哪半年（默认跟着最近一次练习走，用户可手动切） */
const half = ref(anchor.half)

/**
 * 当前查看的年份。
 *
 * 默认「最近一次练习所在年」；左右箭头可以往前翻，但**不能往未来翻** ——
 * 明年那半年一格数据都没有，翻过去只有一片空白。
 */
const year = ref(anchor.year)

/**
 * 最早可查的年份。
 *
 * 日计数现在是**永久保留**的（2026-12 去掉了 400 天裁剪），
 * 所以下限不能再钉死成「去年」—— 否则用户存了三年的历史，
 * 界面上却只翻得到最近两年，数据在、看不见。
 *
 * 取「有数据的最早一年」，没有数据时退化为今年（箭头保持禁用）。
 * 只从 `props.stats` 推导，不读 localStorage —— 组件保持纯展示。
 *
 * 写成 computed 而不是常量：`stats` 是父级传进来的响应式对象，
 * 回填或新计数都可能让它变化，一次性算出来会停在旧值上。
 */
const MIN_YEAR = computed(() => {
  const years = Object.keys(props.stats)
    .map((k) => Number(k.slice(0, 4)))
    .filter((y) => Number.isFinite(y) && y > 2000)
  if (years.length === 0) return today.getFullYear()
  return Math.min(today.getFullYear(), ...years)
})

/**
 * 最晚可查的年份 = 「今年」与「最后一次练习那一年」中较小的那个。
 *
 * 早先上限直接写 `today.getFullYear()`，于是跨年后「›」立刻可用 ——
 * 点过去就是全新的空年份，一整张图全灰，正是用户报的那个画面。
 * 收敛到「有数据的最晚年」之后，箭头不会再把人带进空白。
 */
const MAX_YEAR = computed(() => {
  const k = latestPracticeKey.value
  const latest = k ? Number(k.slice(0, 4)) : today.getFullYear()
  return Math.min(today.getFullYear(), latest)
})
const canPrevYear = computed(() => year.value > MIN_YEAR.value)
const canNextYear = computed(() => year.value < MAX_YEAR.value)

/** 这一年里**最近**出现练习的那个半年；全年都没数据时返回 `null` */
function latestHalfOf(yearValue) {
  let maxMonth = 0
  for (const [k, n] of Object.entries(props.stats)) {
    if (!(n > 0)) continue
    if (Number(k.slice(0, 4)) !== yearValue) continue
    const m = Number(k.slice(5, 7))
    if (m > maxMonth) maxMonth = m
  }
  return maxMonth ? halfOfMonth(maxMonth - 1) : null
}

/**
 * 把 `year` 收回到合法区间。
 *
 * 场景：用户翻到 2023 看着，随后清空数据 —— 此时 `MIN_YEAR` 回落到今年，
 * 而 `year` 还停在 2023，栅格会画出一整年的空白且箭头两边都禁用，
 * 人就卡在那一年出不来了。这里跟着下限把它拉回来。
 */
watch(MIN_YEAR, (min) => {
  if (year.value < min) year.value = min
})

/**
 * 用户是否**手动操作过**年份 / 半年。
 *
 * 手动切过就不再自动改落点 —— 否则用户正看着 2025，后台回填一完成
 * 就被拽回 2026，等于「我点的位置不算数」。
 */
const touched = ref(false)

/**
 * 数据晚到时自动跟过去（**仅在用户还没动过时**）。
 *
 * `main.js` 里 `study.backfillDailyStatsOnce()` 是 `bankReady.then(...)` 的
 * 异步回填，组件很可能先挂载、`stats` 还是空对象，随后才拿到历史。
 * 挂载时算出的 `anchor` 会停在「今年 + 当前半年」——
 * 正是这次要修的那个空半年，只是晚一步才暴露。
 *
 * 所以监听「最近一次练习」这个键：它在数据到达时才会从空串变成真实日期。
 */
watch(latestPracticeKey, (k) => {
  if (touched.value || !k) return
  year.value = Number(k.slice(0, 4))
  half.value = halfOfMonth(Number(k.slice(5, 7)) - 1)
})

/**
 * 翻年。**半年要一起调**，否则会停在没数据的半年里。
 *
 * 用户手机上的实际画面：默认落在 2027（跨年后第一年，空的），
 * 点「‹」退到 2026 —— 年份对了，但 `half` 还停在「上半年」，
 * 而记录全在 7–12 月，所以还是一整片灰。统计行明明写着
 * 「全年 72 题 · 坚持 6 天」，网格却一格不亮，看起来就像数据丢了。
 *
 * 现在翻到哪一年，就跳到**那一年最近出现练习的半年**；
 * 那一年全年没数据时保持当前半年（用户自己选的位置不该被抢走）。
 */
function shiftYear(delta) {
  const next = year.value + delta
  if (next < MIN_YEAR.value || next > MAX_YEAR.value) return
  touched.value = true
  year.value = next
  const target = latestHalfOf(next)
  if (target) half.value = target
}

/** 手动切半年：同样标记为「用户已操作」，不再被自动跟走 */
function switchHalf(h) {
  touched.value = true
  half.value = h
}

/**
 * 所选半年的显示范围，**向外对齐到整周**。
 *
 * 首尾按自然月取（7/1–12/31），但对齐到周一 / 周日才能形成完整列：
 * 2026 下半年从 6/29（周一）画到次年 1/3（周日），共 27 列。
 * 落在半年前后的那几天不做统计（`inHalf = false`），只在网格里占位。
 */
const range = computed(() => {
  const startMonth = half.value === 1 ? 0 : 6
  const start = new Date(year.value, startMonth, 1)
  const end = new Date(year.value, startMonth + 6, 0) // 第 0 天 = 上个月最后一天

  const first = new Date(start)
  first.setDate(first.getDate() - weekdayIndex(first))

  const last = new Date(end)
  last.setDate(last.getDate() + (6 - weekdayIndex(last)))

  return { first, last, start, end }
})

/** 列数（每周一列） */
const weeks = computed(() => {
  const days = Math.round((range.value.last - range.value.first) / DAY_MS) + 1
  return Math.round(days / 7)
})

/**
 * 构建网格：`grid[weekIndex][weekdayIndex]`。
 *
 * 每格记录 `inHalf`（是否属于所选半年）与 `future`（是否还没到）——
 * 两者都影响是否统计、是否上色，但都保留占位，否则网格缺角。
 */
const grid = computed(() => {
  const { first } = range.value
  const startMonth = half.value === 1 ? 0 : 6
  const endMonth = startMonth + 6

  const cols = []
  for (let w = 0; w < weeks.value; w += 1) {
    const days = []
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(first)
      date.setDate(date.getDate() + w * 7 + d)
      const key = toKey(date)
      const month = date.getMonth()
      const inHalf = date.getFullYear() === year.value && month >= startMonth && month < endMonth
      const future = date > today

      days.push({
        key,
        date,
        inHalf,
        future,
        count: inHalf && !future ? props.stats[key] || 0 : 0,
      })
    }
    cols.push(days)
  }
  return cols
})

/** 摊平成按行优先的顺序，供 CSS grid 逐个定位 */
const cells = computed(() => {
  const flat = []
  grid.value.forEach((days, w) => {
    days.forEach((day, d) => {
      // CSS grid 的行优先填充顺序：行 = 星期几，列 = 第几周
      flat[d * weeks.value + w] = day
    })
  })
  return flat
})

/**
 * 颜色分档。
 *
 * 六档，阈值按「当天作答总数」定死：
 * 0 / 1–25 / 26–50 / 51–75 / 76–100 / 101+。
 *
 * 分段宽 25 是等距的 —— 这样图例上的「少 → 多」才是线性渐变，
 * 不会出现「前两档挤在一起、后面一档跳很远」的错觉。
 * 上限不封顶（101 题以上都算最绿），否则重度那天会没有颜色。
 */
function levelOf(count) {
  if (!count) return 0
  if (count >= 101) return 5
  if (count >= 76) return 4
  if (count >= 51) return 3
  if (count >= 26) return 2
  return 1
}

/**
 * 所选**年份**逐日的作答次数列表，只到「今天」为止。
 *
 * 只算当年、且不含未来 —— 与网格里的上色口径一致：
 * 网格里 `future` 的格子既不上色也不计入，统计行也必须同样排除，
 * 否则「练习 630 题」会比整张图里能看到的绿色多出一部分。
 */
const yearDays = computed(() => {
  const start = new Date(year.value, 0, 1)
  const end = new Date(year.value, 11, 31)
  // 当年就是今天封顶；往年取满 365/366 天
  const lastDay = end > today ? today : end
  const out = []
  for (let d = new Date(start); d <= lastDay; d.setDate(d.getDate() + 1)) {
    out.push(Number(props.stats[toKey(d)]) || 0)
  }
  return out
})

/**
 * 统计行的两个数：**全年**合计，不随上下半年切换而变。
 *
 * ## 2026-12 之前错在哪
 *
 * 原先 `total` / `activeDays` 都是从 `grid` 汇总的 —— 而 `grid` 只装**当前那半年**。
 * 于是左侧胶囊写着「2026 年」、右侧数字却只算一半：切到上半年，
 * 「练习 30 题」直接掉成 0。用户的原话是「这个不应该是全计吗」。
 *
 * 真正的矛盾不在算法，在**口径没写出来**：本文件 L221 附近的注释
 * 早就要求「必须写出是哪个半年」，但模板里的胶囊始终只渲染 `{{ year }} 年`。
 * 两个办法里选了这一个：
 *
 * - ① 让数字跟着半年走，并在统计行补上「下半年」字样 —— 信息更细，
 *   但一行里塞「2026 年下半年 · 练习 30 题 · 坚持 1 天」在 375px 上会换行。
 * - ② 让数字就是全年合计（**采用**）—— 与「2026 年」这个标签彻底对齐，
 *   切半年只换网格、不动数字，读者不会觉得「数变了」。
 *
 * 半年维度的量并没有丢：想单独看某半年练了多少，
 * 那恰好是网格本身在回答的问题（一片绿还是一半空白）。
 */
const total = computed(() => yearDays.value.reduce((sum, n) => sum + n, 0))

/** 该年有练习的天数 */
const activeDays = computed(() => yearDays.value.filter((n) => n > 0).length)

/**
 * 统计行的口径词。
 *
 * 当年只过到今天，「全年」并不成立 —— 说「今年」才准确；
 * 往年的 365 天都在了，才是真正的「全年」。
 * 一个词之差，但它决定了「练习 30 题」倒底是「今年到现在」还是「十二个月」。
 */
const scopeLabel = computed(() => (year.value === today.getFullYear() ? '今年' : '全年'))

/** 整个半年都还没到（1 月看下半年时会遇到） */
const allFuture = computed(() => range.value.start > today)

/**
 * 月份标签：标在该月**第一个完整列**上方。
 *
 * 不能直接用「1 号所在的列」：1 号可能落在周中（那列大部分日子属于上个月），
 * 标签就会压在上一月的格子上，看起来偏左。这里改成找 1 号之后
 * **第一个周一**所在的列 —— 那一列整列都属于本月，标签与格子对齐。
 */
const monthLabels = computed(() => {
  const { first } = range.value
  const startMonth = half.value === 1 ? 0 : 6
  const labels = []
  for (let i = 0; i < 6; i += 1) {
    const month = startMonth + i
    const firstOfMonth = new Date(year.value, month, 1)
    // 该月第一个周一（若 1 号本身就是周一则用它）
    const offset = (7 - weekdayIndex(firstOfMonth)) % 7
    const firstMonday = new Date(firstOfMonth)
    firstMonday.setDate(firstMonday.getDate() + offset)

    const col = Math.round((firstMonday - first) / DAY_MS / 7)
    labels.push({ col: col + 2, text: `${month + 1}月` })
  }
  return labels
})

/**
 * 左侧星期标签：七行全标。
 *
 * 早先只标「一 / 三 / 五」，隔行标确实更清爽，但少了「二 / 四 / 六 / 日」
 * 就分不清某一行到底对应周几 —— 想找「上周三」得靠数格子。
 * 半年视图每格约 10px、行高足够，七行全标不会挤。
 */
const weekdayRows = computed(() =>
  WEEKDAY_LABELS.map((label) => ({ text: label }))
)
</script>

<template>
  <div class="heatmap">
    <div class="heatmap__head">
      <!--
        统计范围跟着切换走，所以必须写出是「哪个半年」——
        只写「2026 年 · 练习 630 次」的话，切到上半年变成 159 次，
        会被误读成「全年的数变了」。
      -->
      <!--
        年份切换：箭头 + 年份。
        只显示不可切会被当成装饰，所以给箭头；
        未来年份没有数据、更早的年份超出保留期，两端都禁用。
      -->
      <div class="heatmap__year">
        <button
          type="button"
          class="heatmap__year-btn"
          :disabled="!canPrevYear"
          aria-label="上一年"
          @click="shiftYear(-1)"
        >‹</button>
        <em class="heatmap__scope">{{ year }} 年</em>
        <button
          type="button"
          class="heatmap__year-btn"
          :disabled="!canNextYear"
          aria-label="下一年"
          @click="shiftYear(1)"
        >›</button>
      </div>

      <!-- 半年切换：分段按钮，高亮当前选中的一半 -->
      <div class="heatmap__switch" role="group" aria-label="切换半年">
        <button
          v-for="h in [1, 2]"
          :key="h"
          type="button"
          class="heatmap__switch-btn"
          :class="{ 'heatmap__switch-btn--on': half === h }"
          :aria-pressed="half === h"
          @click="switchHalf(h)"
        >{{ h === 1 ? '上半年' : '下半年' }}</button>
      </div>
    </div>

    <!--
      统计行：练习题数与坚持天数，口径是**左边胶囊标的那一年**。
      切上下半年不会动这两个数 —— 只有换年份才会。
      要单独看某半年的量，看网格本身的绿度即可。

      数字与量词之间**留出固定空槽**（见 .heatmap__num 的 min-width），
      否则「练习 35 题」贴成「练习 35题」，五位数时更会挤成一团。
    -->
    <p class="heatmap__stats">
      <span class="heatmap__stats-scope">{{ scopeLabel }}</span>
      练习
      <b class="heatmap__num">{{ total }}</b>
      题 · 坚持
      <b class="heatmap__num">{{ activeDays }}</b>
      天
    </p>

    <!--
      单一 grid 布局：第 1 列是星期标签，第 2 列起是每周一列。

      不用「标签 div + 格子 div」两栏并行 —— 那样两边的行高必须手工对齐，
      字号一变就错位。放进同一个 grid，标签和格子天然同高。
    -->
    <div
      class="heatmap__grid"
      :style="{ gridTemplateColumns: `16px repeat(${weeks}, minmax(0, 1fr))` }"
    >
      <!-- 第一行：月份标签 -->
      <span
        v-for="(m, i) in monthLabels"
        :key="`m-${m.col}`"
        class="heatmap__month"
        :class="{ 'heatmap__month--last': i === monthLabels.length - 1 }"
        :style="{ gridColumn: m.col, gridRow: 1 }"
      >{{ m.text }}</span>

      <!-- 左侧星期标签 -->
      <span
        v-for="(row, i) in weekdayRows"
        :key="`w-${i}`"
        class="heatmap__weekday"
        :style="{ gridColumn: 1, gridRow: i + 2 }"
      >{{ row.text }}</span>

      <!-- 格子 -->
      <span
        v-for="(day, i) in cells"
        :key="day.key"
        class="heatmap__cell"
        :class="[
          `heatmap__cell--lv${levelOf(day.count)}`,
          {
            'heatmap__cell--stub': !day.inHalf,
            'heatmap__cell--future': day.future && day.inHalf,
            'heatmap__cell--today': day.key === todayKey,
          },
        ]"
        :style="{ gridColumn: (i % weeks) + 2, gridRow: Math.floor(i / weeks) + 2 }"
        :title="day.inHalf && !day.future ? `${day.key}　${day.count} 次` : ''"
      />
    </div>

    <div class="heatmap__foot">
      <span class="heatmap__hint">{{ allFuture ? '这一半年还没到' : '越绿练得越多' }}</span>
      <span class="heatmap__legend" aria-hidden="true">
        <span>少</span>
        <i class="heatmap__cell heatmap__cell--lv0" />
        <i class="heatmap__cell heatmap__cell--lv1" />
        <i class="heatmap__cell heatmap__cell--lv2" />
        <i class="heatmap__cell heatmap__cell--lv3" />
        <i class="heatmap__cell heatmap__cell--lv4" />
        <i class="heatmap__cell heatmap__cell--lv5" />
        <span>多</span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.heatmap {
  padding: 12px 13px 10px;
}

.heatmap__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}
/* 统计行：不再和按钮抢同一行，字号可以放开 */
.heatmap__stats {
  margin: 0 0 8px;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--c-text-2);
}
/*
 * 统计行的口径词（「今年」/「全年」）。
 *
 * 字号**必须与本行一致**（继承 12.5px，不单独声明）。
 * 最初写成 11.5px + 最淡一档，夹在「练习 30 题 · 坚持 1 天」中间
 * 读起来像一个没渲染好的残片 —— 它其实是这句话的限定语，
 * 既不是脚注也不是装饰，缩一号就变成了视觉噪声。
 *
 * 区分靠「弱一档的颜色 + 后面留 5px」，不靠缩字号。
 */
.heatmap__stats-scope {
  margin-right: 5px;
  color: var(--c-text-2);
}
.heatmap__stats b {
  color: var(--c-text);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/*
 * 数字空槽：给整数留够**五位数**的宽度。
 *
 * 不预留的话有两个毛病：
 * 1. 数字和量词贴在一起（「练习 35题」），像少了个空格；
 * 2. 位数一变整行就左右跳 —— 从「9 题」到「10000 题」，
 *    后面的「· 坚持 N 天」会跟着横向移动，看着不稳。
 *
 * 用 `min-width` 锁宽 + **居中对齐**：数字始终落在槽的中线上，
 * 位数增减时向两侧对称生长，两边的空隙也一样宽 ——
 * 右对齐会让「35」贴着量词、离「练习」很远，看着偏右。
 * 等宽数字（tabular-nums）保证同位数字等宽。
 */
.heatmap__num {
  display: inline-block;
  min-width: 3.2em;
  margin: 0 0.2em;
  text-align: center;
}
/* 年份切换器：胶囊 + 左右箭头，与右侧半年按钮同高 */
.heatmap__year {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.heatmap__year-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--c-text-3);
  font-size: 17px;
  line-height: 1;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.heatmap__year-btn:hover:not(:disabled) {
  background: var(--c-primary-weak);
  color: var(--c-primary);
}
.heatmap__year-btn:disabled {
  opacity: 0.3;
  cursor: default;
}

/*
 * 年份胶囊：字号、内边距都向右侧半年按钮看齐。
 *
 * 2026-12：12px → 13px，与半年按钮同步放大。
 * 原先两者都是 12px，用户反馈「左上角的年份和切换按钮都偏小」——
 * 这一行是本卡唯一的操作区，它比下面的统计行还小就说不过去了。
 */
.heatmap__scope {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 4px;
  background: var(--c-primary-weak);
  /*
   * 蓝字同样降一档饱和：浅蓝底上放满饱和的主色字，
   * 底色和字色互相顶，整块看着发闷。掺一档正文灰后
   * 字仍是蓝的，但与底底的对比柔下来。
   */
  color: var(--c-primary);
  color: color-mix(in srgb, var(--c-primary) 80%, var(--c-text-2));
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
  font-family: inherit;
  line-height: 1.5;
  white-space: nowrap;
}

/* 半年分段切换 */
.heatmap__switch {
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  /* 分段轨道走玻璃：主色淡染 + 玻璃底 + inset 边缘 / 高光 + 模糊 */
  background: color-mix(in srgb, var(--c-primary) 12%, var(--glass-bg));
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  /* 标题换行时按钮留在右侧，不被拉伸 */
  margin-left: auto;
}
.heatmap__switch-btn {
  padding: 4px 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--c-text-2);
  font-size: 13px;
  line-height: 1.5;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.heatmap__switch-btn--on {
  /*
   * 选中态不用满饱和的 `--c-primary`：深色卡上一块亮蓝疙瘩，
   * 比它要表达的信息还抢眼。掺一档正文灰降饱和 ——
   * 色相不变，仍能一眼看出「哪个被选中」。
   */
  background: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 80%, var(--c-text-2));
  color: #fff;
  font-weight: 600;
}

.heatmap__grid {
  display: grid;
  gap: 2px;
  align-items: center;
}

/* 月份标签：只占第一行 */
.heatmap__month {
  font-size: 12px;
  line-height: 1.15;
  color: var(--c-text-3);
  /* 标签比格子列宽，允许溢出到右侧，否则「12月」会被压成「12…」 */
  white-space: nowrap;
  overflow: visible;
  text-align: left;
  padding-bottom: 3px;
}
/* 末尾那个月（12 月）右对齐，否则放大字号后会被卡片右边裁掉 */
.heatmap__month--last {
  text-align: right;
}

/* 星期标签：右对齐贴着格子 */
/*
 * 字号 12px → 11px（2026-12）。
 *
 * 七个字（一…日）只占左侧 16px 那一列，12px 时「一」的墨迹几乎顶满列宽，
 * 卡片左右各 13px 内边距之外还要再挤 —— 视觉上和旁边的格子抢注意力。
 * 11px 让它们退成「刻度」而不是「内容」，同时仍能一眼读出是周二还是周日。
 *
 * 注意 `.heatmap__month`（月份标签）保持 12px 不动：
 * 两者本来同为 12px，但月份是 6 个双字标签、横跨在上方，
 * 降到 11px 会让「12月」在高 DPR 屏上糊掉。这次只调星期列。
 */
.heatmap__weekday {
  font-size: 11px;
  line-height: 1;
  color: var(--c-text-3);
  text-align: right;
  padding-right: 4px;
}

/*
 * 格子恢复到正方形。
 *
 * 一整年 53 列时每格只有 4px，只能压扁成条状才看得下去；
 * 拆成半年后降到 26–27 列，每格约 12px —— 正方形又成立，
 * 也更接近参考图的观感。
 */
.heatmap__cell {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 2px;
  /* 空格子用边框色：比背景略深一档，能看出网格但不抢眼 */
  background: var(--c-border);
}

/*
 * 六档颜色：0 = 空白，1–5 由浅到深。
 *
 * 具体色值都在 styles.css 的 `--c-heat-*` 里，深浅主题各一套 ——
 * 组件内不写死颜色（见 styles.css 顶部的主题约定）。
 */
.heatmap__cell--lv0 {
  background: var(--c-border);
}
.heatmap__cell--lv1 {
  background: var(--c-heat-1);
}
.heatmap__cell--lv2 {
  background: var(--c-heat-2);
}
.heatmap__cell--lv3 {
  background: var(--c-heat-3);
}
.heatmap__cell--lv4 {
  background: var(--c-heat-4);
}
.heatmap__cell--lv5 {
  background: var(--c-heat-5);
}

/* 半年前后对齐出来的那几天：只占位，不上色也不显示提示 */
.heatmap__cell--stub {
  background: transparent;
}

/*
 * 还没到的日期：留形状但压到最淡。
 *
 * 不能设成 transparent —— 那样 12 月只会画到今天（12/13），
 * 后面的格子整片消失，看起来像「这个月的格子没画全」。
 * 用「边框色 + 虚线描边」：轮廓还在，但和「练过但 0 次」能区分开。
 */
.heatmap__cell--future {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--c-border);
  opacity: 0.55;
}

/*
 * 今天加一圈描边，定位「我现在在哪」。
 *
 * 描边放在**外面**（0 0 0 而不是 inset），否则会吃掉格子本身的颜色面积：
 * 一格 10px 里扣掉 1.5px 内描边，绿色只剩中心一小块，看着反而更淡。
 */
.heatmap__cell--today {
  box-shadow: 0 0 0 1.5px var(--c-primary);
}

.heatmap__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 9px;
}
.heatmap__hint {
  font-size: 12px;
  color: var(--c-text-3);
}
.heatmap__legend {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: var(--c-text-3);
}
.heatmap__legend i {
  display: block;
  width: 11px;
  height: 11px;
  aspect-ratio: auto;
  flex-shrink: 0;
}
</style>
