<script setup lang="ts">
/**
 * 知源调度台 V5.1 · 好奇心一级工作台
 *
 * 承接好奇心卡的日常采集、管理、沉淀、AI 赋能与转化：
 * - 快捷采集新好奇心（支持状态选择与标签）
 * - 复用 CuriosityWorkbench（列表 / 看板 / 时间轴，支持拖拽推进状态）
 * - 一键转化：将已沉淀的好奇心转化为「资源卡」或关联为「策展台」节点资源
 */
defineOptions({ name: 'CuriosityHubView' })

import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import Modal from '@/shared/components/Modal.vue'
import { showToast } from '@/shared/components/toast'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { useAppStore } from '../stores/app'
import { CURIOSITY_STATUS, useCuriosity, type CuriStatus } from '../stores/curiosity'
import { isHubWs, projectCardToBoard } from '@/shared/storage/hub'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import CuriosityWorkbench from '../components/compass/CuriosityWorkbench.vue'
import type { CuriosityCard, ResourceCard } from '@/shared/models'

const store = useAppStore()
const { curiosities, add: addCuriosity, update: updateCuriosity, setStatus } = useCuriosity()

const quickText = ref('')
const quickTags = ref('')
const convertOpen = ref(false)
const convertTarget = ref<CuriosityCard | null>(null)
const selectedWsId = ref('')
const selectedNodeId = ref('')

const liveCurios = computed(() =>
  curiosities.value
    .filter(c => !c.lifecycleArchived)
    .slice()
    .sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)))
)

const statusCounts = computed(() => {
  const out: Record<CuriStatus, number> = { todo: 0, doing: 0, done: 0, shelf: 0 }
  for (const c of liveCurios.value) {
    if (c.status in out) out[c.status] += 1
  }
  return out
})

const workspaces = computed(() => (store.data?.workspaces || []).filter(w => !w.hidden && !isHubWs(w)))

const targetNodes = computed(() => {
  if (!store.data || !selectedWsId.value) return []
  return (store.data.categories || []).filter(c => c.workspaceId === selectedWsId.value && !c.deletedAt)
})

