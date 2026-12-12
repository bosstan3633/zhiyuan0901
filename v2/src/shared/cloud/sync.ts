/**
 * 知源 · 云同步协调层（v4.0.1 · V4.7.9 T5 拆分收口）
 * 手动上传/下载 + 启动检查；冲突必须用户确认。
 * 普通卡附件与 AI 凭据不进云；策展节点附件只把 Blob 放入用户私有 Storage。
 *
 * 模块划分：
 *   · syncTypes.ts    共享类型定义
 *   · syncManifest.ts 快照脱敏、记录清单、差异对比、回执构造与内容指纹
 *   · syncAssets.ts   策展节点附件上传/下载与离线删除重试队列
 *   · sync.ts         本文件：元数据、基线、锁、账号事件收敛与上传/下载主协调
 */
import { currentDeviceId, mergeEventLogs, mergeImportedEventLog, type CardEvent } from '@/shared/utils/eventLog'
import { cloudEnv, cloud, CloudError, type CloudEnv, setCloudEnvOverride } from './client'
import { K, LOCAL_KEYS } from '@/shared/storage/keys'
import { pruneReceiptActions } from './syncActions'
import { stableStringify, syncRecordDigest } from './digest'
import { hasConflictChoices, mergeThreeWaySnapshots } from './threeWayMerge'
import type {
  CloudCheckResult,
  CloudMergeConflictInfo,
  CloudMeta,
  CloudRelation,
  CloudUploadOptions,
  CloudUploadPreload,
  CloudSyncBaseline,
  CloudSyncReceipt,
  CloudUploadDecision,
  SnapshotState,
  SyncManifest,
  UploadNowResult,
} from './syncTypes'
import {
  markCloudCheckStarted,
  markConflictReady,
  pauseCloudSyncDeadline,
  resumeCloudSyncDeadline,
} from './syncPerf'
import {
  buildSyncManifest,
  buildSyncReceipt,
  diffSyncManifests,
  fingerprintSnapshot,
  mergeV5IntoRawRemote,
  sanitizeCloudSnapshot,
  sanitizeSnapshot,
  syncDiffRows,
} from './syncManifest'
import { createCurationAssetSync, type CurationAssetContext } from './syncAssets'

export {
  syncRecordDigest,
  sanitizeSnapshot,
  sanitizeCloudSnapshot,
  buildSyncManifest,
  diffSyncManifests,
  syncDiffRows,
  buildSyncReceipt,
  fingerprintSnapshot,
}
export type {
  CloudMeta,
  SnapshotState,
  SyncManifestRecordType,
  SyncManifestRecord,
  SyncManifestCounts,
  SyncManifest,
  SyncManifestDiffRow,
  SyncManifestDiff,
  CloudSyncDirection,
  CloudSyncTrigger,
  CloudSyncReceiptRow,
  CloudSyncReceipt,
  CloudMergeConflictInfo,
  CloudUploadDecision,
  UploadNowResult,
  CloudRelation,
  CloudCheckResult,
  CloudSyncBaseline,
  CloudUploadOptions,
  CloudUploadPreload,
} from './syncTypes'
export type { CurationAssetContext }

const META_KEY = K.CLOUD_META
const LOCK_KEY = K.CLOUD_SYNC_LOCK
const BASELINE_KEY = K.CLOUD_SYNC_BASE
const REVISION_CONFLICT_MAX_RETRIES = 2
const CLOUD_SYNC_SCOPE_VERSION = 5
const ACCOUNT_EVENT_CACHE_TTL_MS = 15_000

/** 缓存最近一次拉取的原始云端快照（含 V4.x 全量字段），供 uploadNow 无损合并写回复用，避免重复拉取导致超时。 */
let lastRawRemoteCache: { userId: string; revision: number; state: SnapshotState } | null = null

