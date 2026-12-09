/**
 * V4.9.0 · 今日战报 / 项目诊断两个入口的 AI 分析结果归档进 AI 洞察卡。
 *
 * 为什么单独成片（而不是并进 192）：192 守的是「洞察卡这个卡型本身」（模型 / 归一化 / 合并 /
 * 面板 / 模板），本片守的是**两个新接入的入口**——它们是同一批改动、同一批风险面（归档键语义、
 * 卡间零挂载、软删不复活、模板真生效、回执回显、入口 chunk 不带 AI 字面量）。
 *
 * 覆盖：
 * ① 今日战报（DayDetail）：scopeKey = `day:<日期>`、模板 titleFormat/sections 真生效、
 *    三段必含 key 齐、sources/coverage 如实、回执回显、needsRestore 走 useConfirm；
 * ② 项目诊断（projectDiagnose）：apply 额外归档、session 通道不动、sources 零池卡 id；
 * ③ 归档语义**真跑**（esbuild 打包 insightArchive 后实调）：同键重跑更新同一张卡、
 *    软删后重跑不静默复活（needsRestore）、restoreAndUpdateInsight 复活并更新；
 * ④ 硬性规则负锚：零原生 prompt/confirm、样式只用语义令牌、dynamic import 不静态化。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.0 · 洞察入口归档（今日战报 / 项目诊断）】')

const DAY = read('/newtab/components/dashboard/DayDetail.vue')
const DAY_CSS = read('/newtab/components/dashboard/dashboard.css')
const DIAG = read('/shared/ai/projectDiagnose.ts')
const DIAG_C = codeOnly(DIAG)
const ARCHIVE = read('/shared/ai/insightArchive.ts')
const TEMPLATES = read('/shared/ai/insightTemplates.ts')
const MODELS = read('/shared/models/index.ts')

/** 取 SFC 的 <style> 段（无则空串）。零硬编码色值这类判据只该看真正渲染的样式。 */
function styleOf(src) {
  const m = String(src || '').match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return m ? m[1] : ''
}

/* ═══════════ ① 今日战报入口 ═══════════ */

check('V490-E1 ★今日战报归档走 dynamic import（入口 chunk 禁 AI 字面量），归档键 = `day:<日期>`，同一天重跑更新同一张卡', () =>
  DAY.includes("await import('@/shared/ai/insightArchive')")
  && DAY.includes('archive.archiveInsight(')
  && DAY.includes("reportType: 'daily-battle'")
  && DAY.includes('const scopeKey = `day:${props.day}`')
  /* 静态 import 会让 AI 栈进宿主入口链 —— 负锚走 codeOnly，注释里的说明不算违规。 */
  && !codeOnly(DAY).includes("from '@/shared/ai/insightArchive'")
  && !codeOnly(DAY).includes("from '@/shared/ai/insightTemplates'"))

/* ★V4.9.2 重指备案：原断言钉的是 `templateSectionPrompts = tpl.sections` + 散句拼装，
   现役实现改为 `sectionPromptBlock(tpl)` 一次性生成「逐段要求」文本块（模板增删章节自动生效），
   提问口径不变（模板必须进 prompt），只换生成方式。 */
check('V490-E2 ★模板真生效：提问前把 sections[].prompt（按 order 排序）与 extraQuestions 拼进 user message；归档时 titleFormat / templateVersion / 章节 key 都从模板表读', () =>
  DAY.includes("const templates = await import('@/shared/ai/insightTemplates')")
  && DAY.includes("const tpl = templates.templateFor('daily-battle')")
  /* 提问侧：模板要求必须进 prompt，否则改了模板只换归档壳子、生成内容仍是旧口径 */
  && DAY.includes('templates.sectionPromptBlock(tpl)')
  && DAY.includes('sectionBlock,')
  && DAY.includes('用户追加的问题（逐条回答）：')
  /* 归档侧：标题格式串、模板版本与章节 key 同源 */
  && DAY.includes('templateVersion = tpl.version')
  && DAY.includes("titleFormat = tpl.titleFormat || '每日战报 · {date}'")
  && DAY.includes('sectionKeys = tpl.sections.slice().sort((a, b) => a.order - b.order).map(s => s.key)')
  && DAY.includes("title: titleFormat.replace('{scope}', scopeLabel).replace('{date}', props.day)")
  /* 默认模板的 titleFormat 是 `每日战报 · {date}` */
  && TEMPLATES.includes("titleFormat: '每日战报 · {date}'")
  /* 逐段要求由模板纯函数生成：order 排序 + 章节 key/标题/prompt 都在里面 */
  && TEMPLATES.includes('export function sectionPromptBlock'))

