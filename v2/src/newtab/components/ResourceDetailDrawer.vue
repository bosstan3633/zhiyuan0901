<script setup lang="ts">
/**
 * 知源调度台 V5 瘦身版 · 精简重构资源卡详情抽屉
 *
 * 围绕 5 个核心问题极简呈现：
 * 1. 调用次数与状态脉搏（累计打开 / 最近打开 / 当前状态 / 入库日期）
 * 2. 它是什么（description —— 人与 AI 均可随时写入，标注写入来源）
 * 3. 它有什么用（usageScenario —— 人与 AI 均可随时写入，标注写入来源）
 * 4. 已经用在了哪里（常用夹镜像 + 已用于策展台，支持一键关联）
 * 5. 标签（区分人工标签与 AI 标签，回车新增）
 *
 * AI 写入坚持免人工审核直写，并保留会话级「↶ 撤销 AI」容错保护。
 */
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import Drawer from '@/shared/components/Drawer.vue'
import DetailTitle from './DetailTitle.vue'
import ArmDeleteButton from '@/shared/components/ArmDeleteButton.vue'
import Icon from '@/shared/components/Icon.vue'
import { showToast } from '@/shared/components/toast'
import { useAppStore } from '../stores/app'
import {
  consumePendingDrawer,
  emitDrawerClosed,
  onOpenDrawer,
  type DrawerPayload,
} from '@/shared/utils/bus'
import { recordResourceOpen } from '@/shared/storage/stats'
import { togglePinOf } from '@/newtab/composables/useResourcePin'
import { useResourceOpen } from '@/newtab/composables/useResourceOpen'
import { folderIdsOfResource, resourceFoldersOf } from '@/shared/storage/resourceFolders'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import {
  autoEnrichResourceCard,
  dormantDaysOf,
  hasUndoSnapshot,
  isResourceEnriched,
  undoResourceAiEnrich,
} from '@/shared/ai/resourceAutoEnrich'
import type { AppData, ResourceCard } from '@/shared/models'
import ResourceMirrorModal from './ResourceMirrorModal.vue'
import ResourceFolderBatchModal from './compass/ResourceFolderBatchModal.vue'

const store = useAppStore()
const router = useRouter()
const resourceData = computed<AppData>(() => store.data as AppData)
const { openResourceLink } = useResourceOpen({ store, d: resourceData })

const open = ref(false)
const resId = ref<string | null>(null)
const highlight = ref(false)
const aiRunning = ref(false)
const undoAvailable = ref(false)
const tagInput = ref('')
const mirrorOpen = ref(false)
const folderOpen = ref(false)
let deleting = false

const editing = reactive<ResourceCard>(emptyResource())

function emptyResource(): ResourceCard {
  return {
    id: '',
    kind: 'resource',
    title: '',
    linkType: 'url',
    link: '',
    workspaceId: '',
    categoryId: '',
    description: '',
    usageScenario: '',
    tags: [],
    customFields: {},
    pinned: false,
    callCount: 0,
    createdAt: 0,
    updatedAt: 0,
    assets: [],
  }
}

function resetEditing(src: ResourceCard): void {
  for (const k of Object.keys(editing)) delete (editing as unknown as Record<string, unknown>)[k]
  Object.assign(editing, JSON.parse(JSON.stringify(src)))
}

const resource = computed<ResourceCard | null>(() => {
  if (!resId.value || !store.data) return null
  return store.data.resources.find(r => r.id === resId.value) || null
})

const enriched = computed(() => (resource.value ? isResourceEnriched(resource.value) : false))

const statusText = computed(() => {
  const r = resource.value
  if (!r) return '正常在库'
  const dormant = dormantDaysOf(r)
  if (dormant >= 20) return '冷却待唤醒'
  if ((r.callCount || 0) >= 3) return '高频常用'
  return '正常在库'
})

const lastOpenLabel = computed(() => {
  const ts = resource.value?.lastCalledAt
  if (!ts) return '从未调出'
  const diffMin = Math.floor((Date.now() - ts) / 60000)
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} 小时前`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay} 天前`
})

const createdShort = computed(() => {
  const ts = resource.value?.createdAt
  if (!ts) return '—'
  const d = new Date(ts)
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})

