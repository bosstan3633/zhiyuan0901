/**
 * V4.8.7 · 上一轮未收口项回归
 *
 * 覆盖：
 * ① 云同步根对象 stats / activityLogs 只走本机，不再制造“字段 lastUpdatedAt”式人工冲突；
 * ② 冲突展示补 stats 内部字段中文名；
 * ③ 好奇心一级工作面恢复时间线，日历仍退役；
 * ④ 方向台三模式切换段固定右侧；策展树单目标筛选居中。
 */
const fs = require('fs')
const path = require('path')
const { check, read, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.8.7 · 云同步本机字段 / 好奇心时间线 / 方向台对齐】')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

function loadThreeWayMerge() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'cloud', 'threeWayMerge.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.three-way-merge-v487.tmp.cjs')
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

const mergeTool = loadThreeWayMerge()

function snapshot(extra = {}) {
  return {
    data: {
      version: 2,
      resources: [],
      tasks: [],
      curiosities: [],
      argCards: [],
      workspaces: [],
      categories: [],
      tagTree: [],
      activityLogs: [],
      dailyFocus: {},
      ...extra,
    },
    ui: null,
    eventLog: [],
  }
}

check('V487-S1 ★stats / activityLogs 是根对象本机字段：base/local/remote 三值不同也不进冲突列表，合并结果保留本机值', () => {
  if (!mergeTool) return false
  const base = snapshot({
    stats: { wrr: { totalCumulativeUsage: 10, thisWeekUsage: 2, lastUpdatedAt: 100 } },
    activityLogs: [{ id: 'base-log' }],
  })
  const local = snapshot({
    stats: { wrr: { totalCumulativeUsage: 18, thisWeekUsage: 4, lastUpdatedAt: 300 } },
    activityLogs: [{ id: 'local-log' }],
  })
  const remote = snapshot({
    stats: { wrr: { totalCumulativeUsage: 12, thisWeekUsage: 3, lastUpdatedAt: 200 } },
    activityLogs: [{ id: 'remote-log' }],
  })
  const result = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  return result.conflicts.length === 0
    && JSON.stringify(result.state.data.stats) === JSON.stringify(local.data.stats)
    && JSON.stringify(result.state.data.activityLogs) === JSON.stringify(local.data.activityLogs)
})

const SYNC_DISPLAY = read('/shared/cloud/syncDisplay.ts')
check('V487-S2 ★冲突展示补 stats 内部字段中文名：使用统计 / 累计唤醒次数 / 本周唤醒次数 / 统计更新时间', () => {
  return SYNC_DISPLAY.includes("stats: '使用统计'")
    && SYNC_DISPLAY.includes("totalCumulativeUsage: '累计唤醒次数'")
    && SYNC_DISPLAY.includes("thisWeekUsage: '本周唤醒次数'")
    && SYNC_DISPLAY.includes("lastUpdatedAt: '统计更新时间'")
})

const CURIO_WB = read('/newtab/components/compass/CuriosityWorkbench.vue')
check('V487-C1 ★好奇心一级工作面恢复「列表 / 看板 / 时间线」三态，时间线消费 wceEvents，日历仍不出现', () => {
  return CURIO_WB.includes("viewMode = ref<'list' | 'board' | 'timeline'>('list')")
    && CURIO_WB.includes("if (next === 'timeline') void refreshWce()")
    && CURIO_WB.includes('<CardPoolTimeline')
    && CURIO_WB.includes('kind="curiosity"')
    && CURIO_WB.includes(':events="wceEvents"')
    && !CURIO_WB.includes('class="cw-calendar"')
    && !CURIO_WB.includes("viewMode === 'calendar'")
})

const COMPASS_CSS = read('/newtab/views/CompassTree.css')
check('V487-C2 ★方向台「项目塔 / 项目全景 / 策展模式」切换段固定在页头右侧：hero-tools 吃剩余空间，全景态不再挤回左侧', () => {
  return COMPASS_CSS.includes('.hero-tools { position: relative; display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-left: auto; }')
    && COMPASS_CSS.includes('.hero-tools { justify-content: flex-end; }')
    && COMPASS_CSS.includes('.hero-tools .view-seg { order: 2; }')
    && COMPASS_CSS.includes('.hero-tools .tree-tool { order: 1; }')
    && !COMPASS_CSS.includes('.compass-layout.is-pano .hero-acts { flex: 0 1 auto; }')
})

const TREE = read('/newtab/components/compass/curation/CurationTreeLayout.vue')
const WORKSPACE = read('/newtab/components/compass/curation/CurationWorkspace.vue')
check('V487-C3 ★策展树筛选到单个战略目标时保持单卡阅读宽度并居中，而不是落在双列左半格', () => {
  return TREE.includes('single?: boolean')
    && TREE.includes(':class="{ focused, embedded, single }"')
    && TREE.includes('.ctl.single .ctl-goals { grid-template-columns: minmax(0, 560px); justify-content: center; }')
    && WORKSPACE.includes(':single="filteredTree.goals.length === 1"')
})
