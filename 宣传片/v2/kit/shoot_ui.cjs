#!/usr/bin/env node
/**
 * 宣传片实机截图（v4.8.7 · 纸墨白 notion 主题 · 1920×1080）
 *
 * 为什么重写而不是改 `宣传片/work/shoot_ui.cjs`：
 *  ① 那份脚本主题写死 `linear`（深空薰衣草），V4.4.0–V4.5.0 已退役；
 *  ② 它的镜头清单是旧母本 02-9 的（导出面板 / 复用计数特写），不是本次分镜要的 14 张；
 *  ③ 它注入的 `work/demo_data.json` 缺 V4.5/V4.7 字段且用旧字段名（见 make_demo_data.cjs 头注释）。
 *
 * 机制沿用成熟的两条（不新造）：
 *  · 注入 chrome.storage.local + **强制重载**（后注入的 uiPrefs 到不了运行中的 store —— theme-audit R170 备案）
 *  · 浏览器解析走 `v2/scripts/browser.cjs` 的 CHROME（四级回落唯一实现）
 *
 * 用法：
 *   node shoot_ui.cjs                # 拍全部 14 张
 *   node shoot_ui.cjs --only=home_today3,compass_full
 *   node shoot_ui.cjs --host=http://127.0.0.1:8799/host_page.html   # 浮层宿主页（需自起静态服务）
 */
const fs = require('fs')
const path = require('path')
const http = require('http')

const V2 = path.resolve(__dirname, '..', '..', '..', 'v2')
const { chromium } = require(path.join(V2, 'node_modules', 'playwright-core'))
const { CHROME } = require(path.join(V2, 'scripts', 'browser.cjs'))

const DIST = path.join(V2, 'dist')
const DATA = path.resolve(__dirname, 'demo_data.json')
const EVENTS = path.resolve(__dirname, 'event_log.json')
const HOST_HTML = path.resolve(__dirname, 'host_page.html')
const OUT = path.resolve(__dirname, '..', 'shots')
const VP = { width: 1920, height: 1080 }
const WS_ID = 'zy-audit-curation'
const THEME = 'notion' // 纸墨白

const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a)
  return m ? [m[1], m[2] ?? true] : [a, true]
}))
const ONLY = argv.only ? String(argv.only).split(',').map((s) => s.trim()) : null
const want = (name) => !ONLY || ONLY.includes(name)

const log = (m) => console.log(m)
const shots = []
const failed = []

async function shoot(page, name) {
  const f = path.join(OUT, `${name}.png`)
  await page.screenshot({ path: f })
  const kb = (fs.statSync(f).size / 1024).toFixed(0)
  shots.push({ name, file: f, kb })
  log(`  ✓ ${name}.png  ${kb}KB`)
}

/** 取景归零：滚动 + 鼠标 + 关动画/过渡/光标闪烁（theme-audit resetView 同法）。 */
async function resetView(page) {
  await page.mouse.move(0, 0).catch(() => {})
  await page.evaluate(async () => {
    const settle = () => {
      window.scrollTo(0, 0)
      const de = document.scrollingElement || document.documentElement
      if (de && de.scrollTop !== 0) de.scrollTop = 0
      return window.scrollY
    }
    for (let i = 0; i < 5; i++) { if (settle() === 0) break; await new Promise((r) => setTimeout(r, 60)) }
    for (const el of Array.from(document.querySelectorAll('*'))) if (el.scrollTop) el.scrollTop = 0
    if (window.__ZY_CALM__ !== true) {
      window.__ZY_CALM__ = true
      const st = document.createElement('style')
      st.id = '__zy_calm__'
      st.textContent = '*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important}'
      document.head.appendChild(st)
    }
    try { for (const a of (document.getAnimations ? document.getAnimations() : [])) { try { a.finish() } catch (e) {} } } catch (e) {}
  }).catch(() => {})
  await page.waitForTimeout(350)
}

