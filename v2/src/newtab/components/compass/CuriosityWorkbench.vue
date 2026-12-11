<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { showToast } from '@/shared/components/toast'
import { CURIOSITY_STATUS, useCuriosity, type CuriStatus } from '../../stores/curiosity'
import { useCompass } from '../../stores/compass'
import type { CuriosityCard } from '@/shared/models'
import CardPoolTimeline from './CardPoolTimeline.vue'

const { curiosities, setStatus } = useCuriosity()
const { d, wceEvents, refreshWce } = useCompass()
const search = ref('')
const statusFilter = ref<CuriStatus | 'all'>('all')
const viewMode = ref<'list' | 'board' | 'timeline'>('list')
const dragId = ref('')
const overStatus = ref<CuriStatus | ''>('')

const live = computed(() =>
  curiosities.value
    .filter(card => !card.lifecycleArchived)
    .slice()
    .sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((b.createdAt || 0) - (a.createdAt || 0))))

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return live.value
    .filter(card => statusFilter.value === 'all' || card.status === statusFilter.value)
    .filter(card => !query || card.question.toLowerCase().includes(query))
})

const counts = computed(() => {
  const out: Record<string, number> = { all: live.value.length }
  for (const card of live.value) out[card.status] = (out[card.status] || 0) + 1
  return out
})

const boardColumns = computed(() =>
  (Object.keys(CURIOSITY_STATUS) as CuriStatus[]).map(status => ({
    status,
    meta: CURIOSITY_STATUS[status],
    cards: filtered.value
      .filter(card => card.status === status)
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
  })))

function setViewMode(next: 'list' | 'board' | 'timeline'): void {
  viewMode.value = next
  if (next === 'timeline') void refreshWce()
}

function createdLabel(card: CuriosityCard): string {
  const ts = card.createdAt || 0
  if (!ts) return ''
  return new Date(ts).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
}

function openCard(card: CuriosityCard): void {
  /* V4.8.4：一级工作面只发定位事件；调出计次由详情宿主 CuriosityPanel 统一落，
     避免“工作面 + 详情宿主”各记一次导致热度虚高。 */
  emitOpenDrawer({ kind: 'curio', id: card.id })
}

function openCardById(id: string): void {
  const card = live.value.find(row => row.id === id)
  if (card) openCard(card)
}

function onDragStart(event: DragEvent, card: CuriosityCard): void {
  dragId.value = card.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', card.id)
  }
}

function changeStatus(status: CuriStatus): void {
  overStatus.value = ''
  const card = live.value.find(row => row.id === dragId.value)
  dragId.value = ''
  if (!card || card.status === status) return
  setStatus(card.id, status)
  showToast(`已改为${CURIOSITY_STATUS[status].label}`)
}

function toggleStatus(card: CuriosityCard): void {
  const next: CuriStatus = card.status === 'done' ? 'todo' : 'done'
  setStatus(card.id, next)
}

function statusLabel(status: CuriStatus): string {
  return CURIOSITY_STATUS[status].label
}

function resetForFresh(): void {
  search.value = ''
  statusFilter.value = 'all'
  viewMode.value = 'list'
}

defineExpose({
  resetForFresh,
  openDetail: (id: string) => {
    const card = live.value.find(row => row.id === id)
    if (card) openCard(card)
  },
})
</script>

