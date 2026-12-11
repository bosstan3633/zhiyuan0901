import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { wsDisplayNameOf, wsNameById } from '@/shared/utils/wsName'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getBytesInUse, subscribeSaveError, getLastSaveError, clearLastSaveError, hasUnlimitedStorage } from '@/shared/storage/repository'
import { getAssetStats } from '@/shared/storage/assets'
import { getCloudMeta } from '@/shared/cloud/sync'
import { showToast } from '@/shared/components/toast'
import { CHANGELOG } from '../changelog-data'
import { getMutationSeq } from '@/shared/storage/repository'
import { aiConfig, aiReady } from '@/shared/ai/config'
import { useGlobalSettingsPanels } from './useGlobalSettingsPanels'
import { taskStatusOf } from '@/shared/utils/taskStatus'
import { useResizableRail } from '../composables/useResizableRail'
import { useRailToggleShortcut } from '../composables/useRailToggleShortcut'

export type CardModelTab = 'resource' | 'task' | 'topic' | 'curiosity' | 'thesis' | 'aiInsight'
export type DataManagementTab = 'package' | 'assets' | 'cloud'
export type ExtSubTab = 'extension' | 'shortcuts'
export type AboutSubTab = 'about' | 'changelog' | 'manual' | 'letter'

export interface NavItem {
  key: string
  icon?: string
  label: string
  route?: string
  mark?: boolean
  danger?: boolean
}
export interface SettingsSearchItem {
  title: string
  desc: string
  page: string
  sub?: string
  targetId?: string
  kw: string
}
export interface TagNodeLite { id: string; name: string; children?: TagNodeLite[] }
export interface FlatT { id: string; name: string; depth: number; node: TagNodeLite; parent: TagNodeLite | null }
export interface TtRow { kind: 'resource' | 'task' | 'curiosity' | 'topic'; id: string; title: string; sub: string; link?: string; desc?: string; status?: string; tags: string[] }

