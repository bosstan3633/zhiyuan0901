/**
 * V4.7.9（T5）：云同步快照脱敏、记录清单、差异对比与回执构造（自 sync.ts 拆出）
 */
import type { AppData, UIPrefs, AssetMeta } from '@/shared/models'
import type { CardEvent } from '@/shared/utils/eventLog'
import { fallbackHash, stableStringify } from './digest'
import type {
  CloudSyncDirection,
  CloudSyncReceipt,
  CloudSyncReceiptRow,
  CloudSyncTrigger,
  SnapshotState,
  SyncManifest,
  SyncManifestCounts,
  SyncManifestDiff,
  SyncManifestDiffRow,
  SyncManifestRecord,
  SyncManifestRecordType,
} from './syncTypes'

const SAFE_CURATION_UPLOAD_STATES = new Set(['local', 'pending', 'synced', 'failed'])

function preserveDailyFocus(source: AppData['dailyFocus'] | undefined): AppData['dailyFocus'] {
  const out: AppData['dailyFocus'] = {}
  for (const [date, slots] of Object.entries(source || {})) {
    out[date] = (slots || []).map(slot => ({ ...slot }))
  }
  return out
}

/** 脱敏：普通卡附件只保留索引；L1 论点卡与 L2–L4 分类附件额外保留云对象元数据。今日三件事等主数据字段原样保留。 */
export function sanitizeSnapshot(data: AppData, ui: UIPrefs | null, eventLog: CardEvent[]): SnapshotState {
  const d = JSON.parse(JSON.stringify(data)) as AppData & Record<string, unknown>
  delete d.airtableSync
  delete d.airtableMap
  delete (d as Record<string, unknown>).__wid
  delete (d as Record<string, unknown>).__cloud
  Object.assign(d, {
    dailyFocus: preserveDailyFocus(d.dailyFocus),
    focusHistoryHidden: d.focusHistoryHidden,
    focusAutoDate: d.focusAutoDate,
    focusMutedDate: d.focusMutedDate,
  })
  const safeAsset = (a: AssetMeta): AssetMeta => ({
    id: a.id,
    kind: a.kind,
    name: a.name,
    size: a.size,
    mime: a.mime,
    createdAt: a.createdAt,
  })
  const curationAsset = (asset: AssetMeta): AssetMeta => ({
    id: asset.id,
    kind: asset.kind,
    name: asset.name,
    size: asset.size,
    mime: asset.mime,
    createdAt: asset.createdAt,
    storagePath: asset.storagePath,
    uploadState: SAFE_CURATION_UPLOAD_STATES.has(asset.uploadState || '') ? asset.uploadState : 'local',
    checksum: asset.checksum,
    uploadedAt: asset.uploadedAt,
    lastError: asset.lastError,
    retryCount: asset.retryCount,
  })
  const stripAssets = (cards?: { assets?: AssetMeta[] }[]) => {
    for (const c of cards || []) if (c && c.assets && c.assets.length) c.assets = c.assets.map(safeAsset)
  }
  stripAssets(d.tasks); stripAssets(d.curiosities); stripAssets(d.topics)
  if (d.argCards) stripAssets(d.argCards as unknown as { assets?: AssetMeta[] }[])
  for (const resource of d.resources || []) {
    if (!resource.assets?.length) continue
    resource.assets = resource.assets.map(resource.isThesis ? curationAsset : safeAsset)
  }
  for (const category of d.categories || []) {
    if (!category.assets?.length) continue
    category.assets = category.assets.map(curationAsset)
  }
  for (const link of d.supportLinks || []) {
    if (!link.snapshot?.assets?.length) continue
    link.snapshot.assets = link.snapshot.assets.map(safeAsset)
  }
  for (const link of d.topicResourceLinks || []) {
    if (!link.snapshot?.assets?.length) continue
    link.snapshot.assets = link.snapshot.assets.map(safeAsset)
  }
  for (const projection of d.curationProjections || []) {
    if (!projection.snapshot?.assets?.length) continue
    projection.snapshot.assets = projection.snapshot.assets.map(safeAsset)
  }
  for (const mirror of d.resourceFolderMirrors || []) {
    if (!mirror.snapshot?.assets?.length) continue
    mirror.snapshot.assets = mirror.snapshot.assets.map(safeAsset)
  }
  const safeUi = ui ? JSON.parse(JSON.stringify(ui)) as UIPrefs : null
  if (safeUi) {
    delete (safeUi as unknown as Record<string, unknown>).__cloud
    delete (safeUi as unknown as Record<string, unknown>).__wid
  }
  return { data: d, ui: safeUi, eventLog: [...eventLog] }
}

