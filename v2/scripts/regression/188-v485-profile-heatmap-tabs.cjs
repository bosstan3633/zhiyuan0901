/**
 * V4.8.5 · 画像洞察首屏：热力图主视觉 + 知源指数。
 *
 * 用户 2026-12-01 拍板方案 C，追加约束：
 * - 热力图成为首屏主角，12 个月在双栏左卡内保持单行连续，溢出时横向滚动；
 * - 热力图下方只保留弱化图例与今日得分入口，不再用大块指标卡抢焦点；
 * - 右侧指数卡不再做双页签；V4.8.7 起档位解释走悬浮图标 + 点击弹层。
 *
 * ★V4.9.0 重指备案：`space-between` 正是「指数模块上方大面积留白」的成因
 * （实测 1440 档：三层内容 104.2px / 内容区 145.6px，41.4px 自由空间被均分到两条层间距，
 * 把 8px 的 gap 撑到 19.7px）。用户 2026-12-09 主诉即此，故 V485-P7 的 `justify-content:
 * space-between;` 正锚改为负锚，并要求顶层落 `flex-start` + 首行补标题。守的仍是
 * 「指数卡必须压成横向信息带、不得把计分长文常驻卡面」这一口径，不因改排版而放宽。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('\n── V4.8.5 画像热力舞台与指数双页签（188） ──')

const PROFILE = read('/newtab/views/ProfileInsights.vue')
const ANNUAL = read('/newtab/components/profile/PiAnnualHeatmap.vue')
const HEATMAP = read('/newtab/components/dashboard/Heatmap.vue')
const DASH_CSS = read('/newtab/components/dashboard/dashboard.css')
const PULSE = read('/newtab/components/profile/PiLibraryPulse.vue')
const PULSE_CSS = read('/newtab/components/profile/PiLibraryPulse.index.css')
const E2E = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'e2e.cjs'), 'utf8')

function compileSfc(relativePath, needles) {
  try {
    const { parse, compileTemplate } = require('@vue/compiler-sfc')
    const source = read(relativePath)
    const { descriptor, errors } = parse(source, { filename: path.basename(relativePath) })
    if (errors.length || !descriptor.template) return false
    const result = compileTemplate({
      source: descriptor.template.content,
      filename: path.basename(relativePath),
      id: 'r188',
    })
    if ((result.errors || []).length) return false
    return needles.every(needle => result.code.includes(needle))
  } catch {
    return false
  }
}

check('V485-P1 画像首屏仍由年度热力图 + 知源指数双栏构成，热力图保持 12 个月单行主视觉', () =>
  PROFILE.includes('<PiAnnualHeatmap')
  && PROFILE.includes('<PiLibraryPulse section="index"')
  && PROFILE.indexOf('<PiAnnualHeatmap') < PROFILE.indexOf('<PiLibraryPulse section="index"')
  && !ANNUAL.includes('focus-grid')
  && !HEATMAP.includes('focusGrid')
  && !HEATMAP.includes('is-focus')
  && ANNUAL.includes('12 个月保持单行连续'))

check('V485-P2 ★热力舞台：12 个月保持单行连续，不拆两行；左卡不足时横向滚动，滚动条可见', () =>
  DASH_CSS.includes('grid-template-columns: repeat(12, minmax(72px, 1fr))')
  && DASH_CSS.includes('min-width: 1000px;')
  && !DASH_CSS.includes('is-focus')
  && !ANNUAL.includes('is-focus')
  && ANNUAL.includes('.pi-hmbox :deep(.dz-year-scroll)')
  && ANNUAL.includes('scrollbar-width: thin;')
  && ANNUAL.includes('.pi-hmbox :deep(.dz-year-scroll::-webkit-scrollbar)')
  && ANNUAL.includes('background: var(--border-strong);')
  && !ANNUAL.includes('pi-heat-stats'))

check('V485-P3 ★热力图下方降噪：图例缩到 9px / text-4，今日得分入口改为透明弱按钮，不再出现大块年度指标卡', () =>
  ANNUAL.includes(':deep(.dz-legend)')
  && ANNUAL.includes('color: var(--text-4)')
  && ANNUAL.includes('font-size: var(--fs-micro)')
  && ANNUAL.includes('border: 1px solid transparent;')
  && ANNUAL.includes('background: transparent;')
  && !ANNUAL.includes('year-facts')
  && !ANNUAL.includes('year-story'))

check('V485-P4（V4.8.7 重指）★指数卡不再做双页签：档位解释收进悬浮信息图标 + 点击弹层，tablist / tab 状态机整体退役', () =>
  !PULSE.includes('role="tablist" aria-label="知源指数视图"')
  && !PULSE.includes('id="zy-index-tab-overview"')
  && !PULSE.includes('id="zy-index-tab-grade"')
  && !PULSE.includes('indexTab')
  && PULSE.includes('const gradeOpen = ref(false)')
  && PULSE.includes('class="zy-grade-help"')
  && PULSE.includes(':aria-expanded="gradeOpen"')
  && PULSE.includes('aria-controls="zy-grade-popover"')
  && PULSE.includes('id="zy-grade-popover"')
  && PULSE.includes("document.addEventListener('click', onDocClick, true)")
  && PULSE.includes("event.key === 'Escape'"))

check('V485-P5（V4.8.7 重指）分数 / 在库 / 五维 / 计算规则 / 在库构成常驻；档位弹层保留当前档位、下一档、最短板、计算明细入口与刷新', () =>
  PULSE.includes('class="zy-grade-help"')
  && PULSE.includes('class="zy-grade-popover"')
  && PULSE.includes('{{ gradeBand.name }}')
  && PULSE.includes('{{ pointsToNextGrade }}')
  && PULSE.includes('{{ zhiyuanIndex.formulaNote }}')
  && PULSE.includes('class="zy-dims"')
  && PULSE.includes('class="zy-stock-foot"')
  && PULSE.includes('当前档位 · {{ gradeBand.rangeLabel }} 分')
  && PULSE.includes('{{ gradeBand.explanation }}')
  && PULSE.includes('{{ weakestTip }}')
  && PULSE.includes('data-pi-index-refresh')
  && PULSE.includes("emit('index-help', zhiyuanIndex)"))

check('V485-P6 新模板真编译通过，样式只取语义令牌；E2E-85 覆盖默认页签、切档位、回总览与热力单行 12 列可横滑', () => {
  const compiled = compileSfc('/newtab/components/profile/PiLibraryPulse.vue', [
    'zy-index-topbar', 'zy-grade-help', 'zy-grade-popover', 'zy-grade-badge', 'zy-index-body',
  ]) && compileSfc('/newtab/components/profile/PiAnnualHeatmap.vue', [
    'pi-hm-info-trigger', 'pi-hm-info-trigger',
  ])
  const hardcoded = /#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i
  return compiled
    && hardcoded.test(ANNUAL) === false
    && hardcoded.test(PULSE) === false
    && ANNUAL.includes(':deep(.dz-year-scroll)')
    && E2E.includes('E2E-85 ★V4.8.5')
    && E2E.includes("page.locator('.pi-index-card .zy-grade-help').first()")
    && E2E.includes("waitForLocator(page, '#zy-grade-popover'")
    && E2E.includes('v487GradeClosed')
    && E2E.includes("'.pi-annual-heatmap .dz-year .dz-month'")
    && E2E.includes('v485HeatCols === 12')
    && E2E.includes('v485HeatRows === 1')
    && E2E.includes('v485HeatScrollable')
})

check('V485-P7 ★（V4.9.0 重指）指数卡横向信息带：刷新 / 分数 / 五维 / 构成四层压缩，计分长文退出卡面；左卡去掉多余段间距，E2E 守 190px 上限；★V4.9.0 起顶层不得用 space-between（留白成因）', () =>
  PULSE_CSS.includes('.pi-index-card.is-tabbed')
  /* ★负锚只钉**顶层那一条**：`space-between` 在 `.zy-head-row` / `.zy-index-brief` /
     `.zy-grade-pop-head` / `.zy-stock-legend` 四处是正当的左右对齐，判全文件零命中会误伤。
     留白成因只发生在 `.pi-index-card.is-tabbed` 这一层（实测 41.4px 自由空间被均分到层间距）。 */
  && !PULSE_CSS.includes('.pi-index-card.is-tabbed {\n  justify-content: space-between;')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed {\n  justify-content: flex-start;')
  && PULSE_CSS.includes('.zy-topbar-spacer { flex: 1; min-width: 0; }')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-index-brief')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-dim {')
  && PULSE_CSS.includes('grid-template-columns: minmax(0, 1fr) auto;')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-stock-foot {')
  && PULSE_CSS.includes('flex-direction: row;')
  && PULSE.includes('zy-rule-note zy-sr-only')
  && ANNUAL.includes('margin-bottom: 0;')
  && E2E.includes('v485IndexCompact')
  && E2E.includes('v485TopBalanced'))
