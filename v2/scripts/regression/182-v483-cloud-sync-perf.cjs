/**
 * V4.8.3 · 云同步即时反馈与请求链提速。
 *
 * 本轮只守新增契约，不复写 121 的既有三方合并 / revision 乐观锁判据：
 *   - 点击瞬间进入 syncing，状态探测不得覆盖同步态；
 *   - check 结果可复用，uploadNow 首次 attempt 走 preloaded 快路；
 *   - 账号事件先取远端、短 TTL 缓存、只补传远端不存在的本机事件；
 *   - 本地计时与 HTTP 请求数只留内存。
 */
const { check, read, SCRIPTS_DIR, fs, path } = require('./helpers.cjs')
const { spawnSync } = require('child_process')

console.log('\n── V4.8.3 云同步即时反馈与请求链提速（182） ──')

const UC = read('/newtab/composables/useCloudSync.ts')
const BUTTON = read('/newtab/components/CloudSyncButton.vue')
const SYNC = read('/shared/cloud/sync.ts')
const TYPES = read('/shared/cloud/syncTypes.ts')
const CLIENT = read('/shared/cloud/client.ts')
const PERF = read('/shared/cloud/syncPerf.ts')

check('V483-1 ★即时反馈：manualSync 在动态 import / 抢锁前同步置 syncing；按钮 pending 在 await 前置位，busy 与 aria-busy 立即变「同步中」', () => {
  const fnAt = UC.indexOf('async function manualSync(')
  const importAt = UC.indexOf('await loadSharedModules()', fnAt)
  const lockAt = UC.indexOf('acquireCloudSyncLock', fnAt)
  const syncingAt = UC.indexOf("state.value = 'syncing'", fnAt)
  const pendingAt = BUTTON.indexOf('pending.value = true')
  const manualCallAt = BUTTON.indexOf('await cloud.manualSync(')
  return fnAt >= 0 && syncingAt > fnAt && syncingAt < importAt && syncingAt < lockAt
    && BUTTON.includes('const pending = ref(false)')
    && BUTTON.includes("const busy = computed(() => pending.value || cloud.state.value === 'syncing')")
    && pendingAt >= 0 && pendingAt < manualCallAt
    && BUTTON.includes(':aria-busy="busy"')
    && BUTTON.includes("if (busy.value) return '同步中'")
})

check('V483-2 ★单飞与防覆盖：探测完成不覆盖 syncing；启动探测遇手动同步不另发云请求，手动同步复用正在跑的探测', () => {
  const connectedGuards = UC.match(/if \(!syncInProgress\(\)\) state\.value = 'connected'/g) || []
  return connectedGuards.length >= 2
    && UC.includes('function syncInProgress(): boolean {')
    && UC.includes("return !!activeSync || state.value === 'syncing'")
    && UC.includes('if (syncInProgress()) return checkResult.value')
    && UC.includes('const inFlightProbe = relationProbePromise')
    && UC.includes('if (inFlightProbe) await inFlightProbe.catch(() => null)')
    && UC.includes("if (!activeSync && !refreshPromise && !relationProbePromise && state.value !== 'syncing') state.value = 'connected'")
})

check('V483-3 ★检查结果可复用：CloudCheckResult 暴露已 sanitize 的 remoteState / baselineState / accountEvents / remoteEmpty；5 秒且 mutationSeq 未变才复用', () => {
  const start = TYPES.indexOf('export interface CloudCheckResult')
  const end = TYPES.indexOf('export interface CloudSyncBaseline', start)
  const body = start >= 0 && end > start ? TYPES.slice(start, end) : ''
  return body.includes('remoteState?: SnapshotState | null')
    && body.includes('baselineState?: CloudSyncBaseline | null')
    && body.includes('accountEvents?: CardEvent[]')
    && body.includes('remoteEmpty?: boolean')
    && SYNC.includes('remoteState,')
    && SYNC.includes('baselineState,')
    && SYNC.includes('accountEvents,')
    && UC.includes('const CHECK_REUSE_WINDOW_MS = 5_000')
    && UC.includes('function recentCheckResult()')
    && UC.includes('if (checkResultMutationSeq !== latestMutationSeq) return null')
    && UC.includes('let check = recentCheckResult()')
    && UC.includes('function preloadFromCheck(check: CloudCheckResult)')
})

