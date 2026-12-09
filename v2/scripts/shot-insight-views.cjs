/**
 * V4.9.2 · AI 洞察卡三视图 / 抽屉 / 左对齐 补拍工具（手动工具，不在回归链里）。
 *
 * ★为什么单独写：`theme-audit.cjs` 的 SCENES 里没有「卡池 · AI 洞察」镜头，
 *   自动实拍永远拍不到本轮的三视图与抽屉 ⇒ 按 AGENTS.md §四，UI 交付就没有真图。
 *   `shot-insight-panorama.cjs` 只拍画像页弹层里的全景图，不覆盖卡池面板。
 *
 * ★数据：用 seed 底 + 三张真实形状的洞察卡（不同 reportType / 不同 coverage），
 *   保证卡片、列表、时间线三视图都有内容可读。
 *
 * 用法：
 *   node scripts/shot-insight-views.cjs                 # 四主题全拍
 *   node scripts/shot-insight-views.cjs --only=oppo     # 单主题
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
const outDir = path.resolve(__dirname, '..', '..', 'docs', '视觉证据_V4.9.2')
const THEMES = ['oppo', 'notion', 'raycast', 'apple']
const themes = argv.only ? String(argv.only).split(',').filter(t => THEMES.includes(t)) : THEMES

const NOW = Date.now()
const HOUR = 3600 * 1000

const CARDS = [
  {
    id: 'insight-views-audit-01',
    kind: 'aiInsight',
    title: '画像洞察 · 2026-12-09',
    reportType: 'profile-insight',
    scopeKey: 'timeline:all:2026-12-09',
    scopeLabel: '时间轴 · 2026-12-09',
    summary: '本次画像覆盖近30天25个活跃日、136张卡，卡型为task105/resource92/curiosity9，无选题卡；结论：资源沉淀远快于任务转化、选题缺位。数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题；最近动作集中于alma研究、X书签消化、知识库索引优化，与JS产品管理及AI赋能75%未完成2项、内容生产工程17%未完成5项有任务呼应，但开源使用仍未收口。',
    sections: [
      {
        key: 'scope-conclusion',
        title: '范围与结论',
        body: [
          '观察范围：时间轴',
          '本次画像覆盖近30天25个活跃日、136张卡；结论：资源沉淀远快于任务转化、选题缺位。',
          '数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题。',
        ].join('\n'),
      },
      { key: 'next-steps', title: '下一步', body: '先把 5 个未完成选题落成卡，再挑 2 个资源补使用场景。' },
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
          '- 当前全库：371 资源 / 55 任务 / 15 好奇心 / 0 选题',
        ].join('\n'),
      },
    ],
    sources: [
      { title: '研究alma，形成移动端的多Agent应用', status: 'partial', note: '无可打开链接，仅取标题' },
      { title: 'Macbed (Appked) Mac 精选软件下载站', url: 'https://example.com/macbed', status: 'ok' },
      { title: '人生意义设计课（豆瓣）', url: 'https://example.com/douban', status: 'ok' },
    ],
    coverage: { expected: 12, read: 9, partial: 3, failed: 0 },
    templateVersion: 1,
    generatedAt: NOW - 2 * HOUR,
    updatedAt: NOW - 2 * HOUR,
    createdAt: NOW - 2 * HOUR,
  },
  {
    id: 'insight-views-audit-02',
    kind: 'aiInsight',
    title: '资源周报 · 2026-12-02 ~ 2026-12-08',
    reportType: 'resource-weekly',
    scopeKey: 'week:2026-12-02',
    scopeLabel: '2026-12-02 ~ 2026-12-08',
    summary: '本周新采集 18 张资源卡，其中 11 张与主攻项目直接相关，3 张只有标题没有可读正文；最值得先读的是知识库索引与 Agent 编排两条线。',
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '本周新采集 18 张，11 张与主攻项目相关。' },
      { key: 'next-steps', title: '下一步', body: '先读索引与编排两条线的 4 张，补使用场景后再决定是否转任务。' },
      { key: 'sources-gaps', title: '来源与缺口', body: '取证 12 张（已读 9 · 仅标题 3 · 失败 0）' },
    ],
    sources: [{ title: 'Macbed (Appked) Mac 精选软件下载站', url: 'https://example.com/macbed', status: 'ok' }],
    coverage: { expected: 12, read: 9, partial: 3, failed: 0 },
    templateVersion: 1,
    generatedAt: NOW - 6 * HOUR,
    updatedAt: NOW - 6 * HOUR,
    createdAt: NOW - 6 * HOUR,
  },
  {
    id: 'insight-views-audit-03',
    kind: 'aiInsight',
    title: '每日战报 · 2026-12-08',
    reportType: 'daily-battle',
    scopeKey: 'daily:2026-12-08',
    scopeLabel: '2026-12-08',
    summary: '今天 3 件计划完成 1 件，另 2 件仍卡在资源缺口；推进顺，但选题转化依旧为零。',
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '3 件计划完成 1 件，选题转化仍为零。' },
      { key: 'next-steps', title: '下一步', body: '明天先补 2 张卡的缺口，再落 1 个选题。' },
      { key: 'sources-gaps', title: '来源与缺口', body: '今日无新增取证；缺口在选题卡。' },
    ],
    sources: [],
    coverage: { expected: 0, read: 0, partial: 0, failed: 0 },
    templateVersion: 1,
    generatedAt: NOW - 26 * HOUR,
    updatedAt: NOW - 26 * HOUR,
    createdAt: NOW - 26 * HOUR,
  },
]

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function main() {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  data.aiInsights = CARDS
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
  const base = `chrome-extension://${extId}/src/newtab/index.html`

  const page = await ctx.newPage()
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await sleep(3000)
  await page.evaluate(async (d) => {
    await chrome.storage.local.set({ zy_data_v2: d, zy_ui_v2: { theme: 'oppo' } })
  }, data)
  await sleep(500)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await sleep(3000)

  const report = []
  for (const theme of themes) {
    await page.evaluate(async (t) => {
      const cur = (await chrome.storage.local.get('zy_ui_v2'))['zy_ui_v2'] || {}
      cur.theme = t
      await chrome.storage.local.set({ zy_ui_v2: cur })
      document.documentElement.dataset.theme = t
    }, theme)
    await sleep(700)

    /* 进卡池 → 切到「AI 洞察」一级页签 */
    const entered = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const tab = [...document.querySelectorAll('.hand-tab')].find(b => /AI\s*洞察/.test(b.textContent || ''))
      if (!tab) return { ok: false, reason: 'no-aiInsight-tab', tabs: document.querySelectorAll('.hand-tab').length }
      tab.click()
      await sl(1200)
      return { ok: !!document.querySelector('.ai-insight-panel'), reason: 'clicked' }
    })

    const measure = async () => page.evaluate(() => {
      const root = document.querySelector('.ai-insight-panel')
      if (!root) return null
      const r = root.getBoundingClientRect()
      /* 左对齐判据：面板标题左边界 vs 池外框内容区左边界 */
      const head = root.querySelector('.aip-head')
      const panel = document.querySelector('.hand-panel, .hand')
      const hr = head ? head.getBoundingClientRect() : null
      return {
        cards: root.querySelectorAll('.aip-card').length,
        rows: root.querySelectorAll('.aip-row').length,
        tlCards: root.querySelectorAll('.aip-tl-card').length,
        left: hr ? Math.round(hr.left) : null,
        rootLeft: Math.round(r.left),
        panelLeft: panel ? Math.round(panel.getBoundingClientRect().left) : null,
      }
    })

    const shots = []
    const shotOf = async (name, selector) => {
      const file = path.join(outDir, `${theme}-${name}.png`)
      const el = (await page.$(selector)) || page
      await el.screenshot({ path: file })
      shots.push(file)
      return file
    }

    await shotOf('insight-card', '.ai-insight-panel')
    const cardM = await measure()

    /* 列表视图 */
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.ai-insight-panel .dk-btn')].find(x => /列表/.test(x.textContent || ''))
      b?.click()
    })
    await sleep(600)
    await shotOf('insight-list', '.ai-insight-panel')
    const listM = await measure()

    /* 时间线视图 */
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.ai-insight-panel .dk-btn')].find(x => /时间线/.test(x.textContent || ''))
      b?.click()
    })
    await sleep(600)
    await shotOf('insight-timeline', '.ai-insight-panel')
    const tlM = await measure()

    /* 抽屉：点第一张时间线卡 */
    const opened = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const card = document.querySelector('.aip-tl-card') || document.querySelector('.aip-card')
      if (!card) return { ok: false, reason: 'no-card' }
      card.click()
      await sl(1200)
      return { ok: !!document.querySelector('.izp-root'), reason: 'clicked' }
    })
    let drawerM = null
    if (opened.ok) {
      await shotOf('insight-drawer', '.drawer')
      drawerM = await page.evaluate(() => {
        const d = document.querySelector('.drawer')
        const root = document.querySelector('.izp-root')
        const th = root?.querySelector('.izp-thesis-text')
        return {
          thesisLen: th ? th.textContent.trim().length : 0,
          clipped: th ? th.scrollHeight > th.clientHeight + 2 : null,
          rows: root ? root.querySelectorAll('.izp-row').length : 0,
        }
      })
    }
    await page.keyboard.press('Escape')
    await sleep(400)

    report.push({ theme, entered, cardM, listM, tlM, opened, drawerM, shots })
    console.log(`${theme}:`, JSON.stringify({ entered, cardM, listM, tlM, opened, drawerM }))
  }

  await ctx.close()
  fs.writeFileSync(path.join(outDir, 'insight-views-report.json'), JSON.stringify(report, null, 2))
  console.log('\n归档到：', outDir)
}

main().catch(e => { console.error('❌', e); process.exit(1) })
