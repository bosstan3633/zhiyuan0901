<script setup lang="ts">
/**
 * 知源调度台 V5.2 · 好奇心工作台（与资源池全面同构设计）
 *
 * 与 ResourceLibraryHome 保持一致的双栏布局、默认页与默认状态：
 * - 左侧可调宽/折叠边栏：筛选视角（悬停设默认）+ 快捷过滤 + 一级/二级折叠标签树与关键词搜索
 * - 右侧顶部宽敞呼吸感焦点舱：置顶与近期活跃 / 待沉淀转化双页签
 * - 右侧主好奇心池：默认时间轴视图、每行 4/5/6 卡、列表/卡片/时间轴切换、批量多选、无右上角冗余采集按钮
 */
defineOptions({ name: 'CuriosityHubView' })

import { computed, onBeforeUnmount, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import Modal from '@/shared/components/Modal.vue'
import { showToast } from '@/shared/components/toast'
import { emitOpenDrawer, emitOpenPanel } from '@/shared/utils/bus'
import { useAppStore } from '../stores/app'
import { CURIOSITY_STATUS, useCuriosity, type CuriStatus } from '../stores/curiosity'
import { isHubWs, projectCardToBoard } from '@/shared/storage/hub'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import type { CuriosityCard, ResourceCard } from '@/shared/models'

const store = useAppStore()
const { curiosities, setStatus, update, remove } = useCuriosity()

// ---- 左侧栏宽与折叠持久化 ----
const SIDEBAR_W_KEY = 'zy_curio_sidebar_w_v5'
const SIDEBAR_COLLAPSE_KEY = 'zy_curio_sidebar_collapsed_v5'
const DEFAULT_GROUP_KEY = 'zy_curio_default_group_v5'
const VIEW_MODE_KEY = 'zy_curio_view_mode_v5'
const GRID_COLS_KEY = 'zy_curio_grid_cols_v5'

function loadNum(key: string, fallback: number, min: number, max: number): number {
  try {
    const v = Number(localStorage.getItem(key))
    if (Number.isFinite(v) && v >= min && v <= max) return v
  } catch { /* ignore */ }
  return fallback
}

type ViewKey = 'all' | CuriStatus | 'pinned' | 'linked'
type ViewMode = 'list' | 'card' | 'timeline'
type SortKey = 'newest' | 'updated' | 'pinned' | 'supports'

interface DefaultGroupPref {
  type: 'view' | 'tag' | 'tagPrefix'
  id: string
}

function loadDefaultGroup(): DefaultGroupPref {
  try {
    const raw = localStorage.getItem(DEFAULT_GROUP_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DefaultGroupPref
      if (parsed && parsed.type && parsed.id) return parsed
    }
  } catch { /* ignore */ }
  return { type: 'view', id: 'all' }
}

function loadViewMode(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_MODE_KEY)
    if (v === 'list' || v === 'card' || v === 'timeline') return v
  } catch { /* ignore */ }
  return 'timeline'
}

const sidebarWidth = ref(loadNum(SIDEBAR_W_KEY, 252, 210, 360))
const sidebarCollapsed = ref(localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1')
const defaultGroup = ref<DefaultGroupPref>(loadDefaultGroup())

const activeView = ref<ViewKey>(defaultGroup.value.type === 'view' ? (defaultGroup.value.id as ViewKey) : 'all')
const activeTag = ref<string>(defaultGroup.value.type === 'tag' ? defaultGroup.value.id : '')
const activeTagPrefix = ref<string>(defaultGroup.value.type === 'tagPrefix' ? defaultGroup.value.id : '')
const tagSearch = ref('')
const openTagGroups = ref<Record<string, boolean>>({})

const spotlightTab = ref<'active' | 'convert'>('active')
const spotlightCollapsed = ref(false)

const search = ref('')
const filterRecent7 = ref(false)
const filterUntagged = ref(false)
const filterWithSource = ref(false)
const sortBy = ref<SortKey>('newest')
const viewMode = ref<ViewMode>(loadViewMode())
const gridCols = ref<number>(loadNum(GRID_COLS_KEY, 4, 4, 6))

// 批量多选
const batchMode = ref(false)
const selectedIds = ref<Set<string>>(new Set())

// 转化弹窗
const convertOpen = ref(false)
const convertTarget = ref<CuriosityCard | null>(null)
const selectedWsId = ref('')
const selectedNodeId = ref('')

// ---- 左侧边栏拖拽调宽 ----
let resizing = false
let startX = 0
let startW = 252
function onResizeStart(e: MouseEvent): void {
  resizing = true
  startX = e.clientX
  startW = sidebarWidth.value
  document.addEventListener('mousemove', onResizeMove)
  document.addEventListener('mouseup', onResizeEnd)
}
function onResizeMove(e: MouseEvent): void {
  if (!resizing) return
  const next = Math.min(360, Math.max(210, startW + (e.clientX - startX)))
  sidebarWidth.value = next
}
function onResizeEnd(): void {
  if (!resizing) return
  resizing = false
  document.removeEventListener('mousemove', onResizeMove)
  document.removeEventListener('mouseup', onResizeEnd)
  try { localStorage.setItem(SIDEBAR_W_KEY, String(sidebarWidth.value)) } catch { /* ignore */ }
}
onBeforeUnmount(() => {
  document.removeEventListener('mousemove', onResizeMove)
  document.removeEventListener('mouseup', onResizeEnd)
})

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value
  try { localStorage.setItem(SIDEBAR_COLLAPSE_KEY, sidebarCollapsed.value ? '1' : '0') } catch { /* ignore */ }
}

function setViewMode(mode: ViewMode): void {
  viewMode.value = mode
  try { localStorage.setItem(VIEW_MODE_KEY, mode) } catch { /* ignore */ }
}

function setGridCols(n: number): void {
  gridCols.value = n
  try { localStorage.setItem(GRID_COLS_KEY, String(n)) } catch { /* ignore */ }
}

// ---- 数据源与统计 ----
const liveCurios = computed<CuriosityCard[]>(() =>
  curiosities.value.filter(c => !c.lifecycleArchived)
)

const supportCountMap = computed(() => {
  const map = new Map<string, number>()
  const d = store.data
  if (!d) return map
  const liveResIds = new Set((d.resources || []).filter(r => !r.deletedAt).map(r => r.id))
  for (const link of d.curioSupportLinks || []) {
    if (liveResIds.has(link.resourceId)) {
      map.set(link.curioId, (map.get(link.curioId) || 0) + 1)
    }
  }
  return map
})

