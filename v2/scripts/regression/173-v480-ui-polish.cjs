/**
 * V4.8.0 专项回归分片（U1–U2、U4–U12 四页 UI 质感精雕、排版字距校准与策展沉浸画布）
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('\n── V4.8.0 四页 UI 质感精雕与沉浸画布（173） ──')

check('V480-U1（V4.8.1 骨架重构重指备案）四页统一 36px 边距与 20px 顶距基线', () => {
  const tokens = read('/shared/styles/tokens.css')
  const pi = read('/newtab/views/ProfileInsights.css')
  return tokens.includes('--page-gutter: 36px;')
    && pi.includes('padding: 20px var(--page-gutter) 64px;')
    && pi.includes('gap: 16px;')
})

check('V480-U2 中英文分轨字距令牌与四页可读中文元信息抬升至 11px', () => {
  const tokens = read('/shared/styles/tokens.css')
  const home = read('/newtab/views/CompassHome.css')
  const tree = read('/newtab/views/CompassTree.css')
  const cur = read('/newtab/components/curation/curation.css')
  return tokens.includes('--tracking-tight: -0.02em;')
    && tokens.includes('--tracking-body: 0.005em;')
    && tokens.includes('--tracking-meta: 0.02em;')
    && tokens.includes('--tracking-kicker: 0.10em;')
    && !home.includes('font-size: 9px')
    && !tree.includes('font-size: 9px')
    && !cur.includes('font-size: 9px')
})

check('V480-U4 高频 transition: all 收敛为定向属性', () => {
  const tree = codeOnly(read('/newtab/views/CompassTree.css'))
  const ws = codeOnly(read('/newtab/views/workspace.css'))
  const cur = codeOnly(read('/newtab/components/curation/curation.css'))
  const lane = codeOnly(read('/newtab/components/compass/CompassPanoLane.vue'))
  const pano = codeOnly(read('/newtab/components/compass/CompassPano.vue'))
  return !tree.includes('transition: all')
    && !ws.includes('transition: all')
    && !cur.includes('transition: all')
    && !lane.includes('transition: all')
    && !pano.includes('transition: all')
})

check('V480-U5 调度台三件事渐进披露、无框工具轨与月视图今日顶部眉线', () => {
  const home = read('/newtab/views/CompassHome.css')
  const cal = read('/newtab/components/compass/TaskCalendarView.css')
  return home.includes('opacity: .28;')
    && home.includes('.focus-card-foot .focus-reason-btn')
    && cal.includes('box-shadow: inset 0 2px 0 var(--accent);')
})

check('V480-U6 方向台 196px 侧栏与选项 A 轻主角面', () => {
  const tree = read('/newtab/views/CompassTree.css')
  return tree.includes('width: 196px;')
    && tree.includes('color-mix(in srgb, var(--surface) 28%, var(--bg))')
})

check('V480-U7 策展台 ? 快捷键浮层、去双层渐变与画布高度释放', () => {
  const cur = read('/newtab/components/curation/curation.css')
  const ws = read('/newtab/views/workspace.css')
  const mm = read('/newtab/components/curation/CurationMindMap.vue')
  const app = read('/newtab/App.vue')
  return cur.includes('max-height: calc(100vh - 220px);')
    && cur.includes('.mindmap-help')
    && mm.includes('helpOpen')
    && mm.includes("e.key === '/' && e.shiftKey")
    && app.includes("closest('.mindmap-shell')")
    && !ws.includes('radial-gradient(circle at top right')
    && ws.includes('border-left: 3px solid var(--accent);')
})

check('V480-U8（V4.8.1 骨架重构重指备案）画像页知源指数 36px 锚点与 2+2 语义分组健康带左侧语义色轨', () => {
  const pulse = read('/newtab/components/profile/PiLibraryPulse.vue')
  // V4.8.5 结构性降债：指数卡样式迁至同名 CSS 文件，36px 分数锚点随迁；
  // 语义色轨仍留在 SFC 的健康带局部样式中。断言能力不变，只换真源。
  const indexCss = read('/newtab/components/profile/PiLibraryPulse.index.css')
  return indexCss.includes('clamp(36px, 3.8vw, 44px)')
    && pulse.includes('border-left: 2.5px solid var(--accent);')
})

check('V480-U9 策展台控制台可折叠并持久化至 UIPrefs.wsConsoleFolded', () => {
  const models = read('/shared/models/index.ts')
  const split = read('/newtab/composables/useWsConsoleSplit.ts')
  const wsVue = read('/newtab/views/Workspace.vue')
  const wsCss = read('/newtab/views/workspace.css')
  return models.includes('wsConsoleFolded?: boolean')
    && split.includes('saveUIPrefs({ wsConsoleFolded: wsConsoleFolded.value })')
    && wsVue.includes('ws-console-folded-bar')
    && wsVue.includes('toggleWsConsoleFold')
    && wsVue.includes('aria-controls="ws-curation-console"')
    && wsVue.includes('aria-expanded="false"')
    && wsCss.includes('.ws-console-folded-bar')
})

check('V480-U10 策展节点拓宽（248/260px）、非悬停弱化与令牌化轻量点阵', () => {
  const cur = read('/newtab/components/curation/curation.css')
  const css = codeOnly(cur)
  return cur.includes('width: 248px;')
    && cur.includes('width: 260px;')
    && cur.includes('opacity: .35;')
    && css.includes('background-image: radial-gradient(')
    && css.includes('color-mix(in srgb, var(--border)')
    && !css.includes('rgba(128,148,168')
})

check('V480-U11 方向台骨架条收紧与全景泳道吸顶列头', () => {
  const tree = read('/newtab/views/CompassTree.css')
  const lane = read('/newtab/components/compass/CompassPanoLane.vue')
  return tree.includes('margin-bottom: 12px;')
    && lane.includes('position: sticky;')
    && lane.includes('box-shadow: inset 2px 0 0 var(--accent);')
})

check('V480-U12 日历整格点击为鼠标辅助入口，键盘由日期头承担且不制造嵌套 button 语义', () => {
  const vue = read('/newtab/components/compass/TaskCalendarView.vue')
  const start = vue.indexOf('v-for="cell in calendarDays"')
  const dayTag = vue.slice(start, vue.indexOf('>', start) + 1)
  return start >= 0
    && dayTag.includes('data-a11y-container="true"')
    && dayTag.includes('@click="openDay(cell.key)"')
    && !dayTag.includes('v-pressable')
    && vue.includes('@click.stop="openDay(cell.key)"')
})