export function useGlobalSettings() {
const logoUrl = '/icons/icon128.png' // R174-2 减重：与 public/icons/icon128.png 逐字节同源，走公共路径不再重复入库
// V3.8.42 P0-3：「一封信」子域随迁（letter-data 仍留在原处，仅模板与下载函数搬出）
// V3.8.42 P0-3：已搬出的子域组件（判据锚点由 helpers 的设置页聚合读取层接住，214 处读设置页正文的判据零改动）
// R63-1/63-2：全景两级（资源台/策展台）与导出镜像卡适配
/* ★W9 退役重指带备案：标签管理面板的「卡片详情」抽屉仍在本页（ttDetail），Drawer 壳的 import 不随
   仪表盘/生命周期两组抽屉一起删——本轮漏删导致模板 <Drawer> 无对应 import，被 R113-2 孤儿组件护栏抓到。 */
// R113-N2：资源生命周期聚合页（入口从三宿主收敛至此；内嵌式面板 + 三类卡聚合 + 跨台定位）
// V3.8.9（W9）：资源生命周期聚合页退役 —— LifecyclePanel + 宿主逻辑迁至画像洞察页 /profile §3。
// R110-LC-3/4 门禁带退役重指备案改写。
// R134-F（批次 F）：AI 助手——地基三件套（config/llm/projector/scenarios）+ 建议评审抽屉。
// 性能纪律：shared/ai 只被懒加载路由（设置页/详情抽屉）静态消费，不进启动链；密钥存独立键 zy_ai_v1 不随导出。

const router = useRouter()
const route = useRoute()
const store = useAppStore()
const shortcutsUrl = 'chrome://extensions/shortcuts'


// ---- R07 左侧指挥栏折叠 + 自由拖拽调宽 + 全局快捷键联动 ----
const RAIL_COLLAPSE_KEY = 'zy.settings.railCollapsed'
function readSessionCollapsed(): boolean {
  try { return sessionStorage.getItem(RAIL_COLLAPSE_KEY) === '1' } catch { return false }
}
const railCollapsed = ref(readSessionCollapsed())
function toggleRail() {
  railCollapsed.value = !railCollapsed.value
  try { sessionStorage.setItem(RAIL_COLLAPSE_KEY, railCollapsed.value ? '1' : '0') } catch {}
}
useRailToggleShortcut(toggleRail)
const railResize = useResizableRail({
  storageKey: 'zy.railWidth.settings',
  defaultWidth: 304,
  minWidth: 236,
  maxWidth: 520,
  cssVarName: '--r07-rail-w',
})

// ---- 导航与子页签状态（4 组 9 项 + 全量历史深链兼容） ----
const activePage = ref('cards')
const cardModelTab = ref<CardModelTab>('resource')
const dataManagementTab = ref<DataManagementTab>('package')
const dataTabRev = ref(0)
const extSubTab = ref<ExtSubTab>('extension')
const aboutSubTab = ref<AboutSubTab>('about')
const stageScrollEl = ref<HTMLElement | null>(null)
const flashTargetId = ref('')

const cardModelTabs: { key: CardModelTab; label: string; icon: string }[] = [
  { key: 'resource', label: '资源卡', icon: 'filetext' },
  { key: 'task', label: '任务卡', icon: 'checksquare' },
  { key: 'topic', label: '选题卡', icon: 'bulb' },
  { key: 'curiosity', label: '好奇心卡', icon: 'bulb' },
  { key: 'thesis', label: '策展主题卡', icon: 'landmark' },
  { key: 'aiInsight', label: 'AI 洞察卡', icon: 'sparkle' },
]

const navGroups: { title: string; items: NavItem[] }[] = [
  { title: '卡片与体系', items: [
    { key: 'cards', icon: 'filetext', label: '卡片模型与字段' },
    { key: 'tags', icon: 'tag', label: '标签体系' },
  ]},
  { title: 'AI 认知协作者', items: [
    { key: 'ai', mark: true, label: 'AI 引擎与专家团' },
    { key: 'insightTemplate', mark: true, label: '洞察报告模板' },
  ]},
  { title: '数据与信任', items: [
    { key: 'data', icon: 'database', label: '数据与同步' },
    { key: 'recycle', icon: 'trash', label: '回收站' },
    { key: 'reset', icon: 'rotateccw', label: '重置与回滚', danger: true },
  ]},
  { title: '系统与扩展', items: [
    { key: 'extension', icon: 'settings', label: '扩展与快捷键' },
    { key: 'about', icon: 'question', label: '关于与产品文档' },
  ]},
]

function onNavClick(item: NavItem) {
  if (item.route) { router.push(item.route); return }
  if (item.key === 'data') {
    dataManagementTab.value = 'package'
    dataTabRev.value++
  }
  activePage.value = item.key
  if (stageScrollEl.value) stageScrollEl.value.scrollTop = 0
}

const CARD_MODEL_KEYS = new Set<CardModelTab>(['resource', 'task', 'topic', 'curiosity', 'thesis', 'aiInsight'])
const ABOUT_SUB_KEYS = new Set<AboutSubTab>(['about', 'changelog', 'manual', 'letter'])

/** 深链：兼容全部历史 ?page=... 参数（resource/task/topic/curiosity/thesis/aiInsight/shortcuts/changelog/manual/letter/import/export/airtable/cloud/data） */
function pageFromQuery(): string | null {
  const p = route.query.page
  if (typeof p !== 'string') return null
  if (CARD_MODEL_KEYS.has(p as CardModelTab)) {
    cardModelTab.value = p as CardModelTab
    return 'cards'
  }
  if (p === 'shortcuts') {
    extSubTab.value = 'shortcuts'
    return 'extension'
  }
  if (ABOUT_SUB_KEYS.has(p as AboutSubTab)) {
    aboutSubTab.value = p as AboutSubTab
    return 'about'
  }
  if (p === 'import' || p === 'export' || p === 'airtable' || p === 'cloud') {
    dataManagementTab.value = (p === 'airtable' || p === 'cloud') ? 'cloud' : 'package'
    dataTabRev.value++
    return 'data'
  }
  if (p === 'data') {
    const rawTab = route.query.tab
    dataManagementTab.value = rawTab === 'assets' || rawTab === 'cloud' ? rawTab : 'package'
    dataTabRev.value++
    return 'data'
  }
  return navGroups.some(g => g.items.some(i => i.key === p && !i.route)) ? p : null
}

const activeBreadcrumb = computed(() => {
  for (const g of navGroups) {
    const hit = g.items.find(i => i.key === activePage.value)
    if (hit) return { group: g.title, label: hit.label }
  }
  return { group: '设置中心', label: '卡片模型与字段' }
})

// ---- 系统健康北极星实时读数 ----
const runtimeVersion = (() => {
  try {
    const m = (chrome as any)?.runtime?.getManifest?.()
    return m?.version || '?'
  } catch { return '?' }
})()

const orderedChangelog = (() => {
  const cur = CHANGELOG.find(e => e.version === runtimeVersion)
  if (!cur) return CHANGELOG
  return [cur, ...CHANGELOG.filter(e => e.version !== runtimeVersion)]
})()

const bytesInUse = ref(0)
const unlimitedStorage = ref(hasUnlimitedStorage())
const saveError = ref(getLastSaveError())
const assetStats = ref<{ count: number; bytes: number }>({ count: 0, bytes: 0 })
const cloudStatusText = ref('仅本机')
const cloudStatusOk = ref(false)

async function refreshStorage() {
  bytesInUse.value = await getBytesInUse()
  try { assetStats.value = await getAssetStats() } catch {}
  try {
    const meta = await getCloudMeta()
    const signedIn = Boolean(meta?.userId || meta?.refreshToken)
    const lastSyncAt = Math.max(meta?.lastUploadAt || 0, meta?.lastDownloadAt || 0, meta?.lastAutoSyncAt || 0)
    cloudStatusOk.value = signedIn && Boolean(meta?.autoSyncEnabled || lastSyncAt > 0)
    if (!signedIn) cloudStatusText.value = '仅本机'
    else if (lastSyncAt > 0) {
      const mins = Math.max(0, Math.round((Date.now() - lastSyncAt) / 60000))
      cloudStatusText.value = mins < 1 ? '刚刚同步' : mins < 60 ? `${mins} 分钟前` : mins < 1440 ? `${Math.round(mins / 60)} 小时前` : `${Math.round(mins / 1440)} 天前`
    } else cloudStatusText.value = meta?.autoSyncEnabled ? '自动同步' : '已登录'
  } catch {}
}

const quotaPercent = computed(() => {
  const cap = unlimitedStorage.value ? 20 * 1024 * 1024 : 5 * 1024 * 1024
  return Math.min(100, Math.max(6, Math.round((bytesInUse.value / cap) * 100)))
})

const recycleCount = computed(() => {
  const d = store.data
  if (!d) return 0
  return (d.resources || []).filter(x => x.deletedAt).length
    + (d.tasks || []).filter(x => x.deletedAt).length
    + (d.curiosities || []).filter(x => x.deletedAt).length
    + (d.topics || []).filter(x => x.deletedAt).length
    + (d.aiInsights || []).filter(x => x.deletedAt).length
})

const tagTotalCount = computed(() => {
  let n = 0
  for (const r of store.data?.tagTree || []) {
    if (!r) continue
    n++
    n += (r.children || []).filter(Boolean).length
  }
  return n
})

const aiStatusLabel = computed(() => aiReady.value ? (aiConfig.value.model || '已连通') : '待配置')

function markSaveErrorRead() {
  clearLastSaveError()
  saveError.value = null
  showToast('已清除异常标记')
}
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}
function saveErrorLabel(k: 'quota' | 'serial' | 'unknown'): string {
  return k === 'quota' ? '配额超限' : k === 'serial' ? '序列化失败' : '写入异常'
}

