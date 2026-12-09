/**
 * V4.8.4（C）· 常用夹软删后的完整数据链。
 *
 * 锁本轮补上的四条：
 *   ① 常用夹软删后，镜像关系不能被本机归一化当成孤儿剪掉；
 *   ② 回收站有常用夹恢复入口，恢复后成员镜像原样回来；
 *   ③ 永久删除常用夹时，夹记录与成员镜像一起清理；
 *   ④ 云同步携带 pinned / deletedAt 墓碑，一端删除与另一端改名必须形成人工冲突。
 *   V4.8.4 审计收口追加：
 *   ⑤ 一键回滚清完整根、指标下钻好奇心走对路由、硬删纳入快照/论证卡附件、
 *      失效常用夹详情不渲染成员、镜像展示与打开同走保存时快照。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.8.4 · 常用夹软删回收与云同步墓碑】')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* static fallback below */ }

function loadModule(relative, outfile) {
  if (!esbuild) return null
  const out = path.resolve(SCRIPTS_DIR, outfile)
  try {
    esbuild.buildSync({
      entryPoints: [path.resolve(SCRIPTS_DIR, '..', 'src', relative)],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: out,
      logLevel: 'silent',
      alias: { '@': path.resolve(SCRIPTS_DIR, '..', 'src') },
    })
    return require(out)
  } catch {
    return null
  } finally {
    try { fs.unlinkSync(out) } catch { /* no artifact on compile failure */ }
  }
}

const FOLDER_MODULE = loadModule('shared/storage/resourceFolders.ts', '.v484-folder-recycle.tmp.cjs')
const PURGE_MODULE = loadModule('shared/storage/purge.ts', '.v484-folder-purge.tmp.cjs')
const MERGE_MODULE = loadModule('shared/cloud/threeWayMerge.ts', '.v484-folder-merge.tmp.cjs')
const MANIFEST_MODULE = loadModule('shared/cloud/syncManifest.ts', '.v484-folder-manifest.tmp.cjs')
const ACTIONS_MODULE = loadModule('shared/cloud/syncActions.ts', '.v484-folder-actions.tmp.cjs')

const FOLDERS = read('/shared/storage/resourceFolders.ts')
const PURGE = read('/shared/storage/purge.ts')
const MANIFEST = read('/shared/cloud/syncManifest.ts')
const MERGE = read('/shared/cloud/threeWayMerge.ts')
const ACTIONS = read('/shared/cloud/syncActions.ts')
const RB = read('/newtab/views/RecycleBin.vue')
const DRAWER = read('/newtab/components/compass/ResourceFolderDrawer.vue')
const DETAIL = read('/newtab/components/compass/ResourceFolderDetailModal.vue')
const DRILL = read('/newtab/components/compass/MetricDrillDrawer.vue')
const SETTINGS = read('/newtab/views/settings/SettingsResetPanel.vue')

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function folder(id = 'f1', extra = {}) {
  return {
    id,
    name: '灵感夹',
    pinned: false,
    order: 0,
    createdAt: 10,
    updatedAt: 10,
    ...extra,
  }
}

function mirror(id = 'm1', folderId = 'f1') {
  return {
    id,
    folderId,
    resourceId: 'r1',
    order: 0,
    addedAt: 10,
    snapshot: {
      id: 'r1',
      title: '产品资料',
      linkType: 'url',
      link: 'https://example.com/r1',
      workspaceId: 'zy-curation',
      tags: [],
      createdAt: 10,
      updatedAt: 10,
    },
  }
}

function snapshot(extra = {}) {
  return {
    data: {
      version: 2,
      resources: [],
      tasks: [],
      curiosities: [],
      topics: [],
      argCards: [],
      workspaces: [],
      categories: [],
      tagTree: [],
      activityLogs: [],
      dailyFocus: {},
      stats: { weekly: {}, lastReuse: {}, lastVisits: {}, wrr: {} },
      fieldConfig: { resource: [], task: [], curiosity: [], topic: [], argument: [] },
      ...extra,
    },
    ui: null,
    eventLog: [],
  }
}

