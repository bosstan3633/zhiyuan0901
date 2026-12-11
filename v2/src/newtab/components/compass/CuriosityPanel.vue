<script setup lang="ts">
import Icon from '@/shared/components/Icon.vue'
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, onActivated, onDeactivated, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCuriosity, type CuriStatus } from '../../stores/curiosity'
// R129-B5：链接协议白名单与打开通道全站唯一实现
import { toOpenableRawLink, openExternalLink } from '@/shared/utils/link'
import { useAppStore } from '../../stores/app'
import type { CuriosityCard, AssetMeta, FieldDef, ResourceCard, CurioSupportLink } from '@/shared/models'
import ModuleCard from '@/shared/components/ModuleCard.vue'
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
/* V4.9.3 · 好奇心卡挂资源：只写 curioSupportLinks 独立关系表，不给好奇心卡本体加字段
   （卡间零挂载红线）。索引与增删走 supportLinks 单一真源，不在组件里另写一套过滤。 */
import { addCurioSupportLink, removeCurioSupportLink } from '@/shared/utils/supportLinks'
// R113-N2：LifecyclePanel / useLifecycle 移除——生命周期入口收敛到 设置→总览
import { showToast } from '@/shared/components/toast'
import TagPicker from '@/shared/components/TagPicker.vue'
import AssetManager from '@/shared/components/AssetManager.vue'
import AssetBadge from '@/shared/components/AssetBadge.vue'
import MaturityBadge from '@/shared/components/MaturityBadge.vue'
import { curioMaturity } from '@/shared/utils/maturity'
import { emitOpenDrawer } from '@/shared/utils/bus'
// R117（04-61 C3）：当日新增角标（自然日口径）——列表 / 看板两视图同一枚
import NewBadge from '@/shared/components/NewBadge.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import ContextMenu from '@/shared/components/ContextMenu.vue'
import { useBatchSelect, addTagToCards } from '../../composables/useBatchSelect'
import DeckBatchBar from './DeckBatchBar.vue'
import DeckControls from './DeckControls.vue'
import { saveUIPrefs } from '@/shared/storage/repository'
import { useTaHeight } from '@/shared/utils/taHeight'
import { onOpenDrawer, consumePendingDrawer } from '@/shared/utils/bus'
import { recordCardOpen } from '@/shared/storage/stats'
import ArmDeleteButton from '@/shared/components/ArmDeleteButton.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import { AiDrawer } from '../lazyAiDrawer'
import type { AiJob } from '@/shared/ai/job'
import {
  archivedHintCount as archivedHintCountOf,
  curioExtValue,
  filterCuriosities,
  flattenProjectOptions,
  groupCuriosities,
  isCurioFieldVisible,
  kanbanColumnsOf,
  shortDate,
  shortSource,
  statusCountsOf,
  visibleCurioExtFields,
} from './curiosityPanelCore'
const { curiosities, STATUS_MAP, update, setStatus, remove } = useCuriosity()
const store = useAppStore()
const d = computed(() => store.data!)
const route = useRoute()
const router = useRouter()

type DetailsHost = 'home' | 'settings' | 'deck' | 'global'

const props = withDefaults(defineProps<{
  /** 独立二级页：隐藏新建入口（本面板本来无新建），空态主行动改为清空筛选。 */
  secondaryMode?: boolean
  /** 设置页等旁路宿主只借用详情抽屉，不渲染整块好奇心卡列表。 */
  detailsOnly?: boolean
  /** 详情抽屉宿主：KeepAlive 下多个宿主同时在线，只有当前路由对应的那一个消费 onOpenDrawer。 */
  detailsHost?: DetailsHost
}>(), { secondaryMode: false, detailsOnly: false })
const emit = defineEmits<{ closed: [] }>()

/** V4.7.1 F1：未显式传值时的兼容推断——二级池归 deck，其余 details-only 归 home。 */
const resolvedDetailsHost = computed<DetailsHost>(() =>
  props.detailsHost || (props.secondaryMode ? 'deck' : 'home')
)
/** onActivated/onDeactivated 只作辅助标记；最终能否消费 bus 由下方路由判定。 */
const hostActive = ref(true)
onActivated(() => { hostActive.value = true })
onDeactivated(() => { hostActive.value = false })
function detailsHostRouteMatches(): boolean {
  const host = resolvedDetailsHost.value
  if (host === 'global') return route.name !== 'settings' && !route.path.startsWith('/deck')
  if (host === 'settings') return route.name === 'settings'
  if (host === 'deck') return route.path.startsWith('/deck')
  return route.name === 'home'
}
function canConsumeCurioDrawer(): boolean {
  if (resolvedDetailsHost.value === 'global') return detailsHostRouteMatches()
  return hostActive.value && detailsHostRouteMatches()
}

const searchQuery = ref('')
const freshMode = ref(false)
const rootEl = ref<HTMLElement | null>(null)

