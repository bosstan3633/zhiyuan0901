/**
 * 数据存储层 · 封装 chrome.storage.local
 * 所有数据读写通过此模块，提供响应式订阅
 */
import type { AppData, UIPrefs } from '@/shared/models'
import { STORAGE_KEY, UI_KEY } from '@/shared/models'
// R148-P0b：热度统计独立键（口径见 hotStats.ts 顶部三条）
import { HOT_KEY, applyHot, pickHot, writeHot, extractHot } from './hotStats'
import { setCoolingDefaultDays } from '@/shared/utils/lifecycle'
import { K } from './keys'
import { createDefaultData, defaultAiInsightFieldDefs, defaultFieldConfig, defaultTaskStatuses, defaultThesisFieldDefs, defaultTopicStatuses } from './defaults'
import { normalizeTaskStatusDomain } from '@/shared/utils/taskStatus'
import { safeDecodeText } from '@/shared/utils'
import { pruneDanglingProjections, scrubHubMirrorMarkers } from './hub'
import { hydrateResourceMirrorSnapshots } from './resourceMirrors'
import { hydrateResourceFolderMirrorSnapshots, pruneResourceFolderMirrors } from './resourceFolders'
import { reconcileCapturedResources } from './captureDedupe'
import { resolveTheme } from '@/shared/utils/theme'
// 第卌四轮 T-05：卡片操作事件日志——保存链路快照 diff 自动产出 create/delete/restore/purge
import { rebuildEventSnapshot, flushCardEvents, takeEventLogPatch, initEventLog, EVENT_LOG_KEY } from '@/shared/utils/eventLog'
// R174-3：按日聚合快照落盘（热力图不褪色的数据地基，时间闸小载荷，见 dailyStatsStore.ts）
import { scheduleDailyStatsWrite } from './dailyStatsStore'
import { RETIRED_CARD_KEYS, stripRetiredCardKeys, normalizeLegacyCards, foldParentIdSubtasks } from './legacy-normalize'
import { normalizePlanScheduleEvents } from './planSchedule'

type Listener = (data: AppData) => void
type ErrorListener = (err: SaveError) => void
type MutationListener = (seq: number) => void

/** 第卅六轮 REQ-038：保存失败事件总线（配额超限 / 序列化失败 / 未知 IO 错误） */
export interface SaveError {
  at: number
  kind: 'quota' | 'serial' | 'unknown'
  message: string
  bytesInUse?: number
}

let cache: AppData | null = null
const listeners = new Set<Listener>()
const errorListeners = new Set<ErrorListener>()
const mutationListeners = new Set<MutationListener>()
let lastSaveError: SaveError | null = null
/** R159（T3）：落盘状态（顶栏极轻量状态点消费）——idle/saving/saved/error */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error'
const stateListeners = new Set<(s: SaveState) => void>()
function emitSaveState(s: SaveState): void { stateListeners.forEach((fn) => fn(s)) }
export function subscribeSaveState(fn: (s: SaveState) => void): () => void {
  stateListeners.add(fn)
  return () => stateListeners.delete(fn)
}
let saveTimer: ReturnType<typeof setTimeout> | null = null
/**
 * R148-P1b：内存脏计数——每次 persist 意图（saveData/saveDataNow/外部合并）同步 +1。
 * 为什么不用 dataVersion：那个只在**写盘成功后**自增，防抖窗口内会读到旧值，
 * 派生缓存拿它当失效依据会算出过期结果（现存隐患，本项顺手修掉）。
 */
let mutationSeq = 0
export function getMutationSeq(): number { return mutationSeq }
/** O(1) 数据/UI 变更订阅：只广播脏计数，不读取或比较整棵数据。 */
export function subscribeDataMutation(fn: MutationListener): () => void {
  mutationListeners.add(fn)
  return () => mutationListeners.delete(fn)
}
export function markDataDirty(): void {
  mutationSeq++
  mutationListeners.forEach((fn) => {
    try { fn(mutationSeq) } catch { /* 订阅方异常不得阻断保存链 */ }
  })
}

// REQ-031 P-031-6 + R70 + R131-C1a：自身写入标记。
// 原实现是时间戳比较（守卫从未生效），R70 改内容指纹（每次 onChanged 对整树 stringify 一次，千卡 40–100ms）。
// R131-C1a：写入载荷带全局唯一 `__wid`（上下文随机前缀 + 自增序号），onChanged 只比一个字符串——
// 判定退化为 O(1)。跨上下文序号独立不碰撞（前缀不同）；旧存量数据无 __wid → 判为外部写入（保守正确）。
//
// ★R175（2026-10-21 修）只比 `__wid` 不够：整树写回的上下文会把上一枚写戳原样复制走。
// 于是「载荷里再加一枚内容指纹」这条修法在实测里**同样不成立**——外部整树回写
// 会把那枚指纹（以及任何随载荷一起走的元数据）一并复制走，两道闸同时命中，
// 外部那处改动仍被当成自己的回声静默丢弃（症状：数据写进库了但界面不更新，随机 flaky）。
// ⇒ 判据必须建立在**「写的人有没有换戳」**上，而不是「载荷里带了什么」——
//   随载荷走的东西一定会被复制走，写戳的**变化**不会被。
// chrome.storage 的变更事件自带 `oldValue`：本上下文每次写入都铸新戳，
//   所以自写回声的 old≠new；外部「读整树→改→整棵写回」会复制走旧戳 ⇒ old≡new。
// ⇒ `isStampReused(change)`：变更前后写戳相同 ⇒ 写的人没换戳 ⇒ 判外部写入。
// 全程 O(1)，不引入第二次整树序列化（R70/R71 性能治理不许退让）。
const SELF_CTX_ID = Math.random().toString(36).slice(2, 8) + '-' + Date.now().toString(36)
let selfWriteSeq = 0
let lastSelfWriteId = ''

