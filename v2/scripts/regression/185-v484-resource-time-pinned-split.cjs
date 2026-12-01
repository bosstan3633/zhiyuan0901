/**
 * V4.8.4（C）· 资源卡一级页：系统夹退役、顶置常用夹、采集时间 tab 与左右分栏。
 *
 * 锁定本轮拍板：
 *   ① 删除「今日采集 / 全部资源卡」系统夹；右侧改今日 / 近三日 / 近七日 tab；
 *   ② 顶置区只展示 pinned 自建常用夹，下方「我的常用夹」只展示未置顶夹，避免双区重复；
 *   ③ 排序与置顶口径统一走 resourceFoldersOf / toggleResourceFolderPinned，删除仍为软删；
 *   ④ 时间口径 importedAt || createdAt，倒序，只读资源池内未删除卡；
 *   ⑤ 单击详情、双击链接；右栏只浏览，不复制批量 / 镜像能力；
 *   ⑥ 左右拖拽默认 42 / 58，双击复位，宽度只存本机 localStorage；
 *   ⑦ <1100px 上下堆叠且拖拽禁用。
 *   V4.8.4 审计收口追加：
 *   ⑧ 无本地宽度时初值必须回到 42；资源时间行保存待处理 id，改点另一张重新计时，
 *      handTab / resourceTimeTab 切换都清 timer，双击不先弹详情。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR, segOf } = require('./helpers.cjs')

console.log('\n── V4.8.4 资源卡顶置 / 时间 tab / 左右分栏（185） ──')

const GRID = read('/newtab/components/compass/HomeResourceFolderGrid.vue')
const HOME = read('/newtab/views/CompassHome.vue')
const HOME_USE = read('/newtab/views/useCompassHome.ts')
const HOME_CSS = read('/newtab/views/CompassHome.css')
const DRAWER = read('/newtab/components/compass/ResourceFolderDrawer.vue')
const FOLDERS = read('/shared/storage/resourceFolders.ts')
const MODELS = read('/shared/models/index.ts')
const POOL = read('/newtab/components/compass/PoolCardsPanel.vue')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* 静态兜底 */ }

function loadFolderModule() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'storage', 'resourceFolders.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.resource-folders-v484.tmp.cjs')
  try {
    esbuild.buildSync({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: out,
      logLevel: 'silent',
      alias: { '@': path.resolve(SCRIPTS_DIR, '..', 'src') },
    })
    return require(out)
  } catch {
    return null
  } finally {
    try { fs.unlinkSync(out) } catch { /* 编译失败不留探针 */ }
  }
}

const FOLDER_MODULE = loadFolderModule()

check('V484-C1 系统夹退役：资源页不再渲染「今日采集 / 全部资源卡」系统夹，时间范围交给右栏 tab', () => {
  const template = GRID.slice(GRID.indexOf('<template>'))
  return !GRID.includes('class="hrf-section hrf-system"')
    && !GRID.includes('class="hrf-system-grid"')
    && !GRID.includes('hrf-system-folder')
    && !template.includes('今日采集')
    && !template.includes('全部资源卡 <em>')
    && !GRID.includes('openToday')
    && HOME_USE.includes("label: '今日采集'")
})

check('V484-C2「查看全部」仍打开完整资源卡抽屉，批量 / 镜像 / 右键能力留在 PoolCardsPanel', () => {
  return HOME.includes('function openAllResources()')
    && HOME.includes('resourceFolderGridRef.value?.openAll()')
    && HOME.includes('查看全部')
    && GRID.includes('function openAll(): void')
    && GRID.includes('<Drawer :open="allOpen" width="960px" title="全部资源卡"')
    && GRID.includes('<PoolCardsPanel hide-folder-entry />')
    && POOL.includes('<DeckBatchBar')
    && POOL.includes('openMirror(r)')
    && POOL.includes('@contextmenu="openCtx($event, r)"')
})