// ---- 全局设置项即时检索与快捷直达 ----
const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
  { title: '资源卡字段与实时预览', desc: '调整字段顺序、显隐与卡片/列表/看板预览', page: 'cards', sub: 'resource', kw: '资源卡 字段 预览 看板 列表 自定义 resource' },
  { title: '任务卡字段与状态编辑器', desc: '改名、改色、排序与完成语义（随云同步）', page: 'cards', sub: 'task', kw: '任务状态 任务卡 完成 颜色 排序 task' },
  { title: '选题卡字段与状态编辑器', desc: '配置选题看板列与唯一完成态', page: 'cards', sub: 'topic', kw: '选题状态 选题卡 看板 发布 topic' },
  { title: '好奇心卡 / 策展主题卡 / AI 洞察卡字段', desc: '切换 6 类卡片模型并配置字段显隐顺序', page: 'cards', sub: 'curiosity', kw: '好奇心 策展主题 洞察卡 字段 curiosity thesis aiInsight' },
  { title: '两级标签树与 AI 标签体检', desc: '新建子标签、拖拽挂载、批量补全与整体梳理', page: 'tags', kw: '标签 树 体检 梳理 归类 tags' },
  { title: 'AI 模型接入与测试连接', desc: '配置接口地址、API Key 与默认推理模型', page: 'ai', kw: 'ai 模型 baseurl key 连接 deepseek' },
  { title: '深度诊断专家团与投料档位', desc: '勾选专家、自建专家与经济/标准/深度档位', page: 'ai', kw: '专家 诊断 投料 执笔 自建 persona' },
  { title: '洞察报告模板自定义', desc: '按报告类型自定义标题格式、章节与提示语', page: 'insightTemplate', kw: '洞察 模板 战报 周报 章节 template' },
  { title: '数据包导出 / 导入与书签导入', desc: '完整备份导出、导入恢复与数据体检', page: 'data', sub: 'package', kw: '导出 导入 备份 书签 体检 数据包 backup' },
  { title: 'IndexedDB 附件管理与孤儿清理', desc: '查看本地图片/PDF/HTML 附件并打包 ZIP', page: 'data', sub: 'assets', kw: '附件 zip 孤儿 清理 图片 pdf assets' },
  { title: '云同步与三方冲突合并', desc: '自动同步开关、手动上传拉回与同步历史', page: 'data', sub: 'cloud', kw: '云同步 supabase 冲突 上传 拉回 cloud' },
  { title: '回收站还原与清空', desc: '找回误删的四类卡片与洞察卡', page: 'recycle', kw: '回收站 还原 删除 清空 recycle' },
  { title: '重置与一键回滚', desc: '危险操作隔离区：回滚至初始状态', page: 'reset', kw: '回滚 重置 清空 危险 reset' },
  { title: '一键展开/折叠左侧模块快捷键', desc: '自定义快捷键或打开浏览器快捷键管理页', page: 'extension', sub: 'shortcuts', kw: '快捷键 折叠 展开 左侧 侧栏 alt+b shortcuts' },
  { title: '浏览器扩展抓取设置', desc: '配置网页一键收藏与扩展行为', page: 'extension', sub: 'extension', kw: '扩展 抓取 收藏 chrome extension' },
  { title: '关于知源、更新日志与使用手册', desc: '查看版本号、存储水位、更新日志与一封信', page: 'about', sub: 'about', kw: '关于 版本 更新日志 手册 一封信 存储 changelog manual letter' },
]

