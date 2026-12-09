import type { AppData } from '@/shared/models'
import type { MergeConflict } from './threeWayMerge'
import { syncFieldLabel, syncTypeLabel } from './syncDisplay'

export interface ConflictLookupTable {
  tasks?: Record<string, string>
  resources?: Record<string, string>
  curiosities?: Record<string, string>
  topics?: Record<string, string>
  arguments?: Record<string, string>
  /** V4.9.0：AI 洞察卡标题查表（冲突列表要显示可读标题，不显示 id）。 */
  aiInsights?: Record<string, string>
  projects?: Record<string, string>
  metrics?: Record<string, string>
  directions?: Record<string, string>
  workspaces?: Record<string, string>
  categories?: Record<string, string>
  resourceFolders?: Record<string, string>
  taskStatuses?: Record<string, string>
  topicStatuses?: Record<string, string>
  tags?: Record<string, string>
  subtasks?: Record<string, string>
  subtasksById?: Record<string, string>
  focusSlots?: Record<string, string>
  projectParents?: Record<string, string>
  metricParents?: Record<string, string>
  categoryParents?: Record<string, string>
}

export interface ConflictDisplayValue {
  text: string
  empty: boolean
  missing: boolean
  raw: unknown
}

export interface ConflictTechnicalDetails {
  conflictId: string
  recordId: string
  fieldPath: string
  technicalPath: string
  recordPath: string
  raw: {
    base: unknown
    local: unknown
    remote: unknown
    baseMissing: boolean
    localMissing: boolean
    remoteMissing: boolean
  }
}

export interface ConflictDisplayRow {
  id: string
  fieldLabel: string
  fieldPathLabel: string
  kindLabel: string
  base: ConflictDisplayValue
  local: ConflictDisplayValue
  remote: ConflictDisplayValue
  technical: ConflictTechnicalDetails
}

export interface ConflictDisplayRecord {
  key: string
  type: MergeConflict['type']
  typeLabel: string
  recordLabel: string
  contextLabel: string
  rows: ConflictDisplayRow[]
}

export interface ConflictDisplayModel {
  records: ConflictDisplayRecord[]
  totalRecords: number
  totalFields: number
}

const RAW_ID_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[0-9a-f]{16,})$/i
const RAW_ID_IN_TEXT_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i
const RELATION_TYPES = new Set<MergeConflict['type']>([
  'supportLink',
  'topicResourceLink',
  'curationProjection',
  'resourceFolderMirror',
])

const REFERENCE_KINDS: Record<string, keyof ConflictLookupTable> = {
  taskId: 'tasks',
  resourceId: 'resources',
  curioId: 'curiosities',
  topicId: 'topics',
  projectId: 'projects',
  metricId: 'metrics',
  goalId: 'directions',
  workspaceId: 'workspaces',
  targetWsId: 'workspaces',
  categoryId: 'categories',
  catId: 'categories',
  targetCatId: 'categories',
  folderId: 'resourceFolders',
  cardId: 'tasks',
  entityId: 'tasks',
  parentId: 'categories',
  subId: 'subtasksById',
}

const DATE_FIELDS = new Set([
  'dueDate',
  'startDate',
  'endDate',
  'copiedFrom',
  'date',
  'fromDate',
])

