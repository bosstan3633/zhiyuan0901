import type { AppData } from '@/shared/models'
import type { CardEvent } from '@/shared/utils/eventLog'
import { mergeEventLogs } from '@/shared/utils/eventLog'
import { normalizedFocusSlots } from '@/shared/utils/focusSlots'
import { normalizePlanScheduleEvents } from '@/shared/storage/planSchedule'
import { normalizeTaskStatusDomain } from '@/shared/utils/taskStatus'
import { stableStringify } from './digest'
import type { SnapshotState, SyncManifestRecordType } from './sync'

export type MergeSide = 'local' | 'remote'
export type MergeChoices = Record<string, MergeSide>

export interface MergeConflict {
  id: string
  type: SyncManifestRecordType
  recordId: string
  title: string
  field: string
  kind: 'field' | 'delete-modify' | 'unknown'
  baseValue: unknown
  localValue: unknown
  remoteValue: unknown
  localMissing?: boolean
  remoteMissing?: boolean
  baseMissing?: boolean
  /** 面向人的记录身份；例如「任务《推进 AI 方案》→ 资源《产品介绍 PPT》」。 */
  recordLabel?: string
  /** 记录所处的人类可读上下文；例如「父任务《X》」「项目《Y》 · 成功指标《Z》」。 */
  contextLabel?: string
  /** 覆盖字段展示名；仅用于 UI，不参与 conflict id。 */
  fieldLabel?: string
  /** 从记录根到冲突字段的键路径，不含记录 id。 */
  fieldPath?: string[]
  /** 精确技术路径；仅用于技术详情，不参与 conflict id。 */
  technicalPath?: string
  /** 记录在快照中的技术路径；用于同一记录分组。 */
  recordPath?: string
  /** 展示类型可与合并类型不同（例如挂在本机卡下的附件）。 */
  displayType?: SyncManifestRecordType
}

export interface MergeResult {
  state: SnapshotState
  conflicts: MergeConflict[]
  changedRecords: number
}

interface MergeContext {
  path: string
  type: SyncManifestRecordType
  recordId: string
  title: string
  field?: string
  recordPath: string
  recordLabel?: string
  contextLabel?: string
  fieldLabel?: string
  fieldPath?: string[]
  technicalPath?: string
  displayType?: SyncManifestRecordType
}

interface MutableMergeState {
  base: SnapshotState | null
  baseKnown: boolean
  choices: MergeChoices
  conflicts: MergeConflict[]
  labels: MergeLabelIndex
}

const MISSING = Symbol('missing')
type MaybeMissing = unknown | typeof MISSING

const RECORD_TYPES: Record<string, SyncManifestRecordType> = {
  resources: 'resource',
  tasks: 'task',
  curiosities: 'curiosity',
  topics: 'topic',
  topicStatuses: 'topicStatus',
  taskStatuses: 'taskStatus',
  topicResourceLinks: 'topicResourceLink',
  argCards: 'argument',
  /* V4.9.0：漏了这一行，洞察卡的冲突类型会退化成 `fieldConfig`，冲突面板显示错乱且不报错。 */
  aiInsights: 'aiInsight',
  workspaces: 'workspace',
  categories: 'category',
  directions: 'direction',
  projects: 'project',
  metrics: 'metric',
  supportLinks: 'supportLink',
  curationProjections: 'curationProjection',
  resourceFolders: 'resourceFolder',
  resourceFolderMirrors: 'resourceFolderMirror',
  planScheduleEvents: 'planScheduleEvent',
  activityLogs: 'activity',
  tagTree: 'tag',
}

const RECORD_COLLECTION_LABEL: Partial<Record<SyncManifestRecordType, string>> = {
  resource: '资源卡',
  task: '任务卡',
  curiosity: '好奇心卡',
  topic: '选题卡',
  topicStatus: '选题状态',
  taskStatus: '任务状态',
  topicResourceLink: '选题资源关系',
  argument: '策展节点',
  aiInsight: 'AI 洞察卡',
  workspace: '策展台',
  category: '策展分类',
  direction: '方向',
  project: '项目',
  metric: '成功指标',
  supportLink: '任务资源关系',
  curationProjection: '策展资源镜像',
  resourceFolder: '常用夹',
  resourceFolderMirror: '常用夹镜像',
  planScheduleEvent: '计划安排记录',
  activity: '操作记录',
  tag: '标签',
  dailyFocus: '今日三件事',
  focusHistoryHidden: '历史镜像隐藏',
  stats: '使用统计',
  fieldConfig: '字段配置',
}

type LabelKind =
  | 'task'
  | 'resource'
  | 'curiosity'
  | 'topic'
  | 'argument'
  | 'aiInsight'
  | 'workspace'
  | 'category'
  | 'direction'
  | 'project'
  | 'metric'
  | 'taskStatus'
  | 'topicStatus'
  | 'folder'
  | 'tag'

interface MergeLabelIndex {
  labels: Map<LabelKind, Map<string, string>>
  subtasks: Map<string, string>
  focusSlots: Map<string, string>
  parents: Map<string, string>
}