const linkedFolders = computed(() => {
  if (!store.data || !resId.value) return []
  const ids = folderIdsOfResource(store.data, resId.value)
  return resourceFoldersOf(store.data).filter(f => ids.has(f.id))
})

const linkedCurations = computed(() => {
  if (!store.data || !resId.value) return []
  const wsIds = new Set(
    (store.data.curationProjections || [])
      .filter(p => p.cardId === resId.value && p.targetWsId)
      .map(p => p.targetWsId as string)
  )
  return (store.data.workspaces || [])
    .filter(w => !w.archived && wsIds.has(w.id))
    .map(w => ({ id: w.id, name: wsDisplayNameOf(w) }))
})

function openFromId(id: string) {
  const data = store.data
  const r = data?.resources.find(x => x.id === id)
  if (!r || !data) return
  resId.value = id
  resetEditing(r)
  undoAvailable.value = hasUndoSnapshot(id)
  open.value = true
  highlight.value = true
  recordResourceOpen(data, r)
  store.persistHot()
  setTimeout(() => { highlight.value = false }, 1600)
}

function close() {
  if (resId.value) emitDrawerClosed({ kind: 'res', id: resId.value })
  open.value = false
  resId.value = null
  highlight.value = false
}

function syncToStore(quiet = false) {
  if (!store.data || !editing.id) return
  const live = store.data.resources.find(r => r.id === editing.id)
  if (!live) return
  live.title = editing.title.trim() || live.title
  live.link = editing.link
  live.description = editing.description
  live.usageScenario = editing.usageScenario
  live.whatSource = editing.whatSource
  live.useSource = editing.useSource
  live.tags = [...(editing.tags || [])]
  live.aiTags = editing.aiTags ? [...editing.aiTags] : undefined
  live.updatedAt = Date.now()
  store.persist()
  if (!quiet) showToast('已保存')
}

function onWhatInput(e: Event) {
  const val = (e.target as HTMLTextAreaElement).value
  editing.description = val
  editing.whatSource = val.trim() ? 'human' : undefined
  syncToStore(true)
}

function onUseInput(e: Event) {
  const val = (e.target as HTMLTextAreaElement).value
  editing.usageScenario = val
  editing.useSource = val.trim() ? 'human' : undefined
  syncToStore(true)
}

function saveAndClose() {
  if (!editing.title.trim()) {
    showToast('请输入资源标题')
    return
  }
  syncToStore(false)
  close()
}

async function runDirectAiWrite() {
  if (!store.data || !resource.value || aiRunning.value) return
  aiRunning.value = true
  const res = await autoEnrichResourceCard(store.data, resource.value)
  aiRunning.value = false
  if (res.needConfig) {
    showToast('请先在全局设置配置 AI 模型', {
      label: '去配置',
      cb: () => { close(); router.push('/settings?page=ai') },
    })
    return
  }
  if (!res.ok) {
    showToast(`AI 写入失败：${res.error || '未知错误'}`)
    return
  }
  store.persist()
  resetEditing(resource.value)
  undoAvailable.value = hasUndoSnapshot(resource.value.id)
  showToast('✦ 已免审核直接写入「它是什么」「它有什么用」与标签')
}

function undoAiWrite() {
  if (!resource.value) return
  const ok = undoResourceAiEnrich(resource.value)
  if (!ok) {
    showToast('没有可撤销的 AI 写入记录')
    return
  }
  store.persist()
  resetEditing(resource.value)
  undoAvailable.value = false
  showToast('已撤销上次 AI 写入')
}

