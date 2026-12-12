<script setup lang="ts">
/**
 * 知源 V5 瘦身版 · 知源品牌页（资源盘点与资产驾驶舱）
 *
 * 彻底移除已退役的方向台 / 任务卡 / 选题卡 / 好奇心卡 / 今日三件事残留，
 * 100% 围绕资源卡全生命周期：采集入库 → 免审核 AI 赋能 → 高频复用 → 沉睡唤醒 → 策展转化。
 */
defineOptions({ name: 'ProfileInsightsView' })
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '@/shared/components/Icon.vue'
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import ExportMenu from '@/newtab/components/dashboard/ExportMenu.vue'
import PiZhiyuanIndexDrawer from '@/newtab/components/profile/PiZhiyuanIndexDrawer.vue'
import PiLifecycleSettingsModal from '@/newtab/components/profile/PiLifecycleSettingsModal.vue'
import { AiDrawer } from '@/newtab/components/lazyAiDrawer'
import { useAppStore } from '@/newtab/stores/app'
import { useRailToggleShortcut } from '@/newtab/composables/useRailToggleShortcut'
import { useResizableRail } from '@/newtab/composables/useResizableRail'
import { useResourceOpen } from '@/newtab/composables/useResourceOpen'
import { showToast } from '@/shared/components/toast'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { downloadText, stampDay } from '@/shared/utils/download'
import { computeTagEntropy } from '@/shared/utils/reviewReport'
import { readEventLog, initEventLog, type CardEvent } from '@/shared/utils/eventLog'
import { K } from '@/shared/storage/keys'
import { saveUIPrefs } from '@/shared/storage/repository'
import { recordResourceOpen } from '@/shared/storage/stats'
import {
  coolingDefaultDaysOf,
  reactivateCard,
  setCoolingDays,
  setCoolingDefaultDays,
} from '@/shared/utils/lifecycle'
import { resourceFoldersOf, resourceFolderMirrorsOf } from '@/shared/storage/resourceFolders'
import {
  autoEnrichResourceCard,
  dormantDaysOf,
  isResourceEnriched,
  pickActivationResources,
  runAutoEnrichQueue,
  type BatchEnrichProgress,
} from '@/shared/ai/resourceAutoEnrich'
import { getResourceJudgeBasis } from '@/shared/ai/config'
import type { AiJob } from '@/shared/ai/job'
import type { AppData, ResourceCard } from '@/shared/models'
import type { LifecycleCard } from '@/newtab/components/LifecyclePanel.vue'
import {
  archivedResourcesOf,
  buildAnnualResourceHeatmap,
  computeResourceAssetIndex,
  curatedResourceIdSetOf,
  liveResourcesOf,
} from '@/shared/analytics/resourceAssetIndex'
import {
  zhiyuanGradeBandOf,
  zhiyuanNextGradeBandOf,
  type ZhiyuanIndexDimension,
} from '@/shared/analytics/zhiyuanIndex'

type BrandLens = 'overview' | 'quality' | 'lifecycle' | 'timeline'
type LifecycleBucket = 'cooling' | 'cold' | 'archived'

const router = useRouter()
const route = useRoute()
const store = useAppStore()
const gd = computed<AppData>(() => store.data!)
const { openResourceLink } = useResourceOpen({ store, d: gd })

/* ===== 左侧命令栏折叠与拖拽调宽 ===== */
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
  defaultWidth: 268,
  minWidth: 236,
  maxWidth: 420,
  cssVarName: '--pi-rail-w',
})

/* ===== 四大盘点视角 ===== */
const LENS_LIST: Array<{ key: BrandLens; label: string; shortLabel: string; sub: string; icon: string }> = [
  { key: 'overview', label: '资产总览', shortLabel: '资产总览', sub: '年度脉搏 · 健康对照 · 转化漏斗', icon: '◈' },
  { key: 'quality', label: '赋能与标签体检', shortLabel: '赋能与标签', sub: 'AI 覆盖率 · 常用夹 · 标签熵', icon: '✦' },
  { key: 'lifecycle', label: '沉睡与生命周期', shortLabel: '沉睡唤醒', sub: '高价值唤醒 · 零打开冷库', icon: '◐' },
  { key: 'timeline', label: '近 30 天动态', shortLabel: '动态时间轴', sub: '入库 · AI 赋能 · 策展引用', icon: '◷' },
]

function initialLens(): BrandLens {
  const v = String(route.query.view || '')
  if (v === 'quality' || v === 'analysis') return 'quality'
  if (v === 'lifecycle' || route.hash === '#lc-sec' || route.hash === '#lifecycle') return 'lifecycle'
  if (v === 'timeline') return 'timeline'
  return 'overview'
}
const activeLens = ref<BrandLens>(initialLens())
watch(() => [route.query.view, route.hash] as const, ([v, h]) => {
  if (v === 'quality' || v === 'analysis') activeLens.value = 'quality'
  else if (v === 'lifecycle' || h === '#lc-sec' || h === '#lifecycle') activeLens.value = 'lifecycle'
  else if (v === 'timeline') activeLens.value = 'timeline'
  else if (v === 'overview') activeLens.value = 'overview'
})

/* ===== 资源事件流（仅保留资源卡相关事件） ===== */
const eventLog = shallowRef<CardEvent[]>([])
async function refreshEventLog(): Promise<void> {
  const log = await readEventLog()
  eventLog.value = log.slice().reverse()
}
let eventRefreshTimer = 0
function onStorageChanged(changes: Record<string, chrome.storage.StorageChange>, area: string): void {
  if (area !== 'local') return
  const eventChange = changes[K.EVENT_LOG]
  if (!eventChange) return
  initEventLog(eventChange.newValue)
  window.clearTimeout(eventRefreshTimer)
  eventRefreshTimer = window.setTimeout(() => { void refreshEventLog() }, 120)
}
function onOpenTodayReportEvent(): void {
  todayReportOpen.value = true
}
onMounted(() => {
  void refreshEventLog()
  window.addEventListener('zy:open-today-report', onOpenTodayReportEvent)
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(onStorageChanged)
  }
})
onUnmounted(() => {
  window.clearTimeout(eventRefreshTimer)
  window.removeEventListener('zy:open-today-report', onOpenTodayReportEvent)
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.removeListener(onStorageChanged)
  }
})

/* ===== V5.1.0：今日战报弹窗 + 历史单日动态抽屉 + 指标详情侧滑抽屉 ===== */
type MetricDrawerKey =
  | 'total'
  | 'recent30Added'
  | 'recent30Calls'
  | 'curated'
  | 'enrichRate'
  | 'taggedRate'
  | 'cooling'
  | 'curatedRate'

const todayReportOpen = ref(false)
const dayDrawerDate = ref<string | null>(null)
const metricDrawerKey = ref<MetricDrawerKey | null>(null)