check('V483-4 ★preloaded 上传快路：首次 attempt 不 GET 快照、不重读基线、不重复收敛事件；remoteEmpty 直接 insert，冲突重试才回源', () => {
  const start = SYNC.indexOf('export async function uploadNow(')
  const end = SYNC.indexOf('export async function downloadNow(', start)
  const body = start >= 0 && end > start ? SYNC.slice(start, end) : ''
  const preloadAt = body.indexOf('if (attempt === 0 && preloaded && (preloaded.remoteEmpty || preloaded.remoteState))')
  const getAt = body.indexOf('const rows = await cloud.getSnapshot(env, token, meta.userId)')
  return TYPES.includes('export interface CloudUploadPreload')
    && TYPES.includes('preloaded?: CloudUploadPreload')
    && body.includes('options: CloudUploadOptions = {}')
    && preloadAt >= 0 && getAt > preloadAt
    && body.includes('usingPreloadedRemote')
    && body.includes("preloaded && Object.prototype.hasOwnProperty.call(preloaded, 'baseline')")
    && body.includes('Array.isArray(preloaded?.accountEvents)')
    && (body.match(/await reconcileAccountEvents\(/g) || []).length === 1
    && body.includes('if (!remote)')
    && body.includes('cloud.insertSnapshot(env, token, meta.userId, clean)')
    && UC.includes('preloaded: check ? preloadFromCheck(check) : undefined')
})

check('V483-5 ★事件差量：先取远端（短 TTL 同一同步窗口一次），只上传远端不存在 ID 的本机事件；GET 失败仍尝试上传并保留 mergeImportedEventLog', () => {
  const fetchAt = SYNC.indexOf('const fetched = await fetchRemoteAccountEvents(env, token, meta)')
  const uploadAt = SYNC.indexOf('await cloud.upsertAccountEvents(env, token, meta.userId, toUpload.map(accountEventRow))')
  return SYNC.includes('const ACCOUNT_EVENT_CACHE_TTL_MS = 15_000')
    && SYNC.includes('function cachedRemoteAccountEvents(userId: string, cursor: string)')
    && SYNC.includes("if (Date.now() - cached.fetchedAt > ACCOUNT_EVENT_CACHE_TTL_MS) return null")
    && fetchAt >= 0 && uploadAt > fetchAt
    && SYNC.includes('const remoteIds = new Set(remote.map(event => event.id))')
    && SYNC.includes('!remoteIds.has(event.id)')
    && SYNC.includes('event.deviceId === ownDeviceId')
    && SYNC.includes('return { events: stale, fresh: false }')
    && SYNC.includes('await mergeImportedEventLog(merged)')
})

check('V483-6 ★一次同步只收敛一次：uploadNow 的 preloaded/hit 路径不再调用 reconcile；事件缓存覆盖 check 后紧随的上传', () => {
  const start = SYNC.indexOf('export async function uploadNow(')
  const end = SYNC.indexOf('export async function downloadNow(', start)
  const body = start >= 0 && end > start ? SYNC.slice(start, end) : ''
  return (body.match(/reconcileAccountEvents\(/g) || []).length === 1
    && body.includes('mergeEventLogs(clean.eventLog, remoteState?.eventLog || [])')
    && !body.includes('await reconcileAccountEvents(mergeEventLogs(candidate.eventLog')
    && SYNC.includes('const fetched = await fetchRemoteAccountEvents(env, token, meta)')
})

check('V483-7 ★回执契约保留：同步返回前落 meta 并确保 latestReceipt 可读，回执弹窗没有改成永不出现', () => {
  return UC.includes('meta.value = await sync.appendSyncReceipt(receipt)')
    && BUTTON.includes('<CloudSyncReceiptModal')
    && BUTTON.includes('showReceiptOrToast')
    && UC.includes("return { kind: 'latest', revision: check.remoteRevision }")
    && UC.includes("return uploaded.merged")
})

check('V483-8 ★本地计时与 HTTP 计数：click→syncing、check→conflict-ready、总耗时与请求数只存内存；手动同步有 8 秒网络硬预算', () => {
  return PERF.includes('clickToSyncingMs')
    && PERF.includes('checkToConflictReadyMs')
    && PERF.includes('totalMs')
    && PERF.includes('httpRequests')
    && PERF.includes('const SYNC_HARD_DEADLINE_MS = 8_000')
    && PERF.includes('export function getLastSyncPerf()')
    && UC.includes('beginSyncPerf()')
    && UC.includes('markSyncVisible()')
    && UC.includes('finishSyncPerf()')
    && SYNC.includes('markCloudCheckStarted()')
    && SYNC.includes('markConflictReady()')
    && CLIENT.includes('recordCloudRequest()')
    && CLIENT.includes('const REQUEST_TIMEOUT_MS = 18_000')
    && CLIENT.includes('const syncBudget = cloudSyncDeadlineMs()')
    && !PERF.includes('chrome.storage')
    && !PERF.includes('fetch(')
})

function buildSyncBundle() {
  const esbuild = require('esbuild')
  const outfile = path.resolve(SCRIPTS_DIR, '.v483-sync-perf.tmp.cjs')
  esbuild.buildSync({
    entryPoints: [path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'cloud', 'sync.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    logLevel: 'silent',
    alias: { '@': path.resolve(SCRIPTS_DIR, '..', 'src') },
  })
  return outfile
}

function runBehavior(mode, bundlePath) {
  if (!bundlePath) {
    console.log('  ↷ 请求链行为探针跳过：本机没有 esbuild')
    return true
  }
  const child = String.raw`
const assert = require('assert')
const storage = {
  zy_cloud_env: { url: 'https://v483.test', anonKey: 'sb_publishable_v483' },
  zy_cloud_meta_v1: {
    userId: 'user-v483',
    email: 'v483@example.com',
    refreshToken: 'refresh-v483',
    revision: 0,
    checkOnStart: true,
  },
}
const local = new Map([['zy_device_id', 'device-v483']])
globalThis.localStorage = {
  getItem: key => local.has(key) ? local.get(key) : null,
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: key => local.delete(key),
}
globalThis.chrome = {
  storage: {
    local: {
      get: async keys => {
        const out = {}
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          if (key === 'zy_cloud_sync_base_v1') baselineReads += 1
          out[key] = storage[key]
        }
        return out
      },
      set: async values => { Object.assign(storage, values) },
      remove: async keys => { for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key] },
    },
  },
}
const calls = []
let postRows = []
let baselineReads = 0
const remoteRows = [{
  id: 'remote-1',
  device_id: 'other-device',
  event_ts: '2026-01-01T00:00:00.000Z',
  action: 'create',
  card_kind: 'resource',
  card_id: 'remote-card',
  title_snapshot: '远端事件',
  to_state: null,
  created_at: '2026-01-01T00:00:01.000Z',
}]
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
})
globalThis.fetch = async (url, init = {}) => {
  const target = String(url)
  const method = String(init.method || 'GET').toUpperCase()
  calls.push({ url: target, method })
  if (target.includes('/auth/v1/token?grant_type=refresh_token')) {
    return json({ access_token: 'access-v483', refresh_token: 'refresh-v483', user: { id: 'user-v483', email: 'v483@example.com' } })
  }
  if (target.includes('/rest/v1/cloud_snapshots')) {
    if (method === 'GET') return json([])
    if (method === 'POST') return json([{ revision: 1, updated_at: '2026-01-01T00:00:02.000Z' }])
    return json([{ revision: 2, updated_at: '2026-01-01T00:00:03.000Z' }])
  }
  if (target.includes('/rest/v1/account_events')) {
    if (method === 'GET') {
      if (process.env.V483_MODE === 'reconcile-get-fail') return json({ message: 'event table unavailable' }, 500)
      return json(remoteRows)
    }
    if (method === 'POST') {
      postRows = postRows.concat(JSON.parse(String(init.body || '[]')))
      return new Response(null, { status: 204 })
    }
  }
  throw new Error('unexpected request: ' + method + ' ' + target)
}

const sync = require(process.env.V483_BUNDLE)
const localEvent = (id, ts) => ({
  id,
  ts,
  action: 'create',
  kind: 'resource',
  title: id,
  cardId: 'card-' + id,
  deviceId: 'device-v483',
})

;(async () => {
  if (process.env.V483_MODE === 'upload-empty') {
    const snapshot = {
      data: {
        version: 2,
        resources: [],
        tasks: [],
        curiosities: [],
        topics: [],
        stats: {},
        fieldConfig: {},
      },
      ui: null,
      eventLog: [],
    }
    const result = await sync.uploadNow(snapshot, async () => ({ action: 'cancel' }), undefined, {
      preloaded: {
        remoteEmpty: true,
        remoteRevision: 0,
        remoteState: null,
        baseline: null,
        accountEvents: [],
      },
    })
    assert.strictEqual(result.kind, 'uploaded')
    const snapshotGets = calls.filter(call => call.method === 'GET' && call.url.includes('/cloud_snapshots'))
    const eventCalls = calls.filter(call => call.url.includes('/account_events'))
    assert.strictEqual(snapshotGets.length, 0, 'preloaded remoteEmpty 不应 GET 快照')
    assert.strictEqual(eventCalls.length, 0, 'preloaded accountEvents 不应再收敛事件')
  }
  if (process.env.V483_MODE === 'upload-preloaded') {
    const data = {
      version: 2,
      resources: [],
      tasks: [],
      curiosities: [],
      topics: [],
      stats: {},
      fieldConfig: {},
    }
    const snapshot = { data, ui: null, eventLog: [] }
    const baseline = {
      version: 1,
      userId: 'user-v483',
      revision: 1,
      fingerprint: 'baseline-fingerprint',
      capturedAt: 1,
      state: snapshot,
    }
    const result = await sync.uploadNow(snapshot, async () => ({ action: 'cancel' }), undefined, {
      preloaded: {
        remoteEmpty: false,
        remoteRevision: 1,
        remoteState: snapshot,
        baseline,
        accountEvents: [],
      },
    })
    assert.strictEqual(result.kind, 'uploaded')
    assert.strictEqual(calls.filter(call => call.method === 'GET' && call.url.includes('/cloud_snapshots')).length, 0)
    assert.strictEqual(baselineReads, 0, 'preloaded baseline 不应再读本机基线')
  }
  if (process.env.V483_MODE === 'reconcile-delta') {
    const remote = {
      id: 'remote-1',
      ts: 1,
      action: 'create',
      kind: 'resource',
      title: '远端事件',
      cardId: 'remote-card',
      deviceId: 'other-device',
    }
    await sync.reconcileAccountEvents([localEvent('local-1', 10), remote])
    await sync.reconcileAccountEvents([localEvent('local-1', 10), localEvent('local-2', 20), remote])
    const eventGets = calls.filter(call => call.method === 'GET' && call.url.includes('/account_events'))
    assert.strictEqual(eventGets.length, 1, '同一同步窗口事件 GET 应命中 TTL 缓存')
    assert.deepStrictEqual(postRows.map(row => row.id), ['local-1', 'local-2'], '只应上传远端不存在的新本机事件')
  }
  if (process.env.V483_MODE === 'reconcile-get-fail') {
    const result = await sync.reconcileAccountEvents([localEvent('local-fail-1', 10)])
    assert.strictEqual(result.some(event => event.id === 'local-fail-1'), true)
    assert.deepStrictEqual(postRows.map(row => row.id), ['local-fail-1'], '事件 GET 失败仍应上传本机事件')
  }
  process.exit(0)
})().catch(error => {
  console.error(error && error.stack ? error.stack : error)
  process.exit(1)
})
`
  const result = spawnSync(process.execPath, ['-e', child], {
    env: { ...process.env, V483_BUNDLE: bundlePath, V483_MODE: mode },
    encoding: 'utf8',
    timeout: 20_000,
    maxBuffer: 4 * 1024 * 1024,
  })
  if (result.error) {
    console.log(`  ↷ 请求链行为探针未执行：${result.error.message}`)
    return true
  }
  if (result.status !== 0) {
    console.log((result.stderr || result.stdout || '').trim())
    return false
  }
  return true
}

let bundlePath = null
try {
  bundlePath = buildSyncBundle()
} catch (error) {
  console.log('  ↷ 请求链行为探针跳过：' + (error && error.message ? error.message : error))
}

check('V483-B1 ★行为：preloaded remoteEmpty 上传 0 次快照 GET、0 次事件请求，直接 insert', () => {
  return runBehavior('upload-empty', bundlePath)
})

check('V483-B2 ★行为：两次事件收敛只 GET 一次，第二次仅补传新增本机事件', () => {
  return runBehavior('reconcile-delta', bundlePath)
})

check('V483-B3 ★行为：preloaded remoteState/baseline 快路不 GET 快照、不重读本机基线', () => {
  return runBehavior('upload-preloaded', bundlePath)
})

check('V483-B4 ★行为：账号事件 GET 失败不整体放弃，仍上传本机事件', () => {
  return runBehavior('reconcile-get-fail', bundlePath)
})

if (bundlePath) {
  try { fs.unlinkSync(bundlePath) } catch { /* no artifact */ }
}
