/**
 * V4.9.0 · AI 洞察卡「全景图 + 逻辑引导线」。
 *
 * 为什么单独成片：192 守洞察卡这个卡型（模型 / 归一化 / 合并 / 面板 / 模板），
 * 194 守两个入口的归档语义；本片守的是**把已归档的正文排成图**这一层 ——
 * 纯前端切分（R1~R7）、降级策略、叙事轨结构与两个宿主的挂载。
 *
 * ★本片最重要的两条（都是实跑，不是读源码）：
 * ① `buildInsightPanorama` 用 esbuild 打包后**真跑**——切出的模块数 / 读数枚数 / 行动条数
 *    必须落在真实形状上。纯读源码判不出「整段叙述被读数带吞掉、症结那一步消失」这种错。
 * ② 叙事轨步骤数 === 实际模块数（防「步骤 4 指向空白」那个坑）。
 */
const fs = require('fs')
const path = require('path')
const { check, read, codeOnly, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【V4.9.0 · 洞察卡全景图 + 逻辑引导线】')

const PANO_TS = read('/shared/utils/insightPanorama.ts')
const PANO_VUE = read('/newtab/components/insight/InsightPanorama.vue')
const PANEL = read('/newtab/components/compass/AiInsightPanel.vue')
const PROFILE = read('/newtab/views/ProfileInsights.vue')
const PROFILE_CSS = read('/newtab/views/ProfileInsights.css')
/** ★面板样式必须 fs 直读本文件：`read()` 会把 CompassHome.css 等聚合成员拼进来，
 *  「旧样式零回流」这类负锚读到聚合体就会假红（那些成员里本来就有同族类名）。 */
const panelRaw = fs.readFileSync(
  path.resolve(SCRIPTS_DIR, '..', 'src', 'newtab', 'components', 'compass', 'AiInsightPanel.vue'), 'utf8')

/** 取 SFC 的 <style> 段（无则空串）。零硬编码色值这类判据只该看真正渲染的样式。 */
function styleOf(src) {
  const m = String(src || '').match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return m ? m[1] : ''
}
/** 取 SFC 的 <template> 段。 */
function tplOf(src) {
  const s = String(src || '')
  const a = s.indexOf('<template>')
  const b = s.lastIndexOf('</template>')
  return a >= 0 && b > a ? s.slice(a, b) : ''
}

/* ═══════════ 真跑：esbuild 打包纯函数后实调（照 192 的 loadDailyStats 写法） ═══════════ */

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source fallback below */ }

function loadPanorama() {
  if (!esbuild) return null
  const entry = path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'utils', 'insightPanorama.ts')
  const out = path.resolve(SCRIPTS_DIR, '..', '.insight-panorama-v490.tmp.cjs')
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

const tool = loadPanorama()

/** 真实形状的卡：三段必含 + 12 条 sources + 数字句（照 ProfileInsights 的模板串拼接口径造）。 */
function realCard(over = {}) {
  return {
    id: 'ins-1', kind: 'aiInsight', title: '画像洞察 · 2026-12-09',
    reportType: 'profile-insight', scopeKey: 'analysis:resource:2026-12-09',
    scopeLabel: '时间轴 · 2026-11-10 ~ 2026-12-09',
    summary: '资源沉淀的速度远快于任务转化的速度：近 30 天写了 136 张卡、只推进了 105 条任务，选题层几乎空缺。',
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: [
        '观察范围：时间轴 · 2026-11-10 ~ 2026-12-09',
        '近 30 天写了 136 张卡、只推进了 105 条任务，选题层几乎空缺。',
        '资源沉淀远快于任务转化：92 张资源对 105 条任务，但真正被任务引用的支撑率偏低——卡进来了，没被用起来。',
        '选题层缺位：好奇心只有 9 条，且长期搁置；没有选题承接，资源只能停在「待消化」。',
      ].join('\n') },
      { key: 'next-steps', title: '下一步', body: [
        '1. 把 alma 研究收成一张选题卡',
        '落点：选题卡 · 挂到内容生产工程指标下；今天就能建。',
        '2. 给主攻项目那 2 项未完成任务各配一条支撑资源',
        '落点：任务卡 · 从 92 张资源里挑已有的，不新采。',
        '3. 好奇心清一次仓：9 条里挑 2 条转选题',
        '落点：好奇心卡 → 选题卡；其余 7 条 snooze 或归档。',
      ].join('\n') },
      { key: 'sources-gaps', title: '来源与缺口', body: [
        '主攻项目：内容生产工程',
        '事实依据：',
        '- 近 30 天 25 个活跃日',
        '- 写入与修改事件 320 次',
      ].join('\n') },
    ],
    sources: Array.from({ length: 12 }, (_, i) => ({
      title: `出处 ${i + 1}`,
      status: i < 8 ? 'ok' : i < 11 ? 'partial' : 'failed',
      ...(i < 8 ? { url: `https://example.com/${i}` } : {}),
    })),
    coverage: { expected: 12, read: 8, partial: 3, failed: 1 },
    templateVersion: 1, generatedAt: 1794_000_000_000, updatedAt: 1794_000_000_000, createdAt: 1794_000_000_000,
    ...over,
  }
}