function dayKeyOfTs(ts?: number): string {
  if (!ts || ts <= 0) return ''
  const dt = new Date(ts)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

interface DayActivityItem {
  id: string
  kind: 'res' | 'curio'
  cardId: string
  title: string
  sub: string
  badge: string
  tone: 'ok' | 'accent' | 'muted'
}

function collectActivitiesForDay(dayKey: string): DayActivityItem[] {
  const out: DayActivityItem[] = []
  const seen = new Set<string>()
  for (const r of liveResources.value) {
    if (dayKeyOfTs(r.createdAt) === dayKey) {
      const k = `res-add:${r.id}`
      if (!seen.has(k)) {
        seen.add(k)
        out.push({ id: k, kind: 'res', cardId: r.id, title: r.title || '未命名资源', sub: r.usageScenario || r.description || r.link || '新入库资源卡', badge: '新入库', tone: 'accent' })
      }
    }
    if (dayKeyOfTs(r.aiTouchedAt) === dayKey) {
      const k = `res-ai:${r.id}`
      if (!seen.has(k)) {
        seen.add(k)
        out.push({ id: k, kind: 'res', cardId: r.id, title: r.title || '未命名资源', sub: r.usageScenario || 'AI 已自动直写是什么与有什么用', badge: 'AI 赋能', tone: 'ok' })
      }
    }
    if (dayKeyOfTs(r.lastCalledAt) === dayKey) {
      const k = `res-call:${r.id}`
      if (!seen.has(k)) {
        seen.add(k)
        out.push({ id: k, kind: 'res', cardId: r.id, title: r.title || '未命名资源', sub: `累计调出 ${r.callCount || 1} 次`, badge: '高频调出', tone: 'muted' })
      }
    }
  }
  for (const c of gd.value.curiosities || []) {
    if (c.lifecycleArchived) continue
    if (dayKeyOfTs(c.createdAt) === dayKey || dayKeyOfTs(c.updatedAt) === dayKey) {
      const k = `curio:${c.id}`
      if (!seen.has(k)) {
        seen.add(k)
        out.push({
          id: k,
          kind: 'curio',
          cardId: c.id,
          title: c.question.split('\n')[0] || '好奇心记录',
          sub: c.status === 'done' ? '已求证' : c.status === 'doing' ? '探索中' : c.status === 'shelf' ? '暂搁置' : '待探索',
          badge: '好奇心',
          tone: 'accent',
        })
      }
    }
  }
  return out
}

const todayActivities = computed(() => collectActivitiesForDay(heatmap.value.todayKey))
const todayReportStats = computed(() => {
  const k = heatmap.value.todayKey
  const added = liveResources.value.filter(r => dayKeyOfTs(r.createdAt) === k).length
  const enriched = liveResources.value.filter(r => dayKeyOfTs(r.aiTouchedAt) === k).length
  const called = liveResources.value.filter(r => dayKeyOfTs(r.lastCalledAt) === k).length
  const curios = (gd.value.curiosities || []).filter(c => !c.lifecycleArchived && (dayKeyOfTs(c.createdAt) === k || dayKeyOfTs(c.updatedAt) === k)).length
  return { added, enriched, called, curios }
})

const dayDrawerItems = computed(() => (dayDrawerDate.value ? collectActivitiesForDay(dayDrawerDate.value) : []))

function onHeatmapCellClick(cell: { day: string; isToday: boolean; isFuture: boolean; isOutsideYear?: boolean }): void {
  if (cell.isFuture || cell.isOutsideYear) return
  if (cell.isToday) {
    todayReportOpen.value = true
  } else {
    dayDrawerDate.value = cell.day
  }
}

/* ===== V5.1.1：画像页好奇心卡全维度分析与侧滑抽屉 ===== */
type CurioDrawerScope = 'all' | 'todo' | 'doing' | 'done' | 'shelf' | 'supported'
const curioDrawerScope = ref<CurioDrawerScope | null>(null)

const liveCuriosities = computed(() =>
  (gd.value.curiosities || [])
    .filter(c => !c.deletedAt && !c.lifecycleArchived)
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
)

const curioAnalysis = computed(() => {
  const list = liveCuriosities.value
  const d30 = Date.now() - 30 * 86_400_000
  let todo = 0
  let doing = 0
  let done = 0
  let shelf = 0
  let recent30 = 0
  const supportedSet = new Set((gd.value.curioSupportLinks || []).map(l => l.curioId))
  let supported = 0
  for (const c of list) {
    if (c.status === 'todo') todo++
    else if (c.status === 'doing') doing++
    else if (c.status === 'done') done++
    else if (c.status === 'shelf') shelf++
    if ((c.createdAt || 0) >= d30) recent30++
    if (supportedSet.has(c.id)) supported++
  }
  const total = list.length
  const settledRate = total ? Math.round((done / total) * 100) : 0
  const supportRate = total ? Math.round((supported / total) * 100) : 0
  return { total, todo, doing, done, shelf, recent30, supported, settledRate, supportRate, supportedSet }
})

const curioDrawerMeta = computed(() => {
  const scope = curioDrawerScope.value
  if (!scope) return null
  const list = liveCuriosities.value
  const st = curioAnalysis.value
  const map: Record<CurioDrawerScope, { title: string; value: string; desc: string; items: typeof list }> = {
    all: { title: '在池好奇心', value: `${st.total} 条`, desc: `近 30 天新增 ${st.recent30} 条 · 求证沉淀率 ${st.settledRate}%`, items: list },
    todo: { title: '待探索好奇心', value: `${st.todo} 条`, desc: '刚捕捉的问题与灵感，尚未展开求证', items: list.filter(c => c.status === 'todo') },
    doing: { title: '探索中好奇心', value: `${st.doing} 条`, desc: '正在持续追问与收集支持资源的线索', items: list.filter(c => c.status === 'doing') },
    done: { title: '已求证沉淀', value: `${st.done} 条`, desc: '已得出结论或转化为资源卡/策展台的好奇心', items: list.filter(c => c.status === 'done') },
    shelf: { title: '暂搁置好奇心', value: `${st.shelf} 条`, desc: '暂时搁置、后续可再重启的线索', items: list.filter(c => c.status === 'shelf') },
    supported: { title: '已挂支持资源', value: `${st.supported} 条`, desc: `支持资源挂载率 ${st.supportRate}%，已用资源池卡片完成求证关联`, items: list.filter(c => st.supportedSet.has(c.id)) },
  }
  return map[scope]
})

function openCurioDetail(id: string): void {
  emitOpenDrawer({ kind: 'curio', id })
}

function openActivityItem(item: DayActivityItem): void {
  emitOpenDrawer({ kind: item.kind, id: item.cardId })
}

function copyTodayReportText(): void {
  const s = todayReportStats.value
  const lines = [
    `【知源今日战报 · ${heatmap.value.todayKey}】`,
    `• 新入库资源：${s.added} 张`,
    `• AI 自动赋能：${s.enriched} 张`,
    `• 调出复用：${s.called} 张`,
    `• 好奇心记录：${s.curios} 条`,
    `• 当前连续活跃：${heatmap.value.currentStreak} 天`,
  ]
  if (todayActivities.value.length) {
    lines.push('', '今日动态明细：')
    todayActivities.value.slice(0, 12).forEach(it => lines.push(`- [${it.badge}] ${it.title}`))
  }
  void navigator.clipboard?.writeText(lines.join('\n')).then(
    () => showToast('今日战报已复制到剪贴板'),
    () => showToast('复制失败，请手动选中复制'),
  )
}

function openMetricDrawer(key: MetricDrawerKey): void {
  metricDrawerKey.value = key
}

const metricDrawerMeta = computed(() => {
  const k = metricDrawerKey.value
  const d30 = Date.now() - 30 * 86_400_000
  if (!k) return null
  if (k === 'total') {
    return {
      title: '在库有效资源',
      value: `${totalCount.value} 张`,
      desc: `排除回收站与已归档卡，当前有效在库资源卡（已 AI 赋能 ${enrichedResources.value.length} 张）。`,
      cards: liveResources.value.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 40),
      actionLabel: '',
      actionFn: null as null | (() => void),
    }
  }
  if (k === 'recent30Added') {
    const list = liveResources.value.filter(r => (r.createdAt || 0) >= d30).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    return {
      title: '近 30 天新增资源',
      value: `${recent30AddedCount.value} 张`,
      desc: '最近 30 天内新采集入库的资源卡，点击任意卡片可查看或补全赋能。',
      cards: list.slice(0, 40),
      actionLabel: '',
      actionFn: null as null | (() => void),
    }
  }
  if (k === 'recent30Calls') {
    const list = liveResources.value.filter(r => (r.lastCalledAt || 0) >= d30).sort((a, b) => (b.callCount || 0) - (a.callCount || 0))
    return {
      title: '近 30 天调出活跃资源',
      value: `${recent30CallsCount.value} 次`,
      desc: '最近 30 天内被打开或调出复用过的资源卡，按调用频次降序排列。',
      cards: list.slice(0, 40),
      actionLabel: '',
      actionFn: null as null | (() => void),
    }
  }
  if (k === 'curated' || k === 'curatedRate') {
    const idSet = curatedResourceIdSetOf(gd.value)
    const list = liveResources.value.filter(r => idSet.has(r.id)).sort((a, b) => (b.callCount || 0) - (a.callCount || 0))
    return {
      title: k === 'curatedRate' ? '策展台转化引用率' : '已入策展台资源',
      value: k === 'curatedRate' ? `${curatedRate.value}%` : `${curatedCount.value} 张`,
      desc: `共有 ${curatedCount.value} 张资源卡已关联至 ${activeCurationWorkspacesCount.value} 个策展专题节点。`,
      cards: list.slice(0, 40),
      actionLabel: '',
      actionFn: null as null | (() => void),
    }
  }
  if (k === 'enrichRate') {
    return {
      title: 'AI 赋能覆盖率',
      value: `${enrichRate.value}%`,
      desc: `已完成 ${enrichedResources.value.length}/${totalCount.value} 张，仍有 ${pendingEnrichResources.value.length} 张待补齐「是什么 + 有什么用」。`,
      cards: pendingEnrichResources.value.slice(0, 40),
      actionLabel: pendingEnrichResources.value.length > 0 ? `✦ 一键补齐待赋能 (${pendingEnrichResources.value.length})` : '',
      actionFn: pendingEnrichResources.value.length > 0 ? () => { metricDrawerKey.value = null; void runBatchEnrich(pendingEnrichResources.value) } : null,
    }
  }
  if (k === 'taggedRate') {
    const untagged = liveResources.value.filter(r => !(r.tags || []).some(t => t.trim()))
    return {
      title: '标签完整率',
      value: `${taggedRate.value}%`,
      desc: `均卡 ${avgTagsPerCard.value} 标签 · 信息熵 ${tagEntropy.value.toFixed(1)} bit · 当前还有 ${untagged.length} 张未打标资源。`,
      cards: (untagged.length ? untagged : liveResources.value).slice(0, 40),
      actionLabel: untagged.length > 0 ? `✦ AI 补齐未打标 (${untagged.length})` : '',
      actionFn: untagged.length > 0 ? () => { metricDrawerKey.value = null; void runBatchEnrich(untagged) } : null,
    }
  }
  // cooling
  return {
    title: '高价值冷却待唤醒',
    value: `${highValueCoolingCards.value.length} 张`,
    desc: `历史调用 ≥2 次但已沉睡 ≥${coolingThresholdDays.value} 天，点击卡片可直接打开并唤醒。`,
    cards: highValueCoolingCards.value.map(x => x.card).slice(0, 40),
    actionLabel: '',
    actionFn: null as null | (() => void),
  }
})

/* ===== 核心资源资产指标计算 ===== */
const coolingThresholdDays = ref<number>(coolingDefaultDaysOf() || 20)
const liveResources = computed<ResourceCard[]>(() => liveResourcesOf(gd.value))
const archivedResources = computed<ResourceCard[]>(() => archivedResourcesOf(gd.value))
const liveIdSet = computed(() => new Set(liveResources.value.map(r => r.id)))
const curatedIdSet = computed(() => curatedResourceIdSetOf(gd.value, liveIdSet.value))

const totalCount = computed(() => liveResources.value.length)
const enrichedResources = computed(() => liveResources.value.filter(r => isResourceEnriched(r)))
const pendingEnrichResources = computed(() =>
  liveResources.value
    .filter(r => !isResourceEnriched(r))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
)
const enrichRate = computed(() => totalCount.value ? Math.round((enrichedResources.value.length / totalCount.value) * 100) : 0)

const taggedCount = computed(() => liveResources.value.filter(r => (r.tags || []).some(t => t.trim())).length)
const taggedRate = computed(() => totalCount.value ? Math.round((taggedCount.value / totalCount.value) * 100) : 0)
const tagEntropy = computed(() => computeTagEntropy(liveResources.value.map(r => r.tags || [])))
const avgTagsPerCard = computed(() => {
  if (!totalCount.value) return '0.0'
  const sum = liveResources.value.reduce((acc, r) => acc + (r.tags || []).filter(t => t.trim()).length, 0)
  return (sum / totalCount.value).toFixed(1)
})