function newLabelIndex(): MergeLabelIndex {
  return {
    labels: new Map(),
    subtasks: new Map(),
    focusSlots: new Map(),
    parents: new Map(),
  }
}

function setLabel(index: MergeLabelIndex, kind: LabelKind, id: unknown, label: unknown): void {
  if (typeof id !== 'string' || !id || typeof label !== 'string') return
  const text = label.trim()
  if (!text) return
  let bucket = index.labels.get(kind)
  if (!bucket) {
    bucket = new Map()
    index.labels.set(kind, bucket)
  }
  if (!bucket.has(id)) bucket.set(id, text)
}

function labelOf(index: MergeLabelIndex, kind: LabelKind, id: unknown): string {
  return typeof id === 'string' ? index.labels.get(kind)?.get(id) || '' : ''
}

function humanTitle(record: unknown): string {
  if (!isObject(record)) return ''
  for (const key of ['title', 'name', 'question', 'text', 'detail', 'displayName', 'content']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 180)
  }
  return ''
}

function indexSnapshot(index: MergeLabelIndex, data: AppData | null | undefined): void {
  if (!data) return
  const addCards = (kind: LabelKind, rows: Array<Record<string, unknown>> | undefined) => {
    for (const row of rows || []) setLabel(index, kind, row.id, humanTitle(row))
  }
  addCards('resource', data.resources as unknown as Array<Record<string, unknown>>)
  addCards('task', data.tasks as unknown as Array<Record<string, unknown>>)
  addCards('curiosity', data.curiosities as unknown as Array<Record<string, unknown>>)
  addCards('topic', data.topics as unknown as Array<Record<string, unknown>>)
  addCards('argument', data.argCards as unknown as Array<Record<string, unknown>>)
  addCards('workspace', data.workspaces as unknown as Array<Record<string, unknown>>)
  addCards('category', data.categories as unknown as Array<Record<string, unknown>>)
  addCards('folder', data.resourceFolders as unknown as Array<Record<string, unknown>>)
  addCards('taskStatus', data.taskStatuses as unknown as Array<Record<string, unknown>>)
  addCards('topicStatus', data.topicStatuses as unknown as Array<Record<string, unknown>>)

  for (const direction of data.compass?.directions || []) {
    setLabel(index, 'direction', direction.id, direction.name)
    for (const project of direction.projects || []) {
      setLabel(index, 'project', project.id, project.name)
      if (direction.name) index.parents.set(`project:${project.id}`, `方向《${direction.name}》`)
      for (const metric of project.metrics || []) {
        setLabel(index, 'metric', metric.id, metric.title)
        if (project.name) index.parents.set(`metric:${metric.id}`, `项目《${project.name}》`)
      }
    }
  }

  for (const category of data.categories || []) {
    const workspace = data.workspaces.find(row => row.id === category.workspaceId)
    if (workspace?.name) index.parents.set(`category:${category.id}`, `策展台《${workspace.name}》`)
  }

  for (const task of data.tasks || []) {
    for (const sub of task.subtasks || []) {
      const title = humanTitle(sub)
      if (title) index.subtasks.set(`${task.id}:${sub.id}`, title)
    }
  }
  for (const slots of Object.values(data.dailyFocus || {})) {
    for (const slot of slots || []) {
      const title = humanTitle(slot)
      if (title) index.focusSlots.set(slot.id, title)
    }
  }
  const addTags = (nodes: Array<Record<string, unknown>> | undefined) => {
    for (const node of nodes || []) {
      setLabel(index, 'tag', node.id, humanTitle(node))
      if (Array.isArray(node.children)) addTags(node.children as Array<Record<string, unknown>>)
    }
  }
  addTags(data.tagTree as unknown as Array<Record<string, unknown>>)
}

function buildLabelIndex(base: SnapshotState | null, local: SnapshotState, remote: SnapshotState): MergeLabelIndex {
  const index = newLabelIndex()
  indexSnapshot(index, local.data)
  indexSnapshot(index, remote.data)
  indexSnapshot(index, base?.data)
  return index
}

function typedLabel(type: SyncManifestRecordType, label?: string): string {
  const typeLabel = recordTypeLabel(type)
  return label ? `${typeLabel}《${label}》` : typeLabel
}

function endpointLabel(index: MergeLabelIndex, kind: LabelKind, id: unknown, noun: string): string {
  const found = labelOf(index, kind, id)
  if (found) return found
  return typeof id === 'string' && id ? `${noun}（名称不可用）` : `未关联${noun}`
}

