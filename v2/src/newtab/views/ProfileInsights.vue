<script setup lang="ts">
/**
 * V4.13.0：画像洞察 R05 全界面重构 —— 双栏命令台 + 四视角观测舞台（对齐 R04 方向台）。
 *
 *   左栏：ProfileCommandRail（304px 粘性可折叠，会话级记忆 zy.profile.railCollapsed）
 *     - Zone 1 知源指数北极星卡 + 档位弹层 + 五维进度条
 *     - Zone 2 全库单源账本 2×2 Bento + 本月/导入胶囊 + 标签熵
 *     - Zone 3 四大观测视角（总览 / 卡片分析 / 时间轴 / 生命周期）
 *     - Zone 4 系统哨兵底栏（高价值冷却告警 + 全部记录 + 错误日志 + 刷新）
 *
 *   右栏：50px 粘性舞台栏 + 1180px 主画布
 *     - 舞台栏：折叠态展开按钮 + 实时中性读数条 + 四视角分段切换器 + AI 洞察 / 资源周报 / 导出
 *     - 视角 1 总览（overview）：年度热力图 + 2+2 资产活水↔行动对齐健康带 + 今日三件事节律
 *     - 视角 2 卡片分析（analysis）：四卡型胶囊切换 + 生命推进链 + 双列联动分析工作台
 *     - 视角 3 时间轴（timeline）：近 30 天写入、状态修改与 AI 洞察归档卡片流
 *     - 视角 4 生命周期（lifecycle）：资源活跃 / 高价值冷却唤醒 / 归档管理 + 阈值设置
 *
 * 100% 保留既有抽屉、弹窗、AI 洞察归档、本周资源周报、今日战报宿主与零静态 AI 入口红线。
 */
defineOptions({ name: 'ProfileInsightsView' })
import Icon from '@/shared/components/Icon.vue'
import Drawer from '@/shared/components/Drawer.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import { useRailToggleShortcut } from '@/newtab/composables/useRailToggleShortcut'
import { useResizableRail } from '@/newtab/composables/useResizableRail'
import '@/newtab/components/dashboard/dashboard.css'
import '@/newtab/components/profile/pi-timeline.css'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { showToast } from '@/shared/components/toast'
import type { AiJob } from '@/shared/ai/job'
import { computeTagEntropy, todayKey, yearAgg } from '@/shared/utils/reviewReport'
import { emptyDay, explainDayScore } from '@/shared/utils/dailyStats'
import ProfileCommandRail, { type ProfileLens } from '@/newtab/components/profile/ProfileCommandRail.vue'
import PiAnnualHeatmap from '@/newtab/components/profile/PiAnnualHeatmap.vue'
import PiCardAnalysis from '@/newtab/components/profile/PiCardAnalysis.vue'
import PiLibraryPulse from '@/newtab/components/profile/PiLibraryPulse.vue'
import PiDailyFocusPanel, { type FocusDrillKey } from '@/newtab/components/profile/PiDailyFocusPanel.vue'
import PiYearMetricDrawer from '@/newtab/components/profile/PiYearMetricDrawer.vue'
import PiTimeline, { type PiTimelineEntry, type TimelineFilter } from '@/newtab/components/profile/PiTimeline.vue'
import LifecyclePanel from '@/newtab/components/LifecyclePanel.vue'
import ExportMenu from '@/newtab/components/dashboard/ExportMenu.vue'
import { openTopicOutcome } from '@/shared/utils/topicOutcome'
import { openExternalLink, toOpenableRawLink } from '@/shared/utils/link'
import { AiDrawer } from '@/newtab/components/lazyAiDrawer'
import DashboardLogDrawer from '@/newtab/components/dashboard/DashboardLogDrawer.vue'
import TaskDetailDrawer from '@/newtab/components/compass/TaskDetailDrawer.vue'
import { recordCardOpen } from '@/shared/storage/stats'
import TodayBattleHost from '@/newtab/components/dashboard/TodayBattleHost.vue'
import InsightPanorama from '@/newtab/components/insight/InsightPanorama.vue'
import { emitOpenDrawer } from '@/shared/utils/bus'
import PiTagDistributionDrawer from '@/newtab/components/profile/PiTagDistributionDrawer.vue'
import PiMetricDetailDrawer, { type PiStatRow, type PiReconCell } from '@/newtab/components/profile/PiMetricDetailDrawer.vue'
import PiZhiyuanIndexDrawer from '@/newtab/components/profile/PiZhiyuanIndexDrawer.vue'
import PiLifecycleSettingsModal from '@/newtab/components/profile/PiLifecycleSettingsModal.vue'
import { monthStartAt, type AnyLiveCard } from '@/shared/analytics/cardInventory'
import type { ZhiyuanIndexResult } from '@/shared/analytics/zhiyuanIndex'
import { useProfileInsights, type StatDrawerType } from './useProfileInsights'
import { useCardAnalysis } from './useCardAnalysis'
import type { CardAnalysisKind } from './useCardAnalysis'

const {
  router, store, gd, taskDetailRef, battleHost,
  openResourceLink, gStartOfToday, timelineEvents, gResLive,
  gTaskLive, gCurioLive, linkCardCount, dashYear,
  dashSelDay, dashStats, heroKindCounts, gTopicLive,
  heroMission, heroFocusProjects,
  logOpen, logPreset, openLog, openLogFocus, statDrawer,
  tagInsightOpen, tagAiJob,
  statList, STAT_PAGE, statPage,
  statSearch, openStatDrawer, statFiltered, statPageCount, statShown,
  statGo, openStatCard, openTagDistribution, runTagOptimizeAi, statDrawerTitle,
  statReconcile, statReconcileNote, todayImportCount,
  lcCards, onLcArchive, onLcSnooze,
  onLcReactivate, onLcSetDays, onLcLocate, lcSetOpen, lcDefaultDraft,
  saveLcDefault, lcFocus,
  onYearDrill, yearMetricDrawer, yearMetricMode, yearMetricTitle, yearMetricNote,
  yearMetricDays, yearMetricCardRows, openYearMetricDay, openYearMetricCard,
  openDayBattle, onHeroRefresh,
  heroRefreshing, heroLastRefreshedAt, heroRefreshError,
  onHeroExport,
  errorLogCount, exportErrorLog,
} = useProfileInsights()

const route = useRoute()
const { model: cardAnalysis } = useCardAnalysis(gd, timelineEvents)
const activeCardKind = ref<CardAnalysisKind>('task')
const CARD_KIND_LABEL: Record<CardAnalysisKind, string> = {
  task: '任务卡',
  resource: '资源卡',
  curiosity: '好奇心卡',
  topic: '选题卡',
}

/* ===== 命令栏折叠态与自由拖拽调宽（对齐 R04 方向台 / 调度台） ===== */
const RAIL_STORAGE_KEY = 'zy.profile.railCollapsed'
function loadRailCollapsed(): boolean {
  try { return localStorage.getItem(RAIL_STORAGE_KEY) === '1' } catch { return false }
}
const railCollapsed = ref<boolean>(loadRailCollapsed())
function toggleRailCollapsed(): void {
  railCollapsed.value = !railCollapsed.value
  try { localStorage.setItem(RAIL_STORAGE_KEY, railCollapsed.value ? '1' : '0') } catch { /* ignore */ }
}
useRailToggleShortcut(toggleRailCollapsed)
const profileRailResize = useResizableRail({
  storageKey: 'zy.railWidth.profile',
  defaultWidth: 304,
  minWidth: 236,
  maxWidth: 520,
  cssVarName: '--pi-rail-w',
})

/* ===== 四视角状态与深链路由兼容 ===== */
const PROFILE_LENSES: ProfileLens[] = ['overview', 'analysis', 'timeline', 'lifecycle']
const LENS_META: Array<{ key: ProfileLens; label: string }> = [
  { key: 'overview', label: '总览' },
  { key: 'analysis', label: '卡片分析' },
  { key: 'timeline', label: '时间轴' },
  { key: 'lifecycle', label: '生命周期' },
]

