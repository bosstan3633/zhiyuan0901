<script setup lang="ts">
import { computed, ref, watch, onErrorCaptured, onMounted, onUnmounted, defineAsyncComponent, nextTick } from 'vue'
import { K } from '@/shared/storage/keys'
import { getToggleRailShortcut, matchesShortcutCombo } from '@/shared/utils/shortcuts'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import { resourceLocateRoute } from '@/shared/utils/locate'
import { buildWorkspaceExportData, cleanWorkspaceMirrors, workspaceFileName } from '@/shared/utils/deckData'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from './stores/app'
import { uid } from '@/shared/utils'
import { CURATION_WS_ID, type Workspace } from '@/shared/models'
import Toast from '@/shared/components/Toast.vue'
import { showToast } from '@/shared/components/toast'
// R160（P1）：GlobalPopups（99KB 源，入口最大应用模块）改按需挂载——首屏不加载，首次呼出（热键/顶栏/消息）时拉起
const loadGlobalPopups = () => import('./components/GlobalPopups.vue')
const GlobalPopups = defineAsyncComponent(loadGlobalPopups)
import ConfirmDialog from '@/shared/components/ConfirmDialog.vue'
import { useConfirm } from '@/shared/components/confirm'
import CloudSyncButton from './components/CloudSyncButton.vue'
// R146（回退契约）：策展台「归档 / 删除」两语义真源
import Icon from '@/shared/components/Icon.vue'
// R168：AI 徽标图形只挂一份（各入口走 <use>）——组件本体零依赖零状态，挂在根上即全站可用
import AiMarkSymbol from '@/shared/components/AiMarkSymbol.vue'
const logoUrl = '/icons/icon128.png' // R174-2 减重：与 public/icons/icon128.png 逐字节同源，走公共路径不再重复入库
import { getBytesInUse, subscribeSaveError, clearLastSaveError, cleanupLegacyKeys } from '@/shared/storage/repository'
import { DECK_DELETE_UNDO_WINDOW_MS, installGlobalUndo } from '@/shared/utils/undo'
import { recordRuntimeError } from '@/shared/utils/runtimeError'
import { emitOpenDrawer, onOpenDrawer, setPendingDrawer, onOpenPanel } from '@/shared/utils/bus'
// R160（P1）：详情抽屉（10KB 源）同走按需挂载——首个打开事件到达时挂载，事件经 bus 暂存回放
const ResourceDetailDrawer = defineAsyncComponent(() => import('./components/ResourceDetailDrawer.vue'))
const TopicDetailDrawer = defineAsyncComponent(() => import('./components/compass/TopicDetailDrawer.vue'))
const CuriosityDetailHost = defineAsyncComponent(() => import('./components/compass/CuriosityPanel.vue'))

const router = useRouter()
const route = useRoute()
const store = useAppStore()
// B30a：全局渲染错误边界——捕获后保持导航可用，内容区显示错误卡片，杜绝整页不可用
const renderError = ref<string | null>(null)
onErrorCaptured((err) => {
  console.error('[知源] 渲染错误已拦截：', err)
  /** ★必须显式落盘：`return false` 终止冒泡后 window.error 不会触发，
   *  否则 TDZ / "x is not iterable" 这类渲染崩溃一条都进不了 zy_error_log，
   *  仪表盘那枚「运行错误 N」徽章就永远显示 0（R173-1 实测断链）。 */
  recordRuntimeError(err instanceof Error ? err.message : String(err), err instanceof Error ? err.stack || '' : '')
  renderError.value = (err instanceof Error ? err.message : String(err)) || '未知渲染错误'
  return false
})
function reloadPage() { location.reload() }
interface GpHandle { openPanel: (name: 'search' | 'capture' | 'curio' | 'taskcapture' | 'topiccapture' | 'shortcuts', prefill?: { title?: string; description?: string }) => void; closeAll: () => void; activePanel: string | null }
const globalPopups = ref<GpHandle | null>(null)
const gpMounted = ref(false)
let pendingPanel: { name: 'search' | 'capture' | 'curio' | 'taskcapture' | 'topiccapture' | 'shortcuts'; prefill?: { title?: string; description?: string } } | null = null
/** R160（P1）：首次呼出才挂载 GP（异步 chunk 加载完成后自动开面板，调用方零感知） */
function gpOpen(panel: 'search' | 'capture' | 'curio' | 'taskcapture' | 'topiccapture' | 'shortcuts', prefill?: { title?: string; description?: string }): void {
  if (globalPopups.value) { globalPopups.value.openPanel(panel, prefill); return }
  gpMounted.value = true
  pendingPanel = { name: panel, ...(prefill ? { prefill } : {}) }
}
watch(globalPopups, (v) => { if (v && pendingPanel) { const p = pendingPanel; pendingPanel = null; v.openPanel(p.name, p.prefill) } })
/** R172-T11：页面内呼出（仪表盘「生成任务」）与扩展快捷键走同一个 gpOpen，两条路不各写一份 */
onOpenPanel((p) => gpOpen(p.name, p.prefill))
const detailDrawerMounted = ref(false)
const topicDrawerMounted = ref(false)
const curioDrawerMounted = ref(false)
// R160（P1）：抽屉未挂载时首个 bus 事件先挂载 + 暂存（抽屉挂载后自取自开）
onOpenDrawer((p) => {
  if (p.kind === 'topic') {
    topicDrawerMounted.value = true
    setPendingDrawer(p)
  } else if (p.kind === 'res') {
    detailDrawerMounted.value = true
    setPendingDrawer(p)
  } else if (p.kind === 'curio' && route.name !== 'settings' && !route.path.startsWith('/deck')) {
    if (!curioDrawerMounted.value) {
      curioDrawerMounted.value = true
      setPendingDrawer(p)
    }
  }
})

// V4.7.6：四套正式主题统一使用知源 Logo 蓝族；OPPO 式材质保留，旧绿色主题更名为“知源蓝”。
// 色板值必须与 tokens.css 的真实令牌一致，避免选择器预览与落地主题色漂移。
const themes = [
  { id: 'raycast', name: '光速黑', dot: '#1579ad', palette: ['#080A0D', '#11161C', '#1579ad'] },
  { id: 'apple', name: '极简白', dot: '#0f6f9e', palette: ['#F3F7FA', '#FFFFFF', '#0f6f9e'] },
  { id: 'notion', name: '纸墨白', dot: '#0b668f', palette: ['#F7F6F1', '#FFFEFA', '#0b668f'] },
  { id: 'oppo', name: '知源蓝', dot: '#0e7aa6', palette: ['#F2F7FA', '#FFFFFF', '#0e7aa6'] }
]

/** R106（F2）→ R108（F10）修订：资源台/策展台容器与调度台/方向台统一为 1440 居中后，
 *  顶栏三档简化为：主页面（调度台/方向台/资源台/策展台）1440 居中 · 设置 1200 · 手册 1120；
 *  顶栏左缘 = 当前页正文左缘（三页切换零跳动感）。 */