async function readMeta(): Promise<CloudMeta | null> {
  try {
    const cs = chrome?.storage?.local
    if (!cs) return null
    const raw = (await cs.get([META_KEY]))[META_KEY]
    return raw && typeof raw === 'object' ? raw as CloudMeta : null
  } catch { return null }
}
async function writeMeta(patch: Partial<CloudMeta>): Promise<CloudMeta> {
  const cur = (await readMeta()) || ({ userId: '', email: '', refreshToken: '', revision: 0, checkOnStart: true } as CloudMeta)
  const next = { ...cur, ...patch }
  try { await chrome?.storage?.local?.set({ [META_KEY]: next }) } catch { /* noop */ }
  return next
}
export const getCloudMeta = readMeta

export async function getSyncBaseline(userId: string): Promise<CloudSyncBaseline | null> {
  if (!userId) return null
  try {
    const raw = (await chrome.storage.local.get([BASELINE_KEY]))[BASELINE_KEY] as CloudSyncBaseline | undefined
    if (!raw || raw.version !== 1 || raw.userId !== userId || !raw.state?.data) return null
    return raw
  } catch {
    return null
  }
}

export async function writeSyncBaseline(
  userId: string,
  state: SnapshotState,
  revision: number,
  fingerprint: string,
): Promise<void> {
  if (!userId) return
  const clean = sanitizeCloudSnapshot(state)
  const baseline: CloudSyncBaseline = {
    version: 1,
    userId,
    revision,
    fingerprint,
    capturedAt: Date.now(),
    state: clean,
  }
  await chrome.storage.local.set({ [BASELINE_KEY]: baseline })
}

export async function clearSyncBaseline(): Promise<void> {
  try { await chrome.storage.local.remove(BASELINE_KEY) } catch { /* noop */ }
}

export async function acquireCloudSyncLock(owner: string, leaseMs = 120_000): Promise<boolean> {
  try {
    const now = Date.now()
    const current = (await chrome.storage.local.get([LOCK_KEY]))[LOCK_KEY] as { owner?: string; expiresAt?: number } | undefined
    if (current?.owner && Number(current.expiresAt) > now) return false
    await chrome.storage.local.set({ [LOCK_KEY]: { owner, expiresAt: now + leaseMs } })
    const confirmed = (await chrome.storage.local.get([LOCK_KEY]))[LOCK_KEY] as { owner?: string } | undefined
    return confirmed?.owner === owner
  } catch {
    return true
  }
}

export async function releaseCloudSyncLock(owner: string): Promise<void> {
  try {
    const current = (await chrome.storage.local.get([LOCK_KEY]))[LOCK_KEY] as { owner?: string } | undefined
    if (current?.owner === owner) await chrome.storage.local.remove(LOCK_KEY)
  } catch { /* noop */ }
}

export async function setCheckOnStart(v: boolean): Promise<CloudMeta> {
  return writeMeta({ checkOnStart: v })
}

export async function setCurationAssetSyncEnabled(v: boolean): Promise<CloudMeta> {
  return writeMeta({ assetSyncEnabled: v })
}

export async function setAutoSyncEnabled(v: boolean): Promise<CloudMeta> {
  return writeMeta({
    autoSyncEnabled: v,
    nextAutoSyncAt: v ? Date.now() + 60 * 60_000 : undefined,
    ...(v ? {} : { lastAutoError: undefined }),
  })
}

export async function markAutoSyncResult(input: {
  result: NonNullable<CloudMeta['lastAutoResult']>
  at?: number
  error?: string
  nextAt?: number
}): Promise<CloudMeta> {
  const at = input.at || Date.now()
  return writeMeta({
    lastAutoAttemptAt: at,
    ...(input.result === 'uploaded' || input.result === 'latest' ? { lastAutoSyncAt: at } : {}),
    lastAutoResult: input.result,
    lastAutoError: input.error,
    nextAutoSyncAt: input.nextAt || at + 60 * 60_000,
  })
}

export async function setCloudEnv(env: CloudEnv | null): Promise<void> {
  return setCloudEnvOverride(env)
}

