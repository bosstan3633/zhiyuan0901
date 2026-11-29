/**
 * V4.7.9 专项回归分片（T1–T5 性能与架构收口 + F1–F5 产品与设计优化）
 */
const { check, read, codeOnly, exists } = require('./helpers.cjs')

console.log('\n── V4.7.9 性能架构与体验收口（172） ──')

check('V479-T1 轻量资源镜像快照白名单：resourceMirrors 不再全量 JSON 深拷贝，topicResourceLinks 统一复用 cloneResourceMirrorSnapshot', () => {
  const rm = codeOnly(read('/shared/storage/resourceMirrors.ts'))
  const trl = codeOnly(read('/shared/utils/topicResourceLinks.ts'))
  return !rm.includes('JSON.parse(JSON.stringify(resource))')
    && rm.includes('slimSnapshotInPlace')
    && trl.includes('cloneResourceMirrorSnapshot(input.resource)')
    && !trl.includes('JSON.parse(JSON.stringify(input.resource))')
})

check('V479-T2 全局浮层 Shadow DOM 隔离与四主题令牌同步', () => {
  const ov = read('/content/overlay-impl.ts')
  return ov.includes("attachShadow({ mode: 'open' })")
    && ov.includes('THEME_SURFACES')
    && ov.includes('composedPath')
    && ov.includes(':host{all:initial;')
})

check('V479-T3 useCompassHome.ts 拆分任务工作面子域后回到 1500 行线内', () => {
  const fs = require('fs')
  const path = require('path')
  const file = path.join(__dirname, '..', '..', 'src', 'newtab', 'views', 'useCompassHome.ts')
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).length
  return exists('/newtab/views/useCompassHomeTaskWork.ts') && lines < 1400
})

check('V479-T4 Workspace.vue 手写 .modal-overlay 弹窗统一收口至共享 Modal.vue', () => {
  const fs = require('fs')
  const path = require('path')
  const raw = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'newtab', 'views', 'Workspace.vue'), 'utf8')
  return raw.includes("import Modal from '@/shared/components/Modal.vue'")
    && !raw.includes('class="modal-overlay open"')
})

check('V479-T5 shared/cloud/sync.ts 按职责拆分 syncTypes / syncManifest / syncAssets', () => {
  return exists('/shared/cloud/syncTypes.ts')
    && exists('/shared/cloud/syncManifest.ts')
    && exists('/shared/cloud/syncAssets.ts')
})

check('V479-F1 子任务残留清理：dailyStats 规则与今日明细、ReviewPanel、AI 复盘均不再输出子任务', () => {
  const ds = codeOnly(read('/shared/utils/dailyStats.ts'))
  const rp = codeOnly(read('/newtab/components/dashboard/ReviewPanel.vue'))
  const rv = codeOnly(read('/shared/ai/review.ts'))
  const hm = codeOnly(read('/newtab/components/profile/PiAnnualHeatmap.vue'))
  return !ds.includes('子任务勾选') && !rp.includes('子任务完成') && !rv.includes('子任务完成') && !hm.includes('子任务')
})

check('V479-F2 热力图今日说明收口为紧凑图标浮层 + 百分制「知源指数」接入全库总览', () => {
  const hm = read('/newtab/components/profile/PiAnnualHeatmap.vue')
  const pulse = read('/newtab/components/profile/PiLibraryPulse.vue')
  const zi = read('/shared/analytics/zhiyuanIndex.ts')
  return hm.includes('pi-hm-info-trigger') && hm.includes('pi-hm-popover')
    && pulse.includes('computeZhiyuanIndex') && pulse.includes('知源指数')
    && zi.includes('采集沉淀') && zi.includes('调出复用') && zi.includes('策展转化') && zi.includes('任务闭环') && zi.includes('持续活跃')
})

check('V479-F3 月视图历史三件事紧凑单行胶囊 + 日详情弹窗历史行 3 列网格防单字截断', () => {
  const css = read('/newtab/components/compass/TaskCalendarView.css')
  const vue = read('/newtab/components/compass/TaskCalendarView.vue')
  return css.includes('.cal-modal-task.is-history-mirror {\n  grid-template-columns: minmax(0, 1fr) auto 26px;')
    && css.includes('.cal-history-label {\n  display: none;')
    && vue.includes('@click="openDay(cell.key)"')
})

check('V479-F4 任务与选题详情去重安排历程，保留进入今日三件事并展示卡片创建时间', () => {
  const td = codeOnly(read('/newtab/components/compass/TaskDetailDrawer.vue'))
  const tpd = codeOnly(read('/newtab/components/compass/TopicDetailDrawer.vue'))
  const cfh = read('/newtab/components/compass/CardFocusHistory.vue')
  return !td.includes('PlanScheduleHistory')
    && !tpd.includes('PlanScheduleHistory')
    && td.includes('CardFocusHistory')
    && tpd.includes('CardFocusHistory')
    && cfh.includes('创建于')
})

check('V479-F5（V4.8.1 重指）洞察页推进链对齐：好奇心与选题区由 4×2 指标大表改为生命推进链，仍须无灰色占位格且可点击下钻', () => {
  const ca = codeOnly(read('/newtab/components/profile/PiCardAnalysis.vue'))
  return ca.includes('const funnelSteps = computed<FunnelStep[]>(() => {')
    && ca.includes("if (props.kind === 'curiosity') {")
    && ca.includes('const b = props.analysis.topic')
    && ca.includes('v-for="(step, idx) in funnelSteps"')
    && ca.includes('class="pi-funnel-step"')
    && ca.includes('@click="setFilter(kind, step.filter, step.label)"')
    && ca.includes("label: '探索中 / 已求证'")
    && ca.includes("label: '完成 / 发布态'")
    && ca.includes('.pi-ca-funnel { display: flex; flex-direction: column;')
    && ca.includes('.pi-funnel-step { display: grid; grid-template-columns: minmax(140px, 190px) minmax(0, 1fr) 76px;')
    && !ca.includes('pi-ca-summary')
    && !ca.includes("label: '进入三件事', note: '历史频次仅任务 / 选题'")
})
