/**
 * V4.11.0 · B2 调度台与五类卡池回归分片（B2-01 ~ B2-09）
 */
const { check, read } = require('./helpers.cjs')

console.log('【V4.11.0 · B2 · 调度台与卡池】')

const HOME_VUE = read('/newtab/views/CompassHome.vue')
const HOME_CSS = read('/newtab/views/CompassHome.css')
const CAL_CSS = read('/newtab/components/compass/TaskCalendarView.css')
const BOARD_VUE = read('/newtab/components/compass/TaskBoardView.vue')
const TL_VUE = read('/newtab/components/compass/CardPoolTimeline.vue')
const TOPIC_CAL = read('/newtab/components/compass/TopicCalendarView.vue')
const CURIO_WB = read('/newtab/components/compass/CuriosityWorkbench.vue')
const HRF_VUE = read('/newtab/components/compass/HomeResourceFolderGrid.vue')
const AIP_VUE = read('/newtab/components/compass/AiInsightPanel.vue')
const RDD_VUE = read('/newtab/components/ResourceDetailDrawer.vue')
const REF_VUE = read('/newtab/components/ResourceEditForm.vue')

check('V411-B2-1 ★调度台任务「视图选项 ▾」支持点外关闭、Esc 关闭与失活收口', () => {
  if (!HOME_VUE || !HOME_CSS) return false
  return HOME_VUE.includes('onDocCloseTaskOpts')
    && HOME_VUE.includes('onKeyCloseTaskOpts')
    && HOME_VUE.includes('taskWorkOptsOpen.value = false')
    && HOME_CSS.includes('--work-surface-panel')
})

check('V411-B2-2 ★任务日历 / 看板 / 时间线 / 选题日历接入工作令牌并补齐焦点环', () => {
  if (!CAL_CSS || !BOARD_VUE || !TL_VUE || !TOPIC_CAL) return false
  return CAL_CSS.includes('--work-panel-radius') && !CAL_CSS.includes('color: #fff;')
    && BOARD_VUE.includes('--work-card-radius') && !BOARD_VUE.includes('#b4553f')
    && TL_VUE.includes('--focus-ring') && TL_VUE.includes('prefers-reduced-motion')
    && TOPIC_CAL.includes('--work-panel-radius') && TOPIC_CAL.includes('--focus-ring')
})

check('V411-B2-3 ★好奇心工作台 / 首页常用夹 / AI 洞察面板消费工作令牌并守住既有边界', () => {
  if (!CURIO_WB || !HRF_VUE || !AIP_VUE) return false
  return CURIO_WB.includes('--work-card-radius') && CURIO_WB.includes('--focus-ring')
    && HRF_VUE.includes('--work-card-radius') && HRF_VUE.includes('prefers-reduced-motion')
    && AIP_VUE.includes('--work-card-radius') && AIP_VUE.includes("data-panel='aiInsight'")
})

check('V411-B2-4 ★资源详情抽屉与编辑表单保留调出计次、高度记忆与工作令牌', () => {
  if (!RDD_VUE || !REF_VUE) return false
  return RDD_VUE.includes('recordResourceOpen') && RDD_VUE.includes('var(--on-accent)')
    && REF_VUE.includes('useTaHeight') && REF_VUE.includes('--work-surface-subtle')
})
