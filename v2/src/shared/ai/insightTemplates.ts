/**
 * V4.9.0 · AI 洞察报告模板的**用户自定义层**。
 *
 * 为什么要单独一个模块，而不是把模板塞进 `insightArchive.ts`：
 *  - `insightArchive` 只管「报告写进哪张卡」，是归档语义；模板管「报告长什么样」，是写作语义。
 *    两者唯一的接口是 `templateVersion` —— 归档时盖章，模板改版时 +1，历史报告按生成时的结构阅读。
 *  - 模板存**独立键**（`K.AI_INSIGHT_TEMPLATES`），不进 AppData：
 *    ① 不随导出包外发、不进云同步合并环 —— 模板是本机的写作偏好，跨端各改一份后
 *       「同一份历史报告按哪版模板读」就没有唯一口径了；
 *    ② 与 AI 密钥同侧但不共用键，模板里没有凭证，不该被「AI 配置」的读取路径顺带拖进来。
 *
 * ★三段必含为什么钉死：`scope-conclusion` / `next-steps` / `sources-gaps`。
 *  - 前两段是「结论 → 可执行动作」，缺了报告就退化成摘要墙；
 *  - `sources-gaps` 是**可核实性**的底线 —— AI 报告最容易被当成事实直接引用，
 *    没有出处与缺口段，用户无从判断哪句是查过的、哪句是模型推断的。
 *  所以「恢复默认」与编辑器的删除动作都保留这三段（编辑器里它们标为必含，不可删）。
 */
import { K } from '@/shared/storage/keys'
import type { AiInsightCard } from '@/shared/models'

export type InsightReportType = AiInsightCard['reportType']

/** 模板章节：key 是稳定标识（历史报告按 key 对齐），title/prompt 是给人看、给模型看的 */
export interface InsightTemplateSection {
  key: string
  title: string
  /** 投喂给模型的本段写作要求；用户可改 */
  prompt: string
  /** 必含段不可删（见文件头「三段必含为什么钉死」） */
  required: boolean
  /**
   * 排序字段（硬性规则 4：拖拽排序必须回写源数组的排序字段，不许在渲染 computed 里原地 sort）。
   * 为什么它必须存在：章节顺序是模板的一部分，会随模板一起落盘；
   * 只靠数组下标的话，「读盘时 order 与数组顺序不一致」这种错位用户永远查不出来。
   */
  order: number
}

export interface InsightTemplate {
  reportType: InsightReportType
  /** 模板版本号：模板内容一变就 +1（bumpTemplateVersion），归档时写进卡片的 templateVersion */
  version: number
  /** 标题格式串；`{scope}` 会被替换成归档时的 scopeLabel，`{date}` 替换成当天 */
  titleFormat: string
  sections: InsightTemplateSection[]
  /** 追加给模型的额外问题（最多 8 条，避免把一次请求的投料撑爆） */
  extraQuestions: string[]
}

/** 额外问题条数上限：超了截断，别默默吃掉用户写的字（directive.ts 的 DIRECTIVE_CAP 同款口径） */
export const EXTRA_QUESTIONS_CAP = 8
/** 单条额外问题字数上限 */
export const EXTRA_QUESTION_LEN_CAP = 120
/** 章节数上限：模板是给人读的结构，20 段以上已经没人会读完 */
export const SECTIONS_CAP = 20

/** 报告类型的人读名（编辑器分栏与回执共用） */
export const REPORT_TYPE_LABEL: Record<InsightReportType, string> = {
  'resource-weekly': '资源周报',
  'profile-insight': '画像洞察',
  'project-diagnose': '项目诊断',
  'daily-battle': '每日战报',
}

export const INSIGHT_REPORT_TYPES: InsightReportType[] = [
  'resource-weekly', 'profile-insight', 'project-diagnose', 'daily-battle',
]

/** 三段必含的 key（编辑器据此禁用删除；恢复默认时据此校验） */
export const REQUIRED_SECTION_KEYS = ['scope-conclusion', 'next-steps', 'sources-gaps'] as const

/**
 * 四种报告类型的默认模板。
 *
 * 为什么每种都给一份而不是共用一份：四种报告的**分析对象**根本不同
 * （一周的资源流入 / 一个人长期的卡池结构 / 一个项目的推进阻塞 / 一天的完成情况），
 * 共用一份模板只会让「下一步」这一段在四种场景里说的是同一套空话。
 * 三段必含一致，但 prompt 按场景给了不同侧重。
 */