const recent30Cutoff = computed(() => Date.now() - 30 * 86_400_000)
const recent30AddedCount = computed(() => liveResources.value.filter(r => (r.createdAt || 0) >= recent30Cutoff.value).length)
const recent30CallsCount = computed(() => {
  const fromEvents = eventLog.value.filter(e => e.kind === 'resource' && e.action === 'call' && e.ts >= recent30Cutoff.value).length
  if (fromEvents > 0) return fromEvents
  return liveResources.value.filter(r => (r.lastCalledAt || 0) >= recent30Cutoff.value).reduce((s, r) => s + Math.max(1, r.callCount || 0), 0)
})
const reusedCount = computed(() => liveResources.value.filter(r => (r.callCount || 0) >= 2).length)
const reuseRate = computed(() => totalCount.value ? Math.round((reusedCount.value / totalCount.value) * 100) : 0)
const curatedCount = computed(() => curatedIdSet.value.size)
const curatedRate = computed(() => totalCount.value ? Math.round((curatedCount.value / totalCount.value) * 100) : 0)
const activeCurationWorkspacesCount = computed(() =>
  (gd.value.workspaces || []).filter(w => !w.archived && (gd.value.curationProjections || []).some(p => p.targetWsId === w.id && p.cardId && liveIdSet.value.has(p.cardId))).length,
)

/* ===== 知源资产指数（5 维资源卡重构版） ===== */
const assetIndex = computed(() => computeResourceAssetIndex(gd.value))
const gradeBand = computed(() => zhiyuanGradeBandOf(assetIndex.value.score))
const nextGradeBand = computed(() => zhiyuanNextGradeBandOf(assetIndex.value.score))
const pointsToNextGrade = computed(() => nextGradeBand.value ? Math.max(0, nextGradeBand.value.min - assetIndex.value.score) : 0)
const weakestDim = computed<ZhiyuanIndexDimension>(() =>
  assetIndex.value.dimensions.reduce((weakest, dim) => {
    const r = dim.score / Math.max(1, dim.max)
    const wr = weakest.score / Math.max(1, weakest.max)
    return r < wr ? dim : weakest
  }),
)
const weakestTip = computed(() => {
  const key = weakestDim.value.key
  if (key === 'enrich') {
    return pendingEnrichResources.value.length > 0
      ? `还有 ${pendingEnrichResources.value.length} 张待 AI 赋能，点击下方「补齐待赋能」可一次免审核直写。`
      : '保持新采集资源及时完成 AI 赋能，即可维持高分。'
  }
  if (key === 'recall') return '从「沉睡唤醒」中挑 2–3 张高价值旧卡重新打开，拉升复用活水。'
  if (key === 'curation') return '将高频复用资源关联到对应策展专题节点，形成可交付资产。'
  if (key === 'tags') return '给未打标资源补齐标签，或直接触发 AI 自动打标。'
  return '保持稳定的资源采集节奏，持续沉淀高质量参考。'
})
const indexDrawerOpen = ref(false)

/* ===== 52 周单行铺满热力图 ===== */
const heatmap = computed(() => buildAnnualResourceHeatmap(gd.value, eventLog.value))

/* ===== 常用夹资产健康度 ===== */
interface FolderHealthRow {
  id: string
  name: string
  total: number
  enriched: number
  pendingCards: ResourceCard[]
  pct: number
}
const folderHealthRows = computed<FolderHealthRow[]>(() => {
  const folders = resourceFoldersOf(gd.value)
  const mapById = new Map(liveResources.value.map(r => [r.id, r]))
  return folders.map(f => {
    const mirrors = resourceFolderMirrorsOf(gd.value, f.id)
    const cards: ResourceCard[] = []
    const seen = new Set<string>()
    for (const m of mirrors) {
      const live = mapById.get(m.resourceId)
      if (!live || seen.has(live.id)) continue
      seen.add(live.id)
      cards.push(live)
    }
    const pendingCards = cards.filter(c => !isResourceEnriched(c))
    const enriched = cards.length - pendingCards.length
    const pct = cards.length ? Math.round((enriched / cards.length) * 100) : 100
    return { id: f.id, name: f.name, total: cards.length, enriched, pendingCards, pct }
  }).slice(0, 6)
})

/* ===== 高频复用 Top 5 ===== */
const topReusedCards = computed(() =>
  liveResources.value
    .slice()
    .sort((a, b) => (b.callCount || 0) - (a.callCount || 0) || (b.lastCalledAt || 0) - (a.lastCalledAt || 0))
    .slice(0, 5),
)

function curationCountOf(cardId: string): number {
  return new Set(
    (gd.value.curationProjections || [])
      .filter(p => p.cardId === cardId && p.targetWsId)
      .map(p => p.targetWsId as string),
  ).size
}

/* ===== 标签分布 Top 8 & 秩序体检 ===== */
const tagStats = computed(() => {
  const freq = new Map<string, number>()
  for (const r of liveResources.value) {
    for (const t of new Set((r.tags || []).map(s => s.trim()).filter(Boolean))) {
      freq.set(t, (freq.get(t) || 0) + 1)
    }
  }
  const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1])
  const max = sorted[0]?.[1] || 1
  const isolated = sorted.filter(([, c]) => c === 1).map(([t]) => t)
  return {
    totalUnique: sorted.length,
    top8: sorted.slice(0, 8).map(([tag, count]) => ({ tag, count, pct: Math.round((count / max) * 100) })),
    isolatedCount: isolated.length,
    isolatedPreview: isolated.slice(0, 4).map(t => `#${t}`).join('、'),
  }
})

const linkReadabilityStats = computed(() => {
  const total = liveResources.value.length
  const fullReadable = liveResources.value.filter(r => r.aiProvenance && !r.aiProvenance.partial).length
  const partialOrPending = total - fullReadable
  const pct = total ? Math.round((fullReadable / total) * 100) : 0
  return { fullReadable, partialOrPending, pct }
})

/* ===== 沉睡与生命周期三桶 ===== */
const activeBucket = ref<LifecycleBucket>('cooling')
const highValueCoolingCards = computed(() => {
  const threshold = coolingThresholdDays.value
  const activationMap = new Map(
    pickActivationResources(liveResources.value, new Set(), 0, 24).map(x => [x.card.id, x]),
  )
  return liveResources.value
    .filter(r => dormantDaysOf(r) >= threshold && (r.callCount || 0) >= 2)
    .sort((a, b) => (b.callCount || 0) - (a.callCount || 0) || dormantDaysOf(b) - dormantDaysOf(a))
    .map(card => ({
      card,
      dormant: dormantDaysOf(card),
      reason: activationMap.get(card.id)?.reason || '历史高频复用资产，适合结合当前重点重新检视',
      tip: (card.usageScenario || card.description || '点击打开原文或查看详情，立即唤醒复用').split('\n')[0],
    }))
})
const neverOpenedColdCards = computed(() =>
  liveResources.value
    .filter(r => (r.callCount || 0) === 0 && dormantDaysOf(r) >= 7)
    .sort((a, b) => dormantDaysOf(b) - dormantDaysOf(a))
    .map(card => ({ card, dormant: dormantDaysOf(card) })),
)

const lcSetOpen = ref(false)
const lcDefaultDraft = ref<number>(coolingThresholdDays.value)
const lcResourceCards = computed<LifecycleCard[]>(() =>
  (gd.value.resources || []).filter(r => !r.deletedAt && !r.isThesis) as unknown as LifecycleCard[],
)
function saveLcDefault(): void {
  const v = Math.min(365, Math.max(1, Math.round(Number(lcDefaultDraft.value) || 20)))
  lcDefaultDraft.value = v
  coolingThresholdDays.value = v
  saveUIPrefs({ coolingDaysDefault: v })
  setCoolingDefaultDays(v)
  store.persist()
  lcSetOpen.value = false
  showToast(`默认冷却阈值已设为 ${v} 天`)
}
function onLcSetDays(id: string, days: number | null): void {
  const card = (gd.value.resources || []).find(r => r.id === id)
  if (!card) return
  setCoolingDays(card, days)
  store.persist()
}

function wakeAndOpenCard(card: ResourceCard): void {
  reactivateCard(card)
  recordResourceOpen(gd.value, card)
  store.persist()
  if (!openResourceLink(card)) {
    emitOpenDrawer({ kind: 'res', id: card.id })
  }
  showToast(`已唤醒「${card.title || '未命名资源'}」`)
}

function archiveResourceCard(card: ResourceCard): void {
  card.lifecycleArchived = true
  card.updatedAt = Date.now()
  store.persist()
  showToast(`已移入归档「${card.title || '未命名资源'}」`)
}

function restoreArchivedCard(card: ResourceCard): void {
  card.lifecycleArchived = false
  reactivateCard(card)
  store.persist()
  showToast(`已恢复在库「${card.title || '未命名资源'}」`)
}

/* ===== 近 30 天资源动态时间轴 ===== */
interface ResourceTimelineItem {
  id: string
  cardId: string
  day: string
  ts: number
  title: string
  sub: string
  badge: string
  tone: 'accent' | 'ok' | 'muted'
}
const recentTimelineGroups = computed<Array<{ day: string; label: string; items: ResourceTimelineItem[] }>>(() => {
  const cutoff = recent30Cutoff.value
  const items: ResourceTimelineItem[] = []
  const todayStr = new Date().toLocaleDateString('sv-SE')
  const yestStr = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE')

  for (const r of liveResources.value) {
    if ((r.createdAt || 0) >= cutoff) {
      const day = new Date(r.createdAt).toLocaleDateString('sv-SE')
      items.push({
        id: `c-${r.id}`,
        cardId: r.id,
        day,
        ts: r.createdAt,
        title: `资源入库：${r.title || '未命名资源'}`,
        sub: isResourceEnriched(r) ? '已完成 AI 赋能与用途提炼' : '待 AI 赋能 · 点击可立即写入',
        badge: '新入库',
        tone: 'accent',
      })
    }
    if (r.aiTouchedAt && r.aiTouchedAt >= cutoff) {
      const day = new Date(r.aiTouchedAt).toLocaleDateString('sv-SE')
      items.push({
        id: `a-${r.id}`,
        cardId: r.id,
        day,
        ts: r.aiTouchedAt,
        title: `AI 免审核赋能：${r.title || '未命名资源'}`,
        sub: (r.usageScenario || r.description || '已补齐核心定位与使用场景').split('\n')[0],
        badge: '✦ AI 赋能',
        tone: 'ok',
      })
    }
  }

  items.sort((a, b) => b.ts - a.ts)
  const grouped = new Map<string, ResourceTimelineItem[]>()
  for (const item of items.slice(0, 40)) {
    const arr = grouped.get(item.day) || []
    arr.push(item)
    grouped.set(item.day, arr)
  }

  return [...grouped.entries()].map(([day, list]) => ({
    day,
    label: day === todayStr ? `今天 · ${day.slice(5)}` : day === yestStr ? `昨天 · ${day.slice(5)}` : day.slice(5),
    items: list,
  }))
})
const timelineEventCount = computed(() => recentTimelineGroups.value.reduce((s, g) => s + g.items.length, 0))