/**
 * V5.0.0 云同步作用域投影：
 * 仅同步「资源卡（含常用夹、标签树、资源字段）」与「策展台（含节点树、论证卡、镜像投射、节点附件）」；
 * 其他已退役模块（方向台/任务/好奇心/选题/今日三件事/AI洞察/日程安排）统一置空，
 * 不拉入 V5 本地、不参与指纹/清单/冲突检测。
 */
export function projectV5CloudData(raw: AppData): AppData {
  const d = JSON.parse(JSON.stringify(raw)) as AppData & Record<string, unknown>
  d.version = 2
  d.workspaces = Array.isArray(d.workspaces) ? d.workspaces : []
  d.categories = Array.isArray(d.categories) ? d.categories : []
  d.resources = Array.isArray(d.resources) ? d.resources : []
  d.argCards = Array.isArray(d.argCards) ? d.argCards : []
  d.curationProjections = Array.isArray(d.curationProjections) ? d.curationProjections : []
  d.resourceFolders = Array.isArray(d.resourceFolders) ? d.resourceFolders : []
  d.resourceFolderMirrors = Array.isArray(d.resourceFolderMirrors) ? d.resourceFolderMirrors : []
  d.tagTree = Array.isArray(d.tagTree) ? d.tagTree : []
  d.fieldConfig = {
    resource: Array.isArray(d.fieldConfig?.resource) ? d.fieldConfig.resource : [],
    argument: Array.isArray(d.fieldConfig?.argument) ? d.fieldConfig.argument : [],
    curiosity: Array.isArray(d.fieldConfig?.curiosity) ? d.fieldConfig.curiosity : [],
    task: [],
    topic: [],
  }
  // V5.1.0：保留资源卡、好奇心卡与策展台，其余退役模块统一置空不同步
  d.curiosities = Array.isArray(d.curiosities) ? d.curiosities : []
  d.curioSupportLinks = Array.isArray(d.curioSupportLinks) ? d.curioSupportLinks : []
  d.compass = {
    vision: { content: '', updatedAt: 0 },
    mission: { content: '', updatedAt: 0 },
    directions: [],
  }
  d.tasks = []
  d.topics = []
  d.topicStatuses = []
  d.taskStatuses = []
  d.topicResourceLinks = []
  d.supportLinks = []
  d.dailyFocus = {}
  d.aiInsights = []
  d.planScheduleEvents = []
  delete d.focusHistoryHidden
  delete d.focusAutoDate
  delete d.focusMutedDate
  delete d.focusTaskStatusRepairVersion
  delete d.projBackfillFixed
  delete d.subtasksFoldedAt
  return d
}

/**
 * 上传写回云端时，把 V5 作用域（资源卡 + 好奇心卡 + 策展台）覆盖到原有云端快照上，
 * 同时原样保留云端既有的其他 V4.x 历史字段（如方向台/任务/选题），防止覆盖丢失。
 */
export function mergeV5IntoRawRemote(
  v5Candidate: SnapshotState,
  rawRemote: SnapshotState | null,
): SnapshotState {
  if (!rawRemote?.data || rawRemote.data.version !== 2) return v5Candidate
  const base = JSON.parse(JSON.stringify(rawRemote.data)) as AppData & Record<string, unknown>
  const src = v5Candidate.data
  base.version = 2
  base.workspaces = src.workspaces || []
  base.categories = src.categories || []
  base.resources = src.resources || []
  base.curiosities = src.curiosities || []
  base.curioSupportLinks = src.curioSupportLinks || []
  base.argCards = src.argCards || []
  base.curationProjections = src.curationProjections || []
  base.resourceFolders = src.resourceFolders || []
  base.resourceFolderMirrors = src.resourceFolderMirrors || []
  base.tagTree = src.tagTree || []
  if (src.tagTreeRevision !== undefined) base.tagTreeRevision = src.tagTreeRevision
  base.fieldConfig = {
    ...(base.fieldConfig || { resource: [], task: [], curiosity: [], topic: [], argument: [] }),
    resource: src.fieldConfig?.resource || [],
    argument: src.fieldConfig?.argument || [],
    curiosity: src.fieldConfig?.curiosity || [],
  }
  if (src.hubMigratedAt !== undefined) base.hubMigratedAt = src.hubMigratedAt
  if (src.hubMergedAt !== undefined) base.hubMergedAt = src.hubMergedAt
  if (src.hotStatsSplitAt !== undefined) base.hotStatsSplitAt = src.hotStatsSplitAt
  return {
    data: base,
    ui: null,
    eventLog: v5Candidate.eventLog,
  }
}

