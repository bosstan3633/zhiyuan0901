/**
 * V4.10.0 · 批次一：视觉散值棘轮（排印重建 + 间距/圆角归令牌）
 *
 * 为什么先立量具：规划里的杠杆 1/2 全是「把散值收敛回令牌」，而收敛类改动最怕的不是改不干净，
 * 是**改完无法自证**——没有基线读数，「从 891 降到 700」只是感觉。
 * 本分片不判「必须降到 0」（批次一是分批收敛，中途必然高于 0），只判**不得回涨**：
 * 边改边漏、新功能又写散值，才是棘轮要拦的。
 *
 * ★本轮（V4.10.0 开工）基线 = 实跑当前值，五维全部「持平」即绿。
 * 后续每轮改小基线时**必须同步改 style-ratchet.cjs 的 BASELINE**，否则棘轮形同虚设。
 */
const { check, runGateSync } = require('./helpers.cjs')
const fs = require('fs')
const path = require('path')

console.log('【V4.10.0 · 批次一 · 视觉散值棘轮】')

const RATCHET = path.join(__dirname, '..', 'style-ratchet.cjs')
const SRC = RATCHET.replace(/scripts[\\/]style-ratchet\.cjs$/, 'src')

/* ───────── R1 · 量具在位且能跑 ───────── */
check('V410-R1 ★散值棘轮量具在位：五维（<11px 字号 / gap / padding / radius / font-weight）都数得出来，且退出码语义正确', () => {
  if (!fs.existsSync(RATCHET)) return false
  const s = fs.readFileSync(RATCHET, 'utf8')
  return s.includes('fontSizeUnder11') && s.includes('gapOffScale') && s.includes('paddingOffScale')
    && s.includes('radiusOffScale') && s.includes('fontWeightOffScale')
    && s.includes("const SP = new Set(['4', '8', '12', '16', '24', '32', '48'])")
    && s.includes("const RAD = new Set(['8', '10', '13', '16', '18', '24', '999'])")
    && s.includes("const FW = new Set(['400', '600', '700'])")
    && s.includes('process.exit(regressed.length ? 1 : 0)')
})

/* ───────── R2 · 令牌阶梯与真源一致 ───────── */
check('V410-R2 ★棘轮的令牌阶梯必须跟 tokens.css 同源：间距 7 档 / 圆角 7 档 / 字重 3 档 —— 量具自造一套阶梯就等于把散值判成合规', () => {
  const tokens = fs.readFileSync(path.join(SRC, 'shared', 'styles', 'tokens.css'), 'utf8')
  const sp = ['--sp-1: 4px', '--sp-2: 8px', '--sp-3: 12px', '--sp-4: 16px', '--sp-5: 24px', '--sp-6: 32px', '--sp-7: 48px']
  const rad = ['--radius-xs: 8px', '--radius-sm: 10px', '--radius-md: 13px', '--radius: 16px', '--radius-lg: 18px', '--radius-xl: 24px', '--radius-full: 999px']
  return sp.every(t => tokens.includes(t)) && rad.every(t => tokens.includes(t))
})

/* ───────── R3 · 棘轮实跑：五维不得回涨 ───────── */
check('V410-R3 ★棘轮实跑：五维散值均未超过基线（只许降不许升；回涨即红）', () => {
  const r = runGateSync(RATCHET, ['--json'], 60000)
  let out = null
  try { out = JSON.parse(r.stdout || '') } catch { }
  if (!out) { console.log('     读不到棘轮 JSON：' + String(r.stdout || r.stderr || '').slice(0, 160)); return false }
  if (out.regressed && out.regressed.length) {
    console.log('     回涨维度：' + out.regressed.join('、'))
    for (const row of out.rows.filter(x => x.回涨)) console.log(`       ${row.维度} 基线 ${row.基线} → 当前 ${row.当前}`)
    return false
  }
  return out.files > 150 && out.rows.length === 5
})

/* ───────── R4 · 基线非空且可追溯 ───────── */
check('V410-R4 ★基线必须是实跑得出的非零值：零基线等于没有棘轮（任何散值都算合规）', () => {
  const s = fs.readFileSync(RATCHET, 'utf8')
  const m = s.slice(s.indexOf('const BASELINE = {'), s.indexOf('}', s.indexOf('const BASELINE = {')))
  const nums = [...m.matchAll(/:\s*(\d+)/g)].map(x => +x[1])
  return nums.length === 5 && nums.every(n => n > 0)
})

/* ───────── R5 · 量具本身不许被"注释吃掉" ─────────
   ★为什么补这条：V4.10.0 开工当天就抓到量具自身的 bug —— 首版 `strip()` 裸匹配块注释起点，
   把 `accept="image/*,.html…"` 里的斜杠星当注释开头，吞掉 `CurationAssetStrip.vue` 整段样式。
   后果不是"少报一个数"，而是**基线本身是错的**：坏量具量 HEAD 得 891/1867/477，
   好量具量 HEAD 得 894/1874/480，而工作树两把尺子量出来的 gap/padding/radius 完全相同
   ⇒ 首版报的"收敛 3/3/2"是量具误差。量具出错比没有量具更坏，因为它给出的是**假收敛**。
   本条用一组最小样本钉住 `strip()` 的两条边界：属性值里的斜杠星必须保留、真注释必须剥掉。 */
check('V410-R5 ★量具的注释剥离必须区分「属性值里的斜杠星」与「真注释」：accept="image/*" 不许吞掉后面的声明，而 /* … */ 必须被剥掉 —— 量具出错会给假收敛，比没有量具更坏', () => {
  const s = fs.readFileSync(RATCHET, 'utf8')
  const m = s.match(/function strip\(s\)\s*\{\s*return\s*(.+)\n\}/)
  if (!m) return false
  const body = m[1]
  /* ① 必须带值内部上下文判定：裸的块注释起点（前面没有任何字符类约束）即红 */
  if (/\.replace\(\/\\\/\\\*\[\\s\\S\]\*\?\\\*\\\/\//.test(body)) return false
  /* ② 前置字符类必须排除引号（值内部）与字母数字 / 下划线 / 等号 / 斜杠。
     ★双引号在字符类里写作 " 本身，单引号写作 '；两者都要在才算「排除了引号上下文」。 */
  const lit = body.match(/\.replace\((\/(?:\\.|[^/\\])+\/[a-z]*)/)
  if (!lit) return false
  const cls = lit[1].match(/\[\^([^\]]*)\]/)
  if (!cls) return false
  const inner = cls[1]
  if (!inner.includes('"') || !inner.includes("'")) return false
  if (!inner.includes('\\w') || !inner.includes('=') || !inner.includes('\\/')) return false
  /* ③ 实跑**源码里那一模一样的正则**验两条边界（不手抄、不改写 —— 抄一遍就可能抄成另一个东西） */
  const lastSlash = lit[1].lastIndexOf('/')
  const re = new RegExp(lit[1].slice(1, lastSlash), lit[1].slice(lastSlash + 1))
  const sample = '<input accept="image/*,.html" />\n.a { font-weight: 800; } /* 真注释 font-weight: 500 */\n.b { font-weight: 900; }'
  const out = sample.replace(re, '$1').replace(/(^|[^:])\/\/.*$/gm, '$1')
  return out.includes('image/*') && !out.includes('真注释') && /font-weight: 800/.test(out) && /font-weight: 900/.test(out)
})
