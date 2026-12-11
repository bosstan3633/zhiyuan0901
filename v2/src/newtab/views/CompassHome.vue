<script setup lang="ts">

// R65-F7：KeepAlive 缓存实例名（App.vue router-view include）
// R49（V2.22.0）三大系统页改版：本页 = 调度台（默认首页）
// - 今日记录条（入台/移出/调出/写入记录，点击开抽屉）
// - 任务驱动单列工作面：今日三件事 + 完整任务池与月历
// - 好奇心培育已退役；好奇心入口保留在「手边的卡」页签
// ★W17-C02（2026-10-20）：本地那份「双击打开链接」小实现退役（不记调出、不分流三态、失败静默），
// 全库统一走 useResourceOpen —— 同一个动作只允许一个实现，且它返回成败供单击分流。
// ★W12-D（V3.8.16）：年度热力图从调度台退役（用户 2026-10-13 拍板——画像洞察页已全量覆盖，
// 调度台再放一份是重复），但「今日战报」要保留，故先把日详情从 Heatmap.vue 解耦出来，
// 由 TodayBattleHost 自包含承载（数据桥 + 事件日志读取 + 日详情 + 全量记录抽屉都在它里面）。
// 本页只挂一行、不直接碰事件日志（R49-3 负锚保持）。
// R172-T9（04-67 Q7）：调度画像周报浮层**已退役**（组件已物理删除，全仓零引用）——
// 四段式能力并入知源仪表盘的「复盘段」（ReviewPanel.vue），入口由本页右上角 `📈 复盘` 承担。
// 历史包袱顺带清掉：R113-N3 曾因"模板引用但从未 import"导致点按钮无任何反应，该类问题随组件退役消失。

defineOptions({ name: 'CompassHomeView' })
import { ref, computed, watch, onMounted, onUnmounted, onBeforeUnmount, onDeactivated, nextTick, shallowRef } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useCompass } from '../stores/compass'
import { uid } from '@/shared/utils'
import { visibleFields } from '@/shared/utils/fields'
import { focusRecentDays, focusWindowTotals } from '@/shared/utils/focusHistory'
import type { AiJob, AiRow } from '@/shared/ai/job'
import { AiDrawer } from '@/newtab/components/lazyAiDrawer'
import { subscribeSaveError, getLastSaveOkAt, getBytesInUse, hasUnlimitedStorage, saveDataNow } from '@/shared/storage/repository'
import type { SaveError } from '@/shared/storage/repository'
import type { TaskCard, TopicCard, Project, FocusSlot, CuriosityCard, ResourceCard } from '@/shared/models'
import { showToast } from '@/shared/components/toast'
import Icon from '@/shared/components/Icon.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import AssetBadge from '@/shared/components/AssetBadge.vue'
import NewBadge from '@/shared/components/NewBadge.vue'
import TaskDetailDrawer from '../components/compass/TaskDetailDrawer.vue'
import TaskCalendarView from '../components/compass/TaskCalendarView.vue'
import TaskBoardView from '../components/compass/TaskBoardView.vue'
import CardPoolTimeline from '../components/compass/CardPoolTimeline.vue'
import CuriosityWorkbench from '../components/compass/CuriosityWorkbench.vue'
/* V4.9.0：AI 洞察卡池面板（第五类池卡）。 */
import AiInsightPanel from '../components/compass/AiInsightPanel.vue'
import TopicManagerPanel from '../components/compass/TopicManagerPanel.vue'
import HomeResourceFolderGrid from '../components/compass/HomeResourceFolderGrid.vue'
import CompassStatusModal, { type StatusDetailKey, type StatusDetailItem } from '../components/compass/CompassStatusModal.vue'
import ProjectDetailDrawer from '../components/ProjectDetailDrawer.vue'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { recordCardOpen } from '@/shared/storage/stats'
import { hideFocusHistorySlot } from '@/shared/utils/focusCalendar'
import { weekUsageOf } from '@/shared/storage/stats'
import { useResourceOpen } from '@/newtab/composables/useResourceOpen'
import AssetPreview from '@/shared/components/AssetPreview.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import { useResizableRail } from '@/newtab/composables/useResizableRail'
import { useRailToggleShortcut } from '@/newtab/composables/useRailToggleShortcut'
import TodayBattleHost from '../components/dashboard/TodayBattleHost.vue'
import { useCompassHome, type FocusCell, type HandKind } from './useCompassHome'
const {
  router, route, store, d, allProjects,
  projectProgress, projectTasksOf, focusedProjects, isProjectStalled, isProjectDone,
  refreshWce, wceEvents, unarchivedTaskCount, taskArchiveIssue, previewOpen,
  previewUrl, previewName, closePreview, drawerRef, formatDate,
  formatFullDate, dateStr, midnightOf, todayStart, midnightTimer,
  scheduleMidnightRollover, todayDate, shiftDate, setFocusDate, focusDateValue, todayFocusList, FOCUS_LIMIT,
  focusIsHistorical, focusIsFuture, focusSlotStatusLabel, focusSlotStatusIcon, focusSlotStatusClass, focusSlotDone,
  focusFull, focusCells, focusCellAt, todayKey, localWhy,
  aiWhy, whyOpen, whyBadge, focusAiBusy, focusMoreOpen,
  whyOf, whyIsAi, focusHasRec, focusWeekTotals, ensureAutoFocus,
  refineWithAi, toggleWhy, closeWhy, onDocClickCloseWhy, reshuffleFocus,
  muteFocusToday, focusJob, openFocusReview, openCellTask, focusAllDone,
  todayTaskForSlot, pickerOpen, pickerSlot, pickerSearch,
  pickerStatus, pickerProject, openPicker, selectTaskForSlot, pickerCandidates,
  pickerCardType, pickerTopicStatus, pickerTopicStatusOptions, pickerProjectOptions,
  pickedIds, pickerDisabled, pickerTopicDisabled, selectTaskGuarded, selectTopicGuarded, removeTodaySlot,
  copyFocusToToday, copyYesterday, clearFocusSelection, exportOpen, exportFrom, exportTo,
  openExportModal, statusLabelOf, exportBusy, doExport, toggleTodayDone,
  projectName, metricName, taskStatusNameOf, taskStatusIconOf, taskStatusClassOf,
  focusCopyText, focusCopyReason, copyFocusText,
  fmtShortDate, fmtRecentTime, tFields, taskAssetsOn, onDateKey,
  gotoAnchor, onAnchorEvt, saveErr, lastOkTick, saveErrSub,
  storageTimer, storageBusy, storageOk, ERR_LABEL, storageText, timeAgo,
  onStorageClick, cloudState, cloudStatusText, cloudStatusDetail, onCloudStatusClick, focusMeta,
  readonlyProjectOpen, readonlyProjectId, openFocusProject, handTab, todayInCount,
  todayOutCount, todayOutOps, battleHost, openReview, focusDoneCount,
  mainFocus, extraFocus,
  resourceTimeTab, resourceTimeTabs, resourceTimeCards, resourceTimeEmpty,
  workBoardRef, handBoardRef, deskLayoutRef,
  liveTasks, liveTopics,
  previewTasks, previewTopics, liveCuriosities, previewCuriosities, liveResources, handNewCounts,
  hasAnyPreview, weeklyReuse, archivedCount, openTaskPreview, openTopicPreview, scheduleTopicPreview, openTopicPreviewDirect, openCurioPreview,
  openResourcePreview, openResourceLink, statusDetail, closeStatusDetail,
  statusDetailTitle, statusDetailItems, statusDetailNote, statusDetailEmpty, weekStartKeyOf,
  openStatusDetail, onStatusItemAction, curioStatusLabel, resourceKindLabel, taskDueLabel,
  focusSlotSourceLabel,
  taskWorkSearch, taskWorkProject, taskWorkStatus, taskWorkQuick, taskWorkShowDone,
  taskWorkView, taskWorkSort, taskWorkGroup,
  taskWorkProjectNames, taskWorkMetricNames, taskWorkProjectOptions, taskWorkStatusOptions, taskWorkCounts,
  taskWorkFiltered, taskWorkListGroups, taskWorkStatusMeta, openTaskWork, setTaskWorkDue, clearTaskWorkDue, toggleTaskWorkStatus, setTaskWorkStatus,
  setTopicWorkDue, clearTopicWorkDue, toggleTopicWorkStatus,
  taskAssignOpen, taskAssignId, taskAssignProject, taskAssignMetric, taskAssignTask,
  taskAssignProjects, taskAssignMetrics, openTaskAssign, changeTaskAssignProject, saveTaskAssign,
  focusTaskTarget, requestTaskFocus, replaceTaskFocus, closeTaskFocusReplace,
} = useCompassHome()

function hideHistoryFocus(date: string, slotId: string): void {
  hideFocusHistorySlot(d.value, date, slotId)
  store.persist()
}

/** V4.7.1：资源页「查看全部 / 全部」直接打开全部资源卡抽屉，不再把用户带进二级卡片池。 */
const resourceFolderGridRef = ref<InstanceType<typeof HomeResourceFolderGrid> | null>(null)
const topicManagerRef = ref<InstanceType<typeof TopicManagerPanel> | null>(null)
const taskWorkOptsOpen = ref(false)
/** V4.15.2：卡片池顶部筛选栏默认折叠，把更多纵向空间留给日历视图 */
const taskFilterOpen = ref(false)
const hasActiveTaskFilters = computed(() =>
  !!taskWorkSearch.value.trim() || !!taskWorkProject.value || taskWorkStatus.value !== 'all' || taskWorkQuick.value !== 'all'
)
/** V4.15.2：卡片池 5 Tab 首次懒挂载 + v-show 保活，切换瞬间零销毁重建 */
const visitedHandTabs = ref<Record<HandKind, boolean>>({
  task: false,
  topic: false,
  curiosity: false,
  resource: false,
  aiInsight: false,
})
watch(handTab, (tab) => {
  visitedHandTabs.value[tab] = true
}, { immediate: true })
function openAllResources(): void {
  resourceFolderGridRef.value?.openAll()
}

