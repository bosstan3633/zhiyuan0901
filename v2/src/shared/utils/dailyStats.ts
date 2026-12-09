/**
 * R172-T2（04-67 §7.2 / §7.3 / §7.4 / §7.5）：按日聚合引擎 `zy_daily_stats`
 *
 * 为什么有它：年度热力图要 366 天的「加权分 + 有效动作」、概览带要「截至某天的库容」，
 * 这两件事都要求**按日的时间序列**。现成的 `zy_event_log` 是明细（5000 条滚动淘汰，
 * 老日子会被挤掉），`zy_stats_v1` 只有 WRR 累计 —— 都不够。本键是**只增不淘汰**的聚合快照。
 *
 * 设计要点：
 *  - **事件为主**：create / call / delete / purge / restore / status 六类由 `zy_event_log` 折叠而来
 *  - **字段为辅**：推进三维（子任务完成 / 今日三件事完成 / 卡↔资源关联）不在事件里，从卡字段按时间戳归日
 *  - **前缀和查询**：`stockAt()` 累加 `Σ(c − del)` 即可得"截至某天库容"，**不重扫全库**（04-67 §8.3 性能红线）
 *  - **防刷分**：同卡同日第 2 次起调出计 0.5；采集后 24h 内即软删，该笔采集分 ×0.3
 *  - **零迁移**：无键时 `buildDailyStats` 从事件现算；`fullSince` 首日落定
 *
 * 已知口径边界（诚实登记，未编造）：
 *  - `link`（链接卡）**无增删事件**（资源卡 URL 字段变更不入日志）⇒ 历史逐日 link 库容不可重建；
 *    当前值由调用方按真实库传入，逐日 delta 记 0（`DAILY_LINK_TRACKED = false`）。
 *  - `sub` 只统计**有 `doneAt`** 的子任务（R172-T2 新增字段）；历史已完成项无时刻，跳过不伪造。
 *  - `system` 摘要事件（批量导入/回滚）不计入日聚合 —— 否则一次导入会把某一天灌成一个假峰值。
 */
import type { AppData } from '@/shared/models'
import type { CardEvent, CardKind } from '@/shared/utils/eventLog'
import { K } from '@/shared/storage/keys'
import { dateKey } from '@/shared/utils'

export const DAILY_STATS_KEY = K.DAILY_STATS
/** R172-T2：link 逐日 delta 尚无事件源（见文件头「已知口径边界」） */
export const DAILY_LINK_TRACKED = false

/* ================= 加权表（04-67 §7.2 · 全站单一真源） ================= */

/**
 * 分值表初值——上线后按真实库校准（R2 阶段 Q3 拍板）。
 * ★ 规格张力已由**产品拍板收口**：04-67 §7.2 给「子任务完成 = 0.8」，但 R166 定案 3 明确
 *   「子任务完成态**不进**成熟度与周报计分」。本轮按**更保守的定案 3** 落地 —— `subtask: 0`
 *   （不参与加权分，故也不影响热力图档位）。
 *
 * 口径边界（诚实登记，未外延）：本次只把**分值**收回 0，**件数**口径不动 ——
 * `DayRec.sub` 仍计入「推进」与「有效动作件数」，`runRules` 的 R3/R5 仍以它作"完成项"凭据。
 * 若后续要求"件数也不计"，那是另一条更宽的裁决，需同时改 `kpisOf` 的转化项与 R3/R5 判据。
 */
export const W = {
  cRes: 1.0, cCurio: 1.2, cTask: 1.5,
  call: 1.0,
  sCurioDoing: 1.5, sCurioDone: 2.5, sCurioShelf: 0.5,
  sTaskDoing: 1.5, sTaskDone: 3.0,
  edit: 0.8, outcome: 3.0,
  subtask: 0, focus: 2.5, link: 1.0
} as const

