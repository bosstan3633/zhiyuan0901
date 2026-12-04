const fs = require('node:fs')
const path = require('node:path')

const imageTypes = { '.jpg': 'jpeg', '.png': 'png', '.webp': 'webp' }
const pageAnchors = { index: '#main', example: '#examples', install: '#install' }

function readSite(file) {
  return fs.readFileSync(path.join(__dirname, file), 'utf8')
}

function embedPage(page) {
  const content = readSite(`${page}.html`).match(/<main id="main" class="inner-page">([\s\S]*?)<\/main>/)?.[1]
  if (!content) throw new Error(`找不到 ${page}.html 的正文`)
  const id = pageAnchors[page].slice(1)
  const body = content
    .replace(/<(\/?)h([1-3])(?=[\s>])/g, (_, closing, level) => `<${closing}h${Number(level) + 1}`)
    .replace('<h2>', `<h2 id="${id}-title">`)
  return `<section id="${id}" class="inner-page embedded-page" aria-labelledby="${id}-title">${body}</section>`
}

function buildStandalone() {
  const images = new Map()
  const css = ['tokens.css', 'styles.css'].map(readSite).join('\n')
  const script = readSite('site.js').replace(/<\/script/gi, '<\\/script')
  return readSite('index.html')
    .replace(/<link rel="stylesheet" href="tokens\.css">\s*<link rel="stylesheet" href="styles\.css">/, () => `<style>\n${css}</style>`)
    .replace('<script src="site.js" defer></script>', '')
    .replace('</main>', () => `${embedPage('example')}\n${embedPage('install')}\n  </main>`)
    .replace('</body>', () => `<script>\n${script}</script>\n</body>`)
    .replace(/href="(index|example|install)\.html(#[^"]+)?"/g, (_, page, fragment) => `href="${fragment || pageAnchors[page]}"`)
    .replace(/\bassets\/[\w-]+\.(?:jpg|png|webp)\b/g, file => {
      if (!images.has(file)) {
        const bytes = fs.readFileSync(path.join(__dirname, file))
        images.set(file, `data:image/${imageTypes[path.extname(file)]};base64,${bytes.toString('base64')}`)
      }
      return images.get(file)
    })
}

if (require.main === module) {
  const output = process.argv[2]
  if (!output) {
    console.error('用法：node build-standalone.cjs <输出 HTML 路径>')
    process.exitCode = 1
  } else {
    const html = buildStandalone()
    fs.writeFileSync(output, html)
    console.log(`${path.resolve(output)} (${Buffer.byteLength(html)} bytes)`)
  }
}

module.exports = { buildStandalone }
