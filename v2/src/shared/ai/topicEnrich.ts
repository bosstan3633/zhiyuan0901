/**
 * V4.9.2：选题侧 AI 补全（与 `taskEnrich.ts` 同一纪律——**只补缺，不改写**）。
 *
 * 分工：选题卡的说明 / 标签 / 归属是用户自己的表达与判断，AI 只能补空项；
 * 标题、状态、计划日期、成果链接、资源关联一律不碰（资源关联走 `topicResourceLinks` 独立表，
 * 由 `topicSupport.ts` 负责，不在本 job 的作用域内）。
 *
 * ★本文件住在懒加载侧：宿主点击时才 dynamic import，启动链零 AI（entry-literals 门禁）。
 */
import type { AppData, TopicCard } from '@/shared/models'
import { freshTagsOf, knownTagSet, canonicalTagsOf } from '@/shared/utils/tags'
import { attachTopicToMetric } from '@/shared/utils/topicLinks'
import type { AiJob, AiRow } from './job'
import type { AiDepth } from './config'
import { projectTaskTargets } from './project'
import { topicEnrichSystem, chainPersonaText } from './scenarios'

export interface TopicEnrichCtx {
  d: AppData
  depth: AiDepth
  persist: () => void
  personaId?: string
  onPersona?: (id: string) => void
}

interface TopicEnrichOut {
  description?: string; tags?: string[]; projectId?: string; metricId?: string
}

/** 归属候选校验：只认库里真实存在且未软删的 id（模型乱给的直接丢） */
function liveTarget(d: AppData, projectId?: string, metricId?: string) {
  if (!projectId) return undefined
  for (const dir of d.compass.directions || []) {
    const p = dir.projects.find(x => x.id === projectId)
    if (!p) continue
    if (!metricId) return { projectId, metricId: '' }
    if (p.metrics.some(m => m.id === metricId)) return { projectId, metricId }
  }
  return undefined
}

function targetName(d: AppData, t: { projectId?: string; metricId?: string }): string {
  for (const dir of d.compass.directions || []) for (const p of dir.projects) {
    if (p.id !== t.projectId) continue
    const m = t.metricId ? p.metrics.find(x => x.id === t.metricId) : undefined
    return m ? `${p.name} › ${m.title}` : p.name
  }
  return '未归属'
}

export function buildTopicEnrichJob(topic: TopicCard, ctx: TopicEnrichCtx): AiJob {
  const d = ctx.d
  const known = knownTagSet(d)
  const personaText = chainPersonaText(ctx.personaId || '')
  const haveTags = topic.tags || []
  const descEmpty = !topic.description?.trim()
  const targets = projectTaskTargets(d, ctx.depth)
  const hasTargets = !targets.startsWith('（暂无')
  const title = topic.title.slice(0, 14) || '（未命名选题）'

  return {
    key: 'topicEnrich:' + topic.id,
    title: `AI 补全选题 · ${title}`,
    subject: `📌 选题「${title}」`,
    hint: '只补缺、不覆盖：说明为空才补一句边界与读者，已打的标签不重复给；归属建议默认不勾（替用户乱挂归属＝替他做决策）。勾选采纳才写库。',
    adoptLabel: '✓ 采纳补全（写本卡）',
    promptScope: 'enrich:topic', promptObject: topic.id, promptObjectLabel: title,
    before: () => [
      { key: 'desc', label: '说明', main: topic.description || '' },
      { key: 'tags', label: '标签', main: haveTags.join('、') },
      { key: 'target', label: '归属', main: targetName(d, topic) },
    ],
    build: async () => {
      return { messages: [
        { role: 'system', content: topicEnrichSystem(hasTargets) + (personaText ? `\n\n【执笔视角】${personaText}` : '') },
        { role: 'user', content: [
          `【选题卡现状】标题：${topic.title}`,
          `说明：${topic.description || '（空）'}`,
          `标签：${haveTags.join('、') || '（无）'}`,
          `归属：${targetName(d, topic)}`,
          hasTargets ? `\n【项目/指标候选】\n${targets}` : '',
        ].join('\n') },
      ] }
    },
    parse: (raw) => {
      const s = (raw || {}) as TopicEnrichOut
      const rows: AiRow[] = []
      const desc = String(s.description || '').trim().slice(0, 120)
      if (desc && descEmpty) rows.push({ key: 'description', badge: '说明', main: desc, sub: '补一句选题边界与目标读者（仅说明为空时）', pair: 'desc', edit: { main: true, toRow: (r, t) => ({ ...r, main: t.main || '', data: { description: (t.main || '').trim() } }) }, data: { description: desc } })
      const cand = canonicalTagsOf(d, (s.tags || []).filter(t => typeof t === 'string' && t.trim())).filter(t => !haveTags.includes(t)).slice(0, 4)
      const fresh = freshTagsOf(cand, known)
      const inSys = cand.filter(t => fresh.indexOf(t) < 0)
      if (inSys.length) rows.push({ key: 'tags', badge: '标签', main: [...haveTags, ...inSys].join('、'), sub: `并入 ${inSys.join('、')}`, pair: 'tags', edit: { main: true, toRow: (r, t) => ({ ...r, main: t.main || '', data: { tags: String(t.main || '').split('、').filter(Boolean).filter(x => !haveTags.includes(x)) } }) }, data: { tags: inSys } })
      if (fresh.length) rows.push({ key: 'tags:fresh', badge: '新词', badgeType: 'warn', weak: true, main: fresh.join('、'), sub: `新词 ${fresh.join('、')} 不在既有标签体系里（AI 造词）· 勾了才进体系`, pair: 'tags', data: { tags: fresh } })
      const tgt = liveTarget(d, s.projectId, s.metricId)
      if (tgt && (tgt.projectId !== topic.projectId || (tgt.metricId || '') !== (topic.metricId || ''))) {
        // 归属是"替用户决定这个选题属于谁"——optIn 默认不勾，勾选权必须在人
        rows.push({ key: 'target', badge: '归属', main: targetName(d, { projectId: tgt.projectId, metricId: tgt.metricId || undefined } as TopicCard), sub: `现：${targetName(d, topic)} · 低置信，勾了才改`, optIn: true, pair: 'target', data: { projectId: tgt.projectId, metricId: tgt.metricId } })
      } else rows.push({ key: 'target:same', badge: '归属', main: targetName(d, topic), pair: 'target', changeType: 'same', data: {} })
      return rows
    },
    apply: (rows) => {
      const live = (d.topics || []).find(x => x.id === topic.id && !x.deletedAt)
      if (!live) return '⚠ 选题已不存在，未写入'
      let n = 0
      for (const r of rows) {
        const s = r.data as { description?: string; tags?: string[]; projectId?: string; metricId?: string }
        if (s.description && !live.description?.trim()) {
          live.description = s.description.trim().slice(0, 120)
          n++
        }
        if (s.tags?.length) { live.tags = [...new Set([...(live.tags || []), ...canonicalTagsOf(d, s.tags)])].slice(0, 10); n++ }
        if (s.projectId && liveTarget(d, s.projectId, s.metricId)) {
          attachTopicToMetric(d, live, s.projectId, s.metricId || undefined)
          n++
        }
      }
      if (!n) return '⚠ 没勾选任何可补的缺项，未改动'
      live.updatedAt = Date.now()
      live.aiTouchedAt = Date.now()
      ctx.persist()
      return `✓ 已补全「${live.title.slice(0, 12)}」（${n} 项）`
    },
  }
}