/**
 * ★R175：判断一次 storage 变更是否**复用了写戳**（= 写的人没换戳）。
 *
 * 判据只依赖「变更前后写戳是否相同」，不依赖载荷里带了什么——
 * 因为随载荷走的东西一定会被整树复制走，只有**写戳的变化**骗不了人：
 *   · 本上下文自写：每次写入铸新戳 ⇒ old.__wid ≠ new.__wid ⇒ 不算复用 ⇒ 判回声（跳过）。
 *   · 外部整树回写：复制走上一枚戳 ⇒ old.__wid ≡ new.__wid ⇒ 算复用 ⇒ 判外部（走合并）。
 *   · 外部全新写：多半没戳或换了戳 ⇒ 不算复用，但 `isSelfWrite` 本就不认 ⇒ 仍走合并。
 *
 * O(1)：只比两个字符串，不整树序列化。
 */
export function isStampReused(change: { oldValue?: unknown; newValue?: unknown } | null | undefined): boolean {
  if (!change) return false
  const oldV = change.oldValue as { __wid?: unknown } | null | undefined
  const newV = change.newValue as { __wid?: unknown } | null | undefined
  const oldWid = oldV?.__wid
  const newWid = newV?.__wid
  if (typeof oldWid !== 'string' || typeof newWid !== 'string') return false
  return oldWid === newWid
}

// R56-PERF-c：数据版本号——每次成功写入/外部同步自增（重计算 memo 的失效键）
let dataVersion = 0
export function getDataVersion(): number { return dataVersion }
/**
 * 判断一次 storage 变更是否由本上下文写入（writeId 比对，O(1)；非本页写入返回 false，走合并路径）。
 *
 * ★R175 注意：这张判据**单独用不够**——整树回写的外部上下文会把上一枚 `__wid` 复制走，
 *   于是「像自己的回声」。必须与 `isStampReused` 合起来看：
 *   `isSelfWrite(ext) && !isStampReused(change)` 才是真回声。
 */
export function isSelfWrite(newValue: unknown): boolean {
  if (!lastSelfWriteId) return false
  return (newValue as { __wid?: unknown } | null)?.__wid === lastSelfWriteId
}

function chromeStore(): chrome.storage.StorageArea | null {
  return typeof chrome !== 'undefined' && chrome.storage?.local ? chrome.storage.local : null
}

export { RETIRED_CARD_KEYS, stripRetiredCardKeys, normalizeLegacyCards }

/**
 * 云恢复等外部整树入口的统一业务归一化。
 *
 * `loadData` 的存量归一化是启动路径的私有步骤；云快照恢复直接替换 Store，
 * 旧快照缺 `topics/topicStatuses/topicResourceLinks` 时会绕过这些兜底，
 * 调度台下一次渲染就在 `.map()` 处整页崩溃。这里把同一套业务字段收敛
 * 应用到恢复树，保证任何入口拿到的都是可用形状。
 */
