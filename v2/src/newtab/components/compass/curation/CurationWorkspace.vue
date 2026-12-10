<script setup lang="ts">
/**
 * V4.8.4（E）：方向台第三视图「策展模式」的可嵌入工作区。
 *
 * 与项目塔 / 项目全景同页切换，不再独立成二级页：
 * - 只做投影：target/goal 筛选由宿主方向台持有，切走再切回不丢；
 * - 树状 / 金字塔共用 buildCurationTree 同一棵树；
 * - 任务节点交给 TaskDetailDrawer（完整详情），非任务节点仍走只读 CurationReadDrawer；
 * - 筛选命中时外层容器收窄居中（1120px），全部视图恢复方向台原宽度。
 */
import { computed, ref } from 'vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import Icon from '@/shared/components/Icon.vue'
import { useAppStore } from '@/newtab/stores/app'
import { useCanvasHandPan } from '@/newtab/composables/useCanvasHandPan'
import { buildCurationTree, type CurationSel, type CurationTree } from '@/shared/utils/compassCurationModel'
import { buildCompassExportDocument, compassExportMarkdown, compassExportHtml } from '@/shared/utils/compassExport'
import { downloadText } from '@/shared/utils/download'
import { showToast } from '@/shared/components/toast'
import type { ExportFmt } from '@/newtab/components/dashboard/ExportMenu.vue'
import CurationTreeLayout from './CurationTreeLayout.vue'
import CurationPyramidLayout from './CurationPyramidLayout.vue'
import CurationReadDrawer from '@/newtab/components/compass/CurationReadDrawer.vue'
import TaskDetailDrawer from '@/newtab/components/compass/TaskDetailDrawer.vue'

const props = defineProps<{
  goalFilter: string
  projectFilter: string
  layout: 'tree' | 'pyramid'
}>()

const emit = defineEmits<{
  (e: 'clear-filters'): void
  (e: 'create-goal'): void
  (e: 'edit'): void
}>()

const appStore = useAppStore()
const d = computed(() => appStore.data!)
const tree = computed<CurationTree>(() => buildCurationTree(d.value))

const filteredTree = computed<CurationTree>(() => {
  if (!props.goalFilter && !props.projectFilter) return tree.value
  const goals = tree.value.goals
    .filter(goal => !props.goalFilter || goal.dir.id === props.goalFilter)
    .map(goal => ({
      ...goal,
      projects: goal.projects.filter(node => !props.projectFilter || node.project.id === props.projectFilter),
    }))
    .filter(goal => goal.projects.length > 0 || (!props.projectFilter && goal.dir.id === props.goalFilter))
  return { ...tree.value, goals, orphans: [] }
})
const hasFilter = computed(() => !!props.goalFilter || !!props.projectFilter)

const collapsedIds = ref<Set<string>>(new Set())
const readSel = ref<CurationSel | null>(null)
const taskDetailRef = ref<InstanceType<typeof TaskDetailDrawer> | null>(null)
const panViewport = ref<HTMLElement | null>(null)
const { spaceHeld, panning, onPointerDown, onMouseDown, onAuxClick } = useCanvasHandPan(panViewport)

function openNode(sel: CurationSel): void {
  if (sel.kind === 'task') {
    taskDetailRef.value?.open(sel.node.task)
    return
  }
  readSel.value = sel
}

