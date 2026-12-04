const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const tokenFile = 'v2/src/shared/styles/tokens.css'
const themeFile = 'v2/src/newtab/App.vue'
const output = path.join(root, 'DESIGN.md')

function readTokenBlocks(css) {
  const blocks = []
  const stack = []
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const delimiters = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]/gs
  let start = 0

  for (const match of source.matchAll(delimiters)) {
    const delimiter = match[0]
    if (delimiter.startsWith('"') || delimiter.startsWith("'")) continue
    const text = source.slice(start, match.index).trim()
    start = match.index + delimiter.length
    if (delimiter === '{') {
      const block = { context: [...stack.map(entry => entry.selector), text], selector: text, tokens: new Map() }
      stack.push(block)
      blocks.push(block)
      continue
    }
    const declaration = /^(--[\w-]+)\s*:\s*([\s\S]+)$/.exec(text)
    if (declaration) stack.at(-1).tokens.set(declaration[1], declaration[2].replace(/\s*\n\s*/g, ' '))
    if (delimiter === '}') stack.pop()
  }

  return blocks.filter(block => block.tokens.size)
}

function readThemes(app) {
  const list = /^const themes = \[\s*([\s\S]*?)^\]/m.exec(app)?.[1] ?? ''
  return [...list.matchAll(/\{\s*id:\s*'([^']+)',\s*name:\s*'([^']+)'/g)]
    .map(([, id, name]) => ({ id, name }))
}

function code(text) {
  const ticks = '`'.repeat(Math.max(0, ...Array.from(text.matchAll(/`+/g), match => match[0].length)) + 1)
  const span = text.includes('`') ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`
  return span.replace(/\|/g, '\\|')
}

function table(headers, rows) {
  return [headers, headers.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n')
}

function renderDesign() {
  const blocks = readTokenBlocks(fs.readFileSync(path.join(root, tokenFile), 'utf8'))
  const themes = readThemes(fs.readFileSync(path.join(root, themeFile), 'utf8'))
  if (!themes.length || !blocks.length) throw new Error('读取不到主题或令牌')

  const shared = new Map()
  const byTheme = new Map(themes.map(({ id }) => [id, new Map()]))
  const overrides = []
  for (const { selector, context, tokens } of blocks) {
    const themeId = /^(?::root,\s*)?\[data-theme=['"]([\w-]+)['"]\]$/.exec(selector)?.[1]
    const base = context.length === 1 && (selector === ':root' ? shared : byTheme.get(themeId))
    if (base) {
      for (const [token, value] of tokens) base.set(token, value)
    } else {
      overrides.push({ context, tokens })
    }
  }
  for (const { id } of themes) {
    if (!byTheme.get(id).size) throw new Error(`tokens.css 缺少主题 ${id}`)
  }

  const themedTokens = [...new Set([...byTheme.values()].flatMap(tokens => [...tokens.keys()]))]
  const sharedTable = table(['令牌', '值'], [...shared].map(entry => entry.map(code)))
  const themeTable = table(['令牌', ...themes.map(({ id, name }) => `${name} ${code(id)}`)],
    themedTokens.map(token => [code(token), ...themes.map(({ id }) => {
      const value = byTheme.get(id).get(token)
      return value === undefined ? '沿用基础值或 CSS 级联' : code(value)
    })]))
  const overrideTables = overrides.map(({ context, tokens }) => [
    `### ${context.map(code).join(' → ')}`,
    table(['令牌', '覆盖值'], [...tokens].map(entry => entry.map(code)))
  ].join('\n\n')).join('\n\n')

  return `# 知源调度台设计系统

> 由 \`node v2/scripts/gen-design-doc.cjs\` 生成。令牌取自 [tokens.css](${tokenFile})，主题名称取自 [App.vue](${themeFile})。

## 视觉与色彩

- \`--bg\` 是页面画布，\`--surface\` 到 \`--surface-3\` 表达容器层次。用 \`--border\` 和 \`--hairline\` 表达边界，抽屉和弹窗按各自层级使用阴影。
- \`--accent\` 用于主要操作和当前态。成功、警告和危险分别使用语义令牌。方向、调度和策展的层级结构使用 \`--lv-*\`。
- 扩展内界面使用 \`var(--…)\` 引用现有令牌。改动颜色时，用四套正式主题逐一检查。

## 排版、布局与组件

- \`--font-sans\` 用于界面，\`--font-mono\` 用于代码、快捷键等内容。字号与行高按 \`--fs-*\`、\`--lh-*\` 配对。表格和指标使用等宽数字。
- 页边距使用 \`--page-gutter\`，组件间距使用 \`--sp-*\`。面板、卡片和控件分别使用 \`--radius-panel\`、\`--radius-card\` 和 \`--radius-control\`。
- 复用现有卡片、抽屉、弹窗和 Toast。键盘焦点沿用 \`:focus-visible\` 的共享焦点环。组件动效沿用 \`--dur*\` 和 \`--ease-*\`，并尊重系统的减少动态效果设置。路由切换零动画。

## 共享令牌

${sharedTable}

## 四主题令牌

${themeTable}

## 条件覆盖

${overrideTables}
`
}

function main() {
  const generated = renderDesign()
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n') !== generated) {
      throw new Error('DESIGN.md 缺失或已漂移，请运行 node v2/scripts/gen-design-doc.cjs')
    }
    console.log('DESIGN.md 与当前令牌及主题名称一致')
    return
  }
  fs.writeFileSync(output, generated)
  console.log(`已生成 ${output}`)
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