function relationLabelOf(
  index: MergeLabelIndex,
  type: SyncManifestRecordType,
  record: unknown,
): string {
  if (!isObject(record)) return ''
  const snapshotTitle = isObject(record.snapshot) ? humanTitle(record.snapshot) : ''
  if (type === 'supportLink') {
    const task = endpointLabel(index, 'task', record.taskId, '任务')
    const sub = typeof record.taskId === 'string' && typeof record.subId === 'string'
      ? index.subtasks.get(`${record.taskId}:${record.subId}`)
      : ''
    const resource = endpointLabel(index, 'resource', record.resourceId, '资源')
    return `任务《${task}》${sub ? ` · 子任务《${sub}》` : ''}→资源《${resource}》`
  }
  if (type === 'topicResourceLink') {
    return `选题《${endpointLabel(index, 'topic', record.topicId, '选题')}》→资源《${endpointLabel(index, 'resource', record.resourceId, '资源')}》`
  }
  if (type === 'resourceFolderMirror') {
    return `常用夹《${endpointLabel(index, 'folder', record.folderId, '常用夹')}》→资源《${endpointLabel(index, 'resource', record.resourceId, '资源')}》`
  }
  if (type === 'curationProjection') {
    const source = snapshotTitle || endpointLabel(index, 'resource', record.cardId, '资源')
    const workspace = labelOf(index, 'workspace', record.targetWsId)
    const category = labelOf(index, 'category', record.targetCatId)
    const target = [workspace ? `策展台《${workspace}》` : '', category ? `分类《${category}》` : ''].filter(Boolean).join(' · ')
    return `策展镜像《${source}》${target ? `→${target}` : ''}`
  }
  if (type === 'planScheduleEvent') {
    const kind = record.cardKind === 'task' ? 'task' : record.cardKind === 'topic' ? 'topic' : 'curiosity'
    return `${typedLabel(kind, endpointLabel(index, kind, record.cardId, '卡片'))} · 计划安排`
  }
  return ''
}

function contextOfRecord(
  index: MergeLabelIndex,
  type: SyncManifestRecordType,
  record: unknown,
): string {
  if (!isObject(record)) return ''
  if (type === 'task' || type === 'topic') {
    const project = labelOf(index, 'project', record.projectId)
    const metric = labelOf(index, 'metric', record.metricId)
    return [project ? `项目《${project}》` : '', metric ? `成功指标《${metric}》` : ''].filter(Boolean).join(' · ')
  }
  if (typeof record.id === 'string') {
    return index.parents.get(`${type}:${record.id}`) || ''
  }
  return ''
}

function fieldLabelOf(key: string): string {
  if (!key || key === '__record__') return '整条记录'
  return ''
}

const DELETION_FIELDS = new Set(['deletedAt', 'archivedAt'])
const NON_CONFLICT_DERIVED_FIELDS = new Set([
  'updatedAt',
  'createdAt',
  'addedAt',
  'lastCalledAt',
  'calibratedAt',
  'uploadedAt',
  'storedAt',
  'callCount',
  'retryCount',
  'tagTreeRevision',
  'projBackfillFixed',
  'subtasksFoldedAt',
  'hubMigratedAt',
  'hubMergedAt',
  'hotStatsSplitAt',
  'tagsVisibleMigratedAt',
  'catsMigratedAt',
  'boardCardsPooledAt',
])
/** 只描述当前设备状态，不参与业务字段冲突。 */
const LOCAL_ONLY_FIELDS = new Set(['stats', 'activityLogs'])

