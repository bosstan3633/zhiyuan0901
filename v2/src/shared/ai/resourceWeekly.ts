/**
 * V4.9.2 · 资源周报（`resource-weekly`）生成入口。
 *
 * 为什么单独一个工厂：`resource-weekly` 此前只有模板与卡池筛选项，**没有任何触发点** ——
 * 用户在设置里能编辑它的章节，却永远生成不出一张这样的卡。四类报告里唯独它缺席。
 *
 * 分析对象与另外三种不同：这里只读**本周新采集的资源卡**（`workspaceId = CURATION_WS_ID`），
 * 不是全库画像、不是单个项目、也不是某一天的操作。所以事实清单也只给资源维度：
 * 流入量 / 复用次数 / 标签分布 / 打开次数 top。
 *
 * 取证纪律沿用 `linkFetch`：仅 http(s)、10s 超时、会话缓存、失败降级为 note 不阻断；
 * 最多读 12 张（与画像洞察同口径），读到的正文随 prompt 投喂，读不到的在缺口段如实点名。
 *
 * 落点：`archiveInsight` → 独立 AI 洞察卡池（不混进资源卡，避免污染采集量读数）。
 */
import type { AppData, ResourceCard } from '@/shared/models'
import { CURATION_WS_ID } from '@/shared/models'
import { dateKey, weekStartKey } from '@/shared/utils'
import { toOpenableRawLink } from '@/shared/utils/link'
import { useConfirm } from '@/shared/components/confirm'
import type { AiJob, AiRow } from './job'

export interface ResourceWeeklyCtx {
  d: AppData
  persist: () => void
}

/** 取证上限：与画像洞察一致，避免一次请求把 30 张卡的正文全塞进上下文 */
const MAX_SOURCES = 12

function tsOf(card: ResourceCard): number {
  return card.importedAt || card.createdAt || 0
}

function directionLines(d: AppData): string[] {
  const compass = d.compass
  if (!compass) return ['方向树：暂未配置']
  const rows = [`愿景：${compass.vision?.content || '未填写'}`, `使命：${compass.mission?.content || '未填写'}`]
  for (const direction of (compass.directions || []).slice(0, 4)) {
    const projects = (direction.projects || []).slice(0, 3).map(project => project.name).join('、')
    rows.push(`战略目标：${direction.name}${projects ? `；项目：${projects}` : ''}`)
  }
  return rows
}

