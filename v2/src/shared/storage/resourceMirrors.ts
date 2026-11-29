import type { AppData, CurationProjection, ResourceCard, ResourceFolderMirror, SupportLink } from '@/shared/models'

/**
 * V4.7.9（T1）：轻量只读资源快照白名单。
 * 仅保留展示、直达、筛选、标签与附件引用所需的稳定字段，剔除软删/生命周期/自定义字段等冗余载荷，
 * 避免全量 JSON 深拷贝放大 storage.local 体积与详情抽屉读写开销。
 */
export function cloneResourceMirrorSnapshot(resource: ResourceCard): ResourceCard {
  const linkSlots = resource.linkSlots
    ? Object.fromEntries(Object.entries(resource.linkSlots).filter(([, v]) => typeof v === 'string' && v.trim()))
    : undefined
  return {
    id: resource.id,
    kind: 'resource',
    title: resource.title || '',
    linkType: resource.linkType || 'url',
    link: resource.link || '',
    ...(linkSlots && Object.keys(linkSlots).length ? { linkSlots } : {}),
    ...(resource.description ? { description: resource.description } : {}),
    workspaceId: resource.workspaceId || '',
    ...(resource.categoryId ? { categoryId: resource.categoryId } : {}),
    ...(resource.sourceType ? { sourceType: resource.sourceType } : {}),
    tags: Array.isArray(resource.tags) ? [...resource.tags] : [],
    pinned: !!resource.pinned,
    ...(resource.starred ? { starred: true } : {}),
    callCount: Number(resource.callCount) || 0,
    ...(resource.lastCalledAt ? { lastCalledAt: resource.lastCalledAt } : {}),
    ...(resource.assets?.length ? { assets: resource.assets.map(a => ({ ...a })) } : {}),
    customFields: {},
    createdAt: resource.createdAt || Date.now(),
    updatedAt: resource.updatedAt || Date.now(),
  }
}

/** 幂等清理已有快照中的冗余字段（旧版本全量克隆残留）。 */
function slimSnapshotInPlace(snapshot: ResourceCard): boolean {
  const dirty = snapshot.deletedAt !== undefined
    || snapshot.lifecycleArchived !== undefined
    || snapshot.snoozedUntil !== undefined
    || snapshot.coolingDays !== undefined
    || snapshot.aiTouchedAt !== undefined
    || snapshot.sourceCaptureId !== undefined
    || snapshot.curOrder !== undefined
    || snapshot.curCatId !== undefined
    || (snapshot.customFields && Object.keys(snapshot.customFields).length > 0)
  if (!dirty) return false
  const slim = cloneResourceMirrorSnapshot(snapshot)
  for (const key of Object.keys(snapshot)) delete (snapshot as unknown as Record<string, unknown>)[key]
  Object.assign(snapshot, slim)
  return true
}

/**
 * V4.2.0 幂等补水 + V4.7.9 快照瘦身：
 * - 新挂载写入轻量独立快照；
 * - 旧 SupportLink / CurationProjection / ResourceFolderMirror / TopicResourceLink 补水并清理冗余快照字段；
 * - 真身已被硬删且旧记录没有快照时无法凭空恢复，保持原样并交由现有悬空清理处理。
 */
export function hydrateResourceMirrorSnapshots(d: AppData): number {
  const byId = new Map((d.resources || []).map(resource => [resource.id, resource]))
  let changed = 0
  for (const link of d.supportLinks || []) {
    if (link.snapshot) {
      if (slimSnapshotInPlace(link.snapshot)) changed++
      continue
    }
    const source = byId.get(link.resourceId)
    if (!source) continue
    link.snapshot = cloneResourceMirrorSnapshot(source)
    changed++
  }
  for (const projection of d.curationProjections || []) {
    if (projection.kind !== 'card' || !projection.cardId) continue
    if (projection.snapshot) {
      if (slimSnapshotInPlace(projection.snapshot)) changed++
      continue
    }
    const source = byId.get(projection.cardId)
    if (!source) continue
    projection.snapshot = cloneResourceMirrorSnapshot(source)
    changed++
  }
  for (const mirror of d.resourceFolderMirrors || []) {
    if (mirror.snapshot) {
      if (slimSnapshotInPlace(mirror.snapshot)) changed++
      continue
    }
    const source = byId.get(mirror.resourceId)
    if (!source) continue
    mirror.snapshot = cloneResourceMirrorSnapshot(source)
    changed++
  }
  for (const link of d.topicResourceLinks || []) {
    if (link.snapshot) {
      if (slimSnapshotInPlace(link.snapshot)) changed++
      continue
    }
    const source = byId.get(link.resourceId)
    if (!source) continue
    link.snapshot = cloneResourceMirrorSnapshot(source)
    changed++
  }
  return changed
}

/** 任务关联展示优先使用挂载时快照；旧记录才回退到真身。 */
export function resourceOfSupportLink(d: AppData, link: SupportLink): ResourceCard | null {
  if (link.snapshot) return link.snapshot
  return d.resources.find(resource => resource.id === link.resourceId && !resource.deletedAt) || null
}

/** 策展投射展示优先使用挂载时快照；旧记录才回退到真身。 */
export function resourceOfCurationProjection(
  d: AppData,
  projection: CurationProjection,
): ResourceCard | null {
  if (projection.snapshot) return projection.snapshot
  const id = projection.cardId || ''
  if (!id) return null
  return d.resources.find(resource => resource.id === id && !resource.deletedAt) || null
}

/** 常用夹镜像展示优先使用挂载时快照；源卡已硬删时镜像仍可独立存在。 */
export function resourceOfFolderMirror(
  d: AppData,
  mirror: ResourceFolderMirror,
): ResourceCard | null {
  if (mirror.snapshot) return mirror.snapshot
  return d.resources.find(resource => resource.id === mirror.resourceId && !resource.deletedAt) || null
}