<template>
  <div class="curio-workbench" :class="`is-${viewMode}`">
    <header class="cw-toolbar">
      <label class="cw-search">
        <Icon name="search" :size="13" />
        <input v-model="search" placeholder="搜索好奇心…" aria-label="搜索好奇心">
      </label>
      <select v-model="statusFilter" aria-label="按好奇心状态筛选">
        <option value="all">全部状态（{{ counts.all || 0 }}）</option>
        <option v-for="(meta, key) in CURIOSITY_STATUS" :key="key" :value="key">{{ meta.label }}（{{ counts[key] || 0 }}）</option>
      </select>
      <div class="cw-view-switch" role="group" aria-label="好奇心视图">
        <button type="button" :class="{ on: viewMode === 'list' }" :aria-pressed="viewMode === 'list'" @click="setViewMode('list')">列表</button>
        <button type="button" :class="{ on: viewMode === 'board' }" :aria-pressed="viewMode === 'board'" @click="setViewMode('board')">看板</button>
        <button type="button" :class="{ on: viewMode === 'timeline' }" :aria-pressed="viewMode === 'timeline'" @click="setViewMode('timeline')">时间线</button>
      </div>
    </header>

    <EmptyState v-if="!filtered.length" size="section" icon="bulb" title="没有匹配的好奇心"
      hint="调整状态或搜索条件后再看；旧卡片的计划日期仍保留在数据里，但不再展示或继续排期。" />

    <section v-else-if="viewMode === 'list'" class="cw-list" aria-label="好奇心列表">
      <article
        v-for="card in filtered"
        :key="card.id"
        class="cw-list-item"
        role="button"
        tabindex="0"
        :title="card.question"
        @click="openCard(card)"
        @keydown.enter.prevent="openCard(card)"
        @keydown.space.prevent="openCard(card)"
      >
        <button
          class="cw-check"
          :class="{ done: card.status === 'done' }"
          type="button"
          :aria-label="card.status === 'done' ? '恢复待探索' : '标记已求证'"
          @click.stop="toggleStatus(card)"
        >
          <Icon v-if="card.status === 'done'" name="check" :size="9" />
        </button>
        <span class="cw-copy">
          <b><Icon v-if="card.pinned" name="pin" :size="10" />{{ card.question }}</b>
          <small>
            <span class="cw-status" :class="'is-' + card.status">{{ statusLabel(card.status) }}</span>
            <span v-if="createdLabel(card)" class="cw-created">采集 {{ createdLabel(card) }}</span>
          </small>
        </span>
        <Icon name="arrowright" :size="13" class="cw-go" />
      </article>
    </section>

    <section v-else-if="viewMode === 'board'" class="cw-board" aria-label="好奇心看板">
      <section
        v-for="column in boardColumns"
        :key="column.status"
        class="cw-board-col"
        :class="['is-' + column.status, { over: overStatus === column.status }]"
        @dragover.prevent
        @dragenter.prevent="overStatus = column.status"
        @dragleave.self="overStatus = ''"
        @drop.prevent="changeStatus(column.status)"
      >
        <header>
          <span class="cw-dot" />
          <b>{{ column.meta.label }}</b>
          <em>{{ column.cards.length }}</em>
        </header>
        <div class="cw-board-list">
          <article
            v-for="card in column.cards"
            :key="card.id"
            class="cw-board-card"
            draggable="true"
            role="button"
            tabindex="0"
            @dragstart="onDragStart($event, card)"
            @dragend="dragId = ''; overStatus = ''"
            @click="openCard(card)"
            @keydown.enter.prevent="openCard(card)"
            @keydown.space.prevent="openCard(card)"
          >
            <div class="cw-board-title">
              <Icon v-if="card.pinned" name="pin" :size="11" />
              {{ card.question }}
            </div>
            <footer>
              <span v-if="createdLabel(card)">采集 {{ createdLabel(card) }}</span>
            </footer>
          </article>
          <div v-if="!column.cards.length" class="cw-board-empty">拖入卡片改变状态</div>
        </div>
      </section>
    </section>

    <CardPoolTimeline
      v-else
      kind="curiosity"
      :events="wceEvents"
      :data="d"
      :cards="filtered"
      @select="openCardById"
    />
  </div>
</template>

