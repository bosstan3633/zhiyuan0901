/**
 * V4.9.0 · AI 洞察卡「全景图」结构化纯函数。
 *
 * ★为什么是纯函数而不是组件里的 computed：
 * ① 切分规则要能被回归**真跑**（esbuild 打包后 require 实调），写在 computed 里判据读不到；
 * ② 全景图有两个宿主（画像洞察弹层 / 卡池面板），切分口径必须单源，否则两处各切一套；
 * ③ 零 DOM、零 Vue、**零 AI 二次调用** —— 全景图是「把已有正文排成图」，不是再问一次模型。
 *
 * ★结构（照设计稿逐条落）：主线带 → 叙事轨（每行 = 步骤 | 模块，**同一水平带**）→ 阅读顺序条。
 * 关键教训：不要把「左轨 nav + 右模块堆」做成两个独立容器 —— 步骤 4 会指向空白。
 * 所以这里产出的每一行都自带 `ordinal`（步骤编号）与 `items`（模块内容），二者同生共死。
 *
 * 切分规则（R1~R7，正则字面量见下方常量区，注释里不重复写以免 `*` 提前收尾块注释）：
 * R1 行切分   body 按换行切 → trim → 去空（换行是真实结构，见 ProfileInsights 的模板串拼接）
 * R2 列表前缀 「-*·•」开头或「数字 + . 、)」开头，编号留作 ordinal
 * R3 读数句   一行同时含数字与量词（% 张 条 次 个 日 天 项 页 篇）→ 读数带；上限 6 枚，超出退回要点
 * R4 句切分   一行 > 60 字且含 ≥2 个中文句末标点（。；！？）→ 按标点切，标点不吞
 *             ★只认中文标点：英文句点会把 `4.5` 误切成两段
 * R5 标题分离 「2~14 字 + 冒号 + 正文」→ 前半标题、后半正文；上限 14 字（超过就不是标签是正文）
 * R6 行动句   next-steps 段里含落点词（落点/挂在/建/转）或长度 ≤40 字 → 行动卡
 * R7 阈值     切出 <2 条 → 整段作一条要点（不硬凑格子）；>8 条 → 前 8 条 + 展开全部；
 *             单段 body >600 字 → 默认折叠到 3 条；单条 >200 字 → 4 行截断 + title 全文
 */
import type { AiInsightCard } from '../models'

/* ───────── 常量（全部写死在这里，回归按同一组数字断言） ───────── */

/** R3 读数带上限：超出退回普通要点，免得读数带挤成一面墙 */
export const METRIC_CAP = 6
/** R7 单模块默认可见条数上限 */
export const ITEM_CAP = 8
/** R7 单段 body 超过这个字数就默认折叠 */
export const LONG_BODY_CHARS = 600
/** R7 长 body 的默认可见条数 */
export const FOLD_VISIBLE = 3
/** 章节上限（与 insightTemplates 的 SECTIONS_CAP 同口径） */
export const SECTION_CAP = 20
/** 出处上限：超出显示「另有 N 条」 */
export const SOURCE_CAP = 12
/** R4 句切分的行长门槛 */
const SENTENCE_MIN_LEN = 60
/** R6 短句即行动 */
const ACTION_MAX_LEN = 40
/**
 * R3 读数提取：一**句**里所有「数字 + 量词 + 短名词」都是读数。
 * ★为什么是「提取」而不是「整句归读数带」（实跑真实形状后定的）：
 * 画像洞察的 `scope-conclusion` 正文是模型写的一段**完整叙事**，按「整句归读数带」会把
 * 「近 30 天写了 136 张卡、只推进了 105 条任务，选题层几乎空缺」整句吞成一枚读数 ——
 * 读数带变成一面墙、**症结那一步直接消失**（设计稿点名要防的「步骤指向空白」）。
 * 提取式两头都对：读数带拿到 136 张卡 / 105 条任务，叙事原句留在要点里承担判断。
 */