/** 分数口径表（概览带「⚖ 分数口径」14 行，F5 验收要求逐行可核对） */
export const W_ROWS: readonly (readonly [string, number])[] = [
  ['采集 · 资源卡', W.cRes], ['采集 · 好奇卡', W.cCurio], ['采集 · 任务卡', W.cTask],
  ['调出 · 任一卡', W.call],
  ['状态 · 好奇 → 探索中', W.sCurioDoing], ['状态 · 好奇 → 已求证', W.sCurioDone],
  ['状态 · 好奇 → 已搁置', W.sCurioShelf],
  ['状态 · 任务 → 进行中', W.sTaskDoing], ['状态 · 任务 → 已完成', W.sTaskDone],
  ['今日三件事完成', W.focus], ['任务↔资源关联采纳', W.link],
  ['卡片内容修改', W.edit], ['选题发布 / 策展成果导出', W.outcome]
] as const

/** V4.7.6 起同卡同类当日只计首次；常量仅保留给历史口径判据对照。 */
export const CALL_REPEAT_FACTOR = 0.5
export const QUICK_DELETE_FACTOR = 0.3
const QUICK_DELETE_MS = 24 * 3600 * 1000

/* ================= 六档语义（04-67 §7.3 · L2 档位语义化） ================= */

export const LV_NAME = ['静默', '轻触', '常规', '高负荷', '冲刺', '满格'] as const
export const LV_DESC = ['这天没动', '收了几张、翻了几下', '正常干活的一天', '比平时干得多', '明显超出常态', '一年里最猛的那几天'] as const
export const LV_RANGE = ['0 分', '1–8 分', '9–18 分', '19–32 分', '33–52 分', '≥53 分'] as const

/** 固定阈值（跨年可比）；UI 只显示语义名，分数区间仅出现在 tooltip 与分数口径表 */
export function levelOf(w: number): number {
  return !w ? 0 : w <= 8 ? 1 : w <= 18 ? 2 : w <= 32 ? 3 : w <= 52 ? 4 : 5
}
export const levelName = (w: number): string => LV_NAME[levelOf(w)]
export const levelDesc = (w: number): string => LV_DESC[levelOf(w)]
export const levelRange = (w: number): string => LV_RANGE[levelOf(w)]

/* ================= 按日记录 ================= */

export interface KindCount { res: number; curio: number; task: number; topic: number }
export interface StatusCount { curio: number; task: number; topic: number }
export interface DayRec {
  /** 采集（分卡种） */
  c: KindCount
  /** 删除（分卡种）——软删即"移出在库集合"，purge 不重复计 */
  del: KindCount
  /** 状态变更（分卡种；资源卡无 status 语义） */
  s: StatusCount
  /** 调出次数（call 事件） */
  u: number
  /** 推进合计 = sub + focus + link */
  d: number
  /** 推进三维明细 */
  sub: number
  focus: number
  link: number
  edit: number
  outcome: number
  /** ★ 存量净变化（时间绑定的数据基础）：add = 新增 + 恢复；del = 软删 */
  x: { add: number; del: number }
  /** 当日加权分（1 位小数） */
  w: number
}

export interface StockBase { res: number; task: number; curio: number; topic: number; link: number }
export interface DailyStats { v: 1; days: Record<string, DayRec>; fullSince: string; base: StockBase }

export function emptyDay(): DayRec {
  return {
    c: { res: 0, curio: 0, task: 0, topic: 0 }, del: { res: 0, curio: 0, task: 0, topic: 0 },
    s: { curio: 0, task: 0, topic: 0 }, u: 0, d: 0, sub: 0, focus: 0, link: 0, edit: 0, outcome: 0,
    x: { add: 0, del: 0 }, w: 0
  }
}

/** 有效动作件数（R3 主数字）= 采集 + 调出 + 状态变更 + 推进 的**条数**总和（不加权） */
export function actsOf(r: DayRec): number {
  return r.c.res + r.c.curio + r.c.task + r.c.topic + r.u + r.s.curio + r.s.task + r.s.topic + r.d + r.edit + r.outcome
}

