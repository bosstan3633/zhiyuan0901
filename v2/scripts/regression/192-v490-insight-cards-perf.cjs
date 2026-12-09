/**
 * V4.9.0 · AI 洞察卡（第五类池卡）+ 指数留白 + 性能重构
 *
 * 覆盖：
 * ① 画像页知源指数上方留白根因（`justify-content: space-between` 把 41.4px 自由空间均分到层间距）；
 * ② 派生索引记忆层（四个基础索引不再各建一份、三个详情抽屉不再为一张卡重建整库索引）；
 * ③ AI 洞察卡：独立卡型、独立存储、时间轴单独筛选、统计口径隔离、归档键与重跑语义；
 * ④ 云同步三方合并按新记录类型真跑（delete-modify 冲突必须出，不能静默吞掉）。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.0 · 指数留白 / 派生索引记忆层 / AI 洞察卡】')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

function loadThreeWayMerge() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'cloud', 'threeWayMerge.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.three-way-merge-v490.tmp.cjs')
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

const mergeTool = loadThreeWayMerge()

function snapshot(extra = {}) {
  return {
    data: {
      version: 2,
      resources: [],
      tasks: [],
      curiosities: [],
      topics: [],
      argCards: [],
      aiInsights: [],
      workspaces: [],
      categories: [],
      tagTree: [],
      activityLogs: [],
      dailyFocus: {},
      ...extra,
    },
    ui: null,
    eventLog: [],
  }
}

/* ═══════════ ① 指数留白 ═══════════ */

const PULSE_CSS = read('/newtab/components/profile/PiLibraryPulse.index.css')
const PULSE = read('/newtab/components/profile/PiLibraryPulse.vue')

check('V490-L1 ★指数卡顶层改 flex-start + 首行补「知源指数」标题：留白不再由 space-between 均分到层间距', () =>
  PULSE_CSS.includes('.pi-index-card.is-tabbed {\n  justify-content: flex-start;')
  && !PULSE_CSS.includes('.pi-index-card.is-tabbed {\n  justify-content: space-between;')
  && PULSE_CSS.includes('.zy-topbar-spacer { flex: 1; min-width: 0; }')
  && PULSE.includes('<span class="zy-kicker">知源指数 · 全库构成</span>')
  && PULSE.includes('<span class="zy-topbar-spacer" aria-hidden="true" />')
  /* 首行标题必须与刷新组同处 topbar，且 topbar 不再右对齐 */
  && PULSE_CSS.includes('.zy-index-topbar {\n  min-width: 0;\n  min-height: 24px;\n  display: flex;\n  align-items: center;\n  justify-content: flex-start;'))

check('V490-L2 ★分数行不再重复「知源指数」kicker（标题已上移到首行），信息图标仍可打开计算明细', () =>
  !PULSE.includes('<span class="zy-kicker">知源指数</span>')
  && PULSE.includes('class="zy-help-btn"')
  && PULSE.includes("emit('index-help', zhiyuanIndex)"))

/* ═══════════ ② 派生索引记忆层 ═══════════ */

const MEMO = read('/shared/analytics/memo.ts')
const INDEXES = read('/shared/analytics/indexes.ts')
const USE_CA = read('/newtab/views/useCardAnalysis.ts')
const USE_PI = read('/newtab/views/useProfileInsights.ts')
const TASK_DRAWER = read('/newtab/components/compass/TaskDetailDrawer.vue')
const TOPIC_DRAWER = read('/newtab/components/compass/TopicDetailDrawer.vue')
const FOCUS_HISTORY = read('/newtab/components/compass/CardFocusHistory.vue')
const FOCUS_USAGE = read('/shared/analytics/focusUsage.ts')

check('V490-P1 ★记忆层以 getMutationSeq 为失效依据（不用 dataVersion：它只在写盘成功后自增，防抖窗口内会读到旧值）', () =>
  MEMO.includes("import { getMutationSeq } from '@/shared/storage/repository'")
  && MEMO.includes('const seq = getMutationSeq()')
  && MEMO.includes('if (seq !== lastSeq || data !== lastData) {')
  && MEMO.includes('slots.clear()')
  /* 负锚走 codeOnly：文件头注释里**故意**写了「不用 getDataVersion()」这条口径说明，
     按原文匹配会把说明本身判成违规。 */
  && !codeOnly(MEMO).includes('getDataVersion'))