/**
 * R3 读数形态：数字 + 量词 + 可选短名词（最多 4 字，且不能是动词/虚词开头）。
 * ★为什么要限名词长度：`30 天写了 136 张卡` 里的「天写了」不是标签，`张卡` 才是。
 * 限到 4 字 + 排除「了/的/是/在/写」这类虚词开头，读数带就不会出现半截动词。
 */
/**
 * ★V4.9.1 修两处（实拍真实卡抓到的）：
 * ① `75%未完成` 原来被回溯成 `75` + `%未完成` —— `%` 是**量词本身**，不该吞后面的字当标签。
 *    现在 `%` 单独成标签（`75 %`），不再吃后续字符。
 * ② `30 天25个` 原来标签吞到下一个数字头上（`天25个`）。标签里**不许含数字**，
 *    否则一枚读数会吃掉紧邻的另一枚（`25 个活跃日` 直接消失）。
 */
/**
 * ★量词必须与 `UNIT_RE` **同口径**（V4.9.1 修）：量词原本写成字符类 `[张条次个日天项页篇]`，
 * 多字量词（资源 / 任务 / 好奇心 / 选题）在字符类里**永远匹配不到** ⇒ `全库371资源/55任务`
 * 这一串一枚都取不到。改成「多字量词分支在前 + 单字量词带短名词」两条并列。
 */
const READING_RE = /(\d+(?:\.\d+)?%?)\s*(%|资源|任务|好奇心|选题|[张条次个日天项页篇][^\s，,。；;、|｜/（(）)：:了的是在写只与和及并\d]{0,3})/g
/** 读数标签尾部的虚词：量词后面跟这些字说明切多了，砍掉。 */
const READING_TAIL_RE = /(了|的|是|在|写|只|与|和|及|并|中|里|上|下|为|到|有|没)$/
/** 读数带只认**无标签**的行：`观察范围：时间轴 · 近 30 天` 里的「30 天」是范围描述，不是读数。 */
/**
 * R3 读数句的「短读数」上限 —— **按句不按行**。
 * ★为什么这道闸存在：读数带是「短读数位」，一句必须短到标签能落在数字后面才配进读数带；
 * 长句一律留在要点里由要点承担叙事（否则读数带会变成一面墙）。
 * ★★为什么必须按句（V4.9.1 实拍抓到的真 bug）：原先闸门按**整行**判（`readingsOf(line)` 在
 * `itemsOfLines` 里先于句切分跑），而模型真实写的 `scope-conclusion` 正文是**一整段 205 字**
 * （用户 2026-12-09 的真实卡：205 > 200）⇒ 整行直接被这道闸挡掉，读数带**恒为 0 枚**。
 * 回归分片 V490-P2 用的是 100 字级的短句，所以一路全绿 —— 真实数据下这个功能等于没做。
 * 改成按句判之后：长段落被 R4 切成 4 句，短句（≤200）照常进读数带，长句仍留在要点。
 */
const READING_LINE_MAX_LEN = 200

const BULLET_RE = /^[-*·•]\s*/
const ORDERED_RE = /^(\d+)[.、)]\s*/
const SENT_END_RE = /[。；！？]/g
const LABEL_RE = /^([^：:]{2,14})[：:]\s*(.+)$/
/**
 * ★V4.9.1 补 `资源|任务|好奇心|选题`：真实卡里有一类**无空格卡型串**
 * `全库371资源/55任务/15好奇心/0选题`（用户 2026-12-09 的卡就是这个形状）。
 * 原先量词表只有「张条次个日天项页篇」，`资源`/`任务` 不在里面 ⇒ 这一串读数**一枚都取不到**，
 * 而它是整张全景图里最该进读数带的「全库存量」。
 * 补进量词表后与「张卡 / 条任务」同口径：`371 资源` / `55 任务` / `15 好奇心` / `0 选题`。
 */
