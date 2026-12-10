/**
 * V4.11.0 · B5 跨域闭环、内容浮层与验收账本回归分片（B5-01 ~ B5-06）
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.11.0 · B5 · 跨域闭环与验收账本】')

const GP_CSS = read('/newtab/components/GlobalPopups.css')
const OVERLAY_CSS = read('/content/overlay-styles.ts')
const REPO_ROOT = path.resolve(SCRIPTS_DIR, '..', '..')

check('V411-B5-1 ★全局检索与采集弹窗接入工作令牌、统一焦点环与减弱动效', () => {
  if (!GP_CSS) return false
  return GP_CSS.includes('--work-panel-radius')
    && GP_CSS.includes('var(--on-accent)')
    && GP_CSS.includes('--focus-ring')
    && GP_CSS.includes('prefers-reduced-motion: reduce')
})

check('V411-B5-2 ★网页侧内容浮层保持 Shadow DOM 轻量边界，补齐焦点环与减弱动效', () => {
  if (!OVERLAY_CSS) return false
  return !OVERLAY_CSS.includes('shared/ai')
    && OVERLAY_CSS.includes(':focus-visible')
    && OVERLAY_CSS.includes('prefers-reduced-motion: reduce')
})

check('V411-B5-3 ★本轮 UI 改版基线验收记录与功能保真矩阵文档在位', () => {
  const rec = path.join(REPO_ROOT, 'docs', 'UI改版_基线与验收记录_20261210.md')
  const mat = path.join(REPO_ROOT, 'docs', 'UI改版_功能保真矩阵_20261210.md')
  return fs.existsSync(rec) && fs.existsSync(mat)
})