export function normalizeAppData(data: AppData): AppData {
  if (!data.compass || typeof data.compass !== 'object') data.compass = createDefaultData().compass
  data.compass.directions = Array.isArray(data.compass.directions) ? data.compass.directions : []
  data.workspaces = Array.isArray(data.workspaces) ? data.workspaces : []
  data.categories = Array.isArray(data.categories) ? data.categories : []
  data.resources = Array.isArray(data.resources) ? data.resources : []
  data.tasks = Array.isArray(data.tasks) ? data.tasks : []
  data.curiosities = Array.isArray(data.curiosities) ? data.curiosities : []
  data.topics = Array.isArray(data.topics) ? data.topics : []
  data.taskStatuses = Array.isArray(data.taskStatuses) && data.taskStatuses.length
    ? data.taskStatuses
    : defaultTaskStatuses()
  data.planScheduleEvents = normalizePlanScheduleEvents(data.planScheduleEvents)
  data.topicStatuses = Array.isArray(data.topicStatuses) && data.topicStatuses.length
    ? data.topicStatuses
    : defaultTopicStatuses()
  data.topicResourceLinks = Array.isArray(data.topicResourceLinks) ? data.topicResourceLinks : []
  data.resourceFolders = Array.isArray(data.resourceFolders) ? data.resourceFolders : []
  data.resourceFolderMirrors = Array.isArray(data.resourceFolderMirrors) ? data.resourceFolderMirrors : []
  data.argCards = Array.isArray(data.argCards) ? data.argCards : []
  /* V4.9.0：AI 洞察报告卡（可选零迁移）。
     ★这里只是**兜底**；`mergeExternalData` 里必须有对应合并行 ——
     漏了那里，跨上下文外部写入会把整段覆盖，用户报告无声消失。 */
  data.aiInsights = Array.isArray(data.aiInsights) ? data.aiInsights : []
  data.curationProjections = Array.isArray(data.curationProjections) ? data.curationProjections : []
  data.supportLinks = Array.isArray(data.supportLinks) ? data.supportLinks : []
  data.curioSupportLinks = Array.isArray(data.curioSupportLinks) ? data.curioSupportLinks : []
  data.dailyFocus = data.dailyFocus && typeof data.dailyFocus === 'object' && !Array.isArray(data.dailyFocus)
    ? data.dailyFocus
    : {}
  for (const [day, slots] of Object.entries(data.dailyFocus)) {
    if (!Array.isArray(slots)) data.dailyFocus[day] = []
  }
  const hiddenFocus = data.focusHistoryHidden && typeof data.focusHistoryHidden === 'object' && !Array.isArray(data.focusHistoryHidden)
    ? data.focusHistoryHidden
    : {}
  data.focusHistoryHidden = {}
  for (const [day, rows] of Object.entries(hiddenFocus)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(rows)) continue
    const seen = new Set<string>()
    data.focusHistoryHidden[day] = rows.filter(row => {
      if (!row || typeof row.slotId !== 'string' || !row.slotId || seen.has(row.slotId)) return false
      seen.add(row.slotId)
      row.hiddenAt = Number.isFinite(row.hiddenAt) && row.hiddenAt > 0 ? row.hiddenAt : Date.now()
      return true
    })
  }
  data.tagTree = Array.isArray(data.tagTree) ? data.tagTree : []

  normalizeLegacyCards(data)
  normalizeTaskStatusDomain(data)
  pruneResourceFolderMirrors(data)
  if (!data.fieldConfig) data.fieldConfig = defaultFieldConfig()
  stripRetiredCardKeys(data.tasks)
  stripRetiredCardKeys(data.curiosities)
  stripRetiredCardKeys(data.resources)
  stripRetiredCardKeys(data.topics)
  foldParentIdSubtasks(data)

  const fixEncoded = (name: string): string => safeDecodeText(name)
  data.categories.forEach(c => { if (c) c.name = fixEncoded(c.name) })
  const fixTagNames = (cards: { tags?: string[] }[] | undefined) => (cards || []).forEach(c => {
    if (!c || !Array.isArray(c.tags)) return
    c.tags = c.tags.map(t => (typeof t === 'string' ? fixEncoded(t) : t))
  })
  fixTagNames(data.resources as { tags?: string[] }[])
  fixTagNames(data.tasks as { tags?: string[] }[])
  fixTagNames(data.curiosities as { tags?: string[] }[])
  fixTagNames(data.topics as { tags?: string[] }[])
  try { reconcileCapturedResources(data) } catch { /* noop */ }

  for (const key of ['task', 'curiosity'] as const) {
    if (data.fieldConfig?.[key] && !data.fieldConfig[key].some(f => f.key === 'tags')) {
      data.fieldConfig[key].push({ key: 'tags', label: '标签', type: 'tags', visible: false, order: data.fieldConfig[key].length })
    }
  }
  if (data.fieldConfig && !data.fieldConfig.thesis) data.fieldConfig.thesis = defaultThesisFieldDefs()
  if (data.fieldConfig && !data.fieldConfig.topic) data.fieldConfig.topic = defaultFieldConfig().topic
  /* V4.9.0：AI 洞察卡字段组兜底（可选字段 + 老数据零迁移）。
     与 thesis / topic 同一写法：只在整组缺失时补默认，已有的组**一个字都不动** ——
     洞察卡字段组是用户可调的配置，回填会把手工排序/显隐冲掉。 */
  if (data.fieldConfig && !data.fieldConfig.aiInsight) data.fieldConfig.aiInsight = defaultAiInsightFieldDefs()
  // REQ-049：老数据字段配置补 assets
  /* ★aiInsight 不在下面的 assets 回填名单里：洞察卡没有附件语义（报告是程序产出，
     sources 存的是取证快照，不是 AssetMeta），硬塞一行 assets 会让 FieldEditor 显示一个不存在的字段。 */
  for (const key of ['resource', 'task', 'curiosity', 'topic', 'thesis'] as const) {
    if (data.fieldConfig?.[key] && !data.fieldConfig[key].some(f => f.key === 'assets')) {
      data.fieldConfig[key].push({ key: 'assets', label: '附件', type: 'text', visible: true, order: data.fieldConfig[key].length })
    }
  }

  const topicStatusIds = new Set(data.topicStatuses.map(status => status.id))
  const fallbackTopicStatus = data.topicStatuses.slice().sort((a, b) => a.order - b.order)[0]?.id || 'topic-idea'
  for (const topic of data.topics) {
    if (!topic.statusId || !topicStatusIds.has(topic.statusId)) topic.statusId = fallbackTopicStatus
  }
  for (const dir of data.compass?.directions || []) {
    for (const project of dir.projects || []) {
      for (const metric of project.metrics || []) metric.topicIds = Array.isArray(metric.topicIds) ? metric.topicIds : []
    }
  }
  const liveTopicIds = new Set(data.topics.filter(topic => !topic.deletedAt).map(topic => topic.id))
  for (const dir of data.compass?.directions || []) {
    for (const project of dir.projects || []) {
      for (const metric of project.metrics || []) {
        metric.topicIds = [...new Set((metric.topicIds || []).filter(id => liveTopicIds.has(id)))]
        for (const topic of data.topics) {
          if (!topic.deletedAt && topic.metricId === metric.id && !metric.topicIds.includes(topic.id)) metric.topicIds.push(topic.id)
        }
      }
    }
  }
  const liveResourceIds = new Set(data.resources.filter(resource => !resource.deletedAt).map(resource => resource.id))
  data.topicResourceLinks = data.topicResourceLinks.filter(link =>
    liveTopicIds.has(link.topicId) && (liveResourceIds.has(link.resourceId) || !!link.snapshot))

  if (!data.tagsVisibleMigratedAt) {
    const tag = data.fieldConfig?.resource?.find(f => f.key === 'tags')
    if (tag) tag.visible = true
    data.tagsVisibleMigratedAt = Date.now()
  }
  if (Array.isArray(data.activityLogs) && data.activityLogs.length) data.activityLogs = []
  delete (data as unknown as Record<string, unknown>).airtableSync
  delete (data as unknown as Record<string, unknown>).airtableMap

  try { hydrateResourceMirrorSnapshots(data) } catch { /* noop */ }
  try { hydrateResourceFolderMirrorSnapshots(data) } catch { /* noop */ }
  try { pruneDanglingProjections(data) } catch { /* noop */ }
  try { scrubHubMirrorMarkers(data) } catch { /* noop */ }
  return data
}

/** 加载数据（含首次初始化） */
export async function loadData(prefetched?: Record<string, unknown>): Promise<AppData> {
  if (cache) return cache
  const cs = chromeStore()
  if (!cs) {
    cache = createDefaultData()
    return cache
  }
  // R112 冷启动：允许调用方把**已经读到的** raw 快照传进来，省掉一次同 key 的
  //   chrome.storage.local 往返（启动链路里 STORAGE_KEY 曾被串行读 3 次，medium 实测单次
  //   197~229ms）。预取只跳过 IO，**归一化一律照常执行**。
  let raw = prefetched ? (prefetched[STORAGE_KEY] as AppData | undefined) : undefined
  let hotRaw: Record<string, unknown> | undefined
  // R128-A1：统一接线跨上下文同步——此前 onChanged→合并 只在新标签页 store 里手工接，
  // popup / content 各自裸读写 storage（既无合并、也不产事件）。改为仓库自身挂一次全局监听，
  // 凡走本模块的上下文自动获得合并保护。
  attachStorageSync()
  if (raw === undefined) {
    // R148-P0b：主键与热度键**同一次 get**取回——拆键不能变成多一次启动 IO
    const result = await cs.get([STORAGE_KEY, HOT_KEY])
    raw = result[STORAGE_KEY] as AppData | undefined
    hotRaw = result as Record<string, unknown>
  } else if (prefetched) {
    // R160（P6）：boot 批量读已带热度键则直接复用（原每次补一次 IO）
    hotRaw = (prefetched[HOT_KEY] !== undefined ? prefetched : await cs.get([HOT_KEY])) as Record<string, unknown>
  }
  let data = raw
  if (!data) {
    data = createDefaultData()
    await cs.set({ [STORAGE_KEY]: data })
  }
  /* 业务归一化只保留一份：本机载入、导入、云恢复都走 normalizeAppData。
     这样旧云快照缺 topics/topicStatuses/topicResourceLinks 等 V4.5 字段时，
     任何入库入口都会补齐数组和索引，不会再等到调度台渲染时才在 `.map()` 崩溃。 */
  normalizeAppData(data)
  // R148-P0b：热度段以独立键为权威覆盖回主树（视图读法一字不改）；
  //  老数据没有本键 → 首次以主树落一次并打戳，幂等（重启不会抽第二遍）。
  const hot = pickHot(hotRaw)
  if (hot) applyHot(data, hot)
  else if (!data.hotStatsSplitAt) { data.hotStatsSplitAt = Date.now(); writeHot(data) }
  cache = data
  markStorageMirror(data)
  // 第卌四轮 T-05：初始化快照（静默，不产生历史事件）
  rebuildEventSnapshot(data)
  markSaveOk()
  return data
}

