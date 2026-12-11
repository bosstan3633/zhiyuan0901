const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('../../../v2/node_modules/playwright-core')
const { CHROME } = require('../../../v2/scripts/browser.cjs')

async function main() {
  const output = path.resolve(process.argv[2] || '/tmp/ownway-r02-review')
  const report = JSON.parse(fs.readFileSync(path.join(output, 'report.json'), 'utf8'))
  const scenes = report.reports.filter(row => row.theme === 'oppo')
  const passed = report.reports.filter(row => row.ok).length
  const themes = [['oppo', '知源蓝'], ['raycast', '光速黑'], ['apple', '极简白'], ['notion', '纸墨白']]
  const url = filename => pathToFileURL(path.join(output, filename)).href
  const tokens = pathToFileURL(path.resolve(__dirname, '../../../v2/src/shared/styles/tokens.css')).href
  const gallery = `<!doctype html><html lang="zh-CN" data-theme="oppo"><meta charset="utf-8"><title>知源 R02 · 功能保真高保真原型</title><link rel="stylesheet" href="${tokens}"><style>*{box-sizing:border-box}body{margin:0;font:14px/1.6 var(--font-sans);background:var(--bg);color:var(--text);min-width:1024px}header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 24px;border-bottom:1px solid var(--border);background:var(--surface)}h1{font-size:20px;margin:0}p{margin:4px 0;color:var(--text-2);font-size:12px}select,button{font:inherit;background:var(--surface);color:var(--text);border:1px solid var(--border-strong);border-radius:8px;padding:6px 12px;cursor:pointer}.controls{display:flex;gap:12px;align-items:center}.layout{display:grid;grid-template-columns:264px 1fr;min-height:calc(100vh - 90px)}aside{border-right:1px solid var(--border);height:calc(100vh - 90px);overflow:auto;padding:12px}aside button{display:block;text-align:left;width:100%;border:0;background:transparent;font-size:12px;padding:8px 12px;margin-bottom:2px}aside button.on{background:var(--accent-light);color:var(--accent-ink)}main{padding:20px;min-width:0}.caption{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;font-size:13px}.caption small{color:var(--text-2)}img{width:100%;height:auto;display:block;border:1px solid var(--border);border-radius:8px;background:var(--surface)}a{color:var(--accent-ink)}button:focus-visible,select:focus-visible{outline:var(--focus-ring);outline-offset:2px}.notice{padding:8px 0;color:var(--text-2);font-size:12px}</style><header><div><h1>知源 R02 · 功能完整保留的高保真原型</h1><p>V${report.version} 真实构建 + 独立 CSS 视觉层 · PC 专用 · ${passed} / ${report.reports.length} 场景通过</p></div><div class="controls"><select id="theme" aria-label="主题">${themes.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select><label><input id="before" type="checkbox"> 对照当前实现</label><button id="full">首屏 / 长图</button></div></header><div class="layout"><aside id="nav"></aside><main><div class="caption"><strong id="title"></strong><a id="original" target="_blank">打开原图 ↗</a></div><img id="screen" alt="实际构建的高保真原型截图"><div class="notice" id="notice"></div><p>这里是实际界面实拍索引。完整业务交互请运行同目录“打开实机预览.command”，在独立示例库中预览。</p></main></div><script>const scenes=${JSON.stringify(scenes)};const base=${JSON.stringify(pathToFileURL(output + path.sep).href)};let selected=0,full=false;const byId=id=>document.getElementById(id);function render(){const row=scenes[selected],theme=byId('theme').value;document.documentElement.dataset.theme=theme;const compare=['home-week','home-month','direction-tower','curation','profile','settings-resource'].includes(row.id);byId('before').disabled=!compare;if(!compare)byId('before').checked=false;const isBefore=byId('before').checked;const long=full&&['home-week','home-month','topic-week','topic-month'].includes(row.id)&&!isBefore;const file=theme+'-'+row.id+(isBefore?'-before':long?'-full':'')+'.png';byId('screen').src=base+file;byId('original').href=base+file;byId('title').textContent=row.label;byId('notice').textContent=(isBefore?'当前实现对照':'R02 高保真视觉层')+' · 同一份真实组件与事件链 · '+(row.controls||0)+' 个控件在视觉层开关前后保持一致';byId('nav').querySelectorAll('button').forEach((button,index)=>button.classList.toggle('on',index===selected))}scenes.forEach((row,index)=>{const button=document.createElement('button');button.textContent=row.label;button.onclick=()=>{selected=index;render()};byId('nav').append(button)});byId('theme').onchange=render;byId('before').onchange=render;byId('full').onclick=()=>{full=!full;render()};render();</script></html>`
  fs.writeFileSync(path.join(__dirname, '高保真原型审阅.html'), gallery)
  const overviewIds = ['home-week', 'home-month', 'topic-week', 'topic-month', 'direction-tower', 'curation', 'profile', 'settings-resource']
  const overview = `<!doctype html><meta charset="utf-8"><title>R02 真实高保真图总览</title><link rel="stylesheet" href="${tokens}"><style>body{margin:24px;background:var(--bg);color:var(--text);font:14px var(--font-sans)}h1{font-size:24px}p{color:var(--text-2)}.grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}figure{margin:0;padding:12px;background:var(--surface);border:1px solid var(--border);border-radius:12px}figcaption{padding:4px 0 12px;font-weight:600}img{width:100%;display:block}</style><h1>知源 R02 · 不删功能的全页面高保真图</h1><p>无口号式大标题 · 三件事与完整卡片池同屏 · 以下全部来自 V4.10.0 真实构建</p><div class="grid">${overviewIds.map(id => `<figure><figcaption>${scenes.find(scene => scene.id === id)?.label || id}</figcaption><img src="${url('oppo-' + id + '.png')}"></figure>`).join('')}</div>`
  fs.writeFileSync(path.join(output, 'overview.html'), overview)
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    await page.goto(pathToFileURL(path.join(output, 'overview.html')).href)
    await page.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())))
    await page.screenshot({ path: path.join(output, '总览.png'), fullPage: true })
    await page.goto(pathToFileURL(path.join(__dirname, '高保真原型审阅.html')).href)
    await page.locator('#screen').evaluate(image => image.decode())
    await page.screenshot({ path: path.join(output, '审阅入口.png') })
  } finally {
    await browser.close()
  }
  console.log(JSON.stringify({ index: path.join(__dirname, '高保真原型审阅.html'), pass: passed, total: report.reports.length, overview: path.join(output, '总览.png') }))
}

main().catch(error => { console.error(error); process.exitCode = 1 })
