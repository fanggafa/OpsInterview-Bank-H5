<script setup>
import { computed, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { PROFILE_LIMITS, PROFILE_DEFAULTS, useProfileStore } from '@/stores/profileStore'

/**
 * 个人资料：编辑卡片上的名称、格言、微信、QQ、邮箱、仓库链接。
 * 对外统称「个人资料」—— 不写「格言 / 链接 / 邮箱」这类枚举，
 * 字段一多就必然漏，也不利于以后加字段。
 *
 * ## 为什么单独一页而不是塞进 /settings
 *
 * 设置页管的是「应用怎么工作」（主题、默认题型、清空数据）；
 * 这里管的是「我是谁」。两类东西混在一起，用户想改个格言要在一堆
 * 开关里找，而想找「清空数据」的人又会被格言输入框挡一下。
 *
 * ## 保存时机：失焦即存，不需要「保存」按钮
 *
 * 这类单行文本没有「填错要回滚」的场景 —— 存的是显示文案，
 * 不是要提交审核的东西。加个保存按钮只会让人怀疑「我改了到底生效没有」。
 * 所以 `@blur` 就落盘，底部再给一行「已保存」的状态提示，让人放心。
 */

const profile = useProfileStore()

/**
 * 每格一个草稿：失焦时提交。**只有名称会在提交后回填**（它留空会落回默认名），
 * 其余三格留空就是留空 —— 删了就删了，回填等于跟用户较劲。
 */
const draft = ref({
  name: profile.name,
  motto: profile.motto,
  wechat: profile.wechat,
  qq: profile.qq,
  email: profile.email,
  repo: profile.repo,
})

/** 刚保存过哪一格（用于「已保存」提示），null 表示没在提示 */
const savedField = ref(null)
let savedTimer = null

/**
 * 占位符：**有默认值的写「默认：xxx」，没有的写「选填」**。
 *
 * 这是个**必须**的改造：早先 placeholder 直接写默认值本身，
 * 于是输入框空着、却显示着一整句「独学而无友，则孤陋而寡闻」，
 * 用户以为这格已经填好了，回到卡片发现那一行不见了 —— 看着像 bug，
 * 其实是这格根本没值。既然「空 = 不显示」是既定语义，
 * 输入框就不能把「建议值」画得像「已有值」。
 *
 * 2026-12 微信 / QQ / 邮箱的默认值改成空串之后，这里还多了一层：
 * 不能再无脑拼「默认：${DEFAULTS}` —— 默认值是空的，占位符就成了
 * 光秃秃一个「默认：」，看着像渲染漏了。没有默认值的格改说「选填」。
 */
function placeholderOf(key) {
  const def = PROFILE_DEFAULTS[key]
  return def ? `默认：${def}` : '选填，留空则不显示'
}

/**
 * 字段顺序**与卡片上的显示顺序一致**：格言 → 微信 → QQ → 邮箱 → 仓库。
 *
 * 这点一致性不是强迫症：用户在这里改一格、回卡片找它，靠的是「同一个位置」。
 * 资料页按「名称、格言、微信、QQ、邮箱、仓库」排，卡片也照这个序 ——
 * 于是「我在第三格改的东西就出现在卡片第三行」，不用重新找。
 */
const FIELDS = [
  {
    key: 'name',
    label: '名称',
    hint: '显示在头像右边，建议用昵称；留空会回到默认名',
    placeholder: placeholderOf('name'),
    type: 'text',
  },
  {
    key: 'motto',
    label: '格言',
    hint: '个人卡上那一行座右铭；留空则卡片不显示这一行',
    placeholder: placeholderOf('motto'),
    type: 'text',
  },
  {
    key: 'wechat',
    label: '微信',
    hint: '卡片上显示为「微信 你的号」；留空则不显示这一行',
    placeholder: placeholderOf('wechat'),
    type: 'text',
  },
  {
    key: 'qq',
    label: 'QQ',
    hint: '卡片上显示为「QQ 你的号」；留空则不显示这一行',
    placeholder: placeholderOf('qq'),
    type: 'text',
  },
  {
    key: 'email',
    label: '邮箱',
    hint: '点卡片上那行会唤起邮件客户端；留空则不显示这一行',
    placeholder: placeholderOf('email'),
    type: 'email',
  },
  {
    key: 'repo',
    label: '仓库链接',
    hint: '点卡片上那行会新窗口打开；留空则不显示这一行',
    placeholder: placeholderOf('repo'),
    type: 'url',
  },
]

/** 每格的字符上限，用于 maxlength 与右下角计数 */
const limitOf = (key) => PROFILE_LIMITS[key === 'repo' ? 'link' : key] ?? 200

function onSave(key) {
  profile.setField(key, draft.value[key])
  // 只同步「名称」：它留空会落回默认名，输入框得跟着显示，
  // 否则看着像没生效。其余三格留空就是留空（卡片上不显示该行），
  // 不能回填 —— 删了就删了，回填等于跟用户较劲。
  if (key === 'name') draft.value[key] = profile[key]
  savedField.value = key
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    savedField.value = null
  }, 1800)
}