/** 获取当前数据缓存（必须先 loadData） */
export function getData(): AppData {
  if (!cache) throw new Error('Data not loaded. Call loadData() first.')
  return cache
}

/** 保存数据（防抖 300ms，自动持久化） */
export function saveData(): void {
  emitSaveState('saving')
  markDataDirty() // R148-P1b：先让派生缓存作废，再排防抖写盘
  if (!cache) return
  const cs = chromeStore()
  if (!cs) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    // 第卌四轮 T-05：保存前快照 diff 产出操作事件（fire-and-forget，失败不影响主数据）
    if (cache) { try { flushCardEvents(cache) } catch { /* noop */ } }
    // R174-3：按日聚合快照走独立时间闸（45s 小载荷，页隐藏由模块内监听补写），不进本包 set
    if (cache) { try { scheduleDailyStatsWrite(cache) } catch { /* noop */ } }
    // V2.17.1 修复：JSON 纯净清洗后再入存储——reactive 树中可能残留 Vue Proxy（如编辑表单展开出的
    // assets Proxy 数组），chrome.storage 序列化 Proxy 时会把数组降级为类数组对象 {"0":…}，
    // 读回后 .length 为 undefined → 卡片正面附件徽章永不渲染。JSON round-trip 保证入存储永远是 plain 结构。
    // R53-E3：序列化包 try——异常走 SaveError('serial')（此前在定时器内未捕获会静默丢保存）
    let payload: Record<string, unknown>
    let payloadJson = ''
    try {
      // R71 性能治理：原实现是「序列化 → 解析 → 再序列化」三重往返 —— 整树 2 次序列化 + 1 次多余解析。
      // 但 JSON.stringify(JSON.parse(X)) ≡ X（键序由插入序保持），中间那趟往返纯属冗余。
      // 现在：一次 stringify 得到「存储实际内容」（同时充当自身写入指纹），再一次 parse 得到纯净 plain 树。
      // 语义完全等价（reactive Proxy → plain JSON 的净化仍然发生），成本减半。
      payloadJson = JSON.stringify(cache)
      const wid = SELF_CTX_ID + '-' + (++selfWriteSeq)
      // R160（P5）：热度键 + 待写事件日志并入同一次 set——一次用户动作 = 1 次 IPC（原 3 次）
      payload = { [STORAGE_KEY]: Object.assign(JSON.parse(payloadJson), { __wid: wid }), [HOT_KEY]: extractHot(cache!), ...(takeEventLogPatch() || {}) }
      lastSelfWriteId = wid  // R131-C1a：onChanged 以 writeId 做 O(1) 自身写入判定
    } catch (e) { emitSaveError(e); return }
    const p = cs!.set(payload)
    if (p && typeof (p as Promise<void>).then === 'function') {
      ;(p as Promise<void>)
        .then(() => {
          dataVersion++
          lastPersistedJson = payloadJson
          markSaveOk()
          if (lastSaveError) { lastSaveError = null; listeners.forEach((fn) => fn(cache!)) }
          listeners.forEach((fn) => fn(cache!))
        })
        .catch((e: unknown) => emitSaveError(e))
    } else {
      markSaveOk()
      listeners.forEach((fn) => fn(cache!))
    }
  }, 300)
}

/** 立即保存（用于关键操作） */
export async function saveDataNow(): Promise<void> {
  emitSaveState('saving')
  markDataDirty()
  if (!cache) return
  const cs = chromeStore()
  if (!cs) return
  if (saveTimer) clearTimeout(saveTimer)
  // 第卌四轮 T-05：同 saveData——保存前 diff 产出操作事件
  try { flushCardEvents(cache) } catch { /* noop */ }
  // R174-3：同 saveData——按日聚合快照独立时间闸
  try { scheduleDailyStatsWrite(cache) } catch { /* noop */ }
  try {
    // V2.17.1 修复：同 saveData——JSON 纯净清洗防 reactive Proxy 泄漏入存储（数组降级类数组对象）
    // R71：同 saveData，去掉冗余的中间往返（1 次 stringify + 1 次 parse）
    const payloadJson = JSON.stringify(cache)
    const wid = SELF_CTX_ID + '-' + (++selfWriteSeq)
    lastSelfWriteId = wid  // R131-C1a：同上
    // R160（P5）：同上——热度键与待写日志并入同一次 set
    await cs.set({ [STORAGE_KEY]: Object.assign(JSON.parse(payloadJson), { __wid: wid }), [HOT_KEY]: extractHot(cache), ...(takeEventLogPatch() || {}) })
    dataVersion++
    lastPersistedJson = payloadJson
    markSaveOk()
    if (lastSaveError) { lastSaveError = null }
    emitSaveState('saved')
    listeners.forEach((fn) => fn(cache!))
  } catch (e) {
    emitSaveError(e)
    emitSaveState('error')
    throw e
  }
}

