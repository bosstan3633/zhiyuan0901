const fs = require('node:fs')
const vm = require('node:vm')
const { check, path, SCRIPTS_DIR } = require('./helpers.cjs')

const website = path.resolve(SCRIPTS_DIR, '../website')
const pages = ['index.html', 'install.html', 'example.html']
const readSite = name => fs.readFileSync(path.join(website, name), 'utf8')

console.log('【知源调度台官网】')

check('官网入口、页内导航和实拍图的相对引用可离线解析', () => {
  for (const page of pages) {
    const html = readSite(page)
    for (const [, value] of html.matchAll(/\b(?:href|src|data-zoom)="([^"]+)"/g)) {
      const [file, fragment] = value.split('#')
      if (file && !fs.existsSync(path.join(website, file))) throw new Error(`${page} 的引用不存在 ${file}`)
      if (fragment && !readSite(file || page).includes(`id="${fragment}"`)) throw new Error(`${page} 的锚点不存在 ${value}`)
    }
  }
  const script = readSite('site.js')
  new vm.Script(script)
  for (const [, file] of script.matchAll(/\bimage: '([^']+\.webp)'/g)) {
    if (!fs.existsSync(path.join(website, file))) throw new Error(`演示图片不存在 ${file}`)
  }
  return true
})

check('官网纸墨白背景和知源 Logo 蓝取自产品正式主题', () => {
  const productTokens = fs.readFileSync(path.resolve(SCRIPTS_DIR, '../src/shared/styles/tokens.css'), 'utf8')
  const siteTokens = readSite('tokens.css')
  const value = (source, key) => source.match(new RegExp(`${key}:\\s*(#[\\da-f]{6});`, 'i'))?.[1]?.toLowerCase()
  const paper = productTokens.split("[data-theme='notion'] {")[1]
  const blue = productTokens.split("[data-theme='oppo'] {")[1]
  return Boolean(paper && blue
    && value(siteTokens, '--paper') === value(paper, '--bg')
    && value(siteTokens, '--brand') === value(blue, '--accent'))
})

check('官网覆盖四类卡片、四步资源调度和两个可阅读的示例成果，并贯通成长飞轮与策展交付', () => {
  const home = readSite('index.html')
  const examples = readSite('example.html')
  return ['resource', 'curiosity', 'task', 'topic', 'capture', 'recall', 'support', 'reuse', 'education', 'research']
    .every(value => home.includes(`data-value="${value}"`))
    && ['education', 'research'].every(value => examples.includes(`id="${value}"`))
    && ['capture', 'recall', 'curate', 'share', 'reflect'].every(value => home.includes(`data-wheel-step="${value}"`))
    && /<section id="curation"[\s\S]*?data-zoom="assets\/curation\.webp"[\s\S]*?href="example\.html#education"[\s\S]*?<\/section>/.test(home)
    && /<section id="flywheel"[\s\S]*?href="#growth"[\s\S]*?<\/section>/.test(home)
    && home.includes('卡片驱动的个人成长复利体系')
})
