/**
 * V4.8.5 · 画像洞察首屏：热力图主视觉 + 知源指数双页签。
 *
 * 用户 2026-12-01 拍板方案 C，追加约束：
 * - 热力图成为首屏主角，12 个月在双栏左卡内保持单行连续，溢出时横向滚动；
 * - 热力图下方只保留弱化图例与今日得分入口，不再用大块指标卡抢焦点；
 * - 右侧指数卡默认「指数总览」，「档位解读」按需切换且双向可达。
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

check('V485-P4 ★指数卡双页签：总览默认、档位解读按需切换；tablist / tab / tabpanel 语义、左右方向键与回程齐全', () =>
  PULSE.includes('type IndexTab = \'overview\' | \'grade\'')
  && PULSE.includes("const indexTab = ref<IndexTab>('overview')")
  && PULSE.includes('function setIndexTab')
  && PULSE.includes('function onIndexTabKeydown')
  && PULSE.includes("event.key === 'ArrowRight'")
  && PULSE.includes("event.key === 'ArrowLeft'")
  && PULSE.includes('id="zy-index-tab-overview"')
  && PULSE.includes('id="zy-index-tab-grade"')
  && PULSE.includes('role="tablist"')
  && PULSE.includes(':aria-selected="indexTab === \'overview\'"')
  && PULSE.includes(':aria-selected="indexTab === \'grade\'"')
  && PULSE.includes('id="zy-index-panel-overview"')
  && PULSE.includes('id="zy-index-panel-grade"')
  && PULSE.includes('@click="setIndexTab(\'grade\')"')
  && PULSE.includes('@click="setIndexTab(\'overview\')"'))

check('V485-P5 总览保留分数 / 在库 / 五维 / 计算规则 / 在库构成；档位页保留档位解释、下一档、最短板、计算明细入口与刷新', () =>
  PULSE.includes('zy-grade-jump')
  && PULSE.includes('{{ gradeBand.name }}')
  && PULSE.includes('{{ pointsToNextGrade }}')
  && PULSE.includes('{{ zhiyuanIndex.formulaNote }}')
  && PULSE.includes('class="zy-dims"')
  && PULSE.includes('class="zy-stock-foot"')
  && PULSE.includes('class="zy-grade-panel"')
  && PULSE.includes('{{ gradeBand.explanation }}')
  && PULSE.includes('{{ weakestTip }}')
  && PULSE.includes('data-pi-index-refresh')
  && PULSE.includes("emit('index-help', zhiyuanIndex)"))

check('V485-P6 新模板真编译通过，样式只取语义令牌；E2E-85 覆盖默认页签、切档位、回总览与热力单行 12 列可横滑', () => {
  const compiled = compileSfc('/newtab/components/profile/PiLibraryPulse.vue', [
    'zy-index-tabbar', 'zy-index-tab', 'zy-tab-pane', 'zy-grade-jump', 'zy-grade-panel',
  ]) && compileSfc('/newtab/components/profile/PiAnnualHeatmap.vue', [
    'pi-hm-info-trigger', 'pi-hm-info-trigger',
  ])
  const hardcoded = /#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i
  return compiled
    && hardcoded.test(ANNUAL) === false
    && hardcoded.test(PULSE) === false
    && ANNUAL.includes(':deep(.dz-year-scroll)')
    && E2E.includes('E2E-85 ★V4.8.5')
    && E2E.includes("page.locator('#zy-index-tab-grade').click()")
    && E2E.includes("page.locator('#zy-index-tab-overview').click()")
    && E2E.includes("'.pi-annual-heatmap .dz-year .dz-month'")
    && E2E.includes('v485HeatCols === 12')
    && E2E.includes('v485HeatRows === 1')
    && E2E.includes('v485HeatScrollable')
})

check('V485-P7 ★指数卡横向信息带：页签 / 分数 / 五维 / 构成四层压缩，计分长文退出卡面；左卡去掉多余段间距，E2E 守 190px 上限', () =>
  PULSE_CSS.includes('.pi-index-card.is-tabbed')
  && PULSE_CSS.includes('justify-content: space-between;')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-index-brief')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-dim {')
  && PULSE_CSS.includes('grid-template-columns: minmax(0, 1fr) auto;')
  && PULSE_CSS.includes('.pi-index-card.is-tabbed .zy-stock-foot {')
  && PULSE_CSS.includes('flex-direction: row;')
  && PULSE.includes('zy-rule-note zy-sr-only')
  && ANNUAL.includes('margin-bottom: 0;')
  && E2E.includes('v485IndexCompact')
  && E2E.includes('v485TopBalanced'))