function clone<T>(value: T): T {
  if (value === undefined || value === null) return value
  try { return JSON.parse(JSON.stringify(value)) as T } catch { return value }
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  try { return stableStringify(a) === stableStringify(b) } catch { return false }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isIdRecord(value: unknown): value is Record<string, unknown> & { id: string } {
  return isObject(value) && typeof value.id === 'string' && value.id.length > 0
}

function missingOf(value: MaybeMissing): boolean {
  return value === MISSING || value === undefined
}

function publicValue(value: MaybeMissing): unknown {
  return missingOf(value) ? null : clone(value)
}

function deletionFlag(type: SyncManifestRecordType, value: MaybeMissing): boolean {
  if (missingOf(value) || !isObject(value)) return false
  if (type === 'resource' || type === 'task' || type === 'curiosity' || type === 'topic' || type === 'argument' || type === 'aiInsight' || type === 'category' || type === 'resourceFolder') {
    return typeof value.deletedAt === 'number'
  }
  if (type === 'workspace') return value.archived === true
  if (type === 'project' || type === 'direction') return value.status === 'archived'
  return false
}

function withoutDeletionFlag(value: unknown): unknown {
  if (!isObject(value)) return value
  const next = { ...value }
  delete next.deletedAt
  delete next.archivedAt
  if (next.archived === true) next.archived = false
  if (next.status === 'archived') next.status = 'active'
  return next
}

function conflictId(ctx: MergeContext): string {
  return `${ctx.type}:${ctx.recordId}:${ctx.field || '__record__'}:${ctx.path}`
}

function recordConflict(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: MaybeMissing,
  remote: MaybeMissing,
  kind: MergeConflict['kind'] = 'field',
): MergeSide {
  const id = conflictId(ctx)
  const selected = state.choices[id]
  if (!selected && !state.conflicts.some(row => row.id === id)) {
    const field = ctx.field || '整条记录'
    const displayType = ctx.displayType || ctx.type
    const readableFieldLabel = ctx.fieldLabel || fieldLabelOf(field)
    state.conflicts.push({
      id,
      type: ctx.type,
      recordId: ctx.recordId,
      title: ctx.title,
      field,
      kind,
      baseValue: publicValue(base),
      localValue: publicValue(local),
      remoteValue: publicValue(remote),
      recordLabel: ctx.recordLabel || typedLabel(displayType, ctx.title && ctx.title !== ctx.recordId ? ctx.title : ''),
      ...(ctx.contextLabel ? { contextLabel: ctx.contextLabel } : {}),
      ...(readableFieldLabel ? { fieldLabel: readableFieldLabel } : {}),
      fieldPath: [...(ctx.fieldPath || (ctx.field ? [ctx.field] : []))],
      technicalPath: ctx.technicalPath || ctx.path,
      recordPath: ctx.recordPath,
      displayType,
      ...(missingOf(base) ? { baseMissing: true } : {}),
      ...(missingOf(local) ? { localMissing: true } : {}),
      ...(missingOf(remote) ? { remoteMissing: true } : {}),
    })
  }
  return selected || 'local'
}

function chooseConflict(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: MaybeMissing,
  remote: MaybeMissing,
  kind: MergeConflict['kind'] = 'field',
): unknown {
  return recordConflict(state, ctx, base, local, remote, kind) === 'remote'
    ? clone(remote)
    : clone(local)
}

function chooseScalar(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: MaybeMissing,
  remote: MaybeMissing,
): unknown {
  if (same(local, remote)) return clone(local)
  if (state.baseKnown) {
    if (same(local, base)) return clone(remote)
    if (same(remote, base)) return clone(local)
  } else {
    if (missingOf(local)) return clone(remote)
    if (missingOf(remote)) return clone(local)
  }
  return chooseConflict(state, ctx, base, local, remote)
}

/** Derived numeric fields can be absent on either side, especially before a shared baseline exists. */
function finiteNumber(value: MaybeMissing): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function mergeDerivedField(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: MaybeMissing,
  remote: MaybeMissing,
): unknown | typeof MISSING {
  if (same(local, remote)) return clone(local)
  if (state.baseKnown) {
    if (same(local, base)) return clone(remote)
    if (same(remote, base)) return clone(local)
  }
  const localNumber = finiteNumber(local)
  const remoteNumber = finiteNumber(remote)
  if (ctx.field === 'updatedAt' || ctx.field === 'lastCalledAt' || ctx.field === 'uploadedAt' || ctx.field === 'calibratedAt') {
    if (localNumber === null) return remoteNumber === null ? MISSING : clone(remote)
    if (remoteNumber === null) return clone(local)
    return Math.max(localNumber, remoteNumber)
  }
  if (ctx.field === 'createdAt' || ctx.field === 'addedAt') {
    if (localNumber === null) return remoteNumber === null ? MISSING : clone(remote)
    if (remoteNumber === null) return clone(local)
    return Math.min(localNumber, remoteNumber)
  }
  if (ctx.field === 'callCount' || ctx.field === 'retryCount') {
    if (localNumber === null) return remoteNumber === null ? MISSING : clone(remote)
    if (remoteNumber === null) return clone(local)
    return Math.max(localNumber, remoteNumber)
  }
  return MISSING
}

function mergePrimitiveArray(
  state: MutableMergeState,
  ctx: MergeContext,
  base: unknown[],
  local: unknown[],
  remote: unknown[],
): unknown[] {
  if (same(local, remote)) return clone(local)
  if (state.baseKnown && same(local, base)) return clone(remote)
  if (state.baseKnown && same(remote, base)) return clone(local)

  const out: unknown[] = []
  const seen = new Set<string>()
  const add = (value: unknown) => {
    const key = stableStringify(value)
    if (seen.has(key)) return
    seen.add(key)
    out.push(clone(value))
  }
  for (const value of local) add(value)
  for (const value of remote) add(value)
  if (!state.baseKnown) return out

  for (const value of out) {
    const key = stableStringify(value)
    const inBase = base.some(item => stableStringify(item) === key)
    const inLocal = local.some(item => stableStringify(item) === key)
    const inRemote = remote.some(item => stableStringify(item) === key)
    if (inLocal === inRemote || inLocal === inBase || inRemote === inBase) continue
    return chooseConflict(state, ctx, base, local, remote) as unknown[]
  }
  return out
}

function mergeArray(
  state: MutableMergeState,
  ctx: MergeContext,
  base: unknown[] | typeof MISSING,
  local: unknown[] | typeof MISSING,
  remote: unknown[] | typeof MISSING,
): unknown {
  if (same(local, remote)) return clone(local)
  if (state.baseKnown) {
    if (same(local, base)) return clone(remote)
    if (same(remote, base)) return clone(local)
  } else {
    if (missingOf(local)) return clone(remote)
    if (missingOf(remote)) return clone(local)
  }
  if (missingOf(local) || missingOf(remote)) return chooseConflict(state, ctx, base, local, remote)

  const localArr = local as unknown[]
  const remoteArr = remote as unknown[]
  const baseArr = missingOf(base) ? [] : base as unknown[]
  if (ctx.path.includes('.focusHistoryHidden.')) {
    return mergeFocusHistoryHiddenArray(state, ctx, baseArr, localArr, remoteArr)
  }
  const localRecords = localArr.filter(isIdRecord)
  const remoteRecords = remoteArr.filter(isIdRecord)
  const allRecords = localRecords.length === localArr.length
    && remoteRecords.length === remoteArr.length
  if (allRecords && (localArr.length || remoteArr.length || baseArr.length)) {
    return mergeRecordArray(
      state,
      ctx,
      baseArr.filter(isIdRecord),
      localRecords,
      remoteRecords,
    )
  }
  const allPrimitive = [...localArr, ...remoteArr].every(value => !value || typeof value !== 'object')
  if (allPrimitive) return mergePrimitiveArray(state, ctx, baseArr, localArr, remoteArr)
  return chooseConflict(state, ctx, base, local, remote)
}

function mergeFocusHistoryHiddenArray(
  state: MutableMergeState,
  ctx: MergeContext,
  base: unknown[],
  local: unknown[],
  remote: unknown[],
): unknown[] {
  const baseBySlot = new Map(base.map(row => isObject(row) && typeof row.slotId === 'string' ? [row.slotId, row] : ['', row]))
  const localBySlot = new Map(local.map(row => isObject(row) && typeof row.slotId === 'string' ? [row.slotId, row] : ['', row]))
  const remoteBySlot = new Map(remote.map(row => isObject(row) && typeof row.slotId === 'string' ? [row.slotId, row] : ['', row]))
  const order = Array.from(new Set([...localBySlot.keys(), ...remoteBySlot.keys(), ...baseBySlot.keys()]))
  const out: unknown[] = []
  for (const [slotIndex, slotId] of order.entries()) {
    const b = baseBySlot.get(slotId) ?? MISSING
    const l = localBySlot.get(slotId) ?? MISSING
    const r = remoteBySlot.get(slotId) ?? MISSING
    const date = ctx.path.split('.').pop() || '未知日期'
    const slotText = state.labels.focusSlots.get(slotId) || ''
    const readableSlot = slotText || `第 ${slotIndex + 1} 条`
    const rowCtx: MergeContext = {
      ...ctx,
      type: 'dailyFocus',
      recordId: `${ctx.path.split('.').pop()}:${slotId}`,
      title: `${date} · 历史镜像隐藏 · ${readableSlot}`,
      field: slotId,
      fieldLabel: '隐藏记录',
      fieldPath: [],
      recordPath: `${ctx.recordPath}[slotId=${slotId}]`,
      recordLabel: `${date} · 历史镜像隐藏 · ${readableSlot}`,
      technicalPath: `${ctx.technicalPath || ctx.path}[slotId=${slotId}]`,
      displayType: 'focusHistoryHidden',
    }
    let next: MaybeMissing
    if (same(l, r)) next = clone(l)
    else if (state.baseKnown && !missingOf(b)) {
      if (missingOf(l) && missingOf(r)) next = MISSING
      else if (missingOf(l)) next = same(b, r) ? MISSING : chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
      else if (missingOf(r)) next = same(b, l) ? MISSING : chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
      else next = same(b, l) ? clone(r) : same(b, r) ? clone(l) : chooseConflict(state, rowCtx, b, l, r)
    } else {
      if (missingOf(l)) next = clone(r)
      else if (missingOf(r)) next = clone(l)
      else next = chooseConflict(state, rowCtx, b, l, r)
    }
    if (!missingOf(next)) out.push(next)
  }
  return out
}

function mergeRecordObject(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const baseObject = isObject(base) ? base : undefined
  const keys = new Set([
    ...Object.keys(baseObject || {}),
    ...Object.keys(local),
    ...Object.keys(remote),
  ])
  const out: Record<string, unknown> = {}
  for (const key of keys) {
    if (key === '__wid' || key === '__cloud') continue
    const b = baseObject && key in baseObject ? baseObject[key] : MISSING
    const l = key in local ? local[key] : MISSING
    const r = key in remote ? remote[key] : MISSING
    const fieldCtx: MergeContext = {
      ...ctx,
      type: RECORD_TYPES[key] || ctx.type,
      field: key,
      fieldLabel: undefined,
      path: `${ctx.path}.${key}`,
      fieldPath: [...(ctx.fieldPath || []), key],
      technicalPath: `${ctx.technicalPath || ctx.path}.${key}`,
      displayType: key === 'assets' ? 'attachment' : RECORD_TYPES[key] || ctx.displayType,
    }
    let next: MaybeMissing
    if (LOCAL_ONLY_FIELDS.has(key)) {
      next = clone(l)
    } else if (NON_CONFLICT_DERIVED_FIELDS.has(key)) {
      next = mergeDerivedField(state, fieldCtx, b, l, r)
      if (next === MISSING && (missingOf(l) || missingOf(r))) {
        next = missingOf(l) ? r : l
      }
    } else if (DELETION_FIELDS.has(key)) {
      next = chooseScalar(state, fieldCtx, b, l, r)
    } else {
      next = mergeValue(state, fieldCtx, b, l, r)
    }
    if (!missingOf(next)) out[key] = next
  }
  return out
}

function recordChangedBeyondDeletion(base: unknown, side: unknown): boolean {
  return !same(withoutDeletionFlag(base), withoutDeletionFlag(side))
}

function plainBookTitle(label: string): string {
  const match = label.match(/《([^》]+)》\s*$/)
  return match?.[1]?.trim() || label
}

function parentContextFor(ctx: MergeContext, child: 'subtask' | 'attachment' | 'record'): string {
  const title = ctx.title && ctx.title !== ctx.recordId ? plainBookTitle(ctx.title) : ''
  if (child === 'subtask' && title) return `父任务《${title}》`
  if (child === 'attachment' && title) return `父卡《${title}》`
  return ctx.recordLabel || ''
}

function mergeRecordArray(
  state: MutableMergeState,
  ctx: MergeContext,
  baseRows: Array<Record<string, unknown> & { id: string }>,
  localRows: Array<Record<string, unknown> & { id: string }>,
  remoteRows: Array<Record<string, unknown> & { id: string }>,
): Array<Record<string, unknown> & { id: string }> {
  const baseById = new Map(baseRows.map(row => [row.id, row]))
  const localById = new Map(localRows.map(row => [row.id, row]))
  const remoteById = new Map(remoteRows.map(row => [row.id, row]))
  const order: string[] = []
  const seen = new Set<string>()
  for (const row of [...localRows, ...remoteRows, ...baseRows]) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    order.push(row.id)
  }
  const out: Array<Record<string, unknown> & { id: string }> = []
  for (const id of order) {
    const b = baseById.get(id) ?? MISSING
    const l = localById.get(id) ?? MISSING
    const r = remoteById.get(id) ?? MISSING
    const representative = !missingOf(l) ? l : !missingOf(r) ? r : b
    const rawTitle = humanTitle(representative)
    const arrayField = ctx.field || ctx.path.split('.').pop() || ''
    const isFocusSlots = ctx.type === 'dailyFocus' && /^\d{4}-\d{2}-\d{2}$/.test(arrayField)
    const isSubtask = arrayField === 'subtasks'
    const isAttachment = arrayField === 'assets'
    const isTopLevel = ctx.recordId === '__root__'
    let displayType: SyncManifestRecordType = ctx.displayType || ctx.type
    let recordLabel = ''
    let contextLabel = ''
    if (isFocusSlots) {
      const slotIndex = isObject(representative) && typeof representative.slotIndex === 'number'
        ? representative.slotIndex + 1
        : order.indexOf(id) + 1
      recordLabel = `${arrayField} · 今日三件事 · ${rawTitle || `第 ${slotIndex} 件`}`
      displayType = 'dailyFocus'
    } else if (isSubtask) {
      recordLabel = `子任务《${rawTitle || `子项 ${order.indexOf(id) + 1}`}》`
      contextLabel = parentContextFor(ctx, 'subtask')
    } else if (isAttachment) {
      recordLabel = `附件《${rawTitle || `附件 ${order.indexOf(id) + 1}`}》`
      contextLabel = parentContextFor(ctx, 'attachment')
      displayType = 'attachment'
    } else {
      const relation = relationLabelOf(state.labels, ctx.type, representative)
      recordLabel = relation || typedLabel(displayType, rawTitle)
      const ownContext = contextOfRecord(state.labels, ctx.type, representative)
      const parent = isTopLevel ? '' : ctx.recordLabel || ''
      contextLabel = [ownContext, parent && parent !== ownContext ? parent : ''].filter(Boolean).join(' · ')
    }
    const rowCtx: MergeContext = {
      ...ctx,
      recordId: id,
      title: recordLabel,
      recordPath: `${isFocusSlots ? ctx.recordPath : `${ctx.recordPath}.${arrayField}`}[${id}]`,
      recordLabel,
      contextLabel,
      fieldLabel: '整条记录',
      fieldPath: [],
      technicalPath: `${ctx.technicalPath || ctx.path}[${id}]`,
      displayType,
    }
    let merged: unknown

    if (same(l, r)) {
      merged = clone(l)
    } else if (!state.baseKnown || missingOf(b)) {
      if (missingOf(l)) merged = clone(r)
      else if (missingOf(r)) merged = clone(l)
      else {
        const lDeleted = deletionFlag(ctx.type, l)
        const rDeleted = deletionFlag(ctx.type, r)
        if (lDeleted !== rDeleted) {
          merged = chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
        } else {
          merged = mergeRecordObject(state, rowCtx, b, l as Record<string, unknown>, r as Record<string, unknown>)
        }
      }
    } else if (missingOf(l)) {
      if (recordChangedBeyondDeletion(b, r)) {
        merged = chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
      } else {
        merged = MISSING
      }
    } else if (missingOf(r)) {
      if (recordChangedBeyondDeletion(b, l)) {
        merged = chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
      } else {
        merged = MISSING
      }
    } else {
      const lDeleted = deletionFlag(ctx.type, l)
      const rDeleted = deletionFlag(ctx.type, r)
      if (lDeleted !== rDeleted) {
        const changingSide = lDeleted ? r : l
        if (recordChangedBeyondDeletion(b, changingSide)) {
          merged = chooseConflict(state, rowCtx, b, l, r, 'delete-modify')
        } else {
          merged = clone(lDeleted ? l : r)
        }
      } else {
        merged = mergeRecordObject(state, rowCtx, b, l as Record<string, unknown>, r as Record<string, unknown>)
      }
    }

    if (!missingOf(merged) && isIdRecord(merged)) out.push(merged)
  }
  return out
}

