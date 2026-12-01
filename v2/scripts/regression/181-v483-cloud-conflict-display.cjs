/**
 * V4.8.3 · 云同步冲突可读化。
 *
 * 行为断言直接加载产品里的 threeWayMerge.ts / conflictDisplay.ts：
 * - 子任务、关系记录、今日三件事、历史隐藏都带人类可读身份；
 * - 冲突 id 仍按原公式生成，并可用原 id 写回；
 * - 展示投影不把 UUID / 字段代码当主标题，长文本不截断。
 * 静态断言锁住弹窗的默认不预选、技术详情折叠与批量二次确认。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.8.3 · 云同步冲突可读化】')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* behavior unavailable without compiler */ }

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

const mergeTool = loadModule('shared/cloud/threeWayMerge.ts', '.v483-merge.tmp.cjs')
const displayTool = loadModule('shared/cloud/conflictDisplay.ts', '.v483-display.tmp.cjs')
const FOCUS_ID = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

function clone(value) {
  return JSON.parse(JSON.stringify(value))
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
      ...extra,
    },
    ui: null,
    eventLog: [],
  }
}

function task(id, title, subtasks = []) {
  return {
    id,
    kind: 'task',
    title,
    description: '',
    status: 'todo',
    priority: 'medium',
    tags: [],
    pinned: false,
    customFields: {},
    createdAt: 1,
    updatedAt: 1,
    subtasks,
  }
}

function resource(id, title) {
  return {
    id,
    kind: 'resource',
    title,
    description: '',
    linkType: 'url',
    link: `https://example.com/${id}`,
    workspaceId: 'w1',
    categoryId: '',
    tags: [],
    pinned: false,
    callCount: 0,
    customFields: {},
    createdAt: 1,
    updatedAt: 1,
  }
}

function conflictOf(result, predicate) {
  return result.conflicts.find(predicate)
}

check('V483-C1 ★子任务冲突带父任务身份与子任务标题，原 conflict id 仍可取云端并写回', () => {
  if (!mergeTool) return false
  const base = snapshot({
    tasks: [task('t1', '推进 AI 方案', [{ id: 's1', title: '补充竞品证据', done: false }])],
  })
  const local = clone(base)
  const remote = clone(base)
  local.data.tasks[0].subtasks[0].title = '子任务本机'
  remote.data.tasks[0].subtasks[0].title = '子任务云端'

  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const conflict = conflictOf(preview, row => row.recordId === 's1')
  if (!conflict) return false
  const resolved = mergeTool.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  const resolvedTask = resolved.state.data.tasks.find(row => row.id === 't1')
  return conflict.id === 'task:s1:title:data.tasks.subtasks.title'
    && conflict.recordLabel.includes('子任务《')
    && conflict.contextLabel.includes('父任务《推进 AI 方案》')
    && conflict.fieldPath.includes('title')
    && conflict.technicalPath.includes('t1')
    && conflict.technicalPath.includes('s1')
    && resolvedTask.subtasks[0].title === '子任务云端'
})

check('V483-C2 ★任务资源关系冲突用两端卡名替代关系 UUID，原 conflict id 仍可写回', () => {
  if (!mergeTool) return false
  const base = snapshot({
    tasks: [task('t1', '推进 AI 方案')],
    resources: [resource('r1', '产品介绍 PPT')],
    supportLinks: [{ id: 'l1', taskId: 't1', resourceId: 'r1', from: 'manual', why: '基线理由', createdAt: 1 }],
  })
  const local = clone(base)
  const remote = clone(base)
  local.data.supportLinks[0].why = '本机理由'
  remote.data.supportLinks[0].why = '云端理由'

  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const conflict = conflictOf(preview, row => row.recordId === 'l1')
  if (!conflict) return false
  const resolved = mergeTool.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  const link = resolved.state.data.supportLinks.find(row => row.id === 'l1')
  return conflict.id === 'supportLink:l1:why:data.supportLinks.why'
    && conflict.recordLabel === '任务《推进 AI 方案》→资源《产品介绍 PPT》'
    && !conflict.recordLabel.includes('l1')
    && conflict.technicalPath.includes('supportLinks[l1]')
    && link.why === '云端理由'
})