const UNIT_RE = /(%|张|条|次|个|日|天|项|页|篇|资源|任务|好奇心|选题)/
const ACTION_HINT_RE = /落点|挂在|建|转/
/** 现状 / 症结的确定性分界（纯前端关键词，零 AI）：命中即「结构缺口」，否则是「现状」 */
const GAP_RE = /缺口|缺位|不足|偏低|远快于|慢于|低于|失衡|脱节|停滞|搁置|空缺|偏离|阻塞|冗余|堆积|浪费|未完成|未落|没有承接|没有一条|过快/
/**
 * 「裸标题行」：只有标签没有正文的行（如 `事实依据：`）。
 * ★为什么要认它：模板串拼出来的 `sources-gaps` 里，`事实依据：` 后面跟的是一串 `- xxx` 列表行。
 * 不认它就会渲染成一条「标题 = 事实依据：」的空要点，占一个格子却什么都不说。
 * 认了之后它作为**紧跟其后那些列表行的分组标题**挂在第一行上，不单独成条。
 */
const BARE_LABEL_RE = /^([^：:]{2,14})[：:]\s*$/

const STATUS_ORDER: Record<string, number> = { ok: 0, partial: 1, failed: 2 }
const STATUS_LABEL: Record<string, string> = { ok: '已核实', partial: '仅标题', failed: '失败' }
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']

/* ───────── 类型 ───────── */

export interface PanoramaItem {
  /** 'metric' = 读数带；'action' = 行动卡；'point' = 要点 */
  type: 'metric' | 'action' | 'point'
  /** 编号：要点用 R2 剥出的原编号（无则 '·'）；行动卡用模块内序号 1..N */
  ordinal: string
  title: string
  body: string
  /** 读数带专用 */
  value: string
  label: string
  /** 原文全文（单条 >200 字时由模板挂 title 兜底） */
  full: string
}

export interface PanoramaSource {
  status: 'ok' | 'partial' | 'failed'
  statusLabel: string
  title: string
  /** 已过白名单（只放 http/https），非 http(s) 一律空串 */
  url: string
  note: string
}

export interface PanoramaCoverage {
  expected: number
  read: number
  partial: number
  failed: number
  /** expected === 0 → 不画轨，显示「本次未取证」 */
  hasBar: boolean
  /** 三段全 0 → 轨退化（只剩 var(--surface-3) 底色） */
  degenerate: boolean
  /** 分段宽度（带 % 的字符串），经 CSS 变量传入模板 */
  okPct: string
  partialPct: string
  failedPct: string
  ariaLabel: string
  /** coverage 缺失（老数据）→ 由 sources 反推 */
  derived: boolean
}

export interface PanoramaRow {
  /** 步骤编号（从 1 连续，不补空位） */
  ordinal: number
  stepName: string
  stepSub: string
  /** 阅读顺序条里的「① 现状」 */
  flowLabel: string
  /** 'base' = 证据底座；其余走普通模块壳 */
  shape: 'module' | 'base'
  title: string
  tag: string
  items: PanoramaItem[]
  /** 列表条目（非读数）默认可见条数；等于列表总条数时模板不渲染折叠钮 */
  visible: number
  /** 列表条目总数（非读数）——「展开全部 N 条」里的 N */
  listCount: number
}

export interface InsightPanorama {
  title: string
  meta: string[]
  thesis: { kicker: string; text: string; fallback: boolean }
  rows: PanoramaRow[]
  flow: string[]
  coverage: PanoramaCoverage
  sources: PanoramaSource[]
  sourcesHidden: number
  sectionHidden: number
  /** 全空（脏卡）：仍显示标题 + 时间 */
  empty: boolean
}

interface StepMeta { name: string; sub: string; title: string; tag: string }

/* 四步叙事：只有必含三段有固定步骤名；custom-N / 未知 key 一律用 section.title 原文，
   不做语义猜测（把「补充段」猜成「行动」是上一版最容易犯的错）。 */
