<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { CURATION_WS_ID, type AppData, type ResourceCard, type ResourceFolder } from '@/shared/models'
import { LOCAL_KEYS } from '@/shared/storage/keys'
import {
  addResourceFolderMirror,
  createResourceFolder,
  folderIdsOfResource,
  removeResourceFolderMirror,
  resourceFolderMirrorsOf,
  resourceFoldersOf,
} from '@/shared/storage/resourceFolders'
import { uid } from '@/shared/utils'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { showToast } from '@/shared/components/toast'
import { useResourceOpen } from '../composables/useResourceOpen'
import {
  aiConfig,
  aiReady,
  getResourceJudgeBasis,
  loadAiConfig,
  saveResourceJudgeBasis,
} from '@/shared/ai/config'
import {
  dormantDaysOf,
  isResourceEnriched,
  pickActivationResources,
  runAutoEnrichQueue,
} from '@/shared/ai/resourceAutoEnrich'
import ResourceFolderBatchModal from '../components/compass/ResourceFolderBatchModal.vue'
import FolderAiDiagnosisModal from '../components/FolderAiDiagnosisModal.vue'

defineOptions({ name: 'ResourceLibraryHomeView' })

type ViewKey = 'all' | 'pinned' | 'pending' | 'highUse' | 'dormant'
type LayoutMode = 'list' | 'card' | 'timeline'
interface DefaultGroup {
  type: 'view' | 'folder'
  id: string
}

const VIEW_META: Array<{ id: ViewKey; icon: string; name: string }> = [
  { id: 'all', icon: '◈', name: '全部资源' },
  { id: 'pinned', icon: '★', name: '置顶资源' },
  { id: 'pending', icon: '✦', name: '待 AI 赋能' },
  { id: 'highUse', icon: '🔥', name: '高频调用' },
  { id: 'dormant', icon: '◐', name: '冷却待唤醒' },
]

const store = useAppStore()
const route = useRoute()
const router = useRouter()
const d = computed<AppData>(() => store.data as AppData)

const { openResourceLink } = useResourceOpen({ store, d })

function loadDefaultGroup(): DefaultGroup {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.HOME_DEFAULT_GROUP)
    if (raw) {
      const parsed = JSON.parse(raw) as DefaultGroup
      if ((parsed.type === 'view' || parsed.type === 'folder') && parsed.id) return parsed
    }
  } catch { /* ignore */ }
  return { type: 'view', id: 'all' }
}

function loadViewPrefs(): {
  layout: LayoutMode
  tlCols: 4 | 5 | 6
  top10Collapsed: boolean
  recCollapsed: boolean
  railCollapsed: boolean
  railWidth: number
} {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.HOME_VIEW_PREFS)
    if (raw) {
      const p = JSON.parse(raw)
      // V5.1.0：资源卡默认时间轴呈现；首次升级未带 layoutV51 时默认切至时间轴
      const layout: LayoutMode = p.layoutV51
        ? (p.layout === 'list' || p.layout === 'card' || p.layout === 'timeline' ? p.layout : 'timeline')
        : 'timeline'
      return {
        layout,
        tlCols: p.tlCols === 5 || p.tlCols === 6 ? p.tlCols : 4,
        top10Collapsed: Boolean(p.top10Collapsed),
        recCollapsed: Boolean(p.recCollapsed),
        railCollapsed: Boolean(p.railCollapsed),
        railWidth: typeof p.railWidth === 'number' ? Math.max(228, Math.min(340, p.railWidth)) : 268,
      }
    }
  } catch { /* ignore */ }
  return { layout: 'timeline', tlCols: 4, top10Collapsed: false, recCollapsed: false, railCollapsed: false, railWidth: 268 }
}

const initDef = loadDefaultGroup()
const initPrefs = loadViewPrefs()

const defaultGroup = ref<DefaultGroup>(initDef)
const activeView = ref<ViewKey>(initDef.type === 'view' ? (initDef.id as ViewKey) : 'all')
const activeFolderId = ref<string | null>(initDef.type === 'folder' ? initDef.id : null)
const activeTag = ref<string | null>(null)
const activeTagPrefix = ref<string | null>(null)
const tagSearch = ref('')
const expandedTagGroups = ref<Set<string>>(new Set())
const spotlightTab = ref<'top10' | 'activation'>('top10')
const spotlightCollapsed = ref(initPrefs.top10Collapsed && initPrefs.recCollapsed)
const search = ref('')
const quickRecent = ref(false)
const quickUntagged = ref(false)
const sortBy = ref<'recent' | 'used' | 'pendingFirst'>('recent')
const layout = ref<LayoutMode>(initPrefs.layout)
const tlCols = ref<4 | 5 | 6>(initPrefs.tlCols)
const top10Collapsed = ref(initPrefs.top10Collapsed)
const recCollapsed = ref(initPrefs.recCollapsed)
const railCollapsed = ref(initPrefs.railCollapsed)
const railWidth = ref(initPrefs.railWidth)
const draggingRail = ref(false)

const batchMode = ref(false)
const selectedIds = ref<Set<string>>(new Set())
const folderBatchOpen = ref(false)
const recOffset = ref(0)
const dismissedRecs = ref<Set<string>>(new Set())
const highlightedId = ref<string | null>(null)

// AI 批量赋能队列态
const queue = reactive({
  running: false,
  stopRequested: false,
  total: 0,
  done: 0,
  currentTitle: '',
  runningIds: new Set<string>(),
})
let queueAbort: AbortController | null = null

// 采集弹窗
const captureOpen = ref(false)
const capTitle = ref('')
const capUrl = ref('')
const capFolderId = ref('')
const capAutoAi = ref(true)

// 判断依据弹窗
const basisOpen = ref(false)
const basisLongDraft = ref('')
const basisNowDraft = ref('')

function saveViewPrefs() {
  try {
    localStorage.setItem(LOCAL_KEYS.HOME_VIEW_PREFS, JSON.stringify({
      layoutV51: true,
      layout: layout.value,
      tlCols: tlCols.value,
      top10Collapsed: spotlightCollapsed.value,
      recCollapsed: spotlightCollapsed.value,
      railCollapsed: railCollapsed.value,
      railWidth: railWidth.value,
    }))
  } catch { /* ignore */ }
}

watch([layout, tlCols, spotlightCollapsed, railCollapsed, railWidth], saveViewPrefs)

// 全部有效资源卡（排除软删、生命周期归档与策展台论点卡）
const allResources = computed<ResourceCard[]>(() => {
  const list = store.data?.resources || []
  return list.filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis)
})

const liveFolders = computed(() => (store.data ? resourceFoldersOf(store.data) : []))

const folderMemberIdsMap = computed(() => {
  const map = new Map<string, Set<string>>()
  if (!store.data) return map
  for (const f of liveFolders.value) {
    const mirrors = resourceFolderMirrorsOf(store.data, f.id)
    map.set(f.id, new Set(mirrors.map(m => m.resourceId)))
  }
  return map
})

const curationCountMap = computed(() => {
  const map = new Map<string, number>()
  for (const p of store.data?.curationProjections || []) {
    if (p.cardId) map.set(p.cardId, (map.get(p.cardId) || 0) + 1)
  }
  return map
})

const pendingResources = computed(() => allResources.value.filter(r => !isResourceEnriched(r)))

const viewCounts = computed<Record<ViewKey, number>>(() => {
  const now = Date.now()
  let pinned = 0
  let pending = 0
  let highUse = 0
  let dormant = 0
  for (const r of allResources.value) {
    if (r.pinned) pinned++
    if (!isResourceEnriched(r)) pending++
    if ((r.callCount || 0) >= 3) highUse++
    if (dormantDaysOf(r, now) >= 20) dormant++
  }
  return { all: allResources.value.length, pinned, pending, highUse, dormant }
})

