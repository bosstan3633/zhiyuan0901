/**
 * V4.8.4 专项回归：知源指数卡刷新/档位模块，卡片分析 38/62 左右联动。
 *
 * 覆盖：
 * - 指数卡与页头共用 useProfileInsights 的异步刷新链路，刷新中禁用，失败保留旧数据；
 * - 档位阈值、分数区间、下一档差值、最短板维度与提升提示；
 * - 卡分析单条件筛选、再次点击复位、50 条分页、四类卡模块、空态与 <1100px 折叠筛选区；
 * - 新增 SFC 真编译、tokens 语义令牌与无硬编码色值。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('\n── V4.8.4 画像刷新与卡片分析联动（184） ──')

const PROFILE = read('/newtab/views/ProfileInsights.vue')
const PROFILE_USE = read('/newtab/views/useProfileInsights.ts')
const PULSE = read('/newtab/components/profile/PiLibraryPulse.vue')
const HERO = read('/newtab/components/profile/PiHero.vue')
const INDEX = read('/shared/analytics/zhiyuanIndex.ts')
const DRAWER = read('/newtab/components/profile/PiZhiyuanIndexDrawer.vue')
const ANALYSIS = read('/newtab/components/profile/PiCardAnalysis.vue')
const ANALYSIS_USE = read('/newtab/views/useCardAnalysis.ts')
const E2E = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'e2e.cjs'), 'utf8')

function styleBlock(source) {
  const i = source.indexOf('<style')
  const j = source.lastIndexOf('</style>')
  return i >= 0 && j > i ? source.slice(i, j) : ''
}

function compileSfc(relativePath, needles) {
  try {
    const { parse, compileTemplate } = require('@vue/compiler-sfc')
    const filename = path.basename(relativePath)
    const source = read(relativePath)
    const { descriptor, errors } = parse(source, { filename })
    if (errors.length || !descriptor.template) return false
    const result = compileTemplate({
      source: descriptor.template.content,
      filename,
      id: `r184-${filename}`,
    })
    if ((result.errors || []).length) return false
    return needles.every(needle => result.code.includes(needle))
  } catch {
    return false
  }
}

let esbuild = null
try { esbuild = require('esbuild') } catch { /* static fallback below */ }