function mergeObject(
  state: MutableMergeState,
  ctx: MergeContext,
  base: Record<string, unknown> | typeof MISSING,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const keys = new Set([
    ...(isObject(base) ? Object.keys(base) : []),
    ...Object.keys(local),
    ...Object.keys(remote),
  ])
  for (const key of keys) {
    const b = isObject(base) && key in base ? base[key] : MISSING
    const l = key in local ? local[key] : MISSING
    const r = key in remote ? remote[key] : MISSING
    const fieldCtx: MergeContext = {
      ...ctx,
      path: `${ctx.path}.${key}`,
      type: RECORD_TYPES[key]
        || (key === 'dailyFocus' ? 'dailyFocus' : key === 'stats' ? 'stats' : key === 'fieldConfig' ? 'fieldConfig' : ctx.type),
      field: key,
      fieldLabel: undefined,
      fieldPath: [...(ctx.fieldPath || []), key],
      technicalPath: `${ctx.technicalPath || ctx.path}.${key}`,
      displayType: key === 'assets'
        ? 'attachment'
        : key === 'dailyFocus'
          ? 'dailyFocus'
          : key === 'focusHistoryHidden'
            ? 'focusHistoryHidden'
            : RECORD_TYPES[key] || ctx.displayType,
    }
    const isFocusDay = ctx.type === 'dailyFocus' && /^\d{4}-\d{2}-\d{2}$/.test(key)
    const isHistoryDay = ctx.type === 'focusHistoryHidden' && /^\d{4}-\d{2}-\d{2}$/.test(key)
    if (isFocusDay) {
      fieldCtx.recordPath = `${ctx.path}.${key}`
      fieldCtx.recordLabel = `${key} · 今日三件事`
      fieldCtx.contextLabel = ''
      fieldCtx.fieldLabel = '当天三件事'
      fieldCtx.fieldPath = []
    } else if (isHistoryDay) {
      fieldCtx.recordPath = `${ctx.path}.${key}`
      fieldCtx.recordLabel = `${key} · 历史镜像隐藏`
      fieldCtx.contextLabel = ''
      fieldCtx.fieldLabel = '当天隐藏记录'
      fieldCtx.fieldPath = []
    }
    /**
     * V4.8.7：根对象此前直接走 mergeValue，绕过了 mergeRecordObject 的 LOCAL_ONLY_FIELDS 判定。
     * stats / activityLogs 只描述当前设备，不属于业务字段；一旦参与三方冲突，
     * 活跃设备每次同步都会把「累计唤醒 / 本周次数 / 统计更新时间」推成人工冲突。
     */
    const next = LOCAL_ONLY_FIELDS.has(key)
      ? clone(l)
      : mergeValue(state, fieldCtx, b, l, r)
    if (!missingOf(next)) out[key] = next
  }
  return out
}

