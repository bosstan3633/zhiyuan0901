/**
 * 知源 V5 瘦身版 · 资源卡免人工审核 AI 直写与周期激活引擎
 *
 * 设计原则（2026-12-11 用户拍板）：
 * 1. 免人工确认，直接写库：由人触发（单卡 / 整夹 / 多选批量 / 入库自动）后直接写入
 *    「它是什么」(description)、「它有什么用」(usageScenario) 与追加标签 (tags/aiTags)。
 * 2. 容错保护：每次 AI 写入前在内存留存单卡快照，支持详情抽屉一键「↶ 撤销 AI」。
 * 3. 真源忠实：公开 http(s) 链接优先抓取正文；无法抓取时如实标注「（未读正文）」，不编造事实。
 * 4. 零外部依赖阻塞：未配置模型时返回清晰状态，不抛出未捕获异常。
 */
import type { AppData, ResourceCard } from '@/shared/models'
import { aiConfig, aiReady, loadAiConfig, getResourceJudgeBasis } from './config'
import { fetchLinkText, linkFetchable } from './linkFetch'
import { chat, extractJson } from './llm'

export interface EnrichUndoSnapshot {
  description?: string
  usageScenario?: string
  whatSource?: 'ai' | 'human'
  useSource?: 'ai' | 'human'
  tags: string[]
  aiTags?: string[]
  aiTouchedAt?: number
  aiProvenance?: ResourceCard['aiProvenance']
}

export interface AutoEnrichResult {
  ok: boolean
  cardId: string
  error?: string
  needConfig?: boolean
}

export interface BatchEnrichProgress {
  done: number
  total: number
  currentId: string
  currentTitle: string
}

/** 会话级单卡撤销快照（内存保存，刷新自动清空，不污染 AppData） */
const undoSnapshots = new Map<string, EnrichUndoSnapshot>()

export function hasUndoSnapshot(cardId: string): boolean {
  return undoSnapshots.has(cardId)
}

export function undoResourceAiEnrich(card: ResourceCard): boolean {
  const snap = undoSnapshots.get(card.id)
  if (!snap) return false
  card.description = snap.description
  card.usageScenario = snap.usageScenario
  card.whatSource = snap.whatSource
  card.useSource = snap.useSource
  card.tags = [...snap.tags]
  card.aiTags = snap.aiTags ? [...snap.aiTags] : undefined
  card.aiTouchedAt = snap.aiTouchedAt
  card.aiProvenance = snap.aiProvenance ? { ...snap.aiProvenance } : undefined
  card.updatedAt = Date.now()
  undoSnapshots.delete(card.id)
  return true
}

function collectExistingVocab(data: AppData): string[] {
  const freq = new Map<string, number>()
  const walkTree = (nodes: AppData['tagTree']) => {
    for (const n of nodes || []) {
      if (n.name) freq.set(n.name, (freq.get(n.name) || 0) + 3)
      if (n.children?.length) walkTree(n.children)
    }
  }
  walkTree(data.tagTree || [])
  for (const r of data.resources || []) {
    if (r.deletedAt) continue
    for (const t of r.tags || []) {
      const k = t.trim()
      if (k) freq.set(k, (freq.get(k) || 0) + 1)
    }
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 60)
    .map(([name]) => name)
}

function todayIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

interface LlmEnrichPayload {
  what?: string
  use?: string
  tags?: string[]
}

