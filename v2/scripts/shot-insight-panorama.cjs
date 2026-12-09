/**
 * V4.9.1 · 洞察卡「全景图 + 逻辑引导线」补拍工具（手动工具，不在回归链里）。
 *
 * ★为什么单独写：theme-audit.cjs 的 SCENES 里**没有洞察卡镜头**（`rg 'insight|洞察' scripts/theme-audit.cjs`
 *   只命中「画像洞察」页名与历史备案注释）⇒ 自动实拍永远拍不到全景图。而全景图是本轮最核心的 UI 改动，
 *   按 AGENTS.md §四「UI 交付必须展示实际截图」，必须有图。
 *
 * ★数据形状：用用户 2026-12-09 截图里的**真实文案**构造 sections/sources/coverage，
 *   而不是编一段好看的假数据 —— 切分规则（R1~R7）只有在真实形状上才会暴露问题
 *   （例如 next-steps 的「动作行 + 落点行」交替、scope-conclusion 里的裸标题行）。
 *
 * 用法：
 *   node scripts/shot-insight-panorama.cjs                      # 四主题全拍
 *   node scripts/shot-insight-panorama.cjs --only=notion        # 单主题
 *   node scripts/shot-insight-panorama.cjs --data=<backup.json> # 指定数据底
 */
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright-core')
const { CHROME } = require('./browser.cjs')

const argv = Object.fromEntries(process.argv.slice(2).map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a)
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true]
}))

const pkg = argv.pkg ? path.resolve(String(argv.pkg)) : path.resolve(__dirname, '..', 'dist')
const dataFile = argv.data ? path.resolve(String(argv.data)) : path.resolve(__dirname, '..', 'fixtures', 'v484-theme-seed.json')
const outDir = path.resolve(__dirname, '..', '..', 'docs', '视觉证据_V4.9.1')
const THEMES = ['oppo', 'notion', 'raycast', 'mono']
const themes = argv.only ? String(argv.only).split(',').filter(t => THEMES.includes(t)) : THEMES

/* ★用户截图原文（2026-12-09 画像洞察弹层）。一字不改，只补结构字段。 */
/* ★时间戳必须落「今天」：`PiTimeline.insightEntries` 用 `dayKey(generatedAt)` 入轴，
   且 `entry.isHistory = day !== today` —— 用固定历史日会渲染成「历史记录」（灰虚线），
   拍出来的不是当前态。 */
