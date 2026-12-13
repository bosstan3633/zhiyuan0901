/**
 * R157 · AI 入口注册表（能力矩阵的**唯一真源**）
 *
 * 设计拍板（2026-09-23，谭老板确认）：
 *  ① **纯声明表**——本文件只含静态常量，**零 import、零运行时依赖**（连 type import 都不引）。
 *     17 个工厂与 14 个宿主**一行不改**；"登记"由 scripts/entry-matrix.cjs 做双向对账强制：
 *     源码里出现的每个 AI 入口必须在表内（漏登记即红），表内每条声明必须与源码一致（漂移即红）。
 *  ② 覆盖**全部 AI 能力入口**：job 型（走 build*Job 工厂）、inline 型（宿主内联 job）、
 *     search 型（不建 job 的检索类，如全局 AI 检索 / R161 镜像弹窗检索）。
 *  ③ 粒度 = **功能身份**（同一工厂在多个宿主复现只算一条，hosts 列全）。
 *     由此 R154 手写的「23 入口」口径被代码口径取代：见交付说明的对账节。
 *
 * 为什么是声明表而不是运行时 register()：
 *  - 注册表一旦被入口 chunk 触达，就会把 17 个工厂一起拉进首屏——直接破「启动零 AI」；
 *  - 单向真源（表 ← 对账 ← 源码）不会出现"表和代码各说各话"的双写漂移。
 *
 * 字段速记：
 *  - kind      job=走 build*Job 工厂 | inline=宿主内联 job | search=不建 job 的检索
 *  - factory   工厂函数名（job 型必填）；anchor = inline 型的宿主函数名
 *  - hosts     全部挂载文件（src 相对路径）；factoryFile = 工厂所在文件
 *  - caps      能力声明（entry-matrix 会逐项回源码对账，声明了源码没有=红，反之亦然）
 *  - family    proactive=我要 AI 干活（R158 → 命令面板「AI 动作」组）| passive=AI 建议我看（R158 → 建议流）。
 *              R158 已按拍板定稿：主动 18 / 被动 4（cross-deck · thesis-drift · task-recommend · dormant-scan）。
 *  - panel     R158 命令面板呈现声明（纯数据，执行时面板才懒加载对应宿主/AI 栈）：
 *              nav=关闭面板并跳 route（上下文型入口跳到宿主台面，按提示就地使用）；
 *              popup=打开全局弹窗（AI 建议流）；hidden=不进面板（面板本体/弹窗内入口）。
 */

export type AiEntryKind = 'job' | 'inline' | 'search'
export type AiEntryFamily = 'proactive' | 'passive'

/** R158 · 命令面板呈现声明（零运行时依赖：route/popup 都是字面量，由 GlobalPopups 解释执行） */
export interface AiPanelDecl {
  /** 图标名（shared/components/Icon.vue ICONS 键；未知名回落 compass） */
  icon: string
  /** nav=跳转 route | popup=打开全局弹窗 popup | hidden=不进面板 */
  mode: 'nav' | 'popup' | 'hidden'
  /** nav 目标路由（mode:'nav' 必填） */
  route?: string
  /** popup 弹窗名（mode:'popup' 必填，GlobalPopups openPanel 认名） */
  popup?: string
  /** 面板副标题（说明"到哪/怎么用"，nav 型必填） */
  hint?: string
}

export interface AiEntryCaps {
  /** R154 左栏「当前形态」——false 即单栏形态（R154 缺口「17 个入口仍单栏」的机器口径） */
  before?: boolean
  /** 左右栏关系：pair=逐行对照（缺省）/ context=左栏只是投料上下文 */
  paneMode?: 'pair' | 'context'
  /** 影响面条（R154 契约已有、消费面未接——矩阵裸露这件事） */
  impact?: boolean
  /** 采纳前二次确认（R154 契约已有、消费面未接） */
  confirm?: boolean
  /** 头部步骤条（R154 契约已有、消费面未接） */
  steps?: boolean
  /** 角色选择器（job.persona 或 ctx.personaId/onPersona 通道） */
  persona?: boolean
  /** 一次性指令作用域字面量（须与源码逐字一致；true = 动态拼装，由工厂测试守作用域） */
  promptScope?: string | true
  /** 次采纳通道 */
  secondary?: boolean
  /** 模型回叙事文本（报告型），跳过 JSON 提取 */
  rawText?: boolean
  /** 报告型自动落卡（withReport） */
  autoReport?: boolean
  /** 「存为卡」再存一次通道（withReport 附带） */
  resave?: boolean
  /** 自定义 run（接管多轮调用；R154 曾记载四个入口"自带 run"，矩阵实证已不存在） */
  run?: boolean
  /** 采纳=直接写库（R154 拍板①；报告型无 apply 即纯参考） */
  apply?: boolean
}

export interface AiEntryDecl {
  id: string
  title: string
  family: AiEntryFamily
  kind: AiEntryKind
  factory?: string
  factoryFile?: string
  /** inline 型的宿主函数名 / search 型的关键函数名（对账锚点） */
  anchor?: string
  /** 全部挂载文件（src 相对路径，含主宿主） */
  hosts: string[]
  caps: AiEntryCaps
  /** R158 · 命令面板呈现声明（缺省 = hidden，即暂不进面板） */
  panel?: AiPanelDecl
  note?: string
}