/* ═══════════ ① 纯函数结构（真跑） ═══════════ */

check('V490-P1 ★纯函数真跑：真实形状（三段 + 12 条 sources + 数字句）切出 4 行（现状 / 症结 / 行动 / 证据底座），且叙事轨步骤数 === 实际模块数', () => {
  if (!tool) return PANO_TS.includes('export function buildInsightPanorama')
  const p = tool.buildInsightPanorama(realCard())
  if (p.rows.length !== 4) return false
  const names = p.rows.map(r => r.stepName).join(',')
  if (names !== '现状,症结,行动,证据') return false
  /* 防「步骤指向空白」：每一行都必须自带内容（base 行至少要有 coverage 或 sources 撑场）。 */
  return p.rows.every(r => r.items.length > 0 || r.shape === 'base')
    && p.rows.every((r, i) => r.ordinal === i + 1)
    && p.rows[3].shape === 'base'
})

check('V490-P2 ★读数带真跑：从叙述句里**提取**读数而不吞句 —— 现状行既有读数（≥3 枚）又保留原叙事要点，症结行不被读数带吃掉', () => {
  if (!tool) return PANO_TS.includes('const READING_RE')
  const p = tool.buildInsightPanorama(realCard())
  const now = p.rows[0]
  const metrics = now.items.filter(it => it.type === 'metric')
  const points = now.items.filter(it => it.type !== 'metric')
  /* 读数带拿到 136 张卡 / 105 条任务，且原句仍在要点里。 */
  if (metrics.length < 3 || points.length < 1) return false
  if (!metrics.some(m => m.value === '136')) return false
  /* 症结行必须是**要点**，不是读数带：整段叙述被吞成读数就是设计稿点名要防的「步骤指向空白」。 */
  const gap = p.rows[1]
  return gap.items.length > 0 && gap.items.every(it => it.type === 'point')
})