const searchQuery = ref('')
const searchOpen = ref(false)
const searchWrapEl = ref<HTMLElement | null>(null)
const searchInputEl = ref<HTMLInputElement | null>(null)

const searchResults = computed(() => {
  const term = searchQuery.value.trim().toLowerCase()
  if (!term) return SETTINGS_SEARCH_INDEX.slice(0, 7)
  return SETTINGS_SEARCH_INDEX.filter(it => `${it.title} ${it.desc} ${it.kw}`.toLowerCase().includes(term))
})

function jumpToSetting(page: string, sub?: string, targetId?: string) {
  activePage.value = page
  if (page === 'cards' && sub && CARD_MODEL_KEYS.has(sub as CardModelTab)) cardModelTab.value = sub as CardModelTab
  if (page === 'data' && sub && (sub === 'package' || sub === 'assets' || sub === 'cloud')) {
    dataManagementTab.value = sub
    dataTabRev.value++
  }
  if (page === 'extension' && (sub === 'extension' || sub === 'shortcuts')) extSubTab.value = sub
  if (page === 'about' && sub && ABOUT_SUB_KEYS.has(sub as AboutSubTab)) aboutSubTab.value = sub as AboutSubTab
  searchOpen.value = false
  searchQuery.value = ''
  nextTick(() => {
    if (targetId) {
      const el = document.getElementById(targetId)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        flashTargetId.value = targetId
        setTimeout(() => { if (flashTargetId.value === targetId) flashTargetId.value = '' }, 1500)
        return
      }
    }
    if (stageScrollEl.value) stageScrollEl.value.scrollTop = 0
  })
}

function openBrowserShortcuts() {
  try {
    if ((chrome as any)?.tabs?.create) {
      (chrome as any).tabs.create({ url: shortcutsUrl })
      return
    }
  } catch {}
  navigator.clipboard?.writeText(shortcutsUrl).then(
    () => showToast('已复制 chrome://extensions/shortcuts，请粘贴到地址栏打开'),
    () => showToast('请在地址栏输入 chrome://extensions/shortcuts 打开'),
  )
}

function onDocClick(e: MouseEvent) {
  if (searchWrapEl.value && !searchWrapEl.value.contains(e.target as Node)) searchOpen.value = false
}
function onDocKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && searchOpen.value) {
    searchOpen.value = false
    searchInputEl.value?.blur()
  }
}

let unsubSaveError: (() => void) | null = null
onMounted(() => {
  const p = pageFromQuery(); if (p) activePage.value = p
  refreshStorage()
  unsubSaveError = subscribeSaveError((e) => { saveError.value = e }) || null
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKeydown)
})
onBeforeUnmount(() => {
  unsubSaveError?.()
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onDocKeydown)
})

watch(() => [route.query.page, route.query.tab], () => {
  const p = pageFromQuery()
  if (p) activePage.value = p
})

// ---- 字段配置 ----
const fields = computed({
  get: () => store.data!.fieldConfig,
  set: (v) => { if (store.data) { store.data.fieldConfig = v; store.persist() } }
})
function onFieldChange() { store.persist() }
function onFieldNotify(msg: string) { showToast(msg) }

// ============================================================
// V3.8.9（W9）：资源生命周期聚合页退役 —— LifecyclePanel + 宿主逻辑（lcCards/onLcArchive/
// onLcSnooze/onLcReactivate/onLcSetDays/阈值弹窗）整体迁至画像洞察页 /profile §3。
// R110-LC-3/4 门禁带退役重指备案改写。
// ============================================================

// ============================================================
// V3.8.9（W9）：知源仪表盘退役 —— 概览带/复盘段/操作记录/全量抽屉/两个下钻抽屉/错误日志
// 整体迁至画像洞察页 /profile。R44/R46/R48/R51/R172-T6 系列门禁带退役重指备案改写。
// 保留：gWsName/gCatName（导出页复用）、readErrorLog 相关（关于页/导出页仍用）。
// ============================================================
// V3.8.9（W9）：readEventLog/readErrorLog/subscribeErrorLog/curioCumulativeSince/countCurioCumulative/
// EVENT_LOG_CAP/CardEvent 随仪表盘退役迁至 ProfileInsights.vue（错误日志徽标+导出也迁走）。
// R156：主题「跟随系统」——导入界面偏好包时 ui.theme 可为 'auto'，落 data-theme 前统一解析

const gd = computed(() => store.data!)

// V3.8.9（W9）：仪表盘专属脚本已整体迁至 ProfileInsights.vue（概览带数据桥/复盘段依赖/
// 操作记录/四类入口/全量抽屉/核心指标下钻/动态条下钻/错误日志徽标/dzHl 高亮）。
// 本文件保留的通用能力：gWsName/gCatName（导出页）、readErrorLog（关于页）、
// recordResourceOpen / toOpenableUrl / openHtmlAsset（卡片预览）。

