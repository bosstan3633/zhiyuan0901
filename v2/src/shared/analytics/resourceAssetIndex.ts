/**
 * 知源 V5 瘦身版 · 纯资源资产指数（5 维 × 20 分 = 100 分）与 52 周资源脉搏热力图引擎
 *
 * 彻底剥离已退役的任务闭环 / 今日三件事 / 好奇心 / 选题维度，
 * 100% 围绕资源卡全生命周期（采集入库 → AI 赋能 → 高频复用 → 标签秩序 → 策展转化）进行本地确定性计算。
 */
import type { AppData, ResourceCard } from '@/shared/models'
import type { CardEvent } from '@/shared/utils/eventLog'
import { computeTagEntropy } from '@/shared/utils/reviewReport'
import { isResourceEnriched } from '@/shared/ai/resourceAutoEnrich'
import { zhiyuanGradeBandOf, type ZhiyuanIndexDimension, type ZhiyuanIndexResult } from './zhiyuanIndex'

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const roundInt = (v: number, max: number) => clamp(Math.round(v), 0, max)

export function liveResourcesOf(data: AppData): ResourceCard[] {
  return (data.resources || []).filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis)
}

export function archivedResourcesOf(data: AppData): ResourceCard[] {
  return (data.resources || []).filter(r => !r.deletedAt && Boolean(r.lifecycleArchived) && !r.isThesis)
}

export function curatedResourceIdSetOf(data: AppData, liveIds?: Set<string>): Set<string> {
  const out = new Set<string>()
  for (const p of data.curationProjections || []) {
    if (!p.cardId) continue
    if (liveIds && !liveIds.has(p.cardId)) continue
    out.add(p.cardId)
  }
  return out
}