/** 第卅六轮 REQ-038：保存失败时分类告警（含最近一次写入的容量水位） */
function emitSaveError(e: unknown): void {
  const msg = e instanceof Error ? e.message : String(e)
  const kind: SaveError['kind'] =
    /quota|QUOTA_EXCEEDED|maxBytes/i.test(msg) ? 'quota' :
    /circular|JSON|stringify|serializ/i.test(msg) ? 'serial' : 'unknown'
  lastSaveError = { at: Date.now(), kind, message: msg }
  // 异步取一次当前已用字节（best-effort，配额错误才有意义，但容错写入）
  try {
    chromeStore()?.getBytesInUse?.((bytes) => {
      if (lastSaveError) lastSaveError.bytesInUse = bytes
      errorListeners.forEach((fn) => fn(lastSaveError!))
    })
  } catch {
    errorListeners.forEach((fn) => fn(lastSaveError!))
  }
}

/** 订阅保存失败事件（用于触发 Toast / 设置页红点 / 顶栏告警） */
export function subscribeSaveError(fn: ErrorListener): () => void {
  errorListeners.add(fn)
  if (lastSaveError) fn(lastSaveError)
  return () => errorListeners.delete(fn)
}

/** 取最近一次保存失败（用于设置页诊断） */
export function getLastSaveError(): SaveError | null { return lastSaveError }

/** R50-F2：最近一次成功写入时间戳（0 = 本次会话尚无成功写入；loadData 成功也会置位） */
let lastSaveOkAt = 0
export function getLastSaveOkAt(): number { return lastSaveOkAt }
function markSaveOk(): void { lastSaveOkAt = Date.now() }

/** 清除最近一次保存失败标记（恢复后调用） */
export function clearLastSaveError(): void { lastSaveError = null }

/** R159（T5）：启动期清理遗留键（V1 时代 lm_data_v5*，迁移完成后一次性移除；幂等） */
export function cleanupLegacyKeys(): void {
  try { chromeStore()?.remove([...K.LEGACY]) } catch { /* 无 storage 权限：忽略 */ }
}

/** 第卅六轮 REQ-038：当前 chrome.storage.local 已用字节（同步回调包装成 Promise） */
export function getBytesInUse(): Promise<number> {
  return new Promise((resolve) => {
    const cs = chromeStore()
    if (!cs || !cs.getBytesInUse) return resolve(0)
    cs.getBytesInUse([STORAGE_KEY], (bytes) => resolve(bytes || 0))
  })
}

/** 第卅六轮 REQ-038：是否已申请 unlimitedStorage（直接读运行时 manifest，零依赖） */
export function hasUnlimitedStorage(): boolean {
  try {
    const m = (chrome as { runtime?: { getManifest?: () => { permissions?: string[] } } }).runtime?.getManifest?.()
    const perms = m?.permissions || []
    return Array.isArray(perms) && perms.includes('unlimitedStorage')
  } catch {
    return false
  }
}