// V3.8.9（W9）：仪表盘脚本（gFlat/todayAdd/weekAdd/事件日志/timelineEvents/dash 数据桥/
// 复盘段依赖/报告出口/openLog/核心指标下钻/动态条下钻/错误日志徽标）已整体迁 ProfileInsights.vue。
// 保留：gWsName/gCatName（导出页 L1870 复用）。
function gWsName(id: string): string { return wsNameById(gd.value.workspaces, id) || '' }
function gCatName(id: string): string { return gd.value.categories.find(c => c.id === id)?.name || '' }

// ---- 资源卡实时预览（对齐原型） ----
const previewMode = ref<'card' | 'list' | 'kanban'>('card')
const previewModes = [
  { key: 'card' as const, label: '卡片' },
  { key: 'list' as const, label: '列表' },
  { key: 'kanban' as const, label: '看板' }
]
const previewModeLabel = computed(() => previewModes.find(m => m.key === previewMode.value)?.label || '')

/**
 * 字段管理 › 实时预览的骨架 HTML。
 *
 * ★V3.8.25（B1-a）：这一段里的样式**必须靠 `:deep()` 才生效**。
 *   本组件的样式块是 scoped 的，编译后选择器是 `.gs-pv-field[data-v-xxxx]`；而这里的 HTML 走
 *   `v-html` 注入，注入节点没有 `data-v-xxxx` 属性 ⇒ 原来的 8 条 `.gs-pv-*` 规则**一条都没命中**，
 *   预览卡实际只吃了那几个内联 style，标签是一串纯文字而不是胶囊。
 *   故：① 8 条规则改成 `.gs-preview-card :deep(.gs-pv-*)`（宿主 `.gs-preview-card` 带 scope id，
 *   `:deep()` 放行其内部）；② 原先散在字符串里的内联 style 一并收成 `.gs-pv-*` 类。
 *   边界：v-html 里的内容不许再写内联 style —— 写在这里的类是有规则的，写内联是绕过令牌的。
 *   注意：注释里不要出现 style 标签的字面量写法。`scripts/dead-css-scan.cjs` 用一条非贪婪正则抽样式块，
 *   脚本区里只要出现一句"样式标签"注释，就会被它当成真样式块的起点，于是整段 TS 被当 CSS 解析
 *   （本轮实测：规则数从 3721 涨到 4051，报出 16 条假的"祖先断"）。
 */
const resourcePreviewHtml = computed(() => {
  const visible = [...fields.value.resource].sort((a, b) => a.order - b.order).filter(f => f.visible)
  const has = (key: string) => visible.some(f => f.key === key)

  if (previewMode.value === 'card') {
    let html = ''
    if (has('title')) html += '<div class="gs-pv-field gs-pv-field-title">知源调度台V2.12全产品PRD手册</div>'
    if (has('link')) html += '<div class="gs-pv-field"><span class="gs-pv-field-link"> D:\\zhiyuan-V2.12\\PRD手册.docx</span></div>'
    if (has('description')) html += '<div class="gs-pv-field"><span class="gs-pv-field-text gs-pv-desc">完整记录V2.12版本的功能设计、交互规范和数据模型...</span></div>'
    if (has('sourceType')) html += '<div class="gs-pv-field"><span class="gs-pv-field-label">来源:</span><span class="gs-pv-field-text">学术</span></div>'
    if (has('tags')) html += '<div class="gs-pv-field"><span class="gs-pv-field-tags"><span class="gs-pv-tag">#PRD</span><span class="gs-pv-tag">#产品设计</span></span></div>'
    if (has('createdAt')) html += '<div class="gs-pv-field"><span class="gs-pv-field-label">添加:</span><span class="gs-pv-field-text">2026-08-28</span></div>'
    return html
  }
  if (previewMode.value === 'list') {
    let html = '<div class="gs-pv-list">'
    if (has('title')) html += '<span class="gs-pv-name">知源调度台V2.12全产品PRD手册</span>'
    if (has('link')) html += '<span class="gs-pv-field-link"></span>'
    if (has('description')) html += '<span class="gs-pv-meta">PRD手册...</span>'
    if (has('sourceType')) html += '<span class="gs-pv-meta">学术</span>'
    if (has('tags')) html += '<span class="gs-pv-tag">#PRD</span>'
    if (has('createdAt')) html += '<span class="gs-pv-meta">08-28</span>'
    html += '</div>'
    return html
  }
  // kanban
  let html = ''
  if (has('title')) html += '<div class="gs-pv-field gs-pv-field-title gs-pv-field-title--sm">知源调度台V2.12全产品PRD手册</div>'
  if (has('tags')) html += '<div class="gs-pv-field"><span class="gs-pv-field-tags"><span class="gs-pv-tag">#PRD</span></span></div>'
  if (has('link')) html += '<div class="gs-pv-field"><span class="gs-pv-field-link gs-pv-field-link--sm"> PRD手册.docx</span></div>'
  if (has('description')) html += '<div class="gs-pv-field"><span class="gs-pv-meta">功能设计、交互规范...</span></div>'
  if (has('sourceType')) html += '<div class="gs-pv-field"><span class="gs-pv-meta">学术</span></div>'
  if (has('createdAt')) html += '<div class="gs-pv-field"><span class="gs-pv-meta">08-28</span></div>'
  return html
})


