const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const { chromium } = require('../../../v2/node_modules/playwright-core')
const { CHROME, swReady } = require('../../../v2/scripts/browser.cjs')

const ROOT = path.resolve(__dirname, '../../..')
const live = process.argv.includes('--live')
const quick = process.argv.includes('--quick')
const sceneArg = process.argv.find(arg => arg.startsWith('--scenes='))
const append = process.argv.includes('--append')
const outputArg = process.argv.find(arg => arg.startsWith('--out='))
const OUTPUT = outputArg ? path.resolve(outputArg.slice(6)) : path.join(os.tmpdir(), 'ownway-r02-review')
const themesArg = process.argv.find(arg => arg.startsWith('--themes='))
const THEMES = themesArg ? themesArg.slice(9).split(',') : ['oppo', 'raycast', 'apple', 'notion']

function prepare() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ownway-r02-'))
  const pkg = path.join(work, 'extension')
  assert.ok(fs.existsSync(path.join(ROOT, 'v2/dist/manifest.json')), '请先在 v2 下构建最新代码')
  fs.cpSync(path.join(ROOT, 'v2/dist'), pkg, { recursive: true })
  fs.copyFileSync(path.join(__dirname, '功能保真视觉层.css'), path.join(pkg, 'review.css'))
  const entry = path.join(pkg, 'src/newtab/index.html')
  fs.writeFileSync(entry, fs.readFileSync(entry, 'utf8').replace('</head>', '<link rel="stylesheet" href="../../review.css"></head>'))
  const manifest = JSON.parse(fs.readFileSync(path.join(pkg, 'manifest.json'), 'utf8'))
  assert.equal(manifest.version, '4.10.0')
  return { work, pkg }
}

function seedData() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, '宣传片/v2/kit/demo_data.json'), 'utf8'))
  function readable(value) {
    if (Array.isArray(value)) return value.map(readable)
    if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === 'string' && ['title', 'name', 'content', 'description'].includes(key)) value[key] = item.replace(/E2E[ -]?/g, '').replace(/V4\.\d+(?:\.\d+)?\s*/g, '').replace(/状态明细/g, '体验评审').replace(/状态主攻/g, '产品体验').replace(/批量任务/g, '研究任务')
        else value[key] = readable(item)
      }
    }
    return value
  }
  readable(data)
  const now = Date.parse('2026-12-10T04:00:00Z')
  const tasks = data.tasks.filter(task => !task.deletedAt).slice(0, 8)
  const projects = data.compass.directions.flatMap(direction => direction.projects)
  const project = projects.find(row => row.isFocused) || projects[0]
  const metric = project.metrics[0]
  const titles = ['梳理首屏的阅读顺序', '核对任务与选题的安排', '整理一份可讨论的体验稿', '补充证据与适用边界', '核对来源与资源调用', '整理用户访谈记录', '复盘本周项目推进', '准备下一轮研究简报']
  tasks.forEach((task, index) => {
    task.title = titles[index]
    task.projectId = project.id
    task.metricId = metric.id
    task.dueDate = '2026-12-' + String(7 + index % 7).padStart(2, '0')
    task.statusId = index === 6 ? 'task-done' : index < 3 ? 'task-doing' : 'task-todo'
    task.status = index === 6 ? 'done' : index < 3 ? 'doing' : 'todo'
    task.updatedAt = now - index * 3600000
    for (const row of projects) for (const target of row.metrics) target.taskIds = target.taskIds.filter(id => id !== task.id)
    metric.taskIds.push(task.id)
  })
  data.dailyFocus['2026-12-10'] = tasks.slice(0, 3).map((task, index) => ({ id: 'review-focus-' + index, slotIndex: index, sourceType: 'task', sourceId: task.id, text: task.title, done: false, auto: false, updatedAt: now }))
  data.focusMutedDate = '2026-12-10'
  data.focusAutoDate = '2026-12-10'
  data.topics.filter(topic => !topic.deletedAt).forEach((topic, index) => { topic.dueDate = '2026-12-' + String(9 + index).padStart(2, '0') })
  data.aiInsights = [{ id: 'review-insight', kind: 'aiInsight', title: '首屏体验 · 本周资源周报', reportType: 'resource-weekly', scopeKey: 'review-week', scopeLabel: '本周资源', summary: '材料已经留在手边，需要进一步核对它们是否参与了当前任务与成果。', sections: [{ key: 'summary', title: '本周观察', body: '保留完整来源、注解、调用记录与适用边界，再讨论如何提高资源复用。' }], sources: [], generatedAt: now, createdAt: now, updatedAt: now, tags: ['体验评审'], customFields: {} }]
  return { data, tasks, workspace: data.workspaces.find(row => row.id !== 'zy-curation' && !row.deletedAt) }
}