// 高亮定位（B4：搜索好奇卡结果跳转；R51：声明顺序修复——viewMode/statusFilter 须先于 immediate watcher）
const highlightId = ref<string | null>(null)
const viewMode = ref<'list' | 'kanban'>(store.ui?.curioViewMode === 'kanban' ? 'kanban' : 'list')
function setViewMode(next: 'list' | 'kanban'): void {
  freshMode.value = false
  viewMode.value = next
  if (store.ui) store.ui.curioViewMode = next
  saveUIPrefs({ curioViewMode: next })
}
/** V4.8.4：好奇心只保留列表与看板；旧 card / timeline 偏好回落列表。 */
const CURIO_VIEWS = [{ id: 'list', label: '列表', title: '列表视图' }, { id: 'kanban', label: '▥ 看板', title: '看板视图' }]
const curioFilters = computed(() => [
  { id: 'all', label: '全部', count: statusCounts.value.all || 0 },
  ...Object.entries(STATUS_MAP).map(([key, v]) => ({ id: key, label: `${v.icon} ${v.label}`, count: statusCounts.value[key] || 0 }))
])
const statusFilter = ref<CuriStatus | 'all'>('all')
watch(() => route.query.hl, (hl) => {
  if (!hl || typeof hl !== 'string') return
  // R117（04-61 B）：按 `?hk=` 认领——调度台首页同页还有任务卡消费者（认领 'task'），
  // 不认领时直接让路；只有真正滚到目标才清 query，避免把另一个消费者要用的 hl 清掉。
  const hk = typeof route.query.hk === 'string' ? route.query.hk : ''
  if (hk && hk !== 'curio') return
  highlightId.value = hl
  statusFilter.value = 'all'
  setTimeout(() => {
    const el = document.querySelector(`[data-czid="${hl}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setTimeout(() => { highlightId.value = null }, 2000)
      router.replace({ path: route.path })
    } else if (hk === 'curio') {
      router.replace({ path: route.path })
    }
  }, 350)
}, { immediate: true })

// 第卅六轮 REQ-039：搜索浮层单击 → 好奇心卡高亮
onMounted(() => {
  if (props.detailsOnly && resolvedDetailsHost.value === 'global' && canConsumeCurioDrawer()) {
    const pending = consumePendingDrawer('curio')
    if (pending) openDetail(pending.id)
  }
  const off = onOpenDrawer((p) => {
    if (p.kind === 'curio') {
      if (!canConsumeCurioDrawer()) return
      if (props.detailsOnly) {
        openDetail(p.id)
        return
      }
      highlightId.value = p.id
      setTimeout(() => document.querySelector(`[data-czid="${p.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
      setTimeout(() => { highlightId.value = (highlightId.value === p.id ? null : highlightId.value) }, 2000)
    }
  })
  onUnmounted(() => { off() })
})

// 第卅二轮 REQ-007：好奇心时间排序方向（默认倒序=新捕获在前）+ 偏好本地记忆（UIPrefs.sortPrefs.curio）
const sortDir = ref<'asc' | 'desc'>((store.ui?.sortPrefs?.curio?.dir === 'asc') ? 'asc' : 'desc')
watch(sortDir, () => {
  if (freshMode.value) return
  const sp = { ...(store.ui?.sortPrefs || {}), curio: { by: 'createdAt', dir: sortDir.value } }
  if (store.ui) store.ui.sortPrefs = sp
  saveUIPrefs({ sortPrefs: sp })
})
function toggleSortDir() {
  freshMode.value = false
  sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc'
}

/** 置顶优先分组：markRank 分区（置顶 > 星标 > 普通）不变；
 *  第卅五轮 REQ-035：组内 sortOrder 优先、未拖拽的卡（无 sortOrder）回退捕获时间方向排序
 *  —— 拖拽写入的自定义顺序不再被时间排序覆盖 */
const filtered = computed(() => {
  return filterCuriosities(curiosities.value, statusFilter.value, searchQuery.value, sortDir.value, freshMode.value)
})
/** R110-LC（T3）：当前筛选口径下的归档卡数——底部降级提示（≥1 才显示） */
const archivedHintCount = computed(() => archivedHintCountOf(curiosities.value, statusFilter.value))

// R113-N2：生命周期入口收敛到 设置→总览（原 R110-LC 面板接线移除）
const pinnedCount = computed(() => filtered.value.filter(c => c.pinned).length)

/* ★W17-C05（2026-10-20 用户拍板）：两段文字标签升级为可折叠组头——
 * 组 = 已置顶 / 全部好奇心（数据源仍是 pinnedCount 分区），折叠状态只存在组件内、不持久化。 */
const curioGroups = computed(() => {
  return groupCuriosities(filtered.value, freshMode.value)
})
const collapsedGroups = ref<Set<string>>(new Set())
const allGroupsCollapsed = computed(() => curioGroups.value.length > 0 && curioGroups.value.every(g => collapsedGroups.value.has(g.id)))
/** 全局开关文案：任一组展开时给「全部折叠」，全收起时给「全部展开」 */
const allGroupsLabel = computed(() => allGroupsCollapsed.value ? '▾ 全部展开' : '▸ 全部折叠')
function isGroupCollapsed(id: string): boolean { return collapsedGroups.value.has(id) }
function toggleGroupCollapsed(id: string): void {
  const next = new Set(collapsedGroups.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsedGroups.value = next
}
function toggleAllGroups(): void {
  collapsedGroups.value = allGroupsCollapsed.value ? new Set() : new Set(curioGroups.value.map(g => g.id))
}

const statusCounts = computed(() => {
  return statusCountsOf(curiosities.value)
})
function clearCurioFilter(): void {
  statusFilter.value = 'all'
  searchQuery.value = ''
}

const kanbanCols = computed(() => {
  return kanbanColumnsOf(curiosities.value, STATUS_MAP)
})

const detailId = ref<string | null>(null)
// R48 详情重设计：状态下拉 chip（头部一枚，替代四个大按钮）
const curioStatusMenuOpen = ref(false)
/** 第卅三轮 REQ-024：详情文本框高度（默认 180px，拖拽记忆） */
const { taH: detailH, startTaResize: startDetailResize } = useTaHeight('curio-detail', store.ui)
const detailItem = computed(() => curiosities.value.find(c => c.id === detailId.value) || null)

/* V4.9.3 · 好奇心卡挂资源。
   `curioSupportLinks` 早就有完整的增删索引、云同步与去重收口，却**零 UI** ——
   好奇心卡挂不了资源，「好奇 → 求证」这一环在界面上是断的。
   独立关系表不动卡本体（卡间零挂载红线）：这里只写关系，不给好奇心卡加字段。 */
const supportPickerOpen = ref(false)
const supportQuery = ref('')
const curioSupportRows = computed(() => {
  const item = detailItem.value
  if (!item) return [] as { link: CurioSupportLink; resource: ResourceCard }[]
  return (d.value.curioSupportLinks || [])
    .filter(l => l.curioId === item.id)
    .map(link => ({ link, resource: (d.value.resources || []).find(r => r.id === link.resourceId && !r.deletedAt) }))
    .filter((x): x is { link: CurioSupportLink; resource: ResourceCard } => !!x.resource)
})
const supportCandidates = computed(() => {
  const item = detailItem.value
  if (!item) return [] as ResourceCard[]
  const linked = new Set((d.value.curioSupportLinks || []).filter(l => l.curioId === item.id).map(l => l.resourceId))
  const q = supportQuery.value.trim().toLowerCase()
  return (d.value.resources || [])
    .filter(r => !r.deletedAt && !linked.has(r.id))
    .filter(r => !q || r.title.toLowerCase().includes(q) || (r.tags || []).some(t => t.toLowerCase().includes(q)))
    .slice(0, 50)
})
function addCurioSupport(r: ResourceCard): void {
  const item = detailItem.value
  if (!item) return
  const res = addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: 'manual' })
  if (res.dup) { showToast('这张资源已经挂上了'); return }
  store.persist()
  showToast(`已挂载「${r.title.slice(0, 18)}」`)
}
function removeCurioSupport(linkId: string): void {
  if (!removeCurioSupportLink(d.value, linkId)) return
  store.persist()
  showToast('已解除关联')
}
function openSupportResource(r: ResourceCard): void {
  const url = toOpenableRawLink(r.link)
  if (url) openExternalLink(url)
  else showToast('这张资源卡还没有可打开的链接')
}
const editDraft = ref('')
/** V4.9.2：好奇心卡 AI 补全（只补来源标题与体系内标签，不研判、不改问题原文与状态）。 */
const aiJob = shallowRef<AiJob | null>(null)
const aiBusy = ref(false)
async function runAiEnrich(): Promise<void> {
  const c = detailItem.value
  if (!c || aiBusy.value) return
  aiBusy.value = true
  try {
    const [{ loadAiConfig, aiReady, aiConfig }] = await Promise.all([import('@/shared/ai/config')])
    await loadAiConfig()
    if (!aiReady.value) {
      showToast('请先在 设置 → AI 助手 完成接入（地址/Key/模型）')
      return
    }
    const { buildCuriosityEnrichJob } = await import('@/shared/ai/curiosityEnrich')
    aiJob.value = buildCuriosityEnrichJob(c, {
      d: d.value,
      depth: aiConfig.value.depth,
      persist: () => store.persist(),
    })
  } finally {
    aiBusy.value = false
  }
}
function openDetail(id: string) {
  detailId.value = id
  const c = curiosities.value.find(x => x.id === id)
  if (c) {
    editDraft.value = c.question
    // R47-B4：调起详情 = 一次「调用」，计入热度
    recordCardOpen(d.value, c)
    store.persistHot()
  }
}
function closeDetail() {
  if (!detailId.value) return
  detailId.value = null
  curioStatusMenuOpen.value = false
  editDraft.value = ''
  emit('closed')
}
function saveDetail() {
  if (detailId.value && editDraft.value.trim()) {
    update(detailId.value, { question: editDraft.value.trim() })
    showToast('已更新')
    closeDetail()
  }
}
/** REQ-048：好奇心附件变更即时持久化 */
function onCurioAssetsChange(v: AssetMeta[]) {
  if (detailId.value) update(detailId.value, { assets: v })
}
/** 第卌二轮 REQ-061：好奇卡 HTML 上传联动——标题（question）取文件名（仅空标题/旧文件名时覆盖，q-2 拍板）；第卌四轮 T-08 泛化支持 PDF */
function onCurioHtmlAdded(meta: AssetMeta, replacedOld: AssetMeta | null) {
  if (!detailItem.value) return
  const stem = (meta.name || '').replace(/\.(html?|pdf)$/i, '')
  const oldStems = [replacedOld, ...(detailItem.value.assets || []).filter(a => a.kind === meta.kind && a.id !== meta.id)]
    .filter((a): a is AssetMeta => !!a)
    .map(a => (a.name || '').replace(/\.(html?|pdf)$/i, ''))
  const cur = (detailItem.value.question || '').trim()
  if (!cur || oldStems.includes(cur)) {
    if (stem) update(detailItem.value.id, { question: stem })
  } else {
    showToast(`已替换原 ${meta.kind === 'pdf' ? 'PDF' : 'HTML'}；标题保留手打内容，可自行编辑`)
  }
}