const topbarAlign = computed(() => {
  const p = route.path
  if (p.startsWith('/settings')) return 'align-settings'
  if (p.startsWith('/manual')) return 'align-manual'
  if (p.startsWith('/profile')) return 'align-page' // V3.8.7：画像洞察页同主页面 1440 居中
  return 'align-page'
})

// 策展台折叠状态
const workspacesCollapsed = ref(false)
const themeOpen = ref(false)
const moreOpen = ref(false)

function toggleTheme(e: MouseEvent) {
  e.stopPropagation()
  themeOpen.value = !themeOpen.value
}
function selectTheme(id: string) {
  store.setTheme(id)
  themeOpen.value = false
}

function toggleMore(e: MouseEvent): void {
  e.stopPropagation()
  moreOpen.value = !moreOpen.value
  themeOpen.value = false
}

function openMoreSettings(): void {
  moreOpen.value = false
  navigate('/settings')
}
const activeWorkspaceId = computed(() => {
  const match = route.path.match(/^\/workspace\/(.+)/)
  return match ? match[1] : null
})

// R105（E2）：策展台 >5 时页签收起——默认只显示前 5 个 + 「≪ N」溢出指示，hover/点击「≪ N」展开全部；
// 当前所在台在前 5 之外时始终显示（"我在哪"不可丢）。与既有 «/» 手动折叠（仅工作台页生效）正交。
const E2_TAB_MAX = 5
const deckLibraryOpen = ref(false)
const deckLibraryPos = ref({ left: 16, top: 52 })
const wsOverflow = computed(() => store.workspaces.length > E2_TAB_MAX)
const visibleWorkspaces = computed(() => {
  if (workspacesCollapsed.value && activeWorkspaceId.value) {
    return store.workspaces.filter(w => w.id === activeWorkspaceId.value)
  }
  if (wsOverflow.value) {
    const active = activeWorkspaceId.value
    const head = store.workspaces.slice(0, E2_TAB_MAX)
    if (active && !head.some(w => w.id === active)) {
      const act = store.workspaces.find(w => w.id === active)
      if (act) return [...head.slice(0, E2_TAB_MAX - 1), act]
    }
    return head
  }
  return store.workspaces
})
const deckOverflowWorkspaces = computed(() => {
  const visible = new Set(visibleWorkspaces.value.map(ws => ws.id))
  return store.workspaces.filter(ws => !visible.has(ws.id))
})
const deckLibraryCount = computed(() => deckOverflowWorkspaces.value.length + store.hiddenWorkspaces.length)

function toggleDeckLibrary(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const width = 268
  deckLibraryPos.value = {
    left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
    top: rect.bottom + 6,
  }
  deckLibraryOpen.value = !deckLibraryOpen.value
}

function navigate(path: string) { router.push(path) }

/** 浏览器快捷键打开今日战报：先确保落在调度台，再由战报宿主消费一次性事件。 */
function openTodayBattleView(): void {
  const reveal = () => {
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('zy:open-today-battle'))
    }, 120)
  }
  if (route.path === '/') reveal()
  else void router.push('/').finally(reveal)
}


/* V3.9.24：首屏稳定后再预取高频交互资源。全局检索与常用台面都是懒加载 chunk；
   在浏览器空闲时提前取回，真实点击时不再等待下载。预取失败不影响主流程。 */
let prefetchTimer: ReturnType<typeof setTimeout> | null = null
let prefetchIdle: number | null = null
function scheduleInteractionPrefetch(): void {
  // v4.0.1 低配门控：弱设备/省流模式跳过非必要预取，优先保启动流畅
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  if ((nav.deviceMemory != null && nav.deviceMemory <= 4)
    || (navigator.hardwareConcurrency != null && navigator.hardwareConcurrency <= 4)
    || nav.connection?.saveData) return
  prefetchTimer = setTimeout(() => {
    prefetchTimer = null
    const run = () => {
      prefetchIdle = null
      void Promise.allSettled([
        loadGlobalPopups(),
        import('./views/CompassTree.vue'),
        import('./views/Workspace.vue'),
        import('@/shared/cloud/sync'),
      ])
    }
    if ('requestIdleCallback' in window) prefetchIdle = window.requestIdleCallback(run, { timeout: 2000 })
    else run()
  }, 900)
}

// W5（V3.8.5）#6 → V3.8.9（W9）：品牌区点击 = 打开画像洞察页（独立路由 #/profile）。
// 原「今日战报」链路（跳首页 + HeatmapModule 消费 requestDailyLog）退役——
// 战报改为画像页 §0 页头入口按钮 + 中央弹窗，数据桥与 HeatmapModule 同源（useDashboardStats）。
const brandPulse = ref(false)
function onBrandClick(): void {
  brandPulse.value = false
  void nextTick(() => { brandPulse.value = true })
  window.setTimeout(() => { brandPulse.value = false }, 1200)
  if (route.path !== '/profile') navigate('/profile')
}

const activeTab = computed(() => {
  if (route.path === '/' || route.path.startsWith('/deck/')) return 'home'
  if (route.path.startsWith('/compass')) return 'compass'
  // V3.7.0（R179）：/curation 已 redirect 到 /（资源台退役）；hub 工作区路由不复存在
  if (route.path.startsWith('/settings')) return 'settings'
  // V3.8.9（W9）：画像洞察页高亮品牌区（它不是独立 Tab，是品牌区入口页）
  if (route.path.startsWith('/profile')) return 'profile'
  return activeWorkspaceId.value || 'home'
})

/** 方向台 Tab 点击（R49：调度台/方向台两大系统页 + 用户策展台；V3.7.0 资源台退役） */
function openCompass() {
  navigate('/compass')
}

// 策展台 CRUD
const addingWs = ref(false)
const newWsName = ref('')
const wsIcons = ['💼', '🛠', '📚', '🎨', '🔬', '🌱', '✍️', '🎯']

function addWorkspace() {
  addingWs.value = true
  newWsName.value = ''
  setTimeout(() => {
    const input = document.getElementById('ws-name-input') as HTMLInputElement
    input?.focus()
  }, 50)
}
function confirmAddWs() {
  // B31：Enter 与 blur 双触发守卫——先关输入框并清空名称，保证只创建一次
  if (!addingWs.value) return
  const name = newWsName.value.trim()
  addingWs.value = false
  newWsName.value = ''
  if (!name) { return }
  const ws: Workspace = {
    id: uid('ws'),
    name: `${wsIcons[store.workspaces.length % wsIcons.length]} ${name}`,
    icon: wsIcons[store.workspaces.length % wsIcons.length],
    color: '#3A6B4C',
    coverTheme: 'deep-sea',
    order: store.workspaces.length,
    archived: false
  }
  store.data!.workspaces.push(ws)
  // 自动创建待分类
  store.data!.categories.push({
    id: uid('cat'), workspaceId: ws.id, name: '待分类', order: 0
  })
  store.persist()
  navigate(`/workspace/${ws.id}`)
  showToast(`策展台「${name}」已创建`)
}

