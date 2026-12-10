/**
 * V4.9.3 · 用户点名的一轮收口：洞察卡三件 + 四处哑数据 + 两处口径 + 资源卡详情可拉伸
 *
 * 为什么单独成片：本轮 11 项全是「用户实机反馈 / 盘点出的哑数据」，不是某一条产品线的新功能。
 * 判据按「缺陷形态」写 —— 缺入口的钉入口在位、缺展示面的钉展示面在位、口径不一的钉同源、
 * 死枚举的钉它不再出现。**每条都锚在会被执行/被比较的那个表达式上**，不锚用例标题。
 */
const { check, read, codeOnly } = require('./helpers.cjs')

console.log('【V4.9.3 · 洞察卡导出/删除/完整呈现 · 哑数据收口 · 口径统一 · 详情可拉伸】')

const PANEL = read('/newtab/components/compass/AiInsightPanel.vue')
const PANEL_CODE = codeOnly(PANEL)
const EXPORT = read('/shared/utils/exportView.ts')
const PROFILE = read('/newtab/views/ProfileInsights.vue')
const PROFILE_CODE = codeOnly(PROFILE)
const WS = read('/newtab/views/Workspace.vue')
const WS_CODE = codeOnly(WS)
const FORM = read('/newtab/components/ResourceEditForm.vue')
const FORM_CODE = codeOnly(FORM)
const CURIO = read('/newtab/components/compass/CuriosityPanel.vue')
const CURIO_CODE = codeOnly(CURIO)
const MODELS = read('/shared/models/index.ts')
const TAHEIGHT = read('/shared/utils/taHeight.ts')
const TASKWORK = read('/newtab/views/useCompassHomeTaskWork.ts')

/* ───────── A1 · 洞察卡下载 HTML ───────── */
check('V493-A1 ★洞察卡可下载为自包含 HTML：导出器在位且只放行 http(s)/obsidian://，正文全过 escHtml（模型产出不可信）', () => {
  return EXPORT.includes('export function insightShareHtml')
    && EXPORT.includes('export interface InsightShareSpec')
    && EXPORT.includes('^(https?:|obsidian:)')
    && EXPORT.includes('escHtml(spec.summary)')
    && EXPORT.includes('rel="noreferrer noopener"')
})
check('V493-A1b ★面板接上导出器：卡片级与抽屉级各一个入口，且文件名里的非法字符被清掉', () => {
  return PANEL_CODE.includes("import { insightShareHtml } from '@/shared/utils/exportView'")
    && PANEL_CODE.includes('function downloadCard(card: AiInsightCard)')
    && PANEL_CODE.includes("downloadText(`知源洞察_${type}_${safeTitle}_${stampDay()}.html`, html, 'html')")
    && PANEL_CODE.includes('downloadCard(card)')
    && PANEL_CODE.includes('downloadCard(detailCard)')
})

/* ───────── A2 · 卡片级删除 ───────── */
check('V493-A2 ★洞察卡卡片上直接给删除入口（原先只有抽屉里有）：走软删进回收站 + 可撤销，不是物理删', () => {
  return PANEL_CODE.includes('class="aip-act danger"')
    && PANEL_CODE.includes('@click="removeCard(card)"')
    && PANEL_CODE.includes('deletedAt: at')
    && PANEL_CODE.includes('pushUndo(')
    && PANEL.includes('移入回收站')
})

/* ───────── A3 · 一句话结论完整呈现 ───────── */
check('V493-A3 ★结论不再被行数截断：卡面与时间线两处 line-clamp 都已移除（V4.9.2 只修了文本层截断，CSS 层仍在砍）', () => {
  return !PANEL.includes('.aip-card-brief {\n  display: -webkit-box')
    && !PANEL.includes('-webkit-line-clamp: 5')
    && !PANEL.includes('-webkit-line-clamp: 4')
    && PANEL.includes('.aip-card-brief {')
})

/* ───────── A4 · 画像页补周报入口 ───────── */
check('V493-A4 ★画像洞察页补上「本周资源周报」入口，与调度台走同一个 buildResourceWeeklyJob（归档键一致 ⇒ 不会多出第二张卡）', () => {
  return PROFILE_CODE.includes('async function generateResourceWeekly')
    && PROFILE_CODE.includes("await import('@/shared/ai/resourceWeekly')")
    && PROFILE_CODE.includes('buildResourceWeeklyJob({ d: store.data!, persist: () => store.persist() })')
    && PROFILE_CODE.includes('@click="generateResourceWeekly"')
    && PROFILE_CODE.includes('<AiDrawer v-if="weeklyJob" :job="weeklyJob" @close="weeklyJob = null" />')
    && PROFILE_CODE.includes("import type { AiJob } from '@/shared/ai/job'")
})

/* ───────── A5 · 第三视图改名（负锚：不再与「策展台」撞名） ───────── */
check('V493-A5 ★方向台第三视图已改名「六层全景」：用户可见文案里不再出现「策展模式」（与「策展台」是两个东西）', () => {
  return !WS.includes('>策展模式</button>')
    && read('/newtab/views/CompassTree.vue').includes('>六层全景</button>')
    && read('/newtab/components/compass/CompassPano.vue').includes('> 六层全景</button>')
    && read('/manifest.ts').includes("description: '打开方向树六层全景'")
    && read('/shared/utils/shortcuts.ts').includes("'打开方向树六层全景'")
    && read('/newtab/views/settings/SettingsShortcutsPanel.vue').includes("'open-compass-curation': '打开方向树六层全景'")
})