/** 同步回执只保留最近 20 条且最长 30 天；去重按 id，最新在前。 */
export async function appendSyncReceipt(receipt: CloudSyncReceipt): Promise<CloudMeta> {
  const current = await readMeta()
  const oldest = Date.now() - 30 * 24 * 60 * 60 * 1000
  const rows = [receipt, ...(current?.syncReceipts || [])]
    .filter((row, index, all) => all.findIndex(item => item.id === row.id) === index)
    .filter(row => row.at >= oldest)
    .slice(0, 20)
  const next = await writeMeta({ syncReceipts: rows })
  await pruneReceiptActions(rows)
  return next
}

let tokenCache: { accessToken: string; exp: number } | null = null
async function accessToken(env: CloudEnv, meta: CloudMeta, force = false): Promise<string> {
  const now = Date.now()
  if (!force && tokenCache && tokenCache.exp - now > 60_000) return tokenCache.accessToken
  const r = await cloud.refresh(env, meta.refreshToken)
  if (r.refresh_token && r.refresh_token !== meta.refreshToken) await writeMeta({ refreshToken: r.refresh_token })
  tokenCache = { accessToken: r.access_token, exp: now + 55 * 60_000 }
  return r.access_token
}

const ACCOUNT_EVENT_EPOCH = '1970-01-01T00:00:00.000Z'

function readAccountEventCursors(): Record<string, string> {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_KEYS.ACCOUNT_EVENT_CURSOR)
    const parsed = raw ? JSON.parse(raw) as Record<string, unknown> : {}
    return parsed && typeof parsed === 'object' ? Object.fromEntries(
      Object.entries(parsed).filter(([, value]) => typeof value === 'string'),
    ) as Record<string, string> : {}
  } catch {
    return {}
  }
}

function accountEventCursor(userId: string): string {
  return readAccountEventCursors()[userId] || ACCOUNT_EVENT_EPOCH
}

function writeAccountEventCursor(userId: string, cursor: string): void {
  try {
    const rows = readAccountEventCursors()
    rows[userId] = cursor
    globalThis.localStorage?.setItem(LOCAL_KEYS.ACCOUNT_EVENT_CURSOR, JSON.stringify(rows))
  } catch { /* 游标失败只会导致下次重叠读取，按事件 ID 去重仍安全 */ }
}

function accountEventRow(event: CardEvent) {
  return {
    id: event.id,
    device_id: event.deviceId || 'legacy',
    event_ts: new Date(event.ts || Date.now()).toISOString(),
    action: event.action,
    card_kind: event.kind,
    card_id: event.cardId || null,
    title_snapshot: (event.title || '').slice(0, 500),
    to_state: event.to || null,
    payload: event.to ? { to: event.to } : {},
  }
}

interface RemoteAccountEventCache {
  userId: string
  cursor: string
  fetchedAt: number
  events: CardEvent[]
}

let remoteAccountEventCache: RemoteAccountEventCache | null = null

function cachedRemoteAccountEvents(userId: string, cursor: string): CardEvent[] | null {
  const cached = remoteAccountEventCache
  if (!cached || cached.userId !== userId || cached.cursor !== cursor) return null
  if (Date.now() - cached.fetchedAt > ACCOUNT_EVENT_CACHE_TTL_MS) return null
  return cached.events
}

async function fetchRemoteAccountEvents(
  env: CloudEnv,
  token: string,
  meta: CloudMeta,
): Promise<{ events: CardEvent[]; fresh: boolean }> {
  const cursor = accountEventCursor(meta.userId)
  const cached = cachedRemoteAccountEvents(meta.userId, cursor)
  if (cached) return { events: cached, fresh: true }

  const remote: CardEvent[] = []
  try {
    let offset = 0
    let maxCreatedAt = cursor
    const PAGE_SIZE = 1000
    while (true) {
      const rows = await cloud.listAccountEvents(env, token, cursor, offset, PAGE_SIZE)
      if (!rows.length) break
      for (const row of rows) {
        remote.push({
          id: row.id,
          ts: Date.parse(row.event_ts) || Date.now(),
          action: row.action,
          kind: row.card_kind,
          title: row.title_snapshot || '（无标题）',
          cardId: row.card_id || '',
          ...(row.to_state ? { to: row.to_state } : {}),
          deviceId: row.device_id || 'legacy',
        })
        if (row.created_at > maxCreatedAt) maxCreatedAt = row.created_at
      }
      if (rows.length < PAGE_SIZE) break
      offset += rows.length
    }
    if (maxCreatedAt !== cursor) writeAccountEventCursor(meta.userId, maxCreatedAt)
    remoteAccountEventCache = {
      userId: meta.userId,
      cursor: maxCreatedAt,
      fetchedAt: Date.now(),
      events: remote,
    }
    return { events: remote, fresh: true }
  } catch {
    // 远端事件表不可用时仍保留本机事件；调用方会继续尝试只上传本机新增事件。
    const stale = remoteAccountEventCache?.userId === meta.userId
      ? remoteAccountEventCache.events
      : []
    return { events: stale, fresh: false }
  }
}

