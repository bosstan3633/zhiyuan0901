#!/usr/bin/env node
/**
 * 宣传片演示数据补全器（v4.8.7 口径）
 *
 * 为什么需要它：`宣传片/work/demo_data.json` 是 V3.9 时代的夹具，
 * ① 缺 V4.5/V4.7 字段（topics / topicStatuses / taskStatuses / topicResourceLinks /
 *    supportLinks / curioSupportLinks / resourceFolders / resourceFolderMirrors）；
 * ② 卡片字段名是**旧名**（desc / dueAt / openCount / visitCount / done），
 *    与 v4.8.7 模型不一致——其中 `openCount`/`visitCount` 在 v4.8.7 里**全库零消费点**
 *    （已 grep 核实），沿用旧名等于复用计数永远显示 0。
 * 原 `work/make_demo_data.cjs` 依赖 `~/Downloads/zhiyuan_backup_20261017.json`，该文件已不存在，不可重跑。
 *
 * 用法：
 *   node make_demo_data.cjs [输入.json] [输出.json]
 * 默认输入 `宣传片/work/demo_data.json`，默认输出 `宣传片/v2/kit/demo_data.json`。
 *
 * 事实纪律（字段名一律回 v2/src/shared/models/index.ts 核实，不凭猜）：
 *  · 六层 = 愿景 → 使命 → 战略目标 → 项目 → 成功指标 → 任务/成果（不是七层）
 *  · 资源卡 / 好奇心卡**不在六层链上**（无 projectId / metricId）
 *  · 卡间零挂载：关系只走 supportLinks / topicResourceLinks / curioSupportLinks /
 *    curationProjections / resourceFolderMirrors 五张独立记录表
 *  · isFocused 上限 3（本脚本只保留 1 个主攻）
 */
const fs = require('fs')
const path = require('path')

const HERE = __dirname
const SRC = path.resolve(process.argv[2] || path.resolve(HERE, '..', '..', 'work', 'demo_data.json'))
const OUT = path.resolve(process.argv[3] || path.resolve(HERE, 'demo_data.json'))

/* ── 时间基线 ───────────────────────────────────────────────────────────
   全部时间戳由 NOW 派生，保证「今天」有数据、热力图有近一年记录。
   截图脚本会冻结 Date 到同一时刻，两边必须一致（否则「今日三件事」落空）。 */