const STEP: Record<'now' | 'gap' | 'action' | 'evidence', StepMeta> = {
  now: { name: '现状', sub: '范围与读数', title: '现状 · 范围与读数', tag: '范围与结论' },
  gap: { name: '症结', sub: '结构缺口', title: '症结 · 结构上的缺口', tag: '范围与结论' },
  action: { name: '行动', sub: '下一步', title: '行动 · 下一步', tag: '下一步' },
  evidence: { name: '证据', sub: '来源与缺口', title: '证据底座 · 来源与缺口', tag: '结论可核实性' },
}

/* ───────── 小工具 ───────── */

const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function fmtAt(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 链接白名单：与 curationShare.ts 的 safeUrl 逐字同口径，只放 http(s)。 */
function safeUrl(value?: string): string {
  const url = String(value || '').trim()
  return /^https?:\/\//i.test(url) ? url : ''
}

function circled(n: number): string {
  return CIRCLED[n - 1] || `(${n})`
}

/** R1：行切分 —— \n 是真实结构（ProfileInsights 用模板串拼的），不是排版噪声。 */
function splitLines(body: string): string[] {
  return String(body || '').split('\n').map(line => line.trim()).filter(Boolean)
}

/** R2：剥离列表前缀，编号留作 ordinal。 */
function stripPrefix(line: string): { text: string; ordinal: string } {
  const bullet = BULLET_RE.exec(line)
  if (bullet) return { text: line.slice(bullet[0].length).trim(), ordinal: '' }
  const ordered = ORDERED_RE.exec(line)
  if (ordered) return { text: line.slice(ordered[0].length).trim(), ordinal: ordered[1] }
  return { text: line, ordinal: '' }
}

/** R4：句切分 —— 只认中文句末标点，切分点不吞标点。 */
function splitSentences(text: string): string[] {
  if (text.length <= SENTENCE_MIN_LEN) return [text]
  if ((text.match(SENT_END_RE) || []).length < 2) return [text]
  const out: string[] = []
  let buf = ''
  for (const ch of text) {
    buf += ch
    if (/[。；！？]/.test(ch)) { out.push(buf.trim()); buf = '' }
  }
  if (buf.trim()) out.push(buf.trim())
  const real = out.filter(Boolean)
  return real.length >= 2 ? real : [text]
}

/**
 * R3：读数提取 —— 从一行里取出**全部**「数字 + 量词 + 短名词」读数。
 * `近 30 天写了 136 张卡、只推进了 105 条任务` → [30 天] [136 张卡] [105 条任务]。
 * ★带标签的行（`观察范围：时间轴 · 近 30 天`）不取：那是范围描述，不是读数。
 * ★上限由调用方按 METRIC_CAP 截，超出的读数退回普通要点（不静默丢）。
 */
function readingsOf(text: string): Array<{ value: string; label: string }> {
  if (!/\d/.test(text) || !UNIT_RE.test(text)) return []
  if (LABEL_RE.test(text)) return []
  if (text.length > READING_LINE_MAX_LEN) return []
  const out: Array<{ value: string; label: string }> = []
  const re = new RegExp(READING_RE.source, READING_RE.flags)
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const value = m[1]
    let label = m[2].replace(/[，,。；;、|｜/（(）)：:]+$/, '').trim()
    /* 尾部虚词砍掉：`30 天写了` → `天`；砍到只剩量词也算合法（`320 次`）。 */
    while (label.length > 1 && READING_TAIL_RE.test(label)) label = label.slice(0, -1)
    if (!label) continue
    if (out.some(r => r.value === value && r.label === label)) continue
    out.push({ value, label })
  }
  return out
}

function pointOf(text: string, ordinal: string): PanoramaItem {
  const m = LABEL_RE.exec(text)
  return {
    type: 'point',
    ordinal: ordinal || '·',
    title: m ? m[1].trim() : text,
    body: m ? m[2].trim() : '',
    value: '',
    label: '',
    full: text,
  }
}

