import { computed, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import type { useAppStore } from '../stores/app'
import type {
  CloudCheckResult,
  CloudMergeConflictInfo,
  CloudMeta,
  CloudRelation,
  CloudUploadPreload,
  CloudSyncReceipt,
  CloudSyncTrigger,
  CloudUploadDecision,
  SnapshotState,
  SyncManifest,
} from '@/shared/cloud/sync'
import { beginSyncPerf, finishSyncPerf, markSyncVisible } from '@/shared/cloud/syncPerf'
import type { MergeConflict } from '@/shared/cloud/threeWayMerge'
import {
  applyReceiptActionToData,
  getReceiptActions,
  saveReceiptActions,
  setReceiptActionStatus,
  type CloudSyncReceiptAction,
} from '@/shared/cloud/syncActions'
import { K } from '@/shared/storage/keys'

export type CloudState = 'checking' | 'disabled' | 'signed_out' | 'connected' | 'syncing' | 'error'
export type CloudConflictChoice = CloudUploadDecision
export type CloudSyncOutcome =
  | { kind: 'needs_setup'; state: 'disabled' | 'signed_out' }
  | { kind: 'latest'; revision: number }
  | { kind: 'uploaded'; revision: number }
  | { kind: 'merged'; revision: number }
  | { kind: 'downloaded'; revision: number }
  | { kind: 'cancelled' }
  | { kind: 'failed'; message: string }

type AppStore = ReturnType<typeof useAppStore>
export interface CloudDecisionInfo {
  relation: CloudRelation
  remoteRevision: number
  localRevision: number
  remoteFingerprint?: string
  localFingerprint?: string
  mode?: 'merge' | 'overwrite'
  conflicts?: MergeConflict[]
}
export interface CloudSyncDetails {
  localManifest: SyncManifest | null
  currentLocalManifest: SyncManifest
  remoteManifest: SyncManifest | null
  remoteRevision: number
  remoteUpdatedAt?: string
  cachedAt?: number
  refreshError?: string
}
type DecisionHandler = (info: CloudDecisionInfo) => Promise<CloudConflictChoice>

const state = ref<CloudState>('checking')
const meta = ref<CloudMeta | null>(null)
const envReady = ref<boolean | null>(null)
const errorMessage = ref('')
const relation = ref<CloudRelation | null>(null)
const checkResult = shallowRef<CloudCheckResult | null>(null)
const networkOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const lastSyncAt = computed(() => Math.max(meta.value?.lastUploadAt || 0, meta.value?.lastDownloadAt || 0))
const latestReceipt = computed<CloudSyncReceipt | null>(() => meta.value?.syncReceipts?.[0] || null)
const syncReceipts = computed<CloudSyncReceipt[]>(() => meta.value?.syncReceipts || [])

let refreshPromise: Promise<void> | null = null
let activeSync: Promise<CloudSyncOutcome> | null = null
let relationProbePromise: Promise<CloudCheckResult | null> | null = null
let activeAccountKey = ''
let accountGeneration = 0
const autoProbedAccounts = new Set<string>()
let baselineMutationSeq: number | null = null
let latestMutationSeq = 0
let mutationUnsubscribe: (() => void) | null = null
let mutationSubscriptionPromise: Promise<void> | null = null
let metaUnsubscribe: (() => void) | null = null
let metaSubscriptionPromise: Promise<void> | null = null
let observedAutoSyncAt = 0
let checkResultAt = 0
let checkResultMutationSeq = 0
let checkResultAccountKey = ''

function syncInProgress(): boolean {
  return !!activeSync || state.value === 'syncing'
}

export interface CapturedLocalSnapshot {
  snapshot: SnapshotState
  mutationSeq: number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function lockOwner(kind: string): string {
  return `${kind}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

const lastSyncLabel = computed(() => lastSyncAt.value ? formatTime(lastSyncAt.value) : '尚未同步')

const relationActionLabel = computed(() => {
  if (!networkOnline.value && meta.value?.refreshToken) return '云同步已断线'
  if (state.value === 'disabled') return '配置云同步'
  if (state.value === 'signed_out') return '登录云同步'
  if (state.value === 'checking') return '检查云同步'
  if (state.value === 'syncing') return '正在同步'
  if (state.value === 'error') return '同步异常'
  if (relation.value === 'local_changed') return '本机有改动 · 待上传'
  if (relation.value === 'remote_changed') return '云端有新增 · 待拉回'
  if (relation.value === 'both_changed') return '两端都有改动 · 可安全合并'
  if (relation.value === 'in_sync') return '本机与云端一致'
  if (relation.value === 'empty_remote') return '云端尚未备份 · 待上传'
  if (relation.value === 'unknown') return '同步方向待确认'
  return '检查同步方向'
})
const statusText = relationActionLabel

const statusDetail = computed(() => {
  if (!networkOnline.value && meta.value?.refreshToken) return '当前浏览器处于离线状态'
  if (state.value === 'disabled') return '点击完成云端配置'
  if (state.value === 'signed_out') return '点击登录云端账号'
  if (state.value === 'checking') return '正在读取云端状态'
  if (state.value === 'syncing') return '正在处理本次同步'
  if (state.value === 'error') return errorMessage.value || '点击重试'
  if (relation.value === 'local_changed') return '本机改动待上传'
  if (relation.value === 'remote_changed') return '云端新增待拉回本机'
  if (relation.value === 'both_changed') return '不同记录与字段自动合并，同字段冲突再确认'
  if (relation.value === 'in_sync') return '两边内容一致，无须同步'
  if (relation.value === 'empty_remote') return '本机内容可首次上传'
  if (relation.value === 'unknown') return '首次使用请确认同步方向'
  return `最近实际同步 ${lastSyncLabel.value}`
})

const canSync = computed(() => state.value === 'connected' && !!meta.value?.refreshToken && envReady.value === true)

function setNetworkOnline(value: boolean): void {
  networkOnline.value = value
}

async function loadSharedModules() {
  const [client, sync] = await Promise.all([
    import('@/shared/cloud/client'),
    import('@/shared/cloud/sync'),
  ])
  return { client, sync }
}

function promoteRelationForLocalMutation(current: CloudRelation): CloudRelation {
  if (current === 'in_sync') return 'local_changed'
  if (current === 'remote_changed') return 'both_changed'
  return current
}

function setRelation(next: CloudRelation): void {
  relation.value = next
  const current = checkResult.value
  if (current && current.relation !== next) {
    checkResult.value = { ...current, kind: next, relation: next }
  }
}

/**
 * 数据层只广播单调递增的脏计数；这里据此把关系从“一致/待拉回”
 * 推到“本机待上传/两端都有改动”，不轮询也不计算整树指纹。
 */
function onDataMutation(seq: number): void {
  latestMutationSeq = seq
  if (baselineMutationSeq === null || seq <= baselineMutationSeq) return
  if (state.value === 'checking' || state.value === 'syncing') return
  if (state.value !== 'connected' || !relation.value) return
  setRelation(promoteRelationForLocalMutation(relation.value))
}

async function ensureMutationSubscription(): Promise<void> {
  if (mutationUnsubscribe) return
  if (!mutationSubscriptionPromise) {
    mutationSubscriptionPromise = (async () => {
      const repository = await import('@/shared/storage/repository')
      latestMutationSeq = repository.getMutationSeq()
      mutationUnsubscribe = repository.subscribeDataMutation(onDataMutation)
    })()
  }
  try {
    await mutationSubscriptionPromise
  } catch (error) {
    mutationSubscriptionPromise = null
    throw error
  }
}

/**
 * 后台自动同步与当前页面属于不同扩展上下文。监听 CloudMeta 的持久化变化，
 * 让顶栏、最近同步时间和历史记录无需刷新页面即可跟上后台结果。
 */
async function ensureMetaSubscription(): Promise<void> {
  if (metaUnsubscribe) return
  if (!metaSubscriptionPromise) {
    metaSubscriptionPromise = (async () => {
      const storage = chrome?.storage
      if (!storage?.onChanged) return
      const current = await storage.local.get([K.CLOUD_META])
      const initial = current[K.CLOUD_META] as CloudMeta | undefined
      observedAutoSyncAt = initial?.lastAutoSyncAt || 0
      const handler = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string,
      ): void => {
        if (areaName !== 'local' || !changes[K.CLOUD_META]) return
        const next = changes[K.CLOUD_META].newValue as CloudMeta | undefined
        if (!next || typeof next !== 'object') {
          meta.value = null
          observeAccount(null)
          state.value = 'signed_out'
          return
        }
        meta.value = next
        observeAccount(next)
        if (!next.refreshToken) {
          state.value = 'signed_out'
          return
        }
        if (!activeSync && !refreshPromise && !relationProbePromise && state.value !== 'syncing') state.value = 'connected'
        const autoSyncAt = next.lastAutoSyncAt || 0
        if (autoSyncAt <= observedAutoSyncAt) return
        observedAutoSyncAt = autoSyncAt
        if (next.lastAutoResult === 'uploaded' || next.lastAutoResult === 'latest') {
          const revision = next.revision || 0
          const fingerprint = next.syncedFingerprint || ''
          checkResult.value = {
            kind: 'in_sync',
            relation: 'in_sync',
            remoteRevision: revision,
            remoteFingerprint: fingerprint,
            localFingerprint: fingerprint,
          }
          setRelation('in_sync')
          void import('@/shared/storage/repository').then(repository => {
            baselineMutationSeq = repository.getMutationSeq()
            latestMutationSeq = baselineMutationSeq
          }).catch(() => undefined)
        }
      }
      storage.onChanged.addListener(handler)
      metaUnsubscribe = () => storage.onChanged.removeListener(handler)
    })()
  }
  try {
    await metaSubscriptionPromise
  } catch {
    metaSubscriptionPromise = null
  }
}

export async function captureLocalSnapshot(store: AppStore): Promise<CapturedLocalSnapshot> {
  await ensureMutationSubscription()
  const [repository, eventLog] = await Promise.all([
    import('@/shared/storage/repository'),
    import('@/shared/utils/eventLog'),
  ])
  await repository.saveDataNow()
  await eventLog.flushEventQueue()
  if (!store.data) throw new Error('本机数据尚未就绪')
  const ui = await repository.loadUIPrefs()
  const mutationSeq = repository.getMutationSeq()
  latestMutationSeq = mutationSeq
  return {
    mutationSeq,
    snapshot: {
      data: store.data,
      ui,
      eventLog: await eventLog.readEventLog(),
    },
  }
}

function applyCheck(
  result: CloudCheckResult,
  snapshotMutationSeq?: number,
  currentMutationSeq = latestMutationSeq,
): void {
  checkResult.value = result
  checkResultAt = Date.now()
  checkResultMutationSeq = snapshotMutationSeq ?? currentMutationSeq
  checkResultAccountKey = activeAccountKey
  if (snapshotMutationSeq !== undefined) baselineMutationSeq = snapshotMutationSeq
  if (result.relation === 'idle') {
    relation.value = null
    return
  }
  const next = currentMutationSeq > (snapshotMutationSeq ?? currentMutationSeq)
    ? promoteRelationForLocalMutation(result.relation)
    : result.relation
  setRelation(next)
}

const CHECK_REUSE_WINDOW_MS = 5_000

function recentCheckResult(): CloudCheckResult | null {
  const result = checkResult.value
  if (!result || result.kind === 'idle') return null
  if (!checkResultAt || Date.now() - checkResultAt > CHECK_REUSE_WINDOW_MS) return null
  if (!checkResultAccountKey || checkResultAccountKey !== activeAccountKey) return null
  if (checkResultMutationSeq !== latestMutationSeq) return null
  return result
}

function preloadFromCheck(check: CloudCheckResult): CloudUploadPreload {
  const preloaded: CloudUploadPreload = { remoteRevision: check.remoteRevision }
  if (check.remoteState !== undefined) preloaded.remoteState = check.remoteState
  if (check.baselineState !== undefined) preloaded.baseline = check.baselineState
  if (Array.isArray(check.accountEvents)) preloaded.accountEvents = check.accountEvents
  if (check.remoteEmpty !== undefined) preloaded.remoteEmpty = check.remoteEmpty
  return preloaded
}

function accountKeyOf(value: CloudMeta | null): string {
  return value?.userId || value?.email || ''
}

function resetAccountState(): void {
  accountGeneration += 1
  relationProbePromise = null
  baselineMutationSeq = null
  checkResultAt = 0
  checkResultMutationSeq = 0
  checkResultAccountKey = ''
  relation.value = null
  checkResult.value = null
  errorMessage.value = ''
}

/** 账号变化时清掉旧账号状态，并让迟到响应失效。 */
function observeAccount(current: CloudMeta | null): void {
  const nextKey = accountKeyOf(current)
  if (nextKey === activeAccountKey) return
  activeAccountKey = nextKey
  resetAccountState()
}

async function checkCloudRelation(store: AppStore): Promise<CloudCheckResult | null> {
  const { sync } = await loadSharedModules()
  const startedGeneration = accountGeneration
  const startedAccountKey = activeAccountKey
  const captured = await captureLocalSnapshot(store)
  const result = await sync.checkRemote(captured.snapshot)
  const current = await sync.getCloudMeta()
  if (startedGeneration !== accountGeneration || startedAccountKey !== activeAccountKey) return null
  if (startedAccountKey && accountKeyOf(current) !== startedAccountKey) return null
  meta.value = current
  applyCheck(result, captured.mutationSeq, latestMutationSeq)
  if (!syncInProgress()) state.value = 'connected'
  return result
}

async function startRelationProbe(store: AppStore, force: boolean): Promise<CloudCheckResult | null> {
  if (syncInProgress()) return checkResult.value
  const current = meta.value
  const key = accountKeyOf(current)
  if (!envReady.value || !current?.refreshToken || !key) return null
  if (!force && !current.checkOnStart) return checkResult.value
  if (!force && autoProbedAccounts.has(key)) return checkResult.value
  if (relationProbePromise) return relationProbePromise

  autoProbedAccounts.add(key)
  const generation = accountGeneration
  if (!syncInProgress()) state.value = 'checking'
  errorMessage.value = ''
  const promise = (async () => {
    try {
      const result = await checkCloudRelation(store)
      if (generation !== accountGeneration) return null
      return result
    } catch (error) {
      if (generation === accountGeneration && !syncInProgress()) {
        state.value = 'error'
        errorMessage.value = messageOf(error)
      }
      // 自动探测是后台能力：失败已经落到 state / errorMessage，
      // 不得继续冒泡成 unhandledrejection 打断页面。
      return null
    }
  })()
  relationProbePromise = promise
  void promise.finally(() => {
    if (relationProbePromise === promise) relationProbePromise = null
  }).catch(() => undefined)
  return promise
}

/** 顶栏与设置页共用同一个启动探测；同一账号本轮只自动请求一次。 */
async function ensureRelationProbe(store: AppStore, force = false): Promise<CloudCheckResult | null> {
  if (syncInProgress()) return checkResult.value
  await refreshCloudStatus(false)
  if (syncInProgress()) return checkResult.value
  return startRelationProbe(store, force)
}

async function refreshCloudStatus(probeRemote = false, store?: AppStore): Promise<void> {
  await ensureMetaSubscription()
  if (activeSync) await activeSync
  if (refreshPromise) {
    await refreshPromise
    if (probeRemote && store) await startRelationProbe(store, false)
    return
  }
  refreshPromise = (async () => {
    try {
      const { client, sync } = await loadSharedModules()
      const [env, current] = await Promise.all([client.cloudEnv(), sync.getCloudMeta()])
      envReady.value = !!env
      meta.value = current
      observeAccount(current)
      if (!env) {
        observeAccount(null)
        if (!syncInProgress()) state.value = 'disabled'
        return
      }
      if (!current?.refreshToken) {
        if (!syncInProgress()) state.value = 'signed_out'
        return
      }
      if (!syncInProgress()) state.value = 'connected'
    } catch (error) {
      if (!syncInProgress()) {
        state.value = 'error'
        errorMessage.value = messageOf(error)
      }
    } finally {
      refreshPromise = null
    }
  })()
  await refreshPromise
  if (probeRemote && store) await startRelationProbe(store, false)
}

/**
 * 把云端或合并后的业务快照落回本机。
 * UI 偏好永远不写入：主题、布局、抽屉宽度仍由本机持有。
 * 普通卡附件恢复本机同 ID 元数据；策展附件以云端成员表为准，并清理已失去所有者的本机旧附件。
 */
async function applyCloudSnapshotToLocal(store: AppStore, snapshot: SnapshotState): Promise<void> {
  const repository = await import('@/shared/storage/repository')
  if (!store.data) throw new Error('本机数据尚未就绪')
  const { reconcileCloudStateAssets } = await import('@/shared/cloud/reconcileAssets')
  const { nextData, staleCurationAssets } = reconcileCloudStateAssets(store.data, snapshot.data)
  await repository.cloudRestoreAtomic({
    nextData,
    nextUi: null,
    eventLog: snapshot.eventLog,
  })
  await store.refreshAfterCloudRestore(nextData, null)
  if (staleCurationAssets.size) {
    const retained = new Set<string>()
    const collect = (owners?: { assets?: { id: string }[] }[]) => {
      for (const owner of owners || []) for (const asset of owner.assets || []) retained.add(asset.id)
    }
    collect(nextData.resources)
    collect(nextData.tasks)
    collect(nextData.curiosities)
    collect(nextData.argCards)
    collect(nextData.categories)
    const { deleteAsset } = await import('@/shared/storage/assets')
    const { sync } = await loadSharedModules()
    for (const [id, asset] of staleCurationAssets) {
      if (retained.has(id)) continue
      await deleteAsset(id).catch(() => {})
      await sync.deleteCurationAsset(asset).catch(() => {})
    }
  }
}

/** 恢复时把附件元数据按卡片 ID 重新挂回；附件本体始终留在本机。 */
async function restoreCloudSnapshot(
  store: AppStore,
  trigger: CloudSyncTrigger,
  knownBeforeManifest?: SyncManifest | null,
  preloaded?: CloudUploadPreload,
): Promise<{ revision: number }> {
  const { sync } = await loadSharedModules()
  const repository = await import('@/shared/storage/repository')
  if (!store.data) throw new Error('本机数据尚未就绪')
  const beforeMeta = await sync.getCloudMeta()
  const beforeRevision = beforeMeta?.revision || 0
  const beforeSnapshot = await captureLocalSnapshot(store)
  const beforeManifest = knownBeforeManifest
    || sync.buildSyncManifest(beforeSnapshot.snapshot, beforeRevision, beforeMeta?.syncedFingerprint || '')
  const downloaded = await sync.downloadNow(preloaded)
  await applyCloudSnapshotToLocal(store, downloaded.state)
  await sync.markDownloaded(
    downloaded.revision,
    downloaded.fingerprint,
    downloaded.manifest,
    downloaded.state,
  )
  await settleInSync(downloaded.revision, downloaded.fingerprint, repository.getMutationSeq())
  try {
    const receipt = sync.buildSyncReceipt({
      before: beforeManifest,
      after: downloaded.manifest,
      direction: 'download',
      trigger,
      fromRevision: beforeRevision,
      toRevision: downloaded.revision,
    })
    await recordReceiptBestEffort(receipt, beforeSnapshot.snapshot, {
      data: downloaded.state.data,
      ui: null,
      eventLog: downloaded.state.eventLog,
    })
  } catch (error) {
    console.warn('[cloud-sync] 拉回已完成，但同步回执生成失败', error)
  }
  return { revision: downloaded.revision }
}

/**
 * 上传/拉回成功后统一回写基线。这里重新读取 meta，确保最近同步时间、
 * revision 与快照指纹来自同一份持久化事实，而不是各分支手写一份状态。
 */
async function settleInSync(
  remoteRevision: number,
  fingerprint: string,
  mutationSeq: number,
): Promise<void> {
  const { sync } = await loadSharedModules()
  meta.value = await sync.getCloudMeta()
  baselineMutationSeq = mutationSeq
  latestMutationSeq = Math.max(latestMutationSeq, mutationSeq)
  checkResult.value = {
    kind: 'in_sync',
    relation: 'in_sync',
    remoteRevision,
    remoteFingerprint: fingerprint,
    localFingerprint: fingerprint,
  }
  checkResultAt = Date.now()
  checkResultMutationSeq = mutationSeq
  checkResultAccountKey = activeAccountKey
  setRelation(latestMutationSeq > mutationSeq ? 'local_changed' : 'in_sync')
  state.value = 'connected'
  errorMessage.value = ''
}

/**
 * 回执与动作载荷属于同步成功后的辅助处理。
 * 这里任何异常都只能留下“明细不完整”的告警，不能把已经完成的云写入改判为失败。
 */
async function recordReceiptBestEffort(
  receipt: CloudSyncReceipt,
  before: SnapshotState | null,
  after: SnapshotState | null,
): Promise<void> {
  try {
    const { sync } = await loadSharedModules()
    meta.value = await sync.appendSyncReceipt(receipt)
    await saveReceiptActions(receipt, before, after)
  } catch (error) {
    console.warn('[cloud-sync] 同步已完成，但明细或动作载荷生成失败', error)
  }
}

async function uploadSnapshot(
  store: AppStore,
  captured: CapturedLocalSnapshot,
  onDecision: DecisionHandler,
  trigger: CloudSyncTrigger,
  beforeManifest: SyncManifest | null,
  approvedRemoteRevision?: number,
  strategy: 'merge' | 'local' = 'merge',
  check?: CloudCheckResult,
): Promise<CloudSyncOutcome> {
  const { sync } = await loadSharedModules()
  const current = await sync.getCloudMeta()
  const uploaded = await sync.uploadNow(
    captured.snapshot,
    info => onDecision({
      relation: 'both_changed',
      remoteRevision: info.remoteRevision,
      localRevision: info.localRevision,
      mode: info.mode,
      conflicts: info.conflicts,
    }),
    approvedRemoteRevision,
    { strategy, preloaded: check ? preloadFromCheck(check) : undefined },
  )
  if (uploaded.kind === 'cancelled') {
    state.value = 'connected'
    return { kind: 'cancelled' }
  }
  if (uploaded.kind === 'download_requested') {
    const reusable: CloudUploadPreload | undefined = check && check.remoteRevision === uploaded.remoteRevision
      ? { accountEvents: check.accountEvents }
      : undefined
    const restored = await restoreCloudSnapshot(store, trigger, undefined, reusable)
    return { kind: 'downloaded', revision: restored.revision }
  }
  if (uploaded.merged) {
    await applyCloudSnapshotToLocal(store, uploaded.appliedState)
  }
  const repository = await import('@/shared/storage/repository')
  const mutationSeq = repository.getMutationSeq()
  await settleInSync(uploaded.revision, uploaded.fingerprint, mutationSeq)
  try {
    const receipt = sync.buildSyncReceipt({
      before: beforeManifest,
      after: uploaded.manifest,
      direction: uploaded.merged ? 'merge' : 'upload',
      trigger,
      fromRevision: current?.revision || 0,
      toRevision: uploaded.revision,
    })
    await recordReceiptBestEffort(receipt, uploaded.beforeState, uploaded.appliedState)
  } catch (error) {
    console.warn('[cloud-sync] 上传已完成，但同步回执生成失败', error)
  }
  return uploaded.merged
    ? { kind: 'merged', revision: uploaded.revision }
    : { kind: 'uploaded', revision: uploaded.revision }
}

async function runManualSync(
  store: AppStore,
  onDecision: DecisionHandler,
  trigger: CloudSyncTrigger,
): Promise<CloudSyncOutcome> {
  const { client, sync } = await loadSharedModules()
  const [env, initialMeta] = await Promise.all([client.cloudEnv(), sync.getCloudMeta()])
  let current = initialMeta
  envReady.value = !!env
  meta.value = current
  if (!env) {
    state.value = 'disabled'
    return { kind: 'needs_setup', state: 'disabled' }
  }
  if (!current?.refreshToken) {
    state.value = 'signed_out'
    return { kind: 'needs_setup', state: 'signed_out' }
  }

  errorMessage.value = ''

  const inFlightProbe = relationProbePromise
  if (inFlightProbe) await inFlightProbe.catch(() => null)
  current = (await sync.getCloudMeta()) || current
  meta.value = current

  const captured = await captureLocalSnapshot(store)
  let check = recentCheckResult()
  let checkWasFresh = false
  if (check && captured.mutationSeq !== checkResultMutationSeq) check = null
  if (!check) {
    check = await sync.checkRemote(captured.snapshot)
    checkWasFresh = true
    current = (await sync.getCloudMeta()) || current
    meta.value = current
    applyCheck(check, captured.mutationSeq, latestMutationSeq)
  }
  if (check.kind === 'idle') {
    state.value = 'signed_out'
    return { kind: 'needs_setup', state: 'signed_out' }
  }
  if (check.kind === 'in_sync') {
    await settleInSync(
      check.remoteRevision,
      check.remoteFingerprint || check.localFingerprint || '',
      captured.mutationSeq,
    )
    try {
      const receipt = sync.buildSyncReceipt({
        before: check.localManifest || null,
        after: check.localManifest || null,
        direction: 'latest',
        trigger,
        fromRevision: current?.revision || 0,
        toRevision: check.remoteRevision,
      })
      await recordReceiptBestEffort(receipt, captured.snapshot, captured.snapshot)
    } catch (error) {
      console.warn('[cloud-sync] 同步已完成，但“无需变更”回执生成失败', error)
    }
    return { kind: 'latest', revision: check.remoteRevision }
  }
  if (check.kind === 'empty_remote' || check.kind === 'local_changed') {
    return uploadSnapshot(store, captured, onDecision, trigger, check.localManifest || current?.localManifest || null, undefined, 'merge', check)
  }
  if (check.kind === 'remote_changed') {
    const preloaded: CloudUploadPreload = checkWasFresh
      ? preloadFromCheck(check)
      : { accountEvents: check.accountEvents }
    const restored = await restoreCloudSnapshot(store, trigger, check.localManifest || current?.localManifest || null, preloaded)
    return { kind: 'downloaded', revision: restored.revision }
  }
  // both_changed / unknown：先做三方合并；只有同一条记录同一字段出现不同值时，
  // 才把字段级冲突交给用户选择。不同记录、不同字段会直接取并集。
  return uploadSnapshot(
    store,
    captured,
    onDecision,
    trigger,
    check.localManifest || current?.localManifest || null,
    check.remoteRevision,
    'merge',
    check,
  )
}

async function manualSync(
  store: AppStore,
  onDecision: DecisionHandler,
  trigger: CloudSyncTrigger = 'settings',
): Promise<CloudSyncOutcome> {
  if (activeSync) {
    state.value = 'syncing'
    return activeSync
  }
  beginSyncPerf()
  markSyncVisible()
  state.value = 'syncing'
  errorMessage.value = ''
  activeSync = (async () => {
    let syncModule: Awaited<ReturnType<typeof loadSharedModules>>['sync'] | null = null
    let owner = ''
    try {
      const { sync } = await loadSharedModules()
      syncModule = sync
      owner = lockOwner('manual')
      if (!(await sync.acquireCloudSyncLock(owner))) {
        state.value = 'error'
        errorMessage.value = '已有同步任务正在运行，请稍后再试'
        return { kind: 'failed', message: errorMessage.value } as const
      }
      return await runManualSync(store, onDecision, trigger)
    } catch (error) {
      state.value = 'error'
      errorMessage.value = messageOf(error)
      return { kind: 'failed', message: errorMessage.value }
    } finally {
      if (syncModule && owner) await syncModule.releaseCloudSyncLock(owner).catch(() => {})
      finishSyncPerf()
      activeSync = null
    }
  })()
  return activeSync
}

async function uploadCurrent(store: AppStore, onDecision: DecisionHandler): Promise<CloudSyncOutcome> {
  state.value = 'syncing'
  const { sync } = await loadSharedModules()
  const owner = lockOwner('upload')
  if (!(await sync.acquireCloudSyncLock(owner))) {
    state.value = 'error'
    errorMessage.value = '已有同步任务正在运行，请稍后再试'
    throw new Error(errorMessage.value)
  }
  try {
    const current = await sync.getCloudMeta()
    const snapshot = await captureLocalSnapshot(store)
    return await uploadSnapshot(
      store,
      snapshot,
      onDecision,
      'settings',
      current?.localManifest || null,
      undefined,
      'local',
    )
  } catch (error) {
    const message = messageOf(error)
    state.value = 'error'
    errorMessage.value = message
    throw error
  } finally {
    await sync.releaseCloudSyncLock(owner).catch(() => {})
  }
}

async function downloadCurrent(store: AppStore): Promise<{ revision: number }> {
  state.value = 'syncing'
  const { sync } = await loadSharedModules()
  const owner = lockOwner('download')
  if (!(await sync.acquireCloudSyncLock(owner))) {
    state.value = 'error'
    errorMessage.value = '已有同步任务正在运行，请稍后再试'
    throw new Error(errorMessage.value)
  }
  try {
    return await restoreCloudSnapshot(store, 'settings')
  } catch (error) {
    state.value = 'error'
    errorMessage.value = messageOf(error)
    throw error
  } finally {
    await sync.releaseCloudSyncLock(owner).catch(() => {})
  }
}

async function loadSyncDetails(store: AppStore): Promise<CloudSyncDetails> {
  const { sync } = await loadSharedModules()
  const captured = await captureLocalSnapshot(store)
  try {
    const result = await sync.checkRemote(captured.snapshot)
    const current = await sync.getCloudMeta()
    meta.value = current
    return {
      localManifest: current?.localManifest || null,
      currentLocalManifest: result.localManifest || sync.buildSyncManifest(captured.snapshot, current?.revision || 0),
      remoteManifest: result.remoteManifest || current?.remoteManifest || null,
      remoteRevision: result.remoteRevision,
      remoteUpdatedAt: result.remoteUpdatedAt,
      cachedAt: current?.remoteManifestCachedAt,
    }
  } catch (error) {
    const current = await sync.getCloudMeta()
    meta.value = current
    return {
      localManifest: current?.localManifest || null,
      currentLocalManifest: sync.buildSyncManifest(captured.snapshot, current?.revision || 0),
      remoteManifest: current?.remoteManifest || null,
      remoteRevision: current?.remoteManifest?.revision || current?.revision || 0,
      cachedAt: current?.remoteManifestCachedAt,
      refreshError: messageOf(error),
    }
  }
}

async function loadReceiptActions(receiptId: string): Promise<CloudSyncReceiptAction[]> {
  return getReceiptActions(receiptId)
}

async function applyReceiptAction(
  store: AppStore,
  receiptId: string,
  key: string,
): Promise<{ ok: boolean; status: CloudSyncReceiptAction['status']; message: string }> {
  if (!store.data) return { ok: false, status: 'conflict', message: '本机数据尚未就绪' }
  const rows = await getReceiptActions(receiptId)
  const action = rows.find(row => row.key === key)
  if (!action) return { ok: false, status: 'readonly', message: '没有找到这条记录的本机动作载荷' }
  const { syncRecordDigest } = await import('@/shared/cloud/sync')
  const result = applyReceiptActionToData(store.data, action, syncRecordDigest)
  await setReceiptActionStatus(receiptId, key, result.status, result.ok ? undefined : result.message)
  if (result.ok) store.persist()
  return result
}

export interface UseCloudSyncReturn {
  state: Ref<CloudState>
  meta: Ref<CloudMeta | null>
  envReady: Ref<boolean | null>
  errorMessage: Ref<string>
  relation: Ref<CloudRelation | null>
  checkResult: Ref<CloudCheckResult | null>
  networkOnline: Ref<boolean>
  lastSyncAt: ComputedRef<number>
  lastSyncLabel: ComputedRef<string>
  latestReceipt: ComputedRef<CloudSyncReceipt | null>
  syncReceipts: ComputedRef<CloudSyncReceipt[]>
  relationActionLabel: ComputedRef<string>
  statusText: ComputedRef<string>
  statusDetail: ComputedRef<string>
  canSync: ComputedRef<boolean>
  setNetworkOnline: (value: boolean) => void
  refreshCloudStatus: (probeRemote?: boolean, store?: AppStore) => Promise<void>
  ensureRelationProbe: (store: AppStore, force?: boolean) => Promise<CloudCheckResult | null>
  checkCloudRelation: (store: AppStore) => Promise<CloudCheckResult | null>
  manualSync: (store: AppStore, onDecision: DecisionHandler, trigger?: CloudSyncTrigger) => Promise<CloudSyncOutcome>
  uploadCurrent: (store: AppStore, onDecision: DecisionHandler) => Promise<CloudSyncOutcome>
  downloadCurrent: (store: AppStore) => Promise<{ revision: number }>
  loadSyncDetails: (store: AppStore) => Promise<CloudSyncDetails>
  loadReceiptActions: (receiptId: string) => Promise<CloudSyncReceiptAction[]>
  applyReceiptAction: (store: AppStore, receiptId: string, key: string) => Promise<{ ok: boolean; status: CloudSyncReceiptAction['status']; message: string }>
}

export function useCloudSync(): UseCloudSyncReturn {
  return {
    state,
    meta,
    envReady,
    errorMessage,
    relation,
    checkResult,
    networkOnline,
    lastSyncAt,
    lastSyncLabel,
    latestReceipt,
    syncReceipts,
    relationActionLabel,
    statusText,
    statusDetail,
    canSync,
    setNetworkOnline,
    refreshCloudStatus,
    ensureRelationProbe,
    checkCloudRelation,
    manualSync,
    uploadCurrent,
    downloadCurrent,
    loadSyncDetails,
    loadReceiptActions,
    applyReceiptAction,
  }
}