function initialProfileLens(): ProfileLens {
  if (route.query.view === 'timeline') return 'timeline'
  if (route.query.view === 'analysis' || route.query.view === 'heatmap') return 'analysis'
  if (route.query.view === 'lifecycle' || route.hash === '#lc-sec' || route.hash === '#lifecycle') return 'lifecycle'
  return 'overview'
}
const activeLens = ref<ProfileLens>(initialProfileLens())
/** V4.15.2：四视角首次懒挂载 + v-show 保活，切换瞬间零重建 */
const visitedLenses = ref<Record<ProfileLens, boolean>>({
  overview: false,
  analysis: false,
  timeline: false,
  lifecycle: false,
})
watch(activeLens, (lens) => {
  visitedLenses.value[lens] = true
}, { immediate: true })

function activateLens(lens: ProfileLens, moveFocus = false): void {
  activeLens.value = lens
  if (!moveFocus) return
  requestAnimationFrame(() => document.getElementById(`pi-lens-tab-${lens}`)?.focus())
}

function onLensKeydown(event: KeyboardEvent, current: ProfileLens): void {
  const index = PROFILE_LENSES.indexOf(current)
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    activateLens(PROFILE_LENSES[(index + 1) % PROFILE_LENSES.length], true)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    activateLens(PROFILE_LENSES[(index - 1 + PROFILE_LENSES.length) % PROFILE_LENSES.length], true)
  } else if (event.key === 'Home') {
    event.preventDefault()
    activateLens(PROFILE_LENSES[0], true)
  } else if (event.key === 'End') {
    event.preventDefault()
    activateLens(PROFILE_LENSES[PROFILE_LENSES.length - 1], true)
  }
}

function onRailSelectKind(kind: CardAnalysisKind): void {
  activeCardKind.value = kind
  activeLens.value = 'analysis'
}

/* ===== 舞台栏实时中性读数 ===== */
const todayStr = computed(() => todayKey())
const todayScoreVal = computed(() => {
  const rec = dashStats.value.days[todayStr.value] || emptyDay()
  const score = explainDayScore(rec, timelineEvents.value, todayStr.value).total
  return Number.isInteger(score) ? String(score) : score.toFixed(1)
})
const yearActiveDays = computed(() => yearAgg(dashStats.value, dashYear.value).act)
const highValueCoolingCount = computed(() => cardAnalysis.value.inventory.highValueCooling)

const timelineWindowStart = Date.now() - 30 * 24 * 60 * 60 * 1000
const timelineRecentCount = computed(() =>
  timelineEvents.value.filter(ev => ev.ts >= timelineWindowStart && ev.kind !== 'system' && ['create', 'status'].includes(ev.action)).length)

/* ===== 时间轴与卡片明细下钻 ===== */
function openTimelineEntry(entry: PiTimelineEntry): void {
  if (entry.kind === 'task') {
    const task = gd.value.tasks.find(row => row.id === entry.id && !row.deletedAt)
    if (task) {
      recordCardOpen(gd.value, task)
      taskDetailRef.value?.open(task)
      return
    }
  }
  if (entry.kind === 'aiInsight') {
    const card = (gd.value.aiInsights || []).find(row => row.id === entry.id && !row.deletedAt)
    if (card) {
      insightDetailId.value = card.id
      return
    }
  }
  const drawerKind = entry.kind === 'resource' ? 'res' : entry.kind === 'topic' ? 'topic' : entry.kind === 'curiosity' ? 'curio' : ''
  if (drawerKind) {
    emitOpenDrawer({ kind: drawerKind, id: entry.id })
    return
  }
  showToast('该卡片已不在库中')
}

function openTimelineEntryLink(entry: PiTimelineEntry): void {
  if (entry.kind === 'aiInsight') {
    showToast('洞察卡的出处链接在详情里，单击卡片查看全文')
    return
  }
  if (entry.kind === 'resource') {
    const resource = (gd.value.resources || []).find(row => row.id === entry.id)
    if (resource) {
      openResourceLink(resource)
      return
    }
  }
  if (entry.kind === 'topic') {
    const topic = (gd.value.topics || []).find(row => row.id === entry.id)
    if (topic && openTopicOutcome(topic)) return
    showToast('这张选题卡还没有可打开的成果链接')
    return
  }
  if (entry.kind === 'task') {
    const task = (gd.value.tasks || []).find(row => row.id === entry.id)
    const url = toOpenableRawLink(task?.link)
    if (url && openExternalLink(url)) return
    showToast('这张任务卡还没有可打开的链接')
    return
  }
  showToast('这张卡片没有可打开的链接')
}

function openAnalysisCard(payload: { kind: CardAnalysisKind; id: string }): void {
  if (payload.kind === 'task') {
    const task = (gd.value.tasks || []).find(row => row.id === payload.id && !row.deletedAt)
    if (!task) { showToast('该任务已不在库中'); return }
    recordCardOpen(gd.value, task)
    taskDetailRef.value?.open(task)
    return
  }
  const drawerKind = payload.kind === 'resource' ? 'res' : payload.kind === 'topic' ? 'topic' : 'curio'
  emitOpenDrawer({ kind: drawerKind, id: payload.id })
}

/* ===== 本月新增 / 今日导入抽屉 ===== */
type LibraryAddedScope = 'month' | 'import'
const libraryAddedOpen = ref(false)
const libraryAddedScope = ref<LibraryAddedScope>('month')
const libraryAddedSearch = ref('')
const libraryAddedPage = ref(1)
const LIBRARY_ADDED_PAGE_SIZE = 20 as const

function libraryCardTitle(card: AnyLiveCard): string {
  return card.kind === 'curiosity' ? (card.question || '（无标题好奇心）') : (card.title || '（无标题卡片）')
}

const libraryAddedCards = computed<AnyLiveCard[]>(() => {
  const all: AnyLiveCard[] = [
    ...cardAnalysis.value.inventory.live.resources,
    ...cardAnalysis.value.inventory.live.tasks,
    ...cardAnalysis.value.inventory.live.curiosities,
    ...cardAnalysis.value.inventory.live.topics,
  ]
  const cutoff = libraryAddedScope.value === 'import' ? gStartOfToday : monthStartAt()
  const stampOf = (card: AnyLiveCard) => libraryAddedScope.value === 'import'
    ? Number(card.importedAt) || 0
    : Number(card.createdAt) || 0
  return all
    .filter(card => stampOf(card) >= cutoff)
    .sort((a, b) => stampOf(b) - stampOf(a) || libraryCardTitle(a).localeCompare(libraryCardTitle(b), 'zh-CN'))
})
const libraryAddedFiltered = computed(() => {
  const query = libraryAddedSearch.value.trim().toLowerCase()
  if (!query) return libraryAddedCards.value
  return libraryAddedCards.value.filter(card =>
    libraryCardTitle(card).toLowerCase().includes(query)
    || String(card.kind).includes(query))
})
const libraryAddedPageCount = computed(() =>
  Math.max(1, Math.ceil(libraryAddedFiltered.value.length / LIBRARY_ADDED_PAGE_SIZE)))
const libraryAddedRows = computed<PiStatRow[]>(() => {
  const start = (libraryAddedPage.value - 1) * LIBRARY_ADDED_PAGE_SIZE
  return libraryAddedFiltered.value.slice(start, start + LIBRARY_ADDED_PAGE_SIZE).map(card => ({
    kind: card.kind,
    id: card.id,
    title: libraryCardTitle(card),
    ts: Number(libraryAddedScope.value === 'import' ? card.importedAt : card.createdAt) || 0,
    owner: card.kind === 'curiosity' ? '好奇心' : card.kind === 'resource' ? '资源' : card.kind === 'task' ? '任务' : '选题',
  }))
})
const libraryAddedTitle = computed(() =>
  libraryAddedScope.value === 'import'
    ? `今日导入卡片（${libraryAddedCards.value.length}）`
    : `本月新增卡片（${libraryAddedCards.value.length}）`)
