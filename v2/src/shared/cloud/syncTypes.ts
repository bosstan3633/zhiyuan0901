/**
 * V4.7.9（T5）：云同步共享类型定义（消除 sync / syncManifest / syncAssets 间循环依赖）
 */
import type { AppData, UIPrefs } from '@/shared/models'
import type { CardEvent } from '@/shared/utils/eventLog'
import type { MergeChoices, MergeConflict } from './threeWayMerge'

export interface CloudMeta {
  userId: string
  email: string
  refreshToken: string
  revision: number
  syncedFingerprint?: string
  /** 云同步范围协议；2 起只同步业务数据，界面偏好始终留在本机。 */
  syncScopeVersion?: number
  lastUploadAt?: number
  lastDownloadAt?: number
  lastCheckedAt?: number
  checkOnStart: boolean
  /** 策展节点附件默认静默上传；关闭后新附件只留本机。 */
  assetSyncEnabled?: boolean
  /** 上次成功同步时建立的轻量记录清单；不保存完整快照或附件 Blob。 */
  localManifest?: SyncManifest
  /** 最近读取的云端记录清单缓存。 */
  remoteManifest?: SyncManifest
  remoteManifestCachedAt?: number
  /** V4.1.3：最近 20 次真实同步的轻量回执；只存记录摘要与字段名，不存完整快照。 */
  syncReceipts?: CloudSyncReceipt[]
  /** V4.2.0：自动同步默认关闭，仅自动上传本机改动，不自动拉回云端。 */
  autoSyncEnabled?: boolean
  lastAutoAttemptAt?: number
  lastAutoSyncAt?: number
  nextAutoSyncAt?: number
  lastAutoResult?: 'uploaded' | 'latest' | 'blocked' | 'failed' | 'signed_out'
  lastAutoError?: string
}

export interface SnapshotState { data: AppData; ui: UIPrefs | null; eventLog: CardEvent[] }
export type SyncManifestRecordType =
  | 'workspace' | 'category' | 'resource' | 'task' | 'curiosity' | 'topic' | 'argument' | 'aiInsight'
  | 'direction' | 'project' | 'metric' | 'dailyFocus' | 'focusHistoryHidden' | 'supportLink'
  | 'topicResourceLink' | 'topicStatus' | 'taskStatus'
  | 'curationProjection' | 'resourceFolder' | 'resourceFolderMirror'
  | 'planScheduleEvent'
  | 'tag' | 'activity' | 'stats' | 'fieldConfig'
  | 'attachment' | 'event' | 'preference'

export interface SyncManifestRecord {
  key: string
  type: SyncManifestRecordType
  id: string
  title: string
  updatedAt?: number
  deleted?: boolean
  digest: string
  /** 顶层业务字段的稳定指纹。用于回答“到底改了哪些字段”，不保存字段正文。 */
  fields?: Record<string, string>
  /** 少量可读事实；事件详情使用，不保存完整业务对象。 */
  meta?: Record<string, string | number | boolean>
}

export interface SyncManifestCounts {
  workspaces: number
  categories: number
  resources: number
  tasks: number
  curiosities: number
  topics: number
  topicStatuses: number
  taskStatuses: number
  topicResourceLinks: number
  arguments: number
  /** V4.9.0：AI 洞察报告卡。漏了这一项 `buildSyncManifest` 的 counts 字面量会 TS 红。 */
  aiInsights: number
  directions: number
  projects: number
  metrics: number
  dailyFocus: number
  supportLinks: number
  curationProjections: number
  resourceFolders: number
  resourceFolderMirrors: number
  planScheduleEvents: number
  tags: number
  activities: number
  events: number
  preferences: number
  businessTotal: number
  attachments: number
  pendingAttachments: number
  failedAttachments: number
}

export interface SyncManifest {
  revision: number
  fingerprint: string
  capturedAt: number
  records: SyncManifestRecord[]
  counts: SyncManifestCounts
}

export interface SyncManifestDiffRow {
  key: string
  type: SyncManifestRecordType
  id: string
  title: string
  status: 'added' | 'removed' | 'changed'
  updatedAt?: number
  deleted?: boolean
  digest?: string
  fields?: string[]
}

export interface SyncManifestDiff {
  local: SyncManifest | null
  remote: SyncManifest | null
  added: SyncManifestDiffRow[]
  removed: SyncManifestDiffRow[]
  changed: SyncManifestDiffRow[]
}

export type CloudSyncDirection = 'upload' | 'download' | 'latest' | 'merge'
export type CloudSyncTrigger = 'topbar' | 'settings' | 'auto' | 'shortcut'
export type CloudSyncReceiptRow = SyncManifestDiffRow

export interface CloudSyncReceipt {
  id: string
  at: number
  direction: CloudSyncDirection
  trigger: CloudSyncTrigger
  fromRevision: number
  toRevision: number
  added: number
  changed: number
  removed: number
  rows: CloudSyncReceiptRow[]
}

export interface CloudMergeConflictInfo {
  mode: 'merge' | 'overwrite'
  conflicts: MergeConflict[]
  remoteRevision: number
  localRevision: number
}

export type CloudUploadDecision =
  | { action: 'upload' | 'download' | 'cancel' }
  | { action: 'merge'; choices: MergeChoices }

export type UploadNowResult =
  | {
    kind: 'uploaded'
    revision: number
    fingerprint: string
    manifest: SyncManifest
    beforeState: SnapshotState | null
    appliedState: SnapshotState
    merged: boolean
  }
  | { kind: 'cancelled'; remoteRevision: number }
  | { kind: 'download_requested'; remoteRevision: number }

export type CloudRelation =
  | 'unknown'
  | 'in_sync'
  | 'local_changed'
  | 'remote_changed'
  | 'both_changed'
  | 'empty_remote'

export interface CloudCheckResult {
  kind: 'idle' | CloudRelation
  relation: 'idle' | CloudRelation
  remoteRevision: number
  remoteUpdatedAt?: string
  localFingerprint?: string
  remoteFingerprint?: string
  localManifest?: SyncManifest
  remoteManifest?: SyncManifest
  hasBaseline?: boolean
  /** 已 sanitize 的云端快照；供同一次同步直接复用，避免再 GET。 */
  remoteState?: SnapshotState | null
  /** 本机保存的上次成功同步基线；缺失与“已知没有基线”用可选字段存在性区分。 */
  baselineState?: CloudSyncBaseline | null
  /** 已收敛的账号事件并集；同一同步会话无需再次 reconcile。 */
  accountEvents?: CardEvent[]
  /** 云端尚无快照时可直接 insert，不再额外 GET。 */
  remoteEmpty?: boolean
}

export interface CloudSyncBaseline {
  version: 1
  userId: string
  revision: number
  fingerprint: string
  capturedAt: number
  state: SnapshotState
}

export interface CloudUploadPreload {
  remoteRevision?: number
  remoteState?: SnapshotState | null
  baseline?: CloudSyncBaseline | null
  accountEvents?: CardEvent[]
  remoteEmpty?: boolean
}

export interface CloudUploadOptions {
  strategy?: 'merge' | 'local'
  preloaded?: CloudUploadPreload
}