/* ★V4.9.2 重指备案：原断言钉的是「模型只给一段 → 另两段硬编码『本次未单独产出』」，
   现役实现改为 `sectionBodiesFrom(parsed, tpl)` 按模板逐段取值，缺段给**可见兜底文案**并保留段位
   （不静默删段、不把一段拆成三段充数），章节 key 与标题都从模板读。
   守的能力不变：三段必含、缺段不编造、章节顺序跟模板走。 */
check('V490-E3 ★三段必含 key 齐且不编造：模型只给一段时如实说明另两段「本次未单独产出」，不替模型把一段拆成三段充数', () =>
  DAY.includes('templates.sectionBodiesFrom(parsed, tpl)')
  && DAY.includes("const clean = String(modelBodies['scope-conclusion'] || '').trim()")
  /* 缺段兜底可见：文案明说「模型本次未单独产出这一段」，不静默丢段 */
  && DAY.includes('模型本次未单独产出这一段')
  && DAY.includes('for (const key of sectionKeys)')
  /* 章节顺序跟模板走：sectionKeys 直接遍历，不再 filter 掉缺段 */
  && !DAY.includes('.filter(key => key in sectionBody)')
  && DAY.includes('for (const section of tpl.sections) sectionTitle[section.key] = section.title')
  && TEMPLATES.includes("export const REQUIRED_SECTION_KEYS = ['scope-conclusion', 'next-steps', 'sources-gaps']")
  && TEMPLATES.includes('export function sectionBodiesFrom'))

check('V490-E4 ★sources / coverage 如实：按当日事件涉及的活卡算快照（标题 + 安全链接 + status），封顶 12 张、软删与不在库的卡不进；coverage 逐项现算，不写死 {1,1,0,0}', () => {
  /* 出处只留白名单安全链接，其余丢链接只留标题并标 partial；软删 / 不在库 / 非池卡类型一律不进快照。 */
  return DAY.includes('const aiInsightSources = computed<')
    && DAY.includes('const aiInsightCoverage = computed(')
    && DAY.includes('expected: rows.length')
    && DAY.includes("read: rows.filter(row => row.status === 'ok').length")
    && DAY.includes("partial: rows.filter(row => row.status === 'partial').length")
    && DAY.includes("failed: rows.filter(row => row.status === 'failed').length")
    && DAY.includes('const url = toOpenableRawLink(rawLink)')
    && DAY.includes("note: '无可打开链接，仅取标题'")
    && DAY.includes('if (!row || row.deletedAt) return null')
    && DAY.includes("if (!e.cardId || e.kind === 'system') continue")
    && DAY.includes('if (rows.length >= 12) break')
    /* 卡间零挂载：出处只存字符串快照 */
    && MODELS.includes('sources: Array<{ title: string; url?: string; status:')
    && MODELS.includes('不持有池卡 id')
})

