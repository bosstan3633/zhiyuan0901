/**
 * V3.9.32 · 方向台「策展模式」全屏二级页（批 A）。
 *
 *   ① 路由 /compass/curation + 方向台左栏第三入口（用户拍板：全屏、二级页面）；
 *   ② 渲染与导出同源（compassCurationModel 单一 builder）；
 *   ③ 只读红线：策展页/布局/抽屉零 persist，编辑导流回方向台；
 *   ④ 六形态只读抽屉（vision/mission/goal/project/metric/task/orphans）；
 *   ⑤ 折叠双动作（全部展开 / 一键折叠至目标层）+ 树状/金字塔双布局；
 *   ⑥ 全树导出 MD/HTML：链接可点击、主题跟随、MD 可投喂 AI 作上下文。
 *   （批 B 手册官网化移至下一轮：24 节功能同步锚需整篇吸收，单独成轮。）
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('【V3.9.32 · 方向台策展模式】')

const ROUTER = read('/newtab/router.ts')
const CT = codeOnly(read('/newtab/views/CompassTree.vue'))
const PAGE = codeOnly(read('/newtab/views/CompassCurationPage.vue'))
const USE = codeOnly(read('/newtab/views/useCompassTree.ts'))
const WORK = codeOnly(read('/newtab/components/compass/curation/CurationWorkspace.vue'))
const MODEL = codeOnly(read('/shared/utils/compassCurationModel.ts'))
const CEXPORT = codeOnly(read('/shared/utils/compassExport.ts'))
const TREE_L = read('/newtab/components/compass/curation/CurationTreeLayout.vue')
const PYR_L = read('/newtab/components/compass/curation/CurationPyramidLayout.vue')
const DRAWER = codeOnly(read('/newtab/components/compass/CurationReadDrawer.vue'))

check('R189-1 ★（V4.8.4 重指）策展模式并入方向台第三视图：旧 /compass/curation 深链保留兼容壳，带原 query 落到 /compass?view=curation，不再需要返回二级页', () => {
  return ROUTER.includes("path: '/compass/curation'")
    && ROUTER.includes("name: 'compass-curation'")
    && ROUTER.includes('CompassCurationPage.vue')
    && PAGE.includes("path: '/compass'")
    && PAGE.includes("query: { ...route.query, view: 'curation' }")
    && CT.includes('function applyCurationDeepLink()')
    && CT.includes("if (route.query.view !== 'curation') return")
    && !PAGE.includes('buildCurationTree')
})

check('R189-2 ★（V4.8.4 重指）三视图同层级：viewMode 扩展为 tower | pano | curation，三枚 vs-b 全部同页绑定 switchView', () => {
  return USE.includes("const viewMode = ref<'tower' | 'pano' | 'curation'>('tower')")
    && (CT.match(/:class="\{ on: viewMode ===/g) || []).length === 3
    && CT.includes("switchView('tower')") && CT.includes("switchView('pano')") && CT.includes("switchView('curation')")
    /* ★V4.9.3 重指备案（用户 2026-12-10 拍板）：第三视图「策展模式」→「六层全景」，
       与「策展台」解除命名撞车；按钮仍绑 switchView('curation')。 */
    && CT.includes('>六层全景</button>')
    && !CT.includes("router.push('/compass/curation')")
})

check('R189-3 ★（V4.8.4 重指）渲染与导出同源：compassExport 消费 buildCurationTree 的 CurationTree，策展工作区用同一 builder 装配渲染与导出', () => {
  return MODEL.includes('export function buildCurationTree')
    && CEXPORT.includes("from './compassCurationModel'")
    && CEXPORT.includes('buildCompassExportDocument(tree')
    && WORK.includes('buildCurationTree(d.value)')
    && WORK.includes('buildCompassExportDocument(filteredTree.value)')
})

check('R189-4 ★（V4.8.4 重指）只读边界不回退：树布局 / 只读抽屉零 persist；工作区只保留金字塔任务归位的一处具名落盘；任务完整详情由 TaskDetailDrawer 承担，结构编辑仍回项目塔。', () => {
  const noWrite = [TREE_L, DRAWER].every(src =>
    !src.includes('persist') && !src.includes('saveData') && !src.includes('.mutate'))
    // WORK（宿主工作区）：禁止 saveData/.mutate 与散落 store.persist；落盘集中到一个具名 handler
    && !WORK.includes('saveData') && !WORK.includes('.mutate')
    && WORK.includes('function onTaskRelocated')
    && WORK.includes('TaskDetailDrawer')
  // 金字塔布局：只允许「经 useTaskRelocationDnd 的间接持久化」，不允许自己直调写库
  const pyrOk = !PYR_L.includes('.mutate') && !PYR_L.includes('saveData')
    && !PYR_L.includes('store.persist') && !PYR_L.includes('appStore.persist')
    && PYR_L.includes('useTaskRelocationDnd') && PYR_L.includes('onTaskPersist')
  return noWrite && pyrOk
    && DRAWER.includes('去方向台编辑')
    && CT.includes('function onCurationEdit()')
})

check('R189-5 ★单一只读抽屉七形态齐备：愿景/使命/目标/项目/指标/任务/散叶，判别联合驱动', () => {
  return MODEL.includes("kind: 'vision'") && MODEL.includes("kind: 'mission'")
    && MODEL.includes("kind: 'goal'") && MODEL.includes("kind: 'project'")
    && MODEL.includes("kind: 'metric'") && MODEL.includes("kind: 'task'")
    && MODEL.includes("kind: 'orphans'")
    && DRAWER.includes("s.kind === 'vision'") && DRAWER.includes("s.kind === 'task'")
    && DRAWER.includes('散叶')
})

check('R189-6 ★（V4.8.4 重指）双布局 + 折叠双动作：树状 / 金字塔消费同一棵 filteredTree；全部展开 / 折叠至目标在方向台顶卡，布局切换由 curationLayout 持有', () => {
  return USE.includes("const curationLayout = ref<'tree' | 'pyramid'>('pyramid')")
    && WORK.includes('expandAll') && WORK.includes('collapseToGoal')
    && WORK.includes('collapsedIds')
    && CT.includes('@click="curationRef?.expandAll()"')
    && CT.includes('@click="curationRef?.collapseToGoal()"')
    && TREE_L.includes("emit('toggle'")
    && WORK.includes('CurationTreeLayout') && WORK.includes('CurationPyramidLayout')
})

check('R189-7 ★（V4.8.4 重指）全树导出 MD/HTML：方向台顶卡 ExportMenu 双格式，工作区沿用同一导出 builder；MD 含投喂 AI 用途说明、链接安全与主题跟随', () => {
  return CT.includes('<ExportMenu :formats="[\'md\', \'html\']"')
    && WORK.includes('function exportTree(')
    && WORK.includes('compassExportMarkdown') && WORK.includes('compassExportHtml')
    && CEXPORT.includes('compassExportMarkdown') && CEXPORT.includes('compassExportHtml')
    && CEXPORT.includes('readExportTheme') && CEXPORT.includes('safeExportLink')
    && CEXPORT.includes('投喂 AI')
    && CEXPORT.includes('未归档任务')
})

check('R189-8 ★停滞与轨道口径：模型停滞=14 天无任务更新（镜像 projectCurationUtils 口径）；任务排序=taskIds 轨道序优先、createdAt 兜底', () => {
  return MODEL.includes('STALE_MS = 14 * 24 * 60 * 60 * 1000')
    && MODEL.includes('track.get(a.task.id)')
    && MODEL.includes('(a.task.createdAt || 0) - (b.task.createdAt || 0)')
})