function metricItemOf(text: string, hit: { value: string; label: string }): PanoramaItem {
  return { type: 'metric', ordinal: '', title: text, body: '', value: hit.value, label: hit.label, full: text }
}

/**
 * 把一组行切成条目。
 * ★顺序即规则（实跑真实形状后定的，改顺序前先跑回归）：
 * ① 剥列表前缀（R2）→ ② 认裸标题行（挂到下一条上，不单独成条）
 * → ③ 读数**提取**成读数带（R3，原句仍留要点）→ ④ 句切分（R4）→ ⑤ 标题/正文分离（R5）
 */
function itemsOfLines(lines: string[]): PanoramaItem[] {
  const out: PanoramaItem[] = []
  const readings: Array<{ value: string; label: string }> = []
  let pendingLabel = ''
  for (const line of lines) {
    const { text, ordinal } = stripPrefix(line)
    if (!text) continue
    /* ② 裸标题行：记下来挂给下一条，自己不占格子。 */
    const bare = BARE_LABEL_RE.exec(text)
    if (bare) { pendingLabel = bare[1].trim(); continue }
    /* ③ 读数提取：原句照常进要点，读数另存 —— 两头都不丢。
       ★V4.9.1 修：**按句提取**，不按整行。原先在句切分之前对整行调 `readingsOf`，
       而 `readingsOf` 的长度闸门（READING_LINE_MAX_LEN）按整行判 —— 模型真实写的
       `scope-conclusion` 是一整段 205 字（>200），整行被闸门挡掉 ⇒ 读数带恒为 0 枚。
       回归 V490-P2 用的是短句，所以这个 bug 一路全绿。 */
    const sentences = splitSentences(text)
    for (const sentence of sentences) readings.push(...readingsOf(sentence.trim()))
    for (const sentence of sentences) {
      const t = sentence.trim()
      if (!t) continue
      const item = pointOf(t, ordinal)
      if (pendingLabel) {
        /* 分组标题挂在第一条上：标题取「分组标题」，正文取原句全文。 */
        item.title = pendingLabel
        item.body = t
        item.full = `${pendingLabel}：${t}`
        pendingLabel = ''
      }
      out.push(item)
    }
  }
  /* 读数带排在要点之前（设计稿：读数带在模块体顶部）。上限 METRIC_CAP，超出的读数丢弃
     （原句已在要点里，读数是它的重复投影，丢了不丢信息）。 */
  const metrics = readings.slice(0, METRIC_CAP).map(r => metricItemOf(`${r.value} ${r.label}`, r))
  return [...metrics, ...out]
}

/**
 * 行动卡：next-steps 段的条目。
 * ★为什么成对：`next-steps` 的真实形状是「动作行 + 落点行」交替（1. 把 alma 研究收成选题卡 /
 * 落点：选题卡 · 挂到…）。把落点行单独成条会渲染成一枚只有「落点」两字标题的空卡。
 * 所以：命中 R6 的行作动作，**紧跟其后的落点行并进它的正文**。
 */
function actionItemsOf(lines: string[]): PanoramaItem[] {
  const out: PanoramaItem[] = []
  let pending: PanoramaItem | null = null
  for (const line of lines) {
    const { text, ordinal } = stripPrefix(line)
    if (!text) continue
    const bare = BARE_LABEL_RE.exec(text)
    if (bare) continue
    const isLanding = /^落点[：:]/.test(text)
    if (isLanding && pending) {
      const m = LABEL_RE.exec(text)
      /* ★不覆盖：动作行自己可能已被 R5 拆出正文（`好奇心清一次仓：9 条里挑 2 条转选题`），
         落点行是**追加**的落点，不是替代。覆盖会把动作的具体内容整段吃掉。 */
      const landing = m ? m[2].trim() : text
      pending.body = pending.body ? `${pending.body}；${landing}` : landing
      pending.full = `${pending.full} ${text}`
      pending = null
      continue
    }
    const isAction = ACTION_HINT_RE.test(text) || text.length <= ACTION_MAX_LEN
    if (isAction) {
      const item = pointOf(text, ordinal)
      item.type = 'action'
      out.push(item)
      pending = item
    } else {
      out.push(pointOf(text, ordinal))
      pending = null
    }
  }
  return out
}