/** 订阅数据变更 */
export function subscribe(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** 替换全部数据（导入用） */
export async function replaceData(newData: AppData): Promise<void> {
  // R70：纵深校验——本函数此前零校验直接落盘（调用方虽然有 version 校验，但函数本身不设防）。
  // 非法结构一旦进库，会被后续每一次 persist 固化，且分类树等递归路径会直接卡死页面。
  if (!newData || typeof newData !== 'object' || (newData as { version?: unknown }).version !== 2) {
    throw new Error('replaceData: 数据版本不兼容（需 v2 格式），已拒绝写入')
  }
  cache = newData
  await saveDataNow()
}

/** 同步缓存引用（外部 storage 变更时调用，保持 cache 与最新数据一致） */
export function syncCache(newData: AppData): void {
  cache = newData
  markDataDirty() // R148-P1b：整份缓存被换掉（外部写入/合并/导入）= 派生缓存一律作废
  dataVersion++
  markStorageMirror(newData)
  // 第卌四轮 T-05：外部写入静默重建快照——事件由执行写入的上下文记录，避免双记
  rebuildEventSnapshot(newData)
}

/** 取消挂起的防抖保存（云恢复前调用，防 pending 写覆盖刚恢复的云端树） */
export function cancelPendingSave(): void {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
}

/**
 * 云恢复原子替换：整树 + UI 偏好 + 事件日志一次性落盘，不产事件 diff、
 * 不触发本端 listeners 二次持久化链（调用方随后自行刷新 store）。
 * prefix_/login 上下文都是动态 import 云模块，主链不受影响。
 */
export async function cloudRestoreAtomic(opts: {
  nextData: AppData
  nextUi?: UIPrefs | null
  eventLog?: import('@/shared/utils/eventLog').CardEvent[]
  beforeApply?: () => Promise<void> | void
}): Promise<void> {
  cancelPendingSave()
  emitSaveState('saving')
  await opts.beforeApply?.()
  normalizeAppData(opts.nextData)
  cache = opts.nextData
  markDataDirty()
  dataVersion++
  markStorageMirror(opts.nextData)
  rebuildEventSnapshot(opts.nextData)
  const cs = chromeStore()
  const wid = SELF_CTX_ID + '-' + (++selfWriteSeq)
  lastSelfWriteId = wid
  if (opts.nextUi && typeof opts.nextUi === 'object') {
    uiCache = { ...uiCache, ...opts.nextUi } as UIPrefs
    setCoolingDefaultDays(uiCache.coolingDaysDefault ?? 30)
  }
  if (opts.eventLog) await import('@/shared/utils/eventLog').then(m => m.replaceEventLog(opts.eventLog!))
  if (cs) {
    const payload: Record<string, unknown> = {
      [STORAGE_KEY]: Object.assign(JSON.parse(JSON.stringify(opts.nextData)), { __wid: wid }),
      [HOT_KEY]: extractHot(opts.nextData),
      ...(opts.nextUi ? { [UI_KEY]: uiCache } : {}),
    }
    await cs.set(payload)
  }
  lastPersistedJson = JSON.stringify(cache)
  markSaveOk()
  clearLastSaveError()
  emitSaveState('saved')
  if (cache) listeners.forEach(fn => fn(cache!))
}

// ============ R58-B2 · 跨上下文并发写合并 ============
// 旧语义：外部写入到达 → syncCache 整树替换 → 本页 300ms 防抖窗口内（以及表单直改树、尚未落盘）的
// 修改被静默吞掉（双标签页/新标签页+网页浮层组合实机复现丢改）。新语义：本页有未落盘改动时做
// 卡片级 LWW 合并；非卡段「本页相对存储镜像有改动则保留本页，否则取外部」。
// lastPersistedJson 恒等「storage 当前内容」的镜像：本地保存成功=载荷，外部接收=外部树，合并后=外部树
//（合并结果随后经 saveData 落盘时再刷新）。
let lastPersistedJson = ''
function markStorageMirror(data: AppData): void {
  try { lastPersistedJson = JSON.stringify(data) } catch { lastPersistedJson = '' }
}
function jsonEq(a: unknown, b: unknown): boolean {
  try { return JSON.stringify(a) === JSON.stringify(b) } catch { return false }
}
interface MergeCard { id: string; updatedAt?: number }
/** 卡片数组合并：以本页数组顺序为骨架；本页未动的卡取外部；本页动过的卡与外部按 updatedAt LWW（平手取本地，保护正在输入的表单）；外部新建收编；外部物理移除（回收站清空）且本页未动 → 尊重外部 */
function mergeCardArr<T extends MergeCard>(localArr: T[], snapArr: T[], extArr: T[]): T[] {
  const snapById = new Map(snapArr.map(c => [c.id, c]))
  const extById = new Map(extArr.map(c => [c.id, c]))
  const out: T[] = []
  const seen = new Set<string>()
  for (const l of localArr) {
    seen.add(l.id)
    const e = extById.get(l.id)
    const sn = snapById.get(l.id)
    const localDirty = !sn || !jsonEq(l, sn)
    if (!e) { if (localDirty) out.push(l); continue }
    if (!localDirty) { out.push(e); continue }
    out.push(((e.updatedAt || 0) > (l.updatedAt || 0)) ? e : l)
  }
  for (const e of extArr) if (!seen.has(e.id)) out.push(e)
  return out
}
/** R70：通用「按 id 并集」合并——用于**无 updatedAt 的实体段**（策展台/分类/标签树/投射）。
 *  此前这些段走的是「全有或全无」：只要本页与外部都动过就整段取本地，
 *  外部新建的策展台/分类/投射会被静默丢弃（本页只改了一个字段，代价却是别人新建的整段消失）。
 *  规则：本页没动 → 取外部；本页动过外部也动过 → 取本地（无版本可比，保护正在输入的表单）；
 *  外部新增收编；外部已删且本页没动 → 尊重外部删除。 */
/** R151：标签树合并——整树替换过的一侧胜出（靠 tagTreeRevision），同版本才按 id 并集（保留旧行为）。
 *  没有这条，「整体梳理」换的新树会被另一个 popup 里的旧节点并回来，"完全替换"就是空话。 */
function mergeTagTree(cur: AppData, snap: AppData, ext: AppData) {
  const rc = cur.tagTreeRevision || 0, re = ext.tagTreeRevision || 0, rs = snap.tagTreeRevision || 0
  if (rc > rs && rc >= re) return cur.tagTree || []
  if (re > rs) return ext.tagTree || []
  return mergeByIdArr(cur.tagTree || [], snap.tagTree || [], ext.tagTree || [])
}

function mergeByIdArr<T extends { id: string }>(localArr: T[], snapArr: T[], extArr: T[]): T[] {
  const snapById = new Map(snapArr.map(c => [c.id, c]))
  const extById = new Map(extArr.map(c => [c.id, c]))
  const out: T[] = []
  const seen = new Set<string>()
  for (const l of localArr) {
    seen.add(l.id)
    const e = extById.get(l.id)
    const sn = snapById.get(l.id)
    if (!e) { if (!sn || !jsonEq(l, sn)) out.push(l); continue }
    if (!sn || jsonEq(l, sn)) { out.push(e); continue }
    out.push(l)
  }
  for (const e of extArr) if (!seen.has(e.id)) out.push(e)
  return out
}

/** 策展节点关系是独立引用集：节点字段走 LWW 时，选题引用不能被另一端的编辑冲掉。 */
function mergeCategoryArr(curArr: AppData['categories'], snapArr: AppData['categories'], extArr: AppData['categories']): AppData['categories'] {
  const merged = mergeByIdArr(curArr || [], snapArr || [], extArr || [])
  const curById = new Map((curArr || []).map(row => [row.id, row]))
  const extById = new Map((extArr || []).map(row => [row.id, row]))
  return merged.map(row => {
    const cur = curById.get(row.id)
    const ext = extById.get(row.id)
    const linkedTopicIds = Array.from(new Set([
      ...(cur?.linkedTopicIds || []),
      ...(ext?.linkedTopicIds || []),
    ]))
    return linkedTopicIds.length ? { ...row, linkedTopicIds } : row
  })
}
/** dailyFocus 按日期键合并：单边改动整键取该侧；双边同键都改过 → 槽级 LWW（按槽 id，FocusSlot 无 updatedAt，平手取本地） */
function mergeDailyFocus(curD: AppData['dailyFocus'], snapD: AppData['dailyFocus'], extD: AppData['dailyFocus']): AppData['dailyFocus'] {
  const out: AppData['dailyFocus'] = { ...(extD || {}) }
  const keys = new Set([...Object.keys(curD || {}), ...Object.keys(snapD || {})])
  for (const k of keys) {
    const c = (curD || {})[k], sn = (snapD || {})[k], e = (extD || {})[k]
    if (jsonEq(c, sn)) { if (e) out[k] = e; else delete out[k]; continue }
    if (jsonEq(e, sn) || !e) { if (c && c.length) out[k] = c; else delete out[k]; continue }
    out[k] = mergeCardArr(c || [], sn || [], e || []).slice(0, 3)
  }
  return out
}
/** 历史隐藏是日期 + slotId 的独立记录；同日同槽的双边异值保留本页未落盘改动，不静默取外部。 */
export function mergeFocusHistoryHidden(curH: AppData['focusHistoryHidden'], snapH: AppData['focusHistoryHidden'], extH: AppData['focusHistoryHidden']): AppData['focusHistoryHidden'] {
  const out: AppData['focusHistoryHidden'] = { ...(extH || {}) }
  const keys = new Set([...Object.keys(curH || {}), ...Object.keys(snapH || {})])
  for (const date of keys) {
    const curRows = (curH || {})[date] || []
    const snapRows = (snapH || {})[date] || []
    const extRows = (extH || {})[date] || []
    if (jsonEq(curRows, snapRows)) { if (extRows.length) out[date] = extRows; else delete out[date]; continue }
    if (jsonEq(extRows, snapRows)) { if (curRows.length) out[date] = curRows; else delete out[date]; continue }
    const snapBySlot = new Map(snapRows.map(row => [row.slotId, row]))
    const extBySlot = new Map(extRows.map(row => [row.slotId, row]))
    const outRows: NonNullable<AppData['focusHistoryHidden']>[string] = []
    const seen = new Set<string>()
    for (const cur of curRows) {
      seen.add(cur.slotId)
      const snap = snapBySlot.get(cur.slotId)
      const ext = extBySlot.get(cur.slotId)
      if (!ext) { if (!snap || !jsonEq(cur, snap)) outRows.push(cur); continue }
      outRows.push(!snap || jsonEq(cur, snap) ? ext : cur)
    }
    for (const ext of extRows) if (!seen.has(ext.slotId)) outRows.push(ext)
    if (outRows.length) out[date] = outRows; else delete out[date]
  }
  return out
}
/** 外部写入合并入口：无未落盘修改时走原整树替换（零开销快路径）；有则按段合并；合并结果与外部全等时不再回写（切断「回声→合并→写→回声」环） */
export function mergeExternalData(ext: AppData): AppData {
  const cur = cache
  if (!cur || !saveTimer) { syncCache(ext); return ext }
  let snap: AppData | null = null
  try { snap = lastPersistedJson ? (JSON.parse(lastPersistedJson) as AppData) : null } catch { snap = null }
  if (!snap) { syncCache(ext); return ext }
  const merged: AppData = {
    ...ext,
    resources: mergeCardArr(cur.resources || [], snap.resources || [], ext.resources || []),
    tasks: mergeCardArr(cur.tasks || [], snap.tasks || [], ext.tasks || []),
    curiosities: mergeCardArr(cur.curiosities || [], snap.curiosities || [], ext.curiosities || []),
    topics: mergeCardArr(cur.topics || [], snap.topics || [], ext.topics || []),
    taskStatuses: mergeByIdArr(cur.taskStatuses || [], snap.taskStatuses || [], ext.taskStatuses || []),
    topicStatuses: mergeByIdArr(cur.topicStatuses || [], snap.topicStatuses || [], ext.topicStatuses || []),
    topicResourceLinks: mergeByIdArr(cur.topicResourceLinks || [], snap.topicResourceLinks || [], ext.topicResourceLinks || []),
    dailyFocus: mergeDailyFocus(cur.dailyFocus, snap.dailyFocus, ext.dailyFocus),
    focusHistoryHidden: mergeFocusHistoryHidden(cur.focusHistoryHidden, snap.focusHistoryHidden, ext.focusHistoryHidden),
    compass: jsonEq(cur.compass, snap.compass) ? ext.compass : cur.compass,
    // R70：数组型实体段改「按 id 并集」；compass（三层嵌套）/ fieldConfig / stats 仍是对象型，
    // 深度合并风险大于收益，保留原判据（单边改动时取改动侧）。
    workspaces: mergeByIdArr(cur.workspaces || [], snap.workspaces || [], ext.workspaces || []),
    categories: mergeCategoryArr(cur.categories || [], snap.categories || [], ext.categories || []),
    // R151：标签树有两个写入面——逐节点增删改（可并集）与整体梳理的整树替换（不可并集）。
    // 替换会给 tagTreeRevision +1，谁号大听谁的；同版本才退回按 id 并集。
    tagTree: mergeTagTree(cur, snap, ext),
    tagTreeRevision: Math.max(cur.tagTreeRevision || 0, ext.tagTreeRevision || 0),
    fieldConfig: jsonEq(cur.fieldConfig, snap.fieldConfig) ? ext.fieldConfig : cur.fieldConfig,
    stats: jsonEq(cur.stats, snap.stats) ? ext.stats : cur.stats,
    curationProjections: mergeByIdArr(cur.curationProjections || [], snap.curationProjections || [], ext.curationProjections || []),
    resourceFolders: mergeByIdArr(cur.resourceFolders || [], snap.resourceFolders || [], ext.resourceFolders || []),
    resourceFolderMirrors: mergeByIdArr(cur.resourceFolderMirrors || [], snap.resourceFolderMirrors || [], ext.resourceFolderMirrors || []),
    /* R166 定案 5：SupportLink 是"无 updatedAt 的实体段"，与 curationProjections 同法按 id 取并集。
       不能走卡片那条 LWW 骨架——它没有 updatedAt 可比，按时间戳合并会把另一端的关联整段冲掉。 */
    supportLinks: mergeByIdArr(cur.supportLinks || [], snap.supportLinks || [], ext.supportLinks || []),
    curioSupportLinks: mergeByIdArr(cur.curioSupportLinks || [], snap.curioSupportLinks || [], ext.curioSupportLinks || []),
    /* V3.7.0：论证节点卡——同为"无 updatedAt 必比"的实体段（新建/改名/排序），按 id 并集。 */
    argCards: mergeByIdArr(cur.argCards || [], snap.argCards || [], ext.argCards || []),
    /* V4.9.0：AI 洞察报告卡按 id 并集（与 argCards 同法）。
       ★这一行与 normalizeAppData 的兜底必须成对存在，回归有负锚钉住。 */
    aiInsights: mergeByIdArr(cur.aiInsights || [], snap.aiInsights || [], ext.aiInsights || [])
  }
  normalizeTaskStatusDomain(merged)
  // 合并结果与外部全等 = 本页没有需要保全的改动（例如自有写入的回声）→ 只同步不回写，杜绝写环
  if (jsonEq(merged, ext)) { syncCache(ext); return ext }
  cache = merged
  dataVersion++
  // 存储镜像仍指向 storage 实际内容（ext）——本页未落盘改动在后续外部事件到达时保持「脏」判定
  markStorageMirror(ext)
  rebuildEventSnapshot(merged)
  saveData()
  return merged
}

// ============ R128-A1 · 跨上下文同步统一接线 ============
/**
 * 外部写入的唯一消费点。注册一次即覆盖 newtab / popup / content / options 全上下文：
 *  - 数据键：非本页写入 → mergeExternalData（本页无未落盘改动时整树替换）→ 通知订阅者；
 *  - UI 键：逐键合并（见 mergeExternalUIPrefs）。
 * 此前该链路只在新标签页 store 内手工注册，其余上下文的「读—改—整树写」没有任何合并保护。
 */
let syncAttached = false
export function attachStorageSync(): void {
  if (syncAttached) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged || !chromeStore()) return
  syncAttached = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    const dch = changes[STORAGE_KEY]
    if (dch) {
      const ext = dch.newValue as AppData | undefined
      // 键被删除（清库/重置）时 newValue 为 undefined：保持既有语义，不触发合并
      /* ★R175：真回声 = 「像自己的写入」且「写的人换了戳」。
         只判 `isSelfWrite(ext)` 不够——外部整树回写会复制走上一枚 `__wid`，
         于是外部那处改动被当成自己的回声静默丢弃（症状：数据写进库了但界面不更新，随机 flaky）。
         `isStampReused(dch)` 看的是「变更前后写戳相同」⇒ 写的人没换戳 ⇒ 判外部。 */
      if (ext && !(isSelfWrite(ext) && !isStampReused(dch))) {
        try { mergeExternalData(ext) } catch { /* 合并失败保持本页树，下次写入仍按本页为准 */ }
        if (cache) listeners.forEach((fn) => fn(cache!))
      }
    }
    const uch = changes[UI_KEY]
    if (uch) mergeExternalUIPrefs(uch.newValue as UIPrefs | undefined)
    // R160（P5）：外部上下文写入事件日志时刷新内存缓存（本地有待写事件则不覆盖）
    const ech = changes[EVENT_LOG_KEY]
    if (ech) initEventLog(ech.newValue)
  })
}