/** 「恢复默认」：需二次确认，否则手滑一下格言就没了 */
const confirmingReset = ref(false)

/** 恢复到的目标：'default' 填回作者资料，'empty' 全部清空 */
function applyPreset(preset) {
  if (preset === 'empty') profile.clear()
  else profile.reset()
  draft.value = {
    name: profile.name,
    motto: profile.motto,
    wechat: profile.wechat,
    qq: profile.qq,
    email: profile.email,
    repo: profile.repo,
  }
  savedField.value = 'all'
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    savedField.value = null
  }, 1800)
}

function onReset() {
  if (!confirmingReset.value) {
    confirmingReset.value = true
    return
  }
  applyPreset('default')
  confirmingReset.value = false
}

/** 「清空资料」：同样两步确认 —— 这是真的删，比恢复默认可逆性更差 */
const confirmingClear = ref(false)

function onClear() {
  if (!confirmingClear.value) {
    confirmingClear.value = true
    return
  }
  applyPreset('empty')
  confirmingClear.value = false
}

/** 邮箱格式提示：仅在填了但不合法时提示，空着不算错（空着就是不显示） */
const emailLooksWrong = computed(() => {
  const v = draft.value.email.trim()
  return v.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
})
</script>

<template>
  <div class="page">
    <AppHeader title="个人资料" back-to="/me" />

    <!--
      说明段：这一页改的东西**只存在本机浏览器**。
      不写清楚的话，用户会以为资料会同步到某个账号 ——
      本项目没有后端，所有数据都在 localStorage 里。
    -->
    <p class="hint">
      这几项显示在「我的」个人卡上，只保存在本机浏览器，不会上传到任何服务器。
      除名称外，输入框留空则该行不显示在卡片上（名称留空会回到默认名）。
    </p>

    <!--
      卡片信息全空时给一句提示 —— 否则用户进这一页看到六个输入框都空着，
      回卡片也看不到任何信息，会以为是坏了。顺带把「一键恢复」放在手边。
    -->
    <p v-if="profile.isEmpty" class="hint hint--empty">
      目前卡片上只有名称和状态行。点下面的「恢复默认资料」可以填回作者的格言 / 仓库。
    </p>

    <div class="fields">
      <label v-for="f in FIELDS" :key="f.key" class="field">
        <span class="field__label">
          {{ f.label }}
          <span v-if="savedField === f.key || savedField === 'all'" class="field__saved">
            已保存
          </span>
          <!--
            每格都标出「卡片上显示 / 隐藏」的实际后果。
            placeholder 里那句「默认：…」只是**建议值**，不是已填的内容；
            不把这件事标出来，用户会盯着占位符以为资料还在，回卡片却发现没有。
          -->
          <span v-else class="field__state" :class="{ 'field__state--off': !draft[f.key].trim() }">
            {{ draft[f.key].trim() ? '卡片上显示' : '卡片上隐藏' }}
          </span>
        </span>
        <input
          v-model="draft[f.key]"
          class="field__input"
          :type="f.type"
          :placeholder="f.placeholder"
          :maxlength="limitOf(f.key)"
          :aria-label="f.label"
          @blur="onSave(f.key)"
          @keyup.enter="$event.target.blur()"
        />
        <span class="field__foot">
          <span class="field__hint">{{ f.hint }}</span>
          <span class="field__count">{{ draft[f.key].length }} / {{ limitOf(f.key) }}</span>
        </span>
        <span v-if="f.key === 'email' && emailLooksWrong" class="field__warn">
          这个邮箱看着不完整，卡片上的 mailto 可能点不开
        </span>
      </label>
    </div>

    <!--
      两个出口，都两步确认（第二次点击才真的执行）。
      恢复默认是「填回作者资料」，清空是「真的删」——
      后者可逆性更差，所以放在下面、默认按钮样式更弱。
    -->
    <div class="actions">
      <button class="action" type="button" @click="onReset">
        {{ confirmingReset ? '再点一次确认恢复默认' : '恢复默认资料' }}
      </button>
      <button class="action action--danger" type="button" @click="onClear">
        {{ confirmingClear ? '再点一次确认清空' : '清空资料' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.hint {
  margin: 8px 0 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text-2);
}
.fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
/*
 * 每格是一个 `<label>`：点标题也能聚焦输入框，手机上少一次瞄准。
 * 之所以用 label 而不是 div + for/id —— 四格的 id 要手写四个且不能撞，
 * 包一层更省事，也天然把「标题 + 输入 + 提示」绑成一组。
 */
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field__label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
}
/* 已保存提示：不占位、不推动布局，所以只做淡入淡出的小字 */
.field__saved {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--c-primary);
}
/*
 * 「卡片上显示 / 隐藏」：贴在标题右侧，与「已保存」同一个位置、同一字号。
 * 隐藏态用更淡的颜色 —— 这是常态说明，不是警告。
 */
