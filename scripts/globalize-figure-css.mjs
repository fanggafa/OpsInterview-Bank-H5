#!/usr/bin/env node
/**
 * 把 figure-base.css 从「每个图组件各自 @import」改成「全局引入一次」。
 *
 * ## 为什么必须做（异步化的连带后果）
 *
 * 379 个图组件的 `<style scoped>` 里都有一行 `@import './figure-base.css'`。
 * 同步 import 时代，Rollup 把这 379 份注入合并成**一个** `gestures-*.css`（166.8 KB），
 * 首屏加载一次，虽然冗余但「只付出一次」。
 *
 * 改成 `defineAsyncComponent` 后，每张图成了独立 chunk，它那份 scoped 样式
 * 也就跟着变成**独立的 CSS 文件** —— 实测 CSS 从 15 个变成 **394 个**，
 * PWA 预缓存条目从 44 涨到 **802**。同一个 855 字节的基础样式被复制了 379 遍。
 *
 * 把基础样式提到全局引入后：
 * - 图组件不再产出自己的 CSS（空 style 块不生成 chunk）→ CSS 文件数回到个位数
 * - 165 KB 重复内容消失
 * - PWA 预缓存条目大幅回落
 *
 * ## 为什么可以全局化（scoped → 全局 的语义风险）
 *
 * scoped 编译成 `.fig[data-v-xxx]`，全局变成 `.fig`。风险是「别的组件的 .fig 被误伤」。
 * 已核查：`.fig` 这个类名**只出现在 figures/ 下的图组件里**（379 处全部是
 * `<figure class="fig">`），仓库其它地方没有 `.fig`，所以不存在误伤。
 *
 * ## 幂等
 *
 * 已经是全局引入（组件里没有 @import）时重跑会打印「无需改动」。
 *
 * 用法：
 *   node scripts/globalize-figure-css.mjs          # 试运行
 *   node scripts/globalize-figure-css.mjs --write  # 落盘
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = resolve(ROOT, 'src/components/figures')
const STYLES = resolve(ROOT, 'src/assets/styles.css')
const WRITE = process.argv.includes('--write')

const files = readdirSync(DIR).filter((f) => f.endsWith('.vue'))

/**
 * 匹配「整个 style 块只有一句 @import figure-base.css」。
 *
 * 只认这一种形态：一旦某个图加了自有样式，正则不匹配，脚本会跳过他并报警 ——
 * 宁可少改，也不要把别人写的样式误删。
 */
const ONLY_IMPORT = /^\s*<style scoped>\s*\n\s*@import\s+['"]\.\/figure-base\.css['"];?\s*\n\s*<\/style>\s*$/m

const changed = []
const untouched = []

for (const f of files) {
  const p = resolve(DIR, f)
  const src = readFileSync(p, 'utf8')

  if (!src.includes('figure-base.css')) {
    untouched.push(f) // 已处理过
    continue
  }
  if (!ONLY_IMPORT.test(src)) {
    untouched.push(f) // 有自有样式，不动
    continue
  }

  // 删掉整个 style 块（连同它前面的空行，避免留下两个连续空行）
  const next = src.replace(ONLY_IMPORT, '').replace(/\n{3,}$/, '\n\n')
  changed.push({ file: f, path: p, next })
}

console.log(`共 ${files.length} 个图组件：待改 ${changed.length}，跳过 ${untouched.length}`)

if (untouched.length && untouched.length < files.length) {
  console.log(`跳过（含自有样式或已处理）：${untouched.slice(0, 5).join(', ')}${untouched.length > 5 ? ' …' : ''}`)
}

if (!changed.length) {
  console.log('✓ 已是全局引入形态，无需改动')
  process.exit(0)
}

// ---- 全局引入 ----
const stylesSrc = readFileSync(STYLES, 'utf8')
const MARK = 'figures/figure-base.css'
let stylesNext = stylesSrc
if (!stylesSrc.includes(MARK)) {
  // 放在文件最前面：基础样式先声明，后面的页面样式可以覆盖它。
  // 路径注意：styles.css 位于 src/assets/，图组件在 src/components/figures/，
  // 所以要退一级 `../`（写成 `./components/...` 会让构建报 ENOENT）。
  stylesNext = `/* 插图基础样式：379 个图组件共用，全局引入一次（原先是各自 @import，异步化后会被复制 379 份） */\n@import '../components/figures/figure-base.css';\n\n${stylesSrc}`
  console.log('→ src/assets/styles.css 增加全局 @import')
} else {
  console.log('→ src/assets/styles.css 已有全局 @import')
}

if (!WRITE) {
  console.log('\n（试运行，未写盘。加 --write 落盘）')
  process.exit(0)
}

for (const c of changed) writeFileSync(c.path, c.next, 'utf8')
if (stylesNext !== stylesSrc) writeFileSync(STYLES, stylesNext, 'utf8')
console.log(`✓ 已改写 ${changed.length} 个图组件 + styles.css`)
console.log('\n注意：check-figure-sfc.mjs 原本要求「必须有 1 个 <style scoped>」，')
console.log('      这一步之后图组件没有 style 块了，该守卫需同步放宽为「0 或 1 个」。')