check('V484-D1 ★归一化剪枝只清“常用夹记录已不存在”的镜像：已软删常用夹的成员仍保留，恢复后原样回来', () => {
  if (!FOLDER_MODULE) {
    return FOLDERS.includes('const folderIds = new Set((d.resourceFolders || []).map(folder => folder.id))')
      && !FOLDERS.includes('(d.resourceFolders || []).filter(folder => !isResourceFolderDeleted(folder)).map(folder => folder.id)')
  }
  const data = {
    resourceFolders: [folder('f1', { updatedAt: 20 })],
    resourceFolderMirrors: [mirror('m1', 'f1')],
    resources: [],
  }
  FOLDER_MODULE.deleteResourceFolder(data, 'f1', 20)
  const pruned = FOLDER_MODULE.pruneResourceFolderMirrors(data)
  const keptWhileDeleted = data.resourceFolderMirrors.length
  data.resourceFolders[0].deletedAt = undefined
  const restored = FOLDER_MODULE.resourceFoldersOf(data).map(row => row.id).join(',')
  data.resourceFolders = []
  const prunedAfterHardDelete = FOLDER_MODULE.pruneResourceFolderMirrors(data)
  return pruned === 0
    && keptWhileDeleted === 1
    && restored === 'f1'
    && prunedAfterHardDelete === 1
    && data.resourceFolderMirrors.length === 0
})

check('V484-D2 ★回收站补常用夹分区：可恢复、可永久删除，恢复时清 deletedAt 并保留成员镜像', () => {
  return RB.includes("const tab = ref<'res' | 'folder' | 'task' | 'topic' | 'curio' | 'cat' | 'arg' | 'insight'>('res')") // V4.9.1：AI 洞察卡软删回收随迁
    && RB.includes('const folders = computed(() =>')
    && RB.includes('function restoreFolder(f: ResourceFolder)')
    && RB.includes('f.deletedAt = undefined')
    && RB.includes('function purgeFolder(f: ResourceFolder)')
    && RB.includes('{ k: \'folder\' as const, label: \'常用夹\'')
    && RB.includes('resourceFolders: list as ResourceFolder[]')
    && RB.includes('title="这台删除过的常用夹会停在这里"')
    && RB.includes('成员镜像会保留，恢复常用夹时一并回来')
})

check('V484-D3 ★永久删除常用夹时夹与成员镜像一起清：回收站、设置页“清空回收站”共用同一硬删目标', () => {
  if (PURGE_MODULE) {
    const data = {
      resourceFolders: [folder('f1', { deletedAt: 20 })],
      resourceFolderMirrors: [mirror('m1', 'f1')],
      resources: [],
      tasks: [],
      curiosities: [],
      topics: [],
      categories: [],
      argCards: [],
      supportLinks: [],
      curationProjections: [],
      compass: { directions: [] },
    }
    const pending = PURGE_MODULE.purgeCardsCompletely(data, { resourceFolders: data.resourceFolders.slice() })
    pending.catch(() => {})
    if (data.resourceFolders.length !== 0 || data.resourceFolderMirrors.length !== 0) return false
  }
  return PURGE.includes('resourceFolders?: ResourceFolder[]')
    && PURGE.includes('d.resourceFolders = (d.resourceFolders || []).filter(folder => !folderIds.has(folder.id))')
    && PURGE.includes('d.resourceFolderMirrors = (d.resourceFolderMirrors || []).filter(mirror => !folderIds.has(mirror.folderId))')
    && PURGE.includes('resourceFolders: (d.resourceFolders || []).filter(folder => folder.deletedAt)')
    && SETTINGS.includes('targets.resourceFolders.length')
})

check('V484-D4 ★删除确认如实：常用夹移入回收站，成员镜像保留而不是“已移出”', () => {
  return DRAWER.includes('常用夹会移入回收站')
    && DRAWER.includes('条镜像关系会一并保留')
    && DRAWER.includes('恢复时 ${result.mirrors} 条镜像关系会一起回来')
    && !DRAWER.includes('条镜像关系已移出')
})

