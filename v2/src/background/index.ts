/**
 * Background Service Worker · V2.0
 *
 * 职责：
 *  1. 监听全局快捷键（chrome.commands.onCommand）
 *  2. 确保 content script 已注入，发消息唤起页内浮层
 *  3. 无法注入的页面（chrome:// 等）降级为「进应用开对应面板」
 */
import { K } from '@/shared/storage/keys'
import { resourceLocateRoute } from '@/shared/utils/locate'

const AUTO_SYNC_ALARM = 'zy-cloud-auto-sync'
const AUTO_SYNC_PERIOD_MINUTES = 60
let autoSyncRunning = false

async function configureAutoSyncAlarm(enabled: boolean): Promise<void> {
  try {
    if (!enabled) {
      await chrome.alarms.clear(AUTO_SYNC_ALARM)
      return
    }
    const current = await chrome.alarms.get(AUTO_SYNC_ALARM)
    if (current?.periodInMinutes === AUTO_SYNC_PERIOD_MINUTES) return
    await chrome.alarms.create(AUTO_SYNC_ALARM, {
      delayInMinutes: AUTO_SYNC_PERIOD_MINUTES,
      periodInMinutes: AUTO_SYNC_PERIOD_MINUTES,
    })
  } catch { /* 开发环境或权限未就绪时不影响手动同步 */ }
}

async function runAutoSync(): Promise<void> {
  if (autoSyncRunning) return
  autoSyncRunning = true
  let releaseLock: (() => Promise<void>) | null = null
  try {
    const sync = await import('@/shared/cloud/sync')
    const meta = await sync.getCloudMeta()
    if (!meta?.autoSyncEnabled) {
      await configureAutoSyncAlarm(false)
      return
    }
    if (!meta.refreshToken) {
      await configureAutoSyncAlarm(false)
      await sync.markAutoSyncResult({ result: 'signed_out', error: '账号登录状态失效' })
      return
    }
    const owner = `auto:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`
    if (!(await sync.acquireCloudSyncLock(owner))) {
      await sync.markAutoSyncResult({ result: 'blocked', error: '已有同步任务正在运行' })
      return
    }
    releaseLock = () => sync.releaseCloudSyncLock(owner)
    const [repository, eventLog] = await Promise.all([
      import('@/shared/storage/repository'),
      import('@/shared/utils/eventLog'),
    ])
    const data = await repository.loadData()
    const ui = await repository.loadUIPrefs()
    const snapshot = { data, ui, eventLog: await eventLog.readEventLog() }
    const beforeMeta = await sync.getCloudMeta()
    const check = await sync.checkRemote(snapshot)

    if (check.kind === 'idle') {
      await sync.markAutoSyncResult({ result: 'failed', error: '云端未配置，无法自动同步' })
      return
    }
    if (check.kind === 'in_sync') {
      const receipt = sync.buildSyncReceipt({
        before: check.localManifest || null,
        after: check.localManifest || null,
        direction: 'latest',
        trigger: 'auto',
        fromRevision: beforeMeta?.revision || 0,
        toRevision: check.remoteRevision,
      })
      await sync.appendSyncReceipt(receipt)
      await sync.markAutoSyncResult({ result: 'latest' })
      return
    }
    if (check.kind === 'remote_changed') {
      const reason = '云端有新版本，自动同步不会拉回'
      await sync.markAutoSyncResult({ result: 'blocked', error: reason })
      return
    }

    const uploaded = await sync.uploadNow(snapshot, async () => ({ action: 'cancel' }))
    if (uploaded.kind !== 'uploaded') {
      await sync.markAutoSyncResult({
        result: 'blocked',
        error: uploaded.kind === 'cancelled' ? '检查后发现云端修订已变化，已停止自动上传' : '自动上传未完成',
      })
      return
    }
    if (uploaded.merged) {
      const { reconcileCloudStateAssets } = await import('@/shared/cloud/reconcileAssets')
      const { nextData } = reconcileCloudStateAssets(data, uploaded.appliedState.data)
      await repository.cloudRestoreAtomic({
        nextData,
        nextUi: null,
        eventLog: uploaded.appliedState.eventLog,
      })
    }
    const receipt = sync.buildSyncReceipt({
      before: beforeMeta?.localManifest || null,
      after: uploaded.manifest,
      direction: uploaded.merged ? 'merge' : 'upload',
      trigger: 'auto',
      fromRevision: beforeMeta?.revision || 0,
      toRevision: uploaded.revision,
    })
    await sync.appendSyncReceipt(receipt)
    const { saveReceiptActions } = await import('@/shared/cloud/syncActions')
    await saveReceiptActions(receipt, uploaded.beforeState, uploaded.appliedState)
    await sync.markAutoSyncResult({ result: 'uploaded' })
  } catch (error) {
    try {
      const sync = await import('@/shared/cloud/sync')
      await sync.markAutoSyncResult({
        result: 'failed',
        error: error instanceof Error ? error.message : String(error),
      })
    } catch { /* noop */ }
  } finally {
    if (releaseLock) await releaseLock().catch(() => {})
    autoSyncRunning = false
  }
}

