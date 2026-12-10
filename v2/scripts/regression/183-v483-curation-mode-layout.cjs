/**
 * V4.8.3 · 方向树「策展模式」页面骨架与顶部筛选重构。
 *
 * ★V4.8.4 重指备案（用户 2026-12-01 拍板，E 块）：策展模式由「全屏二级页」升级为
 *   方向台第三视图（项目塔 / 项目全景 / 策展模式）。V4.8.3 锁的“共用内容轴 / 单顶卡 /
 *   筛选并入控制行 / 只读边界 / 四主题令牌”语义不变，落点从 CompassCurationPage 迁到
 *   CompassTree + CurationWorkspace；旧深链页面只留兼容壳。断言随落点重指，不放宽任何负锚。
 *
 * 只锁本轮拍板的布局合同与只读边界：
 *   ① 策展视图与方向台共用内容轴：1440 + 左右 36 / 上下 20 / 64，1024 左右 24，800 左右 10；
 *   ② 视图段 / 筛选 / 布局 / 折叠 / 导出并入同一张 .compass-spine-card 顶卡，不再一上一下两张牌；
 *   ③ 筛选生效后走控制行内胶囊（含退出），未生效不占提示行；
 *   ④ 正文与顶卡同一内容轴；聚焦时工作区收窄居中，全部视图保持原宽；
 *   ⑤ 只读边界不回退：树/抽屉零写库，金字塔仅经宿主 onTaskPersist；任务完整详情走 TaskDetailDrawer。
 *
 * 说明：本片单独运行：
 *   node scripts/regression/183-v483-curation-mode-layout.cjs
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('【V4.8.3/V4.8.4 · 策展模式骨架与顶部筛选】')

const TREE_RAW = read('/newtab/views/CompassTree.vue')
const TREE = codeOnly(TREE_RAW)
const CSS = read('/newtab/views/CompassTree.css')
const WORK_RAW = read('/newtab/components/compass/curation/CurationWorkspace.vue')
const WORK = codeOnly(WORK_RAW)
const TREE_L = codeOnly(read('/newtab/components/compass/curation/CurationTreeLayout.vue'))
const PYR_L = codeOnly(read('/newtab/components/compass/curation/CurationPyramidLayout.vue'))
const DRAWER = codeOnly(read('/newtab/components/compass/CurationReadDrawer.vue'))
const SHELL = codeOnly(read('/newtab/views/CompassCurationPage.vue'))
const TOKENS = read('/shared/styles/tokens.css')

function cssRule(src, selector) {
  const i = src.indexOf(selector)
  if (i < 0) return ''
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return open >= 0 && close > open ? src.slice(open + 1, close) : ''
}

check('C183-1 ★（V4.8.4 重指）策展视图与方向台共用内容轴：.compass-layout = 1440 / 20px 36px 64px，1024 左右 24，800 整档 12px 10px 40px；旧二级页 1624 / 1568 不回流', () => {
  const layout = cssRule(CSS, '.compass-layout {')
  return layout.includes('max-width: 1440px')
    && layout.includes('padding: 20px 36px 64px')
    && CSS.includes('@media (max-width: 1024px)')
    && CSS.includes('.compass-layout { padding-left: 24px; padding-right: 24px; }')
    && CSS.includes('@media (max-width: 800px)')
    && CSS.includes('.compass-layout { padding: 12px 10px 40px; }')
    && !TREE.includes('1624')
    && !TREE.includes('1568')
    && !WORK.includes('1624')
    && !WORK.includes('1568')
})

check('C183-2 ★视图段 / 顶部状态 / 策展控制条 / 骨架条装在同一张 .compass-spine-card 顶卡：不再有独立工具栏卡与第二套页头', () => {
  const card = TREE.indexOf('class="compass-spine-card"')
  const hero = TREE.indexOf('class="hero"', card)
  const bar = TREE.indexOf('class="curation-bar"', card)
  const spine = TREE.indexOf('class="spine-bar"', card)
  return card >= 0 && hero > card && bar > hero && spine > bar
    && (TREE.match(/class="compass-spine-card"/g) || []).length === 1
    && !TREE.includes('cmp-topcard')
    && !WORK.includes('cmp-topcard')
    && !SHELL.includes('cmp-topcard')
})

check('C183-3 ★顶卡第一行动作：三视图切换 / 全部展开 / 已完成显隐；策展控制第二行含目标·项目筛选与导出；独立返回按钮彻底退场', () => {
  const hero = TREE.slice(TREE.indexOf('class="hero-acts"'), TREE.indexOf('<div v-if="viewMode === \'curation\'" class="curation-bar"'))
  const bar = TREE.slice(TREE.indexOf('class="curation-bar"'), TREE.indexOf('class="spine-bar"'))
  return hero.includes('class="view-seg"')
    && hero.includes('>项目塔</button>')
    && hero.includes('>项目全景</button>')
    /* ★V4.9.3 重指备案（用户 2026-12-10 拍板）：第三视图「策展模式」→「六层全景」，
       与「策展台」解除命名撞车；switchView('curation') 等代码形状不动。 */
    && hero.includes('>六层全景</button>')
    && hero.includes('@click="toggleAllNodes"')
    && hero.includes('@click="toggleShowDone"')
    && bar.includes('aria-label="按战略目标筛选"')
    && bar.includes('aria-label="按项目筛选"')
    && bar.includes("<ExportMenu :formats=\"['md', 'html']\"")
    && !TREE.includes('cmp-back')
    && !TREE.includes('返回方向台')
})