check('V490-P2 ★四个基础索引统一走记忆层入口，builder 本身保持纯函数（回归与导出脚本仍可直接调用）', () =>
  INDEXES.includes("memoIndex('ownership', data, buildTaskOwnership)")
  && INDEXES.includes("memoIndex('evidence', data, buildTaskEvidence)")
  && INDEXES.includes("memoIndex('focus', data, buildFocusUsage)")
  && INDEXES.includes('memoIndex(`inventory:')
  && USE_CA.includes('cardInventoryIndex(data.value, Date.now())')
  && USE_CA.includes('taskOwnershipIndex(data.value)')
  && USE_CA.includes('taskEvidenceIndex(data.value)')
  && USE_CA.includes('focusUsageIndex(data.value)'))

check('V490-P3 ★证据索引真正共用：useProfileInsights 不再自建一份（注释写「共用」实际各建一份）', () =>
  USE_PI.includes('const taskEvidence = computed(() => taskEvidenceIndex(gd.value))')
  && !USE_PI.includes('buildTaskEvidence(gd.value)')
  && !USE_PI.includes("import { buildTaskEvidence } from '@/shared/analytics/taskEvidence'"))

check('V490-P4 ★三个详情抽屉不再为取一张卡的 O(1) 数据重建整库 focusUsage 索引', () =>
  TASK_DRAWER.includes('focusUsageOfCard(focusUsageIndex(d.value)')
  && !TASK_DRAWER.includes('focusUsageOfCard(buildFocusUsage(')
  && TOPIC_DRAWER.includes('focusUsageOfCard(focusUsageIndex(d.value)')
  && !TOPIC_DRAWER.includes('focusUsageOfCard(buildFocusUsage(')
  && FOCUS_HISTORY.includes('focusUsageOfCard(focusUsageIndex(data)')
  && !FOCUS_HISTORY.includes('focusUsageOfCard(buildFocusUsage('))

check('V490-P5 ★三件事 occurrences 排序改字典序比较（日期串定长 YYYY-MM-DD，字典序即时间序）', () =>
  FOCUS_USAGE.includes('(a.date === b.date')
  && !FOCUS_USAGE.includes('b.date.localeCompare(a.date)')
  && !FOCUS_USAGE.includes('b.slotId.localeCompare(a.slotId)'))

const POOL = read('/newtab/components/compass/PoolCardsPanel.vue')
check('V490-P6 ★资源池搜索补 150ms 防抖；「清空筛选 / 定位 / 新建 / 重置」必须立即生效，不等防抖', () =>
  POOL.includes('const debouncedQuery = ref(')
  && POOL.includes('searchDebounceTimer = setTimeout(() => { debouncedQuery.value = v }, 150)')
  && POOL.includes('const q = debouncedQuery.value.trim().toLowerCase()')
  && POOL.includes('function clearQueryNow()')
  && POOL.includes('clearQueryNow() // 过滤态下目标卡可能根本不在渲染列表里')
  && POOL.includes('onBeforeUnmount'))

const SHARE_DATA = read('/shared/utils/curationShareData.ts')
check('V490-P7 ★策展渲染树按输入引用身份缓存；校验闸不被绕过（超限抛错时不留缓存）', () =>
  SHARE_DATA.includes('let cachedKey:')
  && SHARE_DATA.includes('cachedKey.nodes === input.nodes')
  && SHARE_DATA.includes('cachedKey.cards === input.cards')
  && SHARE_DATA.includes('cachedKey.thesis === input.thesis')
  && SHARE_DATA.includes('assertCurationRenderLimits(tree)\n  cachedKey ='))

/* ═══════════ ③ AI 洞察卡 ═══════════ */

const MODELS = read('/shared/models/index.ts')
const REPO = read('/shared/storage/repository.ts')
const EVENT_LOG = read('/shared/utils/eventLog.ts')
const TIMELINE = read('/newtab/components/profile/PiTimeline.vue')
const DAILY = read('/shared/utils/dailyStats.ts')
const ARCHIVE = read('/shared/ai/insightArchive.ts')
const PANEL = read('/newtab/components/compass/AiInsightPanel.vue')
const HOME = read('/newtab/views/CompassHome.vue')
const HOME_USE = read('/newtab/views/useCompassHome.ts')
const PROFILE = read('/newtab/views/ProfileInsights.vue')
const CATALOG = read('/shared/models/catalog.ts')
const DEFAULTS = read('/shared/storage/defaults.ts')
const TEMPLATES = read('/shared/ai/insightTemplates.ts')
const TEMPLATE_EDITOR = read('/newtab/views/settings/InsightTemplateEditor.vue')
const SETTINGS = read('/newtab/views/GlobalSettings.vue')
const SETTINGS_USE = read('/newtab/views/useGlobalSettings.ts')
const KEYS = read('/shared/storage/keys.ts')