const round1 = (n: number): number => Math.round(n * 10) / 10
const kindKeyOf = (k: CardKind): keyof KindCount => (
  k === 'resource' ? 'res' : k === 'curiosity' ? 'curio' : k === 'topic' ? 'topic' : 'task'
)
const dayOf = (ts: number): string => dateKey(new Date(ts))

function normalizeKindCount(value?: Partial<KindCount> | null): KindCount {
  return {
    res: Number(value?.res) || 0,
    curio: Number(value?.curio) || 0,
    task: Number(value?.task) || 0,
    topic: Number(value?.topic) || 0,
  }
}

function normalizeStatusCount(value?: Partial<StatusCount> | null): StatusCount {
  return {
    curio: Number(value?.curio) || 0,
    task: Number(value?.task) || 0,
    topic: Number(value?.topic) || 0,
  }
}

function normalizeDayRec(value?: Partial<DayRec> | null): DayRec {
  const base = emptyDay()
  if (!value) return base
  return {
    ...base,
    ...value,
    c: normalizeKindCount(value.c),
    del: normalizeKindCount(value.del),
    s: normalizeStatusCount(value.s),
    x: { add: Number(value.x?.add) || 0, del: Number(value.x?.del) || 0 },
  }
}

/** 状态变更的目标态权重（04-67 §7.2；`todo` 回退不计分） */
function statusWeight(kind: CardKind, to?: string): number {
  if (kind === 'curiosity') {
    if (to === 'doing') return W.sCurioDoing
    if (to === 'done') return W.sCurioDone
    if (to === 'shelf') return W.sCurioShelf
    return 0
  }
  if (kind === 'task') {
    if (to === 'doing') return W.sTaskDoing
    if (to === 'done') return W.sTaskDone
    return 0
  }
  return 0
}

/**
 * 同卡同日只保留最终一次状态事件。
 *
 * 为什么不能“先遇到谁算谁”：画像页按新→旧传入事件，快照落盘按旧→新传入；
 * 同一张任务卡今天 todo → doing → done，两个入口会分别取 doing / done。
 * 这里统一按事件时间选最后状态，时间相同再按事件 id 做确定性排序，
 * 保证正序、倒序输入结果一致。
 */
function finalStatusEvents(events: CardEvent[]): Map<string, CardEvent> {
  const out = new Map<string, CardEvent>()
  for (const e of events) {
    if (e.action !== 'status' || e.kind === 'system') continue
    const key = `${dayOf(e.ts)}|${e.kind}|${e.cardId}`
    const prev = out.get(key)
    if (!prev || e.ts > prev.ts || (e.ts === prev.ts && e.id > prev.id)) out.set(key, e)
  }
  return out
}

/**
 * 折叠事件 + 卡字段 → 按日聚合。
 * @param base   年份起始库容（§7.5）；调用方按真实库传，缺省 0
 * @param nowTs  用于 `fullSince` 兜底（无任何事件时）
 */