async function bootstrapAutoSync(): Promise<void> {
  try {
    const sync = await import('@/shared/cloud/sync')
    const meta = await sync.getCloudMeta()
    await configureAutoSyncAlarm(!!meta?.autoSyncEnabled && !!meta.refreshToken)
    if (!meta?.autoSyncEnabled || !meta.refreshToken) return
    const lastAttempt = meta.lastAutoAttemptAt || 0
    if (Date.now() - lastAttempt >= AUTO_SYNC_PERIOD_MINUTES * 60_000) {
      void runAutoSync()
    }
  } catch { /* noop */ }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_SYNC_ALARM) void runAutoSync()
})
chrome.runtime.onStartup.addListener(() => { void bootstrapAutoSync() })
chrome.runtime.onInstalled.addListener(() => { void bootstrapAutoSync() })

/** 获取 content script 文件路径（从 manifest 动态读取，兼容构建 hash） */
function getContentScriptFiles(): string[] {
  try {
    const manifest = chrome.runtime.getManifest()
    const cs = manifest.content_scripts?.[0]
    if (cs?.js?.length) return cs.js
  } catch { /* ignore */ }
  return []
}

/** 确保 content script 已注入到目标标签页 */
async function ensureContentScript(tabId: number): Promise<boolean> {
  // 先尝试发消息，如果 content script 已在，直接成功
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'zy-ping' })
    return true
  } catch {
    // content script 未注入，尝试手动注入
  }
  try {
    const files = getContentScriptFiles()
    if (!files.length) return false
    await chrome.scripting.executeScript({
      target: { tabId },
      files
    })
    // 注入后等待一小段时间让脚本初始化
    await new Promise(r => setTimeout(r, 100))
    return true
  } catch {
    return false
  }
}

/** 向标签页发送消息触发浮层（确保 content script 已注入） */
async function notifyTab(tabId: number, type: string): Promise<boolean> {
  const injected = await ensureContentScript(tabId)
  if (!injected) return false
  try {
    await chrome.tabs.sendMessage(tabId, { type })
    return true
  } catch {
    return false
  }
}

/**
 * R4-Fb（#117 拍板「撤降级路径」）：不可注入页的降级出口 = **进应用开对应面板**。
 * 原降级独立弹窗 `src/popup/index.html` **从未进过构建**（dist 里它仍引 ./main.ts、
 * manifest 的 action 没有 default_popup）⇒ 在 chrome:// / 扩展页 / Web Store 按快捷键只得到一个空白窗口。
 * 应用内那三块面板本来就是同一件事的正路，且采集/好奇面板会自己从最近的网页标签取标题与链接
 * （GlobalPopups 的 getRecentWebTab），所以这里不需要 prefill 通道。
 */
async function openQuickPanel(panel: 'capture' | 'curio' | 'taskcapture' | 'topiccapture'): Promise<void> {
  const base = chrome.runtime.getURL('src/newtab/index.html')
  try {
    const tabs = await chrome.tabs.query({ url: base + '*' })
    const hit = tabs.find(t => t.id != null)
    if (hit?.id != null) {
      if (hit.windowId != null) await chrome.windows.update(hit.windowId, { focused: true }).catch(() => {})
      await chrome.tabs.update(hit.id, { active: true })
      await chrome.tabs.sendMessage(hit.id, { type: 'zy-quick-panel', panel }).catch(() => {})
      return
    }
  } catch { /* 查询失败退回新建 */ }
  chrome.tabs.create({ url: `${base}?zy-panel=${panel}#/` })
}

/** 获取当前标签页信息 */
async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab || null
}

/** 判断是否为知源新标签页 */
function isNewtabTab(tab: chrome.tabs.Tab | null): boolean {
  if (!tab?.url) return false
  return tab.url.startsWith(chrome.runtime.getURL('src/newtab/index.html'))
}