const LABEL_ENUMS: Record<string, Record<string, string>> = {
  status: {
    todo: '待开始',
    doing: '进行中',
    done: '已完成',
    shelf: '已搁置',
    active: '进行中',
    paused: '已暂停',
    archived: '已归档',
  },
  bucket: {
    todo: '待开始',
    doing: '进行中',
    done: '已完成',
  },
  priority: {
    high: '高',
    medium: '中',
    low: '低',
  },
  sourceType: {
    task: '任务卡',
    topic: '选题卡',
    resource: '资源卡',
    curiosity: '好奇心卡',
    text: '自由文本',
    official: '官方',
    academic: '学术',
    media: '媒体',
    personal: '个人',
    'ai-tool': 'AI 工具',
    'own-work': '自己的作品',
  },
  linkType: {
    url: '网页链接',
    file: '本地文件',
    obsidian: 'Obsidian',
  },
  from: {
    ai: 'AI 关联',
    manual: '手动关联',
  },
  kind: {
    resource: '资源卡',
    task: '任务卡',
    curiosity: '好奇心卡',
    topic: '选题卡',
    argument: '策展节点',
    card: '卡片',
    image: '图片',
    html: '网页文件',
    pdf: 'PDF',
  },
  cardKind: {
    task: '任务卡',
    topic: '选题卡',
    curiosity: '好奇心卡',
  },
  source: {
    detail: '详情页',
    calendar: '日历',
    focus: '今日重点',
    quick: '快捷菜单',
    'ai-adopt': 'AI 采纳',
    import: '导入',
  },
  uploadState: {
    local: '仅本机',
    pending: '等待上传',
    synced: '已同步',
    failed: '上传失败',
  },
}

function labelsFromRows(rows: Array<{ id?: string; title?: string; name?: string; question?: string; text?: string }> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of rows || []) {
    if (!row?.id) continue
    out[row.id] = row.title || row.name || row.question || row.text || ''
  }
  return out
}

function nestedLabels(rows: Array<{ id?: string; children?: unknown[]; title?: string; name?: string; question?: string; text?: string }> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (nodes: Array<Record<string, unknown>> | undefined) => {
    for (const node of nodes || []) {
      if (typeof node.id === 'string') {
        out[node.id] = String(node.title || node.name || node.question || node.text || '')
      }
      if (Array.isArray(node.children)) walk(node.children as Array<Record<string, unknown>>)
    }
  }
  walk(rows as unknown as Array<Record<string, unknown>>)
  return out
}

export function buildConflictLookup(data?: AppData | null): ConflictLookupTable {
  if (!data) return {}
  const lookup: ConflictLookupTable = {
    tasks: labelsFromRows(data.tasks),
    resources: labelsFromRows(data.resources),
    curiosities: labelsFromRows(data.curiosities),
    topics: labelsFromRows(data.topics),
    arguments: labelsFromRows(data.argCards),
    aiInsights: labelsFromRows(data.aiInsights),
    directions: labelsFromRows(data.compass?.directions),
    workspaces: labelsFromRows(data.workspaces),
    categories: labelsFromRows(data.categories),
    resourceFolders: labelsFromRows(data.resourceFolders),
    taskStatuses: labelsFromRows(data.taskStatuses),
    topicStatuses: labelsFromRows(data.topicStatuses),
    tags: nestedLabels(data.tagTree),
    projectParents: {},
    metricParents: {},
    categoryParents: {},
  }

  const projects: Record<string, string> = {}
  const metrics: Record<string, string> = {}
  for (const direction of data.compass?.directions || []) {
    for (const project of direction.projects || []) {
      projects[project.id] = project.name
      lookup.projectParents![project.id] = direction.name
      for (const metric of project.metrics || []) {
        metrics[metric.id] = metric.title
        lookup.metricParents![metric.id] = project.name
      }
    }
  }
  lookup.projects = projects
  lookup.metrics = metrics
  for (const category of data.categories || []) {
    const workspace = data.workspaces.find(row => row.id === category.workspaceId)
    if (workspace?.name) lookup.categoryParents![category.id] = workspace.name
  }

  const subtasks: Record<string, string> = {}
  const subtasksById: Record<string, string> = {}
  for (const task of data.tasks || []) {
    for (const sub of task.subtasks || []) {
      subtasks[`${task.id}:${sub.id}`] = sub.title
      subtasksById[sub.id] = sub.title
    }
  }
  lookup.subtasks = subtasks
  lookup.subtasksById = subtasksById

  const focusSlots: Record<string, string> = {}
  for (const slots of Object.values(data.dailyFocus || {})) {
    for (const slot of slots || []) focusSlots[slot.id] = slot.text
  }
  lookup.focusSlots = focusSlots
  return lookup
}