export function computeResourceAssetIndex(
  data: AppData,
  nowTs = Date.now(),
): ZhiyuanIndexResult {
  const live = liveResourcesOf(data)
  const total = live.length
  const d30 = nowTs - 30 * 86_400_000

  // 1. 采集活水（20）：有效资源规模（12）+ 近 30 天新增（8）
  const recent30Added = live.filter(r => (r.createdAt || 0) >= d30).length
  const scalePts = total > 0 ? clamp((Math.log10(total + 1) / Math.log10(201)) * 12, 0, 12) : 0
  const freshPts = clamp((recent30Added / 15) * 8, 0, 8)
  const captureScore = roundInt(scalePts + freshPts, 20)

  // 2. AI 赋能率（20）：已完成「它是什么 + 它有什么用」或 AI 直写占比（85% 满分）
  const enrichedCount = live.filter(r => isResourceEnriched(r)).length
  const enrichRate = total > 0 ? enrichedCount / total : 0
  const enrichRaw = clamp(enrichRate / 0.85, 0, 1) * 20
  const enrichScore = roundInt(enrichRaw, 20)

  // 3. 高频复用（20）：累计调用 ≥ 2 次占比（10）+ 近 30 天调出活跃度（10）
  const reusedCount = live.filter(r => (r.callCount || 0) >= 2).length
  const recentCalledCount = live.filter(r => (r.lastCalledAt || 0) >= d30).length
  const reuseRate = total > 0 ? reusedCount / total : 0
  const recentActiveRate = total > 0 ? clamp(recentCalledCount / Math.min(total, 30), 0, 1) : 0
  const reusePtsA = clamp(reuseRate / 0.6, 0, 1) * 10
  const reusePtsB = recentActiveRate * 10
  const recallScore = roundInt(reusePtsA + reusePtsB, 20)

  // 4. 标签秩序（20）：已打标率（14）+ 标签分布信息熵（6）
  const taggedCount = live.filter(r => (r.tags || []).some(t => t.trim())).length
  const taggedRate = total > 0 ? taggedCount / total : 0
  const entropy = computeTagEntropy(live.map(r => r.tags || []))
  const tagPtsA = clamp(taggedRate / 0.9, 0, 1) * 14
  const tagPtsB = total > 0 ? clamp(entropy / 3.5, 0, 1) * 6 : 0
  const tagsScore = roundInt(tagPtsA + tagPtsB, 20)

  // 5. 策展转化（20）：已关联进策展台节点的有效资源占比（40% 满分）
  const liveIds = new Set(live.map(r => r.id))
  const curatedIds = curatedResourceIdSetOf(data, liveIds)
  const curatedRate = total > 0 ? curatedIds.size / total : 0
  const curationRaw = clamp(curatedRate / 0.4, 0, 1) * 20
  const curationScore = roundInt(curationRaw, 20)

  const dimensions: ZhiyuanIndexDimension[] = [
    {
      key: 'capture',
      label: '采集活水',
      score: captureScore,
      max: 20,
      detail: `在库 ${total} 张 · 近 30 天新增 ${recent30Added} 张`,
      components: [
        { label: '在库有效规模', formula: `log10(${total}+1) ÷ log10(201) × 12`, points: scalePts, max: 12 },
        { label: '近 30 天新增活水', formula: `min(${recent30Added} ÷ 15, 1) × 8`, points: freshPts, max: 8 },
      ],
    },
    {
      key: 'enrich',
      label: 'AI 赋能率',
      score: enrichScore,
      max: 20,
      detail: `${enrichedCount} / ${total} 张已完成赋能（${Math.round(enrichRate * 100)}%）`,
      components: [
        { label: '资源赋能覆盖率', formula: `min(${Math.round(enrichRate * 100)}% ÷ 85%, 1) × 20`, points: enrichRaw, max: 20 },
      ],
    },
    {
      key: 'recall',
      label: '高频复用',
      score: recallScore,
      max: 20,
      detail: `复用 ≥2 次 ${reusedCount} 张 · 近 30 天调出 ${recentCalledCount} 张`,
      components: [
        { label: '历史复用覆盖（≥2 次）', formula: `min(${Math.round(reuseRate * 100)}% ÷ 60%, 1) × 10`, points: reusePtsA, max: 10 },
        { label: '近 30 天调出活跃度', formula: `min(${recentCalledCount} ÷ ${Math.min(Math.max(1, total), 30)}, 1) × 10`, points: reusePtsB, max: 10 },
      ],
    },
    {
      key: 'tags',
      label: '标签秩序',
      score: tagsScore,
      max: 20,
      detail: `已打标 ${Math.round(taggedRate * 100)}% · 信息熵 ${entropy.toFixed(1)} bit`,
      components: [
        { label: '已打标完整率', formula: `min(${Math.round(taggedRate * 100)}% ÷ 90%, 1) × 14`, points: tagPtsA, max: 14 },
        { label: '标签分布信息熵', formula: `min(${entropy.toFixed(2)} ÷ 3.5, 1) × 6`, points: tagPtsB, max: 6 },
      ],
    },
    {
      key: 'curation',
      label: '策展转化',
      score: curationScore,
      max: 20,
      detail: `${curatedIds.size} 张已入策展台（${Math.round(curatedRate * 100)}%）`,
      components: [
        { label: '策展台引用转化率', formula: `min(${Math.round(curatedRate * 100)}% ÷ 40%, 1) × 20`, points: curationRaw, max: 20 },
      ],
    },
  ]

  const score = clamp(dimensions.reduce((sum, d) => sum + d.score, 0), 0, 100)
  return {
    score,
    grade: zhiyuanGradeBandOf(score).name,
    dimensions,
    formulaNote: '百分制 = 采集活水(20) + AI 赋能率(20) + 高频复用(20) + 标签秩序(20) + 策展转化(20)',
  }
}

export interface ResourceHeatmapCell {
  day: string
  count: number
  level: 0 | 1 | 2 | 3 | 4
  isToday: boolean
  isFuture: boolean
}

export interface ResourceHeatmapMonthLabel {
  col: number
  label: string
}

export interface ResourceHeatmapSummary {
  cells: ResourceHeatmapCell[]
  weekCols: number
  monthLabels: ResourceHeatmapMonthLabel[]
  todayKey: string
  activeDays: number
  currentStreak: number
  longestStreak: number
}