// 右键菜单
const menuWs = ref<Workspace | null>(null)
const menuPos = ref({ x: 0, y: 0 })
const renamingWs = ref<string | null>(null)
const renameDraft = ref('')

function onTabContextMenu(e: MouseEvent, ws: Workspace) {
  e.preventDefault()
  menuWs.value = ws
  menuPos.value = { x: e.clientX, y: e.clientY }
}
function closeMenu() { menuWs.value = null }

/** 需求1：隐藏台——从顶栏与快捷键中摘除，汇聚到「隐藏台」下拉 */
function hideDeckFromTab() {
  const ws = menuWs.value
  if (!ws) return
  const live = store.data!.workspaces.find(w => w.id === ws.id)
  if (live) {
    live.hidden = true
    store.persist()
    showToast(`已隐藏「${wsDisplayNameOf(ws)}」· 在顶栏「策展台库」中可重新展示`)
    if (activeTab.value === ws.id) navigate('/')
  }
  closeMenu()
}
function showDeck(id: string) {
  const live = store.data!.workspaces.find(w => w.id === id)
  if (live) {
    live.hidden = false
    store.persist()
    showToast(`已展示「${wsDisplayNameOf(live)}」`)
  }
  deckLibraryOpen.value = false
}

function startRename() {
  if (!menuWs.value) return
  renamingWs.value = menuWs.value.id
  renameDraft.value = wsDisplayNameOf(menuWs.value)
  closeMenu()
  setTimeout(() => {
    const input = document.getElementById('ws-rename-input') as HTMLInputElement
    input?.focus()
    input?.select()
  }, 50)
}
function confirmRename() {
  if (!renamingWs.value) return
  const ws = store.data!.workspaces.find(w => w.id === renamingWs.value)
  if (ws && renameDraft.value.trim()) {
    ws.name = `${ws.icon} ${renameDraft.value.trim()}`
    store.persist()
    showToast('已重命名')
  }
  renamingWs.value = null
}
function exportDeckFromTab() {
  const ws = menuWs.value
  closeMenu()
  if (!ws || !store.data) return
  const data = buildWorkspaceExportData(store.data, ws.id)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = workspaceFileName(ws)
  a.click()
  URL.revokeObjectURL(url)
  showToast('已导出策展台 JSON 备份')
}
async function cleanDeckMirrorsFromTab() {
  const ws = menuWs.value
  closeMenu()
  if (!ws || !store.data) return
  const count = (store.data.curationProjections || []).filter(row => row.targetWsId === ws.id).length
  if (!count) {
    showToast('本台没有镜像卡')
    return
  }
  if (!(await useConfirm({
    title: '清理本台镜像卡',
    message: `将移出本台全部 ${count} 张镜像卡（只删引用，源卡保留在资源卡池；需要时可在节点重新关联）。继续？`,
    confirmText: '确认清理',
  }))) return
  const removed = cleanWorkspaceMirrors(store.data, ws.id)
  store.persist()
  showToast(`已清理 ${removed} 张镜像卡（源卡保留在资源卡池）`)
}
/** 台签右键与台内设置共用同一个删除真源：台内卡进回收站，镜像只释放引用。 */
async function deleteDeckFromTab() {
  const ws = menuWs.value
  closeMenu()
  if (!ws || !store.data) return
  if (ws.id === CURATION_WS_ID) { showToast('ℹ 「资源卡池」是系统空间，不在此删除'); return }
  const { deckCardCount, deleteDeck, restoreDeck } = await import('@/shared/utils/compassCrud')
  const n = deckCardCount(store.data, ws.id)
  const argCount = (store.data.argCards || []).filter(c => c.workspaceId === ws.id && !c.deletedAt).length
  if (!(await useConfirm({
    title: '删除策展台',
    message: `确定删除策展台「${wsDisplayNameOf(ws)}」？\n其中 ${n} 张本台资源卡、${argCount} 张论证卡与全部分类将移入回收站；本台镜像引用会释放，资源卡池里的源卡、标签与附件不变。\n台内卡片不会迁入资源卡池，3 秒内可撤销。`,
    confirmText: '删除策展台',
  }))) return
  const snap = deleteDeck(store.data, ws.id)
  if (!snap) { showToast('⚠ 该策展台已不存在'); return }
  store.persist()
  try {
    window.dispatchEvent(new CustomEvent('zy:curation-history-reset', { detail: { workspaceId: ws.id } }))
  } catch { /* 非浏览器上下文无画布历史 */ }
  if (activeWorkspaceId.value === ws.id) navigate('/')
  showToast(`已删除策展台「${wsDisplayNameOf(ws).slice(0, 14)}」· ${snap.cardIds.length} 张本台卡、${snap.argCardIds.length} 张论证卡进回收站`, {
    label: '撤销',
    cb: () => {
      if (!store.data) return
      restoreDeck(store.data, snap)
      store.persist()
      showToast(`已恢复策展台「${wsDisplayNameOf(ws).slice(0, 14)}」`)
    },
  }, { duration: DECK_DELETE_UNDO_WINDOW_MS, sticky: false, undoWindowMs: DECK_DELETE_UNDO_WINDOW_MS })
}

// ===== 全局快捷键 =====
// Esc 关闭弹窗；修饰键+数字 = 应用内切台（V3.7.0 R179 拍板：1 调度台 / 2 方向台 / 3+ 策展台——资源台退役后顺延）
// 调度台刷新自动回首页。
function isEditableTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
}
/** 画布内的 ? 由 CurationMindMap 自己处理，避免被全局快捷键面板在捕获阶段截走。 */
function isMindmapShortcutTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t?.closest('.mindmap-shell')
}
function isQuestionKey(e: KeyboardEvent): boolean {
  return e.key === '?' || (e.key === '/' && e.shiftKey)
}

function switchToIndex(n: number) {
  // V3.7.0（R179）拍板改口径：**Alt+1 调度台（落地首页）/ Alt+2 方向台 / Alt+3.. 用户策展台**
  // （台签顺序计数，拖拽改序后数字键跟随顺序，不绑定具体台）。
  // 旧口径 R117（1=调度台 / 2=方向台 / 3=资源台 / 4+ 策展台）随资源台退役废止，策展台顺延到 3 号位。
  if (n === 1) { navigate('/'); return }
  if (n === 2) { openCompass(); return }
  const ws = store.workspaces[n - 3]
  if (ws) navigate(`/workspace/${ws.id}`)
  else showToast(`没有第 ${n} 号台（当前共 ${store.workspaces.length} 个策展台）`)
}