const libraryAddedNote = computed(() =>
  libraryAddedScope.value === 'import'
    ? '按 importedAt 统计：导入继承原 createdAt，不混入今天新建；与全库总览的“导 N”同源。'
    : `按 createdAt ≥ ${new Date(monthStartAt()).toLocaleDateString('zh-CN')} 统计；与全库总览的“本月 +N”同源，不读事件流水。`)
const libraryAddedReconcile = computed<PiReconCell[]>(() => [
  { k: '当前口径', n: libraryAddedScope.value === 'import' ? '今日导入' : '本月新增' },
  { k: '卡片总数', n: String(libraryAddedCards.value.length), u: '张' },
])

const libraryTagLists = computed(() => [
  ...cardAnalysis.value.inventory.live.resources.map(card => card.tags || []),
  ...cardAnalysis.value.inventory.live.tasks.map(card => card.tags || []),
  ...cardAnalysis.value.inventory.live.curiosities.map(card => card.tags || []),
  ...cardAnalysis.value.inventory.live.topics.map(card => card.tags || []),
])
const libraryTagEntropy = computed(() => computeTagEntropy(libraryTagLists.value))

function openLibraryAdded(scope: LibraryAddedScope): void {
  libraryAddedScope.value = scope
  libraryAddedSearch.value = ''
  libraryAddedPage.value = 1
  libraryAddedOpen.value = true
}

function pageLibraryAdded(delta: number): void {
  libraryAddedPage.value = Math.max(1, Math.min(libraryAddedPageCount.value, libraryAddedPage.value + delta))
}

function openLibraryAddedCard(row: PiStatRow): void {
  const card = libraryAddedCards.value.find(item => item.id === row.id && item.kind === row.kind)
  if (!card) return
  libraryAddedOpen.value = false
  if (row.kind === 'resource' && openResourceLink(card as AnyLiveCard & { kind: 'resource' })) return
  openAnalysisCard({ kind: row.kind, id: row.id })
}

const zhiyuanIndexHelpOpen = ref(false)
const zhiyuanIndexHelp = shallowRef<ZhiyuanIndexResult | null>(null)
function openZhiyuanIndexHelp(index: ZhiyuanIndexResult): void {
  zhiyuanIndexHelp.value = index
  zhiyuanIndexHelpOpen.value = true
}

const insightDetailId = ref('')
const insightDetail = computed(() =>
  (gd.value.aiInsights || []).find(row => row.id === insightDetailId.value && !row.deletedAt) || null)

/* ===== 扩展指标下钻抽屉（近 12 个月活跃资产 + 今日三件事全指标） ===== */
type ExtraDrillKey = '' | 'active-12m' | `focus:${FocusDrillKey}`
const extraDrillKey = ref<ExtraDrillKey>('')
const extraDrillSearch = ref('')
const extraDrillPage = ref(1)
const EXTRA_DRILL_PAGE_SIZE = 20 as const

const extraDrillMeta = computed<{ title: string; note: string; rows: PiStatRow[]; reconcile: PiReconCell[] }>(() => {
  const key = extraDrillKey.value
  if (!key) return { title: '', note: '', rows: [], reconcile: [] }
  const live = cardAnalysis.value.inventory.live
  if (key === 'active-12m') {
    const cutoff = Date.now() - 365 * 86_400_000
    const all: AnyLiveCard[] = [...live.resources, ...live.tasks, ...live.curiosities, ...live.topics]
    const rows: PiStatRow[] = all
      .map(card => {
        const ts = Math.max(
          Number(card.createdAt) || 0,
          Number(card.updatedAt) || 0,
          Number((card as { lastCalledAt?: number }).lastCalledAt) || 0,
          Number((card as { completedAt?: number }).completedAt) || 0,
        )
        return { card, ts }
      })
      .filter(item => item.ts >= cutoff)
      .sort((a, b) => b.ts - a.ts)
      .map(({ card, ts }) => ({
        kind: card.kind,
        id: card.id,
        title: libraryCardTitle(card),
        ts,
        owner: card.kind === 'curiosity' ? '好奇心' : card.kind === 'resource' ? '资源' : card.kind === 'task' ? '任务' : '选题',
      }))
    return {
      title: `近 12 个月活跃资产（${rows.length}）`,
      note: '按近 365 天内有真实创建 / 修改 / 调用 / 完成活动的存活卡片排序，点击任意卡片打开详情。',
      rows,
      reconcile: [
        { k: '活跃资产', n: String(rows.length), u: '张' },
        { k: '在库总量', n: String(cardAnalysis.value.inventory.total), u: '张' },
      ],
    }
  }

  const fKey = key.slice(6) as FocusDrillKey
  const focusIndex = cardAnalysis.value.focus
  const taskMap = new Map(live.tasks.map(t => [t.id, t]))
  const topicMap = new Map(live.topics.map(t => [t.id, t]))
  const cardTitle = (kind: 'task' | 'topic', id: string) =>
    kind === 'task' ? (taskMap.get(id)?.title || '（无标题任务）') : (topicMap.get(id)?.title || '（无标题选题）')
  const dayToTs = (d: string) => {
    const [y, m, dd] = d.split('-').map(Number)
    return new Date(y || 2026, (m || 1) - 1, dd || 1).getTime()
  }
  const now = Date.now()
  const start30 = new Date(now - 29 * 86_400_000).toLocaleDateString('sv-SE')
  const endToday = todayStr.value

  if (fKey === 'today' || fKey.startsWith('day:')) {
    const targetDay = fKey === 'today' ? endToday : fKey.slice(4)
    const dayRow = focusIndex.byDay.get(targetDay)
    const rows: PiStatRow[] = []
    if (dayRow) {
      for (const usage of focusIndex.byCard.values()) {
        const occ = usage.occurrences.find(o => o.date === targetDay)
        if (!occ) continue
        rows.push({
          kind: usage.kind,
          id: usage.cardId,
          title: cardTitle(usage.kind, usage.cardId),
          ts: occ.doneAt || dayToTs(targetDay),
          owner: `${usage.kind === 'task' ? '任务' : '选题'} · ${occ.done ? '已完成' : '待完成'}`,
        })
      }
    }
    const doneCount = dayRow?.done || 0
    const plannedCount = dayRow?.planned || 0
    return {
      title: `${targetDay === endToday ? '今日' : targetDay}三件事明细（${doneCount}/${plannedCount}）`,
      note: '只读当日真实 active slots（任务与选题）；点击卡片可立即打开详情抽屉。',
      rows,
      reconcile: [
        { k: '当日安排', n: String(plannedCount), u: '项' },
        { k: '已完成', n: String(doneCount), u: '项' },
      ],
    }
  }

  const rows: PiStatRow[] = []
  let totalSlots = 0
  let doneSlots = 0
  for (const usage of focusIndex.byCard.values()) {
    const occs = usage.occurrences.filter(o => o.date >= start30 && o.date <= endToday)
    if (!occs.length) continue
    const dCount = occs.filter(o => o.done).length
    totalSlots += occs.length
    doneSlots += dCount
    if (fKey === 'done' && dCount === 0) continue
    const lastDate = occs[0]?.date || usage.lastDate
    rows.push({
      kind: usage.kind,
      id: usage.cardId,
      title: cardTitle(usage.kind, usage.cardId),
      ts: dayToTs(lastDate),
      owner: `${usage.kind === 'task' ? '任务' : '选题'} · 进入 ${occs.length} 次 · 完成 ${dCount} 次`,
    })
  }
  rows.sort((a, b) => (b.ts || 0) - (a.ts || 0))
  const titleMap: Record<string, string> = {
    rate: `近 30 天三件事完成明细（${doneSlots}/${totalSlots}）`,
    days: `近 30 天安排日关联卡片（${rows.length}）`,
    cards: `近 30 天进入三件事卡片（${rows.length}）`,
    planned: `近 30 天落位槽次关联卡片（${totalSlots} 槽次）`,
    done: `近 30 天已完成槽次卡片（${doneSlots} 槽次）`,
  }
  return {
    title: titleMap[fKey] || `三件事明细（${rows.length}）`,
    note: `统计窗口 ${start30} 至 ${endToday}，按最近一次落位日期倒序；点击任意卡片打开详情。`,
    rows,
    reconcile: [
      { k: '去重卡片', n: String(rows.length), u: '张' },
      { k: '完成 / 落位', n: `${doneSlots} / ${totalSlots}`, u: '槽次' },
    ],
  }
})