// ---- 置顶 ----
// B5：右键菜单 + B6 拖拽插入线
const ctx = ref({ open: false, x: 0, y: 0 })
const ctxItems = ref<{ label: string; icon?: string; danger?: boolean; cb: () => void }[]>([])
const ctxTarget = ref<CuriosityCard | null>(null)
function openCurioCtx(e: MouseEvent, c: CuriosityCard) {
  ctxTarget.value = c
  ctxItems.value = [
    { label: '打开详情', icon: 'arrowright', cb: () => openDetail(c.id) },
    { label: c.pinned ? '取消置顶' : '置顶', icon: 'pin', cb: () => togglePin(c.id) },
    { label: c.starred ? '取消星标' : '星标', icon: 'star', cb: () => toggleStar(c.id) },
    { label: '删除', icon: 'trash', danger: true, cb: () => deleteCard(c) }
  ]
  ctx.value = { open: true, x: Math.min(e.clientX, window.innerWidth - 190), y: Math.min(e.clientY, window.innerHeight - 220) }
}
const dropMark = ref('')
// 第廿八轮：轴向参数化——卡片网格 X 轴判定，列表/看板（纵向堆叠）Y 轴判定
function markDrop(e: DragEvent, key: string, axis: 'x' | 'y') {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const after = axis === 'x'
    ? (e.clientX - rect.left) / rect.width > 0.5
    : (e.clientY - rect.top) / rect.height > 0.5
  dropMark.value = key + (after ? '-b' : '-t')
}
function clearDropMark() { dropMark.value = '' }

