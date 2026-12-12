/**
 * V4.7.9（F2）：知源指数（百分制核心价值指标）
 *
 * 定位：从全库真实使用事实出发，综合衡量用户“采集沉淀 → 调出复用 → 策展转化 → 任务闭环 → 持续活跃”的整体复利水平。
 * 约束：纯函数、全本地确定性计算、零网络请求、不虚构指标；所有分项加总严格等于总分（0–100）。
 *
 * 权重分配（合计 100 分 · V4.8.3 调权）：
 *   1. 采集沉淀（20 分）：在库活卡规模（对数饱和，满分 14）+ 本月新增活水（满分 6）
 *   2. 调出复用（30 分）：资源卡历史有效调用覆盖率（满分 15）+ 近 30 天调出活跃度（满分 15）
 *   3. 策展转化（10 分）：任务/选题有效资源支撑率（满分 6）+ 好奇心推进/转化率（满分 4）
 *   4. 任务闭环（20 分）：任务完成率（满分 10）+ 今日三件事近 30 天完成率（满分 10）
 *   5. 持续活跃（20 分）：近 30 天活跃天数（满分 12）+ 本年最长连续活跃天数（满分 8）
 *
 * V4.8.3 口径：降低“策展转化”权重，提升“调出复用”和“持续活跃”权重；
 * 没有好奇心卡时不再白得 50% 好奇心分；近 30 天没有三件事安排时不再回退任务完成率，避免重复计分。
 */
import type { DailyStats } from '@/shared/utils/dailyStats'
import { aggregateRange } from '@/shared/utils/dailyStats'
import { dateKey } from '@/shared/utils'
import { longestStreak } from '@/shared/utils/reviewReport'
import { focusWindowSummary } from '@/shared/analytics/focusUsage'
import type { CardAnalysisModel } from '@/newtab/views/useCardAnalysis'

export interface ZhiyuanIndexDimension {
  key: 'capture' | 'recall' | 'curation' | 'closure' | 'rhythm' | 'enrich' | 'tags'
  label: string
  score: number
  max: number
  detail: string
  components: ZhiyuanIndexComponent[]
}

export interface ZhiyuanIndexComponent {
  label: string
  formula: string
  points: number
  max: number
}

export interface ZhiyuanIndexResult {
  score: number
  grade: string
  dimensions: ZhiyuanIndexDimension[]
  formulaNote: string
}

export interface ZhiyuanGradeBand {
  key: 'flywheel' | 'efficient' | 'steady' | 'building' | 'primed'
  name: string
  min: number
  max: number
  rangeLabel: string
  explanation: string
}

/** 档位只做展示与定位，不参与指数计算；阈值与 V4.8.3 口径保持一致。 */
export const ZHIYUAN_GRADE_BANDS: readonly ZhiyuanGradeBand[] = [
  {
    key: 'flywheel',
    name: '复利飞轮',
    min: 90,
    max: 100,
    rangeLabel: '90–100',
    explanation: '采集、调用、策展与闭环已经相互加速，系统进入复利区。',
  },
  {
    key: 'efficient',
    name: '高效运转',
    min: 75,
    max: 89,
    rangeLabel: '75–89',
    explanation: '核心动作稳定发生，继续补最短板就能把效率转成复利。',
  },
  {
    key: 'steady',
    name: '稳步积累',
    min: 60,
    max: 74,
    rangeLabel: '60–74',
    explanation: '底子已经成形，但关键动作还没有稳定连成闭环。',
  },
  {
    key: 'building',
    name: '起步构建',
    min: 40,
    max: 59,
    rangeLabel: '40–59',
    explanation: '卡片与行动开始连接，优先把一两条链路真正跑通。',
  },
  {
    key: 'primed',
    name: '蓄势待发',
    min: 0,
    max: 39,
    rangeLabel: '< 40',
    explanation: '系统还在蓄力，先建立最小可持续的采集与复用节奏。',
  },
] as const

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

function roundInt(v: number, max: number): number {
  return clamp(Math.round(v), 0, max)
}

export function zhiyuanGradeBandOf(score: number): ZhiyuanGradeBand {
  const normalized = clamp(Number(score) || 0, 0, 100)
  return ZHIYUAN_GRADE_BANDS.find(band => normalized >= band.min && normalized <= band.max)
    || ZHIYUAN_GRADE_BANDS[ZHIYUAN_GRADE_BANDS.length - 1]
}

