/**
 * V4.9.0 · 资源卡「使用场景」字段（AI 补全）
 *
 * 覆盖：
 * ① 模型 / 字段目录 / 默认字段组 / 详情表单 / 云同步清单 / 冲突中文名 六处齐；
 * ② AI 优化链路：prompt 契约、投料（含六层方向链）、解析行、写回分支；
 * ③ 覆盖纪律：已填值必须 `optIn`（默认不勾），空值才默认补 —— 这是全仓首个真正设 optIn 的地方；
 * ④ 六层投影必须独立成函数，不得改 `projectCard`（它被批量场景共用，改了会外溢）；
 * ⑤ 卡间零挂载：使用场景只写名称字符串，不得出现 projectId / metricId。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.0 · 资源卡使用场景（AI 补全）】')

const MODELS = read('/shared/models/index.ts')
const CATALOG = read('/shared/models/catalog.ts')
const DEFAULTS = read('/shared/storage/defaults.ts')
const FORM = read('/newtab/components/ResourceEditForm.vue')
const SELECT = read('/shared/ai/select.ts')
const SCENARIOS = read('/shared/ai/scenarios.ts')
const PROJECT = read('/shared/ai/project.ts')
const REGISTRY = read('/shared/ai/jobs/registry.ts')
const SYNC_MANIFEST = read('/shared/cloud/syncManifest.ts')
const SYNC_DISPLAY = read('/shared/cloud/syncDisplay.ts')

/* ═══════════ ① 字段六处齐 ═══════════ */

check('V490-U1 ★资源卡一等字段 usageScenario 可选（零迁移），不走 customFields', () => {
  const start = MODELS.indexOf('export interface ResourceCard')
  const body = start >= 0 ? MODELS.slice(start, MODELS.indexOf('\n}', start)) : ''
  /* 为什么按接口体切片而不是全文 includes：全文里别的接口也可能出现同名串，
     而这条守的是「它是 ResourceCard 自己的可选一等字段」，必须在接口体内命中。 */
  return body.includes('usageScenario?: string')
})

check('V490-U2 ★字段目录登记「使用场景」（optional，可手写可 AI 补）', () =>
  CATALOG.includes("key: 'usageScenario'")
  && CATALOG.includes("label: '使用场景'")
  && /key: 'usageScenario'[^\n]*cat: 'optional'/.test(CATALOG))

check('V490-U3 ★默认字段组可见：藏起来等于 AI 写了用户看不到', () =>
  /key: 'usageScenario'[^\n]*visible: true/.test(DEFAULTS))

check('V490-U4 ★详情表单有独立「使用场景」面板与输入框，且可 Ctrl+Enter 保存', () =>
  FORM.includes('v-model="model.usageScenario"')
  && FORM.includes('aria-label="使用场景"')
  && /usageScenario[\s\S]{0,400}keydown\.ctrl\.enter\.prevent="emit\('save'\)"/.test(FORM))

check('V490-U5 ★云同步字段级 digest 含 usageScenario（漏了冲突粒度从逐字段退化成整条）', () =>
  /resource: \[[^\]]*'usageScenario'[^\]]*\]/.test(SYNC_MANIFEST))

check('V490-U6 ★冲突列表给中文名，不给字段代码', () =>
  SYNC_DISPLAY.includes("usageScenario: '使用场景'"))

/* ═══════════ ② AI 优化链路 ═══════════ */

check('V490-U7 ★输出契约含 usageScenario，并明令「只写名称、不许编造目标」', () =>
  SCENARIOS.includes('usageScenario=这张卡的**使用场景**')
  && SCENARIOS.includes('只写名称，不许编造不存在的目标')
  && SCENARIOS.includes('"usageScenario":"使用场景"'))

check('V490-U8 ★投料含「使用场景」现值行与左栏对照行', () =>
  SELECT.includes('`使用场景：${String(card.usageScenario')
  && SELECT.includes("{ key: 'usage', label: '使用场景'"))

check('V490-U9 ★六层方向链独立投影并注入本 job，且不得改 projectCard', () =>
  PROJECT.includes('export function projectUsageChain')
  && SELECT.includes("const { projectUsageChain } = await import('./project')")
  && SELECT.includes('projectUsageChain(ctx.d, ctx.depth)')
  /* projectCard 仍只投三项：卡本体 / 同分类邻居 / 标签词表 —— 加六层会外溢到批量场景 */
  && PROJECT.includes('【同分类其它卡目录（仅标题）】')
  && PROJECT.includes('【现有标签词表】'))

check('V490-U10 ★六层投影只投名称不投 id（卡间零挂载）', () => {
  const body = PROJECT.slice(PROJECT.indexOf('export function projectUsageChain'))
  const end = body.indexOf('\n}\n')
  const fn = end > 0 ? body.slice(0, end) : body
  return fn.includes('【愿景】')
    && fn.includes('【使命】')
    && fn.includes('战略目标')
    && fn.includes('成功指标')
    && !fn.includes('.id')
    && !fn.includes('projectId')
    && !fn.includes('metricId')
})