.field__state {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--c-text-3);
}
.field__state--off {
  color: var(--c-text-3);
  opacity: 0.75;
}
/*
 * 空资料提示：用暖色底 + 边框让它比普通说明段更显眼 ——
 * 这是「你的卡片现在几乎是空的」这个事实，不是又一段用户不看的说明。
 */
.hint--empty {
  padding: 9px 11px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--c-warning) 28%, transparent);
  color: var(--c-text-2);
}
.field__input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  background: var(--glass-bg);
  box-shadow: inset 0 1px 0 var(--glass-highlight);
  color: var(--c-text);
  font-size: 14px;
  font-family: inherit;
  /* 输入框也要跟着主题走：深色下默认白底会刺眼 */
  transition: border-color 0.15s;
}
.field__input:focus {
  outline: none;
  border-color: var(--c-primary);
}
.field__foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.field__hint {
  font-size: 11.5px;
  color: var(--c-text-3);
}
/* 计数贴右：四格的提示文字长短不一，计数贴右才成一条竖线 */
.field__count {
  flex-shrink: 0;
  font-size: 11.5px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}
.field__warn {
  font-size: 11.5px;
  color: var(--c-danger);
}
.actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 22px;
}
.action {
  width: 100%;
  padding: 11px;
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow), inset 0 1px 0 var(--glass-highlight);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  color: var(--c-text-2);
  font-size: 13.5px;
  font-family: inherit;
}
.action:active {
  background: var(--glass-bg-strong);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .field__input,
  .action {
    background: var(--c-card);
  }
}
/*
 * 「清空资料」用危险色描边而不是填充：这是个不可逆动作，
 * 但要让它看起来仍是次要按钮 —— 填成整块红会让整页最显眼的东西
 * 变成「删掉一切」，正常用户是来改格言的。
 */
.action--danger {
  color: var(--c-danger);
  border-color: color-mix(in srgb, var(--c-danger) 35%, var(--c-border));
}
</style>
