/**
 * V4.8.4（E）· 方向台「策展模式」升级为第三视图。
 *
 * 锁本轮拍板：
 *   ① 项目塔 / 项目全景 / 策展模式三视图同页切换，viewMode 收敛为 tower | pano | curation；
 *   ② /compass/curation 旧深链保留兼容壳，带 query 落到 /compass?view=curation；
 *   ③ 筛选工具并入方向台顶卡，移除独立返回按钮与第二套页面骨架；
 *   ④ 目标 / 项目筛选在视图之间保持；策展 query 同步 goal / project / layout；
 *   ⑤ 聚焦单个目标或项目时内容容器收窄居中，全部视图保持原宽度；
 *   ⑥ 任务节点打开完整 TaskDetailDrawer，非任务节点仍走只读 CurationReadDrawer；
 *   ⑦ 树状 / 金字塔布局切换与全部展开 / 折叠至目标 / MD·HTML 导出保留。
 *
 * 说明：本片尚未注册进 regression.cjs 的 SHARDS（由主控统一注册），可单独运行：
 *   node scripts/regression/186-v484-curation-third-view.cjs
 */
const { check, read, codeOnly } = require('./helpers.cjs')
const fs = require('fs')
const path = require('path')

console.log('【V4.8.4 · 方向台策展模式第三视图】')

const TREE_RAW = read('/newtab/views/CompassTree.vue')
const TREE = codeOnly(TREE_RAW)
const TREE_CSS = read('/newtab/views/CompassTree.css')
const USE = codeOnly(read('/newtab/views/useCompassTree.ts'))
const ROUTER = read('/newtab/router.ts')
const SHELL_RAW = read('/newtab/views/CompassCurationPage.vue')
const SHELL = codeOnly(SHELL_RAW)
const WORK_RAW = read('/newtab/components/compass/curation/CurationWorkspace.vue')
const WORK = codeOnly(WORK_RAW)
const TREE_L = read('/newtab/components/compass/curation/CurationTreeLayout.vue')
const PYR_L = read('/newtab/components/compass/curation/CurationPyramidLayout.vue')
const READ_DRAWER = codeOnly(read('/newtab/components/compass/CurationReadDrawer.vue'))
const TOWER = codeOnly(read('/newtab/components/compass/CompassTower.vue'))
const TOKENS = read('/shared/styles/tokens.css')
const THEME_AUDIT = fs.readFileSync(path.join(__dirname, '..', 'theme-audit.cjs'), 'utf8')

function cssRule(src, selector) {
  const i = src.indexOf(selector)
  if (i < 0) return ''
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return open >= 0 && close > open ? src.slice(open + 1, close) : ''
}