function toDayKey(ts: number): string {
  const dt = new Date(ts)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 构建近 52 周完整日历对齐（周一至周日）资源脉搏热力图数据：
 * 合并统计资源入库（createdAt）、AI 赋能写入（aiTouchedAt）、最近调出（lastCalledAt）、
 * 好奇心记录（curiosities）与事件日志（resource/curiosity）。
 * 按完整自然周列对齐，补齐月份与星期刻度，精确高亮今日。
 */
export function buildAnnualResourceHeatmap(
  data: AppData,
  events: CardEvent[],
  nowTs = Date.now(),
): ResourceHeatmapSummary {
  const counts = new Map<string, number>()
  const bump = (ts?: number, weight = 1) => {
    if (!ts || ts <= 0) return
    const key = toDayKey(ts)
    counts.set(key, (counts.get(key) || 0) + weight)
  }

  for (const r of data.resources || []) {
    if (r.deletedAt || r.isThesis) continue
    bump(r.createdAt, 1)
    if (r.aiTouchedAt) bump(r.aiTouchedAt, 1)
    if (r.lastCalledAt) bump(r.lastCalledAt, 1)
  }
  for (const c of data.curiosities || []) {
    if (c.lifecycleArchived) continue
    bump(c.createdAt, 1)
    if (c.updatedAt && c.updatedAt !== c.createdAt) bump(c.updatedAt, 1)
  }

  const seenEvent = new Set<string>()
  for (const ev of events || []) {
    if ((ev.kind !== 'resource' && ev.kind !== 'curiosity') || !ev.ts) continue
    if (!['create', 'call', 'edit'].includes(ev.action)) continue
    const dedup = `${toDayKey(ev.ts)}:${ev.cardId}:${ev.action}`
    if (seenEvent.has(dedup)) continue
    seenEvent.add(dedup)
    bump(ev.ts, 1)
  }

  const today = new Date(nowTs)
  today.setHours(0, 0, 0, 0)
  const todayTs = today.getTime()
  const todayKey = toDayKey(todayTs)
  // 周一=0 .. 周日=6
  const todayDow = (today.getDay() + 6) % 7
  // 当前周的周一，再往前回推 51 周 = 共 52 个完整自然周列（最右列含今日）
  const thisWeekMonTs = todayTs - todayDow * 86_400_000
  const weekCols = 52
  const startTs = thisWeekMonTs - (weekCols - 1) * 7 * 86_400_000
  const totalSlots = weekCols * 7

  const cells: ResourceHeatmapCell[] = []
  const monthLabels: ResourceHeatmapMonthLabel[] = []
  let lastMonthCol = -10
  let lastMonthNum = -1

  let activeDays = 0
  let longest = 0
  let run = 0

  for (let i = 0; i < totalSlots; i++) {
    const ts = startTs + i * 86_400_000
    const dt = new Date(ts)
    const col = Math.floor(i / 7)
    const row = i % 7
    const day = toDayKey(ts)
    const isFuture = ts > todayTs
    const isToday = day === todayKey
    const count = isFuture ? 0 : (counts.get(day) || 0)
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0
        : count <= 1 ? 1
          : count <= 3 ? 2
            : count <= 6 ? 3
              : 4
    cells.push({ day, count, level, isToday, isFuture })

    const m = dt.getMonth() + 1
    if (row === 0 && m !== lastMonthNum && col - lastMonthCol >= 3) {
      monthLabels.push({ col, label: `${m}月` })
      lastMonthCol = col
      lastMonthNum = m
    }

    if (!isFuture) {
      if (count > 0) {
        activeDays++
        run++
        if (run > longest) longest = run
      } else {
        run = 0
      }
    }
  }

  let currentStreak = 0
  const validCells = cells.filter(c => !c.isFuture)
  for (let i = validCells.length - 1; i >= 0; i--) {
    if (validCells[i].count > 0) currentStreak++
    else if (i === validCells.length - 1) continue
    else break
  }

  return {
    cells,
    weekCols,
    monthLabels,
    todayKey,
    activeDays,
    currentStreak,
    longestStreak: longest,
  }
}
