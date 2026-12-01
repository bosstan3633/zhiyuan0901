/**
 * V4.8.3 专项回归：知源指数降策展、提调出与持续活跃，并修掉两个虚高兜底。
 *
 * 行为断言直接加载产品里的 zhiyuanIndex.ts：
 * - 五维上限必须是 20 / 30 / 10 / 20 / 20；
 * - 没有好奇心卡时，好奇心分项为 0，不再白得 50%；
 * - 近 30 天没有三件事安排时，三件事分项为 0，不回退任务完成率；
 * - 满分样本仍能严格加总到 100。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('\n── V4.8.3 知源指数调权（180） ──')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

function loadIndexModule() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'analytics', 'zhiyuanIndex.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.zhiyuan-index-v483.tmp.cjs')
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

const indexTool = loadIndexModule()

function analysis(overrides = {}) {
  return {
    inventory: { total: 100, monthAdded: 0 },
    resource: { liveCount: 10, neverCalledCount: 5, recentCalledCount: 0 },
    evidence: { effectiveTaskSupportRate: 0 },
    topic: { liveCount: 0, supportedCount: 0 },
    curiosity: { liveCount: 0, doingCount: 0, doneCount: 0, convertedCount: 0 },
    task: { liveCount: 10, doneRate: 100 },
    focus: { byCard: new Map(), byDay: new Map(), totalPlanned: 0, totalDone: 0, activeDays: 0 },
    ...overrides,
  }
}

function statsWithActiveDays(days) {
  const map = {}
  for (const day of days) {
    map[day] = {
      c: { res: 1, curio: 0, task: 0, topic: 0 },
      del: { res: 0, curio: 0, task: 0, topic: 0 },
      s: { curio: 0, task: 0, topic: 0 },
      u: 0, d: 0, sub: 0, focus: 0, link: 0, edit: 0, outcome: 0,
      x: { add: 1, del: 0 }, w: 10,
    }
  }
  return { v: 1, days: map, fullSince: '2026-01-01', base: {} }
}

check('V483-I1 ★五维权重按拍板重配为 采集20 / 调出30 / 策展10 / 闭环20 / 持续20，分项上限同步', () => {
  const src = read('/shared/analytics/zhiyuanIndex.ts')
  return src.includes("formulaNote: '百分制 = 采集沉淀(20) + 调出复用(30) + 策展转化(10) + 任务闭环(20) + 持续活跃(20)'")
    && src.includes('max: 30') && src.includes('max: 10') && src.includes('max: 20')
    && src.includes('× 15') && src.includes('× 6') && src.includes('× 4') && src.includes('× 12') && src.includes('× 8')
    && !src.includes('调出复用(25)') && !src.includes('策展转化(20)');
})

check('V483-I2 ★没有好奇心卡时不再白得 50% 好奇心分；近 30 天无三件事安排时不再回退任务完成率', () => {
  const src = read('/shared/analytics/zhiyuanIndex.ts')
  return src.includes('curioTotal > 0 ? clamp(curioAdvanced / curioTotal, 0, 1) : 0')
    && src.includes("'无在库好奇心 · 0 × 4'")
    && src.includes('focus30.planned > 0 ? focus30.done / focus30.planned : 0')
    && src.includes('近 30 天无安排 · 0 × 10（不退化为任务完成率）')
    && !src.includes('totalCards > 0 ? 0.5 : 0')
    && !src.includes('? focus30.done / focus30.planned : taskDoneRate');
})

check('V483-I3 ★行为：无好奇心、无三件事安排时两个分项都为 0，任务完成率只计任务分项', () => {
  if (!indexTool) return false
  const result = indexTool.computeZhiyuanIndex(
    analysis(),
    statsWithActiveDays([]),
    2026,
    Date.parse('2026-12-01T12:00:00+08:00'),
  )
  const curiosity = result.dimensions.find(dim => dim.key === 'curation')
  const closure = result.dimensions.find(dim => dim.key === 'closure')
  const curiosityComponent = curiosity.components.find(item => item.label.includes('好奇心'))
  const focusComponent = closure.components.find(item => item.label.includes('今日三件事'))
  return curiosity.max === 10
    && closure.max === 20
    && curiosityComponent.points === 0
    && focusComponent.points === 0
    && closure.score === 10
    && result.score === result.dimensions.reduce((sum, dim) => sum + dim.score, 0);
})

check('V483-I4 ★行为：满分样本严格加总 100，五维上限与文档一致', () => {
  if (!indexTool) return false
  const byDay = new Map([
    ['2026-12-01', { date: '2026-12-01', taskIds: new Set(), topicIds: new Set(), planned: 10, done: 10 }],
  ])
  const perfect = analysis({
    inventory: { total: 300, monthAdded: 30 },
    resource: { liveCount: 40, neverCalledCount: 0, recentCalledCount: 40 },
    evidence: { effectiveTaskSupportRate: 60 },
    topic: { liveCount: 10, supportedCount: 10 },
    curiosity: { liveCount: 10, doingCount: 0, doneCount: 10, convertedCount: 0 },
    task: { liveCount: 10, doneRate: 100 },
    focus: { byCard: new Map(), byDay, totalPlanned: 10, totalDone: 10, activeDays: 1 },
  })
  const days = []
  for (let day = 2; day <= 21; day += 1) days.push(`2026-11-${String(day).padStart(2, '0')}`)
  const result = indexTool.computeZhiyuanIndex(
    perfect,
    statsWithActiveDays(days),
    2026,
    Date.parse('2026-12-01T12:00:00+08:00'),
  )
  return result.score === 100
    && result.dimensions.map(dim => dim.max).join('/') === '20/30/10/20/20'
    && result.dimensions.every(dim => dim.score <= dim.max)
    && result.score === result.dimensions.reduce((sum, dim) => sum + dim.score, 0);
})

check('V483-I5 ★E2E 同步覆盖新权重，而不是只断言旧抽屉存在', () => {
  const e2e = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'e2e.cjs'), 'utf8')
  return e2e.includes('E2E-83 ★V4.8.3')
    && e2e.includes("v482IndexText.includes('调出复用(30)')")
    && e2e.includes("v482IndexText.includes('策展转化(10)')")
    && e2e.includes("v483DimScores.some(text => text.includes('/30'))")
    && e2e.includes("v483DimScores.some(text => text.includes('/10'))");
})
