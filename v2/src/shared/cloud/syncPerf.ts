/**
 * V4.8.3：云同步本地计时与请求计数。
 *
 * 只活在当前页面内存中：不写入 storage、不埋点、不外传。
 * 供设置页诊断、静态回归与性能排查读取最近一次手动同步。
 */

export interface CloudSyncPerfSnapshot {
  startedAt: number | null
  syncingAt: number | null
  clickToSyncingMs: number | null
  checkStartedAt: number | null
  conflictReadyAt: number | null
  checkToConflictReadyMs: number | null
  finishedAt: number | null
  totalMs: number | null
  httpRequests: number
}

const SYNC_HARD_DEADLINE_MS = 30_000

function emptySnapshot(): CloudSyncPerfSnapshot {
  return {
    startedAt: null,
    syncingAt: null,
    clickToSyncingMs: null,
    checkStartedAt: null,
    conflictReadyAt: null,
    checkToConflictReadyMs: null,
    finishedAt: null,
    totalMs: null,
    httpRequests: 0,
  }
}

let active: CloudSyncPerfSnapshot | null = null
let last = emptySnapshot()
let deadlineAt: number | null = null
let pausedRemainingMs: number | null = null

export function beginSyncPerf(startedAt = Date.now()): void {
  active = { ...emptySnapshot(), startedAt }
  deadlineAt = startedAt + SYNC_HARD_DEADLINE_MS
  pausedRemainingMs = null
}

export function markSyncVisible(at = Date.now()): void {
  if (!active || active.startedAt === null) return
  active.syncingAt = at
  active.clickToSyncingMs = Math.max(0, at - active.startedAt)
}

export function markCloudCheckStarted(at = Date.now()): void {
  if (!active) return
  active.checkStartedAt = at
}

export function markConflictReady(at = Date.now()): void {
  if (!active || active.checkStartedAt === null || active.conflictReadyAt !== null) return
  active.conflictReadyAt = at
  active.checkToConflictReadyMs = Math.max(0, at - active.checkStartedAt)
}

export function recordCloudRequest(): void {
  if (active) active.httpRequests += 1
}

/** 手动同步的剩余网络预算；未启动手动同步时返回 null。 */
export function cloudSyncDeadlineMs(now = Date.now()): number | null {
  if (pausedRemainingMs !== null) return pausedRemainingMs
  if (deadlineAt === null) return null
  return Math.max(0, deadlineAt - now)
}

/** 冲突选择属于用户思考时间，不消耗 8 秒网络预算。 */
export function pauseCloudSyncDeadline(now = Date.now()): void {
  if (deadlineAt === null || pausedRemainingMs !== null) return
  pausedRemainingMs = Math.max(0, deadlineAt - now)
  deadlineAt = null
}

export function resumeCloudSyncDeadline(now = Date.now()): void {
  if (pausedRemainingMs === null) return
  deadlineAt = now + pausedRemainingMs
  pausedRemainingMs = null
}

export function finishSyncPerf(at = Date.now()): void {
  if (!active) return
  active.finishedAt = at
  active.totalMs = active.startedAt === null ? null : Math.max(0, at - active.startedAt)
  last = { ...active }
  active = null
  deadlineAt = null
  pausedRemainingMs = null
}

/** 只读快照；同步进行中返回当前累计值，结束后返回最近一次完成值。 */
export function getLastSyncPerf(): Readonly<CloudSyncPerfSnapshot> {
  return { ...(active || last) }
}