export function buildDailyStats(data: AppData, events: CardEvent[], base?: StockBase, nowTs = Date.now()): DailyStats {
  const days: Record<string, DayRec> = {}
  const rec = (k: string): DayRec => days[k] || (days[k] = emptyDay())
  /** 采集记分先入暂存，等"24h 内软删 ×0.3"判完再并入 `w` */
  const createScore = new Map<string, { day: string; pts: number; cardId: string; ts: number }>()
  const scoredActions = new Set<string>()
  const finalStatus = finalStatusEvents(events)

  /* ---- pass 1：事件折叠 ---- */
  for (const e of events) {
    if (e.kind === 'system') continue
    /* V4.9.0：AI 洞察报告是**系统自己写的产物**，不是用户的采集/推进行为 —— 整段跳过。
       ★为什么必须在这里拦而不是只让 `createWeightOf` 返回 0：`kindKeyOf` 对未知卡型兜底落
       `task` 桶，所以只把权重归零仍会 `r.c.task++` / `r.x.add++` / `r.edit++`，「持续活跃」
       与库容读数照样被一张洞察卡顶高。权重归零是**不够的**，件数也必须不入账。
       时间轴与卡池仍能单独筛选洞察卡（走 `eventLog` 的流水，不经过本引擎）。 */
    if (e.kind === 'aiInsight') continue
    const kind = e.kind as CardKind
    const kk = kindKeyOf(kind)
    const r = rec(dayOf(e.ts))
    switch (e.action) {
      case 'create': {
        r.c[kk]++; r.x.add++
        const pts = kind === 'resource' ? W.cRes : kind === 'curiosity' ? W.cCurio : W.cTask
        createScore.set(`${e.cardId}|${e.ts}`, { day: dayOf(e.ts), pts, cardId: e.cardId, ts: e.ts })
        break
      }
      case 'call': {
        const key = `${dayOf(e.ts)}|${e.cardId}`
        if (scoredActions.has(`call|${key}`)) break
        scoredActions.add(`call|${key}`)
        r.u++
        r.w += W.call
        break
      }
      case 'delete':
        r.del[kk]++; r.x.del++
        break
      case 'purge':
        // 已在软删时计入"移出在库集合"，此处不再动 x.del（否则同一张卡算两次）
        break
      case 'restore':
        r.x.add++
        break
      case 'status':
        if (finalStatus.get(`${dayOf(e.ts)}|${e.kind}|${e.cardId}`) !== e) break
        if (kind === 'curiosity') r.s.curio++
        else if (kind === 'task') r.s.task++
        else if (kind === 'topic') r.s.topic++
        r.w += statusWeight(kind, e.to)
        break
      case 'edit':
        if (scoredActions.has(`edit|${dayOf(e.ts)}|${e.cardId}`)) break
        scoredActions.add(`edit|${dayOf(e.ts)}|${e.cardId}`)
        r.edit++; r.w += W.edit
        break
      case 'outcome':
        if (scoredActions.has(`outcome|${dayOf(e.ts)}|${e.cardId}`)) break
        scoredActions.add(`outcome|${dayOf(e.ts)}|${e.cardId}`)
        r.outcome++; r.w += W.outcome
        break
    }
  }
  /* ---- pass 2：采集分（含"24h 内即软删 ×0.3"修正） ---- */
  const deleteTsByCard = new Map<string, number[]>()
  for (const e of events) {
    if (e.action !== 'delete') continue
    const arr = deleteTsByCard.get(e.cardId) || []
    arr.push(e.ts)
    deleteTsByCard.set(e.cardId, arr)
  }
  for (const c of createScore.values()) {
    const dels = deleteTsByCard.get(c.cardId)
    const quick = !!dels && dels.some((t) => t >= c.ts && t - c.ts <= QUICK_DELETE_MS)
    rec(c.day).w += quick ? c.pts * QUICK_DELETE_FACTOR : c.pts
  }

  /* ---- pass 3：推进三维（卡字段，按时间戳归日） ---- */
  // ① 今日三件事完成（FocusSlot.doneAt 已存在）
  const scoredFields = new Set<string>()
  for (const [dayKeyStr, slots] of Object.entries(data.dailyFocus || {})) {
    for (const s of slots || []) {
      if (!s || !s.done) continue
      const day = s.doneAt ? dayOf(s.doneAt) : dayKeyStr
      const r = rec(day)
      const key = `focus|${day}|${s.sourceType}:${s.sourceId || s.id}`
      if (scoredFields.has(key)) continue
      scoredFields.add(key)
      r.focus++; r.d++; r.w += W.focus
    }
  }
  // ② 卡↔资源关联采纳（SupportLink.createdAt）
  for (const l of data.supportLinks || []) {
    if (!l || !l.createdAt) continue
    const r = rec(dayOf(l.createdAt))
    const taskId = (l as { taskId?: string }).taskId || ''
    const resourceId = (l as { resourceId?: string }).resourceId || l.id
    const key = `link|${dayOf(l.createdAt)}|${taskId}:${resourceId}`
    if (scoredFields.has(key)) continue
    scoredFields.add(key)
    r.link++; r.d++; r.w += W.link
  }
  // ③ 子任务完成（Subtask.doneAt；R172-T2 新增，历史项无时刻则跳过）
  for (const t of data.tasks || []) {
    for (const s of t.subtasks || []) {
      if (!s || !s.done || !s.doneAt) continue
      const r = rec(dayOf(s.doneAt))
      r.sub++; r.d++; r.w += W.subtask
    }
  }

  /* ---- 收口：权重取 1 位小数、清掉空日 ---- */
  for (const k of Object.keys(days)) days[k].w = round1(days[k].w)
  const keys = Object.keys(days).sort()
  return {
    v: 1,
    days,
    fullSince: keys[0] || dayOf(nowTs),
    base: base || { res: 0, task: 0, curio: 0, topic: 0, link: 0 }
  }
}