/** 取 SFC 的 <style> 段（无则空串）。零硬编码色值这类判据只该看真正渲染的样式。 */
function styleOf(src) {
  const m = String(src || '').match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return m ? m[1] : ''
}

check('V490-A1 ★独立卡型 AiInsightCard + AppData.aiInsights? 可选数组；卡间零挂载（sources 存快照，不持池卡 id）', () =>
  MODELS.includes("export interface AiInsightCard extends CardBase {\n  kind: 'aiInsight'")
  && MODELS.includes('aiInsights?: AiInsightCard[]')
  && MODELS.includes("kind: 'resource' | 'task' | 'curiosity' | 'topic' | 'argument' | 'aiInsight'")
  && MODELS.includes('sources: Array<{ title: string; url?: string; status:')
  && !MODELS.includes('linkedCardIds'))

check('V490-A2 ★归一化与外部合并**两处**都要有 aiInsights（漏 mergeExternalData 会让跨上下文写入整段覆盖）', () =>
  REPO.includes('data.aiInsights = Array.isArray(data.aiInsights) ? data.aiInsights : []')
  && REPO.includes('aiInsights: mergeByIdArr(cur.aiInsights || [], snap.aiInsights || [], ext.aiInsights || [])'))

check('V490-A3 ★事件流水收洞察卡：collectCards 与 flushCardEvents 各加一支（只改一处会漏）', () =>
  EVENT_LOG.includes("export type CardKind = 'resource' | 'task' | 'curiosity' | 'topic' | 'aiInsight'")
  && EVENT_LOG.includes("push('aiInsight', d.aiInsights)")
  && EVENT_LOG.includes("scan('aiInsight', d.aiInsights)"))

check('V490-A4 ★时间轴单独成段、单独筛选：KIND_META / KIND_FILTERS / segmentsOf / cardOf / statusOf 五处同批扩', () =>
  TIMELINE.includes("aiInsight: { label: 'AI 洞察', icon: 'sparkle', color: 'var(--info-blue)' }")
  && TIMELINE.includes("{ key: 'aiInsight', label: 'AI 洞察' }")
  && TIMELINE.includes("(['resource', 'task', 'topic', 'curiosity', 'aiInsight'] as CardKind[])")
  && TIMELINE.includes("if (kind === 'aiInsight') {")
  && TIMELINE.includes("if (kind === 'aiInsight') return { name: 'AI 洞察'"))

check('V490-A5 ★统计口径隔离：洞察卡不进热力计分（createWeightOf 返回 0），资源统计读数不变', () =>
  DAILY.includes("if (kind === 'aiInsight') return 0")
  && DAILY.includes("aiInsight: 'AI 洞察',")
  /* 负锚走 codeOnly：insightArchive 头部注释里**故意**引用了 `d.resources.unshift`
     作为「旧通道就是这么污染统计的」的反例说明，按原文匹配会把说明本身判成违规。 */
  && !codeOnly(ARCHIVE).includes('d.resources.unshift')
  && !codeOnly(ARCHIVE).includes('d.resources.push')
  && !PANEL.includes('store.data?.resources'))

/* ★V490-A5b：上一条是**假绿** —— 它只查了 `createWeightOf` 返回 0，而真正被
   `buildDailyStats` 调用的是内联三元 `kind === 'resource' ? W.cRes : … : W.cTask`；
   且 `kindKeyOf` 对未知卡型兜底落 `task` 桶。所以只把权重归零，件数（`r.c.task++` /
   `r.x.add++` / `r.edit++`）照样入账，「持续活跃」与库容读数会被一张洞察卡顶高。
   本条**真跑**引擎：喂一份含洞察卡的事件流水，要求四桶件数与加权分逐项为零。 */
