/* 设计规范与视觉门禁轮：默认实跑对比度和文档同步检查，像素 A/B 由回归入口按需实跑。 */
const { check, path, runGateSync, SCRIPTS_DIR } = require('./helpers.cjs')

console.log('【设计规范与主题对比度】')

check('设计系统文档与令牌、主题名称一致', () => {
  const result = runGateSync(path.join(SCRIPTS_DIR, 'gen-design-doc.cjs'), ['--check'])
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim())
  return true
})

check('实跑四主题对比度门禁', () => {
  const result = runGateSync(path.join(SCRIPTS_DIR, 'theme-contrast.cjs'))
  if (result.status !== 0) throw new Error([result.stdout, result.stderr].filter(Boolean).join('\n').trim())
  return true
})