/** 解析 Netscape 书签 HTML（浏览器导出格式） */
/** R47-A2：全量并集合并——罗盘（愿景/使命/方向→项目→指标）+ 引擎数据 + 全部关系字段
 *  原则：卡片/指标按 id 去重合并；「关系列表」（taskIds/linkedResourceIds 等）一律取并集；
 *        计数类（stats.wrr）取最大值；标量以导入方覆盖（无 updatedAt 的层级按导入值合并）。 */






// ---- N4 标签管理 ----
const tagTree = computed<TagNodeLite[]>(() => (store.data?.tagTree || []).filter(n => n && typeof n.id === 'string'))
const ttCollapsed = ref<Set<string>>(new Set())
const ttEditing = ref<{ id: string | null; parentId: string | null; value: string } | null>(null)
const ttFlashId = ref<string | null>(null)
function ttFlash(id: string) { ttFlashId.value = id; setTimeout(() => { if (ttFlashId.value === id) ttFlashId.value = null }, 2000) }
const vFocus = { mounted: (el: HTMLInputElement) => el.focus() }

// B30b：遍历前过滤 null/残缺节点（用户数据中可能存在残缺标签导致渲染崩溃）
function safeNodes(nodes: TagNodeLite[] | undefined): TagNodeLite[] {
  return (nodes || []).filter(n => n && typeof n.id === 'string')
}
function tagFlat(): FlatT[] {
  const out: FlatT[] = []
  const walk = (nodes: TagNodeLite[], parent: TagNodeLite | null, depth: number) =>
    safeNodes(nodes).forEach(n => { out.push({ id: n.id, name: n.name || '未命名标签', depth, node: n, parent }); if (n.children?.length) walk(n.children, n, depth + 1) })
  walk(tagTree.value, null, 0)
  return out
}
function tagDepth(id: string): number { return tagFlat().find(t => t.id === id)?.depth || 0 }
/** B30b：模板子级遍历同样过滤残缺节点 */
function safeChildren(root: TagNodeLite): TagNodeLite[] { return safeNodes(root.children) }
function findTagNode(id: string): { node: TagNodeLite; parent: TagNodeLite | null; list: TagNodeLite[]; index: number } | null {
  // B37a：必须遍历 store 原始数组并返回其引用——否则根级 splice 落在过滤副本上，
  // 删除/拖拽不落库（子级 children 是真实引用所以此前只有根级坏）
  const walk = (nodes: TagNodeLite[], parent: TagNodeLite | null): { node: TagNodeLite; parent: TagNodeLite | null; list: TagNodeLite[]; index: number } | null => {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      if (!n || typeof n.id !== 'string') continue
      if (n.id === id) return { node: n, parent, list: nodes, index: i }
      if (Array.isArray(n.children) && n.children.length) { const r = walk(n.children, n); if (r) return r }
    }
    return null
  }
  return walk(store.data!.tagTree || [], null)
}
function tagSubtreeIds(id: string): string[] {
  const out: string[] = []
  const walk = (n: TagNodeLite) => { out.push(n.id); n.children?.forEach(walk) }
  const hit = findTagNode(id)
  if (hit) walk(hit.node)
  return out
}
/**
 * R130-T1 → R151：卡片-标签命中判据唯一口径（左树角标与右列 ttRows 共用）。
 * R151 用户拍板改口径：**根标签角标 = 含子树合计**（卡存「父/子」时也要计入「父」），
 * 这样「整体梳理」蓝图里本地核算的预估张数与页头角标是同一个数——两处对不上，用户就没法信方案。
 * 仍排除回收站软删卡；一张卡在同一节点的子树里出现多次只算一次。
 */
function cardHasTag(tags: string[] | undefined, name: string): boolean {
  if (!Array.isArray(tags) || !tags.length) return false
  const leaf = name.split('/').pop() || name
  return tags.some(t => t === name || t === leaf || t.startsWith(name + '/'))
}
/**
 * R148-P1b：一次遍历建表（原来按节点各调一次 = O(标签数 × 全部卡)）。
 * R151：表键 = **树节点路径**（顶层名 / 「父/子」），命中子标签时同时给祖先计数；
 * 树里没有的裸标签仍按原样入表（右列「未入树」分组要用），不至于悄悄丢数。
 * 失效依据 = repository 的内存脏计数（每次 persist 同步自增）+ 树版本戳。
 */
