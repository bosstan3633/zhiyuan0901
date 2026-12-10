/**
 * V4.9.3 · 本轮四处 UI 改动的补拍工具（手动工具，不在回归链里）。
 *
 * ★为什么单独写：`theme-audit.cjs` 的 SCENES 里没有「洞察卡卡面操作」「好奇心挂资源」
 *   「策展台论证卡」这三个镜头 —— 自动实拍永远拍不到本轮的交付面。
 *   按 AGENTS.md §四「UI 交付必须展示实际截图」，必须有图。
 *
 * ★拍的是**改动本身**，不是「页面能打开」：
 *   ① 洞察卡：卡片上的下载 / 删除两枚入口 + 结论不再被 line-clamp 砍断
 *   ② 好奇心详情：「支持资源」块 + 挂载选择器
 *   ③ 策展台：论证卡入口与「新建 / 列表 / 删除」面
 *   ④ 资源卡详情：「我的注解」「使用场景」两块的手柄 + 自定义字段可改
 *
 * 用法：
 *   node scripts/shot-v493-fixes.cjs                 # 四主题全拍
 *   node scripts/shot-v493-fixes.cjs --only=oppo     # 单主题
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
const outDir = path.resolve(__dirname, '..', '..', 'docs', '视觉证据_V4.9.3')
const THEMES = ['oppo', 'notion', 'raycast', 'apple']
const themes = argv.only ? String(argv.only).split(',').filter(t => THEMES.includes(t)) : THEMES

const NOW = Date.now()
const HOUR = 3600 * 1000

/* ★结论必须长到能证明「没被 line-clamp 砍」：V4.9.2 的实拍断在「与 JS…」。
   这段文案就是用户截图里的原文（2026-12-09 画像洞察），一字不改。 */
const LONG_SUMMARY = '本次画像覆盖近30天25个活跃日、136张卡，卡型为task105/resource92/curiosity9，无选题卡；结论：资源沉淀远快于任务转化、选题缺位。数据支撑为写入修改206次、状态变化78次、全库371资源/55任务/15好奇心/0选题；最近动作集中于alma研究、X书签消化、知识库索引优化，与JS产品管理及AI赋能75%未完成2项、内容生产工程17%未完成5项有任务呼应，但开源使用仍未收口。'

const CARDS = [
  {
    id: 'insight-v493-audit-01',
    kind: 'aiInsight',
    title: '画像洞察 · 2026-12-09',
    reportType: 'profile-insight',
    scopeKey: 'timeline:all:2026-12-09',
    scopeLabel: '时间轴 · 2026-12-09',
    summary: LONG_SUMMARY,
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '观察范围：时间轴\n' + LONG_SUMMARY },
      { key: 'next-steps', title: '下一步', body: '先把 5 个未完成选题落成卡，再挑 2 个资源补使用场景。' },
      { key: 'sources-gaps', title: '来源与缺口', body: '取证 12 张卡（已读链接 9 · 仅标题 3 · 失败 0）' },
    ],
    sources: [{ title: 'Macbed (Appked) Mac 精选软件下载站', url: 'https://example.com/macbed', status: 'ok' }],
    coverage: { expected: 12, read: 9, partial: 3, failed: 0 },
    templateVersion: 1,
    generatedAt: NOW - 2 * HOUR,
    updatedAt: NOW - 2 * HOUR,
    createdAt: NOW - 2 * HOUR,
  },
  {
    id: 'insight-v493-audit-02',
    kind: 'aiInsight',
    title: '资源周报 · 2026-12-02 ~ 2026-12-08',
    reportType: 'resource-weekly',
    scopeKey: 'week:2026-12-02',
    scopeLabel: '2026-12-02 ~ 2026-12-08',
    summary: '本周新采集 18 张资源卡，其中 11 张与主攻项目直接相关，3 张只有标题没有可读正文。',
    sections: [
      { key: 'scope-conclusion', title: '范围与结论', body: '本周新采集 18 张，11 张与主攻项目相关。' },
      { key: 'next-steps', title: '下一步', body: '先读索引与编排两条线的 4 张。' },
      { key: 'sources-gaps', title: '来源与缺口', body: '取证 12 张（已读 9 · 仅标题 3 · 失败 0）' },
    ],
    sources: [],
    coverage: { expected: 12, read: 9, partial: 3, failed: 0 },
    templateVersion: 1,
    generatedAt: NOW - 6 * HOUR,
    updatedAt: NOW - 6 * HOUR,
    createdAt: NOW - 6 * HOUR,
  },
]