export function defaultInsightTemplates(): InsightTemplate[] {
  return [
    {
      reportType: 'resource-weekly',
      version: 1,
      titleFormat: '资源周报 · {scope}',
      sections: [
        { key: 'scope-conclusion', title: '范围与结论', prompt: '先写清本周纳入统计的范围（时间区间、卡池口径），再给一句话结论：本周资源流入与调出的整体走势是什么。', required: true, order: 0 },
        { key: 'next-steps', title: '下一步', prompt: '给 2~3 条本周可执行动作，每条指明落在哪类卡或哪个项目上；不要写「继续关注」这类无法执行的话。', required: true, order: 1 },
        { key: 'sources-gaps', title: '来源与缺口', prompt: '列出本结论依据了哪些卡（标题即可）与哪些没读到原文；明确标注哪些判断是推断而非查证。', required: true, order: 2 },
      ],
      extraQuestions: [],
    },
    {
      reportType: 'profile-insight',
      version: 1,
      titleFormat: '画像洞察 · {date}',
      sections: [
        { key: 'scope-conclusion', title: '范围与结论', prompt: '说明本次画像覆盖了哪些卡型与多长区间，再给一句话结论：当前卡池结构最显著的特征是什么。', required: true, order: 0 },
        { key: 'next-steps', title: '下一步', prompt: '针对结构性问题（如某类卡只进不出、标签扎堆、好奇心长期搁置）给 2~3 条调整动作。', required: true, order: 1 },
        { key: 'sources-gaps', title: '来源与缺口', prompt: '写清哪些判断有卡面数据支撑、哪些靠推断；数据不足的维度要点名，不要用趋势词含糊带过。', required: true, order: 2 },
      ],
      extraQuestions: [],
    },
    {
      reportType: 'project-diagnose',
      version: 1,
      titleFormat: '项目诊断 · {scope}',
      sections: [
        { key: 'scope-conclusion', title: '范围与结论', prompt: '先写清诊断的项目、指标与时间窗，再给一句话结论：项目当前最关键的阻塞在哪一层。', required: true, order: 0 },
        { key: 'next-steps', title: '下一步', prompt: '给 2~3 条能直接落成任务卡的动作，指明挂在哪个指标下；不要越级替用户改愿景或战略目标。', required: true, order: 1 },
        { key: 'sources-gaps', title: '来源与缺口', prompt: '列出依据的项目/指标/任务与缺失的部分（如某指标无任务承接）；区分查证与推断。', required: true, order: 2 },
      ],
      extraQuestions: [],
    },
    {
      reportType: 'daily-battle',
      version: 1,
      titleFormat: '每日战报 · {date}',
      sections: [
        { key: 'scope-conclusion', title: '范围与结论', prompt: '写清今日纳入的任务/选题范围，再给一句话结论：今天的推进是顺还是卡住了，卡在哪。', required: true, order: 0 },
        { key: 'next-steps', title: '下一步', prompt: '给明天最优先的 1~3 件事，说明为什么是它们（依据今天的完成与未完成）。', required: true, order: 1 },
        { key: 'sources-gaps', title: '来源与缺口', prompt: '列出依据了哪些卡；今天没动但计划内的事项要点名，避免战报只报喜。', required: true, order: 2 },
      ],
      extraQuestions: [],
    },
  ]
}

/** 独立存储键（经 K 引用——R159：src 内裸 zy_* 字面量即红） */
export const INSIGHT_TEMPLATES_KEY = K.AI_INSIGHT_TEMPLATES

function storage(): chrome.storage.StorageArea | null {
  return typeof chrome !== 'undefined' && chrome.storage?.local ? chrome.storage.local : null
}