export const AI_ENTRIES: AiEntryDecl[] = [
  // ── 1. 采集与赋能（统一深读直写引擎） ───────────────────────────────────
  {
    id: 'card-enrich', title: '资源卡 AI 深读赋能', family: 'proactive', kind: 'job',
    factory: 'enqueueResourceAutoEnrich', factoryFile: 'shared/ai/resourceAutoEnrich.ts',
    hosts: ['newtab/views/ResourceLibraryHome.vue', 'newtab/components/ResourceDetailDrawer.vue'],
    caps: { apply: true, before: true, promptScope: 'enrich:card' },
    panel: { icon: 'sparkle', mode: 'nav', route: '/', hint: '资源池单卡 / 整夹 / 批量免审核直写（自动深读链接正文）' },
  },
  // ── 2. 管理与两级标签治理 ──────────────────────────────────────────────
  {
    id: 'tag-govern', title: '两级标签体检与归并', family: 'proactive', kind: 'job',
    factory: 'buildTagGovernJob', factoryFile: 'shared/ai/govern.ts',
    hosts: ['newtab/views/GlobalSettings.vue', 'newtab/views/ProfileInsights.vue', 'newtab/views/useGlobalSettingsPanels.ts'],
    caps: { apply: true },
    panel: { icon: 'layers', mode: 'nav', route: '/settings', hint: '设置页 · 两级标签体系' },
  },
  {
    id: 'tag-blueprint', title: '标签整体梳理·蓝图', family: 'proactive', kind: 'job',
    factory: 'buildTagBlueprintJob', factoryFile: 'shared/ai/govern.ts',
    hosts: ['newtab/views/GlobalSettings.vue', 'newtab/views/useGlobalSettingsPanels.ts'],
    caps: { apply: true },
    panel: { icon: 'layout', mode: 'nav', route: '/settings', hint: '设置页 · 两级标签体系' },
  },
  {
    id: 'tag-assign', title: '未打标/粗打标批量归架', family: 'proactive', kind: 'job',
    factory: 'buildTagAssignJob', factoryFile: 'shared/ai/govern.ts',
    hosts: ['newtab/views/GlobalSettings.vue', 'newtab/views/useGlobalSettingsPanels.ts'],
    caps: { apply: true },
    panel: { icon: 'folder', mode: 'nav', route: '/settings', hint: '设置页 · 两级标签体系' },
  },
  {
    id: 'trash-rescue', title: '回收站 AI 捞回', family: 'proactive', kind: 'job',
    factory: 'buildTrashRescueJob', factoryFile: 'shared/ai/govern.ts',
    hosts: ['newtab/views/GlobalSettings.vue', 'newtab/views/RecycleBin.vue', 'newtab/views/useGlobalSettingsPanels.ts'],
    caps: { apply: true },
    panel: { icon: 'trash', mode: 'nav', route: '/recycle', hint: '设置页 · 回收站顶栏发起' },
  },
  // ── 3. 自定义时间段全量与注意力分析 & 常用夹专项诊断 ───────────────────
  {
    id: 'period-analytics', title: '自定义时间段资源与注意力分析', family: 'proactive', kind: 'inline',
    anchor: 'runPeriodAiAnalysis',
    hosts: ['newtab/views/ProfileInsights.vue'],
    caps: { run: true },
    panel: { icon: 'calendar', mode: 'nav', route: '/profile', hint: '画像洞察 · 自定义起止日期全量分析' },
  },
  {
    id: 'folder-analytics', title: '指定常用夹 AI 专项诊断', family: 'proactive', kind: 'inline',
    anchor: 'runFolderAiAnalysis',
    hosts: ['newtab/views/ResourceLibraryHome.vue', 'newtab/views/ProfileInsights.vue'],
    caps: { run: true },
    panel: { icon: 'folder', mode: 'nav', route: '/', hint: '资源池左侧常用夹悬停「诊断」发起' },
  },
  {
    id: 'resource-weekly', title: '资源周报', family: 'proactive', kind: 'job',
    factory: 'buildResourceWeeklyJob', factoryFile: 'shared/ai/resourceWeekly.ts',
    hosts: ['newtab/views/ProfileInsights.vue'],
    caps: { promptScope: 'insight:weekly', run: true },
    panel: { icon: 'calendar', mode: 'nav', route: '/profile', hint: '画像洞察页顶栏发起' },
  },
  // ── 4. 调用、复用与策展找支撑卡 ────────────────────────────────────────
  {
    id: 'global-search', title: '全局语义检索（问库）', family: 'proactive', kind: 'search',
    anchor: 'semanticSearch',
    hosts: ['newtab/components/useGlobalPopupsSearch.ts'],
    caps: {},
  },
  {
    id: 'mirror-search', title: '策展台 AI 找支撑资源', family: 'proactive', kind: 'search',
    anchor: 'semanticSearch',
    hosts: ['newtab/composables/usePyramid.ts'],
    caps: {},
    panel: { icon: 'search', mode: 'nav', route: '/', hint: '策展台任意节点「关联资源」弹窗内发起' },
  },
  {
    id: 'evidence', title: '策展节点语义找证据', family: 'proactive', kind: 'job',
    factory: 'buildEvidenceJob', factoryFile: 'shared/ai/batchG.ts',
    hosts: ['newtab/components/EvidenceMenuItem.vue'],
    caps: { apply: true },
    panel: { icon: 'search', mode: 'nav', route: '/', hint: '策展节点内从资源池智能匹配支撑卡' },
  },
]

/** 能力矩阵的列（entry-matrix.cjs 的输出顺序与此一致；新增能力键两处同步） */
export const AI_CAP_KEYS = [
  'before', 'paneMode', 'impact', 'confirm', 'steps', 'persona',
  'promptScope', 'secondary', 'autoReport', 'resave', 'run', 'apply',
] as const