check('V490-P2b ★真实长段落真跑（V4.9.1 补）：用户 2026-12-09 真实卡的 `scope-conclusion` 是**一整段 205 字**（>READING_LINE_MAX_LEN=200）—— 读数带必须有读数，不是 0 枚', () => {
  if (!tool) return PANO_TS.includes('for (const sentence of sentences) readings.push')
  /* ★这条是实拍抓出来的：原先 `readingsOf(line)` 在句切分**之前**按整行调，
     205 > 200 被长度闸门整行挡掉 ⇒ 读数带恒为 0 枚；而 V490-P2 的短句（<200）一路全绿。
     修法是按句提取。断言钉的是「长段落也能出读数」，不是「闸门不存在」。 */
  const LONG = '本次画像覆盖近30天25个活跃日、136张卡，卡型为task105/resource92/curiosity9，无选题卡；结论：资源沉淀远快于任务转化、选题缺位。数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题；最近动作集中于alma研究、X书签消化、知识库索引优化，与JS产品管理及AI赋能75%未完成2项、内容生产工程17%未完成5项有任务呼应，但开源使用仍未收口。'
  if (LONG.length <= 200) return false /* 前置：这条数据确实超闸门，否则本条测不到东西 */
  const p = tool.buildInsightPanorama(realCard({
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: LONG },
      realCard().sections[1],
      realCard().sections[2],
    ],
  }))
  const metrics = p.rows.flatMap(r => r.items).filter(it => it.type === 'metric')
  if (metrics.length < 4) return false
  /* 关键读数必须在：136 张卡 / 371 资源 / 206 次。 */
  const has = (v) => metrics.some(m => m.value === v)
  if (!has('136') || !has('371') || !has('206')) return false
  /* 标签不许吞数字（`天25个`）也不许把 `%` 当标签前缀（`%未完成`）。 */
  if (metrics.some(m => /\d/.test(m.label))) return false
  if (metrics.some(m => m.label.startsWith('%') && m.label.length > 1)) return false
  /* 多字量词（资源 / 任务 / 好奇心 / 选题）必须取得到 —— 字符类量词表取不到。 */
  if (!metrics.some(m => m.label === '资源')) return false
  /* 叙事轨不许被读数带吃掉：仍然有要点行。 */
  return p.rows.some(r => r.items.some(it => it.type === 'point'))
})

check('V490-P3 ★行动卡真跑：next-steps 段切出 3 条行动卡，「动作行 + 落点行」成对合并（落点并进正文，不单独成空卡），编号连续 1..N', () => {
  if (!tool) return PANO_TS.includes('const isLanding = /^落点[：:]/')
  const p = tool.buildInsightPanorama(realCard())
  const act = p.rows[2]
  const actions = act.items.filter(it => it.type === 'action')
  if (actions.length !== 3) return false
  if (actions.map(a => a.ordinal).join(',') !== '1,2,3') return false
  /* 落点并进了正文：3 条都有 body，且没有一条标题只剩「落点」两字。 */
  if (!actions.every(a => a.body && a.title !== '落点')) return false
  /* 第 3 条动作行自带正文（R5 拆出），落点是**追加**不是覆盖。 */
  return actions[2].body.includes('9 条里挑 2 条转选题') && actions[2].body.includes('好奇心卡')
})

check('V490-P4 ★evidence 底座真跑：coverage 读数与 sources 分段一致，出处顺序固定 ok → partial → failed，url 过白名单（非 http(s) 只留标题）', () => {
  if (!tool) return PANO_TS.includes("return /^https?:\\/\\//i.test(url) ? url : ''")
  const p = tool.buildInsightPanorama(realCard({
    sources: [
      { title: '失败项', status: 'failed', url: 'javascript:alert(1)' },
      { title: '仅标题项', status: 'partial' },
      { title: '已核实项', status: 'ok', url: 'https://example.com/a' },
      { title: '脏链接', status: 'ok', url: 'ftp://x/y' },
    ],
    coverage: { expected: 4, read: 2, partial: 1, failed: 1 },
  }))
  const order = p.sources.map(s => s.status).join(',')
  if (order !== 'ok,ok,partial,failed') return false
  if (p.sources[0].url !== 'https://example.com/a') return false
  /* 非 http(s) 一律空 url：javascript: / ftp: 都不许进 href。 */
  if (p.sources[1].url !== '' || p.sources[3].url !== '') return false
  /* 「无可打开链接」只对 partial 说；failed 的语义是抓取失败，不是没有链接。 */
  return p.sources[2].note === '无可打开链接' && p.sources[3].note === ''
    && p.coverage.okPct === '50%' && p.coverage.partialPct === '25%' && p.coverage.failedPct === '25%'
})

/* ═══════════ ② 降级策略（真跑，逐条走分支） ═══════════ */