function togglePin(id: string) {
  const c = curiosities.value.find(x => x.id === id)
  if (!c) return
  const next = !c.pinned
  update(id, { pinned: next })
  showToast(next ? '已置顶，将在专区顶部展示' : '已取消置顶')
}
/** 第卅三轮 REQ-020：好奇心星标切换（独立于置顶，可叠加） */
function toggleStar(id: string) {
  const c = curiosities.value.find(x => x.id === id)
  if (!c) return
  const next = !c.starred
  update(id, { starred: next, updatedAt: Date.now() })
  showToast(next ? '已星标，搜索时优先展示' : '已取消星标')
}

// ---- O7：单击详情 / 双击打开来源链接（与资源卡一致） ----
let clickTimer: ReturnType<typeof setTimeout> | null = null
function onCardClick(id: string) {
  if (batchMode.value) { toggleSelect(id); return }
  if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; return }
  clickTimer = setTimeout(() => { clickTimer = null; openDetail(id) }, 260)
}
function openSourceUrl(url: string) {
  // R129-B5：协议过滤与打开通道统一走 shared/utils/link（原此处自写一份白名单）
  const t = toOpenableRawLink(url)
  if (t) openExternalLink(t)
}

function onCardDblClick(c: CuriosityCard) {
  if (clickTimer) { clearTimeout(clickTimer); clickTimer = null }
  // 第十三轮：链接字段统一口径（sourceUrl 即好奇心的链接，支持 URL / 本地路径 / obsidian://）
  const url = toOpenableRawLink(c.sourceUrl)
  if (url) openExternalLink(url)
  else {
    openDetail(c.id)
    showToast('该好奇心还没有链接，可在详情中添加')
  }
}

// ---- O6：卡片删除（删除入口在卡片上，不在详情页） ----
async function deleteCard(c: CuriosityCard) {
  remove(c.id)
  if (detailId.value === c.id) closeDetail()
  // B2：撤销
  showToast(`已移入回收站「${c.question.slice(0, 20)}」`, { label: '撤销', cb: () => {
    const cur = d.value.curiosities.find(x => x.id === c.id)
    if (cur) { cur.deletedAt = undefined; store.persist() }
  } })
}

// ---- O5：拖拽（卡片排序 + 看板跨状态列改状态） ----
let dragCzId: string | null = null
function onCzDragStart(e: DragEvent, id: string) {
  freshMode.value = false
  dragCzId = id
  ;(e.currentTarget as HTMLElement).classList.add('dragging')
  e.dataTransfer!.effectAllowed = 'move'
}
function onCzDragEnd(e: DragEvent) {
  ;(e.currentTarget as HTMLElement).classList.remove('dragging')
  dragCzId = null
}
function onCzDrop(e: DragEvent, targetId: string, status?: CuriStatus) {
  e.preventDefault(); e.stopPropagation()
  ;(e.currentTarget as HTMLElement).classList.remove('drag-over')
  const after = dropMark.value.endsWith('-b')
  clearDropMark()
  if (!dragCzId || dragCzId === targetId) return
  const list = d.value.curiosities
  const movedId = dragCzId
  const fi = list.findIndex(x => x.id === movedId)
  if (fi < 0) { dragCzId = null; return }
  // 第廿八轮：看板跨状态列落卡 = 状态随列（列空白区落点仍走 onCzKanbanDrop）
  if (status) {
    const c = list[fi]
    if (c.status !== status) {
      setStatus(movedId, status)
      showToast(`已移至「${STATUS_MAP[status].label}」`)
    }
  }
  const [moved] = list.splice(fi, 1)
  const ti = list.findIndex(x => x.id === targetId)
  if (ti < 0) { list.splice(fi, 0, moved); dragCzId = null; return }
  list.splice(after ? ti + 1 : ti, 0, moved)
  // 第卅五轮 REQ-035：卡片/列表排序拖拽（无 status）→ 按当前物理顺序全量重写 sortOrder 固化，
  // 渲染层组内 sortOrder 优先消费；看板跨列（有 status）只改状态不重写（避免打乱各列排序）
  if (!status) {
    list.forEach((c, i) => { c.sortOrder = i })
  }
  store.persist()
  dragCzId = null
  showToast('已调整排序')
}
function onCzKanbanDrop(e: DragEvent, status: CuriStatus) {
  e.preventDefault()
  if (!dragCzId) return
  const c = curiosities.value.find(x => x.id === dragCzId)
  if (c && c.status !== status) {
    setStatus(dragCzId, status)
    showToast(`已移至「${STATUS_MAP[status].label}」`)
  }
  dragCzId = null
}