function rawIdLike(value: string, recordId?: string): boolean {
  const text = value.trim()
  return !!text && (text === recordId || RAW_ID_RE.test(text) || RAW_ID_IN_TEXT_RE.test(text))
}

function fieldLabel(field: string): string {
  if (!field || field === '__record__') return '整条记录'
  const label = syncFieldLabel(field)
  return label === field ? `字段 ${field}` : label
}

function fieldPathLabel(conflict: MergeConflict): string {
  const parts = conflict.fieldPath?.filter(Boolean) || []
  if (parts.length) return parts.map(fieldLabel).join(' · ')
  return fieldLabel(conflict.field)
}

function technicalFieldPath(conflict: MergeConflict): string {
  const parts = conflict.fieldPath?.filter(Boolean) || []
  return parts.length ? parts.join('.') : conflict.field
}

function lookupName(lookup: ConflictLookupTable | undefined, key: keyof ConflictLookupTable, id: string): string {
  return lookup?.[key]?.[id] || ''
}

function referenceName(field: string, id: string, lookup?: ConflictLookupTable): string {
  const direct = REFERENCE_KINDS[field]
  if (direct) {
    const found = lookupName(lookup, direct, id)
    if (found) return found
  }
  if (field === 'statusId' || field === 'statusBeforeDoneId' || field === 'topicStatusBeforeDoneId' || field === 'topicStatusSnapshotId') {
    return lookupName(lookup, 'taskStatuses', id) || lookupName(lookup, 'topicStatuses', id) || '状态名称不可用'
  }
  if (field === 'subId') return lookupName(lookup, 'subtasksById', id) || '子任务名称不可用'
  if (field === 'cardId' || field === 'entityId') {
    return lookupName(lookup, 'tasks', id)
      || lookupName(lookup, 'topics', id)
      || lookupName(lookup, 'curiosities', id)
      || lookupName(lookup, 'resources', id)
      || '卡片名称不可用'
  }
  if (field === 'parentId') {
    return lookupName(lookup, 'categories', id) || lookupName(lookup, 'tags', id) || '父级名称不可用'
  }
  return '关联记录名称不可用'
}

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function formatTimestamp(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 10_000_000_000) return String(value)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  if (date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0) return day
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function isDateField(field: string): boolean {
  return DATE_FIELDS.has(field) || /At$/.test(field) || field === 'timestamp' || field === 'ts'
}

function lookupReferenceArray(field: string, values: unknown[], lookup?: ConflictLookupTable): string[] {
  const direct = REFERENCE_KINDS[field.replace(/Ids$/, 'Id')]
  if (!direct && field !== 'linkedTopicIds' && field !== 'linkedResourceIds' && field !== 'linkedCuriosityIds' && field !== 'taskIds' && field !== 'topicIds') return []
  return values
    .filter((value): value is string => typeof value === 'string' && !!value)
    .map(value => {
      if (field === 'linkedTopicIds') return lookupName(lookup, 'topics', value) || '选题名称不可用'
      if (field === 'linkedResourceIds') return lookupName(lookup, 'resources', value) || '资源名称不可用'
      if (field === 'linkedCuriosityIds') return lookupName(lookup, 'curiosities', value) || '好奇心名称不可用'
      if (field === 'taskIds') return lookupName(lookup, 'tasks', value) || '任务名称不可用'
      if (field === 'topicIds') return lookupName(lookup, 'topics', value) || '选题名称不可用'
      return referenceName(field.replace(/Ids$/, 'Id'), value, lookup)
    })
}