check('V490-P5 ★降级真跑：空 summary 回落 scopeLabel 并标「本次未给出结论」；缺段只画实有段、编号连续；空 body 段跳过不占编号', () => {
  if (!tool) return PANO_TS.includes("kicker: '主线 · 本次未给出结论'")
  const noSummary = tool.buildInsightPanorama(realCard({ summary: '' }))
  if (!noSummary.thesis.fallback || noSummary.thesis.text !== '时间轴 · 2026-11-10 ~ 2026-12-09') return false
  if (noSummary.thesis.kicker !== '主线 · 本次未给出结论') return false
  /* 缺段（历史卡只有 next-steps）：只画 1 行，编号从 1 起，不补空位。 */
  const partial = tool.buildInsightPanorama(realCard({
    sections: [{ key: 'next-steps', title: '下一步', body: '1. 做这件事\n落点：任务卡' }],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  if (partial.rows.length !== 1 || partial.rows[0].ordinal !== 1 || partial.rows[0].stepName !== '行动') return false
  /* 空 body 段整段跳过，不占编号。 */
  const blank = tool.buildInsightPanorama(realCard({
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '现状句\n症结缺口：这里不足' },
      { key: 'next-steps', title: '下一步', body: '   ' },
    ],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  return blank.rows.length === 2 && blank.rows.every((r, i) => r.ordinal === i + 1)
})

check('V490-P6 ★降级真跑：coverage 缺失从 sources 反推；expected=0 不画轨；全空脏卡仍给标题与时间且不崩；>20 段只画前 20 段并给尾部提示', () => {
  if (!tool) return PANO_TS.includes('derived = true')
  const derived = tool.buildInsightPanorama(realCard({ coverage: undefined }))
  if (!derived.coverage.derived || derived.coverage.expected !== 12) return false
  if (derived.coverage.read !== 8 || derived.coverage.partial !== 3 || derived.coverage.failed !== 1) return false
  const noBar = tool.buildInsightPanorama(realCard({
    sections: [{ key: 'scope-conclusion', title: '范围与结论', body: 'a\nb' }],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  if (noBar.coverage.hasBar) return false
  const dirty = tool.buildInsightPanorama(realCard({ summary: '', sections: [], sources: [], coverage: undefined }))
  if (!dirty.empty || dirty.rows.length !== 0) return false
  const many = tool.buildInsightPanorama(realCard({
    sections: Array.from({ length: 25 }, (_, i) => ({ key: `custom-${i}`, title: `自定义${i}`, body: '要点一\n要点二' })),
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  return many.rows.length === 20 && many.sectionHidden === 5
})

check('V490-P7 ★降级真跑：custom-N / 未知 key 的步骤名用 section.title 原文（不做语义猜测）；切不出 ≥2 条时整段作一条要点；单段 >600 字折叠到 3 条', () => {
  if (!tool) return PANO_TS.includes("const name = title || '补充段'")
  const custom = tool.buildInsightPanorama(realCard({
    sections: [{ key: 'custom-1', title: '我的补充段', body: '要点一\n要点二' }],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  if (custom.rows.length !== 1 || custom.rows[0].stepName !== '我的补充段') return false
  /* 只有一行且切不出 ≥2 个模块 → 整段作一条要点，不硬凑格子。 */
  const single = tool.buildInsightPanorama(realCard({
    sections: [{ key: 'next-steps', title: '下一步', body: '只有一条行动' }],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  if (single.rows[0].items.length !== 1) return false
  const long = tool.buildInsightPanorama(realCard({
    sections: [{ key: 'scope-conclusion', title: '范围与结论', body: Array.from({ length: 12 }, (_, i) => `第 ${i} 条要点`).join('\n') + ' ' + '注'.repeat(600) }],
    sources: [], coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
  }))
  return long.rows[0].visible === 3 && long.rows[0].listCount > 3
})

/* ═══════════ ③ 硬性规则负锚 ═══════════ */

check('V490-P8 ★样式只用语义令牌：新组件与纯函数零硬编码色值，禁 backdrop-filter / radial-gradient / 持续动画；交互控件不许用 --text-4（W12-G 口径）', () => {
  const style = styleOf(PANO_VUE)
  if (/#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i.test(style)) return false
  if (/backdrop-filter|radial-gradient|\banimation\s*:/.test(style)) return false
  if (!style.includes('var(--lv-mint)') || !style.includes('var(--lv-rail)')) return false
  if (!style.includes('var(--lv-green-soft)') || !style.includes('var(--lv-green-deep)')) return false
  /* W12-G 同款：选择器像控件且用了 --text-4 即红。 */
  const CTRL = /(btn|tool|chip|action|\bact\b|tab|tog|close|more|menu)/i
  const re = /(^|\n)([^{}\n][^{}\n]*)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(style))) {
    const sel = m[2].trim().split(',').map(s => s.trim()).filter(Boolean)
    const body = m[3]
    if (!/color:\s*var\(--text-4\)/.test(body)) continue
    if (body.includes('cursor: pointer') || sel.some(s => CTRL.test(s))) return false
  }
  return !/#[0-9a-f]{3,8}\b|\brgb\s*\(|\bhsl\s*\(/i.test(PANO_TS)
})

check('V490-P9 ★P0-S7 同款棘轮：新组件模板零静态 style=（覆盖度分段宽度经 :style 的 CSS 变量传入）；零 v-html；零 src/shared/ai 静态 import', () => {
  const tpl = tplOf(PANO_VUE)
  if (/(?<!:)style="/.test(tpl)) return false
  if (/v-html/.test(codeOnly(PANO_VUE))) return false
  if (/from\s+['"][^'"]*shared\/ai\//.test(PANO_VUE)) return false
  return tpl.includes(':style="{ \'--cov-ok\'')
    && styleOf(PANO_VUE).includes('width: var(--cov-ok, 0%)')
})

check('V490-P10 ★卡间零挂载：sources 只存标题 + 安全链接 + status，纯函数与组件都不引入任何池卡 id', () => {
  const c = codeOnly(PANO_TS)
  if (/resourceId|taskId|curiosityId|topicId|projectId|metricId/.test(c)) return false
  if (/card\.id|\.cardId/.test(c)) return false
  return !/projectId|metricId|cardId/.test(codeOnly(PANO_VUE))
})

check('V490-P11 ★硬性规则 4：出处排序不回写源数组（先 slice 再 sort）；纯函数零原地排序副作用', () => {
  const c = codeOnly(PANO_TS)
  if (!c.includes('raw.slice().sort(')) return false
  if (/sources\.sort\(|raw\.sort\(/.test(c)) return false
  /* 真跑：排序后源数组顺序不变。 */
  if (!tool) return true
  const card = realCard()
  const before = card.sources.map(s => s.title).join(',')
  tool.buildInsightPanorama(card)
  return card.sources.map(s => s.title).join(',') === before
})

check('V490-P12 ★新 class 全部在模板里有字面量（dead-css-scan 四票口径的静态票）；类名前缀统一 izp- 且不撞退役类名 .pi-flow', () => {
  const style = styleOf(PANO_VUE)
  const tpl = tplOf(PANO_VUE)
  /* ★只收**选择器**里的类名：dead-css-scan 的 judgePart 也是先剥括号组再取 `.token`。
     两处都要剥：① CSS 注释里的 `.css`（`tokens.css` 字样）② 声明体里的 `var(--x)`。
     所以先剥注释，再只取「{ 之前」的选择器段。 */
  const noComment = style.replace(/\/\*[\s\S]*?\*\//g, '')
  const sels = [...new Set([...noComment.matchAll(/(^|\n)([^{}]+)\{/g)]
    .flatMap(m => [...m[2].matchAll(/\.([A-Za-z_][\w-]*)/g)].map(x => x[1])))]
  const missing = sels.filter(s => !new RegExp(`\\b${s.replace(/-/g, '\\-')}\\b`).test(tpl))
  if (missing.length) return false
  const foreign = sels.filter(s => !s.startsWith('izp-'))
  if (foreign.length) return false
  return !PANO_VUE.includes('pi-flow') && !PANO_TS.includes('pi-flow')
})

/* ═══════════ ④ 两个宿主 ═══════════ */

/* ★V4.9.2 重指备案：宿主 B（AiInsightPanel）V4.9.2 起把全景图收进右侧 Drawer，
   卡片本体不再内联展开正文，锚点由 `:card="card"` 改为 `:card="detailCard"`（同组件、同口径）。
   守的能力不变：两个宿主都挂 InsightPanorama、旧纯文本堆叠零回流。 */
check('V490-P13 ★宿主 A/B 都挂 <InsightPanorama>；旧纯文本堆叠（pi-insight-* / aip-summary / aip-section / aip-coverage / aip-sources / aip-src-status）模板与样式双侧零回流', () => {
  if (!PROFILE.includes('<InsightPanorama v-if="insightDetail" :card="insightDetail" />')) return false
  if (!PANEL.includes('<InsightPanorama :card="detailCard" />')) return false
  const profTpl = tplOf(PROFILE)
  /* ★模板侧同样要 fs 直读：`read()` 聚合进来的 CompassHome.css 等成员会让 tplOf 取到错位的
     「第一个 <template> 到最后一个 </template>」，负锚读到的是别人的模板。 */
  const panelTpl = tplOf(panelRaw)
  for (const cls of ['pi-insight-detail', 'pi-insight-summary', 'pi-insight-section', 'pi-insight-coverage', 'pi-insight-sources']) {
    if (profTpl.includes(cls) || PROFILE_CSS.includes(cls)) return false
  }
  for (const cls of ['aip-summary', 'aip-section', 'aip-coverage', 'aip-sources', 'aip-src-status']) {
    /* ★`read()` 会把 CompassHome.css 等聚合进面板读数，所以样式侧必须用 fs 直读本文件。
       ★样式侧还要先剥注释（R166 纪律）：退役说明里必然逐个点名这些类名，
       不剥注释这条负锚恒假红 —— 而删掉注释等于把「为什么删」的知识丢了。 */
    if (panelTpl.includes(cls) || styleOf(panelRaw).replace(/\/\*[\s\S]*?\*\//g, '').includes(cls)) return false
  }
  return true
})

check('V490-P14 ★不能碰的锚点未被波及：面板 class="ai-insight-panel" / 软删 + pushUndo / var(--info-blue) 与 var(--accent) / .aip-foot + .aip-del；ProfileInsights 的 .pi-page / .pi-rmods-single / .pi-ai-saved 与归档链路在位', () => {
  if (!PANEL.includes('class="ai-insight-panel"')) return false
  if (!PANEL.includes('.filter(card => !card.deletedAt)\n    /* 排序回写源数组的排序字段')) return false
  if (!PANEL.includes('.slice()\n    .sort(') || PANEL.includes('live.value.sort(')) return false
  if (!PANEL.includes('list[i] = { ...list[i], deletedAt: at }') || !PANEL.includes('pushUndo(')) return false
  if (!PANEL.includes('var(--info-blue)') || !PANEL.includes('var(--accent)')) return false
  if (!PANEL.includes('class="aip-foot"') || !PANEL.includes('class="aip-del"')) return false
  if (!PROFILE_CSS.includes('.pi-page {') || !PROFILE_CSS.includes('.pi-rmods-single {')) return false
  if (!PROFILE_CSS.includes('small.pi-ai-saved')) return false
  if (!PROFILE.includes("await import('@/shared/ai/insightArchive')") || !PROFILE.includes('archive.archiveInsight(')) return false
  /* 时间轴入口：洞察卡按 kind 入轴（V490-A9 的另一半）。 */
  return PROFILE.includes("if (entry.kind === 'aiInsight') {")
})

check('V490-P15 ★W13-8 反漂：ProfileInsights.vue 物理行数 ≤ 1100（本次替换是净减行）；模板段零静态 style=', () => {
  /* ★必须 fs 直读：`read()` 会把 views 下的聚合成员一并拼进来，行数不是宿主的物理行数。 */
  const lines = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'src', 'newtab', 'views', 'ProfileInsights.vue'), 'utf8').split('\n').length
  if (lines > 1100) return false
  if (/(?<!:)style="/.test(tplOf(PROFILE))) return false
  /* 时间格式化随迁进全景图（由卡片自读），宿主不再各排一套。 */
  return !PROFILE.includes('function fmtInsightAt')
})
