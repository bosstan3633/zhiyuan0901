/**
 * R128-A3：永久删除（硬删）统一引擎
 *
 * 背景（两处口径不一致的数据安全缺陷）：
 * - 回收站页逐个「永久删除」会摘附件本体、摘 metric.taskIds；
 * - 设置页「清空回收站」只 filter 数组——附件 Blob 全量泄漏成孤儿、任务卡脱离指标引用、
 *   指向已删卡的镜像投射记录悬空。
 * 本模块把硬删的四类副作用收在一处，任何入口调用同一函数（口径唯一）。
 *
 * 四类副作用（顺序即语义）：
 *  ① 附件本体（IndexedDB）——按「是否仍有其他卡引用」决定删除，见下；
 *  ② 指标 taskIds —— 被删任务卡从所有 metric.taskIds 摘除；
 *  ③ 数组移除 —— resources / tasks / curiosities / categories；
 *  ④ 悬空投射剪枝 —— pruneDanglingProjections（源卡硬删后 curationProjections 无界增长的那条路径）。
 *
 * ①的引用计数口径（REQ-050 转卡「AssetMeta 引用拷贝」的直接后果）：
 * 好奇心卡转任务/资源卡时只拷引用、不拷 Blob，两张卡共用一个本体。因此硬删其中一张
 * 不能无条件 deleteAsset——否则另一张卡（含回收站里待恢复的卡）的附件会打不开。
 * keepIds 由**存活卡**（本次未硬删的全部卡，软删卡也算存活）的 assets 并集构成。
 */
import type { AiInsightCard, AppData, ArgumentCard, Category, CuriosityCard, ResourceCard, ResourceFolder, TaskCard, TopicCard } from '../models'
import { deleteAsset } from './assets'
import { deleteCurationAsset } from '../cloud/sync'
import { getData } from './repository'
import { pruneDanglingProjections } from './hub'
import { purgeCurioSupportLinks, purgeSupportLinks } from '../utils/supportLinks'
import { purgeTopicResourceLinks } from '../utils/topicResourceLinks'
import { unlinkTopicFromCategories } from '../utils/topicLinks'

export interface PurgeTargets {
  resources?: ResourceCard[]
  tasks?: TaskCard[]
  curiosities?: CuriosityCard[]
  topics?: TopicCard[]
  /** R109（F12-b）软删分类：整棵子树与节点附件随硬删一起清理 */
  categories?: Category[]
  /** R2-⑤：论证节点卡（四类池卡之外的第 5 类卡片对象）——数组移除 + 附件清理 + 投射剪枝。 */
  argCards?: ArgumentCard[]
  /** V4.8.4：常用夹与成员镜像同为独立记录；永久删除时必须一起清掉，软删阶段则保留等待恢复。 */
  resourceFolders?: ResourceFolder[]
  /** V4.9.1：AI 洞察卡（第五类池卡对象，无附件、不挂指标）——只做数组移除。 */
  aiInsights?: AiInsightCard[]
}

export interface PurgeResult {
  /** 本次硬删的记录数（含分类与常用夹） */
  cards: number
  /** 已删除的附件本体数 */
  assetsPurged: number
  /** 仍被其他卡引用而保留的本体数（转卡共享） */
  assetsShared: number
  /** 删除失败的附件本体数（残留可去设置页清孤儿） */
  assetsFailed: number
  /** 剪枝掉的悬空投射记录数 */
  projectionsPruned: number
  /** 随常用夹一并永久删除的成员镜像数 */
  folderMirrorsPurged: number
}

/** 一组卡的 asset id 并集（跨卡去重） */
function assetIdUnion(cards: { assets?: { id: string }[] }[]): Set<string> {
  const s = new Set<string>()
  for (const c of cards) for (const a of c.assets || []) if (a?.id) s.add(a.id)
  return s
}

/**
 * 硬删一组卡（就地修改 d，不落盘——persist 由调用方负责）。
 * @param d 当前 AppData 树
 */
