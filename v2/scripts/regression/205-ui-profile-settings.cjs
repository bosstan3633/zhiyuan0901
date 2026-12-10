/**
 * V4.11.0 · B4 画像与设置回归分片（B4-01 ~ B4-04）
 */
const { check, read } = require('./helpers.cjs')

console.log('【V4.11.0 · B4 · 画像与设置】')

const PI_CSS = read('/newtab/views/ProfileInsights.css')
const GS_CSS = read('/newtab/views/settings/GlobalSettings.css')

check('V411-B4-1 ★画像洞察守住 1440 + --page-gutter 骨架，工作卡接入工作令牌与统一焦点环', () => {
  if (!PI_CSS) return false
  return PI_CSS.includes('max-width: 1440px')
    && PI_CSS.includes('var(--page-gutter)')
    && PI_CSS.includes('--work-panel-radius')
    && PI_CSS.includes('var(--on-accent)')
    && PI_CSS.includes('--focus-ring')
})

check('V411-B4-2 ★全局设置守住 1440 + --page-gutter 骨架，侧栏接入工作令牌与统一焦点环', () => {
  if (!GS_CSS) return false
  return GS_CSS.includes('1440px')
    && GS_CSS.includes('var(--page-gutter)')
    && GS_CSS.includes('--work-panel-radius')
    && GS_CSS.includes('var(--on-accent)')
    && GS_CSS.includes('--focus-ring')
})
