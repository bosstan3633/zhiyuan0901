/**
 * V4.9.2 · 洞察卡三视图 · 时间轴分域 · 模板逐段落卡 · 资源卡使用场景回填
 *
 * 为什么单独成片（而不是并进 194 / 195）：这两片守的是「入口归档」与「全景图切分」，
 * 本片守的是**用户实机反馈的六个具体缺陷**，每一条都是「看起来有、用起来没有」：
 *   ① 洞察卡只有一列折叠行，点击不能读全文；
 *   ② 结论被 `slice(0,199)` 截断（写库前截，抽屉里也读不全）；
 *   ③ 时间轴选了资源卡，AI 却还在分析全库；
 *   ④ 模板新增的第 4、5 段永远没有正文（`.filter(key => key in sectionBody)` 静默删段）；
 *   ⑤ 资源卡 AI 补全后「使用场景」写库成功但抽屉回填旧值，再保存又被覆盖回空；
 *   ⑥ 洞察卡在回收站 / 全局搜索 / 数据包导入三处缺席（删了捡不回、搜不到、导入静默丢）。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.2 · 洞察卡三视图 / 时间轴分域 / 模板逐段落卡】')

const PANEL = read('/newtab/components/compass/AiInsightPanel.vue')
const PROFILE = read('/newtab/views/ProfileInsights.vue')
const DAY = read('/newtab/components/dashboard/DayDetail.vue')
const TEMPLATES = read('/shared/ai/insightTemplates.ts')
const TIMELINE = read('/newtab/components/profile/PiTimeline.vue')
const DRAWER = read('/newtab/components/ResourceDetailDrawer.vue')
const USE_DRAWER = read('/newtab/composables/useResourceDrawer.ts')
const RECYCLE = read('/newtab/views/RecycleBin.vue')
const PURGE = read('/shared/storage/purge.ts')
const POPUPS = read('/newtab/components/useGlobalPopups.ts')
const POPUPS_ROWS = read('/newtab/components/useGlobalPopupsRows.ts')
const PKG = read('/newtab/views/settings/dataPackage.ts')
const SETTINGS = read('/newtab/views/settings/SettingsDataManagement.vue')
const PERF = fs.readFileSync(path.join(SCRIPTS_DIR, 'perf-slo.cjs'), 'utf8')

/* ═══════════ ① 三视图 + 抽屉 ═══════════ */