/**
 * 账号级事件收敛：
 * 1. 先取远端事件（短 TTL 内同一同步窗口只请求一次）；
 * 2. 只上传远端尚未存在的本机事件；
 * 3. 返回本地 + 远端并集。
 * 事件表尚未迁移时回退 snapshot 内事件，绝不让主数据同步整体失败。
 */
export async function reconcileAccountEvents(localEvents: CardEvent[]): Promise<CardEvent[]> {
  const local = mergeEventLogs(localEvents)
  const fallback = mergeEventLogs(local)
  try {
    const env = await cloudEnv()
    const meta = await readMeta()
    if (!env || !meta?.refreshToken) return fallback
    const token = await accessToken(env, meta)
    const fetched = await fetchRemoteAccountEvents(env, token, meta)
    const remote = fetched.events
    const remoteIds = new Set(remote.map(event => event.id))
    const ownDeviceId = currentDeviceId()
    const toUpload = local.filter(event =>
      !remoteIds.has(event.id)
      && (!event.deviceId || event.deviceId === 'legacy' || event.deviceId === ownDeviceId),
    )
    if (toUpload.length) {
      try {
        await cloud.upsertAccountEvents(env, token, meta.userId, toUpload.map(accountEventRow))
        if (fetched.fresh && remoteAccountEventCache?.userId === meta.userId) {
          remoteAccountEventCache = {
            ...remoteAccountEventCache,
            events: mergeEventLogs(remoteAccountEventCache.events, toUpload),
          }
        }
      } catch {
        // 上传失败不阻断后续合并；本机事件仍在本地日志中，下一次同步会再尝试。
      }
    }
    const merged = mergeEventLogs(local, remote, toUpload)
    await mergeImportedEventLog(merged)
    return merged
  } catch {
    return fallback
  }
}

export async function login(email: string, password: string): Promise<CloudMeta> {
  const env = await cloudEnv()
  if (!env) throw new Error('云端未配置')
  const r = await cloud.login(env, email.trim(), password)
  const previous = await readMeta()
  if (previous?.userId && previous.userId !== r.user.id) await clearSyncBaseline()
  remoteAccountEventCache = null
  const meta = await writeMeta({
    userId: r.user.id, email: r.user.email || email.trim(), refreshToken: r.refresh_token, checkOnStart: true,
  })
  tokenCache = { accessToken: r.access_token, exp: Date.now() + 55 * 60_000 }
  return meta
}

export async function logout(): Promise<void> {
  const env = await cloudEnv(); const meta = await readMeta()
  if (env && meta && tokenCache) { try { await cloud.logout(env, tokenCache.accessToken) } catch { /* noop */ } }
  tokenCache = null
  remoteAccountEventCache = null
  await clearSyncBaseline()
  try {
    if (meta?.autoSyncEnabled) {
      await chrome.storage.local.set({
        [META_KEY]: {
          userId: '',
          email: '',
          refreshToken: '',
          revision: 0,
          checkOnStart: true,
          autoSyncEnabled: true,
          nextAutoSyncAt: undefined,
          lastAutoResult: 'signed_out',
          lastAutoError: '账号已退出，自动同步已暂停',
        },
      })
    } else {
      await chrome?.storage?.local?.remove([META_KEY])
    }
  } catch { /* noop */ }
}