// ===== 第廿九轮：策展台 Tab 拖拽排序 =====
let dragWsId: string | null = null
const wsDropMark = ref('')
function onWsTabDragStart(e: DragEvent, ws: Workspace) {
  dragWsId = ws.id
  e.dataTransfer?.setData('text/plain', ws.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onWsTabDragOver(e: DragEvent, ws: Workspace) {
  if (!dragWsId || dragWsId === ws.id) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const after = (e.clientX - rect.left) / rect.width > 0.5
  wsDropMark.value = ws.id + (after ? '-r' : '-l')
}
function onWsTabDragLeave(ws: Workspace) {
  if (wsDropMark.value.startsWith(ws.id)) wsDropMark.value = ''
}
function onWsTabDragEnd() { dragWsId = null; wsDropMark.value = '' }
function onWsTabDrop(e: DragEvent, ws: Workspace) {
  e.preventDefault(); e.stopPropagation()
  const after = wsDropMark.value.endsWith('-r')
  wsDropMark.value = ''
  if (!dragWsId || dragWsId === ws.id) { dragWsId = null; return }
  // 顺序权威=导航顺序：按插入位重排后全量规整 order 回写（B8 教训）
  const list = [...store.workspaces]
  const from = list.findIndex(w => w.id === dragWsId)
  if (from < 0) { dragWsId = null; return }
  const [moved] = list.splice(from, 1)
  const ti = list.findIndex(w => w.id === ws.id)
  if (ti < 0) { list.splice(from, 0, moved); dragWsId = null; return }
  list.splice(after ? ti + 1 : ti, 0, moved)
  list.forEach((w, i) => { w.order = i })
  store.persist()
  dragWsId = null
  showToast('已调整策展台顺序')
}

function onGlobalKeydown(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    // V3.9.1：只有全局浮层真的开着时才拦截 Esc。
    // 旧实现无条件 closeAll + return，捕获阶段先于页面 Esc，导致方向树「来源感知返回」永远收不到 Esc。
    if (globalPopups.value?.activePanel) {
      globalPopups.value.closeAll()
      return
    }
  }
  // V4.15.0：一键展开/折叠当前页面左侧模块（应用内自定义快捷键，默认 Alt+B）
  if (!isEditableTarget(e)) {
    const railCombo = getToggleRailShortcut()
    if (railCombo && matchesShortcutCombo(e, railCombo)) {
      e.preventDefault()
      window.dispatchEvent(new CustomEvent('zy:toggle-rail'))
      return
    }
  }
  // V3.9.1：应用内切台键固定为 Alt+1…9（设置页只读）。旧 wsSwitchMod 仅兼容存量数据，不再影响行为。
  const modPressed = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
  // B3：? 呼出快捷键速查
  if (isQuestionKey(e) && !isEditableTarget(e)) {
    if (isMindmapShortcutTarget(e)) return
    e.preventDefault()
    gpOpen('shortcuts')
    return
  }
  if (modPressed && /^Digit[1-9]$/.test(e.code) && !isEditableTarget(e)) {
    e.preventDefault()
    switchToIndex(Number(e.code.slice(5)))
  }
}
onMounted(async () => {
  window.addEventListener('keydown', onGlobalKeydown, true)
  scheduleInteractionPrefetch()
  // R131-C6a：启动 idle 预热退役——每开一个新标签页都后台拉 ~312KB 拼音字典，与「按需加载」交付口径相悖；
  // 字典改由搜索面板打开时 ensurePinyin（GlobalPopups）/ 网页浮层唤起时（overlay-impl）加载，
  // pinyinReady 就绪后结果链自动补跑拼音命中（V2.21 既有机制），首屏与多标签页内存不再为该预热买单。
  // 第卅六轮 REQ-038：初始化时拉一次容量，给顶栏备份提醒红点用
  refreshBytes().catch(() => {})
  // 监听 storage onChanged，更新容量（兜底：首次安装或 import 后变化）
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes as Record<string, chrome.storage.StorageChange>)[K.DATA]) {
        refreshBytes().catch(() => {})
      }
    })
  } catch (e) { console.warn('[zy] storage.onChanged 监听注册失败（扩展上下文失效），容量红点将不会实时更新', e) }
  // 第卅六轮 REQ-038：保存失败（quota/serial）→ Toast 告警
  // R159（T1）：全局撤销（Ctrl/Cmd+Z）——最近一次可撤销操作（窗口 9 秒）
  installGlobalUndo((m) => showToast(m))
  // R159（T5）：启动期清理遗留键（V1 时代 lm_data_v5*，一次性、幂等）
  cleanupLegacyKeys()
  // R159（T3）：落盘状态（顶栏极轻量状态点；saved 2 秒后回落 idle）
  // 第卅六轮 REQ-038：保存失败（quota/serial）→ Toast 告警（R159：错误态带「下一步动作」）
  subscribeSaveError((e) => {
    const tag = e.kind === 'quota' ? '配额超限' : e.kind === 'serial' ? '序列化失败' : '写入异常'
    const sz = e.bytesInUse != null ? `（已达 ${Math.round(e.bytesInUse / 1024)} KB）` : ''
    const act = e.kind === 'quota'
      ? { label: '清理回收站', cb: () => { clearLastSaveError(); navigate('/recycle') } }
      : { label: '查看', cb: () => { clearLastSaveError(); navigate('/settings?page=about') } }
    showToast(`数据保存失败（${tag}${sz}），请清理或导出后重试`, act)
  })
  // 监听 background 发来的消息（扩展快捷键触发）
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'zy-ping') { sendResponse({ ok: true }); return true }
    if (msg?.type === 'zy-where') { sendResponse({ path: route.path }); return true }
    if (msg?.type === 'zy-open-search') gpOpen('search')
    else if (msg?.type === 'zy-open-capture') gpOpen('capture')
    else if (msg?.type === 'zy-open-curiosity') gpOpen('curio')
    else if (msg?.type === 'zy-open-task-capture') gpOpen('taskcapture')
    else if (msg?.type === 'zy-open-topic-capture') gpOpen('topiccapture')
    else if (msg?.type === 'zy-sync-cloud-now') window.dispatchEvent(new CustomEvent('zy:sync-cloud-now'))
    else if (msg?.type === 'zy-open-today-battle') openTodayBattleView()
    else if (msg?.type === 'zy-toggle-rail') window.dispatchEvent(new CustomEvent('zy:toggle-rail'))
    // 策展台单例定位（G）：跳转到目标策展台并高亮资源卡
    // ★R4-E：隐藏池卡（zy-curation）不是一枚 workspace 实体，走 resourceLocateRoute 落调度台资源卡池，
    //   否则跳 /workspace/zy-curation 必落「策展台不存在」死页（采集后按 Enter 就是这条路径）
    else if (msg?.type === 'zy-locate') {
      const wsId: string = msg.wsId || ''
      const hl: string = msg.hl || ''
      if (wsId) {
        const t = resourceLocateRoute(wsId)
        router.push({ path: t.path, query: hl ? { hl, ...t.query } : t.query })
      }
    }
    // 通用路由跳转（B4：搜索结果定位任务/好奇心；第卅六轮扩展 drawer 参数）
    else if (msg?.type === 'zy-route') {
      if (msg.route) router.push(msg.route).catch(() => {})
      // R67-F4：模块直达锚点（好奇心培养/项目调度）——路由落位后派发全局事件
      if (msg.anchor) {
        const anchor = String(msg.anchor)
        setTimeout(() => window.dispatchEvent(new CustomEvent('zy-goto-anchor', { detail: anchor })), 150)
      }
      if (msg.drawer && (msg.drawer as any).kind && (msg.drawer as any).id) {
        // 微延迟，等 router 切到目标页 + 对应组件 onMounted 注册监听
        setTimeout(() => emitOpenDrawer(msg.drawer), 80)
      }
    }
    // R49-I4：background 命令透传 toast（资源台占位提示等）
    else if (msg?.type === 'zy-toast' && msg.text) {
      showToast(String(msg.text))
    }
    // R4-Fb：不可注入页的降级出口——background 把用户带进应用后请求开对应面板（采集 / 好奇 / 任务）
    else if (msg?.type === 'zy-quick-panel') {
      const p = String(msg.panel || '')
      if (p === 'capture' || p === 'curio' || p === 'taskcapture' || p === 'topiccapture') gpOpen(p)
    }
  })
  // R67-F4：background 开的新页带模块直达标记（?zy-anchor=curiosity|project）→ 视图挂载后定位闪烁
  const zyAnchor = new URLSearchParams(location.search).get('zy-anchor')
  if (zyAnchor) setTimeout(() => window.dispatchEvent(new CustomEvent('zy-goto-anchor', { detail: zyAnchor })), 900)
  // R4-Fb：一个已开的新标签页都没有时，background 直接开 ?zy-panel=<capture|curio|taskcapture>
  const zyPanel = new URLSearchParams(location.search).get('zy-panel')
  if (zyPanel === 'capture' || zyPanel === 'curio' || zyPanel === 'taskcapture' || zyPanel === 'topiccapture') setTimeout(() => gpOpen(zyPanel), 700)
  // 浏览器快捷键：无已开知源页时由 background 带一次性动作打开。
  const zyAction = new URLSearchParams(location.search).get('zy-action')
  if (zyAction === 'sync-cloud') {
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('zy:sync-cloud-now'))
      const url = new URL(location.href)
      url.searchParams.delete('zy-action')
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }, 850)
  }
  if (zyAction === 'today-battle') {
    setTimeout(() => {
      openTodayBattleView()
      const url = new URL(location.href)
      url.searchParams.delete('zy-action')
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }, 850)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown, true)
  if (prefetchTimer) { clearTimeout(prefetchTimer); prefetchTimer = null }
  if (prefetchIdle != null && 'cancelIdleCallback' in window) {
    window.cancelIdleCallback(prefetchIdle)
    prefetchIdle = null
  }
})