/** 行动卡编号用模块内序号 1..N：正文原编号可能是段内序号（3. 4. 5.），直接用会对不上「第 2 条」。 */
function renumberActions(items: PanoramaItem[]): PanoramaItem[] {
  let n = 0
  return items.map(it => (it.type === 'action' ? { ...it, ordinal: String(++n) } : it))
}

function makeRow(step: StepMeta, items: PanoramaItem[], shape: 'module' | 'base', bodyChars: number): PanoramaRow {
  const list = renumberActions(items)
  /* 折叠只作用于**列表条目**：读数带是「一屏读完的读数」，不该被折叠钮吃掉。
     所以 visible 数的是非读数条目，模板据此决定「展开全部 N 条」出不出。 */
  const listCount = list.filter(it => it.type !== 'metric').length
  let visible = Math.min(listCount, ITEM_CAP)
  if (bodyChars > LONG_BODY_CHARS) visible = Math.min(visible, FOLD_VISIBLE)
  return {
    ordinal: 0,
    stepName: step.name,
    stepSub: step.sub,
    flowLabel: '',
    shape,
    title: step.title,
    tag: step.tag,
    items: list,
    visible,
    listCount,
  }
}

/** R7：切出 <2 条 → 不拆，整段作一条要点（不硬凑格子）。 */
function wholeBodyRow(lines: string[], step: StepMeta, bodyChars: number): PanoramaRow {
  const full = lines.map(line => stripPrefix(line).text).join(' ')
  const item: PanoramaItem = { type: 'point', ordinal: '·', title: full, body: '', value: '', label: '', full }
  return makeRow(step, [item], 'module', bodyChars)
}

/* ───────── 三种段的行构造 ───────── */

/** 补全被历史版本截断（以 ... / … 结尾）或缺失的 summary，优先从 scope-conclusion 正文还原完整文本。 */
export function resolveInsightSummary(card: AiInsightCard | null | undefined): string {
  const raw = String(card?.summary || '').trim()
  const truncated = /(\.{3}|…)\s*$/.test(raw)
  if (raw && !truncated) return raw
  const sections = Array.isArray(card?.sections) ? card.sections : []
  const scopeSec = sections.find(s => String(s?.key || '') === 'scope-conclusion')
  const candidateLines = [
    ...(scopeSec ? splitLines(String(scopeSec.body || '')) : []),
    ...sections.flatMap(s => splitLines(String(s?.body || ''))),
  ].map(l => stripPrefix(l).text).filter(Boolean)

  if (truncated) {
    const prefix = raw.replace(/(\.{3}|…)\s*$/, '').trim()
    const probe = prefix.slice(0, Math.min(prefix.length, 36))
    const matched = candidateLines.find(line =>
      line.length > prefix.length && (line.startsWith(prefix) || (probe.length >= 10 && line.includes(probe))))
    if (matched) return matched
  } else if (!raw) {
    const first = candidateLines.find(line => !/^观察范围[：:]/.test(line) && !BARE_LABEL_RE.test(line))
    if (first) return first
  }
  return raw
}