/* ================= 今日分拆解（画像页解释层） ================= */

export interface DayScoreItem {
  key: string
  label: string
  count: number
  points: number
}

export interface DayScoreBreakdown {
  total: number
  level: number
  levelName: string
  levelRange: string
  items: DayScoreItem[]
  /** “有动作但不计分”的件数：0 分最终状态（任务/好奇心回待办、选题状态）；历史子任务仅保留只读完成计数。 */
  zeroScoreCount: number
  residual: number
}

const SCORE_KIND_LABEL: Record<CardKind, string> = {
  resource: '资源',
  curiosity: '好奇心',
  task: '任务',
  topic: '选题',
  /* V4.9.0：AI 洞察卡**不参与热力计分** —— 用户拍板「热力与知源指数业务读数继续使用现役口径」。
     标签留着只为让 `Record<CardKind, …>` 穷举通过；`createWeightOf` 对它返回 0，
     且 `flushCardEvents` 之外的计分入口不会喂进 aiInsight。 */
  aiInsight: 'AI 洞察',
}

function createWeightOf(kind: CardKind): number {
  /* V4.9.0：AI 洞察报告是系统自己写的产物，不是用户采集行为 ⇒ 采集权重 0，不进热力。 */
  if (kind === 'aiInsight') return 0
  return kind === 'resource' ? W.cRes : kind === 'curiosity' ? W.cCurio : W.cTask
}

/**
 * 把某一天的 `DayRec.w` 拆成用户可读的行为明细。
 *
 * 约束：`items.points` 之和必须等于 `total`。状态推进的目标态可能混合
 * doing/done/shelf，不能用一个固定权重冒充；因此状态分优先由最终状态事件计算，
 * 事件已被日志淘汰或来自旧快照时，用“其他 / 历史快照”残差补齐。
 */
