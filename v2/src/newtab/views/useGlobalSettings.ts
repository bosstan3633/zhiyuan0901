import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { wsDisplayNameOf, wsNameById } from '@/shared/utils/wsName'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from '../stores/app'
import {
  getBytesInUse,
  subscribeSaveError,
  getLastSaveError,
  clearLastSaveError,
  hasUnlimitedStorage,
  saveUIPrefs,
  getMutationSeq,
} from '@/shared/storage/repository'
import { LOCAL_KEYS } from '@/shared/storage/keys'
import { getAssetStats } from '@/shared/storage/assets'
import { getCloudMeta } from '@/shared/cloud/sync'
import { showToast } from '@/shared/components/toast'
import { CHANGELOG } from '../changelog-data'
import { aiConfig, aiReady, loadAiConfig } from '@/shared/ai/config'
import { isResourceEnriched, runAutoEnrichQueue } from '@/shared/ai/resourceAutoEnrich'
import { coolingDefaultDaysOf, setCoolingDefaultDays } from '@/shared/utils/lifecycle'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { useGlobalSettingsPanels } from './useGlobalSettingsPanels'
import { useResizableRail } from '../composables/useResizableRail'
import { useRailToggleShortcut } from '../composables/useRailToggleShortcut'

export type CardModelTab = 'resource' | 'task' | 'topic' | 'curiosity' | 'thesis' | 'aiInsight'
export type DataManagementTab = 'package' | 'assets' | 'cloud'
export type ExtSubTab = 'extension' | 'shortcuts'
export type SystemSubTab = 'about' | 'reset' | 'changelog' | 'manual' | 'letter'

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
export interface TtRow { kind: 'resource' | 'task' | 'curiosity' | 'topic'; id: string; title: string; sub: string; link?: string; desc?: string; status?: string; tags: string[]; callCount?: number; enriched?: boolean }