function mergeValue(
  state: MutableMergeState,
  ctx: MergeContext,
  base: MaybeMissing,
  local: MaybeMissing,
  remote: MaybeMissing,
): MaybeMissing {
  if (same(local, remote)) return clone(local)
  if (state.baseKnown) {
    if (same(local, base)) return clone(remote)
    if (same(remote, base)) return clone(local)
  } else {
    if (missingOf(local)) return clone(remote)
    if (missingOf(remote)) return clone(local)
  }
  if (Array.isArray(local) || Array.isArray(remote) || Array.isArray(base)) {
    return mergeArray(
      state,
      ctx,
      Array.isArray(base) ? base : MISSING,
      Array.isArray(local) ? local : MISSING,
      Array.isArray(remote) ? remote : MISSING,
    )
  }
  if (isObject(local) && isObject(remote)) {
    return mergeObject(state, ctx, isObject(base) ? base : MISSING, local, remote)
  }
  return chooseScalar(state, ctx, base, local, remote)
}

function normalizeMergedData(data: AppData, local: AppData, remote: AppData): AppData {
  const next = clone(data)
  normalizeTaskStatusDomain(next)
  next.planScheduleEvents = normalizePlanScheduleEvents(next.planScheduleEvents)
  const metricById = new Map<string, { id: string; projectId: string; taskIds: string[]; topicIds: string[] }>()
  for (const direction of next.compass?.directions || []) {
    for (const project of direction.projects || []) {
      for (const metric of project.metrics || []) {
        metric.taskIds = Array.isArray(metric.taskIds) ? metric.taskIds : []
        metric.topicIds = Array.isArray(metric.topicIds) ? metric.topicIds : []
        metricById.set(metric.id, { id: metric.id, projectId: project.id, taskIds: metric.taskIds, topicIds: metric.topicIds })
      }
    }
  }

  const taskIdsWithOwner = new Map<string, string>()
  for (const task of next.tasks || []) {
    if (task.metricId && metricById.has(task.metricId)) taskIdsWithOwner.set(task.id, task.metricId)
  }

  const topicIdsWithOwner = new Map<string, string>()
  for (const topic of next.topics || []) {
    if (topic.metricId && metricById.has(topic.metricId)) topicIdsWithOwner.set(topic.id, topic.metricId)
  }
  for (const metric of metricById.values()) {
    for (const topicId of metric.topicIds || []) if (!topicIdsWithOwner.has(topicId)) topicIdsWithOwner.set(topicId, metric.id)
    metric.topicIds = []
  }
  for (const topic of next.topics || []) {
    const metricId = topicIdsWithOwner.get(topic.id)
    if (!metricId) {
      topic.metricId = undefined
      topic.projectId = undefined
      continue
    }
    const metric = metricById.get(metricId)!
    topic.metricId = metric.id
    topic.projectId = metric.projectId
    metric.topicIds.push(topic.id)
  }
  for (const metric of metricById.values()) {
    for (const taskId of metric.taskIds || []) if (!taskIdsWithOwner.has(taskId)) taskIdsWithOwner.set(taskId, metric.id)
  }
  for (const metric of metricById.values()) metric.taskIds = []
  for (const task of next.tasks || []) {
    const metricId = taskIdsWithOwner.get(task.id)
    if (!metricId) {
      task.metricId = undefined
      task.projectId = undefined
      continue
    }
    const metric = metricById.get(metricId)!
    task.metricId = metric.id
    task.projectId = metric.projectId
    metric.taskIds.push(task.id)
  }

  const localRevision = finiteNumber(local.tagTreeRevision) ?? 0
  const remoteRevision = finiteNumber(remote.tagTreeRevision) ?? 0
  if (remoteRevision > localRevision) next.tagTreeRevision = remoteRevision
  else next.tagTreeRevision = Math.max(localRevision, finiteNumber(next.tagTreeRevision) ?? 0)

  if (next.dailyFocus && typeof next.dailyFocus === 'object') {
    for (const [date, slots] of Object.entries(next.dailyFocus)) {
      if (!Array.isArray(slots)) {
        delete next.dailyFocus[date]
        continue
      }
      const seen = new Set<string>()
      next.dailyFocus[date] = normalizedFocusSlots(slots)
        .map((slot, index) => slot
          ? { ...slot, slotIndex: index as 0 | 1 | 2 }
          : undefined)
        .filter((slot): slot is NonNullable<typeof slot> => {
          if (!slot || seen.has(slot.id)) return false
          seen.add(slot.id)
          return true
        })
    }
  }
  return next
}