export function zhiyuanNextGradeBandOf(score: number): ZhiyuanGradeBand | null {
  const current = zhiyuanGradeBandOf(score)
  const index = ZHIYUAN_GRADE_BANDS.findIndex(band => band.key === current.key)
  return index > 0 ? ZHIYUAN_GRADE_BANDS[index - 1] : null
}

function gradeOf(score: number): string {
  return zhiyuanGradeBandOf(score).name
}

export function computeZhiyuanIndex(
  analysis: CardAnalysisModel,
  stats: DailyStats,
  year: number,
  nowTs = Date.now(),
): ZhiyuanIndexResult {
  // 1. 采集沉淀（20 分）：规模对数饱和（300 张趋近满分 14）+ 本月新增（30 张满分 6）
  const totalCards = analysis.inventory.total
  const monthAdded = analysis.inventory.monthAdded
  const scalePts = totalCards > 0 ? clamp((Math.log10(totalCards + 1) / Math.log10(301)) * 14, 0, 14) : 0
  const freshPts = clamp((monthAdded / 30) * 6, 0, 6)
  const captureScore = roundInt(scalePts + freshPts, 20)
  const captureComponents: ZhiyuanIndexComponent[] = [
    {
      label: '在库规模 · 对数饱和',
      formula: `log10(${totalCards}+1) ÷ log10(301) × 14`,
      points: scalePts,
      max: 14,
    },
    {
      label: '本月新增活水',
      formula: `min(本月新增 ${monthAdded} ÷ 30, 1) × 6`,
      points: freshPts,
      max: 6,
    },
  ]

  // 2. 调出复用（30 分）：资源卡历史调用覆盖率（满分 15）+ 近 30 天调出活跃占比（满分 15）
  const resTotal = analysis.resource.liveCount
  const resCalled = Math.max(0, resTotal - analysis.resource.neverCalledCount)
  const calledRate = resTotal > 0 ? resCalled / resTotal : 0
  const recent30Called = analysis.resource.recentCalledCount
  const recentCallPts = resTotal > 0
    ? clamp((recent30Called / Math.min(resTotal, 40)) * 15, 0, 15)
    : 0
  const recallScore = roundInt(clamp(calledRate / 0.65, 0, 1) * 15 + recentCallPts, 30)
  const recallComponents: ZhiyuanIndexComponent[] = [
    {
      label: '资源历史调用覆盖率',
      formula: `min(调用 ${Math.round(calledRate * 100)}% ÷ 65%, 1) × 15`,
      points: clamp(calledRate / 0.65, 0, 1) * 15,
      max: 15,
    },
    {
      label: '近 30 天调出活跃',
      formula: resTotal > 0
        ? `min(${recent30Called} ÷ ${Math.min(resTotal, 40)}, 1) × 15`
        : '暂无在库资源 · 0 × 15',
      points: recentCallPts,
      max: 15,
    },
  ]

  // 3. 策展转化（10 分）：任务/选题资源支撑覆盖（满分 6）+ 好奇心求证/探索/转化推进率（满分 4）
  const supportRate = analysis.evidence.effectiveTaskSupportRate / 100
  const topicTotal = analysis.topic.liveCount
  const topicSupRate = topicTotal > 0 ? analysis.topic.supportedCount / topicTotal : supportRate
  const combinedSupport = topicTotal > 0 ? (supportRate * 0.6 + topicSupRate * 0.4) : supportRate
  const curioTotal = analysis.curiosity.liveCount
  const curioAdvanced = analysis.curiosity.doingCount + analysis.curiosity.doneCount + analysis.curiosity.convertedCount
  const curioRate = curioTotal > 0 ? clamp(curioAdvanced / curioTotal, 0, 1) : 0
  const curationScore = roundInt(clamp(combinedSupport / 0.6, 0, 1) * 6 + curioRate * 4, 10)
  const curationComponents: ZhiyuanIndexComponent[] = [
    {
      label: '任务 / 选题有效支撑',
      formula: `min(${Math.round(combinedSupport * 100)}% ÷ 60%, 1) × 6`,
      points: clamp(combinedSupport / 0.6, 0, 1) * 6,
      max: 6,
    },
    {
      label: '好奇心推进 / 转化',
      formula: curioTotal > 0
        ? `${curioAdvanced} 已推进 ÷ ${curioTotal} 在库 × 4`
        : '无在库好奇心 · 0 × 4',
      points: curioRate * 4,
      max: 4,
    },
  ]

  // 4. 任务闭环（20 分）：任务完成率（满分 10）+ 今日三件事近 30 天完成率（满分 10）
  const taskDoneRate = analysis.task.liveCount > 0 ? analysis.task.doneRate / 100 : 0
  const focus30 = focusWindowSummary(analysis.focus, nowTs, 30)
  const focusDoneRate = focus30.planned > 0 ? focus30.done / focus30.planned : 0
  const closureScore = roundInt(clamp(taskDoneRate / 0.7, 0, 1) * 10 + clamp(focusDoneRate / 0.75, 0, 1) * 10, 20)
  const closureComponents: ZhiyuanIndexComponent[] = [
    {
      label: '任务完成率',
      formula: `min(${analysis.task.doneRate}% ÷ 70%, 1) × 10`,
      points: clamp(taskDoneRate / 0.7, 0, 1) * 10,
      max: 10,
    },
    {
      label: '今日三件事近 30 天完成率',
      formula: focus30.planned > 0
        ? `min(${focus30.done} 完成 ÷ ${focus30.planned} 安排 ÷ 75%, 1) × 10`
        : '近 30 天无安排 · 0 × 10（不退化为任务完成率）',
      points: clamp(focusDoneRate / 0.75, 0, 1) * 10,
      max: 10,
    },
  ]

  // 5. 持续活跃（20 分）：近 30 天活跃天数（20 天满分 12）+ 本年最长连续天数（14 天满分 8）
  const endDay = dateKey(new Date(nowTs))
  const startDay = dateKey(new Date(nowTs - 29 * 86_400_000))
  const recent30 = aggregateRange(stats, startDay, endDay)
  const streak = longestStreak(stats, year)
  const rhythmScore = roundInt(clamp(recent30.act / 20, 0, 1) * 12 + clamp(streak / 14, 0, 1) * 8, 20)
  const rhythmComponents: ZhiyuanIndexComponent[] = [
    {
      label: '近 30 天活跃天数',
      formula: `min(${recent30.act} ÷ 20, 1) × 12`,
      points: clamp(recent30.act / 20, 0, 1) * 12,
      max: 12,
    },
    {
      label: '本年最长连续活跃',
      formula: `min(${streak} ÷ 14, 1) × 8`,
      points: clamp(streak / 14, 0, 1) * 8,
      max: 8,
    },
  ]

  const dimensions: ZhiyuanIndexDimension[] = [
    {
      key: 'capture',
      label: '采集沉淀',
      score: captureScore,
      max: 20,
      detail: `在库 ${totalCards} 张 · 本月 +${monthAdded}`,
      components: captureComponents,
    },
    {
      key: 'recall',
      label: '调出复用',
      score: recallScore,
      max: 30,
      detail: `资源调用 ${Math.round(calledRate * 100)}% · 近30天调出 ${recent30Called} 张`,
      components: recallComponents,
    },
    {
      key: 'curation',
      label: '策展转化',
      score: curationScore,
      max: 10,
      detail: `任务资源支撑 ${analysis.evidence.effectiveTaskSupportRate}% · 好奇推进 ${Math.round(curioRate * 100)}%`,
      components: curationComponents,
    },
    {
      key: 'closure',
      label: '任务闭环',
      score: closureScore,
      max: 20,
      detail: `任务完成 ${analysis.task.doneRate}% · 三件事 ${focus30.planned ? Math.round(focusDoneRate * 100) : 0}%`,
      components: closureComponents,
    },
    {
      key: 'rhythm',
      label: '持续活跃',
      score: rhythmScore,
      max: 20,
      detail: `近30天活跃 ${recent30.act} 天 · 最长连续 ${streak} 天`,
      components: rhythmComponents,
    },
  ]

  const score = clamp(dimensions.reduce((sum, d) => sum + d.score, 0), 0, 100)
  return {
    score,
    grade: gradeOf(score),
    dimensions,
    formulaNote: '百分制 = 采集沉淀(20) + 调出复用(30) + 策展转化(10) + 任务闭环(20) + 持续活跃(20)',
  }
}
