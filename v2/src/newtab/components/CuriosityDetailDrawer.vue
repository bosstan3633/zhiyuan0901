<script setup lang="ts">
/**
 * 知源调度台 V5.1.1 · 重构版好奇心卡详情抽屉
 *
 * 围绕 V5 架构「采集 → 求证沉淀 → 转化为资源卡/策展台」重新设计：
 * - 顶部：四态胶囊一键流转（待探索 / 探索中 / 已求证 / 暂搁置）+ 置顶
 * - 核心区：问题与思考正文清爽大编辑框
 * - 标签与来源：胶囊式增删标签 + 可点击直达的来源链接与标题
 * - 求证支持资源：展示并挂载已有资源卡（写入 curioSupportLinks，不动资源卡本体）
 * - 一键转化出口：转为资源卡，或一步挂载到指定策展台节点
 * - 附件与凭证：复用 AssetManager + 时间信息 + 二次确认删除 / 保存
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
import Icon from '@/shared/components/Icon.vue'
import AssetManager from '@/shared/components/AssetManager.vue'
import ArmDeleteButton from '@/shared/components/ArmDeleteButton.vue'
import { showToast } from '@/shared/components/toast'
import { consumePendingDrawer, emitOpenDrawer, onOpenDrawer } from '@/shared/utils/bus'
import { useAppStore } from '../stores/app'
import { CURIOSITY_STATUS, useCuriosity, type CuriStatus } from '../stores/curiosity'
import { addCurioSupportLink, removeCurioSupportLink } from '@/shared/utils/supportLinks'
import { isHubWs, projectCardToBoard } from '@/shared/storage/hub'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import type { AssetMeta, CurioSupportLink, CuriosityCard, ResourceCard } from '@/shared/models'

const store = useAppStore()
const { curiosities, update, setStatus, remove } = useCuriosity()

const d = computed(() => store.data!)
const activeId = ref<string | null>(null)
const detailItem = computed<CuriosityCard | null>(() => {
  if (!activeId.value) return null
  return curiosities.value.find(c => c.id === activeId.value) || null
})

// 编辑草稿
const draftQuestion = ref('')
const draftSourceTitle = ref('')
const draftSourceUrl = ref('')
const draftTags = ref<string[]>([])
const newTagInput = ref('')

// 挂载支持资源
const supportPickerOpen = ref(false)
const supportQuery = ref('')

// 一键转化到资源卡 / 策展台
const convertOpen = ref(false)
const selectedWsId = ref('')
const selectedNodeId = ref('')

const statusList = Object.entries(CURIOSITY_STATUS) as [CuriStatus, { label: string; icon: string; cls: string }][]

function hydrateDraft(card: CuriosityCard): void {
  draftQuestion.value = card.question || ''
  draftSourceTitle.value = card.sourceTitle || ''
  draftSourceUrl.value = card.sourceUrl || ''
  draftTags.value = Array.isArray(card.tags) ? [...card.tags] : []
  newTagInput.value = ''
}

function openById(id: string): void {
  const card = curiosities.value.find(c => c.id === id)
  if (!card) return
  activeId.value = card.id
  hydrateDraft(card)
}

function closeDetail(): void {
  activeId.value = null
  supportPickerOpen.value = false
  convertOpen.value = false
}

function saveDetail(): void {
  const item = detailItem.value
  if (!item) return
  const q = draftQuestion.value.trim()
  if (!q) {
    showToast('问题正文不能为空')
    return
  }
  update(item.id, {
    question: q,
    sourceTitle: draftSourceTitle.value.trim() || undefined,
    sourceUrl: draftSourceUrl.value.trim() || undefined,
    tags: [...draftTags.value],
  })
  showToast('已保存好奇心卡')
  closeDetail()
}

function onStatusPick(st: CuriStatus): void {
  const item = detailItem.value
  if (!item || item.status === st) return
  setStatus(item.id, st)
  showToast(`状态已更新为「${CURIOSITY_STATUS[st].label}」`)
}

function togglePin(): void {
  const item = detailItem.value
  if (!item) return
  update(item.id, { pinned: !item.pinned })
  showToast(item.pinned ? '已置顶' : '已取消置顶')
}

function addTag(): void {
  const clean = newTagInput.value.trim().replace(/^#/, '')
  if (!clean) return
  if (!draftTags.value.includes(clean)) {
    draftTags.value.push(clean)
  }
  newTagInput.value = ''
}

function removeTag(tag: string): void {
  draftTags.value = draftTags.value.filter(t => t !== tag)
}

function openSourceLink(): void {
  const u = draftSourceUrl.value.trim()
  if (!u) return
  window.open(u, '_blank', 'noopener,noreferrer')
}

function onAssetsChange(next: AssetMeta[] | undefined): void {
  const item = detailItem.value
  if (!item) return
  update(item.id, { assets: next })
}

function onDeleteConfirm(): void {
  const item = detailItem.value
  if (!item) return
  remove(item.id)
  showToast('已移入回收站')
  closeDetail()
}

// 支持资源
const curioSupportRows = computed(() => {
  const item = detailItem.value
  if (!item || !store.data) return [] as { link: CurioSupportLink; resource: ResourceCard }[]
  return (d.value.curioSupportLinks || [])
    .filter(l => l.curioId === item.id)
    .map(link => ({
      link,
      resource: (d.value.resources || []).find(r => r.id === link.resourceId && !r.deletedAt),
    }))
    .filter((x): x is { link: CurioSupportLink; resource: ResourceCard } => !!x.resource)
})

const supportCandidates = computed(() => {
  const item = detailItem.value
  if (!item || !store.data) return [] as ResourceCard[]
  const linked = new Set((d.value.curioSupportLinks || []).filter(l => l.curioId === item.id).map(l => l.resourceId))
  const q = supportQuery.value.trim().toLowerCase()
  return (d.value.resources || [])
    .filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis && !linked.has(r.id))
    .filter(r => !q || r.title.toLowerCase().includes(q) || (r.tags || []).some(t => t.toLowerCase().includes(q)))
    .slice(0, 50)
})

function addSupport(r: ResourceCard): void {
  const item = detailItem.value
  if (!item) return
  const res = addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: 'manual' })
  if (res.dup) {
    showToast('这张资源已挂载')
    return
  }
  store.persist()
  showToast(`已挂载「${r.title.slice(0, 18)}」`)
}

function removeSupport(linkId: string): void {
  if (!removeCurioSupportLink(d.value, linkId)) return
  store.persist()
  showToast('已解除支持资源关联')
}

// 转化出口
const workspaces = computed(() => (store.data?.workspaces || []).filter(w => !w.hidden && !isHubWs(w)))
const targetNodes = computed(() => {
  if (!store.data || !selectedWsId.value) return []
  return (store.data.categories || []).filter(c => c.workspaceId === selectedWsId.value && !c.deletedAt)
})

function openConvert(): void {
  selectedWsId.value = workspaces.value[0]?.id || ''
  selectedNodeId.value = ''
  convertOpen.value = true
}

function runConvert(linkToCuration: boolean): void {
  const item = detailItem.value
  if (!item || !store.data) return
  const q = draftQuestion.value.trim() || item.question
  const hubWs = d.value.workspaces.find(w => isHubWs(w)) || d.value.workspaces[0]
  const hubCat = hubWs ? d.value.categories.find(c => c.workspaceId === hubWs.id) : d.value.categories[0]
  const firstLine = q.split('\n')[0]?.trim() || '未命名灵感'
  const title = firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine
  const now = Date.now()
  const newRes: ResourceCard = {
    id: `res_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'resource',
    workspaceId: hubWs?.id || 'zy-curation',
    categoryId: hubCat?.id || '',
    title,
    description: q,
    tags: [...draftTags.value],
    link: draftSourceUrl.value.trim() || '',
    linkType: 'url',
    pinned: false,
    customFields: {},
    assets: item.assets ? JSON.parse(JSON.stringify(item.assets)) : undefined,
    createdAt: now,
    updatedAt: now,
    callCount: 0,
  }
  d.value.resources.unshift(newRes)
  let linkedDesc = ''
  if (linkToCuration && selectedWsId.value) {
    projectCardToBoard(d.value, newRes.id, selectedWsId.value, selectedNodeId.value || undefined)
    const ws = d.value.workspaces.find(w => w.id === selectedWsId.value)
    linkedDesc = `，并挂载到策展台「${ws ? wsDisplayNameOf(ws) : '目标专题'}」`
  }
  if (item.status !== 'done') setStatus(item.id, 'done')
  else store.persist()
  convertOpen.value = false
  showToast(`已转化为资源卡${linkedDesc}`, {
    label: '查看资源卡',
    cb: () => emitOpenDrawer({ kind: 'res', id: newRes.id }),
  })
}

let unsub: (() => void) | null = null
onMounted(() => {
  unsub = onOpenDrawer((p) => {
    if (p.kind === 'curio') openById(p.id)
  })
  const pending = consumePendingDrawer('curio')
  if (pending) openById(pending.id)
})
onUnmounted(() => {
  if (unsub) unsub()
})
</script>

<template>
  <Drawer :open="!!detailItem" width="560px" @close="closeDetail">
    <template #title>
      <div class="cd-head-title">
        <span class="cd-kicker"><Icon name="bulb" :size="13" /> 好奇心卡</span>
        <span class="cd-title-text">{{ detailItem?.question.split('\n')[0] || '好奇心详情' }}</span>
      </div>
    </template>

    <div v-if="detailItem" class="cd-body">
      <!-- 顶部状态流转与置顶 -->
      <section class="cd-status-bar" aria-label="状态流转">
        <div class="cd-status-pills">
          <button
            v-for="[stKey, stMeta] in statusList"
            :key="stKey"
            type="button"
            class="cd-st-btn"
            :class="{ active: detailItem.status === stKey }"
            @click="onStatusPick(stKey)"
          >
            <span>{{ stMeta.icon }}</span>
            <span>{{ stMeta.label }}</span>
          </button>
        </div>
        <button
          type="button"
          class="cd-pin-btn"
          :class="{ active: detailItem.pinned }"
          :title="detailItem.pinned ? '取消置顶' : '置顶此好奇心'"
          @click="togglePin"
        >
          {{ detailItem.pinned ? '★ 已置顶' : '☆ 置顶' }}
        </button>
      </section>

      <!-- 核心问题与思考正文 -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>问题与思考</strong>
          <span>支持多行记录，沉淀过程中的关键追问与结论</span>
        </div>
        <textarea
          v-model="draftQuestion"
          class="cd-textarea"
          rows="6"
          placeholder="写下你的核心问题、观察或求证笔记…"
          @keydown.meta.enter.prevent="saveDetail"
          @keydown.ctrl.enter.prevent="saveDetail"
        />
      </section>

      <!-- 标签管理 -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>标签</strong>
          <span>回车添加，便于检索与分类沉淀</span>
        </div>
        <div class="cd-tags-wrap">
          <span v-for="t in draftTags" :key="t" class="cd-tag-chip">
            #{{ t }}
            <button type="button" class="cd-tag-x" aria-label="移除标签" @click="removeTag(t)">×</button>
          </span>
          <input
            v-model="newTagInput"
            type="text"
            class="cd-tag-input"
            placeholder="输入标签后回车…"
            @keydown.enter.prevent="addTag"
          />
        </div>
      </section>

      <!-- 来源信息 -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>灵感来源</strong>
          <button v-if="draftSourceUrl.trim()" type="button" class="cd-link-open" @click="openSourceLink">
            <Icon name="external" :size="12" /> 打开原网页
          </button>
        </div>
        <div class="cd-source-grid">
          <input v-model="draftSourceTitle" type="text" class="cd-input" placeholder="来源页面标题（可选）" />
          <input v-model="draftSourceUrl" type="text" class="cd-input" placeholder="https://…（可选）" />
        </div>
      </section>

      <!-- 支持资源求证区 -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>支持资源（{{ curioSupportRows.length }}）</strong>
          <button type="button" class="cd-action-link" @click="supportPickerOpen = true">
            ＋ 挂载资源卡
          </button>
        </div>
        <ul v-if="curioSupportRows.length" class="cd-support-list">
          <li v-for="row in curioSupportRows" :key="row.link.id" class="cd-support-item">
            <button
              type="button"
              class="cd-support-title"
              @click="emitOpenDrawer({ kind: 'res', id: row.resource.id })"
            >
              {{ row.resource.title }}
            </button>
            <button type="button" class="cd-support-del" @click="removeSupport(row.link.id)">移除</button>
          </li>
        </ul>
        <p v-else class="cd-empty">暂未挂载支持资源，点击右上角从资源池挑选关联卡用于求证。</p>
      </section>

      <!-- 沉淀与转化出口 -->
      <section class="cd-section cd-convert-card">
        <div class="cd-sec-head">
          <strong>沉淀与转化</strong>
          <span>把成熟的好奇心转化为可复用的资源卡或策展台节点</span>
        </div>
        <div class="cd-convert-ops">
          <button type="button" class="cd-btn" @click="runConvert(false)">一键转为资源卡</button>
          <button type="button" class="cd-btn accent" @click="openConvert">转资源卡并入策展台…</button>
        </div>
      </section>

      <!-- 附件与时间凭证 -->
      <section class="cd-section">
        <details class="cd-details">
          <summary>
            <span>附件与时间凭证</span>
            <span class="cd-time-meta">
              捕获 {{ new Date(detailItem.createdAt || Date.now()).toLocaleDateString('zh-CN') }}
              <template v-if="detailItem.assets?.length"> · {{ detailItem.assets.length }} 个附件</template>
            </span>
          </summary>
          <div class="cd-details-inner">
            <AssetManager :model-value="detailItem.assets" :owner-id="detailItem.id" @update:model-value="onAssetsChange" />
          </div>
        </details>
      </section>
    </div>

    <template #footer>
      <ArmDeleteButton @confirm="onDeleteConfirm" />
      <div class="cd-foot-right">
        <button type="button" class="cd-btn" @click="closeDetail">取消</button>
        <button type="button" class="cd-btn primary" @click="saveDetail">
          <Icon name="check" :size="13" /> 保存
        </button>
      </div>
    </template>
  </Drawer>

  <!-- 挂载支持资源弹窗 -->
  <Modal :open="supportPickerOpen" width="min(520px, 92vw)" @close="supportPickerOpen = false">
    <template #title><Icon name="link" :size="14" /> 从资源池挂载支持资源</template>
    <div class="cd-modal-body">
      <input v-model="supportQuery" type="text" class="cd-input" placeholder="搜索资源卡标题或标签…" />
      <ul v-if="supportCandidates.length" class="cd-pick-list">
        <li v-for="r in supportCandidates" :key="r.id">
          <button type="button" class="cd-pick-btn" @click="addSupport(r)">
            <span class="cd-pick-title">{{ r.title }}</span>
            <span class="cd-pick-add">挂载</span>
          </button>
        </li>
      </ul>
      <p v-else class="cd-empty">没有匹配的可挂载资源卡。</p>
    </div>
  </Modal>

  <!-- 转化并关联策展台弹窗 -->
  <Modal :open="convertOpen" width="min(480px, 92vw)" @close="convertOpen = false">
    <template #title><Icon name="spark" :size="14" /> 转化并挂载到策展台</template>
    <div class="cd-modal-body">
      <label class="cd-label">选择目标策展台</label>
      <select v-model="selectedWsId" class="cd-input">
        <option value="">不关联策展台（仅转为资源卡）</option>
        <option v-for="ws in workspaces" :key="ws.id" :value="ws.id">{{ wsDisplayNameOf(ws) }}</option>
      </select>
      <select v-if="selectedWsId && targetNodes.length" v-model="selectedNodeId" class="cd-input">
        <option value="">默认挂载到该台根节点</option>
        <option v-for="n in targetNodes" :key="n.id" :value="n.id">{{ n.name || '未命名节点' }}</option>
      </select>
      <div class="cd-foot-right" style="margin-top: 8px;">
        <button type="button" class="cd-btn" @click="convertOpen = false">取消</button>
        <button type="button" class="cd-btn primary" :disabled="!selectedWsId" @click="runConvert(true)">
          确认转化并挂载
        </button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.cd-head-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cd-kicker {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: 11.5px;
  font-weight: 600;
  flex-shrink: 0;
}
.cd-title-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.cd-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.cd-status-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cd-st-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.14s;
}
.cd-st-btn:hover {
  border-color: var(--accent);
  color: var(--text);
}
.cd-st-btn.active {
  background: var(--accent-light);
  border-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-pin-btn {
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.cd-pin-btn.active {
  background: var(--accent-light);
  border-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-section {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cd-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cd-sec-head strong {
  font-size: 13px;
  color: var(--text);
}
.cd-sec-head span {
  font-size: 11.5px;
  color: var(--text-3);
}
.cd-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  line-height: 1.65;
  resize: vertical;
}
.cd-textarea:focus,
.cd-input:focus {
  outline: none;
  border-color: var(--accent);
}
.cd-tags-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.cd-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--text-2);
}
.cd-tag-x {
  border: 0;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  padding: 0 2px;
  font-size: 13px;
}
.cd-tag-x:hover {
  color: var(--text);
}
.cd-tag-input {
  flex: 1;
  min-width: 120px;
  height: 28px;
  padding: 0 8px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
}
.cd-tag-input:focus {
  outline: none;
  border-style: solid;
  border-color: var(--accent);
}
.cd-source-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cd-input {
  width: 100%;
  box-sizing: border-box;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}
.cd-link-open,
.cd-action-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.cd-support-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cd-support-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
}
.cd-support-title {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-support-title:hover {
  color: var(--accent-ink);
}
.cd-support-del {
  border: 0;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.cd-support-del:hover {
  color: var(--danger, #e5484d);
}
.cd-empty {
  margin: 0;
  font-size: 12px;
  color: var(--text-3);
}
.cd-convert-card {
  background: color-mix(in srgb, var(--accent-light) 45%, var(--surface-2));
  border-color: color-mix(in srgb, var(--accent) 30%, var(--border));
}
.cd-convert-ops {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.cd-details summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.cd-time-meta {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--text-3);
}
.cd-details-inner {
  margin-top: 10px;
}
.cd-foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cd-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  cursor: pointer;
}
.cd-btn.accent {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.cd-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cd-modal-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cd-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.cd-pick-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 300px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cd-pick-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  text-align: left;
  cursor: pointer;
}
.cd-pick-btn:hover {
  border-color: var(--accent);
  background: var(--accent-light);
}
.cd-pick-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-pick-add {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-ink);
  flex-shrink: 0;
}
</style>