export function mergeThreeWaySnapshots(
  base: SnapshotState | null,
  local: SnapshotState,
  remote: SnapshotState,
  choices: MergeChoices = {},
): MergeResult {
  const state: MutableMergeState = {
    base,
    baseKnown: !!base,
    choices,
    conflicts: [],
    labels: buildLabelIndex(base, local, remote),
  }
  const rootCtx: MergeContext = {
    path: 'data',
    type: 'fieldConfig',
    recordId: '__root__',
    title: '业务数据',
    recordPath: 'data',
    fieldPath: [],
    technicalPath: 'data',
  }
  const mergedData = mergeObject(
    state,
    rootCtx,
    base?.data ? base.data as unknown as Record<string, unknown> : MISSING,
    local.data as unknown as Record<string, unknown>,
    remote.data as unknown as Record<string, unknown>,
  ) as unknown as AppData
  const normalized = normalizeMergedData(mergedData, local.data, remote.data)
  const eventLog = mergeEventLogs(local.eventLog || [], remote.eventLog || []) as CardEvent[]
  return {
    state: {
      data: normalized,
      ui: null,
      eventLog,
    },
    conflicts: state.conflicts,
    changedRecords: Math.max(0, state.conflicts.length),
  }
}

export function hasConflictChoices(conflicts: MergeConflict[], choices: MergeChoices): boolean {
  return conflicts.some(conflict => !choices[conflict.id])
}

export function recordTypeLabel(type: SyncManifestRecordType): string {
  return RECORD_COLLECTION_LABEL[type] || '记录'
}
