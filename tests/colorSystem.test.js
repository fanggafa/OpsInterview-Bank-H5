import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CATEGORIES, CATEGORY_HUE, HUE_WHEEL } from '@/utils/constants'

/**
 * 配色体系守卫（2026-12 重做）。
 *
 * ## 背景
 *
 * 之前的颜色是「按需随手挑」，反复返工：
 * - 29 个分类挤在 14 种色相里，新增时必然撞色
 * - 维度、频率先后用过灰色，被用户两次否掉
 * - 频率跨色相（蓝/紫/蓝），高频还和「单选」撞色
 *
 * ## 现在的体系
 *
 * **分类色**：12 色环按 `CATEGORIES` 下标自动轮转，新增零决策。
 * **语义色**：各自固定，优先「同色系不同明度」。
 */

const CSS = readFileSync(resolve(__dirname, '../src/assets/styles.css'), 'utf8')

/** 取某个 CSS 变量在浅色/深色主题下的值 */
function cssVar(name) {
  const all = [...CSS.matchAll(new RegExp(`${name.replace(/-/g, '\\-')}:\\s*([^;]+);`, 'g'))].map((m) =>
    m[1].trim(),
  )
  return { light: all[0], dark: all[1] }
}

describe('配色体系 · 分类色', () => {
  it('每个分类都有色相，且都在 12 色环内', () => {
    for (const cat of CATEGORIES) {
      expect(CATEGORY_HUE[cat], `${cat} 没有分配色相`).toBeTruthy()
      expect(HUE_WHEEL, `${cat} 的色相 ${CATEGORY_HUE[cat]} 不在色环内`).toContain(CATEGORY_HUE[cat])
    }
  })

  it('色环是 12 个且不重复', () => {
    expect(HUE_WHEEL.length).toBe(12)
    expect(new Set(HUE_WHEEL).size).toBe(12)
  })

  it('相邻分类的色相一定不同（避免并排撞色）', () => {
    for (let i = 1; i < CATEGORIES.length; i++) {
      const prev = CATEGORY_HUE[CATEGORIES[i - 1]]
      const cur = CATEGORY_HUE[CATEGORIES[i]]
      expect(cur, `${CATEGORIES[i - 1]} 与 ${CATEGORIES[i]} 相邻同色`).not.toBe(prev)
    }
  })

  it('12 色环的 CSS 变量两套主题都定义了', () => {
    for (const hue of HUE_WHEEL) {
      const v = cssVar(`--hue-${hue}`)
      expect(v.light, `--hue-${hue} 浅色未定义`).toBeTruthy()
      expect(v.dark, `--hue-${hue} 深色未定义`).toBeTruthy()
    }
  })

  it('色环命名与 CSS 变量对得上（没有引用了不存在的色相）', () => {
    for (const hue of HUE_WHEEL) {
      expect(CSS, `CSS 缺少 --hue-${hue}`).toContain(`--hue-${hue}:`)
    }
  })
})

describe('配色体系 · 语义色', () => {
  it('维度不是灰色', () => {
    /**
     * 用户明确否过两次灰色（「太丑」）。维度必须有明确色相。
     */
    const v = cssVar('--c-dim')
    expect(v.light).toBeTruthy()
    expect(v.light.toLowerCase()).not.toBe('#64748b')
    expect(v.light.toLowerCase()).not.toBe('#94a3b8')
  })

  it('频率三档是橙色同色系且有区分', () => {
    /**
     * 走过的弯路：
     * - v1 单一灰蓝 → 三档一样
     * - v2 蓝灰/紫/主色蓝 → 跨色相，高频与「单选」撞
     * - v3 明度跨度太大 → 一亮一暗视觉割裂
     *
     * 现在：橙色系，明度差 < 12%
     */
    const low = cssVar('--c-freq-low')
    const mid = cssVar('--c-freq-mid')
    const high = cssVar('--c-freq-high')

    expect(low.light, '低频未定义').toBeTruthy()
    expect(mid.light, '中频未定义').toBeTruthy()
    expect(high.light, '高频未定义').toBeTruthy()

    // 三者必须各不相同
    const lightVals = [low.light, mid.light, high.light].map((x) => x.toLowerCase())
    expect(new Set(lightVals).size, '频率三档有重复值').toBe(3)

    // 都是橙色系（色相 10–45°）
    const hueOf = (hex) => {
      const r = parseInt(hex.slice(1, 3), 16) / 255
      const g = parseInt(hex.slice(3, 5), 16) / 255
      const b = parseInt(hex.slice(5, 7), 16) / 255
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const d = max - min
      if (!d) return 0
      let h
      if (max === r) h = 60 * (((g - b) / d) % 6)
      else if (max === g) h = 60 * ((b - r) / d + 2)
      else h = 60 * ((r - g) / d + 4)
      return h < 0 ? h + 360 : h
    }

    for (const [name, v] of [['低频', low.light], ['中频', mid.light], ['高频', high.light]]) {
      const h = hueOf(v)
      expect(h, `${name} ${v} 的色相 ${h.toFixed(0)}° 不在橙色范围(10–50°)`).toBeGreaterThan(10)
      expect(h).toBeLessThan(50)
    }
  })

  it('难度是绿/黄/红（用户明确要求保留）', () => {
    const easy = cssVar('--c-diff-easy').light
    const mid = cssVar('--c-diff-mid').light
    const hard = cssVar('--c-diff-hard').light
    expect(easy).toBe('#52c41a')
    expect(mid).toBe('#faad14')
    expect(hard).toBe('#f5222d')
  })

  it('难度色两套主题都定义（深色要提亮）', () => {
    for (const k of ['--c-diff-easy', '--c-diff-mid', '--c-diff-hard']) {
      const v = cssVar(k)
      expect(v.light, `${k} 浅色未定义`).toBeTruthy()
      expect(v.dark, `${k} 深色未定义`).toBeTruthy()
      expect(v.light, `${k} 深浅主题值相同（深色下可能看不清）`).not.toBe(v.dark)
    }
  })
})