export function explainDayScore(rec: DayRec, events: CardEvent[], day: string): DayScoreBreakdown {
  const r = normalizeDayRec(rec)
  const total = round1(r.w)
  const items: DayScoreItem[] = []
  const finalStatus = finalStatusEvents(events)
  const deletesByCard = new Map<string, number[]>()

  for (const e of events) {
    if (e.action !== 'delete') continue
    const arr = deletesByCard.get(e.cardId) || []
    arr.push(e.ts)
    deletesByCard.set(e.cardId, arr)
  }

  const createGroups = new Map<CardKind, { count: number; points: number }>()
  for (const e of events) {
    if (e.action !== 'create' || e.kind === 'system' || dayOf(e.ts) !== day) continue
    const kind = e.kind as CardKind
    const quick = (deletesByCard.get(e.cardId) || []).some(t => t >= e.ts && t - e.ts <= QUICK_DELETE_MS)
    const pts = createWeightOf(kind) * (quick ? QUICK_DELETE_FACTOR : 1)
    const prev = createGroups.get(kind) || { count: 0, points: 0 }
    prev.count++
    prev.points = round1(prev.points + pts)
    createGroups.set(kind, prev)
  }
  for (const kind of ['resource', 'curiosity', 'task', 'topic'] as const) {
    const group = createGroups.get(kind)
    if (!group) continue
    items.push({
      key: `create-${kind}`,
      label: `采集 · ${SCORE_KIND_LABEL[kind]}`,
      count: group.count,
      points: round1(group.points),
    })
  }

  const statusGroups = new Map<CardKind, { count: number; points: number }>()
  const zeroStatusGroups = new Map<CardKind, number>()
  for (const e of finalStatus.values()) {
    if (dayOf(e.ts) !== day || e.kind === 'system') continue
    const kind = e.kind as CardKind
    const pts = statusWeight(kind, e.to)
    if (pts <= 0) {
      if (kind === 'task' || kind === 'curiosity') {
        zeroStatusGroups.set(kind, (zeroStatusGroups.get(kind) || 0) + 1)
      }
      continue
    }
    const prev = statusGroups.get(kind) || { count: 0, points: 0 }
    prev.count++
    prev.points = round1(prev.points + pts)
    statusGroups.set(kind, prev)
  }
  for (const kind of ['task', 'curiosity'] as const) {
    const group = statusGroups.get(kind)
    if (!group) continue
    items.push({
      key: `status-${kind}`,
      label: `状态推进 · ${SCORE_KIND_LABEL[kind]}`,
      count: group.count,
      points: round1(group.points),
    })
  }

  let zeroScoreCount = r.s.topic
  for (const kind of ['task', 'curiosity'] as const) {
    const count = zeroStatusGroups.get(kind) || 0
    if (!count) continue
    zeroScoreCount += count
    items.push({
      key: `status-${kind}-zero`,
      label: `状态变更 · ${SCORE_KIND_LABEL[kind]}（不计分）`,
      count,
      points: 0,
    })
  }
  if (r.s.topic > 0) {
    items.push({
      key: 'status-topic-zero',
      label: '状态变更 · 选题（不计分）',
      count: r.s.topic,
      points: 0,
    })
  }


  if (r.u > 0) items.push({ key: 'call', label: '调出卡片', count: r.u, points: round1(r.u * W.call) })
  if (r.edit > 0) items.push({ key: 'edit', label: '卡片修改', count: r.edit, points: round1(r.edit * W.edit) })
  if (r.outcome > 0) items.push({ key: 'outcome', label: '成果交付', count: r.outcome, points: round1(r.outcome * W.outcome) })
  if (r.focus > 0) items.push({ key: 'focus', label: '今日三件事完成', count: r.focus, points: round1(r.focus * W.focus) })
  if (r.link > 0) items.push({ key: 'link', label: '任务↔资源关联', count: r.link, points: round1(r.link * W.link) })

  const known = round1(items.reduce((sum, item) => sum + item.points, 0))
  const residual = round1(total - known)
  if (Math.abs(residual) >= 0.05) {
    items.push({ key: 'residual', label: '其他 / 历史快照', count: 0, points: residual })
  }

  return {
    total,
    level: levelOf(total),
    levelName: levelName(total),
    levelRange: levelRange(total),
    items,
    zeroScoreCount,
    residual,
  }
}

/* ================= 前缀和查询（时间绑定） ================= */

export interface Stock { total: number; res: number; task: number; curio: number; topic: number; link: number }

/**
 * 「截至某天的库容」——`day` 省略 = 今天（含当天）。
 * 只累加聚合记录，**不重扫全库**（04-67 §8.3 性能红线）。
 * `linkCount`：链接卡无事件源，历史逐日不可重建 ⇒ 由调用方按真实库传入当前值（见文件头边界）。
 */
export function stockAt(stats: DailyStats, day?: string, linkCount = 0): Stock {
  let res = stats.base.res, task = stats.base.task, curio = stats.base.curio, topic = stats.base.topic || 0
  for (const k of Object.keys(stats.days).sort()) {
    if (day && k > day) break
    const r = normalizeDayRec(stats.days[k])
    res += r.c.res - r.del.res
    task += r.c.task - r.del.task
    curio += r.c.curio - r.del.curio
    topic += r.c.topic - r.del.topic
  }
  res = Math.max(0, res); task = Math.max(0, task); curio = Math.max(0, curio); topic = Math.max(0, topic)
  return { res, task, curio, topic, link: Math.max(0, linkCount), total: res + task + curio + topic }
}

