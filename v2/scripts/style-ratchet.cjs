#!/usr/bin/env node
/* V4.10.0 · 视觉散值棘轮（批次一 · 杠杆 1/2 的量具）

   为什么先立这把尺子：`docs/规划_V4.10_美观与交互提升100倍_三批次.md` 的杠杆 1/2 全是「把散值收敛回令牌」。
   而**收敛类改动最怕的不是改不干净，是改完无法自证**——没有基线读数，"从 891 处降到 700 处"只是感觉。
   所以本工具只做一件事：**把五个维度的散值数出来，并按棘轮口径判定是否回涨**。

   棘轮口径（只许降不许升）：
     · 字号硬编码 <11px        基线 53  → 目标 0
     · gap 阶外值              基线 894
     · padding 阶外值          基线 1874
     · border-radius 阶外值    基线 480
     · font-weight 三档外      基线 189
   每一维的基线写死在 BASELINE 里；实际数超过基线即红（回涨），低于基线即绿（收敛中）。
   ★为什么不用「必须降到 0」：批次一不是一次性 codemod 全清，分批收敛时中途必然高于 0；
     棘轮要拦的是**回涨**（边改边漏、新功能又写散值），不是拦「还没改完」。

   注释里的数字不计入：先剥块注释与行注释，再匹配属性值。

   ★基线为什么在 V4.10.0 中途从 891/1867/477 改成 894/1874/480（只改大这一次，之后只许改小）：
     首版 `strip()` 裸匹配块注释起点，会把 `accept="image/*,.html…"` 里的斜杠星当成注释开头，
     一路吞到下一个注释结束符——`CurationAssetStrip.vue` 因此整段样式被吃掉。
     后果不是「少报一个数」，而是**基线本身是错的**：坏量具量 HEAD（V4.9.3）得 891/1867/477，
     好量具量 HEAD 得 894/1874/480，而当前工作树两把尺子量出来的 gap/padding/radius **完全相同**
     ⇒ 首版报的「gap 收敛 3 / padding 收敛 3 / radius 收敛 2」是量具误差，不是真实收敛。
     量具修正后必须用同一把尺子重测 HEAD 才有资格当基线，否则棘轮一上线就假红。

   用法：
     node scripts/style-ratchet.cjs            人读输出 + 棘轮判定（退出码 1 = 回涨）
     node scripts/style-ratchet.cjs --json     机器可读（供 regression 分片消费）
     node scripts/style-ratchet.cjs --baseline 打印基线与当前对照表
*/
const fs = require('fs')
const path = require('path')

const argv = process.argv.slice(2)
const SRC = path.resolve(__dirname, '..', 'src')

/** 令牌阶梯（真源 = shared/styles/tokens.css，勿在此另立一套） */
const SP = new Set(['4', '8', '12', '16', '24', '32', '48'])       // --sp-1..7
const RAD = new Set(['8', '10', '13', '16', '18', '24', '999'])    // --radius-xs/sm/md/(radius)/lg/xl/full
const FW = new Set(['400', '600', '700'])

/**
 * V4.10.0 开工基线 —— 只许改小，改大即回涨。
 * ★口径：**修正后**的量具对 `git show HEAD:`（V4.9.3 / 42f4189）的 src 实测值，不是首版坏量具的读数。
 *   改基线时必须同时确认「量具没变」，否则就是拿尺子换刻度。
 */
const BASELINE = {
  fontSizeUnder11: 3,
  gapOffScale: 884,
  paddingOffScale: 1836,
  radiusOffScale: 466,
  fontWeightOffScale: 1,
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(vue|css)$/.test(e.name)) out.push(p)
  }
  return out
}

/**
 * 剥注释：整块注释 + 行尾双斜线（避开 http:// 这类：要求双斜线前不是冒号）。
 *
 * ★块注释这条必须带**值内部上下文**判定，不能裸匹配注释开头：
 *   `accept="image/*,.html,.htm,.pdf"` 是全仓真实存在的属性值（AssetManager / CurationAssetStrip /
 *   PoolCardsPanel 三处），它的斜杠星会被裸正则当成注释开头，把后面整段样式吞到下一个注释结束符。
 *   ⇒ 要求斜杠星的前一个字符**不是**引号 / 字母数字 / 下划线 / `=` / 斜杠
 *   （这些都意味着它出现在某个值或路径的内部，而不是一个注释的开头）。
 */