// ============ UI 偏好 ============

let uiCache: UIPrefs | null = null
/**
 * R128-A1：本上下文对某键的最后一次写入值（JSON 串）。
 * saveUIPrefs 是整对象覆盖写，多上下文各持一份 uiCache → A 改主题、B 改列数时，
 * B 的整对象写会把 A 的主题回退成 B 内存里的旧值。策略：外部事件里**只接受本上下文没写过的键**，
 * 我方写过的键在外部确认收到之前保持本地值；外部值一旦等于我方值即解除保护（回声落地），此后跟随外部。
 */
const uiSelfWritten = new Map<string, string>()

function mergeExternalUIPrefs(ext: UIPrefs | undefined): void {
  if (!uiCache || !ext || typeof ext !== 'object') return
  const next = { ...uiCache } as Record<string, unknown>
  const src = ext as unknown as Record<string, unknown>
  let changed = false
  for (const k of Object.keys(src)) {
    const extJson = JSON.stringify(src[k])
    const mine = uiSelfWritten.get(k)
    if (mine !== undefined) {
      if (mine === extJson) uiSelfWritten.delete(k)
      continue
    }
    if (extJson !== JSON.stringify(next[k])) { next[k] = src[k]; changed = true }
  }
  if (changed) {
    uiCache = next as unknown as UIPrefs
  }
}