function loadDailyStats() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'utils', 'dailyStats.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.daily-stats-v490.tmp.cjs')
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

const dailyTool = loadDailyStats()

check('V490-A5b ★统计口径隔离**真跑**：喂含洞察卡的事件流水，四桶件数 / 存量净变化 / 加权分必须逐项为零', () => {
  if (!dailyTool) return DAILY.includes("if (e.kind === 'aiInsight') continue")
  const day = '2026-12-09'
  const ts = new Date(`${day}T10:00:00`).getTime()
  const events = [
    { id: 'e1', ts, action: 'create', kind: 'aiInsight', title: '洞察', cardId: 'ins-1', deviceId: 'd' },
    { id: 'e2', ts, action: 'edit', kind: 'aiInsight', title: '洞察', cardId: 'ins-1', deviceId: 'd' },
    { id: 'e3', ts, action: 'delete', kind: 'aiInsight', title: '洞察', cardId: 'ins-1', deviceId: 'd' },
  ]
  const data = { resources: [], tasks: [], curiosities: [], topics: [], aiInsights: [], dailyFocus: {}, supportLinks: [] }
  const stats = dailyTool.buildDailyStats(data, events)
  const rec = stats.days[day]
  /* 没有该日记录 = 完全没入账，这是最干净的通过态 */
  if (!rec) return true
  return rec.c.res + rec.c.curio + rec.c.task + rec.c.topic === 0
    && rec.del.res + rec.del.curio + rec.del.task + rec.del.topic === 0
    && rec.x.add + rec.x.del === 0
    && rec.edit === 0
    && rec.w === 0
})

check('V490-A6 ★归档键 = 报告类型 + 范围（不是标题）；同键重跑更新同一张卡并保留用户备注与标题修改', () =>
  ARCHIVE.includes('export function insightArchiveKey(reportType: InsightReportType, scopeKey: string): string')
  && ARCHIVE.includes('row.reportType === p.reportType')
  && ARCHIVE.includes('row.scopeKey === p.scopeKey')
  && ARCHIVE.includes('/* 重跑只刷新程序产出的部分；userNote 与用户改过的标题一律保留。 */')
  && !ARCHIVE.includes('r.title === title'))

check('V490-A7 ★软删后重跑不静默复活：返回 needsRestore，由用户确认走「恢复并更新」', () =>
  ARCHIVE.includes('needsRestore: true')
  && ARCHIVE.includes('export function restoreAndUpdateInsight')
  && ARCHIVE.includes('row.deletedAt = undefined'))

check('V490-A8 ★卡池第五个页签 + 面板挂载 + 深链别名与 hk 映射', () =>
  HOME_USE.includes("export type HandKind = 'task' | 'topic' | 'curiosity' | 'resource' | 'aiInsight'")
  && HOME.includes("insight: 'aiInsight',")
  && HOME.includes("handTab === 'aiInsight'")
  && HOME.includes('<AiInsightPanel />')
  && HOME.includes("hk === 'aiInsight' ? 'aiInsight'")
  && PANEL.includes('class="ai-insight-panel"'))

check('V490-A9 ★画像洞察生成后自动归档（dynamic import，入口 chunk 禁 AI 字面量）；归档回执成功失败都要回显', () =>
  PROFILE.includes("await import('@/shared/ai/insightArchive')")
  && PROFILE.includes('archive.archiveInsight(')
  && PROFILE.includes("reportType: 'profile-insight'")
  && PROFILE.includes('const profileInsightSaved = ref(')
  && PROFILE.includes('class="pi-ai-saved"'))

/* ═══════════ ④ 云同步三方合并真跑 ═══════════ */

const SYNC_TYPES = read('/shared/cloud/syncTypes.ts')
const SYNC_MANIFEST = read('/shared/cloud/syncManifest.ts')
const SYNC_ACTIONS = read('/shared/cloud/syncActions.ts')
const SYNC_DISPLAY = read('/shared/cloud/syncDisplay.ts')
const CONFLICT_DISPLAY = read('/shared/cloud/conflictDisplay.ts')

function insight(id, title, deletedAt) {
  return {
    id,
    kind: 'aiInsight',
    title,
    reportType: 'profile-insight',
    scopeKey: `analysis:task:2026-12-09`,
    scopeLabel: '任务卡分析 · 2026-12-09',
    summary: '摘要',
    sections: [{ key: 'scope', title: '范围与结论', body: '正文' }],
    sources: [],
    coverage: { expected: 1, read: 1, partial: 0, failed: 0 },
    templateVersion: 1,
    generatedAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    customFields: {},
    ...(deletedAt ? { deletedAt } : {}),
  }
}