function strip(s) {
  return s.replace(/(^|[^"'\w=\/])\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function scan() {
  const files = walk(SRC, [])
  const dim = { fontSize: {}, gap: {}, padding: {}, radius: {}, fontWeight: {} }
  for (const f of files) {
    const s = strip(fs.readFileSync(f, 'utf8'))
    for (const m of s.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) dim.fontSize[m[1]] = (dim.fontSize[m[1]] || 0) + 1
    for (const m of s.matchAll(/(?:^|[\s;{])gap:\s*(\d+(?:\.\d+)?)px/g)) dim.gap[m[1]] = (dim.gap[m[1]] || 0) + 1
    for (const m of s.matchAll(/padding(?:-(?:top|right|bottom|left))?:\s*([^;}\n]+)/g)) {
      for (const v of m[1].matchAll(/(\d+(?:\.\d+)?)px/g)) dim.padding[v[1]] = (dim.padding[v[1]] || 0) + 1
    }
    for (const m of s.matchAll(/border-radius:\s*([^;}\n]+)/g)) {
      for (const v of m[1].matchAll(/(\d+(?:\.\d+)?)px/g)) dim.radius[v[1]] = (dim.radius[v[1]] || 0) + 1
    }
    for (const m of s.matchAll(/font-weight:\s*(\d{3})/g)) dim.fontWeight[m[1]] = (dim.fontWeight[m[1]] || 0) + 1
  }
  const sum = (o, pred) => Object.entries(o).filter(([k]) => pred(k)).reduce((a, [, v]) => a + v, 0)
  const top = (o, n = 8) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([k, v]) => `${k}px×${v}`).join(' · ')
  return {
    files: files.length,
    fontSizeUnder11: sum(dim.fontSize, k => +k < 11),
    gapOffScale: sum(dim.gap, k => !SP.has(k)),
    paddingOffScale: sum(dim.padding, k => !SP.has(k)),
    radiusOffScale: sum(dim.radius, k => !RAD.has(k)),
    fontWeightOffScale: sum(dim.fontWeight, k => !FW.has(k)),
    detail: {
      fontSizeTop: top(dim.fontSize),
      gapTop: top(dim.gap),
      paddingTop: top(dim.padding),
      radiusTop: top(dim.radius),
      fontWeightTop: Object.entries(dim.fontWeight).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}×${v}`).join(' · '),
    },
  }
}

const r = scan()
const rows = Object.keys(BASELINE).map(k => ({
  维度: k, 基线: BASELINE[k], 当前: r[k], 差: r[k] - BASELINE[k], 回涨: r[k] > BASELINE[k],
}))
const regressed = rows.filter(x => x.回涨)

if (argv.includes('--json')) {
  console.log(JSON.stringify({ ...r, baseline: BASELINE, rows, regressed: regressed.map(x => x.维度) }, null, 2))
  process.exit(regressed.length ? 1 : 0)
}

console.log('== V4.10.0 视觉散值棘轮 ==')
console.log(`扫描 ${r.files} 个 .vue/.css（已剥注释）\n`)
console.log('维度                   基线    当前     差   判定')
for (const x of rows) {
  const mark = x.回涨 ? '✗ 回涨' : (x.差 < 0 ? `✓ 收敛 ${-x.差}` : '· 持平')
  console.log(`${x.维度.padEnd(22)} ${String(x.基线).padStart(5)} ${String(x.当前).padStart(7)} ${String(x.差).padStart(6)}   ${mark}`)
}
console.log('\n-- 分布 top --')
console.log(`字号硬编码  ${r.detail.fontSizeTop}`)
console.log(`gap         ${r.detail.gapTop}`)
console.log(`padding     ${r.detail.paddingTop}`)
console.log(`radius      ${r.detail.radiusTop}`)
console.log(`font-weight ${r.detail.fontWeightTop}`)
console.log('')
if (regressed.length) {
  console.error(`✗ 棘轮红：${regressed.map(x => x.维度).join('、')} 超过基线（散值只许降不许升）`)
  process.exit(1)
}
console.log('✓ 棘轮绿：五维均未超过基线')