/**
 * 云快照只承载 V5 作用域业务数据（资源卡 + 策展台）。
 * UIPrefs 永远留在本机；V4.x 其他退役模块不参与指纹、清单、冲突、合并或本地恢复。
 */
export function sanitizeCloudSnapshot(snapshot: SnapshotState): SnapshotState {
  const clean = sanitizeSnapshot(snapshot.data, null, snapshot.eventLog)
  return { data: projectV5CloudData(clean.data), ui: null, eventLog: clean.eventLog }
}

const MANIFEST_FIELDS: Partial<Record<SyncManifestRecordType, readonly string[]>> = {
  resource: ['title', 'description', 'usageScenario', 'tags', 'linkType', 'link', 'linkSlots', 'workspaceId', 'categoryId', 'sourceType', 'pinned', 'starred', 'lifecycleArchived', 'customFields'],
  task: ['title', 'description', 'tags', 'projectId', 'metricId', 'statusId', 'status', 'statusBeforeDone', 'priority', 'dueDate', 'estimatedMinutes', 'link', 'completedAt', 'subtasks', 'pinned', 'starred', 'customFields'],
  curiosity: ['question', 'description', 'tags', 'sourceUrl', 'sourceTitle', 'status', 'pinned', 'starred', 'customFields'],
  topic: ['title', 'description', 'tags', 'projectId', 'metricId', 'statusId', 'dueDate', 'link', 'linkType', 'sourceType', 'completedAt', 'pinned', 'starred', 'customFields'],
  topicStatus: ['name', 'color', 'order', 'terminal'],
  taskStatus: ['name', 'color', 'order', 'bucket', 'terminal'],
  topicResourceLink: ['topicId', 'resourceId', 'from', 'why', 'createdAt', 'snapshot'],
  planScheduleEvent: ['cardId', 'cardKind', 'at', 'date', 'fromDate', 'source', 'removedAt'],
  argument: ['title', 'content', 'workspaceId', 'order', 'linkedResourceIds', 'assets'],
  /* V4.9.0：洞察卡的字段级 digest。漏了这一行，冲突粒度会从「逐字段」退化成「整条」。 */
  aiInsight: ['title', 'summary', 'reportType', 'scopeKey', 'scopeLabel', 'sections', 'sources', 'coverage', 'templateVersion', 'generatedAt', 'userNote', 'tags', 'customFields'],
  workspace: ['name', 'icon', 'color', 'coverTheme', 'desc', 'order', 'archived', 'kind', 'hidden'],
  category: ['workspaceId', 'name', 'parentId', 'order', 'icon', 'color', 'desc', 'assets', 'linkedTopicIds'],
  direction: ['name', 'term', 'content', 'reason', 'order', 'calibratedAt', 'archivedAt', 'vision', 'mission'],
  project: ['name', 'goalId', 'status', 'endDate', 'nextStep', 'order', 'content'],
  metric: ['title', 'target', 'acceptance', 'taskIds', 'topicIds', 'order'],
  supportLink: ['taskId', 'subId', 'resourceId', 'from', 'why', 'createdAt', 'snapshot'],
  curationProjection: ['kind', 'wsId', 'catId', 'cardId', 'targetWsId', 'targetCatId', 'curOrder', 'displayName', 'addedAt', 'snapshot'],
  resourceFolder: ['name', 'pinned', 'order', 'createdAt', 'updatedAt', 'deletedAt'],
  resourceFolderMirror: ['folderId', 'resourceId', 'order', 'addedAt', 'snapshot'],
  tag: ['name', 'definition'],
  activity: ['type', 'entityType', 'entityId', 'timestamp', 'detail'],
  stats: ['weekly', 'lastReuse', 'lastVisits', 'wrr'],
  fieldConfig: ['resource', 'task', 'curiosity', 'topic', 'argument'],
  attachment: ['name', 'kind', 'size', 'mime', 'storagePath', 'checksum', 'uploadState', 'uploadedAt', 'lastError', 'retryCount'],
  event: ['ts', 'action', 'kind', 'title', 'cardId', 'deviceId', 'to'],
  preference: ['theme', 'layout', 'sortPrefs', 'cardCols', 'capturePref'],
  dailyFocus: [],
}

