/**
 * V4.9.2 · 资源周报（`resource-weekly`）终于有触发点
 *
 * 为什么单独成片：196 守洞察卡三视图、197 守选题补全与云枚举；本片守用户点名的一条坏账——
 *   设置页里「资源周报」的章节可以编辑，卡池里也有它的筛选项，**却没有任何入口能生成一张**。
 *
 * 重点不是"有没有按钮"，而是四条纪律：
 *   ① 只读**本周新采集**的资源卡（CURATION_WS_ID），不是全库、不是某天；
 *   ② 出处只存快照，不持池卡 id（卡间零挂载红线）；
 *   ③ 走用户可编辑的模板（`templateFor('resource-weekly')` + 逐段 prompt / 逐段落卡）；
 *   ④ 落 `archiveInsight`，reportType 固定 `resource-weekly`，scopeKey 以周一为键（同周重跑更新同一张）。
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('【V4.9.2 · 资源周报生成入口】')

const WEEKLY = read('/shared/ai/resourceWeekly.ts')
const WEEKLY_CODE = codeOnly(WEEKLY)
const REGISTRY = read('/shared/ai/jobs/registry.ts')
const PANEL = read('/newtab/components/compass/AiInsightPanel.vue')
const PANEL_CODE = codeOnly(PANEL)

check('V492-RW1 ★resourceWeekly.ts 存在并导出 buildResourceWeeklyJob，promptScope 为 insight:weekly', () =>
  WEEKLY_CODE.includes('export function buildResourceWeeklyJob')
  && WEEKLY_CODE.includes("promptScope: 'insight:weekly'"))

check('V492-RW2 ★只读本周新采集的资源卡：CURATION_WS_ID + 未软删 + 采集时间 >= 本周一', () => {
  const pool = WEEKLY_CODE.slice(WEEKLY_CODE.indexOf('const pool'), WEEKLY_CODE.indexOf('const sources'))
  return pool.includes('card.workspaceId === CURATION_WS_ID')
    && pool.includes('!card.deletedAt')
    && pool.includes('tsOf(card) >= startTs')
    && WEEKLY_CODE.includes('weekStartKey(today)')
})

check('V492-RW3 ★取证上限 12 张（与画像洞察同口径），不是把整周卡全塞进上下文', () =>
  /const MAX_SOURCES = 12/.test(WEEKLY_CODE)
  && WEEKLY_CODE.includes('pool.slice(0, MAX_SOURCES)'))

check('V492-RW4 ★出处只存字符串快照（标题 / 安全链接 / status），不持任何池卡 id —— 卡间零挂载', () => {
  const block = WEEKLY_CODE.slice(WEEKLY_CODE.indexOf('const sources'), WEEKLY_CODE.indexOf('const tagCount'))
  return block.includes('toOpenableRawLink(card.link)')
    && !block.includes('card.id')
    && !block.includes('cardId')
})

check('V492-RW5 ★走用户可编辑模板：templateFor(resource-weekly) + 逐段任务书 + 逐段解析', () =>
  WEEKLY_CODE.includes("templateFor('resource-weekly')")
  && WEEKLY_CODE.includes('sectionPromptBlock(tpl)')
  && WEEKLY_CODE.includes('sectionBodiesFrom('))

check('V492-RW6 ★章节顺序与标题跟模板走，且三段必含不会被静默丢掉', () =>
  WEEKLY_CODE.includes('tpl.sections.slice().sort((a, b) => a.order - b.order)')
  && WEEKLY_CODE.includes("if (key === 'sources-gaps')"))

check('V492-RW7 ★归档键：reportType=resource-weekly，scopeKey=week:<本周一>（同周重跑更新同一张卡）', () =>
  WEEKLY_CODE.includes("reportType: 'resource-weekly' as const")
  && WEEKLY_CODE.includes('scopeKey: `week:${weekStart}`')
  && WEEKLY_CODE.includes('archiveInsight('))

check('V492-RW8 ★软删不静默复活：needsRestore 走「恢复并更新」确认，取消则保留在回收站', () =>
  WEEKLY_CODE.includes('result.needsRestore')
  && WEEKLY_CODE.includes('restoreAndUpdateInsight(')
  && WEEKLY_CODE.includes('useConfirm('))

check('V492-RW9 ★只写 aiInsights，不碰任何既有卡片（无 resources.unshift / 无 live.xxx 写入）', () =>
  !WEEKLY_CODE.includes('resources.unshift')
  && !WEEKLY_CODE.includes('tasks.unshift')
  && !WEEKLY_CODE.includes('live.'))

check('V492-RW10 ★registry 声明 resource-weekly：job / proactive，factoryFile 与宿主、caps 齐全', () => {
  const at = REGISTRY.indexOf("id: 'resource-weekly'")
  const block = at < 0 ? '' : REGISTRY.slice(at, REGISTRY.indexOf("id: 'batch-enrich'", at))
  return !!block
    && block.includes("factory: 'buildResourceWeeklyJob'")
    && block.includes("factoryFile: 'shared/ai/resourceWeekly.ts'")
    && block.includes('newtab/components/compass/AiInsightPanel.vue')
    && block.includes("promptScope: 'insight:weekly'")
    && block.includes('run: true')
})

check('V492-RW11 ★卡池顶部有「生成本周资源周报」入口，且工厂与 AI 栈走 dynamic import（启动链零 AI）', () => {
  /* 只钉新增的两条：周报工厂与 AI 配置必须懒加载。
     卡池本来就静态引 `insightArchive`（只用 INSIGHT_TAG 常量，不含传输层），
     把它一并算进来会让这条判据对既有实现假红——判据要盯的是"本轮有没有把 AI 栈拉进启动链"。 */
  const staticAi = PANEL.match(/^import (?!type\b)[^\n]*'@\/shared\/ai\/(resourceWeekly|config)'/gm) || []
  return PANEL.includes('生成本周资源周报')
    && PANEL.includes("await import('@/shared/ai/resourceWeekly')")
    && PANEL.includes("await import('@/shared/ai/config')")
    && staticAi.length === 0
})

check('V492-RW12 ★入口先校验 AI 接入状态，未配置只提示不报错；生成结果走共用 AiDrawer', () =>
  PANEL_CODE.includes('cfg.aiReady.value')
  && PANEL.includes('请先在 设置 → AI 助手 完成接入')
  && PANEL.includes('<AiDrawer v-if="weeklyJob"'))
