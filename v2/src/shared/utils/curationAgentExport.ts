/**
 * V4.8.2：策展成果的 Agent 可读包。
 *
 * 与自包含分享 HTML 分开：本模块只生成文本与结构化文档，不携带 Base64。
 * 图片由 ZIP 内的 attachments/ 相对路径承载，Agent 可以先读 content.md，
 * 再按需打开 content.json / index.html 与附件本体。
 */
import type { Category, ResourceCard } from '@/shared/models'
import {
  buildCurationRenderTree,
  buildCurationSnapshot,
  type CurationRenderCard,
  type CurationRenderNode,
} from './curationShareData'

export const CURATION_AGENT_SCHEMA = 'zhiyuan.curation.agent'
export const CURATION_AGENT_VERSION = 1

export interface CurationAgentAsset {
  id: string
  name: string
  kind: string
  size: number
  path: string
  mime: string
}

export interface CurationAgentMissingAsset {
  name: string
  kind: string
  size: number
}

export interface CurationAgentDocsInput {
  workspaceName: string
  thesis: ResourceCard | null
  nodes: Category[]
  cards: ResourceCard[]
  generatedAt: number
  assets: CurationAgentAsset[]
  missingAssets?: CurationAgentMissingAsset[]
}

export interface CurationAgentDocs {
  contentMd: string
  contentJson: string
  manifestJson: string
  readme: string
  nodeCount: number
  cardCount: number
  attachmentCount: number
}

const safeUrl = (value?: string): string => {
  const url = String(value || '').trim()
  return /^https?:\/\//i.test(url) ? url : ''
}

function mdText(value: unknown): string {
  return String(value ?? '').replace(/\r?\n/g, ' ').trim()
}