function scalarText(value: unknown, field: string, lookup?: ConflictLookupTable): string {
  if (value === null || value === undefined) return '空值'
  if (typeof value === 'boolean') {
    if (field === 'done') return value ? '已完成' : '未完成'
    if (field === 'deletedAt') return value ? '已删除' : '未删除'
    return value ? '是' : '否'
  }
  if (typeof value === 'number') {
    return isDateField(field) ? formatTimestamp(value) : String(value)
  }
  if (typeof value === 'string') {
    if (!value) return '空文本'
    if (field.endsWith('Id') || field === 'subId') return referenceName(field, value, lookup)
    const enumLabel = LABEL_ENUMS[field]?.[value]
    if (enumLabel) return enumLabel
    if (isDateField(field) && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    return value
  }
  return String(value)
}

function objectTitle(value: Record<string, unknown>): string {
  for (const key of ['title', 'name', 'question', 'text', 'detail', 'displayName']) {
    const found = value[key]
    if (typeof found === 'string' && found.trim()) return found.trim()
  }
  return ''
}

function structuredText(
  value: unknown,
  field: string,
  lookup?: ConflictLookupTable,
  depth = 0,
): string {
  if (!Array.isArray(value) && (!value || typeof value !== 'object')) return scalarText(value, field, lookup)
  if (Array.isArray(value)) {
    if (!value.length) return '（空）'
    const referenceLabels = lookupReferenceArray(field, value, lookup)
    if (referenceLabels.length === value.length) return referenceLabels.map(name => `《${name}》`).join('、')
    if (/Ids$/.test(field)) return value.map(() => '关联记录').join('、')
    if (field === 'tags' || field === 'linkedTags') return value.map(item => `#${String(item)}`).join('、')
    if (field === 'assets') {
      return value.map(item => {
        if (!item || typeof item !== 'object') return String(item)
        const asset = item as Record<string, unknown>
        const name = typeof asset.name === 'string' ? asset.name : '未命名附件'
        return `- ${name}${typeof asset.size === 'number' ? ` · ${formatBytes(asset.size)}` : ''}`
      }).join('\n')
    }
    if (field === 'subtasks') {
      return value.map(item => {
        if (!item || typeof item !== 'object') return `- ${String(item)}`
        const sub = item as Record<string, unknown>
        const title = typeof sub.title === 'string' ? sub.title : '未命名子任务'
        return `- ${sub.done ? '☑' : '☐'} ${title}${typeof sub.note === 'string' && sub.note ? `（${sub.note}）` : ''}`
      }).join('\n')
    }
    return value.map(item => {
      if (!item || typeof item !== 'object') return `- ${scalarText(item, '', lookup)}`
      const title = objectTitle(item as Record<string, unknown>)
      if (title) return `- 《${title}》`
      return `- ${structuredText(item, '', lookup, depth + 1).replace(/\n/g, ' ')}`
    }).join('\n')
  }

  const object = value as Record<string, unknown>
  const title = objectTitle(object)
  if (depth > 0 && title) return `《${title}》`
  const lines: string[] = []
  for (const [key, child] of Object.entries(object)) {
    if (key === 'id' || key === '__wid' || key === '__cloud') continue
    const label = fieldLabel(key)
    const text = structuredText(child, key, lookup, depth + 1)
    lines.push(`${label}：${text}`)
  }
  return lines.length ? lines.join('\n') : '（空对象）'
}

function missingText(conflict: MergeConflict, side: 'base' | 'local' | 'remote'): string {
  if (side === 'base') return '无共同基线'
  return conflict.kind === 'delete-modify' ? '已删除' : '不存在'
}

function displayValue(
  conflict: MergeConflict,
  value: unknown,
  missing: boolean | undefined,
  side: 'base' | 'local' | 'remote',
  lookup?: ConflictLookupTable,
): ConflictDisplayValue {
  if (missing) {
    return { text: missingText(conflict, side), empty: true, missing: true, raw: value }
  }
  const field = conflict.field === '整条记录' ? '' : conflict.field
  const text = structuredText(value, field, lookup)
  return {
    text: text || '（空）',
    empty: !text,
    missing: false,
    raw: value,
  }
}

function relationLabel(
  conflict: MergeConflict,
  representative: unknown,
  lookup?: ConflictLookupTable,
): string {
  if (!representative || typeof representative !== 'object') return ''
  const row = representative as Record<string, unknown>
  const snapshot = row.snapshot && typeof row.snapshot === 'object'
    ? objectTitle(row.snapshot as Record<string, unknown>)
    : ''
  if (conflict.type === 'supportLink') {
    const task = lookupName(lookup, 'tasks', String(row.taskId || '')) || '任务名称不可用'
    const resource = lookupName(lookup, 'resources', String(row.resourceId || '')) || snapshot || '资源名称不可用'
    const sub = row.subId && row.taskId
      ? lookupName(lookup, 'subtasks', `${String(row.taskId)}:${String(row.subId)}`)
      : ''
    return `任务《${task}》${sub ? ` · 子任务《${sub}》` : ''} → 资源《${resource}》`
  }
  if (conflict.type === 'topicResourceLink') {
    const topic = lookupName(lookup, 'topics', String(row.topicId || '')) || '选题名称不可用'
    const resource = lookupName(lookup, 'resources', String(row.resourceId || '')) || snapshot || '资源名称不可用'
    return `选题《${topic}》→ 资源《${resource}》`
  }
  if (conflict.type === 'resourceFolderMirror') {
    const folder = lookupName(lookup, 'resourceFolders', String(row.folderId || '')) || '常用夹名称不可用'
    const resource = lookupName(lookup, 'resources', String(row.resourceId || '')) || snapshot || '资源名称不可用'
    return `常用夹《${folder}》→ 资源《${resource}》`
  }
  if (conflict.type === 'curationProjection') {
    const source = snapshot || lookupName(lookup, 'resources', String(row.cardId || '')) || '资源名称不可用'
    const workspace = lookupName(lookup, 'workspaces', String(row.targetWsId || ''))
    const category = lookupName(lookup, 'categories', String(row.targetCatId || ''))
    const target = [workspace ? `策展台《${workspace}》` : '', category ? `分类《${category}》` : ''].filter(Boolean).join(' · ')
    return `策展镜像《${source}》${target ? `→ ${target}` : ''}`
  }
  return ''
}

function representativeConflictRecord(conflict: MergeConflict): unknown {
  return conflict.localValue ?? conflict.remoteValue ?? conflict.baseValue
}

function recordLabelOf(
  conflict: MergeConflict,
  type: MergeConflict['type'],
  lookup: ConflictLookupTable | undefined,
  fallbackIndex: number,
): string {
  const relation = RELATION_TYPES.has(type)
    ? relationLabel(conflict, representativeConflictRecord(conflict), lookup)
    : ''
  const bareTypeLabel = syncTypeLabel(type)
  const candidate = [relation, conflict.recordLabel || '']
    .find(text => text && text !== bareTypeLabel && !rawIdLike(text, conflict.recordId))
  if (candidate) return candidate

  const byType: Partial<Record<MergeConflict['type'], keyof ConflictLookupTable>> = {
    task: 'tasks',
    resource: 'resources',
    curiosity: 'curiosities',
    topic: 'topics',
    argument: 'arguments',
    project: 'projects',
    metric: 'metrics',
    direction: 'directions',
    workspace: 'workspaces',
    category: 'categories',
    resourceFolder: 'resourceFolders',
    taskStatus: 'taskStatuses',
    topicStatus: 'topicStatuses',
    attachment: 'resources',
  }
  const lookupKey = byType[type]
  const found = lookupKey ? lookupName(lookup, lookupKey, conflict.recordId) : ''
  if (found && !rawIdLike(found, conflict.recordId)) return `${syncTypeLabel(type)}《${found}》`
  return `${syncTypeLabel(type)}（记录 ${fallbackIndex}）`
}

function contextOfConflict(conflict: MergeConflict, lookup?: ConflictLookupTable): string {
  if (conflict.contextLabel) return conflict.contextLabel
  const record = representativeConflictRecord(conflict)
  if (!record || typeof record !== 'object') return ''
  const row = record as Record<string, unknown>
  if (conflict.type === 'task' || conflict.type === 'topic') {
    const project = lookupName(lookup, 'projects', String(row.projectId || ''))
    const metric = lookupName(lookup, 'metrics', String(row.metricId || ''))
    return [project ? `项目《${project}》` : '', metric ? `成功指标《${metric}》` : ''].filter(Boolean).join(' · ')
  }
  if (conflict.type === 'project') {
    const direction = lookup?.projectParents?.[conflict.recordId]
    return direction ? `方向《${direction}》` : ''
  }
  if (conflict.type === 'metric') {
    const project = lookup?.metricParents?.[conflict.recordId]
    return project ? `项目《${project}》` : ''
  }
  if (conflict.type === 'category') {
    const workspace = lookup?.categoryParents?.[conflict.recordId]
    return workspace ? `策展台《${workspace}》` : ''
  }
  if (conflict.type === 'resource' || conflict.type === 'argument') {
    const workspace = lookupName(lookup, 'workspaces', String(row.workspaceId || ''))
    return workspace ? `策展台《${workspace}》` : ''
  }
  return ''
}

function kindLabel(kind: MergeConflict['kind']): string {
  if (kind === 'delete-modify') return '删除 / 修改冲突'
  if (kind === 'unknown') return '记录冲突'
  return '字段冲突'
}

export function buildConflictDisplay(
  conflicts: MergeConflict[],
  lookup?: ConflictLookupTable,
): ConflictDisplayModel {
  const grouped = new Map<string, MergeConflict[]>()
  for (const conflict of conflicts) {
    const key = conflict.recordPath || `${conflict.type}:${conflict.recordId}`
    const rows = grouped.get(key)
    if (rows) rows.push(conflict)
    else grouped.set(key, [conflict])
  }

  const typeOrdinals = new Map<string, number>()
  const records: ConflictDisplayRecord[] = []
  for (const [key, rows] of grouped) {
    const first = rows[0]
    const type = first.displayType || first.type
    const ordinal = (typeOrdinals.get(type) || 0) + 1
    typeOrdinals.set(type, ordinal)
    const recordLabel = recordLabelOf(first, type, lookup, ordinal)
    const contextLabel = contextOfConflict(first, lookup)
    records.push({
      key,
      type,
      typeLabel: syncTypeLabel(type),
      recordLabel,
      contextLabel,
      rows: rows.map(conflict => ({
        id: conflict.id,
        fieldLabel: conflict.fieldLabel || fieldPathLabel(conflict),
        fieldPathLabel: fieldPathLabel(conflict),
        kindLabel: kindLabel(conflict.kind),
        base: displayValue(conflict, conflict.baseValue, conflict.baseMissing, 'base', lookup),
        local: displayValue(conflict, conflict.localValue, conflict.localMissing, 'local', lookup),
        remote: displayValue(conflict, conflict.remoteValue, conflict.remoteMissing, 'remote', lookup),
        technical: {
          conflictId: conflict.id,
          recordId: conflict.recordId,
          fieldPath: technicalFieldPath(conflict),
          technicalPath: conflict.technicalPath || '',
          recordPath: conflict.recordPath || '',
          raw: {
            base: conflict.baseValue,
            local: conflict.localValue,
            remote: conflict.remoteValue,
            baseMissing: !!conflict.baseMissing,
            localMissing: !!conflict.localMissing,
            remoteMissing: !!conflict.remoteMissing,
          },
        },
      })),
    })
  }

  return {
    records,
    totalRecords: records.length,
    totalFields: conflicts.length,
  }
}