function fieldDigests(type: SyncManifestRecordType, raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const source = raw as Record<string, unknown>
  const keys = MANIFEST_FIELDS[type] || []
  const out: Record<string, string> = {}
  for (const key of keys) {
    if (!(key in source)) continue
    const value = source[key]
    if (value === undefined) continue
    out[key] = fallbackHash(stableStringify(value))
  }
  return Object.keys(out).length ? out : undefined
}

function manifestRecord(
  type: SyncManifestRecordType,
  id: string,
  title: string,
  raw: unknown,
  updatedAt?: number,
  deleted?: boolean,
  meta?: Record<string, string | number | boolean>,
): SyncManifestRecord {
  const fields = fieldDigests(type, raw)
  return {
    key: `${type}:${id}`,
    type,
    id,
    title: String(title || '未命名').slice(0, 180),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : undefined,
    deleted: deleted || undefined,
    digest: fallbackHash(stableStringify(raw)),
    ...(fields ? { fields } : {}),
    ...(meta ? { meta } : {}),
  }
}

/** 构建记录级同步明细：只保留摘要和稳定指纹，不保存第二份完整业务快照。 */
export function buildSyncManifest(snapshot: SnapshotState, revision: number, fingerprint = ''): SyncManifest {
  const clean = sanitizeCloudSnapshot(snapshot)
  const data = clean.data
  const records: SyncManifestRecord[] = []
  const counts: SyncManifestCounts = {
    workspaces: 0, categories: 0, resources: 0, tasks: 0, curiosities: 0, topics: 0,
    topicStatuses: 0, taskStatuses: 0, topicResourceLinks: 0, arguments: 0, aiInsights: 0,
    directions: 0, projects: 0, metrics: 0, dailyFocus: 0, supportLinks: 0,
    curationProjections: 0, resourceFolders: 0, resourceFolderMirrors: 0, planScheduleEvents: 0,
    tags: 0, activities: 0, events: clean.eventLog.length,
    preferences: clean.ui ? 1 : 0, businessTotal: 0, attachments: 0,
    pendingAttachments: 0, failedAttachments: 0,
  }
  const add = (record: SyncManifestRecord) => records.push(record)
  const ownerLabel = (owner: { title?: string; name?: string; question?: string }) =>
    owner.title || owner.name || owner.question || '未命名记录'
  const collectAssets = (owners: Array<{
    id?: string
    title?: string
    name?: string
    question?: string
    assets?: AssetMeta[]
  }>) => {
    for (const owner of owners) {
      for (const asset of owner.assets || []) {
        counts.attachments += 1
        if (asset.uploadState === 'pending' || asset.uploadState === 'local') counts.pendingAttachments += 1
        if (asset.uploadState === 'failed') counts.failedAttachments += 1
        add(manifestRecord(
          'attachment',
          asset.id,
          `${ownerLabel(owner)} · ${asset.name}`,
          asset,
          asset.uploadedAt || asset.createdAt,
          false,
          {
            ownerId: owner.id || '',
            ownerTitle: ownerLabel(owner).slice(0, 120),
            uploadState: asset.uploadState || 'local',
          },
        ))
      }
    }
  }

  for (const workspace of data.workspaces || []) {
    counts.workspaces += 1
    add(manifestRecord('workspace', workspace.id, workspace.name, workspace, workspace.lastCalledAt))
  }
  for (const category of data.categories || []) {
    counts.categories += 1
    add(manifestRecord('category', category.id, category.name, category, undefined, !!category.deletedAt))
  }
  for (const card of data.resources || []) {
    counts.resources += 1
    add(manifestRecord('resource', card.id, card.title, card, card.updatedAt, !!card.deletedAt))
  }
  for (const card of data.tasks || []) {
    counts.tasks += 1
    add(manifestRecord('task', card.id, card.title, card, card.updatedAt, !!card.deletedAt))
  }
  for (const card of data.curiosities || []) {
    counts.curiosities += 1
    add(manifestRecord('curiosity', card.id, card.question, card, card.updatedAt, !!card.deletedAt))
  }
  for (const card of data.topics || []) {
    counts.topics += 1
    add(manifestRecord('topic', card.id, card.title, card, card.updatedAt, !!card.deletedAt))
  }
  for (const status of data.topicStatuses || []) {
    counts.topicStatuses += 1
    add(manifestRecord('topicStatus', status.id, status.name, status))
  }
  for (const status of data.taskStatuses || []) {
    counts.taskStatuses += 1
    add(manifestRecord('taskStatus', status.id, status.name, status))
  }
  for (const card of data.argCards || []) {
    counts.arguments += 1
    add(manifestRecord('argument', card.id, card.title, card, card.updatedAt, !!card.deletedAt))
  }
  /* V4.9.0：AI 洞察报告卡。**不进 collectAssets** —— 洞察卡不带附件（只存结构化正文 + 出处链接）。 */
  for (const card of data.aiInsights || []) {
    counts.aiInsights += 1
    add(manifestRecord('aiInsight', card.id, card.title, card, card.updatedAt, !!card.deletedAt))
  }
  for (const direction of data.compass?.directions || []) {
    counts.directions += 1
    add(manifestRecord('direction', direction.id, direction.name, direction, direction.calibratedAt))
    for (const project of direction.projects || []) {
      counts.projects += 1
      add(manifestRecord('project', project.id, project.name, project, undefined, project.status === 'archived'))
      for (const metric of project.metrics || []) {
        counts.metrics += 1
        add(manifestRecord('metric', metric.id, metric.title, metric))
      }
    }
  }
  for (const [date, slots] of Object.entries(data.dailyFocus || {})) {
    counts.dailyFocus += 1
    add(manifestRecord('dailyFocus', date, `今日三件事 · ${date}`, slots))
  }
  for (const link of data.supportLinks || []) {
    counts.supportLinks += 1
    add(manifestRecord('supportLink', link.id, '任务 → 资源关联', link, link.createdAt))
  }
  for (const link of data.topicResourceLinks || []) {
    counts.topicResourceLinks += 1
    add(manifestRecord('topicResourceLink', link.id, '选题 → 资源关联', link, link.createdAt))
  }
  for (const event of data.planScheduleEvents || []) {
    counts.planScheduleEvents += 1
    add(manifestRecord(
      'planScheduleEvent',
      event.id,
      `计划安排 · ${event.date}`,
      event,
      event.at,
      false,
      { cardId: event.cardId, cardKind: event.cardKind, source: event.source },
    ))
  }
  for (const projection of data.curationProjections || []) {
    counts.curationProjections += 1
    add(manifestRecord(
      'curationProjection',
      projection.id,
      `策展节点 → 资源 · ${projection.cardId || projection.catId || projection.wsId}`,
      projection,
      projection.addedAt,
    ))
  }
  const folderNames = new Map<string, string>()
  for (const folder of data.resourceFolders || []) {
    counts.resourceFolders += 1
    folderNames.set(folder.id, folder.name)
    add(manifestRecord('resourceFolder', folder.id, folder.name, folder, folder.updatedAt, !!folder.deletedAt))
  }
  const resourcesById = new Map((data.resources || []).map(resource => [resource.id, resource]))
  for (const mirror of data.resourceFolderMirrors || []) {
    counts.resourceFolderMirrors += 1
    const folderName = folderNames.get(mirror.folderId) || '常用夹'
    const cardTitle = mirror.snapshot?.title || resourcesById.get(mirror.resourceId)?.title || mirror.resourceId
    add(manifestRecord(
      'resourceFolderMirror',
      mirror.id,
      `${folderName} → ${cardTitle}`,
      mirror,
      mirror.addedAt,
    ))
  }
  const collectTags = (tags: typeof data.tagTree) => {
    for (const tag of tags || []) {
      counts.tags += 1
      add(manifestRecord('tag', tag.id, tag.name, tag))
      collectTags(tag.children || [])
    }
  }
  collectTags(data.tagTree || [])
  for (const activity of data.activityLogs || []) {
    counts.activities += 1
    add(manifestRecord('activity', activity.id, activity.detail || activity.type, activity, activity.timestamp))
  }
  add(manifestRecord('stats', 'stats', '使用统计', data.stats))
  add(manifestRecord('fieldConfig', 'fields', '卡片字段配置', data.fieldConfig))
  if (data.compass) {
    add(manifestRecord('direction', 'compass-mission', '愿景与使命', data.compass, data.compass.vision?.updatedAt))
  }
  clean.eventLog.forEach((event, index) => {
    add(manifestRecord(
      'event',
      event.id || `${event.ts}-${index}`,
      `${event.title || event.cardId} · ${event.action}`,
      event,
      event.ts,
      false,
      {
        action: event.action,
        cardKind: event.kind,
        cardId: event.cardId || '',
        deviceId: event.deviceId || 'legacy',
        ...(event.to ? { to: event.to } : {}),
      },
    ))
  })
  if (clean.ui) add(manifestRecord('preference', 'ui', '界面与偏好', clean.ui))

  collectAssets(data.resources || [])
  collectAssets(data.categories || [])
  collectAssets(data.tasks || [])
  collectAssets(data.curiosities || [])
  collectAssets(data.topics || [])
  collectAssets(data.argCards || [])
  counts.businessTotal = counts.workspaces + counts.categories + counts.resources + counts.tasks
    + counts.curiosities + counts.topics + counts.topicStatuses + counts.taskStatuses + counts.topicResourceLinks
    + counts.arguments + counts.aiInsights + counts.directions + counts.projects + counts.metrics
    + counts.dailyFocus + counts.supportLinks + counts.curationProjections
    + counts.resourceFolders + counts.resourceFolderMirrors + counts.tags
    + counts.activities

  return {
    revision,
    fingerprint: fingerprint || fallbackHash(stableStringify(clean)),
    capturedAt: Date.now(),
    records,
    counts,
  }
}

