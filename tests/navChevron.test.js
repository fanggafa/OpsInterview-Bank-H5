import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import NavChevron from '@/components/NavChevron.vue'

/**
 * `NavChevron` 是**列表行尾箭头的唯一写法**。
 *
 * 用户原话：「我的收藏和错题本这个箭头都很丑，复用一个好看的，修一下」。
 *
 * 背景：同一个「能点进去」的指示，项目里曾经有三套画法 ——
 * 首页入口卡是 24px 淡色圆底 + 主色 chevron（好看的那套），
 * 收藏 / 错题本 / 岗位方向是 16~18px 的裸灰线。灰线在深色卡片上
 * 几乎看不见，也不像可点，和「可以进去」的语义正好相反。
 *
 * 这个文件做两件事：
 * 1. 守住组件自己的契约（圆底 + 主色 + aria-hidden）；
 * 2. **扫全仓**，确保没有第四套箭头被重新手写出来。
 *    没有这一条，下一个人很容易在某个新页面里再抄一遍 `<svg ... M9 6l6 6-6 6>`。
 */
describe('NavChevron · 契约', () => {
  it('渲染成圆底 + 主色，且对读屏隐藏', () => {
    const wrapper = mount(NavChevron)
    const el = wrapper.find('.nav-chev')
    expect(el.exists()).toBe(true)
    // 纯装饰：整行本身可点，读屏念行标题就够了
    expect(el.attributes('aria-hidden')).toBe('true')
  })

  it('默认 24px 圆、15px 图标；size 可覆盖且图标跟着放大', () => {
    const def = mount(NavChevron)
    expect(def.find('.nav-chev').attributes('style')).toContain('width: 24px')
    expect(def.find('svg').attributes('width')).toBe('15')

    const big = mount(NavChevron, { props: { size: 32 } })
    expect(big.find('.nav-chev').attributes('style')).toContain('width: 32px')
    // 62.5% 系数：32 → 20
    expect(big.find('svg').attributes('width')).toBe('20')
  })

  it('样式用淡色圆底 + 主色线，不是灰色', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/NavChevron.vue'), 'utf8')
    const i = src.indexOf('.nav-chev {')
    const css = src.slice(i, src.indexOf('}', i))
    expect(css).toContain('border-radius: 50%')
    expect(css).toContain('var(--c-primary-weak)')
    expect(css).toContain('var(--c-primary)')
    // 灰箭头表达的是「不可用」，这里要表达「可以进去」
    expect(css).not.toContain('--c-text-3')
  })
})

describe('NavChevron · 全仓唯一（不许再手写箭头）', () => {
  /** 递归收集 src 下所有 .vue 文件 */
  function vueFiles(dir) {
    const out = []
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) out.push(...vueFiles(p))
      else if (name.endsWith('.vue')) out.push(p)
    }
    return out
  }

  it('除了 NavChevron 自己，没有任何 .vue 内联这颗 chevron 的 path', () => {
    const root = resolve(__dirname, '../src')
    const offenders = vueFiles(root).filter((p) => {
      if (p.endsWith('NavChevron.vue')) return false
      const src = readFileSync(p, 'utf8')
      // 注释里提到这个 d= 是允许的（解释性说明），真正要抓的是 <path 定义
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
      return /<path[\s\S]{0,80}M9 6l6 6-6 6/.test(code)
    })
    expect(offenders, `这些文件又手写了箭头：\n${offenders.join('\n')}`).toEqual([])
  })

  it('三个入口页都确实用了 NavChevron', () => {
    for (const rel of [
      '../src/components/EntryCard.vue',
      '../src/views/FavoritesView.vue',
      '../src/views/WrongView.vue',
      '../src/views/MeView.vue',
    ]) {
      const src = readFileSync(resolve(__dirname, rel), 'utf8')
      expect(src, `${rel} 应使用 NavChevron`).toContain('<NavChevron')
      expect(src, `${rel} 应 import NavChevron`).toContain("import NavChevron from '@/components/NavChevron.vue'")
    }
  })

  it('收藏与错题本不再留 `.cat__chev` 死样式', () => {
    for (const rel of ['../src/views/FavoritesView.vue', '../src/views/WrongView.vue']) {
      const src = readFileSync(resolve(__dirname, rel), 'utf8')
      // 注释里提旧类名是允许的（讲清「为什么删掉」），要抓的是真样式/标记
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
      expect(code, `${rel} 里不应再有 .cat__chev`).not.toContain('.cat__chev')
    }
  })
})