/** 截至今天（含）的库容；`linkCount` 同 `stockAt` */
export function stockToday(stats: DailyStats, linkCount = 0): Stock { return stockAt(stats, undefined, linkCount) }

/** 单日库容变化（分卡种 + 合计 add/del），供 F15「库容变化条」与 F2 绑定态用 */
export function deltaOf(stats: DailyStats, day: string): KindCount & { add: number; del: number } {
  const r = normalizeDayRec(stats.days[day])
  return {
    res: r.c.res - r.del.res, task: r.c.task - r.del.task, curio: r.c.curio - r.del.curio, topic: r.c.topic - r.del.topic,
    add: r.c.res + r.c.curio + r.c.task + r.c.topic, del: r.del.res + r.del.curio + r.del.task + r.del.topic
  }
}

/* ================= R174-3：落盘合并（快照补淘汰老日子，04-69 T1） ================= */

/**
 * 事件段字段分 = w 里来自「推进三维」的部分（focus/link 按权重；subtask 权重恒 0）。
 * 用途：从快照 DayRec 的 w 里剥离出事件分——日志淘汰只会饿到**事件段**，
 * 字段段（focus/supportLinks/subtask 的 doneAt 时间戳）不在日志里、重算永远权威。
 */
export function eventFieldW(r: DayRec): number {
  return round1(W.focus * r.focus + W.link * r.link)
}

/**
 * 事件日志的**边界日** E = 日志里最早一条非 system 事件的日期。
 * 滚动淘汰按条数掐头 ⇒ E 之前的日子事件全被淘汰、E 当天可能只剩后半天的幸存事件。
 */
export function boundaryDayOf(events: CardEvent[]): string {
  let min = ''
  for (const e of events) {
    if (e.kind === 'system') continue
    const d = dayOf(e.ts)
    if (!min || d < min) min = d
  }
  return min
}

/**
 * 快照合并：重建（含全部幸存事件 + 全部字段）为权威，快照只补 `≤ 边界日` 的**事件段**。
 *
 * 规则（逐日，boundary = boundaryDayOf(events)）：
 *  - k > boundary：日志完整覆盖 ⇒ 重建原样（快照对这段日子只会更旧，忽略）；
 *  - k < boundary 且重建无此日：整日取快照（字段部分两处应等值：doneAt 类字段不进日志、不会被淘汰）；
 *  - k < boundary 且重建有此日：**事件段换快照、字段段留重建**（c/del/s/u/x 取快照——
 *    边界日之前的幸存事件 ⊆ 快照事件，整段替换防双计；d/sub/focus/link 留重建——字段不被淘汰，
 *    重算更权威，连带支持链接解除/三件事反勾这类字段回退也能即时反映）；
 *    w = 快照事件分（sr.w − 字段分） + 重建字段分。
 *  - ★R176（2026-10-21 修）k == boundary（**边界日当天**）：**事件段留重建，不换快照**。
 *    病根：原先写的是「k ≤ boundary」，于是**边界日当天**也走「事件段换快照」那一支。
 *    而边界日的定义是「日志里最早一条非 system 事件的日期」——它同时是**日志幸存起点**与
 *    **当日仍在增长的那一天**。当天早些时候写过一次快照后，当天再发生的调出/删除/状态变更
 *    就只存在于重建里（还没进快照），整段换快照会把它们**抹掉**。
 *    用户可见症状：当天明明又调出了卡、又采集了卡，热力图「今天」那一格却**停在旧值不动**
 *    （调出数 u 归零、当日加权分不涨）⇒ 画像页年度热力图当天是死的。
 *    实证（R176 离线复刻：esbuild 打包**产品真实实现** + 真实数据形状跑）：
 *    重建今天 u=1 / w=2 ⇒ 合并后变成 u=0 / w=1 ⇒ 当天的新事件被陈旧快照冻住。
 *    为什么「严格早于边界日」才换快照是对的：k < boundary 的日子，其事件**已经全部落过盘**
 *    （快照写过），重建只因日志淘汰而残缺 ⇒ 换快照是**补齐**，不是覆盖；
 *    k == boundary 的日子，快照只是**当天某个时刻的切片**，重建才是当前真相 ⇒ 留重建。
 *    ★为什么不能改成「边界日取 max(快照, 重建)」：max 是逐字段比大小，
 *      而调出数 u 是**当日累计**（1 次变 2 次是增量，不是取大）——
 *      取大会把「今天 2 次调出」误当成「快照里的 1 次和重建的 2 次取大 = 2」看似对，
 *      但采集数 c/del 若当天先删后建，取大就会把「建 1 删 1」算成「建 1」（少算）、
 *      或把「删 2 建 1」算成「删 2 建 2」（多算）⇒ 增量型事件段不能用 max 合并。
 *      边界日当天「快照 ⊆ 重建」恒成立（重建含全部幸存事件），所以留重建既正确又无双计。
 *
 * base 原样透传重建值——消费方 useDashboardStats 一律按真实在库数反推校准，快照 base 不参与。
 */
