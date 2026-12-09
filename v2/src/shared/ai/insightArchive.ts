/**
 * V4.9.0 · AI 洞察报告的归档服务。
 *
 * 为什么不能复用 `reports.ts` 的 `saveReportCard`：
 * 1. 它把报告写进**资源卡池**（`d.resources.unshift`）—— 采集量、调出、周报输入、热力与
 *    知源指数读数都会把「AI 自己写的报告」当成「用户采集的资源」。用户 2026-12-09 拍板独立成卡型。
 * 2. 它的去重判据是「同 `title` + 含报告标签 + 未软删」，而需求要的是
 *    「报告类型 + 分析对象 + 时间范围」—— 跨周 / 跨项目会误命中或误新建。
 *
 * 归档键 = `reportType` + `scopeKey`，由调用方给出（周报以周一起始日为键，
 * 项目诊断以「项目 + 诊断日」为键）。同键重跑**更新同一张卡**：正文、覆盖明细、
 * 生成时间与模板版本刷新；用户备注、标题修改与额外标签保留。
 *
 * 边界：只写 `aiInsights` 自己那一段，不碰任何别的卡与结构 —— 所以允许自动落。
 * 软删后重跑提供「恢复并更新」，不静默复活（删除一律软删）。
 */
import type { AiInsightCard, AppData } from '@/shared/models'
import { uid } from '@/shared/utils'
import { pushUndo } from '@/shared/utils/undo'

export interface InsightCtx { d: AppData; persist: () => void }

export type InsightReportType = AiInsightCard['reportType']

export interface InsightPayload {
  reportType: InsightReportType
  /** 归档键的对象与范围部分；同 `reportType` 下唯一 */
  scopeKey: string
  /** 人可读范围 */
  scopeLabel: string
  title: string
  summary: string
  sections: Array<{ key: string; title: string; body: string }>
  sources: AiInsightCard['sources']
  coverage: AiInsightCard['coverage']
  templateVersion: number
  tags?: string[]
}

/** 固定标签：卡池与搜索靠它识别洞察卡，不靠标题。 */
export const INSIGHT_TAG = '洞察'

export function insightArchiveKey(reportType: InsightReportType, scopeKey: string): string {
  return `${reportType}::${scopeKey}`
}

/**
 * 归档一份洞察报告，返回给用户的回执。
 *
 * 三条分支：
 * - 命中同键活卡 → 更新（保留用户备注 / 标题修改 / 额外标签），可撤销。
 * - 命中同键**已软删**卡 → 不静默复活，交由调用方走「恢复并更新」入口。
 * - 无命中 → 新建，可撤销（撤销 = 软删进回收站）。
 */
export function archiveInsight(ctx: InsightCtx, p: InsightPayload): { ok: boolean; cardId: string; receipt: string; needsRestore?: boolean } {
  const d = ctx.d
  if (!Array.isArray(d.aiInsights)) d.aiInsights = []
  const now = Date.now()
  const title = (p.title || '（无标题洞察）').slice(0, 80)
  const tags = [...new Set([...(p.tags || []), INSIGHT_TAG])].slice(0, 8)
  const live = d.aiInsights.find(row => !row.deletedAt
    && row.reportType === p.reportType
    && row.scopeKey === p.scopeKey)

  if (live) {
    const prev = {
      title: live.title, summary: live.summary, sections: live.sections, sources: live.sources,
      coverage: live.coverage, scopeLabel: live.scopeLabel, templateVersion: live.templateVersion,
      tags: live.tags, updatedAt: live.updatedAt, aiTouchedAt: live.aiTouchedAt,
    }
    /* 重跑只刷新程序产出的部分；userNote 与用户改过的标题一律保留。 */
    live.summary = p.summary
    live.sections = p.sections
    live.sources = p.sources
    live.coverage = p.coverage
    live.scopeLabel = p.scopeLabel
    live.templateVersion = p.templateVersion
    live.tags = [...new Set([...(live.tags || []), ...tags])].slice(0, 8)
    live.updatedAt = now
    live.aiTouchedAt = now
    ctx.persist()
    pushUndo(`撤销洞察卡更新「${live.title.slice(0, 12)}」`, () => {
      const i = d.aiInsights!.findIndex(x => x.id === live.id)
      if (i < 0) return
      d.aiInsights![i] = { ...d.aiInsights![i], ...prev }
      ctx.persist()
    })
    return { ok: true, cardId: live.id, receipt: `✓ 洞察已更新「${live.title.slice(0, 18)}」（同范围重跑不另起新卡 · Ctrl/Cmd+Z 可撤销）` }
  }

  const trashed = d.aiInsights.find(row => row.deletedAt
    && row.reportType === p.reportType
    && row.scopeKey === p.scopeKey)
  if (trashed) {
    /* 删除一律软删：这里不静默复活，把选择权交回用户。 */
    return {
      ok: false,
      cardId: trashed.id,
      needsRestore: true,
      receipt: `该范围的洞察卡已在回收站「${trashed.title.slice(0, 18)}」，确认后可恢复并更新`,
    }
  }

  const card: AiInsightCard = {
    id: uid('insight'),
    kind: 'aiInsight',
    title,
    reportType: p.reportType,
    scopeKey: p.scopeKey,
    scopeLabel: p.scopeLabel,
    summary: p.summary,
    sections: p.sections,
    sources: p.sources,
    coverage: p.coverage,
    templateVersion: p.templateVersion,
    generatedAt: now,
    createdAt: now,
    updatedAt: now,
    aiTouchedAt: now,
    tags,
    customFields: {},
  }
  d.aiInsights.unshift(card)
  ctx.persist()
  pushUndo(`撤销洞察卡「${card.title.slice(0, 12)}」`, () => {
    const i = d.aiInsights!.findIndex(x => x.id === card.id)
    if (i < 0) return
    d.aiInsights![i] = { ...card, deletedAt: Date.now() }
    ctx.persist()
  })
  return { ok: true, cardId: card.id, receipt: `✓ 洞察已存入 AI 洞察卡「${card.title.slice(0, 18)}」（未改动任何既有卡片 · Ctrl/Cmd+Z 可撤销）` }
}

/** 用户确认后「恢复并更新」：复活软删卡并写入新报告。 */
export function restoreAndUpdateInsight(ctx: InsightCtx, cardId: string, p: InsightPayload): { ok: boolean; receipt: string } {
  const d = ctx.d
  const row = (d.aiInsights || []).find(x => x.id === cardId)
  if (!row) return { ok: false, receipt: '该洞察卡已不在库中' }
  const now = Date.now()
  row.deletedAt = undefined
  row.summary = p.summary
  row.sections = p.sections
  row.sources = p.sources
  row.coverage = p.coverage
  row.scopeLabel = p.scopeLabel
  row.templateVersion = p.templateVersion
  row.tags = [...new Set([...(row.tags || []), ...(p.tags || []), INSIGHT_TAG])].slice(0, 8)
  row.updatedAt = now
  row.aiTouchedAt = now
  ctx.persist()
  return { ok: true, receipt: `✓ 洞察卡已恢复并更新「${row.title.slice(0, 18)}」` }
}
