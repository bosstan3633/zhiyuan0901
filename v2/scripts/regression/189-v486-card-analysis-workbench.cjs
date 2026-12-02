/**
 * V4.8.6 · 卡片分析：总览带 + 双列工作台。
 *
 * 用户 2026-12-02 拍板：生命推进链与关键质量带全宽置顶，左栏只留筛选/分布/优先处理，
 * 右栏明细随工作台等高并在内部滚动；短列表用收束态填满，不再出现右栏大块空白。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('\n── V4.8.6 卡片分析总览带与双列工作台（189） ──')

const CARD = read('/newtab/components/profile/PiCardAnalysis.vue')
const E2E = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'e2e.cjs'), 'utf8')

check('V486-A1 ★生命推进链移出左栏，作为全宽总览带；关键质量带紧随其后', () =>
  CARD.includes('<div class="pi-ca-overview">')
  && CARD.includes('<div class="pi-ca-funnel" :class="`is-${kind}`">')
  && CARD.includes('<section class="pi-ca-quality"')
  && CARD.indexOf('class="pi-ca-overview"') < CARD.indexOf('class="pi-ca-master-detail"')
  && !CARD.includes('<div class="pi-ca-master-left">\n        <!-- V4.8.1：以生命推进链漏斗'))

check('V486-A2 ★左栏只留筛选、分布与优先处理；右栏保留完整明细与筛选工具栏', () =>
  CARD.includes('<div class="pi-ca-master-left">')
  && CARD.includes('ref="leftInnerRef" class="pi-ca-left-inner"')
  && CARD.includes('<section class="pi-ca-priority"')
  && CARD.includes('<div class="pi-ca-master-right">')
  && CARD.includes('class="pi-detail-toolbar"')
  && CARD.includes('class="pi-detail-list-scroll"'))

check('V486-A3 ★四类卡都有两条优先动作：任务/选题补归属与计划，资源补引用与唤醒，好奇心补来源与证据', () =>
  CARD.includes("if (props.kind === 'task')")
  && CARD.includes("key: 'unprojected'")
  && CARD.includes("key: 'unscheduled'")
  && CARD.includes("if (props.kind === 'resource')")
  && CARD.includes("key: 'zero-ref'")
  && CARD.includes("key: 'high-cooling'")
  && CARD.includes("if (props.kind === 'curiosity')")
  && CARD.includes("key: 'no-source'")
  && CARD.includes("key: 'no-support'")
  && CARD.includes('@click="setFilter(kind, item.key, item.label)"'))

check('V486-A4 ★工作台高度跟左栏内容测量，左右等高；右栏明细内部滚动，短列表用收束态填满', () =>
  CARD.includes('const workbenchHeight = ref<number | null>(null)')
  && CARD.includes('function measureWorkbench()')
  && CARD.includes('leftInnerRef.value?.scrollHeight')
  && CARD.includes("'--pi-workbench-h'")
  && CARD.includes('height: var(--pi-workbench-h, clamp(560px, 58vh, 720px));')
  && CARD.includes('.pi-evidence-panel.is-complete .pi-detail-list-scroll')
  && CARD.includes('class="pi-detail-tail"')
  && CARD.includes('已全部展示'))

check('V486-A5 ★旧固定 680px 明细上限退役；窄屏仍保留筛选抽屉与列表 560px 上限', () =>
  !CARD.includes('max-height: 680px')
  && CARD.includes('.pi-ca-master-detail { display: block; height: auto; }')
  && CARD.includes('.pi-detail-list-scroll { max-height: 560px; }')
  && CARD.includes('@media (max-width: 1099px)'))

check('V486-A6 E2E-86 覆盖全宽总览、等高工作台、右栏滚动与短列表收束态', () =>
  E2E.includes('E2E-86 ★V4.8.6')
  && E2E.includes('.pi-ca-overview .pi-ca-funnel')
  && E2E.includes('.pi-ca-master-left .pi-ca-funnel')
  && E2E.includes('v486EqualHeight')
  && E2E.includes('v486ListScrollable')
  && E2E.includes('v486CurioTailVisible'))