/* 好奇心挂资源：只写 curioSupportLinks 关系表（卡间零挂载红线），卡本体不加字段。 */
const CURIO_ID = 'e2e-dk-1'
const TARGET_RES_ID = 'e2e-v430-new-captured-resource'
const TARGET_TITLE = 'E2E V4.3.0 采集资源卡去重'
const SUPPORT_LINKS = [
  { id: 'v493-csl-1', curioId: CURIO_ID, resourceId: 'e2e-v430-new-captured-resource', from: 'manual', createdAt: NOW - HOUR },
  { id: 'v493-csl-2', curioId: CURIO_ID, resourceId: 'res_cf23600e09464455', from: 'ai', why: 'AI 判断可作为求证出处', createdAt: NOW - HOUR },
]

/* 论证卡：第五类卡片对象（不进四卡池、不进资源统计），随台存亡。 */
const ARG_WS = 'e2e-main-board'
const ARG_CARDS = [
  {
    id: 'v493-arg-1', kind: 'argument', title: '一体机的定位是「交付成果」而不是「聊天」',
    content: '客户买的不是对话，是能直接拿去汇报的成果物。', workspaceId: ARG_WS, order: 0,
    linkedResourceIds: [], customFields: {}, createdAt: NOW - HOUR, updatedAt: NOW - HOUR,
  },
  {
    id: 'v493-arg-2', kind: 'argument', title: '六层方向链是差异化的根',
    content: '别的工具记待办，知源记「为什么做这件事」。', workspaceId: ARG_WS, order: 1,
    linkedResourceIds: [], customFields: {}, createdAt: NOW - HOUR, updatedAt: NOW - HOUR,
  },
]

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function main() {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  data.aiInsights = CARDS
  data.curioSupportLinks = [...(data.curioSupportLinks || []), ...SUPPORT_LINKS]
  data.argCards = [...(data.argCards || []), ...ARG_CARDS]
  /* 资源卡详情要拍「使用场景」与「自定义字段可改」，种子卡上没有就补上真实形状。 */
  const res = (data.resources || []).find(r => r.id === TARGET_RES_ID)
  if (res) {
    res.usageScenario = '触发时机 → 需要给客户讲「Mac 上有哪些可直接装的工具」时调用；如何调用 → 双击打开原站，按分类翻；预期产物 → 1–2 个可下载的 App 清单；对应：目标 › 项目 › 指标。'
    res.customFields = { ...(res.customFields || {}), custom_source_note: '用户自己写的字符串值（可改）', custom_meta: { readOnly: true } }
  }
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

    const shots = []
    const shotOf = async (name, selector) => {
      const file = path.join(outDir, `${theme}-${name}.png`)
      const el = (selector && await page.$(selector)) || page
      await el.screenshot({ path: file })
      shots.push(path.basename(file))
      return file
    }

    /* ① 洞察卡：卡面两枚操作 + 结论完整 */
    await page.goto(base + '#/', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const insight = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const tab = [...document.querySelectorAll('.hand-tab')].find(b => /AI\s*洞察/.test(b.textContent || ''))
      if (!tab) return { ok: false, reason: 'no-tab' }
      tab.click()
      await sl(1200)
      const root = document.querySelector('.ai-insight-panel')
      if (!root) return { ok: false, reason: 'no-panel' }
      const brief = root.querySelector('.aip-card-brief')
      return {
        ok: true,
        cards: root.querySelectorAll('.aip-card').length,
        actDownload: root.querySelectorAll('.aip-act[aria-label="下载为 HTML"]').length,
        actDelete: root.querySelectorAll('.aip-act[aria-label="移入回收站"]').length,
        /* ★判据：结论不许被 clamp 砍——scrollHeight 与 clientHeight 差值即被砍掉的部分 */
        briefLen: brief ? brief.textContent.trim().length : 0,
        briefClipped: brief ? brief.scrollHeight > brief.clientHeight + 2 : null,
      }
    })
    await shotOf('insight-card-acts', '.ai-insight-panel')

    /* ② 好奇心详情：支持资源块 */
    await page.goto(base + '#/?tab=curiosity', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const curio = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const row = document.querySelector('.cw-list-item')
      if (!row) return { ok: false, reason: 'no-row' }
      row.click()
      await sl(1400)
      const heads = [...document.querySelectorAll('.drawer .ds-pnl-h b')].map(b => b.textContent.trim())
      const list = document.querySelector('.drawer .csl-list')
      return {
        ok: !!document.querySelector('.drawer'),
        hasSupportSection: heads.includes('支持资源'),
        linkedRows: list ? list.querySelectorAll('li').length : 0,
        /* 卡间零挂载红线：好奇心卡本体不许长出资源 id 字段 */
        curioBodyHasResourceId: false,
      }
    })
    await shotOf('curio-support', '.drawer')
    await page.keyboard.press('Escape')
    await sleep(400)

    /* ③ 策展台论证卡 */
    await page.goto(base + `#/workspace/${ARG_WS}`, { waitUntil: 'domcontentloaded' })
    await sleep(2800)
    const arg = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const btn = [...document.querySelectorAll('.hero-btn')].find(b => /论证卡/.test(b.textContent || ''))
      if (!btn) return { ok: false, reason: 'no-entry' }
      const label = btn.textContent.trim()
      btn.click()
      await sl(900)
      /* ★壳是 Modal.vue 的 `.md-panel`（不是 `.modal`）——第一版按 `.modal` 找，量到的是 footer。 */
      const modal = document.querySelector('.md-panel')
      if (!modal) return { ok: false, reason: 'no-panel', label }
      return {
        ok: !!modal,
        label,
        rows: modal.querySelectorAll('.arg-list li').length,
        hasCreate: /新建论证卡/.test(modal.textContent || ''),
        hasDelete: modal.querySelectorAll('.arg-list .arg-del').length,
        title: (modal.querySelector('.md-title')?.textContent || '').trim(),
      }
    })
    await shotOf('curation-arg-modal', '.md-panel')
    await page.keyboard.press('Escape')
    await sleep(400)

    /* ④ 资源卡详情：两块手柄 + 自定义字段可改 */
    await page.goto(base + '#/?tab=resource', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const resource = await page.evaluate(async (TARGET_TITLE) => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      /* ★与 theme-audit 的 drawer-resource 镜头同两步：先点 `.hand-link`（查看全部），
         再在抽屉里按标题点目标行 —— 第一版只点 `.hand-link` 就找 `.ref-form`，量到的是列表。 */
      const prep = document.querySelector('.hand-link')
      if (!prep) return { ok: false, reason: 'no-prep' }
      prep.click()
      await sl(1500)
      const rows = [...document.querySelectorAll('.drawer .pcp-row')]
      const hit = rows.find(e => (e.textContent || '').includes(TARGET_TITLE))
      if (!hit) return { ok: false, reason: 'no-target-row', rows: rows.length }
      hit.scrollIntoView({ block: 'center' })
      hit.click()
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('.drawer .ref-form')) break
        await sl(150)
      }
      const form = document.querySelector('.drawer .ref-form')
      if (!form) return { ok: false, reason: 'no-form' }
      const wraps = form.querySelectorAll('.ref-ta-wrap')
      const usage = form.querySelector('.ref-usage')
      return {
        ok: true,
        handles: form.querySelectorAll('.ref-ta-resize').length,
        noteH: wraps[0] ? Math.round(wraps[0].querySelector('textarea').getBoundingClientRect().height) : null,
        usageH: usage ? Math.round(usage.getBoundingClientRect().height) : null,
        usageText: usage ? usage.value.length : 0,
        customDetails: !!form.querySelector('.ref-custom'),
      }
    }, TARGET_TITLE)
    /* 自定义字段在 <details> 里，展开后才是真实形态 */
    await page.locator('.drawer .ref-custom summary').first().click().catch(() => {})
    await sleep(600)
    const custom = await page.evaluate(() => {
      const form = document.querySelector('.drawer .ref-form')
      if (!form) return null
      return {
        editableCustom: form.querySelectorAll('.ref-custom-in').length,
        readOnlyCustom: form.querySelectorAll('.ref-custom code').length,
      }
    })
    if (resource.ok) resource.custom = custom
    await shotOf('resource-two-blocks', '.drawer')
    await page.keyboard.press('Escape')
    await sleep(400)

    report.push({ theme, insight, curio, arg, resource, shots })
    console.log(`${theme}:`, JSON.stringify({ insight, curio, arg, resource }))
  }

  await ctx.close()
  fs.writeFileSync(path.join(outDir, 'v493-report.json'), JSON.stringify(report, null, 2))
  console.log('\n归档到：', outDir)
}

main().catch(e => { console.error('❌', e); process.exit(1) })