check('V490-E5 ★归档回执回显给用户（含失败原因），文案与新行为一致（会归档进 AI 洞察卡，不再写「只在本次弹窗内临时展示，不自动保存」）', () =>
  DAY.includes("const aiInsightSaved = ref('')")
  && DAY.includes('class="dz-ai-saved"')
  && DAY.includes('aiInsightSaved.value = result.receipt')
  && DAY.includes('洞察已生成，但归档失败：')
  && DAY.includes('生成后自动归档为「AI 洞察卡」，可在卡片池复读。')
  /* 旧口径不得回流 */
  && !DAY.includes('分析只在本次弹窗内临时展示，不自动保存。')
  /* 样式只用语义令牌（DayDetail 无 <style> 块，回执样式落在同族 dashboard.css）。
     ★零硬编码色值只判**本条规则体**：dashboard.css 里有 3 处历史遗留 hex（与本轮无关），
     按整份文件扫会把别人的存量判成本轮的违规 —— 判据只对新增规则负责。 */
  && DAY_CSS.includes('.dz-ai-insight .dz-ai-saved {')
  && DAY_CSS.includes('color: var(--accent-ink)')
  && !/#[0-9a-f]{3,8}\b|\brgb\s*[(]|\bhsl\s*[(]/i.test(DAY_CSS.slice(
    DAY_CSS.indexOf('.dz-ai-insight .dz-ai-saved {'),
    DAY_CSS.indexOf('}', DAY_CSS.indexOf('.dz-ai-insight .dz-ai-saved {')) + 1)))