check('V483-C3 ★今日三件事冲突保留日期与事项文本，裸槽位 UUID 只留在技术路径', () => {
  if (!mergeTool) return false
  const base = snapshot({
    dailyFocus: {
      '2026-12-01': [{ id: FOCUS_ID, slotIndex: 0, sourceType: 'text', text: '用户故事说明', done: false, updatedAt: 1 }],
    },
  })
  const local = clone(base)
  const remote = clone(base)
  local.data.dailyFocus['2026-12-01'][0].text = '本机说明'
  remote.data.dailyFocus['2026-12-01'][0].text = '云端说明'

  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const conflict = conflictOf(preview, row => row.recordId === FOCUS_ID)
  if (!conflict) return false
  const resolved = mergeTool.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  const slot = resolved.state.data.dailyFocus['2026-12-01'][0]
  return conflict.id === `dailyFocus:${FOCUS_ID}:text:data.dailyFocus.2026-12-01.text`
    && conflict.recordLabel.includes('2026-12-01')
    && conflict.recordLabel.includes('今日三件事')
    && !conflict.recordLabel.includes(FOCUS_ID)
    && conflict.fieldPath.includes('text')
    && conflict.technicalPath.includes(FOCUS_ID)
    && slot.text === '云端说明'
})

check('V483-C4 ★历史隐藏冲突用日期与事项名描述，slotId 不再进入主标题', () => {
  if (!mergeTool) return false
  const focus = {
    '2026-12-01': [{ id: FOCUS_ID, slotIndex: 0, sourceType: 'text', text: '用户故事说明', done: false, updatedAt: 1 }],
  }
  const base = snapshot({ dailyFocus: focus, focusHistoryHidden: { '2026-12-01': [{ slotId: FOCUS_ID, hiddenAt: 10 }] } })
  const local = snapshot({ dailyFocus: focus, focusHistoryHidden: { '2026-12-01': [{ slotId: FOCUS_ID, hiddenAt: 20 }] } })
  const remote = snapshot({ dailyFocus: focus, focusHistoryHidden: { '2026-12-01': [{ slotId: FOCUS_ID, hiddenAt: 30 }] } })
  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const conflict = preview.conflicts[0]
  if (!conflict) return false
  const resolved = mergeTool.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  const hidden = resolved.state.data.focusHistoryHidden['2026-12-01'][0]
  return conflict.recordLabel.includes('2026-12-01')
    && conflict.recordLabel.includes('历史镜像隐藏')
    && conflict.recordLabel.includes('用户故事说明')
    && !conflict.recordLabel.includes(FOCUS_ID)
    && hidden.hiddenAt === 30
})

check('V483-C5 ★展示投影按记录分组：字段中文化、UUID 不当主标题、长文本不截断', () => {
  if (!displayTool) return false
  const longText = '长'.repeat(520)
  const conflicts = [
    {
      id: `task:${FOCUS_ID}:mysteryField:data.tasks.mysteryField`,
      type: 'task',
      recordId: FOCUS_ID,
      title: FOCUS_ID,
      recordLabel: '任务卡',
      field: 'mysteryField',
      kind: 'field',
      baseValue: null,
      localValue: longText,
      remoteValue: true,
      baseMissing: true,
    },
    {
      id: `task:${FOCUS_ID}:tags:data.tasks.tags`,
      type: 'task',
      recordId: FOCUS_ID,
      title: FOCUS_ID,
      recordLabel: '任务卡',
      field: 'tags',
      kind: 'field',
      baseValue: [],
      localValue: ['增长', '产品'],
      remoteValue: ['增长'],
    },
  ]
  const model = displayTool.buildConflictDisplay(conflicts)
  const record = model.records[0]
  const unknown = record.rows.find(row => row.fieldPathLabel === '字段 mysteryField')
  const tags = record.rows.find(row => row.fieldPathLabel === '标签')
  return model.totalRecords === 1
    && record.recordLabel === '任务卡（记录 1）'
    && !record.recordLabel.includes(FOCUS_ID)
    && record.rows.length === 2
    && !!unknown
    && unknown.local.text.length === 520
    && unknown.remote.text === '是'
    && tags.local.text === '#增长、#产品'
    && tags.technical.recordId === FOCUS_ID
})

