/**
 * V4.10.0 · 批次一本轮 UI 改动的补拍工具（手动工具，不在回归链里）。
 *
 * ★为什么单独写：`theme-audit.cjs` 的 SCENES 里没有「应用内采集面板的标签行」
 *   与「确认框焦点 / Esc 分层」这两个镜头 —— 自动实拍拍不到本轮的交付面。
 *   按 AGENTS.md §四「UI 交付必须展示实际截图」，必须有图。
 *
 * 拍的是**改动本身**，不是「页面能打开」：
 *   ① 应用内采集面板：标签输入框 + 已有标签 chip + 点选选中态（断点 1）
 *   ② 确认框：默认焦点在「取消」+ danger 形态（overlay 栈 O2）
 *   ③ Esc 分层：确认框开着时按 Esc 只关确认框、底层抽屉仍在（overlay 栈 O1）
 *
 * 用法：
 *   node scripts/shot-v410-fixes.cjs                 # 四主题全拍
 *   node scripts/shot-v410-fixes.cjs --only=oppo     # 单主题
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
const outDir = path.resolve(__dirname, '..', '..', 'docs', '视觉证据_V4.10.0')
const THEMES = ['oppo', 'notion', 'raycast', 'apple']
const themes = argv.only ? String(argv.only).split(',').filter(t => THEMES.includes(t)) : THEMES

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function main() {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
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

    /* ① 应用内采集面板：标签行 + chip 选中态
       ★入口是 `?zy-panel=capture`（App.vue 读 query 后 gpOpen），不是 content 侧的 zy-open-capture 事件。 */
    await page.goto(base + '?zy-panel=capture#/', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const capture = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('.gp-overlay.open')) break
        await sl(150)
      }
      const panel = document.querySelector('.gp-overlay.open')
      if (!panel) return { ok: false, reason: 'no-panel' }
      const input = [...panel.querySelectorAll('input.gp-field-input')].find(i => /竞品调研/.test(i.placeholder || ''))
      const chips = [...panel.querySelectorAll('.gp-tag-chip')]
      const before = chips.filter(c => c.classList.contains('on')).length
      if (chips[0]) { chips[0].click(); await sl(300) }
      const after = chips.filter(c => c.classList.contains('on')).length
      return {
        ok: !!input,
        hasTagInput: !!input,
        chipCount: chips.length,
        onBefore: before,
        onAfterClick: after,
        toggled: after !== before,
        /* 落点必须仍是资源卡池（不得改回资源台） */
        poolText: (panel.querySelector('.gp-status-row')?.textContent || '').trim(),
        tagLabel: [...panel.querySelectorAll('.gp-field-label')].map(l => l.textContent.trim()).find(t => /标签/.test(t)) || null,
      }
    })
    await shotOf('capture-tag-row', '.gp-overlay.open')
    await page.keyboard.press('Escape')
    await sleep(500)

    /* ② + ③ 确认框默认焦点 + Esc 只关本层（底下垫一层任务详情抽屉）
       ★为什么用回收站的「清空分区」当触发点：它是本仓少数**真走 useConfirm** 的破坏性确认
         （任务 / 资源 / 选题详情的删除走 ArmDeleteButton 扣扳机，不经 ConfirmDialog）。
         造假入口等于拍一个产品里不存在的形态。
       ★底下那层用任务详情抽屉（`.cal-pool-task` 行，跟 theme-audit 的 drawer-task 镜头同源）。 */
    await page.goto(base + '#/?tab=task', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const drawer = await page.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const row = document.querySelector('.cal-pool-task')
      if (!row) return { ok: false, reason: 'no-task-row' }
      row.click()
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('.drawer')) break
        await sl(150)
      }
      return { ok: !!document.querySelector('.drawer') }
    })

    /* 在抽屉开着的前提下，另开回收站页签触发真 useConfirm —— 两层同时在场 */
    const other = await ctx.newPage()
    await other.goto(base + '#/settings?page=recycle', { waitUntil: 'domcontentloaded' })
    await sleep(2800)
    const focus = await other.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const btn = [...document.querySelectorAll('button')].find(b => /清空/.test(b.textContent || ''))
      if (!btn) return { ok: false, reason: 'no-empty-entry' }
      btn.click()
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('.cdf-box')) break
        await sl(150)
      }
      const box = document.querySelector('.cdf-box')
      if (!box) return { ok: false, reason: 'no-confirm' }
      const active = document.activeElement
      return {
        ok: true,
        danger: !!box.querySelector('.cdf-icon.danger'),
        title: (box.querySelector('.cdf-title')?.textContent || '').trim(),
        focusIsCancel: !!active && active.classList.contains('cdf-btn') && active.classList.contains('cancel'),
        focusText: active ? (active.textContent || '').trim() : null,
      }
    })
    await other.screenshot({ path: path.join(outDir, `${theme}-confirm-focus-cancel.png`) })
    shots.push(`${theme}-confirm-focus-cancel.png`)

    /* ③ Esc 只关确认框、底层抽屉必须还在 */
    const esc = await other.evaluate(async () => {
      const sl = (ms) => new Promise(r => setTimeout(r, ms))
      const before = { confirm: !!document.querySelector('.cdf-box') }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await sl(600)
      const after = { confirm: !!document.querySelector('.cdf-box') }
      return { before, after, confirmClosed: before.confirm && !after.confirm }
    })
    await other.close()
    /* 底层抽屉必须仍在（证明 Esc 没有连带关掉下面那层） */
    const drawerAlive = await page.evaluate(() => !!document.querySelector('.drawer'))
    await shotOf('esc-one-layer', '.drawer')
    await page.keyboard.press('Escape')
    await sleep(400)

    const full = { capture, drawer, focus, esc, drawerAlive, shots }
    report.push({ theme, ...full })
    console.log(`${theme}:`, JSON.stringify(full))
  }

  await ctx.close()
  fs.writeFileSync(path.join(outDir, 'v410-report.json'), JSON.stringify(report, null, 2))
  console.log('\n归档到：', outDir)
}

main().catch(e => { console.error('❌', e); process.exit(1) })