/* ===== 免审核 AI 批量 / 整夹 / 单卡直写引擎 ===== */
const aiQueueActive = ref(false)
const aiQueueProgress = ref<BatchEnrichProgress>({ done: 0, total: 0, currentId: '', currentTitle: '' })
const singleEnrichingId = ref('')
let queueAbort: AbortController | null = null

async function runSingleEnrich(card: ResourceCard): Promise<void> {
  if (singleEnrichingId.value || aiQueueActive.value) return
  singleEnrichingId.value = card.id
  const res = await autoEnrichResourceCard(gd.value, card)
  singleEnrichingId.value = ''
  if (res.needConfig) {
    showToast('请先在全局设置配置 AI 模型', {
      label: '去配置',
      cb: () => void router.push('/settings?page=ai'),
    })
    return
  }
  if (!res.ok) {
    showToast(`AI 写入失败：${res.error || '未知错误'}`)
    return
  }
  store.persist()
  showToast(`✦ 已免审核直写「${card.title || '资源卡'}」`)
}

async function runBatchEnrich(cards: ResourceCard[], label = '待赋能资源'): Promise<void> {
  if (!cards.length) {
    showToast('当前没有待 AI 赋能的资源卡')
    return
  }
  if (aiQueueActive.value) return
  aiQueueActive.value = true
  queueAbort = new AbortController()
  aiQueueProgress.value = { done: 0, total: cards.length, currentId: '', currentTitle: '' }

  const res = await runAutoEnrichQueue(gd.value, cards, {
    signal: queueAbort.signal,
    onProgress: (p) => { aiQueueProgress.value = p },
    onCardDone: (r) => {
      if (r.ok) store.persist()
    },
  })
  aiQueueActive.value = false
  queueAbort = null
  if (res.needConfig) {
    showToast('请先在全局设置配置 AI 模型', {
      label: '去配置',
      cb: () => void router.push('/settings?page=ai'),
    })
    return
  }
  showToast(`${label}处理完成：成功 ${res.success} 张${res.failed ? `，失败 ${res.failed} 张` : ''}${res.stopped ? '（已中止）' : ''}`)
}

function stopBatchEnrich(): void {
  queueAbort?.abort()
}

/* ===== AI 全库资源盘点横幅 ===== */
const auditBannerOpen = ref(false)
const auditRunning = ref(false)
const auditSummary = ref('')
const auditSourceNote = ref('')

function buildLocalAuditSummary(): string {
  const topCool = highValueCoolingCards.value.slice(0, 2).map(x => `《${x.card.title || '未命名'}》`).join('、')
  const parts = [
    `全库有效资源 ${totalCount.value} 张，已完成 AI 赋能 ${enrichedResources.value.length} 张（${enrichRate.value}%），近 30 天累计调出 ${recent30CallsCount.value} 次，策展台引用转化 ${curatedRate.value}%。`,
  ]
  if (highValueCoolingCards.value.length > 0) {
    parts.push(`发现 ${highValueCoolingCards.value.length} 张高价值旧卡沉睡超过 ${coolingThresholdDays.value} 天${topCool ? `（含 ${topCool}）` : ''}，建议优先唤醒。`)
  }
  if (pendingEnrichResources.value.length > 0) {
    parts.push(`另有 ${pendingEnrichResources.value.length} 张资源待 AI 赋能，一键批量直写即可补齐「它是什么 / 它有什么用」并拉升资产指数。`)
  } else {
    parts.push('全库资源已 100% 完成 AI 赋能，当前资产结构健康。')
  }
  return parts.join('')
}

async function runFullLibraryAudit(): Promise<void> {
  if (auditRunning.value) return
  auditBannerOpen.value = true
  auditRunning.value = true
  try {
    const [cfgMod, llm] = await Promise.all([
      import('@/shared/ai/config'),
      import('@/shared/ai/llm'),
    ])
    await cfgMod.loadAiConfig()
    if (!cfgMod.aiReady.value) {
      auditSummary.value = buildLocalAuditSummary()
      auditSourceNote.value = '基于本地全库统计即时生成（配置 AI 模型后可结合你的「资源判断依据」深度诊断）'
      return
    }
    const basis = getResourceJudgeBasis()
    const coolingPreview = highValueCoolingCards.value.slice(0, 5).map(x => `${x.card.title}（沉睡${x.dormant}天，调用${x.card.callCount || 0}次）`).join('；')
    const topPreview = topReusedCards.value.slice(0, 5).map(r => `${r.title}（调用${r.callCount || 0}次）`).join('；')
    const raw = await llm.chat({
      messages: [
        {
          role: 'system',
          content: '你是知源调度台的资源资产盘点助手。请严格基于给定统计与用户资源判断依据，用 1 段简洁克制的中文（120~180字）输出全库盘点结论与 2 条立即可执行的动作建议。不要标题、不要 Markdown 符号、不编造数据。',
        },
        {
          role: 'user',
          content: [
            `用户资源判断依据：${basis.combined || '未填写'}`,
            `全库统计：在库 ${totalCount.value} 张，AI 赋能 ${enrichedResources.value.length} 张（${enrichRate.value}%），待赋能 ${pendingEnrichResources.value.length} 张，标签完整率 ${taggedRate.value}%，近 30 天新增 ${recent30AddedCount.value} 张，近 30 天调出 ${recent30CallsCount.value} 次，策展引用 ${curatedCount.value} 张（${curatedRate.value}%），资产指数 ${assetIndex.value.score}/100（最短板：${weakestDim.value.label}）。`,
            coolingPreview ? `高价值冷却卡：${coolingPreview}` : '高价值冷却卡：暂无',
            topPreview ? `高频复用 Top 5：${topPreview}` : '',
          ].filter(Boolean).join('\n'),
        },
      ],
      maxTokens: 420,
      temperature: 0.3,
    })
    auditSummary.value = raw.replace(/\s+/g, ' ').trim() || buildLocalAuditSummary()
    auditSourceNote.value = '已结合你的「资源判断依据」与本地全库统计生成 · 免人工审核直达治理'
  } catch {
    auditSummary.value = buildLocalAuditSummary()
    auditSourceNote.value = 'AI 调用受限，已自动回退本地全库统计诊断'
  } finally {
    auditRunning.value = false
  }
}

/* ===== 本周资源周报（复用 buildResourceWeeklyJob + AiDrawer） ===== */
const weeklyJob = shallowRef<AiJob | null>(null)
const weeklyBusy = ref(false)
async function generateResourceWeekly(): Promise<void> {
  if (weeklyBusy.value) return
  weeklyBusy.value = true
  try {
    const cfg = await import('@/shared/ai/config')
    await cfg.loadAiConfig()
    if (!cfg.aiReady.value) {
      showToast('请先在设置中配置 AI 模型', {
        label: '去配置',
        cb: () => void router.push('/settings?page=ai'),
      })
      return
    }
    const { buildResourceWeeklyJob } = await import('@/shared/ai/resourceWeekly')
    weeklyJob.value = buildResourceWeeklyJob({ d: gd.value, persist: () => store.persist() })
  } catch (err) {
    showToast(`资源周报启动失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    weeklyBusy.value = false
  }
}

/* ===== 导出资源盘点报告 ===== */
function exportInventoryReport(fmt: string): void {
  const rows = [
    ['知源资产指数', `${assetIndex.value.score} / 100（${gradeBand.value.name}）`],
    ['在库有效资源', `${totalCount.value} 张`],
    ['AI 赋能覆盖率', `${enrichRate.value}%（${enrichedResources.value.length}/${totalCount.value}）`],
    ['标签完整率', `${taggedRate.value}%（信息熵 ${tagEntropy.value.toFixed(1)} bit）`],
    ['近 30 天新增', `${recent30AddedCount.value} 张`],
    ['近 30 天调出', `${recent30CallsCount.value} 次`],
    ['高价值冷却待唤醒', `${highValueCoolingCards.value.length} 张`],
    ['策展台转化引用率', `${curatedRate.value}%（${curatedCount.value} 张）`],
  ]
  if (fmt === 'csv') {
    const csv = '指标,数值\n' + rows.map(([k, v]) => `${k},"${v}"`).join('\n')
    downloadText(`知源资源盘点_${stampDay()}.csv`, csv, 'csv')
  } else {
    const md = [
      `# 知源资源盘点报告（${stampDay()}）`,
      '',
      ...rows.map(([k, v]) => `- **${k}**：${v}`),
      '',
      '## 五维资产评分',
      ...assetIndex.value.dimensions.map(d => `- ${d.label}：${d.score}/${d.max}（${d.detail}）`),
    ].join('\n')
    downloadText(`知源资源盘点_${stampDay()}.md`, md, 'md')
  }
  showToast('已导出资源盘点报告')
}

function openCardDetail(cardId: string): void {
  emitOpenDrawer({ kind: 'res', id: cardId })
}

function domainOf(link?: string): string {
  if (!link) return '本地资源'
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link.slice(0, 26)
  }
}
</script>