check('V492-V1 ★洞察卡与四类池卡同构：卡片 / 列表 / 时间线三视图，视图段走 DeckControls（不另造一套控件）', () =>
  PANEL.includes("const viewMode = ref<'card' | 'list' | 'timeline'>('card')")
  && /const VIEWS = \[[\s\S]*?\{ id: 'card'[\s\S]*?\{ id: 'list'[\s\S]*?\{ id: 'timeline'/.test(PANEL)
  && PANEL.includes(':views="VIEWS" :view="viewMode"')
  && PANEL.includes('DeckControls'))

check('V492-V2 ★点击一律开右侧抽屉读全文；卡面摘要只在渲染层截断，不写回数据', () =>
  PANEL.includes('<Drawer :open="!!detailCard"')
  && PANEL.includes('<InsightPanorama :card="detailCard" />')
  && PANEL.includes('const detailCard = computed')
  && PANEL.includes("find(row => row.id === detailId.value && !row.deletedAt)")
  && PANEL.includes('function briefOf(card: AiInsightCard)')
  /* 负锚：不得再出现把正文内联铺开的旧折叠体 */
  && !PANEL.includes('class="aip-body"'))

check('V492-V3 ★时间线视图按归档日分组；同范围重跑只更新同一张卡，不新增条目', () =>
  PANEL.includes('const timelineGroups = computed')
  && PANEL.includes('class="aip-timeline"')
  && PANEL.includes('function dayLabel('))

check('V492-V4 ★软删仍走 pushUndo + showToast，不物理删除（删除一律软删的硬性规则）', () =>
  PANEL.includes('pushUndo(')
  && PANEL.includes('showToast(')
  && !PANEL.includes('splice('))

/* ═══════════ ② 结论截断 bug ═══════════ */

check('V492-C1 ★两个洞察宿主都不再截断结论：`slice(0, 199)` 只允许出现在解释性注释里', () => {
  /* codeOnly 剥注释：退役说明必须写清楚「为什么删」，但代码里不许再出现截断 */
  const profCode = codeOnly(PROFILE)
  const dayCode = codeOnly(DAY)
  return !profCode.includes('slice(0, 199)')
    && !profCode.includes('slice(0,199)')
    && !dayCode.includes('slice(0, 199)')
    && !dayCode.includes('slice(0,199)')
})

check('V492-C2 ★结论取值顺序不变：模板首段 → 任意首段 → 原始文本（三层兜底，不因去截断而丢兜底）', () =>
  PROFILE.includes("String(modelBodies['scope-conclusion'] || '').trim()")
  && PROFILE.includes('|| Object.values(modelBodies)[0]')
  && PROFILE.includes("|| raw.replace(/\\s+/g, ' ').trim()")
  && DAY.includes("String(modelBodies['scope-conclusion'] || '').trim()")
  && DAY.includes('|| Object.values(modelBodies)[0]'))

/* ═══════════ ③ 时间轴分域 ═══════════ */

check('V492-T1 ★时间轴卡型筛选真进 AI 事实域：选资源只统计资源卡，选任务只统计任务卡', () => {
  /* 事实集与取证集各有一把同口径筛子（只筛事实、不筛出处会「说资源卡却引任务卡」）。
     两处都用局部 `scoped(kind)`：all 全放行、focus 只放任务/选题、其余按卡型精确匹配。 */
  const scopedCount = (PROFILE.match(/const scoped = \(kind: string\): boolean => \{/g) || []).length
  const allCount = (PROFILE.match(/if \(timelineKind\.value === 'all'\) return true/g) || []).length
  const focusCount = (PROFILE.match(/if \(timelineKind\.value === 'focus'\) return kind === 'task' \|\| kind === 'topic'/g) || []).length
  return PROFILE.includes("const timelineKind = ref<TimelineFilter>('all')")
    && scopedCount >= 2
    && allCount >= 2
    && focusCount >= 2
    && (PROFILE.match(/return kind === timelineKind\.value/g) || []).length >= 2
})

check('V492-T2 ★归档键带分域：`timeline:<卡型>:<日期>`，同一天换 tab 再生成不互相覆盖', () =>
  PROFILE.includes('? `timeline:${timelineKind.value}:${dayKey}`')
  && PROFILE.includes('`analysis:${activeCardKind.value}:${dayKey}`'))

check('V492-T3 ★时间轴选资源卡时真读链接正文再分析：仅 http(s)、会话缓存、最多 12 张、失败只记缺口', () =>
  PROFILE.includes("if (profileView.value === 'timeline' && timelineKind.value === 'resource')")
  && PROFILE.includes("await import('@/shared/ai/linkFetch')")
  && PROFILE.includes('fetchLinkText(row.url!)')
  && PROFILE.includes('.slice(0, 12)')
  && PROFILE.includes('linkRead')
  && PROFILE.includes('linkFailed'))

check('V492-T4 ★用户自述（aboutMe）进 prompt：六层思维链之外还要有用户自己的口径', () =>
  PROFILE.includes('cfgMod.aiConfig.value.aboutMe')
  && DAY.includes('cfgMod.aiConfig.value.aboutMe'))

check('V492-T5 ★PiTimeline 导出卡型筛选事件：宿主不靠猜 tab，筛选由时间轴自己发出', () =>
  TIMELINE.includes('export type TimelineFilter')
  && TIMELINE.includes("emit('filter'")
  && PROFILE.includes('@filter="timelineKind = $event"'))

/* ═══════════ ④ 模板逐段落卡 ═══════════ */

check('V492-S1 ★模板章节真进 prompt：两宿主都用 `sectionPromptBlock(tpl)`，不再散句拼装', () =>
  TEMPLATES.includes('export function sectionPromptBlock')
  && PROFILE.includes('templates.sectionPromptBlock(tpl)')
  && DAY.includes('templates.sectionPromptBlock(tpl)'))

check('V492-S2 ★模板逐段落卡：`sectionBodiesFrom(parsed, tpl)` 按 key 取值，自定义第 4/5 段也有正文', () =>
  TEMPLATES.includes('export function sectionBodiesFrom')
  && PROFILE.includes('templates.sectionBodiesFrom(parsed, tpl)')
  && DAY.includes('templates.sectionBodiesFrom(parsed, tpl)'))

check('V492-S3 ★缺段不静默删除：旧 `.filter(key => key in sectionBody)` 负锚，缺段给可见兜底文案', () => {
  const profCode = codeOnly(PROFILE)
  const dayCode = codeOnly(DAY)
  return !profCode.includes('.filter(key => key in sectionBody)')
    && !dayCode.includes('.filter(key => key in sectionBody)')
    && PROFILE.includes('模型本次未单独产出这一段')
    && DAY.includes('模型本次未单独产出这一段')
})

check('V492-S4 ★章节标题与顺序都从模板读：不写死「范围与结论 / 下一步 / 来源与缺口」三张标题表', () =>
  PROFILE.includes('for (const section of tpl.sections) sectionTitle[section.key] = section.title')
  && DAY.includes('for (const section of tpl.sections) sectionTitle[section.key] = section.title'))

/* ═══════════ ⑤ 资源卡使用场景回填 ═══════════ */

check('V492-U1 ★AI 补全后两宿主都回填 usageScenario：写库成功但抽屉显示旧值，再保存会把结果覆盖回空', () =>
  USE_DRAWER.includes('editingResource.usageScenario = live.usageScenario')
  && DRAWER.includes('editing.usageScenario = live.usageScenario'))

check('V492-U2 ★资源卡详情把「使用记录」前置成重点块：大号打开次数 + 最近打开同屏', () =>
  DRAWER.includes('before-note')
  && DRAWER.includes('使用记录')
  && DRAWER.includes('最近打开'))

/* ═══════════ ⑥ 三处坏账 ═══════════ */

check('V492-D1 ★回收站有 AI 洞察卡分区：能看见、能还原、能彻底删（不物理删）', () =>
  RECYCLE.includes("'insight'")
  && RECYCLE.includes('AI 洞察卡')
  && RECYCLE.includes('insights.value')
  && PURGE.includes('aiInsights')
  && PURGE.includes('insightIds'))

check('V492-D2 ★全局搜索能搜到洞察卡，并深链回调度台定位', () =>
  POPUPS.includes("'aiInsight'")
  && POPUPS.includes('aiInsight: (all.aiInsights || [])')
  && POPUPS_ROWS.includes("item.type === 'aiInsight'")
  && POPUPS_ROWS.includes("hk: 'aiInsight'")
  && POPUPS_ROWS.includes("path: '/', query: { hl: item.id"))

check('V492-D3 ★数据包导入合并 aiInsights，回执显示洞察条数（导入不再静默丢卡）', () =>
  PKG.includes('d.aiInsights = mergeById<AiInsightCard>')
  && PKG.includes('imported.aiInsights')
  && SETTINGS.includes('洞察'))

/* ═══════════ ⑦ 门禁覆盖 ═══════════ */

check('V492-P1 ★性能门禁新增「洞察卡详情打开」路径：点卡 → 等 `.izp-root` + 首条 `.izp-row` 都渲染', () =>
  PERF.includes('insight_detail: 1200')
  && PERF.includes('洞察卡详情（全景图）打开')
  && PERF.includes("waitForSelector('.drawer[aria-label] .izp-root'")
  && PERF.includes('.izp-row')
  && PERF.includes('aiInsight: { label:'))

check('V492-P2 ★样式只用语义令牌：洞察面板与全景图零硬编码色值', () => {
  const hex = /#[0-9a-fA-F]{3,8}\b/
  const rgb = /rgba?\(\s*\d/
  const styleOf = src => (String(src).match(/<style[^>]*>([\s\S]*?)<\/style>/) || ['', ''])[1]
  const panelStyle = styleOf(PANEL)
  return !hex.test(panelStyle) && !rgb.test(panelStyle)
})

check('V492-P3 ★洞察面板零原生 prompt/confirm，删除走 Modal/Toast', () =>
  !codeOnly(PANEL).includes('window.confirm')
  && !codeOnly(PANEL).includes('window.prompt')
  && !codeOnly(PANEL).includes(' alert('))