// R45-5（V2.20.0）：资源引擎 Tab 角标彻底移除——不做任务管理平台，去掉任务数催办感（理念对齐：项目驱动）

// 第卅六轮 REQ-038：备份提醒红点（30 天未导出 或 容量超 50 MB，且开关启用）
// 第卅八轮 V2.14.3：已申请 unlimitedStorage 容量不受限，5MB 提醒线失去意义 → 上调 50MB（用户拍板）
const BACKUP_REMIND_DAYS = 30
const BACKUP_REMIND_BYTES = 50 * 1024 * 1024
const bytesInUse = ref(0)
async function refreshBytes() { bytesInUse.value = await getBytesInUse() }
const backupReminderDot = computed(() => {
  const ui: any = store.ui || {}
  if (ui.backupReminderEnabled === false) return false
  const last = typeof ui.lastBackupAt === 'number' ? ui.lastBackupAt : 0
  const ageDays = last ? (Date.now() - last) / 86400000 : Infinity
  if (ageDays > BACKUP_REMIND_DAYS) return true
  if (bytesInUse.value > BACKUP_REMIND_BYTES) return true
  return false
})

</script>

<template>
  <div class="app-shell" :class="{ 'oppo-workspace': activeTab === 'home' || activeTab === 'compass' || activeTab === 'profile' }" data-a11y-container @click="menuWs && closeMenu(); themeOpen && (themeOpen = false); moreOpen && (moreOpen = false); deckLibraryOpen && (deckLibraryOpen = false)">
    <!-- R168：AI 徽标的图形定义，全站只挂这一份（各入口走 `<use href="#zy-ai-mark">`）——
         见 AiMarkSymbol.vue：一屏 32 枚徽标原样是 224 个 DOM 节点，现降到 64 个 -->
    <AiMarkSymbol />
    <header class="topbar">
      <div class="topbar-inner" :class="topbarAlign">
      <nav class="tabs">
        <!-- 品牌位 = logo + 知源 ownway。
             W5（V3.8.5）#6：点击 = 打开今日战报（脉冲动画 + HeatmapModule 消费请求） -->
        <div class="brand-chip" :class="{ pulsing: brandPulse, active: activeTab === 'profile' }" title="画像洞察 · 点击查看我的画像与洞察"
          role="button" tabindex="0" @click="onBrandClick" @keydown.enter.prevent="onBrandClick" @keydown.space.prevent="onBrandClick">
          <img :src="logoUrl" class="brand-logo" alt="知源 ownway" />
          <span class="brand-name">知源</span>
          <span class="brand-en">ownway</span>
        </div>
        <!-- 固定页：调度台 / 方向台（V3.7.0 R179：资源台退役，资源卡管理收敛到调度台「3张卡」） -->
        <div class="tab" v-pressable :class="{active: activeTab === 'home'}" @click="navigate('/')">调度台</div>
        <div class="tab" v-pressable :class="{active: activeTab === 'compass'}" @click="openCompass">
          <Icon name="compass" :size="15" />方向台
        </div>

        <div class="tab-divider" />

        <!-- 策展台列表（第廿九轮：Tab 拖拽排序，仅策展台区间内换位，固定页锚点不变） -->
        <div
          v-for="ws in visibleWorkspaces" :key="ws.id"
          class="tab" v-pressable :class="{active: activeTab === ws.id, 'drop-line-l': wsDropMark === ws.id + '-l', 'drop-line-r': wsDropMark === ws.id + '-r'}"
          :draggable="renamingWs !== ws.id"
          @click="navigate(`/workspace/${ws.id}`)"
          @contextmenu="onTabContextMenu($event, ws)"
          @dragstart="onWsTabDragStart($event, ws)" @dragend="onWsTabDragEnd"
          @dragover="onWsTabDragOver($event, ws)" @dragleave="onWsTabDragLeave(ws)" @drop="onWsTabDrop($event, ws)"
        >
          <template v-if="renamingWs === ws.id">
            <input
              id="ws-rename-input"
              v-model="renameDraft"
              class="tab-rename-input"
              @click.stop
              @keydown.enter="confirmRename"
              @keydown.esc="renamingWs = null"
              @blur="confirmRename"
            />
          </template>
          <template v-else>
            <span><template v-if="ws.icon">{{ ws.icon }}</template><Icon v-else name="folder" :size="13"/></span>{{ wsDisplayNameOf(ws) }}
          </template>
        </div>

        <!-- V4.2.0：溢出台与隐藏台合并为建设性的「策展台库」，不再各自争抢导航位置。 -->
        <div v-if="deckLibraryCount > 0" class="tab tab-deck-library"
          v-pressable :class="{ active: deckLibraryOpen }"
          :title="`策展台库 · ${deckLibraryCount} 个台可展开或恢复`"
          @click.stop="toggleDeckLibrary">
          <Icon name="layers" :size="13"/> 策展台库
          <span class="tab-count-badge">{{ deckLibraryCount }}</span>
        </div>

        <!-- 新增策展台 -->
        <div v-if="addingWs" class="tab adding">
          <input
            id="ws-name-input"
            v-model="newWsName"
            class="tab-rename-input"
            placeholder="策展台名称…"
            @keydown.enter="confirmAddWs"
            @keydown.esc="addingWs = false"
            @blur="confirmAddWs"
          />
        </div>
        <div v-else class="tab tab-add" v-pressable title="新增策展台" @click="addWorkspace">＋</div>

        <!-- 折叠/展开 -->
        <div v-if="store.workspaces.length > 1" class="tab tab-collapse"
          v-pressable
          :title="workspacesCollapsed ? '展开策展台' : '收起策展台'"
          @click="workspacesCollapsed = !workspacesCollapsed">
          {{ workspacesCollapsed ? '»' : '«' }}
        </div>
      </nav>

      <div class="topbar-right">
        <!-- 高频入口只保留：云同步 / 搜索 / 更多。保存状态进入页面底部状态轨，顶栏不再用呼吸点提示。 -->
        <CloudSyncButton />
        <div class="icon-btn" v-pressable title="全局搜索 (Ctrl+K)" @click="gpOpen('search')"><Icon name="search" :size="16" /></div>
        <div class="more-control">
          <div class="icon-btn icon-btn-bell" v-pressable :class="{ 'has-dot': backupReminderDot, active: moreOpen }" title="更多" :aria-expanded="moreOpen" @click="toggleMore">
            <Icon name="menu" :size="16" />
            <span v-if="backupReminderDot" class="bell-dot" title="建议导出备份" />
          </div>
          <Transition name="fade">
            <div v-if="moreOpen" class="more-menu" data-a11y-container @click.stop>
              <div class="more-section-title">外观主题</div>
              <div class="theme-dropdown more-theme-grid">
                <button
                  v-for="t in themes" :key="t.id"
                  class="theme-option" :class="{ active: store.theme === t.id }"
                  :title="t.name"
                  @click="selectTheme(t.id)"
                >
                  <span class="theme-swatch" aria-hidden="true"><i :style="{ background: t.palette[0] }"></i><i :style="{ background: t.palette[1] }"></i><i :style="{ background: t.palette[2] }"></i></span>
                  <span class="theme-name">{{ t.name }}</span>
                  <span v-if="store.theme === t.id" class="theme-check"><Icon name="check" :size="12"/></span>
                </button>
              </div>
              <div class="more-divider" />
              <button class="more-item" type="button" @click="openMoreSettings"><Icon name="settings" :size="14"/> 全局设置 <span v-if="backupReminderDot" class="more-hint">建议导出备份</span></button>
            </div>
          </Transition>
        </div>
      </div>
      </div><!-- /topbar-inner（R105-F2：顶栏与正文容器对齐） -->
    </header>

    <main class="page-container">
      <template v-if="!renderError">
        <!-- C1：移除 out-in 过渡（每次切换强制串行两段动画 ~300ms），切换即时渲染
             R65-F7：KeepAlive 缓存调度台/资源台/策展台三主视图——切台免重挂载（595ms 基线的主要构成）；
             三视图均以 store 响应式数据为源，缓存仅省去 DOM 重建与首次计算
             R73（R16 收敛）：资源台两入口合一后不再有独立视图；R74 旧入口组件已删除。
             R148-P1a：设置页与回收站纳入缓存——设置页 3500+ 行、挂载即算 lcCards/gFlat/tagUsage，
             每次进都全量重挂是"切模块卡"的主要来源之一（实测冷挂 190ms / 二挂 101ms） -->
        <router-view v-slot="{ Component }">
          <keep-alive include="CompassHomeView,CompassDeckView,WorkspaceView,CompassTreeView,ProjectCurationView,GlobalSettingsView,ProfileInsightsView">
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </template>
      <!-- B30a：渲染错误兜底卡片（替代黑屏，保持系统可用） -->
      <div v-else class="render-error">
        <div class="re-icon"><Icon name="warn" :size="13"/></div>
        <div class="re-title">页面渲染出错（已拦截，系统其余功能不受影响）</div>
        <div class="re-msg">{{ renderError }}</div>
        <div class="re-actions">
          <button class="re-btn" @click="renderError = null"><Icon name="refresh" :size="13"/> 重试渲染</button>
          <button class="re-btn" @click="reloadPage">刷新页面</button>
        </div>
        <div class="re-hint"><Icon name="bulb" :size="13"/> 若反复出现，请按 F12 打开控制台截图完整报错并反馈</div>
      </div>
    </main>

    <!-- 右键菜单 -->
    <Teleport to="body">
      <div v-if="deckLibraryOpen" class="ctx-menu deck-library-menu" data-a11y-container
        :style="{ left: deckLibraryPos.left + 'px', top: deckLibraryPos.top + 'px', position: 'fixed' }" @click.stop>
        <div class="deck-library-head">
          <span><Icon name="layers" :size="13"/> 策展台库</span>
          <small>{{ deckLibraryCount }} 个</small>
        </div>
        <template v-if="deckOverflowWorkspaces.length">
          <div class="ctx-title">已展示 · 收在库中</div>
          <div v-for="ws in deckOverflowWorkspaces" :key="ws.id" class="ctx-item hidden-ws-row">
            <button class="hidden-ws-name" type="button" @click="deckLibraryOpen = false; navigate('/workspace/' + ws.id)">
              <template v-if="ws.icon">{{ ws.icon }}</template><Icon v-else name="folder" :size="13"/> {{ wsDisplayNameOf(ws) }}
            </button>
          </div>
        </template>
        <template v-if="store.hiddenWorkspaces.length">
          <div class="ctx-title">已隐藏</div>
          <div v-for="ws in store.hiddenWorkspaces" :key="ws.id" class="ctx-item hidden-ws-row">
            <button class="hidden-ws-name" type="button" @click="showDeck(ws.id); navigate('/workspace/' + ws.id)">
              <template v-if="ws.icon">{{ ws.icon }}</template><Icon v-else name="folder" :size="13"/> {{ wsDisplayNameOf(ws) }}
            </button>
            <button class="hidden-ws-eye" type="button" title="重新展示到顶栏" @click="showDeck(ws.id)">
              <Icon name="eye" :size="13"/> 展示
            </button>
          </div>
        </template>
        <div class="deck-library-empty" v-if="!deckOverflowWorkspaces.length && !store.hiddenWorkspaces.length">所有策展台都已在顶栏展示</div>
      </div>
      <div v-if="menuWs" class="ctx-menu" data-a11y-container :style="{ left: menuPos.x + 'px', top: menuPos.y + 'px' }" @click.stop>
        <div class="ctx-item" v-pressable @click="startRename"><Icon name="edit" :size="13"/> 重命名</div>
        <div class="ctx-item" v-pressable @click="hideDeckFromTab"><Icon name="eyeoff" :size="13"/> 隐藏（收进顶栏「策展台库」）</div>
        <div class="ctx-item" v-pressable @click="exportDeckFromTab"><Icon name="download" :size="13"/> 导出 JSON 备份</div>
        <div class="ctx-item" v-pressable @click="cleanDeckMirrorsFromTab"><Icon name="broom" :size="13"/> 清理本台镜像卡</div>
        <div class="ctx-item danger" v-pressable @click="deleteDeckFromTab"><Icon name="trash" :size="13"/> 删除策展台</div>
      </div>
    </Teleport>

    <GlobalPopups v-if="gpMounted" ref="globalPopups" />
    <ResourceDetailDrawer v-if="detailDrawerMounted" />
    <TopicDetailDrawer v-if="topicDrawerMounted" />
    <CuriosityDetailHost v-if="curioDrawerMounted" details-only details-host="global" />
    <Toast />
    <ConfirmDialog />
  </div>