/** 单卡免审核 AI 直写 */
export async function autoEnrichResourceCard(
  data: AppData,
  card: ResourceCard,
  opts?: { signal?: AbortSignal }
): Promise<AutoEnrichResult> {
  await loadAiConfig()
  if (!aiReady.value) {
    return { ok: false, cardId: card.id, needConfig: true, error: '尚未配置 AI 模型，请先在设置中填写 API 地址、密钥与模型' }
  }

  let bodyText = ''
  let bodyNote = ''
  let scope = '仅标题与链接'
  let partial = true

  // 优先解析资源卡主链接或 url 槽位中的有效 http(s) 链接，强制深度抓取链接背后真实内容
  const targetUrl = linkFetchable(card.link)
    ? card.link.trim()
    : (linkFetchable(card.linkSlots?.url) ? card.linkSlots!.url!.trim() : '')

  if (targetUrl) {
    const fetched = await fetchLinkText(targetUrl)
    bodyText = fetched.text || ''
    bodyNote = fetched.note || ''
    if (bodyText) {
      scope = bodyNote ? `深度已读（${bodyNote}）` : '链接全文可读'
      partial = fetched.source === 'meta'
    } else {
      scope = bodyNote || '未读到正文'
      partial = true
    }
  }

  const basis = getResourceJudgeBasis()
  const vocab = collectExistingVocab(data)
  const existingTags = (card.tags || []).filter(Boolean)
  const bodyBudget = aiConfig.value.depth === 'eco' ? 2000 : aiConfig.value.depth === 'deep' ? 4500 : 3400

  const sysPrompt = [
    '你是知源调度台的资源卡深度分析与 AI 整理助手。',
    '核心原则：必须先深度阅读抓取到的链接背后真实内容，再紧密结合用户的「资源判断依据 / 提示词」提炼高密度、可复用的判断结论，禁止空泛复述标题。',
    '请直接输出严格 JSON 对象，包含 3 个字段：',
    '1. "what"（字符串，60~120字）：基于链接正文深度总结「它是什么」——讲清核心机制、功能亮点、关键论点或数据特征。仅当确实未读到任何正文时，才在句首注明「（未读正文）」并如实说明，绝不编造链接中不存在的事实。',
    '2. "use"（字符串，60~150字）：紧密结合用户的判断依据与当前关注重点，说明「它有什么用」——明确指出它在用户工作/研究中的具体使用场景、价值点，以及 1 句可立即执行的上手动作。',
    '3. "tags"（字符串数组，1~3个短标签，不带#号）：优先从现有标签词表中选用最匹配的二级或一级规范标签；词表无合适项时才给 1 个简洁新词。',
    '只输出严格 JSON，不要任何多余解释或 Markdown 代码块以外的文字。'
  ].join('\n')

  const userPrompt = [
    `资源标题：${card.title || '（无标题）'}`,
    `资源链接：${targetUrl || card.link || '（无链接）'}`,
    existingTags.length ? `已有标签：${existingTags.join('、')}` : '',
    card.description ? `用户已有笔记/说明：${card.description.slice(0, 320)}` : '',
    basis.combined ? `用户判断依据与提示词：\n${basis.combined}` : '用户判断依据与提示词：（未填写，请按高复用、强落地的工作流原则深度分析）',
    vocab.length ? `现有标签词表（优先复用）：${vocab.join('、')}` : '',
    bodyText
      ? `【链接背后抓取到的真实内容（${scope}）】：\n${bodyText.slice(0, bodyBudget)}`
      : `正文读取状态：未读到正文（${bodyNote || '非公开网页或无法抓取'}）`
  ].filter(Boolean).join('\n\n')

  try {
    const raw = await chat({
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt }
      ],
      jsonMode: true,
      temperature: 0.25,
      maxTokens: 1000,
      signal: opts?.signal
    })
    const parsed = extractJson<LlmEnrichPayload>(raw)
    const what = typeof parsed?.what === 'string' ? parsed.what.trim() : ''
    const use = typeof parsed?.use === 'string' ? parsed.use.trim() : ''
    const nextAiTags = Array.isArray(parsed?.tags)
      ? parsed.tags.map(t => String(t || '').trim().replace(/^#/, '')).filter(Boolean).slice(0, 4)
      : []

    if (!what && !use && !nextAiTags.length) {
      return { ok: false, cardId: card.id, error: '模型返回内容为空，请重试' }
    }

    // 留存撤销快照
    undoSnapshots.set(card.id, {
      description: card.description,
      usageScenario: card.usageScenario,
      whatSource: card.whatSource,
      useSource: card.useSource,
      tags: [...(card.tags || [])],
      aiTags: card.aiTags ? [...card.aiTags] : undefined,
      aiTouchedAt: card.aiTouchedAt,
      aiProvenance: card.aiProvenance ? { ...card.aiProvenance } : undefined
    })

    if (what) {
      card.description = what
      card.whatSource = 'ai'
    }
    if (use) {
      card.usageScenario = use
      card.useSource = 'ai'
    }

    // 保留人工标签，追加 AI 标签（去重）
    const mergedTags = [...(card.tags || [])]
    const addedAiTags: string[] = []
    for (const t of nextAiTags) {
      if (!mergedTags.includes(t)) mergedTags.push(t)
      addedAiTags.push(t)
    }
    card.tags = mergedTags
    card.aiTags = addedAiTags
    card.aiTouchedAt = Date.now()
    card.aiProvenance = {
      source: bodyText ? '公开网页正文' : '标题与元信息',
      date: todayIso(),
      scope,
      partial
    }
    card.updatedAt = Date.now()
    return { ok: true, cardId: card.id }
  } catch (e) {
    const msg = (e as Error)?.name === 'AbortError' ? '已中止' : ((e as Error)?.message || String(e))
    return { ok: false, cardId: card.id, error: msg }
  }
}