/** R165-A：来源链接动作贴对象 */
function copySourceUrl(c: CuriosityCard) {
  if (!c.sourceUrl) { showToast('来源为空'); return }
  navigator.clipboard?.writeText(c.sourceUrl).then(() => showToast('来源已复制')).catch(() => {})
}

const batchMode = ref(false)
/* R3-Cb：批量选择收归 useBatchSelect——改前面板**没有全选**，且退出批量态不清空 selected，
   下一轮进来上一轮的勾选还在（两次之间可见集合可能已变），而批量动作里就有删除。 */
const { selected, allSelected: allCurioSelected, toggle: toggleSelect, selectAll, invert: invertSelect, clear: clearSelection, setMode: setBatchMode } =
  useBatchSelect(() => filtered.value.map(c => c.id))
async function resetForFresh() {
  freshMode.value = true
  viewMode.value = 'list'
  statusFilter.value = 'all'
  searchQuery.value = ''
  sortDir.value = 'desc'
  collapsedGroups.value = new Set()
  clearSelection()
  batchMode.value = setBatchMode(false)
  await nextTick()
  rootEl.value?.scrollIntoView({ block: 'start' })
}
defineExpose({ openDetail, resetForFresh })
function batchAddTag(t: string) {
  const n = addTagToCards(d.value.curiosities, selected.value, t)
  store.persist()
  showToast(`已给 ${n} 张卡加标签「${t}」（只加不减，去标签到卡详情里改）`)
}
function batchDelete() {
  selected.value.forEach(id => remove(id))
  selected.value.clear()
  batchMode.value = false
  showToast('已批量删除所选——已移入回收站，可恢复')
}
function batchSetStatus(status: CuriStatus) {
  selected.value.forEach(id => setStatus(id, status))
  selected.value.clear()
  batchMode.value = false
  showToast('已批量更新状态')
}

function fmtDate(ts?: number) {
  return shortDate(ts)
}

// 第卌轮 REQ-051：列表 / 看板仍按 fieldConfig.curiosity 决定状态、时间与附件徽标是否展示。
/** 该字段是否可见（骨架字段的显隐判定） */
function cShow(key: string): boolean { return isCurioFieldVisible(d.value.fieldConfig, key) }
const curioExtFields = computed(() =>
  visibleCurioExtFields(d.value.fieldConfig)
)
function curioExtVal(c: CuriosityCard, f: FieldDef): string {
  return curioExtValue(c, f)
}
function srcShort(url: string): string {
  return shortSource(url)
}
</script>

