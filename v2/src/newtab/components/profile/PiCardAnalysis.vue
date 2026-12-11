<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import LifecyclePanel, { type LifecycleCard } from '@/newtab/components/LifecyclePanel.vue'
import { focusDayUsage, focusWeekRows, focusWindowSummary } from '@/shared/analytics/focusUsage'
import { useCardAnalysisFilters } from '@/newtab/views/useCardAnalysis'
import type {
  AnalysisBar,
  CardAnalysisKind,
  CardAnalysisModel,
  CuriosityAnalysisRow,
  ResourceAnalysisRow,
  TaskAnalysisRow,
  TopicAnalysisRow,
} from '@/newtab/views/useCardAnalysis'

interface SummaryItem {
  value: number | string
  suffix: string
  label: string
  note: string
  filter: string
  disabled?: boolean
}

const props = defineProps<{
  analysis: CardAnalysisModel
  kind: CardAnalysisKind
  lcCards: LifecycleCard[]
  focusFilter?: 'active' | 'cooling' | 'archived'
  hideHeader?: boolean
  hideFocus?: boolean
  hideLifecycle?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:kind', kind: CardAnalysisKind): void
  (e: 'open-card', payload: { kind: CardAnalysisKind; id: string }): void
  (e: 'goto-desk'): void
  (e: 'lc-locate', id: string, kind: LifecycleCard['kind']): void
  (e: 'lc-archive', id: string): void
  (e: 'lc-snooze', id: string): void
  (e: 'lc-reactivate', id: string): void
  (e: 'lc-set-days', id: string, days: number | null): void
  (e: 'lc-settings'): void
}>()

const tabs: Array<{ key: CardAnalysisKind; glyph: string; title: string; sub: string }> = [
  { key: 'task', glyph: '任', title: '任务卡', sub: '方向归位 → 计划 → 兑现' },
  { key: 'resource', glyph: '资', title: '资源卡', sub: '调用、引用与唤醒' },
  { key: 'curiosity', glyph: '奇', title: '好奇心卡', sub: '问题推进与求证' },
  { key: 'topic', glyph: '题', title: '选题卡', sub: '落图、支撑与成果' },
]

const tabIds = (kind: CardAnalysisKind) => `pi-kind-tab-${kind}`
const panelIds = (kind: CardAnalysisKind) => `pi-kind-panel-${kind}`
const tabButtons = ref<Record<string, HTMLButtonElement | null>>({})
const leftOpen = ref(false)

function setKind(kind: CardAnalysisKind): void {
  emit('update:kind', kind)
}

function moveTab(kind: CardAnalysisKind, target: CardAnalysisKind): void {
  emit('update:kind', target)
  requestAnimationFrame(() => tabButtons.value[target]?.focus())
}

function onTabKeydown(event: KeyboardEvent, kind: CardAnalysisKind): void {
  const index = tabs.findIndex(tab => tab.key === kind)
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    moveTab(kind, tabs[(index + 1) % tabs.length].key)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    moveTab(kind, tabs[(index - 1 + tabs.length) % tabs.length].key)
  } else if (event.key === 'Home') {
    event.preventDefault()
    moveTab(kind, tabs[0].key)
  } else if (event.key === 'End') {
    event.preventDefault()
    moveTab(kind, tabs[tabs.length - 1].key)
  }
}

type FilterOption = { key: string; label: string; count: number }

const taskFilterCounts = computed(() => {
  const counts: Record<string, number> = {
    all: props.analysis.task.rows.length,
    done: 0,
    attached: 0,
    scheduled: 0,
    entered: 0,
    'focus-max': 0,
    unprojected: 0,
    unscheduled: 0,
    'never-focus': 0,
    'no-support': 0,
    conflict: 0,
  }
  for (const row of props.analysis.task.rows) {
    if (row.done) counts.done += 1
    if (row.attached) counts.attached += 1
    if (row.scheduled) counts.scheduled += 1
    else counts.unscheduled += 1
    if (row.focusCount > 0) counts.entered += 1
    else counts['never-focus'] += 1
    if (row.focusCount === props.analysis.task.focusMax) counts['focus-max'] += 1
    if (!row.projectId) counts.unprojected += 1
    if (row.supportCount === 0) counts['no-support'] += 1
    if (row.conflict) counts.conflict += 1
  }
  return counts
})

const resourceFilterCounts = computed(() => {
  const counts: Record<string, number> = {
    all: props.analysis.resource.rows.length,
    linked: 0,
    'no-link': 0,
    'task-used': 0,
    'zero-ref': 0,
    recent30: 0,
    'never-used': 0,
    'high-cooling': 0,
  }
  for (const row of props.analysis.resource.rows) {
    if (row.hasLink) counts.linked += 1
    else counts['no-link'] += 1
    if (row.taskRefs > 0) counts['task-used'] += 1
    if (row.zeroReference) counts['zero-ref'] += 1
    if (row.recentCalled) counts.recent30 += 1
    if (row.callCount === 0) counts['never-used'] += 1
    if (row.highValueCooling) counts['high-cooling'] += 1
  }
  return counts
})

const curiosityFilterCounts = computed(() => {
  const counts: Record<string, number> = {
    all: props.analysis.curiosity.rows.length,
    todo: 0,
    doing: 0,
    done: 0,
    shelf: 0,
    source: 0,
    support: 0,
    assets: 0,
    'no-source': 0,
    'no-support': 0,
    converted: 0,
    stale: 0,
    'no-assets': 0,
  }
  for (const row of props.analysis.curiosity.rows) {
    counts[row.status] += 1
    if (row.hasSource) counts.source += 1
    else counts['no-source'] += 1
    if (row.assetCount > 0) counts.assets += 1
    else counts['no-assets'] += 1
    if (row.supportCount > 0) counts.support += 1
    else counts['no-support'] += 1
    if (row.converted) counts.converted += 1
    if (row.stale) counts.stale += 1
  }
  return counts
})

const topicFilterCounts = computed(() => {
  const counts: Record<string, number> = {
    all: props.analysis.topic.rows.length,
    completed: 0,
    planned: 0,
    entered: 0,
    'focus-max': 0,
    attached: 0,
    supported: 0,
    'no-support': 0,
    'month-added': 0,
    'recent30-added': 0,
    unprojected: 0,
    unscheduled: 0,
    'never-focus': 0,
  }
  for (const row of props.analysis.topic.rows) {
    if (row.terminal) counts.completed += 1
    if (row.scheduled) counts.planned += 1
    else counts.unscheduled += 1
    if (row.focusCount > 0) counts.entered += 1
    else counts['never-focus'] += 1
    if (row.focusCount === props.analysis.topic.focusMax) counts['focus-max'] += 1
    if (row.attached) counts.attached += 1
    if (!row.projectId) counts.unprojected += 1
    if (row.supportCount > 0) counts.supported += 1
    else counts['no-support'] += 1
    if (row.monthAdded) counts['month-added'] += 1
    if (row.recent30Added) counts['recent30-added'] += 1
  }
  return counts
})

interface PriorityItem {
  key: string
  label: string
  count: number
  cta: string
}

/** 左栏只保留最能推动下一动作的两条缺口，避免把分析区重新堆成一条长墙。 */
const priorityItems = computed<PriorityItem[]>(() => {
  if (props.kind === 'task') {
    return [
      { key: 'unprojected', label: '尚未挂项目 / 指标', count: taskFilterCounts.value.unprojected, cta: '去挂载' },
      { key: 'unscheduled', label: '尚未落入计划日期', count: taskFilterCounts.value.unscheduled, cta: '去落图' },
    ]
  }
  if (props.kind === 'resource') {
    return [
      { key: 'zero-ref', label: '没有任何引用关系', count: resourceFilterCounts.value['zero-ref'], cta: '去关联' },
      { key: 'high-cooling', label: '高价值但已冷却', count: resourceFilterCounts.value['high-cooling'], cta: '去唤醒' },
    ]
  }
  if (props.kind === 'curiosity') {
    return [
      { key: 'no-source', label: '没有来源链接', count: curiosityFilterCounts.value['no-source'], cta: '去补来源' },
      { key: 'no-support', label: '没有资源支撑', count: curiosityFilterCounts.value['no-support'], cta: '去补证据' },
    ]
  }
  return [
    { key: 'unprojected', label: '尚未挂项目 / 指标', count: topicFilterCounts.value.unprojected, cta: '去挂载' },
    { key: 'unscheduled', label: '尚未落入计划日期', count: topicFilterCounts.value.unscheduled, cta: '去落图' },
  ]
})

const priorityTitle = computed(() => {
  if (props.kind === 'resource') return '优先唤醒'
  if (props.kind === 'curiosity') return '优先补证'
  return '优先处理'
})

const priorityNote = computed(() => {
  if (props.kind === 'resource') return '先把零引用与高价值冷却的资源重新带回工作面。'
  if (props.kind === 'curiosity') return '先补来源与证据，让问题从想法变成可检验的判断。'
  return '先补齐归属，再安排计划；右侧明细会随筛选即时联动。'
})

const detailTailNote = computed(() => {
  if (props.kind === 'resource') return '当前筛选下没有更多明细，可以继续在左侧处理零引用与高价值冷却。'
  if (props.kind === 'curiosity') return '当前筛选下没有更多明细，可以继续在左侧补来源与资源支撑。'
  return '当前筛选下没有更多明细，可以继续在左侧处理未挂项目与未落计划。'
})

const leftInnerRef = ref<HTMLElement | null>(null)
const workbenchHeight = ref<number | null>(null)

/** 工作台高度跟左栏内容走：任务卡约 620，资源卡约 520，避免固定高度制造整块空白。 */
function measureWorkbench(): void {
  const height = leftInnerRef.value?.scrollHeight || 0
  if (height > 0) workbenchHeight.value = Math.min(760, Math.max(520, height))
}

function scheduleMeasure(): void {
  nextTick(() => requestAnimationFrame(measureWorkbench))
}

onMounted(() => {
  scheduleMeasure()
  window.addEventListener('resize', scheduleMeasure)
})

onBeforeUnmount(() => window.removeEventListener('resize', scheduleMeasure))

watch(() => props.kind, scheduleMeasure)

function options(labels: Array<[string, string]>, counts: Record<string, number>): FilterOption[] {
  return labels.map(([key, label]) => ({ key, label, count: counts[key] || 0 }))
}

const taskFilters = computed(() => options([
  ['all', '全部'],
  ['unprojected', '未挂项目'],
  ['unscheduled', '未落图'],
  ['never-focus', '从未进入'],
  ['no-support', '无有效资源'],
  ['conflict', '归属冲突'],
  ['done', '已完成'],
  ['attached', '已归属'],
  ['scheduled', '已落图'],
  ['entered', '曾进入'],
  ['focus-max', '最高进入'],
], taskFilterCounts.value))

const resourceFilters = computed(() => options([
  ['all', '全部'],
  ['never-used', '从未调用'],
  ['no-link', '无链接'],
  ['high-cooling', '高价值冷却'],
  ['task-used', '支撑任务'],
  ['zero-ref', '零引用'],
  ['linked', '链接可用'],
  ['recent30', '近 30 天调出'],
], resourceFilterCounts.value))