/** 比较本机、上次成功同步基线与云端三份干净快照。 */
export async function checkRemote(localSnapshot: SnapshotState): Promise<CloudCheckResult> {
  markCloudCheckStarted()
  const env = await cloudEnv(); const meta = await readMeta()
  if (!env || !meta?.refreshToken) return { kind: 'idle', relation: 'idle', remoteRevision: 0 }
  const localFingerprint = await fingerprintSnapshot(localSnapshot)
  const baselineState = await getSyncBaseline(meta.userId)
  const token = await accessToken(env, meta)
  const rows = await cloud.getSnapshot(env, token, meta.userId)
  if (!rows.length) {
    const accountEvents = await reconcileAccountEvents(localSnapshot.eventLog)
    await writeMeta({ lastCheckedAt: Date.now() })
    return {
      kind: 'empty_remote',
      relation: 'empty_remote',
      remoteRevision: 0,
      localFingerprint,
      baselineState,
      accountEvents,
      remoteState: null,
      remoteEmpty: true,
    }
  }
  const rem = rows[0]
  const rawRemoteState = (rem.state as SnapshotState) || null
  if (!rawRemoteState?.data || rawRemoteState.data.version !== 2) throw new Error('云端快照格式不兼容')
  lastRawRemoteCache = { userId: meta.userId, revision: rem.revision, state: rawRemoteState }
  const remoteState = sanitizeCloudSnapshot({
    data: rawRemoteState.data,
    ui: rawRemoteState.ui || null,
    eventLog: rawRemoteState.eventLog || [],
  })
  const remoteFingerprint = await fingerprintSnapshot(remoteState)
  const accountEvents = await reconcileAccountEvents(mergeEventLogs(localSnapshot.eventLog, remoteState.eventLog || []))
  const localManifest = buildSyncManifest({ ...localSnapshot, eventLog: accountEvents }, meta.revision || 0, localFingerprint)
  const remoteManifest = buildSyncManifest({
    data: remoteState.data,
    ui: remoteState.ui || null,
    eventLog: accountEvents,
  }, rem.revision, remoteFingerprint)
  await writeMeta({ lastCheckedAt: Date.now(), remoteManifest, remoteManifestCachedAt: Date.now() })
  const baseline = meta.syncedFingerprint
  let relation: CloudRelation
  const scopeCurrent = meta.syncScopeVersion === CLOUD_SYNC_SCOPE_VERSION
  if (localFingerprint === remoteFingerprint) {
    relation = 'in_sync'
    if (baseline !== localFingerprint || meta.revision !== rem.revision || !meta.localManifest || !scopeCurrent) {
      await writeMeta({
        syncedFingerprint: localFingerprint,
        syncScopeVersion: CLOUD_SYNC_SCOPE_VERSION,
        revision: rem.revision,
        localManifest,
        remoteManifest,
        remoteManifestCachedAt: Date.now(),
      })
    }
    await writeSyncBaseline(
      meta.userId,
      { data: remoteState.data, ui: null, eventLog: accountEvents },
      rem.revision,
      remoteFingerprint,
    )
  } else if (!baseline) relation = 'unknown'
  else if (!scopeCurrent) relation = 'both_changed'
  else if (localFingerprint !== baseline && remoteFingerprint === baseline) relation = 'local_changed'
  else if (localFingerprint === baseline && remoteFingerprint !== baseline) relation = 'remote_changed'
  else relation = 'both_changed'
  return {
    kind: relation,
    relation,
    remoteRevision: rem.revision,
    remoteUpdatedAt: rem.updated_at,
    localFingerprint,
    remoteFingerprint,
    localManifest,
    remoteManifest,
    hasBaseline: !!baselineState,
    remoteState,
    baselineState,
    accountEvents,
    remoteEmpty: false,
  }
}