export async function loadUIPrefs(prefetchedUI?: unknown): Promise<UIPrefs> {
  if (uiCache) return uiCache
  const cs = chromeStore()
  const defaults: UIPrefs = {
    theme: 'raycast',
    viewMode: 'card',
    tcSplitRatio: 50,
    wsSwitchMod: 'alt'
  }
  if (!cs) {
    uiCache = defaults
    return uiCache
  }
  // R160（P6）：允许调用方传入已取回的 UI 偏好（boot 批量读），省一次往返
  const uiRaw = prefetchedUI !== undefined ? prefetchedUI : (await cs.get([UI_KEY]))[UI_KEY]
  uiCache = { ...defaults, ...(uiRaw as UIPrefs | undefined) }
  // O18：旧默认 ctrl 迁移为 alt
  if (uiCache.wsSwitchMod === 'ctrl') { uiCache.wsSwitchMod = 'alt'; saveUIPrefs({ wsSwitchMod: 'alt' }) }
  // V5.1.0：主题收敛为双主题（光速黑 raycast / 纸墨白 notion）。
  // 旧 apple/oppo → 纸墨白；旧 green/night/linear → 光速黑；旧 auto 按系统明暗映射。
  if (uiCache.theme === 'auto') {
    uiCache.theme = resolveTheme('auto')
    saveUIPrefs({ theme: uiCache.theme })
  } else if (uiCache.theme === 'apple' || uiCache.theme === 'oppo') {
    uiCache.theme = 'notion'
    saveUIPrefs({ theme: 'notion' })
  } else if (uiCache.theme === 'green' || uiCache.theme === 'night' || uiCache.theme === 'linear') {
    uiCache.theme = 'raycast'
    saveUIPrefs({ theme: 'raycast' })
  }
  // R126（诉求 5）：应用全局默认冷却天数（缺省 30）
  setCoolingDefaultDays(uiCache.coolingDaysDefault ?? 30)
  return uiCache
}

export function getUIPrefs(): UIPrefs {
  if (!uiCache) throw new Error('UI prefs not loaded.')
  return uiCache
}

export function saveUIPrefs(patch: Partial<UIPrefs>): void {
  if (!uiCache) return
  const current = uiCache as unknown as Record<string, unknown>
  const changed = Object.keys(patch).some((key) => {
    const nextValue = (patch as Record<string, unknown>)[key]
    try { return JSON.stringify(current[key]) !== JSON.stringify(nextValue) } catch { return true }
  })
  if (!changed) return
  uiCache = { ...uiCache, ...patch }
  // R128-A1：记下我方写过的键与值，供 mergeExternalUIPrefs 判定「哪些键不许被外部旧值回退」
  for (const k of Object.keys(patch)) {
    try { uiSelfWritten.set(k, JSON.stringify((uiCache as unknown as Record<string, unknown>)[k])) } catch { /* 不可序列化值不保护 */ }
  }
  chromeStore()?.set({ [UI_KEY]: uiCache })
}
