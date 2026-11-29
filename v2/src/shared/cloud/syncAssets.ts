/**
 * V4.7.9（T5）：策展节点附件云同步与离线删除重试队列（自 sync.ts 拆出）
 */
import type { AppData, AssetMeta } from '@/shared/models'
import { LOCAL_KEYS } from '@/shared/storage/keys'
import { getAssetBlob } from '@/shared/storage/assets'
import { cloudEnv, cloud, type CloudEnv } from './client'
import type { CloudMeta } from './syncTypes'

const CURATION_ASSET_BUCKET = 'curation-assets'

export interface CurationAssetContext {
  workspaceId: string
  nodeId: string
}

export interface CurationAssetDeps {
  readMeta: () => Promise<CloudMeta | null>
  accessToken: (env: CloudEnv, meta: CloudMeta, force?: boolean) => Promise<string>
}

interface PendingAssetDelete {
  path: string
  queuedAt: number
  attempts: number
  lastError?: string
}

function assetExt(meta: AssetMeta): string {
  const byName = meta.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]
  if (byName) return byName.toLowerCase()
  return meta.kind === 'image' ? 'png' : meta.kind === 'pdf' ? 'pdf' : 'html'
}

async function checksumOf(blob: Blob): Promise<string> {
  try {
    if (!globalThis.crypto?.subtle) return ''
    const digest = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch { return '' }
}

function readDeleteQueue(): PendingAssetDelete[] {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_KEYS.CURATION_ASSET_DELETE_QUEUE)
    const rows = raw ? JSON.parse(raw) as PendingAssetDelete[] : []
    return Array.isArray(rows) ? rows.filter(row => typeof row?.path === 'string' && row.path) : []
  } catch { return [] }
}

function writeDeleteQueue(rows: PendingAssetDelete[]): void {
  try {
    if (rows.length) globalThis.localStorage?.setItem(LOCAL_KEYS.CURATION_ASSET_DELETE_QUEUE, JSON.stringify(rows))
    else globalThis.localStorage?.removeItem(LOCAL_KEYS.CURATION_ASSET_DELETE_QUEUE)
  } catch { /* 隐私模式写不进时仍保留当前调用链错误提示 */ }
}

function enqueueAssetDelete(path: string, error?: unknown): void {
  const rows = readDeleteQueue()
  const current = rows.find(row => row.path === path)
  if (current) {
    current.attempts += 1
    current.lastError = error instanceof Error ? error.message : error ? String(error) : current.lastError
  } else {
    rows.push({
      path,
      queuedAt: Date.now(),
      attempts: 0,
      lastError: error instanceof Error ? error.message : error ? String(error) : undefined,
    })
  }
  writeDeleteQueue(rows)
}

function dequeueAssetDelete(path: string): void {
  writeDeleteQueue(readDeleteQueue().filter(row => row.path !== path))
}

export function createCurationAssetSync(deps: CurationAssetDeps) {
  async function uploadCurationAsset(meta: AssetMeta, blob: Blob, ctx: CurationAssetContext): Promise<AssetMeta> {
    meta.uploadState = 'pending'
    meta.lastError = undefined
    const env = await cloudEnv(); const cloudMeta = await deps.readMeta()
    if (!env || !cloudMeta?.refreshToken || cloudMeta.assetSyncEnabled === false) {
      meta.uploadState = 'local'
      return meta
    }
    try {
      const token = await deps.accessToken(env, cloudMeta)
      const path = `${cloudMeta.userId}/${ctx.workspaceId}/${ctx.nodeId}/${meta.id}.${assetExt(meta)}`
      meta.storagePath = path
      meta.checksum = await checksumOf(blob)
      await cloud.uploadStorageObject(env, token, CURATION_ASSET_BUCKET, path, blob)
      meta.uploadState = 'synced'
      meta.uploadedAt = Date.now()
      meta.retryCount = 0
    } catch (error) {
      meta.uploadState = 'failed'
      meta.lastError = error instanceof Error ? error.message : String(error)
      meta.retryCount = (meta.retryCount || 0) + 1
    }
    return meta
  }

  async function downloadCurationAsset(meta: AssetMeta): Promise<Blob | null> {
    if (!meta.storagePath) return null
    const env = await cloudEnv(); const cloudMeta = await deps.readMeta()
    if (!env || !cloudMeta?.refreshToken) return null
    const token = await deps.accessToken(env, cloudMeta)
    return cloud.downloadStorageObject(env, token, CURATION_ASSET_BUCKET, meta.storagePath)
  }

  async function deleteCurationAsset(meta: AssetMeta): Promise<void> {
    if (!meta.storagePath) return
    const env = await cloudEnv(); const cloudMeta = await deps.readMeta()
    if (!env || !cloudMeta?.refreshToken) {
      enqueueAssetDelete(meta.storagePath, '等待登录云端后重试')
      return
    }
    try {
      const token = await deps.accessToken(env, cloudMeta)
      await cloud.deleteStorageObject(env, token, CURATION_ASSET_BUCKET, meta.storagePath)
      dequeueAssetDelete(meta.storagePath)
    } catch (error) {
      enqueueAssetDelete(meta.storagePath, error)
      throw error
    }
  }

  let retryingCurationAssets: Promise<number> | null = null

  async function retryPendingCurationAssets(data: AppData): Promise<number> {
    if (retryingCurationAssets) return retryingCurationAssets
    retryingCurationAssets = (async () => {
      const cloudMeta = await deps.readMeta()
      if (!cloudMeta?.refreshToken || cloudMeta.assetSyncEnabled === false) return 0
      let changed = 0
      const retryOwner = async (assets: AssetMeta[] | undefined, ctx: CurationAssetContext) => {
        for (const asset of assets || []) {
          if (asset.uploadState === 'synced') continue
          const blob = await getAssetBlob(asset.id)
          if (!blob) continue
          const before = asset.uploadState
          await uploadCurationAsset(asset, blob, ctx)
          if (asset.uploadState !== before) changed++
        }
      }
      for (const category of data.categories || []) {
        if (category.deletedAt) continue
        await retryOwner(category.assets, {
          workspaceId: category.workspaceId,
          nodeId: category.id,
        })
      }
      for (const resource of data.resources || []) {
        if (!resource.isThesis || resource.deletedAt || !resource.workspaceId) continue
        await retryOwner(resource.assets, {
          workspaceId: resource.workspaceId,
          nodeId: resource.id,
        })
      }
      return changed
    })()
    try {
      return await retryingCurationAssets
    } finally {
      retryingCurationAssets = null
    }
  }

  async function retryPendingCurationAssetDeletes(): Promise<number> {
    const queue = readDeleteQueue()
    if (!queue.length) return 0
    const env = await cloudEnv(); const cloudMeta = await deps.readMeta()
    if (!env || !cloudMeta?.refreshToken) return 0
    const token = await deps.accessToken(env, cloudMeta)
    const failed: PendingAssetDelete[] = []
    let done = 0
    for (const row of queue) {
      try {
        await cloud.deleteStorageObject(env, token, CURATION_ASSET_BUCKET, row.path)
        done += 1
      } catch (error) {
        failed.push({
          ...row,
          attempts: row.attempts + 1,
          lastError: error instanceof Error ? error.message : String(error),
        })
      }
    }
    writeDeleteQueue(failed)
    return done
  }

  return {
    uploadCurationAsset,
    downloadCurationAsset,
    deleteCurationAsset,
    retryPendingCurationAssets,
    retryPendingCurationAssetDeletes,
  }
}
