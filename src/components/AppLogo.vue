<script setup>
/**
 * 应用标志 —— 首页标题左侧的图标。
 *
 * ## 为什么是「三条横杠」
 *
 * 这就是应用自己的图标（`public/favicon.svg` / `icon-192.png` 是同一形状），
 * 一个蓝色圆角方块里三条递减的横杠。放它而不是新画一个，
 * 是为了让**首页和手机桌面上的图标是同一个东西** —— 用户从桌面点进来，
 * 一眼就能对上。
 *
 * ## 为什么另做一个白色版，而不是直接引用 favicon.svg
 *
 * favicon 是「蓝底 + 白杠」，而首页 hero 本身就是蓝色渐变。
 * 蓝底叠蓝底，图标边界消失、只剩几道白杠浮着，看起来像渲染错误。
 *
 * 参考图（DeepSeek 的 logo + HARNESS 徽标）给的思路是：**图标纯白**，
 * 靠白色与蓝底的高对比把形状立住。所以这里只保留三条横杠，
 * 用 `currentColor` 上色、由外层 `color: #fff` 决定，深浅主题都不需要改。
 *
 * ## 尺寸与无障碍
 *
 * 图标是纯装饰 —— 紧挨着的 `<h1>` 已经写着「运维面试题库」，
 * 再给个 aria-label 会让读屏器把标题念两遍。因此 `aria-hidden="true"`。
 */
</script>

<template>
  <svg
    class="logo"
    viewBox="0 0 100 100"
    aria-hidden="true"
    fill="none"
  >
    <rect x="14" y="26" width="72" height="11" rx="5.5" fill="currentColor" />
    <rect x="14" y="44.5" width="72" height="11" rx="5.5" fill="currentColor" opacity=".62" />
    <rect x="14" y="63" width="46" height="11" rx="5.5" fill="currentColor" />
  </svg>
</template>

<style scoped>
.logo {
  /* 与 20px 标题的视觉重量相称：太高会抢标题，太矮像个标点 */
  width: 21px;
  height: 21px;
  flex-shrink: 0;
  color: #fff;
  /* 图标是纯白实心块，给它一点点投影，避免贴在亮蓝渐变上发糊 */
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.18));
}
</style>
