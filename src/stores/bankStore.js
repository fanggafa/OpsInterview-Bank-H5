import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { fetchAllSharded, fetchIndex, hydrateAnswers, DataError } from '@/api/dataService'

/**
 * 题库数据 + 加载态（loading / error / empty 三态）。
 * 全局唯一数据源，页面不直接 fetch。
 */
export const useBankStore = defineStore('bank', () => {
  /** @type {import('vue').Ref<Array>} */
  const questions = ref([])
  const loading = ref(false)
  const error = ref('')

  /** ref 只加载一次成功的 Promise，避免并发重复请求 */
  let inflight = null

  /** 是否已按「全量含答案」加载过（决定 load() 能否直接复用缓存） */
  let fullLoaded = false

  const total = computed(() => questions.value.length)
  const isEmpty = computed(() => !loading.value && !error.value && questions.value.length === 0)

  /** id -> question 的索引 */
  const questionMap = computed(() => {
    const map = new Map()
    questions.value.forEach((q) => map.set(q.id, q))
    return map
  })

  /**
   * 写入串行化：所有对 `questions` 的「读-改-写」都排队执行。
   *
   * ## 为什么必须有（2026-12 实测的丢更新）
   *
   * 渐进式补答案会让**多个分类同时在路上**：当前题一片、预热下一题一片、
   * 用户跳题时 `watch(current)` 又补一片。而 `hydrateAnswers()` 是拿
   * **调用那一刻的 `questions` 快照**去合并的 —— 它 await 网络期间
   * 别人可能已经写回过一次。
   *
   * 早先的写法是直接 `questions.value = merged`（整体覆盖），于是：
   * 先完成的 Redis 被后完成的 MySQL 那次「旧快照」抹掉，选项倒退回
   * 「正在加载选项…」。用户看到的是**已经加载出来的东西又消失**，
   * 比单纯慢更难解释。
   *
   * 实测输出（两个分类并发，Redis 先回、MySQL 后回）：
   * `Redis 最终: 丢失 | MySQL 最终: 还在`
   *
   * 修法两层：
   * 1. 网络请求**不进锁**（`await hydrateAnswers` 在锁外），避免把
   *    6.29 MB 的下载串行化 —— 那会从「丢更新」变成「全都慢」
   * 2. 只有「把结果合并进 `questions`」这一步进锁，且以**当前**数组为基准
   */
  let writeChain = Promise.resolve()

  /**
   * 排队执行一次写入。
   *
   * `then(task, task)` 的第二个参数是不能省的：前一次写入失败（例如某个
   * 分片 404）不该把后续所有写入一起卡死 —— 队列必须能继续走。
   * 失败仍然抛给各自的调用方，由页面自己决定怎么提示。
   */
  function serialize(task) {
    const run = writeChain.then(task, task)
    writeChain = run.then(
      () => {},
      () => {}
    )
    return run
  }

  /**
   * 把 `merged` 里**新补到的答案**合并进当前数组，绝不降级。
   *
   * 基准是「写入这一刻的 `questions.value`」，不是 `merged` 出发时的快照 ——
   * 这正是修掉丢更新的关键：别人的成果不会被这次覆盖。
   *
   * 「不降级」的具体规则：当前题**已经有答案**就保留当前对象。因为
   * `merged` 可能来自一个更早的快照（那时这题还没补上），用它覆盖等于回退。
   */
  function mergeInto(merged) {
    if (!merged || !merged.length) return
    const byId = new Map(merged.map((q) => [q.id, q]))
    let changed = false
    const next = questions.value.map((cur) => {
      const fresh = byId.get(cur.id)
      // 这次没补到它，或者补到了但没答案 → 保持原样
      if (!fresh || fresh.answer === undefined) return cur
      // 当前已经有答案 → 不降级（可能来自更晚完成的那次请求）
      if (cur.answer !== undefined) return cur
      changed = true
      return fresh
    })
    if (changed) questions.value = next
  }

  /**
   * 重新判定「是否真的全量了」。
   *
   * 为什么不能一补完就置 true：`hydrateAnswers()` 对拿不到答案的行是
   * **静默跳过**的（`if (!ans) return row`），分片失败/超时都会留下空洞。
   * 早先无条件 `fullLoaded = true`，导致那些题此后**永远补不回来** ——
   * 因为所有补答案入口都会被 `if (fullLoaded) return` 直接挡掉。
   */
  function syncFullLoaded() {
    fullLoaded = questions.value.length > 0 && questions.value.every((q) => q.answer !== undefined)
  }

  /** 某分类在索引里的题是否都已带答案（空数组算「已就绪」，不必发请求） */
  function categoryReady(category) {
    const rows = questions.value.filter((q) => q.category === category)
    return rows.every((q) => q.answer !== undefined)
  }

  /**
   * 从一道已补全的题里取出「索引行没有」的那些字段。
   *
   * 用在 `loadIndex()` 用新索引行覆盖旧数组时：索引只有 6 个摘要字段，
   * 答案/解析/选项/标签都在分片里。直接整体替换会把已补好的答案抹掉，
   * 所以要把这些字段搬过去。
   */
  function answerFieldsOf(q) {
    const out = { answer: q.answer }
    if (q.explanation !== undefined) out.explanation = q.explanation
    if (q.options !== undefined) out.options = q.options
    if (q.tags !== undefined) out.tags = q.tags
    return out
  }

  /**
   * 加载**全部题目**（含答案）。
   *
   * 现在内部走分片路径（索引 + 全部分片），不再请求单文件 questions.json ——
   * 后者已从部署产物中剔除（只有 4.3 MB，运行时用不到）。
   * 返回值语义不变：完整题目数组，元素含 answer/explanation/options。
   */
  async function load(force = false) {
    if (inflight && !force) return inflight
    if (!force && questions.value.length && fullLoaded) return questions.value

    loading.value = true
    error.value = ''

    inflight = fetchAllSharded({ force })
      .then((data) =>
        serialize(() => {
          questions.value = data
          fullLoaded = true
          indexLoaded.value = true
          noteSuccess()
          return data
        })
      )
      .catch((err) => {
        error.value = err instanceof DataError ? err.message : '题库加载失败，请稍后重试'
        noteFailure(err)
        throw err
      })
      .finally(() => {
        loading.value = false
        inflight = null
      })

    return inflight
  }

  /**
   * 只加载列表页索引（不含答案）。
   *
   * 用于列表/筛选/统计这类「只读摘要字段」的页面：体积约为全量的 8%
   * （gzip 121 KB vs 1455 KB）。
   *
   * 注意：走这条路径后 `questions` 里的元素**没有 answer/explanation/options**。
   * 需要答案的页面（QuestionView / PracticeView）必须调 load()（或 hydrateCategory），
   * 不能只依赖本方法。
   */
  const indexLoaded = ref(false)
  let indexInflight = null

  async function loadIndex(force = false) {
    if (indexInflight && !force) return indexInflight
    if (!force && indexLoaded.value && questions.value.length) return questions.value
    // 已经全量加载过，直接复用（全量是索引的超集）
    if (!force && fullLoaded) return questions.value
    // 内存里已经有数据（例如测试直接注入、或别处已经加载过）→ 不再重复请求
    if (!force && questions.value.length) return questions.value

    loading.value = true
    error.value = ''

    indexInflight = fetchIndex({ force })
      .then((rows) =>
        serialize(() => {
          /**
           * 索引行**不带答案**。如果此前已经补过某些分类，直接用索引整体替换
           * 会把答案全部抹掉 —— 所以这里按 id 保留已有的答案字段。
           */
          const prev = new Map(questions.value.map((q) => [q.id, q]))
          questions.value = rows.map((row) => {
            const old = prev.get(row.id)
            return old && old.answer !== undefined ? { ...row, ...answerFieldsOf(old) } : row
          })
          indexLoaded.value = true
          noteSuccess()
          return questions.value
        })
      )
      .catch((err) => {
        error.value = err instanceof DataError ? err.message : '题库加载失败，请稍后重试'
        noteFailure(err)
        throw err
      })
      .finally(() => {
        loading.value = false
        indexInflight = null
      })

    return indexInflight
  }

  /**
   * 为**指定分类**补齐答案（只拉该分类的分片）。
   *
   * 场景：用户从列表进到某分类的题目详情/刷题时，只补这个分类的答案即可，
   * 不用下载全部分片。
   *
   * ## 空字符串不再是「全部分类」（2026-12 变更）
   *
   * 早先这个参数默认 `''`，语义是「补齐全部分类」= 拉 28 个分片 / 6.29 MB。
   * 而差别**在调用点完全看不出来**：`hydrateCategory(category || '')` 里
   * 那个 `|| ''` 一旦命中空值，代价从 220 KB 跳到 6.29 MB —— 这正是
   * 「进入刷题模式白屏一会」的成因，它已经两次造成加载事故。
   *
   * 现在整库加载走显式的 `hydrateAll()`。传空串直接抛错，让误用在开发期
   * 就暴露，而不是在生产环境变成一次静默的 6 MB 下载。
   *
   * @param {string} category 分类名（**必须是真实分类**）
   */
  async function hydrateCategory(category) {
    if (!category) {
      throw new Error('hydrateCategory() 需要明确的分类名；整库加载请用 hydrateAll()')
    }
    if (categoryReady(category)) return questions.value
    // 需要先有索引行
    if (!questions.value.length) await loadIndex()

    // 网络请求在锁外：分类之间保持并行，只把「写回」排队
    const merged = await hydrateAnswers(questions.value, category)
    return serialize(() => {
      mergeInto(merged)
      syncFullLoaded()
      return questions.value
    })
  }

  /**
   * 补齐**全部**分类的答案（28 个分片，约 6.29 MB）。
   *
   * 这个入口很贵，只在「确实需要跨分类的完整答案」时才用：
   * 复习赛（题池跨分类）、以及数据不干净时的兜底。
   *
   * 默认拒绝执行，除非调用方显式传 `{ force: true }` —— 目的是让每一处
   * 全库下载都在代码里可见，而不是靠某个 `|| ''` 悄悄发生。
   */
  async function hydrateAll({ force = false } = {}) {
    if (!force) {
      throw new Error('hydrateAll() 会下载全部 28 个分片（约 6.29 MB），请显式传 { force: true }')
    }
    if (!questions.value.length) await loadIndex()
    if (questions.value.every((q) => q.answer !== undefined)) {
      fullLoaded = true
      return questions.value
    }

    const merged = await hydrateAnswers(questions.value, '')
    return serialize(() => {
      mergeInto(merged)
      // 这里是「真的全量」的唯一入口，但仍然按实际结果判定 ——
      // 分片失败会留空洞，那就不算全量，后续还能再补
      syncFullLoaded()
      return questions.value
    })
  }

  /**
   * 重试退避状态。
   *
   * 为什么要退避：错误态里有「重试」按钮，用户可能连点；若再接入自动重试，
   * 一瞬间会打出几十个请求。退避让「连续失败」的间隔指数增长，
   * 并把「下次可重试的时间」暴露给界面，按钮在冷却期内可置灰。
   */
  const retryAttempt = ref(0)
  const retryAfterMs = ref(0)

  /** 退避间隔：1s → 2s → 4s → 8s，封顶 15s（与请求超时同量级） */
  const BACKOFF_BASE_MS = 1000
  const BACKOFF_MAX_MS = 15000

  function computeBackoff(n) {
    return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, n - 1), BACKOFF_MAX_MS)
  }

  /**
   * 冷却倒计时。
   *
   * ## 为什么必须有这个定时器（2026-12 修的真实缺陷）
   *
   * 早先 `retryAfterMs` 只在 `noteSuccess()` 里被清零 —— **没有任何东西
   * 会把它倒计时到 0**。而界面上的重试按钮是
   * `:action-disabled="bank.inCooldown"`，于是：
   *
   * 1. 用户断网进页面 → 加载失败 → `retryAfterMs` 置为 1000
   * 2. 界面显示「重试过于频繁，请 1 秒后再试」，按钮变灰
   * 3. 用户等了一分钟，网络也回来了 —— 按钮**仍然是灰的**
   *
   * 因为要清零只能靠一次成功的加载，而成功加载只能靠点这个灰按钮。
   * 断网恢复的场景就此死锁：文案承诺「1 秒后再试」，实际永远不可试。
   *
   * 现在用 deadline + 定时器让它真的倒计时，冷却期一过 `inCooldown`
   * 自动变假，按钮自己恢复可点。
   */
  let cooldownTimer = null

  function stopCooldownTimer() {
    if (cooldownTimer !== null) {
      clearInterval(cooldownTimer)
      cooldownTimer = null
    }
  }

  /** 启动一次冷却：`ms` 毫秒后自动解除，期间 `retryAfterMs` 逐步递减 */
  function startCooldown(ms) {
    stopCooldownTimer()
    retryAfterMs.value = ms
    if (ms <= 0) return

    const deadline = Date.now() + ms
    /**
     * 用 250ms 的步长而不是整整一秒：文案里的「请 N 秒后再试」是按
     * `retryAfterMs` 向上取整算的，步长太粗会让倒计时跳字、且解除得偏晚。
     */
    cooldownTimer = setInterval(() => {
      const left = deadline - Date.now()
      if (left > 0) {
        retryAfterMs.value = left
        return
      }
      stopCooldownTimer()
      retryAfterMs.value = 0
    }, 250)
  }

  /** 记一次失败，返回该错误是否可重试 */
  function noteFailure(err) {
    retryAttempt.value += 1
    const retryable = err instanceof DataError ? err.retryable !== false : true
    // 不可重试类错误（格式解析失败 / 4xx）不设冷却 —— 冷却也没用，不如直接告诉用户没法重试
    startCooldown(retryable ? computeBackoff(retryAttempt.value) : 0)
    return retryable
  }

  /** 成功即清零退避 */
  function noteSuccess() {
    retryAttempt.value = 0
    stopCooldownTimer()
    retryAfterMs.value = 0
  }

  /** 当前是否在退避冷却中 */
  const inCooldown = computed(() => retryAfterMs.value > 0)

  /**
   * 是否还值得再点重试。
   *
   * 没有错误 → 无所谓（true）；有错误时，只有「可重试类错误」才返回 true ——
   * 由 noteFailure 决定：不可重试的错误（数据格式坏了 / 4xx）不设冷却，
   * 这时 retryAfterMs 为 0，说明点了也没用。
   */
  const canRetry = computed(() => {
    if (!error.value) return true
    return retryAfterMs.value > 0
  })

  /** 加载失败后的重试（全量含答案） */
  function retry() {
    return load(true)
  }

  /** 列表页重试：仍然走索引路径（不因为重试就把全量拉下来） */
  function retryIndex() {
    return loadIndex(true)
  }

  function getById(id) {
    const numeric = Number(id)
    return questionMap.value.get(numeric) || null
  }

  return {
    questions,
    loading,
    error,
    total,
    isEmpty,
    questionMap,
    load,
    loadIndex,
    hydrateCategory,
    hydrateAll,
    indexLoaded,
    retry,
    retryIndex,
    getById,
    // 重试退避：界面据此在冷却期内置灰「重试」按钮
    retryAttempt,
    retryAfterMs,
    inCooldown,
    canRetry,
  }
})