check('C183-4 ★策展控制行齐备：目标筛选 / 项目筛选 / 清除 / 金字塔·树状 / 展开·折叠，紧凑分组 + aria-label，不再堆「筛选 / 视图 / 层级」大标签', () => {
  const start = TREE.indexOf('class="curation-bar"')
  const end = TREE.indexOf('class="spine-bar"', start)
  const bar = start >= 0 && end > start ? TREE.slice(start, end) : ''
  return bar.includes('role="toolbar" aria-label="策展控制"')
    && bar.includes('aria-label="按战略目标筛选"')
    && bar.includes('aria-label="按项目筛选"')
    && bar.includes('clearCurationFilters')
    && bar.includes('aria-label="策展布局"')
    && bar.includes('> 金字塔')
    && bar.includes('> 树状')
    && bar.includes('curationRef?.expandAll()')
    && bar.includes('curationRef?.collapseToGoal()')
    && !bar.includes('>筛选<')
    && !bar.includes('>视图<')
    && !bar.includes('>层级<')
})

check('C183-5 ★活跃筛选只在控制行内出现胶囊：目标 / 项目各自可退出，另有清除全部；未生效时整块不渲染；整宽聚焦横幅不回流', () => {
  const start = TREE.indexOf('<div v-if="hasCurationFilter" class="curation-active"')
  const end = TREE.indexOf('</div>', TREE.indexOf('class="curation-clear"', start))
  const active = start >= 0 && end > start ? TREE.slice(start, end) : ''
  return start >= 0
    && active.includes('role="status"')
    && active.includes('aria-label="退出目标筛选"')
    && active.includes('aria-label="退出项目筛选"')
    && active.includes('aria-label="清除全部筛选"')
    && !TREE.includes('cmp-focus-banner')
    && !TREE.includes('正在聚焦项目')
    && !TREE.includes('cmp-focus-crumb')
})

check('C183-6 ★项目聚焦的名称只挂在筛选胶囊上：curationProjectName 为唯一来源，没有第二条整宽提示或面包屑', () => {
  return TREE.includes('const curationProjectName = computed(')
    && TREE.includes(':title="curationProjectName"')
    && !TREE.includes('projectFocusTitle')
    && !TREE.includes('cmp-focus-crumb')
})