check('C186-1 ★三视图同页切换：viewMode = tower | pano | curation，三枚 vs-b 都走 switchView，不再 push 二级页', () => {
  return USE.includes("const viewMode = ref<'tower' | 'pano' | 'curation'>('tower')")
    && (TREE.match(/:class="\{ on: viewMode ===/g) || []).length === 3
    && TREE.includes(":class=\"{ on: viewMode === 'tower' }\"")
    && TREE.includes(":class=\"{ on: viewMode === 'pano' }\"")
    && TREE.includes(":class=\"{ on: viewMode === 'curation' }\"")
    && TREE.includes("@click=\"switchView('tower')\"")
    && TREE.includes("@click=\"switchView('pano')\"")
    && TREE.includes("@click=\"switchView('curation')\"")
    && !TREE.includes("router.push('/compass/curation')")
})

check('C186-2 ★旧深链 /compass/curation 不断：路由仍注册，兼容壳带原 query 落 /compass?view=curation', () => {
  return ROUTER.includes("path: '/compass/curation'")
    && ROUTER.includes('CompassCurationPage.vue')
    && SHELL.includes("path: '/compass'")
    && SHELL.includes("query: { ...route.query, view: 'curation' }")
    && TREE.includes('function applyCurationDeepLink()')
    && TREE.includes("if (route.query.view !== 'curation') return")
    && TREE.includes("if (route.query.layout === 'tree' || route.query.layout === 'pyramid')")
    && TREE.includes("typeof route.query.project === 'string'")
    && TREE.includes("typeof route.query.goal === 'string'")
})

check('C186-3 ★筛选并入方向台顶卡：curation-bar 在 .compass-spine-card 内、骨架条之前；独立返回按钮/二级页顶卡退场', () => {
  const card = TREE.indexOf('class="compass-spine-card"')
  const bar = TREE.indexOf('class="curation-bar"')
  const spine = TREE.indexOf('class="spine-bar"')
  return card >= 0 && bar > card && spine > bar
    && TREE.includes('role="toolbar" aria-label="策展控制"')
    && TREE.includes('aria-label="按战略目标筛选"')
    && TREE.includes('aria-label="按项目筛选"')
    && !TREE.includes('cmp-back')
    && !TREE.includes('返回方向台')
    && !WORK.includes('返回方向台')
    && !TREE.includes('cmp-topcard')
})

check('C186-4 ★筛选不丢：目标用共享 dirFilter，项目/布局独立 ref；切视图与 query 同步都保留三项', () => {
  return USE.includes("const curationProjectFilter = ref('')")
    && USE.includes("const curationLayout = ref<'tree' | 'pyramid'>('pyramid')")
    && TREE.includes('watch([dirFilter, curationProjectFilter, curationLayout]')
    && TREE.includes("query.view = 'curation'")
    && TREE.includes('query.layout = curationLayout.value')
    && TREE.includes('if (dirFilter.value) query.goal = dirFilter.value')
    && TREE.includes('if (curationProjectFilter.value) query.project = curationProjectFilter.value')
    && TREE.includes("const hasCurationFilter = computed(() => !!dirFilter.value || !!curationProjectFilter.value)")
    && !TREE.includes("dirFilter.value = ''\n  curationProjectFilter.value = ''\n  curationLayout.value")
})

check('C186-5 ★聚焦居中：任一筛选命中时 .cw-canvas.is-focused 收窄到 1120px 并水平居中；全部视图 width:100%', () => {
  const canvas = cssRule(WORK_RAW, '.cw-canvas {')
  const focused = cssRule(WORK_RAW, '.cw-canvas.is-focused {')
  const treeFocused = cssRule(TREE_L, '.ctl.focused .ctl-goals {')
  return canvas.includes('width: 100%')
    && focused.includes('width: min(100%, 1120px)')
    && focused.includes('margin-inline: auto')
    && WORK.includes(":class=\"{ 'is-focused': hasFilter }\"")
    && treeFocused.includes('width: min(100%, 1180px)')
    && treeFocused.includes('margin-inline: auto')
    && treeFocused.includes('justify-content: center')
})

check('C186-6 ★任务节点开完整 TaskDetailDrawer：workspace 里 task 分支先开 taskDetailRef，非任务才进只读抽屉', () => {
  const openNode = WORK.slice(WORK.indexOf('function openNode('), WORK.indexOf('function toggle('))
  return openNode.includes("if (sel.kind === 'task')")
    && openNode.indexOf("if (sel.kind === 'task')") < openNode.indexOf('readSel.value = sel')
    && openNode.includes('taskDetailRef.value?.open(sel.node.task)')
    && WORK.includes("import TaskDetailDrawer from '@/newtab/components/compass/TaskDetailDrawer.vue'")
    && WORK.includes('<TaskDetailDrawer ref="taskDetailRef" />')
    && WORK.includes("import CurationReadDrawer from '@/newtab/components/compass/CurationReadDrawer.vue'")
    && WORK.includes(':open="!!readSel"')
    && READ_DRAWER.includes("s.kind === 'task'")
})

check('C186-7 ★树状 / 金字塔布局切换保留：curationLayout 由方向台持有，workspace 同一棵树按 layout 切换', () => {
  return TREE.includes('aria-label="策展布局"')
    && TREE.includes('role="tab" :class="{ on: curationLayout === \'pyramid\' }"')
    && TREE.includes('role="tab" :class="{ on: curationLayout === \'tree\' }"')
    && TREE.includes(":class=\"{ on: curationLayout === 'pyramid' }\"")
    && TREE.includes(":class=\"{ on: curationLayout === 'tree' }\"")
    && WORK.includes("layout: 'tree' | 'pyramid'")
    && WORK.includes("v-if=\"layout === 'tree'\"")
    && WORK.includes('<CurationTreeLayout')
    && WORK.includes('<CurationPyramidLayout')
    && WORK.includes(':embedded="true"')
    && TREE_L.includes('embedded?: boolean')
    && PYR_L.includes('embedded?: boolean')
})

check('C186-8 ★项目舱「项目策展」仍可用：入口改走同页 openCurationForProject，自动带项目 + 所属目标 + 金字塔', () => {
  const fn = TREE.slice(TREE.indexOf('function openCurationForProject('), TREE.indexOf('function onCurationExport('))
  return TOWER.includes("emit('curation', proj.id)")
    && TREE.includes('@curation="openCurationForProject"')
    && fn.includes('curationProjectFilter.value = projectId')
    && fn.includes('dirFilter.value = owner.id')
    && fn.includes("curationLayout.value = 'pyramid'")
    && fn.includes("switchView('curation')")
})

check('C186-9 ★顶卡控制项齐备：目标 / 项目筛选、清除胶囊、金字塔 / 树状、全部展开 / 折叠至目标、MD·HTML 导出', () => {
  return TREE.includes('aria-label="退出目标筛选"')
    && TREE.includes('aria-label="退出项目筛选"')
    && TREE.includes('aria-label="清除全部筛选"')
    && TREE.includes('@click="curationRef?.expandAll()"')
    && TREE.includes('@click="curationRef?.collapseToGoal()"')
    && TREE.includes("<ExportMenu :formats=\"['md', 'html']\"")
    && WORK.includes('defineExpose({ expandAll, collapseToGoal, exportTree })')
})

check('C186-10 ★独立页只留兼容壳：旧页面不再引 buildCurationTree / 两布局 / 只读抽屉，只做 replace 落点', () => {
  return SHELL.includes('router.replace')
    && SHELL.includes("view: 'curation'")
    && !SHELL.includes('buildCurationTree')
    && !SHELL.includes('CurationTreeLayout')
    && !SHELL.includes('CurationPyramidLayout')
    && !SHELL.includes('CurationReadDrawer')
    && !SHELL.includes('ExportMenu')
})

check('C186-11 ★策展视图无左栏项目导航、吃满方向台内容轴；外层锁横向溢出，宽树只在金字塔自身滚动域里', () => {
  return TREE.includes("'is-curation': viewMode === 'curation'")
    && TREE_CSS.includes('.tree-layout.is-curation { display: block; }')
    && TREE_CSS.includes('.tree-layout.is-curation .navside { display: none; }')
    && TREE_CSS.includes('.tree-layout.is-curation .canvas-inner { width: 100%; max-width: none; }')
    && TREE_CSS.includes('.compass-layout.is-curation { overflow-x: hidden; }')
    && PYR_L.includes('overflow-x: auto; overflow-y: hidden')
})

check('C186-12 ★样式走语义令牌：本轮新增顶卡/居中样式与 workspace 面板零硬编码色值；四套正式主题仍在', () => {
  const marker = TREE_CSS.indexOf('/* ===== V4.8.4')
  const newCss = marker >= 0 ? TREE_CSS.slice(marker) : ''
  const noHex = src => !/#[0-9a-fA-F]{3,8}\b/.test(src) && !/\brgba?\(/.test(src) && !/\bhsla?\(/.test(src)
  return !!newCss && noHex(newCss) && noHex(WORK_RAW)
    && newCss.includes('var(--surface)') && newCss.includes('var(--border)') && newCss.includes('var(--lv-mint)')
    && TOKENS.includes("[data-theme='raycast']")
    && TOKENS.includes("[data-theme='apple']")
    && TOKENS.includes("[data-theme='notion']")
    && TOKENS.includes("[data-theme='oppo']")
})

check('C186-13 ★四主题实拍锚点随迁：策展树场景走旧深链验证兼容落点，宿主改指方向台根节点，横向溢出改量文档根', () => {
  const auditCode = codeOnly(THEME_AUDIT)
  const scene = auditCode.slice(
    auditCode.indexOf("id: 'compass-curation-tree'"),
    auditCode.indexOf("id: 'curation-canvas'"),
  )
  return scene.includes("hash: '#/compass/curation?layout=tree'")
    && scene.includes("host: '.compass-layout'")
    && scene.includes('document.documentElement.scrollWidth - window.innerWidth')
    && !scene.includes('.cmp-page')
    && !scene.includes('.cmp-body')
})

check('C186-14 ★首屏不背策展包：工作区异步加载，进入方向台时不把两套布局与只读抽屉同步打进首屏', () => {
  return TREE.includes('const CurationWorkspace = defineAsyncComponent(() =>')
    && TREE.includes("import('../components/compass/curation/CurationWorkspace.vue')")
    && !TREE.includes("import CurationWorkspace from '../components/compass/curation/CurationWorkspace.vue'")
    && TREE.includes('type CurationWorkspaceExposed = {')
    && TREE.includes('const curationRef = ref<CurationWorkspaceExposed | null>(null)')
})