<template>
  <ModuleCard icon-name="bulb" title="好奇心卡" en="CURIOSITY" :bare="detailsOnly">

    <div v-if="!detailsOnly" ref="rootEl" class="cz-body">
      <!-- R3-Cc2：控制行收归 DeckControls（好奇的值域=状态胶囊带计数 + 三视图；批量管理从标题行进来） -->
      <DeckControls panel="curio" search search-ph="搜索好奇心..." :query="searchQuery" @search="searchQuery = $event"
        :filters="curioFilters" :filter="statusFilter" @filter="statusFilter = $event as CuriStatus | 'all'"
        :views="CURIO_VIEWS" :view="viewMode" @view="setViewMode($event as 'list' | 'kanban')"
        :sort-dir="sortDir" :sort-dir-titles="['捕获时间倒序（新→旧），点击切换正序', '捕获时间正序（旧→新），点击切换倒序']" @sort-dir="toggleSortDir"
        :batch-on="batchMode" @batch="batchMode = setBatchMode(!batchMode)">
      </DeckControls>

      <Transition name="expand">
        <DeckBatchBar v-if="batchMode" :size="selected.size" :total="filtered.length" :all-selected="allCurioSelected"
          @select-all="selectAll" @invert="invertSelect" @apply-tag="batchAddTag">
          <button class="mini-btn" :disabled="!selected.size" @click="batchSetStatus('doing')">标记探索中</button>
          <button class="mini-btn" :disabled="!selected.size" @click="batchSetStatus('done')">标记已求证</button>
          <button class="mini-btn" :disabled="!selected.size" @click="batchSetStatus('shelf')">标记已搁置</button>
          <button class="mini-btn danger" :disabled="!selected.size" @click="batchDelete">删除</button>
        </DeckBatchBar>
      </Transition>

      <!-- R110-LC（T3）：归档卡已从默认视图隐藏——降级提示（R113-N2 起点击跳 设置→总览·资源生命周期） -->
      <div v-if="archivedHintCount" class="cz-archived-hint" v-pressable @click="router.push('/profile#lifecycle')">
        <Icon name="package" :size="13"/> 另有 {{ archivedHintCount }} 张已归档好奇卡未显示（点此在 设置 › 总览 · 资源生命周期 中查看 / 恢复）
      </div>

      <!-- 零结果空态独立于视图链，避免打断 v-if / v-else 导致列表与看板同时渲染。 -->
      <EmptyState v-if="!filtered.length" class="cz-empty" size="section" icon="bulb"
        :title="searchQuery.trim() ? '没有匹配的好奇心' : '还没有好奇心'"
        :hint="secondaryMode ? '当前搜索或状态筛选没有结果。清空筛选后可继续浏览全部好奇心。' : '按 Ctrl+Shift+I 一键采集；选中网页文本再采集，会自动带上原文。好奇心卡不做 AI 预判：它记录的是你自己的问题，AI 替你下判断会污染这条线索。'"
        :action-label="secondaryMode ? '清空筛选' : ''" @action="clearCurioFilter" />

      <!-- 列表视图 -->
      <div v-if="viewMode === 'list'" class="cz-list">
        <section v-for="g in curioGroups" :key="g.id" class="cz-group">
          <div class="cz-group-head">
            <button class="cz-group-label cz-group-toggle" :aria-expanded="!isGroupCollapsed(g.id)"
              :title="isGroupCollapsed(g.id) ? '展开该组' : '收起该组'" @click="toggleGroupCollapsed(g.id)">
              <span class="cz-group-ar">{{ isGroupCollapsed(g.id) ? '▸' : '▾' }}</span>
              <Icon v-if="g.id === 'pin'" name="pin" :size="13"/> {{ g.name }}
            </button>
            <span class="cz-group-cnt">{{ g.items.length }} 张</span>
          </div>
          <template v-if="!isGroupCollapsed(g.id)">
        <template v-for="c in g.items" :key="c.id">
          <div class="cz-list-item" v-pressable draggable="true"
            :data-czid="c.id"
            @click="onCardClick(c.id)" @dblclick="onCardDblClick(c)"
            @dragstart="onCzDragStart($event, c.id)" @dragend="onCzDragEnd"
            @dragover.prevent="markDrop($event, c.id, 'y')" @dragleave="clearDropMark" @drop="onCzDrop($event, c.id)"
            @contextmenu.prevent="openCurioCtx($event, c)"
            :class="dropMark===c.id+'-t' ? 'drop-line-t' : dropMark===c.id+'-b' ? 'drop-line-b' : ''">
            <span v-if="batchMode" class="cz-check" v-pressable @click.stop="toggleSelect(c.id)"><Icon v-if="selected.has(c.id)" name="checksquare" :size="13"/><Icon v-else name="square" :size="13"/></span>
            <span v-else-if="c.pinned" class="cz-pin-flag"><Icon name="pin" :size="13"/></span>
            <span v-else-if="c.starred" class="cz-star-flag"><Icon name="star" :size="13"/></span>
            <span v-if="cShow('status')" class="cz-status" :class="STATUS_MAP[c.status].cls">{{ STATUS_MAP[c.status].icon }}</span>
            <span class="cz-list-main">
              <span class="cz-list-text"><NewBadge :at="c.createdAt" />{{ c.question }}</span>
              <span v-if="curioExtFields.length" class="cz-ext">
                <template v-for="f in curioExtFields" :key="f.key">
                  <AssetBadge v-if="f.key === 'assets'" :assets="c.assets" />
                  <span v-else-if="f.key === 'tags' && c.tags?.length" class="cz-ext-tags">
                    <span v-for="t in c.tags" :key="t" class="cz-ext-tag">#{{ t }}</span>
                  </span>
                  <a v-else-if="f.key === 'sourceUrl' && toOpenableRawLink(c.sourceUrl)" class="cz-ext-src" :href="toOpenableRawLink(c.sourceUrl)"
                    target="_blank" rel="noreferrer" :title="c.sourceUrl" @click.stop><Icon name="link" :size="13" /> {{ srcShort(c.sourceUrl || '') }}</a>
                  <span v-else-if="f.key === 'sourceUrl' && c.sourceUrl" class="cz-ext-src" :title="c.sourceUrl"><Icon name="link" :size="13" /> {{ srcShort(c.sourceUrl) }}</span>
                  <span v-else-if="f.key.startsWith('custom_') && curioExtVal(c, f)" class="cz-ext-custom">
                    <span class="cz-ext-lbl">{{ f.label }}:</span>{{ curioExtVal(c, f) }}
                  </span>
                </template>
              </span>
            </span>
            <MaturityBadge :m="curioMaturity(c)" />
            <!-- R117（04-61 D）：列表视图同步受字段设置控制 -->
            <span v-if="cShow('createdAt')" class="cz-list-date">{{ fmtDate(c.createdAt) }}</span>
            <div class="cz-list-actions">
              <button class="mini-btn" :class="{pinon: c.pinned}" @click.stop="togglePin(c.id)" title="置顶"><Icon name="pin" :size="13"/></button>
              <button class="mini-btn" :class="{pinon: c.starred}" @click.stop="toggleStar(c.id)" title="星标"><Icon name="star" :size="13"/></button>
              <button class="mini-btn danger" @click.stop="deleteCard(c)"><Icon name="trash" :size="13"/></button>
            </div>
          </div>
        </template>
          </template>
        </section>
      </div>

      <!-- 看板视图（跨列拖拽改状态） -->
      <div v-else class="cz-kanban">
        <div v-for="col in kanbanCols" :key="col.status" class="cz-kanban-col"
          @dragover.prevent @drop="onCzKanbanDrop($event, col.status)">
          <div class="cz-kanban-head">
            <span>{{ col.icon }} {{ col.label }}</span>
            <span class="cz-kanban-count">{{ col.items.length }}</span>
          </div>
          <div class="cz-kanban-body">
            <div v-for="c in col.items" :key="c.id" class="cz-kanban-card" v-pressable :class="{'drop-line-t': dropMark===c.id+'-t', 'drop-line-b': dropMark===c.id+'-b'}" draggable="true"
              :data-czid="c.id"
              @click="onCardClick(c.id)" @dblclick="onCardDblClick(c)"
              @dragstart="onCzDragStart($event, c.id)" @dragend="onCzDragEnd"
              @dragover.prevent.stop="markDrop($event, c.id, 'y')" @dragleave="clearDropMark" @drop.stop="onCzDrop($event, c.id, col.status)">
              <button class="cz-pin-corner" :class="{on: c.pinned}" @click.stop="togglePin(c.id)" title="置顶"><Icon name="pin" :size="13"/></button>
              <button class="cz-star-corner" :class="{on: c.starred}" @click.stop="toggleStar(c.id)" title="星标"><Icon name="star" :size="13"/></button>
              <div class="cz-kanban-text"><NewBadge :at="c.createdAt" />{{ c.question }}</div>
              <MaturityBadge :m="curioMaturity(c)" />
              <div class="cz-kanban-meta">
                <div v-if="curioExtFields.length" class="cz-ext">
                  <template v-for="f in curioExtFields" :key="f.key">
                    <AssetBadge v-if="f.key === 'assets'" :assets="c.assets" />
                    <span v-else-if="f.key === 'tags' && c.tags?.length" class="cz-ext-tags">
                      <span v-for="t in c.tags" :key="t" class="cz-ext-tag">#{{ t }}</span>
                    </span>
                    <a v-else-if="f.key === 'sourceUrl' && toOpenableRawLink(c.sourceUrl)" class="cz-ext-src" :href="toOpenableRawLink(c.sourceUrl)"
                      target="_blank" rel="noreferrer" :title="c.sourceUrl" @click.stop><Icon name="link" :size="13" /> {{ srcShort(c.sourceUrl || '') }}</a>
                    <span v-else-if="f.key === 'sourceUrl' && c.sourceUrl" class="cz-ext-src" :title="c.sourceUrl"><Icon name="link" :size="13" /> {{ srcShort(c.sourceUrl) }}</span>
                    <span v-else-if="f.key.startsWith('custom_') && curioExtVal(c, f)" class="cz-ext-custom">
                      <span class="cz-ext-lbl">{{ f.label }}:</span>{{ curioExtVal(c, f) }}
                    </span>
                  </template>
                </div>
                <span>{{ fmtDate(c.createdAt) }}</span>
                <button class="cz-kb-del" @click.stop="deleteCard(c)" title="删除"><Icon name="trash" :size="13"/></button>
              </div>
            </div>
            <div v-if="!col.items.length" class="cz-kanban-empty">拖拽卡片到此列</div>
          </div>
        </div>
      </div>
    </div>

    <!-- R113-N2：生命周期面板移除——入口收敛到 设置→总览 -->

    <!-- R167（OPPO 质感 · 模块化重排）：
         ① 头部只留两样（状态 chip + 成熟度）——原状六样挤在一行（状态/附件徽标/成熟度/AI chip/📌/研判钮），
            460px 下必然换行挤爆；📌 置顶不在这里重复（卡面悬停钮与右键菜单都有）。
         ② AI 入口降到正文首行「一行两格」，与 R166 任务卡三入口 / R167 资源卡同语言。
         ③ 三块分组面板：来源与标签 / 问题原文（焦点，整块撑高）/ 流转与凭证。
         ④ ★转化即离场：转任务或归档资源后本条软删出池（回收站可撤），池头部新增「已转化」计数——
            卡一走池里就数不到它，"探索有没有产出"必须换个地方记账。 -->
    <Drawer :open="!!detailItem" width="540px" @close="closeDetail">
      <template #title>
        <div class="cz-title-stack">
          <span class="cz-kicker-pill">好奇心卡</span>
          <div class="cz-h1q" :title="detailItem?.question || ''">{{ detailItem ? detailItem.question.split('\n')[0].slice(0, 32) + (detailItem.question.split('\n')[0].length > 32 ? '…' : '') : '' }}</div>
        </div>
      </template>
      <template #title-extra>
        <div v-if="detailItem" class="ds-status-wrap" data-a11y-container @click.stop>
          <button class="ds-status-chip2" :class="STATUS_MAP[detailItem.status].cls" @click.stop="curioStatusMenuOpen = !curioStatusMenuOpen">{{ STATUS_MAP[detailItem.status].icon }} {{ STATUS_MAP[detailItem.status].label }}</button>
          <div v-if="curioStatusMenuOpen" class="ds-status-menu">
            <div v-for="(s, key) in STATUS_MAP" :key="key" class="mi" v-pressable :class="{on: detailItem.status === key}"
              @click.stop="setStatus(detailItem.id, key as CuriStatus); curioStatusMenuOpen = false">{{ s.icon }} {{ s.label }}</div>
          </div>
        </div>
        <MaturityBadge v-if="detailItem" lg :m="curioMaturity(detailItem)" />
      </template>
      <template v-if="detailItem">
        <!-- ① 焦点置顶：问题原文 Hero 卡 -->
        <section class="ds-pnl hero cz-hero-card">
          <div class="ds-pnl-h">
            <b>问题原文</b>
            <i>点进去即编辑 · Ctrl+<Icon name="arrowleft" :size="12"/> 保存</i>
            <span class="r">{{ editDraft.length }} 字<template v-if="detailItem.callCount"> · 打开 {{ detailItem.callCount }} 次</template></span>
          </div>
          <div class="ta-wrap ds-quote-wrap">
            <textarea v-model="editDraft" rows="5" class="ds-hero-note cz-hero-ta" :style="{ height: detailH + 'px' }"
              placeholder="写下你真正想追问的问题…"
              @keydown.ctrl.enter.prevent="saveDetail" @keydown.meta.enter.prevent="saveDetail" />
            <div class="ta-resize" @mousedown="startDetailResize" title="拖拽调节高度（记忆保存）"></div>
          </div>
        </section>

        <!-- ② 来源与标签卡 -->
        <section class="ds-pnl cz-meta-card">
          <div class="ds-pnl-h">
            <b>来源与标签</b>
            <i>AI 仅补客观来源与标签，不预判结论</i>
            <button type="button" class="cz-ai-inline" :disabled="aiBusy" title="AI 只补空的来源标题与体系内标签；不研判、不改问题原文与状态"
              @click.stop="runAiEnrich">
              <AiEntryButton variant="inline" label="AI 补全" :spin="aiBusy" />
            </button>
          </div>
          <div class="ds-kv"><span class="k">来源</span><span class="v">
            <input v-model="detailItem.sourceUrl" placeholder="来源链接（网页 / 本地路径 / obsidian://，失焦即保存）…" class="ds-in"
              @change="update(detailItem.id, { sourceUrl: detailItem.sourceUrl })" />
            <button class="ds-ib" title="打开来源" @click="detailItem.sourceUrl && openSourceUrl(detailItem.sourceUrl)"><Icon name="external" :size="13"/></button>
            <button class="ds-ib" title="复制来源" @click="copySourceUrl(detailItem)">⧉</button>
          </span></div>
          <div class="ds-kv"><span class="k">标签</span><span class="v">
            <TagPicker v-model="detailItem.tags" @update:model-value="update(detailItem.id, { tags: $event })" />
          </span></div>
        </section>

        <!-- ③ 求证支持资源卡 -->
        <section class="ds-pnl cz-support-card">
          <div class="ds-pnl-h">
            <b>支持资源</b>
            <i>用已有资源求证这条线索</i>
            <span class="r">{{ curioSupportRows.length }} 张</span>
          </div>
          <ul v-if="curioSupportRows.length" class="csl-list">
            <li v-for="row in curioSupportRows" :key="row.link.id">
              <Icon name="link" :size="13" class="csl-ico" />
              <button type="button" class="csl-title" :title="row.resource.title" @click="openSupportResource(row.resource)">{{ row.resource.title }}</button>
              <button type="button" class="csl-del" title="解除关联（不动资源卡本体）" @click="removeCurioSupport(row.link.id)">移除</button>
            </li>
          </ul>
          <div v-else class="csl-empty-box">
            <p class="csl-empty">还没挂资源。挂上后，这张好奇就有了可求证的出处。</p>
            <button type="button" class="cz-support-add" @click="supportPickerOpen = true"><Icon name="plus" :size="13"/> 挂载资源卡</button>
          </div>
          <button v-if="curioSupportRows.length" type="button" class="cz-support-add" @click="supportPickerOpen = true"><Icon name="plus" :size="13"/> 继续挂载资源卡</button>
        </section>

        <!-- ④ 流转与凭证折叠卡 -->
        <section class="ds-pnl cz-cred-card">
          <div class="ds-pnl-h"><b>流转与凭证</b><i>附件与捕获时间</i></div>
          <details class="ds-details cz-cred-details">
            <summary>附件 · 时间 <span v-if="detailItem.assets?.length" class="cnt">({{ detailItem.assets.length }})</span><span class="right">捕获 {{ new Date(detailItem.createdAt || Date.now()).toLocaleDateString('zh-CN') }}</span></summary>
            <AssetManager v-model="detailItem.assets" :owner-id="detailItem.id" @update:model-value="onCurioAssetsChange" @html-added="onCurioHtmlAdded" />
            <div class="ds-meta ds-meta-top">
              <span v-if="detailItem.updatedAt">更新 {{ new Date(detailItem.updatedAt).toLocaleString('zh-CN', { hour12: false }) }}</span>
              <AssetBadge v-if="detailItem.assets?.length" :assets="detailItem.assets" />
            </div>
          </details>
        </section>
      </template>
      <!-- R165-A：页脚收敛两钮——删除（二次确认，详情原先不能删）+ 保存 -->
      <template #footer>
        <ArmDeleteButton @confirm="detailItem && deleteCard(detailItem)" />
        <button class="mini-btn primary cz-save" @click="saveDetail"><Icon name="check" :size="13"/> 保存 <span class="cz-enter-hint">Enter</span></button>
      </template>
    </Drawer>

    <!-- V4.9.3：好奇心卡挂资源选择器（只写 curioSupportLinks 关系表，不动卡本体） -->
    <Modal :open="supportPickerOpen" title="挂载资源卡" width="min(520px, 92vw)" @close="supportPickerOpen = false">
      <template #title><Icon name="link" :size="14"/> 挂载资源卡</template>
      <div class="csl-search">
        <input class="ds-in" type="text" v-model="supportQuery" placeholder="搜索资源卡标题 / 标签" aria-label="搜索资源卡">
      </div>
      <ul v-if="supportCandidates.length" class="csl-pick">
        <li v-for="r in supportCandidates" :key="r.id">
          <button type="button" class="csl-title" :title="r.title" @click="addCurioSupport(r)">{{ r.title }}</button>
          <span class="csl-meta">{{ r.linkType === 'file' ? '本地文件' : r.linkType === 'obsidian' ? 'Obsidian' : r.link ? '网页链接' : '文字卡' }}</span>
        </li>
      </ul>
      <p v-else class="csl-empty">没有可挂的资源卡（或都已挂上）。</p>
    </Modal>

    <AiDrawer v-if="aiJob" :job="aiJob" @close="aiJob = null" />
    <ContextMenu :state="ctx" :items="ctxItems" @close="ctx.open = false" />
  </ModuleCard>
</template>

<style scoped src="./CuriosityPanel.css"></style>