export async function uploadNow(
  snap: SnapshotState,
  onConflict: (info: CloudMergeConflictInfo) => Promise<CloudUploadDecision>,
  approvedRemoteRevision?: number,
  options: CloudUploadOptions = {},
): Promise<UploadNowResult> {
  const env = await cloudEnv(); const meta = await readMeta()
  if (!env || !meta?.refreshToken) throw new Error('请先登录云端')
  const token = await accessToken(env, meta)
  const clean = sanitizeCloudSnapshot(snap)
  const localRevision = meta.revision || 0
  const metaUserId = meta.userId
  const preloaded = options.preloaded
  let initialApproval = approvedRemoteRevision
  let forceLocal = options.strategy === 'local'
  let baselineLoaded = false
  let baseline: CloudSyncBaseline | null = null

  clean.eventLog = Array.isArray(preloaded?.accountEvents)
    ? mergeEventLogs(clean.eventLog, preloaded.accountEvents)
    : await reconcileAccountEvents(clean.eventLog)

  async function resolvedBaseline(): Promise<CloudSyncBaseline | null> {
    if (baselineLoaded) return baseline
    baseline = preloaded && Object.prototype.hasOwnProperty.call(preloaded, 'baseline')
      ? preloaded.baseline || null
      : await getSyncBaseline(metaUserId)
    baselineLoaded = true
    return baseline
  }

  for (let attempt = 0; attempt <= REVISION_CONFLICT_MAX_RETRIES; attempt += 1) {
    let remote: { revision: number; updated_at: string; state: unknown } | undefined
    let usingPreloadedRemote = false
    if (attempt === 0 && preloaded && (preloaded.remoteEmpty || preloaded.remoteState)) {
      if (preloaded.remoteEmpty) {
        remote = undefined
      } else {
        remote = {
          revision: preloaded.remoteRevision ?? 0,
          updated_at: '',
          state: preloaded.remoteState,
        }
      }
      usingPreloadedRemote = true
    } else {
      const rows = await cloud.getSnapshot(env, token, meta.userId)
      remote = rows[0]
    }
    if (!remote) {
      let ins: { revision: number; updated_at: string }[]
      try {
        ins = await cloud.insertSnapshot(env, token, meta.userId, clean)
      } catch (error) {
        if (usingPreloadedRemote && attempt < REVISION_CONFLICT_MAX_RETRIES && error instanceof CloudError && error.status === 409) {
          continue
        }
        throw error
      }
      const rev = ins[0]?.revision ?? 1
      const fingerprint = await fingerprintSnapshot(clean)
      const manifest = buildSyncManifest(clean, rev, fingerprint)
      await writeMeta({
        revision: rev,
        syncedFingerprint: fingerprint,
        syncScopeVersion: CLOUD_SYNC_SCOPE_VERSION,
        lastUploadAt: Date.now(),
        localManifest: manifest,
        remoteManifest: manifest,
        remoteManifestCachedAt: Date.now(),
      })
      await writeSyncBaseline(meta.userId, clean, rev, fingerprint)
      return {
        kind: 'uploaded',
        revision: rev,
        fingerprint,
        manifest,
        beforeState: null,
        appliedState: clean,
        merged: false,
      }
    }

    const remoteState = remote.state as SnapshotState | null
    const beforeState = remoteState?.data?.version === 2
      ? usingPreloadedRemote
        ? remoteState
        : sanitizeCloudSnapshot({
          data: remoteState.data,
          ui: remoteState.ui || null,
          eventLog: remoteState.eventLog || [],
        })
      : null
    if (!beforeState) throw new Error('云端快照格式不兼容')
    clean.eventLog = mergeEventLogs(clean.eventLog, remoteState?.eventLog || [])

    baseline = await resolvedBaseline()
    const localState: SnapshotState = { data: clean.data, ui: null, eventLog: clean.eventLog }
    let candidate = localState
    let merged = false

    if (!forceLocal) {
      if (
        baseline
        && stableStringify(localState.data) === stableStringify(baseline.state.data)
        && stableStringify(beforeState.data) !== stableStringify(baseline.state.data)
      ) {
        return { kind: 'download_requested', remoteRevision: remote.revision }
      }
      const preview = mergeThreeWaySnapshots(baseline?.state || null, localState, beforeState)
      if (preview.conflicts.length) {
        markConflictReady()
        pauseCloudSyncDeadline()
        const decision = await onConflict({
          mode: 'merge',
          conflicts: preview.conflicts,
          remoteRevision: remote.revision,
          localRevision: baseline?.revision || localRevision,
        }).finally(resumeCloudSyncDeadline)
        if (decision.action === 'cancel') return { kind: 'cancelled', remoteRevision: remote.revision }
        if (decision.action === 'download') return { kind: 'download_requested', remoteRevision: remote.revision }
        if (decision.action === 'upload') {
          forceLocal = true
          candidate = localState
        } else if (decision.action === 'merge') {
          const resolved = mergeThreeWaySnapshots(baseline?.state || null, localState, beforeState, decision.choices)
          if (hasConflictChoices(resolved.conflicts, decision.choices)) {
            throw new Error('仍有同步冲突未选择处理方式，请重新检查后再同步')
          }
          candidate = resolved.state
          merged = true
        } else {
          throw new Error('同步冲突选择无效，请重新发起同步')
        }
      } else {
        candidate = preview.state
        const localChanged = !baseline || stableStringify(localState.data) !== stableStringify(baseline.state.data)
        const remoteChanged = !baseline || stableStringify(beforeState.data) !== stableStringify(baseline.state.data)
        merged = localChanged && remoteChanged
      }
    } else {
      const canUseInitialApproval = attempt === 0 && initialApproval === remote.revision
      if ((remote.revision !== localRevision || attempt > 0) && !canUseInitialApproval) {
        markConflictReady()
        pauseCloudSyncDeadline()
        const decision = await onConflict({
          mode: 'overwrite',
          conflicts: [],
          remoteRevision: remote.revision,
          localRevision,
        }).finally(resumeCloudSyncDeadline)
        if (decision.action === 'cancel') return { kind: 'cancelled', remoteRevision: remote.revision }
        if (decision.action === 'download') return { kind: 'download_requested', remoteRevision: remote.revision }
        if (decision.action === 'merge') {
          throw new Error('当前是整端覆盖操作，不能提交字段级合并选择')
        }
      }
    }
    initialApproval = undefined

    candidate = sanitizeCloudSnapshot(candidate)
    candidate.eventLog = mergeEventLogs(candidate.eventLog, remoteState?.eventLog || [])
    candidate = { data: candidate.data, ui: null, eventLog: candidate.eventLog }
    const fingerprint = await fingerprintSnapshot(candidate)

    if (stableStringify(candidate.data) === stableStringify(beforeState.data)) {
      const remoteFingerprint = await fingerprintSnapshot(beforeState)
      const manifest = buildSyncManifest(beforeState, remote.revision, remoteFingerprint)
      await writeMeta({
        revision: remote.revision,
        syncedFingerprint: remoteFingerprint,
        syncScopeVersion: CLOUD_SYNC_SCOPE_VERSION,
        lastUploadAt: Date.now(),
        localManifest: manifest,
        remoteManifest: manifest,
        remoteManifestCachedAt: Date.now(),
      })
      await writeSyncBaseline(meta.userId, beforeState, remote.revision, remoteFingerprint)
      return {
        kind: 'uploaded',
        revision: remote.revision,
        fingerprint: remoteFingerprint,
        manifest,
        beforeState,
        appliedState: beforeState,
        merged,
      }
    }

    // V5.1：写回云端时保留云端原有的 V4.x 退役字段；优先复用 checkRemote 缓存的原始远端快照，避免额外大请求超时
    let rawRemoteForMerge: SnapshotState | null = usingPreloadedRemote ? null : remoteState
    if (usingPreloadedRemote) {
      if (lastRawRemoteCache && lastRawRemoteCache.userId === meta.userId && lastRawRemoteCache.revision === remote.revision) {
        rawRemoteForMerge = lastRawRemoteCache.state
      } else {
        const freshRows = await cloud.getSnapshot(env, token, meta.userId)
        if (freshRows[0]?.state) {
          rawRemoteForMerge = freshRows[0].state as SnapshotState
          lastRawRemoteCache = { userId: meta.userId, revision: freshRows[0].revision, state: rawRemoteForMerge }
        }
      }
    }
    const payloadToUpload = mergeV5IntoRawRemote(candidate, rawRemoteForMerge)
    const upd = await cloud.updateSnapshot(env, token, meta.userId, remote.revision, payloadToUpload)
    if (upd.length) {
      const rev = upd[0].revision
      lastRawRemoteCache = { userId: meta.userId, revision: rev, state: payloadToUpload }
      const manifest = buildSyncManifest(candidate, rev, fingerprint)
      await writeMeta({
        revision: rev,
        syncedFingerprint: fingerprint,
        syncScopeVersion: CLOUD_SYNC_SCOPE_VERSION,
        lastUploadAt: Date.now(),
        localManifest: manifest,
        remoteManifest: manifest,
        remoteManifestCachedAt: Date.now(),
      })
      await writeSyncBaseline(meta.userId, candidate, rev, fingerprint)
      return {
        kind: 'uploaded',
        revision: rev,
        fingerprint,
        manifest,
        beforeState,
        appliedState: candidate,
        merged,
      }
    }
  }

  throw new Error('上传冲突：云端连续更新，已停止自动重试，请重新检查后再同步')
}