export async function purgeCardsCompletely(d: AppData, targets: PurgeTargets): Promise<PurgeResult> {
  const res = targets.resources || []
  const tasks = targets.tasks || []
  const curios = targets.curiosities || []
  const topics = targets.topics || []
  const folders = targets.resourceFolders || []
  const args = targets.argCards || []
  const insights = targets.aiInsights || []
  const folderIds = new Set(folders.map(folder => folder.id))
  const folderMirrors = (d.resourceFolderMirrors || []).filter(mirror => folderIds.has(mirror.folderId))
  const folderMirrorIds = new Set(folderMirrors.map(mirror => mirror.id))
  // 分类硬删沿父链展开：画布做的是整棵子树软删，永久清理也必须一次带走全部后代，
  // 否则父节点清除后子节点会变成无父孤儿，附件也没有稳定归属可查。
  const cats = (() => {
    const picked = new Set((targets.categories || []).map(c => c.id))
    let changed = true
    while (changed) {
      changed = false
      for (const c of d.categories) {
        if (c.parentId && picked.has(c.parentId) && !picked.has(c.id)) {
          picked.add(c.id)
          changed = true
        }
      }
    }
    return d.categories.filter(c => picked.has(c.id))
  })()

  const resIds = new Set(res.map(r => r.id))
  const taskIds = new Set(tasks.map(t => t.id))
  const curioIds = new Set(curios.map(c => c.id))
  const topicIds = new Set(topics.map(t => t.id))
  const argIds = new Set(args.map(a => a.id))
  const insightIds = new Set(insights.map(c => c.id))

  // ① 附件：存活卡的引用为 keepIds（本次不删的卡，含仍在回收站里的软删卡）
  const keep = new Set<string>()
  for (const r of d.resources) if (!resIds.has(r.id)) for (const a of r.assets || []) if (a?.id) keep.add(a.id)
  for (const t of d.tasks) if (!taskIds.has(t.id)) for (const a of t.assets || []) if (a?.id) keep.add(a.id)
  for (const c of d.curiosities) if (!curioIds.has(c.id)) for (const a of c.assets || []) if (a?.id) keep.add(a.id)
  for (const t of d.topics || []) if (!topicIds.has(t.id)) for (const a of t.assets || []) if (a?.id) keep.add(a.id)
  for (const c of d.categories) if (!cats.some(x => x.id === c.id)) for (const a of c.assets || []) if (a?.id) keep.add(a.id)
  for (const a of d.argCards || []) if (!argIds.has(a.id)) for (const asset of a.assets || []) if (asset?.id) keep.add(asset.id)
  for (const link of d.supportLinks || []) {
    if (taskIds.has(link.taskId)) continue
    if (resIds.has(link.resourceId) && !link.snapshot) continue
    for (const a of link.snapshot?.assets || []) if (a?.id) keep.add(a.id)
  }
  for (const projection of d.curationProjections || []) {
    for (const a of projection.snapshot?.assets || []) if (a?.id) keep.add(a.id)
  }
  for (const mirror of d.resourceFolderMirrors || []) {
    if (folderMirrorIds.has(mirror.id)) continue
    for (const a of mirror.snapshot?.assets || []) if (a?.id) keep.add(a.id)
  }
  for (const link of d.topicResourceLinks || []) {
    if (topicIds.has(link.topicId) || resIds.has(link.resourceId)) continue
    for (const a of link.snapshot?.assets || []) if (a?.id) keep.add(a.id)
  }

  const targeted = new Set<string>()
  // 待删常用夹的成员镜像快照也是独立的附件引用：夹被硬删后这些镜像会一起消失，
  // 只属于快照的 Blob 必须进入 targeted；共享附件仍由上面的 keep 规则保护。
  const folderSnapshotAssets = folderMirrors
    .map(mirror => mirror.snapshot)
    .filter((card): card is ResourceCard => !!card)
  for (const s of [
    assetIdUnion(res),
    assetIdUnion(tasks),
    assetIdUnion(curios),
    assetIdUnion(topics),
    assetIdUnion(cats),
    assetIdUnion(args),
    assetIdUnion(folderSnapshotAssets),
  ]) for (const id of s) targeted.add(id)
  let assetsShared = 0
  const doomed: string[] = []
  for (const id of targeted) { if (keep.has(id)) assetsShared++; else doomed.push(id) }

  let assetsPurged = 0, assetsFailed = 0
  for (const id of doomed) {
    try { await deleteAsset(id); assetsPurged++ } catch (err) { console.error('[purge] delete asset failed:', err); assetsFailed++ }
  }
  // L1 论点卡也是策展节点：资源卡走同一硬删入口时，远端附件必须与分类节点同批清理。
  const thesisTargets = res.filter(resource => resource.isThesis)
  for (const owner of [...cats, ...thesisTargets]) {
    for (const asset of owner.assets || []) {
      if (!asset.storagePath || keep.has(asset.id)) continue
      try { await deleteCurationAsset(asset) } catch (err) { console.error('[purge] delete cloud asset failed:', err) }
    }
  }

  // ② 任务卡脱离指标引用（硬删后 metric.taskIds 里的残留 id 会让进度/下钻口径虚高）
  if (taskIds.size) {
    for (const dir of d.compass?.directions || []) {
      for (const proj of dir.projects || []) {
        for (const m of proj.metrics || []) m.taskIds = (m.taskIds || []).filter(id => !taskIds.has(id))
      }
    }
  }
  if (topicIds.size) {
    for (const dir of d.compass?.directions || []) {
      for (const proj of dir.projects || []) {
        for (const m of proj.metrics || []) m.topicIds = (m.topicIds || []).filter(id => !topicIds.has(id))
      }
    }
    for (const day of Object.values(d.dailyFocus || {})) {
      for (const slot of day || []) {
        if (slot.sourceType === 'topic' && slot.sourceId && topicIds.has(slot.sourceId)) slot.cleared = true
      }
    }
  }

  // ③ 数组移除
  if (resIds.size) d.resources = d.resources.filter(r => !resIds.has(r.id))
  if (taskIds.size) d.tasks = d.tasks.filter(t => !taskIds.has(t.id))
  if (curioIds.size) d.curiosities = d.curiosities.filter(c => !curioIds.has(c.id))
  if (topicIds.size) d.topics = (d.topics || []).filter(t => !topicIds.has(t.id))
  if (cats.length) {
    const catIds = new Set(cats.map(c => c.id))
    d.categories = d.categories.filter(c => !catIds.has(c.id))
  }
  // R2-⑤：论证卡（软删后进回收站，与四类池卡同一条硬删通道——不再另设「不可恢复」的旁路）
  if (args.length) {
    d.argCards = (d.argCards || []).filter(a => !argIds.has(a.id))
  }
  // V4.9.1：AI 洞察卡没有附件、也不进指标 taskIds/topicIds，硬删即数组移除。
  if (insightIds.size) {
    d.aiInsights = (d.aiInsights || []).filter(c => !insightIds.has(c.id))
  }
  if (folderIds.size) {
    d.resourceFolders = (d.resourceFolders || []).filter(folder => !folderIds.has(folder.id))
    d.resourceFolderMirrors = (d.resourceFolderMirrors || []).filter(mirror => !folderIds.has(mirror.folderId))
  }

  // ④ 关系卫生：删任务会删除它的挂载记录；删资源真身只清历史无快照记录，
  //    带独立快照的任务 / 策展镜像继续存在。
  purgeSupportLinks(d, { taskIds, resourceIds: resIds })
  purgeCurioSupportLinks(d, { curioIds, resourceIds: resIds })
  purgeTopicResourceLinks(d, { topicIds, resourceIds: resIds })
  unlinkTopicFromCategories(d, topicIds)

  // ⑤ 悬空投射剪枝（幂等；带快照的独立镜像不受源卡硬删影响）
  const projectionsPruned = pruneDanglingProjections(d)

  return {
    cards: res.length + tasks.length + curios.length + topics.length + cats.length + args.length + folders.length + insights.length,
    assetsPurged,
    assetsShared,
    assetsFailed,
    projectionsPruned,
    folderMirrorsPurged: folderMirrorIds.size,
  }
}