/** 读到的模板做一次形状清洗：坏形状静默回落到默认（零迁移，不因一条脏数据让整个设置页崩） */
function sanitizeRow(raw: unknown, fallback: InsightTemplate): InsightTemplate {
  if (!raw || typeof raw !== 'object') return cloneTemplate(fallback)
  const row = raw as Partial<InsightTemplate>
  const sections = Array.isArray(row.sections)
    ? row.sections
        .filter((s): s is InsightTemplateSection => !!s && typeof s === 'object' && typeof (s as InsightTemplateSection).key === 'string')
        .map(s => ({
          key: String(s.key),
          title: String(s.title || s.key),
          prompt: String(s.prompt || ''),
          required: s.required === true,
          /* 排序以落盘的 order 字段为准（而不是数组下标）：字段是排序真源，
             数组顺序只是存储形态；下标为准的话，一次手工改 JSON 就能让两套顺序永久错位。 */
          order: Number.isFinite(s.order) ? Number(s.order) : 0,
        }))
    : []
  /* 三段必含缺失即补回（而不是整体回落默认）——用户可能只是手滑删错了工具，
     把他的自定义章节一起丢掉比补回三段更糟。 */
  const merged = [...sections]
  for (const key of REQUIRED_SECTION_KEYS) {
    if (!merged.some(s => s.key === key)) {
      const base = fallback.sections.find(s => s.key === key)!
      merged.push({ ...base })
    }
  }
  /* 读盘即归一：按 order 稳定排序后重排 0..n-1，保证源数组顺序与排序字段永远一致 */
  const ordered = normalizeSectionOrder(merged)
  return {
    reportType: fallback.reportType,
    version: Number.isFinite(row.version) && (row.version as number) > 0 ? Math.floor(row.version as number) : fallback.version,
    titleFormat: typeof row.titleFormat === 'string' && row.titleFormat.trim() ? row.titleFormat : fallback.titleFormat,
    sections: ordered.slice(0, SECTIONS_CAP),
    extraQuestions: Array.isArray(row.extraQuestions)
      ? row.extraQuestions.map(q => String(q || '').trim()).filter(Boolean).slice(0, EXTRA_QUESTIONS_CAP)
      : [],
  }
}

/**
 * 按 order 排序并把 0..n-1 回写到每个章节（返回**新数组**，不改入参的数组身份）。
 *
 * ★硬性规则 4：排序必须回写排序字段。这里是唯一一处「重排」的入口 ——
 * 编辑器拖拽后调它、读盘清洗也调它，两条路径共用同一套回写口径，
 * 就不会出现「拖拽写了 order、读盘又按数组下标重排」这种互相打架。
 */
export function normalizeSectionOrder(sections: InsightTemplateSection[]): InsightTemplateSection[] {
  const rows = [...sections].sort((a, b) => a.order - b.order)
  rows.forEach((s, i) => { s.order = i })
  return rows
}

function cloneTemplate(t: InsightTemplate): InsightTemplate {
  return {
    ...t,
    sections: t.sections.map(s => ({ ...s })),
    extraQuestions: [...t.extraQuestions],
  }
}

/** 模块级缓存：设置页改完即刻生效，洞察宿主生成时读到的就是这一份 */
let cache: InsightTemplate[] | null = null
let loading: Promise<InsightTemplate[]> | null = null

/**
 * 载入模板（首次读盘，之后走缓存）。
 *
 * 为什么缓存而不是每次读盘：模板是低频改动的配置，而生成报告是用户主动触发的动作；
 * 每次生成都读一遍 chrome.storage 会给「点一下就出报告」加一段不可见的延迟。
 * 写（saveInsightTemplates）会同步刷新缓存，所以不存在「改了不生效」。
 */
export async function loadInsightTemplates(): Promise<InsightTemplate[]> {
  if (cache) return cache
  if (loading) return loading
  loading = (async () => {
    const defaults = defaultInsightTemplates()
    const cs = storage()
    if (!cs) return (cache = defaults)
    try {
      const res = await cs.get(INSIGHT_TEMPLATES_KEY)
      const stored = res?.[INSIGHT_TEMPLATES_KEY]
      if (!Array.isArray(stored) || !stored.length) return (cache = defaults)
      /* 按 reportType 对齐：存储里缺哪种类型就用哪种默认补齐，
         这样后加的报告类型不会因为老模板表里没有而拿不到模板。 */
      const out = defaults.map(fallback => {
        const hit = stored.find((row: unknown) => !!row && (row as InsightTemplate).reportType === fallback.reportType)
        return hit ? sanitizeRow(hit, fallback) : cloneTemplate(fallback)
      })
      return (cache = out)
    } catch {
      /* 读不到按默认值（本机工具，静默回落），且不缓存死 —— 下次调用还会重试 */
      return defaults
    } finally {
      loading = null
    }
  })()
  return loading
}