export async function downloadNow(
  preloaded?: CloudUploadPreload,
): Promise<{ state: SnapshotState; revision: number; fingerprint: string; manifest: SyncManifest }> {
  const env = await cloudEnv(); const meta = await readMeta()
  if (!env || !meta?.refreshToken) throw new Error('请先登录云端')
  const token = await accessToken(env, meta)
  let revision = preloaded?.remoteRevision || 0
  let st: SnapshotState | null = preloaded?.remoteState || null
  if (!st) {
    const rows = await cloud.getSnapshot(env, token, meta.userId)
    if (!rows.length) throw new Error('云端暂无快照')
    revision = rows[0].revision
    st = (rows[0].state as SnapshotState) || null
  }
  if (!st || !st.data || st.data.version !== 2) throw new Error('云端快照格式不兼容')
  const safe = sanitizeCloudSnapshot({
    data: st.data,
    ui: st.ui || null,
    eventLog: st.eventLog || [],
  })
  if (Array.isArray(preloaded?.accountEvents)) {
    safe.eventLog = mergeEventLogs(safe.eventLog, preloaded.accountEvents)
  } else {
    const localEventLog = await import('@/shared/utils/eventLog').then(module => module.readEventLog())
    safe.eventLog = await reconcileAccountEvents(mergeEventLogs(localEventLog, safe.eventLog))
  }
  const fingerprint = await fingerprintSnapshot(safe)
  return {
    state: safe,
    revision,
    fingerprint,
    manifest: buildSyncManifest(safe, revision, fingerprint),
  }
}

const curationAssets = createCurationAssetSync({ readMeta, accessToken })
export const uploadCurationAsset = curationAssets.uploadCurationAsset
export const downloadCurationAsset = curationAssets.downloadCurationAsset
export async function deleteCurationAsset(meta: Parameters<typeof curationAssets.deleteCurationAsset>[0]): Promise<void> {
  return curationAssets.deleteCurationAsset(meta)
}
export const retryPendingCurationAssets = curationAssets.retryPendingCurationAssets
export const retryPendingCurationAssetDeletes = curationAssets.retryPendingCurationAssetDeletes

export async function markDownloaded(
  revision: number,
  fingerprint: string,
  manifest?: SyncManifest,
  state?: SnapshotState,
): Promise<void> {
  await writeMeta({
    revision,
    syncedFingerprint: fingerprint,
    syncScopeVersion: CLOUD_SYNC_SCOPE_VERSION,
    lastDownloadAt: Date.now(),
    localManifest: manifest,
    remoteManifest: manifest,
    remoteManifestCachedAt: manifest ? Date.now() : undefined,
  })
  const meta = await readMeta()
  if (meta?.userId && state) await writeSyncBaseline(meta.userId, state, revision, fingerprint)
}
