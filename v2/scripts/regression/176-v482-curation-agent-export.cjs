/**
 * V4.8.2 · 策展 Agent 可读包与文本优先分享
 *
 * 真实缺陷：14.3MB 单文件里 99.7% 是 Base64，正文和 12 条链接全在
 * 首个图片之后，Agent 在页头后截断。本分片守住两条新契约：
 * 1. 单文件所有正文/链接先于附件 Base64；
 * 2. Agent ZIP 的 index.html 零 Base64，content.md / content.json / manifest 完整。
 */
const fs = require('fs')
const path = require('path')
const { check, SCRIPTS_DIR } = require('./helpers.cjs')

let esbuild = null
try { esbuild = require('esbuild') } catch { /* source assertions below remain available */ }

function loadTools() {
  if (!esbuild) return null
  const src = path.resolve(SCRIPTS_DIR, '..', 'src')
  const outDir = path.resolve(SCRIPTS_DIR, '..', '.v482-curation-agent-tmp')
  fs.mkdirSync(outDir, { recursive: true })
  const build = name => {
    const entry = path.resolve(src, 'shared', 'utils', name + '.ts')
    const out = path.join(outDir, name + '.cjs')
    esbuild.buildSync({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: out,
      logLevel: 'silent',
      alias: { '@': src },
    })
    return require(out)
  }
  try {
    return { ...build('curationShare'), ...build('curationShareData'), ...build('curationAgentExport') }
  } catch {
    return null
  } finally {
    try { fs.rmSync(outDir, { recursive: true, force: true }) } catch { /* temp cleanup best effort */ }
  }
}

const tools = loadTools()

function asset(id, name, kind = 'image', size = 128) {
  return { id, name, kind, size, createdAt: 1 }
}