/* ===== R03 双栏建筑级调度台：左侧指令轨 + 右侧主舞台 ===== */
const R03_RAIL_KEY = 'zy.compassHome.r03RailCollapsed'
const R03_FOCUS_KEY = 'zy.compassHome.r03FocusCollapsed'
function readBoolPref(key: string): boolean {
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem(key) === '1'
}
const railCollapsed = ref(readBoolPref(R03_RAIL_KEY))
const focusCollapsed = ref(readBoolPref(R03_FOCUS_KEY))
const {
  railWidth: dispatchRailWidth,
  railStyle: dispatchRailStyle,
  dragging: dispatchRailDragging,
  minWidth: dispatchRailMin,
  maxWidth: dispatchRailMax,
  startDrag: startDispatchRailDrag,
  resetWidth: resetDispatchRailWidth,
  onKeydown: onDispatchRailKeydown,
} = useResizableRail({
  storageKey: 'zy.railWidth.dispatch',
  defaultWidth: 300,
  minWidth: 236,
  maxWidth: 500,
  cssVarName: '--r03-rail-w',
})
function toggleRailCollapsed(): void {
  railCollapsed.value = !railCollapsed.value
  if (typeof localStorage !== 'undefined') localStorage.setItem(R03_RAIL_KEY, railCollapsed.value ? '1' : '0')
}
useRailToggleShortcut(toggleRailCollapsed)
function toggleFocusCollapsed(): void {
  focusCollapsed.value = !focusCollapsed.value
  if (typeof localStorage !== 'undefined') localStorage.setItem(R03_FOCUS_KEY, focusCollapsed.value ? '1' : '0')
}

const railScope = ref<'unscheduled' | 'all'>('all')
const railShowDone = ref(false)
const railTopicSearch = ref('')
const railIsTopicMode = computed(() => handTab.value === 'topic')
const railProjectLabel = computed(() => (taskWorkProject.value ? projectName(taskWorkProject.value) : ''))

function railTaskDone(task: TaskCard): boolean {
  return taskStatusClassOf(task) === 'done'
}
function railTopicStatus(topic: TopicCard) {
  return pickerTopicStatusOptions.value.find(s => s.id === topic.statusId)
}
function railTopicDone(topic: TopicCard): boolean {
  return !!railTopicStatus(topic)?.terminal
}
function railTopicStatusName(topic: TopicCard): string {
  return railTopicStatus(topic)?.name || '构思中'
}
function railTopicStatusColor(topic: TopicCard): string {
  return railTopicStatus(topic)?.color || 'var(--accent)'
}
function railFmtDue(due?: string): string {
  if (!due) return '未落图'
  if (due === todayKey.value) return '今日'
  return due.slice(5).replace('-', '/')
}

const railTaskItems = computed<TaskCard[]>(() => {
  const q = taskWorkSearch.value.trim().toLowerCase()
  const pj = taskWorkProject.value
  const rows = liveTasks.value.filter(task => {
    if (pj && task.projectId !== pj) return false
    if (!railShowDone.value && railTaskDone(task)) return false
    if (railScope.value === 'unscheduled' && task.dueDate) return false
    if (q) {
      const hay = `${task.title} ${projectName(task.projectId)} ${metricName(task.metricId)}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
  const copy = [...rows]
  if (taskWorkSort.value === 'due') {
    return copy.sort((a, b) => {
      const ad = a.dueDate || '9999-99-99'
      const bd = b.dueDate || '9999-99-99'
      return ad.localeCompare(bd) || (b.updatedAt || 0) - (a.updatedAt || 0)
    })
  }
  if (taskWorkSort.value === 'unplanned') {
    return copy.sort((a, b) => {
      const ap = a.dueDate ? 1 : 0
      const bp = b.dueDate ? 1 : 0
      return ap - bp || (b.createdAt || 0) - (a.createdAt || 0)
    })
  }
  return copy.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((b.createdAt || 0) - (a.createdAt || 0)))
})

const railTopicItems = computed<TopicCard[]>(() => {
  const q = railTopicSearch.value.trim().toLowerCase()
  const pj = taskWorkProject.value
  const rows = liveTopics.value.filter(topic => {
    if (pj && topic.projectId !== pj) return false
    if (!railShowDone.value && railTopicDone(topic)) return false
    if (railScope.value === 'unscheduled' && topic.dueDate) return false
    if (q) {
      const hay = `${topic.title} ${topic.description || ''} ${projectName(topic.projectId)} ${metricName(topic.metricId)}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
  const copy = [...rows]
  if (taskWorkSort.value === 'due') {
    return copy.sort((a, b) => {
      const ad = a.dueDate || '9999-99-99'
      const bd = b.dueDate || '9999-99-99'
      return ad.localeCompare(bd) || (b.updatedAt || 0) - (a.updatedAt || 0)
    })
  }
  if (taskWorkSort.value === 'unplanned') {
    return copy.sort((a, b) => {
      const ap = a.dueDate ? 1 : 0
      const bp = b.dueDate ? 1 : 0
      return ap - bp || (b.createdAt || 0) - (a.createdAt || 0)
    })
  }
  return copy.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((b.createdAt || 0) - (a.createdAt || 0)))
})

const railUnscheduledCount = computed(() => {
  if (railIsTopicMode.value) {
    return liveTopics.value.filter(t => !railTopicDone(t) && !t.dueDate && (!taskWorkProject.value || t.projectId === taskWorkProject.value)).length
  }
  return liveTasks.value.filter(t => !railTaskDone(t) && !t.dueDate && (!taskWorkProject.value || t.projectId === taskWorkProject.value)).length
})
const railTodayCount = computed(() => {
  if (railIsTopicMode.value) return liveTopics.value.filter(t => t.dueDate === todayKey.value).length
  return liveTasks.value.filter(t => t.dueDate === todayKey.value).length
})

function toggleRailProjectFilter(projectId: string): void {
  taskWorkProject.value = taskWorkProject.value === projectId ? '' : projectId
}

function railDragStart(event: DragEvent, kind: 'task' | 'topic', id: string): void {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', `${kind}:${id}`)
}

const focusDropIdx = ref(-1)
function onFocusSlotDrop(event: DragEvent, idx: number): void {
  event.preventDefault()
  focusDropIdx.value = -1
  if (focusIsHistorical.value) {
    showToast('历史日期只读；请先回到今天再调整三件事')
    return
  }
  const payload = event.dataTransfer?.getData('text/plain') || ''
  if (!payload) return
  const [kind, id] = payload.includes(':') ? payload.split(':', 2) : ['task', payload]
  if (kind === 'topic') {
    showToast('今日三件事只放任务卡；选题请拖到下方日历排期')
    return
  }
  pickerSlot.value = idx
  const task = liveTasks.value.find(t => t.id === id)
  if (task) selectTaskGuarded(task)
}

const unlinkedTaskCount = computed(() =>
  liveTasks.value.filter(t => !t.projectId || !t.metricId).length
)
function openFirstUnlinkedAssign(): void {
  const target = liveTasks.value.find(t => !t.projectId || !t.metricId)
  if (target) openTaskAssign(target)
}

const RESOURCE_SPLIT_KEY = 'zy.compassHome.resourceSplit'
const RESOURCE_SPLIT_DEFAULT = 42
function clampResourceSplit(value: number): number {
  return Math.min(70, Math.max(30, Math.round(value)))
}
function readResourceSplit(): number {
  if (typeof localStorage === 'undefined') return RESOURCE_SPLIT_DEFAULT
  const raw = localStorage.getItem(RESOURCE_SPLIT_KEY)
  // Number(null) === 0 且有限，直接 clamp 会把首次进入压成 30%；
  // 只有确实存过非空值时才采用本地宽度。
  if (raw == null || raw.trim() === '') return RESOURCE_SPLIT_DEFAULT
  const saved = Number(raw)
  return Number.isFinite(saved) ? clampResourceSplit(saved) : RESOURCE_SPLIT_DEFAULT
}
const resourceSplitRatio = ref(readResourceSplit())
const resourceSplitGridRef = ref<HTMLElement | null>(null)
let resourceSplitDrag: { startX: number; startRatio: number; width: number } | null = null
const resourceSplitStyle = computed<Record<string, string>>(() => ({
  '--res-left': `calc((100% - 9px) * ${resourceSplitRatio.value / 100})`,
}))
function saveResourceSplit(): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(RESOURCE_SPLIT_KEY, String(resourceSplitRatio.value))
}
function onResourceSplitMove(event: PointerEvent): void {
  if (!resourceSplitDrag) return
  if (window.innerWidth < 1100) {
    stopResourceSplitDrag(false)
    return
  }
  const ratio = resourceSplitDrag.startRatio + ((event.clientX - resourceSplitDrag.startX) / resourceSplitDrag.width) * 100
  resourceSplitRatio.value = clampResourceSplit(ratio)
}
function stopResourceSplitDrag(save = true): void {
  if (!resourceSplitDrag) return
  resourceSplitDrag = null
  document.body.classList.remove('res-splitting')
  window.removeEventListener('pointermove', onResourceSplitMove)
  window.removeEventListener('pointerup', finishResourceSplitDrag)
  if (save) saveResourceSplit()
}
function finishResourceSplitDrag(): void {
  stopResourceSplitDrag(true)
}
function startResourceSplitDrag(event: PointerEvent): void {
  if (event.button !== 0 || window.innerWidth < 1100) return
  const rect = resourceSplitGridRef.value?.getBoundingClientRect()
  if (!rect || rect.width <= 0) return
  event.preventDefault()
  resourceSplitDrag = {
    startX: event.clientX,
    startRatio: resourceSplitRatio.value,
    width: Math.max(1, rect.width - 9),
  }
  document.body.classList.add('res-splitting')
  window.addEventListener('pointermove', onResourceSplitMove)
  window.addEventListener('pointerup', finishResourceSplitDrag)
}
function resetResourceSplit(): void {
  resourceSplitRatio.value = RESOURCE_SPLIT_DEFAULT
  saveResourceSplit()
}
function nudgeResourceSplit(delta: number): void {
  resourceSplitRatio.value = clampResourceSplit(resourceSplitRatio.value + delta)
  saveResourceSplit()
}
function onResourceSplitKeydown(event: KeyboardEvent): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  nudgeResourceSplit(event.key === 'ArrowLeft' ? -2 : 2)
}