interface TagLeafItem {
  full: string
  label: string
  count: number
}
interface TagGroupNode {
  key: string
  label: string
  isGeneral: boolean
  totalCount: number
  children: TagLeafItem[]
}

const sortedTagEntries = computed(() => {
  const freq = new Map<string, number>()
  for (const r of allResources.value) {
    for (const t of r.tags || []) {
      const clean = t.trim()
      if (clean) freq.set(clean, (freq.get(clean) || 0) + 1)
    }
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1])
})

const sortedTags = computed(() => sortedTagEntries.value.map(([name]) => name))

const structuredTagGroups = computed<TagGroupNode[]>(() => {
  const q = tagSearch.value.trim().toLowerCase()
  const groupMap = new Map<string, TagGroupNode>()
  for (const [full, count] of sortedTagEntries.value) {
    const slashIdx = full.indexOf('/')
    const hasParent = slashIdx > 0 && slashIdx < full.length - 1
    const parent = hasParent ? full.slice(0, slashIdx) : '通用标签'
    const childLabel = hasParent ? full.slice(slashIdx + 1) : full
    if (q && !full.toLowerCase().includes(q) && !parent.toLowerCase().includes(q)) continue
    let grp = groupMap.get(parent)
    if (!grp) {
      grp = { key: parent, label: parent, isGeneral: !hasParent, totalCount: 0, children: [] }
      groupMap.set(parent, grp)
    }
    grp.totalCount += count
    grp.children.push({ full, label: childLabel, count })
  }
  return [...groupMap.values()].sort((a, b) => {
    if (a.isGeneral !== b.isGeneral) return a.isGeneral ? 1 : -1
    return b.totalCount - a.totalCount
  })
})

function isTagGroupOpen(groupKey: string, index: number): boolean {
  if (tagSearch.value.trim()) return true
  if (activeTagPrefix.value === groupKey) return true
  if (activeTag.value && (activeTag.value.startsWith(`${groupKey}/`) || (groupKey === '通用标签' && !activeTag.value.includes('/')))) return true
  if (expandedTagGroups.value.size === 0) return index < 2
  return expandedTagGroups.value.has(groupKey)
}

function toggleTagGroup(groupKey: string, index: number): void {
  const next = new Set(expandedTagGroups.value)
  if (next.size === 0) {
    structuredTagGroups.value.slice(0, 2).forEach(g => next.add(g.key))
  }
  if (isTagGroupOpen(groupKey, index)) next.delete(groupKey)
  else next.add(groupKey)
  expandedTagGroups.value = next
}

function selectTagPrefix(group: TagGroupNode): void {
  if (group.isGeneral) return
  activeTag.value = null
  activeTagPrefix.value = activeTagPrefix.value === group.key ? null : group.key
}

function selectLeafTag(full: string): void {
  activeTagPrefix.value = null
  activeTag.value = activeTag.value === full ? null : full
}

function clearTagFilters(): void {
  activeTag.value = null
  activeTagPrefix.value = null
  tagSearch.value = ''
}

// Top 10：优先按近期打开次数（本周 lastVisits + 历史 callCount 加权），无记录时按最近打开与总调用
const top10Resources = computed<ResourceCard[]>(() => {
  const visits = store.data?.stats?.lastVisits || {}
  return [...allResources.value]
    .sort((a, b) => {
      const scoreA = (visits[a.id] || 0) * 10 + (a.callCount || 0)
      const scoreB = (visits[b.id] || 0) * 10 + (b.callCount || 0)
      if (scoreB !== scoreA) return scoreB - scoreA
      return (b.lastCalledAt || b.createdAt || 0) - (a.lastCalledAt || a.createdAt || 0)
    })
    .slice(0, 10)
})

const activationPicks = computed(() =>
  pickActivationResources(allResources.value, dismissedRecs.value, recOffset.value, Math.max(5, aiConfig.value.activationCount || 5))
)

function togglePinResource(r: ResourceCard) {
  r.pinned = !r.pinned
  r.updatedAt = Date.now()
  store.persist()
  showToast(r.pinned ? `已置顶「${r.title.slice(0, 18)}」` : '已取消置顶')
}

/** V5.4.0：三视图单卡快捷多常用夹归属管理 & 常用夹 AI 专项诊断 */
const quickFolderCard = ref<ResourceCard | null>(null)
const quickFolderNewName = ref('')
const diagFolder = ref<ResourceFolder | null>(null)

const cardFolderCountMap = computed(() => {
  const map = new Map<string, number>()
  const liveSet = new Set(liveFolders.value.map(f => f.id))
  for (const m of (d.value?.resourceFolderMirrors || [])) {
    if (!liveSet.has(m.folderId)) continue
    map.set(m.resourceId, (map.get(m.resourceId) || 0) + 1)
  }
  return map
})

function openQuickFolderPicker(r: ResourceCard) {
  quickFolderCard.value = r
  quickFolderNewName.value = ''
}

function isCardInFolder(cardId: string, folderId: string): boolean {
  if (!d.value) return false
  return folderIdsOfResource(d.value, cardId).has(folderId)
}

function toggleCardInFolder(r: ResourceCard, folderId: string) {
  if (!store.data) return
  const existing = (store.data.resourceFolderMirrors || []).find(
    m => m.resourceId === r.id && m.folderId === folderId,
  )
  const folderName = liveFolders.value.find(f => f.id === folderId)?.name || '常用夹'
  if (existing) {
    removeResourceFolderMirror(store.data, existing.id)
    store.persist()
    showToast(`已从「${folderName}」移出`)
  } else {
    addResourceFolderMirror(store.data, folderId, r.id)
    store.persist()
    showToast(`已加入常用夹「${folderName}」`)
  }
}

function createAndJoinQuickFolder() {
  const name = quickFolderNewName.value.trim()
  if (!name || !store.data || !quickFolderCard.value) return
  const res = createResourceFolder(store.data, name)
  if (!res.ok || !res.folder) {
    showToast('新建常用夹失败，请检查名称是否重复或过长')
    return
  }
  addResourceFolderMirror(store.data, res.folder.id, quickFolderCard.value.id)
  store.persist()
  quickFolderNewName.value = ''
  showToast(`已新建常用夹「${res.folder.name}」并加入该卡`)
}

const filteredResources = computed<ResourceCard[]>(() => {
  const q = search.value.trim().toLowerCase()
  const now = Date.now()
  const sevenDaysAgo = now - 7 * 86400000
  const folderSet = activeFolderId.value ? folderMemberIdsMap.value.get(activeFolderId.value) : null

  const list = allResources.value.filter(r => {
    if (folderSet) {
      if (!folderSet.has(r.id)) return false
    } else {
      if (activeView.value === 'pinned' && !r.pinned) return false
      if (activeView.value === 'pending' && isResourceEnriched(r)) return false
      if (activeView.value === 'highUse' && (r.callCount || 0) < 3) return false
      if (activeView.value === 'dormant' && dormantDaysOf(r, now) < 20) return false
    }
    if (quickRecent.value && (r.createdAt || 0) < sevenDaysAgo) return false
    if (quickUntagged.value && (r.tags || []).length > 0) return false
    if (activeTag.value && !(r.tags || []).includes(activeTag.value)) return false
    if (activeTagPrefix.value && !(r.tags || []).some(t => t === activeTagPrefix.value || t.startsWith(`${activeTagPrefix.value}/`))) return false
    if (q) {
      const hay = [
        r.title,
        r.link,
        r.description || '',
        r.usageScenario || '',
        (r.tags || []).join(' '),
      ].join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return list.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
    if (sortBy.value === 'used') return (b.callCount || 0) - (a.callCount || 0)
    if (sortBy.value === 'pendingFirst') {
      const ea = isResourceEnriched(a) ? 1 : 0
      const eb = isResourceEnriched(b) ? 1 : 0
      if (ea !== eb) return ea - eb
    }
    return (b.createdAt || 0) - (a.createdAt || 0)
  })
})

const timelineGroups = computed(() => {
  const map = new Map<string, ResourceCard[]>()
  for (const r of filteredResources.value) {
    const key = formatIsoDate(r.createdAt)
    const arr = map.get(key) || []
    arr.push(r)
    map.set(key, arr)
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, items]) => ({ dateKey, label: formatDateHeading(dateKey), items }))
})