/** 落盘并刷新缓存；失败静默（配额满等异常由调用方的 toast 统一提示） */
export async function saveInsightTemplates(list: InsightTemplate[]): Promise<void> {
  const next = list.map(cloneTemplate)
  cache = next
  const cs = storage()
  if (!cs) return
  try {
    await cs.set({ [INSIGHT_TEMPLATES_KEY]: JSON.parse(JSON.stringify(next)) })
  } catch { /* 满盘等异常静默；缓存已更新，本次会话内仍然生效 */ }
}

/** 同步取当前生效模板（缓存已就绪时用；未载入过则返回默认 —— 生成侧不需要等读盘） */
export function insightTemplatesSync(): InsightTemplate[] {
  return cache || defaultInsightTemplates()
}

/** 取某报告类型当前生效的模板 */
export function templateFor(reportType: InsightReportType): InsightTemplate {
  const list = insightTemplatesSync()
  return list.find(t => t.reportType === reportType) || cloneTemplate(
    defaultInsightTemplates().find(t => t.reportType === reportType)!
  )
}

/**
 * V4.9.2 · 把模板章节变成**模型可执行的逐段任务书**。
 *
 * 为什么不再只投「各段写作要求」：那样模型拿到的是一串没有边界的句子，只能写成一大段，
 * 落卡时再由宿主硬拆成三段 —— 用户自定义的第 4、5 段永远没有正文（此前 `sectionBody`
 * 里没有的 key 被 `.filter` 静默丢掉）。现在 key / 标题 / 要求三件套一起给，
 * 并要求按 key 回填，自定义章节才有内容可落。
 */
export function sectionPromptBlock(tpl: InsightTemplate): string {
  const rows = tpl.sections.slice().sort((a, b) => a.order - b.order)
  return [
    '请严格按下列章节逐段撰写，一章不漏、顺序不变；每段 80—160 字，写不满也要给出一句判断：',
    ...rows.map(section => `- key=${section.key}｜${section.title}：${section.prompt || section.title}`),
    '输出 JSON：{"sections":[{"key":"上面给出的 key","body":"该章正文"}]}。只输出 JSON，不要 Markdown。',
  ].join('\n')
}

/**
 * 解析模型回填的章节正文。只做形状清洗，不补内容 —— 缺失段由宿主按自己的兜底口径补，
 * 这样「模型漏写」在报告里可见，而不是被伪装成模型写过的段落。
 */
export function sectionBodiesFrom(raw: unknown, tpl: InsightTemplate): Record<string, string> {
  const allowed = new Set(tpl.sections.map(section => section.key))
  const out: Record<string, string> = {}
  const rows = (raw as { sections?: unknown } | null)?.sections
  if (!Array.isArray(rows)) return out
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const key = String((row as { key?: unknown }).key || '').trim()
    if (!allowed.has(key)) continue
    const body = String((row as { body?: unknown }).body || '').replace(/\s+/g, ' ').trim()
    if (body) out[key] = body
  }
  return out
}

/**
 * 模板改版：版本 +1 并落盘，返回更新后的全表。
 *
 * 为什么必须 +1 而不是沿用：归档时 `templateVersion` 会写进卡片，
 * 历史报告按**生成时**的版本阅读。版本不动的话，用户改了章节结构后老报告与新报告
 * 会被当成同一版结构，读的时候对不上 —— 这是「改了模板，历史报告怎么读」的唯一凭据。
 *
 * 做成 async（读缓存 → 改 → 存）：调用方只需要说「哪个类型改了」，
 * 不用自己维护一份列表再手动存 —— 少一条「改了没存」的路径。
 */
export async function bumpTemplateVersion(reportType: InsightReportType): Promise<InsightTemplate[]> {
  const list = await loadInsightTemplates()
  const next = list.map(t => t.reportType === reportType ? { ...t, version: t.version + 1 } : t)
  await saveInsightTemplates(next)
  return next
}

/**
 * 某报告类型恢复默认并落盘。
 *
 * 版本号取「当前版本 +1」而不是回落到默认的 1：版本只增不减，
 * 否则恢复默认后生成的新报告会与更早的历史报告撞上同一个 templateVersion，
 * 「按版本读历史报告」这条约定当场失效。
 */
export async function resetTemplateToDefault(reportType: InsightReportType): Promise<InsightTemplate[]> {
  const list = await loadInsightTemplates()
  const base = defaultInsightTemplates().find(t => t.reportType === reportType)!
  const next = list.map(t => t.reportType === reportType
    ? { ...cloneTemplate(base), version: t.version + 1 }
    : t)
  await saveInsightTemplates(next)
  return next
}