async function controls(page) {
  return page.locator('body').evaluate(app => [...app.querySelectorAll('button,input,select,textarea,[role="button"],[role="tab"],a')].map(element => ({ tag: element.tagName, text: element.textContent?.trim(), title: element.getAttribute('title'), aria: element.getAttribute('aria-label'), type: element.getAttribute('type'), options: element.tagName === 'SELECT' ? [...element.options].map(option => option.text) : undefined })))
}

async function main() {
  const { work, pkg } = prepare()
  const { data, tasks, workspace } = seedData()
  fs.mkdirSync(OUTPUT, { recursive: true })
  const context = await chromium.launchPersistentContext(path.join(work, 'profile'), { executablePath: CHROME, headless: !live, viewport: { width: 1440, height: 1000 }, ignoreDefaultArgs: ['--disable-extensions'], args: [`--disable-extensions-except=${pkg}`, `--load-extension=${pkg}`] })
  await context.route(/^https?:/, route => route.abort())
  if (!live) await context.addInitScript(() => { const NativeDate = Date; const fixed = 1796875200000; globalThis.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [fixed])) } static now() { return fixed } } })
  let [worker] = context.serviceWorkers()
  if (!worker) worker = await context.waitForEvent('serviceworker')
  await swReady(worker)
  const base = `chrome-extension://${new URL(worker.url()).host}/src/newtab/index.html`
  const page = await context.newPage()
  await page.goto(base)
  await page.waitForFunction(() => !!document.querySelector('.topbar'))
  await page.evaluate(async payload => { await chrome.storage.local.clear(); await chrome.storage.local.set({ zy_data_v2: payload, zy_ui_v2: { theme: 'oppo', density: 'cozy' } }) }, data)
  await page.reload()
  await page.locator('.hand-tabs').waitFor()
  if (live) {
    console.log('R02 实机预览已打开。独立临时浏览器与示例库，不访问你的真实扩展数据。关闭预览浏览器结束。')
    console.log('临时扩展：' + pkg)
    await new Promise(resolve => context.on('close', resolve))
    return
  }
  const reports = []
  let sequence = 0
  const scenes = []
  const add = (id, label, hash, ready, act) => scenes.push({ id, label, hash, ready, act })
  const taskHash = '#/?tab=task&fresh=1&view=calendar'
  add('home-week', '调度台 · 任务周视图', taskHash, '.cal-grid', async () => { await page.locator('.cal-view-switch button').getByText('周视图', { exact: true }).click() })
  add('home-month', '调度台 · 任务月视图', taskHash, '.cal-grid', async () => { await page.locator('.cal-view-switch button').getByText('月视图', { exact: true }).click() })
  add('home-board', '调度台 · 任务看板', taskHash, '.task-work-view-switch', async () => { await page.locator('.task-work-view-switch button').getByText('看板', { exact: true }).click() })
  add('home-list', '调度台 · 任务列表', taskHash, '.task-work-view-switch', async () => { await page.locator('.task-work-view-switch button').getByText('列表', { exact: true }).click() })
  add('home-timeline', '调度台 · 任务时间线', taskHash, '.task-work-view-switch', async () => { await page.locator('.task-work-view-switch button').getByText('时间线', { exact: true }).click() })
  add('home-options', '调度台 · 筛选排序分组', taskHash, '.twt-opts-btn', async () => { await page.locator('.twt-opts-btn').click() })
  add('home-focus-menu', '调度台 · 三件事更多操作', taskHash, '.focus-more-wrap', async () => { await page.locator('.focus-more-wrap .icon-btn').click() })
  for (const mode of ['周视图', '月视图']) add('topic-' + (mode === '周视图' ? 'week' : 'month'), '调度台 · 选题' + mode, '#/?tab=topic', '.topic-manager', async () => { await page.locator('.topic-manager .cal-view-switch button').getByText(mode, { exact: true }).click() })
  for (const mode of ['看板', '时间线']) add('topic-' + (mode === '看板' ? 'board' : 'timeline'), '调度台 · 选题' + mode, '#/?tab=topic', '.topic-view-switch', async () => { await page.locator('.topic-view-switch button').getByText(mode, { exact: true }).click() })
  for (const [id, mode] of [['list', '列表'], ['board', '看板'], ['timeline', '时间线']]) add('curiosity-' + id, '好奇心 · ' + mode, '#/?tab=curiosity', '.cw-view-switch', async () => { await page.locator('.cw-view-switch button').getByText(mode, { exact: true }).click() })
  add('resource-home', '资源 · 常用夹与采集时间', '#/?tab=resource', '.resource-tab-grid')
  add('resource-all', '资源 · 全部资源与批量管理', '#/?tab=resource', '.hand-link', async () => { await page.locator('.hand-link').filter({ hasText: '查看全部' }).first().click(); await page.locator('.drawer .pcp-row').first().waitFor() })
  add('resource-detail', '资源 · 完整详情', '#/?tab=resource', '.hand-link', async () => { await page.locator('.hand-link').filter({ hasText: '查看全部' }).first().click(); await page.locator('.drawer .pcp-row').first().click(); await page.locator('.ref-form').waitFor() })
  add('task-detail', '任务 · 完整详情', taskHash, '.cal-pool-task', async () => { await page.locator('.cal-pool-task').first().click(); await page.locator('.drawer, .dr-overlay').filter({ visible: true }).first().waitFor() })
  add('topic-detail', '选题 · 完整详情', '#/?tab=topic', '.topic-pool-item', async () => { await page.locator('.topic-pool-item').first().click(); await page.locator('.drawer').first().waitFor() })
  add('curiosity-detail', '好奇心 · 完整详情', '#/?tab=curiosity', '.cw-list-item', async () => { await page.locator('.cw-list-item').first().click(); await page.locator('.drawer').first().waitFor() })
  add('insight', 'AI 洞察 · 卡池与完整报告', '#/?tab=aiInsight', '.hand-tabs')
  add('insight-detail', 'AI 洞察 · 报告全文与下载入口', '#/?tab=aiInsight', '.aip-card', async () => { await page.locator('.aip-card').first().click(); await page.locator('.drawer').first().waitFor() })
  for (const [id, mode] of [['tower', '项目塔'], ['pano', '项目全景'], ['full', '六层全景']]) add('direction-' + id, '方向台 · ' + mode, '#/compass', '.compass-layout', async () => { await page.locator('.hero-tools .vs-b').getByText(mode, { exact: true }).click() })
  add('curation', '策展台 · 论证画布与控制台', '#/workspace/' + workspace.id, '.ws-id-head')
  add('curation-tree', '策展台 · 树状论证画布', '#/workspace/' + workspace.id, '.mindmap-layout', async () => { await page.locator('.mindmap-layout button').getByText('树状', { exact: true }).click() })
  add('curation-folded', '策展台 · 沉浸画布与保留的分享入口', '#/workspace/' + workspace.id, '.ws-id-head', async () => { await page.locator('.wsh-fold-btn').first().click() })
  add('curation-share', '策展台 · 分享给人与交给 Agent', '#/workspace/' + workspace.id, '.wsh-share-btn', async () => { await page.locator('.wsh-share-btn').click(); await page.locator('.drawer').first().waitFor() })
  add('profile', '画像洞察 · 全库事实与卡片分析', '#/profile', '.pi-page')
  add('profile-timeline', '画像洞察 · 时间轴与分域分析', '#/profile?view=timeline', '.pi-page')
  add('project-detail', '项目详情 · 指标与任务成果完整链路', taskHash, '.desk-focus-project', async () => { await page.locator('.desk-focus-project').first().click(); await page.locator('.drawer').first().waitFor() })
  for (const [key, label] of [['resource', '资源字段'], ['task', '任务字段与状态'], ['topic', '选题字段与状态'], ['curiosity', '好奇心字段'], ['thesis', '策展主题字段'], ['aiInsight', 'AI 洞察字段'], ['tags', '标签管理'], ['ai', 'AI 助手'], ['insightTemplate', '洞察模板'], ['data', '数据管理'], ['recycle', '回收站'], ['reset', '重置与回滚'], ['extension', '扩展设置'], ['manual', '使用手册'], ['letter', '一封信'], ['changelog', '更新日志'], ['about', '关于']]) add('settings-' + key, '设置 · ' + label, '#/settings?page=' + key, '.gs-content')
  add('manual', '独立使用手册', '#/manual', '.topbar')
  add('search', '全局搜索浮层', '#/', '.hand-tabs', async () => { await page.locator('.topbar-right [title="全局搜索 (Ctrl+K)"]').click(); await page.locator('.gp-overlay.open').waitFor() })
  add('capture', '资源采集与就地打标', '#/', '.hand-tabs', async () => { await page.goto(base + '?zy-panel=capture&r02=' + (++sequence) + '#/'); await page.locator('.gp-overlay.open').waitFor() })
  const selected = sceneArg ? scenes.filter(scene => sceneArg.slice(9).split(',').includes(scene.id)) : quick ? scenes.filter(scene => ['home-week', 'home-month', 'direction-tower', 'curation', 'profile', 'settings-resource'].includes(scene.id)) : scenes
  try {
    for (const theme of THEMES) {
      await page.evaluate(async value => { const current = (await chrome.storage.local.get('zy_ui_v2')).zy_ui_v2 || {}; current.theme = value; await chrome.storage.local.set({ zy_ui_v2: current }) }, theme)
      for (const scene of selected) {
        try {
          await page.goto(base + '?r02=' + (++sequence) + scene.hash)
          await page.locator(scene.ready).first().waitFor({ timeout: 20000 })
          await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme)
          if (scene.act) await scene.act()
          await page.evaluate(() => document.fonts.ready)
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
          const after = await controls(page)
          await page.locator('link[href$="review.css"]').evaluate(link => { link.sheet.disabled = true })
          const before = await controls(page)
          assert.deepEqual(after, before, '视觉层不得改变或删减任何真实控件')
          const primary = ['home-week', 'home-month', 'direction-tower', 'curation', 'profile', 'settings-resource'].includes(scene.id)
          if (primary) await page.screenshot({ path: path.join(OUTPUT, theme + '-' + scene.id + '-before.png') })
          await page.locator('link[href$="review.css"]').evaluate(link => { link.sheet.disabled = false })
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
          await page.screenshot({ path: path.join(OUTPUT, theme + '-' + scene.id + '.png') })
          if (['home-week', 'home-month', 'topic-week', 'topic-month'].includes(scene.id)) await page.screenshot({ path: path.join(OUTPUT, theme + '-' + scene.id + '-full.png'), fullPage: true })
          const geometry = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, focus: document.querySelector('.work-board')?.getBoundingClientRect().bottom, calendarTop: document.querySelector('.cal-board')?.getBoundingClientRect().top, titleMax: Math.max(...[...document.querySelectorAll('h1,h2,.gs-page-title,.wsh-name')].map(element => parseFloat(getComputedStyle(element).fontSize)), 0) }))
          assert.ok(geometry.overflow <= 1, 'PC 首屏不得整页横向溢出：' + geometry.overflow)
          if (scene.id === 'home-week' || scene.id === 'home-month') { assert.ok(geometry.focus > 0 && geometry.focus < 430); assert.ok(geometry.calendarTop < 600, '日历应直接出现在调度台首屏') }
          reports.push({ theme, id: scene.id, label: scene.label, ok: true, controls: after.length, sameControls: true, geometry })
          console.log('PASS ' + theme + ' / ' + scene.id + ' / 控件 ' + after.length)
        } catch (error) {
          reports.push({ theme, id: scene.id, label: scene.label, ok: false, error: error.message })
          await page.screenshot({ path: path.join(OUTPUT, theme + '-' + scene.id + '-failed.png') }).catch(() => {})
          console.log('FAIL ' + theme + ' / ' + scene.id + ' / ' + error.message.slice(0, 180))
        }
      }
    }
    const previous = append && fs.existsSync(path.join(OUTPUT, 'report.json')) ? JSON.parse(fs.readFileSync(path.join(OUTPUT, 'report.json'), 'utf8')).reports : []
    const keys = new Set(reports.map(row => row.theme + '/' + row.id))
    fs.writeFileSync(path.join(OUTPUT, 'report.json'), JSON.stringify({ version: '4.10.0', source: 'latest real dist + CSS only', reports: [...previous.filter(row => !keys.has(row.theme + '/' + row.id)), ...reports] }, null, 2))
    const failed = reports.filter(row => !row.ok)
    console.log(JSON.stringify({ output: OUTPUT, pass: reports.length - failed.length, fail: failed.length }))
    if (failed.length) process.exitCode = 1
  } finally {
    await context.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