const curiosityFilters = computed(() => options([
  ['all', '全部'],
  ['stale', '超过 30 天未动'],
  ['no-source', '无来源'],
  ['source', '有来源'],
  ['support', '有资源'],
  ['no-support', '无资源'],
  ['converted', '已转化'],
  ['doing', '探索中'],
  ['done', '已求证'],
  ['shelf', '已搁置'],
  ['assets', '有附件'],
  ['no-assets', '无附件'],
], curiosityFilterCounts.value))

const topicFilters = computed(() => options([
  ['all', '全部'],
  ['unprojected', '未挂项目'],
  ['unscheduled', '未落图'],
  ['never-focus', '从未进入'],
  ['no-support', '无资源支撑'],
  ['completed', '完成 / 发布态'],
  ['planned', '有计划'],
  ['attached', '已归属'],
  ['entered', '曾进入'],
  ['focus-max', '最高进入'],
  ['supported', '有资源支撑'],
  ['month-added', '本月新增'],
  ['recent30-added', '近 30 天新增'],
], topicFilterCounts.value))

function taskMatches(row: TaskAnalysisRow, key: string): boolean {
  if (key === 'all') return true
  if (key.startsWith('project:')) return (row.projectId || '__unassigned') === key.slice(8)
  if (key.startsWith('metric:')) return (row.metricId || '__unassigned') === key.slice(7)
  if (key.startsWith('status:')) return row.statusId === key.slice(7)
  if (key === 'done') return row.done
  if (key === 'attached') return row.attached
  if (key === 'scheduled') return row.scheduled
  if (key === 'entered') return row.focusCount > 0
  if (key === 'focus-max') return row.focusCount === props.analysis.task.focusMax
  if (key === 'unprojected') return !row.projectId
  if (key === 'unscheduled') return !row.scheduled
  if (key === 'never-focus') return row.focusCount === 0
  if (key === 'no-support') return row.supportCount === 0
  if (key === 'conflict') return row.conflict
  if (key.startsWith('focus:')) {
    const bucket = key.slice(6)
    if (bucket === 'zero') return row.focusCount === 0
    if (bucket === 'one') return row.focusCount === 1
    if (bucket === 'two') return row.focusCount === 2
    if (bucket === 'three-five') return row.focusCount >= 3 && row.focusCount <= 5
    if (bucket === 'six-plus') return row.focusCount >= 6
  }
  if (key.startsWith('support:')) {
    const bucket = key.slice(8)
    if (bucket === 'zero') return row.supportCount === 0
    if (bucket === 'one') return row.supportCount === 1
    if (bucket === 'two-three') return row.supportCount >= 2 && row.supportCount <= 3
    if (bucket === 'four-plus') return row.supportCount >= 4
  }
  return true
}

function resourceMatches(row: ResourceAnalysisRow, key: string): boolean {
  if (key === 'all') return true
  if (key.startsWith('link:')) return row.linkKind === key.slice(5)
  if (key.startsWith('folder:')) {
    const folderId = key.slice(7)
    return folderId === '__unfiled' ? row.folderIds.length === 0 : row.folderIds.includes(folderId)
  }
  if (key === 'never-used') return row.callCount === 0
  if (key === 'no-link') return !row.hasLink
  if (key === 'high-cooling') return row.highValueCooling
  if (key === 'task-used') return row.taskRefs > 0
  if (key === 'zero-ref') return row.zeroReference
  if (key === 'linked') return row.hasLink
  if (key === 'recent30') return row.recentCalled
  return true
}

function curiosityMatches(row: CuriosityAnalysisRow, key: string): boolean {
  if (key === 'all') return true
  if (key === 'stale') return row.stale
  if (key === 'no-source') return !row.hasSource
  if (key === 'source') return row.hasSource
  if (key === 'support') return row.supportCount > 0
  if (key === 'no-support') return row.supportCount === 0
  if (key === 'converted') return row.converted
  if (key === 'assets') return row.assetCount > 0
  if (key === 'no-assets') return row.assetCount === 0
  return row.status === key
}

function topicMatches(row: TopicAnalysisRow, key: string): boolean {
  if (key === 'all') return true
  if (key.startsWith('topic-status:')) return row.statusId === key.slice(13)
  if (key.startsWith('topic-project:')) return (row.projectId || '__unassigned') === key.slice(14)
  if (key.startsWith('metric:')) return (row.metricId || '__unassigned') === key.slice(7)
  if (key === 'completed') return row.terminal
  if (key === 'planned') return row.scheduled
  if (key === 'entered') return row.focusCount > 0
  if (key === 'focus-max') return row.focusCount === props.analysis.topic.focusMax
  if (key === 'attached') return row.attached
  if (key === 'supported') return row.supportCount > 0
  if (key === 'no-support') return row.supportCount === 0
  if (key === 'month-added') return row.monthAdded
  if (key === 'recent30-added') return row.recent30Added
  if (key === 'unprojected') return !row.projectId
  if (key === 'unscheduled') return !row.scheduled
  if (key === 'never-focus') return row.focusCount === 0
  if (key === 'outcome') return row.hasOutcome
  return true
}

const filters = useCardAnalysisFilters(
  () => props.analysis,
  () => props.kind,
  { task: taskMatches, resource: resourceMatches, curiosity: curiosityMatches, topic: topicMatches },
)

function setFilter(kind: CardAnalysisKind, key: string, label = ''): void {
  filters.toggleFilter(kind, key, label)
}

function isFilterActive(kind: CardAnalysisKind, key: string): boolean {
  return filters.selected[kind].key === key
}

const taskVisibleRows = computed(() => filters.visible.value.task)
const resourceVisibleRows = computed(() => filters.visible.value.resource)
const curiosityVisibleRows = computed(() => filters.visible.value.curiosity)
const topicVisibleRows = computed(() => filters.visible.value.topic)

const taskSummary = computed<SummaryItem[]>(() => {
  const block = props.analysis.task
  return [
    { value: block.liveCount, suffix: '张', label: '在库任务', note: `本月 +${block.monthAdded}`, filter: 'all' },
    { value: block.doneCount, suffix: '张', label: '已完成', note: `完成率 ${block.doneRate}%`, filter: 'done' },
    { value: block.attachedCount, suffix: '张', label: '挂项目 / 指标', note: `${block.metricAttachedCount} 张已挂指标`, filter: 'attached' },
    { value: block.scheduledCount, suffix: '张', label: '已落图', note: `${block.unscheduledCount} 张未落图`, filter: 'scheduled' },
    { value: block.focusEnteredCount, suffix: '张', label: '曾进入三件事', note: '真实 active slots', filter: 'entered' },
    { value: block.focusNeverCount, suffix: '张', label: '从未进入', note: '计划事件不算三件事', filter: 'never-focus' },
    { value: block.focusAverageEntered, suffix: '次', label: '平均进入', note: `全库摊平 ${block.focusAverageAll} 次`, filter: 'entered' },
    { value: block.focusMax, suffix: '次', label: '最高进入', note: '单任务最高', filter: 'focus-max' },
    { value: block.noSupportCount, suffix: '张', label: '无有效资源', note: '活任务缺活资源', filter: 'no-support' },
    { value: block.conflictCount, suffix: '张', label: '归属冲突', note: `含 ${block.ambiguousCount} 张歧义`, filter: 'conflict' },
  ]
})

const resourceSummary = computed<SummaryItem[]>(() => {
  const block = props.analysis.resource
  return [
    { value: block.liveCount, suffix: '张', label: '在库资源', note: `本月 +${block.monthAdded}`, filter: 'all' },
    { value: block.linkedCount, suffix: '张', label: '链接可用', note: 'link 或三槽任一非空', filter: 'linked' },
    { value: block.noLinkCount, suffix: '张', label: '无链接', note: '无法从资源侧直达', filter: 'no-link' },
    { value: block.taskReferencedCount, suffix: '张', label: '被活任务引用', note: '当前关系表', filter: 'task-used' },
    { value: block.zeroReferenceCount, suffix: '张', label: '零引用', note: '任务 / 选题 / 好奇心', filter: 'zero-ref' },
    { value: block.recentCalledCount, suffix: '张', label: '近 30 天调出', note: '真实 call 事件', filter: 'recent30' },
  ]
})

const curiositySummary = computed<SummaryItem[]>(() => {
  const block = props.analysis.curiosity
  // V4.7.9（F5）：移除不适用的「— 进入三件事」灰底占位格，8 项构成对称 4×2 网格。
  return [
    { value: block.liveCount, suffix: '张', label: '在库好奇心', note: `待探索 ${block.todoCount} 张`, filter: 'all' },
    { value: block.doingCount, suffix: '张', label: '探索中', note: '当前状态桶', filter: 'doing' },
    { value: block.doneCount, suffix: '张', label: '已求证', note: '当前状态桶', filter: 'done' },
    { value: block.shelfCount, suffix: '张', label: '已搁置', note: '当前状态桶', filter: 'shelf' },
    { value: block.sourcedCount, suffix: '张', label: '有来源', note: 'sourceUrl 非空', filter: 'source' },
    { value: block.assetCount, suffix: '张', label: '有附件', note: '资产元数据非空', filter: 'assets' },
    { value: block.convertedCount, suffix: '张', label: '已转化', note: '独立事实，不混入状态', filter: 'converted' },
  ]
})

const topicSummary = computed<SummaryItem[]>(() => {
  const block = props.analysis.topic
  // V4.7.9（F5）：收口为 8 项对称 4×2 网格（本月与近 30 天新增同卡呈现，消除第二行缺角）。
  return [
    { value: block.liveCount, suffix: '张', label: '在库选题', note: `本月 +${block.monthAddedCount}`, filter: 'all' },
    { value: block.completedCount, suffix: '张', label: '完成 / 发布态', note: `成果链接 ${block.outcomeCount} 张，不等同发布`, filter: 'completed' },
    { value: block.plannedCount, suffix: '张', label: '有计划', note: '当前 dueDate 非空', filter: 'planned' },
    { value: block.focusEnteredCount, suffix: '张', label: '进入三件事', note: `平均 ${block.focusAverageEntered} 次`, filter: 'entered' },
    { value: block.focusMax, suffix: '次', label: '最高进入', note: '单选题最高', filter: 'focus-max' },
    { value: block.attachedCount, suffix: '张', label: '挂项目 / 指标', note: '单一归属', filter: 'attached' },
    { value: block.supportedCount, suffix: '张', label: '资源支撑', note: '当前 topicResourceLinks', filter: 'supported' },
    { value: block.monthAddedCount, suffix: '张', label: '本月新增', note: `近 30 天 +${block.recent30AddedCount} 张`, filter: 'month-added' },
  ]
})

const currentFilters = computed(() => {
  if (props.kind === 'task') return taskFilters.value
  if (props.kind === 'resource') return resourceFilters.value
  if (props.kind === 'curiosity') return curiosityFilters.value
  return topicFilters.value
})

const currentRowCount = computed(() => filters.currentCount.value)
const currentLoadedCount = computed(() => filters.currentLoaded.value)
const hasMoreRows = computed(() => filters.hasMore.value)
const isSparseList = computed(() => !hasMoreRows.value && currentLoadedCount.value <= 8)
const currentFilterKey = computed(() => filters.filterKey.value)
const currentFilterLabel = computed(() => filters.filterLabel.value || '全部')

