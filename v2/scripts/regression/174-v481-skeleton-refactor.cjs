/**
 * V4.8.1 专项回归分片（四页骨架重构 1:1 还原原型）
 */
const { check, read } = require('./helpers.cjs')

console.log('\n── V4.8.1 四页骨架重构（174） ──')

check('V481-1 画像洞察首屏双栏（年度热力图 + 知源指数）与 2+2 语义健康带', () => {
  const pi = read('/newtab/views/ProfileInsights.vue')
  const picss = read('/newtab/views/ProfileInsights.css')
  const pulse = read('/newtab/components/profile/PiLibraryPulse.vue')
  return pi.includes('class="pi-top-grid"')
    && pi.includes('section="index"')
    && pi.includes('section="health"')
    && picss.includes('.pi-top-grid')
    && pulse.includes('资产活水 · 存量与唤醒')
    && pulse.includes('行动对齐 · 证据与主攻')
})

check('V481-2 画像洞察合一顶栏（观察视图 + 四卡型胶囊 + AI 洞察）与卡片分析推进链漏斗及零值空态收敛', () => {
  const pi = read('/newtab/views/ProfileInsights.vue')
  const ca = read('/newtab/components/profile/PiCardAnalysis.vue')
  return pi.includes('class="pi-rmods pi-rmods-single pi-work-card"')
    && pi.includes('class="pi-kind-pills"')
    && ca.includes('class="pi-empty-guide"')
    && ca.includes('class="pi-ca-funnel"')
    && ca.includes('生命推进链（从存量到闭环）')
})

check('V481-3 调度台主攻胶囊内嵌进度微轨、今日入台调出微读数与卡片池视图选项收口', () => {
  const home = read('/newtab/views/CompassHome.vue')
  const css = read('/newtab/views/CompassHome.css')
  return home.includes('class="desk-fp-track"')
    && home.includes('class="desk-today-io"')
    && home.includes('class="twt-opts-wrap"')
    && home.includes('视图选项 ▾')
    && css.includes('.twt-opts-pop')
})

check('V481-4 方向台状态与六层脊柱合一顶卡，左栏 196px 纯做项目目录', () => {
  const ct = read('/newtab/views/CompassTree.vue')
  const css = read('/newtab/views/CompassTree.css')
  const heroIdx = ct.indexOf('class="hero-tools"')
  const segIdx = ct.indexOf('class="view-seg"')
  const navIdx = ct.indexOf('<aside class="navside">')
  return ct.includes('class="compass-spine-card"')
    && heroIdx > 0 && segIdx > heroIdx && segIdx < navIdx
    && css.includes('.compass-spine-card')
})

check('V481-5 策展台身份行集成分享成果主按钮，与控制台折叠开关并排可达', () => {
  const ws = read('/newtab/views/Workspace.vue')
  const css = read('/newtab/views/workspace.css')
  return ws.includes('wsh-share-btn')
    && ws.includes('wsh-fold-btn')
    && css.includes('.wsh-share-btn')
})