function mdLabel(value: unknown): string {
  return mdText(value).replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

function mdLink(title: string, url?: string): string {
  const href = safeUrl(url)
  return href ? `[${mdLabel(title)}](${href})` : mdLabel(title)
}

function mdSize(size: number): string {
  if (!size) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function publicAssetName(name: string, kind: string): string {
  const base = String(name || '').split(/[\\/]/).pop() || ''
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim() || kind || '附件'
}

function assetOf(card: CurationRenderCard, assets: CurationAgentAsset[]): CurationAgentAsset[] {
  const byId = new Map(assets.map(asset => [asset.id, asset]))
  return (card.assets || []).map(meta => byId.get(meta.id)).filter((asset): asset is CurationAgentAsset => !!asset)
}

function attachmentLines(assets: CurationAgentAsset[], indent = '  '): string[] {
  if (!assets.length) return []
  return [
    `${indent}- 附件：`,
    ...assets.map(asset => {
      const name = publicAssetName(asset.name, asset.kind)
      if (asset.kind === 'image') {
        return `${indent}  - ![${mdText(name)}](${asset.path}) · ${asset.mime || '图片'} · ${mdSize(asset.size)}`
      }
      return `${indent}  - [${mdText(name)}](${asset.path}) · ${asset.mime || asset.kind || '附件'} · ${mdSize(asset.size)}`
    }),
  ]
}

function nodeMarkdown(node: CurationRenderNode, assets: CurationAgentAsset[]): string[] {
  const level = Math.max(2, Math.min(4, node.level))
  const heading = '#'.repeat(level)
  const out: string[] = []
  out.push(`${heading} ${mdLabel(node.title)}`)
  if (node.description) out.push('', mdText(node.description))
  out.push('', `- 层级：L${node.level}`, `- 节点路径：${mdText(node.path)}`)
  const nodeAssets = (node.assets || [])
    .map(meta => assets.find(asset => asset.id === meta.id))
    .filter((asset): asset is CurationAgentAsset => !!asset)
  const attachments = attachmentLines(nodeAssets)
  if (attachments.length) out.push(...attachments)
  if (node.cards.length) {
    out.push('', '### 资源 / 选题卡')
    node.cards.forEach((card, index) => {
      out.push('', `${index + 1}. ${mdLink(card.title, card.url)}`)
      if (card.description) out.push(`   - 说明：${mdText(card.description)}`)
      if (card.sourceType) out.push(`   - 来源类型：${mdText(card.sourceType)}`)
      if (card.tags?.length) out.push(`   - 标签：${card.tags.map(tag => `#${mdText(tag)}`).join(' ')}`)
      if (card.kind) out.push(`   - 卡片类型：${mdText(card.kind)}`)
      if (card.linkType) out.push(`   - 链接类型：${mdText(card.linkType)}`)
      if (card.status) out.push(`   - 状态：${mdText(card.status)}`)
      if (card.dueDate) out.push(`   - 计划执行：${mdText(card.dueDate)}`)
      const cardAssets = assetOf(card, assets)
      const cardAttachmentLines = attachmentLines(cardAssets, '   ')
      if (cardAttachmentLines.length) out.push(...cardAttachmentLines)
    })
  }
  for (const child of node.children) out.push('', ...nodeMarkdown(child, assets))
  return out
}

function buildContentMarkdown(input: CurationAgentDocsInput): { text: string; tree: ReturnType<typeof buildCurationRenderTree> } {
  const tree = buildCurationRenderTree({ nodes: input.nodes, cards: input.cards, thesis: input.thesis })
  const thesisTitle = input.thesis?.title || `${input.workspaceName} · 策展成果`
  const thesisDescription = input.thesis?.description || '这份策展成果尚未补充中心论点说明。'
  const lines: string[] = [
    `# ${mdText(thesisTitle)}`,
    '',
    mdText(thesisDescription),
    '',
    '## 阅读说明',
    '',
    '- 本文是 Agent 主文档，文本与链接优先，图片以 `attachments/` 相对路径引用。',
    `- 节点 ${tree.nodeCount} 个 · 资源 ${tree.cardCount} 张 · 附件 ${tree.attachmentCount} 个。`,
    `- 生成时间：${new Date(input.generatedAt).toLocaleString('zh-CN')}。`,
  ]
  if (tree.thesisCards.length) {
    lines.push('', '## 中心论点关联卡')
    tree.thesisCards.forEach((card, index) => {
      lines.push('', `${index + 1}. ${mdLink(card.title, card.url)}`)
      if (card.description) lines.push(`   - 说明：${mdText(card.description)}`)
      const cardAssets = assetOf(card, input.assets)
      lines.push(...attachmentLines(cardAssets, '   '))
    })
  }
  const thesisAssets = (tree.thesisAssets || [])
    .map(meta => input.assets.find(asset => asset.id === meta.id))
    .filter((asset): asset is CurationAgentAsset => !!asset)
  lines.push(...attachmentLines(thesisAssets))
  for (const root of tree.roots) lines.push('', ...nodeMarkdown(root, input.assets))
  if (input.missingAssets?.length) {
    lines.push('', '## 缺失附件')
    for (const asset of input.missingAssets) {
      lines.push(`- ${mdText(publicAssetName(asset.name, asset.kind))} · ${mdText(asset.kind)} · ${mdSize(asset.size)} · 本体缺失`)
    }
  }
  lines.push('', '---', '', '由知源生成。本文档不包含账号、密钥、内部标识或本地绝对路径。')
  return { text: lines.join('\n'), tree }
}

function buildContentJson(input: CurationAgentDocsInput, tree: ReturnType<typeof buildCurationRenderTree>): string {
  const snapshot = buildCurationSnapshot({
    workspaceName: input.workspaceName,
    thesis: input.thesis,
    nodes: input.nodes,
    cards: input.cards,
    layout: 'pyramid',
    generatedAt: input.generatedAt,
  })
  return JSON.stringify({
    schema: CURATION_AGENT_SCHEMA,
    version: CURATION_AGENT_VERSION,
    sourceSchema: snapshot.schema,
    generatedAt: input.generatedAt,
    workspaceName: snapshot.workspaceName,
    thesis: snapshot.thesis,
    layout: snapshot.layout,
    stats: {
      nodes: tree.nodeCount,
      cards: tree.cardCount,
      attachments: tree.attachmentCount,
      maxLevel: tree.maxLevel,
    },
    nodes: snapshot.nodes,
    attachments: input.assets.map(asset => {
      const name = publicAssetName(asset.name, asset.kind)
      return {
        name,
        caption: name,
        kind: asset.kind,
        mime: asset.mime,
        bytes: asset.size,
        path: asset.path,
      }
    }),
    missingAttachments: (input.missingAssets || []).map(asset => ({
      name: publicAssetName(asset.name, asset.kind),
      kind: asset.kind,
      bytes: asset.size,
    })),
  }, null, 2)
}

function buildManifest(input: CurationAgentDocsInput, tree: ReturnType<typeof buildCurationRenderTree>): string {
  return JSON.stringify({
    schema: CURATION_AGENT_SCHEMA,
    version: CURATION_AGENT_VERSION,
    generatedAt: input.generatedAt,
    workspaceName: input.workspaceName,
    title: input.thesis?.title || `${input.workspaceName} · 策展成果`,
    counts: {
      nodes: tree.nodeCount,
      cards: tree.cardCount,
      attachments: tree.attachmentCount,
      packagedAttachments: input.assets.length,
      missingAttachments: input.missingAssets?.length || 0,
    },
    files: [
      { path: 'README_FOR_AGENT.md', role: '阅读说明' },
      { path: 'content.md', role: 'Agent 主文档' },
      { path: 'content.json', role: '结构化成果数据' },
      { path: 'index.html', role: '可视化阅读页（无 Base64）' },
      ...input.assets.map(asset => ({
        path: asset.path,
        role: '附件',
        name: publicAssetName(asset.name, asset.kind),
        caption: publicAssetName(asset.name, asset.kind),
        kind: asset.kind,
        bytes: asset.size,
        mime: asset.mime,
      })),
    ],
  }, null, 2)
}

function buildReadme(): string {
  return [
    '# 知源策展成果 · Agent 阅读说明',
    '',
    '请按以下顺序读取：',
    '',
    '1. `content.md`：主文档，包含中心论点、L2–L4 节点、资源/选题卡标题、说明与完整 http(s) 链接。',
    '2. `content.json`：结构化数据，适合程序解析与字段核对。',
    '3. `attachments/`：图片与文件本体；`content.md` 中的相对路径可逐项对应。',
    '4. `index.html`：可视化版本，正文链接优先，不含 Base64 图片。',
    '5. `manifest.json`：文件清单、节点/卡片/附件计数。',
    '',
    '注意：',
    '',
    '- 附件路径为 ZIP 内相对路径，不包含本地绝对路径。',
    '- 资源链接可能指向飞书、内网或需要登录的地址；链接文本完整，但访问权限由目标服务决定。',
    '- 缺失附件会在 `content.md` 的「缺失附件」与 `manifest.json` 中明确列出。',
    '',
  ].join('\n')
}

export function buildCurationAgentDocs(input: CurationAgentDocsInput): CurationAgentDocs {
  const generatedAt = Number(input.generatedAt) || Date.now()
  const normalized = { ...input, generatedAt }
  const { text: contentMd, tree } = buildContentMarkdown(normalized)
  return {
    contentMd,
    contentJson: buildContentJson(normalized, tree),
    manifestJson: buildManifest(normalized, tree),
    readme: buildReadme(),
    nodeCount: tree.nodeCount,
    cardCount: tree.cardCount,
    attachmentCount: tree.attachmentCount,
  }
}