/** 资源时间行单击延迟：给双击留出比旧 260ms 更宽的识别窗口。 */
const RESOURCE_TIME_CLICK_DELAY = 320
let resourceTimeClickTimer: ReturnType<typeof setTimeout> | null = null
let resourceTimePendingId: string | null = null
function clearResourceTimeClick(): void {
  if (resourceTimeClickTimer) clearTimeout(resourceTimeClickTimer)
  resourceTimeClickTimer = null
  resourceTimePendingId = null
}
function openResourceTimeCard(card: ResourceCard): void {
  // 同一张卡的第二次 click 交给浏览器 dblclick：不清 timer，双击才不会先弹详情。
  if (resourceTimeClickTimer && resourceTimePendingId === card.id) return
  // 快速改点另一张卡：撤销前一张的待处理详情，改为最后点击的这张，
  // 否则第二张卡的单击会被“已有 timer”分支直接吞掉。
  if (resourceTimeClickTimer) {
    clearResourceTimeClick()
  }
  resourceTimePendingId = card.id
  resourceTimeClickTimer = setTimeout(() => {
    resourceTimeClickTimer = null
    resourceTimePendingId = null
    openResourcePreview(card)
  }, RESOURCE_TIME_CLICK_DELAY)
}
function openResourceTimeLink(card: ResourceCard): void {
  clearResourceTimeClick()
  openResourceLink(card)
}
watch([resourceTimeTab, handTab], () => clearResourceTimeClick())
function onDocCloseTaskOpts(e: MouseEvent): void {
  if (!taskWorkOptsOpen.value) return
  const t = e.target as HTMLElement | null
  if (!t?.closest?.('.twt-opts-wrap')) taskWorkOptsOpen.value = false
}
function onKeyCloseTaskOpts(e: KeyboardEvent): void {
  if (e.key === 'Escape' && taskWorkOptsOpen.value) {
    taskWorkOptsOpen.value = false
    e.preventDefault()
  }
}
onMounted(() => {
  document.addEventListener('click', onDocCloseTaskOpts, true)
  document.addEventListener('keydown', onKeyCloseTaskOpts, true)
})
onDeactivated(() => {
  clearResourceTimeClick()
  stopResourceSplitDrag(false)
  taskWorkOptsOpen.value = false
})
onUnmounted(() => {
  clearResourceTimeClick()
  stopResourceSplitDrag(false)
  document.removeEventListener('click', onDocCloseTaskOpts, true)
  document.removeEventListener('keydown', onKeyCloseTaskOpts, true)
})

/** V4.7.0：/deck/* 退役后，一级卡片池接管 tab 与 hl/hk 深链。 */
const TAB_ALIAS: Record<string, HandKind> = {
  task: 'task',
  topic: 'topic',
  curiosity: 'curiosity',
  curio: 'curiosity',
  resource: 'resource',
  res: 'resource',
  pool: 'resource',
  /* V4.9.0：AI 洞察卡深链别名。 */
  aiInsight: 'aiInsight',
  insight: 'aiInsight',
}
let lastDeepLinkId = ''
watch(
  () => [
    route.query.tab,
    route.query.bottom,
    route.query.hl,
    route.query.hk,
    route.query.open,
    route.query.fresh,
    route.query.view,
    route.query.freshAt,
  ] as const,
  async ([tabRaw, bottomRaw, hlRaw, hkRaw, , freshRaw, viewRaw]) => {
    const tabKey = String(tabRaw || bottomRaw || '')
    if (TAB_ALIAS[tabKey]) handTab.value = TAB_ALIAS[tabKey]
    if (String(freshRaw || '') === '1') {
      if (handTab.value === 'task') {
        taskWorkSearch.value = ''
        taskWorkProject.value = ''
        taskWorkStatus.value = 'all'
        taskWorkQuick.value = 'all'
        taskWorkShowDone.value = true
        taskWorkSort.value = 'recent'
        taskWorkGroup.value = 'none'
        taskWorkView.value = String(viewRaw || '') === 'calendar' ? 'calendar' : 'board'
      } else if (handTab.value === 'topic') {
        await nextTick()
        await topicManagerRef.value?.resetForFresh(String(viewRaw || '') === 'calendar' ? 'calendar' : 'board')
      }
    }
    const hl = typeof hlRaw === 'string' ? hlRaw : ''
    if (!hl || hl === lastDeepLinkId) return
    lastDeepLinkId = hl
    const hk = typeof hkRaw === 'string' ? hkRaw : ''
    const kind = hk === 'task' ? 'task' : hk === 'topic' ? 'topic' : hk === 'curio' ? 'curiosity' : hk === 'res' ? 'resource' : hk === 'aiInsight' ? 'aiInsight' : ''
    if (kind) handTab.value = kind
    await nextTick()
    setTimeout(() => {
      if (!kind || kind === 'task') {
        const task = d.value.tasks.find(row => !row.deletedAt && row.id === hl)
        if (task) { handTab.value = 'task'; openTaskPreview(task); return }
      }
      if (!kind || kind === 'topic') {
        const topic = (d.value.topics || []).find(row => !row.deletedAt && row.id === hl)
        if (topic) { handTab.value = 'topic'; openTopicPreview(topic); return }
      }
      if (!kind || kind === 'curiosity') {
        const curio = (d.value.curiosities || []).find(row => !row.deletedAt && row.id === hl)
        if (curio) { handTab.value = 'curiosity'; openCurioPreview(curio); return }
      }
      if (!kind || kind === 'resource') {
        const resource = (d.value.resources || []).find(row => !row.deletedAt && row.id === hl)
        if (resource) { handTab.value = 'resource'; openResourcePreview(resource) }
      }
    }, 80)
  },
  { immediate: true }
)
</script>