const extraDrillFiltered = computed(() => {
  const q = extraDrillSearch.value.trim().toLowerCase()
  if (!q) return extraDrillMeta.value.rows
  return extraDrillMeta.value.rows.filter(r =>
    r.title.toLowerCase().includes(q) || (r.owner || '').toLowerCase().includes(q))
})
const extraDrillPageCount = computed(() =>
  Math.max(1, Math.ceil(extraDrillFiltered.value.length / EXTRA_DRILL_PAGE_SIZE)))
const extraDrillShown = computed(() => {
  const start = (extraDrillPage.value - 1) * EXTRA_DRILL_PAGE_SIZE
  return extraDrillFiltered.value.slice(start, start + EXTRA_DRILL_PAGE_SIZE)
})

function openExtraDrill(key: ExtraDrillKey): void {
  extraDrillKey.value = key
  extraDrillSearch.value = ''
  extraDrillPage.value = 1
}
function pageExtraDrill(delta: number): void {
  extraDrillPage.value = Math.max(1, Math.min(extraDrillPageCount.value, extraDrillPage.value + delta))
}
function openExtraDrillCard(row: PiStatRow): void {
  extraDrillKey.value = ''
  openAnalysisCard({ kind: row.kind, id: row.id })
}

function onLibraryPulseDrill(key: 'all' | 'active-12m' | 'log' | 'effective-support' | 'focus' | 'yr-active' | 'yr-streak' | 'yr-high'
  | 'kind-resource' | 'kind-task' | 'kind-curiosity' | 'kind-topic'): void {
  if (key === 'all') { openStatDrawer('all'); return }
  if (key === 'active-12m') { openExtraDrill('active-12m'); return }
  if (key === 'log') { openLog('log'); return }
  if (key === 'effective-support') { openStatDrawer('effective-support'); return }
  if (key === 'focus') { openLogFocus(); return }
  if (key.startsWith('kind-')) { openStatDrawer(key as StatDrawerType); return }
  if (key === 'yr-active' || key === 'yr-streak' || key === 'yr-high') onYearDrill(key)
}

function onFocusDrill(key: FocusDrillKey): void {
  openExtraDrill(`focus:${key}`)
}

/* ===== AI 洞察与本周资源周报（严格 dynamic import，入口零 AI 字面量） ===== */
const profileInsight = ref('')
const profileInsightState = ref<'idle' | 'run' | 'done' | 'off'>('idle')
const profileInsightError = ref('')
const profileInsightSaved = ref('')
let profileInsightAbort: AbortController | null = null