function card(overrides) {
  return {
    id: 'card-' + Math.random().toString(36).slice(2),
    kind: 'resource',
    title: '资源卡',
    linkType: 'url',
    link: '',
    workspaceId: 'ws-v482',
    categoryId: '',
    tags: [],
    pinned: false,
    callCount: 0,
    customFields: {},
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function fixture() {
  const thesis = card({
    id: 'thesis-v482',
    title: '中心论点 · Agent 可读',
    description: '先读文本，再看附件。',
    isThesis: true,
    assets: [asset('thesis-a1', '中心论点图.png')],
  })
  const root = {
    id: 'cat-root',
    workspaceId: 'ws-v482',
    name: '看市场',
    description: '市场证据',
    order: 0,
    assets: [asset('node-a1', '节点图.png')],
  }
  const child = {
    id: 'cat-child',
    workspaceId: 'ws-v482',
    parentId: 'cat-root',
    name: '看客户',
    description: '客户证据',
    order: 0,
  }
  const thesisCard = card({
    id: 'res-thesis',
    categoryId: 'thesis-v482',
    title: '中心论点关联资源',
    link: 'https://example.com/thesis',
    sourceType: 'official',
  })
  const nodeCard = card({
    id: 'res-node',
    categoryId: 'cat-root',
    title: '节点资源',
    link: 'https://example.com/node',
    assets: [asset('card-a1', '资源附图.png')],
  })
  const topicCard = card({
    id: 'topic-v482',
    kind: 'topic',
    categoryId: 'cat-root',
    title: '选题卡 · Agent 链接',
    link: 'https://example.com/topic',
    linkType: 'url',
    customFields: { status: '进行中', dueDate: '2026-12-08', statusId: 'topic-status-secret' },
  })
  const input = {
    workspaceName: 'V4.8.2 Agent 验收台',
    thesis,
    nodes: [root, child],
    cards: [thesisCard, nodeCard, topicCard],
    options: { format: 'reading', links: true, attachments: true, sources: true, date: true, theme: 'paper' },
    nodeAssetDataUrls: {
      'thesis-a1': 'data:image/png;base64,AAAA',
      'node-a1': 'data:image/png;base64,BBBB',
      'card-a1': 'data:image/png;base64,CCCC',
    },
    generatedAt: 1760000000000,
  }
  return { input, thesis, root, child, thesisCard, nodeCard, topicCard }
}

console.log('\n── V4.8.2 策展 Agent 可读包（176） ──')

check('V482-AGE-1 单文件文本优先：正文、资源链接与惰性快照全部先于附件 Base64，图集集中在文末附录', () => {
  if (!tools) return false
  const { input } = fixture()
  const html = tools.buildCurationShareHtml(input)
  const firstData = html.indexOf('data:image/')
  const appendix = html.indexOf('<section class="asset-appendix"')
  const snapshot = html.indexOf('id="zy-curation-share-data"')
  const body = html.indexOf('<body>')
  return firstData > appendix
    && appendix > 0
    && snapshot > 0 && snapshot < body
    && html.includes('看市场') && html.includes('看客户')
    && html.includes('href="https://example.com/node"')
    && html.includes('href="https://example.com/topic"')
    && html.includes('选题卡') && html.includes('进行中')
    && html.includes('class="asset-ref-link"')
    && html.includes('src="data:image/png;base64,')
})

check('V482-AGE-2 Agent index.html 零 Base64：正文与链接完整，附件改走 attachments/ 相对路径', () => {
  if (!tools) return false
  const { input } = fixture()
  const paths = {
    'thesis-a1': 'attachments/001_中心论点图.png',
    'node-a1': 'attachments/002_节点图.png',
    'card-a1': 'attachments/003_资源附图.png',
  }
  const html = tools.buildCurationShareHtml({ ...input, nodeAssetDataUrls: paths, imageDataUrl: undefined })
  return !html.includes('data:image/')
    && html.includes('src="attachments/001_中心论点图.png"')
    && html.includes('src="attachments/002_节点图.png"')
    && html.includes('src="attachments/003_资源附图.png"')
    && html.includes('href="https://example.com/thesis"')
    && html.includes('href="https://example.com/node"')
    && html.includes('看市场') && html.includes('看客户')
    && html.indexOf('id="zy-curation-share-data"') < html.indexOf('<body>')
})

check('V482-AGE-3 content.md 以 L1–L4 输出标题、说明、完整 http(s) 链接与相对附件图片；content.json / manifest 计数同源', () => {
  if (!tools) return false
  const { input } = fixture()
  const generatedAt = input.generatedAt
  const assets = [
    { id: 'thesis-a1', name: '中心论点图.png', kind: 'image', size: 128, path: 'attachments/001_中心论点图.png', mime: 'image/png' },
    { id: 'node-a1', name: '节点图.png', kind: 'image', size: 128, path: 'attachments/002_节点图.png', mime: 'image/png' },
    { id: 'card-a1', name: '资源附图.png', kind: 'image', size: 128, path: 'attachments/003_资源附图.png', mime: 'image/png' },
  ]
  const docs = tools.buildCurationAgentDocs({
    workspaceName: input.workspaceName,
    thesis: input.thesis,
    nodes: input.nodes,
    cards: input.cards,
    generatedAt,
    assets,
  })
  const json = JSON.parse(docs.contentJson)
  const manifest = JSON.parse(docs.manifestJson)
  return docs.contentMd.includes('# 中心论点 · Agent 可读')
    && docs.contentMd.includes('[中心论点关联资源](https://example.com/thesis)')
    && docs.contentMd.includes('[节点资源](https://example.com/node)')
    && docs.contentMd.includes('[选题卡 · Agent 链接](https://example.com/topic)')
    && docs.contentMd.includes('![中心论点图.png](attachments/001_中心论点图.png)')
    && docs.contentMd.includes('![节点图.png](attachments/002_节点图.png)')
    && docs.contentMd.includes('看客户')
    && docs.contentMd.includes('节点路径')
    && docs.contentMd.includes('## 看市场')
    && docs.contentMd.includes('### 看客户')
    && docs.contentMd.includes('卡片类型：topic')
    && docs.contentMd.includes('状态：进行中')
    && docs.contentMd.includes('计划执行：2026-12-08')
    && !docs.contentMd.includes('data:image/')
    && json.schema === 'zhiyuan.curation.agent'
    && json.stats.nodes === 2
    && json.stats.cards === 3
    && json.stats.attachments === 3
    && json.attachments.length === 3
    && json.attachments.every(row => !('id' in row) && row.name && row.caption && row.mime && 'bytes' in row && row.path)
    && !docs.contentJson.includes('thesis-a1')
    && !docs.contentJson.includes('node-a1')
    && !docs.contentJson.includes('card-a1')
    && !docs.contentJson.includes('topic-status-secret')
    && docs.contentJson.includes('"status": "进行中"')
    && docs.contentJson.includes('"dueDate": "2026-12-08"')
    && manifest.counts.nodes === 2
    && manifest.counts.cards === 3
    && manifest.counts.packagedAttachments === 3
    && manifest.files.some(f => f.path === 'content.md')
    && manifest.files.some(f => f.path === 'attachments/001_中心论点图.png')
    && hasReadOrder(docs.readme)
})

check('V482-AGE-4 分享抽屉提供「分享给人 / 交给 Agent」双路径，Agent 模式强制附件并下载 ZIP', () => {
  const ui = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'src', 'newtab', 'components', 'curation', 'CurationShareDrawer.vue'), 'utf8')
  const src = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'utils', 'curationAgentExport.ts'), 'utf8')
  return ui.includes("const exportKind = ref<'human' | 'agent'>('human')")
    && ui.includes('分享给人') && ui.includes('交给 Agent')
    && ui.includes('exportKind.value = kind')
    && ui.includes('async function downloadAgentZip()')
    && ui.includes("'README_FOR_AGENT.md'")
    && ui.includes("'content.md'")
    && ui.includes("'content.json'")
    && ui.includes("'manifest.json'")
    && ui.includes('buildShareHtml(paths, true)')
    && !ui.includes('`${asset.kind}-${asset.id}`')
    && src.includes("export const CURATION_AGENT_SCHEMA = 'zhiyuan.curation.agent'")
    && src.includes('function buildReadme()')
    && src.includes('`content.md`')
    && src.includes('`content.json`')
    && src.includes('`attachments/`')
    && src.includes('`index.html`')
})

function hasReadOrder(text) {
  const parts = ['content.md', 'content.json', 'attachments', 'index.html']
  const positions = parts.map(part => text.indexOf(part))
  return positions.every(pos => pos >= 0)
    && positions.every((pos, index) => index === 0 || pos > positions[index - 1])
}