/** 复用已打开的新标签页；每次都用路由消息，确保 KeepAlive 页面也会重新响应。 */
async function openNewtabRoute(route: string): Promise<void> {
  const base = chrome.runtime.getURL('src/newtab/index.html')
  const tabs = await chrome.tabs.query({ url: base + '*' })
  const active = await getActiveTab()
  const existing = tabs.find(t => t.id != null && t.windowId === active?.windowId) || tabs.find(t => t.id != null)
  if (existing?.id != null) {
    if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {})
    await chrome.tabs.update(existing.id, { active: true })
    const sent = await chrome.tabs.sendMessage(existing.id, { type: 'zy-route', route })
      .then(() => true).catch(() => false)
    if (!sent) await chrome.tabs.update(existing.id, { url: `${base}#${route}` })
    return
  }
  await chrome.tabs.create({ url: `${base}#${route}` })
}

/** 快捷键“立即同步云端”：优先通知已开的知源页，没有页时新开并携带一次性动作。 */
async function triggerCloudSyncNow(): Promise<void> {
  const base = chrome.runtime.getURL('src/newtab/index.html')
  try {
    const tabs = await chrome.tabs.query({ url: base + '*' })
    const active = await getActiveTab()
    const existing = tabs.find(t => t.id != null && t.windowId === active?.windowId) || tabs.find(t => t.id != null)
    if (existing?.id != null) {
      if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {})
      await chrome.tabs.update(existing.id, { active: true })
      const sent = await chrome.tabs.sendMessage(existing.id, { type: 'zy-sync-cloud-now' })
        .then(() => true).catch(() => false)
      if (sent) return
      await chrome.tabs.update(existing.id, { url: `${base}?zy-action=sync-cloud#/` })
      return
    }
  } catch { /* 查询失败时新开 */ }
  await chrome.tabs.create({ url: `${base}?zy-action=sync-cloud#/` })
}

/** 快捷键“打开今日战报”：优先复用已开的知源页，由页面路由到调度台后打开战报弹窗。 */
async function triggerTodayBattle(): Promise<void> {
  const base = chrome.runtime.getURL('src/newtab/index.html')
  try {
    const tabs = await chrome.tabs.query({ url: base + '*' })
    const active = await getActiveTab()
    const existing = tabs.find(t => t.id != null && t.windowId === active?.windowId) || tabs.find(t => t.id != null)
    if (existing?.id != null) {
      if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {})
      await chrome.tabs.update(existing.id, { active: true })
      const sent = await chrome.tabs.sendMessage(existing.id, { type: 'zy-open-today-battle' })
        .then(() => true).catch(() => false)
      if (sent) return
      await chrome.tabs.update(existing.id, { url: `${base}?zy-action=today-battle#/` })
      return
    }
  } catch { /* 查询失败时新开 */ }
  await chrome.tabs.create({ url: `${base}?zy-action=today-battle#/` })
}

/** 快捷键“展开/折叠当前页面左侧模块”：优先通知当前聚焦的知源页，否则通知已开的知源页。 */
async function triggerToggleRail(): Promise<void> {
  const active = await getActiveTab()
  if (active?.id != null && isNewtabTab(active)) {
    await chrome.tabs.sendMessage(active.id, { type: 'zy-toggle-rail' }).catch(() => {})
    return
  }
  const base = chrome.runtime.getURL('src/newtab/index.html')
  try {
    const tabs = await chrome.tabs.query({ url: base + '*' })
    const target = tabs.find(t => t.id != null && t.windowId === active?.windowId) || tabs.find(t => t.id != null)
    if (target?.id != null) {
      await chrome.tabs.sendMessage(target.id, { type: 'zy-toggle-rail' }).catch(() => {})
    }
  } catch { /* ignore */ }
}

/** 快捷键“一键切换主题色”：在光速黑（raycast）与纸墨白（notion）之间切换并广播所有已开知源页。 */
async function triggerToggleTheme(): Promise<void> {
  try {
    const stored = await chrome.storage.local.get([K.UI])
    const prevUi = (stored?.[K.UI] && typeof stored[K.UI] === 'object') ? stored[K.UI] as Record<string, unknown> : {}
    const cur = String(prevUi.theme || 'raycast')
    const next = cur === 'raycast' ? 'notion' : 'raycast'
    await chrome.storage.local.set({ [K.UI]: { ...prevUi, theme: next } })
    const base = chrome.runtime.getURL('src/newtab/index.html')
    const tabs = await chrome.tabs.query({ url: base + '*' })
    for (const t of tabs) {
      if (t.id != null) {
        await chrome.tabs.sendMessage(t.id, { type: 'zy-toggle-theme', theme: next }).catch(() => {})
      }
    }
  } catch { /* ignore */ }
}

