const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { chromium } = require('../../v2/node_modules/playwright-core')
const { CHROME } = require('../../v2/scripts/browser.cjs')

async function main() {
  const output = process.argv[2] || '/tmp/ownway-all-pages-review'
  fs.mkdirSync(output, { recursive: true })
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  const externalRequests = []
  const report = []
  const shots = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (/^https?:/.test(request.url())) externalRequests.push(request.url()) })
  async function shot(name, locator) {
    await page.evaluate(() => { document.getElementById('toast').textContent = '' })
    const filename = name + '.png'
    if (locator) await locator.screenshot({ path: path.join(output, filename) })
    else await page.screenshot({ path: path.join(output, filename), fullPage: true })
    shots.push(filename)
  }
  async function navigate(view) {
    await page.selectOption('#reviewPage', view)
    if (view === 'home') await page.locator('#todayTitle').waitFor({ state: 'visible' })
    else await page.locator('.page-canvas h1').waitFor({ state: 'visible' })
  }
  try {
    await page.goto(pathToFileURL(path.join(__dirname, '调度台首屏评审.html')).href)
    for (const theme of ['oppo', 'raycast', 'apple', 'notion']) {
      await page.selectOption('#theme', theme)
      for (const view of ['home', 'direction', 'curation', 'profile', 'cards', 'settings', 'manual']) {
        await navigate(view)
        if (view === 'cards') await page.locator('[data-kind="resource"]').click()
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), theme + '/' + view)
        await shot(theme + '-' + view)
        report.push({ theme, view, overflow: 0 })
      }
      await navigate('home')
      const alignment = await page.evaluate(() => {
        const left = document.getElementById('recallTitle').getBoundingClientRect().left
        return ['.resource-title', '.resource .why', '.resource .source'].map(selector => document.querySelector(selector).getBoundingClientRect().left - left)
      })
      assert.ok(alignment.every(value => Math.abs(value) <= 1))
      const first = await page.locator('.resource-title').allTextContents()
      assert.equal(first.length, 3)
      await page.click('#next')
      const second = await page.locator('.resource-title').allTextContents()
      assert.equal(second.length, 3)
      assert.equal(first[2], second[0])
      assert.equal(new Set([...first, ...second]).size, 5)
      await shot(theme + '-recall-page2', page.locator('.recall'))
      await page.click('#prev')
      await page.selectOption('#layout', 'five')
      assert.equal(await page.locator('.resource').count(), 5)
      await shot(theme + '-recall-five', page.locator('.recall'))
      await page.selectOption('#layout', 'three')
      await navigate('direction')
      for (const mode of ['项目全景', '六层全景']) {
        await page.locator('[data-direction]').filter({ hasText: mode }).click()
        await shot(theme + '-direction-' + mode)
      }
      await page.locator('[data-direction]').filter({ hasText: '项目塔' }).click()
      await navigate('cards')
      for (const kind of ['resource', 'task', 'topic', 'curiosity', 'ai']) {
        await page.locator('[data-kind="' + kind + '"]').click()
        if (kind !== 'resource') await shot(theme + '-cards-' + kind)
        await page.locator('tbody [data-card]').first().click()
        await page.locator('#reviewDrawer').waitFor({ state: 'visible' })
        await shot(theme + '-drawer-' + kind)
        await page.keyboard.press('Escape')
        assert.ok(!await page.locator('#reviewDrawer').isVisible())
      }
      await navigate('curation')
      await navigate('cards')
      for (const kind of ['task', 'topic']) {
        await page.locator('[data-kind="' + kind + '"]').click()
        for (const mode of ['日历', '看板']) {
          await page.locator('[data-display="' + mode + '"]').click()
          await shot(theme + '-cards-' + kind + '-' + mode)
        }
      }
      await page.locator('[data-kind="resource"]').click()
      await navigate('curation')
      await page.locator('[data-card="argument"]').first().click()
      await shot(theme + '-drawer-argument')
      await page.keyboard.press('Escape')
      await page.locator('[data-curation="树状"]').click()
      await shot(theme + '-curation-tree')
      await page.locator('[data-curation="金字塔"]').click()
      await page.click('#captureButton')
      await shot(theme + '-capture')
      await page.locator('#captureForm button[type="submit"]').click()
      assert.ok(!await page.locator('#reviewCapture').isVisible())
      await page.keyboard.press('Meta+k')
      await page.locator('#query').fill('证据')
      assert.equal(await page.locator('#results button').count(), 1)
      await shot(theme + '-search')
      await page.keyboard.press('Escape')
      await page.evaluate(() => { document.getElementById('query').value = '' })
      await navigate('home')
    }
    await page.locator('.check input').first().check()
    assert.equal(await page.locator('#completed').innerText(), '1 / 3 完成')
    const skipped = await page.locator('.resource-title').first().innerText()
    await page.locator('.resource .source button').first().click()
    assert.ok(!(await page.locator('.resource-title').allTextContents()).includes(skipped))
    await navigate('settings')
    for (const category of ['字段与标签', 'AI 助手', '数据管理', '回收站', '关于知源']) {
      await page.locator('[data-settings]').filter({ hasText: category }).click()
      await shot('notion-settings-' + category)
    }
    await page.locator('[data-settings]').filter({ hasText: '外观与显示' }).click()
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      for (const view of ['home', 'direction', 'curation', 'profile', 'cards', 'settings', 'manual']) {
        await navigate(view)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), width + '/' + view)
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(externalRequests, [])
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ status: 'PASS', report, screenshots: shots.length, pcWidths: [1440, 1280, 1024], errors, externalRequests }, null, 2))
    const names = { home: '调度台', direction: '方向台', curation: '策展台', profile: '画像洞察', cards: '卡片工作面', settings: '设置', manual: '使用手册' }
    const gallery = '<!doctype html><meta charset="utf-8"><title>全页面实拍总览</title><style>body{margin:24px;font:14px sans-serif;background:#eee}h1{font-size:24px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:20px}figure{margin:0;background:white;padding:12px}img{width:100%;display:block}figcaption{padding:8px}</style><h1>知源 · 全页面实拍总览（知源蓝）</h1><div class="grid">' + Object.entries(names).map(([view, label]) => '<figure><figcaption>' + label + '</figcaption><img src="oppo-' + view + '.png"></figure>').join('') + '</div>'
    fs.writeFileSync(path.join(output, 'index.html'), gallery)
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(pathToFileURL(path.join(output, 'index.html')).href)
    await page.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())))
    await page.screenshot({ path: path.join(output, 'overview.png'), fullPage: true })
    console.log(JSON.stringify({ status: 'PASS', output, pages: 7, themes: 4, screenshots: shots.length + 1, pcWidths: [1440, 1280, 1024], alignment: '0px', errors, externalRequests }, null, 2))
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