function loadMoreRows(): void {
  filters.loadMore(props.kind)
}

function summaryItem(kind: CardAnalysisKind, label: string): SummaryItem | undefined {
  const source = kind === 'task'
    ? taskSummary.value
    : kind === 'resource'
      ? resourceSummary.value
      : kind === 'curiosity'
        ? curiositySummary.value
        : topicSummary.value
  return source.find(item => item.label === label)
}

const topBars = (bars: AnalysisBar[], limit = 7): AnalysisBar[] => bars.slice(0, limit)

const focus30 = computed(() => focusWindowSummary(props.analysis.focus, Date.now(), 30))
const todayFocus = computed(() => focusDayUsage(props.analysis.focus, new Date().toLocaleDateString('sv-SE')))
const week = computed(() => focusWeekRows(props.analysis.focus, Date.now(), 7))
const completionRate = computed(() =>
  focus30.value.planned ? Math.round(focus30.value.done / focus30.value.planned * 100) : 0)

function fmtDueDate(date: string): string {
  if (!date) return '未落图'
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return parts ? `${Number(parts[2])} 月 ${Number(parts[3])} 日` : date
}

function fmtRelative(ts?: number): string {
  if (!ts) return '从未'
  const days = Math.floor((Date.now() - ts) / 86_400_000)
  return days <= 0 ? '今天' : `${days} 天前`
}

function taskDetailLine(row: TaskAnalysisRow): string {
  return [
    row.projectName,
    row.metricTitle,
    row.scheduled ? `计划 ${fmtDueDate(row.dueDate)}` : '未落计划',
    `三件事 ${row.focusCount} 次`,
    `有效资源 ${row.supportCount} 张`,
  ].join(' · ')
}

function resourceDetailLine(row: ResourceAnalysisRow): string {
  return [
    row.linkLabel,
    row.folders.length ? `常用夹 ${row.folders.join(' / ')}` : '未入常用夹',
    row.taskRefs > 0 ? `任务引用 ${row.taskRefs}` : '零任务引用',
    `累计调用 ${row.callCount} 次`,
    `最近调用 ${fmtRelative(row.lastCalledAt)}`,
  ].join(' · ')
}

function curiosityDetailLine(row: CuriosityAnalysisRow): string {
  return [
    row.hasSource ? '有来源' : '无来源',
    `资源支撑 ${row.supportCount} 张`,
    `附件 ${row.assetCount} 个`,
    `最近活动 ${fmtRelative(row.lastActivityAt)}`,
  ].join(' · ')
}

function topicDetailLine(row: TopicAnalysisRow): string {
  return [
    row.projectName,
    row.metricTitle,
    row.scheduled ? `计划 ${fmtDueDate(row.dueDate)}` : '未落计划',
    `三件事 ${row.focusCount} 次`,
    `资源 ${row.supportCount} 张`,
  ].join(' · ')
}

function taskDetailWarn(row: TaskAnalysisRow): string {
  if (row.conflict) return row.conflictLabel || '归属冲突'
  if (!row.projectId) return '未挂项目'
  if (!row.scheduled) return '未落计划'
  if (!row.supportCount) return '无有效资源'
  return ''
}

function resourceDetailWarn(row: ResourceAnalysisRow): string {
  if (!row.hasLink) return '无可用链接'
  if (row.highValueCooling) return '高价值冷却'
  if (row.zeroReference) return '当前零引用'
  return ''
}

function curiosityDetailWarn(row: CuriosityAnalysisRow): string {
  if (row.stale) return '超过 30 天未动'
  if (!row.hasSource) return '缺来源'
  if (!row.supportCount) return '无资源支撑'
  return ''
}

function topicDetailWarn(row: TopicAnalysisRow): string {
  if (!row.projectId) return '未挂项目'
  if (!row.scheduled) return '未落计划'
  if (!row.supportCount) return '无资源支撑'
  return ''
}

interface AnalysisDetailRow {
  kind: CardAnalysisKind
  id: string
  title: string
  line: string
  status: string
  statusClass: string
  warn: string
}

const currentDetailRows = computed<AnalysisDetailRow[]>(() => {
  if (props.kind === 'task') {
    return taskVisibleRows.value.map(row => ({
      kind: 'task' as const,
      id: row.id,
      title: row.title,
      line: taskDetailLine(row),
      status: row.statusName,
      statusClass: `bucket-${row.statusBucket}`,
      warn: taskDetailWarn(row),
    }))
  }
  if (props.kind === 'resource') {
    return resourceVisibleRows.value.map(row => ({
      kind: 'resource' as const,
      id: row.id,
      title: row.title,
      line: resourceDetailLine(row),
      status: row.linkLabel,
      statusClass: row.hasLink ? 'terminal' : '',
      warn: resourceDetailWarn(row),
    }))
  }
  if (props.kind === 'curiosity') {
    return curiosityVisibleRows.value.map(row => ({
      kind: 'curiosity' as const,
      id: row.id,
      title: row.question,
      line: curiosityDetailLine(row),
      status: row.statusLabel,
      statusClass: '',
      warn: curiosityDetailWarn(row),
    }))
  }
  return topicVisibleRows.value.map(row => ({
    kind: 'topic' as const,
    id: row.id,
    title: row.title,
    line: topicDetailLine(row),
    status: row.statusName,
    statusClass: row.terminal ? 'terminal' : '',
    warn: topicDetailWarn(row),
  }))
})

const detailListMeta = computed(() => {
  if (props.kind === 'task') return {
    title: '任务明细 · 从异常直接追到证据链',
    desc: '点标题打开详情，安排历程、三件事与资源一次看全。',
    empty: '任务',
  }
  if (props.kind === 'resource') return {
    title: '资源清单 · 优先看未调用与高价值冷却',
    desc: '点标题查看详情；引用数字表示当前有效关系，解绑后会立即回落。',
    empty: '资源',
  }
  if (props.kind === 'curiosity') return {
    title: '好奇心清单 · 哪些问题正在变冷',
    desc: '点标题查看来源、附件、资源与转化事实。',
    empty: '好奇心卡',
  }
  return {
    title: '选题清单 · 计划、支撑与成果',
    desc: '点标题打开详情；安排历程来自 planScheduleEvents，三件事来自真实 topic slots。',
    empty: '选题卡',
  }
})

interface FunnelStep {
  label: string
  note: string
  valueText: string
  pct: number
  tone?: 'accent' | 'ok' | 'warn'
  filter: string
}

const currentLiveCount = computed(() => props.analysis.kindCounts[props.kind] || 0)

const emptyGuideMeta = computed(() => {
  if (props.kind === 'topic') return { title: '当前还没有选题卡', desc: '选题卡用来承接「面向外部交付的成果」（文章、方案、汇报、视频），可挂项目指标、关联资源证据并进入今日三件事。' }
  if (props.kind === 'curiosity') return { title: '当前还没有好奇心卡', desc: '好奇心卡用来随时捕捉浏览器里一闪而过的念头与问题，后续可补来源、求证或转化为任务。' }
  if (props.kind === 'resource') return { title: '当前还没有资源卡', desc: '资源卡是有出处的事实资产，支持网页、Obsidian 与本地文件沉淀，可在任务与策展节点中随时复用。' }
  return { title: '当前还没有任务卡', desc: '任务卡把战略目标与成功指标落到可执行动作，并可排入月历或今日三件事持续推进。' }
})

const funnelSteps = computed<FunnelStep[]>(() => {
  const pctOf = (n: number, base: number) => (base > 0 ? Math.min(100, Math.round(n / base * 100)) : 0)
  if (props.kind === 'task') {
    const b = props.analysis.task
    return [
      { label: '在库任务卡', note: `本月 +${b.monthAdded} · 排除回收站`, valueText: `${b.liveCount} 张`, pct: 100, filter: 'all' },
      { label: '已挂项目 / 指标', note: `${b.metricAttachedCount} 张已挂成功指标`, valueText: `${b.attachedCount} 张`, pct: pctOf(b.attachedCount, b.liveCount), filter: 'attached' },
      { label: '已落计划日期', note: `${b.unscheduledCount} 张未落图`, valueText: `${b.scheduledCount} 张`, pct: pctOf(b.scheduledCount, b.liveCount), filter: 'scheduled' },
      { label: '曾进入今日三件事', note: `平均 ${b.focusAverageEntered} 次 · 最高 ${b.focusMax} 次`, valueText: `${b.focusEnteredCount} 张`, pct: pctOf(b.focusEnteredCount, b.liveCount), tone: 'warn', filter: 'entered' },
      { label: '已完成闭环', note: `完成率 ${b.doneRate}%`, valueText: `${b.doneCount} 张`, pct: b.doneRate, tone: 'ok', filter: 'done' },
    ]
  }
  if (props.kind === 'resource') {
    const b = props.analysis.resource
    return [
      { label: '在库资源卡', note: `本月 +${b.monthAdded} · 唯一真身池`, valueText: `${b.liveCount} 张`, pct: 100, filter: 'all' },
      { label: '链接可用', note: `${b.noLinkCount} 张无链接`, valueText: `${b.linkedCount} 张`, pct: pctOf(b.linkedCount, b.liveCount), filter: 'linked' },
      { label: '近 30 天真实调出', note: '真实 call 复用事件', valueText: `${b.recentCalledCount} 张`, pct: pctOf(b.recentCalledCount, b.liveCount), tone: 'ok', filter: 'recent30' },
      { label: '被活任务引用', note: `${b.zeroReferenceCount} 张当前零引用`, valueText: `${b.taskReferencedCount} 张`, pct: pctOf(b.taskReferencedCount, b.liveCount), filter: 'task-used' },
      { label: '高价值冷却', note: '历史调用 ≥ 3 待唤醒', valueText: `${b.highValueCoolingCount} 张`, pct: pctOf(b.highValueCoolingCount, b.liveCount), tone: 'warn', filter: 'high-cooling' },
    ]
  }
  if (props.kind === 'curiosity') {
    const b = props.analysis.curiosity
    return [
      { label: '在库好奇心卡', note: `待探索 ${b.todoCount} 张`, valueText: `${b.liveCount} 张`, pct: 100, filter: 'all' },
      { label: '带明确来源', note: 'sourceUrl 非空', valueText: `${b.sourcedCount} 张`, pct: pctOf(b.sourcedCount, b.liveCount), filter: 'source' },
      { label: '探索中 / 已求证', note: `探索中 ${b.doingCount} · 已求证 ${b.doneCount}`, valueText: `${b.doingCount + b.doneCount} 张`, pct: pctOf(b.doingCount + b.doneCount, b.liveCount), tone: 'ok', filter: 'doing' },
      { label: '已转化为行动', note: '独立事实标记，不混入状态', valueText: `${b.convertedCount} 张`, pct: pctOf(b.convertedCount, b.liveCount), tone: 'warn', filter: 'converted' },
    ]
  }
  const b = props.analysis.topic
  return [
    { label: '在库选题卡', note: `本月 +${b.monthAddedCount} · 近 30 天 +${b.recent30AddedCount}`, valueText: `${b.liveCount} 张`, pct: 100, filter: 'all' },
    { label: '已挂项目 / 指标', note: '单一归属', valueText: `${b.attachedCount} 张`, pct: pctOf(b.attachedCount, b.liveCount), filter: 'attached' },
    { label: '已落计划日期', note: '当前 dueDate 非空', valueText: `${b.plannedCount} 张`, pct: pctOf(b.plannedCount, b.liveCount), filter: 'planned' },
    { label: '曾进入今日三件事', note: `平均 ${b.focusAverageEntered} 次 · 最高 ${b.focusMax} 次`, valueText: `${b.focusEnteredCount} 张`, pct: pctOf(b.focusEnteredCount, b.liveCount), tone: 'warn', filter: 'entered' },
    { label: '完成 / 发布态', note: `成果链接 ${b.outcomeCount} 张`, valueText: `${b.completedCount} 张`, pct: pctOf(b.completedCount, b.liveCount), tone: 'ok', filter: 'completed' },
  ]
})
</script>