check('V484-C3 顶置区只收 pinned 夹，下方「我的常用夹」只收未置顶夹；无置顶时有轻量引导空态', () => {
  const pinned = segOf(GRID, 'class="hrf-section hrf-pinned"', '</section>')
  const custom = segOf(GRID, 'class="hrf-section hrf-custom"', '</section>')
  return GRID.includes("const pinnedFolders = computed<ResourceFolder[]>(() => folders.value.filter(folder => folder.pinned === true))")
    && GRID.includes('const pinnedModules = computed(() => {')
    && GRID.includes('return folderModules.value.filter(item => pinnedIds.has(item.folder.id))')
    && GRID.includes('const regularModules = computed(() => folderModules.value.filter(item => item.folder.pinned !== true))')
    && pinned.includes('v-for="item in pinnedModules"')
    && pinned.includes('class="hrf-pin-empty"')
    && pinned.includes('还没有置顶常用夹')
    && !pinned.includes('v-for="item in folderModules"')
    && custom.includes('v-for="item in regularModules"')
    && !custom.includes('v-for="item in folderModules"')
    && custom.includes('常用夹都已置顶')
})

check('V484-C4 模型补可选 pinned / deletedAt，旧数据缺省按 false / 未删处理', () => {
  return MODELS.includes('export interface ResourceFolder {')
    && /export interface ResourceFolder \{[\s\S]*?pinned\?: boolean/.test(MODELS)
    && /export interface ResourceFolder \{[\s\S]*?deletedAt\?: number/.test(MODELS)
    && FOLDERS.includes('export function resourceFoldersOf')
    && FOLDERS.includes('.filter(folder => !isResourceFolderDeleted(folder))')
    && FOLDERS.includes('(Number(!!b.pinned) - Number(!!a.pinned))')
    && FOLDERS.includes('|| ((a.order ?? 0) - (b.order ?? 0))')
    && FOLDERS.includes('|| (a.createdAt - b.createdAt)')
})

check('V484-C4★行为：置顶优先 → order → createdAt；软删夹不进结果，置顶与取消置顶即时生效', () => {
  if (!FOLDER_MODULE) {
    return FOLDERS.includes('Number(!!b.pinned)') && FOLDERS.includes('folder.deletedAt = at')
  }
  const data = {
    resourceFolders: [
      { id: 'a', name: 'A', pinned: false, order: 2, createdAt: 10, updatedAt: 10 },
      { id: 'b', name: 'B', pinned: true, order: 9, createdAt: 20, updatedAt: 20 },
      { id: 'c', name: 'C', pinned: false, order: 1, createdAt: 30, updatedAt: 30 },
      { id: 'dead', name: '已删', pinned: false, order: 0, createdAt: 40, updatedAt: 40, deletedAt: 99 },
    ],
    resourceFolderMirrors: [],
    resources: [],
  }
  const before = FOLDER_MODULE.resourceFoldersOf(data).map(folder => folder.id).join(',')
  const pinned = FOLDER_MODULE.toggleResourceFolderPinned(data, 'c', 100)
  const afterPin = FOLDER_MODULE.resourceFoldersOf(data).map(folder => folder.id).join(',')
  const removed = FOLDER_MODULE.deleteResourceFolder(data, 'b', 101)
  const afterDelete = FOLDER_MODULE.resourceFoldersOf(data).map(folder => folder.id).join(',')
  return before === 'b,c,a'
    && pinned.ok === true
    && data.resourceFolders.find(folder => folder.id === 'c').pinned === true
    && afterPin === 'c,b,a'
    && removed.ok === true
    && data.resourceFolders.find(folder => folder.id === 'b').deletedAt === 101
    && afterDelete === 'c,a'
})

check('V484-C5 文件夹卡与管理抽屉都提供置顶 / 取消置顶；删除仍是软删而非数组移除', () => {
  return GRID.includes('toggleResourceFolderPinned')
    && GRID.includes('@click.stop="togglePinned(item.folder)"')
    && GRID.includes(':aria-pressed="item.folder.pinned === true"')
    && DRAWER.includes('toggleResourceFolderPinned')
    && DRAWER.includes("{{ folder.pinned ? '取消置顶' : '置顶' }}")
    && FOLDERS.includes('export function toggleResourceFolderPinned')
    && FOLDERS.includes('folder.pinned = !folder.pinned')
    && FOLDERS.includes('folder.deletedAt = at')
    && !FOLDERS.includes('d.resourceFolders = (d.resourceFolders || []).filter(row => row.id !== folderId)')
})

check('V484-C6 右栏固定今日 / 近三日 / 近七日三 tab，默认今日采集，标题与计数同源', () => {
  return HOME_USE.includes("type ResourceTimeTab = 'today' | '3d' | '7d'")
    && HOME_USE.includes("{ id: 'today', label: '今日采集' }")
    && HOME_USE.includes("{ id: '3d', label: '近三日' }")
    && HOME_USE.includes("{ id: '7d', label: '近七日' }")
    && HOME_USE.includes("const resourceTimeTab = ref<ResourceTimeTab>('today')")
    && HOME_USE.includes('const resourceTimeTabs = computed(() =>')
    && HOME_USE.includes('count: resourceTimeBuckets.value[tab.id].length')
    && HOME.includes('v-for="tab in resourceTimeTabs"')
    && HOME.includes(':aria-selected="resourceTimeTab === tab.id"')
    && HOME.includes('{{ resourceTimeCards.length }} 张')
})

check('V484-C7 采集时间口径 importedAt || createdAt、倒序，只统计资源池内未删除卡', () => {
  return HOME_USE.includes('function resourceTimeOf(r: ResourceCard): number {')
    && HOME_USE.includes('return r.importedAt || r.createdAt || 0')
    && HOME_USE.includes('const resourceTimePool = computed(() =>')
    && HOME_USE.includes('.filter(r => !r.deletedAt && r.workspaceId === CURATION_WS_ID)')
    && HOME_USE.includes('const start = resourceTimeStart(tab)')
    && HOME_USE.includes('return ts >= start && ts < end')
    && HOME_USE.includes('.sort((a, b) => resourceTimeOf(b) - resourceTimeOf(a))')
    && !HOME_USE.includes('recentResources')
    && !HOME_USE.includes('RECENT_ROW_H')
})

check('V484-C8 右栏单击开详情、双击开链接，双击不会先弹详情；空态按 tab 给提示，列表可滚', () => {
  const right = segOf(HOME, 'class="hand-col recent-resource-panel resource-timeline-panel"', '</section>')
  return right.includes('@click="openResourceTimeCard(r)"')
    && right.includes('@dblclick.prevent="openResourceTimeLink(r)"')
    && HOME.includes('let resourceTimeClickTimer')
    && HOME.includes('clearResourceTimeClick()')
    && HOME.includes('openResourcePreview(card)')
    && HOME.includes('openResourceLink(card)')
    && HOME_USE.includes('const resourceTimeEmpty = computed(() =>')
    && HOME_USE.includes('今天还没有采集资源卡。')
    && HOME_USE.includes('近三日还没有采集资源卡。')
    && HOME_USE.includes('近七日还没有采集资源卡。')
    && /\.resource-time-list \{[^}]*max-height: 360px[^}]*overflow-y: auto/.test(HOME_CSS)
})

check('V484-C9 右栏只承担浏览 / 详情 / 打开链接，不复制批量与镜像；这些仍在「查看全部」抽屉里', () => {
  const right = segOf(HOME, 'class="hand-col recent-resource-panel resource-timeline-panel"', '</section>')
  return !right.includes('DeckBatchBar')
    && !right.includes('openMirror')
    && !right.includes('ResourceMirrorModal')
    && right.includes('查看全部')
    && HOME.includes('openAllResources')
    && GRID.includes('<PoolCardsPanel hide-folder-entry />')
})

check('V484-C10 左右拖拽默认 42%、9px 分隔条、30–70 限幅；双击复位，键盘可调，宽度只存 localStorage', () => {
  return HOME.includes("const RESOURCE_SPLIT_KEY = 'zy.compassHome.resourceSplit'")
    && HOME.includes('const RESOURCE_SPLIT_DEFAULT = 42')
    && HOME.includes('Math.min(70, Math.max(30, Math.round(value)))')
    && HOME.includes('localStorage.setItem(RESOURCE_SPLIT_KEY')
    && HOME.includes('@pointerdown="startResourceSplitDrag"')
    && HOME.includes('@dblclick.prevent="resetResourceSplit"')
    && HOME.includes('@keydown="onResourceSplitKeydown"')
    && HOME.includes("'--res-left': `calc((100% - 9px) * ${resourceSplitRatio.value / 100})`")
    && HOME_CSS.includes('grid-template-columns: var(--res-left, calc((100% - 9px) * .42)) 9px minmax(0, 1fr)')
    && HOME_CSS.includes('cursor: col-resize')
})

check('V484-C11 <1100px 上下堆叠、隐藏分隔条并禁用拖拽；不增加移动端专项布局', () => {
  return HOME.includes("if (event.button !== 0 || window.innerWidth < 1100) return")
    && HOME.includes('if (window.innerWidth < 1100) {')
    && HOME_CSS.includes('@media (max-width: 1099px)')
    && /\.resource-split-grid \{\s*grid-template-columns: minmax\(0, 1fr\)/.test(HOME_CSS)
    && /\.resource-splitter \{\s*display: none/.test(HOME_CSS)
    && /\.resource-timeline-panel \{\s*border-top: 1px solid var\(--border\);\s*border-left: 0/.test(HOME_CSS)
})

check('V484-C12 新样式只取 tokens 语义令牌，无硬编码色值；新增交互热区可键盘聚焦', () => {
  const newCss = HOME_CSS.slice(HOME_CSS.indexOf('.resource-split-grid'))
  return !/#[0-9a-f]{3,8}\b/i.test(newCss)
    && !/rgba?\(/i.test(newCss)
    && newCss.includes('var(--accent)')
    && newCss.includes('var(--border)')
    && HOME.includes('role="separator"')
    && HOME.includes('tabindex="0"')
    && HOME.includes('aria-valuemin="30"')
    && HOME.includes('aria-valuemax="70"')
})

check('V484-C13 ★分栏初值先判空：无 localStorage 记录必须是 42%，不能被 Number(null)=0 压成 30%', () => {
  const readSplit = HOME.slice(HOME.indexOf('function readResourceSplit()'), HOME.indexOf('const resourceSplitRatio'))
  return readSplit.includes('const raw = localStorage.getItem(RESOURCE_SPLIT_KEY)')
    && readSplit.includes("if (raw == null || raw.trim() === '') return RESOURCE_SPLIT_DEFAULT")
    && readSplit.includes('Number.isFinite(saved) ? clampResourceSplit(saved) : RESOURCE_SPLIT_DEFAULT')
    && !readSplit.includes('Number(localStorage.getItem')
})

check('V484-C14 ★资源时间单击/双击竞态：记录待处理卡片 id，改点另一张重新计时，切 handTab 也清 timer', () => {
  const clickLogic = HOME.slice(HOME.indexOf('let resourceTimeClickTimer'), HOME.indexOf('onDeactivated('))
  return clickLogic.includes('let resourceTimePendingId')
    && clickLogic.includes('resourceTimePendingId === card.id')
    && clickLogic.includes('if (resourceTimeClickTimer) {')
    && clickLogic.includes('clearResourceTimeClick()')
    && clickLogic.includes('watch([resourceTimeTab, handTab], () => clearResourceTimeClick())')
    && HOME.includes('const RESOURCE_TIME_CLICK_DELAY = 320')
    && clickLogic.includes('openResourcePreview(card)')
    && clickLogic.includes('openResourceLink(card)')
})