check('V490-C1 ★三方合并真跑：洞察卡 delete-modify 冲突必须出（deletionFlag 白名单漏加会被静默吞掉）', () => {
  if (!mergeTool) return false
  const base = snapshot({ aiInsights: [insight('ins-1', '基线洞察', 0)] })
  const local = snapshot({ aiInsights: [{ ...insight('ins-1', '本机改过的洞察', 0), updatedAt: 3000 }] })
  const remote = snapshot({ aiInsights: [insight('ins-1', '基线洞察', 2000)] })
  const result = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  /* 冲突对象的定位字段是 `recordId`（`id` 是带前缀的复合键），且 kind 必须是 delete-modify ——
     只查 type 会漏掉「类型对了但删除标记没被识别」的情况。 */
  return result.conflicts.some(c => c.type === 'aiInsight' && c.recordId === 'ins-1' && c.kind === 'delete-modify')
})

check('V490-C2 ★三方合并真跑：两端各建一张不同范围的洞察卡 → 按 id 并集，不互相覆盖', () => {
  if (!mergeTool) return false
  const base = snapshot({})
  const local = snapshot({ aiInsights: [insight('ins-a', '本机洞察', 0)] })
  const remote = snapshot({ aiInsights: [{ ...insight('ins-b', '云端洞察', 0), scopeKey: 'analysis:resource:2026-12-09' }] })
  const result = mergeTool.mergeThreeWaySnapshots(base, local, remote)
  const ids = (result.state.data.aiInsights || []).map(c => c.id).sort()
  return result.conflicts.length === 0 && ids.join(',') === 'ins-a,ins-b'
})

check('V490-C3 ★记录类型 / 字段级 digest / 冲突中文名 / 分组 / 动作白名单 五处全覆盖', () =>
  SYNC_TYPES.includes("| 'aiInsight'")
  && SYNC_TYPES.includes('aiInsights: number')
  && SYNC_MANIFEST.includes("aiInsight: ['title', 'summary', 'reportType', 'scopeKey'")
  && SYNC_MANIFEST.includes("add(manifestRecord('aiInsight'")
  && SYNC_DISPLAY.includes("aiInsight: 'AI 洞察卡'")
  && SYNC_DISPLAY.includes("summary: '一句话结论'")
  && SYNC_DISPLAY.includes("if (type === 'aiInsight') return 'cards'")
  && SYNC_ACTIONS.includes("case 'aiInsight': return byId(data.aiInsights)")
  && SYNC_ACTIONS.includes("case 'aiInsight': return arrayLocation(data.aiInsights")
  && CONFLICT_DISPLAY.includes('aiInsights?: Record<string, string>')
  && CONFLICT_DISPLAY.includes('aiInsights: labelsFromRows(data.aiInsights)'))

check('V490-C4 ★洞察卡不带附件：不进 collectAssets / stripAssets（只存结构化正文 + 出处链接）', () =>
  !SYNC_MANIFEST.includes('collectAssets(data.aiInsights')
  && !SYNC_MANIFEST.includes('stripAssets(d.aiInsights')
  && MODELS.includes('卡间零挂载')
  && MODELS.includes('url?: string; status:'))

/* ═══════════ ⑤ 硬性规则负锚 ═══════════ */

check('V490-R1 ★硬性规则负锚：面板排序不原地 .sort() 源数组；样式只用语义令牌，不硬编码色值', () =>
  PANEL.includes('.filter(card => !card.deletedAt)\n    /* 排序回写源数组的排序字段是硬性规则 4 的要求')
  && PANEL.includes('.slice()\n    .sort(')
  && !PANEL.includes('live.value.sort(')
  && !/#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i.test(PANEL)
  && PANEL.includes('var(--info-blue)')
  && PANEL.includes('var(--accent)'))

check('V490-R2 ★硬性规则负锚：删除一律软删（面板移入回收站可撤销），不得物理删除', () =>
  PANEL.includes('list[i] = { ...list[i], deletedAt: at }')
  && PANEL.includes('pushUndo(')
  && !PANEL.includes('list.splice(')
  && !PANEL.includes('.filter(row => row.id !== card.id)\n  store.persist()'))