<template>
  <div class="pi-card-analysis" data-card-analysis>
    <section class="pi-ca-shell" :class="{ 'is-embedded': hideHeader }">
      <header v-if="!hideHeader" class="pi-ca-head">
        <div>
          <span class="pi-ca-eyebrow">CARD ANALYSIS · 卡片分析</span>
          <h2>按卡型看结构，也看它如何进入行动</h2>
          <p>每类卡片独立回答：存量多少、分布在哪、推进到哪、是否被真实调用、证据链是否完整。</p>
        </div>
        <span class="pi-ca-scope"><Icon name="calendar" :size="12" /> 当前快照 · 排除回收站</span>
      </header>

      <div v-if="!hideHeader" class="pi-kind-tabs" role="tablist" aria-label="卡片类型">
        <button
          v-for="tab in tabs"
          :id="tabIds(tab.key)"
          :key="tab.key"
          :ref="element => { tabButtons[tab.key] = element as HTMLButtonElement | null }"
          type="button"
          class="pi-kind-tab"
          :class="{ on: kind === tab.key }"
          role="tab"
          :aria-selected="kind === tab.key"
          :aria-controls="panelIds(tab.key)"
          :tabindex="kind === tab.key ? 0 : -1"
          :data-kind="tab.key"
          @click="setKind(tab.key)"
          @keydown="onTabKeydown($event, tab.key)"
        >
          <span class="pi-kind-glyph">{{ tab.glyph }}</span>
          <span class="pi-kind-copy"><strong>{{ tab.title }}</strong><small>{{ tab.sub }}</small></span>
          <span class="pi-kind-count">{{ analysis.kindCounts[tab.key] }}</span>
        </button>
      </div>

      <section
        :id="panelIds(kind)"
        class="pi-ca-panel"
        role="tabpanel"
        :aria-labelledby="tabIds(kind)"
        :data-card-kind="kind"
      >
        <!-- V4.8.1：空卡型收敛为单张清爽引导空态，不再铺满 0/0% 骨架 -->
        <div v-if="currentLiveCount === 0" class="pi-empty-guide">
          <h3>{{ emptyGuideMeta.title }}</h3>
          <p>{{ emptyGuideMeta.desc }}</p>
          <button type="button" class="pi-empty-guide-btn" @click="emit('goto-desk')">前往调度台开始新建</button>
        </div>

        <template v-else>
        <div class="pi-ca-overview">
          <div class="pi-ca-funnel" :class="`is-${kind}`">
            <div class="pi-ca-funnel-head">
              <b>生命推进链（从存量到闭环）</b>
              <span>点击任意阶段直接筛选下方明细</span>
            </div>
            <div class="pi-ca-funnel-list">
              <button
                v-for="(step, idx) in funnelSteps"
                :key="`${kind}-fn-${idx}`"
                type="button"
                class="pi-funnel-step"
                :class="{ on: isFilterActive(kind, step.filter) }"
                :data-summary-filter="step.filter"
                @click="setFilter(kind, step.filter, step.label)"
              >
                <span class="pi-funnel-l"><b>{{ step.label }}</b><small>{{ step.note }}</small></span>
                <span class="pi-funnel-bar"><i :class="step.tone ? `is-${step.tone}` : ''" :style="{ width: step.pct + '%' }" /></span>
                <span class="pi-funnel-v"><b>{{ step.valueText }}</b><small>{{ step.pct }}%</small></span>
              </button>
            </div>
          </div>

          <section class="pi-ca-quality" :aria-label="`${kind} 关键质量带`">
            <template v-if="kind === 'task'">
              <section class="pi-ca-sub soft">
                <header class="pi-ca-subhead">
                  <div><h3>状态、计划与兑现</h3><p>完成态读 taskStatuses.bucket；频次只读真实 active slots。</p></div>
                  <button type="button" class="pi-ca-tag pi-ca-tag-btn"
                    :class="{ on: isFilterActive('task', 'done') }"
                    @click="setFilter('task', 'done', '已完成')">
                    {{ summaryItem('task', '已完成')?.value }} 张已完成
                  </button>
                </header>
                <div class="pi-quality-blocks">
                  <div class="pi-quality-col">
                    <span class="pi-quality-title">状态分布</span>
                    <div class="pi-bar-list compact">
                      <button v-for="item in analysis.task.statusDistribution" :key="item.key" type="button" class="pi-bar-row"
                        :class="{ on: isFilterActive('task', `status:${item.key}`) }"
                        @click="setFilter('task', `status:${item.key}`, item.label)">
                        <span class="pi-bar-label">{{ item.label }}</span>
                        <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                        <b>{{ item.count }}</b>
                      </button>
                    </div>
                  </div>
                  <div class="pi-mini-grid">
                    <div class="pi-mini-block">
                      <span class="pi-quality-title">计划覆盖</span>
                      <button v-for="item in analysis.task.planCoverage" :key="item.key" type="button"
                        class="pi-inline-stat pi-inline-filter"
                        :class="{ on: isFilterActive('task', item.key) }"
                        @click="setFilter('task', item.key, item.label)">
                        <span>{{ item.label }}</span><b>{{ item.count }}</b><small>{{ item.pct }}%</small>
                      </button>
                    </div>
                    <div class="pi-mini-block">
                      <span class="pi-quality-title">资源支撑</span>
                      <button v-for="item in analysis.task.supportDistribution" :key="item.key" type="button"
                        class="pi-inline-stat pi-inline-filter"
                        :class="{ on: isFilterActive('task', `support:${item.key}`) }"
                        @click="setFilter('task', `support:${item.key}`, `${item.label}支撑`)">
                        <span>{{ item.label }}</span><b>{{ item.count }}</b><small>{{ item.pct }}%</small>
                      </button>
                    </div>
                  </div>
                  <div class="pi-frequency">
                    <span class="pi-quality-title">进入三件事频次</span>
                    <div class="pi-segment-track" aria-label="任务进入三件事频次分布">
                      <i v-for="item in analysis.task.focusDistribution" :key="item.key"
                        :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }"
                        :title="`${item.label} · ${item.count} 张`" />
                    </div>
                    <div class="pi-segment-legend">
                      <button v-for="item in analysis.task.focusDistribution" :key="item.key" type="button"
                        :class="{ on: isFilterActive('task', `focus:${item.key}`) }"
                        @click="setFilter('task', `focus:${item.key}`, item.label)">
                        {{ item.label }} <b>{{ item.count }}</b>
                      </button>
                    </div>
                    <button type="button" class="pi-frequency-max" :class="{ on: isFilterActive('task', 'focus-max') }"
                      @click="setFilter('task', 'focus-max', `最高进入 ${analysis.task.focusMax} 次`)">
                      最高进入 {{ analysis.task.focusMax }} 次
                    </button>
                  </div>
                </div>
              </section>
            </template>

            <template v-else-if="kind === 'resource'">
              <section class="pi-ca-sub soft">
                <header class="pi-ca-subhead">
                  <div><h3>引用与唤醒</h3><p>同一资源被多类卡引用时分别列数，不相加冒充任务支撑。</p></div>
                  <button type="button" class="pi-ca-tag warn pi-ca-tag-btn"
                    :class="{ on: isFilterActive('resource', 'high-cooling') }"
                    @click="setFilter('resource', 'high-cooling', '高价值冷却')">
                    {{ analysis.resource.highValueCoolingCount }} 张高价值冷却
                  </button>
                </header>
                <div class="pi-ref-list quality-ref-list">
                  <button v-for="row in analysis.resource.highFrequency" :key="row.id" type="button" class="pi-ref-row"
                    @click="emit('open-card', { kind: 'resource', id: row.id })">
                    <span class="pi-ref-title">{{ row.title }}</span>
                    <span class="pi-ref-meta">任务 {{ row.taskRefs }} · 选题 {{ row.topicRefs }} · 好奇 {{ row.curioRefs }}</span>
                    <b>{{ row.totalRefs }} 引用</b>
                  </button>
                  <div v-if="!analysis.resource.highFrequency.length" class="pi-inline-empty">当前没有资源被任务、选题或好奇心引用。</div>
                </div>
                <div class="pi-module-actions" aria-label="资源引用筛选">
                  <button type="button" :class="{ on: isFilterActive('resource', 'task-used') }"
                    @click="setFilter('resource', 'task-used', '支撑任务')">支撑任务 {{ analysis.resource.taskReferencedCount }}</button>
                  <button type="button" :class="{ on: isFilterActive('resource', 'zero-ref') }"
                    @click="setFilter('resource', 'zero-ref', '零引用')">零引用 {{ analysis.resource.zeroReferenceCount }}</button>
                  <button type="button" :class="{ on: isFilterActive('resource', 'recent30') }"
                    @click="setFilter('resource', 'recent30', '近 30 天调出')">近 30 天调出 {{ analysis.resource.recentCalledCount }}</button>
                  <button type="button" :class="{ on: isFilterActive('resource', 'never-used') }"
                    @click="setFilter('resource', 'never-used', '从未调用')">从未调用 {{ analysis.resource.neverCalledCount }}</button>
                </div>
                <div class="pi-cooling-note" :class="{ active: analysis.resource.highValueCoolingCount > 0 }">
                  <Icon name="warn" :size="13" />
                  <span><b>高价值冷却</b> = 生命周期处于冷却期且历史调用 ≥ 3 次；仍需人工唤醒，不自动判定失效。</span>
                </div>
              </section>
            </template>

            <template v-else-if="kind === 'curiosity'">
              <section class="pi-ca-sub soft">
                <header class="pi-ca-subhead">
                  <div><h3>来源与证据</h3><p>来源、附件与资源支撑都按当前字段 / 关系表计算。</p></div>
                  <button type="button" class="pi-ca-tag pi-ca-tag-btn"
                    :class="{ on: isFilterActive('curiosity', 'source') }"
                    @click="setFilter('curiosity', 'source', '有来源')">
                    {{ summaryItem('curiosity', '有来源')?.value }} 张有来源
                  </button>
                </header>
                <div class="pi-evidence-grid">
                  <button v-for="item in analysis.curiosity.evidenceDistribution" :key="item.key" type="button"
                    :class="{ on: isFilterActive('curiosity', item.key === 'source' ? 'source' : item.key === 'support' ? 'support' : item.key === 'assets' ? 'assets' : 'stale') }"
                    @click="setFilter('curiosity', item.key === 'source' ? 'source' : item.key === 'support' ? 'support' : item.key === 'assets' ? 'assets' : 'stale', item.label)">
                    <strong>{{ item.count }}</strong><span>{{ item.label }}</span><small>{{ item.pct }}%</small>
                  </button>
                </div>
                <div class="pi-quality-evidence">
                  <div class="pi-mini-block support-note">
                    <span class="pi-quality-title">资源支撑覆盖</span>
                    <button type="button" class="pi-inline-stat pi-inline-filter"
                      :class="{ on: isFilterActive('curiosity', 'support') }"
                      @click="setFilter('curiosity', 'support', '有资源')">
                      <span>有资源支撑</span><b>{{ analysis.curiosity.supportedCount }}</b><small>{{ analysis.curiosity.liveCount ? Math.round(analysis.curiosity.supportedCount / analysis.curiosity.liveCount * 100) : 0 }}%</small>
                    </button>
                    <button type="button" class="pi-inline-stat pi-inline-filter"
                      :class="{ on: isFilterActive('curiosity', 'stale') }"
                      @click="setFilter('curiosity', 'stale', '超过 30 天未动')">
                      <span>超过 30 天未动</span><b>{{ analysis.curiosity.staleCount }}</b><small>需人工判断</small>
                    </button>
                  </div>
                  <div class="pi-module-actions" aria-label="好奇心证据缺口筛选">
                    <button type="button" :class="{ on: isFilterActive('curiosity', 'no-source') }"
                      @click="setFilter('curiosity', 'no-source', '无来源')">无来源 {{ curiosityFilterCounts['no-source'] }}</button>
                    <button type="button" :class="{ on: isFilterActive('curiosity', 'no-support') }"
                      @click="setFilter('curiosity', 'no-support', '无资源')">无资源 {{ curiosityFilterCounts['no-support'] }}</button>
                    <button type="button" :class="{ on: isFilterActive('curiosity', 'no-assets') }"
                      @click="setFilter('curiosity', 'no-assets', '无附件')">无附件 {{ curiosityFilterCounts['no-assets'] }}</button>
                  </div>
                </div>
              </section>
            </template>

            <template v-else>
              <section class="pi-ca-sub soft">
                <header class="pi-ca-subhead">
                  <div><h3>行动与成果路径</h3><p>这是当前覆盖，不是同一批选题的转化漏斗；不推算真实发布时间。</p></div>
                </header>
                <div class="pi-bar-list quality-bar-list">
                  <button v-for="item in analysis.topic.coverageDistribution" :key="item.key" type="button" class="pi-bar-row"
                    :class="{ on: isFilterActive('topic', item.key === 'planned' ? 'planned' : item.key === 'focused' ? 'entered' : item.key === 'supported' ? 'supported' : 'outcome') }"
                    @click="setFilter('topic', item.key === 'planned' ? 'planned' : item.key === 'focused' ? 'entered' : item.key === 'supported' ? 'supported' : 'outcome', item.label)">
                    <span class="pi-bar-label">{{ item.label }}</span>
                    <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                    <b>{{ item.count }}</b>
                  </button>
                </div>
                <div class="pi-callout">
                  <b>成果口径：</b>“完成 / 发布态”只读 topicStatuses.terminal；成果链接存在也不反推发布时间，不伪造 publishedAt。
                </div>
              </section>
            </template>
          </section>
        </div>

        <button type="button" class="pi-filter-drawer-toggle" :aria-expanded="leftOpen"
          aria-controls="pi-card-analysis-filter-drawer" @click="leftOpen = !leftOpen">
          <span><Icon name="filter" :size="13" /> 筛选条件</span>
          <small>{{ currentFilterKey === 'all' ? '全部卡片' : currentFilterLabel }} · {{ currentRowCount }} 张</small>
          <b>{{ leftOpen ? '收起' : '展开' }}</b>
        </button>
        <div id="pi-card-analysis-filter-drawer" class="pi-ca-master-detail"
          :class="{ 'is-filter-open': leftOpen }"
          :style="{ '--pi-workbench-h': workbenchHeight ? `${workbenchHeight}px` : undefined }">
        <div class="pi-ca-master-left">
        <div ref="leftInnerRef" class="pi-ca-left-inner">
        <div v-if="currentFilterKey !== 'all'" class="pi-ca-filter-scope" aria-live="polite">
          <span>当前明细筛选：<b>{{ currentFilterLabel }}</b></span>
          <button type="button" @click="setFilter(kind, 'all')">清除筛选</button>
        </div>

        <section class="pi-filter-more" aria-label="更多筛选条件">
          <header>
            <b>更多筛选</b>
            <span>单条件生效，再次点击当前项回到全部</span>
          </header>
          <div class="pi-filter-bar" role="group" :aria-label="`${kind} 更多筛选`">
            <button v-for="item in currentFilters" :key="item.key" type="button" class="pi-filter-chip"
              :class="{ on: isFilterActive(kind, item.key) }" :data-filter="item.key"
              @click="setFilter(kind, item.key, item.label)">{{ item.label }} <b>{{ item.count }}</b></button>
          </div>
        </section>

        <template v-if="kind === 'task'">
          <div class="pi-ca-grid">
            <section class="pi-ca-sub">
              <header class="pi-ca-subhead">
                <div><h3>项目 · 指标分布</h3><p>按单一归属分桶；歧义卡不重复计数，未归属固定置底。</p></div>
                <span class="pi-ca-tag">{{ analysis.ownership.projectAttachedCount }} 张已挂项目</span>
              </header>
              <div class="pi-bar-list">
                <button
                  v-for="item in topBars(analysis.task.projectDistribution)"
                  :key="item.key"
                  type="button"
                  class="pi-bar-row"
                  :class="{ on: isFilterActive('task', `project:${item.key}`) }"
                  @click="setFilter('task', `project:${item.key}`, item.label)"
                >
                  <span class="pi-bar-label">{{ item.label }}</span>
                  <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                  <b>{{ item.count }}</b>
                </button>
              </div>
              <div class="pi-chip-list" aria-label="指标计数">
                <button
                  v-for="item in analysis.task.metricDistribution"
                  :key="item.key"
                  type="button"
                  class="pi-mini-chip"
                  :class="{ on: isFilterActive('task', `metric:${item.key}`) }"
                  @click="setFilter('task', `metric:${item.key}`, item.label)"
                >
                  {{ item.label }} <b>{{ item.count }}</b>
                </button>
              </div>
            </section>

          </div>
        </template>

        <template v-else-if="kind === 'resource'">
          <div class="pi-ca-grid">
            <section class="pi-ca-sub">
              <header class="pi-ca-subhead">
                <div><h3>链接结构与常用夹</h3><p>链接看当前 link 与三槽链接；常用夹只读当前成员关系。</p></div>
                <button type="button" class="pi-ca-tag pi-ca-tag-btn"
                  :class="{ on: isFilterActive('resource', 'linked') }"
                  @click="setFilter('resource', 'linked', '链接可用')">
                  {{ summaryItem('resource', '链接可用')?.value }} 张链接可用
                </button>
              </header>
              <div class="pi-stack-chart">
                <div class="pi-stack-track" aria-label="资源链接类型构成">
                  <i v-for="item in analysis.resource.linkDistribution" :key="item.key"
                    :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }"
                    :title="`${item.label} · ${item.count} 张`" />
                </div>
                <div class="pi-stack-legend">
                  <button v-for="item in analysis.resource.linkDistribution" :key="item.key" type="button"
                  :class="{ on: isFilterActive('resource', `link:${item.key}`) }"
                    @click="setFilter('resource', `link:${item.key}`, item.label)">
                    <i :class="`tone-${item.tone || 'accent'}`" />{{ item.label }} <b>{{ item.count }}</b>
                  </button>
                </div>
              </div>
              <div class="pi-bar-list compact folder-list">
                <button v-for="item in analysis.resource.folderDistribution" :key="item.key" type="button" class="pi-bar-row"
                  :class="{ on: isFilterActive('resource', `folder:${item.key}`) }"
                  @click="setFilter('resource', `folder:${item.key}`, item.label)">
                  <span class="pi-bar-label">{{ item.label }}</span>
                  <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                  <b>{{ item.count }}</b>
                </button>
                <div v-if="!analysis.resource.folderDistribution.length" class="pi-inline-empty">尚未建立资源常用夹。</div>
              </div>
            </section>

          </div>
        </template>

        <template v-else-if="kind === 'curiosity'">
          <div class="pi-ca-grid">
            <section class="pi-ca-sub">
              <header class="pi-ca-subhead">
                <div><h3>问题状态构成</h3><p>待探索 / 探索中 / 已求证 / 已搁置互斥；已转化是独立事实标记。</p></div>
              </header>
              <div class="pi-bar-list">
                <button v-for="item in analysis.curiosity.statusDistribution" :key="item.key" type="button" class="pi-bar-row"
                  :class="{ on: isFilterActive('curiosity', item.key) }"
                  @click="setFilter('curiosity', item.key, item.label)">
                  <span class="pi-bar-label">{{ item.label }}</span>
                  <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                  <b>{{ item.count }}</b>
                </button>
              </div>
              <div class="pi-callout">
                <b>口径提示：</b>好奇心卡没有项目 / 指标字段，不做伪分组；三件事历史频次按本轮拍板只统计任务与选题。
              </div>
            </section>

          </div>
        </template>

        <template v-else>
          <div class="pi-ca-grid">
            <section class="pi-ca-sub">
              <header class="pi-ca-subhead">
                <div><h3>选题状态 · 项目 / 指标分布</h3><p>状态名走用户定义；项目、指标按单一归属统计。</p></div>
                <button type="button" class="pi-ca-tag pi-ca-tag-btn"
                  :class="{ on: isFilterActive('topic', 'completed') }"
                  @click="setFilter('topic', 'completed', '完成 / 发布态')">
                  {{ summaryItem('topic', '完成 / 发布态')?.value }} 张完成 / 发布态
                </button>
              </header>
              <div class="pi-topic-state">
                <button v-for="item in analysis.topic.statusDistribution" :key="item.key" type="button"
                  :class="{ on: isFilterActive('topic', `topic-status:${item.key}`) }"
                  @click="setFilter('topic', `topic-status:${item.key}`, item.label)">
                  <strong>{{ item.count }}</strong><span>{{ item.label }}</span><small>{{ item.pct }}%</small>
                </button>
              </div>
              <div class="pi-bar-list compact topic-project-list">
                <button v-for="item in topBars(analysis.topic.projectDistribution)" :key="item.key" type="button" class="pi-bar-row"
                  :class="{ on: isFilterActive('topic', `topic-project:${item.key}`) }"
                  @click="setFilter('topic', `topic-project:${item.key}`, item.label)">
                  <span class="pi-bar-label">{{ item.label }}</span>
                  <span class="pi-bar-track"><i :class="`tone-${item.tone || 'accent'}`" :style="{ width: item.pct + '%' }" /></span>
                  <b>{{ item.count }}</b>
                </button>
              </div>
              <div class="pi-chip-list" aria-label="选题指标计数">
                <button
                  v-for="item in analysis.topic.metricDistribution"
                  :key="item.key"
                  type="button"
                  class="pi-mini-chip"
                  :class="{ on: isFilterActive('topic', `metric:${item.key}`) }"
                  @click="setFilter('topic', `metric:${item.key}`, item.label)"
                >
                  {{ item.label }} <b>{{ item.count }}</b>
                </button>
              </div>
            </section>

          </div>
        </template>

        <section class="pi-ca-priority" :aria-label="priorityTitle">
          <header class="pi-ca-subhead">
            <div><h3>{{ priorityTitle }}</h3><p>{{ priorityNote }}</p></div>
            <span class="pi-ca-tag warn">{{ priorityItems.length }} 项</span>
          </header>
          <button v-for="item in priorityItems" :key="item.key" type="button"
            class="pi-priority-row" :disabled="item.count === 0"
            @click="setFilter(kind, item.key, item.label)">
            <span><b>{{ item.count }}</b><small>{{ item.label }}</small></span>
            <em>{{ item.cta }} →</em>
          </button>
        </section>
        </div>
        </div>
        <div class="pi-ca-master-right">
        <div class="pi-detail-toolbar" aria-live="polite">
          <div class="pi-detail-scope">
            <span>当前筛选</span>
            <b>{{ currentFilterKey === 'all' ? '全部卡片' : currentFilterLabel }}</b>
            <small>{{ currentRowCount }} 张结果</small>
          </div>
          <button type="button" class="pi-detail-clear" :disabled="currentFilterKey === 'all'"
            @click="setFilter(kind, 'all')">清除筛选</button>
        </div>
        <section class="pi-evidence-panel" :class="{ 'is-complete': isSparseList }">
          <header class="pi-ca-subhead">
            <div><h3>{{ detailListMeta.title }}</h3><p>{{ detailListMeta.desc }}</p></div>
            <span class="pi-result-count">{{ currentRowCount }} / {{ currentLiveCount }} 张</span>
          </header>
          <div class="pi-detail-list-scroll" :key="`${kind}-${currentFilterKey}`">
            <div v-if="!currentRowCount" class="pi-detail-empty">
              <b>没有符合当前筛选的{{ detailListMeta.empty }}</b>
              <span>筛选条件：{{ currentFilterLabel }}。可以清除筛选回到全部。</span>
              <button type="button" @click="setFilter(kind, 'all')">清除筛选</button>
            </div>
            <ol v-else class="pi-detail-list">
              <li v-for="(row, idx) in currentDetailRows" :key="row.id">
                <button type="button" class="pi-detail-row"
                  @click.stop="emit('open-card', { kind: row.kind, id: row.id })">
                  <span class="pi-detail-seq">{{ idx + 1 }}</span>
                  <span class="pi-detail-copy">
                    <strong>{{ row.title }}</strong>
                    <small>{{ row.line }}</small>
                  </span>
                  <span class="pi-detail-side">
                    <span class="pi-status" :class="row.statusClass">{{ row.status }}</span>
                    <small v-if="row.warn" class="pi-detail-warn">{{ row.warn }}</small>
                  </span>
                </button>
              </li>
            </ol>
          </div>
          <footer v-if="hasMoreRows" class="pi-detail-more">
            <button type="button" @click="loadMoreRows">加载更多</button>
            <span>已显示 {{ currentLoadedCount }} / {{ currentRowCount }} 张</span>
          </footer>
          <footer v-else-if="isSparseList" class="pi-detail-tail">
            <span class="pi-detail-tail-mark"><Icon name="check" :size="13" /></span>
            <b>已全部展示 {{ currentLoadedCount }} 张</b>
            <small>{{ detailTailNote }}</small>
            <button v-if="currentFilterKey !== 'all'" type="button" @click="setFilter(kind, 'all')">回到全部</button>
          </footer>
        </section>
        </div>
        </div>
        </template>
      </section>
    </section>

    <section v-if="!hideFocus" class="pi-mod pi-focus-analysis" aria-label="今日三件事数据分析">
      <div class="pi-mod-h">
        <span class="pi-mod-ico"><Icon name="compass" :size="13" /></span>
        <div class="pi-mod-t"><h2>三件事，是否持续推进<span class="en">DAILY FOCUS</span></h2><p>只看任务 / 选题的真实 active slots；同卡同日一次，隐藏展示仍计入历史。</p></div>
        <span class="pi-focus-today">今天完成 {{ todayFocus.done }} / {{ todayFocus.planned }}</span>
      </div>
      <div class="pi-focus-layout">
        <div class="pi-focus-rate" :style="{ '--focus-rate': completionRate + '%' }">
          <div class="pi-focus-ring"><span><strong>{{ completionRate }}</strong><small>%</small></span></div>
          <p><b>近 30 天完成率</b><span>{{ focus30.done }} 完成 / {{ focus30.planned }} 安排</span></p>
        </div>
        <div class="pi-focus-facts">
          <div><strong>{{ focus30.activeDays }}</strong><span>安排日</span><small>近 30 天</small></div>
          <div><strong>{{ focus30.cards }}</strong><span>进入卡片</span><small>去重后</small></div>
          <div><strong>{{ focus30.planned }}</strong><span>落位槽次</span><small>真实历史</small></div>
          <div><strong>{{ focus30.done }}</strong><span>完成槽次</span><small>已勾选</small></div>
        </div>
        <div class="pi-focus-trend" aria-label="近七天三件事完成节奏">
          <header><b>近 7 日节奏</b><span>柱高 = 当日完成率</span></header>
          <div class="pi-focus-bars">
            <div v-for="day in week" :key="day.date" class="pi-focus-day"
              :class="{ today: day.date === new Date().toLocaleDateString('sv-SE') }"
              :title="`${day.date} · 完成 ${day.done}/${day.planned}`">
              <span class="pi-focus-bar"><i :style="{ height: (day.planned ? Math.max(8, day.pct) : 3) + '%' }" /></span>
              <small>{{ day.label }}</small>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section v-if="!hideLifecycle" class="pi-mod" id="lc-sec">
      <div class="pi-mod-h">
        <div class="pi-mod-t"><h2>资源生命周期与高价值沉睡证据唤醒</h2><p>活跃 / 冷却 / 归档，把仍有价值的证据重新带回工作面。</p></div>
        <button class="pi-btn sm line pi-lc-settings" @click="emit('lc-settings')"><Icon name="settings" :size="13" /> 阈值设置</button>
      </div>
      <div class="pi-mod-b">
        <LifecyclePanel kind="all" :cards="lcCards" :focus="focusFilter"
          @locate="(id, kind) => emit('lc-locate', id, kind)" @archive="id => emit('lc-archive', id)"
          @snooze="id => emit('lc-snooze', id)" @reactivate="id => emit('lc-reactivate', id)"
          @set-days="(id, days) => emit('lc-set-days', id, days)" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.pi-card-analysis { display: grid; gap: 16px; }