<template>
  <div class="page">
    <div ref="deskLayoutRef" class="desk-layout desk-layout-single" :class="['r03-workbench', { 'rail-collapsed': railCollapsed, 'rail-resizing': dispatchRailDragging }]" :style="dispatchRailStyle">
      <!-- R03 左侧常驻指令轨：主攻项目进度 + 持久化待排任务/选题清单 -->
      <aside v-show="!railCollapsed" class="r03-left-rail" aria-label="主攻项目与待排清单">
        <section class="r03-rail-section r03-rail-projects-wrap" aria-label="当前主攻项目">
          <div class="desk-focus-projects" :class="'r03-rail-projects'" aria-label="当前主攻项目">
            <header class="r03-rail-head">
              <span class="desk-focus-label">当前主攻</span>
              <button v-if="taskWorkProject" class="r03-rail-reset" type="button" @click="taskWorkProject = ''">查看全部</button>
            </header>
            <div v-if="focusedProjects.length" class="r03-project-list">
              <div
                v-for="project in focusedProjects.slice(0, 3)"
                :key="project.id"
                class="r03-project-row"
                :class="{ active: taskWorkProject === project.id }"
              >
                <button
                  type="button"
                  class="desk-focus-project"
                  :class="{ active: taskWorkProject === project.id }"
                  :title="`点击按「${project.name}」筛选任务与清单`"
                  @click="toggleRailProjectFilter(project.id)"
                >
                  <span class="r03-fp-top">
                    <Icon name="main-focus" :size="12" />
                    <span class="r03-fp-name">{{ project.name }}</span>
                    <small>{{ projectProgress(project).pct }}%</small>
                  </span>
                  <i class="desk-fp-track" aria-hidden="true"><em :style="{ width: projectProgress(project).pct + '%' }" /></i>
                </button>
                <button
                  type="button"
                  class="r03-fp-detail"
                  title="打开项目详情"
                  aria-label="打开项目详情"
                  @click="openFocusProject(project)"
                >
                  <Icon name="arrowright" :size="12" />
                </button>
              </div>
            </div>
            <span v-else class="desk-focus-empty">在方向台设置主攻项目</span>
          </div>
        </section>

        <section class="r03-rail-section r03-rail-inbox" :aria-label="railIsTopicMode ? '选题清单' : '任务清单'">
          <header class="r03-rail-head">
            <div class="r03-inbox-title">
              <b>{{ railIsTopicMode ? '选题清单' : '任务清单' }}</b>
              <span class="r03-inbox-count">{{ railIsTopicMode ? railTopicItems.length : railTaskItems.length }}</span>
            </div>
            <span class="r03-inbox-today">今日已排 {{ railTodayCount }}</span>
          </header>

          <label class="r03-rail-search">
            <Icon name="search" :size="13" />
            <input
              v-if="railIsTopicMode"
              v-model="railTopicSearch"
              type="search"
              placeholder="搜索选题、项目或指标…"
              aria-label="搜索选题清单"
            >
            <input
              v-else
              v-model="taskWorkSearch"
              type="search"
              placeholder="搜索任务、项目或指标…"
              aria-label="搜索任务清单"
            >
          </label>

          <div class="r03-rail-controls">
            <div class="r03-scope-tabs" role="tablist" aria-label="清单范围">
              <button type="button" role="tab" :aria-selected="railScope === 'unscheduled'" :class="{ on: railScope === 'unscheduled' }" @click="railScope = 'unscheduled'">
                未落图 <em>{{ railUnscheduledCount }}</em>
              </button>
              <button type="button" role="tab" :aria-selected="railScope === 'all'" :class="{ on: railScope === 'all' }" @click="railScope = 'all'">
                全部
              </button>
            </div>
            <select v-model="taskWorkSort" class="r03-rail-sort" aria-label="清单排序">
              <option value="recent">最新入池</option>
              <option value="unplanned">未落图优先</option>
              <option value="due">按计划日期</option>
            </select>
          </div>

          <label class="r03-rail-done-toggle">
            <input v-model="railShowDone" type="checkbox">
            <span>显示已完成</span>
            <span class="r03-rail-drag-hint">{{ railIsTopicMode ? '拖到日历排期' : '拖到日历或三件事排期' }}</span>
          </label>

          <div v-if="!railIsTopicMode" class="r03-inbox-list">
            <article
              v-for="task in railTaskItems"
              :key="task.id"
              class="r03-inbox-item cal-pool-task"
              :class="{ done: railTaskDone(task), scheduled: !!task.dueDate }"
              :style="{ '--item-status': taskWorkStatusMeta(task).color }"
              role="button"
              tabindex="0"
              draggable="true"
              @dragstart="railDragStart($event, 'task', task.id)"
              @click="openTaskWork(task)"
              @keydown.enter.prevent="openTaskWork(task)"
              @keydown.space.prevent="openTaskWork(task)"
            >
              <button
                type="button"
                class="r03-item-check"
                :class="taskStatusClassOf(task)"
                :aria-label="railTaskDone(task) ? '恢复为待开始' : '标记完成'"
                @click.stop="toggleTaskWorkStatus(task.id)"
              >
                <Icon v-if="railTaskDone(task)" name="check" :size="10" />
              </button>
              <div class="r03-item-copy">
                <span class="r03-item-title">{{ task.title }}</span>
                <span class="r03-item-meta">
                  <span>{{ projectName(task.projectId) }}</span>
                  <span class="r03-item-due" :class="{ scheduled: !!task.dueDate }">{{ railFmtDue(task.dueDate) }}</span>
                </span>
              </div>
              <div class="r03-item-actions">
                <button type="button" title="加入今日三件事" @click.stop="requestTaskFocus(task)">三件事</button>
                <button type="button" title="排入今日计划" @click.stop="setTaskWorkDue(task.id, todayKey)">排今日</button>
              </div>
            </article>
            <div v-if="!railTaskItems.length" class="r03-inbox-empty">
              {{ railScope === 'unscheduled' ? '当前筛选下没有未落图任务' : '当前筛选下没有任务' }}
            </div>
          </div>

          <div v-else class="r03-inbox-list">
            <article
              v-for="topic in railTopicItems"
              :key="topic.id"
              class="r03-inbox-item is-topic topic-pool-item"
              :class="{ done: railTopicDone(topic), scheduled: !!topic.dueDate }"
              :style="{ '--item-status': railTopicStatusColor(topic) }"
              role="button"
              tabindex="0"
              draggable="true"
              @dragstart="railDragStart($event, 'topic', topic.id)"
              @click="scheduleTopicPreview(topic)"
              @keydown.enter.prevent="openTopicPreview(topic)"
              @keydown.space.prevent="openTopicPreview(topic)"
            >
              <button
                type="button"
                class="r03-item-check"
                :class="{ done: railTopicDone(topic) }"
                :aria-label="railTopicDone(topic) ? '恢复选题' : '标记选题完成'"
                @click.stop="toggleTopicWorkStatus(topic.id)"
              >
                <Icon v-if="railTopicDone(topic)" name="check" :size="10" />
              </button>
              <div class="r03-item-copy">
                <span class="r03-item-title">{{ topic.title }}</span>
                <span class="r03-item-meta">
                  <span>{{ railTopicStatusName(topic) }}</span>
                  <span class="r03-item-due" :class="{ scheduled: !!topic.dueDate }">{{ railFmtDue(topic.dueDate) }}</span>
                </span>
              </div>
              <div class="r03-item-actions">
                <button type="button" title="排入今日计划" @click.stop="setTopicWorkDue(topic.id, todayKey)">排今日</button>
              </div>
            </article>
            <div v-if="!railTopicItems.length" class="r03-inbox-empty">
              {{ railScope === 'unscheduled' ? '当前筛选下没有未落图选题' : '当前筛选下没有选题' }}
            </div>
          </div>
        </section>
      </aside>

      <RailResizer
        v-if="!railCollapsed"
        class="r03-rail-resizer"
        :value="dispatchRailWidth"
        :min="dispatchRailMin"
        :max="dispatchRailMax"
        :dragging="dispatchRailDragging"
        label="拖拽调整调度台左侧主攻与清单栏宽度，双击恢复默认"
        @start="startDispatchRailDrag"
        @reset="resetDispatchRailWidth"
        @keydown="onDispatchRailKeydown"
      />

      <main class="desk-main">
        <section id="zy-mod-tasks" ref="workBoardRef" class="work-board desk-row desk-row-primary" :class="{ 'all-done': focusAllDone }" :data-collapsed="focusCollapsed ? '1' : undefined" aria-labelledby="focusTitle">
          <header class="board-head">
            <div class="board-title">
              <button
                class="icon-btn r03-rail-toggle"
                type="button"
                :title="railCollapsed ? '展开左侧主攻与清单轨' : '收起左侧主攻与清单轨'"
                :aria-label="railCollapsed ? '展开左侧主攻与清单轨' : '收起左侧主攻与清单轨'"
                :aria-expanded="!railCollapsed"
                @click="toggleRailCollapsed"
              >
                <Icon :name="railCollapsed ? 'arrowright' : 'arrowleft'" :size="14" />
              </button>
              <span class="board-ico"><Icon name="compass" :size="18" /></span>
              <div>
                <h2 id="focusTitle">{{ focusIsFuture ? `${formatDate(todayDate)} 计划三件事` : '今天，先做这三件' }}</h2>
                <span class="board-count">{{ focusDoneCount }} / 3 完成 · 计划位 {{ todayFocusList.length }}/3 · 手动选择不会被 AI 覆盖</span>
              </div>
            </div>
            <div class="board-tools">
              <div class="desk-actions">
                <span class="desk-today-io" title="今日入台与调出次数">今日入台 <b>{{ todayInCount }}</b> · 调出 <b>{{ todayOutCount }}</b></span>
                <button class="why-trigger battle-trigger" type="button" @click="openReview">
                  <Icon name="trendup" :size="13" />
                  <span>今日战报</span>
                </button>
              </div>
              <span class="tool-sep" />
              <button class="icon-btn" type="button" title="前一天" aria-label="前一天" @click="shiftDate(-1)"><Icon name="arrowleft" :size="14" /></button>
              <input v-model="focusDateValue" class="focus-date-input" type="date" aria-label="查看指定日期的三件事" title="查看指定日期的三件事">
              <button class="icon-btn" type="button" title="后一天" aria-label="后一天" @click="shiftDate(1)"><Icon name="arrowright" :size="14" /></button>
              <button v-if="focusIsHistorical || focusIsFuture" class="quiet-btn" type="button" title="回到今天" @click="setFocusDate(todayKey)">今天</button>
              <span class="tool-sep" />
              <button v-if="focusIsHistorical" class="quiet-btn copy-to-today" type="button" title="把当前日期的三件事、状态和复选框快照复制到今天" @click="copyFocusToToday"><Icon name="copy" :size="13" /> 复制到今日</button>
              <button v-else class="quiet-btn" type="button" title="把昨天的三件事复制到今天" @click="copyYesterday"><Icon name="copy" :size="13" /> 复制昨日</button>
              <div class="focus-more-wrap">
                <button class="icon-btn" type="button" title="更多" aria-label="更多" :aria-expanded="focusMoreOpen" @click.stop="focusMoreOpen = !focusMoreOpen"><Icon name="menu" :size="14" /></button>
                <div v-if="focusMoreOpen" class="focus-more-menu" role="presentation" data-a11y-container @click.stop>
                  <button type="button" @click="toggleFocusCollapsed(); focusMoreOpen = false"><Icon :name="focusCollapsed ? 'arrowdown' : 'arrowup'" :size="13" /> {{ focusCollapsed ? '展开今日三件事' : '收起今日三件事' }}</button>
                  <button type="button" @click="reshuffleFocus(); focusMoreOpen = false"><Icon name="shuffle" :size="13" /> 换一批</button>
                  <button type="button" @click="openFocusReview(); focusMoreOpen = false"><AiEntryButton variant="inline" label="AI 复核顺序" /></button>
                  <button type="button" @click="openExportModal(); focusMoreOpen = false"><Icon name="download" :size="13" /> 导出 CSV</button>
                  <button type="button" @click="muteFocusToday(); focusMoreOpen = false"><Icon name="eyeoff" :size="13" /> 今天别自动推荐</button>
                </div>
              </div>
            </div>
          </header>

          <template v-if="!focusCollapsed">
          <div class="focus-list">
            <template v-for="c in focusCells" :key="c.idx">
              <article v-if="c.task" class="focus-row focus-card" :class="[c.slot && focusSlotStatusClass(c.slot), { done: c.slot && focusSlotDone(c.slot), historical: focusIsHistorical, 'is-drop-target': focusDropIdx === c.idx }]" role="button" tabindex="0"
                @dragover.prevent @dragenter.prevent="focusDropIdx = c.idx" @dragleave.self="focusDropIdx = -1" @drop="onFocusSlotDrop($event, c.idx)"
                @click="openCellTask(c)" @keydown.enter.prevent="openCellTask(c)" @keydown.space.prevent="openCellTask(c)">
                <button class="row-check" :class="{ done: c.slot && focusSlotDone(c.slot), readonly: focusIsHistorical }" type="button" :aria-label="c.slot && focusSlotDone(c.slot) ? '已完成（历史快照只读）' : focusIsHistorical ? '未完成（历史快照只读）' : '切换完成状态'" @click.stop="c.slot && toggleTodayDone(c.slot)">
                  <Icon v-if="c.slot && focusSlotDone(c.slot)" name="check" :size="14" />
                </button>
                <div class="row-main">
                  <span class="focus-num">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                  <div class="row-title">
                    <NewBadge :at="c.task.createdAt" />
                    <span class="title-text">{{ c.slot?.text }}</span>
                    <span v-if="c.slot?.copiedFrom" class="snapshot-tag" :title="`复制自 ${c.slot.copiedFrom}，保留当时的状态快照`">历史快照</span>
                  </div>
                  <div class="row-meta">
                    <span><Icon name="package" :size="12" /> {{ projectName(c.task.projectId) }}</span>
                    <span><Icon name="target" :size="12" /> {{ metricName(c.task.metricId) }}</span>
                    <AssetBadge v-if="taskAssetsOn && c.task.assets?.length" :assets="c.task.assets" />
                  </div>
                  <div v-if="c.slot?.auto === true" class="focus-reason-line">
                    {{ whyOf(c.slot) || '主攻项目下可直接推进的事项' }}
                  </div>
                </div>
                <footer class="focus-card-foot">
                  <span class="status" :class="c.slot && focusSlotStatusClass(c.slot)"><Icon :name="c.slot ? focusSlotStatusIcon(c.slot) : taskStatusIconOf(c.task)" :size="11" /> {{ c.slot ? focusSlotStatusLabel(c.slot) : taskStatusNameOf(c.task) }}</span>
                  <span class="focus-due"><Icon name="calendar" :size="11" /> {{ taskDueLabel(c.task) }}</span>
                  <span v-if="c.slot?.auto === true" class="rec" data-testid="focus-rec"><Icon name="sparkle" :size="10" /> AI 荐</span>
                  <span v-else class="focus-lock">手动锁定</span>
                  <button class="focus-reason-btn" type="button" title="查看推荐理由" aria-label="查看推荐理由" @click.stop="toggleWhy"><Icon name="info" :size="13" /></button>
                  <button class="row-copy" type="button"
                    :disabled="!focusCopyText(c)"
                    :title="focusCopyReason(c)"
                    :aria-label="focusCopyReason(c)"
                    @click.stop="copyFocusText(c)">
                    <Icon name="copy" :size="11" /><span class="copy-label">复制</span>
                  </button>
                  <button v-if="!focusIsHistorical" class="row-remove" type="button" title="移出今日三件事（任务本体仍在任务库）" aria-label="移出今日三件事" @click.stop="removeTodaySlot(c.idx)"><Icon name="x" :size="13" /></button>
                </footer>
              </article>

              <article v-else-if="c.topic" class="focus-row focus-card topic-focus-card" :class="[c.slot && focusSlotStatusClass(c.slot), { done: c.slot && focusSlotDone(c.slot), historical: focusIsHistorical, 'is-drop-target': focusDropIdx === c.idx }]" role="button" tabindex="0"
                @dragover.prevent @dragenter.prevent="focusDropIdx = c.idx" @dragleave.self="focusDropIdx = -1" @drop="onFocusSlotDrop($event, c.idx)"
                @click="scheduleTopicPreview(c.topic)"
                @dblclick.stop.prevent="openTopicPreviewDirect(c.topic)"
                @keydown.enter.prevent="openTopicPreview(c.topic)"
                @keydown.space.prevent="openTopicPreview(c.topic)">
                <button class="row-check" :class="{ done: c.slot && focusSlotDone(c.slot), readonly: focusIsHistorical }" type="button" :aria-label="c.slot && focusSlotDone(c.slot) ? '已完成（历史快照只读）' : focusIsHistorical ? '未完成（历史快照只读）' : '切换完成状态'" @click.stop="c.slot && toggleTodayDone(c.slot)">
                  <Icon v-if="c.slot && focusSlotDone(c.slot)" name="check" :size="14" />
                </button>
                <div class="row-main">
                  <span class="focus-num">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                  <div class="row-title">
                    <span class="topic-focus-kind">选题</span>
                    <NewBadge :at="c.topic.createdAt" />
                    <span class="title-text">{{ c.slot?.text }}</span>
                    <span v-if="c.slot?.copiedFrom" class="snapshot-tag">历史快照</span>
                  </div>
                  <div class="row-meta">
                    <span><Icon name="package" :size="12" /> {{ projectName(c.topic.projectId) }}</span>
                    <span><Icon name="target" :size="12" /> {{ metricName(c.topic.metricId) }}</span>
                    <span v-if="c.topic.dueDate"><Icon name="calendar" :size="12" /> {{ c.topic.dueDate.slice(5).replace('-', '/') }}</span>
                    <AssetBadge v-if="taskAssetsOn && c.topic.assets?.length" :assets="c.topic.assets" />
                  </div>
                </div>
                <footer class="focus-card-foot">
                  <span class="status topic-focus-status" :class="c.slot && focusSlotStatusClass(c.slot)">{{ c.slot ? focusSlotStatusLabel(c.slot) : '构思中' }}</span>
                  <span v-if="c.slot?.auto === true" class="rec" data-testid="focus-rec"><Icon name="sparkle" :size="10" /> AI 荐</span>
                  <span v-else class="focus-lock">手动锁定</span>
                  <button class="focus-reason-btn" type="button" title="查看说明" aria-label="查看说明" @click.stop="toggleWhy"><Icon name="info" :size="13" /></button>
                  <button class="row-copy" type="button" :disabled="!focusCopyText(c)" :title="focusCopyReason(c)" :aria-label="focusCopyReason(c)" @click.stop="copyFocusText(c)">
                    <Icon name="copy" :size="11" /><span class="copy-label">复制</span>
                  </button>
                  <button v-if="!focusIsHistorical" class="row-remove" type="button" title="移出今日三件事（选题本体仍保留）" aria-label="移出今日三件事" @click.stop="removeTodaySlot(c.idx)"><Icon name="x" :size="13" /></button>
                </footer>
              </article>

              <article v-else-if="c.slot && (c.slot.sourceType === 'task' || c.slot.sourceType === 'topic') && focusIsHistorical" class="focus-row focus-card stale-row history-row">
                <span class="row-index">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                <div class="row-main">
                  <div class="row-title"><Icon name="warn" :size="14" /><span class="title-text">{{ c.slot.text || (c.slot.sourceType === 'topic' ? '原选题已失效' : '原任务已失效') }}</span></div>
                  <div class="row-meta"><span>历史{{ c.slot.sourceType === 'topic' ? '选题' : '任务' }}快照 · 只读保留当时的完成状态</span></div>
                </div>
                <span class="status" :class="focusSlotStatusClass(c.slot)"><Icon :name="focusSlotStatusIcon(c.slot)" :size="11" /> {{ focusSlotStatusLabel(c.slot) }}</span>
              </article>

              <article v-else-if="c.slot && (c.slot.sourceType === 'task' || c.slot.sourceType === 'topic')" class="focus-row focus-card stale-row" role="button" tabindex="0" @click="openPicker(c.idx)" @keydown.enter.prevent="openPicker(c.idx)">
                <span class="row-index">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                <div class="row-main">
                  <div class="row-title"><Icon name="warn" :size="14" /><span class="title-text">{{ c.slot.text || (c.slot.sourceType === 'topic' ? '原选题已失效' : '原任务已失效') }}</span></div>
                  <div class="row-meta"><span>源{{ c.slot.sourceType === 'topic' ? '选题' : '任务' }}已删除或归档 · 点这一行原位重新选取</span></div>
                </div>
                <span class="stale-action">重新选取 <Icon name="arrowright" :size="13" /></span>
                <button class="row-remove" type="button" title="移出今日三件事" aria-label="移出今日三件事" @click.stop="removeTodaySlot(c.idx)"><Icon name="x" :size="13" /></button>
              </article>

              <article v-else-if="c.slot" class="focus-row focus-card non-task-row" :class="{ historical: focusIsHistorical }">
                <button class="row-check" :class="{ done: focusSlotDone(c.slot), readonly: focusIsHistorical }" type="button" :aria-label="focusSlotDone(c.slot) ? '已完成（历史快照只读）' : focusIsHistorical ? '未完成（历史快照只读）' : '切换完成状态'" @click.stop="toggleTodayDone(c.slot)">
                  <Icon v-if="focusSlotDone(c.slot)" name="check" :size="14" />
                </button>
                <div class="row-main">
                  <span class="focus-num">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                  <div class="row-title"><span class="title-text">{{ c.slot.text }}</span><span v-if="c.slot.copiedFrom" class="snapshot-tag">历史快照</span></div>
                  <div class="row-meta"><span><Icon :name="c.slot.sourceType === 'text' ? 'edit' : 'package'" :size="12" /> {{ focusSlotSourceLabel(c.slot) }}</span><span>不参与六层链</span></div>
                </div>
                <div class="focus-card-foot"><span class="status" :class="focusSlotStatusClass(c.slot)">{{ focusSlotStatusLabel(c.slot) }}</span></div>
                <button v-if="!focusIsHistorical" class="row-remove" type="button" title="移出今日三件事" aria-label="移出今日三件事" @click.stop="removeTodaySlot(c.idx)"><Icon name="x" :size="13" /></button>
              </article>

              <article v-else-if="focusIsHistorical" class="focus-row focus-card empty-row history-empty">
                <span class="focus-num">{{ String(c.idx + 1).padStart(2, '0') }}</span>
                <div class="row-main">
                  <div class="row-title empty-title">这一天没有安排</div>
                  <div class="row-meta"><span>历史日期只读，可点上方“复制到今日”继续推进。</span></div>
                </div>
              </article>

              <article v-else class="focus-row focus-card empty-row" :class="{ 'is-drop-target': focusDropIdx === c.idx }" role="button" tabindex="0"
                @dragover.prevent @dragenter.prevent="focusDropIdx = c.idx" @dragleave.self="focusDropIdx = -1" @drop="onFocusSlotDrop($event, c.idx)"
                @click="openPicker(c.idx)" @keydown.enter.prevent="openPicker(c.idx)" @keydown.space.prevent="openPicker(c.idx)">
                <span class="empty-plus"><Icon name="plus" :size="14" /></span>
                <div class="row-main">
                  <div class="row-title empty-title">选择第 {{ c.idx + 1 }} 件重点</div>
                  <div class="row-meta"><span>从任务卡中选择，或让 AI 推荐 · 亦支持左侧任务清单拖入</span></div>
                </div>
              </article>
            </template>
          </div>

          <div v-if="focusAllDone" class="done-banner"><Icon name="check" :size="13" /> 今日三件事已闭环 · 专注带来从容</div>
          <footer class="board-foot">
            <span><Icon name="clock" :size="12" /> {{ focusIsHistorical ? '历史日期只读 · 完成状态按当天快照展示' : '整行点开详情 · 左侧勾选才算完成 · 支持从左侧清单拖入' }}</span>
            <span class="board-foot-spacer" />
            <span>Ctrl + ← / → 切换日期</span>
          </footer>
          </template>
        </section>

        <section ref="handBoardRef" class="hand-board card-pool-board desk-row desk-row-secondary" aria-labelledby="handTitle">
          <header class="hand-head">
            <div class="hand-head-main">
              <div class="hand-head-left">
                <div class="hand-heading" title="采集的起点，任务的调度场 · 新建走浏览器扩展快捷键">
                  <span class="board-ico"><Icon name="layers" :size="16" /></span>
                  <h2 id="handTitle">卡片池</h2>
                </div>
                <!-- V4.3.0：移动采集入口与采集中转层已退役，只保留浏览器内四卡池。 -->
                <div class="hand-tabs" role="tablist" aria-label="手边的卡类型">
                  <button class="hand-tab" :class="{ on: handTab === 'task' }" role="tab" :aria-selected="handTab === 'task'" type="button" @click="handTab = 'task'">
                    任务 <span v-if="handNewCounts.task" class="hand-new-badge" :aria-label="`${handNewCounts.task} 张今日新增任务卡`">{{ handNewCounts.task > 99 ? '99+' : handNewCounts.task }}</span>
                  </button>
                  <button class="hand-tab" :class="{ on: handTab === 'topic' }" role="tab" :aria-selected="handTab === 'topic'" type="button" @click="handTab = 'topic'">
                    选题 <span v-if="handNewCounts.topic" class="hand-new-badge" :aria-label="`${handNewCounts.topic} 张今日新增选题卡`">{{ handNewCounts.topic > 99 ? '99+' : handNewCounts.topic }}</span>
                  </button>
                  <button class="hand-tab" :class="{ on: handTab === 'curiosity' }" role="tab" :aria-selected="handTab === 'curiosity'" type="button" @click="handTab = 'curiosity'">
                    好奇心 <span v-if="handNewCounts.curiosity" class="hand-new-badge" :aria-label="`${handNewCounts.curiosity} 张今日新增好奇心卡`">{{ handNewCounts.curiosity > 99 ? '99+' : handNewCounts.curiosity }}</span>
                  </button>
                  <button class="hand-tab" :class="{ on: handTab === 'resource' }" role="tab" :aria-selected="handTab === 'resource'" type="button" @click="handTab = 'resource'">
                    资源 <span v-if="handNewCounts.resource" class="hand-new-badge" :aria-label="`${handNewCounts.resource} 张今日新增资源卡`">{{ handNewCounts.resource > 99 ? '99+' : handNewCounts.resource }}</span>
                  </button>
                  <!-- V4.9.0：AI 洞察卡 —— 第五类池卡，与资源卡并列但独立统计。 -->
                  <button class="hand-tab" :class="{ on: handTab === 'aiInsight' }" role="tab" :aria-selected="handTab === 'aiInsight'" type="button" @click="handTab = 'aiInsight'">
                    AI 洞察 <span v-if="handNewCounts.aiInsight" class="hand-new-badge" :aria-label="`${handNewCounts.aiInsight} 张今日新增 AI 洞察卡`">{{ handNewCounts.aiInsight > 99 ? '99+' : handNewCounts.aiInsight }}</span>
                  </button>
                </div>
              </div>
              <div v-if="handTab === 'task'" class="task-work-head-right">
                <button
                  type="button"
                  class="task-filter-toggle"
                  :class="{ on: taskFilterOpen || hasActiveTaskFilters }"
                  :aria-expanded="taskFilterOpen"
                  :title="taskFilterOpen ? '收起筛选控制栏' : '展开筛选与视图选项'"
                  @click="taskFilterOpen = !taskFilterOpen"
                >
                  <Icon name="search" :size="12" />
                  <span>{{ taskFilterOpen ? '收起筛选' : '筛选' }}</span>
                </button>
                <div class="task-work-view-switch" role="group" aria-label="任务视图">
                  <button type="button" :class="{ on: taskWorkView === 'calendar' }" :aria-pressed="taskWorkView === 'calendar'" @click="taskWorkView = 'calendar'">月历</button>
                  <button type="button" :class="{ on: taskWorkView === 'board' }" :aria-pressed="taskWorkView === 'board'" @click="taskWorkView = 'board'">看板</button>
                  <button type="button" :class="{ on: taskWorkView === 'list' }" :aria-pressed="taskWorkView === 'list'" @click="taskWorkView = 'list'">列表</button>
                  <button type="button" :class="{ on: taskWorkView === 'timeline' }" :aria-pressed="taskWorkView === 'timeline'" @click="taskWorkView = 'timeline'">时间线</button>
                </div>
              </div>
            </div>
          </header>

          <div v-if="visitedHandTabs.task" v-show="handTab === 'task'" class="task-workbench">
            <div v-show="taskFilterOpen" class="task-work-toolbar">
              <div class="twt-row twt-primary">
                <label class="task-work-search">
                  <Icon name="search" :size="13" />
                  <input v-model="taskWorkSearch" placeholder="搜索任务、项目或指标" aria-label="搜索任务" title="搜索任务、项目或指标">
                </label>
                <span v-if="taskWorkProject" class="r03-filter-chip">
                  <Icon name="main-focus" :size="11" />
                  <span>{{ railProjectLabel }}</span>
                  <button type="button" aria-label="清除项目筛选" @click="taskWorkProject = ''"><Icon name="x" :size="11" /></button>
                </span>
                <label class="twt-field">
                  <span>项目</span>
                  <select v-model="taskWorkProject" aria-label="按项目筛选任务">
                    <option value="">全部项目</option>
                    <option v-for="option in taskWorkProjectOptions" :key="option.id" :value="option.id">{{ option.name }}（{{ option.count }}）</option>
                  </select>
                </label>
                <label class="twt-field">
                  <span>状态</span>
                  <select v-model="taskWorkStatus" aria-label="按任务状态筛选">
                    <option value="all">全部状态</option>
                    <option v-for="status in taskWorkStatusOptions" :key="status.id" :value="status.id">{{ status.name }}</option>
                  </select>
                </label>
                <label class="twt-field twt-quick-field">
                  <span>快速筛选</span>
                  <select v-model="taskWorkQuick" aria-label="任务快速筛选">
                    <option value="all">全部（{{ taskWorkCounts.all }}）</option>
                    <option value="noProject">未挂项目（{{ taskWorkCounts.noProject }}）</option>
                    <option value="unplanned">未落图（{{ taskWorkCounts.unplanned }}）</option>
                    <option value="unarchived">未归档（{{ taskWorkCounts.unarchived }}）</option>
                    <option value="focus">主攻项目（{{ taskWorkCounts.focus }}）</option>
                  </select>
                </label>
                <button
                  v-if="unlinkedTaskCount > 0"
                  type="button"
                  class="r03-assign-btn"
                  title="为未挂项目或未挂指标的任务归位"
                  @click="openFirstUnlinkedAssign"
                >
                  <Icon name="package" :size="12" />
                  <span>任务归位 {{ unlinkedTaskCount }}</span>
                </button>
                <div class="twt-opts-wrap">
                  <button type="button" class="twt-opts-btn" :class="{ on: taskWorkOptsOpen }" :aria-expanded="taskWorkOptsOpen" @click.stop="taskWorkOptsOpen = !taskWorkOptsOpen">
                    视图选项 ▾
                  </button>
                  <div v-if="taskWorkOptsOpen" class="twt-opts-pop" data-a11y-container @click.stop>
                    <label class="twt-field twt-field-compact">
                      <span>排序</span>
                      <select v-model="taskWorkSort" aria-label="任务排序">
                        <option value="recent">最新入池</option>
                        <option value="unplanned">未落图优先</option>
                        <option value="due">按计划日期</option>
                      </select>
                    </label>
                    <label class="twt-field twt-field-compact">
                      <span>分组</span>
                      <select v-model="taskWorkGroup" aria-label="任务分组">
                        <option value="none">不分组</option>
                        <option value="project">按项目分组</option>
                      </select>
                    </label>
                    <label class="task-work-done-toggle">
                      <input v-model="taskWorkShowDone" type="checkbox">
                      月历显示已完成
                    </label>
                    <button class="task-work-clear" type="button" @click="taskWorkSearch = ''; taskWorkProject = ''; taskWorkStatus = 'all'; taskWorkQuick = 'all'; taskWorkShowDone = true; taskWorkSort = 'recent'; taskWorkGroup = 'none'; taskWorkOptsOpen = false">清空筛选</button>
                  </div>
                </div>
              </div>
            </div>

            <TaskCalendarView
              v-if="taskWorkView === 'calendar'"
              :tasks="taskWorkFiltered"
              :focus-tasks="liveTasks"
              :topics="liveTopics"
              :topic-statuses="d.topicStatuses"
              :task-statuses="taskWorkStatusOptions"
              :focus-by-day="d.dailyFocus"
              :focus-history-hidden="d.focusHistoryHidden"
              :show-done="taskWorkShowDone"
              :project-names="taskWorkProjectNames"
              :metric-names="taskWorkMetricNames"
              :sort-mode="taskWorkSort"
              :group-mode="taskWorkGroup"
              :hide-pool="true"
              :compact-header="!taskFilterOpen"
              @open-task="openTaskWork"
              @open-topic="scheduleTopicPreview"
              @open-topic-link="openTopicPreviewDirect"
              @toggle-status="toggleTaskWorkStatus"
              @toggle-topic-status="toggleTopicWorkStatus"
              @assign-task="openTaskAssign"
              @focus-task="requestTaskFocus"
              @set-due="setTaskWorkDue"
              @clear-due="clearTaskWorkDue"
              @set-topic-due="setTopicWorkDue"
              @clear-topic-due="clearTopicWorkDue"
              @hide-history-focus="hideHistoryFocus"
            />
            <TaskBoardView
              v-else-if="taskWorkView === 'board'"
              :tasks="taskWorkFiltered"
              :project-names="taskWorkProjectNames"
              :metric-names="taskWorkMetricNames"
              :statuses="taskWorkStatusOptions"
              :group-by-project="taskWorkGroup === 'project'"
              @open-task="openTaskWork"
              @set-status="setTaskWorkStatus"
            />
            <div v-else-if="taskWorkView === 'list'" class="task-work-list" aria-label="任务列表">
              <section v-for="group in taskWorkListGroups" :key="group.key" class="twl-group">
                <header class="twl-group-head">
                  <span class="twl-group-name"><Icon name="package" :size="13" />{{ group.name }}</span>
                  <span class="twl-group-count">{{ group.tasks.length }} 项</span>
                </header>
                <div class="twl-rows">
                  <button v-for="task in group.tasks" :key="task.id" type="button" class="twl-row" @click="openTaskWork(task)">
                    <span class="twl-title">{{ task.title }}</span>
                    <span class="twl-meta">
                      <span :class="{ missing: !task.projectId || !taskWorkProjectNames.has(task.projectId) }">{{ projectName(task.projectId) }}</span>
                      <span v-if="task.metricId && taskWorkMetricNames.get(task.metricId)">› {{ taskWorkMetricNames.get(task.metricId) }}</span>
                    </span>
                    <span class="twl-status"><i :style="{ background: taskWorkStatusMeta(task).color }" />{{ taskWorkStatusMeta(task).name }}</span>
                    <span class="twl-date" :class="{ scheduled: !!task.dueDate }"><Icon name="calendar" :size="11" />{{ task.dueDate || '未落图' }}</span>
                    <Icon name="arrowright" :size="13" />
                  </button>
                  <div v-if="!group.tasks.length" class="twl-empty">暂无任务，可拖入此项目</div>
                </div>
              </section>
            </div>
            <CardPoolTimeline
              v-else-if="taskWorkView === 'timeline'"
              kind="task"
              :events="wceEvents"
              :data="d"
              :cards="taskWorkFiltered"
              @select="(id: string) => { const task = taskWorkFiltered.find(row => row.id === id); if (task) openTaskWork(task) }"
            />
          </div>

          <div v-if="visitedHandTabs.topic" v-show="handTab === 'topic'" class="topic-workbench-home">
            <TopicManagerPanel ref="topicManagerRef" :hide-pool="true" :compact-header="true" />
          </div>

          <div v-if="visitedHandTabs.curiosity" v-show="handTab === 'curiosity'" class="curiosity-workbench-home">
            <CuriosityWorkbench />
          </div>

          <div v-if="visitedHandTabs.aiInsight" v-show="handTab === 'aiInsight'" class="ai-insight-workbench-home">
            <AiInsightPanel />
          </div>

          <div
            v-if="visitedHandTabs.resource"
            v-show="handTab === 'resource'"
            class="resource-workbench-home"
          >
            <!-- Module 1：资源卡总览指挥带 -->
            <header class="res-stage-bar">
              <div class="res-stage-stats">
                <span class="res-stat-pill is-strong">
                  <Icon name="filetext" :size="13" />
                  <span>在库资源</span>
                  <b>{{ liveResources.length }}</b>
                </span>
                <span class="res-stat-pill">
                  <Icon name="trendup" :size="13" />
                  <span>本周复用</span>
                  <b>{{ weeklyReuse }}</b>
                </span>
              </div>
              <div class="res-stage-actions">
                <button class="res-all-btn" type="button" @click="openAllResources">
                  <Icon name="layers" :size="13" />
                  <span>管理全部资源卡</span>
                  <Icon name="arrowright" :size="12" />
                </button>
              </div>
            </header>

            <!-- Module 2：常用夹横向精装带 -->
            <section class="res-module-card" aria-label="常用夹">
              <HomeResourceFolderGrid ref="resourceFolderGridRef" />
            </section>

            <!-- Module 3：采集流多列卡片网格 -->
            <section class="res-module-card" aria-labelledby="recentResTitle">
              <header class="res-stream-head">
                <div class="res-stream-title">
                  <Icon name="clock" :size="14" />
                  <b id="recentResTitle">近期采集流</b>
                  <span class="hand-count">{{ resourceTimeCards.length }} 张</span>
                </div>
                <div class="resource-time-tabs" role="tablist" aria-label="按采集时间浏览资源卡">
                  <button
                    v-for="tab in resourceTimeTabs"
                    :key="tab.id"
                    type="button"
                    role="tab"
                    :aria-selected="resourceTimeTab === tab.id"
                    :class="{ on: resourceTimeTab === tab.id }"
                    @click="resourceTimeTab = tab.id"
                  >
                    {{ tab.label }} <em>{{ tab.count }}</em>
                  </button>
                </div>
              </header>

              <div v-if="resourceTimeCards.length" class="res-stream-grid">
                <button
                  v-for="r in resourceTimeCards"
                  :key="r.id"
                  class="res-stream-card"
                  type="button"
                  title="单击查看详情 · 双击打开链接"
                  @click="openResourceTimeCard(r)"
                  @dblclick.prevent="openResourceTimeLink(r)"
                >
                  <div class="rsc-top">
                    <span class="rsc-kind-ico">
                      <Icon :name="r.linkType === 'file' ? 'filetext' : r.link ? 'link' : 'package'" :size="13" />
                    </span>
                    <span class="rsc-title">{{ r.title }}</span>
                  </div>
                  <div class="rsc-foot">
                    <span v-for="tag in (r.tags || []).slice(0, 2)" :key="tag" class="rsc-tag">{{ tag }}</span>
                    <span v-if="!(r.tags || []).length" class="rsc-tag is-muted">{{ resourceKindLabel(r) }}</span>
                    <span class="rsc-time">{{ fmtRecentTime(r.importedAt || r.createdAt || 0) }}</span>
                  </div>
                </button>
              </div>
              <div v-else class="res-stream-empty">
                <span class="res-empty-text">{{ resourceTimeEmpty }}</span>
                <div class="res-empty-acts">
                  <button v-if="resourceTimeTab !== '7d'" type="button" class="res-empty-btn" @click="resourceTimeTab = '7d'">查看近七日</button>
                  <button type="button" class="res-empty-btn is-accent" @click="openAllResources">浏览全部 {{ liveResources.length }} 张资源卡</button>
                </div>
              </div>
            </section>
          </div>
        </section>

      </main>
    </div>

    <!-- V3.9.26：状态轨移出双列内容网格，滚动时不再与右下模块争用同一吸附层。 -->
    <footer class="page-foot desk-status-rail" aria-label="本机存储与同步状态">
      <div class="status-local">
        <button class="foot-status" :class="{ error: !storageOk }" type="button" :disabled="storageBusy" :aria-busy="storageBusy" :title="storageBusy ? '正在重试写入本机存储…' : storageOk ? '点击查看存储用量' : '点击重试写入'" @click="onStorageClick">
          <span class="save-dot" :class="{ saving: storageBusy }" /><span>{{ storageText }}</span>
        </button>
        <span class="local-note"><Icon name="shield" :size="12" /> 默认本机 · 手动云同步 · 可随时导出</span>
      </div>
      <button class="foot-sync" :class="cloudState" data-testid="cloud-sync-status" type="button" :title="`${cloudStatusText} · ${cloudStatusDetail} · 打开云同步设置`" @click="onCloudStatusClick">
        <span class="cloud-dot" />
        <Icon name="plug" :size="13" />
        <span>{{ cloudStatusText }}</span>
        <span class="cloud-detail">{{ cloudStatusDetail }}</span>
      </button>
    </footer>

    <TodayBattleHost ref="battleHost" />
    <ProjectDetailDrawer :open="readonlyProjectOpen" :project-id="readonlyProjectId" mode="drawer"
      @close="readonlyProjectOpen = false" />

    <!-- ★W17-C01：三行状态明细（中央只读弹窗，不跳路由） -->
    <CompassStatusModal :open="!!statusDetail" :kind="statusDetail || 'focus'"
      :title="statusDetailTitle" :note="statusDetailNote" :items="statusDetailItems"
      :empty-text="statusDetailEmpty" @close="closeStatusDetail" @item-action="onStatusItemAction" />

    <!-- ★W17-C02：useResourceOpen 的图片附件就地预览（zy-asset:// 图片卡，与 Workspace 同一壳） -->
    <AssetPreview :open="previewOpen" :url="previewUrl" :name="previewName" @close="closePreview" />

    <Transition name="fade">
      <div v-if="pickerOpen" class="overlay" @click="pickerOpen = false" />
    </Transition>
    <Transition name="modal">
      <div v-if="pickerOpen" class="picker-modal" role="dialog" aria-modal="true" aria-labelledby="pickerTitle">
        <header class="pm-head">
          <div><span id="pickerTitle"><Icon name="filetext" :size="13" /> 选择今天要做的事</span><small>今日计划位 {{ todayFocusList.length }} / 3</small></div>
          <button class="pm-close" type="button" aria-label="关闭" @click="pickerOpen = false"><Icon name="x" :size="15" /></button>
        </header>
        <div class="pm-body">
          <label class="search-box pm-search-flat">
            <Icon name="search" :size="14" />
            <input v-model="pickerSearch" type="search" placeholder="搜索任务标题、项目或指标…" autocomplete="off" autofocus>
            <button v-if="pickerSearch" class="pm-search-clear" type="button" aria-label="清空搜索" @click.prevent="pickerSearch = ''"><Icon name="x" :size="12" /></button>
          </label>
          <div class="pm-filters">
            <select v-model="pickerProject" class="pm-select" title="按项目筛选任务">
              <option value="">全部项目</option>
              <option value="__none__">未关联项目（{{ pickerProjectOptions.none }}）</option>
              <option v-for="o in pickerProjectOptions.opts" :key="o.id" :value="o.id">{{ o.name }}（{{ o.n }}）</option>
            </select>
            <select v-model="pickerStatus" class="pm-select pm-status" title="按任务状态筛选">
              <option value="all">全部状态</option>
              <option value="todo">待开始</option>
              <option value="doing">进行中</option>
              <option value="done">已完成</option>
            </select>
            <button class="pm-filter-clear" type="button" @click="clearFocusSelection">重置</button>
          </div>
          <div class="pm-summary"><span>{{ pickerCandidates.length }} 个可选事项</span><span>已完成卡可再次入选；仅已在今日三件事中的卡片置灰</span></div>
          <div class="picker-list">
            <button
              v-for="candidate in pickerCandidates"
              :key="`${candidate.kind}:${candidate.card.id}`"
              class="picker-item"
              :class="{
                disabled: candidate.kind === 'task' ? pickerDisabled(candidate.card) : pickerTopicDisabled(candidate.card),
                topic: candidate.kind === 'topic',
              }"
              type="button"
              :disabled="candidate.kind === 'task' ? pickerDisabled(candidate.card) : pickerTopicDisabled(candidate.card)"
              @click="candidate.kind === 'task' ? selectTaskGuarded(candidate.card) : selectTopicGuarded(candidate.card)"
            >
              <span
                class="pi-check"
                :class="{ disabled: candidate.kind === 'task' ? pickerDisabled(candidate.card) : pickerTopicDisabled(candidate.card) }"
              >
                <Icon :name="(candidate.kind === 'task' ? pickerDisabled(candidate.card) : pickerTopicDisabled(candidate.card)) ? 'check' : 'plus'" :size="12" />
              </span>
              <span class="pi-info">
                <span class="pi-title">{{ candidate.card.title }}</span>
                <span class="pi-meta">
                  <span v-if="candidate.kind === 'topic'" class="tag topic-tag">选题</span>
                  <span class="tag accent">{{ projectName(candidate.card.projectId) }}</span>
                  <span v-if="candidate.kind === 'task'" class="tag" :class="taskStatusClassOf(candidate.card)">
                    <Icon :name="taskStatusIconOf(candidate.card)" :size="11" /> {{ taskStatusNameOf(candidate.card) }}
                  </span>
                  <span v-else class="tag topic-tag">
                    {{ pickerTopicStatusOptions.find(status => status.id === candidate.card.statusId)?.name || '构思中' }}
                  </span>
                  <span v-if="pickedIds.has(candidate.card.id)" class="tag">已选入</span>
                  <AssetBadge v-if="taskAssetsOn && candidate.card.assets?.length" :assets="candidate.card.assets" />
                </span>
              </span>
              <Icon name="arrowright" :size="13" class="pi-go" />
            </button>
            <div v-if="!pickerCandidates.length" class="picker-empty">
              <Icon name="search" :size="22" />
              <b>没有匹配的卡片</b>
              <span>换个关键词，或清空卡型、项目与状态筛选。</span>
              <button class="quiet-btn" type="button" @click="clearFocusSelection">清空筛选</button>
            </div>
          </div>
        </div>
        <footer class="pm-foot"><span>选中后会立即打开右侧卡片详情。</span><button class="quiet-btn" type="button" @click="pickerOpen = false">取消</button></footer>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="exportOpen" class="overlay" @click="exportOpen = false" />
    </Transition>
    <Transition name="modal">
      <div v-if="exportOpen" class="picker-modal pm-modal-export" role="dialog" aria-modal="true" aria-labelledby="exportTitle">
        <header class="pm-head">
          <div><span id="exportTitle"><Icon name="download" :size="13" /> 导出三件事任务（CSV）</span></div>
          <button class="pm-close" type="button" aria-label="关闭" @click="exportOpen = false"><Icon name="x" :size="15" /></button>
        </header>
        <div class="pm-body">
          <div class="ts-label-pm">时间范围（按三件事安排日期）</div>
          <div class="pm-date-row">
            <input v-model="exportFrom" type="date" class="pm-date-input" aria-label="开始日期">
            <span class="pm-date-sep">›</span>
            <input v-model="exportTo" type="date" class="pm-date-input" aria-label="结束日期">
          </div>
          <div class="pm-export-desc">导出字段：任务内容 / 所属项目 / 项目›成功指标 / 任务状态 / 安排时间 / 创建时间</div>
        </div>
        <footer class="pm-foot"><span>导出为 UTF-8 CSV，可直接用表格软件打开。</span><button class="quiet-btn" type="button" @click="exportOpen = false">取消</button><button class="primary-btn" type="button" :disabled="exportBusy" @click="doExport"><Icon v-if="!exportBusy" name="download" :size="13" />{{ exportBusy ? '导出中…' : '导出 CSV' }}</button></footer>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="taskAssignOpen" class="overlay" @click="taskAssignOpen = false" />
    </Transition>
    <Transition name="modal">
      <div v-if="taskAssignOpen && taskAssignTask" class="picker-modal task-assign-modal" role="dialog" aria-modal="true" aria-labelledby="taskAssignTitle">
        <header class="pm-head">
          <div>
            <span id="taskAssignTitle"><Icon name="package" :size="13" /> 任务归位</span>
            <small>{{ taskAssignTask.title }}</small>
          </div>
          <button class="pm-close" type="button" aria-label="关闭" @click="taskAssignOpen = false"><Icon name="x" :size="15" /></button>
        </header>
        <div class="pm-body">
          <div class="task-assign-grid">
            <label>
              <span>所属项目</span>
              <select v-model="taskAssignProject" class="pm-select" @change="changeTaskAssignProject(taskAssignProject)">
                <option value="">未关联项目</option>
                <option v-for="project in taskAssignProjects" :key="project.id" :value="project.id">{{ project.name }}<template v-if="project.isFocused"> · 主攻</template></option>
              </select>
            </label>
            <label>
              <span>成功指标</span>
              <select v-model="taskAssignMetric" class="pm-select">
                <option value="">未关联成功指标</option>
                <option v-for="metric in taskAssignMetrics" :key="metric.id" :value="metric.id">{{ metric.title }}</option>
              </select>
            </label>
          </div>
          <p class="task-assign-note">缺项目、缺成功指标，或项目 / 指标已失效，都会显示“未归档”。归位只更新任务归属，不修改计划执行日期和当前状态。</p>
        </div>
        <footer class="pm-foot">
          <span>项目与成功指标会同步到任务池、月历和今日三件事。</span>
          <button class="quiet-btn" type="button" @click="taskAssignOpen = false">取消</button>
          <button class="primary-btn" type="button" @click="saveTaskAssign">保存归位</button>
        </footer>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="focusTaskTarget" class="overlay" @click="closeTaskFocusReplace" />
    </Transition>
    <Transition name="modal">
      <div v-if="focusTaskTarget" class="picker-modal focus-replace-modal" role="dialog" aria-modal="true" aria-labelledby="focusReplaceTitle">
        <header class="pm-head">
          <div>
            <span id="focusReplaceTitle"><Icon name="target" :size="13" /> 替换今日重点</span>
            <small>{{ focusTaskTarget.title }}</small>
          </div>
          <button class="pm-close" type="button" aria-label="关闭" @click="closeTaskFocusReplace"><Icon name="x" :size="15" /></button>
        </header>
        <div class="pm-body">
          <p class="focus-replace-note">今天已有三件事。选择要替换的一格；原任务不会被删除，只会移出今天的计划位。</p>
          <div class="focus-replace-list">
            <button v-for="cell in focusCells" :key="'replace-' + cell.idx" type="button" @click="replaceTaskFocus(cell.idx)">
              <span class="focus-replace-num">{{ String(cell.idx + 1).padStart(2, '0') }}</span>
              <span class="focus-replace-copy">
                <b>{{ cell.slot?.text || '空计划位' }}</b>
                <small>{{ cell.slot?.auto === true ? 'AI 推荐位' : '手动锁定 · 确认后替换' }}</small>
              </span>
              <Icon name="arrowright" :size="13" />
            </button>
          </div>
        </div>
        <footer class="pm-foot">
          <span>任务当前状态、计划执行日期与项目归属都不会改变。</span>
          <button class="quiet-btn" type="button" @click="closeTaskFocusReplace">保留原重点</button>
        </footer>
      </div>
    </Transition>

    <TaskDetailDrawer ref="drawerRef" />
    <AiDrawer v-if="focusJob" :job="focusJob" @close="focusJob = null" />
  </div>
</template>

<style scoped src="./CompassHome.css"></style>