function quickAdd(): void {
  const q = quickText.value.trim()
  if (!q) {
    showToast('先输入一个问题、灵感或待求证的念头')
    return
  }
  const tags = quickTags.value
    .split(/[,，\s]+/)
    .map(s => s.trim().replace(/^#/, ''))
    .filter(Boolean)
  const created = addCuriosity(q)
  if (created && tags.length) {
    updateCuriosity(created.id, { tags })
  }
  quickText.value = ''
  quickTags.value = ''
  showToast('已记入好奇心池')
}

function openConvertModal(card: CuriosityCard): void {
  convertTarget.value = card
  selectedWsId.value = workspaces.value[0]?.id || ''
  selectedNodeId.value = ''
  convertOpen.value = true
}

function convertToResource(card: CuriosityCard, linkToCuration = false): void {
  const d = store.data
  if (!d) return
  const hubWs = d.workspaces.find(w => isHubWs(w)) || d.workspaces[0]
  const hubCat = hubWs ? d.categories.find(c => c.workspaceId === hubWs.id) : d.categories[0]
  const firstLine = card.question.split('\n')[0]?.trim() || '未命名灵感'
  const title = firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine
  const now = Date.now()
  const newRes: ResourceCard = {
    id: `res_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'resource',
    workspaceId: hubWs?.id || 'zy-curation',
    categoryId: hubCat?.id || '',
    title,
    description: card.question,
    tags: Array.isArray(card.tags) ? [...card.tags] : [],
    link: card.sourceUrl || '',
    linkType: 'url',
    pinned: false,
    customFields: {},
    assets: card.assets ? JSON.parse(JSON.stringify(card.assets)) : undefined,
    createdAt: now,
    updatedAt: now,
    callCount: 0,
  }
  d.resources.unshift(newRes)

  let linkedDesc = ''
  if (linkToCuration && selectedWsId.value) {
    projectCardToBoard(d, newRes.id, selectedWsId.value, selectedNodeId.value || undefined)
    const ws = d.workspaces.find(w => w.id === selectedWsId.value)
    linkedDesc = `，并已关联到策展台「${ws ? wsDisplayNameOf(ws) : '目标专题'}」`
  }

  // 标记为已求证/已沉淀，保留原好奇心卡不丢失，方便回溯
  if (card.status !== 'done') {
    setStatus(card.id, 'done')
  } else {
    store.persist()
  }
  convertOpen.value = false
  showToast(`已转化为资源卡${linkedDesc}`, {
    label: '查看资源卡',
    cb: () => emitOpenDrawer({ kind: 'res', id: newRes.id }),
  })
}
</script>

<template>
  <div class="ch-page">
    <header class="ch-header">
      <div class="ch-head-left">
        <span class="ch-kicker"><Icon name="spark" :size="13" /> 好奇心工作台</span>
        <h1 class="ch-title">采集 · 沉淀 · 转化</h1>
        <p class="ch-sub">捕捉尚未成形的问题与灵感，在池内持续求证沉淀，成熟后一键转化为资源卡或关联进策展台。</p>
      </div>
      <div class="ch-stats">
        <div class="ch-stat">
          <strong>{{ liveCurios.length }}</strong>
          <span>在池好奇心</span>
        </div>
        <div class="ch-stat">
          <strong>{{ statusCounts.todo }}</strong>
          <span>{{ CURIOSITY_STATUS.todo.label }}</span>
        </div>
        <div class="ch-stat">
          <strong>{{ statusCounts.doing }}</strong>
          <span>{{ CURIOSITY_STATUS.doing.label }}</span>
        </div>
        <div class="ch-stat settled">
          <strong>{{ statusCounts.done }}</strong>
          <span>{{ CURIOSITY_STATUS.done.label }}</span>
        </div>
      </div>
    </header>

    <!-- 快捷采集栏 -->
    <section class="ch-capture-bar" aria-label="快速记录好奇心">
      <input
        v-model="quickText"
        class="ch-input"
        type="text"
        placeholder="记下一个问题、直觉或待验证的线索…（回车即入池）"
        @keydown.enter.prevent="quickAdd"
      />
      <input
        v-model="quickTags"
        class="ch-tags-input"
        type="text"
        placeholder="标签（空格或逗号分隔，可选）"
        @keydown.enter.prevent="quickAdd"
      />
      <button type="button" class="ch-add-btn" @click="quickAdd">
        <Icon name="plus" :size="14" /> 记入池中
      </button>
    </section>

    <!-- 可转化快捷带（展示已沉淀/探索中条目，一键转资源卡或入策展台） -->
    <section v-if="liveCurios.length" class="ch-convert-strip" aria-label="沉淀与转化">
      <div class="ch-strip-head">
        <strong>快速转化出口</strong>
        <span>点击任意条目可直接将其转化为资源卡，或一步挂载到指定策展台节点</span>
      </div>
      <div class="ch-strip-list">
        <button
          v-for="item in liveCurios.slice(0, 6)"
          :key="item.id"
          type="button"
          class="ch-strip-chip"
          :class="`st-${item.status}`"
          @click="openConvertModal(item)"
        >
          <span class="ch-strip-dot" />
          <span class="ch-strip-q">{{ item.question.split('\n')[0] }}</span>
          <span class="ch-strip-act">转化 ›</span>
        </button>
      </div>
    </section>

    <!-- 好奇心工作台主体（列表 / 看板 / 时间轴） -->
    <section class="ch-main">
      <CuriosityWorkbench />
    </section>

    <!-- 好奇心转化弹窗 -->
    <Modal :open="convertOpen" title="转化好奇心卡" width="min(520px, 92vw)" @close="convertOpen = false">
      <template #title><Icon name="spark" :size="15" /> 沉淀与转化</template>
      <div v-if="convertTarget" class="ch-conv-body">
        <div class="ch-conv-preview">{{ convertTarget.question }}</div>
        <div class="ch-conv-group">
          <label class="ch-conv-label">可选：同时关联到策展台节点</label>
          <select v-model="selectedWsId" class="ch-select">
            <option value="">不关联策展台（仅转为资源卡）</option>
            <option v-for="ws in workspaces" :key="ws.id" :value="ws.id">
              {{ wsDisplayNameOf(ws) }}
            </option>
          </select>
          <select v-if="selectedWsId && targetNodes.length" v-model="selectedNodeId" class="ch-select">
            <option value="">默认挂载到该台根节点</option>
            <option v-for="n in targetNodes" :key="n.id" :value="n.id">
              {{ n.name || '未命名节点' }}
            </option>
          </select>
        </div>
        <div class="ch-conv-actions">
          <button type="button" class="ch-btn" @click="convertTarget && convertToResource(convertTarget, false)">
            仅转为资源卡
          </button>
          <button
            type="button"
            class="ch-btn primary"
            :disabled="!selectedWsId"
            @click="convertTarget && convertToResource(convertTarget, true)"
          >
            转资源卡并入策展台
          </button>
        </div>
      </div>
    </Modal>
  </div>
</template>

<style scoped>
.ch-page {
  width: min(1440px, 100%);
  margin: 0 auto;
  padding: 20px 24px 36px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ch-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}
.ch-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--accent-light);
  padding: 3px 9px;
  border-radius: 999px;
  margin-bottom: 8px;
}
.ch-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.02em;
}
.ch-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--text-3);
}
.ch-stats {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.ch-stat {
  min-width: 86px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: var(--surface);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ch-stat strong {
  font-size: 19px;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.ch-stat.settled strong {
  color: var(--accent-ink);
}
.ch-stat span {
  font-size: 11.5px;
  color: var(--text-3);
}
.ch-capture-bar {
  display: flex;
  gap: 10px;
  padding: 12px;
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--border);
}
.ch-input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
}
.ch-tags-input {
  width: 220px;
  height: 38px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}
.ch-input:focus,
.ch-tags-input:focus {
  outline: none;
  border-color: var(--accent);
}
.ch-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 38px;
  padding: 0 16px;
  border-radius: var(--radius-sm);
  border: 0;
  background: var(--accent);
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.ch-add-btn:hover {
  filter: brightness(1.06);
}
.ch-convert-strip {
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ch-strip-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}
.ch-strip-head strong {
  font-size: 13px;
  color: var(--text);
}
.ch-strip-head span {
  font-size: 12px;
  color: var(--text-3);
}
.ch-strip-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 8px;
}
.ch-strip-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s;
}
.ch-strip-chip:hover {
  border-color: var(--accent);
  background: var(--accent-light);
}
.ch-strip-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-3);
  flex-shrink: 0;
}
.ch-strip-chip.st-settled .ch-strip-dot {
  background: var(--accent);
}
.ch-strip-q {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ch-strip-act {
  font-size: 11.5px;
  color: var(--accent-ink);
  font-weight: 600;
  flex-shrink: 0;
}
.ch-main {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px;
}
.ch-conv-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ch-conv-preview {
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 13.5px;
  color: var(--text);
  line-height: 1.55;
  max-height: 140px;
  overflow: auto;
  white-space: pre-wrap;
}
.ch-conv-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ch-conv-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.ch-select {
  height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}
.ch-conv-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.ch-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.ch-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.ch-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
@media (max-width: 780px) {
  .ch-capture-bar { flex-direction: column; }
  .ch-tags-input { width: 100%; }
}
</style>