<template>
  <div class="profile-layout" :style="profileRailResize.railStyle.value" :class="{ 'rail-resizing': profileRailResize.dragging.value }">
    <!-- ===== 左侧命令栏（268px 可折叠、可拖拽） ===== -->
    <aside class="brand-rail" :class="{ collapsed: railCollapsed }" aria-label="资源盘点命令栏">
      <div class="rail-top">
        <div class="rail-title">
          <Icon name="sparkle" :size="13" />
          <span>资源盘点</span>
        </div>
        <button type="button" class="rail-collapse-btn" title="收起左侧命令栏" aria-label="收起左侧命令栏" @click="toggleRailCollapsed">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="2" y="2.5" width="12" height="11" rx="2" />
            <line x1="6" y1="2.5" x2="6" y2="13.5" />
            <path d="M10.5 6.2L8.7 8l1.8 1.8" />
          </svg>
        </button>
      </div>

      <div class="rail-scroll">
        <!-- Zone 1：知源资产指数（资源卡 5 维） -->
        <section class="index-card" aria-label="知源资产指数">
          <div class="index-head">
            <span class="index-kicker">✦ 知源资产指数</span>
            <button type="button" class="index-link" @click="indexDrawerOpen = true">计算明细 ›</button>
          </div>

          <div class="index-score-row">
            <div class="index-num">
              <strong>{{ assetIndex.score }}</strong>
              <span>/ 100</span>
            </div>
            <div class="index-grade-wrap">
              <span class="index-grade-pill">{{ gradeBand.name }}</span>
              <span class="index-gap">
                {{ nextGradeBand ? `距${nextGradeBand.name} ${pointsToNextGrade} 分` : '已达最高档' }}
              </span>
            </div>
          </div>

          <div class="index-dims">
            <button
              v-for="dim in assetIndex.dimensions"
              :key="dim.key"
              type="button"
              class="dim-row"
              :class="{ 'is-weak': dim.key === weakestDim.key }"
              :title="`${dim.label}：${dim.score}/${dim.max}（${dim.detail}）`"
              @click="indexDrawerOpen = true"
            >
              <span class="dim-name">{{ dim.label }}</span>
              <span class="dim-track">
                <span class="dim-fill" :style="{ width: Math.round((dim.score / Math.max(1, dim.max)) * 100) + '%' }" />
              </span>
              <span class="dim-val"><b>{{ dim.score }}</b>/{{ dim.max }}</span>
            </button>
          </div>

          <div class="weak-tip">
            当前最短板：<b>{{ weakestDim.label }}（{{ weakestDim.score }}/{{ weakestDim.max }}）</b>。{{ weakestTip }}
          </div>
        </section>

        <!-- Zone 2：四大资源盘点视角 -->
        <section aria-label="盘点视角">
          <div class="side-sec-title">盘点视角</div>
          <div class="lens-nav">
            <button
              v-for="item in LENS_LIST"
              :key="item.key"
              type="button"
              class="lens-btn"
              :class="{ active: activeLens === item.key }"
              @click="activeLens = item.key"
            >
              <div class="lens-l">
                <span class="lens-ico">{{ item.icon }}</span>
                <span class="lens-copy">
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.sub }}</small>
                </span>
              </div>
              <span
                class="lens-badge"
                :class="{
                  warn: (item.key === 'quality' && pendingEnrichResources.length > 0) || (item.key === 'lifecycle' && highValueCoolingCards.length > 0),
                }"
              >
                <template v-if="item.key === 'overview'">{{ heatmap.activeDays }}d</template>
                <template v-else-if="item.key === 'quality'">{{ pendingEnrichResources.length ? `${pendingEnrichResources.length} 待补` : '已齐' }}</template>
                <template v-else-if="item.key === 'lifecycle'">{{ highValueCoolingCards.length }} 冷却</template>
                <template v-else>{{ timelineEventCount }}</template>
              </span>
            </button>
          </div>
        </section>
      </div>

      <!-- Zone 3：资源哨兵底栏 -->
      <div class="sentinel-card">
        <div class="sentinel-status" :class="{ ok: pendingEnrichResources.length === 0 && highValueCoolingCards.length === 0 }">
          <template v-if="pendingEnrichResources.length > 0 || highValueCoolingCards.length > 0">
            ● {{ pendingEnrichResources.length }} 张待 AI 赋能 · {{ highValueCoolingCards.length }} 张高价值冷却
          </template>
          <template v-else>● 全库资源状态健康</template>
        </div>
        <div class="sentinel-ops">
          <button
            type="button"
            class="sentinel-btn ai"
            :disabled="aiQueueActive || pendingEnrichResources.length === 0"
            @click="runBatchEnrich(pendingEnrichResources, '待赋能资源')"
          >
            ✦ 补齐待赋能
          </button>
          <button type="button" class="sentinel-btn" @click="exportInventoryReport('md')">↓ 导出盘点</button>
        </div>
      </div>
    </aside>

    <RailResizer
      v-if="!railCollapsed"
      :value="profileRailResize.railWidth.value"
      :min="profileRailResize.minWidth"
      :max="profileRailResize.maxWidth"
      :dragging="profileRailResize.dragging.value"
      label="拖拽调整资源盘点命令栏宽度，双击恢复默认 268px"
      @start="profileRailResize.startDrag"
      @reset="profileRailResize.resetWidth"
      @keydown="profileRailResize.onKeydown"
    />

    <!-- ===== 右侧主舞台 ===== -->
    <div class="profile-stage">
      <header class="stage-bar" aria-label="资源盘点舞台控制栏">
        <div class="stage-left">
          <button
            v-if="railCollapsed"
            type="button"
            class="rail-expand-btn"
            title="展开资源盘点命令栏"
            aria-label="展开资源盘点命令栏"
            @click="toggleRailCollapsed"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
              <rect x="2" y="2.5" width="12" height="11" rx="2" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" />
              <path d="M9 6.2L10.8 8 9 9.8" />
            </svg>
          </button>

          <div class="stage-readings" aria-label="实时资产读数">
            <button type="button" class="reading-item" @click="openMetricDrawer('total')">
              <span>在库资源</span><b>{{ totalCount }}</b>
            </button>
            <span class="reading-sep" aria-hidden="true" />
            <button type="button" class="reading-item accent" @click="curioDrawerScope = 'all'">
              <span>在池好奇心</span><b>{{ curioAnalysis.total }}</b>
            </button>
            <span class="reading-sep" aria-hidden="true" />
            <button type="button" class="reading-item" @click="openMetricDrawer('enrichRate')">
              <span>AI 赋能率</span><b>{{ enrichRate }}%</b>
            </button>
            <span class="reading-sep" aria-hidden="true" />
            <button type="button" class="reading-item" @click="openMetricDrawer('recent30Calls')">
              <span>30 天调出</span><b>{{ recent30CallsCount }} 次</b>
            </button>
          </div>
        </div>

        <div class="stage-seg" role="tablist" aria-label="盘点视角切换">
          <button
            v-for="item in LENS_LIST"
            :key="item.key"
            type="button"
            class="seg-btn"
            :class="{ active: activeLens === item.key }"
            role="tab"
            :aria-selected="activeLens === item.key"
            @click="activeLens = item.key"
          >
            <span>{{ item.shortLabel }}</span>
            <span
              v-if="item.key === 'lifecycle' && highValueCoolingCards.length > 0"
              class="seg-warn-dot"
              aria-hidden="true"
            />
          </button>
        </div>

        <div class="stage-right">
          <button type="button" class="stage-primary-btn" :disabled="auditRunning" @click="runFullLibraryAudit">
            <Icon name="sparkle" :size="13" />
            {{ auditRunning ? '盘点中…' : 'AI 全库盘点' }}
          </button>
          <button type="button" class="stage-ai-btn" :disabled="weeklyBusy" @click="generateResourceWeekly">
            {{ weeklyBusy ? '准备中…' : '资源周报' }}
          </button>
          <ExportMenu @pick="exportInventoryReport" />
        </div>
      </header>

      <div class="profile-canvas">
        <div class="profile-canvas-inner">
          <!-- 免审核 AI 批量直写进度条 -->
          <div v-if="aiQueueActive" class="ai-queue-banner" role="status" aria-live="polite">
            <div class="ai-queue-left">
              <span class="ai-spinner" aria-hidden="true" />
              <span>正在免审核直写（{{ aiQueueProgress.done + 1 }} / {{ aiQueueProgress.total }}）：{{ aiQueueProgress.currentTitle }}</span>
            </div>
            <div class="ai-queue-right">
              <div class="ai-queue-bar">
                <div class="ai-queue-fill" :style="{ width: Math.round(((aiQueueProgress.done + 1) / Math.max(1, aiQueueProgress.total)) * 100) + '%' }" />
              </div>
              <button type="button" class="mini-btn" @click="stopBatchEnrich">停止</button>
            </div>
          </div>

          <!-- AI 全库盘点结论横幅 -->
          <section v-if="auditBannerOpen" class="ai-insight-banner" role="status" aria-live="polite">
            <div class="ai-insight-head">
              <span class="ai-insight-title"><Icon name="sparkle" :size="14" /> AI 全库资源盘点结论（结合你的「资源判断依据」）</span>
              <button type="button" class="mini-btn" @click="auditBannerOpen = false">收起 ✕</button>
            </div>
            <p class="ai-insight-body">{{ auditRunning ? '正在读取本地全库统计并结合你的「资源判断依据」生成盘点结论…' : auditSummary }}</p>
            <div class="ai-insight-foot">
              <span class="ai-insight-meta">{{ auditSourceNote || '本地全量统计 + 少量高匹配候选精读' }}</span>
              <div class="ai-insight-actions">
                <button v-if="pendingEnrichResources.length > 0" type="button" class="mini-btn accent" @click="activeLens = 'quality'">
                  去补齐待赋能 ({{ pendingEnrichResources.length }}) ›
                </button>
                <button v-if="highValueCoolingCards.length > 0" type="button" class="mini-btn" @click="activeLens = 'lifecycle'">
                  去唤醒冷却卡 ({{ highValueCoolingCards.length }}) ›
                </button>
              </div>
            </div>
          </section>

          <!-- ==================== 视角 1：资产总览 ==================== -->
          <section v-show="activeLens === 'overview'" class="profile-lens-panel" aria-label="资产总览">
            <!-- 模块 1：全年脉搏热力图（当前自然年 1月~12月 完整全貌 + 点击今日弹战报/历史滑出明细） -->
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h2 class="mod-title">{{ heatmap.year }} 年度资产脉搏</h2>
                  <span class="mod-sub">资源入库 · AI 赋能 · 高频调出 · 好奇心综合活跃度（1月–12月全年全貌，点今日看战报）</span>
                </div>
                <button type="button" class="pill accent" style="border: 0; cursor: pointer;" @click="todayReportOpen = true">
                  今日战报 · 连续活跃 {{ heatmap.currentStreak }} 天
                </button>
              </div>
              <div class="heatmap-layout">
                <div class="hm-main">
                  <div class="hm-cal-wrap">
                    <div
                      class="hm-months"
                      :style="{ gridTemplateColumns: `repeat(${heatmap.weekCols}, minmax(0, 1fr))` }"
                      aria-hidden="true"
                    >
                      <span
                        v-for="m in heatmap.monthLabels"
                        :key="`${m.col}-${m.label}`"
                        class="hm-month-label"
                        :style="{ gridColumn: `${m.col + 1} / span 3` }"
                      >
                        {{ m.label }}
                      </span>
                    </div>
                    <div class="hm-weekdays" aria-hidden="true">
                      <span>一</span>
                      <span />
                      <span>三</span>
                      <span />
                      <span>五</span>
                      <span />
                      <span>日</span>
                    </div>
                    <div
                      class="hm-grid"
                      :style="{ gridTemplateColumns: `repeat(${heatmap.weekCols}, minmax(0, 1fr))` }"
                      aria-label="全年资产与好奇心活跃度热力图"
                    >
                      <button
                        v-for="cell in heatmap.cells"
                        :key="cell.day"
                        type="button"
                        class="hm-cell"
                        :class="[`l${cell.level}`, { today: cell.isToday, future: cell.isFuture && !cell.isOutsideYear, outside: cell.isOutsideYear }]"
                        :disabled="cell.isFuture || cell.isOutsideYear"
                        :title="cell.isOutsideYear ? '' : cell.isFuture ? `${cell.day}（尚未到来）` : cell.isToday ? `今日（${cell.day}）：${cell.count} 次活跃 · 点击打开今日战报` : `${cell.day}：${cell.count} 次活跃 · 点击查看当日动态`"
                        @click="onHeatmapCellClick(cell)"
                      />
                    </div>
                  </div>
                  <div class="hm-legend">
                    <span>{{ heatmap.year }} 全年（1月–12月）· 累计活跃 {{ heatmap.activeDays }} 天 · 最长连续 {{ heatmap.longestStreak }} 天</span>
                    <span class="hm-scale">
                      低
                      <i class="l0" /><i class="l1" /><i class="l2" /><i class="l3" /><i class="l4" />
                      高
                    </span>
                  </div>
                </div>
                <div class="hm-stats-grid">
                  <button type="button" class="hm-stat-box" title="点击右侧滑出详情" @click="openMetricDrawer('total')">
                    <strong>{{ totalCount }}</strong><span>在库有效资源</span>
                  </button>
                  <button type="button" class="hm-stat-box" title="点击右侧滑出详情" @click="openMetricDrawer('recent30Added')">
                    <strong>{{ recent30AddedCount }}</strong><span>近 30 天新增</span>
                  </button>
                  <button type="button" class="hm-stat-box" title="点击右侧滑出详情" @click="openMetricDrawer('recent30Calls')">
                    <strong>{{ recent30CallsCount }}</strong><span>近 30 天调出</span>
                  </button>
                  <button type="button" class="hm-stat-box" title="点击右侧滑出详情" @click="openMetricDrawer('curated')">
                    <strong>{{ curatedCount }}</strong><span>已入策展台</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- 模块 2：2+2 资源健康双组对照带（点击统一右侧滑出详情抽屉） -->
            <div class="mod-card">
              <div class="health-strip">
                <div class="health-group">
                  <div class="health-group-head">
                    <span>资产质量 · AI 赋能与秩序</span>
                    <span>点击侧滑详情</span>
                  </div>
                  <div class="health-pair">
                    <button type="button" class="kpi-tile ok" @click="openMetricDrawer('enrichRate')">
                      <strong>{{ enrichRate }}<small>%</small></strong>
                      <span>AI 赋能覆盖率</span>
                      <em>{{ enrichedResources.length }} / {{ totalCount }} 张 · {{ pendingEnrichResources.length }} 张待补齐</em>
                    </button>
                    <button type="button" class="kpi-tile" @click="openMetricDrawer('taggedRate')">
                      <strong>{{ taggedRate }}<small>%</small></strong>
                      <span>标签完整率</span>
                      <em>均卡 {{ avgTagsPerCard }} 标签 · 熵 {{ tagEntropy.toFixed(1) }} bit</em>
                    </button>
                  </div>
                </div>
                <div class="health-div" aria-hidden="true" />
                <div class="health-group">
                  <div class="health-group-head">
                    <span>资产活水 · 唤醒与策展转化</span>
                    <span>点击侧滑详情</span>
                  </div>
                  <div class="health-pair">
                    <button type="button" class="kpi-tile warn" @click="openMetricDrawer('cooling')">
                      <strong>{{ highValueCoolingCards.length }}<small>张</small></strong>
                      <span>高价值冷却待唤醒</span>
                      <em>历史调用 ≥2 次 · 沉睡 ≥{{ coolingThresholdDays }} 天</em>
                    </button>
                    <button type="button" class="kpi-tile ok" @click="openMetricDrawer('curatedRate')">
                      <strong>{{ curatedRate }}<small>%</small></strong>
                      <span>策展台转化引用率</span>
                      <em>已支撑 {{ activeCurationWorkspacesCount }} 个策展专题</em>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 模块 2.5：好奇心卡洞察与沉淀分析（点击任意指标右侧滑出好奇心明细） -->
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h3 class="mod-title">好奇心洞察与沉淀转化</h3>
                  <span class="mod-sub">在池 {{ curioAnalysis.total }} 条 · 近 30 天新增 {{ curioAnalysis.recent30 }} 条 · 求证沉淀率 {{ curioAnalysis.settledRate }}% · 支持资源挂载率 {{ curioAnalysis.supportRate }}%</span>
                </div>
                <button type="button" class="mini-btn accent" @click="curioDrawerScope = 'all'">查看全部好奇心 ›</button>
              </div>
              <div class="health-strip">
                <div class="health-group">
                  <div class="health-group-head">
                    <span>探索漏斗 · 四态分布</span>
                    <span>点击侧滑明细</span>
                  </div>
                  <div class="health-pair">
                    <button type="button" class="kpi-tile" @click="curioDrawerScope = 'todo'">
                      <strong>{{ curioAnalysis.todo }}<small>条</small></strong>
                      <span>待探索</span>
                      <em>等待开启求证的新灵感</em>
                    </button>
                    <button type="button" class="kpi-tile warn" @click="curioDrawerScope = 'doing'">
                      <strong>{{ curioAnalysis.doing }}<small>条</small></strong>
                      <span>探索中</span>
                      <em>持续追问与收集证据中</em>
                    </button>
                  </div>
                </div>
                <div class="health-div" aria-hidden="true" />
                <div class="health-group">
                  <div class="health-group-head">
                    <span>求证沉淀 · 资源联动</span>
                    <span>点击侧滑明细</span>
                  </div>
                  <div class="health-pair">
                    <button type="button" class="kpi-tile ok" @click="curioDrawerScope = 'done'">
                      <strong>{{ curioAnalysis.done }}<small>条</small></strong>
                      <span>已求证沉淀</span>
                      <em>沉淀率 {{ curioAnalysis.settledRate }}% · 可转资源/策展台</em>
                    </button>
                    <button type="button" class="kpi-tile ok" @click="curioDrawerScope = 'supported'">
                      <strong>{{ curioAnalysis.supported }}<small>条</small></strong>
                      <span>已挂支持资源</span>
                      <em>挂载率 {{ curioAnalysis.supportRate }}% · 与资源池双向求证</em>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 模块 3：转化漏斗 + 常用夹资产健康度 -->
            <div class="grid-2">
              <div class="mod-card">
                <div class="mod-head">
                  <div class="mod-title-group">
                    <h3 class="mod-title">资源资产转化漏斗</h3>
                    <span class="mod-sub">从「存进来」到「用起来」</span>
                  </div>
                </div>
                <div class="funnel-list">
                  <div class="funnel-row">
                    <div class="funnel-top"><span>1. 采集入库（有效资源）</span><b>{{ totalCount }} 张 · 100%</b></div>
                    <div class="funnel-bar"><div class="funnel-fill" style="width: 100%" /></div>
                  </div>
                  <div class="funnel-row">
                    <div class="funnel-top"><span>2. 完成 AI 赋能（是什么 + 有什么用）</span><b>{{ enrichedResources.length }} 张 · {{ enrichRate }}%</b></div>
                    <div class="funnel-bar"><div class="funnel-fill" :style="{ width: enrichRate + '%' }" /></div>
                  </div>
                  <div class="funnel-row">
                    <div class="funnel-top"><span>3. 实际复用（累计调用 ≥ 2 次）</span><b>{{ reusedCount }} 张 · {{ reuseRate }}%</b></div>
                    <div class="funnel-bar"><div class="funnel-fill ok" :style="{ width: reuseRate + '%' }" /></div>
                  </div>
                  <div class="funnel-row">
                    <div class="funnel-top"><span>4. 策展转化（已关联策展节点）</span><b>{{ curatedCount }} 张 · {{ curatedRate }}%</b></div>
                    <div class="funnel-bar"><div class="funnel-fill ok" :style="{ width: curatedRate + '%' }" /></div>
                  </div>
                </div>
              </div>

              <div class="mod-card">
                <div class="mod-head">
                  <div class="mod-title-group">
                    <h3 class="mod-title">常用夹资产健康度</h3>
                    <span class="mod-sub">支持整夹免审核直写补齐</span>
                  </div>
                </div>
                <div v-if="folderHealthRows.length" class="row-list">
                  <div v-for="folder in folderHealthRows" :key="folder.id" class="data-row">
                    <div class="data-row-main">
                      <div class="data-row-title">◇ {{ folder.name }}（{{ folder.total }} 张）</div>
                      <div class="folder-bar-wrap">
                        <div class="folder-bar"><div class="folder-bar-fill" :style="{ width: folder.pct + '%' }" /></div>
                        <span class="data-row-sub">赋能 {{ folder.pct }}%</span>
                      </div>
                    </div>
                    <div class="data-row-right">
                      <button
                        v-if="folder.pendingCards.length > 0"
                        type="button"
                        class="mini-btn accent"
                        :disabled="aiQueueActive"
                        @click="runBatchEnrich(folder.pendingCards, `常用夹「${folder.name}」`)"
                      >
                        ✦ 补齐 {{ folder.pendingCards.length }} 张
                      </button>
                      <span v-else class="pill ok">健康</span>
                    </div>
                  </div>
                </div>
                <p v-else class="empty-hint">暂未创建常用夹，可在首页「资源库」左侧新建常用夹。</p>
              </div>
            </div>

            <!-- 模块 4：高频复用资产 Top 5 -->
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h3 class="mod-title">高频复用资产 Top 5</h3>
                  <span class="mod-sub">点击任意行打开右侧精简详情抽屉，支持人机双写</span>
                </div>
                <span class="pill muted">核心复用引擎</span>
              </div>
              <div v-if="topReusedCards.length" class="row-list">
                <button
                  v-for="(card, idx) in topReusedCards"
                  :key="card.id"
                  type="button"
                  class="data-row clickable"
                  @click="openCardDetail(card.id)"
                >
                  <div class="data-row-main">
                    <div class="data-row-title">{{ idx + 1 }}. {{ card.title || '未命名资源' }}</div>
                    <div class="data-row-sub">{{ (card.usageScenario || card.description || domainOf(card.link)).split('\n')[0] }}</div>
                  </div>
                  <div class="data-row-right">
                    <span class="pill" :class="isResourceEnriched(card) ? 'ok' : 'warn'">
                      {{ isResourceEnriched(card) ? '✦ 已赋能' : '待赋能' }}
                    </span>
                    <span class="pill accent">调用 {{ card.callCount || 0 }} 次</span>
                    <span v-if="curationCountOf(card.id) > 0" class="pill muted">策展 {{ curationCountOf(card.id) }}</span>
                  </div>
                </button>
              </div>
              <p v-else class="empty-hint">资源库暂无有效资源，采集几张后这里会展示高频复用排行。</p>
            </div>
          </section>

          <!-- ==================== 视角 2：赋能与标签体检 ==================== -->
          <section v-show="activeLens === 'quality'" class="profile-lens-panel" aria-label="赋能与标签体检">
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h2 class="mod-title">待 AI 赋能快修队列（{{ pendingEnrichResources.length }} 张）</h2>
                  <span class="mod-sub">免人工确认直写：自动补齐「它是什么」「它有什么用」与精准标签</span>
                </div>
                <button
                  type="button"
                  class="stage-primary-btn"
                  :disabled="aiQueueActive || pendingEnrichResources.length === 0"
                  @click="runBatchEnrich(pendingEnrichResources, '待赋能队列')"
                >
                  ✦ 一键批量赋能全部 ({{ pendingEnrichResources.length }})
                </button>
              </div>

              <div v-if="pendingEnrichResources.length" class="row-list">
                <div v-for="card in pendingEnrichResources.slice(0, 30)" :key="card.id" class="data-row">
                  <button type="button" class="data-row-main text-btn" @click="openCardDetail(card.id)">
                    <div class="data-row-title">{{ card.title || '未命名资源' }}</div>
                    <div class="data-row-sub">
                      {{ domainOf(card.link) }} · {{ (card.tags || []).length ? `${card.tags.length} 个标签` : '未打标' }} · 缺少完整定位或用途说明
                    </div>
                  </button>
                  <div class="data-row-right">
                    <span class="pill warn">{{ (card.tags || []).length ? '待赋能' : '未打标' }}</span>
                    <button
                      type="button"
                      class="mini-btn accent"
                      :disabled="aiQueueActive || singleEnrichingId === card.id"
                      @click="runSingleEnrich(card)"
                    >
                      {{ singleEnrichingId === card.id ? '写入中…' : '✦ 单卡直写' }}
                    </button>
                  </div>
                </div>
              </div>
              <p v-else class="empty-hint">全库有效资源均已完成 AI 赋能或人工补全，无需快修。</p>
            </div>

            <div class="grid-2">
              <div class="mod-card">
                <div class="mod-head">
                  <div class="mod-title-group">
                    <h3 class="mod-title">高频标签分布 Top 8</h3>
                    <span class="mod-sub">共 {{ tagStats.totalUnique }} 个标签 · 均卡 {{ avgTagsPerCard }} 个</span>
                  </div>
                </div>
                <div v-if="tagStats.top8.length" class="row-list">
                  <div v-for="row in tagStats.top8" :key="row.tag" class="tag-bar-row">
                    <span class="tag-bar-name">#{{ row.tag }}</span>
                    <div class="tag-bar-track"><div class="tag-bar-fill" :style="{ width: row.pct + '%' }" /></div>
                    <span class="tag-bar-cnt">{{ row.count }} 卡</span>
                  </div>
                </div>
                <p v-else class="empty-hint">暂无标签数据。</p>
              </div>

              <div class="mod-card">
                <div class="mod-head">
                  <div class="mod-title-group">
                    <h3 class="mod-title">标签秩序体检</h3>
                    <span class="mod-sub">信息熵 {{ tagEntropy.toFixed(2) }} bit</span>
                  </div>
                  <span class="pill ok">{{ taggedRate >= 80 ? '秩序良好' : '建议补标' }}</span>
                </div>
                <div class="row-list">
                  <div class="data-row">
                    <div class="data-row-main">
                      <div class="data-row-title">孤立标签（仅挂 1 张卡）</div>
                      <div class="data-row-sub">{{ tagStats.isolatedPreview || '当前无孤立标签' }}</div>
                    </div>
                    <span class="pill muted">{{ tagStats.isolatedCount }} 个</span>
                  </div>
                  <div class="data-row">
                    <div class="data-row-main">
                      <div class="data-row-title">人工标签保护机制</div>
                      <div class="data-row-sub">AI 赋能仅追加新标签，永不覆盖或删除你的手动标签</div>
                    </div>
                    <span class="pill ok">已启用</span>
                  </div>
                  <div class="data-row">
                    <div class="data-row-main">
                      <div class="data-row-title">链接读取完整度</div>
                      <div class="data-row-sub">全文已读 {{ linkReadabilityStats.fullReadable }} 张 · 部分读取或待读 {{ linkReadabilityStats.partialOrPending }} 张</div>
                    </div>
                    <span class="pill accent">{{ linkReadabilityStats.pct }}%</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- ==================== 视角 3：沉睡与生命周期 ==================== -->
          <section v-show="activeLens === 'lifecycle'" id="lc-sec" class="profile-lens-panel" aria-label="沉睡与生命周期">
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h2 class="mod-title">沉睡与生命周期治理</h2>
                  <span class="mod-sub">当前冷却阈值：{{ coolingThresholdDays }} 天未调出 · 结合当前重点给出唤醒建议</span>
                </div>
                <div class="lc-head-ops">
                  <div class="stage-seg">
                    <button type="button" class="seg-btn" :class="{ active: activeBucket === 'cooling' }" @click="activeBucket = 'cooling'">
                      高价值冷却 ({{ highValueCoolingCards.length }})
                    </button>
                    <button type="button" class="seg-btn" :class="{ active: activeBucket === 'cold' }" @click="activeBucket = 'cold'">
                      从未打开冷库 ({{ neverOpenedColdCards.length }})
                    </button>
                    <button type="button" class="seg-btn" :class="{ active: activeBucket === 'archived' }" @click="activeBucket = 'archived'">
                      已归档 ({{ archivedResources.length }})
                    </button>
                  </div>
                  <button type="button" class="mini-btn" @click="lcSetOpen = true">阈值设置</button>
                </div>
              </div>

              <!-- 桶 1：高价值冷却 -->
              <div v-if="activeBucket === 'cooling'" class="row-list">
                <div v-for="item in highValueCoolingCards" :key="item.card.id" class="wake-card">
                  <div class="wake-main">
                    <div class="wake-top">
                      <button type="button" class="wake-title" @click="openCardDetail(item.card.id)">
                        {{ item.card.title || '未命名资源' }}
                      </button>
                      <span class="pill warn">沉睡 {{ item.dormant }} 天</span>
                      <span class="pill accent">历史调用 {{ item.card.callCount || 0 }} 次</span>
                    </div>
                    <div class="wake-reason"><b>为何现在值得再看：</b>{{ item.reason }} — {{ item.tip }}</div>
                  </div>
                  <div class="wake-ops">
                    <button type="button" class="mini-btn accent" @click="wakeAndOpenCard(item.card)">↗ 打开并唤醒</button>
                    <button type="button" class="mini-btn" @click="archiveResourceCard(item.card)">归档</button>
                  </div>
                </div>
                <p v-if="!highValueCoolingCards.length" class="empty-hint">暂无超过 {{ coolingThresholdDays }} 天未调出的高价值冷却资源。</p>
              </div>

              <!-- 桶 2：从未打开冷库 -->
              <div v-else-if="activeBucket === 'cold'" class="row-list">
                <div v-for="item in neverOpenedColdCards.slice(0, 30)" :key="item.card.id" class="wake-card">
                  <div class="wake-main">
                    <div class="wake-top">
                      <button type="button" class="wake-title" @click="openCardDetail(item.card.id)">
                        {{ item.card.title || '未命名资源' }}
                      </button>
                      <span class="pill muted">入库 {{ item.dormant }} 天 · 0 次打开</span>
                    </div>
                    <div class="wake-reason">采集后从未打开，可先看详情或移入归档保持资源库轻盈。</div>
                  </div>
                  <div class="wake-ops">
                    <button type="button" class="mini-btn accent" @click="openCardDetail(item.card.id)">看详情</button>
                    <button type="button" class="mini-btn" @click="archiveResourceCard(item.card)">移入归档</button>
                  </div>
                </div>
                <p v-if="!neverOpenedColdCards.length" class="empty-hint">没有长期零打开的冷库资源。</p>
              </div>

              <!-- 桶 3：已归档 -->
              <div v-else class="row-list">
                <div v-for="card in archivedResources" :key="card.id" class="data-row">
                  <button type="button" class="data-row-main text-btn" @click="openCardDetail(card.id)">
                    <div class="data-row-title">{{ card.title || '未命名资源' }}</div>
                    <div class="data-row-sub">{{ domainOf(card.link) }} · 已归档，随时可一键恢复在库</div>
                  </button>
                  <button type="button" class="mini-btn" @click="restoreArchivedCard(card)">恢复在库</button>
                </div>
                <p v-if="!archivedResources.length" class="empty-hint">归档箱为空。</p>
              </div>
            </div>
          </section>

          <!-- ==================== 视角 4：近 30 天动态 ==================== -->
          <section v-show="activeLens === 'timeline'" class="profile-lens-panel" aria-label="近 30 天动态">
            <div class="mod-card">
              <div class="mod-head">
                <div class="mod-title-group">
                  <h2 class="mod-title">近 30 天资源动态时间轴</h2>
                  <span class="mod-sub">纯净记录资源卡新入库与 AI 免审核赋能写入</span>
                </div>
              </div>

              <div v-if="recentTimelineGroups.length" class="tl-list">
                <div v-for="group in recentTimelineGroups" :key="group.day" class="tl-day">
                  <div class="tl-date-col">{{ group.label }}</div>
                  <div class="tl-items-col">
                    <button
                      v-for="ev in group.items"
                      :key="ev.id"
                      type="button"
                      class="tl-event"
                      @click="openCardDetail(ev.cardId)"
                    >
                      <div class="data-row-main">
                        <div class="data-row-title">{{ ev.title }}</div>
                        <div class="data-row-sub">{{ ev.sub }}</div>
                      </div>
                      <span class="pill" :class="ev.tone">{{ ev.badge }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <p v-else class="empty-hint">近 30 天暂无新的资源入库或 AI 赋能动态。</p>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- ===== 抽屉与弹窗 ===== -->
    <PiZhiyuanIndexDrawer :open="indexDrawerOpen" :index="assetIndex" @close="indexDrawerOpen = false" />

    <!-- V5.1.1：好奇心分析侧滑抽屉 -->
    <Drawer :open="!!curioDrawerMeta" width="520px" @close="curioDrawerScope = null">
      <template #title>{{ curioDrawerMeta?.title || '好奇心明细' }}</template>
      <div v-if="curioDrawerMeta" class="pi-drawer-body">
        <div class="pi-drawer-summary">
          <div class="pi-drawer-kpi">
            <strong>{{ curioDrawerMeta.value }}</strong>
            <p>{{ curioDrawerMeta.desc }}</p>
          </div>
          <button type="button" class="mini-btn accent" @click="curioDrawerScope = null; router.push('/curiosity')">
            进入好奇心池 ›
          </button>
        </div>
        <div v-if="curioDrawerMeta.items.length" class="pi-drawer-list">
          <button
            v-for="c in curioDrawerMeta.items"
            :key="c.id"
            type="button"
            class="pi-drawer-item"
            @click="openCurioDetail(c.id)"
          >
            <div class="pi-drawer-item-main">
              <div class="pi-drawer-item-title">{{ c.question.split('\n')[0] || '未命名好奇心' }}</div>
              <div class="pi-drawer-item-sub">{{ (c.tags || []).length ? c.tags!.map(t => `#${t}`).join(' ') : (c.sourceTitle || '点击打开重构版好奇心详情') }}</div>
            </div>
            <span class="pill" :class="c.status === 'done' ? 'ok' : c.status === 'doing' ? 'accent' : 'muted'">
              {{ c.status === 'done' ? '已求证' : c.status === 'doing' ? '探索中' : c.status === 'shelf' ? '暂搁置' : '待探索' }}
            </span>
          </button>
        </div>
        <p v-else class="empty-hint">该维度下暂无好奇心记录。</p>
      </div>
    </Drawer>

    <!-- V5.1.0：指标详情右侧滑出抽屉（替代跳入二级页） -->
    <Drawer :open="!!metricDrawerMeta" width="520px" @close="metricDrawerKey = null">
      <template #title>{{ metricDrawerMeta?.title || '指标详情' }}</template>
      <div v-if="metricDrawerMeta" class="pi-drawer-body">
        <div class="pi-drawer-summary">
          <div class="pi-drawer-kpi">
            <strong>{{ metricDrawerMeta.value }}</strong>
            <p>{{ metricDrawerMeta.desc }}</p>
          </div>
          <button
            v-if="metricDrawerMeta.actionLabel && metricDrawerMeta.actionFn"
            type="button"
            class="mini-btn accent"
            @click="metricDrawerMeta.actionFn()"
          >
            {{ metricDrawerMeta.actionLabel }}
          </button>
        </div>
        <div v-if="metricDrawerMeta.cards.length" class="pi-drawer-list">
          <button
            v-for="card in metricDrawerMeta.cards"
            :key="card.id"
            type="button"
            class="pi-drawer-item"
            @click="openCardDetail(card.id)"
          >
            <div class="pi-drawer-item-main">
              <div class="pi-drawer-item-title">{{ card.title || '未命名资源' }}</div>
              <div class="pi-drawer-item-sub">{{ card.usageScenario || card.description || card.link || '点击查看资源卡详情' }}</div>
            </div>
            <span class="pill" :class="isResourceEnriched(card) ? 'ok' : 'warn'">
              {{ isResourceEnriched(card) ? '已赋能' : '待赋能' }}
            </span>
          </button>
        </div>
        <p v-else class="empty-hint">当前指标下暂无对应记录。</p>
      </div>
    </Drawer>

    <!-- V5.1.0：历史日期动态侧滑抽屉 -->
    <Drawer :open="!!dayDrawerDate" width="480px" @close="dayDrawerDate = null">
      <template #title>{{ dayDrawerDate }} 活跃明细</template>
      <div class="pi-drawer-body">
        <div v-if="dayDrawerItems.length" class="pi-drawer-list">
          <button
            v-for="item in dayDrawerItems"
            :key="item.id"
            type="button"
            class="pi-drawer-item"
            @click="openActivityItem(item)"
          >
            <div class="pi-drawer-item-main">
              <div class="pi-drawer-item-title">{{ item.title }}</div>
              <div class="pi-drawer-item-sub">{{ item.sub }}</div>
            </div>
            <span class="pill" :class="item.tone">{{ item.badge }}</span>
          </button>
        </div>
        <p v-else class="empty-hint">{{ dayDrawerDate }} 当天暂无资源入库、赋能、调出或好奇心记录。</p>
      </div>
    </Drawer>

    <!-- V5.1.0：今日战报弹窗（点击今日热力图格子或按快捷键触发） -->
    <Modal :open="todayReportOpen" width="min(620px, 94vw)" @close="todayReportOpen = false">
      <template #title>今日战报 · {{ heatmap.todayKey }}</template>
      <div class="today-report-grid">
        <div class="today-report-stat">
          <strong>{{ todayReportStats.added }}</strong>
          <span>新入库资源</span>
        </div>
        <div class="today-report-stat">
          <strong>{{ todayReportStats.enriched }}</strong>
          <span>AI 自动赋能</span>
        </div>
        <div class="today-report-stat">
          <strong>{{ todayReportStats.called }}</strong>
          <span>调出复用</span>
        </div>
        <div class="today-report-stat">
          <strong>{{ todayReportStats.curios }}</strong>
          <span>好奇心记录</span>
        </div>
      </div>
      <div class="today-report-section-title">
        今日动态明细（共 {{ todayActivities.length }} 条 · 当前连续活跃 {{ heatmap.currentStreak }} 天）
      </div>
      <div v-if="todayActivities.length" class="pi-drawer-list" style="max-height: 300px; overflow-y: auto;">
        <button
          v-for="item in todayActivities"
          :key="item.id"
          type="button"
          class="pi-drawer-item"
          @click="todayReportOpen = false; openActivityItem(item)"
        >
          <div class="pi-drawer-item-main">
            <div class="pi-drawer-item-title">{{ item.title }}</div>
            <div class="pi-drawer-item-sub">{{ item.sub }}</div>
          </div>
          <span class="pill" :class="item.tone">{{ item.badge }}</span>
        </button>
      </div>
      <p v-else class="empty-hint">今天还没有新的资源采集、AI 赋能或好奇心记录，去采集一张开启今日节奏吧。</p>
      <div class="today-report-foot">
        <button type="button" class="mini-btn" @click="copyTodayReportText">复制战报文本</button>
        <button type="button" class="mini-btn accent" @click="todayReportOpen = false">关闭</button>
      </div>
    </Modal>

    <PiLifecycleSettingsModal
      :open="lcSetOpen"
      :default-draft="lcDefaultDraft"
      :cards="lcResourceCards"
      @close="lcSetOpen = false"
      @save-default="saveLcDefault"
      @update:default-draft="lcDefaultDraft = $event"
      @set-days="onLcSetDays"
    />

    <AiDrawer v-if="weeklyJob" :job="weeklyJob" @close="weeklyJob = null" />
  </div>
</template>

<style scoped src="./ProfileInsights.css"></style>
