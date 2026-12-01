/**
 * V4.8.3 · 方向树「策展模式」页面骨架与顶部筛选重构。
 *
 * 只锁本轮拍板的布局合同与只读边界：
 *   ① 策展页内容轴与方向台一致：1440 + 左右 36 / 上下 20 / 64，1024 左右 24，800 左右 10；
 *   ② 返回/标题/导出与筛选/视图/层级合并为一张连续顶卡，不再一上一下两张牌；
 *   ③ 筛选生效后走控制行内胶囊（含退出），不再有整宽聚焦横幅；未生效不占提示行；
 *   ④ 正文/树状/金字塔同一内容轴，不再出现 1624 / 1568 / 1560 活体宽度；
 *   ⑤ 只读边界不回退：页面只保留金字塔任务归位经宿主具名 handler 的既有写库出口。
 *
 * 说明：本片尚未注册进 regression.cjs 的 SHARDS（由主控统一注册），可单独运行：
 *   node scripts/regression/183-v483-curation-mode-layout.cjs
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('【V4.8.3 · 策展模式页面骨架与顶部筛选】')

const PAGE_RAW = read('/newtab/views/CompassCurationPage.vue')
const PAGE = codeOnly(PAGE_RAW)
const TREE = codeOnly(read('/newtab/components/compass/curation/CurationTreeLayout.vue'))
const PYRAMID = codeOnly(read('/newtab/components/compass/curation/CurationPyramidLayout.vue'))
const DRAWER = codeOnly(read('/newtab/components/compass/CurationReadDrawer.vue'))
const TOKENS = read('/shared/styles/tokens.css')

function cssRule(src, selector) {
  const i = src.indexOf(selector)
  if (i < 0) return ''
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return open >= 0 && close > open ? src.slice(open + 1, close) : ''
}

check('C183-1 ★策展页与方向台共用内容轴：.cmp-shell = 1440 / 20px 36px 64px，顶卡吃满该轴；旧 1624 / 1568 页头与工具栏宽度全部退场', () => {
  const shell = cssRule(PAGE_RAW, '.cmp-shell {')
  const topcard = cssRule(PAGE_RAW, '.cmp-topcard {')
  return shell.includes('max-width: 1440px')
    && shell.includes('padding: 20px 36px 64px')
    && topcard.includes('width: 100%')
    && !PAGE.includes('1624')
    && !PAGE.includes('1568')
    && !PAGE.includes('cmp-toolbar')
})

check('C183-2 ★标题与筛选合并为同一张连续顶卡：header.cmp-topcard 内先 .cmp-head 后 .cmp-tools，只有一枚页头，不再有独立工具栏卡', () => {
  const topStart = PAGE.indexOf('<header class="cmp-topcard">')
  const headStart = PAGE.indexOf('<div class="cmp-head">', topStart)
  const toolsStart = PAGE.indexOf('<div class="cmp-tools"', topStart)
  const headerEnd = PAGE.indexOf('</header>', topStart)
  return topStart >= 0 && headStart > topStart && toolsStart > headStart && headerEnd > toolsStart
    && (PAGE.match(/<header/g) || []).length === 1
    && (PAGE.match(/<div class="cmp-head">/g) || []).length === 1
    && (PAGE.match(/<div class="cmp-tools"/g) || []).length === 1
})

check('C183-3 ★第一行结构固定为返回 / 标题+副标题 / 导出；导出在标题行右侧而不是混进筛选组', () => {
  const headStart = PAGE.indexOf('<div class="cmp-head">')
  const toolsStart = PAGE.indexOf('<div class="cmp-tools"')
  const head = headStart >= 0 && toolsStart > headStart ? PAGE.slice(headStart, toolsStart) : ''
  return head.includes('class="cmp-back"')
    && head.includes('class="cmp-title"')
    && head.includes('class="cmp-sub"')
    && head.includes('<ExportMenu :formats="[\'md\', \'html\']"')
    && head.includes('class="cmp-head-actions"')
    && cssRule(PAGE_RAW, '.cmp-head-actions {').includes('position: relative')
    && !head.includes('cmp-select')
})

check('C183-4 ★第二行控制区：目标筛选 / 项目筛选 / 清除 / 金字塔·树状 / 展开·折叠齐全，紧凑分组 + aria-label，不再堆「筛选 / 视图 / 层级」大标签', () => {
  const toolsStart = PAGE.indexOf('<div class="cmp-tools"')
  const headerEnd = PAGE.indexOf('</header>', toolsStart)
  const tools = toolsStart >= 0 && headerEnd > toolsStart ? PAGE.slice(toolsStart, headerEnd) : ''
  return tools.includes('role="toolbar"')
    && tools.includes('aria-label="策展控制"')
    && tools.includes('aria-label="按战略目标筛选"')
    && tools.includes('aria-label="按项目筛选"')
    && tools.includes('clearCurationFilters')
    && tools.includes('aria-label="策展布局"')
    && tools.includes('> 金字塔')
    && tools.includes('> 树状')
    && tools.includes('expandAll')
    && tools.includes('collapseToGoal')
    && !tools.includes('cmp-tool-label')
    && !tools.includes('>筛选<')
    && !tools.includes('>视图<')
    && !tools.includes('>层级<')
})

check('C183-5 ★活跃筛选只在控制行内出现胶囊：目标 / 项目各自可退出，另有清除全部；未生效时整块不渲染；整宽 .cmp-focus-banner 彻底退役', () => {
  const activeStart = PAGE.indexOf('<div v-if="hasFilter" class="cmp-active"')
  const activeEnd = PAGE.indexOf('</div>', PAGE.indexOf('class="cmp-clear"', activeStart))
  const active = activeStart >= 0 && activeEnd > activeStart ? PAGE.slice(activeStart, activeEnd) : ''
  return activeStart >= 0
    && active.includes('role="status"')
    && active.includes('v-if="goalFilter" class="cmp-pill"')
    && active.includes('v-if="projectFilter" class="cmp-pill"')
    && active.includes('aria-label="退出目标筛选"')
    && active.includes('aria-label="退出项目筛选"')
    && active.includes('class="cmp-clear"')
    && !PAGE.includes('cmp-focus-banner')
    && !PAGE.includes('正在聚焦项目')
    && !PAGE.includes('退出聚焦')
})

check('C183-6 ★项目聚焦的背景脉络压进胶囊 tooltip：projectFocusTitle 只挂在项目胶囊的 title 上，没有回流成第二条整宽提示', () => {
  return PAGE.includes('const projectFocusTitle = computed(')
    && PAGE.includes('背景脉络：愿景 › 使命 ›')
    && PAGE.includes(':title="projectFocusTitle"')
    && !PAGE.includes('cmp-focus-crumb')
})

check('C183-7 ★正文与顶卡同一内容轴：.cmp-body 改为 20px 0 0，树状 .ctl 与金字塔 .cpl/.cpl-rootband 都吃满 100%，1560 的内部窄轴不再抢页边距', () => {
  const body = cssRule(PAGE_RAW, '.cmp-body {')
  const ctl = cssRule(TREE, '.ctl {')
  const rootband = cssRule(TREE, '.ctl-rootband {')
  const cpl = cssRule(PYRAMID, '.cpl {')
  const cplRootband = cssRule(PYRAMID, '.cpl-rootband {')
  return body.includes('padding: 20px 0 0')
    && ctl.includes('max-width: 100%')
    && rootband.includes('max-width: 100%')
    && cpl.includes('max-width: 100%')
    && cplRootband.includes('max-width: 100%')
    && !PAGE.includes('1560')
    && !TREE.includes('1560')
    && !PYRAMID.includes('1560')
})

check('C183-8 ★响应式与方向台同档：<=1024 左右 24px，<=800 整档 12px 10px 40px 并隐藏副标题；控制区可折行，导出保持独立不挤进筛选组', () => {
  const i1024 = PAGE_RAW.indexOf('@media (max-width: 1024px)')
  const i800 = PAGE_RAW.indexOf('@media (max-width: 800px)')
  const i520 = PAGE_RAW.indexOf('@media (max-width: 520px)')
  const m1024 = i1024 >= 0 && i800 > i1024 ? PAGE_RAW.slice(i1024, i800) : ''
  const m800 = i800 >= 0 && i520 > i800 ? PAGE_RAW.slice(i800, i520) : ''
  return m1024.includes('.cmp-shell { padding-left: 24px; padding-right: 24px; }')
    && m800.includes('.cmp-shell { padding: 12px 10px 40px; }')
    && m800.includes('.cmp-sub { display: none; }')
    && m800.includes('.cmp-tools { gap: 10px; }')
    && m800.includes('.cmp-actions { width: 100%;')
})

check('C183-9 ★只读边界不回退：页面仅保留 onTaskRelocated 里一次 appStore.persist（金字塔任务归位既有出口）；树/抽屉零写库，金字塔仍只经宿主 onTaskPersist 回调', () => {
  const handlerStart = PAGE.indexOf('function onTaskRelocated')
  const handlerEnd = PAGE.indexOf('function doExport', handlerStart)
  const handler = handlerStart >= 0 && handlerEnd > handlerStart ? PAGE.slice(handlerStart, handlerEnd) : ''
  const appWrites = (PAGE.match(/appStore\.persist\s*\(/g) || []).length
  return handler.includes('appStore.persist()')
    && appWrites === 1
    && !PAGE.includes('saveData')
    && !PAGE.includes('.mutate')
    && !PAGE.includes('chrome.storage')
    && !TREE.includes('persist')
    && !TREE.includes('saveData')
    && !TREE.includes('.mutate')
    && !DRAWER.includes('persist')
    && !DRAWER.includes('saveData')
    && !DRAWER.includes('.mutate')
    && !PYRAMID.includes('appStore.persist')
    && !PYRAMID.includes('store.persist')
    && !PYRAMID.includes('saveData')
    && !PYRAMID.includes('.mutate')
    && PYRAMID.includes('persist: props.onTaskPersist')
})

check('C183-10 ★四主题语义令牌：页面样式零硬编码色值，顶卡/胶囊/控件全部走 tokens.css；tokens 内光速黑 / 极简白 / 纸墨白 / 知源蓝四套仍在', () => {
  const styleStart = PAGE_RAW.indexOf('<style scoped>')
  const style = styleStart >= 0 ? PAGE_RAW.slice(styleStart) : ''
  return !/#[0-9a-fA-F]{3,8}\b/.test(style)
    && !/\brgba?\(/.test(style)
    && !/\bhsla?\(/.test(style)
    && style.includes('var(--surface)')
    && style.includes('var(--border)')
    && style.includes('var(--lv-green-faint)')
    && TOKENS.includes("[data-theme='raycast']")
    && TOKENS.includes("[data-theme='apple']")
    && TOKENS.includes("[data-theme='notion']")
    && TOKENS.includes("[data-theme='oppo']")
})