check('C183-7 ★正文与顶卡同一内容轴：workspace 全宽 / 聚焦时收窄居中；树状 .ctl 与金字塔 .cpl/.cpl-rootband 都吃满 100%，1560 内部窄轴不回流', () => {
  const canvas = cssRule(WORK_RAW, '.cw-canvas {')
  const focused = cssRule(WORK_RAW, '.cw-canvas.is-focused {')
  const ctl = cssRule(TREE_L, '.ctl {')
  const rootband = cssRule(TREE_L, '.ctl-rootband {')
  const cpl = cssRule(PYR_L, '.cpl {')
  const cplRootband = cssRule(PYR_L, '.cpl-rootband {')
  return canvas.includes('width: 100%')
    && focused.includes('width: min(100%, 1120px)')
    && focused.includes('margin-inline: auto')
    && ctl.includes('max-width: 100%')
    && rootband.includes('max-width: 100%')
    && cpl.includes('max-width: 100%')
    && cplRootband.includes('max-width: 100%')
    && !WORK.includes('1560')
    && !TREE_L.includes('1560')
    && !PYR_L.includes('1560')
})

check('C183-8 ★响应式与方向台同档：<=1024 左右 24px，<=800 整档 12px 10px 40px；策展控制区在 800 折行，筛选与动作各占一行', () => {
  const i800 = CSS.indexOf('@media (max-width: 800px)')
  const m800 = i800 >= 0 ? CSS.slice(i800) : ''
  return CSS.includes('.compass-layout { padding: 12px 10px 40px; }')
    && CSS.includes('.compass-layout { padding-left: 24px; padding-right: 24px; }')
    && m800.includes('.curation-filters { flex-basis: 100%; }')
    && m800.includes('.curation-actions { width: 100%; margin-left: 0;')
    && m800.includes('.curation-pill { max-width: 100%; }')
})

check('C183-9 ★只读边界不回退：工作区仅保留 onTaskRelocated 里一次 appStore.persist；树/抽屉零写库，金字塔仍只经宿主 onTaskPersist 回调；任务详情改由 TaskDetailDrawer 承担', () => {
  const handlerStart = WORK.indexOf('function onTaskRelocated')
  const handlerEnd = WORK.indexOf('function exportTree', handlerStart)
  const handler = handlerStart >= 0 && handlerEnd > handlerStart ? WORK.slice(handlerStart, handlerEnd) : ''
  const appWrites = (WORK.match(/appStore\.persist\s*\(/g) || []).length
  return handler.includes('appStore.persist()')
    && appWrites === 1
    && !WORK.includes('saveData')
    && !WORK.includes('.mutate')
    && !WORK.includes('chrome.storage')
    && !TREE_L.includes('persist')
    && !TREE_L.includes('saveData')
    && !TREE_L.includes('.mutate')
    && !DRAWER.includes('persist')
    && !DRAWER.includes('saveData')
    && !DRAWER.includes('.mutate')
    && !PYR_L.includes('appStore.persist')
    && !PYR_L.includes('store.persist')
    && !PYR_L.includes('saveData')
    && !PYR_L.includes('.mutate')
    && PYR_L.includes('persist: props.onTaskPersist')
    && WORK.includes('TaskDetailDrawer')
})

check('C183-10 ★四主题语义令牌：本轮新增顶卡/居中样式与 workspace 零硬编码色值；tokens 内光速黑 / 极简白 / 纸墨白 / 知源蓝四套仍在', () => {
  const marker = CSS.indexOf('/* ===== V4.8.4')
  const newCss = marker >= 0 ? CSS.slice(marker) : ''
  const noHex = src => !/#[0-9a-fA-F]{3,8}\b/.test(src) && !/\brgba?\(/.test(src) && !/\bhsla?\(/.test(src)
  return !!newCss && noHex(newCss) && noHex(WORK_RAW)
    && newCss.includes('var(--surface)')
    && newCss.includes('var(--border)')
    && newCss.includes('var(--lv-green-faint)')
    && TOKENS.includes("[data-theme='raycast']")
    && TOKENS.includes("[data-theme='apple']")
    && TOKENS.includes("[data-theme='notion']")
    && TOKENS.includes("[data-theme='oppo']")
})