const weeklyJob = shallowRef<AiJob | null>(null)
const weeklyBusy = ref(false)
async function generateResourceWeekly(): Promise<void> {
  if (weeklyBusy.value) return
  weeklyBusy.value = true
  try {
    const cfg = await import('@/shared/ai/config')
    await cfg.loadAiConfig()
    if (!cfg.aiReady.value) {
      showToast('请先在 设置 → AI 助手 完成接入（地址 / Key / 模型）')
      return
    }
    const { buildResourceWeeklyJob } = await import('@/shared/ai/resourceWeekly')
    weeklyJob.value = buildResourceWeeklyJob({ d: store.data!, persist: () => store.persist() })
  } catch (error) {
    showToast(`资源周报启动失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    weeklyBusy.value = false
  }
}

const timelineKind = ref<TimelineFilter>('all')
const TIMELINE_KIND_LABEL: Partial<Record<TimelineFilter, string>> = {
  resource: '资源卡',
  task: '任务卡',
  topic: '选题卡',
  curiosity: '好奇心卡',
  aiInsight: 'AI 洞察卡',
  focus: '今日三件事',
}
const timelineKindLabel = computed(() => timelineKind.value === 'all'
  ? ''
  : TIMELINE_KIND_LABEL[timelineKind.value] || '')

const profileRangeLabel = computed(() => {
  if (activeLens.value === 'timeline') {
    return timelineKindLabel.value ? `时间轴 · ${timelineKindLabel.value}` : '时间轴'
  }
  if (activeLens.value === 'lifecycle') return '资源生命周期'
  if (activeLens.value === 'overview') return '全库总览与年度脉搏'
  return `${CARD_KIND_LABEL[activeCardKind.value]}分析`
})

function cardSnapshotOf(kind: string, id: string): { title: string; url?: string; status: 'ok' | 'partial' | 'failed'; note?: string } | null {
  let title = ''
  let rawLink = ''
  if (kind === 'resource') {
    const row = (gd.value.resources || []).find(card => card.id === id)
    if (!row || row.deletedAt) return null
    title = row.title || '（无标题资源）'
    rawLink = row.link
  } else if (kind === 'task') {
    const row = (gd.value.tasks || []).find(card => card.id === id)
    if (!row || row.deletedAt) return null
    title = row.title || '（无标题任务）'
    rawLink = row.link || ''
  } else if (kind === 'topic') {
    const row = (gd.value.topics || []).find(card => card.id === id)
    if (!row || row.deletedAt) return null
    title = row.title || '（无标题选题）'
    rawLink = row.link || ''
  } else if (kind === 'curiosity') {
    const row = (gd.value.curiosities || []).find(card => card.id === id)
    if (!row || row.deletedAt) return null
    title = row.question || '（无标题好奇）'
    rawLink = row.sourceUrl || ''
  } else {
    return null
  }
  const url = toOpenableRawLink(rawLink)
  return { title, ...(url ? { url } : {}), status: url ? 'ok' : 'partial', ...(url ? {} : { note: '无可打开链接，仅取标题' }) }
}

const profileInsightSources = computed<Array<{ title: string; url?: string; status: 'ok' | 'partial' | 'failed'; note?: string }>>(() => {
  const rows: Array<{ title: string; url?: string; status: 'ok' | 'partial' | 'failed'; note?: string }> = []
  if (activeLens.value === 'timeline') {
    const scoped = (kind: string): boolean => {
      if (timelineKind.value === 'all') return true
      if (timelineKind.value === 'focus') return kind === 'task' || kind === 'topic'
      return kind === timelineKind.value
    }
    const seen = new Set<string>()
    for (const event of timelineEvents.value) {
      if (event.kind === 'system' || event.ts < timelineWindowStart) continue
      if (!scoped(event.kind)) continue
      if (!['create', 'status'].includes(event.action)) continue
      const key = `${event.kind}:${event.cardId}`
      if (seen.has(key)) continue
      seen.add(key)
      const card = cardSnapshotOf(event.kind, event.cardId)
      if (!card) continue
      rows.push(card)
      if (rows.length >= 12) break
    }
    return rows
  }
  if (activeLens.value === 'lifecycle') {
    for (const card of gResLive.value.slice(0, 12)) {
      const url = toOpenableRawLink(card.link)
      rows.push({ title: card.title || '（无标题资源）', ...(url ? { url } : {}), status: url ? 'ok' : 'partial', ...(url ? {} : { note: '无可打开链接，仅取标题' }) })
    }
    return rows
  }
  const live = activeLens.value === 'overview'
    ? [...gTaskLive.value.slice(0, 6), ...gResLive.value.slice(0, 6)]
    : activeCardKind.value === 'task' ? gTaskLive.value
      : activeCardKind.value === 'resource' ? gResLive.value
        : activeCardKind.value === 'curiosity' ? gCurioLive.value
          : gTopicLive.value
  for (const card of live.slice(0, 12)) {
    const title = card.kind === 'curiosity' ? (card.question || '（无标题好奇）') : (card.title || '（无标题卡片）')
    const url = toOpenableRawLink(card.kind === 'curiosity' ? card.sourceUrl : card.link)
    rows.push({ title, ...(url ? { url } : {}), status: url ? 'ok' : 'partial', ...(url ? {} : { note: '无可打开链接，仅取标题' }) })
  }
  return rows
})

const profileInsightCoverage = computed(() => {
  const rows = profileInsightSources.value
  return {
    expected: rows.length,
    read: rows.filter(row => row.status === 'ok').length,
    partial: rows.filter(row => row.status === 'partial').length,
    failed: rows.filter(row => row.status === 'failed').length,
  }
})

const directionContext = computed(() => {
  const compass = gd.value.compass
  if (!compass) return ['方向树：暂未配置']
  const rows = [`愿景：${compass.vision?.content || '未填写'}`, `使命：${compass.mission?.content || '未填写'}`]
  for (const direction of (compass.directions || []).slice(0, 4)) {
    const projects = (direction.projects || []).slice(0, 3).map(project => project.name).join('、')
    rows.push(`战略目标：${direction.name}${projects ? `；项目：${projects}` : ''}`)
  }
  const metrics = (compass.directions || [])
    .flatMap(direction => direction.projects || [])
    .flatMap(project => project.metrics || [])
    .slice(0, 6)
    .map(metric => metric.title)
  if (metrics.length) rows.push(`关键成功指标：${metrics.join('、')}`)
  return rows
})

const profileInsightFacts = computed(() => {
  if (activeLens.value === 'timeline') {
    const scoped = (kind: string): boolean => {
      if (timelineKind.value === 'all') return true
      if (timelineKind.value === 'focus') return kind === 'task' || kind === 'topic'
      return kind === timelineKind.value
    }
    const liveIds = new Set<string>([
      ...(gd.value.resources || []).filter(card => !card.deletedAt).map(card => `resource:${card.id}`),
      ...(gd.value.tasks || []).filter(card => !card.deletedAt).map(card => `task:${card.id}`),
      ...(gd.value.topics || []).filter(card => !card.deletedAt).map(card => `topic:${card.id}`),
      ...(gd.value.curiosities || []).filter(card => !card.deletedAt).map(card => `curiosity:${card.id}`),
    ])
    const tracked = timelineEvents.value.filter(event =>
      event.ts >= timelineWindowStart
      && event.kind !== 'system'
      && scoped(event.kind)
      && ['create', 'status'].includes(event.action)
      && liveIds.has(`${event.kind}:${event.cardId}`))
    const days = new Set(tracked.map(event => new Date(event.ts).toLocaleDateString('sv-SE')))
    const cardIds = new Set(tracked.map(event => `${event.kind}:${event.cardId}`))
    const kindCounts = tracked.reduce<Record<string, number>>((acc, event) => {
      acc[event.kind] = (acc[event.kind] || 0) + 1
      return acc
    }, {})
    const statusChanges = tracked.filter(event => event.action === 'status').length
    const recent = tracked.slice(0, 5).map(event => `${event.title}（${event.kind}）`)
    return [
      `时间轴覆盖：近 30 天 ${days.size} 个活跃日，${cardIds.size} 张卡片${timelineKindLabel.value ? `（只看${timelineKindLabel.value}）` : ''}`,
      `写入与修改事件：${tracked.length} 次`,
      `状态变化：${statusChanges} 次；类型分布：${Object.entries(kindCounts).map(([kind, count]) => `${kind} ${count}`).join(' / ') || '暂无'}`,
      `最近动作：${recent.length ? recent.join('；') : '暂无'}`,
      `当前全库：${heroKindCounts.value.res} 资源 / ${heroKindCounts.value.task} 任务 / ${heroKindCounts.value.curio} 好奇心 / ${heroKindCounts.value.topic} 选题`,
    ]
  }
  const a = cardAnalysis.value
  const common = [
    `当前全库：${a.inventory.counts.resource} 资源 / ${a.inventory.counts.task} 任务 / ${a.inventory.counts.curiosity} 好奇心 / ${a.inventory.counts.topic} 选题；本月新增 ${a.inventory.monthAdded} 张`,
    `近 12 个月活跃资产：${a.inventory.active12m} 张；高价值冷却：${a.inventory.highValueCooling} 张；任务有效资源支撑率：${a.evidence.effectiveTaskSupportRate}%；近 30 天精力落主攻：${a.focusShare}%`,
  ]
  if (activeLens.value === 'overview') {
    return [
      `年度活跃：${dashYear.value} 年累计活跃 ${yearActiveDays.value} 天；今日热力 ${todayScoreVal.value} 分`,
      `任务完成：${a.task.doneCount}/${a.task.liveCount}（${a.task.doneRate}%）；曾进入三件事 ${a.task.focusEnteredCount} 张`,
      `资源调用：近 30 天调出 ${a.resource.recentCalledCount} 张，零引用 ${a.resource.zeroReferenceCount} 张`,
      ...common,
    ]
  }
  if (activeLens.value === 'lifecycle') {
    const b = a.resource
    return [
      `资源生命周期：在库 ${b.liveCount} 张，近 30 天真实调出 ${b.recentCalledCount} 张，高价值冷却 ${b.highValueCoolingCount} 张`,
      `零引用 ${b.zeroReferenceCount} 张，从未调用 ${b.neverCalledCount} 张，无可用链接 ${b.noLinkCount} 张`,
      ...common,
    ]
  }
  if (activeCardKind.value === 'task') {
    const block = a.task
    const projectTop = block.projectDistribution.slice(0, 4).map(row => `${row.label} ${row.count}`).join(' / ')
    return [
      `任务卡在库 ${block.liveCount} 张；完成 ${block.doneCount} 张（${block.doneRate}%）；挂项目或指标 ${block.attachedCount} 张（项目 ${block.projectAttachedCount} / 指标 ${block.metricAttachedCount}）`,
      `已落图 ${block.scheduledCount} 张，未落图 ${block.unscheduledCount} 张`,
      `曾进入三件事 ${block.focusEnteredCount} 张，从未进入 ${block.focusNeverCount} 张；平均 ${block.focusAverageEntered} 次（仅曾进入分母），全库摊平 ${block.focusAverageAll} 次，单任务最高 ${block.focusMax} 次`,
      `无有效资源支撑 ${block.noSupportCount} 张；归属冲突 ${block.conflictCount} 张（其中歧义 ${block.ambiguousCount} 张）`,
      `项目归属分布：${projectTop || '暂无'}`,
      ...common,
    ]
  }
  if (activeCardKind.value === 'resource') {
    const block = a.resource
    const links = block.linkDistribution.map(row => `${row.label} ${row.count}`).join(' / ')
    return [
      `资源卡在库 ${block.liveCount} 张；链接可用 ${block.linkedCount} 张，无链接 ${block.noLinkCount} 张`,
      `被活任务引用 ${block.taskReferencedCount} 张；零引用 ${block.zeroReferenceCount} 张；近 30 天真实调出 ${block.recentCalledCount} 张`,
      `从未调用 ${block.neverCalledCount} 张；高价值冷却 ${block.highValueCoolingCount} 张（冷却且历史调用 ≥ 3）`,
      `链接构成：${links || '暂无'}`,
      ...common,
    ]
  }
  if (activeCardKind.value === 'curiosity') {
    const block = a.curiosity
    return [
      `好奇心卡在库 ${block.liveCount} 张；待探索 ${block.todoCount} / 探索中 ${block.doingCount} / 已求证 ${block.doneCount} / 已搁置 ${block.shelfCount}`,
      `有来源 ${block.sourcedCount} 张；有附件 ${block.assetCount} 张；有资源支撑 ${block.supportedCount} 张`,
      `超过 30 天未动 ${block.staleCount} 张；已转化 ${block.convertedCount} 张（独立事实标记，不混入状态桶）`,
      ...common,
    ]
  }
  const block = a.topic
  const statuses = block.statusDistribution.map(row => `${row.label} ${row.count}`).join(' / ')
  return [
    `选题卡在库 ${block.liveCount} 张；完成 / 发布态 ${block.completedCount} 张（只读 topicStatuses.terminal）`,
    `有计划 ${block.plannedCount} 张；进入三件事 ${block.focusEnteredCount} 张，从未进入 ${block.focusNeverCount} 张，平均 ${block.focusAverageEntered} 次`,
    `挂项目或指标 ${block.attachedCount} 张；有资源支撑 ${block.supportedCount} 张；本月新增 ${block.monthAddedCount} 张；近 30 天新增 ${block.recent30AddedCount} 张；有成果链接 ${block.outcomeCount} 张`,
    `选题状态分布：${statuses || '暂无'}`,
    ...common,
  ]
})

function resetProfileInsight(): void {
  profileInsightAbort?.abort()
  profileInsightAbort = null
  profileInsight.value = ''
  profileInsightError.value = ''
  profileInsightSaved.value = ''
  profileInsightState.value = 'idle'
}

async function generateProfileInsight(): Promise<void> {
  if (profileInsightState.value === 'run') return
  profileInsightState.value = 'run'
  profileInsightError.value = ''
  profileInsightAbort?.abort()
  profileInsightAbort = new AbortController()
  try {
    const [cfgMod, llm] = await Promise.all([
      import('@/shared/ai/config'),
      import('@/shared/ai/llm'),
    ])
    await cfgMod.loadAiConfig()
    if (!cfgMod.aiReady.value) {
      profileInsightState.value = 'off'
      showToast('请先在 设置 → AI 助手 完成接入')
      return
    }
    const focusText = heroFocusProjects.value.length
      ? heroFocusProjects.value.map(p => `${p.name}（${p.progress}%，未完成 ${p.open} 项）`).join('；')
      : '暂无主攻项目'
    const templates = await import('@/shared/ai/insightTemplates')
    const tpl = templates.templateFor('profile-insight')
    const templateExtra = tpl.extraQuestions || []
    const sectionBlock = templates.sectionPromptBlock(tpl)

    let linkDigest: string[] = []
    let linkRead = 0
    let linkFailed = 0
    if (activeLens.value === 'timeline' && timelineKind.value === 'resource') {
      const linkMod = await import('@/shared/ai/linkFetch')
      const targets = profileInsightSources.value.filter(row => row.url).slice(0, 12)
      const reads = await Promise.all(targets.map(async row => {
        const hit = await linkMod.fetchLinkText(row.url!)
        return { row, hit }
      }))
      for (const { row, hit } of reads) {
        if (hit.text) {
          linkRead += 1
          linkDigest.push(`【${row.title}】${hit.text.slice(0, 600)}`)
        } else {
          linkFailed += 1
        }
      }
    }

    const raw = await llm.chat({
      messages: [
        {
          role: 'system',
          content: [
            '你是一名严谨、克制的中文数据分析师与行动教练。只根据给定画像事实和方向树上下文分析，不编造数字、不做人格评判；数据不足时明确说明。',
            '不要标题、不要 Markdown、不要客套话。',
            sectionBlock,
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            `观察范围：${profileRangeLabel.value}`,
            `使命主线：${heroMission.value || '未填写'}`,
            `主攻项目：${focusText}`,
            cfgMod.aiConfig.value.aboutMe ? `用户自述：${cfgMod.aiConfig.value.aboutMe}` : '',
            '方向树上下文（六层：愿景 / 使命 / 战略目标 / 项目 / 成功指标 / 任务）：',
            ...directionContext.value.map(line => `- ${line}`),
            '当前范围事实：',
            ...profileInsightFacts.value.map(line => `- ${line}`),
            ...(linkDigest.length ? [`已读取的资源卡正文（${linkRead} 张，失败 ${linkFailed} 张）：`, ...linkDigest] : []),
            ...(templateExtra.length ? ['用户追加的问题（逐条回答）：', ...templateExtra.map(line => `- ${line}`)] : []),
          ].filter(Boolean).join('\n'),
        },
      ],
      jsonMode: true,
      maxTokens: 2400,
      temperature: 0.35,
      signal: profileInsightAbort.signal,
    })
    const parsed = llm.extractJson<unknown>(raw)
    const modelBodies = templates.sectionBodiesFrom(parsed, tpl)
    const clean = String(modelBodies['scope-conclusion'] || '').trim()
      || Object.values(modelBodies)[0]
      || raw.replace(/\s+/g, ' ').trim()
    profileInsight.value = clean
    profileInsightState.value = profileInsight.value ? 'done' : 'idle'

    try {
      const archive = await import('@/shared/ai/insightArchive')
      const dayKey = new Date().toLocaleDateString('sv-SE')
      const scopeKey = activeLens.value === 'timeline'
        ? `timeline:${timelineKind.value}:${dayKey}`
        : activeLens.value === 'analysis'
          ? `analysis:${activeCardKind.value}:${dayKey}`
          : `${activeLens.value}:${dayKey}`
      const templateVersion = tpl.version
      const titleFormat = tpl.titleFormat || '画像洞察 · {date}'
      const sectionKeys = tpl.sections.slice().sort((a, b) => a.order - b.order).map(s => s.key)
      const scopeLabel = `${profileRangeLabel.value} · ${dayKey}`
      const fallbackOf = (key: string): string => {
        if (key === 'sources-gaps') {
          return [
            `主攻项目：${focusText}`,
            `取证 ${profileInsightSources.value.length} 张卡（已读链接 ${profileInsightCoverage.value.read} · 仅标题 ${profileInsightCoverage.value.partial} · 失败 ${profileInsightCoverage.value.failed}${linkRead ? ` · 本次读正文 ${linkRead}` : ''}${linkFailed ? ` · 正文失败 ${linkFailed}` : ''}）`,
            '事实依据：',
            ...profileInsightFacts.value.map(line => `- ${line}`),
          ].join('\n')
        }
        return '模型本次未单独产出这一段。可按上方结论与下方事实依据自行判断；重新生成一次通常能补齐。'
      }
      const sectionBody: Record<string, string> = {}
      for (const key of sectionKeys) {
        const modelBody = modelBodies[key]
        if (key === 'sources-gaps') {
          sectionBody[key] = [modelBody, fallbackOf(key)].filter(Boolean).join('\n\n')
        } else {
          sectionBody[key] = modelBody || fallbackOf(key)
        }
      }
      const sectionTitle: Record<string, string> = {}
      for (const section of tpl.sections) sectionTitle[section.key] = section.title
      const result = archive.archiveInsight(
        { d: gd.value, persist: () => store.persist() },
        {
          reportType: 'profile-insight',
          scopeKey,
          scopeLabel,
          title: titleFormat.replace('{scope}', scopeLabel).replace('{date}', dayKey).slice(0, 80),
          summary: profileInsight.value,
          sections: sectionKeys.map(key => ({ key, title: sectionTitle[key] || key, body: sectionBody[key] })),
          sources: profileInsightSources.value,
          coverage: profileInsightCoverage.value,
          templateVersion,
        },
      )
      profileInsightSaved.value = result.receipt
    } catch (archiveError) {
      profileInsightSaved.value = `洞察已生成，但归档失败：${archiveError instanceof Error ? archiveError.message : String(archiveError)}`
    }
  } catch (error) {
    if ((error as Error).name === 'AbortError') return
    profileInsightError.value = error instanceof Error ? error.message : String(error)
    profileInsightState.value = 'idle'
  }
}

watch([activeLens, activeCardKind, timelineKind], resetProfileInsight)
watch(() => [route.query.view, route.hash] as const, ([view, hash]) => {
  if (view === 'timeline') activeLens.value = 'timeline'
  else if (view === 'analysis' || view === 'heatmap') activeLens.value = 'analysis'
  else if (view === 'lifecycle' || hash === '#lc-sec' || hash === '#lifecycle') activeLens.value = 'lifecycle'
  else if (view === 'overview') activeLens.value = 'overview'
})
</script>

<template>
  <div class="profile-layout" :style="profileRailResize.railStyle.value" :class="{ 'rail-resizing': profileRailResize.dragging.value }">
    <!-- ===== 左侧可折叠、可自由拖拽画像命令栏 ===== -->
    <ProfileCommandRail
      :collapsed="railCollapsed"
      :active-lens="activeLens"
      :active-kind="activeCardKind"
      :analysis="cardAnalysis"
      :stats="dashStats"
      :year="dashYear"
      :entropy="libraryTagEntropy"
      :today-import="todayImportCount"
      :timeline-count="timelineRecentCount"
      :error-count="errorLogCount"
      :refreshing="heroRefreshing"
      :last-updated-at="heroLastRefreshedAt"
      :refresh-error="heroRefreshError"
      @toggle-collapse="toggleRailCollapsed"
      @select-lens="activateLens"
      @select-kind="onRailSelectKind"
      @drill="onLibraryPulseDrill"
      @month-added="openLibraryAdded"
      @tag="openTagDistribution"
      @index-help="openZhiyuanIndexHelp"
      @open-log="openLog('log')"
      @export-error="exportErrorLog"
      @refresh="onHeroRefresh"
    />

    <RailResizer
      v-if="!railCollapsed"
      :value="profileRailResize.railWidth.value"
      :min="profileRailResize.minWidth"
      :max="profileRailResize.maxWidth"
      :dragging="profileRailResize.dragging.value"
      label="拖拽调整画像命令栏宽度，双击恢复默认 304px"
      @start="profileRailResize.startDrag"
      @reset="profileRailResize.resetWidth"
      @keydown="profileRailResize.onKeydown"
    />

    <!-- ===== 右侧主舞台 ===== -->
    <div class="profile-stage">
      <!-- 50px 轻量舞台栏 -->
      <header class="stage-bar" aria-label="画像洞察舞台控制栏">
        <div class="stage-left">
          <button
            v-if="railCollapsed"
            type="button"
            class="rail-expand-btn"
            title="展开画像命令栏"
            aria-label="展开画像命令栏"
            @click="toggleRailCollapsed"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
              <rect x="2" y="2.5" width="12" height="11" rx="2" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" />
              <path d="M9 6.2L10.8 8 9 9.8" />
            </svg>
          </button>

          <div class="stage-readings" aria-label="实时画像读数">
            <button type="button" class="reading-item" title="点击打开今日战报" @click="openDayBattle(todayStr)">
              <span>今日热力</span><b>{{ todayScoreVal }} 分</b>
            </button>
            <span class="reading-sep" aria-hidden="true" />
            <button type="button" class="reading-item" title="点击查看本年活跃日清单" @click="onYearDrill('yr-active')">
              <span>本年活跃</span><b>{{ yearActiveDays }}d</b>
            </button>
            <span class="reading-sep" aria-hidden="true" />
            <button type="button" class="reading-item" title="点击查看主攻动作流水" @click="openLogFocus()">
              <span>精力落主攻</span><b>{{ cardAnalysis.focusShare }}%</b>
            </button>
          </div>
        </div>

        <div class="stage-seg" role="tablist" aria-label="画像洞察观测视角">
          <button
            v-for="lens in LENS_META"
            :id="`pi-lens-tab-${lens.key}`"
            :key="lens.key"
            type="button"
            class="seg-btn"
            :class="{ active: activeLens === lens.key }"
            :data-profile-view="lens.key"
            role="tab"
            :aria-selected="activeLens === lens.key"
            :aria-controls="`pi-lens-panel-${lens.key}`"
            :tabindex="activeLens === lens.key ? 0 : -1"
            @click="activateLens(lens.key)"
            @keydown="onLensKeydown($event, lens.key)"
          >
            <span>{{ lens.label }}</span>
            <span v-if="lens.key === 'lifecycle' && highValueCoolingCount > 0" class="seg-warn-dot" aria-hidden="true" />
          </button>
        </div>

        <div class="stage-right">
          <button
            class="stage-ai-btn"
            :class="{ on: profileInsightState === 'done' || profileInsightState === 'run' }"
            type="button"
            :disabled="profileInsightState === 'run'"
            aria-controls="pi-ai-insight"
            :aria-expanded="profileInsightState !== 'idle' || !!profileInsight || !!profileInsightError"
            @click="generateProfileInsight"
          >
            <Icon name="sparkle" :size="13" />
            {{ profileInsightState === 'run' ? '分析中…' : profileInsightState === 'done' ? '重新洞察' : 'AI 洞察' }}
          </button>
          <button class="stage-ai-btn" type="button" :disabled="weeklyBusy" @click="generateResourceWeekly">
            <Icon name="sparkle" :size="13" />
            {{ weeklyBusy ? '准备中…' : '本周资源周报' }}
          </button>
          <ExportMenu @pick="onHeroExport" />
        </div>
      </header>

      <!-- 主画布 -->
      <div class="profile-canvas">
        <div class="profile-canvas-inner">
          <!-- 模块级 AI 洞察归档横幅 -->
          <section
            v-if="profileInsightState !== 'idle' || profileInsight || profileInsightError"
            id="pi-ai-insight"
            class="pi-ai-insight"
            :data-state="profileInsightState"
            role="status"
            aria-live="polite"
            aria-label="模块 AI 洞察"
          >
            <div class="pi-ai-head">
              <span><Icon name="sparkle" :size="14" /> {{ profileRangeLabel }} · AI 洞察</span>
              <button type="button" title="收起本次洞察" @click="resetProfileInsight">×</button>
            </div>
            <p v-if="profileInsightState === 'run'" class="pi-ai-loading">正在基于当前{{ profileRangeLabel }}的模块数据形成行为洞察与深层剖析…</p>
            <p v-else-if="profileInsight" class="pi-ai-copy">{{ profileInsight }}</p>
            <p v-else class="pi-ai-empty">{{ profileInsightError || '请先在设置中完成 AI 接入。' }}</p>
            <small v-if="profileInsightSaved" class="pi-ai-saved">{{ profileInsightSaved }}</small>
            <small v-else>生成后自动归档为「AI 洞察卡」，可在卡片池与时间轴复读。</small>
          </section>

          <!-- ===== 视角 1：总览与年度脉搏 ===== -->
          <section
            v-if="visitedLenses.overview"
            v-show="activeLens === 'overview'"
            id="pi-lens-panel-overview"
            class="profile-lens-panel"
            role="tabpanel"
            aria-labelledby="pi-lens-tab-overview"
          >
            <PiAnnualHeatmap
              :stats="dashStats"
              :year="dashYear"
              :sel-day="dashSelDay"
              :events="timelineEvents"
              :live-link="linkCardCount"
              @update:year="dashYear = $event"
              @update:sel-day="dashSelDay = $event"
              @open-battle="openDayBattle"
            />

            <PiLibraryPulse
              section="health"
              :analysis="cardAnalysis"
              :stats="dashStats"
              :year="dashYear"
              :entropy="libraryTagEntropy"
              :today-import="todayImportCount"
              @drill="onLibraryPulseDrill"
              @tag="openTagDistribution"
              @month-added="openLibraryAdded"
              @index-help="openZhiyuanIndexHelp"
            />

            <PiDailyFocusPanel :analysis="cardAnalysis" @drill="onFocusDrill" />
          </section>

          <!-- ===== 视角 2：卡片分析工作台 ===== -->
          <section
            v-if="visitedLenses.analysis"
            v-show="activeLens === 'analysis'"
            id="pi-lens-panel-analysis"
            class="profile-lens-panel"
            role="tabpanel"
            aria-labelledby="pi-lens-tab-analysis"
          >
            <div class="pi-work-card">
              <div class="pi-kind-strip">
                <div class="pi-kind-pills" role="tablist" aria-label="卡片类型">
                  <button
                    v-for="k in (['task', 'resource', 'curiosity', 'topic'] as const)"
                    :key="k"
                    type="button"
                    class="pi-kind-pill"
                    :class="{ on: activeCardKind === k }"
                    role="tab"
                    :aria-selected="activeCardKind === k"
                    :data-kind="k"
                    @click="activeCardKind = k"
                  >
                    <span>{{ CARD_KIND_LABEL[k] }}</span>
                    <b>{{ cardAnalysis.kindCounts[k] }}</b>
                  </button>
                </div>
                <span class="pi-kind-scope"><Icon name="calendar" :size="12" /> 当前快照 · 排除回收站</span>
              </div>

              <PiCardAnalysis
                v-model:kind="activeCardKind"
                :analysis="cardAnalysis"
                :lc-cards="lcCards"
                :focus-filter="lcFocus"
                hide-header
                hide-focus
                hide-lifecycle
                @open-card="openAnalysisCard"
                @goto-desk="router.push('/')"
                @lc-locate="onLcLocate"
                @lc-archive="onLcArchive"
                @lc-snooze="onLcSnooze"
                @lc-reactivate="onLcReactivate"
                @lc-set-days="onLcSetDays"
                @lc-settings="lcSetOpen = true"
              />
            </div>
          </section>

          <!-- ===== 视角 3：近 30 天时间轴 ===== -->
          <section
            v-if="visitedLenses.timeline"
            v-show="activeLens === 'timeline'"
            id="pi-lens-panel-timeline"
            class="profile-lens-panel"
            role="tabpanel"
            aria-labelledby="pi-lens-tab-timeline"
          >
            <div class="pi-work-card">
              <PiTimeline
                :events="timelineEvents"
                :data="gd"
                @open="openTimelineEntry"
                @open-link="openTimelineEntryLink"
                @filter="timelineKind = $event"
              />
            </div>
          </section>

          <!-- ===== 视角 4：资源生命周期与高价值唤醒 ===== -->
          <section
            v-if="visitedLenses.lifecycle"
            v-show="activeLens === 'lifecycle'"
            id="pi-lens-panel-lifecycle"
            class="profile-lens-panel"
            role="tabpanel"
            aria-labelledby="pi-lens-tab-lifecycle"
          >
            <div id="lc-sec" class="pi-work-card">
              <div class="pi-lc-head">
                <div>
                  <h2>资源生命周期与高价值沉睡证据唤醒</h2>
                  <p>活跃 / 冷却 / 归档，把仍有价值的证据重新带回工作面。</p>
                </div>
                <button type="button" class="pi-btn sm line pi-lc-settings" @click="lcSetOpen = true">
                  <Icon name="settings" :size="13" /> 阈值设置
                </button>
              </div>
              <div class="pi-lc-body">
                <LifecyclePanel
                  kind="all"
                  :cards="lcCards"
                  :focus="lcFocus"
                  @locate="onLcLocate"
                  @archive="onLcArchive"
                  @snooze="onLcSnooze"
                  @reactivate="onLcReactivate"
                  @set-days="onLcSetDays"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- ===== 既有弹窗与抽屉全量保留 ===== -->
    <PiLifecycleSettingsModal
      :open="lcSetOpen"
      :default-draft="lcDefaultDraft"
      :cards="lcCards"
      @close="lcSetOpen = false"
      @save-default="saveLcDefault"
      @update:default-draft="lcDefaultDraft = $event"
      @set-days="onLcSetDays"
    />

    <DashboardLogDrawer
      :open="logOpen"
      :events="timelineEvents"
      :data="gd"
      :preset="logPreset"
      @close="logOpen = false"
    />

    <TaskDetailDrawer ref="taskDetailRef" />

    <PiTagDistributionDrawer
      :open="tagInsightOpen"
      :entropy="libraryTagEntropy"
      :resources="gResLive"
      :tasks="gTaskLive"
      :curiosities="gCurioLive"
      :topics="gTopicLive"
      @close="tagInsightOpen = false"
      @optimize="runTagOptimizeAi"
    />

    <AiDrawer v-if="tagAiJob" :job="tagAiJob" :job-key="tagAiJob.key" @close="tagAiJob = null" />
    <AiDrawer v-if="weeklyJob" :job="weeklyJob" @close="weeklyJob = null" />

    <PiMetricDetailDrawer
      :open="!!statDrawer"
      :title="statDrawerTitle"
      :rows="statShown"
      :filtered-count="statFiltered.length"
      :total-count="statList.length"
      :search="statSearch"
      :page="statPage"
      :page-count="statPageCount"
      :page-size="STAT_PAGE"
      :reconcile="statReconcile"
      :reconcile-note="statReconcileNote"
      @close="statDrawer = ''"
      @update:search="statSearch = $event"
      @page="statGo"
      @open-card="openStatCard"
    />

    <PiMetricDetailDrawer
      :open="libraryAddedOpen"
      :title="libraryAddedTitle"
      :rows="libraryAddedRows"
      :filtered-count="libraryAddedFiltered.length"
      :total-count="libraryAddedCards.length"
      :search="libraryAddedSearch"
      :page="libraryAddedPage"
      :page-count="libraryAddedPageCount"
      :page-size="LIBRARY_ADDED_PAGE_SIZE"
      :reconcile="libraryAddedReconcile"
      :reconcile-note="libraryAddedNote"
      @close="libraryAddedOpen = false"
      @update:search="libraryAddedSearch = $event; libraryAddedPage = 1"
      @page="pageLibraryAdded"
      @open-card="openLibraryAddedCard"
    />

    <PiZhiyuanIndexDrawer
      :open="zhiyuanIndexHelpOpen"
      :index="zhiyuanIndexHelp"
      @close="zhiyuanIndexHelpOpen = false"
    />

    <PiYearMetricDrawer
      :open="!!yearMetricDrawer"
      :mode="yearMetricMode"
      :title="yearMetricTitle"
      :note="yearMetricNote"
      :days="yearMetricDays"
      :cards="yearMetricCardRows"
      @close="yearMetricDrawer = ''"
      @open-day="openYearMetricDay"
      @open-card="openYearMetricCard"
    />

    <PiMetricDetailDrawer
      :open="!!extraDrillKey"
      :title="extraDrillMeta.title"
      :rows="extraDrillShown"
      :filtered-count="extraDrillFiltered.length"
      :total-count="extraDrillMeta.rows.length"
      :search="extraDrillSearch"
      :page="extraDrillPage"
      :page-count="extraDrillPageCount"
      :page-size="EXTRA_DRILL_PAGE_SIZE"
      :reconcile="extraDrillMeta.reconcile"
      :reconcile-note="extraDrillMeta.note"
      @close="extraDrillKey = ''"
      @update:search="extraDrillSearch = $event; extraDrillPage = 1"
      @page="pageExtraDrill"
      @open-card="openExtraDrillCard"
    />

    <TodayBattleHost ref="battleHost" />

    <Drawer
      :open="!!insightDetail"
      :title="insightDetail?.title || 'AI 洞察'"
      icon="sparkle"
      width="680px"
      @close="insightDetailId = ''"
    >
      <InsightPanorama v-if="insightDetail" :card="insightDetail" />
    </Drawer>
  </div>
</template>

<style scoped src="./ProfileInsights.css"></style>