function addManualTag() {
  const clean = tagInput.value.trim().replace(/^#/, '')
  tagInput.value = ''
  if (!clean) return
  if (!(editing.tags || []).includes(clean)) {
    editing.tags = [...(editing.tags || []), clean]
    syncToStore(true)
  }
}

function removeTag(tag: string) {
  editing.tags = (editing.tags || []).filter(t => t !== tag)
  if (editing.aiTags) editing.aiTags = editing.aiTags.filter(t => t !== tag)
  syncToStore(true)
}

function removeCard() {
  if (deleting || !store.data) return
  const target = store.data.resources.find(r => r.id === editing.id)
  if (!target) { close(); return }
  deleting = true
  const old = target.deletedAt
  target.deletedAt = Date.now()
  store.persist()
  close()
  showToast(`已删除「${target.title.slice(0, 20)}」`, {
    label: '撤销',
    cb: () => {
      const cur = store.data?.resources.find(x => x.id === editing.id)
      if (cur) { cur.deletedAt = old; store.persist() }
      deleting = false
    },
  })
  setTimeout(() => { deleting = false }, 4000)
}

function openLink() {
  if (!store.data || !resource.value) return
  openResourceLink(resource.value)
}

function copyLink() {
  if (!editing.link) { showToast('链接为空'); return }
  navigator.clipboard?.writeText(editing.link).then(() => showToast('链接已复制')).catch(() => {})
}

function togglePinnedHere() {
  const src = resource.value
  if (!src) return
  const { label } = togglePinOf({ card: src, draft: editing, persist: () => store.persist() })
  showToast(label)
}

function sourceBadgeInfo(source?: 'ai' | 'human', hasVal?: boolean): { text: string; cls: string } {
  if (source === 'ai') return { text: '✦ AI 写入 · 可直接改', cls: 'ai' }
  if (source === 'human') return { text: '✎ 人工编辑', cls: 'human' }
  if (hasVal) return { text: '已填写 · 可直接改', cls: '' }
  return { text: '空白 · 可直接写或点 AI', cls: '' }
}

function onBus(p: DrawerPayload) {
  if (p.kind !== 'res' || !p.id) return
  openFromId(p.id)
}

let unsub: (() => void) | null = null
onMounted(() => {
  unsub = onOpenDrawer(onBus)
  const pending = consumePendingDrawer('res')
  if (pending) onBus(pending)
})
onUnmounted(() => {
  unsub?.()
  unsub = null
})
</script>

<template>
  <Drawer :open="open" width="540px" @close="close">
    <template #title>
      <DetailTitle
        :model-value="editing.title"
        kicker="资源卡详情"
        :highlight="highlight"
        placeholder="资源卡标题..."
        @update:model-value="editing.title = $event; syncToStore(true)"
        @enter="saveAndClose"
      />
    </template>
    <template #title-extra>
      <button
        type="button"
        class="ds-ib ds-pin-btn"
        :class="{ on: editing.pinned }"
        :title="editing.pinned ? '已置顶，点击取消' : '置顶资源卡'"
        @click.stop="togglePinnedHere"
      >
        <Icon name="pin" :size="13" />
      </button>
    </template>

    <div class="v5d-wrap">
      <!-- 顶部 AI 免审核直写动作条 + 链接直达 -->
      <div class="v5d-ai-bar">
        <div class="v5d-ai-left">
          <span class="v5d-pill" :class="aiRunning ? 'running' : (enriched ? 'ready' : 'pending')">
            {{ aiRunning ? '✦ AI 写入中...' : (enriched ? '✦ AI 已赋能' : '待 AI 赋能') }}
          </span>
          <span v-if="editing.aiProvenance?.scope" class="v5d-prov">
            {{ editing.aiProvenance.scope }}
          </span>
        </div>
        <div class="v5d-ai-right">
          <button
            v-if="undoAvailable"
            type="button"
            class="v5d-btn"
            @click="undoAiWrite"
          >
            ↶ 撤销 AI
          </button>
          <button
            type="button"
            class="v5d-btn accent"
            :disabled="aiRunning"
            @click="runDirectAiWrite"
          >
            {{ aiRunning ? '写入中...' : (enriched ? '↻ 重跑 AI 写入' : '✦ AI 写入') }}
          </button>
        </div>
      </div>

      <div class="v5d-url-bar">
        <input
          v-model="editing.link"
          type="text"
          class="v5d-url-input"
          placeholder="输入资源链接（URL / 本地路径 / obsidian://）"
          @change="syncToStore(true)"
        />
        <button type="button" class="v5d-btn accent" @click="openLink">↗ 打开原文</button>
        <button type="button" class="v5d-btn" @click="copyLink">复制</button>
      </div>

      <!-- 1. 调用次数与状态脉搏 -->
      <div class="v5d-kpi">
        <div class="v5d-kpi-cell">
          <span class="v5d-kpi-k">累计打开</span>
          <span class="v5d-kpi-v">{{ resource?.callCount || 0 }} 次</span>
        </div>
        <div class="v5d-kpi-cell">
          <span class="v5d-kpi-k">最近打开</span>
          <span class="v5d-kpi-v">{{ lastOpenLabel }}</span>
        </div>
        <div class="v5d-kpi-cell">
          <span class="v5d-kpi-k">当前状态</span>
          <span class="v5d-kpi-v">{{ statusText }}</span>
        </div>
        <div class="v5d-kpi-cell">
          <span class="v5d-kpi-k">入库日期</span>
          <span class="v5d-kpi-v">{{ createdShort }}</span>
        </div>
      </div>

      <!-- 2. 它是什么（人 / AI 双端随时可写） -->
      <section class="v5d-card">
        <div class="v5d-card-head">
          <span class="v5d-card-label">它是什么</span>
          <span
            class="v5d-source"
            :class="sourceBadgeInfo(editing.whatSource, Boolean(editing.description?.trim())).cls"
          >
            {{ sourceBadgeInfo(editing.whatSource, Boolean(editing.description?.trim())).text }}
          </span>
        </div>
        <textarea
          class="v5d-textarea"
          :value="editing.description || ''"
          rows="3"
          placeholder="直接写下这个资源的核心定位，或点击上方「✦ AI 写入」自动生成..."
          @input="onWhatInput"
        />
      </section>

      <!-- 3. 它有什么用（人 / AI 双端随时可写） -->
      <section class="v5d-card accent-card">
        <div class="v5d-card-head">
          <span class="v5d-card-label">它有什么用</span>
          <span
            class="v5d-source"
            :class="sourceBadgeInfo(editing.useSource, Boolean(editing.usageScenario?.trim())).cls"
          >
            {{ sourceBadgeInfo(editing.useSource, Boolean(editing.usageScenario?.trim())).text }}
          </span>
        </div>
        <textarea
          class="v5d-textarea"
          :value="editing.usageScenario || ''"
          rows="4"
          placeholder="写下它在什么场景值得用、怎么开始上手，或点击上方「✦ AI 写入」结合你的判断依据自动提炼..."
          @input="onUseInput"
        />
      </section>

      <!-- 4. 已经用在了哪里 -->
      <section class="v5d-card">
        <div class="v5d-card-head">
          <span class="v5d-card-label">已经用在了哪里</span>
          <div style="display: flex; gap: 6px;">
            <button type="button" class="v5d-btn" @click="folderOpen = true">＋ 常用夹</button>
            <button type="button" class="v5d-btn" @click="mirrorOpen = true">＋ 策展台</button>
          </div>
        </div>
        <div class="v5d-where-row">
          <span class="v5d-where-k">常用夹镜像</span>
          <div class="v5d-chips">
            <span v-for="f in linkedFolders" :key="f.id" class="v5d-chip">◇ {{ f.name }}</span>
            <span v-if="!linkedFolders.length" class="v5d-empty">暂未加入常用夹</span>
          </div>
        </div>
        <div class="v5d-where-row">
          <span class="v5d-where-k">已用于策展台</span>
          <div class="v5d-chips">
            <span v-for="c in linkedCurations" :key="c.id" class="v5d-chip curation">✦ {{ c.name }}</span>
            <span v-if="!linkedCurations.length" class="v5d-empty">暂未关联策展台</span>
          </div>
        </div>
      </section>

      <!-- 5. 标签 -->
      <section class="v5d-card">
        <div class="v5d-card-head">
          <span class="v5d-card-label">标签</span>
          <span class="v5d-empty">回车新增人工标签</span>
        </div>
        <div class="v5d-tag-editor">
          <span
            v-for="t in (editing.tags || [])"
            :key="t"
            class="v5d-tag"
            :class="{ ai: editing.aiTags?.includes(t) }"
          >
            {{ editing.aiTags?.includes(t) ? '✦ ' : '' }}#{{ t }}
            <button type="button" class="v5d-tag-del" title="移除标签" @click="removeTag(t)">×</button>
          </span>
          <input
            v-model="tagInput"
            type="text"
            class="v5d-tag-input"
            placeholder="＋ 新增人工标签"
            @keydown.enter.prevent="addManualTag"
          />
        </div>
      </section>
    </div>

    <template #footer>
      <ArmDeleteButton @confirm="removeCard" />
      <button type="button" class="v5d-save" @click="saveAndClose">
        <Icon name="check" :size="13" /> 完成并关闭
      </button>
    </template>
  </Drawer>

  <ResourceMirrorModal :open="mirrorOpen" :card-id="resId" :card-title="editing.title" @close="mirrorOpen = false" />
  <ResourceFolderBatchModal :open="folderOpen" :card-ids="resId ? [resId] : []" @close="folderOpen = false" />
</template>

<style scoped>
.v5d-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.v5d-ai-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.v5d-ai-left,
.v5d-ai-right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.v5d-pill {
  font-size: var(--fs-caption);
  padding: 2px 8px;
  border-radius: var(--radius-full);
  font-weight: 600;
}
.v5d-pill.ready { background: var(--tag-ok-bg); color: var(--tag-ok-text); }
.v5d-pill.pending { background: var(--tag-warn-bg); color: var(--tag-warn-text); }
.v5d-pill.running { background: var(--accent-light); color: var(--accent-ink); }
.v5d-prov {
  font-size: var(--fs-caption);
  color: var(--text-3);
}
.v5d-btn {
  padding: 4px 9px;
  border-radius: 6px;
  font-size: var(--fs-caption);
  color: var(--text-2);
  background: var(--surface);
  border: 1px solid var(--border);
  cursor: pointer;
  white-space: nowrap;
}
.v5d-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
  color: var(--text);
}
.v5d-btn.accent {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 26%, transparent);
  font-weight: 600;
}
.v5d-btn.accent:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}
.v5d-url-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-2);
}
.v5d-url-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--text-2);
  font-size: var(--fs-sub);
  outline: none;
}
.v5d-kpi {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.v5d-kpi-cell {
  background: var(--surface-2);
  border-radius: var(--radius-sm);
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.v5d-kpi-k {
  font-size: var(--fs-caption);
  color: var(--text-3);
}
.v5d-kpi-v {
  font-size: var(--fs-body);
  font-weight: 700;
  color: var(--text);
}
.v5d-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.v5d-card:focus-within {
  border-color: var(--accent);
}
.v5d-card.accent-card {
  background: linear-gradient(180deg, var(--accent-light), var(--surface));
  border-color: color-mix(in srgb, var(--accent) 24%, var(--border));
}
.v5d-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.v5d-card-label {
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--accent-ink);
}
.v5d-source {
  font-size: var(--fs-caption);
  color: var(--text-3);
  background: var(--surface-2);
  padding: 1px 8px;
  border-radius: var(--radius-full);
}
.v5d-source.ai { background: var(--accent-light); color: var(--accent-ink); }
.v5d-source.human { background: var(--tag-ok-bg); color: var(--tag-ok-text); }
.v5d-textarea {
  width: 100%;
  border: none;
  background: transparent;
  resize: vertical;
  min-height: 60px;
  font-family: inherit;
  font-size: var(--fs-body);
  line-height: 1.6;
  color: var(--text);
  outline: none;
}
.v5d-where-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.v5d-where-k {
  font-size: var(--fs-sub);
  color: var(--text-3);
}
.v5d-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.v5d-chip {
  font-size: var(--fs-sub);
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text);
  border: 1px solid var(--border);
}
.v5d-chip.curation {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 24%, transparent);
}
.v5d-empty {
  font-size: var(--fs-caption);
  color: var(--text-3);
}
.v5d-tag-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.v5d-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2.5px 8px;
  border-radius: 6px;
  font-size: var(--fs-sub);
  background: var(--surface-2);
  color: var(--text);
}
.v5d-tag.ai {
  background: var(--accent-light);
  color: var(--accent-ink);
}
.v5d-tag-del {
  border: none;
  background: transparent;
  color: var(--text-3);
  font-size: 13px;
  cursor: pointer;
  line-height: 1;
}
.v5d-tag-del:hover {
  color: var(--danger);
}
.v5d-tag-input {
  width: 126px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px dashed var(--border-strong);
  background: transparent;
  color: var(--text);
  font-size: var(--fs-sub);
  outline: none;
}
.v5d-tag-input:focus {
  border-style: solid;
  border-color: var(--accent);
  background: var(--surface);
}
.v5d-save {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font-size: var(--fs-body);
  font-weight: 600;
  cursor: pointer;
}
.v5d-save:hover {
  background: var(--accent-hover);
}
.ds-pin-btn.on {
  color: var(--accent-ink);
  background: var(--accent-light);
  border-color: var(--accent);
}
</style>