const currentGroupTitle = computed(() => {
  let base = '全部资源'
  if (activeFolderId.value) {
    const f = liveFolders.value.find(x => x.id === activeFolderId.value)
    base = f ? f.name : '常用夹'
  } else {
    const v = VIEW_META.find(x => x.id === activeView.value)
    base = v ? v.name : '全部资源'
  }
  return activeTag.value ? `${base} · #${activeTag.value}` : base
})

const isCurrentDefault = computed(() => {
  if (activeFolderId.value) {
    return defaultGroup.value.type === 'folder' && defaultGroup.value.id === activeFolderId.value
  }
  return defaultGroup.value.type === 'view' && defaultGroup.value.id === activeView.value
})

const basisPreview = computed(() => {
  const b = getResourceJudgeBasis()
  return b.nowFocus || b.longTerm || '点击填写长期原则与当前重点'
})

const allFilteredSelected = computed(() =>
  filteredResources.value.length > 0 && filteredResources.value.every(r => selectedIds.value.has(r.id))
)

function domainOf(link?: string): string {
  if (!link) return '本地资源'
  try {
    const cleaned = link.replace(/^https?:\/\//i, '')
    return cleaned.split('/')[0] || 'web'
  } catch {
    return 'web'
  }
}

function faviconChar(r: ResourceCard): string {
  const dom = domainOf(r.link)
  return (dom.replace(/^www\./i, '').charAt(0) || 'R').toUpperCase()
}

function formatIsoDate(ts?: number): string {
  const dt = new Date(ts || Date.now())
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDateHeading(iso: string): string {
  const today = formatIsoDate(Date.now())
  const yesterday = formatIsoDate(Date.now() - 86400000)
  if (iso === today) return `今天 · ${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`
  if (iso === yesterday) return `昨天 · ${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`
  return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`
}

function cardSummary(r: ResourceCard): { text: string; muted: boolean } {
  if (r.usageScenario?.trim()) return { text: r.usageScenario.replace(/\n/g, ' '), muted: false }
  if (r.description?.trim()) return { text: r.description.replace(/\n/g, ' '), muted: false }
  return { text: '未填写用途 · 悬停右上角「✦ 赋能」免审核直写，或单击直接手写', muted: true }
}

function isAiTag(r: ResourceCard, tag: string): boolean {
  return Boolean(r.aiTags?.includes(tag))
}

function folderPendingCount(folderId: string): number {
  const set = folderMemberIdsMap.value.get(folderId)
  if (!set) return 0
  return allResources.value.filter(r => set.has(r.id) && !isResourceEnriched(r)).length
}

function isDefaultGroup(type: 'view' | 'folder', id: string): boolean {
  return defaultGroup.value.type === type && defaultGroup.value.id === id
}

function setAsDefaultGroup(type: 'view' | 'folder', id: string) {
  defaultGroup.value = { type, id }
  try {
    localStorage.setItem(LOCAL_KEYS.HOME_DEFAULT_GROUP, JSON.stringify(defaultGroup.value))
  } catch { /* ignore */ }
  const label = type === 'folder'
    ? (liveFolders.value.find(f => f.id === id)?.name || '该常用夹')
    : (VIEW_META.find(v => v.id === id)?.name || '全部资源')
  showToast(`★ 已将「${label}」设为首页默认呈现组`)
}

function setCurrentAsDefault() {
  if (activeFolderId.value) setAsDefaultGroup('folder', activeFolderId.value)
  else setAsDefaultGroup('view', activeView.value)
}

function selectView(v: ViewKey) {
  activeView.value = v
  activeFolderId.value = null
}

function selectFolder(fid: string) {
  activeFolderId.value = activeFolderId.value === fid ? null : fid
}

function createFolderPrompt() {
  if (!store.data) return
  const name = window.prompt('输入新常用夹名称（最多 20 字）：', '')
  if (!name || !name.trim()) return
  const res = createResourceFolder(store.data, name)
  if (!res.ok) {
    showToast(res.message)
    return
  }
  store.persist()
  if (res.folder) activeFolderId.value = res.folder.id
  showToast(res.message)
}

// 单击看详情 / 双击开原文（210ms 防抖避免双击闪抽屉）
let clickTimer: ReturnType<typeof setTimeout> | null = null
function onCardClick(r: ResourceCard) {
  if (batchMode.value) {
    toggleSelectCard(r.id)
    return
  }
  if (clickTimer) clearTimeout(clickTimer)
  clickTimer = setTimeout(() => {
    clickTimer = null
    emitOpenDrawer({ kind: 'res', id: r.id })
  }, 210)
}

function onCardDblClick(r: ResourceCard) {
  if (clickTimer) {
    clearTimeout(clickTimer)
    clickTimer = null
  }
  const ok = openResourceLink(r)
  if (!ok) emitOpenDrawer({ kind: 'res', id: r.id })
}

function onTop10Click(r: ResourceCard) {
  const ok = openResourceLink(r)
  if (!ok) emitOpenDrawer({ kind: 'res', id: r.id })
}

function openCardDetail(r: ResourceCard) {
  emitOpenDrawer({ kind: 'res', id: r.id })
}

function toggleSelectCard(id: string) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function toggleSelectAll() {
  if (allFilteredSelected.value) {
    selectedIds.value = new Set()
  } else {
    selectedIds.value = new Set(filteredResources.value.map(r => r.id))
  }
}

function toggleBatchMode() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedIds.value = new Set()
}

// 免人工审核 AI 直写队列
async function triggerAiEnrich(cards: ResourceCard[], label: string) {
  if (!store.data) return
  if (!cards.length) {
    showToast('没有需要 AI 赋能的资源卡')
    return
  }
  if (queue.running) {
    showToast('已有 AI 赋能队列正在运行，请稍候')
    return
  }
  await loadAiConfig()
  if (!aiReady.value) {
    showToast('尚未配置 AI 模型，请先前往「全局设置」填写模型密钥', {
      label: '去配置',
      cb: () => router.push('/settings?page=ai'),
    })
    return
  }

  queue.running = true
  queue.stopRequested = false
  queue.total = cards.length
  queue.done = 0
  queue.runningIds = new Set()
  queueAbort = new AbortController()

  const summary = await runAutoEnrichQueue(store.data, cards, {
    signal: queueAbort.signal,
    shouldStop: () => queue.stopRequested,
    onProgress: p => {
      queue.done = p.done
      queue.currentTitle = `${label}（${p.done + 1}/${p.total}）：${p.currentTitle}`
      queue.runningIds = new Set([p.currentId])
    },
    onCardDone: res => {
      queue.done += 1
      queue.runningIds = new Set()
      if (res.ok) store.persist()
    },
  })

  queue.running = false
  queue.runningIds = new Set()
  queueAbort = null

  if (summary.needConfig) {
    showToast('请先在设置页配置 AI 模型')
    return
  }
  if (summary.stopped) {
    showToast(`已停止队列（已免审核直写 ${summary.success} 张）`)
  } else if (summary.failed > 0) {
    showToast(`✦ AI 赋能完成：成功 ${summary.success} 张，失败 ${summary.failed} 张`)
  } else {
    showToast(`✦ AI 赋能完成：已免审核直写 ${summary.success} 张资源卡`)
  }
}

function stopAiQueue() {
  queue.stopRequested = true
  queueAbort?.abort()
}

function enrichFolder(folderId: string) {
  const set = folderMemberIdsMap.value.get(folderId)
  if (!set) return
  const inFolder = allResources.value.filter(r => set.has(r.id))
  const pending = inFolder.filter(r => !isResourceEnriched(r))
  const targets = pending.length ? pending : inFolder
  const fName = liveFolders.value.find(f => f.id === folderId)?.name || '常用夹'
  void triggerAiEnrich(targets, `整夹赋能「${fName}」`)
}

function enrichSelectedBatch() {
  const cards = allResources.value.filter(r => selectedIds.value.has(r.id))
  void triggerAiEnrich(cards, '批量多选 AI 赋能')
}

// 快捷采集弹窗
function openCaptureModal() {
  capTitle.value = ''
  capUrl.value = ''
  capFolderId.value = activeFolderId.value || liveFolders.value[0]?.id || ''
  capAutoAi.value = aiConfig.value.captureEnrich !== false
  captureOpen.value = true
}

function confirmCapture() {
  if (!store.data) return
  const title = capTitle.value.trim() || domainOf(capUrl.value.trim()) || '未命名资源卡'
  const link = capUrl.value.trim()
  const now = Date.now()
  const card: ResourceCard = {
    id: uid('res'),
    kind: 'resource',
    title,
    linkType: 'url',
    link,
    workspaceId: CURATION_WS_ID,
    categoryId: '',
    description: '',
    usageScenario: '',
    tags: [],
    customFields: {},
    pinned: false,
    callCount: 0,
    createdAt: now,
    updatedAt: now,
    assets: [],
  }
  store.data.resources.unshift(card)
  if (capFolderId.value) {
    addResourceFolderMirror(store.data, capFolderId.value, card.id, now)
  }
  store.persist()
  captureOpen.value = false
  if (capAutoAi.value && aiReady.value) {
    void triggerAiEnrich([card], '新采集自动直写')
  } else {
    showToast(`已保存资源卡「${title.slice(0, 18)}」`)
  }
}

// 资源判断依据弹窗
async function openBasisModal() {
  await loadAiConfig()
  const b = getResourceJudgeBasis()
  basisLongDraft.value = b.longTerm
  basisNowDraft.value = b.nowFocus
  basisOpen.value = true
}

function confirmSaveBasis() {
  saveResourceJudgeBasis(basisLongDraft.value, basisNowDraft.value)
  basisOpen.value = false
  showToast('✦ 已保存资源判断依据，后续 AI 写入与激活推荐将按此基准执行')
}

// 左栏拖拽调宽
function onRailResizeStart(e: MouseEvent) {
  e.preventDefault()
  draggingRail.value = true
  const startX = e.clientX
  const startW = railWidth.value
  const onMove = (ev: MouseEvent) => {
    railWidth.value = Math.max(216, Math.min(340, startW + (ev.clientX - startX)))
  }
  const onUp = () => {
    draggingRail.value = false
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}

function onToggleRailEvent() {
  railCollapsed.value = !railCollapsed.value
}

// 兼容 ?hl / ?hk 深链定位
function consumeDeepLink() {
  const targetId = String(route.query.hl || route.query.hk || '')
  if (!targetId) return
  const hit = allResources.value.find(r => r.id === targetId)
  if (hit) {
    highlightedId.value = hit.id
    emitOpenDrawer({ kind: 'res', id: hit.id })
    setTimeout(() => { highlightedId.value = null }, 2600)
  }
}

onMounted(async () => {
  await loadAiConfig()
  window.addEventListener('zy:toggle-rail', onToggleRailEvent)
  // 若默认组是指向已删除常用夹，安全回落全部资源
  if (activeFolderId.value && !liveFolders.value.some(f => f.id === activeFolderId.value)) {
    activeFolderId.value = null
    activeView.value = 'all'
  }
  consumeDeepLink()
})

onUnmounted(() => {
  window.removeEventListener('zy:toggle-rail', onToggleRailEvent)
  if (clickTimer) clearTimeout(clickTimer)
})

watch(() => [route.query.hl, route.query.hk], consumeDeepLink)
</script>

<template>
  <div class="rl-shell">
    <!-- 左侧筛选、默认组自定义与快捷处理中枢 -->
    <aside
      class="rl-sidebar"
      :class="{ collapsed: railCollapsed }"
      :style="{ width: railCollapsed ? '0px' : `${railWidth}px` }"
      aria-label="资源筛选与处理中枢"
    >
      <div class="rl-side-scroll">
        <div class="rl-side-group">
          <div class="rl-side-head">
            <span class="rl-side-title">筛选视角 · 悬停设默认</span>
            <div class="rl-side-head-right">
              <span class="rl-side-title">{{ allResources.length }} 张</span>
              <button
                type="button"
                class="rl-rail-toggle-btn"
                title="收起左侧栏"
                aria-label="收起左侧栏"
                @click="railCollapsed = true"
              >
                «
              </button>
            </div>
          </div>
          <div
            v-for="v in VIEW_META"
            :key="v.id"
            class="rl-filter-row"
            :class="{ active: !activeFolderId && activeView === v.id }"
          >
            <button type="button" class="rl-filter-item" @click="selectView(v.id)">
              <span class="rl-filter-left">
                <span>{{ v.icon }}</span>
                <span class="rl-filter-name">{{ v.name }}</span>
                <span v-if="isDefaultGroup('view', v.id)" class="rl-default-badge">默认</span>
              </span>
              <span class="rl-count-wrap hide-on-hover">
                <span class="rl-count-num" :class="{ pending: v.id === 'pending' && viewCounts[v.id] > 0 }">
                  {{ viewCounts[v.id] }}
                </span>
              </span>
            </button>
            <div class="rl-row-actions">
              <button
                type="button"
                class="rl-row-pin"
                :class="{ 'is-default': isDefaultGroup('view', v.id) }"
                title="设为首页默认呈现组"
                @click.stop="setAsDefaultGroup('view', v.id)"
              >
                {{ isDefaultGroup('view', v.id) ? '★ 默认' : '设默认' }}
              </button>
              <button
                v-if="v.id === 'pending' && viewCounts.pending > 0"
                type="button"
                class="rl-row-ai"
                title="一键免确认赋能所有待处理卡"
                @click.stop="triggerAiEnrich(pendingResources, '待处理全量直写')"
              >
                ✦ 赋能
              </button>
            </div>
          </div>
        </div>

        <div class="rl-side-group">
          <div class="rl-side-head">
            <span class="rl-side-title">常用夹 · 整夹可赋能</span>
            <button type="button" class="rl-side-action" @click="createFolderPrompt">＋ 新建</button>
          </div>
          <div v-if="!liveFolders.length" style="padding: 6px 9px; font-size: 12px; color: var(--text-3);">
            暂无常用夹，点右上角新建
          </div>
          <div
            v-for="f in liveFolders"
            :key="f.id"
            class="rl-filter-row"
            :class="{ active: activeFolderId === f.id }"
          >
            <button type="button" class="rl-filter-item" @click="selectFolder(f.id)">
              <span class="rl-filter-left">
                <span>{{ f.pinned ? '★' : '◇' }}</span>
                <span class="rl-filter-name">{{ f.name }}</span>
                <span v-if="isDefaultGroup('folder', f.id)" class="rl-default-badge">默认</span>
              </span>
              <span class="rl-count-wrap hide-on-hover">
                <span
                  v-if="folderPendingCount(f.id) > 0"
                  class="rl-pending-dot"
                  :title="`含 ${folderPendingCount(f.id)} 张待赋能`"
                />
                <span class="rl-count-num">{{ folderMemberIdsMap.get(f.id)?.size || 0 }}</span>
              </span>
            </button>
            <div class="rl-row-actions">
              <button
                type="button"
                class="rl-row-pin"
                title="AI 专项诊断本常用夹（能力拼图、零调用排查）"
                @click.stop="diagFolder = f"
              >
                诊
              </button>
              <button
                type="button"
                class="rl-row-pin"
                :class="{ 'is-default': isDefaultGroup('folder', f.id) }"
                title="设为首页默认呈现组"
                @click.stop="setAsDefaultGroup('folder', f.id)"
              >
                {{ isDefaultGroup('folder', f.id) ? '★ 默认' : '设默认' }}
              </button>
              <button
                type="button"
                class="rl-row-ai"
                title="整夹免确认 AI 赋能"
                @click.stop="enrichFolder(f.id)"
              >
                {{ folderPendingCount(f.id) > 0 ? `✦ ${folderPendingCount(f.id)}` : '↻' }}
              </button>
            </div>
          </div>
        </div>

        <div class="rl-side-group rl-side-tags-card">
          <div class="rl-side-head">
            <span class="rl-side-title">标签结构 · {{ sortedTags.length }}</span>
            <button
              v-if="activeTag || activeTagPrefix || tagSearch"
              type="button"
              class="rl-side-action"
              @click="clearTagFilters"
            >
              重置
            </button>
          </div>
          <div class="rl-tag-search-wrap">
            <span class="rl-tag-search-ico" aria-hidden="true">⌕</span>
            <input
              v-model="tagSearch"
              type="text"
              class="rl-tag-search-input"
              placeholder="搜索标签类目或关键词…"
              aria-label="搜索标签"
            />
            <button
              v-if="tagSearch"
              type="button"
              class="rl-tag-search-clear"
              aria-label="清空标签搜索"
              @click="tagSearch = ''"
            >
              ×
            </button>
          </div>
          <div v-if="structuredTagGroups.length" class="rl-tag-tree">
            <div
              v-for="(grp, gIdx) in structuredTagGroups"
              :key="grp.key"
              class="rl-tag-branch"
              :class="{ open: isTagGroupOpen(grp.key, gIdx), active: activeTagPrefix === grp.key }"
            >
              <div class="rl-tag-branch-head">
                <button
                  type="button"
                  class="rl-tag-caret"
                  :aria-expanded="isTagGroupOpen(grp.key, gIdx)"
                  @click="toggleTagGroup(grp.key, gIdx)"
                >
                  {{ isTagGroupOpen(grp.key, gIdx) ? '▾' : '▸' }}
                </button>
                <button
                  type="button"
                  class="rl-tag-group-btn"
                  :class="{ active: activeTagPrefix === grp.key }"
                  @click="grp.isGeneral ? toggleTagGroup(grp.key, gIdx) : selectTagPrefix(grp)"
                >
                  <span class="rl-tag-group-name">{{ grp.label }}</span>
                  <span class="rl-tag-group-meta">{{ grp.children.length }}</span>
                </button>
              </div>
              <div v-if="isTagGroupOpen(grp.key, gIdx)" class="rl-tag-leaves">
                <button
                  v-for="leaf in grp.children"
                  :key="leaf.full"
                  type="button"
                  class="rl-tag-leaf"
                  :class="{ active: activeTag === leaf.full }"
                  :title="`#${leaf.full} · ${leaf.count} 张`"
                  @click="selectLeafTag(leaf.full)"
                >
                  <span class="rl-tag-leaf-label">#{{ leaf.label }}</span>
                  <span class="rl-tag-leaf-cnt">{{ leaf.count }}</span>
                </button>
              </div>
            </div>
          </div>
          <div v-else class="rl-tag-empty">
            {{ tagSearch ? '未找到匹配标签' : '暂无标签' }}
          </div>
        </div>
      </div>

      <!-- 底部固定：快捷批量处理 + 判断依据 -->
      <div class="rl-side-footer">
        <div class="rl-side-ops">
          <button
            type="button"
            class="rl-side-op-btn ai"
            :disabled="pendingResources.length === 0 || queue.running"
            @click="triggerAiEnrich(pendingResources, '一键赋能待处理')"
          >
            {{ pendingResources.length > 0 ? `✦ 赋能待处理 (${pendingResources.length})` : '✦ 全部已赋能' }}
          </button>
          <button
            type="button"
            class="rl-side-op-btn"
            :class="{ active: batchMode }"
            @click="toggleBatchMode"
          >
            {{ batchMode ? '✕ 退出多选' : '☑ 批量多选' }}
          </button>
        </div>
        <button type="button" class="rl-basis-btn" title="点击编辑资源判断依据" @click="openBasisModal">
          <div style="min-width: 0;">
            <div class="rl-basis-title">✦ 资源判断依据</div>
            <div class="rl-basis-sub">{{ basisPreview }}</div>
          </div>
          <span style="font-size: 11px; color: var(--accent-ink); flex-shrink: 0;">编辑 ›</span>
        </button>
      </div>
    </aside>

    <div
      class="rl-resizer"
      :class="{ dragging: draggingRail }"
      title="拖动调整左侧栏宽度"
      @mousedown="onRailResizeStart"
    />

    <!-- 右侧主舞台 -->
    <main class="rl-main">
      <!-- AI 批量直写进度条 -->
      <div v-if="queue.running" class="rl-queue-banner" role="status">
        <div class="rl-queue-left">
          <span class="rl-spinner" />
          <span class="rl-queue-text">{{ queue.currentTitle || 'AI 正在读取正文并直接写入...' }}</span>
        </div>
        <div class="rl-queue-bar">
          <div class="rl-queue-fill" :style="{ width: `${queue.total ? Math.round((queue.done / queue.total) * 100) : 0}%` }" />
        </div>
        <button type="button" class="rl-mini-btn" @click="stopAiQueue">停止</button>
      </div>

      <!-- 1. 顶置紧凑辅助舱：将「近期 Top 10」与「AI 周期激活」合并为单舱双页签，避免堆叠挤压主资源流 -->
      <section v-if="top10Resources.length || activationPicks.length" class="rl-spotlight-dock" :class="{ collapsed: spotlightCollapsed }">
        <div class="rl-spotlight-head">
          <div class="rl-spotlight-tabs" role="tablist" aria-label="快捷聚焦">
            <button
              v-if="top10Resources.length"
              type="button"
              role="tab"
              class="rl-spot-tab"
              :aria-selected="spotlightTab === 'top10'"
              :class="{ active: spotlightTab === 'top10' }"
              @click="spotlightTab = 'top10'; spotlightCollapsed = false"
            >
              <span class="rl-spot-dot hot" />
              近期常开 Top {{ top10Resources.length }}
            </button>
            <button
              v-if="activationPicks.length"
              type="button"
              role="tab"
              class="rl-spot-tab"
              :aria-selected="spotlightTab === 'activation'"
              :class="{ active: spotlightTab === 'activation' }"
              @click="spotlightTab = 'activation'; spotlightCollapsed = false"
            >
              <span class="rl-spot-dot ai" />
              今日 AI 激活
              <span class="rl-spot-cnt">{{ activationPicks.length }}</span>
            </button>
          </div>
          <div class="rl-spotlight-right">
            <span v-if="!spotlightCollapsed" class="rl-spotlight-hint">
              {{ spotlightTab === 'top10' ? '单击直达原文 · 悬停点详情编辑' : '结合判断依据挑选沉睡高价值卡' }}
            </span>
            <button
              v-if="spotlightTab === 'activation' && !spotlightCollapsed"
              type="button"
              class="rl-mini-btn"
              @click="recOffset += 1"
            >
              ↻ 换一批
            </button>
            <button type="button" class="rl-mini-btn" @click="spotlightCollapsed = !spotlightCollapsed">
              {{ spotlightCollapsed ? '展开' : '收起' }}
            </button>
          </div>
        </div>

        <div v-if="!spotlightCollapsed && spotlightTab === 'top10'" class="rl-top10-grid">
          <div
            v-for="(r, idx) in top10Resources"
            :key="r.id"
            class="rl-top10-item"
            role="button"
            tabindex="0"
            :title="`单击直达原文：${r.title}`"
            @click="onTop10Click(r)"
            @keydown.enter.self="onTop10Click(r)"
          >
            <span class="rl-top10-rank" :class="{ top3: idx < 3 }">{{ idx + 1 }}</span>
            <span class="rl-favicon">{{ faviconChar(r) }}</span>
            <span class="rl-top10-title">{{ r.title }}</span>
            <span class="rl-top10-count">{{ r.callCount || 0 }}次</span>
            <button
              type="button"
              class="rl-top10-detail"
              title="打开资源卡详情"
              @click.stop="openCardDetail(r)"
            >
              详情
            </button>
          </div>
        </div>

        <div v-if="!spotlightCollapsed && spotlightTab === 'activation'" class="rl-rec-grid">
          <div
            v-for="item in activationPicks"
            :key="item.card.id"
            class="rl-rec-card"
            role="button"
            tabindex="0"
            :title="`${item.reason} · 单击看详情，双击开原文`"
            @click="onCardClick(item.card)"
            @dblclick="onCardDblClick(item.card)"
            @keydown.enter.self="onCardClick(item.card)"
          >
            <div class="rl-rec-top">
              <div class="rl-rec-name">{{ item.card.title }}</div>
              <span class="rl-rec-age">{{ item.ageLabel }}</span>
            </div>
            <div class="rl-rec-reason">✦ {{ item.reason }}</div>
            <div class="rl-rec-tip">{{ item.tip }}</div>
            <div class="rl-rec-ops">
              <button
                type="button"
                class="rl-mini-btn"
                @click.stop="dismissedRecs = new Set([...dismissedRecs, item.card.id]); showToast('已暂缓，稍后再次提醒')"
              >
                稍后
              </button>
              <button
                type="button"
                class="rl-mini-btn"
                @click.stop="dismissedRecs = new Set([...dismissedRecs, item.card.id]); showToast('已从本轮激活中忽略')"
              >
                忽略
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 3. 主资源卡池 -->
      <section class="rl-library">
        <div class="rl-lib-head">
          <div class="rl-lib-heading">
            <button
              v-if="railCollapsed"
              type="button"
              class="rl-rail-expand-btn"
              title="展开左侧筛选与常用夹栏"
              @click="railCollapsed = false"
            >
              » 展开侧栏
            </button>
            <h2>{{ currentGroupTitle }}</h2>
            <button
              type="button"
              class="rl-default-pill"
              :class="{ active: isCurrentDefault }"
              @click="setCurrentAsDefault"
            >
              {{ isCurrentDefault ? '★ 当前首页默认组' : '设为首页默认' }}
            </button>
            <span class="rl-lib-meta">
              {{ filteredResources.length }} 张 · 全库已赋能 {{ allResources.length - pendingResources.length }}/{{ allResources.length }}
            </span>
          </div>
          <div class="rl-lib-head-right">
            <span class="rl-hint">单击看详情 · 双击开原文 · 快捷键采集 · 悬停右上角 ✦ 单卡直写</span>
          </div>
        </div>

        <div class="rl-toolbar">
          <div class="rl-toolbar-left">
            <div class="rl-search-box">
              <span class="rl-search-icon">⌕</span>
              <input
                v-model="search"
                type="text"
                class="rl-search-input"
                placeholder="搜索标题、用途、链接或标签..."
              />
            </div>
            <button
              type="button"
              class="rl-quick-chip"
              :class="{ active: quickRecent }"
              @click="quickRecent = !quickRecent"
            >
              近七日
            </button>
            <button
              type="button"
              class="rl-quick-chip"
              :class="{ active: quickUntagged }"
              @click="quickUntagged = !quickUntagged"
            >
              未打标
            </button>
          </div>
          <div class="rl-toolbar-right">
            <select v-model="sortBy" class="rl-select" aria-label="排序方式">
              <option value="recent">最新入库</option>
              <option value="used">打开最多</option>
              <option value="pendingFirst">待赋能优先</option>
            </select>
            <div v-if="layout === 'timeline'" class="rl-seg-group" role="group" aria-label="时间轴每行卡数">
              <span class="rl-seg-label">每行</span>
              <button
                v-for="n in ([4, 5, 6] as const)"
                :key="n"
                type="button"
                class="rl-seg-btn"
                :class="{ active: tlCols === n }"
                @click="tlCols = n"
              >
                {{ n }} 卡
              </button>
            </div>
            <div class="rl-seg-group" role="group" aria-label="视图切换">
              <button type="button" class="rl-seg-btn" :class="{ active: layout === 'list' }" @click="layout = 'list'">列表</button>
              <button type="button" class="rl-seg-btn" :class="{ active: layout === 'card' }" @click="layout = 'card'">卡片</button>
              <button type="button" class="rl-seg-btn" :class="{ active: layout === 'timeline' }" @click="layout = 'timeline'">时间轴</button>
            </div>
          </div>
        </div>

        <!-- 批量多选操作栏 -->
        <div v-if="batchMode" class="rl-batch-bar">
          <label class="rl-batch-left" style="cursor: pointer;">
            <input type="checkbox" :checked="allFilteredSelected" style="accent-color: var(--accent);" @change="toggleSelectAll" />
            <span>已选 {{ selectedIds.size }} 张资源卡</span>
          </label>
          <div class="rl-batch-actions">
            <button
              type="button"
              class="rl-primary-btn"
              :disabled="selectedIds.size === 0 || queue.running"
              @click="enrichSelectedBatch"
            >
              ✦ 批量 AI 赋能（免确认直写）
            </button>
            <button
              type="button"
              class="rl-mini-btn"
              :disabled="selectedIds.size === 0"
              @click="folderBatchOpen = true"
            >
              ＋ 加入常用夹
            </button>
            <button type="button" class="rl-mini-btn" @click="toggleBatchMode">退出多选</button>
          </div>
        </div>

        <div v-if="!filteredResources.length" class="rl-empty">
          当前筛选条件下暂无资源卡，可清除筛选或使用快捷键快速采集。
        </div>

        <!-- 视图 1：列表视图 -->
        <div v-else-if="layout === 'list'" class="rl-list">
          <article
            v-for="r in filteredResources"
            :key="r.id"
            class="rl-card rl-list-card"
            tabindex="0"
            :class="{
              selected: selectedIds.has(r.id),
              'is-pending': !isResourceEnriched(r),
              highlighted: highlightedId === r.id
            }"
            @click="onCardClick(r)"
            @dblclick="onCardDblClick(r)"
            @keydown.enter.self="onCardClick(r)"
          >
            <div class="rl-hover-ops">
              <button
                type="button"
                class="rl-hover-folder"
                :class="{ active: (cardFolderCountMap.get(r.id) || 0) > 0 }"
                title="加入常用夹（支持多选）"
                @click.stop="openQuickFolderPicker(r)"
              >
                📁<span v-if="cardFolderCountMap.get(r.id)">{{ cardFolderCountMap.get(r.id) }}</span>
              </button>
              <button
                type="button"
                class="rl-hover-pin"
                :class="{ pinned: r.pinned }"
                :title="r.pinned ? '取消置顶' : '置顶此资源卡'"
                @click.stop="togglePinResource(r)"
              >
                {{ r.pinned ? '★' : '☆' }}
              </button>
              <button
                type="button"
                class="rl-hover-ai"
                title="免确认直接 AI 写入"
                @click.stop="triggerAiEnrich([r], '单卡 AI 直写')"
              >
                {{ queue.runningIds.has(r.id) ? '写入中...' : (isResourceEnriched(r) ? '✦ 刷新' : '✦ 赋能') }}
              </button>
            </div>
            <input
              v-if="batchMode"
              type="checkbox"
              class="rl-check"
              :checked="selectedIds.has(r.id)"
              @click.stop="toggleSelectCard(r.id)"
            />
            <div class="rl-list-body">
              <div class="rl-top-line">
                <span class="rl-favicon">{{ faviconChar(r) }}</span>
                <span v-if="r.pinned" style="color: var(--accent); font-size: 12px;" title="已置顶">★</span>
                <span class="rl-title">{{ r.title }}</span>
                <span class="rl-status" :class="queue.runningIds.has(r.id) ? 'running' : (isResourceEnriched(r) ? 'ready' : 'pending')">
                  {{ queue.runningIds.has(r.id) ? '✦ 写入中' : (isResourceEnriched(r) ? '✦ 已赋能' : '待赋能') }}
                </span>
              </div>
              <div class="rl-summary" :class="{ muted: cardSummary(r).muted }">{{ cardSummary(r).text }}</div>
              <div class="rl-bottom">
                <div class="rl-tags">
                  <span
                    v-for="t in (r.tags || []).slice(0, 4)"
                    :key="t"
                    class="rl-tag-chip"
                    :class="{ ai: isAiTag(r, t) }"
                  >
                    {{ isAiTag(r, t) ? '✦ ' : '' }}#{{ t }}
                  </span>
                  <span v-if="!(r.tags || []).length" class="rl-tag-chip" style="color: var(--text-3);">未打标</span>
                </div>
                <div class="rl-stats">
                  <span>{{ domainOf(r.link) }}</span>
                  <span>打开 {{ r.callCount || 0 }} 次</span>
                  <span v-if="curationCountMap.get(r.id)">策展 {{ curationCountMap.get(r.id) }}</span>
                  <span>{{ formatIsoDate(r.createdAt) }}</span>
                </div>
              </div>
            </div>
          </article>
        </div>

        <!-- 视图 2：卡片视图（3 列结构化网格） -->
        <div v-else-if="layout === 'card'" class="rl-grid-cards">
          <article
            v-for="r in filteredResources"
            :key="r.id"
            class="rl-card rl-grid-card"
            tabindex="0"
            :class="{
              selected: selectedIds.has(r.id),
              'is-pending': !isResourceEnriched(r),
              highlighted: highlightedId === r.id
            }"
            @click="onCardClick(r)"
            @dblclick="onCardDblClick(r)"
            @keydown.enter.self="onCardClick(r)"
          >
            <div class="rl-hover-ops">
              <button
                type="button"
                class="rl-hover-folder"
                :class="{ active: (cardFolderCountMap.get(r.id) || 0) > 0 }"
                title="加入常用夹（支持多选）"
                @click.stop="openQuickFolderPicker(r)"
              >
                📁<span v-if="cardFolderCountMap.get(r.id)">{{ cardFolderCountMap.get(r.id) }}</span>
              </button>
              <button
                type="button"
                class="rl-hover-pin"
                :class="{ pinned: r.pinned }"
                :title="r.pinned ? '取消置顶' : '置顶此资源卡'"
                @click.stop="togglePinResource(r)"
              >
                {{ r.pinned ? '★' : '☆' }}
              </button>
              <button
                type="button"
                class="rl-hover-ai"
                title="免确认直接 AI 写入"
                @click.stop="triggerAiEnrich([r], '单卡 AI 直写')"
              >
                {{ queue.runningIds.has(r.id) ? '写入中...' : (isResourceEnriched(r) ? '✦ 刷新' : '✦ 赋能') }}
              </button>
            </div>
            <div class="rl-grid-meta">
              <input
                v-if="batchMode"
                type="checkbox"
                class="rl-check"
                :checked="selectedIds.has(r.id)"
                @click.stop="toggleSelectCard(r.id)"
              />
              <span class="rl-favicon">{{ faviconChar(r) }}</span>
              <span v-if="r.pinned" style="color: var(--accent); font-size: 12px;" title="已置顶">★</span>
              <span class="rl-status" :class="queue.runningIds.has(r.id) ? 'running' : (isResourceEnriched(r) ? 'ready' : 'pending')">
                {{ queue.runningIds.has(r.id) ? '✦ 写入中' : (isResourceEnriched(r) ? '✦ 已赋能' : '待赋能') }}
              </span>
            </div>
            <div class="rl-grid-title">{{ r.title }}</div>
            <div class="rl-grid-desc" :class="{ muted: cardSummary(r).muted }">{{ cardSummary(r).text }}</div>
            <div class="rl-tags">
              <span
                v-for="t in (r.tags || []).slice(0, 3)"
                :key="t"
                class="rl-tag-chip"
                :class="{ ai: isAiTag(r, t) }"
              >
                {{ isAiTag(r, t) ? '✦ ' : '' }}#{{ t }}
              </span>
              <span v-if="!(r.tags || []).length" class="rl-tag-chip" style="color: var(--text-3);">未打标</span>
            </div>
            <div class="rl-grid-foot">
              <span class="rl-domain">{{ domainOf(r.link) }}</span>
              <span style="flex-shrink: 0;">
                打开 {{ r.callCount || 0 }} 次{{ curationCountMap.get(r.id) ? ` · 策展 ${curationCountMap.get(r.id)}` : '' }}
              </span>
            </div>
          </article>
        </div>

        <!-- 视图 3：时间轴视图（4 / 5 / 6 卡高密度网格） -->
        <div v-else class="rl-timeline">
          <div v-for="grp in timelineGroups" :key="grp.dateKey" class="rl-tl-group">
            <div class="rl-tl-rail">
              <span class="rl-tl-dot" />
              <div class="rl-tl-date">{{ grp.label }}</div>
              <div class="rl-tl-count">{{ grp.items.length }} 张资源</div>
            </div>
            <div class="rl-tl-cards" :class="`cols-${tlCols}`">
              <article
                v-for="r in grp.items"
                :key="r.id"
                class="rl-card rl-tl-card"
                tabindex="0"
                :class="{
                  selected: selectedIds.has(r.id),
                  'is-pending': !isResourceEnriched(r),
                  highlighted: highlightedId === r.id
                }"
                @click="onCardClick(r)"
                @dblclick="onCardDblClick(r)"
                @keydown.enter.self="onCardClick(r)"
              >
                <div class="rl-hover-ops">
                  <button
                    type="button"
                    class="rl-hover-folder"
                    :class="{ active: (cardFolderCountMap.get(r.id) || 0) > 0 }"
                    title="加入常用夹（支持多选）"
                    @click.stop="openQuickFolderPicker(r)"
                  >
                    📁<span v-if="cardFolderCountMap.get(r.id)">{{ cardFolderCountMap.get(r.id) }}</span>
                  </button>
                  <button
                    type="button"
                    class="rl-hover-pin"
                    :class="{ pinned: r.pinned }"
                    :title="r.pinned ? '取消置顶' : '置顶此资源卡'"
                    @click.stop="togglePinResource(r)"
                  >
                    {{ r.pinned ? '★' : '☆' }}
                  </button>
                  <button
                    type="button"
                    class="rl-hover-ai"
                    title="免确认直接 AI 写入"
                    @click.stop="triggerAiEnrich([r], '单卡 AI 直写')"
                  >
                    {{ queue.runningIds.has(r.id) ? '...' : (isResourceEnriched(r) ? '✦' : '✦ 赋能') }}
                  </button>
                </div>
                <div class="rl-tl-head">
                  <input
                    v-if="batchMode"
                    type="checkbox"
                    class="rl-check"
                    :checked="selectedIds.has(r.id)"
                    @click.stop="toggleSelectCard(r.id)"
                  />
                  <span class="rl-favicon">{{ faviconChar(r) }}</span>
                  <span v-if="r.pinned" style="color: var(--accent); font-size: 11px;">★</span>
                  <span class="rl-status" :class="queue.runningIds.has(r.id) ? 'running' : (isResourceEnriched(r) ? 'ready' : 'pending')">
                    {{ isResourceEnriched(r) ? '✦' : '待' }}
                  </span>
                </div>
                <div class="rl-tl-title">{{ r.title }}</div>
                <div class="rl-tl-desc" :style="cardSummary(r).muted ? 'color:var(--text-3);font-style:italic;' : ''">
                  {{ cardSummary(r).text }}
                </div>
                <div class="rl-tl-foot">
                  <span class="rl-domain">{{ domainOf(r.link) }}</span>
                  <span style="flex-shrink: 0;">{{ r.callCount || 0 }}次</span>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- 快捷采集弹窗 -->
    <div v-if="captureOpen" class="rl-modal-mask" @click.self="captureOpen = false">
      <div class="rl-modal-card">
        <div class="rl-modal-head">
          <span>＋ 快捷采集资源卡</span>
          <button type="button" class="rl-mini-btn" @click="captureOpen = false">✕</button>
        </div>
        <div class="rl-field">
          <label>资源链接</label>
          <input v-model="capUrl" type="text" class="rl-input" placeholder="https://..." />
        </div>
        <div class="rl-field">
          <label>资源标题</label>
          <input v-model="capTitle" type="text" class="rl-input" placeholder="输入清晰标题（留空默认取域名）" @keydown.enter="confirmCapture" />
        </div>
        <div v-if="liveFolders.length" class="rl-field">
          <label>同时放入常用夹（可选）</label>
          <select v-model="capFolderId" class="rl-input">
            <option value="">暂不放入常用夹</option>
            <option v-for="f in liveFolders" :key="f.id" :value="f.id">{{ f.name }}</option>
          </select>
        </div>
        <label style="display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--accent-ink); background: var(--accent-light); padding: 9px 11px; border-radius: 9px; cursor: pointer;">
          <input v-model="capAutoAi" type="checkbox" style="accent-color: var(--accent);" />
          <span><strong>入库后自动 AI 赋能</strong>（免审核直写「它是什么」「它有什么用」与标签）</span>
        </label>
        <div class="rl-modal-foot">
          <button type="button" class="rl-mini-btn" @click="captureOpen = false">取消</button>
          <button type="button" class="rl-primary-btn" @click="confirmCapture">保存并入库</button>
        </div>
      </div>
    </div>

    <!-- 编辑「资源判断依据」弹窗 -->
    <div v-if="basisOpen" class="rl-modal-mask" @click.self="basisOpen = false">
      <div class="rl-modal-card">
        <div class="rl-modal-head">
          <span>✦ 资源判断依据</span>
          <button type="button" class="rl-mini-btn" @click="basisOpen = false">✕</button>
        </div>
        <p style="font-size: 12px; color: var(--text-2);">
          这两段摘要会作为 AI 写入「它有什么用」与「首页周期激活推荐」的判断基准（与全局设置同步）。
        </p>
        <div class="rl-field">
          <label>1. 长期看重什么？（愿景、原则与选材标准）</label>
          <textarea v-model="basisLongDraft" class="rl-textarea" rows="3" placeholder="例如：偏爱高复用、可落地工程实践与清晰架构设计..." />
        </div>
        <div class="rl-field">
          <label>2. 现在在解决什么？（近期项目重点或正在研究的问题）</label>
          <textarea v-model="basisNowDraft" class="rl-textarea" rows="3" placeholder="例如：推进当前核心项目、梳理自动化工作流..." />
        </div>
        <div class="rl-modal-foot">
          <button type="button" class="rl-mini-btn" @click="basisOpen = false">取消</button>
          <button type="button" class="rl-primary-btn" @click="confirmSaveBasis">保存依据</button>
        </div>
      </div>
    </div>

    <!-- 批量加入常用夹弹窗（复用现有官方组件） -->
    <ResourceFolderBatchModal
      :open="folderBatchOpen"
      :card-ids="[...selectedIds]"
      @close="folderBatchOpen = false"
    />

    <!-- V5.4.0：单卡快捷加入多个常用夹浮层 -->
    <div v-if="quickFolderCard" class="rl-modal-mask" @click.self="quickFolderCard = null">
      <div class="rl-modal-card rl-folder-picker-card">
        <div class="rl-modal-head">
          <span>📁 加入常用夹（支持同时归属多个）</span>
          <button type="button" class="rl-mini-btn" @click="quickFolderCard = null">✕</button>
        </div>
        <div class="rl-folder-picker-sub">{{ quickFolderCard.title }}</div>
        <div v-if="liveFolders.length" class="rl-folder-picker-list">
          <label
            v-for="f in liveFolders"
            :key="f.id"
            class="rl-folder-picker-item"
            :class="{ checked: isCardInFolder(quickFolderCard.id, f.id) }"
          >
            <input
              type="checkbox"
              :checked="isCardInFolder(quickFolderCard.id, f.id)"
              @change="toggleCardInFolder(quickFolderCard, f.id)"
            />
            <span class="rl-folder-picker-name">{{ f.pinned ? '★ ' : '' }}{{ f.name }}</span>
            <span class="rl-folder-picker-cnt">{{ folderMemberIdsMap.get(f.id)?.size || 0 }} 张</span>
          </label>
        </div>
        <div v-else class="rl-folder-picker-empty">暂无常用夹，下方可直接新建并加入</div>
        <div class="rl-folder-picker-new">
          <input
            v-model="quickFolderNewName"
            type="text"
            class="rl-input"
            placeholder="输入新常用夹名称，回车即新建并加入…"
            @keydown.enter="createAndJoinQuickFolder"
          />
          <button type="button" class="rl-primary-btn" :disabled="!quickFolderNewName.trim()" @click="createAndJoinQuickFolder">
            ＋ 新建并加入
          </button>
        </div>
        <div class="rl-modal-foot">
          <button type="button" class="rl-primary-btn" @click="quickFolderCard = null">完成</button>
        </div>
      </div>
    </div>

    <!-- V5.4.0：指定常用夹 AI 专项诊断弹窗 -->
    <FolderAiDiagnosisModal
      :open="!!diagFolder"
      :folder="diagFolder"
      :live-resources="allResources"
      @close="diagFolder = null"
      @open-card="(r) => { diagFolder = null; emitOpenDrawer({ kind: 'res', id: r.id }) }"
    />
  </div>
</template>

<style scoped src="./ResourceLibraryHome.css"></style>