/* ───────── B1 · 论证卡（此前零展示面 + 零创建入口） ───────── */
check('V493-B1 ★论证卡补齐「新建 + 列表 + 删除」完整面：此前 openNewArgument 早就在却模板零消费，用户既建不出也看不见', () => {
  return WS_CODE.includes('argOpen, argDraft, openNewArgument, saveArgument, argCardsOfWs, deleteArgument')
    && WS_CODE.includes('@click="openNewArgument"')
    && WS_CODE.includes('v-for="a in argCardsOfWs"')
    && WS_CODE.includes('@click="deleteArgument(a)"')
    && WS_CODE.includes('v-model="argDraft.title"')
    && WS.includes('论证卡只服务本策展台的叙事')
})

/* ───────── B2 · 自定义字段可填值 ───────── */
check('V493-B2 ★自定义字段的字符串值用户可改（原先只有 AI 能写、表单是只读 code）；非字符串值仍只读，兑现「AI 不改字段类型」', () => {
  return FORM_CODE.includes('function setCustomValue(key: string, value: string)')
    && FORM_CODE.includes('editable: typeof value === \'string\'')
    && FORM_CODE.includes('v-if="entry.editable"')
    && FORM_CODE.includes('setCustomValue(entry.key,')
    && FORM_CODE.includes('typeof fields[key] !== \'string\'') /* 非字符串不许写 */
})

/* ───────── B3 · 好奇心卡挂资源 ───────── */
check('V493-B3 ★好奇心卡挂资源补 UI（curioSupportLinks 此前有完整增删索引却零 UI）：只写关系表，不给卡本体加字段（卡间零挂载红线）', () => {
  return CURIO_CODE.includes("import { addCurioSupportLink, removeCurioSupportLink } from '@/shared/utils/supportLinks'")
    && CURIO_CODE.includes('function addCurioSupport(')
    && CURIO_CODE.includes('function removeCurioSupport(')
    && CURIO_CODE.includes('addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: \'manual\' })')
    && CURIO_CODE.includes('v-for="row in curioSupportRows"')
    && CURIO_CODE.includes('v-for="r in supportCandidates"')
    && !/curiosity\.resourceIds|curio\.resourceIds/.test(CURIO_CODE) /* 红线：不许给好奇心卡加资源 id 字段 */
})

/* ───────── B4 · FocusSlot 死枚举 ───────── */
check('V493-B4 ★FocusSlot.sourceType 收窄为 task|topic|text：resource/curiosity 零创建入口、零处理分支，且与「今日三件事＝任务与选题共用」口径冲突', () => {
  return /sourceType: 'task' \| 'topic' \| 'text'/.test(MODELS)
    && !/sourceType: 'task' \| 'topic' \| 'resource' \| 'curiosity' \| 'text'/.test(MODELS)
    && read('/newtab/views/useCompassHomeDetail.ts').includes("const raw = slot.sourceType as string") /* 存量库兜底 */
})

/* ───────── B5 · 未归档口径统一 ───────── */
check('V493-B5 ★「未归档」两处同源：调度台任务工作面改调 taskArchiveIssue（未挂项目/项目失效/未挂指标/指标失效），不再自己写 !projectId || !metricId', () => {
  return TASKWORK.includes("const { taskArchiveIssue } = useCompass()")
    && TASKWORK.includes('liveTasks.value.filter(task => !!taskArchiveIssue(task)).length')
    && TASKWORK.includes("if (quick === 'unarchived' && !taskArchiveIssue(task)) return false")
    && !TASKWORK.includes('liveTasks.value.filter(task => !task.projectId || !task.metricId).length')
    && !TASKWORK.includes("if (quick === 'unarchived' && task.projectId && task.metricId) return false")
})

/* ───────── C1 · 资源卡详情两模块可拉伸 ───────── */
check('V493-C1 ★「我的注解」「使用场景」都能自由拉伸：夹取范围与起步高度改为调用方显式传，下限放到 56px、上限 640px', () => {
  return TAHEIGHT.includes('def = 180, min = 100, max = 420')
    && TAHEIGHT.includes('Math.min(max, Math.max(min,')
    && FORM_CODE.includes('useTaHeight(props.heightKey, store.ui, 128, 56, 640)')
    && FORM_CODE.includes('useTaHeight(`${props.heightKey}-usage`, store.ui, 96, 56, 640)')
})
check('V493-C1b ★「使用场景」接上与「我的注解」同一套手柄 + 高度记忆；原生 resize-y 已撤（拖完就丢，等于没有记忆）', () => {
  /* 负锚只圈 `.ref-usage` 这一条规则 —— 自定义字段输入框仍保留原生纵向拉伸，不能被误伤。 */
  const usageRule = FORM.slice(FORM.indexOf('.ref-usage {'), FORM.indexOf('.ref-usage-note'))
  return FORM_CODE.includes('v-model="model.usageScenario" :style="{ height: usageH + \'px\' }"')
    && FORM_CODE.includes('@mousedown="startUsageResize"')
    && usageRule.includes('resize: none')
    && !usageRule.includes('resize: vertical')
})