/* ═══════════ ⑥ 字段与报告模板自定义（用户拍板：两者都要可自定义） ═══════════ */

check('V490-T1 ★洞察卡字段组接入现有字段体系：catalog / defaults / FieldConfig / 归一化兜底四处齐', () =>
  CATALOG.includes("| 'aiInsight'")
  && CATALOG.includes("kinds: ['aiInsight']")
  && DEFAULTS.includes('export function defaultAiInsightFieldDefs')
  && MODELS.includes('aiInsight?: FieldDef[]')
  /* 归一化兜底：老库没有这一组时必须补，否则设置页拿到 undefined 直接渲染崩。 */
  && REPO.includes('data.fieldConfig.aiInsight'))

check('V490-T2 ★洞察卡字段面板真的可达：navGroups 有条目 + GlobalSettings 有面板 + FieldEditor 挂 aiInsight', () =>
  SETTINGS_USE.includes("{ key: 'aiInsight', icon: 'sparkle', label: 'AI 洞察卡' }")
  && SETTINGS.includes(`v-if="activePage === 'aiInsight'"`)
  && SETTINGS.includes('card-type="aiInsight"')
  && SETTINGS.includes(':fields="fields.aiInsight || []"'))

check('V490-T3 ★报告模板自定义：独立存储键（经 K 引用，禁裸键名）+ 四种报告类型各一份默认模板 + 三段必含', () =>
  KEYS.includes("AI_INSIGHT_TEMPLATES: 'zy_ai_insight_templates_v1'")
  && TEMPLATES.includes('export const INSIGHT_TEMPLATES_KEY = K.AI_INSIGHT_TEMPLATES')
  && TEMPLATES.includes('export function defaultInsightTemplates')
  && TEMPLATES.includes('export function templateFor')
  && TEMPLATES.includes('export async function bumpTemplateVersion')
  && TEMPLATES.includes('export async function resetTemplateToDefault')
  && TEMPLATES.includes("'resource-weekly'") && TEMPLATES.includes("'profile-insight'")
  && TEMPLATES.includes("'project-diagnose'") && TEMPLATES.includes("'daily-battle'")
  && TEMPLATES.includes('scope-conclusion') && TEMPLATES.includes('next-steps') && TEMPLATES.includes('sources-gaps')
  && TEMPLATES.includes('export const REQUIRED_SECTION_KEYS')
  /* 裸键名红线（R159）：src 内不得出现裸 zy_* 字面量，键必须经 K 引用。
     走 codeOnly 是因为文件头注释里**故意**写了 `zy_ai_insight_templates_v1`
     来说明「为什么不能裸写」，按原文匹配会把这条说明本身判成违规。 */
  && !codeOnly(TEMPLATES).includes("'zy_ai_insight_templates_v1'"))

check('V490-T4 ★模板编辑器接入设置页且守硬性规则：排序回写 order、不原地 sort 源数组、零硬编码色值、无原生弹窗', () =>
  SETTINGS_USE.includes("{ key: 'insightTemplate', mark: true, label: '洞察报告模板' }")
  && SETTINGS.includes(`v-if="activePage === 'insightTemplate'"`)
  && SETTINGS.includes('<InsightTemplateEditor />')
  /* 硬性规则 4：渲染用 computed 排**新数组**，真改顺序按 order 落回源数组。 */
  && TEMPLATE_EDITOR.includes('return [...row.sections].sort((a, b) => a.order - b.order)')
  && TEMPLATE_EDITOR.includes('next.forEach((section, index) => { section.order = index })')
  && !TEMPLATE_EDITOR.includes('prompt(')
  /* 硬性规则 5（零硬编码色值）只扫**样式段**：文件头注释里故意写了 `color:#fff`
     来说明「同目录 TaskStatusEditor 是旧写法，不要模仿」，按全文匹配会把这条
     说明本身判成违规——注释不是渲染出来的样式。 */
  && !/#[0-9a-f]{3,8}\b|\brgb\s*[(]|\bhsl\s*[(]/i.test(styleOf(TEMPLATE_EDITOR))
  && TEMPLATE_EDITOR.includes('useConfirm')
  && TEMPLATE_EDITOR.includes('showToast'))