export function diffSyncManifests(local: SyncManifest | null, remote: SyncManifest | null): SyncManifestDiff {
  const localByKey = new Map((local?.records || []).map(row => [row.key, row]))
  const remoteByKey = new Map((remote?.records || []).map(row => [row.key, row]))
  const added: SyncManifestDiffRow[] = []
  const removed: SyncManifestDiffRow[] = []
  const changed: SyncManifestDiffRow[] = []
  for (const [key, row] of remoteByKey) {
    const before = localByKey.get(key)
    if (!before) {
      added.push({
        key, type: row.type, id: row.id, title: row.title, status: 'added',
        updatedAt: row.updatedAt, deleted: row.deleted, digest: row.digest,
      })
    } else if (before.digest !== row.digest) {
      const beforeFields = before.fields || {}
      const afterFields = row.fields || {}
      const fields = [...new Set([...Object.keys(beforeFields), ...Object.keys(afterFields)])]
        .filter(field => beforeFields[field] !== afterFields[field])
        .sort()
      changed.push({
        key, type: row.type, id: row.id, title: row.title, status: 'changed',
        updatedAt: row.updatedAt, deleted: row.deleted, digest: row.digest,
        ...(fields.length ? { fields } : {}),
      })
    }
  }
  for (const [key, row] of localByKey) {
    if (!remoteByKey.has(key)) {
      removed.push({
        key, type: row.type, id: row.id, title: row.title, status: 'removed',
        updatedAt: row.updatedAt, deleted: row.deleted, digest: row.digest,
      })
    }
  }
  return { local, remote, added, removed, changed }
}