check('V484-D5 ★云清单补 pinned / deletedAt 字段并写墓碑布尔：字段级差异与记录级删除都能被看到', () => {
  if (MANIFEST_MODULE) {
    const built = MANIFEST_MODULE.buildSyncManifest(snapshot({
      resourceFolders: [folder('f1', { pinned: true, deletedAt: 20, updatedAt: 20 })],
      resourceFolderMirrors: [],
    }), 1, 'fp')
    const row = built.records.find(record => record.type === 'resourceFolder' || record.key === 'resourceFolder:f1')
    return !!row
      && row.deleted === true
      && !!row.fields?.pinned
      && !!row.fields?.deletedAt
  }
  return MANIFEST.includes("resourceFolder: ['name', 'pinned', 'order', 'createdAt', 'updatedAt', 'deletedAt']")
    && MANIFEST.includes("add(manifestRecord('resourceFolder', folder.id, folder.name, folder, folder.updatedAt, !!folder.deletedAt))")
})

check('V484-D6 ★一端删除常用夹、另一端改名：三方合并必须产出 delete-modify 人工冲突，不得静默取一端', () => {
  if (!MERGE_MODULE) {
    return MERGE.includes("type === 'category' || type === 'resourceFolder'")
  }
  const base = snapshot({ resourceFolders: [folder('f1')] })
  const local = clone(base)
  const remote = clone(base)
  local.data.resourceFolders[0].deletedAt = 20
  local.data.resourceFolders[0].updatedAt = 20
  remote.data.resourceFolders[0].name = '云端改名'
  remote.data.resourceFolders[0].updatedAt = 21
  const preview = MERGE_MODULE.mergeThreeWaySnapshots(base, local, remote)
  const conflict = preview.conflicts.find(row => row.type === 'resourceFolder' && row.recordId === 'f1')
  if (!conflict) return false
  const keepRemote = MERGE_MODULE.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  const row = keepRemote.state.data.resourceFolders.find(item => item.id === 'f1')
  return conflict.kind === 'delete-modify'
    && row?.name === '云端改名'
    && row?.deletedAt === undefined
})

check('V484-D7 ★旧常用夹对象没有 deletedAt 属性时，云回执删除仍写软删而不是数组物理移除', () => {
  if (!ACTIONS_MODULE) {
    return ACTIONS.includes('SOFT_DELETE_TYPES.has(action.type)')
      && ACTIONS.includes("'resourceFolder',")
  }
  const data = {
    resourceFolders: [folder('f1')],
    resourceFolderMirrors: [mirror('m1', 'f1')],
    resources: [], tasks: [], curiosities: [], topics: [], categories: [], argCards: [],
    topicStatuses: [], taskStatuses: [], workspaces: [], dailyFocus: {}, compass: { directions: [] },
    supportLinks: [], curationProjections: [],
  }
  const result = ACTIONS_MODULE.applyReceiptActionToData(data, {
    receiptId: 'rc1',
    key: 'resourceFolder:f1',
    type: 'resourceFolder',
    id: 'f1',
    operation: 'delete',
    status: 'available',
    storedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  }, () => 'digest')
  const row = data.resourceFolders.find(item => item.id === 'f1')
  return result.ok === true
    && result.status === 'deleted'
    && data.resourceFolders.length === 1
    && typeof row?.deletedAt === 'number'
})

check('V484-D8 ★一键回滚按 createDefaultData() 完整根重置：常用夹 / 镜像 / 计划事件 / 投射不留残影', () => {
  return SETTINGS.includes('Object.assign(d, fresh)')
    && SETTINGS.includes('d.curationProjections = []')
    && SETTINGS.includes('d.supportLinks = []')
    && SETTINGS.includes('d.curioSupportLinks = []')
    && SETTINGS.includes('d.planScheduleEvents = []')
    && SETTINGS.includes('d.resourceFolders = []')
    && SETTINGS.includes('d.resourceFolderMirrors = []')
    && SETTINGS.includes('cleanupOrphanAssetsOf(d)')
    && SETTINGS.includes('delete d.focusHistoryHidden')
})