/** 当前树中所有软删（回收站内）的卡片、分类与常用夹 */
export function recycledCardsOf(d: AppData): Required<PurgeTargets> {
  return {
    resources: d.resources.filter(r => r.deletedAt),
    tasks: d.tasks.filter(t => t.deletedAt),
    curiosities: d.curiosities.filter(c => c.deletedAt),
    topics: (d.topics || []).filter(t => t.deletedAt),
    categories: d.categories.filter(c => c.deletedAt),
    argCards: (d.argCards || []).filter(a => a.deletedAt),
    resourceFolders: (d.resourceFolders || []).filter(folder => folder.deletedAt),
    aiInsights: (d.aiInsights || []).filter(card => card.deletedAt),
  }
}

/**
 * 从卡片上移除一个附件本体：仅当全树再无**其他卡**引用该 id 时才真删 IndexedDB Blob。
 * （REQ-050 转卡共享同一本体——从任一侧删附件不能把另一侧打成死链）
 * @param selfCardId 调用方所在卡 id；该卡此刻仍持有此引用，判定时排除
 * @returns 本体是否被删除（false = 仍被引用而保留，或仓库未加载而按原语义删除）
 */
export async function deleteAssetIfOrphan(id: string, selfCardId?: string): Promise<boolean> {
  try {
    const d = getData()
    const heldElsewhere = (arr: { id?: string; assets?: { id: string }[] }[] | undefined) =>
      (arr || []).some(c => c.id !== selfCardId && (c.assets || []).some(a => a?.id === id))
    if (heldElsewhere(d.resources) || heldElsewhere(d.tasks) || heldElsewhere(d.curiosities) || heldElsewhere(d.topics) || heldElsewhere(d.argCards) || heldElsewhere(d.categories)) return false
    if ((d.supportLinks || []).some(link => (link.snapshot?.assets || []).some(asset => asset?.id === id))) return false
    if ((d.curationProjections || []).some(projection => (projection.snapshot?.assets || []).some(asset => asset?.id === id))) return false
    if ((d.resourceFolderMirrors || []).some(mirror => (mirror.snapshot?.assets || []).some(asset => asset?.id === id))) return false
    if ((d.topicResourceLinks || []).some(link => (link.snapshot?.assets || []).some(asset => asset?.id === id))) return false
  } catch { /* 仓库未加载（如 options 独立上下文）：按原语义直接删 */ }
  await deleteAsset(id)
  return true
}
