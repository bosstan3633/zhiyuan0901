/**
 * V5.4.0：资源卡深度分析引擎（自定义时间段全量与注意力分析 + 指定常用夹专项诊断）。
 *
 * 设计原则：
 * 1. 先做 100% 确定性硬统计（采集量、AI 赋能率、分类/标签分布、高频复用、0 次调用资源清单、策展转化），绝不让模型臆造数字；
 * 2. 再由 AI 结合「个人长期判断依据 + 当前关注重点」做注意力分配与使用诊断；
 * 3. 支持一键导出标准 Markdown 报告。
 */
import type { ResourceCard, ResourceFolder, ResourceFolderMirror } from '@/shared/models'
import { aiReady, getResourceJudgeBasis, loadAiConfig } from '@/shared/ai/config'
import { chat } from '@/shared/ai/llm'
import { isResourceEnriched } from '@/shared/ai/resourceAutoEnrich'

export interface TagBucket {
  name: string
  count: number
  pct: number
  usedCount: number
  unusedCount: number
}

export interface PeriodResourceStats {
  startDay: string
  endDay: string
  totalCount: number
  enrichedCount: number
  enrichRate: number
  taggedCount: number
  taggedRate: number
  totalCalls: number
  usedCount: number
  unusedCount: number
  unusedRate: number
  curatedCount: number
  curatedRate: number
  topCategories: TagBucket[]
  topTags: TagBucket[]
  topUsedCards: ResourceCard[]
  unusedCards: ResourceCard[]
  cards: ResourceCard[]
}

export interface FolderResourceStats {
  folder: ResourceFolder
  totalCount: number
  enrichedCount: number
  enrichRate: number
  pendingCards: ResourceCard[]
  totalCalls: number
  usedCount: number
  unusedCount: number
  unusedRate: number
  overlapCount: number
  topTags: TagBucket[]
  topUsedCards: ResourceCard[]
  unusedCards: ResourceCard[]
  cards: ResourceCard[]
}