/** 统一的界面消费顺序：新增、修改、删除；组件再按时间排序。 */
export function syncDiffRows(diff: SyncManifestDiff): SyncManifestDiffRow[] {
  return [...diff.added, ...diff.changed, ...diff.removed]
}

const RECEIPT_ID_PREFIX = 'sync'

export function buildSyncReceipt(input: {
  before: SyncManifest | null
  after: SyncManifest | null
  direction: CloudSyncDirection
  trigger: CloudSyncTrigger
  fromRevision: number
  toRevision: number
}): CloudSyncReceipt {
  const diff = diffSyncManifests(input.before, input.after)
  const rows: CloudSyncReceiptRow[] = [...diff.added, ...diff.changed, ...diff.removed]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.key.localeCompare(b.key))
  return {
    id: `${RECEIPT_ID_PREFIX}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    direction: input.direction,
    trigger: input.trigger,
    fromRevision: input.fromRevision,
    toRevision: input.toRevision,
    added: diff.added.length,
    changed: diff.changed.length,
    removed: diff.removed.length,
    rows,
  }
}

/** 对干净快照做内容指纹；只排除附件本体/凭据等不进云内容，不依赖 revision。 */
export async function fingerprintSnapshot(snapshot: SnapshotState): Promise<string> {
  const clean = sanitizeCloudSnapshot(snapshot)
  const input = stableStringify(clean.data)
  try {
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
      return `sha256:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
    }
  } catch { /* 降级到确定性哈希 */ }
  return fallbackHash(input)
}