const DAY = Date.now() - 2 * 60 * 60 * 1000
const CARD = {
  id: 'insight-pano-audit-01',
  kind: 'aiInsight',
  title: '画像洞察 · 2026-12-09',
  reportType: 'profile-insight',
  scopeKey: 'profile:all:2026-12-09',
  scopeLabel: '时间轴 · 2026-12-09',
  summary: '本次画像覆盖近30天25个活跃日、136张卡，卡型为task105/resource92/curiosity9，无选题卡；结论：资源沉淀远快于任务转化、选题缺位。数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题；最近动作集中于alma研究、X书签消化、知识库索引优化，与JS产品管理及AI赋能75%未完成2项、内容生产工程17%未完成5项有任务呼应，但开源使…',
  sections: [
    {
      key: 'scope-conclusion',
      title: '范围与结论',
      body: [
        '观察范围：时间轴',
        '本次画像覆盖近30天25个活跃日、136张卡，卡型为task105/resource92/curiosity9，无选题卡；结论：资源沉淀远快于任务转化、选题缺位。数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题；最近动作集中于alma研究、X书签消化、知识库索引优化，与JS产品管理及AI赋能75%未完成2项、内容生产工程17%未完成5项有任务呼应，但开源使用仍未收口。',
      ].join('\n'),
    },
    {
      key: 'next-steps',
      title: '下一步',
      body: '见「范围与结论」中的行动指示；执行由用户决定。',
    },
    {
      key: 'sources-gaps',
      title: '来源与缺口',
      body: [
        '主攻项目：JS产品管理及 AI 赋能（75%，未完成 2 项）；内容生产工程（17%，未完成 5 项）',
        '取证 12 张卡（已读链接 9 · 仅标题 3 · 失败 0）',
        '事实依据：',
        '- 时间轴覆盖：近 30 天 25 个活跃日，136 张卡片',
        '- 写入与修改事件：206 次',
        '- 状态变化：78 次；类型分布：task 105 / resource 92 / curiosity 9',
        '- 最近动作：研究alma，形成移动端的多Agent应用（task）；Appked - Curated Mac Apps, Games & Desktop Essentials（resource）；X书签消化，技能沉淀，投入生产（task）；个人知识库优化，特别是索引层面，产出解决方案（task）',
        '- 当前全库：371 资源 / 55 任务 / 15 好奇心 / 0 选题',
      ].join('\n'),
    },
  ],
  sources: [
    { title: '研究alma，形成移动端的多Agent应用', status: 'partial', note: '无可打开链接，仅取标题' },
    { title: 'Macbed (Appked) Mac 精选软件下载站', url: 'https://example.com/macbed', status: 'ok' },
    { title: 'X书签消化，技能沉淀，投入生产', status: 'partial', note: '无可打开链接，仅取标题' },
    { title: '个人知识库优化，特别是索引层面，产出解决方案', status: 'partial', note: '无可打开链接，仅取标题' },
    { title: '人生意义设计课（豆瓣）', url: 'https://example.com/douban', status: 'ok' },
  ],
  coverage: { expected: 12, read: 9, partial: 3, failed: 0 },
  templateVersion: 1,
  generatedAt: DAY,
  updatedAt: DAY,
  createdAt: DAY,
}