</template>

<style scoped>
.app-shell { min-height: 100vh; display: flex; flex-direction: column; }
.oppo-workspace .topbar { border-bottom-color: color-mix(in srgb, var(--accent) 18%, var(--border)); }
.oppo-workspace .tab.active { color: var(--accent-ink); background: var(--accent-light); }
.oppo-workspace .tab:hover:not(.active) { background: color-mix(in srgb, var(--accent) 6%, transparent); }
/* R123（原型）：顶栏 48px（原 56px），对齐原型 top-nav */
.topbar { position: sticky; top: 0; z-index: var(--z-sticky); height: 48px; display: flex; background: var(--surface); border-bottom: 1px solid var(--border); }
/* R106（F2）：顶栏内容容器按路由对齐各页正文容器（左缘一致） */
.topbar-inner { flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; }
/* R155-①：全局容器统一 1440（原注释写 1560，但 align-page 实际早已是 1440 ⇒ 属注释漂移，非事实）。
   设置页 1200 / 手册 1120 一并对齐到 1440，并把 padding 统一为 36px——
   仅统一 max-width 而留不同 padding，左缘仍会差 12px，"跨台对齐"不成立。 */
.topbar-inner.align-page { max-width: 1440px; margin: 0 auto; padding: 0 36px; }
.topbar-inner.align-settings { max-width: 1440px; margin: 0 auto; padding: 0 36px; }
.topbar-inner.align-manual { max-width: 1440px; margin: 0 auto; padding: 0 36px; }
.brand-chip:focus-visible, .tab:focus-visible, .icon-btn:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
.tabs { display: flex; align-items: center; gap: 2px; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
/* 品牌位（logo 16px + 知源 13px/700 + ownway 11px 次要字） */
.brand-chip { display: flex; align-items: center; gap: 6px; margin-right: var(--sp-3); padding: var(--sp-1) var(--sp-2); border-radius: var(--work-card-radius); cursor: pointer; flex-shrink: 0; transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.brand-chip:hover { background: var(--surface-2); }
/* M6（B7-e · V3.8.40）：热区下限 28px。顶栏三处点击目标实测只有 20.8 / 23px——
   规范 M6 写「热区保持 ≥28px」。用 min-height 撑**盒子**而不改内部字号与 padding：
   视觉密度一字未变（内容仍居中、字号仍 11~13px），只是可点区域够手指/触控板落点。
   ★为什么不用 padding 撑：padding 会把顶栏 48px 顶高、把左右 chip 的间距撑散，
     那是对"窄窗不破版"这条验收的净损失；min-height 不改变任何相邻元素的排布。 */
.brand-chip { min-height: 28px; }
/* V3.8.9（W9）：画像洞察页为当前页时品牌区高亮（accent-light 底 + accent 边）。
   ★修溢出：去掉 margin-left: -6px 负边距——topbar-inner.align-page 的左 padding 仅 36px，
   负边距 + pulsing 光晕会把高亮推到顶栏容器外，窄窗口下视觉上溢出屏幕左缘。 */
.brand-chip.active { background: var(--accent-light); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent); }
/* W5（V3.8.5）#6：点击战报的脉冲反馈（两轮光晕，约 1.1s 后复位） */
.brand-chip.pulsing { animation: brandPulse 0.55s ease-in-out 2; }
@keyframes brandPulse { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 50% { box-shadow: 0 0 0 6px var(--accent-light); } }
.brand-chip .brand-logo { width: 16px; height: 16px; border-radius: 4px; flex-shrink: 0; }
.brand-chip .brand-name { font-size: var(--fs-body); font-weight: 700; letter-spacing: -.01em; color: var(--text); white-space: nowrap; }
.brand-chip .brand-en { font-size: var(--fs-caption); font-weight: 400; color: var(--text-3); letter-spacing: .02em; white-space: nowrap; }
/* R123（原型）：tab 6×12、active = 知源蓝浅填充块（accent-light + accent 600），下划线退役
   R175（原型 nav-tab-item）：padding 6×12→5×11、圆角 xs→sm，其余口径不变 */
.tab { min-height: 28px; padding: var(--sp-1) var(--sp-3); border-radius: var(--work-card-radius); font-size: var(--fs-body); font-weight: 400; color: var(--text-2); cursor: pointer; display: flex; align-items: center; gap: 7px; transition: color var(--dur) ease, background var(--dur) ease; position: relative; white-space: nowrap; flex-shrink: 0; }
.tab:hover { background: var(--surface-2); color: var(--text); }
.tab.active { color: var(--accent-ink); background: var(--accent-light); font-weight: 600; }
/* R45-5：.badge 样式随角标移除一并清理（全应用已无渲染点） */
.tab-divider { width: 1px; height: 20px; background: var(--border); margin: 0 6px; flex-shrink: 0; }
/* V3.7.0（R179）：.tab-reserved（R49 资源台占位）随资源台退役清理——全应用已无渲染点 */
.tab.drop-line-l { box-shadow: inset 2px 0 0 var(--accent); }
.tab.drop-line-r { box-shadow: inset -2px 0 0 var(--accent); }
.tab-add { min-height: 28px; padding: var(--sp-1) var(--sp-2); color: var(--text-3); font-size: 16px; font-weight: 400; }
.tab-add:hover { color: var(--accent); }
.tab-collapse { min-height: 28px; padding: var(--sp-1) var(--sp-2); color: var(--text-3); font-size: var(--fs-body); }
.tab-rename-input { border: 1px solid var(--accent); border-radius: 6px; padding: 2px 8px; font-size: var(--fs-body); font-family: inherit; outline: none; width: 100px; background: var(--surface); color: var(--text); box-shadow: 0 0 0 3px var(--accent-glow); }
.tab.adding { padding: var(--sp-1) var(--sp-2); }
/* B30a：错误边界卡片 */
.render-error { margin: 60px auto; max-width: 520px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 32px 30px; text-align: center; box-shadow: var(--shadow); }
.render-error .re-icon { font-size: 38px; margin-bottom: 10px; }
.render-error .re-title { font-size: var(--fs-title); font-weight: 700; color: var(--text); margin-bottom: 8px; }
.render-error .re-msg { font-size: var(--fs-sub); color: var(--tag-danger-text); background: var(--tag-danger-bg); border-radius: 8px; padding: 8px 12px; word-break: break-all; margin-bottom: 16px; }
.render-error .re-actions { display: flex; gap: 10px; justify-content: center; margin-bottom: 12px; }
.render-error .re-btn { padding: 8px 18px; border-radius: 9px; border: 1px solid var(--accent); background: var(--accent); color: #fff; font-size: var(--fs-body); font-weight: 600; cursor: pointer; font-family: inherit; }
.render-error .re-btn:hover { background: var(--accent-hover); }
.render-error .re-hint { font-size: var(--fs-caption); color: var(--text-3); }

.topbar-right { display: flex; align-items: center; gap: var(--sp-2); flex-shrink: 0; }
.more-control { position: relative; }
.more-menu {
  position: absolute;
  top: calc(100% + 7px);
  right: 0;
  z-index: var(--z-overlay);
  width: 276px;
  padding: var(--sp-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--work-panel-radius);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}
.more-section-title { padding: 3px 5px 7px; color: var(--text-3); font-size: var(--fs-micro); font-weight: 600; letter-spacing: .04em; }
.more-menu .more-theme-grid { position: static; width: auto; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: transparent; }
.more-divider { height: 1px; margin: 7px 4px; background: var(--border); }
.more-item { width: 100%; min-height: 34px; display: flex; align-items: center; gap: var(--sp-2); padding: 6px 8px; border: 0; border-radius: var(--work-control-radius); background: transparent; color: var(--text-2); font: inherit; font-size: var(--fs-caption); text-align: left; cursor: pointer; }
.more-item:hover, .more-item:focus-visible { background: var(--surface-2); color: var(--text); outline: none; }
.more-hint { margin-left: auto; color: var(--accent-ink); font-size: var(--fs-micro); }
.icon-btn.active { border-color: var(--border-strong); background: var(--surface-3); color: var(--text); }
.theme-dropdown { position: absolute; top: calc(100% + 6px); right: 0; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow-lg); padding: 6px; width: 276px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; z-index: var(--z-overlay); }
/* ★S4：选项从「一行文字 + 单色圆点」改成样例卡——三色圆点给出"换过去是什么样"的信息，
   当前态靠 accent 描边 + ✓ 双信号（只描边在浅色主题里偏弱）。用原生 button 顺带把
   键盘可达从"Tab 到不了"改成"Tab 能到"（G4 棘轮只许降）。 */
.theme-option { display: flex; align-items: center; gap: 7px; padding: 7px 8px; border: 1px solid transparent; border-radius: var(--radius-sm); font-size: var(--fs-caption); color: var(--text-2); cursor: pointer; transition: all .1s; background: transparent; font-family: inherit; text-align: left; }
.theme-option:hover { background: var(--surface-3); color: var(--text); }
.theme-option.active { color: var(--accent-ink); background: var(--accent-light); border-color: var(--accent); font-weight: 600; }
.theme-swatch { display: inline-flex; gap: 2px; flex-shrink: 0; }
.theme-swatch i { width: 8px; height: 8px; border-radius: 50%; display: block; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 16%, transparent); }
.theme-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.theme-check { margin-left: auto; font-size: var(--fs-caption); color: var(--accent); display: inline-flex; flex-shrink: 0; }
.fade-enter-active, .fade-leave-active { transition: opacity var(--dur), transform var(--dur); }
.fade-enter-from, .fade-leave-to { opacity: 0; transform: translateY(-4px); }
.icon-btn { width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; border-radius: 8px; cursor: pointer; color: var(--text-2); transition: all var(--dur); font-size: 16px; position: relative; }
.icon-btn:hover { background: var(--surface-3); color: var(--text); }
/* 第卅六轮 REQ-038：备份提醒红点（顶栏设置按钮） */
.icon-btn-bell.has-dot .bell-dot { display: block; }
.bell-dot { display: none; position: absolute; top: 6px; right: 6px; width: 8px; height: 8px; border-radius: 50%; background: var(--danger); box-shadow: 0 0 0 2px var(--bg, #fff); }
.page-container { flex: 1; }



/* V4.2.0：溢出台与隐藏台统一收进「策展台库」。 */
.tab-deck-library { color: var(--text-3); }
.tab-deck-library.active { color: var(--accent-ink); background: var(--accent-light); }
.tab-count-badge { min-width: 16px; height: 16px; display: inline-grid; place-items: center; padding: 0 4px; border-radius: 999px; background: var(--surface-2); color: var(--text-3); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.tab-deck-library.active .tab-count-badge { background: var(--surface); color: var(--accent-ink); }
.deck-library-menu { width: 268px; max-height: min(440px, calc(100vh - 64px)); overflow-y: auto; padding: 6px; }
.deck-library-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 8px; color: var(--text); font-size: var(--fs-caption); font-weight: 700; }
.deck-library-head span { display: inline-flex; align-items: center; gap: 5px; }
.deck-library-head small { color: var(--text-3); font-size: var(--fs-micro); font-weight: 400; }
.deck-library-menu .ctx-title { margin-top: 3px; }
.deck-library-empty { padding: 18px 8px; color: var(--text-3); font-size: var(--fs-caption); text-align: center; }
.ctx-title { padding: 5px 9px 7px; font-size: var(--fs-caption); color: var(--text-4); border-bottom: 1px solid var(--border); margin-bottom: 4px; }
.hidden-ws-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.hidden-ws-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; border: none; background: none; padding: 0; font: inherit; color: inherit; text-align: left; }
.hidden-ws-name:hover { color: var(--accent); }
.hidden-ws-eye { display: inline-flex; align-items: center; gap: 3px; flex: none; padding: 2px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); color: var(--text-2); font-size: var(--fs-caption); cursor: pointer; font-family: inherit; }
.hidden-ws-eye:hover { border-color: var(--accent); color: var(--accent); }
.ctx-menu { position: fixed; z-index: var(--z-modal); background: var(--surface); border: 1px solid var(--border); border-radius: var(--work-card-radius); box-shadow: var(--shadow-lg); padding: var(--sp-1); min-width: 140px; }
.ctx-item { padding: var(--sp-2) var(--sp-3); border-radius: var(--work-control-radius); font-size: var(--fs-body); color: var(--text-2); cursor: pointer; transition: all .1s; }
.ctx-item:hover { background: var(--surface-3); color: var(--text); }
.ctx-item.danger:hover { background: color-mix(in srgb, var(--danger) 8%, transparent); color: var(--danger); }
@media (max-width: 960px) {
  .brand-chip { margin-right: var(--sp-2); }
  .brand-chip .brand-en { display: none; }
  .tab { padding: var(--sp-1) var(--sp-2); gap: var(--sp-1); }
  .tab-divider { margin: 0 var(--sp-1); }
}
</style>