const NOW = Date.now()
const DAY = 86400000
const dayKey = (ts) => {
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const TODAY = dayKey(NOW)
const at = (daysAgo, hour = 10) => {
  const d = new Date(NOW - daysAgo * DAY)
  d.setHours(hour, 20, 0, 0)
  return d.getTime()
}

/* ── v4.8.7 默认状态定义（真源：v2/src/shared/storage/defaults.ts） ───────── */
const TOPIC_STATUSES = [
  { id: 'topic-idea', name: '构思中', color: '#6F7C86', order: 0 },
  { id: 'topic-making', name: '制作中', color: '#0F6F9E', order: 1 },
  { id: 'topic-ready', name: '待发布', color: '#9A6B12', order: 2 },
  { id: 'topic-published', name: '已发布', color: '#168457', order: 3, terminal: true },
]
const TASK_STATUSES = [
  { id: 'task-todo', name: '待开始', color: '#6F7C86', order: 0, bucket: 'todo' },
  { id: 'task-doing', name: '进行中', color: '#0F6F9E', order: 1, bucket: 'doing' },
  { id: 'task-done', name: '已完成', color: '#168457', order: 2, bucket: 'done', terminal: true },
]

const d = JSON.parse(fs.readFileSync(SRC, 'utf8'))

/* ── 1. 清掉已退役 / 会被 normalizeAppData 删掉的键 ───────────────────── */
delete d.airtableSync
delete d.airtableMap
delete d.activityLogs // normalizeAppData 会把它清空；留着无意义

/* ── 2. 补 V4.5 / V4.7 缺失的顶层数组 ─────────────────────────────────── */
d.topics = Array.isArray(d.topics) ? d.topics : []
d.topicStatuses = TOPIC_STATUSES
d.taskStatuses = TASK_STATUSES
d.topicResourceLinks = Array.isArray(d.topicResourceLinks) ? d.topicResourceLinks : []
d.supportLinks = Array.isArray(d.supportLinks) ? d.supportLinks : []
d.curioSupportLinks = Array.isArray(d.curioSupportLinks) ? d.curioSupportLinks : []
d.resourceFolders = Array.isArray(d.resourceFolders) ? d.resourceFolders : []
d.resourceFolderMirrors = Array.isArray(d.resourceFolderMirrors) ? d.resourceFolderMirrors : []
d.curationProjections = Array.isArray(d.curationProjections) ? d.curationProjections : []
d.argCards = Array.isArray(d.argCards) ? d.argCards : []
d.planScheduleEvents = Array.isArray(d.planScheduleEvents) ? d.planScheduleEvents : []

/* ── 3. 卡片字段名迁移到 v4.8.7 ─────────────────────────────────────────
   `desc`→`description` / `dueAt`→`dueDate`（毫秒戳 → YYYY-MM-DD）/
   `openCount`·`visitCount`→`callCount` / `done`→`status`。
   注意 normalizeLegacyCards 也会做前两条，但**不会**搬 openCount/visitCount
   （v4.8.7 全库零消费点），所以这里必须自己搬，否则复用计数永远 0。 */
const migrateCard = (c, kind) => {
  if (typeof c.description !== 'string' && typeof c.desc === 'string') c.description = c.desc
  delete c.desc

  if (typeof c.dueDate !== 'string' && typeof c.dueAt === 'number' && c.dueAt > 0) {
    c.dueDate = dayKey(c.dueAt)
  }
  delete c.dueAt

  if (typeof c.callCount !== 'number') {
    c.callCount = Number(c.openCount) || Number(c.visitCount) || 0
  }
  delete c.openCount
  delete c.visitCount

  c.kind = kind
  if (!c.customFields || typeof c.customFields !== 'object' || Array.isArray(c.customFields)) c.customFields = {}
  if (typeof c.createdAt !== 'number') c.createdAt = at(30)
  if (typeof c.updatedAt !== 'number') c.updatedAt = c.createdAt
  delete c.fields // 旧夹具的自定义字段容器，模型里是 customFields
  return c
}

d.resources.forEach((c) => migrateCard(c, 'resource'))
d.tasks.forEach((c) => migrateCard(c, 'task'))
d.curiosities.forEach((c) => migrateCard(c, 'curiosity'))

/* ── 4. 资源卡：补 linkType / lastCalledAt / sourceType ─────────────────── */
d.resources.forEach((c, i) => {
  const link = typeof c.link === 'string' ? c.link.trim() : ''
  if (!['url', 'file', 'obsidian'].includes(c.linkType)) {
    if (/^obsidian:\/\//i.test(link)) c.linkType = 'obsidian'
    else if (/^file:\/\//i.test(link) || link.startsWith('/')) c.linkType = 'file'
    else c.linkType = 'url'
  }
  if (!link) {
    c.link = `https://example.com/${c.id}`
    c.linkType = 'url'
  }
  c.lastCalledAt = at(Math.max(0, 12 - i * 2), 15)
  if (!c.sourceType) c.sourceType = ['官方', '学术', '媒体', '个人', 'AI工具', '个人成果'][i % 6]
  if (!Array.isArray(c.tags)) c.tags = []
  if (typeof c.pinned !== 'boolean') c.pinned = false
  if (typeof c.workspaceId !== 'string') c.workspaceId = 'zy-curation'
  if (c.categoryId === undefined) c.categoryId = ''
  if (c.deletedAt === null) delete c.deletedAt
  delete c.coverTheme // 资源卡模型无此字段
})

/* ── 4b. 资源卡入池（V3.7.0 池语义） ─────────────────────────────────────
   为什么必须动：`PoolCardsPanel.vue:119` 的池卡口径是
   `!r.deletedAt && r.workspaceId === CURATION_WS_ID`；
   而 `migrateBoardCardsToPool`（poolMigration.ts:146）的规则是
   **除主题卡（isThesis）外，一切资源卡真身一律收编入池**，策展台只以 `curationProjections`
   镜像引用。原夹具把 5 张 audit-* 卡直接挂在 `zy-audit-curation`（策展台），
   等于停留在 V3.7.0 之前的形态 ⇒ 它们**不出现在资源池**（实测抽屉只有 5/11 张）。
   ⇒ 按迁移器同一规则收编：真身入池（workspaceId=zy-curation, categoryId=''），
     原位转投射（targetWsId / targetCatId 保持策展台与台内分类）。
   ★主题卡 `audit-thesis` 例外——它必须留在台内（isThesis 是策展台 L1 根）。 */
const CURATION_WS_ID = 'zy-curation'
for (const c of d.resources) {
  if (c.isThesis) continue
  if (!c.workspaceId || c.workspaceId === CURATION_WS_ID) continue
  c.__origWs = c.workspaceId // 暂存，第 11 步建投射时用
  c.__origCat = c.categoryId
  c.workspaceId = CURATION_WS_ID
  c.categoryId = ''
}

/* ── 4c. 删掉已下线功能的演示卡 ───────────────────────────────────────────
   `seed-r4`「Airtable 同步字段口径」：Airtable 集成已从产品下线
   （`normalizeAppData` 会 `delete data.airtableSync`；旧母本红线 5 明写「本片不出现 Airtable」）。
   留着它，资源池抽屉会把它当一张正常资源卡印在画面上。
   ⇒ 软删进回收站（AGENTS.md：删除一律软删），而不是从数组里摘掉。 */
for (const c of d.resources) {
  if (/Airtable/i.test(c.title || '')) c.deletedAt = NOW
}

/* ── 5. 任务卡：补 status / statusId / priority ─────────────────────────── */
const STATUS_BUCKET = { todo: 'task-todo', doing: 'task-doing', done: 'task-done' }
d.tasks.forEach((c) => {
  if (!['todo', 'doing', 'done'].includes(c.status)) c.status = c.done === true ? 'done' : 'todo'
  delete c.done
  c.statusId = STATUS_BUCKET[c.status]
  if (!['high', 'medium', 'low'].includes(c.priority)) c.priority = 'medium'
  if (!Array.isArray(c.tags)) c.tags = []
  if (c.deletedAt === null) delete c.deletedAt
  if (c.status === 'done' && typeof c.completedAt !== 'number') c.completedAt = at(2, 18)
})

/* ── 6. 好奇心卡：title→question / status 四档 ─────────────────────────── */
d.curiosities.forEach((c, i) => {
  if (typeof c.question !== 'string' || !c.question) c.question = c.title || ''
  if (!['todo', 'doing', 'done', 'shelf'].includes(c.status)) c.status = c.done === true ? 'done' : 'todo'
  delete c.done
  if (typeof c.pinned !== 'boolean') c.pinned = false
  if (!Array.isArray(c.tags)) c.tags = []
  if (c.deletedAt === null) delete c.deletedAt
  c.sourceUrl = c.sourceUrl || `https://example.com/curio-${i + 1}`
  c.sourceTitle = c.sourceTitle || '来源页面'
})
/* 原有 2 张都是 todo ⇒ 待探索列堆 2 张、其余三列空。改成各占一档（不改问题文本），
   四列才有内容；`status` 是好奇心卡的业务状态（不是 UI 偏好），可自由设。 */
const CURIO_STATUS_PLAN = ['todo', 'doing']
d.curiosities.forEach((c, i) => { c.status = CURIO_STATUS_PLAN[i % CURIO_STATUS_PLAN.length] })

/* ── 6b. 好奇心卡补到四档齐全 ────────────────────────────────────────────
   原夹具只有 2 张、且都是 `todo` ⇒ 好奇心看板四列里三列是「拖入卡片改变状态」空态，
   画面空洞。好奇心卡是四卡池之一（不在六层链上，无 projectId/metricId），
   四档（待探索 / 探索中 / 已求证 / 已搁置）各放一张，看板才成立。 */
const EXTRA_CURIOS = [
  { id: 'demo-curio-1', q: '同一个判断在不同行业里，边界会怎么移动？', status: 'doing', days: 12 },
  { id: 'demo-curio-2', q: '「可被第三人复核」这条标准，能不能覆盖反例？', status: 'done', days: 8 },
  { id: 'demo-curio-3', q: '如果产出成本趋近于零，判断的稀缺性会转移到哪里？', status: 'shelf', days: 20 },
]
for (const x of EXTRA_CURIOS) {
  d.curiosities.push({
    id: x.id,
    kind: 'curiosity',
    question: x.q,
    description: '',
    status: x.status,
    pinned: false,
    tags: ['认知调度'],
    customFields: {},
    sourceUrl: `https://example.com/curio-${x.id}`,
    sourceTitle: '调研笔记',
    createdAt: at(x.days, 10),
    updatedAt: at(Math.max(0, x.days - 2), 15),
  })
}

/* ── 7. 修脏数据：seed-t* 的 projectId 指向 direction id（不是 project id） ──
   实证：`seed-t1.projectId === 'seed-dir1'`，而 seed-dir1 是 Direction，projects 为空。
   这会让任务在方向台上「有归属」却追不到项目。统一改为空（成为无归属任务，
   与 audit-pano-task-5 同类），不伪造不存在的项目。 */
const projectIds = new Set()
const metricIds = new Set()
for (const dir of d.compass.directions || []) {
  for (const p of dir.projects || []) {
    projectIds.add(p.id)
    for (const m of p.metrics || []) metricIds.add(m.id)
  }
}
const droppedRefs = []
d.tasks.forEach((c) => {
  if (c.projectId && !projectIds.has(c.projectId)) { droppedRefs.push(`${c.id}.projectId=${c.projectId}`); c.projectId = undefined }
  if (c.metricId && !metricIds.has(c.metricId)) { droppedRefs.push(`${c.id}.metricId=${c.metricId}`); c.metricId = undefined }
})

/* ── 8. 主攻上限 3（本库只留 1 个） ─────────────────────────────────────── */
let focusCount = 0
for (const dir of d.compass.directions || []) {
  for (const p of dir.projects || []) {
    if (p.isFocused) { focusCount++; if (focusCount > 3) { p.isFocused = false; console.warn(`  ! 主攻超额，已关掉 ${p.id}`) } }
  }
}

/* ── 9. 选题卡（成果层，挂在指标上） ─────────────────────────────────────
   TopicCard.statusId 必填；metric.topicIds 由 normalizeAppData 幂等回填，
   这里同时写两份保持一致（回填是「topic.metricId 命中就 push」，不冲突）。 */
const panoProj = d.compass.directions
  .flatMap((x) => x.projects || [])
  .find((p) => p.id === 'audit-pano-multi-proj')
const m3 = panoProj?.metrics.find((m) => m.id === 'audit-pano-metric-3')
const m1 = panoProj?.metrics.find((m) => m.id === 'audit-pano-metric-1')

const TOPICS = [
  { id: 'demo-topic-1', title: '认知调度：为什么组织比生产更稀缺', statusId: 'topic-published', metricId: m3?.id, daysAgo: 14 },
  { id: 'demo-topic-2', title: '把一次解决过程写成可交付方案', statusId: 'topic-ready', metricId: m3?.id, daysAgo: 9 },
  { id: 'demo-topic-3', title: '证据链的最小充分结构', statusId: 'topic-making', metricId: m1?.id, daysAgo: 5 },
  { id: 'demo-topic-4', title: '反例为什么必须主动保留', statusId: 'topic-idea', metricId: m1?.id, daysAgo: 2 },
]
d.topics = TOPICS.map((t) => ({
  id: t.id,
  kind: 'topic',
  title: t.title,
  statusId: t.statusId,
  projectId: panoProj?.id,
  metricId: t.metricId,
  description: '',
  tags: ['认知调度'],
  customFields: {},
  createdAt: at(t.daysAgo, 11),
  updatedAt: at(Math.max(0, t.daysAgo - 1), 16),
  ...(t.statusId === 'topic-published' ? { completedAt: at(t.daysAgo - 2, 20) } : {}),
}))
for (const t of TOPICS) {
  const m = panoProj?.metrics.find((x) => x.id === t.metricId)
  if (m) { m.topicIds = Array.isArray(m.topicIds) ? m.topicIds : []; if (!m.topicIds.includes(t.id)) m.topicIds.push(t.id) }
}
// 其它指标补空数组（normalizeAppData 也会补，这里显式化便于核对）
for (const dir of d.compass.directions || []) {
  for (const p of dir.projects || []) for (const m of p.metrics || []) m.topicIds = Array.isArray(m.topicIds) ? m.topicIds : []
}

/* ── 9b. 主攻项目的指标数收到 2 条 ───────────────────────────────────────
   为什么必须动：`CompassPano.vue:126` 的 `laneCount = 指标数 + 收容道`，
   `:194` 判定 `laneCount > 3` 就切 `.lanes-scroll`（每条固定 360px + 横向滚动）。
   原数据主攻项目 4 指标 + 1 收容道 = 5 ⇒ 1920 视口下第 4、5 条必然被裁（实测）。
   收到 2 指标 + 1 收容道 = 3 ⇒ 走 `.lanes-multi` 等分铺满，四条泳道内容完整入镜。
   ★不是取景 hack：2 指标 + 收容道本身就是产品的常规形态（断链演示也保留了）。
   被移走的两个指标不删，改挂到「认知调度研究」方向下的项目里，六层链依旧完整。 */
const movedMetrics = (panoProj?.metrics || []).filter((m) =>
  ['audit-pano-metric-3', 'audit-pano-metric-4'].includes(m.id))
if (movedMetrics.length && panoProj) {
  const researchDir = d.compass.directions.find((x) => x.id === 'audit-tree-fold-dir')
  const researchProj = researchDir?.projects.find((p) => p.id === 'audit-tree-fold-proj')
  if (researchProj) {
    for (const m of movedMetrics) {
      panoProj.metrics = panoProj.metrics.filter((x) => x.id !== m.id)
      researchProj.metrics.push(m)
      /* 指标换了归属，挂在它下面的任务/选题必须跟着换 projectId，
         否则任务会变成「有 metricId 但 projectId 指向旧项目」的悬挂态。 */
      for (const t of d.tasks) if (t.metricId === m.id) t.projectId = researchProj.id
      for (const t of d.topics) if (t.metricId === m.id) t.projectId = researchProj.id
    }
    console.log(`  指标迁移：${movedMetrics.map((m) => m.id).join(', ')} → ${researchProj.name}`)
  }
}

/* ── 10. 独立关系表（卡间零挂载） ──────────────────────────────────────── */
const resById = new Map(d.resources.map((r) => [r.id, r]))
const snapshotOf = (rid) => {
  const r = resById.get(rid)
  return r ? JSON.parse(JSON.stringify(r)) : undefined
}

// 任务 ↔ 资源（SupportLink；subId 可选）
d.supportLinks = [
  { id: 'demo-sl-1', taskId: 'audit-pano-task-1', resourceId: 'audit-r1', from: 'ai', why: '这条正是「浏览器里的工作现场」本身的定义', createdAt: at(6) },
  { id: 'demo-sl-2', taskId: 'audit-pano-task-2', resourceId: 'audit-r5', from: 'manual', why: '反例材料先挂上，避免单向论证', createdAt: at(5) },
  { id: 'demo-sl-3', taskId: 'audit-pano-task-3', resourceId: 'audit-r3', from: 'ai', why: '复用频次是调用路径的直接证据', createdAt: at(4) },
  { id: 'demo-sl-4', taskId: 'audit-pano-task-4', resourceId: 'audit-r4', from: 'manual', createdAt: at(3) },
].map((l) => ({ ...l, snapshot: snapshotOf(l.resourceId) }))

// 选题 ↔ 资源（TopicResourceLink）
d.topicResourceLinks = [
  { id: 'demo-trl-1', topicId: 'demo-topic-1', resourceId: 'audit-thesis', from: 'manual', why: '核心论点出处', createdAt: at(13) },
  { id: 'demo-trl-2', topicId: 'demo-topic-2', resourceId: 'audit-r4', from: 'ai', why: '「可交付方案」的现成样本', createdAt: at(8) },
  { id: 'demo-trl-3', topicId: 'demo-topic-3', resourceId: 'audit-r2', from: 'manual', createdAt: at(4) },
  { id: 'demo-trl-4', topicId: 'demo-topic-4', resourceId: 'audit-r5', from: 'ai', why: '反例材料支撑「必须主动保留」', createdAt: at(1) },
].map((l) => ({ ...l, snapshot: snapshotOf(l.resourceId) }))

// 好奇心 ↔ 资源（CurioSupportLink）
d.curioSupportLinks = [
  { id: 'demo-csl-1', curioId: 'seed-c1', resourceId: 'audit-r2', from: 'ai', why: '最小结构里包含判据覆盖边界', createdAt: at(7) },
  { id: 'demo-csl-2', curioId: 'seed-c2', resourceId: 'seed-r5', from: 'manual', createdAt: at(5) },
]

// 常用夹（ResourceFolder + ResourceFolderMirror）
d.resourceFolders = [
  { id: 'demo-folder-1', name: '证据链方法', pinned: true },
  { id: 'demo-folder-2', name: '工程基线' },
]
d.resourceFolderMirrors = [
  { id: 'demo-rfm-1', folderId: 'demo-folder-1', resourceId: 'audit-r1', order: 0, addedAt: at(10), snapshot: snapshotOf('audit-r1') },
  { id: 'demo-rfm-2', folderId: 'demo-folder-1', resourceId: 'audit-r2', order: 1, addedAt: at(9), snapshot: snapshotOf('audit-r2') },
  { id: 'demo-rfm-3', folderId: 'demo-folder-1', resourceId: 'audit-r5', order: 2, addedAt: at(8), snapshot: snapshotOf('audit-r5') },
  { id: 'demo-rfm-4', folderId: 'demo-folder-2', resourceId: 'seed-r1', order: 0, addedAt: at(20), snapshot: snapshotOf('seed-r1') },
  { id: 'demo-rfm-5', folderId: 'demo-folder-2', resourceId: 'seed-r5', order: 1, addedAt: at(18), snapshot: snapshotOf('seed-r5') },
]

/* ── 11. 策展台：论证节点卡 + 投射记录 ─────────────────────────────────── */
const WS = 'zy-audit-curation'
d.argCards = [
  { id: 'demo-arg-1', kind: 'argument', title: '瓶颈不在生产，在组织', content: '产出变便宜之后，稀缺的是把判断组织成可复用结构的能力。', workspaceId: WS, order: 0, linkedResourceIds: ['audit-thesis'], customFields: {}, createdAt: at(20), updatedAt: at(12) },
  { id: 'demo-arg-2', kind: 'argument', title: '证据要能追到出处', content: '每个核心判断都能追到来源、反例与适用边界。', workspaceId: WS, order: 1, linkedResourceIds: ['audit-r1', 'audit-r2'], customFields: {}, createdAt: at(18), updatedAt: at(10) },
  { id: 'demo-arg-3', kind: 'argument', title: '复用发生在问题出现时', content: '被反复调用的资产，检索成本远低于一次性阅读。', workspaceId: WS, order: 2, linkedResourceIds: ['audit-r3'], customFields: {}, createdAt: at(16), updatedAt: at(8) },
  { id: 'demo-arg-4', kind: 'argument', title: '反例必须主动保留', content: '只留支持性材料会让判断失去可证伪性。', workspaceId: WS, order: 3, linkedResourceIds: ['audit-r5'], customFields: {}, createdAt: at(14), updatedAt: at(6) },
  { id: 'demo-arg-5', kind: 'argument', title: '成果要能被他人阅读', content: '把论证结构变成他人可打开的方案，而不是自己的记录。', workspaceId: WS, order: 4, linkedResourceIds: ['audit-r4'], customFields: {}, createdAt: at(12), updatedAt: at(4) },
]

// 资源台 → 策展台 的镜像投射（R61 方向反转：targetWsId 标记）
const PROJECTED = [
  { rid: 'audit-r1', cat: 'audit-cat-signal', order: 0 },
  { rid: 'audit-r2', cat: 'audit-cat-ev-min', order: 1 },
  { rid: 'audit-r3', cat: 'audit-cat-ev-reuse', order: 2 },
  { rid: 'audit-r4', cat: 'audit-cat-ev-read', order: 3 },
  { rid: 'audit-r5', cat: 'audit-cat-ev-bound', order: 4 },
]
d.curationProjections = PROJECTED.map((p, i) => ({
  id: `demo-cp-${i + 1}`,
  kind: 'card',
  wsId: 'zy-curation',
  cardId: p.rid,
  targetWsId: WS,
  targetCatId: p.cat,
  curOrder: p.order,
  addedAt: at(15 - i),
  snapshot: snapshotOf(p.rid),
}))

/* 4b 收编进来的卡按迁移器规则补投射（catId 保留原台内分类，targetCatId 同值） */
for (const c of d.resources) {
  if (!c.__origWs) continue
  const existed = d.curationProjections.some((p) => p.kind === 'card' && p.cardId === c.id && p.targetWsId === c.__origWs)
  if (!existed) {
    d.curationProjections.push({
      id: `demo-cp-${c.id}`,
      kind: 'card',
      wsId: CURATION_WS_ID,
      cardId: c.id,
      catId: c.__origCat || undefined,
      targetWsId: c.__origWs,
      targetCatId: c.__origCat || undefined,
      addedAt: at(15),
      snapshot: snapshotOf(c.id),
    })
  }
  delete c.__origWs
  delete c.__origCat
}

/* ── 12. 今日三件事（3 槽，挂在主攻项目上） ─────────────────────────────── */
/* ★ 完成态真源是**任务卡**，不是 slot.done：
   `useCompassHome.ts:367` 的 `focusSlotDone(slot)` → `focusSlotStatus(slot)`，
   后者对 `sourceType === 'task'` 且是今天时**先查任务卡**（`taskStatusOf`），
   只有查不到才回落 `slot.statusSnapshot`。
   ⇒ 只把 slot.done 写 true、任务卡仍是 doing，界面照样显示「进行中」（实测踩到）。
   所以第三件事要显示完成，必须同时把 audit-pano-task-4 置为 done。 */
const doneTask = d.tasks.find((t) => t.id === 'audit-pano-task-4')
if (doneTask) {
  doneTask.status = 'done'
  doneTask.statusId = 'task-done'
  doneTask.completedAt = at(0, 11)
}
/* ★9b 把 metric-3 / metric-4 迁到了研究项目，audit-pano-task-4 跟着换了 projectId。
   但它是今日三件事的第三槽 —— 「今天最重要的三件事」必须指向主攻项目，
   否则首屏会出现「主攻项目是 A，三件事却挂在 B」的错位（画面自相矛盾）。
   ⇒ 把它改挂回主攻项目的 metric-1（该指标已有 2 个任务，加上它是 3 个，仍在同项目内）。 */
const focusProj = d.compass.directions
  .flatMap((x) => x.projects || [])
  .find((p) => p.isFocused)
const focusMetric1 = focusProj?.metrics.find((m) => m.id === 'audit-pano-metric-1')
if (doneTask && focusProj && focusMetric1) {
  doneTask.projectId = focusProj.id
  doneTask.metricId = focusMetric1.id
  if (!focusMetric1.taskIds.includes(doneTask.id)) focusMetric1.taskIds.push(doneTask.id)
  /* 从迁走的 metric-4 里摘掉，避免一个任务同时挂在两个指标上 */
  for (const dir of d.compass.directions) {
    for (const p of dir.projects || []) {
      for (const m of p.metrics || []) {
        if (m.id !== focusMetric1.id) m.taskIds = (m.taskIds || []).filter((x) => x !== doneTask.id)
      }
    }
  }
}
d.dailyFocus = {
  [TODAY]: [
    { id: 'demo-focus-1', sourceType: 'task', sourceId: 'audit-pano-task-1', text: '整理浏览器现场里的判断与证据', done: false, statusSnapshot: 'doing', updatedAt: at(0, 9) },
    { id: 'demo-focus-2', sourceType: 'task', sourceId: 'audit-pano-task-2', text: '为关键判断补齐反例与适用边界', done: false, statusSnapshot: 'todo', updatedAt: at(0, 9) },
    { id: 'demo-focus-3', sourceType: 'task', sourceId: 'audit-pano-task-4', text: '复盘本周三件事与项目指标的对齐情况', done: true, doneAt: at(0, 11), statusSnapshot: 'done', updatedAt: at(0, 11) },
  ],
  [dayKey(at(1))]: [
    { id: 'demo-focus-h1', sourceType: 'task', sourceId: 'audit-pano-task-1', text: '整理浏览器现场里的判断与证据', done: true, doneAt: at(1, 17), statusSnapshot: 'done', updatedAt: at(1, 17) },
    { id: 'demo-focus-h2', sourceType: 'task', sourceId: 'audit-pano-task-3', text: '把高频问题与对应资源建立可召回索引', done: true, doneAt: at(1, 18), statusSnapshot: 'done', updatedAt: at(1, 18) },
  ],
  [dayKey(at(2))]: [
    { id: 'demo-focus-h3', sourceType: 'task', sourceId: 'audit-pano-task-2', text: '为关键判断补齐反例与适用边界', done: true, doneAt: at(2, 16), statusSnapshot: 'done', updatedAt: at(2, 16) },
  ],
}
/* focusAutoDate = 今天 ⇒ 启动期不会再自动推荐覆盖这三槽。
   不写它，R169-T3 会「每天第一次打开时自动推荐一次」把手工挑的三件事盖掉。 */
d.focusAutoDate = TODAY

/* ── 13. 计划执行安排事件（任务/选题/好奇心共用日历） ───────────────────── */
d.planScheduleEvents = [
  { id: 'demo-pse-1', cardId: 'audit-pano-task-1', cardKind: 'task', at: at(0, 9), date: TODAY, source: 'focus' },
  { id: 'demo-pse-2', cardId: 'audit-pano-task-2', cardKind: 'task', at: at(0, 9), date: TODAY, source: 'focus' },
  { id: 'demo-pse-3', cardId: 'demo-topic-3', cardKind: 'topic', at: at(1, 10), date: dayKey(at(-1)), source: 'detail' },
]

/* ── 14. stats：lastVisits / lastReuse（热度与复用徽标） ────────────────── */
d.stats = d.stats && typeof d.stats === 'object' ? d.stats : {}
d.stats.weekly = []
d.stats.lastVisits = d.stats.lastVisits || {}
d.stats.lastReuse = d.stats.lastReuse || {}
d.stats.wrr = { totalCumulativeUsage: 0, thisWeekUsage: 0, lastUpdatedAt: NOW }
d.resources.forEach((r, i) => {
  d.stats.lastVisits[r.id] = at(Math.max(0, 10 - i), 14)
  if (r.callCount >= 3) d.stats.lastReuse[r.id] = at(Math.max(0, 5 - (i % 5)), 16)
})
d.stats.wrr.totalCumulativeUsage = d.resources.reduce((s, r) => s + (r.callCount || 0), 0)
d.stats.wrr.thisWeekUsage = d.resources.slice(0, 4).reduce((s, r) => s + (r.callCount || 0), 0)

/* ── 15. 幂等戳：全部置位，跳过启动期迁移（否则会改数据、也会拖慢截图） ── */
d.subtasksFoldedAt = NOW
d.hubMigratedAt = NOW
d.hubMergedAt = NOW
d.catsMigratedAt = NOW
d.boardCardsPooledAt = NOW
d.hotStatsSplitAt = NOW
d.tagsVisibleMigratedAt = NOW
d.tagTreeRevision = 1
d.version = 2

/* ── 16. fieldConfig：补 topic / thesis 组 ─────────────────────────────── */
d.fieldConfig = d.fieldConfig || {}
if (!Array.isArray(d.fieldConfig.topic)) {
  d.fieldConfig.topic = [
    { key: 'title', label: '选题', type: 'text', visible: true, order: 0 },
    { key: 'projectId', label: '所属项目', type: 'text', visible: true, order: 1 },
    { key: 'metricId', label: '成功指标', type: 'text', visible: true, order: 2 },
    { key: 'statusId', label: '选题状态', type: 'select', visible: true, order: 3 },
    { key: 'dueDate', label: '计划执行日期', type: 'date', visible: true, order: 4 },
    { key: 'description', label: '说明', type: 'text', visible: false, order: 5 },
    { key: 'tags', label: '标签', type: 'tags', visible: false, order: 6 },
    { key: 'assets', label: '附件', type: 'text', visible: true, order: 7 },
  ]
}
if (!Array.isArray(d.fieldConfig.thesis)) {
  d.fieldConfig.thesis = [
    { key: 'title', label: '论点', type: 'text', visible: true, order: 0 },
    { key: 'description', label: '论证', type: 'text', visible: true, order: 1 },
    { key: 'tags', label: '标签', type: 'tags', visible: false, order: 2 },
    { key: 'createdAt', label: '创建时间', type: 'date', visible: false, order: 3 },
    { key: 'link', label: '链接', type: 'text', visible: false, order: 4 },
    { key: 'assets', label: '附件', type: 'text', visible: true, order: 5 },
  ]
}

/* ── 17. 主题卡（策展台 L1 根，isThesis） ───────────────────────────────── */
const thesis = d.resources.find((r) => r.id === 'audit-thesis')
if (thesis) {
  thesis.isThesis = true
  thesis.workspaceId = WS
  thesis.categoryId = 'audit-cat-thesis-gap'
  thesis.description = '问题不在信息不足，而在判断没有被组织。'
  thesis.curOrder = 0
  thesis.callCount = 6
}

/* ── 18. 方向台：补 term / order / nextStep，指标挂上 topicIds ─────────── */
d.compass.directions.forEach((dir, i) => {
  if (!dir.status) dir.status = 'active'
  if (!dir.term) dir.term = ['long', 'mid', 'short'][i % 3]
  if (typeof dir.order !== 'number') dir.order = i
  ;(dir.projects || []).forEach((p, j) => {
    if (typeof p.progress !== 'number') p.progress = 0
    if (!p.status) p.status = 'active'
    if (typeof p.order !== 'number') p.order = j
    if (typeof p.nextStep !== 'string') p.nextStep = ''
    if (typeof p.isFocused !== 'boolean') p.isFocused = false
  })
})

fs.writeFileSync(OUT, JSON.stringify(d, null, 2) + '\n', 'utf8')

/* ── 19. 事件日志（热力图真源，独立键 zy_event_log） ────────────────────
   为什么必须造：画像页年度热力图不读 AppData，读的是
   `buildDailyStats(data, events)` 的产物（`shared/utils/dailyStats.ts:200`），
   而 events 来自 `zy_event_log`（`shared/utils/eventLog.ts:64`）。
   只有 AppData 没有事件日志 ⇒ 热力图整年静默档（lv0），画像页等于空图。
   口径（`dailyStats.ts:42` 的 W 表）：采集 res 1.0 / curio 1.2 / task 1.5，
   调出 call 1.0，任务→进行中 1.5 / →已完成 3.0，修改 0.8。
   档位（`levelOf`）：0 / 1–8 / 9–18 / 19–32 / 33–52 / ≥53。
   ⇒ 每天 6–10 个事件落在「常规~高负荷」档，既有层次又不至于满格一片。 */
const events = []
let eid = 0
const pushEvent = (ts, action, kind, title, cardId, to) => {
  events.push({ id: `demo-ev-${String(++eid).padStart(4, '0')}`, ts, action, kind, title, cardId, deviceId: 'demo', ...(to ? { to } : {}) })
}

const resTitles = d.resources.map((r) => [r.id, r.title])
const taskTitles = d.tasks.map((t) => [t.id, t.title])
const curioTitles = d.curiosities.map((c) => [c.id, c.question])
const topicTitles = d.topics.map((t) => [t.id, t.title])
const pick = (arr, i) => arr[i % arr.length]

/* 近 300 天铺事件；用确定性伪随机（不引 Math.random，保证可复现） */
let seed = 20261204
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }

for (let daysAgo = 300; daysAgo >= 0; daysAgo--) {
  const base = at(daysAgo, 9)
  const r = rnd()
  /* 约 22% 的日子完全静默（真实使用有空白），其余按强度分三档 */
  if (r < 0.22) continue
  const intensity = r < 0.55 ? 1 : r < 0.82 ? 2 : 3
  const n = intensity === 1 ? 2 : intensity === 2 ? 5 : 8
  for (let k = 0; k < n; k++) {
    const ts = base + k * 3600000 + Math.floor(rnd() * 1800000)
    const slot = rnd()
    if (slot < 0.34) {
      const [id, title] = pick(resTitles, Math.floor(rnd() * resTitles.length))
      pushEvent(ts, k === 0 ? 'create' : 'call', 'resource', title, id)
    } else if (slot < 0.58) {
      const [id, title] = pick(taskTitles, Math.floor(rnd() * taskTitles.length))
      if (k % 3 === 0) pushEvent(ts, 'status', 'task', title, id, rnd() < 0.45 ? 'done' : 'doing')
      else if (k % 3 === 1) pushEvent(ts, 'create', 'task', title, id)
      else pushEvent(ts, 'edit', 'task', title, id)
    } else if (slot < 0.74) {
      const [id, title] = pick(curioTitles, Math.floor(rnd() * curioTitles.length))
      pushEvent(ts, k % 2 === 0 ? 'create' : 'status', 'curiosity', title, id, k % 2 ? (rnd() < 0.5 ? 'done' : 'doing') : undefined)
    } else if (slot < 0.88) {
      const [id, title] = pick(topicTitles, Math.floor(rnd() * topicTitles.length))
      pushEvent(ts, k % 2 === 0 ? 'create' : 'edit', 'topic', title, id)
    } else {
      const [id, title] = pick(resTitles, Math.floor(rnd() * resTitles.length))
      pushEvent(ts, 'call', 'resource', title, id)
    }
  }
  /* 高强度日补一条「今日三件事完成」（W.focus = 2.5） */
  if (intensity === 3) {
    const [id, title] = pick(taskTitles, 0)
    pushEvent(base + 9 * 3600000, 'outcome', 'task', title, id)
  }
}
events.sort((a, b) => a.ts - b.ts)

const EVENTS_OUT = path.resolve(path.dirname(OUT), 'event_log.json')
fs.writeFileSync(EVENTS_OUT, JSON.stringify(events) + '\n', 'utf8')

/* ── 自检报告 ─────────────────────────────────────────────────────────── */
const count = (k) => (Array.isArray(d[k]) ? d[k].length : 0)
const focus = d.compass.directions.flatMap((x) => x.projects || []).filter((p) => p.isFocused).length
const orphanTask = d.tasks.filter((t) => !t.projectId && !t.metricId).length
const activeDays = new Set(events.map((e) => dayKey(e.ts))).size
console.log('── 演示数据补全完成 ──')
console.log(`  输入 ${SRC}`)
console.log(`  输出 ${OUT}`)
console.log(`  事件日志 ${events.length} 条 / ${activeDays} 个活跃日 → ${EVENTS_OUT}`)
console.log(`  六层：愿景1 使命1 战略目标${d.compass.directions.length} 项目${d.compass.directions.flatMap((x) => x.projects || []).length} 指标${d.compass.directions.flatMap((x) => (x.projects || []).flatMap((p) => p.metrics || [])).length} 任务${count('tasks')}`)
console.log(`  四卡池：资源${count('resources')} 任务${count('tasks')} 好奇${count('curiosities')} 选题${count('topics')}`)
console.log(`  关系表：supportLinks ${count('supportLinks')} · topicResourceLinks ${count('topicResourceLinks')} · curioSupportLinks ${count('curioSupportLinks')} · curationProjections ${count('curationProjections')} · resourceFolderMirrors ${count('resourceFolderMirrors')}`)
console.log(`  论证节点 ${count('argCards')} · 常用夹 ${count('resourceFolders')} · 主攻 ${focus}（上限 3）· 无归属任务 ${orphanTask}`)
console.log(`  今日三件事 ${d.dailyFocus[TODAY].length} 槽（${TODAY}）· focusAutoDate=${d.focusAutoDate}`)
if (droppedRefs.length) console.log(`  修掉脏引用 ${droppedRefs.length} 处：${droppedRefs.join(' | ')}`)