export function buildResourceWeeklyJob(ctx: ResourceWeeklyCtx): AiJob {
  const { d } = ctx
  const today = dateKey()
  const weekStart = weekStartKey(today)
  const startTs = new Date(`${weekStart}T00:00:00`).getTime()

  const pool = (d.resources || [])
    .filter(card => !card.deletedAt && card.workspaceId === CURATION_WS_ID)
    .filter(card => tsOf(card) >= startTs)
    .slice()
    .sort((a, b) => tsOf(b) - tsOf(a))

  /* 出处只存字符串快照（标题 + 安全链接 + status），不持任何池卡 id —— 卡间零挂载红线。 */
  const sources: Array<{ title: string; url?: string; status: 'ok' | 'partial' | 'failed'; note?: string }> =
    pool.slice(0, MAX_SOURCES).map(card => {
      const url = toOpenableRawLink(card.link)
      return {
        title: card.title || '（无标题资源）',
        ...(url ? { url } : {}),
        status: url ? 'ok' as const : 'partial' as const,
        ...(url ? {} : { note: '无可打开链接，仅取标题' }),
      }
    })

  const tagCount = new Map<string, number>()
  for (const card of pool) for (const tag of card.tags || []) tagCount.set(tag, (tagCount.get(tag) || 0) + 1)
  const topTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  const topOpened = pool.slice().sort((a, b) => (b.callCount || 0) - (a.callCount || 0)).slice(0, 8)
  const reusable = pool.filter(card => (card.callCount || 0) > 0).length

  const facts = [
    `本周（${weekStart} 起）新采集资源卡 ${pool.length} 张`,
    `其中被打开过 ${reusable} 张；打开次数合计 ${pool.reduce((n, card) => n + (card.callCount || 0), 0)} 次`,
    `标签分布：${topTags.length ? topTags.map(([tag, count]) => `${tag} ${count}`).join(' / ') : '暂无标签'}`,
    `打开次数 Top：${topOpened.length ? topOpened.map(card => `${card.title || '（无标题）'} ${card.callCount || 0}`).join(' / ') : '暂无'}`,
  ]

  const empty = pool.length === 0

  return {
    key: 'resource-weekly',
    title: `资源周报 · ${weekStart}`,
    subject: `📚 本周资源 · ${weekStart} 起`,
    hint: '只读本周新采集的资源卡与可打开链接正文；报告自动归档到「AI 洞察卡」，不写任何既有卡片。',
    promptScope: 'insight:weekly',
    promptObject: weekStart,
    promptObjectLabel: `资源周报 ${weekStart}`,
    build: () => ({ messages: [], jsonMode: true }),
    parse: () => [],
    run: async ({ signal }) => {
      const [llm, templates, archive, linkFetch, cfgMod] = await Promise.all([
        import('./llm'),
        import('./insightTemplates'),
        import('./insightArchive'),
        import('./linkFetch'),
        import('./config'),
      ])
      await cfgMod.loadAiConfig()
      const tpl = templates.templateFor('resource-weekly')
      const sectionBlock = templates.sectionPromptBlock(tpl)

      /* 只读有链接的前 12 张；失败只记缺口，不阻断生成。 */
      const targets = sources.filter(row => row.url)
      const reads = await Promise.all(targets.map(async row => ({ row, hit: await linkFetch.fetchLinkText(row.url!) })))
      const digests: string[] = []
      let linkRead = 0
      let linkFailed = 0
      for (const { row, hit } of reads) {
        if (hit.text) {
          linkRead += 1
          digests.push(`【${row.title}】${hit.text.slice(0, 600)}`)
        } else {
          linkFailed += 1
        }
      }

      const raw = await llm.chat({
        messages: [
          {
            role: 'system',
            content: [
              '你是一名严谨、克制的中文知识管理分析师。只根据给定的本周资源事实与已读正文分析，不编造数字与功能；读不到正文时明确说明。',
              '不要标题、不要 Markdown、不要客套话。',
              sectionBlock,
            ].join('\n'),
          },
          {
            role: 'user',
            content: [
              `观察范围：${weekStart} 至 ${today} 新采集的资源卡`,
              cfgMod.aiConfig.value.aboutMe ? `用户自述：${cfgMod.aiConfig.value.aboutMe}` : '',
              '方向树上下文（六层：愿景 / 使命 / 战略目标 / 项目 / 成功指标 / 任务）：',
              ...directionLines(d).map(line => `- ${line}`),
              '本周资源事实：',
              ...facts.map(line => `- ${line}`),
              ...(digests.length ? [`已读取的资源卡正文（${linkRead} 张，失败 ${linkFailed} 张）：`, ...digests] : []),
              ...(tpl.extraQuestions.length ? ['用户追加的问题（逐条回答）：', ...tpl.extraQuestions.map(line => `- ${line}`)] : []),
            ].filter(Boolean).join('\n'),
          },
        ],
        jsonMode: true,
        maxTokens: 1400,
        temperature: 0.35,
        signal,
      })

      const modelBodies = templates.sectionBodiesFrom(llm.extractJson<unknown>(raw), tpl)
      const sectionKeys = tpl.sections.slice().sort((a, b) => a.order - b.order).map(section => section.key)
      const sectionTitle: Record<string, string> = {}
      for (const section of tpl.sections) sectionTitle[section.key] = section.title

      const sourcesBody = [
        `取证 ${sources.length} 张卡（已读链接 ${linkRead} · 仅标题 ${sources.filter(row => row.status === 'partial').length} · 失败 ${linkFailed}）`,
        '事实依据：',
        ...facts.map(line => `- ${line}`),
        empty ? '本周没有新采集的资源卡，本报告只能给出空池判断。' : '',
      ].filter(Boolean).join('\n')

      const sectionBody: Record<string, string> = {}
      for (const key of sectionKeys) {
        if (key === 'sources-gaps') {
          sectionBody[key] = [modelBodies[key], sourcesBody].filter(Boolean).join('\n\n')
        } else {
          sectionBody[key] = modelBodies[key]
            || '模型本次未单独产出这一段。可重新生成一次，或按「范围与结论」自行判断。'
        }
      }

      const summary = String(modelBodies['scope-conclusion'] || '').trim()
        || Object.values(modelBodies)[0]
        || (empty ? '本周没有新采集的资源卡。' : raw.replace(/\s+/g, ' ').trim())

      const payload = {
        reportType: 'resource-weekly' as const,
        scopeKey: `week:${weekStart}`,
        scopeLabel: `${weekStart} 至 ${today}`,
        title: (tpl.titleFormat || '资源周报 · {scope}')
          .replace('{scope}', `${weekStart} 起`)
          .replace('{date}', today)
          .slice(0, 80),
        summary,
        sections: sectionKeys.map(key => ({ key, title: sectionTitle[key] || key, body: sectionBody[key] })),
        sources,
        coverage: {
          expected: sources.length,
          read: sources.filter(row => row.status === 'ok').length,
          partial: sources.filter(row => row.status === 'partial').length,
          failed: 0,
        },
        templateVersion: tpl.version,
      }

      const archiveCtx = { d, persist: ctx.persist }
      const result = archive.archiveInsight(archiveCtx, payload)
      let receipt = result.receipt
      if (result.needsRestore) {
        const ok = await useConfirm({
          title: '恢复并更新洞察卡',
          message: `${result.receipt}\n恢复后会把回收站里的那张卡更新为本次报告。`,
          confirmText: '恢复并更新',
          cancelText: '暂不恢复',
          danger: false,
        })
        receipt = ok
          ? archive.restoreAndUpdateInsight(archiveCtx, result.cardId, payload).receipt
          : '已保留在回收站，本次周报未归档（可稍后在卡片池恢复）。'
      }

      const rows: AiRow[] = [{
        key: 'archive', badge: '归档', badgeType: 'ok', main: receipt, advisory: true,
      }]
      for (const key of sectionKeys) {
        rows.push({
          key: `section:${key}`,
          badge: sectionTitle[key] || key,
          main: sectionBody[key],
          advisory: true,
        })
      }
      return rows
    },
  }
}