/** 快捷键监听 */
chrome.commands.onCommand.addListener(async (command) => {
  const tab = await getActiveTab()

  switch (command) {
    case 'toggle-rail': {
      await triggerToggleRail()
      break
    }
    case 'toggle-theme': {
      await triggerToggleTheme()
      break
    }
    case 'open-dashboard': {
      // B10：已有新标签页则聚焦回归（回首页），避免重复开 tab
      await openNewtabRoute('/')
      break
    }
    case 'open-settings': {
      // 第卅五轮 REQ-037：一键直达全局设置（复用 open-dashboard 聚焦模式，路由指向 /settings）
      await openNewtabRoute('/settings')
      break
    }
    // R68-F3：「打开方向台」「打开资源台」两命令退役（open-compass/open-resource 已从 manifest 下架）——改由应用内 Alt+数字（台签顺序）切台，见 App.vue switchToIndex
    case 'open-resource': {
      // R50-F3 启用 + R61 资源台转正 + R65-F6：命令口径改「打开资源台」（/curation 即资源台路由）
      // R68-F3：本 case 保留兜底（历史已分配键位不失效），但 manifest 已下架不再出现在快捷键设置页
      await openNewtabRoute('/curation')
      break
    }
    case 'open-tree': {
      await openNewtabRoute('/')
      break
    }
    case 'open-profile-timeline': {
      await openNewtabRoute('/profile')
      break
    }
    case 'sync-cloud-now': {
      await triggerCloudSyncNow()
      break
    }
    case 'open-today-battle': {
      await triggerTodayBattle()
      break
    }
    case 'open-compass-curation': {
      await openNewtabRoute('/compass/curation?layout=pyramid')
      break
    }
    case 'open-tasks': {
      // R55-C：快速采集任务（浏览器级命令，无默认键）——优先页内浮层；不可注入页降级进应用开面板（R4-Fb）
      if (tab?.id) {
        const ok = await notifyTab(tab.id, 'zy-open-task-capture')
        if (ok) break
      }
      await openQuickPanel('taskcapture')
      break
    }
    case 'open-topic': {
      if (tab?.id) {
        const ok = await notifyTab(tab.id, 'zy-open-topic-capture')
        if (ok) break
      }
      await openQuickPanel('topiccapture')
      break
    }
    case 'quick-capture': {
      // 优先：content script 页内浮层（自动注入）
      if (tab?.id) {
        const ok = await notifyTab(tab.id, 'zy-open-capture')
        if (ok) break
      }
      // 降级：chrome:// 等无法注入的页面 → 进应用开「采集」面板（R4-Fb 撤掉那个从未进过构建的独立弹窗）
      await openQuickPanel('capture')
      break
    }
    case 'inspire': {
      if (tab?.id) {
        const ok = await notifyTab(tab.id, 'zy-open-curiosity')
        if (ok) break
      }
      await openQuickPanel('curio')
      break
    }
    case 'search': {
      if (tab?.id) {
        const ok = await notifyTab(tab.id, 'zy-open-search')
        if (ok) break
      }
      // 降级：无法注入 content script 的页面，打开新标签页
      chrome.tabs.create({ url: chrome.runtime.getURL('src/newtab/index.html#/compass') })
      break
    }
  }
})



/** 扩展图标点击 → 优先 content script 浮层；不可注入页降级进应用开「采集」面板（R4-Fb） */
chrome.action.onClicked.addListener(async () => {
  const tab = await getActiveTab()
  if (tab?.id) {
    const ok = await notifyTab(tab.id, 'zy-open-capture')
    if (ok) return
  }
  await openQuickPanel('capture')
})

/**
 * 策展台单例定位（G / B3）：
 * chrome.tabs.query 的 URL 匹配不含 # 锚点，无法直接按 hash 路由查找，
 * 因此查询所有扩展新标签页 → 逐个询问当前路由 →
 *   命中目标策展台 → 激活并转发定位消息（页内跳转+高亮）
 *   未命中 → 发送方是新标签页则本页跳转；否则新建
 */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'zy-auto-sync-config') {
    void configureAutoSyncAlarm(msg.enabled === true)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }))
    return true
  }
  if (msg?.type === 'zy-locate-workspace') {
    const wsId: string = msg.wsId || ''
    const hl: string = msg.hl || ''
    handleLocate(wsId, hl, sender.tab?.id).then(() => sendResponse({ ok: true }))
    return true
  }
  if (msg?.type === 'zy-open-route') {
    const route: string = msg.route || '/'
    const drawer: { kind: string; id: string } | undefined = msg.drawer
    handleOpenRoute(route, sender.tab?.id, drawer).then(() => sendResponse({ ok: true }))
    return true
  }
})