/** scope-conclusion → ① 现状（读数带 + 现状要点）+ ② 症结（缺口要点）。 */
function rowsOfScope(lines: string[], bodyChars: number, summary = ''): PanoramaRow[] {
  const all = itemsOfLines(lines)
  const metrics = all.filter(item => item.type === 'metric')
  const rawPoints = all.filter(item => item.type !== 'metric')
  const normSummary = summary.replace(/\s+/g, '')
  const dedupedPoints = normSummary.length >= 24
    ? rawPoints.filter(p => {
        const normP = p.full.replace(/\s+/g, '')
        return !(normP.length >= 16 && normSummary.includes(normP))
      })
    : rawPoints
  const points = (metrics.length || dedupedPoints.length) ? dedupedPoints : rawPoints
  if (metrics.length + points.length < 2) return [wholeBodyRow(lines, STEP.now, bodyChars)]
  const gap = points.filter(p => GAP_RE.test(p.full))
  const now = points.filter(p => !GAP_RE.test(p.full))
  const out: PanoramaRow[] = []
  if (metrics.length || now.length) out.push(makeRow(STEP.now, [...metrics, ...now], 'module', bodyChars))
  if (gap.length) out.push(makeRow(STEP.gap, gap, 'module', bodyChars))
  if (!out.length) out.push(makeRow(STEP.now, points, 'module', bodyChars))
  return out
}

/** next-steps → ③ 行动（R6 认行动句，其余退回要点）。 */
function rowsOfActions(lines: string[], bodyChars: number): PanoramaRow[] {
  const items = actionItemsOf(lines)
  if (items.length < 2) return [wholeBodyRow(lines, STEP.action, bodyChars)]
  return [makeRow(STEP.action, items, 'module', bodyChars)]
}

/** custom-N / 未知 key → 步骤名用 section.title 原文，模块形态固定为要点。 */
function rowsOfCustom(lines: string[], title: string, bodyChars: number): PanoramaRow[] {
  const name = title || '补充段'
  const step: StepMeta = { name, sub: '补充段', title: name, tag: '补充段' }
  const items = itemsOfLines(lines)
  if (items.length < 2) return [wholeBodyRow(lines, step, bodyChars)]
  return [makeRow(step, items, 'module', bodyChars)]
}

/* ───────── 覆盖度与出处 ───────── */

function resolveCoverage(
  raw: AiInsightCard['coverage'] | undefined,
  sources: AiInsightCard['sources'],
): PanoramaCoverage {
  let expected: number
  let read: number
  let partial: number
  let failed: number
  let derived = false
  if (raw && typeof raw === 'object' && raw.expected !== undefined && raw.expected !== null) {
    expected = num(raw.expected)
    read = num(raw.read)
    partial = num(raw.partial)
    failed = num(raw.failed)
  } else {
    /* 老数据没有 coverage → 从 sources 反推（口径写死，免得下一轮又各算各的）。 */
    derived = true
    expected = sources.length
    read = sources.filter(s => s?.status === 'ok').length
    partial = sources.filter(s => s?.status === 'partial').length
    failed = sources.filter(s => s?.status === 'failed').length
  }
  const sum = read + partial + failed
  const hasBar = expected > 0
  /* 分子分母：按 expected 算份额；若三段之和超过 expected（脏数据），改按 sum 归一，避免轨溢出。 */
  const denom = Math.max(expected, sum)
  const pct = (n: number) => (denom > 0 ? `${Math.round((n / denom) * 1000) / 10}%` : '0%')
  return {
    expected,
    read,
    partial,
    failed,
    hasBar,
    degenerate: hasBar && sum === 0,
    okPct: pct(read),
    partialPct: pct(partial),
    failedPct: pct(failed),
    ariaLabel: `取证覆盖：应处理 ${expected}，已核实 ${read}，仅标题 ${partial}，失败 ${failed}`,
    derived,
  }
}

