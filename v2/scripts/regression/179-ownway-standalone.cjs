const assert = require('node:assert/strict')
const vm = require('node:vm')
const { check } = require('./helpers.cjs')
const { buildStandalone } = require('../../website/build-standalone.cjs')

check('官网离线版把图片、交互、成果示例与安装指南打进同一个文档', () => {
  const html = buildStandalone()
  const ids = [...html.matchAll(/<[\w-]+[^>]*\sid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length, '存在重复锚点')
  for (const id of ['education', 'research', 'install']) assert(ids.includes(id), `缺少 ${id}`)
  for (const [, value] of html.matchAll(/\b(?:href|src|data-zoom)="([^"]+)"/g)) {
    if (value.startsWith('#')) assert(ids.includes(value.slice(1)), `锚点不存在 ${value}`)
    else assert.match(value.slice(0, 35), /^data:image\/(?:jpeg|png|webp);base64,/, '发现未内嵌的文件引用')
  }
  assert.match(html, /<style>\s*:root/)
  const script = html.match(/<script>([\s\S]+)<\/script>/)?.[1]
  assert(script, '缺少内嵌交互脚本')
  new vm.Script(script)
  assert.doesNotMatch(script, /assets\/|example\.html|install\.html/)
  return true
})