let tagUseCache: { seq: number; size: number; rev: number; map: Map<string, number> } | null = null
function tagUsageMap(): Map<string, number> {
  const d = store.data!
  const size = d.resources.length + d.tasks.length + d.curiosities.length + (d.topics || []).length
  const seq = getMutationSeq()
  const rev = d.tagTreeRevision || 0
  if (tagUseCache && tagUseCache.seq === seq && tagUseCache.size === size && tagUseCache.rev === rev) return tagUseCache.map
  const map = new Map<string, number>()
  const bump = (k: string) => map.set(k, (map.get(k) || 0) + 1)
  // 叶子名 → 树路径（可能同名多父，全部算命中）
  const leafIndex = new Map<string, string[]>()
  const pathSet = new Set<string>()
  for (const r of d.tagTree || []) {
    pathSet.add(r.name)
    for (const c of r.children || []) {
      const p = r.name + '/' + c.name
      pathSet.add(p)
      leafIndex.set(c.name, [...(leafIndex.get(c.name) || []), p])
    }
  }
  const walk = (arr?: { deletedAt?: number; tags?: string[] }[]) => {
    for (const x of arr || []) {
      if (x.deletedAt || !Array.isArray(x.tags)) continue
      const nodes = new Set<string>()
      for (const t of x.tags) {
        if (typeof t !== 'string' || !t) continue
        const lf = t.split('/').pop() || t
        if (pathSet.has(t)) nodes.add(t)
        for (const p of leafIndex.get(lf) || []) nodes.add(p)
        if (!pathSet.has(t) && !(leafIndex.get(lf) || []).length) nodes.add(t)   // 树外裸标签：原样计数
      }
      for (const n of nodes) { bump(n); const i = n.indexOf('/'); if (i > 0) bump(n.slice(0, i)) }
    }
  }
  walk(d.resources as unknown as { deletedAt?: number; tags?: string[] }[])
  walk(d.tasks as unknown as { deletedAt?: number; tags?: string[] }[])
  walk(d.curiosities as unknown as { deletedAt?: number; tags?: string[] }[])
  walk(d.topics as unknown as { deletedAt?: number; tags?: string[] }[])
  tagUseCache = { seq, size, rev, map }
  return map
}
function tagUsage(name: string): number {
  return tagUsageMap().get(name) || 0
}
function ttToggle(id: string) {
  const set = new Set(ttCollapsed.value)
  set.has(id) ? set.delete(id) : set.add(id)
  ttCollapsed.value = set
}
/** B16：行内新建根标签 */
function ttAddRoot() {
  ttEditing.value = { id: null, parentId: null, value: '' }
}
/** B16：行内新建子标签 */
function ttAddChild(parentId: string) {
    if (tagDepth(parentId) >= 1) { showToast('最多两级标签，子标签下不能再新建'); return }
  ttEditing.value = { id: null, parentId, value: '' }
  ttCollapsed.value = new Set([...ttCollapsed.value].filter(x => x !== parentId))
}
// ---- R127：标签管理双栏——左树选中 + 右列卡片（三卡合一 / 类型过滤 / 搜索 / 多选拖拽移动=替换语义） ----
const ttActiveTag = ref('')
const ttCardKind = ref<'all' | 'resource' | 'task' | 'curiosity' | 'topic'>('all')
const ttCardQ = ref('')
const ttPicked = ref<Set<string>>(new Set())
// R130-T3：拖拽视觉反馈——目标标签行 dragover 高亮（对齐全景页 .drop 样式）+ 被拖卡片行降透明度
const ttDropTarget = ref('')
const ttCardDragging = ref(false)
const ttDetail = ref<TtRow | null>(null)
function selectTtTag(path: string) { ttActiveTag.value = path; ttPicked.value = new Set() }
function ttTogglePick(id: string) { const s = new Set(ttPicked.value); if (s.has(id)) s.delete(id); else s.add(id); ttPicked.value = s }
const ttRows = computed<TtRow[]>(() => {
  const tag = ttActiveTag.value
  if (!tag) return []
  const q = ttCardQ.value.trim().toLowerCase()
  const kind = ttCardKind.value
  const out: TtRow[] = []
  if (kind === 'all' || kind === 'resource') {
    for (const r of store.data!.resources || []) {
      if (r.deletedAt || !cardHasTag(r.tags, tag)) continue
      out.push({ kind: 'resource', id: r.id, title: r.title, sub: `${gWsName(r.workspaceId)} / ${gCatName(r.categoryId || '')}`, link: r.link, desc: r.description, tags: r.tags || [] })
    }
  }
  if (kind === 'all' || kind === 'task') {
    for (const t of store.data!.tasks || []) {
      if (t.deletedAt || !cardHasTag(t.tags, tag)) continue
      out.push({ kind: 'task', id: t.id, title: t.title, sub: taskStatusOf(store.data!, t)?.name || '待开始', status: t.statusId || t.status, tags: t.tags || [] })
    }
  }
  if (kind === 'all' || kind === 'curiosity') {
    for (const c of store.data!.curiosities || []) {
      if (c.deletedAt || !cardHasTag(c.tags, tag)) continue
      out.push({ kind: 'curiosity', id: c.id, title: c.question, sub: c.status === 'done' ? '已求证' : c.status === 'doing' ? '探索中' : c.status === 'shelf' ? '已搁置' : '待探索', status: c.status, tags: c.tags || [] })
    }
  }
  if (kind === 'all' || kind === 'topic') {
    for (const t of store.data!.topics || []) {
      if (t.deletedAt || !cardHasTag(t.tags, tag)) continue
      const status = (store.data!.topicStatuses || []).find(row => row.id === t.statusId)
      out.push({ kind: 'topic', id: t.id, title: t.title, sub: status?.name || '选题', status: t.statusId, tags: t.tags || [] })
    }
  }
  return q ? out.filter(x => (x.title + '' + x.sub + '' + (x.link || '')).toLowerCase().includes(q)) : out
})
  const { onTtRowClick, ttAllChecked, toggleTtAll, ttDragId, ttCardDragIds, aiJob, aiJobKey, aiModels, aiBusy, aiMsg, aiMsgKind, aiGenre, aiPersonas, aiPersonaSel, aiPersonaSynced, aiNewP, aiAddPersona, aiRemovePersona, aiEditP, aiPersonaCfg, aiPatchPersona, aiCustomPatch, aiOpenJob, aiTray, aiOpenState, aiTrayClear, aiTagGovern, aiReviseBak, aiTagRevise, aiJobClosed, aiCheckReviseBak, aiRestoreRevise, aiTrashRescue, aiWeeklyReview, aiDeliver, aiErr, aiErrDisplay, aiGuard, aiFetchModels, aiTestConn, aiTogglePersona, aiCatVocab, aiTtEnrich, aiEnrichIds, aiDiagnose, onTtRowDblClick, onTtRowDragStart, onTtRowDragEnd, ttMoveCards, openCardLink, ttRename, ttConfirm, ttCancel, ttRemove, ttDragStart, ttDragEnd, ttDrop, ttUnnest, ttCollectFromCards, activeManualSec } = useGlobalSettingsPanels({ ttTogglePick, ttRows, ttPicked, activePage, gd, store, ttDetail, ttCardDragging, ttDropTarget, ttActiveTag, findTagNode, ttEditing, tagFlat, ttCollapsed, ttFlash, tagTree, tagSubtreeIds, tagDepth, safeChildren })
  return {
    logoUrl, router, route, store, shortcutsUrl,
    railCollapsed, toggleRail, railResize, stageScrollEl, flashTargetId,
    onNavClick, activePage, cardModelTab, cardModelTabs, dataManagementTab, dataTabRev,
    extSubTab, aboutSubTab, pageFromQuery, activeBreadcrumb,
    runtimeVersion, orderedChangelog, bytesInUse, unlimitedStorage, saveError,
    assetStats, cloudStatusText, cloudStatusOk, quotaPercent, recycleCount, tagTotalCount, aiStatusLabel,
    searchQuery, searchOpen, searchWrapEl, searchInputEl, searchResults, jumpToSetting, openBrowserShortcuts,
    refreshStorage, markSaveErrorRead, formatBytes, saveErrorLabel, navGroups,
    fields, onFieldChange, onFieldNotify, gd, gWsName,
    gCatName, previewMode, previewModes, previewModeLabel, resourcePreviewHtml,
    tagTree,
    ttCollapsed, ttEditing, ttFlashId, ttFlash, ttDragId,
    vFocus, safeNodes, tagFlat, tagDepth, safeChildren,
    findTagNode, tagSubtreeIds, cardHasTag, tagUseCache, tagUsageMap,
    tagUsage, ttToggle, ttAddRoot, ttAddChild, ttActiveTag,
    ttCardKind, ttCardQ, ttPicked, ttDropTarget, ttCardDragging,
    ttDetail, ttCardDragIds, selectTtTag, ttTogglePick, ttRows,
    onTtRowClick, ttAllChecked, toggleTtAll, aiJob, aiJobKey,
    aiModels, aiBusy, aiMsg, aiMsgKind, aiGenre, aiPersonas,
    aiPersonaSel, aiPersonaSynced, aiNewP, aiAddPersona, aiRemovePersona,
    aiEditP, aiPersonaCfg, aiPatchPersona, aiCustomPatch, aiOpenJob,
    aiTray, aiOpenState, aiTrayClear, aiTagGovern, aiReviseBak,
    aiTagRevise, aiJobClosed, aiCheckReviseBak, aiRestoreRevise, aiTrashRescue,
    aiWeeklyReview, aiDeliver, aiErr, aiErrDisplay, aiGuard, aiFetchModels,
    aiTestConn, aiTogglePersona, aiCatVocab, aiTtEnrich, aiEnrichIds,
    aiDiagnose, onTtRowDblClick, onTtRowDragStart, onTtRowDragEnd, ttMoveCards,
    openCardLink, ttRename, ttConfirm, ttCancel, ttRemove,
    ttDragStart, ttDragEnd, ttDrop, ttUnnest, ttCollectFromCards,
    activeManualSec,
  }
}