function dayKeyOfMs(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return ''
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function rootCategoryOfTag(tag: string): string {
  const clean = tag.trim().replace(/^#/, '')
  if (!clean) return '未分类'
  const idx = clean.indexOf('/')
  return idx > 0 ? clean.slice(0, idx) : clean
}

function buildTagBuckets(cards: ResourceCard[], byRoot: boolean): TagBucket[] {
  const total = cards.length || 1
  const map = new Map<string, { count: number; used: number; unused: number }>()
  for (const r of cards) {
    const used = (r.callCount || 0) > 0
    const tags = (r.tags || []).map(t => t.trim()).filter(Boolean)
    const keys = tags.length
      ? Array.from(new Set(tags.map(t => (byRoot ? rootCategoryOfTag(t) : t))))
      : ['未打标']
    for (const k of keys) {
      const cur = map.get(k) || { count: 0, used: 0, unused: 0 }
      cur.count += 1
      if (used) cur.used += 1
      else cur.unused += 1
      map.set(k, cur)
    }
  }
  return Array.from(map.entries())
    .map(([name, v]) => ({
      name,
      count: v.count,
      pct: Math.round((v.count / total) * 100),
      usedCount: v.used,
      unusedCount: v.unused,
    }))
    .sort((a, b) => b.count - a.count)
}

/**
 * 计算自定义时间段内采集资源的确定性全量统计。
 */
export function computePeriodStats(
  liveResources: ResourceCard[],
  curatedIds: Set<string>,
  startDay: string,
  endDay: string,
): PeriodResourceStats {
  const [from, to] = startDay <= endDay ? [startDay, endDay] : [endDay, startDay]
  const cards = liveResources
    .filter((r) => {
      const dk = dayKeyOfMs(r.createdAt)
      return !!dk && dk >= from && dk <= to
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  const totalCount = cards.length
  const enrichedCount = cards.filter(r => isResourceEnriched(r)).length
  const taggedCount = cards.filter(r => (r.tags || []).length > 0).length
  const totalCalls = cards.reduce((sum, r) => sum + (r.callCount || 0), 0)
  const usedCards = cards.filter(r => (r.callCount || 0) > 0)
  const unusedCards = cards.filter(r => (r.callCount || 0) === 0)
  const curatedCount = cards.filter(r => curatedIds.has(r.id)).length

  const topUsedCards = [...usedCards]
    .sort((a, b) => (b.callCount || 0) - (a.callCount || 0) || (b.lastCalledAt || 0) - (a.lastCalledAt || 0))
    .slice(0, 10)

  return {
    startDay: from,
    endDay: to,
    totalCount,
    enrichedCount,
    enrichRate: totalCount ? Math.round((enrichedCount / totalCount) * 100) : 0,
    taggedCount,
    taggedRate: totalCount ? Math.round((taggedCount / totalCount) * 100) : 0,
    totalCalls,
    usedCount: usedCards.length,
    unusedCount: unusedCards.length,
    unusedRate: totalCount ? Math.round((unusedCards.length / totalCount) * 100) : 0,
    curatedCount,
    curatedRate: totalCount ? Math.round((curatedCount / totalCount) * 100) : 0,
    topCategories: buildTagBuckets(cards, true).slice(0, 10),
    topTags: buildTagBuckets(cards, false).slice(0, 14),
    topUsedCards,
    unusedCards,
    cards,
  }
}

/**
 * 计算指定常用夹的确定性全量统计。
 */
export function computeFolderStats(
  folder: ResourceFolder,
  liveResources: ResourceCard[],
  mirrors: ResourceFolderMirror[],
): FolderResourceStats {
  const byId = new Map(liveResources.map(r => [r.id, r]))
  const memberIds = new Set<string>()
  const folderCountByCard = new Map<string, number>()

  for (const m of mirrors) {
    if (!byId.has(m.resourceId)) continue
    folderCountByCard.set(m.resourceId, (folderCountByCard.get(m.resourceId) || 0) + 1)
    if (m.folderId === folder.id) memberIds.add(m.resourceId)
  }

  const cards = Array.from(memberIds)
    .map(id => byId.get(id)!)
    .filter(Boolean)
    .sort((a, b) => (b.callCount || 0) - (a.callCount || 0) || (b.createdAt || 0) - (a.createdAt || 0))

  const totalCount = cards.length
  const pendingCards = cards.filter(r => !isResourceEnriched(r))
  const enrichedCount = totalCount - pendingCards.length
  const totalCalls = cards.reduce((sum, r) => sum + (r.callCount || 0), 0)
  const usedCards = cards.filter(r => (r.callCount || 0) > 0)
  const unusedCards = cards.filter(r => (r.callCount || 0) === 0)
  const overlapCount = cards.filter(r => (folderCountByCard.get(r.id) || 0) > 1).length

  return {
    folder,
    totalCount,
    enrichedCount,
    enrichRate: totalCount ? Math.round((enrichedCount / totalCount) * 100) : 100,
    pendingCards,
    totalCalls,
    usedCount: usedCards.length,
    unusedCount: unusedCards.length,
    unusedRate: totalCount ? Math.round((unusedCards.length / totalCount) * 100) : 0,
    overlapCount,
    topTags: buildTagBuckets(cards, false).slice(0, 12),
    topUsedCards: usedCards.slice(0, 8),
    unusedCards,
    cards,
  }
}

/**
 * 发起自定义时间段 AI 注意力分配与使用深度洞察。
 */
export async function runPeriodAiAnalysis(stats: PeriodResourceStats): Promise<string> {
  await loadAiConfig()
  if (!aiReady.value) {
    throw new Error('请先在「设置中心 → 判断依据与 AI 引擎」配置可用模型后再发起 AI 分析')
  }
  if (!stats.totalCount) {
    return `在 ${stats.startDay} 至 ${stats.endDay} 期间暂无新采集的资源卡，可调整起止日期范围后重新分析。`
  }

  const basis = getResourceJudgeBasis()
  const catSummary = stats.topCategories
    .map(c => `- ${c.name}：${c.count} 张（${c.pct}%），已调用 ${c.usedCount} 张，一次未用 ${c.unusedCount} 张`)
    .join('\n')

  const topUsedSummary = stats.topUsedCards
    .slice(0, 8)
    .map((r, i) => `${i + 1}. ${r.title}（调出 ${r.callCount || 0} 次；标签：${(r.tags || []).join('、') || '未打标'}）`)
    .join('\n') || '（该时间段内暂无高频调用记录）'

  const unusedSample = stats.unusedCards
    .slice(0, 20)
    .map(r => `- ${r.title}（标签：${(r.tags || []).join('、') || '未打标'}；用途：${(r.usageScenario || r.description || '').slice(0, 48)}）`)
    .join('\n') || '（全部采集卡均已被调用过）'

  const system = [
    '你是用户的个人知识资产与注意力分析师。请严格基于下面给出的确定性统计数据，输出一份客观、犀利、可执行的中文 Markdown 分析报告。',
    '严禁臆造数据中不存在的卡片或数字。输出结构必须严格包含以下 4 个二级标题：',
    '## 1. 注意力分配画像',
    '## 2. 「只存不用」盲区诊断',
    '## 3. 与个人长期方向的对齐度评估',
    '## 4. 下阶段聚焦与清理建议（3 条具体动作）',
    '语言凝练，直指本质，总字数控制在 550~850 字。',
  ].join('\n')

  const user = [
    `【分析时间段】${stats.startDay} 至 ${stats.endDay}`,
    `【硬统计总览】新采集 ${stats.totalCount} 张；AI 已赋能 ${stats.enrichedCount} 张（${stats.enrichRate}%）；已打标 ${stats.taggedCount} 张（${stats.taggedRate}%）；累计调出 ${stats.totalCalls} 次；实际用过 ${stats.usedCount} 张；一次也没用过 ${stats.unusedCount} 张（${stats.unusedRate}%）；已转入策展台 ${stats.curatedCount} 张（${stats.curatedRate}%）。`,
    `【一级分类与调用对比】\n${catSummary}`,
    `【高频真用 Top 卡片】\n${topUsedSummary}`,
    `【采集后一次未用（0 次调出）样本】\n${unusedSample}`,
    basis ? `【用户个人判断依据】\n${basis}` : '【用户个人判断依据】暂未填写（请客观基于采集与调用数据推断注意力重心，并提示可补充判断依据）',
  ].join('\n\n')

  const res = await chat({
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.35,
    maxTokens: 1200,
  })
  return (res || '').trim()
}

/**
 * 发起指定常用夹 AI 专项诊断。
 */
export async function runFolderAiAnalysis(stats: FolderResourceStats): Promise<string> {
  await loadAiConfig()
  if (!aiReady.value) {
    throw new Error('请先在「设置中心 → 判断依据与 AI 引擎」配置可用模型后再发起常用夹诊断')
  }
  if (!stats.totalCount) {
    return `常用夹「${stats.folder.name}」目前为空，先往里加入几张资源卡后再来分析。`
  }

  const basis = getResourceJudgeBasis()
  const cardDigest = stats.cards
    .slice(0, 35)
    .map((r, i) => {
      const desc = (r.usageScenario || r.description || '').replace(/\s+/g, ' ').slice(0, 70)
      return `${i + 1}. ${r.title} | 调出 ${r.callCount || 0} 次 | ${isResourceEnriched(r) ? '已赋能' : '待赋能'} | 标签: ${(r.tags || []).join('、') || '无'} | 摘要: ${desc || '无'}`
    })
    .join('\n')

  const system = [
    '你是用户的个人资源库与专题常用夹架构师。请严格基于下面给出的指定常用夹全量数据，输出一份凝练、直接、可操作的中文 Markdown 诊断报告。',
    '严禁臆造夹内不存在的卡片。输出结构必须包含以下 4 个二级标题：',
    '## 1. 夹内能力拼图与子维度覆盖',
    '## 2. 功能重叠与可精简排查',
    '## 3. 零调用沉睡卡激活建议',
    '## 4. 本夹补齐与整理行动建议',
    '总字数控制在 500~750 字。',
  ].join('\n')

  const user = [
    `【常用夹名称】${stats.folder.name}`,
    `【硬统计】共 ${stats.totalCount} 张卡；AI 赋能 ${stats.enrichedCount}/${stats.totalCount}（${stats.enrichRate}%）；总调出 ${stats.totalCalls} 次；用过 ${stats.usedCount} 张；一次未用 ${stats.unusedCount} 张（${stats.unusedRate}%）；同时归属其他常用夹 ${stats.overlapCount} 张。`,
    `【夹内资源清单（按调出频次降序，最多展示 35 张）】\n${cardDigest}`,
    basis ? `【用户个人判断依据】\n${basis}` : '',
  ].filter(Boolean).join('\n\n')

  const res = await chat({
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.35,
    maxTokens: 1100,
  })
  return (res || '').trim()
}

export function periodReportToMarkdown(stats: PeriodResourceStats, aiText: string): string {
  const lines = [
    `# 知源时间段资源全量与注意力分析（${stats.startDay} ~ ${stats.endDay}）`,
    '',
    `- **新采集资源**：${stats.totalCount} 张（AI 赋能率 ${stats.enrichRate}% · 标签完整率 ${stats.taggedRate}%）`,
    `- **实际复用情况**：累计调出 ${stats.totalCalls} 次 · 已用过 ${stats.usedCount} 张 · **一次未用 ${stats.unusedCount} 张（${stats.unusedRate}%）**`,
    `- **策展引用转化**：${stats.curatedCount} 张（${stats.curatedRate}%）`,
    '',
    '## 分类分布',
    ...stats.topCategories.map(c => `- ${c.name}：${c.count} 张（${c.pct}%），已用 ${c.usedCount} / 未用 ${c.unusedCount}`),
  ]
  if (stats.unusedCards.length) {
    lines.push('', `## 一次未用资源清单（共 ${stats.unusedCards.length} 张）`)
    for (const r of stats.unusedCards.slice(0, 30)) {
      lines.push(`- ${r.title}${r.link ? ` (${r.link})` : ''}`)
    }
  }
  if (aiText.trim()) {
    lines.push('', '## AI 注意力分配洞察', '', aiText.trim())
  }
  return lines.join('\n')
}

export function folderReportToMarkdown(stats: FolderResourceStats, aiText: string): string {
  const lines = [
    `# 常用夹专项诊断：${stats.folder.name}`,
    '',
    `- **夹内资源**：${stats.totalCount} 张（AI 赋能 ${stats.enrichedCount}/${stats.totalCount} · ${stats.enrichRate}%）`,
    `- **使用分布**：累计调出 ${stats.totalCalls} 次 · 已用 ${stats.usedCount} 张 · **一次未用 ${stats.unusedCount} 张（${stats.unusedRate}%）** · 跨夹共享 ${stats.overlapCount} 张`,
  ]
  if (stats.unusedCards.length) {
    lines.push('', `## 夹内一次未用资源（${stats.unusedCards.length} 张）`)
    for (const r of stats.unusedCards.slice(0, 25)) {
      lines.push(`- ${r.title}${r.link ? ` (${r.link})` : ''}`)
    }
  }
  if (aiText.trim()) {
    lines.push('', '## AI 专项诊断', '', aiText.trim())
  }
  return lines.join('\n')
}
