<script setup lang="ts">
/** 策展画布递归节点：金字塔与树状共用；数据只读，写入经事件回宿主 composable。 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import CurationMindNode from './CurationMindNode.vue'
import CurationAssetStrip from './CurationAssetStrip.vue'
import { isResourceEnriched } from '@/shared/ai/resourceAutoEnrich'
import type { Category, ResourceCard, TopicCard, TopicStatusDef } from '@/shared/models'

const props = defineProps<{
  node: Category
  nodes: Category[]
  selectedId: string
  editRequestId: string
  editRequestSeq: number
  cardsByCat: Map<string, ResourceCard[]>
  topics: TopicCard[]
  topicStatuses: TopicStatusDef[]
  searchQuery: string
  keyboardDragSource: string
  keyboardDragTarget: string
  revealId: string
  dragSource: string
  dropTarget: string
  dropInvalid: boolean
  dropHint: string
  enrichingNodeId?: string
  enrichBusy?: boolean
  remoteDownloader?: (meta: import('@/shared/models').AssetMeta) => Promise<Blob | null>
}>()

const emit = defineEmits<{
  select: [id: string]
  'create-child': [id: string]
  'create-sibling': [id: string]
  rename: [node: Category, value: string]
  'update-description': [node: Category, value: string]
  'link-resource': [node: Category]
  'unlink-resource': [nodeId: string, card: ResourceCard]
  'enrich-node': [nodeId: string]
  'open-resource': [card: ResourceCard]
  'open-resource-link': [card: ResourceCard]
  'open-resource-context': [event: MouseEvent, card: ResourceCard]
  'open-topic': [topic: TopicCard]
  'unlink-topic': [nodeId: string, topic: TopicCard]
  'open-assets': [id: string]
  'drop-asset-files': [id: string, files: File[]]
  'preview-asset': [id: string, asset: import('@/shared/models').AssetMeta]
  'remove-asset': [id: string, asset: import('@/shared/models').AssetMeta]
  'drag-start': [id: string]
  'drag-over': [event: DragEvent, id: string]
  'drag-leave': []
  drop: [event: DragEvent, id: string]
  'keyboard-drag-start': [id: string]
  'keyboard-drag-target': [dir: -1 | 1]
  'keyboard-drag-confirm': []
  'keyboard-drag-cancel': []
  'focus-node': [key: string, id: string]
  'reorder-sibling': [id: string, dir: -1 | 1]
  cut: [id: string]
  paste: [id: string]
  'remove-node': [id: string]
}>()

const editingField = ref<'' | 'title' | 'desc'>('')
const titleDraft = ref('')
const descDraft = ref('')
const titleRef = ref<HTMLInputElement | null>(null)
const descRef = ref<HTMLTextAreaElement | null>(null)
let resourceClickTimer: ReturnType<typeof setTimeout> | null = null

function children(): Category[] {
  return props.nodes
    .filter(n => (n.parentId || '') === props.node.id)
    .sort((a, b) => a.order - b.order)
}

function level(): number {
  let out = 2
  let cur = props.node
  const seen = new Set<string>()
  while (cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id)
    const parent = props.nodes.find(n => n.id === cur.parentId)
    if (!parent) break
    out++
    cur = parent
  }
  return out
}

function cards(): ResourceCard[] {
  return props.cardsByCat.get(props.node.id) || []
}

function pendingCount(): number {
  return cards().filter(c => !isResourceEnriched(c)).length
}

function cardSummary(card: ResourceCard): string {
  return (card.usageScenario || card.description || '').trim()
}

function linkedTopics(): TopicCard[] {
  const ids = new Set(props.node.linkedTopicIds || [])
  if (!ids.size) return []
  return props.topics.filter(topic => ids.has(topic.id) && !topic.deletedAt)
}

const SOURCE_LABELS: Record<string, string> = {
  official: '官方',
  academic: '学术',
  media: '媒体',
  personal: '个人',
  'ai-tool': 'AI 工具',
  'own-work': '个人成果',
}

function searchNeedle(): string {
  return props.searchQuery.trim().toLowerCase().replace(/^#/, '')
}

function cardMatches(card: ResourceCard): boolean {
  const q = searchNeedle()
  if (!q) return false
  return [
    card.title,
    card.usageScenario,
    card.description,
    ...(card.tags || []),
    SOURCE_LABELS[card.sourceType || ''] || '',
  ].join(' ').toLowerCase().includes(q)
}

function isHit(): boolean {
  const q = searchNeedle()
  return !!q && (`${props.node.name} ${props.node.description || ''}`.toLowerCase().includes(q)
    || cards().some(cardMatches))
}

function beginEdit(field: 'title' | 'desc'): void {
  emit('select', props.node.id)
  editingField.value = field
  if (field === 'title') titleDraft.value = props.node.name
  else descDraft.value = props.node.description || ''
  nextTick(() => {
    const el = field === 'title' ? titleRef.value : descRef.value
    el?.focus()
    el?.select()
  })
}

function commitEdit(): void {
  const field = editingField.value
  if (!field) return
  const value = field === 'title' ? titleDraft.value : descDraft.value
  editingField.value = ''
  if (field === 'title') emit('rename', props.node, value)
  else emit('update-description', props.node, value)
}

function cancelEdit(): void {
  editingField.value = ''
}

function onEditKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    cancelEdit()
    return
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    commitEdit()
    emit('create-child', props.node.id)
    return
  }
  if (e.key === 'Enter' && editingField.value === 'title') {
    e.preventDefault()
    commitEdit()
    // 编辑中 Shift+Enter = 确认并建同级；Ctrl/⌘+Enter 保留兼容；纯 Enter 仅确认
    if (e.shiftKey || e.metaKey || e.ctrlKey) emit('create-sibling', props.node.id)
  }
}

function onNodeKeydown(e: KeyboardEvent): void {
  if (editingField.value) return
  const target = e.target as HTMLElement | null
  const tag = target?.tagName || ''
  // V3.9.10：只跳过真正承载输入/点击的控件。
  // 旧写法 `closest('[role="button"]')` 会命中节点自身的拖拽把手及其祖先链，
  // 导致 L2/L3 节点获得焦点后 Tab/Enter 被静默吞掉，只有 L1 能建支。
  // 必须锚定完整标签名：`ARTICLE` 含字母 A，子串正则会误把节点自身当成 `<a>`。
  if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(tag)) return
  if (target?.isContentEditable) return
  if (e.key === 'F2') {
    e.preventDefault()
    beginEdit('title')
    return
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    e.preventDefault()
    emit('focus-node', e.key, props.node.id)
    return
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    emit('create-child', props.node.id)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    // V4.8.3：Enter = 修改/确认标题；Shift+Enter = 创建同级；Ctrl/⌘+Enter 保留兼容
    if (e.shiftKey || e.metaKey || e.ctrlKey) emit('create-sibling', props.node.id)
    else beginEdit('title')
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x') {
    e.preventDefault()
    emit('cut', props.node.id)
  }
}

function siblingIndex(): number {
  return props.nodes
    .filter(n => (n.parentId || '') === (props.node.parentId || ''))
    .sort((a, b) => a.order - b.order)
    .findIndex(n => n.id === props.node.id)
}

function canShift(dir: -1 | 1): boolean {
  const i = siblingIndex()
  if (i < 0) return false
  const count = props.nodes.filter(n => (n.parentId || '') === (props.node.parentId || '')).length
  return dir === -1 ? i > 0 : i < count - 1
}

function shiftSibling(dir: -1 | 1): void {
  if (!canShift(dir)) return
  emit('reorder-sibling', props.node.id, dir)
}

function focusCard(e: MouseEvent): void {
  const target = e.target as HTMLElement | null
  if (target?.closest('button,input,textarea,a,.mind-resource,.mind-legacy-topic,.mind-drag,.mind-resource-remove')) return
  ;(e.currentTarget as HTMLElement).focus({ preventScroll: true })
  emit('select', props.node.id)
}

function onResourceRemove(e: MouseEvent, card: ResourceCard): void {
  e.preventDefault()
  e.stopPropagation()
  emit('unlink-resource', props.node.id, card)
}

function onTopicRemove(e: MouseEvent, topic: TopicCard): void {
  e.preventDefault()
  e.stopPropagation()
  emit('unlink-topic', props.node.id, topic)
}

function onNodeDrop(e: DragEvent): void {
  const files = Array.from(e.dataTransfer?.files || [])
  if (files.length) {
    e.preventDefault()
    e.stopPropagation()
    emit('drop-asset-files', props.node.id, files)
    return
  }
  emit('drop', e, props.node.id)
}

function onDragHandleKeydown(e: KeyboardEvent): void {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    if (props.keyboardDragSource !== props.node.id) emit('keyboard-drag-start', props.node.id)
    emit('keyboard-drag-target', e.key === 'ArrowUp' ? -1 : 1)
  } else if ((e.key === 'm' || e.key === 'M') && props.keyboardDragSource === props.node.id) {
    e.preventDefault()
    emit('keyboard-drag-confirm')
  } else if (e.key === 'Escape' && props.keyboardDragSource === props.node.id) {
    e.preventDefault()
    emit('keyboard-drag-cancel')
  }
}

function dragStart(e: DragEvent): void {
  const target = e.target as HTMLElement | null
  if (target?.closest('button,input,textarea,a,.mind-resource,.mind-legacy-topic,.mind-resource-remove')) {
    if (!target.closest('.mind-drag')) {
      e.preventDefault()
      return
    }
  }
  e.stopPropagation()
  e.dataTransfer?.setData('text/plain', props.node.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  emit('drag-start', props.node.id)
}

function onResourceClick(card: ResourceCard): void {
  if (resourceClickTimer) {
    clearTimeout(resourceClickTimer)
    resourceClickTimer = null
    return
  }
  resourceClickTimer = setTimeout(() => {
    resourceClickTimer = null
    emit('open-resource', card)
  }, 260)
}

function onResourceDblClick(card: ResourceCard): void {
  if (resourceClickTimer) {
    clearTimeout(resourceClickTimer)
    resourceClickTimer = null
  }
  emit('open-resource-link', card)
}

watch(() => props.editRequestSeq, () => {
  if (props.editRequestId !== props.node.id) return
  beginEdit('title')
})

// 新建分支在数据写入后才挂载：只看 seq 变化会漏掉首次挂载，用户还得再点一次才能输入。
onMounted(() => {
  if (props.editRequestId !== props.node.id) return
  nextTick(() => beginEdit('title'))
})

onBeforeUnmount(() => {
  if (resourceClickTimer) clearTimeout(resourceClickTimer)
})
</script>

<template>
  <div class="mind-branch" :data-mind-branch="node.id">
    <article class="mind-node"
      :class="{
        selected: selectedId === node.id,
        revealed: revealId === node.id,
        dragging: dragSource === node.id,
        'search-hit': isHit(),
        'drop-target': dropTarget === node.id && !dropInvalid,
        'drop-invalid': dropTarget === node.id && dropInvalid,
        'keyboard-target': keyboardDragSource && keyboardDragTarget === node.id,
        'resource-bearing': cards().length > 0 || linkedTopics().length > 0
      }"
      :data-mind-node="node.id" tabindex="0" :aria-label="`L${level()} ${node.name}`"
      draggable="true" @click="focusCard" @focus="emit('select', node.id)" @keydown="onNodeKeydown"
      @dragstart="dragStart"
      @dragover="emit('drag-over', $event, node.id)" @dragleave="emit('drag-leave')"
      @drop="onNodeDrop">
      <div class="mind-node-head">
        <span class="mind-level">L{{ level() }}</span>
        <span class="mind-type">{{ children().length ? `${children().length} 个子分支` : '论证节点' }}</span>
        <button v-if="selectedId === node.id" class="mind-head-action danger" type="button"
          title="删除整棵分支（移入回收站）"
          aria-label="删除整棵分支" @click.stop="emit('remove-node', node.id)">
          <Icon name="trash" :size="12"/>
        </button>
        <span class="mind-order" role="group" :aria-label="`同级排序「${node.name || '未命名分支'}」`">
          <button type="button" class="mind-order-btn" :disabled="!canShift(-1)"
            title="前移一个同级位置" aria-label="前移"
            @click.stop="shiftSibling(-1)"><Icon name="arrowleft" :size="11"/></button>
          <button type="button" class="mind-order-btn" :disabled="!canShift(1)"
            title="后移一个同级位置" aria-label="后移"
            @click.stop="shiftSibling(1)"><Icon name="arrowright" :size="11"/></button>
        </span>
        <span class="mind-drag" draggable="true" tabindex="0" role="button"
          :aria-label="`拖动「${node.name || '未命名分支'}」调整归属`"
          title="拖动整棵子树调整归属；聚焦后 ↑/↓ 选目标，M 确认" @keydown.stop="onDragHandleKeydown">
          <Icon name="grip" :size="13"/>
        </span>
      </div>
      <input v-if="editingField === 'title'" ref="titleRef" v-model="titleDraft" class="mind-edit-title"
        placeholder="分支标题" @click.stop @keydown="onEditKeydown" @blur="commitEdit" />
      <span v-else class="mind-title" @dblclick.stop="beginEdit('title')"
        title="单击选中；双击或按 F2 编辑标题">
        {{ node.name || '未命名分支' }}
      </span>
      <textarea v-if="editingField === 'desc'" ref="descRef" v-model="descDraft" class="mind-edit-desc"
        rows="2" placeholder="解释这个分支为什么成立（可选）" @click.stop @keydown="onEditKeydown" @blur="commitEdit" />
      <span v-else class="mind-desc" :class="{ muted: !node.description }"
        @dblclick.stop="beginEdit('desc')" title="单击选中；双击编辑分支说明">
        {{ node.description || '双击补充分支说明' }}
      </span>
      <div v-if="!cards().length && !linkedTopics().length" class="mind-resource-empty">
        <button class="mind-resource-cta" type="button"
          title="从资源库关联资源卡到本节点"
          @click.stop="emit('link-resource', node)">
          <Icon name="link" :size="12"/> 关联资源卡
        </button>
      </div>
      <div v-if="cards().length || linkedTopics().length" class="mind-resources">
        <span v-for="card in cards()" :key="card.id" class="mind-resource" v-pressable
          :class="{ 'search-hit': cardMatches(card), 'is-enriched': isResourceEnriched(card) }"
          :data-rid="card.id"
          :title="`${card.title}${cardSummary(card) ? '｜' + cardSummary(card) : ''}；单击打开详情，双击打开原文，右键打开菜单`"
          @click.stop="onResourceClick(card)"
          @dblclick.stop="onResourceDblClick(card)"
          @contextmenu.prevent.stop="emit('open-resource-context', $event, card)">
          <span class="mind-resource-body">
            <span class="mind-resource-head">
              <span class="mind-resource-dot" :data-source="card.sourceType || 'personal'"></span>
              <span class="mind-resource-title">{{ card.title }}</span>
              <span class="mind-resource-ai" :class="isResourceEnriched(card) ? 'done' : 'pending'" :title="isResourceEnriched(card) ? '已完成 AI 赋能' : '待 AI 赋能'">
                {{ isResourceEnriched(card) ? '✦' : '待赋能' }}
              </span>
            </span>
            <span v-if="cardSummary(card)" class="mind-resource-use">{{ cardSummary(card) }}</span>
          </span>
          <button class="mind-resource-remove" type="button" title="解除与当前节点的关联（资源库源卡保留）"
            aria-label="解除关联" @click="onResourceRemove($event, card)">×</button>
        </span>
        <span v-for="topic in linkedTopics()" :key="topic.id" class="mind-legacy-topic" v-pressable
          :title="`${topic.title}（历史选题说明 · 只读保全，点击查看完整说明与附件）`"
          @click.stop="emit('open-topic', topic)">
          <span class="mind-legacy-head">
            <span class="mind-legacy-badge">历史说明 · 只读</span>
            <span class="mind-resource-title">{{ topic.title }}</span>
          </span>
          <span v-if="topic.description" class="mind-legacy-desc">{{ topic.description }}</span>
          <button class="mind-resource-remove" type="button" title="解除与当前节点的关联（历史选题数据仍完整保全）"
            aria-label="解除历史说明关联" @click="onTopicRemove($event, topic)">×</button>
        </span>
      </div>
      <div v-if="cards().length || linkedTopics().length" class="mind-node-foot">
        <button class="mind-add mind-resource-cta mind-resource-cta-foot" type="button"
          @click.stop="emit('link-resource', node)">
          <Icon name="link" :size="13"/> 关联资源卡
        </button>
        <button v-if="pendingCount() > 0" class="mind-add ai-enrich" type="button"
          :disabled="enrichBusy && enrichingNodeId !== node.id"
          title="免人工审核，AI 自动补全本节点待处理资源的「它是什么」「有什么用」与标签"
          @click.stop="emit('enrich-node', node.id)">
          <Icon name="sparkle" :size="12"/> {{ enrichingNodeId === node.id ? '赋能中…' : `赋能 ${pendingCount()} 张` }}
        </button>
        <button v-if="selectedId === node.id" class="mind-add danger" type="button"
          title="删除整棵分支（移入回收站）"
          @click.stop="emit('remove-node', node.id)">
          <Icon name="trash" :size="13"/> 删除
        </button>
      </div>
      <div class="mind-branch-actions">
        <button class="mind-add" type="button" title="在当前分支下新建子节点（同 Tab）"
          @click.stop="emit('create-child', node.id)">
          <Icon name="plus" :size="12"/> 子节点
        </button>
        <button class="mind-add" type="button" title="在当前分支后新建同级节点（同 Shift+Enter）"
          @click.stop="emit('create-sibling', node.id)">
          <Icon name="plus" :size="12"/> 同级
        </button>
      </div>
      <CurationAssetStrip v-if="(node.assets?.length || 0) > 0 || selectedId === node.id"
        :assets="node.assets || []" :node-id="node.id" :selected="selectedId === node.id"
        compact
        :remote-downloader="remoteDownloader"
        @open="emit('preview-asset', node.id, $event)"
        @remove="emit('remove-asset', node.id, $event)"
        @ingest="emit('drop-asset-files', node.id, $event)" />
      <span v-if="dropTarget === node.id" class="mind-drop-hint" :class="{ invalid: dropInvalid }">{{ dropHint }}</span>
    </article>
    <div v-if="children().length" class="mind-children">
      <CurationMindNode v-for="child in children()" :key="child.id" :node="child" :nodes="nodes"
        :selected-id="selectedId" :edit-request-id="editRequestId" :edit-request-seq="editRequestSeq"
        :cards-by-cat="cardsByCat" :search-query="searchQuery"
        :topics="topics" :topic-statuses="topicStatuses"
        :enriching-node-id="enrichingNodeId" :enrich-busy="enrichBusy"
        :remote-downloader="remoteDownloader"
        :keyboard-drag-source="keyboardDragSource" :keyboard-drag-target="keyboardDragTarget"
        :reveal-id="revealId"
        :drop-target="dropTarget" :drop-invalid="dropInvalid" :drop-hint="dropHint"
        :drag-source="dragSource"
        @select="emit('select', $event)" @create-child="emit('create-child', $event)"
        @create-sibling="emit('create-sibling', $event)" @rename="(n, v) => emit('rename', n, v)"
        @update-description="(n, v) => emit('update-description', n, v)"
        @link-resource="emit('link-resource', $event)"
        @unlink-resource="(nodeId, card) => emit('unlink-resource', nodeId, card)"
        @enrich-node="emit('enrich-node', $event)"
        @open-resource="emit('open-resource', $event)"
        @open-resource-link="emit('open-resource-link', $event)"
        @open-resource-context="(e, card) => emit('open-resource-context', e, card)"
        @open-topic="emit('open-topic', $event)"
        @unlink-topic="(nodeId, topic) => emit('unlink-topic', nodeId, topic)"
        @open-assets="emit('open-assets', $event)"
        @drop-asset-files="(id, files) => emit('drop-asset-files', id, files)"
        @preview-asset="(id, asset) => emit('preview-asset', id, asset)"
        @remove-asset="(id, asset) => emit('remove-asset', id, asset)"
        @drag-start="emit('drag-start', $event)" @drag-over="(e, id) => emit('drag-over', e, id)"
        @drag-leave="emit('drag-leave')" @drop="(e, id) => emit('drop', e, id)"
        @keyboard-drag-start="emit('keyboard-drag-start', $event)"
        @keyboard-drag-target="emit('keyboard-drag-target', $event)"
        @keyboard-drag-confirm="emit('keyboard-drag-confirm')"
        @keyboard-drag-cancel="emit('keyboard-drag-cancel')"
        @reorder-sibling="(id, dir) => emit('reorder-sibling', id, dir)"
        @focus-node="(key, id) => emit('focus-node', key, id)"
        @cut="emit('cut', $event)" @paste="emit('paste', $event)"
        @remove-node="emit('remove-node', $event)" />
    </div>
  </div>
</template>