export function mergeDailyStats(snap: DailyStats | null | undefined, rebuild: DailyStats, boundary: string): DailyStats {
  if (!snap || !snap.days || typeof snap.days !== 'object') return rebuild
  const days: Record<string, DayRec> = { ...rebuild.days }
  for (const k of Object.keys(snap.days)) {
    if (k > boundary) continue
    const sr = normalizeDayRec(snap.days[k])
    if (!sr) continue
    const mr = days[k] ? normalizeDayRec(days[k]) : null
    // ★R176：边界日当天留重建——快照只是当天某个时刻的切片，不代表当天此刻
    if (k === boundary) {
      if (!mr) days[k] = sr
      continue
    }
    if (!mr) { days[k] = sr; continue }
    const evW = round1(sr.w - eventFieldW(sr))
    days[k] = { ...mr, c: sr.c, del: sr.del, s: sr.s, u: sr.u, edit: sr.edit, outcome: sr.outcome, x: sr.x, w: round1(evW + eventFieldW(mr)) }
  }
  const keys = Object.keys(days).sort()
  return { v: 1, days, fullSince: keys[0] || rebuild.fullSince, base: rebuild.base }
}



export interface RangeAgg {
  days: number; act: number; W: number; acts: number
  c: KindCount; u: number; s: StatusCount
  sub: number; focus: number; link: number; d: number
  edit: number; outcome: number
  add: number; del: number
  peak: [string, number] | null
  list: [string, number][]
  activeRate: number
}
/** 闭区间 [from, to] 聚合（`week/month/custom` 三范围共用一套口径） */
export function aggregateRange(stats: DailyStats, from: string, to: string): RangeAgg {
  const out: RangeAgg = {
    days: 0, act: 0, W: 0, acts: 0,
    c: { res: 0, curio: 0, task: 0, topic: 0 }, u: 0, s: { curio: 0, task: 0, topic: 0 },
    sub: 0, focus: 0, link: 0, edit: 0, outcome: 0, d: 0, add: 0, del: 0,
    peak: null, list: [], activeRate: 0
  }
  for (const k of Object.keys(stats.days).sort()) {
    if (k < from || k > to) continue
    const r = normalizeDayRec(stats.days[k])
    out.days++; out.W += r.w
    if (r.w > 0) out.act++
    out.acts += actsOf(r)
    out.c.res += r.c.res; out.c.curio += r.c.curio; out.c.task += r.c.task; out.c.topic += r.c.topic
    out.u += r.u; out.s.curio += r.s.curio; out.s.task += r.s.task; out.s.topic += r.s.topic
    out.sub += r.sub; out.focus += r.focus; out.link += r.link; out.d += r.d
    out.edit += r.edit; out.outcome += r.outcome
    out.add += r.x.add; out.del += r.x.del
    out.list.push([k, r.w])
    if (!out.peak || r.w > out.peak[1]) out.peak = [k, r.w]
  }
  out.W = round1(out.W)
  out.activeRate = out.days ? out.act / out.days : 0
  return out
}