async function main() {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  data.aiInsights = [CARD]
  fs.mkdirSync(outDir, { recursive: true })

  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    executablePath: CHROME,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${pkg}`, `--load-extension=${pkg}`, '--hide-scrollbars'],
  })
  let [worker] = ctx.serviceWorkers()
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 20000 })
  const extId = new URL(worker.url()).host
  /* ★入口不是 `newtab.html`：dist 里是 `src/newtab/index.html`（与 theme-audit.cjs 的 EXT_INDEX 同口径）。
     写 `newtab.html` 会 ERR_FILE_NOT_FOUND。 */
  const base = `chrome-extension://${extId}/src/newtab/index.html`

  const page = await ctx.newPage()
  await page.goto(base + '#/profile', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)
  await page.evaluate(async (d) => {
    await chrome.storage.local.set({ zy_data_v2: d, zy_ui_v2: { theme: 'notion' } })
  }, data)
  await page.waitForTimeout(500)
  /* R170：boot 后注入的偏好到不了运行中的 store.ui ⇒ 强制重载一次让 store 读全量。 */
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)

  const report = []
  for (const theme of themes) {
    await page.evaluate(async (t) => {
      const cur = (await chrome.storage.local.get('zy_ui_v2'))['zy_ui_v2'] || {}
      cur.theme = t
      await chrome.storage.local.set({ zy_ui_v2: cur })
      document.documentElement.dataset.theme = t
    }, theme)
    await page.waitForTimeout(700)

    /* 画像洞察页：点「时间轴」页签 → 点洞察卡条目（`.pit-card`）→ 弹层里是 `.izp-root`。 */
    const opened = await page.evaluate(async () => {
      const sleep = (ms) => new Promise(r => setTimeout(r, ms))
      const tabs = [...document.querySelectorAll('button, [role="tab"]')]
      const tl = tabs.find(b => /时间轴/.test(b.textContent || ''))
      if (tl) { tl.click(); await sleep(1500) }
      const cards = [...document.querySelectorAll('.pit-card')]
      const hit = cards.find(el => /画像洞察/.test(el.textContent || '') && el.offsetParent !== null)
      if (!hit) return { ok: false, reason: 'no-pit-card', tabs: tabs.length, candidates: cards.length }
      hit.click()
      await sleep(1500)
      return { ok: !!document.querySelector('.izp-root'), reason: 'clicked' }
    })

    const metrics = await page.evaluate(() => {
      const root = document.querySelector('.izp-root')
      if (!root) return null
      const r = root.getBoundingClientRect()
      return {
        rows: root.querySelectorAll('.izp-row').length,
        steps: root.querySelectorAll('.izp-step').length,
        metrics: root.querySelectorAll('.izp-metric').length,
        points: root.querySelectorAll('.izp-point').length,
        actions: root.querySelectorAll('.izp-action').length,
        srcs: root.querySelectorAll('.izp-src').length,
        covBar: !!root.querySelector('.izp-cov-bar'),
        flow: [...root.querySelectorAll('.izp-flow span')].map(s => s.textContent.trim()).filter(Boolean),
        w: Math.round(r.width),
        h: Math.round(r.height),
        /* 步骤与模块必须同一水平带：逐行比 top 差 */
        rowAlign: [...root.querySelectorAll('.izp-row')].map(row => {
          const s = row.querySelector('.izp-step')
          const m = row.querySelector('.izp-mod, .izp-base')
          if (!s || !m) return null
          return Math.round(Math.abs(s.getBoundingClientRect().top - m.getBoundingClientRect().top))
        }),
      }
    })

    const file = path.join(outDir, `pano-${theme}.png`)
    if (metrics) {
      /* ★截 `.md-panel` 而不是 `.izp-root`：`.md-body` 是弹层内滚动容器（`overflow-y:auto`），
         `.izp-root` 实际高 1443 > 面板可视高 —— 截 `.izp-root` 会让截图器把元素滚到底再拼，
         结果**底部的页面内容（时间轴卡）透进画面**，那是截图假象不是产品缺陷。
         用户真实看到的是面板可视区，所以截面板。 */
      const el = (await page.$('.md-panel')) || (await page.$('.izp-root'))
      await el.screenshot({ path: file })
    }
    /* 补拍：把 `.md-body` 滚到底，验证第 ④ 步「证据底座」与「阅读顺序」条真的可读
       （首屏只到第 ③ 步，第 ④ 步不验证就等于「步骤 4 指向空白」这个坑没查）。 */
    const bottomFile = path.join(outDir, `pano-${theme}-bottom.png`)
    const bottom = await page.evaluate(async () => {
      const sleep = (ms) => new Promise(r => setTimeout(r, ms))
      const body = document.querySelector('.md-body')
      if (!body) return null
      body.scrollTop = body.scrollHeight
      await sleep(500)
      const root = document.querySelector('.izp-root')
      const base = document.querySelector('.izp-base')
      const flow = document.querySelector('.izp-flow')
      const vh = body.clientHeight
      const vis = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); const b = body.getBoundingClientRect(); return r.bottom > b.top && r.top < b.bottom }
      return {
        scrollTop: body.scrollTop,
        clientH: vh,
        baseVisible: vis(base),
        flowVisible: vis(flow),
        covBar: !!root?.querySelector('.izp-cov-bar'),
        srcCount: root?.querySelectorAll('.izp-src').length || 0,
      }
    })
    if (bottom) {
      const el = (await page.$('.md-panel')) || (await page.$('.izp-root'))
      await el.screenshot({ path: bottomFile })
    }
    report.push({ theme, opened, metrics, bottom, file: metrics ? file : null, bottomFile: bottom ? bottomFile : null })
    console.log(`${theme}:`, JSON.stringify({ opened, metrics, bottom }))

    /* 收尾：Esc 关弹层，防串场 */
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  }

  await ctx.close()
  fs.writeFileSync(path.join(outDir, 'pano-report.json'), JSON.stringify(report, null, 2))
  console.log('\n归档到：', outDir)
}

main().catch(e => { console.error('❌', e); process.exit(1) })