<style scoped>
.curio-workbench { display: flex; min-width: 0; flex-direction: column; gap: var(--sp-3); padding: 12px 16px 16px; }
.cw-toolbar { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; padding: var(--sp-2); border: 1px solid var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-subtle); }
.cw-search { display: flex; flex: 1; min-width: 200px; align-items: center; gap: 6px; padding: 0 9px; border: 1px solid var(--work-border); border-radius: var(--radius-sm); background: var(--work-surface-panel); color: var(--text-3); }
.cw-search:focus-within { border-color: var(--accent); box-shadow: var(--focus-ring); }
.cw-search input { flex: 1; min-width: 0; min-height: 31px; border: 0; outline: 0; background: transparent; color: var(--text); font: inherit; font-size: var(--fs-caption); }
.cw-toolbar select { min-height: 31px; padding: 4px 8px; border: 1px solid var(--work-border); border-radius: var(--radius-sm); background: var(--work-surface-panel); color: var(--text-2); font: inherit; font-size: var(--fs-caption); }
.cw-toolbar select:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
.cw-view-switch { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--work-border); border-radius: var(--radius-sm); background: var(--work-surface-panel); }
.cw-view-switch button { min-height: 25px; padding: 0 10px; border: 0; border-radius: 5px; background: transparent; color: var(--text-3); font: inherit; font-size: var(--fs-micro); font-weight: 600; cursor: pointer; }
.cw-view-switch button:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.cw-view-switch button.on { background: var(--accent-light); color: var(--accent-ink); }
.cw-list { display: flex; min-width: 0; flex-direction: column; gap: 5px; }
.cw-list-item { display: grid; min-width: 0; grid-template-columns: 18px minmax(0, 1fr) 16px; align-items: center; gap: 9px; overflow: hidden; min-height: 54px; padding: 9px 11px; border: 1px solid var(--work-border); border-radius: var(--radius-md); background: var(--work-surface-panel); cursor: pointer; transition: border-color var(--dur-fast), background var(--dur-fast); }
.cw-list-item:hover { border-color: var(--work-border-strong); background: var(--work-surface-subtle); }
.cw-list-item:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
.cw-check { display: inline-grid; width: 17px; height: 17px; place-items: center; padding: 0; border: 1.5px solid var(--border-strong); border-radius: 5px; background: var(--work-surface-panel); color: var(--on-accent); cursor: pointer; }
.cw-check:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.cw-check.done { border-color: var(--success); background: var(--success); }
.cw-copy { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
.cw-copy b { display: flex; gap: 4px; overflow: hidden; color: var(--text); font-size: var(--fs-sub); line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.cw-copy b :deep(svg) { flex: none; margin-top: 3px; color: var(--accent); }
.cw-copy small { display: flex; align-items: center; gap: 6px; color: var(--text-3); font-size: var(--fs-micro); }
.cw-status { padding: 1px 6px; border-radius: 99px; background: var(--surface-2); }
.cw-status.is-doing { background: var(--accent-light); color: var(--accent-ink); }
.cw-status.is-done { background: var(--success-bg-soft); color: var(--success); }
.cw-created { color: var(--text-3); }
.cw-go { color: var(--text-4); }
.cw-board { display: grid; grid-template-columns: repeat(4, minmax(190px, 1fr)); gap: 9px; min-height: 480px; overflow-x: auto; }
.cw-board-col { display: flex; min-height: 480px; flex-direction: column; overflow: hidden; border: 1px solid var(--work-border); border-radius: var(--work-panel-radius); background: var(--work-surface-panel); }
.cw-board-col.over { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.cw-board-col > header { display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--work-border); }
.cw-dot { width: 8px; height: 8px; border-radius: 99px; background: var(--text-3); }
.cw-board-col.is-doing .cw-dot { background: var(--accent); }
.cw-board-col.is-done .cw-dot { background: var(--success); }
.cw-board-col header b { flex: 1; color: var(--text); font-size: var(--fs-caption); }
.cw-board-col header em { color: var(--text-3); font-size: var(--fs-micro); font-style: normal; }
.cw-board-list { display: flex; flex: 1; min-height: 0; flex-direction: column; gap: 6px; overflow: auto; padding: var(--sp-2); }
.cw-board-card { min-width: 0; overflow: hidden; padding: 9px; border: 1px solid var(--work-border); border-radius: var(--radius-md); background: var(--work-surface-subtle); cursor: pointer; }
.cw-board-card:hover { background: var(--work-surface-panel); box-shadow: var(--shadow-sm); }
.cw-board-card:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
.cw-board-title { display: flex; gap: 4px; color: var(--text); font-size: var(--fs-sub); font-weight: 600; line-height: 1.5; }
.cw-board-title :deep(svg) { flex: none; margin-top: 3px; color: var(--accent); }
.cw-board-card footer { margin-top: 7px; color: var(--text-3); font-size: var(--fs-micro); }
.cw-board-empty { display: grid; min-height: 80px; place-items: center; border: 1px dashed var(--work-border); border-radius: var(--work-card-radius); color: var(--text-4); font-size: var(--fs-caption); }
@media (max-width: 900px) {
  .cw-board { grid-template-columns: repeat(2, minmax(190px, 1fr)); }
}
</style>