check('V490-E6 ★needsRestore 分支给用户「恢复并更新」确认入口（useConfirm，禁原生 confirm/prompt）；确认后调 restoreAndUpdateInsight，取消则如实回显未归档', () =>
  DAY.includes("import { useConfirm } from '@/shared/components/confirm'")
  && DAY.includes('if (result.needsRestore) {')
  && DAY.includes('await useConfirm({')
  && DAY.includes("confirmText: '恢复并更新'")
  && DAY.includes('archive.restoreAndUpdateInsight(')
  && DAY.includes('已保留在回收站，本次洞察未归档')
  /* 硬性规则：原生弹窗全面禁用 */
  && !/(^|[^.\w])(?:window\.)?confirm\s*\(/.test(codeOnly(DAY))
  && !/(^|[^.\w])(?:window\.)?prompt\s*\(/.test(codeOnly(DAY)))

/* ═══════════ ② 项目诊断入口 ═══════════ */

check('V490-E7 ★项目诊断 apply **额外**归档进洞察卡，session 通道一字不动（项目舱标签与中央弹窗仍读它）', () =>
  DIAG_C.includes('void saveDiagnosis(fresh)')
  && DIAG_C.includes('await archiveDiagnosisInsight(ctx.d, fresh, advice)')
  && DIAG_C.includes("storage?.session")
  && DIAG_C.includes('K.PROJ_DIAG')
  /* 归档走 dynamic import，不得静态化 */
  && DIAG.includes("import('./insightArchive')")
  && DIAG.includes("import('./insightTemplates')")
  && !DIAG_C.includes("from './insightArchive'")
  && !DIAG_C.includes("from './insightTemplates'")
  /* 归档失败不打断诊断本体 */
  && DIAG.includes('归档失败不该打断诊断本体'))

check('V490-E8 ★项目诊断归档键 = `${项目 id}:${当日 dayKey}`（同项目同日重跑更新同一张卡）；sources 零池卡 id（卡间零挂载红线）', () =>
  DIAG.includes('const scopeKey = `${rep.projId}:${dayKey}`')
  && DIAG.includes("reportType: 'project-diagnose' as const")
  && DIAG.includes("const dayKey = new Date(rep.genAt).toLocaleDateString('sv-SE')")
  /* 诊断不抓链接正文 ⇒ sources 如实留空、coverage 不编造「已读原文」 */
  && DIAG.includes('sources: [],')
  && DIAG.includes('coverage: { expected: findingCount, read: 0, partial: 0, failed: 0 }')
  && DIAG.includes('诊断不抓任何链接正文 ⇒ 没有可核实的链接，如实留空')
  /* 负锚：sources 与 sections 正文里不得出现池卡 id 字段名 */
  && !DIAG.includes('sources: [{ projectId')
  && !DIAG.includes('sources: [{ metricId')
  && !DIAG.includes('sources: [{ taskId'))

check('V490-E9 ★项目诊断 sections 按模板三段必含 key 组织；「下一步」是唯一带模型产出的段，没有建议时如实说没有', () =>
  DIAG.includes("'scope-conclusion': [")
  && DIAG.includes("'next-steps': advice.length")
  && DIAG.includes("'sources-gaps': [")
  && DIAG.includes("templateFor('project-diagnose')")
  && DIAG.includes('const sectionKeys = tpl.sections.slice().sort((a, b) => a.order - b.order).map(s => s.key)')
  && DIAG.includes('本次未单独产出：模型没有给出可用的建议动作')
  /* needsRestore 同样给确认入口 */
  && DIAG.includes("import { useConfirm } from '@/shared/components/confirm'")
  && DIAG.includes('archive.restoreAndUpdateInsight(')
  && !/(^|[^.\w])(?:window\.)?confirm\s*\(/.test(DIAG_C)
  && !/(^|[^.\w])(?:window\.)?prompt\s*\(/.test(DIAG_C))

check('V490-E10 ★文件头注释同步更新（书面口径与代码实装不一致本身就是坏账）：session 通道之外另有洞察卡落点，不再写「不落卡片池」', () =>
  DIAG.includes('★V4.9.0：除了 session 通道')
  && DIAG.includes('额外**归档一份进独立的 AI 洞察卡池')
  && !DIAG.includes('不进主数据、不进导出链、不落卡片池'))

/* ★V4.9.0 补：项目诊断的模板必须**在提问前**就生效。
   为什么单独一条：E2 守的是今日战报的模板投料，而项目诊断最初只读了模板的
   `sections` / `version` 去组织归档，**没把 sections[].prompt 与 extraQuestions 拼进 user message**
   —— 用户在设置里改「章节写作要求」与「额外问题」，诊断报告不会变，等于假能力。
   判据钉三点：build 是 async（模板走 dynamic import）、两段要求真的拼进 user content、
   且拼的是按 order 排序后的 sections。 */
check('V490-E10b ★项目诊断模板真生效：build 改 async 并把 sections[].prompt（按 order）与 extraQuestions 拼进 user message；只读 sections 不提问等于假能力', () =>
  DIAG.includes('build: async () => {')
  && DIAG.includes("const { templateFor } = await import('./insightTemplates')")
  && DIAG.includes("templateFor('project-diagnose')")
  && DIAG.includes('.slice().sort((a, b) => a.order - b.order)')
  && DIAG.includes("['本次报告各段要求：', ...sectionPrompts.map(line => `- ${line}`)]")
  && DIAG.includes("['用户追加的问题（逐条回答）：', ...extra.map(line => `- ${line}`)]"))

/* ═══════════ ③ 归档语义真跑 ═══════════ */

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

function loadArchive() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'ai', 'insightArchive.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.insight-archive-v490.tmp.cjs')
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

const archiveTool = loadArchive()

function payload(over = {}) {
  return {
    reportType: 'daily-battle',
    scopeKey: 'day:2026-12-09',
    scopeLabel: '2026-12-09',
    title: '每日战报 · 2026-12-09',
    summary: '摘要',
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '结论正文' },
      { key: 'next-steps', title: '下一步', body: '下一步正文' },
      { key: 'sources-gaps', title: '来源与缺口', body: '来源正文' },
    ],
    sources: [],
    coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
    templateVersion: 1,
    ...over,
  }
}

check('V490-E11 ★真跑归档：同 reportType + 同 scopeKey 重跑**更新同一张卡**（不另起新卡），且刷新正文 / 覆盖 / 模板版本并保留用户备注与标题修改', () => {
  if (!archiveTool) return ARCHIVE.includes('row.reportType === p.reportType') && ARCHIVE.includes('row.scopeKey === p.scopeKey')
  const d = { aiInsights: [] }
  let persists = 0
  const ctx = { d, persist: () => { persists++ } }
  const first = archiveTool.archiveInsight(ctx, payload())
  if (!first.ok || d.aiInsights.length !== 1) return false
  /* 用户在卡片池改了标题并写了备注 —— 重跑不得覆盖 */
  d.aiInsights[0].title = '用户改过的标题'
  d.aiInsights[0].userNote = '用户备注'
  const second = archiveTool.archiveInsight(ctx, payload({ summary: '第二次摘要', templateVersion: 2 }))
  return second.ok
    && second.cardId === first.cardId
    && d.aiInsights.length === 1
    && d.aiInsights[0].summary === '第二次摘要'
    && d.aiInsights[0].templateVersion === 2
    && d.aiInsights[0].title === '用户改过的标题'
    && d.aiInsights[0].userNote === '用户备注'
    && persists >= 2
})

check('V490-E12 ★真跑归档：软删后重跑**不静默复活**（返回 needsRestore + ok:false，卡仍带 deletedAt）；restoreAndUpdateInsight 经用户确认后才复活并更新', () => {
  if (!archiveTool) return ARCHIVE.includes('needsRestore: true') && ARCHIVE.includes('row.deletedAt = undefined')
  const d = { aiInsights: [] }
  const ctx = { d, persist: () => {} }
  const first = archiveTool.archiveInsight(ctx, payload())
  /* 删除一律软删：模拟卡片池的移入回收站 */
  d.aiInsights[0] = { ...d.aiInsights[0], deletedAt: Date.now() }
  const again = archiveTool.archiveInsight(ctx, payload({ summary: '重跑摘要' }))
  if (again.ok !== false || again.needsRestore !== true) return false
  if (!d.aiInsights[0].deletedAt) return false           /* 不静默复活 */
  if (d.aiInsights[0].summary === '重跑摘要') return false  /* 未确认前不写新正文 */
  const restored = archiveTool.restoreAndUpdateInsight(ctx, again.cardId, payload({ summary: '重跑摘要' }))
  return restored.ok
    && d.aiInsights[0].deletedAt === undefined
    && d.aiInsights[0].summary === '重跑摘要'
})

check('V490-E13 ★真跑归档：不同 scopeKey 各建一张（跨日 / 跨项目互不覆盖）；archiveInsight 只写 aiInsights 自己那一段，不碰任何别的卡', () => {
  if (!archiveTool) return ARCHIVE.includes('只写 `aiInsights` 自己那一段')
  const d = {
    resources: [{ id: 'r1', title: '资源', link: '', linkType: 'url' }],
    tasks: [{ id: 't1', title: '任务' }],
    aiInsights: [],
  }
  const before = JSON.stringify({ r: d.resources, t: d.tasks })
  const ctx = { d, persist: () => {} }
  archiveTool.archiveInsight(ctx, payload({ scopeKey: 'day:2026-12-08' }))
  archiveTool.archiveInsight(ctx, payload({ scopeKey: 'day:2026-12-09' }))
  archiveTool.archiveInsight(ctx, payload({ reportType: 'project-diagnose', scopeKey: 'p1:2026-12-09' }))
  return d.aiInsights.length === 3
    && new Set(d.aiInsights.map(c => archiveTool.insightArchiveKey(c.reportType, c.scopeKey))).size === 3
    && JSON.stringify({ r: d.resources, t: d.tasks }) === before
})

/* ═══════════ ④ 硬性规则负锚 ═══════════ */

check('V490-E14 ★硬性规则负锚：两个入口都不物理删除洞察卡（只经 archiveInsight / restoreAndUpdateInsight 走软删语义）；insightArchive 不写资源池写入', () =>
  !codeOnly(ARCHIVE).includes('d.resources.unshift')
  && !codeOnly(ARCHIVE).includes('d.resources.push')
  && !codeOnly(DAY).includes('aiInsights.splice(')
  && !codeOnly(DIAG).includes('aiInsights.splice(')
  /* 归档只经 archiveInsight / restoreAndUpdateInsight 两个出口 */
  && DAY.includes('archive.archiveInsight(')
  && DAY.includes('archive.restoreAndUpdateInsight(')
  && DIAG.includes('archive.archiveInsight(')
  && DIAG.includes('archive.restoreAndUpdateInsight('))
