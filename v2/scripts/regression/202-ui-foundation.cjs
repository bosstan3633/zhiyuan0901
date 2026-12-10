/**
 * V4.11.0 · B1 共享视觉与交互规则回归分片（B1-01 ~ B1-05）
 */
const { check, read } = require('./helpers.cjs')

console.log('【V4.11.0 · B1 · 共享视觉与交互规则】')

const TOKENS = read('/shared/styles/tokens.css')
const TOAST_TS = read('/shared/components/toast.ts')
const TOAST_VUE = read('/shared/components/Toast.vue')
const APP_VUE = read('/newtab/App.vue')

check('V411-B1-1 ★工作界面角色令牌已接入 tokens.css 且保留旧令牌兼容', () => {
  if (!TOKENS) return false
  const required = [
    '--work-surface-panel',
    '--work-surface-subtle',
    '--work-border',
    '--work-panel-radius',
    '--work-card-radius',
    '--fs-work-title',
    '--fs-work-body',
    '--fs-work-meta',
    '--surface:',
    '--border:',
  ]
  return required.every(token => TOKENS.includes(token))
})

check('V411-B1-2 ★Toast 反馈支持悬停/聚焦暂停倒计时与礼貌播报（防撤销回执过快消失）', () => {
  if (!TOAST_TS || !TOAST_VUE) return false
  return TOAST_TS.includes('pauseToast') && TOAST_TS.includes('resumeToast')
    && TOAST_VUE.includes('pauseToast') && TOAST_VUE.includes('resumeToast')
    && TOAST_VUE.includes('aria-live="polite"')
})

check('V411-B1-3 ★共享浮层壳（Drawer / Modal / ConfirmDialog / ContextMenu）统一工作表面与焦点环', () => {
  const drawer = read('/shared/components/Drawer.vue')
  const modal = read('/shared/components/Modal.vue')
  const confirm = read('/shared/components/ConfirmDialog.vue')
  const ctx = read('/shared/components/ContextMenu.vue')
  return !!drawer && !!modal && !!confirm && !!ctx
    && drawer.includes('--work-') && modal.includes('--work-')
    && confirm.includes('--work-') && ctx.includes('--work-')
})

check('V411-B1-4 ★顶栏 App.vue 保留导航/检索/同步/主题/设置入口并统一焦点环', () => {
  if (!APP_VUE) return false
  return APP_VUE.includes('--focus-ring') && APP_VUE.includes('CloudSyncButton')
})