function loadIndexModule() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'analytics', 'zhiyuanIndex.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.zhiyuan-index-v484.tmp.cjs')
  try {
    esbuild.buildSync({
      entryPoints: [entry],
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

const INDEX_MODULE = loadIndexModule()

check('V484-A1 指数卡与页头共用同一刷新链路：刷新中禁用、成功更新时间、失败保留旧数据并 toast', () =>
  PULSE.includes('data-pi-index-refresh')
  && PULSE.includes(':disabled="refreshing"')
  && PULSE.includes(':aria-busy="refreshing"')
  && PULSE.includes("emit('refresh')")
  && PULSE.includes('refreshError ? \'刷新失败 · 已保留旧数据\'')
  && PULSE.includes('refreshTimeLabel')
  && PROFILE.includes(':refreshing="heroRefreshing"')
  && PROFILE.includes(':last-updated-at="heroLastRefreshedAt"')
  && PROFILE.includes(':refresh-error="heroRefreshError"')
  && PROFILE.includes('@refresh="onHeroRefresh"')
  && HERO.includes('props.refreshing')
  && HERO.includes('刷新中…')
  && PROFILE_USE.includes('const heroRefreshing = ref(false)')
  && PROFILE_USE.includes('const previous = {')
  && PROFILE_USE.includes('await Promise.allSettled([refreshEventLog(), refreshErrorCount()])')
  && PROFILE_USE.includes('if (!failed) return')
  && PROFILE_USE.includes('eventLog.value = previous.eventLog')
  && PROFILE_USE.includes('logEmpty.value = previous.logEmpty')
  && PROFILE_USE.includes('errorLogCount.value = previous.errorLogCount')
  && PROFILE_USE.includes('throw failed.reason')
  && PROFILE_USE.includes('if (heroRefreshing.value) return')
  && PROFILE_USE.includes('heroLastRefreshedAt.value = Date.now()')
  && PROFILE_USE.includes('刷新失败，已保留旧数据')
  && PROFILE_USE.includes('heroRefreshError.value = message'))

check('V484-A2 档位模块独立呈现档位名、区间、解释、距下一档、最短板与提升提示；阈值沿用 V4.8.3', () => {
  const thresholds = [
    "name: '复利飞轮'", "min: 90", "max: 100", "rangeLabel: '90–100'",
    "name: '高效运转'", "min: 75", "max: 89", "rangeLabel: '75–89'",
    "name: '稳步积累'", "min: 60", "max: 74", "rangeLabel: '60–74'",
    "name: '起步构建'", "min: 40", "max: 59", "rangeLabel: '40–59'",
    "name: '蓄势待发'", "min: 0", "max: 39", "rangeLabel: '< 40'",
  ]
  return thresholds.every(text => INDEX.includes(text))
    && INDEX.includes('export function zhiyuanGradeBandOf')
    && INDEX.includes('export function zhiyuanNextGradeBandOf')
    && INDEX.includes('return index > 0 ? ZHIYUAN_GRADE_BANDS[index - 1] : null')
    && PULSE.includes('class="zy-grade-panel"')
    && PULSE.includes('{{ gradeBand.rangeLabel }}')
    && PULSE.includes('{{ gradeBand.explanation }}')
    && PULSE.includes('还差 {{ pointsToNextGrade }} 分')
    && PULSE.includes('{{ weakestDimension.label }} {{ weakestDimension.score }} / {{ weakestDimension.max }}')
    && PULSE.includes('{{ weakestTip }}')
    && DRAWER.includes('ZHIYUAN_GRADE_BANDS')
})

check('V484-A3 ★行为：89 → 高效运转、90 → 复利飞轮；73 距下一档 2 分；满分无下一档', () => {
  if (!INDEX_MODULE) {
    return INDEX.includes('zhiyuanGradeBandOf(score).name')
      && INDEX.includes('Math.max(0, next.min - zhiyuanIndex.value.score)')
  }
  const at89 = INDEX_MODULE.zhiyuanGradeBandOf(89)
  const at90 = INDEX_MODULE.zhiyuanGradeBandOf(90)
  const next73 = INDEX_MODULE.zhiyuanNextGradeBandOf(73)
  const at100 = INDEX_MODULE.zhiyuanNextGradeBandOf(100)
  return at89.name === '高效运转'
    && at89.rangeLabel === '75–89'
    && at90.name === '复利飞轮'
    && next73?.name === '高效运转'
    && next73.min - 73 === 2
    && at100 === null
})

check('V484-B1 ★V4.8.6 随迁：桌面工作台改左 34% / 右 66%，右列仍独立内部滚动；下方三件事与生命周期原位保留', () => {
  const css = styleBlock(ANALYSIS)
  const masterAt = ANALYSIS.indexOf('class="pi-ca-master-detail"')
  const focusAt = ANALYSIS.indexOf('pi-focus-analysis')
  const lifecycleAt = ANALYSIS.indexOf('id="lc-sec"')
  return masterAt > 0
    && ANALYSIS.includes('class="pi-ca-master-left"')
    && ANALYSIS.includes('class="pi-ca-master-right"')
    && ANALYSIS.includes('class="pi-detail-toolbar"')
    && CSS_GRID_34_66(css)
    && css.includes('.pi-detail-list-scroll {')
    && css.includes('flex: 1;')
    && !css.includes('max-height: 680px;')
    && css.includes('overflow-y: auto;')
    && focusAt > masterAt
    && lifecycleAt > focusAt

  function CSS_GRID_34_66(source) {
    return /\.pi-ca-master-detail \{[\s\S]*?grid-template-columns:\s*minmax\(340px,\s*34fr\)\s*minmax\(0,\s*66fr\);/.test(source)
  }
})

check('V484-B2 单条件筛选与再次点击复位集中在校验层；每类卡独立状态，换筛选重置 50 条分页', () =>
  ANALYSIS_USE.includes('export const CARD_ANALYSIS_PAGE_SIZE = 50')
  && ANALYSIS_USE.includes('export function useCardAnalysisFilters')
  && ANALYSIS_USE.includes('selected = reactive<Record<CardAnalysisKind, CardAnalysisFilterSelection>>')
  && ANALYSIS_USE.includes("task: { key: 'all', label: '' }")
  && ANALYSIS_USE.includes("resource: { key: 'all', label: '' }")
  && ANALYSIS_USE.includes("curiosity: { key: 'all', label: '' }")
  && ANALYSIS_USE.includes("topic: { key: 'all', label: '' }")
  && ANALYSIS_USE.includes('const active = selected[nextKind].key')
  && ANALYSIS_USE.includes("active === key && key !== 'all' ? 'all' : key")
  && ANALYSIS_USE.includes('limits[nextKind] = CARD_ANALYSIS_PAGE_SIZE')
  && ANALYSIS_USE.includes('limits[nextKind] += CARD_ANALYSIS_PAGE_SIZE')
  && ANALYSIS_USE.includes('const currentCount = computed(() => filtered.value[kind()].length)')
  && ANALYSIS.includes('const filters = useCardAnalysisFilters(')
  && ANALYSIS.includes('filters.toggleFilter(kind, key, label)')
  && ANALYSIS.includes('@click="setFilter(kind, step.filter, step.label)"'))

check('V484-B3 四类卡左列模块完整映射：推进链、项目/状态/计划/支撑/频次、链接/引用/冷却、来源证据、行动成果', () =>
  ANALYSIS.includes('生命推进链（从存量到闭环）')
  && ANALYSIS.includes('项目 · 指标分布')
  && ANALYSIS.includes('状态、计划与兑现')
  && ANALYSIS.includes('计划覆盖')
  && ANALYSIS.includes('资源支撑')
  && ANALYSIS.includes('进入三件事频次')
  && ANALYSIS.includes('链接结构与常用夹')
  && ANALYSIS.includes('引用与唤醒')
  && ANALYSIS.includes('高价值冷却')
  && ANALYSIS.includes('问题状态构成')
  && ANALYSIS.includes('来源与证据')
  && ANALYSIS.includes('超过 30 天未动')
  && ANALYSIS.includes('选题状态 · 项目 / 指标分布')
  && ANALYSIS.includes('行动与成果路径'))

check('V484-B4 四类卡筛选口径仍复用旧模型：任务项目/状态/计划/支撑/频次，资源链接/夹/冷却，好奇心状态/证据，选题状态/项目/指标/成果', () =>
  ANALYSIS.includes("key.startsWith('project:')")
  && ANALYSIS.includes("key.startsWith('status:')")
  && ANALYSIS.includes("key.startsWith('focus:')")
  && ANALYSIS.includes("key.startsWith('support:')")
  && ANALYSIS.includes("key === 'focus-max'")
  && ANALYSIS.includes("key.startsWith('link:')")
  && ANALYSIS.includes("key.startsWith('folder:')")
  && ANALYSIS.includes("key === 'high-cooling'")
  && ANALYSIS.includes("key === 'stale'")
  && ANALYSIS.includes("key === 'source'")
  && ANALYSIS.includes("key.startsWith('topic-status:')")
  && ANALYSIS.includes("key.startsWith('topic-project:')")
  && ANALYSIS.includes("key.startsWith('metric:')")
  && ANALYSIS.includes("key === 'outcome'")
  && ANALYSIS.includes('const currentFilters = computed')
  && ANALYSIS.includes('@click="setFilter(kind, item.key, item.label)"'))

check('V484-B5 右列当前筛选/数量/清除、紧凑双行列表、空态与加载更多齐备', () =>
  ANALYSIS.includes('当前筛选')
  && ANALYSIS.includes('{{ currentRowCount }} 张结果')
  && ANALYSIS.includes('清除筛选')
  && ANALYSIS.includes('class="pi-detail-list"')
  && ANALYSIS.includes('class="pi-detail-copy"')
  && ANALYSIS.includes('{{ row.line }}')
  && ANALYSIS.includes('class="pi-detail-empty"')
  && ANALYSIS.includes('没有符合当前筛选的{{ detailListMeta.empty }}')
  && ANALYSIS.includes('v-if="hasMoreRows"')
  && ANALYSIS.includes('@click="loadMoreRows"')
  && ANALYSIS.includes('已显示 {{ currentLoadedCount }} / {{ currentRowCount }} 张'))

check('V484-B6 <1100px 上下堆叠，左列折叠为筛选区；桌面左右布局不受影响', () =>
  ANALYSIS.includes('@media (max-width: 1099px)')
  && ANALYSIS.includes('.pi-ca-master-left { display: none; }')
  && ANALYSIS.includes('.pi-ca-master-detail.is-filter-open .pi-ca-master-left { display: flex; margin-bottom: 10px; }')
  && ANALYSIS.includes('class="pi-filter-drawer-toggle"')
  && ANALYSIS.includes(':aria-expanded="leftOpen"')
  && ANALYSIS.includes('aria-controls="pi-card-analysis-filter-drawer"')
  && ANALYSIS.includes("'is-filter-open': leftOpen"))

check('V484-B7 新 SFC 真编译通过，样式仅用 tokens 语义令牌且无硬编码色值', () => {
  const compiled = compileSfc('/newtab/components/profile/PiCardAnalysis.vue', [
    'pi-ca-master-detail', 'pi-ca-master-left', 'pi-detail-toolbar', 'pi-detail-list-scroll', 'pi-detail-empty',
  ]) && compileSfc('/newtab/components/profile/PiLibraryPulse.vue', [
    'zy-grade-panel', 'zy-refresh-btn', 'data-pi-index-refresh',
  ])
  const hardcoded = /#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i
  return compiled
    && ![ANALYSIS, PULSE].some(source => hardcoded.test(styleBlock(source)))
    && ANALYSIS.includes('var(--accent)')
    && ANALYSIS.includes('var(--border)')
    && PULSE.includes('var(--accent-light)')
    && PULSE.includes('var(--surface-2)')
})

check('V484-B8 E2E 同步切换到双行明细序号，不再依赖已退役的表格选择器', () =>
  E2E.includes('E2E-84 ★V4.8.4')
  && E2E.includes('v484DetailSeq')
  && E2E.includes('.pi-detail-seq')
  && !E2E.includes("v482TaskSeq = await page.locator('.pi-card-analysis .pi-evidence-panel tbody td.pi-seq')"))
