/**
 * V4.8.2 专项回归分片：画像四类明细序号、知源指数计算明细与在库构成卡型下钻。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('\n── V4.8.2 画像明细与知源指数（175） ──')

check('V482-P1 画像四类卡片明细表与指标下钻抽屉均有连续序号', () => {
  const ca = read('/newtab/components/profile/PiCardAnalysis.vue')
  const drawer = read('/newtab/components/profile/PiMetricDetailDrawer.vue')
  const tableSeqs = (ca.match(/<th class="pi-seq-col">序号<\/th>/g) || []).length
  const rowSeqs = (ca.match(/<td class="pi-seq">\{\{ idx \+ 1 \}\}<\/td>/g) || []).length
  return tableSeqs === 4
    && rowSeqs === 4
    && ca.includes('v-for="(row, idx) in taskRows"')
    && ca.includes('v-for="(row, idx) in resourceRows"')
    && ca.includes('v-for="(row, idx) in curiosityRows"')
    && ca.includes('v-for="(row, idx) in topicRows"')
    && drawer.includes('class="row-seq"')
    && drawer.includes('(page - 1) * pageSize + idx + 1')
})

check('V482-P2 知源指数暴露五维分项原始分与公式，信息按钮可打开计算明细抽屉', () => {
  const index = read('/shared/analytics/zhiyuanIndex.ts')
  const pulse = read('/newtab/components/profile/PiLibraryPulse.vue')
  const host = read('/newtab/views/ProfileInsights.vue')
  const drawer = read('/newtab/components/profile/PiZhiyuanIndexDrawer.vue')
  return index.includes('export interface ZhiyuanIndexComponent')
    && index.includes('components: ZhiyuanIndexComponent[]')
    && (index.match(/components: (?:\w+Components)/g) || []).length === 5
    && pulse.includes('class="zy-help-btn"')
    && pulse.includes("@click=\"emit('index-help', zhiyuanIndex)\"")
    && host.includes('<PiZhiyuanIndexDrawer')
    && drawer.includes('分项原始分')
    && drawer.includes('五维合计')
    && drawer.includes('component.formula')
    && index.includes('log10')
})

check('V482-P3 在库构成四个卡型图例可点击，并按卡型打开右侧卡片清单', () => {
  const pulse = read('/newtab/components/profile/PiLibraryPulse.vue')
  const host = read('/newtab/views/ProfileInsights.vue')
  const data = read('/newtab/views/useProfileInsights.ts')
  const titles = read('/newtab/views/useProfileInsightsTags.ts')
  return pulse.includes("drill: 'kind-resource' as const")
    && pulse.includes("drill: 'kind-task' as const")
    && pulse.includes("drill: 'kind-curiosity' as const")
    && pulse.includes("drill: 'kind-topic' as const")
    && pulse.includes('@click="emit(\'drill\', item.drill)"')
    && host.includes("key.startsWith('kind-')")
    && data.includes("case 'kind-resource'")
    && data.includes("case 'kind-task'")
    && data.includes("case 'kind-curiosity'")
    && data.includes("case 'kind-topic'")
    && titles.includes('资源卡明细')
    && titles.includes('任务卡明细')
    && titles.includes('好奇心卡明细')
    && titles.includes('选题卡明细')
})

check('V482-P4 画像新交互补 E2E，序号按真实行序而非静态占位', () => {
  const e2e = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'e2e.cjs'), 'utf8')
  return e2e.includes('E2E-82 ★V4.8.2')
    && e2e.includes("td.pi-seq")
    && e2e.includes('zy-help-btn')
    && e2e.includes('.zyx-dim')
    && e2e.includes('.zyx-component')
    && e2e.includes('.pi-pulse-legend button')
    && e2e.includes('row-seq')
})