export function useGlobalSettings() {
  const logoUrl = '/icons/icon128.png'
  const router = useRouter()
  const route = useRoute()
  const store = useAppStore()
  const shortcutsUrl = 'chrome://extensions/shortcuts'

  // ---- 左侧指挥栏折叠 + 自由拖拽调宽 + 全局快捷键联动 ----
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
    defaultWidth: 288,
    minWidth: 236,
    maxWidth: 480,
    cssVarName: '--r07-rail-w',
  })

  // ---- V5 瘦身版：3 大设置域 7 项导航（默认首屏聚焦「判断依据与 AI 引擎」） ----
  const activePage = ref('ai')
  const cardModelTab = ref<CardModelTab>('resource')
  const dataManagementTab = ref<DataManagementTab>('package')
  const dataTabRev = ref(0)
  const extSubTab = ref<ExtSubTab>('extension')
  const systemSubTab = ref<SystemSubTab>('about')
  const stageScrollEl = ref<HTMLElement | null>(null)
  const flashTargetId = ref('')

  const navGroups: { title: string; items: NavItem[] }[] = [
    {
      title: 'AI 赋能与判断依据',
      items: [
        { key: 'ai', mark: true, label: '判断依据与 AI 引擎' },
      ],
    },
    {
      title: '资源卡与标签体系',
      items: [
        { key: 'cards', icon: 'filetext', label: '资源卡字段与视图' },
        { key: 'tags', icon: 'tag', label: '两级标签体系' },
      ],
    },
    {
      title: '数据主权与系统',
      items: [
        { key: 'data', icon: 'database', label: '数据、附件与云同步' },
        { key: 'extension', icon: 'settings', label: '扩展采集与快捷键' },
        { key: 'recycle', icon: 'trash', label: '回收站' },
        { key: 'system', icon: 'question', label: '回滚与关于知源' },
      ],
    },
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
  const SYSTEM_SUB_KEYS = new Set<SystemSubTab>(['about', 'reset', 'changelog', 'manual', 'letter'])

  /** 深链：完整兼容全部历史 ?page=... 参数 */
  function pageFromQuery(): string | null {
    const p = route.query.page
    if (typeof p !== 'string') return null
    if (CARD_MODEL_KEYS.has(p as CardModelTab)) {
      cardModelTab.value = 'resource'
      return 'cards'
    }
    if (p === 'shortcuts') {
      extSubTab.value = 'shortcuts'
      return 'extension'
    }
    if (SYSTEM_SUB_KEYS.has(p as SystemSubTab)) {
      systemSubTab.value = p as SystemSubTab
      return 'system'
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
    if (p === 'insightTemplate') return 'ai'
    return navGroups.some(g => g.items.some(i => i.key === p && !i.route)) ? p : null
  }

  const activeBreadcrumb = computed(() => {
    for (const g of navGroups) {
      const hit = g.items.find(i => i.key === activePage.value)
      if (hit) return { group: g.title, label: hit.label }
    }
    return { group: 'AI 赋能与判断依据', label: '判断依据与 AI 引擎' }
  })

  // ---- 系统健康与资源资产实时读数 ----
  const runtimeVersion = (() => {
    try {
      const m = (chrome as any)?.runtime?.getManifest?.()
      return m?.version || '5.0'
    } catch { return '5.0' }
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

  const liveResources = computed(() =>
    (store.data?.resources || []).filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis)
  )
  const liveResourceCount = computed(() => liveResources.value.length)
  const pendingEnrichResources = computed(() => liveResources.value.filter(r => !isResourceEnriched(r)))
  const pendingEnrichCount = computed(() => pendingEnrichResources.value.length)

  const recycleCount = computed(() => {
    const d = store.data
    if (!d) return 0
    return (d.resources || []).filter(x => x.deletedAt).length
      + (d.curiosities || []).filter(x => x.deletedAt).length
      + (d.resourceFolders || []).filter(x => x.deletedAt).length
      + (d.categories || []).filter(x => x.deletedAt).length
      + (d.argCards || []).filter(x => x.deletedAt).length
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

  // ---- V5 冷却阈值与首页时间轴列数联动 ----
  const coolingDays = ref<number>(coolingDefaultDaysOf())
  function updateCoolingDays(days: number) {
    setCoolingDefaultDays(days)
    coolingDays.value = coolingDefaultDaysOf()
    saveUIPrefs({ lifecycleCoolingDays: coolingDays.value } as any)
    showToast(`高价值冷却阈值已更新为 ${coolingDays.value} 天`)
  }

  function readHomeTimelineCols(): 4 | 5 | 6 {
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.HOME_VIEW_PREFS)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed?.tlCols === 5 || parsed?.tlCols === 6) return parsed.tlCols
      }
    } catch {}
    return 4
  }
  const homeTimelineCols = ref<4 | 5 | 6>(readHomeTimelineCols())
  function updateHomeTimelineCols(cols: 4 | 5 | 6) {
    homeTimelineCols.value = cols
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.HOME_VIEW_PREFS)
      const prev = raw ? JSON.parse(raw) : {}
      localStorage.setItem(LOCAL_KEYS.HOME_VIEW_PREFS, JSON.stringify({ ...prev, tlCols: cols }))
    } catch {}
    showToast(`资源库时间轴默认每行 ${cols} 卡`)
  }

  // ---- V5 免审核批量 AI 直写队列 ----
  const batchEnrichBusy = ref(false)
  const batchEnrichLabel = ref('')
  let batchEnrichAbort: AbortController | null = null

  async function runDirectAutoEnrich(cards: typeof liveResources.value, scopeLabel: string) {
    if (!store.data) return
    if (!cards.length) {
      showToast('当前没有待赋能的资源卡')
      return
    }
    if (batchEnrichBusy.value) {
      showToast('已有 AI 免审核队列在运行中，请稍候')
      return
    }
    await loadAiConfig()
    if (!aiReady.value) {
      activePage.value = 'ai'
      showToast('请先填写 API 地址、Key 与模型并测试连接')
      return
    }
    batchEnrichBusy.value = true
    batchEnrichAbort = new AbortController()
    batchEnrichLabel.value = `${scopeLabel} 0/${cards.length}`

    const res = await runAutoEnrichQueue(store.data, cards, {
      signal: batchEnrichAbort.signal,
      onProgress: (p) => {
        batchEnrichLabel.value = `${scopeLabel} ${p.done + 1}/${p.total}`
      },
      onCardDone: (r) => {
        if (r.ok) store.persist()
      },
    })

    batchEnrichBusy.value = false
    batchEnrichLabel.value = ''
    batchEnrichAbort = null

    if (res.stopped) showToast(`已停止队列（已免审核直写 ${res.success} 张）`)
    else if (res.failed > 0) showToast(`✦ 批量直写完成：成功 ${res.success} 张，失败 ${res.failed} 张`)
    else showToast(`✦ 已免审核直写 ${res.success} 张资源卡`)
  }

  function runPendingAutoEnrich() {
    void runDirectAutoEnrich(pendingEnrichResources.value, '补齐待赋能')
  }

  function runTagGroupAutoEnrich() {
    if (!ttActiveTag.value) {
      showToast('请先在左侧选择一个标签')
      return
    }
    const idSet = new Set(ttPicked.value.size ? [...ttPicked.value] : ttRows.value.map(r => r.id))
    const cards = liveResources.value.filter(r => idSet.has(r.id))
    void runDirectAutoEnrich(cards, `#${ttActiveTag.value}`)
  }

  function stopBatchAutoEnrich() {
    batchEnrichAbort?.abort()
  }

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

  // ---- 全局设置项即时检索（聚焦资源卡与 AI 赋能） ----
  const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
    { title: '资源判断依据（长期原则与当前重点）', desc: '定义 AI 筛选资源、生成用途说明与激活推荐的核心标准', page: 'ai', kw: '判断依据 关于我 长期 当前重点 背景 obsidian ai' },
    { title: 'AI 模型接入与测试连接', desc: '配置 OpenAI 兼容接口、API Key、模型与批量并发', page: 'ai', kw: 'ai 模型 baseurl key 连接 deepseek 并发' },
    { title: '免审核 AI 自动化直写策略', desc: '采集自动直写、新标签页续跑、公开链接读取与激活周期', page: 'ai', kw: '免审核 自动 直写 续跑 链接 读取 激活 冷却' },
    { title: '资源卡字段与三视图实时预览', desc: '配置「它是什么 / 有什么用」字段顺序与卡片/列表/时间轴预览', page: 'cards', sub: 'resource', kw: '资源卡 字段 预览 卡片 列表 时间轴 4-6卡 resource' },
    { title: '两级标签体系与整组免审核赋能', desc: '新建子标签、拖拽挂载、收纳裸标签与 AI 标签秩序体检', page: 'tags', kw: '标签 树 体检 梳理 归类 批量 tags' },
    { title: '数据包备份与浏览器书签直入资源池', desc: '导出/导入 JSON 数据包、V4 历史包兼容与书签导入', page: 'data', sub: 'package', kw: '导出 导入 备份 书签 体检 数据包 backup' },
    { title: 'IndexedDB 附件管理与孤儿清理', desc: '查看资源卡与策展台本地附件并打包 ZIP', page: 'data', sub: 'assets', kw: '附件 zip 孤儿 清理 图片 pdf assets' },
    { title: 'Supabase 云同步与三方冲突合并', desc: '自动同步开关、手动上传拉回与同步历史', page: 'data', sub: 'cloud', kw: '云同步 supabase 冲突 上传 拉回 cloud' },
    { title: '网页快捷浮层采集与快捷键', desc: '配置浏览器快捷采集与一键折叠左侧栏快捷键', page: 'extension', sub: 'shortcuts', kw: '快捷键 折叠 展开 浮层 采集 扩展 alt+b shortcuts' },
    { title: '回收站还原与清空', desc: '找回误删的资源卡与策展卡', page: 'recycle', kw: '回收站 还原 删除 清空 recycle' },
    { title: '重置与一键回滚（高危隔离区）', desc: '清空本机数据并回滚至初始状态', page: 'system', sub: 'reset', kw: '回滚 重置 清空 危险 reset' },
    { title: '关于知源 V5、更新日志与使用手册', desc: '查看版本号、本机存储水位与产品文档', page: 'system', sub: 'about', kw: '关于 版本 更新日志 手册 一封信 存储 changelog manual letter' },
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
    if (page === 'cards') cardModelTab.value = 'resource'
    if (page === 'data' && sub && (sub === 'package' || sub === 'assets' || sub === 'cloud')) {
      dataManagementTab.value = sub
      dataTabRev.value++
    }
    if (page === 'extension' && (sub === 'extension' || sub === 'shortcuts')) extSubTab.value = sub
    if (page === 'system' && sub && SYSTEM_SUB_KEYS.has(sub as SystemSubTab)) systemSubTab.value = sub as SystemSubTab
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
    void refreshStorage()
    void loadAiConfig()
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

  // ---- 字段配置（聚焦资源卡） ----
  const fields = computed({
    get: () => store.data!.fieldConfig,
    set: (v) => { if (store.data) { store.data.fieldConfig = v; store.persist() } },
  })
  function onFieldChange() { store.persist() }
  function onFieldNotify(msg: string) { showToast(msg) }

  const gd = computed(() => store.data!)
  function gWsName(id: string): string { return wsNameById(gd.value.workspaces, id) || '' }
  function gCatName(id: string): string { return gd.value.categories.find(c => c.id === id)?.name || '' }

  // ---- 资源卡三视图实时预览（卡片 / 列表 / 时间轴） ----
  const previewMode = ref<'card' | 'list' | 'timeline'>('card')
  const previewModes = [
    { key: 'card' as const, label: '卡片视图' },
    { key: 'list' as const, label: '列表视图' },
    { key: 'timeline' as const, label: '时间轴' },
  ]
  const previewModeLabel = computed(() => previewModes.find(m => m.key === previewMode.value)?.label || '')

  const resourcePreviewHtml = computed(() => {
    const visible = [...(fields.value.resource || [])].sort((a, b) => a.order - b.order).filter(f => f.visible)
    const has = (key: string) => visible.some(f => f.key === key)

    if (previewMode.value === 'card') {
      let html = '<div class="gs-pv-card-box">'
      if (has('title')) html += '<div class="gs-pv-top"><span class="gs-pv-field-title">Building Effective Agents · 工程实践指南</span><span class="gs-pv-ok">✦ 已赋能</span></div>'
      if (has('description')) html += '<div class="gs-pv-kv"><span>它是什么</span><p>Anthropic 官方发布的 Agent 工程架构指南（全文可读 · 12-09）。</p></div>'
      html += '<div class="gs-pv-kv"><span>有什么用</span><p>设计知源 V5 自动打标与批量直写管线时作为路由与并行模式的第一原则清单。</p></div>'
      if (has('tags')) html += '<div class="gs-pv-field-tags"><span class="gs-pv-tag">#工作流架构</span><span class="gs-pv-tag ai">✦ #工程实践</span><span class="gs-pv-tag ai">✦ #编排范式</span></div>'
      html += '<div class="gs-pv-foot">'
      if (has('link')) html += '<span class="gs-pv-field-link">anthropic.com</span>'
      if (has('createdAt')) html += '<span class="gs-pv-meta">调用 14 次 · 策展 2 · 2026-12-09</span>'
      html += '</div></div>'
      return html
    }
    if (previewMode.value === 'list') {
      let html = '<div class="gs-pv-card-box is-compact">'
      html += '<div class="gs-pv-top">'
      if (has('title')) html += '<span class="gs-pv-name">Building Effective Agents · 工程实践指南</span>'
      html += '<span class="gs-pv-meta">anthropic.com · 调用 14 次 · 策展 2</span></div>'
      if (has('description')) html += '<div class="gs-pv-desc">用途：设计知源 V5 自动打标与批量直写管线时作为第一原则清单。</div>'
      if (has('tags')) html += '<div class="gs-pv-field-tags"><span class="gs-pv-tag">#工作流架构</span><span class="gs-pv-tag ai">✦ #工程实践</span><span class="gs-pv-ok">✦ 已赋能</span></div>'
      html += '</div>'
      return html
    }
    let html = `<div class="gs-pv-tl-head">● 12 月 9 日 · 2 张资源（默认每行 ${homeTimelineCols.value} 卡）</div><div class="gs-pv-tl-grid">`
    html += '<div class="gs-pv-card-box is-compact"><div class="gs-pv-name">Building Effective Agents</div><div class="gs-pv-desc">Agent 编排路由与并行模式第一原则。</div><div class="gs-pv-meta">调用 14 · ✦ 已赋能</div></div>'
    html += '<div class="gs-pv-card-box is-compact"><div class="gs-pv-name">Local-First Software 七条准则</div><div class="gs-pv-desc">评审本地优先与云端三方合并的校验标准。</div><div class="gs-pv-meta">调用 6 · ✦ 已赋能</div></div>'
    html += '</div>'
    return html
  })

  // ---- 两级标签体系（聚焦资源卡） ----
  const tagTree = computed<TagNodeLite[]>(() => (store.data?.tagTree || []).filter(n => n && typeof n.id === 'string'))
  const ttCollapsed = ref<Set<string>>(new Set())
  const ttEditing = ref<{ id: string | null; parentId: string | null; value: string } | null>(null)
  const ttFlashId = ref<string | null>(null)
  function ttFlash(id: string) { ttFlashId.value = id; setTimeout(() => { if (ttFlashId.value === id) ttFlashId.value = null }, 2000) }
  const vFocus = { mounted: (el: HTMLInputElement) => el.focus() }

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
  function safeChildren(root: TagNodeLite): TagNodeLite[] { return safeNodes(root.children) }
  function findTagNode(id: string): { node: TagNodeLite; parent: TagNodeLite | null; list: TagNodeLite[]; index: number } | null {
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
  function cardHasTag(tags: string[] | undefined, name: string): boolean {
    if (!Array.isArray(tags) || !tags.length) return false
    const leaf = name.split('/').pop() || name
    return tags.some(t => t === name || t === leaf || t.startsWith(name + '/'))
  }

  let tagUseCache: { seq: number; size: number; rev: number; map: Map<string, number> } | null = null
  function tagUsageMap(): Map<string, number> {
    const d = store.data!
    const size = d.resources.length
    const seq = getMutationSeq()
    const rev = d.tagTreeRevision || 0
    if (tagUseCache && tagUseCache.seq === seq && tagUseCache.size === size && tagUseCache.rev === rev) return tagUseCache.map
    const map = new Map<string, number>()
    const bump = (k: string) => map.set(k, (map.get(k) || 0) + 1)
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
    for (const x of d.resources || []) {
      if (x.deletedAt || x.lifecycleArchived || x.isThesis || !Array.isArray(x.tags)) continue
      const nodes = new Set<string>()
      for (const t of x.tags) {
        if (typeof t !== 'string' || !t) continue
        const lf = t.split('/').pop() || t
        if (pathSet.has(t)) nodes.add(t)
        for (const p of leafIndex.get(lf) || []) nodes.add(p)
        if (!pathSet.has(t) && !(leafIndex.get(lf) || []).length) nodes.add(t)
      }
      for (const n of nodes) { bump(n); const i = n.indexOf('/'); if (i > 0) bump(n.slice(0, i)) }
    }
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
  function ttAddRoot() {
    ttEditing.value = { id: null, parentId: null, value: '' }
  }
  function ttAddChild(parentId: string) {
    if (tagDepth(parentId) >= 1) { showToast('最多两级标签，子标签下不能再新建'); return }
    ttEditing.value = { id: null, parentId, value: '' }
    ttCollapsed.value = new Set([...ttCollapsed.value].filter(x => x !== parentId))
  }

  const ttActiveTag = ref('')
  const ttCardKind = ref<'all' | 'resource' | 'task' | 'curiosity' | 'topic'>('resource')
  const ttCardQ = ref('')
  const ttPicked = ref<Set<string>>(new Set())
  const ttDropTarget = ref('')
  const ttCardDragging = ref(false)
  const ttDetail = ref<TtRow | null>(null)
  function selectTtTag(path: string) { ttActiveTag.value = path; ttPicked.value = new Set() }
  function ttTogglePick(id: string) { const s = new Set(ttPicked.value); if (s.has(id)) s.delete(id); else s.add(id); ttPicked.value = s }

  function domainOf(link?: string): string {
    if (!link) return '本地资源'
    try { return link.replace(/^https?:\/\//i, '').split('/')[0] || 'web' } catch { return 'web' }
  }

  const ttRows = computed<TtRow[]>(() => {
    const tag = ttActiveTag.value
    if (!tag) return []
    const q = ttCardQ.value.trim().toLowerCase()
    const out: TtRow[] = []
    for (const r of store.data!.resources || []) {
      if (r.deletedAt || r.lifecycleArchived || r.isThesis || !cardHasTag(r.tags, tag)) continue
      const enriched = isResourceEnriched(r)
      out.push({
        kind: 'resource',
        id: r.id,
        title: r.title,
        sub: `${domainOf(r.link)} · 调用 ${r.callCount || 0} 次 · ${enriched ? '✦ 已赋能' : '待赋能'}`,
        link: r.link,
        desc: r.usageScenario || r.description,
        tags: r.tags || [],
        callCount: r.callCount || 0,
        enriched,
      })
    }
    return q ? out.filter(x => `${x.title} ${x.sub} ${x.link || ''} ${x.desc || ''}`.toLowerCase().includes(q)) : out
  })

  function openResourceDrawerById(id: string) {
    emitOpenDrawer({ kind: 'res', id })
  }

  const {
    onTtRowClick, ttAllChecked, toggleTtAll, ttDragId, ttCardDragIds,
    aiJob, aiJobKey, aiModels, aiBusy, aiMsg, aiMsgKind, aiGenre, aiPersonas,
    aiPersonaSel, aiPersonaSynced, aiNewP, aiAddPersona, aiRemovePersona, aiEditP,
    aiPersonaCfg, aiPatchPersona, aiCustomPatch, aiOpenJob, aiTray, aiOpenState,
    aiTrayClear, aiTagGovern, aiReviseBak, aiTagRevise, aiJobClosed, aiCheckReviseBak,
    aiRestoreRevise, aiTrashRescue, aiWeeklyReview, aiDeliver, aiErr, aiErrDisplay,
    aiGuard, aiFetchModels, aiTestConn, aiTogglePersona, aiCatVocab, aiTtEnrich,
    aiEnrichIds, aiDiagnose, onTtRowDragStart, onTtRowDragEnd, ttMoveCards,
    openCardLink, ttRename, ttConfirm, ttCancel, ttRemove, ttDragStart, ttDragEnd,
    ttDrop, ttUnnest, ttCollectFromCards, activeManualSec,
  } = useGlobalSettingsPanels({
    ttTogglePick, ttRows, ttPicked, activePage, gd, store, ttDetail, ttCardDragging,
    ttDropTarget, ttActiveTag, findTagNode, ttEditing, tagFlat, ttCollapsed, ttFlash,
    tagTree, tagSubtreeIds, tagDepth, safeChildren,
  })

  function onTtRowDblClick(row: TtRow) {
    emitOpenDrawer({ kind: 'res', id: row.id })
  }

  return {
    logoUrl, router, route, store, shortcutsUrl,
    railCollapsed, toggleRail, railResize, stageScrollEl, flashTargetId,
    onNavClick, activePage, cardModelTab, dataManagementTab, dataTabRev,
    extSubTab, systemSubTab, pageFromQuery, activeBreadcrumb,
    runtimeVersion, orderedChangelog, bytesInUse, unlimitedStorage, saveError,
    assetStats, cloudStatusText, cloudStatusOk, quotaPercent, recycleCount, tagTotalCount, aiStatusLabel,
    liveResourceCount, pendingEnrichCount, coolingDays, updateCoolingDays,
    homeTimelineCols, updateHomeTimelineCols,
    batchEnrichBusy, batchEnrichLabel, runPendingAutoEnrich, runTagGroupAutoEnrich, stopBatchAutoEnrich,
    openResourceDrawerById,
    searchQuery, searchOpen, searchWrapEl, searchInputEl, searchResults, jumpToSetting, openBrowserShortcuts,
    refreshStorage, markSaveErrorRead, formatBytes, saveErrorLabel, navGroups,
    fields, onFieldChange, onFieldNotify, gd, gWsName,
    gCatName, previewMode, previewModes, previewModeLabel, resourcePreviewHtml,
    tagTree, ttCollapsed, ttEditing, ttFlashId, ttFlash, ttDragId,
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
    aiWeeklyReview, aiDeliver, aiErr, aiErrDisplay, aiGuard,
    aiFetchModels, aiTestConn, aiTogglePersona, aiCatVocab, aiTtEnrich,
    aiEnrichIds, aiDiagnose, onTtRowDblClick, onTtRowDragStart, onTtRowDragEnd,
    ttMoveCards, openCardLink, ttRename, ttConfirm, ttCancel,
    ttRemove, ttDragStart, ttDragEnd, ttDrop, ttUnnest,
    ttCollectFromCards, activeManualSec,
  }
}