function resolveSources(raw: AiInsightCard['sources']): { list: PanoramaSource[]; hidden: number } {
  /* 顺序固定 ok → partial → failed，让「哪些没读到」聚在一起。
     ★硬性规则 4：排序不许原地 .sort() 源数组 —— 先 slice 再排。 */
  const ordered = raw.slice().sort((a, b) => (STATUS_ORDER[a?.status] ?? 3) - (STATUS_ORDER[b?.status] ?? 3))
  const mapped: PanoramaSource[] = ordered.map(src => {
    const status = src?.status === 'ok' || src?.status === 'partial' || src?.status === 'failed' ? src.status : 'partial'
    const url = safeUrl(src?.url)
    /* ★「无可打开链接」只对 partial 说：partial 的语义就是「只读到标题」，
       而 failed 是「抓取失败」—— 给 failed 挂「无可打开链接」是在解释一个错误的原因。 */
    const fallbackNote = !url && status === 'partial' ? '无可打开链接' : ''
    const note = String(src?.note || '').trim() || fallbackNote
    return {
      status,
      statusLabel: STATUS_LABEL[status],
      title: String(src?.title || '').trim() || '（无标题出处）',
      url,
      note,
    }
  })
  return { list: mapped.slice(0, SOURCE_CAP), hidden: Math.max(0, mapped.length - SOURCE_CAP) }
}

/* ───────── 主入口 ───────── */

export function buildInsightPanorama(card: AiInsightCard): InsightPanorama {
  const sections = Array.isArray(card?.sections) ? card.sections : []
  const rawSources = Array.isArray(card?.sources) ? card.sources : []
  const coverage = resolveCoverage(card?.coverage, rawSources)
  const { list: sources, hidden: sourcesHidden } = resolveSources(rawSources)
  const summary = resolveInsightSummary(card)
  const scopeLabel = String(card?.scopeLabel || '').trim()
  const title = String(card?.title || '').trim()

  const rows: PanoramaRow[] = []
  const capped = sections.slice(0, SECTION_CAP)
  const sectionHidden = Math.max(0, sections.length - capped.length)
  const evidenceItems: PanoramaItem[] = []
  let hasEvidenceSection = false

  for (const section of capped) {
    const key = String(section?.key || '')
    const sectionTitle = String(section?.title || '').trim()
    const body = String(section?.body || '')
    /* 某段空 body → 整段跳过，不占编号。 */
    const lines = splitLines(body)
    if (!lines.length) continue
    const bodyChars = body.length
    if (key === 'sources-gaps') {
      hasEvidenceSection = true
      evidenceItems.push(...itemsOfLines(lines))
      continue
    }
    if (key === 'scope-conclusion') { rows.push(...rowsOfScope(lines, bodyChars, summary)); continue }
    if (key === 'next-steps') { rows.push(...rowsOfActions(lines, bodyChars)); continue }
    rows.push(...rowsOfCustom(lines, sectionTitle || key, bodyChars))
  }

  /* 证据底座：段在 / coverage 有读数 / sources 非空，三者任一成立就要有这一行。 */
  if (hasEvidenceSection || coverage.expected > 0 || sources.length > 0) {
    const bodyChars = evidenceItems.reduce((n, it) => n + it.full.length, 0)
    rows.push(makeRow(STEP.evidence, evidenceItems, 'base', bodyChars))
  }

  /* 编号连续，不补空位（历史卡缺必含段时，步骤数 = 实有模块数）。 */
  const finalRows = rows.map((row, i) => ({
    ...row,
    ordinal: i + 1,
    flowLabel: `${circled(i + 1)} ${row.stepName}`,
  }))

  const meta: string[] = []
  const generated = fmtAt(card?.generatedAt)
  if (generated) meta.push(`首次生成 ${generated}`)
  const updated = fmtAt(card?.updatedAt)
  if (updated) meta.push(`最近更新 ${updated}`)
  if (coverage.expected > 0) meta.push(`取证 ${coverage.expected} 张卡`)

  const thesis = summary
    ? { kicker: '主线 · 一句话结论', text: summary, fallback: false }
    : { kicker: '主线 · 本次未给出结论', text: scopeLabel || '（未记录分析范围）', fallback: true }

  return {
    title,
    meta,
    thesis,
    rows: finalRows,
    flow: ['主线', ...finalRows.map(row => row.flowLabel)],
    coverage,
    sources,
    sourcesHidden,
    sectionHidden,
    empty: !summary && !finalRows.length && !sources.length && coverage.expected === 0,
  }
}