const viewCounts = computed<Record<ViewKey, number>>(() => {
  const out: Record<ViewKey, number> = {
    all: liveCurios.value.length,
    todo: 0,
    doing: 0,
    done: 0,
    shelf: 0,
    pinned: 0,
    linked: 0,
  }
  for (const c of liveCurios.value) {
    if (c.status in out) out[c.status as CuriStatus] += 1
    if (c.pinned) out.pinned += 1
    if ((supportCountMap.value.get(c.id) || 0) > 0) out.linked += 1
  }
  return out
})

const viewItems: { id: ViewKey; label: string; icon: string }[] = [
  { id: 'all', label: '全部好奇心', icon: '❖' },
  { id: 'todo', label: CURIOSITY_STATUS.todo.label, icon: CURIOSITY_STATUS.todo.icon },
  { id: 'doing', label: CURIOSITY_STATUS.doing.label, icon: CURIOSITY_STATUS.doing.icon },
  { id: 'done', label: CURIOSITY_STATUS.done.label, icon: CURIOSITY_STATUS.done.icon },
  { id: 'shelf', label: CURIOSITY_STATUS.shelf.label, icon: CURIOSITY_STATUS.shelf.icon },
]

// ---- 结构化一级/二级标签树（与资源池同构） ----
interface TagLeafItem { full: string; label: string; count: number }
interface TagGroupNode { key: string; label: string; isGeneral: boolean; totalCount: number; children: TagLeafItem[] }

const sortedTagEntries = computed(() => {
  const freq = new Map<string, number>()
  for (const c of liveCurios.value) {
    for (const t of c.tags || []) {
      const clean = t.trim()
      if (clean) freq.set(clean, (freq.get(clean) || 0) + 1)
    }
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1])
})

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

function isTagGroupOpen(key: string, idx: number): boolean {
  if (tagSearch.value.trim()) return true
  if (key in openTagGroups.value) return !!openTagGroups.value[key]
  return idx < 3
}

function toggleTagGroup(key: string, idx: number): void {
  openTagGroups.value[key] = !isTagGroupOpen(key, idx)
}

function selectView(v: ViewKey): void {
  activeView.value = v
  activeTag.value = ''
  activeTagPrefix.value = ''
}

function selectTagPrefix(grp: TagGroupNode): void {
  if (activeTagPrefix.value === grp.key) {
    activeTagPrefix.value = ''
  } else {
    activeTagPrefix.value = grp.key
    activeTag.value = ''
    activeView.value = 'all'
  }
}

function selectLeafTag(full: string): void {
  if (activeTag.value === full) {
    activeTag.value = ''
  } else {
    activeTag.value = full
    activeTagPrefix.value = ''
    activeView.value = 'all'
  }
}

function clearTagFilters(): void {
  activeTag.value = ''
  activeTagPrefix.value = ''
  tagSearch.value = ''
}

function isDefaultGroup(type: DefaultGroupPref['type'], id: string): boolean {
  return defaultGroup.value.type === type && defaultGroup.value.id === id
}

function setAsDefaultGroup(type: DefaultGroupPref['type'], id: string): void {
  defaultGroup.value = { type, id }
  try { localStorage.setItem(DEFAULT_GROUP_KEY, JSON.stringify(defaultGroup.value)) } catch { /* ignore */ }
  showToast('已设为好奇心页默认呈现组')
}

const isCurrentDefault = computed(() => {
  if (activeTag.value) return isDefaultGroup('tag', activeTag.value)
  if (activeTagPrefix.value) return isDefaultGroup('tagPrefix', activeTagPrefix.value)
  return isDefaultGroup('view', activeView.value)
})

function setCurrentAsDefault(): void {
  if (activeTag.value) setAsDefaultGroup('tag', activeTag.value)
  else if (activeTagPrefix.value) setAsDefaultGroup('tagPrefix', activeTagPrefix.value)
  else setAsDefaultGroup('view', activeView.value)
}

const currentGroupTitle = computed(() => {
  if (activeTag.value) return `#${activeTag.value}`
  if (activeTagPrefix.value) return `${activeTagPrefix.value} · 全部标签`
  if (activeView.value === 'pinned') return '已置顶好奇心'
  if (activeView.value === 'linked') return '已挂支持资源'
  return viewItems.find(v => v.id === activeView.value)?.label || '全部好奇心'
})