/** 批量/整夹串行直写队列（每完成一张立即回调，支持中途停止与实时落盘） */
export async function runAutoEnrichQueue(
  data: AppData,
  cards: ResourceCard[],
  opts: {
    onProgress?: (p: BatchEnrichProgress) => void
    onCardDone?: (res: AutoEnrichResult) => void
    shouldStop?: () => boolean
    signal?: AbortSignal
  }
): Promise<{ success: number; failed: number; stopped: boolean; needConfig: boolean }> {
  let success = 0
  let failed = 0
  let stopped = false
  let needConfig = false

  for (let i = 0; i < cards.length; i++) {
    if (opts.shouldStop?.() || opts.signal?.aborted) {
      stopped = true
      break
    }
    const card = cards[i]
    opts.onProgress?.({ done: i, total: cards.length, currentId: card.id, currentTitle: card.title || '未命名资源' })
    const res = await autoEnrichResourceCard(data, card, { signal: opts.signal })
    opts.onCardDone?.(res)
    if (res.needConfig) {
      needConfig = true
      break
    }
    if (res.ok) success++
    else failed++
  }

  return { success, failed, stopped, needConfig }
}

/** 判断一张资源卡是否已完成 AI 赋能（有 aiTouchedAt 或同时具备 what/use 内容） */
export function isResourceEnriched(r: ResourceCard): boolean {
  return Boolean(r.aiTouchedAt || (r.description?.trim() && r.usageScenario?.trim()))
}

/** 本地计算卡片沉睡天数 */
export function dormantDaysOf(r: ResourceCard, now = Date.now()): number {
  const refTs = r.lastCalledAt || r.createdAt || now
  return Math.max(0, Math.floor((now - refTs) / 86400000))
}

/**
 * 本地全库盘点与周期激活推荐挑选器（零 API 消耗，瞬时计算）
 * 综合考虑：与用户判断依据关键词契合度 + 历史高频但近期沉睡 + 已完成 AI 赋能优先
 */
export function pickActivationResources(
  resources: ResourceCard[],
  dismissedIds: ReadonlySet<string>,
  offset = 0,
  count = 5
): Array<{ card: ResourceCard; reason: string; ageLabel: string; tip: string }> {
  const basis = getResourceJudgeBasis()
  const keywords = basis.combined
    .split(/[\s,，。、；;：:（）()【】\n]+/)
    .map(s => s.trim().toLowerCase())
    .filter(s => s.length >= 2)
    .slice(0, 24)

  const now = Date.now()
  const candidates = resources
    .filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis && !dismissedIds.has(r.id))
    .map(r => {
      const dormant = dormantDaysOf(r, now)
      const calls = r.callCount || 0
      const hay = `${r.title} ${r.description || ''} ${r.usageScenario || ''} ${(r.tags || []).join(' ')}`.toLowerCase()
      const hitWords: string[] = []
      for (const kw of keywords) {
        if (hay.includes(kw)) hitWords.push(kw)
      }
      const enriched = isResourceEnriched(r)
      // 评分：判断依据契合 > 沉睡高价值 > 置顶核心 > 已赋能 > 高频调用
      let score = hitWords.length * 26 + (enriched ? 16 : 0) + (r.pinned ? 14 : 0)
      if (dormant >= 14 && calls >= 2) score += 28
      else if (calls >= 3) score += 16
      else if (dormant >= 21) score += 12
      score += Math.min(calls, 15)

      const ageLabel = dormant >= 14 ? `沉睡 ${dormant} 天` : (calls > 0 ? `打开 ${calls} 次` : '新入库')
      let reason = ''
      if (hitWords.length > 0) {
        reason = `契合关注重点「${hitWords[0]}」`
      } else if (dormant >= 14 && calls >= 2) {
        reason = `高频沉睡 · 曾打开 ${calls} 次`
      } else if (r.pinned) {
        reason = '已置顶核心资源 · 随时复用'
      } else if (enriched) {
        reason = '已完成 AI 赋能 · 值得重用'
      } else if (dormant >= 14) {
        reason = `沉睡 ${dormant} 天 · 建议盘活`
      } else if (calls >= 2) {
        reason = `近期常开 ${calls} 次 · 可沉淀入策展台`
      } else {
        reason = '新入库资源 · 建议补充场景并复用'
      }
      const tip = (r.usageScenario || r.description || '单击查看详情或点击 ✦ AI 赋能自动提炼用途').split('\n')[0]
      return { card: r, score, reason, ageLabel, tip }
    })
    .sort((a, b) => b.score - a.score)

  if (!candidates.length) return []
  const out: Array<{ card: ResourceCard; reason: string; ageLabel: string; tip: string }> = []
  const maxPool = Math.min(candidates.length, 30)
  const pool = candidates.slice(0, maxPool)
  const take = Math.min(count, pool.length)
  const startIdx = (offset * take) % pool.length
  for (let i = 0; i < take; i++) {
    const item = pool[(startIdx + i) % pool.length]
    out.push({ card: item.card, reason: item.reason, ageLabel: item.ageLabel, tip: item.tip })
  }
  return out
}