async function newtabBase(): Promise<string> {
  return chrome.runtime.getURL('src/newtab/index.html')
}

/** 询问某个新标签页当前路由（超时容错） */
function askRoute(tabId: number, timeout = 600): Promise<string | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeout)
    try {
      chrome.tabs.sendMessage(tabId, { type: 'zy-where' }, (res) => {
        clearTimeout(timer)
        resolve(chrome.runtime.lastError ? null : (res?.path ?? null))
      })
    } catch { clearTimeout(timer); resolve(null) }
  })
}

async function handleLocate(wsId: string, hl: string, senderTabId?: number): Promise<void> {
  if (!wsId) return
  const base = await newtabBase()
  /* ★R4-E：落点由 resourceLocateRoute 一处算——隐藏池（zy-curation）不是 workspace 实体，
     拼成 /workspace/zy-curation 自 R179 起恒落「策展台不存在」死页（采集后按 Enter 即此路径）。
     与 App.vue 的 zy-locate 消费端同一个判据，不再两边各写一次字符串拼接。 */
  const route = resourceLocateRoute(wsId)
  const target = route.path
  const hashQuery = `?${new URLSearchParams(hl ? { hl, ...route.query } : route.query).toString()}`
  const tabs = await chrome.tabs.query({ url: base + '*' })
  // 1) 找已打开目标策展台的标签页
  // REQ-031 P-031-7：并行询问所有标签页（150ms 短超时），取首个命中——N 个标签页不再串行 N×600ms
  if (tabs.length) {
    const hits = await Promise.all(tabs.map(async (tab) => {
      if (tab.id == null) return null
      const path = await askRoute(tab.id, 150)
      return path === target ? tab : null
    }))
    const hit = hits.find((t) => t !== null)
    if (hit) {
      if (hit.windowId != null) await chrome.windows.update(hit.windowId, { focused: true }).catch(() => {})
      await chrome.tabs.update(hit.id!, { active: true })
      await chrome.tabs.sendMessage(hit.id!, { type: 'zy-locate', wsId, hl }).catch(() => {})
      return
    }
  }
  // 2) 无已开策展台：发送方是新标签页则本页跳转
  if (senderTabId != null) {
    try {
      const senderTab = await chrome.tabs.get(senderTabId)
      if (senderTab.url?.startsWith(base)) {
        await chrome.tabs.sendMessage(senderTabId, { type: 'zy-locate', wsId, hl }).catch(() => {})
        return
      }
    } catch { /* fallthrough */ }
  }
  // 3) 任一已开新标签页作为宿主跳转；完全没有才新建
  const host = tabs.find(t => t.id != null)
  if (host?.id != null) {
    if (host.windowId != null) await chrome.windows.update(host.windowId, { focused: true }).catch(() => {})
    await chrome.tabs.update(host.id, { active: true })
    await chrome.tabs.sendMessage(host.id, { type: 'zy-route', route: `${target}${hashQuery}` }).catch(() => {})
    return
  }
  chrome.tabs.create({ url: `${base}#${target}${hashQuery}` })
}

/** 通用路由打开（B4：搜索结果定位任务/好奇心），优先复用已开新标签页；可选透传 drawer（打开详情抽屉） */
async function handleOpenRoute(route: string, senderTabId?: number, drawer?: { kind: string; id: string }): Promise<void> {
  const base = await newtabBase()
  const tabs = await chrome.tabs.query({ url: base + '*' })
  const host = tabs.find(t => t.id != null && t.id !== senderTabId) || tabs.find(t => t.id != null)
  if (host?.id != null) {
    if (host.windowId != null) await chrome.windows.update(host.windowId, { focused: true }).catch(() => {})
    await chrome.tabs.update(host.id, { active: true })
    await chrome.tabs.sendMessage(host.id, { type: 'zy-route', route, ...(drawer ? { drawer } : {}) }).catch(() => {})
    return
  }
  if (senderTabId != null) {
    try {
      const senderTab = await chrome.tabs.get(senderTabId)
      if (senderTab.url?.startsWith(base)) {
        await chrome.tabs.sendMessage(senderTabId, { type: 'zy-route', route, ...(drawer ? { drawer } : {}) }).catch(() => {})
        return
      }
    } catch { /* fallthrough */ }
  }
  chrome.tabs.create({ url: `${base}#${route}` })
}

console.log('[知源V2] background service worker started')