check('V484-D9 ★指标下钻的好奇心定位落到 /deck/curiosity(hk=curio)，不再误送资源池', () => {
  const fn = DRILL.slice(DRILL.indexOf('function locateCurio('), DRILL.indexOf('function locateRes('))
  return fn.includes("path: '/deck/curiosity'")
    && fn.includes("hk: 'curio'")
    && !fn.includes("'/deck/resource'")
})

check('V484-D10 ★永久删除常用夹时纳入镜像快照附件，删除论证卡时纳入 argCards 附件；共享附件仍走 keep', () => {
  const keepArg = PURGE.includes('for (const a of d.argCards || []) if (!argIds.has(a.id))')
  const targeted = PURGE.slice(PURGE.indexOf('const targeted = new Set<string>()'), PURGE.indexOf('for (const id of targeted)'))
  return PURGE.includes('const folderMirrors = (d.resourceFolderMirrors || []).filter(mirror => folderIds.has(mirror.folderId))')
    && PURGE.includes('const folderSnapshotAssets = folderMirrors')
    && PURGE.includes('assetIdUnion(folderSnapshotAssets)')
    && PURGE.includes('assetIdUnion(args)')
    && keepArg
    && targeted.includes('assetIdUnion(folderSnapshotAssets)')
    && targeted.includes('assetIdUnion(args)')
    && !PURGE.includes('无附件、无指标引用')
})

check('V484-D11 ★常用夹详情先校验 live folder：软删 / 不存在的夹只显示失效空态，不渲染成员操作', () => {
  const staticOk = DETAIL.includes('liveResourceFolderOf(store.data, folderId)')
    && DETAIL.includes('if (!store.data || !folderId || !liveFolder.value) return []')
    && DETAIL.includes('v-if="!liveFolder"')
    && DETAIL.includes('这个常用夹已失效')
  if (!FOLDER_MODULE) return staticOk
  const data = {
    resourceFolders: [folder('f-live'), folder('f-dead', { deletedAt: 99 })],
    resourceFolderMirrors: [],
  }
  return staticOk
    && FOLDER_MODULE.liveResourceFolderOf(data, 'f-live')?.id === 'f-live'
    && FOLDER_MODULE.liveResourceFolderOf(data, 'f-dead') === null
})

check('V484-D12 ★镜像展示与打开同走保存时快照；源卡仍在时标注“保存时快照”，不按最新源卡链接打开', () => {
  const live = {
    id: 'r1', kind: 'resource', title: '源卡新标题', linkType: 'url', link: 'https://new.example',
    workspaceId: 'zy-curation', tags: [], pinned: false, callCount: 1, customFields: {},
    createdAt: 10, updatedAt: 20,
  }
  const saved = {
    id: 'r1', kind: 'resource', title: '加入时标题', linkType: 'url', link: 'https://old.example',
    workspaceId: 'zy-curation', tags: [], pinned: false, callCount: 1, customFields: {},
    createdAt: 10, updatedAt: 10,
  }
  const data = { resources: [live], resourceFolders: [folder('f1')], resourceFolderMirrors: [{ ...mirror('m1', 'f1'), snapshot: saved }] }
  const picked = FOLDER_MODULE
    ? FOLDER_MODULE.mirrorResourceOf(data.resourceFolderMirrors[0], data.resources)
    : null
  const drawerOpen = DRAWER.slice(DRAWER.indexOf('function openMirror('), DRAWER.indexOf('function displayLink('))
  const detailOpen = DETAIL.slice(DETAIL.indexOf('function openCard('), DETAIL.indexOf('async function openAll('))
  return (!FOLDER_MODULE || (picked?.title === '加入时标题' && picked?.link === 'https://old.example'))
    && drawerOpen.includes('openSnapshotCard(card)')
    && !drawerOpen.includes('openResourceLink(live)')
    && detailOpen.includes('openSnapshotCard(card)')
    && !detailOpen.includes('openResourceLink(live)')
    && DRAWER.includes('保存时快照')
    && DETAIL.includes('保存时快照')
})