check('V483-C6 ★关系冲突展示继续用两端卡名，不由 store 缺失退回 UUID', () => {
  if (!mergeTool || !displayTool) return false
  const data = {
    resources: [resource('r1', '产品介绍 PPT')],
    tasks: [task('t1', '推进 AI 方案')],
    supportLinks: [{ id: 'l1', taskId: 't1', resourceId: 'r1', from: 'manual', why: '基线理由', createdAt: 1 }],
  }
  const base = snapshot(data)
  const local = clone(base)
  const remote = clone(base)
  local.data.supportLinks[0].why = '本机理由'
  remote.data.supportLinks[0].why = '云端理由'
  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const model = displayTool.buildConflictDisplay(preview.conflicts, displayTool.buildConflictLookup(data))
  const record = model.records[0]
  return model.totalRecords === 1
    && record.recordLabel === '任务《推进 AI 方案》→资源《产品介绍 PPT》'
    && !record.recordLabel.includes('l1')
    && record.rows[0].fieldLabel === '判词'
})

check('V483-C7 ★弹窗默认不预选、技术详情默认折叠、批量必须进入二次确认态', () => {
  const modal = read('/newtab/components/cloud/CloudMergeConflictModal.vue')
  return modal.includes('const choices = ref<MergeChoices>({})')
    && modal.includes('choices.value = {}')
    && modal.includes('<details class="cmc-tech">')
    && !modal.includes('<details class="cmc-tech" open')
    && modal.includes('function armBatch(side: MergeSide)')
    && modal.includes('function applyBatch()')
    && modal.includes('class="cmc-batch-confirm"')
    && modal.includes('确认全部保留本机')
    && modal.includes('<h3>{{ card.recordLabel }}</h3>')
    && !modal.includes('{{ row.recordId }}')
    && !modal.includes('{{ card.recordId }}')
    && modal.includes('{{ row.technical.recordId }}')
})

check('V483-C8 ★弹窗接入展示投影，主值列不再使用旧 360 字截断', () => {
  const modal = read('/newtab/components/cloud/CloudMergeConflictModal.vue')
  const projection = read('/shared/cloud/conflictDisplay.ts')
  return modal.includes("from '@/shared/cloud/conflictDisplay'")
    && modal.includes('buildConflictDisplay(conflicts.value, lookup.value)')
    && !modal.includes('.slice(0, 360)')
    && !projection.includes('.slice(0, 360)')
    && projection.includes('export function buildConflictDisplay(')
})

check('V483-C9 ★附件冲突用附件名与父卡名表达，展示类型为附件且原 conflict id 可写回', () => {
  if (!mergeTool) return false
  const base = snapshot({
    resources: [{
      ...resource('r1', '父卡'),
      assets: [{ id: 'a1', kind: 'pdf', name: '产品资料.pdf', size: 100, mime: 'application/pdf', createdAt: 1 }],
    }],
  })
  const local = clone(base)
  const remote = clone(base)
  local.data.resources[0].assets[0].name = '本机附件.pdf'
  remote.data.resources[0].assets[0].name = '云端附件.pdf'
  const preview = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const conflict = conflictOf(preview, row => row.recordId === 'a1')
  if (!conflict) return false
  const resolved = mergeTool.mergeThreeWaySnapshots(base, local, remote, { [conflict.id]: 'remote' })
  return conflict.id === 'resource:a1:name:data.resources.assets.name'
    && conflict.recordLabel === '附件《本机附件.pdf》'
    && conflict.contextLabel === '父卡《父卡》'
    && conflict.displayType === 'attachment'
    && conflict.technicalPath.includes('data.resources[r1].assets[a1].name')
    && resolved.state.data.resources[0].assets[0].name === '云端附件.pdf'
})