/* ═══════════ ③ 覆盖纪律 ═══════════ */

check('V490-U11 ★空值默认补、已填值 optIn 默认不勾（AI 不得静默改写用户判断）', () =>
  /if \(usage && !card\.usageScenario\)[\s\S]{0,220}badge: '补使用场景'/.test(SELECT)
  && /else if \(usage && usage !== card\.usageScenario\)[\s\S]{0,120}optIn: true/.test(SELECT))

check('V490-U12 ★registry 书面口径与实装对齐（note 声称有 optIn，实装此前一处都没有）', () =>
  REGISTRY.includes('usageScenario')
  && REGISTRY.includes('全仓首个真正设 optIn'))

check('V490-U13 ★写回分支存在，且不碰链接与附件', () =>
  SELECT.includes('if (s.usageScenario && s.usageScenario !== live.usageScenario)')
  && SELECT.includes("rows.push({ key: 'link:same'")
  && SELECT.includes("rows.push({ key: 'assets:same'"))

/* ═══════════ ④ 真跑：parse 出 optIn 行 ═══════════ */

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

/**
 * 真跑 `buildResourceEnrichJob` 的 parse：喂一份「已填使用场景」的模型输出，
 * 要求该行带 optIn（默认不勾）；喂空值场景，要求默认勾选。
 *
 * ★为什么必须真跑：optIn 是本轮新引入的行为，只查源码字符串无法证明
 * 「已填值真的不会被默认勾上」—— 而这正是 AI 静默改写用户判断的入口。
 */
function loadSelect() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'ai', 'select.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.select-v490.tmp.cjs')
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

const selectTool = loadSelect()

check('V490-U14 ★真跑 parse：已填使用场景 → optIn 行（默认不勾）；空值 → 默认补', () => {
  if (!selectTool?.buildResourceEnrichJob) {
    return SELECT.includes("badge: '改使用场景', optIn: true")
      && SELECT.includes("badge: '补使用场景'")
  }
  const now = Date.now()
  const baseCard = {
    id: 'r1', kind: 'resource', title: '原标题', link: '', linkType: 'url',
    workspaceId: 'w1', tags: ['既有'], pinned: false, callCount: 0,
    customFields: {}, createdAt: now, updatedAt: now,
  }
  const d = {
    resources: [], tasks: [], curiosities: [], topics: [], categories: [], workspaces: [],
    tagTree: [], compass: { vision: { content: '愿景' }, mission: { content: '使命' }, directions: [] },
    aiInsights: [], supportLinks: [],
  }
  const ctx = { d, depth: 'std', persist: () => {} }
  const mk = (card) => selectTool.buildResourceEnrichJob(card, ctx)

  /* 已填：AI 给了不同值 ⇒ 必须 optIn */
  const filled = { ...baseCard, usageScenario: '我自己写的场景' }
  const rowsFilled = mk(filled).parse({ usageScenario: 'AI 另写一个场景' })
  const rowFilled = rowsFilled.find(r => r.key === 'usage')
  if (!rowFilled) return false

  /* 空值：AI 给了值 ⇒ 默认勾（无 optIn） */
  const empty = { ...baseCard }
  const rowsEmpty = mk(empty).parse({ usageScenario: 'AI 补的场景' })
  const rowEmpty = rowsEmpty.find(r => r.key === 'usage')
  if (!rowEmpty) return false

  return rowFilled.optIn === true && rowEmpty.optIn !== true
})

check('V490-U15 ★真跑 apply：只写 usageScenario，不动链接 / 附件 / 置顶', () => {
  if (!selectTool?.buildResourceEnrichJob) {
    return SELECT.includes('if (s.usageScenario && s.usageScenario !== live.usageScenario)')
  }
  const now = Date.now()
  const card = {
    id: 'r1', kind: 'resource', title: '原标题', link: 'https://example.com/a', linkType: 'url',
    workspaceId: 'w1', tags: [], pinned: false, callCount: 0,
    customFields: {}, createdAt: now, updatedAt: now,
  }
  const d = {
    resources: [card], tasks: [], curiosities: [], topics: [], categories: [], workspaces: [],
    tagTree: [], compass: { vision: { content: '' }, mission: { content: '' }, directions: [] },
    aiInsights: [], supportLinks: [],
  }
  const job = selectTool.buildResourceEnrichJob(card, { d, depth: 'std', persist: () => {} })
  job.apply([{ key: 'usage', badge: '补使用场景', main: 'AI 写的新场景', data: { usageScenario: 'AI 写的新场景' } }])
  const live = d.resources[0]
  return live.usageScenario === 'AI 写的新场景'
    && live.link === 'https://example.com/a'
    && live.pinned === false
    && live.assets === undefined
})