/** DOM 沉降等待：指纹连续两次不变（theme-audit settle 同法），替掉盲等固定时长。 */
async function settle(page, maxMs = 8000) {
  let last = null
  let stable = 0
  const until = Date.now() + maxMs
  while (Date.now() < until) {
    const fp = await page.evaluate(() => {
      const n = document.getElementsByTagName('*').length
      return n + '|' + location.hash
    }).catch(() => null)
    if (fp === null) return
    if (fp === last) { if (++stable >= 2) return } else { stable = 0; last = fp }
    await page.waitForTimeout(220)
  }
}

/** 起一个本地静态服务给浮层宿主页（content script 只注入 http/https，data: 会被拦）。 */
function serveHost() {
  return new Promise((resolve) => {
    const html = fs.readFileSync(HOST_HTML, 'utf8')
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(html)
    })
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      resolve({ srv, url: `http://127.0.0.1:${port}/host_page.html` })
    })
  })
}

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'))
  const events = JSON.parse(fs.readFileSync(EVENTS, 'utf8'))

  const { srv, url: OV_HOST } = await serveHost()
  log(`▶ 宿主页服务：${OV_HOST}`)
  log('▶ 启动浏览器（加载扩展）…')

  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    viewport: VP,
    deviceScaleFactor: 1,
    executablePath: CHROME,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  })

  let [worker] = ctx.serviceWorkers()
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 20000 })
  const extId = new URL(worker.url()).host
  const base = `chrome-extension://${extId}/src/newtab/index.html`
  log(`  扩展已加载：${extId}`)

  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)

  /* ① 先进一次让扩展完成初始化（否则注入会被 createDefaultData 覆盖） */
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)

  /* ② 注入演示数据 + 锁纸墨白主题。
     事件日志是热力图的真源（`buildDailyStats(data, events)`，dailyStats.ts:200），
     必须一起注入，否则画像页整年静默档。
     清掉 dailyStats 快照：让画像页按事件日志现算，避免读到上一次运行留下的旧快照。 */
  await page.evaluate(async ({ d, theme, ev }) => {
    await chrome.storage.local.set({
      zy_data_v2: d,
      zy_ui_v2: { theme, density: 'comfortable', wsViewMode: 'pyramid' },
      zy_event_log: ev,
    })
    await chrome.storage.local.remove(['zy_daily_stats'])
  }, { d: data, theme: THEME, ev: events })
  await page.waitForTimeout(400)

  /* ③ 强制重载（R170 备案：后注入的 uiPrefs 到不了运行中的 store） */
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2800)

  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  log(`  当前主题：${theme}${theme === THEME ? ' ✓' : ' ✗ 不是纸墨白！'}`)
  if (theme !== THEME) failed.push({ name: '(theme)', why: `data-theme=${theme}，期望 ${THEME}` })

  const go = async (hash) => {
    await page.goto(base + hash, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(900)
    await settle(page)
  }

  /* ── 1. 调度台首屏 · 今日三件事 ─────────────────────────────────────── */
  if (want('home_today3')) {
    log('▶ 1 home_today3')
    await go('#/')
    await resetView(page)
    await shoot(page, 'home_today3')
  }

  /* ── 2. 方向台全景（项目塔视图） ─────────────────────────────────────
     ★原计划「首屏往下滚到方向台模块」是错的：调度台首屏只有
       `desk-head`（当前主攻）+ `work-board`（今日三件事）+ 卡片池，
       **没有方向树模块** —— 方向树在独立的 `#/compass`（CompassTree.vue）。
       硬滚会滚到卡片池，拍出来的还是首屏（实测 219KB 与 home_today3 同图）。
     ⇒ 改拍方向台默认视图「项目塔」：这是方向台的第一眼，与 compass_full（策展模式）
       和 compass_focus（项目全景）正好构成方向台三个视图。 */
  if (want('home_compass')) {
    log('▶ 2 home_compass')
    await go('#/compass')
    await page.waitForTimeout(800)
    await settle(page)
    await resetView(page)
    const tower = await page.evaluate(() => ({
      layout: !!document.querySelector('.compass-layout'),
      goals: document.querySelectorAll('.ctl-goal, [class*="goal"]').length,
      proj: document.querySelectorAll('[class*="proj"]').length,
      overflow: Math.round(document.documentElement.scrollWidth - window.innerWidth),
    }))
    log(`    方向台=${tower.layout} 目标节点=${tower.goals} 项目节点=${tower.proj} 页面溢出=${tower.overflow}px`)
    if (!tower.layout) failed.push({ name: 'home_compass', why: '.compass-layout 未挂载' })
    await shoot(page, 'home_compass')
  }

  /* ── 3. 方向台完整六层树（策展模式 = 六层只读全景，最能看清六层） ───── */
  if (want('compass_full')) {
    log('▶ 3 compass_full')
    await go('#/compass')
    await page.locator('.view-seg .vs-b', { hasText: '策展模式' }).first().click({ timeout: 8000 }).catch((e) => {
      log(`    ! 点「策展模式」失败：${String(e.message).split('\n')[0]}`)
    })
    await page.waitForTimeout(1200)
    /* 4 个战略目标横排时内容宽 1938px > 可视 1310px（实测 `.cw-viewport.scrollWidth`），
       策展画布**没有自适应缩放**（CurationWorkspace.vue 无 scale/fit），必然横向裁切。
       ⇒ 用产品自己的「按战略目标筛选」聚焦到主攻所在方向（页头 `.curation-select select`，
       CompassTree.vue:300 的 dirFilter）——这是真实用法，不是取景 hack。
       ★必须用 Playwright `selectOption`：手写 `dispatchEvent('change')` 实测**不生效**
       （Vue 的 @change 走的是受控 :value，手改 value 会被下一次渲染拨回去）。 */
    const FOCUS_DIR = '认知调度产品化'
    const goalSel = page.locator('.curation-select select').first()
    const opts = await goalSel.locator('option').allTextContents().catch(() => [])
    log(`    目标筛选项：${opts.join(' | ')}`)
    const idx = opts.findIndex((t) => t.includes(FOCUS_DIR))
    if (idx > 0) {
      await goalSel.selectOption({ index: idx }).catch((e) => log(`    ! 选目标失败：${String(e.message).split('\n')[0]}`))
    } else {
      failed.push({ name: 'compass_full', why: `目标筛选器里找不到「${FOCUS_DIR}」` })
    }
    await page.waitForTimeout(1400)
    await settle(page)
    await resetView(page)
    const six = await page.evaluate(() => {
      const vp = document.querySelector('.cw-viewport')
      const n = (s) => document.querySelectorAll(s).length
      return {
        overflow: vp ? Math.round(vp.scrollWidth - vp.clientWidth) : -1,
        pageOverflow: Math.round(document.documentElement.scrollWidth - window.innerWidth),
        proj: n('.cpl-proj, [class*="proj"]'),
        metric: n('[class*="metric"]'),
        task: n('[class*="task"]'),
      }
    })
    log(`    画布横向溢出=${six.overflow}px 页面溢出=${six.pageOverflow}px 项目节点=${six.proj} 指标节点=${six.metric} 任务节点=${six.task}`)
    if (six.overflow > 4) failed.push({ name: 'compass_full', why: `策展画布仍横向溢出 ${six.overflow}px（内容被裁）` })
    await shoot(page, 'compass_full')
  }

  /* ── 4. 主攻项目特写（项目全景 · 切到主攻项目） ─────────────────────── */
  if (want('compass_focus')) {
    log('▶ 4 compass_focus')
    await go('#/compass')
    await page.locator('.view-seg .vs-b', { hasText: '项目全景' }).first().click({ timeout: 8000 }).catch((e) => {
      log(`    ! 点「项目全景」失败：${String(e.message).split('\n')[0]}`)
    })
    await page.locator('.pano-switch').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {
      log('    ! .pano-switch 未出现')
    })
    await page.waitForTimeout(600)
    await page.locator('.pano-switch .ps-current').first().click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    await page.locator('.pano-switch .ps-opt', { hasText: '多指标阅读节奏审计' }).first()
      .click({ timeout: 5000 }).catch((e) => log(`    ! 选主攻项目失败：${String(e.message).split('\n')[0]}`))
    await page.waitForTimeout(1000)
    await settle(page)
    await resetView(page)
    const lanes = await page.evaluate(() => document.querySelectorAll('.lanes > .lane').length)
    log(`    泳道数=${lanes}`)
    await shoot(page, 'compass_focus')
  }

  /* ── 5–8. 四个卡池（一级调度台 tab） ───────────────────────────────── */
  const POOLS = [
    /* 资源池默认只显示「常用夹」+ 采集时间轴（实测画面大片空白：
       采集时间是独立表 `planScheduleEvents`，资源卡不在其中 ⇒ 恒为 0）。
       完整资源卡列表在「查看全部」抽屉里（`CompassHome.vue:661` 的 `openAllResources`）。
       ★V4.8.4 起资源页已取消「全部资源卡」系统夹，只剩这条入口。 */
    { name: 'pool_resource', tab: 'resource', allResources: true },
    { name: 'pool_task', tab: 'task' },
    { name: 'pool_curiosity', tab: 'curiosity' },
    { name: 'pool_topic', tab: 'topic' },
  ]
  for (const p of POOLS) {
    if (!want(p.name)) continue
    log(`▶ ${p.name}`)
    await go(`#/?tab=${p.tab}`)
    // hash 变了但组件可能没接管 → 显式点 tab 兜底
    await page.locator(`.hand-tab`, { hasText: { resource: '资源', task: '任务', curiosity: '好奇', topic: '选题' }[p.tab] })
      .first().click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(900)
    await settle(page)
    /* ★卡池镜头要拍的是**卡池本身**，不是首屏：首屏的「今日三件事」已经占掉上半屏，
       卡池被挤到下半屏甚至视口外（实测选题池日历大片空白就是因为视线落在月历上）。
       ⇒ 把卡池模块滚到视口顶（`.hand-grid` / 卡片池容器），
       滚动落定判据取「元素 top 连续两次相同」（theme-audit scrollIntoView 同法）。 */
    const scrolled = await page.evaluate(async () => {
      const cands = [
        document.querySelector('.hand-grid'),
        document.querySelector('[class*="pool"]'),
        document.querySelector('.hand-tab')?.closest('section'),
      ].filter(Boolean)
      const el = cands[0]
      if (!el) return null
      el.scrollIntoView({ block: 'start', inline: 'nearest' })
      let last = null
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 70))
        const top = Math.round(el.getBoundingClientRect().top)
        if (top === last) break
        last = top
      }
      return { cls: String(el.className).slice(0, 50), top: last }
    })
    if (scrolled) log(`    滚到 ${scrolled.cls}（top=${scrolled.top}）`)
    else log('    ! 未定位到卡池容器，按首屏拍')
    if (p.allResources) {
      await page.locator('.hand-link', { hasText: '查看全部' }).first().click({ timeout: 6000 }).catch((e) => {
        log(`    ! 点「查看全部」失败：${String(e.message).split('\n')[0]}`)
      })
      await page.waitForTimeout(1200)
      await settle(page)
      await page.mouse.move(0, 0).catch(() => {})
      await page.waitForTimeout(300)
      const rows = await page.evaluate(() => document.querySelectorAll('.drawer .pcp-row, .drawer .pcp-card, .drawer [class*="row"]').length)
      log(`    全部资源抽屉行数=${rows}`)
      if (rows < 5) failed.push({ name: p.name, why: `全部资源抽屉只有 ${rows} 行（期望 ≥5）` })
      await shoot(page, p.name)
      await page.keyboard.press('Escape').catch(() => {})
      await page.waitForTimeout(400)
      continue
    }
    /* ★默认是「月历」视图，卡片只落在有计划日期的那几天 ⇒ 整月大片空白（实测选题池）。
       切到「看板」：卡片按状态分组铺满，最能体现「四类卡池」的密度。
       按钮是 `CompassHome.vue:506` 的 `taskWorkView = 'board'`（纯界面态，不改数据）。 */
    const switched = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '看板')
      if (!btn) return false
      btn.click()
      return true
    })
    if (switched) {
      await page.waitForTimeout(800)
      log('    已切到「看板」视图')
    } else {
      log('    ! 未找到「看板」按钮，保留月历视图')
    }
    await page.mouse.move(0, 0).catch(() => {})
    await page.waitForTimeout(350)
    await shoot(page, p.name)
  }

  /* ── 9–11. 三个网页浮层（content script 注入宿主页） ────────────────── */
  const needOverlays = want('capture_overlay') || want('curiosity_overlay') || want('search_overlay')
  if (needOverlays) {
    log('▶ 9–11 网页浮层')
    const ovPage = await ctx.newPage()
    ovPage.setDefaultTimeout(30000)
    await ovPage.goto(OV_HOST, { waitUntil: 'domcontentloaded' })
    await ovPage.waitForTimeout(1500)

    /* content script 注入时刻受 SW 唤醒影响：不用固定等待，用探测消息问一次（theme-audit 同法）。 */
    const probeContent = () => worker.evaluate(async ({ url }) => {
      const tabs = await chrome.tabs.query({ url: `${url}*` })
      if (!tabs[0]) return false
      try { await chrome.tabs.sendMessage(tabs[0].id, { type: '__zy_probe__' }); return true } catch (e) { return false }
    }, { url: OV_HOST }).catch(() => false)

    let contentReady = false
    const READY_UNTIL = Date.now() + 25000
    while (Date.now() < READY_UNTIL) {
      if (await probeContent()) { contentReady = true; break }
      await ovPage.waitForTimeout(300)
    }
    log(`    content script 就绪：${contentReady ? '是' : '否'}`)
    if (!contentReady) failed.push({ name: '(content-script)', why: '宿主页 content script 未注入，浮层三张拍不到' })

    /* 选中引文，让采集/好奇浮层带上预填内容（画面上看得见，不是靠脚本声称）。 */
    await ovPage.evaluate(() => {
      const el = document.querySelector('.quote')
      if (!el) return
      const range = document.createRange()
      range.selectNodeContents(el)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await ovPage.waitForTimeout(300)

    const OVERLAYS = [
      { name: 'capture_overlay', msg: 'zy-open-capture', ready: '#__zy_cap_save__' },
      { name: 'curiosity_overlay', msg: 'zy-open-curiosity', ready: '#__zy_cur_save__' },
      { name: 'search_overlay', msg: 'zy-open-search', ready: '#__zy_si__' },
    ]
    for (const o of OVERLAYS) {
      if (!want(o.name)) continue
      log(`  · ${o.name}`)
      const opened = await worker.evaluate(async ({ url, t }) => {
        const tabs = await chrome.tabs.query({ url: `${url}*` })
        if (!tabs[0]) throw new Error('宿主页 tab 未找到')
        await chrome.tabs.sendMessage(tabs[0].id, { type: t })
      }, { url: OV_HOST, t: o.msg }).then(() => true).catch((e) => {
        log(`    ! 唤起失败：${e.message}`)
        failed.push({ name: o.name, why: `唤起失败：${e.message}` })
        return false
      })
      if (!opened) continue
      const ready = await ovPage.waitForSelector(o.ready, { timeout: 9000 }).catch(() => null)
      if (!ready) {
        log(`    ! 未就绪（${o.ready} 未命中）`)
        failed.push({ name: o.name, why: `${o.ready} 未命中` })
        await ovPage.keyboard.press('Escape').catch(() => {})
        continue
      }
      if (o.name === 'search_overlay') {
        // 填一个真实存在的词，让结果列表有内容（不拍空态）
        await ovPage.locator('#__zy_si__').fill('证据').catch(() => {})
        await ovPage.waitForTimeout(900)
      }
      /* 采集浮层会把当前页 URL 填进链接框，而宿主页是本机临时端口
         （`http://127.0.0.1:<随机端口>/host_page.html`）——上屏会暴露测试环境。
         theme-audit 的 `pin` 钩子同法：取景侧钉一个不可达但语义正确的域名，
         不改产品一行行为。 */
      const PIN = {
        capture_overlay: '__zy_cap_link__',
        curiosity_overlay: '__zy_cur_url__',
      }[o.name]
      if (PIN) {
        await ovPage.evaluate((id) => {
          const sr = document.getElementById('__zy_global_overlay_host__')?.shadowRoot || document
          const link = sr.getElementById(id)
          if (link) link.value = 'https://research.example.com/notes/cognitive-dispatch'
        }, PIN)
        await ovPage.waitForTimeout(250)
      }
      await ovPage.waitForTimeout(500)
      await resetView(ovPage)
      await shoot(ovPage, o.name)
      await ovPage.keyboard.press('Escape').catch(() => {})
      await ovPage.waitForTimeout(500)
    }
    await ovPage.close().catch(() => {})
  }

  /* ── 12. 策展台 ─────────────────────────────────────────────────────── */
  if (want('curation_stage')) {
    log('▶ 12 curation_stage')
    await go(`#/workspace/${WS_ID}`)
    await page.locator('.mindmap-shell').first().waitFor({ state: 'visible', timeout: 12000 }).catch(() => {
      log('    ! .mindmap-shell 未出现')
    })
    await page.waitForTimeout(600)
    await settle(page)
    await resetView(page)
    const nodes = await page.evaluate(() => ({
      root: !!document.querySelector('.mind-root'),
      nodes: document.querySelectorAll('.mind-node:not(.mind-root)').length,
      res: document.querySelectorAll('.mind-resource').length,
    }))
    log(`    根=${nodes.root} 分支=${nodes.nodes} 资源=${nodes.res}`)
    await shoot(page, 'curation_stage')
  }

  /* ── 13. 画像页（年度热力 + 知源指数） ─────────────────────────────── */
  if (want('profile_mirror')) {
    log('▶ 13 profile_mirror')
    await go('#/profile')
    await page.locator('.pi-view-tab[data-profile-view="analysis"]').first().click({ timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(1200)
    await settle(page)
    await resetView(page)
    const hm = await page.evaluate(() => ({
      cells: document.querySelectorAll('.dz-cell').length,
      months: document.querySelectorAll('.dz-month-grid').length,
      legend: [...document.querySelectorAll('.dz-legend .lv')].map((x) => x.textContent.trim()),
      kpi: document.querySelectorAll('.pi-pulse-strip .pulse-kpi').length,
    }))
    log(`    热力格=${hm.cells} 月份=${hm.months} 读数=${hm.kpi} 图例=${hm.legend.join('/')}`)
    if (hm.cells < 300) failed.push({ name: 'profile_mirror', why: `热力格只有 ${hm.cells} 个（事件日志可能没落上）` })
    await shoot(page, 'profile_mirror')
  }

  /* ── 14. 主题切换（顶栏「更多」菜单里的外观主题） ───────────────────── */
  if (want('settings_theme')) {
    log('▶ 14 settings_theme')
    await go('#/')
    await resetView(page)
    await page.locator('.more-control > .icon-btn').first().click({ timeout: 6000 }).catch((e) => {
      log(`    ! 点「更多」失败：${String(e.message).split('\n')[0]}`)
    })
    await page.waitForTimeout(700)
    const st = await page.evaluate(() => {
      const opts = [...document.querySelectorAll('.theme-option')].map((o) => ({
        name: (o.querySelector('.theme-name')?.textContent || '').trim(),
        active: o.classList.contains('active'),
      }))
      return { opts, menu: !!document.querySelector('.more-menu') }
    })
    log(`    菜单=${st.menu} 主题项=${st.opts.map((o) => `${o.name}${o.active ? '(选中)' : ''}`).join(' ')}`)
    if (!st.opts.some((o) => o.name === '纸墨白' && o.active)) {
      failed.push({ name: 'settings_theme', why: '纸墨白未处于选中态' })
    }
    await shoot(page, 'settings_theme')
    // 收起菜单，避免污染后续
    await page.locator('.more-control > .icon-btn').first().click({ timeout: 3000 }).catch(() => {})
  }

  log(`\n✅ 完成：${shots.length} 张 → ${OUT}`)
  if (failed.length) {
    log('\n⚠ 未达标项：')
    for (const f of failed) log(`   - ${f.name}：${f.why}`)
  }
  await ctx.close()
  srv.close()
  if (failed.length) process.exitCode = 3
})().catch((e) => { console.error('❌ 截图失败:', e); process.exit(1) })
