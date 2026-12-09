/**
 * V4.9.2：好奇心卡 AI 补全（与 `taskEnrich.ts` / `topicEnrich.ts` 同一纪律——**只补缺，不改写**）。
 *
 * 边界：好奇心卡记录的是用户自己的问题，AI 不研判、不打分、不改问题原文、不改状态。
 * 只补两件客观缺项：① 来源标题（空值时，依据链接正文或问题原文给一个可核对的页面名）；
 * ② 体系内标签（不造新词，已打的不重复给）。
 *
 * ★本文件住在懒加载侧：宿主点击时才 dynamic import，启动链零 AI（entry-literals 门禁）。
 */
import type { AppData, CuriosityCard } from '@/shared/models'
import { knownTagSet, canonicalTagsOf } from '@/shared/utils/tags'
import type { AiJob, AiRow } from './job'
import type { AiDepth } from './config'
import { curiosityEnrichSystem } from './scenarios'
import { fetchLinkText, linkFetchable } from './linkFetch'

export interface CuriosityEnrichCtx {
  d: AppData
  depth: AiDepth
  persist: () => void
}

interface CuriosityEnrichOut {
  sourceTitle?: string; tags?: string[]
}

export function buildCuriosityEnrichJob(card: CuriosityCard, ctx: CuriosityEnrichCtx): AiJob {
  const d = ctx.d
  const known = knownTagSet(d)
  const haveTags = card.tags || []
  const titleEmpty = !card.sourceTitle?.trim()
  const label = card.question.split('\n')[0].slice(0, 14) || '（无题）'

  return {
    key: 'curiosityEnrich:' + card.id,
    title: `AI 补全好奇心 · ${label}`,
    subject: `❓ 好奇心「${label}」`,
    hint: '只补缺、不覆盖：AI 不研判、不改问题原文与状态；只在来源标题为空时补一个可核对的页面名，标签只从既有词表里选。勾选采纳才写库。',
    adoptLabel: '✓ 采纳补全（写本卡）',
    promptScope: 'enrich:curiosity', promptObject: card.id, promptObjectLabel: label,
    before: () => [
      { key: 'q', label: '问题原文', main: card.question },
      { key: 'src', label: '来源', main: [card.sourceTitle || '', card.sourceUrl || ''].filter(Boolean).join(' · ') || '（空）' },
      { key: 'tags', label: '标签', main: haveTags.join('、') || '（无）' },
    ],
    build: async () => {
      // 有链接且能抓时读正文，只用于核对「这是什么页面」；读不到就退回问题原文判断。
      let body = ''
      let note = ''
      if (card.sourceUrl && linkFetchable(card.sourceUrl)) {
        const got = await fetchLinkText(card.sourceUrl)
        body = got.text.slice(0, 1200)
        note = body ? '' : `（链接正文读取失败：${got.note || '不可达'}，仅依据问题原文与标题推断）`
      }
      return { messages: [
        { role: 'system', content: curiosityEnrichSystem(titleEmpty) },
        { role: 'user', content: [
          `【好奇心卡现状】问题原文：${card.question}`,
          `来源链接：${card.sourceUrl || '（无）'}`,
          `现有来源标题：${card.sourceTitle || '（空）'}`,
          `标签：${haveTags.join('、') || '（无）'}`,
          body ? `\n【来源正文节选】\n${body}` : note,
        ].filter(Boolean).join('\n') },
      ] }
    },
    parse: (raw) => {
      const s = (raw || {}) as CuriosityEnrichOut
      const rows: AiRow[] = []
      const st = String(s.sourceTitle || '').trim().slice(0, 60)
      if (st && titleEmpty) {
        rows.push({
          key: 'sourceTitle', badge: '来源标题', main: st,
          sub: '补来源页面的可核对名称（仅来源标题为空时）', pair: 'src',
          edit: { main: true, toRow: (r, t) => ({ ...r, main: t.main || '', data: { sourceTitle: (t.main || '').trim() } }) },
          data: { sourceTitle: st },
        })
      } else {
        rows.push({ key: 'sourceTitle:same', badge: '来源标题', main: card.sourceTitle || '（空，AI 未给）', pair: 'src', changeType: 'same', data: {} })
      }
      const cand = canonicalTagsOf(d, (s.tags || []).filter(t => typeof t === 'string' && t.trim()))
        .filter(t => !haveTags.includes(t))
        .filter(t => known.has(t))
        .slice(0, 4)
      if (cand.length) {
        rows.push({
          key: 'tags', badge: '标签', main: [...haveTags, ...cand].join('、'), sub: `并入 ${cand.join('、')}（只取既有词表）`, pair: 'tags',
          edit: { main: true, toRow: (r, t) => ({ ...r, main: t.main || '', data: { tags: String(t.main || '').split('、').filter(Boolean).filter(x => !haveTags.includes(x)) } }) },
          data: { tags: cand },
        })
      } else {
        rows.push({ key: 'tags:same', badge: '标签', main: haveTags.join('、') || '（无）', pair: 'tags', changeType: 'same', data: {} })
      }
      return rows
    },
    apply: (rows) => {
      const live = (d.curiosities || []).find(x => x.id === card.id && !x.deletedAt)
      if (!live) return '⚠ 好奇心卡已不存在，未写入'
      let n = 0
      for (const r of rows) {
        const s = r.data as { sourceTitle?: string; tags?: string[] }
        if (s.sourceTitle && !live.sourceTitle?.trim()) {
          live.sourceTitle = s.sourceTitle.trim().slice(0, 60)
          n++
        }
        if (s.tags?.length) {
          live.tags = [...new Set([...(live.tags || []), ...canonicalTagsOf(d, s.tags)])].slice(0, 10)
          n++
        }
      }
      if (!n) return '⚠ 没勾选任何可补的缺项，未改动'
      live.updatedAt = Date.now()
      ctx.persist()
      return `✓ 已补全 ${n} 项（问题原文与状态未改动）`
    },
  }
}