// ---- 顶部焦点舱数据 ----
const topActiveCurios = computed(() =>
  liveCurios.value
    .slice()
    .sort((a, b) =>
      (Number(!!b.pinned) - Number(!!a.pinned))
      || ((supportCountMap.value.get(b.id) || 0) - (supportCountMap.value.get(a.id) || 0))
      || ((b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    )
    .slice(0, 10)
)

const readyToConvertCurios = computed(() =>
  liveCurios.value
    .filter(c => c.status === 'doing' || c.status === 'done' || (supportCountMap.value.get(c.id) || 0) > 0)
    .slice()
    .sort((a, b) =>
      ((supportCountMap.value.get(b.id) || 0) - (supportCountMap.value.get(a.id) || 0))
      || ((b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    )
    .slice(0, 6)
)

// ---- 过滤与排序 ----
const filteredCurios = computed(() => {
  const q = search.value.trim().toLowerCase()
  const now = Date.now()
  const sevenDaysMs = 7 * 86400_000
  const list = liveCurios.value.filter(c => {
    if (activeTag.value) {
      if (!(c.tags || []).includes(activeTag.value)) return false
    } else if (activeTagPrefix.value) {
      const prefix = `${activeTagPrefix.value}/`
      if (!(c.tags || []).some(t => t.startsWith(prefix))) return false
    } else if (activeView.value === 'pinned') {
      if (!c.pinned) return false
    } else if (activeView.value === 'linked') {
      if ((supportCountMap.value.get(c.id) || 0) === 0) return false
    } else if (activeView.value !== 'all') {
      if (c.status !== activeView.value) return false
    }
    if (filterRecent7.value && (now - (c.createdAt || 0)) > sevenDaysMs) return false
    if (filterUntagged.value && (c.tags || []).length > 0) return false
    if (filterWithSource.value && !c.sourceUrl?.trim()) return false
    if (q) {
      const hay = `${c.question} ${c.sourceTitle || ''} ${c.sourceUrl || ''} ${(c.tags || []).join(' ')}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return list.slice().sort((a, b) => {
    if (sortBy.value === 'pinned') {
      return (Number(!!b.pinned) - Number(!!a.pinned)) || ((b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    }
    if (sortBy.value === 'updated') {
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
    }
    if (sortBy.value === 'supports') {
      return ((supportCountMap.value.get(b.id) || 0) - (supportCountMap.value.get(a.id) || 0))
        || ((b.createdAt || 0) - (a.createdAt || 0))
    }
    return (b.createdAt || 0) - (a.createdAt || 0)
  })
})

interface TimelineGroup {
  dayKey: string
  dayLabel: string
  items: CuriosityCard[]
}

const timelineGroups = computed<TimelineGroup[]>(() => {
  const map = new Map<string, TimelineGroup>()
  const nowYear = new Date().getFullYear()
  for (const c of filteredCurios.value) {
    const dt = new Date(c.createdAt || c.updatedAt || Date.now())
    const y = dt.getFullYear()
    const m = dt.getMonth() + 1
    const d = dt.getDate()
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const label = y === nowYear ? `${m}月${d}日` : `${y}年${m}月${d}日`
    let g = map.get(key)
    if (!g) {
      g = { dayKey: key, dayLabel: label, items: [] }
      map.set(key, g)
    }
    g.items.push(c)
  }
  return [...map.values()]
})

function firstLineOf(q: string): string {
  return (q || '').split('\n')[0]?.trim() || '未命名好奇心'
}

function restBodyOf(q: string): string {
  const lines = (q || '').split('\n').slice(1).join(' ').trim()
  return lines || ''
}

function domainOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function fmtShortDate(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function openLegacyCurioCapture(): void {
  emitOpenPanel({ name: 'curio' })
}

function openDetail(c: CuriosityCard): void {
  if (batchMode.value) {
    toggleSelect(c.id)
    return
  }
  emitOpenDrawer({ kind: 'curio', id: c.id })
}

function cycleStatus(c: CuriosityCard): void {
  const order: CuriStatus[] = ['todo', 'doing', 'done', 'shelf']
  const idx = order.indexOf(c.status as CuriStatus)
  const next = order[(idx + 1) % order.length]
  setStatus(c.id, next)
  showToast(`状态已切换为「${CURIOSITY_STATUS[next].label}」`)
}

function togglePinCard(c: CuriosityCard): void {
  update(c.id, { pinned: !c.pinned })
}

// ---- 批量操作 ----
function toggleBatchMode(): void {
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedIds.value = new Set()
}
function toggleSelect(id: string): void {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}
function selectAllFiltered(): void {
  if (selectedIds.value.size === filteredCurios.value.length && filteredCurios.value.length > 0) {
    selectedIds.value = new Set()
  } else {
    selectedIds.value = new Set(filteredCurios.value.map(c => c.id))
  }
}
function batchSetStatus(st: CuriStatus): void {
  if (!selectedIds.value.size) return
  for (const id of selectedIds.value) setStatus(id, st)
  showToast(`已将 ${selectedIds.value.size} 张好奇心设为「${CURIOSITY_STATUS[st].label}」`)
  selectedIds.value = new Set()
}
function batchDelete(): void {
  if (!selectedIds.value.size) return
  const count = selectedIds.value.size
  for (const id of selectedIds.value) remove(id)
  showToast(`已将 ${count} 张好奇心移入回收站`)
  selectedIds.value = new Set()
  batchMode.value = false
}

// ---- 转化弹窗 ----
const workspaces = computed(() => (store.data?.workspaces || []).filter(w => !w.hidden && !isHubWs(w)))
const targetNodes = computed(() => {
  if (!store.data || !selectedWsId.value) return []
  return (store.data.categories || []).filter(c => c.workspaceId === selectedWsId.value && !c.deletedAt)
})

function openConvertModal(card: CuriosityCard): void {
  convertTarget.value = card
  selectedWsId.value = workspaces.value[0]?.id || ''
  selectedNodeId.value = ''
  convertOpen.value = true
}

function convertToResource(card: CuriosityCard, linkToCuration = false): void {
  const d = store.data
  if (!d) return
  const hubWs = d.workspaces.find(w => isHubWs(w)) || d.workspaces[0]
  const hubCat = hubWs ? d.categories.find(c => c.workspaceId === hubWs.id) : d.categories[0]
  const firstLine = firstLineOf(card.question)
  const title = firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine
  const now = Date.now()
  const newRes: ResourceCard = {
    id: `res_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'resource',
    workspaceId: hubWs?.id || 'zy-curation',
    categoryId: hubCat?.id || '',
    title,
    description: card.question,
    tags: Array.isArray(card.tags) ? [...card.tags] : [],
    link: card.sourceUrl || '',
    linkType: 'url',
    pinned: false,
    customFields: {},
    assets: card.assets ? JSON.parse(JSON.stringify(card.assets)) : undefined,
    createdAt: now,
    updatedAt: now,
    callCount: 0,
  }
  d.resources.unshift(newRes)

  let linkedDesc = ''
  if (linkToCuration && selectedWsId.value) {
    projectCardToBoard(d, newRes.id, selectedWsId.value, selectedNodeId.value || undefined)
    const ws = d.workspaces.find(w => w.id === selectedWsId.value)
    linkedDesc = `，并已关联到策展台「${ws ? wsDisplayNameOf(ws) : '目标专题'}」`
  }

  if (card.status !== 'done') {
    setStatus(card.id, 'done')
  } else {
    store.persist()
  }
  convertOpen.value = false
  showToast(`已转化为资源卡${linkedDesc}`, {
    label: '查看资源卡',
    cb: () => emitOpenDrawer({ kind: 'res', id: newRes.id }),
  })
}
</script>

<template>
  <div class="ch-page" :class="{ 'side-collapsed': sidebarCollapsed }">
    <!-- 左侧边栏（与资源池全面同构） -->
    <aside
      v-show="!sidebarCollapsed"
      class="ch-side"
      :style="{ width: `${sidebarWidth}px` }"
      aria-label="好奇心筛选导航"
    >
      <div class="ch-side-scroll">
        <!-- 筛选视角 -->
        <div class="ch-side-group">
          <div class="ch-side-head">
            <span class="ch-side-title">筛选视角 · 悬停设默认</span>
            <span class="ch-side-total">{{ liveCurios.length }} 张</span>
          </div>
          <div
            v-for="v in viewItems"
            :key="v.id"
            class="ch-filter-row"
            :class="{ active: !activeTag && !activeTagPrefix && activeView === v.id }"
          >
            <button type="button" class="ch-filter-item" @click="selectView(v.id)">
              <span class="ch-filter-left">
                <span class="ch-filter-ico">{{ v.icon }}</span>
                <span class="ch-filter-name">{{ v.label }}</span>
                <span v-if="isDefaultGroup('view', v.id)" class="ch-default-badge">默认</span>
              </span>
              <span class="ch-count-num hide-on-hover">{{ viewCounts[v.id] }}</span>
            </button>
            <div class="ch-row-actions">
              <button
                type="button"
                class="ch-row-pin"
                :class="{ 'is-default': isDefaultGroup('view', v.id) }"
                @click.stop="setAsDefaultGroup('view', v.id)"
              >
                {{ isDefaultGroup('view', v.id) ? '★ 默认' : '设默认' }}
              </button>
            </div>
          </div>
        </div>

        <!-- 快捷聚焦 -->
        <div class="ch-side-group">
          <div class="ch-side-head">
            <span class="ch-side-title">重点关注</span>
          </div>
          <div class="ch-filter-row" :class="{ active: !activeTag && !activeTagPrefix && activeView === 'pinned' }">
            <button type="button" class="ch-filter-item" @click="selectView('pinned')">
              <span class="ch-filter-left">
                <span class="ch-filter-ico">★</span>
                <span class="ch-filter-name">已置顶</span>
              </span>
              <span class="ch-count-num">{{ viewCounts.pinned }}</span>
            </button>
          </div>
          <div class="ch-filter-row" :class="{ active: !activeTag && !activeTagPrefix && activeView === 'linked' }">
            <button type="button" class="ch-filter-item" @click="selectView('linked')">
              <span class="ch-filter-left">
                <span class="ch-filter-ico">◇</span>
                <span class="ch-filter-name">已挂支持资源</span>
              </span>
              <span class="ch-count-num">{{ viewCounts.linked }}</span>
            </button>
          </div>
        </div>

        <!-- 结构化标签树（与资源池同构） -->
        <div class="ch-side-group ch-side-tags-card">
          <div class="ch-side-head">
            <span class="ch-side-title">标签结构 · {{ sortedTagEntries.length }}</span>
            <button
              v-if="activeTag || activeTagPrefix || tagSearch"
              type="button"
              class="ch-side-action"
              @click="clearTagFilters"
            >
              重置
            </button>
          </div>
          <div class="ch-tag-search-wrap">
            <span class="ch-tag-search-ico" aria-hidden="true">⌕</span>
            <input
              v-model="tagSearch"
              type="text"
              class="ch-tag-search-input"
              placeholder="搜索标签类目或关键词…"
              aria-label="搜索好奇心标签"
            />
            <button
              v-if="tagSearch"
              type="button"
              class="ch-tag-search-clear"
              aria-label="清空搜索"
              @click="tagSearch = ''"
            >
              ×
            </button>
          </div>
          <div v-if="structuredTagGroups.length" class="ch-tag-tree">
            <div
              v-for="(grp, gIdx) in structuredTagGroups"
              :key="grp.key"
              class="ch-tag-branch"
              :class="{ open: isTagGroupOpen(grp.key, gIdx), active: activeTagPrefix === grp.key }"
            >
              <div class="ch-tag-branch-head">
                <button
                  type="button"
                  class="ch-tag-caret"
                  :aria-expanded="isTagGroupOpen(grp.key, gIdx)"
                  @click="toggleTagGroup(grp.key, gIdx)"
                >
                  {{ isTagGroupOpen(grp.key, gIdx) ? '▾' : '▸' }}
                </button>
                <button
                  type="button"
                  class="ch-tag-group-btn"
                  :class="{ active: activeTagPrefix === grp.key }"
                  @click="grp.isGeneral ? toggleTagGroup(grp.key, gIdx) : selectTagPrefix(grp)"
                >
                  <span class="ch-tag-group-name">{{ grp.label }}</span>
                  <span class="ch-tag-group-meta">{{ grp.children.length }}</span>
                </button>
              </div>
              <div v-if="isTagGroupOpen(grp.key, gIdx)" class="ch-tag-leaves">
                <button
                  v-for="leaf in grp.children"
                  :key="leaf.full"
                  type="button"
                  class="ch-tag-leaf"
                  :class="{ active: activeTag === leaf.full }"
                  @click="selectLeafTag(leaf.full)"
                >
                  <span class="ch-tag-leaf-label">#{{ leaf.label }}</span>
                  <span class="ch-tag-leaf-cnt">{{ leaf.count }}</span>
                </button>
              </div>
            </div>
          </div>
          <div v-else class="ch-tag-empty">
            {{ tagSearch ? '无匹配标签' : '暂无标签，可在详情页添加' }}
          </div>
        </div>
      </div>

      <!-- 左侧底部快捷操作 -->
      <div class="ch-side-foot">
        <button type="button" class="ch-foot-btn accent" @click="openLegacyCurioCapture">
          ＋ 采集好奇心
        </button>
        <button type="button" class="ch-foot-btn" :class="{ active: batchMode }" @click="toggleBatchMode">
          ☑ {{ batchMode ? '退出多选' : '批量多选' }}
        </button>
      </div>
      <div class="ch-side-resizer" @mousedown="onResizeStart" />
    </aside>

    <!-- 折叠把手 -->
    <button
      type="button"
      class="ch-collapse-btn"
      :title="sidebarCollapsed ? '展开左侧边栏' : '收起左侧边栏'"
      @click="toggleSidebar"
    >
      {{ sidebarCollapsed ? '›' : '‹' }}
    </button>

    <!-- 右侧主内容区 -->
    <main class="ch-main">
      <!-- 1. 顶部呼吸感焦点舱（与资源池视觉重心同构） -->
      <section v-if="topActiveCurios.length" class="ch-spotlight-dock" :class="{ collapsed: spotlightCollapsed }">
        <div class="ch-spotlight-head">
          <div class="ch-spotlight-tabs" role="tablist" aria-label="好奇心聚焦">
            <button
              type="button"
              role="tab"
              class="ch-spot-tab"
              :aria-selected="spotlightTab === 'active'"
              :class="{ active: spotlightTab === 'active' }"
              @click="spotlightTab = 'active'; spotlightCollapsed = false"
            >
              <span class="ch-spot-dot hot" />
              置顶与近期活跃 Top {{ topActiveCurios.length }}
            </button>
            <button
              v-if="readyToConvertCurios.length"
              type="button"
              role="tab"
              class="ch-spot-tab"
              :aria-selected="spotlightTab === 'convert'"
              :class="{ active: spotlightTab === 'convert' }"
              @click="spotlightTab = 'convert'; spotlightCollapsed = false"
            >
              <span class="ch-spot-dot ai" />
              待沉淀转化
              <span class="ch-spot-cnt">{{ readyToConvertCurios.length }}</span>
            </button>
          </div>
          <div class="ch-spotlight-right">
            <span v-if="!spotlightCollapsed" class="ch-spotlight-hint">
              {{ spotlightTab === 'active' ? '单击看详情 · 悬停一键转化为资源卡' : '已深入探索或挂载支持资源的优先条目' }}
            </span>
            <button type="button" class="ch-mini-btn" @click="spotlightCollapsed = !spotlightCollapsed">
              {{ spotlightCollapsed ? '展开' : '收起' }}
            </button>
          </div>
        </div>

        <div v-if="!spotlightCollapsed && spotlightTab === 'active'" class="ch-top10-grid">
          <div
            v-for="(c, idx) in topActiveCurios"
            :key="c.id"
            class="ch-top10-item"
            role="button"
            tabindex="0"
            @click="openDetail(c)"
            @keydown.enter.self="openDetail(c)"
          >
            <span class="ch-top10-rank" :class="{ top3: idx < 3 || c.pinned }">{{ c.pinned ? '★' : idx + 1 }}</span>
            <span class="ch-top10-title">{{ firstLineOf(c.question) }}</span>
            <span class="ch-top10-meta">{{ CURIOSITY_STATUS[c.status as CuriStatus]?.label || '待探索' }}</span>
            <button
              type="button"
              class="ch-top10-act"
              title="转化为资源卡或入策展台"
              @click.stop="openConvertModal(c)"
            >
              转化
            </button>
          </div>
        </div>

        <div v-if="!spotlightCollapsed && spotlightTab === 'convert'" class="ch-rec-grid">
          <div
            v-for="c in readyToConvertCurios"
            :key="c.id"
            class="ch-rec-card"
            role="button"
            tabindex="0"
            @click="openDetail(c)"
            @keydown.enter.self="openDetail(c)"
          >
            <div class="ch-rec-top">
              <div class="ch-rec-name">{{ firstLineOf(c.question) }}</div>
              <span class="ch-rec-badge">
                {{ supportCountMap.get(c.id) ? `${supportCountMap.get(c.id)} 张支持资源` : CURIOSITY_STATUS[c.status as CuriStatus]?.label }}
              </span>
            </div>
            <div class="ch-rec-tip">
              {{ restBodyOf(c.question) || (c.tags?.length ? c.tags.map(t => '#' + t).join(' ') : '点击进入详情补充求证笔记，或直接转化为资源卡') }}
            </div>
            <div class="ch-rec-foot">
              <span>{{ fmtShortDate(c.updatedAt || c.createdAt) }}</span>
              <button type="button" class="ch-mini-btn accent" @click.stop="openConvertModal(c)">✦ 一键转化</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. 主好奇心池（默认时间轴 + 4/5/6 卡，无右上角冗余采集按钮） -->
      <section class="ch-library">
        <div class="ch-lib-head">
          <div class="ch-lib-heading">
            <h2>{{ currentGroupTitle }}</h2>
            <button
              type="button"
              class="ch-default-pill"
              :class="{ active: isCurrentDefault }"
              @click="setCurrentAsDefault"
            >
              {{ isCurrentDefault ? '★ 当前默认组' : '设为默认' }}
            </button>
            <span class="ch-lib-meta">
              {{ filteredCurios.length }} 张 · 已求证 {{ viewCounts.done }}/{{ liveCurios.length }}
            </span>
          </div>
          <div class="ch-lib-head-right">
            <span class="ch-hint">单击看详情与 AI 自动关联 · 点状态徽章快速流转 · 快捷键采集</span>
          </div>
        </div>

        <!-- 批量操作栏 -->
        <div v-if="batchMode" class="ch-batch-bar">
          <button type="button" class="ch-mini-btn" @click="selectAllFiltered">
            {{ selectedIds.size === filteredCurios.length && filteredCurios.length ? '取消全选' : '全选当前' }}
          </button>
          <span class="ch-batch-info">已选 {{ selectedIds.size }} 张</span>
          <button type="button" class="ch-mini-btn" :disabled="!selectedIds.size" @click="batchSetStatus('doing')">设为探索中</button>
          <button type="button" class="ch-mini-btn" :disabled="!selectedIds.size" @click="batchSetStatus('done')">设为已求证</button>
          <button type="button" class="ch-mini-btn danger" :disabled="!selectedIds.size" @click="batchDelete">移入回收站</button>
        </div>

        <!-- 工具栏（与资源池对齐） -->
        <div class="ch-toolbar">
          <div class="ch-toolbar-left">
            <div class="ch-search-box">
              <span class="ch-search-icon">⌕</span>
              <input
                v-model="search"
                type="text"
                class="ch-search-input"
                placeholder="搜索问题、思考内容、来源或标签…"
              />
            </div>
            <button type="button" class="ch-chip-btn" :class="{ active: filterRecent7 }" @click="filterRecent7 = !filterRecent7">
              近七日
            </button>
            <button type="button" class="ch-chip-btn" :class="{ active: filterUntagged }" @click="filterUntagged = !filterUntagged">
              未打标
            </button>
            <button type="button" class="ch-chip-btn" :class="{ active: filterWithSource }" @click="filterWithSource = !filterWithSource">
              有来源
            </button>
          </div>
          <div class="ch-toolbar-right">
            <select v-model="sortBy" class="ch-select-sm" aria-label="排序方式">
              <option value="newest">最新采集</option>
              <option value="updated">最近更新</option>
              <option value="pinned">置顶优先</option>
              <option value="supports">支持资源最多</option>
            </select>
            <div v-if="viewMode !== 'list'" class="ch-seg" aria-label="每行卡片数">
              <span class="ch-seg-label">每行</span>
              <button
                v-for="n in [4, 5, 6]"
                :key="n"
                type="button"
                class="ch-seg-btn"
                :class="{ active: gridCols === n }"
                @click="setGridCols(n)"
              >
                {{ n }} 卡
              </button>
            </div>
            <div class="ch-seg" aria-label="视图切换">
              <button type="button" class="ch-seg-btn" :class="{ active: viewMode === 'list' }" @click="setViewMode('list')">列表</button>
              <button type="button" class="ch-seg-btn" :class="{ active: viewMode === 'card' }" @click="setViewMode('card')">卡片</button>
              <button type="button" class="ch-seg-btn" :class="{ active: viewMode === 'timeline' }" @click="setViewMode('timeline')">时间轴</button>
            </div>
          </div>
        </div>

        <!-- 空态 -->
        <div v-if="!filteredCurios.length" class="ch-empty">
          当前筛选条件下暂无好奇心卡，可清除筛选或使用快捷键快速捕捉灵感。
        </div>

        <!-- 时间轴视图（默认） -->
        <div v-else-if="viewMode === 'timeline'" class="ch-timeline">
          <div v-for="grp in timelineGroups" :key="grp.dayKey" class="ch-tl-group">
            <div class="ch-tl-date">
              <strong>{{ grp.dayLabel }}</strong>
              <span>{{ grp.items.length }} 张好奇心</span>
            </div>
            <div class="ch-card-grid" :style="{ '--ch-cols': gridCols }">
              <article
                v-for="c in grp.items"
                :key="c.id"
                class="ch-card"
                role="button"
                tabindex="0"
                :class="{ selected: selectedIds.has(c.id) }"
                @click="openDetail(c)"
                @keydown.enter.self="openDetail(c)"
              >
                <div class="ch-card-top">
                  <button
                    type="button"
                    class="ch-st-pill"
                    :class="`st-${c.status}`"
                    title="点击切换状态"
                    @click.stop="cycleStatus(c)"
                  >
                    {{ CURIOSITY_STATUS[c.status as CuriStatus]?.icon }}
                    {{ CURIOSITY_STATUS[c.status as CuriStatus]?.label }}
                  </button>
                  <div class="ch-card-ops">
                    <button
                      type="button"
                      class="ch-card-act"
                      :class="{ active: c.pinned }"
                      :title="c.pinned ? '取消置顶' : '置顶'"
                      @click.stop="togglePinCard(c)"
                    >
                      {{ c.pinned ? '★' : '☆' }}
                    </button>
                    <button
                      type="button"
                      class="ch-card-act convert"
                      title="转化为资源卡或入策展台"
                      @click.stop="openConvertModal(c)"
                    >
                      转化
                    </button>
                  </div>
                </div>
                <h3 class="ch-card-title">{{ firstLineOf(c.question) }}</h3>
                <p v-if="restBodyOf(c.question)" class="ch-card-desc">{{ restBodyOf(c.question) }}</p>
                <div class="ch-card-tags">
                  <span v-for="t in (c.tags || []).slice(0, 3)" :key="t" class="ch-tag">#{{ t }}</span>
                  <span v-if="!(c.tags || []).length" class="ch-tag muted">未打标</span>
                </div>
                <div class="ch-card-foot">
                  <span class="ch-card-domain">{{ domainOf(c.sourceUrl) || '随手记录' }}</span>
                  <span class="ch-card-sup" :class="{ has: (supportCountMap.get(c.id) || 0) > 0 }">
                    支持 {{ supportCountMap.get(c.id) || 0 }}
                  </span>
                </div>
              </article>
            </div>
          </div>
        </div>

        <!-- 卡片视图 -->
        <div v-else-if="viewMode === 'card'" class="ch-card-grid" :style="{ '--ch-cols': gridCols }">
          <article
            v-for="c in filteredCurios"
            :key="c.id"
            class="ch-card"
            role="button"
            tabindex="0"
            :class="{ selected: selectedIds.has(c.id) }"
            @click="openDetail(c)"
            @keydown.enter.self="openDetail(c)"
          >
            <div class="ch-card-top">
              <button
                type="button"
                class="ch-st-pill"
                :class="`st-${c.status}`"
                title="点击切换状态"
                @click.stop="cycleStatus(c)"
              >
                {{ CURIOSITY_STATUS[c.status as CuriStatus]?.icon }}
                {{ CURIOSITY_STATUS[c.status as CuriStatus]?.label }}
              </button>
              <div class="ch-card-ops">
                <button
                  type="button"
                  class="ch-card-act"
                  :class="{ active: c.pinned }"
                  @click.stop="togglePinCard(c)"
                >
                  {{ c.pinned ? '★' : '☆' }}
                </button>
                <button type="button" class="ch-card-act convert" @click.stop="openConvertModal(c)">转化</button>
              </div>
            </div>
            <h3 class="ch-card-title">{{ firstLineOf(c.question) }}</h3>
            <p v-if="restBodyOf(c.question)" class="ch-card-desc">{{ restBodyOf(c.question) }}</p>
            <div class="ch-card-tags">
              <span v-for="t in (c.tags || []).slice(0, 3)" :key="t" class="ch-tag">#{{ t }}</span>
              <span v-if="!(c.tags || []).length" class="ch-tag muted">未打标</span>
            </div>
            <div class="ch-card-foot">
              <span class="ch-card-domain">{{ domainOf(c.sourceUrl) || fmtShortDate(c.createdAt) }}</span>
              <span class="ch-card-sup" :class="{ has: (supportCountMap.get(c.id) || 0) > 0 }">
                支持 {{ supportCountMap.get(c.id) || 0 }}
              </span>
            </div>
          </article>
        </div>

        <!-- 列表视图 -->
        <div v-else class="ch-list">
          <div
            v-for="c in filteredCurios"
            :key="c.id"
            class="ch-list-row"
            role="button"
            tabindex="0"
            :class="{ selected: selectedIds.has(c.id) }"
            @click="openDetail(c)"
            @keydown.enter.self="openDetail(c)"
          >
            <button
              type="button"
              class="ch-st-pill"
              :class="`st-${c.status}`"
              @click.stop="cycleStatus(c)"
            >
              {{ CURIOSITY_STATUS[c.status as CuriStatus]?.label }}
            </button>
            <span v-if="c.pinned" class="ch-pin-mark">★</span>
            <span class="ch-list-title">{{ firstLineOf(c.question) }}</span>
            <span class="ch-list-tags">
              <span v-for="t in (c.tags || []).slice(0, 2)" :key="t" class="ch-tag">#{{ t }}</span>
            </span>
            <span class="ch-list-sup">支持 {{ supportCountMap.get(c.id) || 0 }}</span>
            <span class="ch-list-date">{{ fmtShortDate(c.createdAt) }}</span>
            <button type="button" class="ch-mini-btn" @click.stop="openConvertModal(c)">转化</button>
          </div>
        </div>
      </section>
    </main>

    <!-- 转化弹窗 -->
    <Modal :open="convertOpen" title="转化好奇心卡" width="min(520px, 92vw)" @close="convertOpen = false">
      <template #title><Icon name="spark" :size="15" /> 沉淀与转化</template>
      <div v-if="convertTarget" class="ch-conv-body">
        <div class="ch-conv-preview">{{ convertTarget.question }}</div>
        <div class="ch-conv-group">
          <label class="ch-conv-label">可选：同时关联到策展台节点</label>
          <select v-model="selectedWsId" class="ch-select">
            <option value="">暂不关联策展台</option>
            <option v-for="ws in workspaces" :key="ws.id" :value="ws.id">{{ wsDisplayNameOf(ws) }}</option>
          </select>
          <select v-if="selectedWsId && targetNodes.length" v-model="selectedNodeId" class="ch-select">
            <option value="">挂到策展台默认区</option>
            <option v-for="n in targetNodes" :key="n.id" :value="n.id">{{ n.name }}</option>
          </select>
        </div>
        <div class="ch-conv-actions">
          <button type="button" class="ch-mini-btn" @click="convertOpen = false">取消</button>
          <button type="button" class="ch-mini-btn" @click="convertToResource(convertTarget, false)">仅转为资源卡</button>
          <button
            type="button"
            class="ch-primary-btn"
            :disabled="!selectedWsId"
            @click="convertToResource(convertTarget, true)"
          >
            转资源卡并入策展台
          </button>
        </div>
      </div>
    </Modal>
  </div>
</template>

<style scoped>
.ch-page {
  display: flex;
  min-height: calc(100vh - var(--nav-h, 54px));
  background: var(--bg);
  position: relative;
}

/* 左侧边栏 */
.ch-side {
  position: sticky;
  top: var(--nav-h, 54px);
  height: calc(100vh - var(--nav-h, 54px));
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-right: 1px solid var(--border);
  position: sticky;
}
.ch-side-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ch-side-group {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 9px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ch-side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 6px;
}
.ch-side-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-3);
}
.ch-side-total {
  font-size: 11.5px;
  color: var(--text-3);
}
.ch-side-action {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.ch-filter-row {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: 9px;
}
.ch-filter-row.active .ch-filter-item {
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.ch-filter-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 9px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background var(--dur-fast), color var(--dur-fast);
}
.ch-filter-item:hover {
  background: var(--surface);
  color: var(--text);
}
.ch-filter-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.ch-filter-ico {
  font-size: 12.5px;
  flex-shrink: 0;
}
.ch-filter-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ch-default-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 99px;
  background: var(--surface);
  color: var(--text-3);
  border: 1px solid var(--border);
}
.ch-count-num {
  font-size: 11.5px;
  color: var(--text-3);
}
.ch-row-actions {
  position: absolute;
  right: 6px;
  display: flex;
  gap: 4px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-fast);
}
.ch-filter-row:hover .ch-row-actions {
  opacity: 1;
  pointer-events: auto;
}
.ch-filter-row:hover .hide-on-hover {
  opacity: 0;
}
.ch-row-pin {
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: 11px;
  cursor: pointer;
}
.ch-row-pin.is-default,
.ch-row-pin:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
  background: var(--accent-light);
}

/* 标签树 */
.ch-tag-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
  margin: 2px 2px 6px;
}
.ch-tag-search-ico {
  position: absolute;
  left: 9px;
  color: var(--text-3);
  font-size: 12px;
}
.ch-tag-search-input {
  width: 100%;
  height: 30px;
  padding: 0 24px 0 26px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.ch-tag-search-input:focus {
  border-color: var(--accent);
}
.ch-tag-search-clear {
  position: absolute;
  right: 6px;
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.ch-tag-tree {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ch-tag-branch-head {
  display: flex;
  align-items: center;
  gap: 2px;
}
.ch-tag-caret {
  width: 20px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.ch-tag-group-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 7px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.2px;
  font-weight: 600;
  cursor: pointer;
}
.ch-tag-group-btn:hover,
.ch-tag-group-btn.active {
  background: var(--accent-light);
  color: var(--accent-ink);
}
.ch-tag-group-meta {
  font-size: 11px;
  color: var(--text-3);
}
.ch-tag-leaves {
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
}
.ch-tag-leaf {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ch-tag-leaf:hover,
.ch-tag-leaf.active {
  background: var(--accent-light);
  color: var(--accent-ink);
}
.ch-tag-leaf-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ch-tag-leaf-cnt {
  font-size: 11px;
  color: var(--text-3);
}
.ch-tag-empty {
  padding: 10px 6px;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}

.ch-side-foot {
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.ch-foot-btn {
  height: 34px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ch-foot-btn.accent,
.ch-foot-btn.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.ch-side-resizer {
  position: absolute;
  top: 0;
  right: -3px;
  width: 6px;
  height: 100%;
  cursor: col-resize;
}
.ch-collapse-btn {
  position: fixed;
  left: 0;
  top: 50%;
  z-index: 10;
  width: 18px;
  height: 44px;
  border: 1px solid var(--border);
  border-left: none;
  border-radius: 0 8px 8px 0;
  background: var(--surface);
  color: var(--text-3);
  cursor: pointer;
}

/* 右侧主区 */
.ch-main {
  flex: 1;
  min-width: 0;
  padding: 20px 26px 36px;
  display: flex;
  flex-direction: column;
  gap: 22px;
}

/* 顶部焦点舱（与资源池保持一致的大气呼吸感） */
.ch-spotlight-dock {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--accent-light) 34%, var(--surface)) 0%,
    var(--surface) 64%
  );
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
  border-radius: 16px;
  padding: 20px 24px 22px;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ch-spotlight-dock.collapsed {
  padding: 12px 20px;
  gap: 0;
}
.ch-spotlight-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.ch-spotlight-tabs {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.ch-spot-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s, color 0.14s, border-color 0.14s;
}
.ch-spot-tab.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.ch-spot-dot { width: 7px; height: 7px; border-radius: 50%; }
.ch-spot-dot.hot { background: #f59e0b; }
.ch-spot-dot.ai { background: var(--accent); }
.ch-spot-cnt { font-size: 11.5px; opacity: 0.88; }
.ch-spotlight-right { display: inline-flex; align-items: center; gap: 10px; }
.ch-spotlight-hint { font-size: 12px; color: var(--text-3); }

.ch-top10-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px 14px;
}
.ch-top10-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding: 11px 14px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
  cursor: pointer;
  transition: transform var(--dur-fast), background var(--dur-fast), border-color var(--dur-fast), box-shadow var(--dur-fast);
  min-width: 0;
}
.ch-top10-item:hover {
  background: var(--surface);
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
.ch-top10-rank {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.ch-top10-rank.top3 {
  background: var(--accent);
  border-color: transparent;
  color: var(--on-accent);
}
.ch-top10-title {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ch-top10-meta {
  font-size: 11.5px;
  color: var(--text-3);
  flex-shrink: 0;
}
.ch-top10-act {
  position: absolute;
  right: 10px;
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  font-size: 12px;
  background: var(--surface);
  color: var(--accent-ink);
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  opacity: 0;
  pointer-events: none;
  cursor: pointer;
}
.ch-top10-item:hover .ch-top10-act { opacity: 1; pointer-events: auto; }
.ch-top10-item:hover .ch-top10-meta { opacity: 0; }

.ch-rec-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.ch-rec-card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px;
  min-height: 112px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  transition: transform var(--dur-fast), border-color var(--dur-fast), background var(--dur-fast), box-shadow var(--dur-fast);
}
.ch-rec-card:hover {
  background: var(--surface);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-strong));
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
.ch-rec-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ch-rec-name { font-size: 14px; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.ch-rec-badge { font-size: 11.5px; color: var(--accent-ink); background: var(--accent-light); padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
.ch-rec-tip { font-size: 12.8px; color: var(--text-2); line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; padding-left: 10px; border-left: 2.5px solid var(--accent); }
.ch-rec-foot { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--text-3); }

/* 主好奇心池 */
.ch-library {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 20px 24px 26px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ch-lib-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
}
.ch-lib-heading { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ch-lib-heading h2 { margin: 0; font-size: 18px; color: var(--text); }
.ch-default-pill {
  height: 26px;
  padding: 0 10px;
  border-radius: 99px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.ch-default-pill.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.ch-lib-meta { font-size: 12.5px; color: var(--text-3); }
.ch-hint { font-size: 12px; color: var(--text-3); }

.ch-batch-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.ch-batch-info { font-size: 12.5px; font-weight: 600; color: var(--text); margin-right: auto; }

.ch-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.ch-toolbar-left,
.ch-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ch-search-box {
  position: relative;
  display: flex;
  align-items: center;
}
.ch-search-icon { position: absolute; left: 10px; color: var(--text-3); font-size: 13px; }
.ch-search-input {
  width: 260px;
  height: 34px;
  padding: 0 12px 0 30px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  outline: none;
}
.ch-search-input:focus { border-color: var(--accent); background: var(--surface); }
.ch-chip-btn {
  height: 32px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12.2px;
  cursor: pointer;
}
.ch-chip-btn.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.ch-select-sm {
  height: 32px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.2px;
}
.ch-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  gap: 2px;
}
.ch-seg-label { font-size: 11.5px; color: var(--text-3); padding: 0 6px; }
.ch-seg-btn {
  height: 28px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ch-seg-btn.active {
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
  box-shadow: var(--shadow-xs, 0 1px 2px rgba(0, 0, 0, 0.06));
}

/* 时间轴与卡片网格 */
.ch-timeline { display: flex; flex-direction: column; gap: 22px; }
.ch-tl-group {
  position: relative;
  display: grid;
  grid-template-columns: 92px 1fr;
  gap: 16px;
  padding-left: 16px;
  border-left: 2px solid color-mix(in srgb, var(--accent) 24%, var(--border));
  content-visibility: auto;
  contain-intrinsic-size: auto 240px;
}
.ch-tl-group::before {
  content: "";
  position: absolute;
  left: -6px;
  top: 5px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 3px var(--surface);
}
.ch-tl-date {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: 2px;
}
.ch-tl-date strong { font-size: 14px; color: var(--text); }
.ch-tl-date span { font-size: 11.5px; color: var(--text-3); }

.ch-card-grid {
  display: grid;
  grid-template-columns: repeat(var(--ch-cols, 4), minmax(0, 1fr));
  gap: 12px;
}
.ch-card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast), transform var(--dur-fast), box-shadow var(--dur-fast);
}
.ch-card:hover {
  background: var(--surface);
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
.ch-card.selected {
  border-color: var(--accent);
  background: var(--accent-light);
}
.ch-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ch-st-pill {
  height: 22px;
  padding: 0 8px;
  border-radius: 99px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.ch-st-pill.st-doing { color: var(--accent-ink); border-color: color-mix(in srgb, var(--accent) 40%, transparent); background: var(--accent-light); }
.ch-st-pill.st-done { color: var(--ok, #16a34a); border-color: color-mix(in srgb, var(--ok, #16a34a) 35%, transparent); }
.ch-card-ops { display: flex; gap: 4px; opacity: 0; transition: opacity var(--dur-fast); }
.ch-card:hover .ch-card-ops { opacity: 1; }
.ch-card-act {
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: 11px;
  cursor: pointer;
}
.ch-card-act.active,
.ch-card-act.convert:hover {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.ch-card-title {
  margin: 0;
  font-size: 13.8px;
  font-weight: 600;
  color: var(--text);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ch-card-desc {
  margin: 0;
  font-size: 12.2px;
  color: var(--text-2);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ch-card-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
.ch-tag {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-2);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ch-tag.muted { color: var(--text-3); border-style: dashed; }
.ch-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-3);
  padding-top: 6px;
  border-top: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
}
.ch-card-sup.has { color: var(--accent-ink); font-weight: 600; }

/* 列表视图 */
.ch-list { display: flex; flex-direction: column; gap: 6px; }
.ch-list-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  cursor: pointer;
}
.ch-list-row:hover { background: var(--surface); border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
.ch-pin-mark { color: #f59e0b; font-size: 12px; }
.ch-list-title { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ch-list-tags { display: flex; gap: 5px; }
.ch-list-sup, .ch-list-date { font-size: 12px; color: var(--text-3); white-space: nowrap; }

.ch-empty {
  padding: 44px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--text-3);
}

.ch-mini-btn {
  height: 28px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ch-mini-btn:hover { border-color: var(--accent); color: var(--accent-ink); }
.ch-mini-btn.accent { background: var(--accent-light); color: var(--accent-ink); border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
.ch-mini-btn.danger { color: var(--danger); border-color: var(--danger-border); }
.ch-primary-btn {
  height: 32px;
  padding: 0 14px;
  border-radius: 8px;
  border: none;
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.ch-primary-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* 转化弹窗 */
.ch-conv-body { display: flex; flex-direction: column; gap: 14px; }
.ch-conv-preview {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 13px;
  line-height: 1.55;
  color: var(--text);
  white-space: pre-wrap;
  max-height: 160px;
  overflow-y: auto;
}
.ch-conv-group { display: flex; flex-direction: column; gap: 8px; }
.ch-conv-label { font-size: 12.5px; font-weight: 600; color: var(--text-2); }
.ch-select {
  height: 36px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}
.ch-conv-actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 1280px) {
  .ch-top10-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ch-card-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .ch-top10-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ch-rec-grid { grid-template-columns: 1fr; }
  .ch-tl-group { grid-template-columns: 1fr; }
  .ch-card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