function toggle(id: string): void {
  const next = new Set(collapsedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsedIds.value = next
}

function expandAll(): void {
  collapsedIds.value = new Set()
  showToast('已全部展开')
}

function collapseToGoal(): void {
  const next = new Set<string>()
  for (const g of tree.value.goals) {
    next.add('g' + g.dir.id)
    for (const P of g.projects) {
      next.add('p' + P.project.id)
      for (const M of P.metrics) next.add('m' + M.metric.id)
    }
  }
  collapsedIds.value = next
  showToast('已一键折叠至目标层')
}

/** 金字塔任务拖拽归位后的落盘出口（与历史策展页同一口径）。 */
function onTaskRelocated(): void {
  appStore.persist()
}

function exportTree(fmt: ExportFmt): void {
  if (fmt !== 'md' && fmt !== 'html') return
  const doc = buildCompassExportDocument(filteredTree.value)
  if (fmt === 'md') downloadText(`${doc.filenameBase}.md`, compassExportMarkdown(doc), 'md')
  else downloadText(`${doc.filenameBase}.html`, compassExportHtml(doc), 'html')
  showToast(`已导出方向树全景 ${fmt === 'md' ? 'Markdown' : 'HTML'}（链接可点击；MD 可直接投喂 AI 作上下文）`)
}

function closeRead(): void {
  readSel.value = null
}

function editFromRead(): void {
  readSel.value = null
  emit('edit')
}

defineExpose({ expandAll, collapseToGoal, exportTree })
</script>

<template>
  <div class="cw" :class="{ 'is-pan-ready': spaceHeld, 'is-panning': panning }">
    <EmptyState v-if="!tree.goals.length" size="page" icon="compass"
      title="方向树还空着"
      desc="六层全景是方向数据的只读镜像——先写下愿景与战略目标，这里就会长出你的全景。"
      hint="愿景 → 使命 → 战略目标 → 项目 → 成功指标 → 任务"
      action-label="＋ 写下第一个战略目标" @action="emit('create-goal')" />
    <div v-else-if="!filteredTree.goals.length" class="cw-filter-empty">
      <Icon name="search" :size="20" />
      <b>当前筛选下没有匹配的策展分支</b>
      <span>祖先层级仍保留在方向树中；清除项目筛选即可回到全量全景。</span>
      <button type="button" @click="emit('clear-filters')">查看全部</button>
    </div>
    <div v-else ref="panViewport" class="cw-viewport" tabindex="-1"
      role="region" aria-label="策展画布，可按住空格或鼠标中键拖动画布"
      title="按住空格 + 左键拖动，或按住鼠标中键拖动"
      @pointerdown="onPointerDown" @mousedown="onMouseDown" @auxclick="onAuxClick">
      <div class="cw-canvas" :class="{ 'is-focused': hasFilter }">
        <CurationTreeLayout v-if="layout === 'tree'" :tree="filteredTree" :collapsed="collapsedIds" :focused="!!projectFilter" :single="filteredTree.goals.length === 1"
          :embedded="true" @toggle="toggle" @open="openNode" />
        <CurationPyramidLayout v-else :tree="filteredTree" :collapsed="collapsedIds" :focused="!!projectFilter"
          :embedded="true" :on-task-persist="onTaskRelocated" @open="openNode" />
      </div>
    </div>

    <CurationReadDrawer :open="!!readSel" :sel="readSel" :tree="filteredTree"
      @close="closeRead" @edit="editFromRead" />
    <TaskDetailDrawer ref="taskDetailRef" />
  </div>
</template>

<style scoped>
.cw { width: 100%; min-width: 0; display: flex; flex-direction: column; }
.cw-viewport {
  position: relative;
  width: 100%;
  min-width: 0;
  height: clamp(460px, calc(100vh - 250px), 920px);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.cw.is-pan-ready .cw-viewport { cursor: grab; user-select: none; }
.cw.is-pan-ready .cw-viewport :deep(*) { cursor: grab !important; }
.cw.is-panning .cw-viewport,
.cw.is-panning .cw-viewport :deep(*) { cursor: grabbing !important; }
/* 全部视图：吃满方向台内容轴；聚焦单个目标 / 项目：收窄后居中，而不是靠左拉一条长表。 */
.cw-canvas { width: 100%; min-width: 0; }
.cw-canvas.is-focused { width: min(100%, 1120px); margin-inline: auto; }
.cw-filter-empty {
  min-height: 340px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--text-3); text-align: center;
}
.cw-filter-empty b { color: var(--text); font-size: var(--fs-title); }
.cw-filter-empty span { font-size: var(--fs-sub); }
.cw-filter-empty button {
  margin-top: 8px; border: 1px solid var(--border); border-radius: var(--radius-full);
  background: var(--surface); color: var(--text-2); padding: 6px 14px;
  font: inherit; font-size: var(--fs-caption); font-weight: 600; cursor: pointer;
}
.cw-filter-empty button:hover { border-color: var(--lv-mint); color: var(--lv-green-deep); background: var(--lv-green-faint); }
@media (max-width: 800px) {
  .cw-viewport { height: clamp(420px, calc(100vh - 210px), 760px); }
}
</style>