.pi-ca-shell { overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-panel); }
.pi-ca-shell.is-embedded { border: 0; border-radius: 0; box-shadow: none; background: transparent; }
.pi-empty-guide { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 38px 24px; border: 1px dashed var(--border-strong); border-radius: var(--radius-md); background: var(--surface-2); text-align: center; }
.pi-empty-guide h3 { margin: 0; color: var(--text); font-size: var(--fs-title); }
.pi-empty-guide p { max-width: 440px; margin: 0; color: var(--text-3); font-size: var(--fs-caption); line-height: 1.65; }
.pi-empty-guide-btn { margin-top: 6px; padding: 7px 14px; border: 1px solid var(--accent); border-radius: var(--radius-full); background: var(--accent); color: var(--surface); font: inherit; font-size: var(--fs-caption); font-weight: 600; cursor: pointer; }
.pi-empty-guide-btn:hover { filter: brightness(1.06); }
.pi-ca-overview { display: grid; gap: 12px; }
.pi-ca-funnel { display: flex; flex-direction: column; gap: 9px; padding: 14px 16px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); }
.pi-ca-funnel-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.pi-ca-funnel-head b { color: var(--text); font-size: var(--fs-body); font-weight: 700; }
.pi-ca-funnel-head span { color: var(--text-3); font-size: var(--fs-micro); }
.pi-ca-funnel-list { display: flex; flex-direction: column; gap: 7px; }
.pi-ca-overview .pi-ca-funnel-list { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.pi-ca-overview .pi-funnel-step { display: flex; min-width: 0; flex-direction: column; align-items: stretch; gap: 7px; padding: 10px 11px; border-color: var(--border); }
.pi-ca-overview .pi-funnel-l b { font-size: var(--fs-caption); }
.pi-ca-overview .pi-funnel-l small { white-space: nowrap; }
.pi-ca-overview .pi-funnel-v { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; text-align: left; }
.pi-ca-overview .pi-funnel-v b { display: inline; font-size: var(--fs-body); }
.pi-ca-overview .pi-funnel-v small { color: var(--text-3); font-size: var(--fs-micro); }
.pi-funnel-step { display: grid; grid-template-columns: minmax(140px, 190px) minmax(0, 1fr) 76px; align-items: center; gap: 12px; padding: 9px 12px; border: 1px solid transparent; border-radius: var(--radius-sm); background: var(--surface-2); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: border-color var(--dur-fast), background-color var(--dur-fast); }
.pi-funnel-step:hover { border-color: var(--border-strong); background: color-mix(in srgb, var(--accent-light) 26%, var(--surface)); }
.pi-funnel-step.on { border-color: var(--accent); background: var(--accent-light); }
.pi-funnel-l { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pi-funnel-l b { color: var(--text); font-size: var(--fs-caption); font-weight: 600; }
.pi-funnel-l small { color: var(--text-3); font-size: var(--fs-micro); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pi-funnel-bar { height: 7px; overflow: hidden; border-radius: var(--radius-full); background: var(--surface-3); }
.pi-funnel-bar i { display: block; height: 100%; min-width: 2px; border-radius: inherit; background: var(--accent); }
.pi-funnel-bar i.is-ok { background: var(--success); }
.pi-funnel-bar i.is-warn { background: var(--warning); }
.pi-funnel-v { text-align: right; font-variant-numeric: tabular-nums; }
.pi-funnel-v b { display: block; color: var(--text); font-size: var(--fs-body); font-weight: 700; line-height: 1.15; }
.pi-funnel-v small { color: var(--text-3); font-size: var(--fs-micro); }
.pi-ca-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 20px 22px 18px; border-bottom: 1px solid var(--border); background: linear-gradient(135deg, color-mix(in srgb, var(--accent-light) 40%, transparent), transparent 58%), var(--surface); }
.pi-ca-eyebrow { display: block; margin-bottom: 5px; color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 700; letter-spacing: .14em; }
.pi-ca-head h2 { margin: 0; color: var(--text); font-size: var(--fs-headline); line-height: 1.3; }
.pi-ca-head p { max-width: 760px; margin: 6px 0 0; color: var(--text-3); font-size: var(--fs-caption); line-height: 1.65; }
.pi-ca-scope, .pi-ca-tag { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface-2); color: var(--text-3); font-size: var(--fs-micro); white-space: nowrap; }
.pi-ca-tag { border-color: color-mix(in srgb, var(--accent) 24%, var(--border)); color: var(--accent-ink); }
.pi-ca-tag.warn { border-color: var(--warning-border); background: var(--warning-bg-soft); color: var(--warning); }
.pi-ca-tag-btn { font: inherit; cursor: pointer; }
.pi-ca-tag-btn:hover,
.pi-ca-tag-btn.on { border-color: var(--accent); background: var(--accent-light); color: var(--accent-ink); }
.pi-ca-tag-btn.warn:hover,
.pi-ca-tag-btn.warn.on { border-color: var(--warning); background: var(--warning-bg-soft); color: var(--warning); }
.pi-kind-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; border-bottom: 1px solid var(--border); background: var(--border); }
.pi-kind-tab { min-width: 0; display: flex; align-items: center; gap: 9px; padding: 12px 14px; border: 0; background: var(--surface-2); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background var(--dur-fast), color var(--dur-fast); }
.pi-kind-tab:hover { background: color-mix(in srgb, var(--accent-light) 34%, var(--surface)); }
.pi-kind-tab.on { background: var(--surface); box-shadow: inset 0 -2px 0 var(--accent); }
.pi-kind-tab:focus-visible { position: relative; z-index: 1; outline: 2px solid var(--accent); outline-offset: -2px; }
.pi-kind-glyph { width: 28px; height: 28px; flex: none; display: grid; place-items: center; border-radius: var(--radius-xs); background: var(--surface-3); color: var(--text-3); font-size: var(--fs-caption); font-weight: 700; }
.pi-kind-tab.on .pi-kind-glyph { background: var(--accent-light); color: var(--accent-ink); }
.pi-kind-copy { min-width: 0; display: flex; flex: 1; flex-direction: column; gap: 2px; }
.pi-kind-copy strong { color: var(--text); font-size: var(--fs-caption); font-weight: 700; }
.pi-kind-copy small { overflow: hidden; color: var(--text-4); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
.pi-kind-count { flex: none; color: var(--text-3); font-size: var(--fs-sub); font-weight: 700; font-variant-numeric: tabular-nums; }
.pi-kind-tab.on .pi-kind-count { color: var(--accent-ink); }
.pi-ca-panel { display: flex; flex-direction: column; gap: 14px; padding: 16px 20px 18px; }
.pi-ca-filter-scope {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--accent-light) 36%, var(--surface));
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.pi-ca-filter-scope b { color: var(--text-2); }
.pi-ca-filter-scope button {
  flex: none;
  padding: 1px 0;
  border: 0;
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.pi-ca-filter-scope button:hover { text-decoration: underline; }
.pi-filter-drawer-toggle { display: none; }
.pi-ca-master-detail {
  display: grid;
  grid-template-columns: minmax(320px, 35fr) minmax(0, 65fr);
  align-items: stretch;
  gap: 14px;
  height: var(--pi-workbench-h, clamp(560px, 58vh, 720px));
}
.pi-ca-master-left,
.pi-ca-master-right { min-width: 0; min-height: 0; height: 100%; display: flex; flex-direction: column; gap: 12px; }
.pi-ca-master-left { overflow-y: auto; scrollbar-width: thin; gap: 0; padding-right: 2px; }
.pi-ca-left-inner { display: flex; flex-direction: column; gap: 12px; }
.pi-ca-master-right { overflow: hidden; }
.pi-ca-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
.pi-ca-sub, .pi-evidence-panel { min-width: 0; padding: 14px 16px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); }
.pi-ca-sub.soft { background: color-mix(in srgb, var(--surface-2) 56%, var(--surface)); }
.pi-ca-quality .pi-quality-blocks {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1.04fr) minmax(0, 0.96fr);
  gap: 12px;
  align-items: stretch;
}
.pi-ca-quality .pi-quality-col,
.pi-ca-quality .pi-frequency {
  min-width: 0;
  padding: 12px 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pi-ca-quality .pi-mini-grid { gap: 10px; align-items: stretch; }
.pi-ca-quality .pi-mini-block {
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pi-ca-quality .pi-frequency { justify-content: space-between; }
.pi-ca-quality .pi-frequency-max { align-self: flex-start; margin-top: auto; }
.pi-ca-quality .quality-ref-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px 10px; }
.pi-ca-quality .quality-bar-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px 18px; }
.pi-ca-quality .pi-quality-evidence { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; margin-top: 9px; }
.pi-ca-quality .support-note { margin-top: 0; }
.pi-ca-priority { display: flex; flex-direction: column; gap: 7px; padding: 13px 14px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); }
.pi-priority-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pi-priority-row:hover:not(:disabled) { border-color: var(--accent); background: var(--accent-light); }
.pi-priority-row:disabled { cursor: default; opacity: .48; }
.pi-priority-row > span { min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.pi-priority-row b { color: var(--warning); font-size: 22px; font-variant-numeric: tabular-nums; }
.pi-priority-row small { color: var(--text-2); font-size: var(--fs-caption); }
.pi-priority-row em { flex: none; color: var(--accent-ink); font-size: var(--fs-micro); font-style: normal; font-weight: 700; }
.pi-ca-subhead { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.pi-ca-subhead h3 { margin: 0; color: var(--text); font-size: var(--fs-body); font-weight: 700; }
.pi-ca-subhead p { margin: 2px 0 0; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.5; }
.pi-bar-list { display: flex; flex-direction: column; gap: 3px; }
.pi-bar-list.compact { gap: 1px; }
.pi-bar-row { display: grid; grid-template-columns: minmax(110px, .8fr) minmax(90px, 1.4fr) 32px; align-items: center; gap: 7px; min-height: 25px; padding: 2px 5px; border: 0; border-radius: var(--radius-xs); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pi-bar-row:hover { background: var(--surface-2); }
.pi-bar-row.on { background: var(--accent-light); box-shadow: inset 2px 0 0 var(--accent); }
.pi-bar-label { overflow: hidden; color: var(--text-2); font-size: var(--fs-caption); text-overflow: ellipsis; white-space: nowrap; }
.pi-bar-track { height: 6px; overflow: hidden; border-radius: var(--radius-full); background: var(--surface-3); }
.pi-bar-track i { display: block; height: 100%; min-width: 2px; border-radius: inherit; background: var(--accent); }
.pi-bar-row b { color: var(--text-2); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; text-align: right; }
.tone-accent { background: var(--accent); }
.tone-info { background: var(--info-blue); }
.tone-success { background: var(--success); }
.tone-warn { background: var(--warning); }
.tone-muted { background: var(--text-4); }
.pi-chip-list { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--border); }
.pi-mini-chip { padding: 2px 6px; border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface-2); color: var(--text-3); font: inherit; font-size: var(--fs-micro); cursor: pointer; }
.pi-mini-chip:hover { border-color: var(--accent); color: var(--accent-ink); }
.pi-mini-chip.on { border-color: var(--accent); background: var(--accent-light); color: var(--accent-ink); }
.pi-mini-chip b { color: var(--text-2); font-variant-numeric: tabular-nums; }
.pi-quality-blocks { display: flex; flex-direction: column; gap: 10px; }
.pi-quality-title { display: block; margin-bottom: 4px; color: var(--text-3); font-size: var(--fs-micro); font-weight: 700; letter-spacing: .05em; }
.pi-mini-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.pi-mini-block { min-width: 0; padding: 8px 9px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
.pi-inline-stat { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: baseline; gap: 5px; padding: 2px 0; }
.pi-inline-stat span { overflow: hidden; color: var(--text-3); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
.pi-inline-stat b { color: var(--text-2); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.pi-inline-stat small { color: var(--text-4); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.pi-inline-filter {
  width: 100%;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pi-inline-filter:hover,
.pi-inline-filter.on { background: var(--accent-light); }
.pi-inline-filter.on span { color: var(--accent-ink); font-weight: 600; }
.pi-frequency { padding-top: 8px; border-top: 1px solid var(--border); }
.pi-segment-track, .pi-stack-track { display: flex; width: 100%; height: 10px; overflow: hidden; border-radius: var(--radius-full); background: var(--surface-3); }
.pi-segment-track i, .pi-stack-track i { display: block; height: 100%; min-width: 2px; }
.pi-segment-legend, .pi-stack-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 5px; color: var(--text-3); font-size: var(--fs-micro); }
.pi-segment-legend b, .pi-stack-legend b { color: var(--text-2); font-variant-numeric: tabular-nums; }
.pi-segment-legend button,
.pi-frequency-max {
  padding: 1px 4px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
}
.pi-segment-legend button:hover,
.pi-segment-legend button.on,
.pi-frequency-max:hover,
.pi-frequency-max.on { background: var(--accent-light); color: var(--accent-ink); }
.pi-frequency-max { margin-top: 3px; font-weight: 600; }
.pi-stack-chart { display: flex; flex-direction: column; gap: 6px; }
.pi-stack-legend button { display: inline-flex; align-items: center; gap: 5px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; font-size: inherit; cursor: pointer; }
.pi-stack-legend button:hover { color: var(--text); }
.pi-stack-legend button.on { color: var(--accent-ink); font-weight: 700; }
.pi-stack-legend i { width: 6px; height: 6px; border-radius: 2px; }
.folder-list { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--border); }
.pi-ref-list { display: flex; flex-direction: column; gap: 3px; }
.pi-ref-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(130px, .9fr) auto; align-items: center; gap: 8px; padding: 6px 7px; border: 1px solid transparent; border-radius: var(--radius-xs); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pi-ref-row:hover { border-color: var(--border); background: var(--surface); }
.pi-ref-title { overflow: hidden; color: var(--text-2); font-size: var(--fs-caption); text-overflow: ellipsis; white-space: nowrap; }
.pi-ref-meta { color: var(--text-3); font-size: var(--fs-micro); }
.pi-ref-row b { color: var(--accent-ink); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
.pi-module-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--border); }
.pi-module-actions button {
  padding: 2px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
}
.pi-module-actions button:hover,
.pi-module-actions button.on { border-color: var(--accent); background: var(--accent-light); color: var(--accent-ink); }
.pi-cooling-note, .pi-callout { display: flex; align-items: flex-start; gap: 6px; margin-top: 10px; padding: 7px 8px; border: 1px dashed var(--border); border-radius: var(--radius-xs); background: var(--surface-2); color: var(--text-3); font-size: var(--fs-micro); line-height: 1.55; }
.pi-cooling-note.active { border-color: var(--warning-border); background: var(--warning-bg-soft); color: var(--warning); }
.pi-cooling-note b, .pi-callout b { color: inherit; }
.pi-evidence-grid, .pi-topic-state { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.pi-evidence-grid button, .pi-topic-state button { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 8px; border: 1px solid var(--border); border-radius: var(--radius-xs); background: var(--surface); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pi-evidence-grid button:hover, .pi-topic-state button:hover { border-color: var(--accent); }
.pi-evidence-grid button.on, .pi-topic-state button.on { border-color: var(--accent); background: var(--accent-light); }
.pi-evidence-grid strong, .pi-topic-state strong { color: var(--text); font-size: var(--fs-headline); line-height: 1.1; font-variant-numeric: tabular-nums; }
.pi-evidence-grid span, .pi-topic-state span { color: var(--text-3); font-size: var(--fs-micro); }
.pi-evidence-grid small, .pi-topic-state small { color: var(--text-4); font-size: var(--fs-micro); }
.support-note { margin-top: 8px; }
.topic-project-list { margin-top: 9px; }
.pi-evidence-panel { display: flex; min-height: 0; flex: 1; flex-direction: column; overflow: hidden; }
.pi-evidence-panel.is-complete .pi-detail-list-scroll { flex: 0 0 auto; max-height: 55%; }
.pi-detail-tail { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 18px; border-top: 1px dashed var(--border); text-align: center; }
.pi-detail-tail-mark { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; background: var(--surface-2); color: var(--accent-ink); font-size: var(--fs-caption); font-weight: 700; }
.pi-detail-tail b { color: var(--text-2); font-size: var(--fs-caption); }
.pi-detail-tail small { max-width: 320px; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.55; }
.pi-detail-tail button { margin-top: 2px; padding: 4px 10px; border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface); color: var(--accent-ink); font: inherit; font-size: var(--fs-micro); font-weight: 700; cursor: pointer; }
.pi-detail-tail button:hover { border-color: var(--accent); background: var(--accent-light); }
.pi-detail-toolbar {
  min-height: 46px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}
.pi-detail-scope { min-width: 0; display: flex; align-items: baseline; gap: 6px; }
.pi-detail-scope span { color: var(--text-3); font-size: var(--fs-micro); }
.pi-detail-scope b { overflow: hidden; color: var(--text); font-size: var(--fs-caption); text-overflow: ellipsis; white-space: nowrap; }
.pi-detail-scope small { flex: none; color: var(--text-4); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.pi-detail-clear {
  flex: none;
  padding: 2px 7px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 700;
  cursor: pointer;
}
.pi-detail-clear:hover:not(:disabled) { background: var(--accent-light); }
.pi-detail-clear:disabled { color: var(--text-4); cursor: default; }
.pi-filter-more {
  padding: 13px 15px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}
.pi-filter-more > header { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 9px; }
.pi-filter-more > header b { color: var(--text); font-size: var(--fs-caption); font-weight: 700; }
.pi-filter-more > header span { color: var(--text-3); font-size: var(--fs-micro); }
.pi-filter-more .pi-filter-bar { flex-wrap: wrap; overflow: visible; padding-bottom: 0; gap: 6px; }
.pi-result-count { flex: none; color: var(--text-3); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.pi-filter-bar { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 7px; scrollbar-width: thin; }
.pi-filter-chip { flex: none; min-height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface-2); color: var(--text-2); font: inherit; font-size: var(--fs-micro); cursor: pointer; transition: border-color var(--dur-fast), background-color var(--dur-fast), color var(--dur-fast); }
.pi-filter-chip:hover { border-color: var(--accent); color: var(--accent-ink); }
.pi-filter-chip.on { border-color: color-mix(in srgb, var(--accent) 46%, var(--border)); background: var(--accent-light); color: var(--accent-ink); font-weight: 700; }
.pi-filter-chip b { margin-left: 3px; font-variant-numeric: tabular-nums; }
.pi-detail-list-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 4px;
  scrollbar-width: thin;
}
.pi-detail-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.pi-detail-row {
  width: 100%;
  min-height: 58px;
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast);
}
.pi-detail-row:hover { border-color: var(--border-strong); background: color-mix(in srgb, var(--accent-light) 26%, var(--surface)); }
.pi-detail-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.pi-detail-seq { color: var(--text-4); font-size: var(--fs-micro); font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.pi-detail-copy { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pi-detail-copy strong { overflow: hidden; color: var(--text); font-size: var(--fs-caption); font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.pi-detail-copy small { overflow: hidden; color: var(--text-3); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
.pi-detail-side { max-width: 150px; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.pi-detail-side small { overflow: hidden; font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
.pi-detail-warn { color: var(--warning); }
.pi-detail-empty {
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  text-align: center;
}
.pi-detail-empty b { color: var(--text); font-size: var(--fs-caption); }
.pi-detail-empty span { max-width: 360px; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.55; }
.pi-detail-empty button {
  margin-top: 3px;
  padding: 4px 10px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-full);
  background: var(--accent-light);
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.pi-detail-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding-top: 9px;
}
.pi-detail-more button {
  padding: 4px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.pi-detail-more button:hover { border-color: var(--accent); color: var(--accent-ink); }
.pi-detail-more span { color: var(--text-2); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.pi-status { display: inline-flex; padding: 2px 6px; border-radius: var(--radius-full); background: var(--surface-3); color: var(--text-2); font-size: var(--fs-micro); white-space: nowrap; }
.pi-status.bucket-doing { background: var(--info-blue-light); color: var(--info-blue); }
.pi-status.bucket-done, .pi-status.terminal { background: var(--success-bg-soft); color: var(--success); }
.pi-inline-empty, .pi-empty { padding: 18px; color: var(--text-4); font-size: var(--fs-caption); text-align: center; }
.pi-focus-today { margin-left: auto; color: var(--accent-ink); font-size: var(--fs-caption); font-weight: 700; }
.pi-focus-layout { display: grid; grid-template-columns: minmax(210px, .8fr) minmax(330px, 1.4fr) minmax(280px, 1fr); gap: 12px; padding: 0 22px 22px; }
.pi-focus-rate { display: flex; align-items: center; gap: 13px; min-width: 0; padding: 13px; border: 1px solid var(--border); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--accent-light) 28%, var(--surface)); }
.pi-focus-ring { display: grid; width: 68px; height: 68px; flex: none; place-items: center; border-radius: 50%; background: conic-gradient(var(--accent) var(--focus-rate), var(--surface-3) 0); }
.pi-focus-ring::before { grid-area: 1 / 1; width: 54px; height: 54px; border-radius: 50%; background: var(--surface); content: ''; }
.pi-focus-ring > span { z-index: 1; grid-area: 1 / 1; display: flex; align-items: baseline; gap: 1px; }
.pi-focus-ring strong { font-size: 20px; line-height: 1; font-variant-numeric: tabular-nums; }
.pi-focus-ring small { color: var(--text-3); font-size: var(--fs-micro); }
.pi-focus-rate p { display: flex; min-width: 0; flex-direction: column; gap: 4px; margin: 0; }
.pi-focus-rate b { color: var(--text); font-size: var(--fs-caption); }
.pi-focus-rate span { color: var(--text-3); font-size: var(--fs-micro); }
.pi-focus-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.pi-focus-facts > div { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; gap: 2px 7px; padding: 9px 11px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-2); }
.pi-focus-facts strong { font-size: var(--fs-headline); font-variant-numeric: tabular-nums; }
.pi-focus-facts span { color: var(--text-2); font-size: var(--fs-caption); }
.pi-focus-facts small { grid-column: 1 / -1; color: var(--text-4); font-size: var(--fs-micro); }
.pi-focus-trend { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface-2); }
.pi-focus-trend header { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.pi-focus-trend header b { color: var(--text); font-size: var(--fs-caption); }
.pi-focus-trend header span { color: var(--text-4); font-size: var(--fs-micro); }
.pi-focus-bars { display: grid; min-height: 76px; grid-template-columns: repeat(7, minmax(0, 1fr)); align-items: end; gap: 5px; }
.pi-focus-day { display: flex; min-width: 0; flex-direction: column; align-items: center; gap: 4px; height: 100%; }
.pi-focus-bar { display: flex; width: 100%; height: 58px; align-items: flex-end; overflow: hidden; border-radius: 6px 6px 3px 3px; background: var(--surface-3); }
.pi-focus-bar i { display: block; width: 100%; min-height: 2px; border-radius: 6px 6px 3px 3px; background: var(--accent); transition: height var(--dur-fast); }
.pi-focus-day.today .pi-focus-bar i { background: var(--accent-ink); }
.pi-focus-day small { color: var(--text-3); font-size: var(--fs-micro); }
.pi-focus-day.today small { color: var(--accent-ink); font-weight: 700; }
@container profile-stage (max-width: 960px) {
  .pi-ca-overview .pi-ca-funnel-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pi-ca-quality .pi-quality-blocks { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pi-ca-master-detail { grid-template-columns: 1fr; height: auto; }
  .pi-evidence-panel { min-height: 460px; }
}
@container profile-stage (max-width: 640px) {
  .pi-ca-overview .pi-ca-funnel-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pi-ca-quality .pi-quality-blocks { grid-template-columns: 1fr; }
  .pi-mini-grid { grid-template-columns: 1fr; }
}
@media (max-width: 1099px) {
  .pi-filter-drawer-toggle {
    width: 100%;
    min-height: 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 11px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-2);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .pi-filter-drawer-toggle > span { display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-caption); font-weight: 700; }
  .pi-filter-drawer-toggle > small { min-width: 0; flex: 1; overflow: hidden; color: var(--text-3); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
  .pi-filter-drawer-toggle > b { flex: none; color: var(--accent-ink); font-size: var(--fs-micro); }
  .pi-ca-master-detail { display: block; height: auto; }
  .pi-ca-master-left { display: none; }
  .pi-ca-master-detail.is-filter-open .pi-ca-master-left { display: flex; margin-bottom: 10px; }
  .pi-ca-master-right { margin-top: 10px; }
  .pi-evidence-panel { min-height: 520px; }
  .pi-detail-list-scroll { max-height: 560px; }
}
@media (max-width: 1120px) {
  .pi-ca-grid { grid-template-columns: 1fr; }
  .pi-ca-overview .pi-ca-funnel-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pi-ca-quality .pi-quality-blocks { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pi-focus-layout { grid-template-columns: minmax(220px, .9fr) minmax(0, 1.2fr); }
  .pi-focus-trend { grid-column: 1 / -1; }
}
@media (max-width: 860px) {
  .pi-kind-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .pi-ca-head { flex-direction: column; padding-inline: 15px; }
  .pi-ca-panel { padding: 8px; }
  .pi-kind-tab { padding: 9px 10px; }
  .pi-kind-copy small { display: none; }
  .pi-ca-overview .pi-ca-funnel-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pi-ca-quality .pi-quality-blocks,
  .pi-ca-quality .quality-ref-list,
  .pi-ca-quality .quality-bar-list,
  .pi-ca-quality .pi-quality-evidence { grid-template-columns: 1fr; }
  .pi-mini-grid { grid-template-columns: 1fr; }
  .pi-evidence-grid, .pi-topic-state { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pi-ref-row { grid-template-columns: 1fr auto; }
  .pi-ref-meta { grid-column: 1 / -1; grid-row: 2; }
  .pi-focus-layout { grid-template-columns: 1fr; padding-inline: 16px; }
  .pi-focus-trend { grid-column: auto; }
  .pi-focus-today { width: 100%; margin-left: 0; }
}
/* V4.8.4 退役备案：.pi-link-count / .pi-warn-text / .pi-conflict 三族经 dead-css-scan 四票全零判死，
   随无引用的旧标记一并删除；此处留注释占位，防止下一轮把已退役样式误当漏实现补回。
   复核入口：node scripts/dead-css-scan.cjs --explain .pi-link-count。 */
</style>
