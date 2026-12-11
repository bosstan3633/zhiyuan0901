<script setup lang="ts">
// R148-P1a：显式实例名——纳入 KeepAlive（切模块免重挂载与免重算首屏）
defineOptions({ name: 'CompassTreeView' })
import Icon from '@/shared/components/Icon.vue'
import '../components/compass/hotzone.css'
import { ref, computed, nextTick, onMounted, watch, defineAsyncComponent } from 'vue'
import MaturityBadge from '@/shared/components/MaturityBadge.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import { directionMaturity } from '@/shared/utils/maturity'
import EmptyState from '@/shared/components/EmptyState.vue'
import { showToast } from '@/shared/components/toast'
import ProjectDetailDrawer from '../components/ProjectDetailDrawer.vue'
import TaskAddDrawer from '../components/TaskAddDrawer.vue'
import TaskDetailDrawer from '../components/compass/TaskDetailDrawer.vue'
import MetricDetailDrawer from '../components/compass/MetricDetailDrawer.vue'
import CompassCommandRail from '../components/compass/CompassCommandRail.vue'
import CompassLayerPanel from '../components/compass/CompassLayerPanel.vue'
import CompassLayerList from '../components/compass/CompassLayerList.vue'
import CompassTower from '../components/compass/CompassTower.vue'
import CompassPano from '../components/compass/CompassPano.vue'
import CompassLevelTag from '../components/compass/CompassLevelTag.vue'
import ImportTemplateModal from '../components/ImportTemplateModal.vue'
import DirectionFormModal from '../components/compass/DirectionFormModal.vue'
import CompassRiskModal from '../components/compass/CompassRiskModal.vue'
import ExportMenu, { type ExportFmt } from '../components/dashboard/ExportMenu.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import { useResizableRail } from '@/newtab/composables/useResizableRail'
import { useRailToggleShortcut } from '@/newtab/composables/useRailToggleShortcut'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { useCompassTree } from './useCompassTree'

const {
  router, route, store, d, visionText,
  missionText, showDone, toggleShowDone, AiDrawer,
  aiJob, aiChain, ProjectDiagnoseModal,
  diagFor, diagStale, startProjectDiag, openDiagReport, rerunDiag,
  diagOpen, diagProjId, diagReport, fromProjName,
  expandedMetrics, projFoldOverride, writeProjFold, projOpen,
  toggleProjectFold, allExpanded, toggleAllNodes, projMenu, toggleProjMenu,
  dragProj, dropTargetId, onProjDragStart, onProjDragOver,
  onProjDragLeave, onProjDrop, toggleProjectPin,
  treeStats, compassMeta, viewMode, panoId, curationProjectFilter, curationLayout, exportProjectPanorama,
  openPano, panoEffectiveId, backToTower, dirFilter, layerOpen,
  layerView, riskOnly, dirFilterName, clearFilters,
  towerGroups, findProject, findMetric, layerRows3, layerRows5, layerRows6,
  onLayerOpen, onLayerList, onLocateLayer, locateCompassTarget,
  onListLocate, onListEditDir, onDirFilter,
  toggleRiskOnly, riskOpen, riskGroups, showRiskReport,
  bindOrphan, toggleMetric, editingField,
  startEdit, saveEdit, cancelEdit, directionForm, openDirectionCreate,
  openDirectionEdit, saveDirectionForm, addProject, goalImport, openGoalImport,
  confirmGoalImport, projImport, openProjImport, confirmProjImport, onToggleFocus,
  addMetric, delMetricById, taskAdd, openTaskAdd, detailRef,
  onTaskCreated, openTaskDetail, metricDetailId, metricDetailOpen, openMetricDetail,
  taskAddMetricTitle, toggleTask, deleteNode,
  unbindTask, unbindTaskById, isStagnant, activeTowerId, gotoTower,
  canvasEl, onCanvasScroll, dhiStatus,
  projDrawerOpen, projDrawerId, openProjectDrawer,
} = useCompassTree()

/* ══ R04 左侧战略命令栏折叠态（sessionStorage 会话记忆） ══ */
const RAIL_COLLAPSE_KEY = 'zy_compass_rail_collapsed_v1'
const railCollapsed = ref(false)
try {
  railCollapsed.value = sessionStorage.getItem(RAIL_COLLAPSE_KEY) === '1'
} catch { /* ignore storage errors */ }

function setRailCollapsed(next: boolean) {
  railCollapsed.value = next
  try { sessionStorage.setItem(RAIL_COLLAPSE_KEY, next ? '1' : '0') } catch { /* ignore */ }
}
useRailToggleShortcut(() => setRailCollapsed(!railCollapsed.value))

const {
  railWidth: compassRailWidth,
  railStyle: compassRailStyle,
  dragging: compassRailDragging,
  minWidth: compassRailMin,
  maxWidth: compassRailMax,
  startDrag: startCompassRailDrag,
  resetWidth: resetCompassRailWidth,
  onKeydown: onCompassRailKeydown,
} = useResizableRail({
  storageKey: 'zy.railWidth.compass',
  defaultWidth: 304,
  minWidth: 236,
  maxWidth: 520,
  cssVarName: '--compass-rail-w',
})

const activeLayerView = computed<1 | 2 | 3 | 5 | 6 | null>(() => layerOpen.value ?? layerView.value ?? null)
const activeRailProjectId = computed(() => {
  if (viewMode.value === 'pano') return panoEffectiveId.value
  if (viewMode.value === 'curation') return curationProjectFilter.value
  return activeTowerId.value
})
const hasAnyFilter = computed(() => !!(dirFilter.value || riskOnly.value || curationProjectFilter.value))

function exitLayerView() {
  layerOpen.value = null
  layerView.value = null
}

function onRailSelectGoal(dirId: string) {
  layerOpen.value = null
  layerView.value = null
  if (viewMode.value === 'curation') {
    setCurationGoal(dirFilter.value === dirId ? '' : dirId)
    return
  }
  if (viewMode.value === 'pano') {
    const grp = compassMeta.value.dirs.find(g => g.dir.id === dirId)
    const first = grp?.projects[0]
    if (first) panoId.value = first.id
    return
  }
  onDirFilter(dirId)
}

function onRailSelectProject(projId: string) {
  layerOpen.value = null
  layerView.value = null
  if (viewMode.value === 'pano') {
    panoId.value = projId
    return
  }
  if (viewMode.value === 'curation') {
    setCurationProject(curationProjectFilter.value === projId ? '' : projId)
    return
  }
  projFoldOverride.value[projId] = true
  writeProjFold()
  dirFilter.value = ''
  gotoTower(projId)
}

function onClearAllFilters() {
  clearFilters()
  curationProjectFilter.value = ''
}

/* ══ V4.8.4（E）：策展模式 = 方向台第三视图 ══ */
const CurationWorkspace = defineAsyncComponent(() =>
  import('../components/compass/curation/CurationWorkspace.vue'))
type CurationWorkspaceExposed = {
  expandAll(): void
  collapseToGoal(): void
  exportTree(fmt: ExportFmt): void
}
const curationRef = ref<CurationWorkspaceExposed | null>(null)
const curationGoalOptions = computed(() => d.value.compass.directions.map(dir => ({
  id: dir.id,
  name: dir.name || '未命名战略目标',
  count: dir.projects.length,
})))
const curationProjectOptions = computed(() => d.value.compass.directions
  .filter(dir => !dirFilter.value || dir.id === dirFilter.value)
  .flatMap(dir => dir.projects.map(project => ({
    id: project.id,
    name: project.name || '未命名项目',
    goalId: dir.id,
  }))))
const curationProjectName = computed(() => {
  if (!curationProjectFilter.value) return ''
  for (const dir of d.value.compass.directions) {
    const hit = dir.projects.find(project => project.id === curationProjectFilter.value)
    if (hit) return hit.name || '未命名项目'
  }
  return curationProjectFilter.value
})
const hasCurationFilter = computed(() => !!dirFilter.value || !!curationProjectFilter.value)

function setCurationGoal(value: string) {
  dirFilter.value = value
  if (!curationProjectFilter.value) return
  const inGoal = !value || d.value.compass.directions
    .some(dir => dir.id === value && dir.projects.some(project => project.id === curationProjectFilter.value))
  if (!inGoal) curationProjectFilter.value = ''
}

function setCurationProject(value: string) {
  curationProjectFilter.value = value
  if (!value || dirFilter.value) return
  const owner = d.value.compass.directions.find(dir => dir.projects.some(project => project.id === value))
  if (owner) dirFilter.value = owner.id
}

function clearCurationFilters() {
  dirFilter.value = ''
  curationProjectFilter.value = ''
}

function baseCompassQuery(): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(route.query)) {
    if (['view', 'layout', 'goal', 'project', 'pano', 'proj', 'm', 'task', 'layer'].includes(key)) continue
    if (typeof value === 'string') out[key] = value
    else if (Array.isArray(value)) out[key] = value.filter((item): item is string => typeof item === 'string')
  }
  return out
}

function syncCurationUrlNow() {
  if (viewMode.value !== 'curation') return
  const query = baseCompassQuery()
  query.view = 'curation'
  query.layout = curationLayout.value
  if (dirFilter.value) query.goal = dirFilter.value
  if (curationProjectFilter.value) query.project = curationProjectFilter.value
  void router.replace({ path: '/compass', query })
}

function applyCurationDeepLink() {
  if (route.query.view !== 'curation') return
  viewMode.value = 'curation'
  layerOpen.value = null
  layerView.value = null
  if (route.query.layout === 'tree' || route.query.layout === 'pyramid') {
    curationLayout.value = route.query.layout
  }
  const projectId = typeof route.query.project === 'string' ? route.query.project : ''
  const goalId = typeof route.query.goal === 'string' ? route.query.goal : ''
  const goalExists = !!goalId && d.value.compass.directions.some(dir => dir.id === goalId)
  const owner = projectId
    ? d.value.compass.directions.find(dir => dir.projects.some(project => project.id === projectId))
    : undefined
  curationProjectFilter.value = projectId && owner && (!goalExists || owner.id === goalId) ? projectId : ''
  dirFilter.value = goalExists ? goalId : ''
}

function switchView(next: 'tower' | 'pano' | 'curation') {
  if (next === 'curation' && dirFilter.value && curationProjectFilter.value) {
    const inGoal = d.value.compass.directions
      .some(dir => dir.id === dirFilter.value && dir.projects.some(project => project.id === curationProjectFilter.value))
    if (!inGoal) curationProjectFilter.value = ''
  }
  if (next === 'pano' && curationProjectFilter.value) panoId.value = curationProjectFilter.value
  viewMode.value = next
  layerOpen.value = null
  layerView.value = null
  if (next !== 'curation') return
  nextTick(() => canvasEl.value?.scrollTo({ top: 0, behavior: 'smooth' }))
}

function openCurationForProject(projectId: string) {
  curationProjectFilter.value = projectId
  const owner = d.value.compass.directions.find(dir => dir.projects.some(project => project.id === projectId))
  if (owner) dirFilter.value = owner.id
  curationLayout.value = 'pyramid'
  switchView('curation')
}

function onCurationExport(fmt: ExportFmt) {
  curationRef.value?.exportTree(fmt)
}

function onCurationEdit() {
  switchView('tower')
  showToast('已回到项目塔 · 结构编辑在这里完成')
}

watch(viewMode, next => {
  if (next === 'curation') {
    if (route.query.view !== 'curation') syncCurationUrlNow()
    return
  }
  if (route.query.view === 'curation') {
    void router.replace({ path: '/compass', query: baseCompassQuery() })
  }
})
watch([dirFilter, curationProjectFilter, curationLayout], () => {
  if (viewMode.value === 'curation') syncCurationUrlNow()
})
watch(() => route.query, () => {
  if (route.query.view === 'curation') applyCurationDeepLink()
})
onMounted(applyCurationDeepLink)

function reorderMetricWithinProject(dragId: string, targetId: string, mode: 't' | 'b') {
  for (const dir of d.value.compass.directions) {
    for (const proj of dir.projects) {
      const dragIndex = proj.metrics.findIndex(m => m.id === dragId)
      const targetIndex = proj.metrics.findIndex(m => m.id === targetId)
      if (dragIndex < 0 || targetIndex < 0 || dragIndex === targetIndex) continue
      const [moved] = proj.metrics.splice(dragIndex, 1)
      const insertAt = proj.metrics.findIndex(m => m.id === targetId)
      proj.metrics.splice(mode === 'b' ? insertAt + 1 : insertAt, 0, moved)
      store.persist()
      showToast(`成功指标「${moved.title}」已整组排序`)
      return
    }
  }
}
</script>

<template>
  <div
    class="compass-layout"
    :class="{
      'is-pano': viewMode === 'pano',
      'is-curation': viewMode === 'curation',
      'is-rail-collapsed': railCollapsed,
      'is-rail-resizing': compassRailDragging,
    }"
    :style="compassRailStyle"
  >
    <!-- ══ R04 左侧可折叠战略命令栏（支持自由拖拽调宽） ══ -->
    <CompassCommandRail
      :collapsed="railCollapsed"
      :resizing="compassRailDragging"
      :vision-text="visionText"
      :mission-text="missionText"
      :meta="compassMeta"
      :view-mode="viewMode"
      :active-layer-view="activeLayerView"
      :dir-filter="dirFilter"
      :active-project-id="activeRailProjectId"
      :risk-only="riskOnly"
      :has-active-filter="hasAnyFilter"
      @collapse="setRailCollapsed(true)"
      @open-layer="onLayerOpen"
      @open-list="onLayerList"
      @locate-layer="onLocateLayer"
      @select-goal="onRailSelectGoal"
      @select-project="onRailSelectProject"
      @toggle-risk="toggleRiskOnly"
      @open-risk-modal="showRiskReport"
      @clear-filters="onClearAllFilters"
    />

    <RailResizer
      v-if="!railCollapsed"
      class="compass-rail-resizer"
      :value="compassRailWidth"
      :min="compassRailMin"
      :max="compassRailMax"
      :dragging="compassRailDragging"
      label="拖拽调整方向台左侧战略命令栏宽度，双击恢复默认"
      @start="startCompassRailDrag"
      @reset="resetCompassRailWidth"
      @keydown="onCompassRailKeydown"
    />

    <!-- ══ R04 右侧主舞台：50px 轻量舞台栏 + 发丝线工作画布 ══ -->
    <section class="stage-main">
      <header class="stage-bar" aria-label="方向台状态与操作">
        <div class="stage-bar-left">
          <button
            v-if="railCollapsed"
            type="button"
            class="stage-expand-btn"
            title="展开战略命令栏"
            @click="setRailCollapsed(false)"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="2" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" />
              <path d="M8.8 6.2L10.6 8l-1.8 1.8" />
            </svg>
            <span>战略栏</span>
          </button>

          <div class="readings-strip">
            <span
              class="reading-item dhi-badge"
              :class="dhiStatus.cls"
              title="方向健康度 = 未停滞的战略目标数 ÷ 战略目标总数（某个目标下最近一次任务更新距今超过 14 天，记为停滞）· 只描述现状，不是评分"
            >
              <span>方向健康度</span>
              <strong>{{ dhiStatus.label }}</strong>
            </span>
            <i class="reading-sep" aria-hidden="true" />
            <span
              class="reading-item is-accent"
              title="主攻 = 标记为战略重心的可见项目数（上限 3 个）"
            >
              <span>主攻</span>
              <strong>{{ treeStats.focused }}/3</strong>
            </span>
            <i class="reading-sep" aria-hidden="true" />
            <span
              class="reading-item"
              :class="{ 'is-warn': treeStats.stalled > 0 }"
              title="停滞 = 近 14 天无任务推进、且已有任务的可见项目数 · 中性读数，不催办"
            >
              <span>停滞</span>
              <strong>{{ treeStats.stalled }}</strong>
            </span>
          </div>

          <span v-if="fromProjName" class="hero-from">来自项目「{{ fromProjName }}」</span>

          <div v-if="viewMode !== 'curation' && (dirFilter || riskOnly)" class="hero-filter" role="status">
            <span class="hf-t">
              <template v-if="dirFilter">目标：{{ dirFilterName }}</template>
              <template v-if="dirFilter && riskOnly"> · </template>
              <template v-if="riskOnly"><Icon name="warn" :size="12" /> 仅断链</template>
            </span>
            <span class="hf-n">{{ towerGroups.length }} 目标 · {{ towerGroups.reduce((s, g) => s + g.projs.length, 0) }} 项目</span>
            <button type="button" class="hf-clear" title="清除全部筛选，恢复完整视图" @click="clearFilters">
              <Icon name="x" :size="11" /> 清除
            </button>
          </div>
        </div>

        <div class="stage-bar-center">
          <div v-if="activeLayerView" class="stage-layer-banner">
            <span class="stage-layer-pill">层级专属视图 · L{{ activeLayerView }}</span>
            <button type="button" class="tree-tool" @click="exitLayerView">
              <Icon name="x" :size="12" /> 返回{{ viewMode === 'pano' ? '项目全景' : viewMode === 'curation' ? '六层全景' : '项目塔' }}
            </button>
          </div>
          <div v-else class="view-seg" role="tablist" aria-label="项目视图形态">
            <button type="button" class="vs-b" :class="{ on: viewMode === 'tower' }" :aria-selected="viewMode === 'tower'" title="纵向项目舱列 · 看我在哪个位置" @click="switchView('tower')">项目塔</button>
            <button type="button" class="vs-b" :class="{ on: viewMode === 'pano' }" :aria-selected="viewMode === 'pano'" title="横向泳道全景 · 看这一个项目的完整链路" @click="switchView('pano')">项目全景</button>
            <button type="button" class="vs-b" :class="{ on: viewMode === 'curation' }" :aria-selected="viewMode === 'curation'" title="六层方向树只读全景 · 可折叠、可导出 MD/HTML 分享或投喂 AI" @click="switchView('curation')">六层全景</button>
          </div>
        </div>

        <div class="stage-bar-right">
          <template v-if="!activeLayerView && viewMode === 'tower'">
            <button
              type="button"
              class="tree-tool"
              :title="allExpanded ? '当前：全部展开。点击收起全部战略目标与指标' : '当前：默认收起。点击展开全部层级'"
              @click="toggleAllNodes"
            >
              <Icon name="arrowupdown" :size="12" /> {{ allExpanded ? '全部收起' : '全部展开' }}
            </button>
            <button
              type="button"
              class="tree-tool"
              :class="{ off: !showDone }"
              title="已完成项目显隐开关"
              @click="toggleShowDone"
            >
              <Icon name="eye" :size="12" /> {{ showDone ? '含已完成' : '隐已完成' }}
            </button>
          </template>

          <template v-if="!activeLayerView && viewMode === 'curation'">
            <div class="view-seg curation-layout-seg" role="tablist" aria-label="策展布局">
              <button type="button" class="vs-b" role="tab" :class="{ on: curationLayout === 'pyramid' }" :aria-selected="curationLayout === 'pyramid'" @click="curationLayout = 'pyramid'"><Icon name="layers" :size="12" /> 金字塔</button>
              <button type="button" class="vs-b" role="tab" :class="{ on: curationLayout === 'tree' }" :aria-selected="curationLayout === 'tree'" @click="curationLayout = 'tree'"><Icon name="tree" :size="12" /> 树状</button>
            </div>
            <ExportMenu :formats="['md', 'html']" align="end" @pick="onCurationExport" />
          </template>

          <span
            class="node-action ai-chain-act"
            v-pressable
            title="AI 依愿景/使命建议本阶段战略目标（同层查重后采纳才创建）"
            @click="aiChain('directions', '')"
          >
            <AiEntryButton variant="inline" label="建议目标" />
          </span>
          <button type="button" class="tree-tool primary" title="添加战略目标" @click="openDirectionCreate">＋ 新建目标</button>
        </div>
      </header>

      <!-- 策展视图二级轻量筛选条 -->
      <div v-if="viewMode === 'curation' && !activeLayerView" class="curation-bar" role="toolbar" aria-label="策展筛选与折叠">
        <div class="curation-filters">
          <label class="curation-select" :class="{ 'has-value': !!dirFilter }" title="按战略目标筛选">
            <Icon name="target" :size="13" class="curation-select-ico" />
            <select :value="dirFilter" aria-label="按战略目标筛选" @change="setCurationGoal(($event.target as HTMLSelectElement).value)">
              <option value="">全部目标</option>
              <option v-for="goal in curationGoalOptions" :key="goal.id" :value="goal.id">{{ goal.name }} · {{ goal.count }} 项目</option>
            </select>
          </label>
          <label class="curation-select" :class="{ 'has-value': !!curationProjectFilter }" title="按项目筛选（自动带上所属目标）">
            <Icon name="folder" :size="13" class="curation-select-ico" />
            <select :value="curationProjectFilter" aria-label="按项目筛选" @change="setCurationProject(($event.target as HTMLSelectElement).value)">
              <option value="">全部项目</option>
              <option v-for="project in curationProjectOptions" :key="project.id" :value="project.id">{{ project.name }}</option>
            </select>
          </label>
          <div v-if="hasCurationFilter" class="curation-active" role="status" aria-live="polite">
            <span v-if="dirFilter" class="curation-pill">
              <span class="curation-pill-k">目标：</span>
              <span class="curation-pill-v" :title="dirFilterName">{{ dirFilterName || '未命名战略目标' }}</span>
              <button type="button" class="curation-pill-x" title="退出目标筛选" aria-label="退出目标筛选" @click="setCurationGoal('')"><Icon name="x" :size="10" /></button>
            </span>
            <span v-if="curationProjectFilter" class="curation-pill">
              <span class="curation-pill-k">项目：</span>
              <span class="curation-pill-v" :title="curationProjectName">{{ curationProjectName }}</span>
              <button type="button" class="curation-pill-x" title="退出项目筛选" aria-label="退出项目筛选" @click="setCurationProject('')"><Icon name="x" :size="10" /></button>
            </span>
            <button type="button" class="curation-clear" title="清除全部筛选" aria-label="清除全部筛选" @click="clearCurationFilters"><Icon name="x" :size="10" /> 清除</button>
          </div>
        </div>
        <div class="curation-actions">
          <span class="curation-pan-hint" title="按住空格 + 左键拖动，或按住鼠标中键拖动">空格 / 中键拖动</span>
          <button class="tree-tool" type="button" @click="curationRef?.expandAll()">全部展开</button>
          <button class="tree-tool" type="button" @click="curationRef?.collapseToGoal()">折叠至目标</button>
        </div>
      </div>

      <!-- 主画布 -->
      <div class="canvas" ref="canvasEl" @scroll="onCanvasScroll">
        <div class="canvas-inner">
          <CompassLayerPanel
            v-if="layerOpen"
            :meta="compassMeta"
            :layer="layerOpen"
            :dir-filter="dirFilter"
            @goto="onLayerOpen"
            @list="onLayerList"
            @locate="onLocateLayer"
            @dir="onDirFilter"
            @close="layerOpen = null"
          >
            <template #entity>
              <div class="tree-level-card hero" id="layer-1">
                <template v-if="layerOpen === 1">
                  <span class="tl-badge">1 愿景 · 终极方向</span>
                  <div class="tl-text">
                    <span
                      class="node-title editable"
                      v-pressable
                      title="双击就地编辑愿景"
                      :class="{ editing: editingField === 'vision' }"
                      :data-edit="'vision'"
                      :contenteditable="editingField === 'vision'"
                      @dblclick.stop="startEdit('vision', $event)"
                      @blur="saveEdit('vision', $event)"
                      @keydown.enter.ctrl.prevent="saveEdit('vision', $event)"
                      @keydown.esc="cancelEdit"
                    >{{ visionText || '双击设定你的核心愿景…' }}</span>
                  </div>
                </template>
                <template v-else>
                  <span class="tl-badge ghost" id="layer-2">2 使命 · 行动准则</span>
                  <div class="tl-text sub">
                    <span
                      class="node-title editable"
                      v-pressable
                      title="双击就地编辑使命，保存后同步到知源品牌区"
                      :class="{ editing: editingField === 'mission' }"
                      :data-edit="'mission'"
                      :contenteditable="editingField === 'mission'"
                      @dblclick.stop="startEdit('mission', $event)"
                      @blur="saveEdit('mission', $event)"
                      @keydown.enter.ctrl.prevent="saveEdit('mission', $event)"
                      @keydown.esc="cancelEdit"
                    >{{ missionText || '双击设定你的核心使命…' }}</span>
                  </div>
                </template>
              </div>
            </template>
          </CompassLayerPanel>

          <Transition name="viewfade" mode="out-in">
            <CompassLayerList
              v-if="layerView"
              :key="'lv-' + layerView"
              :layer="layerView"
              :back-label="viewMode === 'pano' ? '全景' : '上一视图'"
              :dir-filter="dirFilter"
              :rows3="layerRows3"
              :rows5="layerRows5"
              :rows6="layerRows6"
              @close="layerView = null"
              @dir="onDirFilter"
              @locate="onListLocate"
              @edit-dir="onListEditDir"
              @del-dir="(id) => deleteNode('dir', id)"
            />

            <CompassPano
              v-else-if="viewMode === 'pano'"
              key="pano"
              :meta="compassMeta"
              :active-id="panoId"
              :editing-field="editingField"
              :diag="diagFor(panoEffectiveId)"
              :diag-stale="diagStale(panoEffectiveId)"
              @pick="panoId = $event"
              @to-tower="backToTower"
              @export-project="fmt => exportProjectPanorama(panoEffectiveId, fmt)"
              @open-curation="switchView('curation')"
              @toggle-task="toggleTask"
              @open-detail="openTaskDetail"
              @open-topic="(id) => emitOpenDrawer({ kind: 'topic', id })"
              @unbind-task="unbindTaskById"
              @open-metric="openMetricDetail"
              @add-task="(mid, pid) => openTaskAdd(mid, pid)"
              @add-metric="addMetric"
              @ai-metric="(id) => aiChain('metrics', id)"
              @bind-orphan="bindOrphan"
              @del-metric="delMetricById"
              @import-template="openProjImport"
              @diag-run="(id) => startProjectDiag(id)"
              @diag-report="(id) => openDiagReport(id)"
              @rename-project="(id) => startEdit('proj-' + id)"
              @save-project-name="(id, ev) => saveEdit('proj-' + id, ev)"
              @cancel-project-name="cancelEdit"
              @edit-metric-title="(id, ev) => startEdit('metric-' + id, ev)"
              @save-metric-title="(id, ev) => saveEdit('metric-' + id, ev)"
              @cancel-metric-title="cancelEdit"
            />

            <CurationWorkspace
              v-else-if="viewMode === 'curation'"
              ref="curationRef"
              key="curation"
              :goal-filter="dirFilter"
              :project-filter="curationProjectFilter"
              :layout="curationLayout"
              @clear-filters="clearCurationFilters"
              @create-goal="openDirectionCreate"
              @edit="onCurationEdit"
            />

            <div v-else-if="viewMode === 'tower'" class="tower-list" id="layer-4" key="tower">
              <EmptyState
                v-if="!d.compass.directions.length"
                size="page"
                icon="compass"
                title="方向台还空着"
                desc="战略目标是你真正想推进的那件事——它下面会长出项目、指标与任务。"
                hint="写下第一个战略目标，方向树就从这里长出来；想先看整体骨架，先写愿景与使命也行。"
                action-label="＋ 写下第一个战略目标"
                @action="openDirectionCreate"
              />

              <template v-for="dg in towerGroups" :key="dg.dir.id">
                <div class="dir-head" :class="dg.hue" :data-dir-id="dg.dir.id">
                  <div class="dh-l">
                    <CompassLevelTag :level="3" kind="direction" icon="compass" label="战略目标" />
                    <span
                      class="node-title editable dh-n"
                      v-pressable
                      title="双击就地编辑战略目标名称"
                      :class="{ editing: editingField === 'dir-' + dg.dir.id }"
                      :data-edit="'dir-' + dg.dir.id"
                      :contenteditable="editingField === 'dir-' + dg.dir.id"
                      @dblclick.stop="startEdit('dir-' + dg.dir.id, $event)"
                      @blur="saveEdit('dir-' + dg.dir.id, $event)"
                      @keydown.enter.ctrl.prevent="saveEdit('dir-' + dg.dir.id, $event)"
                      @keydown.esc="cancelEdit"
                    >{{ dg.dir.name }}</span>
                    <span v-if="isStagnant(dg.dir)" class="stagnant-tag" title="该目标下项目近 14 天无推进"><Icon name="warn" :size="13" /> 停滞</span>
                    <MaturityBadge :m="directionMaturity(d, dg.dir)" />
                    <span class="dh-meta">{{ dg.projs.length }} 攻坚项目 · {{ dg.metaCount }} 成功指标 · {{ dg.taskCount }} 任务</span>
                  </div>
                  <div class="dh-acts" data-a11y-container @click.stop>
                    <span class="node-action t1" v-pressable @click="addProject(dg.dir.id)" title="添加攻坚项目">＋</span>
                    <span class="node-action t2" v-pressable @click="aiChain('projects', dg.dir.id)" title="AI 建议攻坚项目（补路径依赖，查重后采纳才创建）"><AiEntryButton /></span>
                    <span class="node-action t2" v-pressable @click="openGoalImport(dg.dir)" title="导入模板（Markdown 批量生成项目/指标/任务）"><Icon name="filetext" :size="13" /></span>
                    <span
                      class="node-action t3"
                      v-pressable
                      :class="{ on: dirFilter === dg.dir.id }"
                      @click="onDirFilter(dg.dir.id)"
                      :title="dirFilter === dg.dir.id ? '正在只看这个目标 · 再点取消' : '只看这个战略目标的项目舱'"
                    ><Icon v-if="dirFilter === dg.dir.id" name="eye" :size="13" />{{ dirFilter === dg.dir.id ? '正在只看' : '只看我' }}</span>
                    <span class="node-action t2" v-pressable @click.stop="openDirectionEdit(dg.dir.id)" title="编辑战略目标（名称 / 期限 / 状态）"><Icon name="edit" :size="13" /></span>
                    <span class="node-action t3 danger" v-pressable @click="deleteNode('dir', dg.dir.id)" title="删除目标"><Icon name="trash" :size="13" /></span>
                  </div>
                </div>

                <CompassTower
                  v-for="(row, pi) in dg.projs"
                  :key="row.proj.id"
                  :dir="dg.dir"
                  :proj="row.proj"
                  :meta="row.meta"
                  :idx="pi + 1"
                  :hue="row.hue"
                  :open="projOpen(row.proj)"
                  :open-metrics="expandedMetrics"
                  :risk-only="riskOnly"
                  :dragging="dragProj?.id === row.proj.id"
                  :drop-on="dropTargetId === row.proj.id"
                  :menu-on="projMenu === row.proj.id"
                  :editing-field="editingField"
                  :diag="diagFor(row.proj.id)"
                  :diag-stale="diagStale(row.proj.id)"
                  @diag-run="(id) => startProjectDiag(id)"
                  @diag-report="(id) => openDiagReport(id)"
                  @menu="toggleProjMenu"
                  @dragstart="(dirId, pid, ev) => { const p = findProject(pid); if (p) onProjDragStart(dirId, p, ev) }"
                  @dragover="(dirId, pid) => { const p = findProject(pid); if (p) onProjDragOver(dirId, p) }"
                  @dragleave="onProjDragLeave"
                  @drop="(dirId, pid) => { const p = findProject(pid); if (p) onProjDrop(dirId, p) }"
                  @pin="(dirId, pid) => { const dir = d.compass.directions.find(x => x.id === dirId); const p = findProject(pid); if (dir && p) toggleProjectPin(dir, p) }"
                  @focus="onToggleFocus"
                  @curation="openCurationForProject"
                  @del="(id) => deleteNode('proj', id)"
                  @fold="(id) => { const p = findProject(id); if (p) toggleProjectFold(p) }"
                  @toggle-metric="toggleMetric"
                  @toggle-task="toggleTask"
                  @open-detail="openTaskDetail"
                  @open-topic="(id) => emitOpenDrawer({ kind: 'topic', id })"
                  @unbind="(tid) => { const t = d.tasks.find(x => x.id === tid); if (t) unbindTask(t) }"
                  @open-metric="openMetricDetail"
                  @add-task="(mid) => { const r = findMetric(mid); if (r) openTaskAdd(mid, r.proj.id) }"
                  @ai-task="(mid) => aiChain('tasks', mid)"
                  @add-metric="addMetric"
                  @del-metric="delMetricById"
                  @reorder-metric="reorderMetricWithinProject"
                  @import-template="openProjImport"
                  @edit-title="(mid, ev) => startEdit('metric-' + mid, ev)"
                  @save-title="(mid, ev) => saveEdit('metric-' + mid, ev)"
                  @cancel-title="cancelEdit"
                  @edit-project="() => openProjectDrawer(row.proj.id)"
                  @rename-project="(id) => startEdit('proj-' + id)"
                  @rename-project-save="(id, ev) => saveEdit('proj-' + id, ev)"
                  @rename-project-cancel="cancelEdit"
                  @ai-metric="(id) => aiChain('metrics', id)"
                  @open-pano="openPano"
                  @bind-orphan="bindOrphan"
                />
              </template>
            </div>
          </Transition>

          <div class="footer-hint">
            <Icon name="bulb" :size="13" /> 项目名悬停铅笔重命名 · 成功指标双击标题重命名 · Enter 保存 / Esc 取消 · 空指标也可直接拖入任务
          </div>
        </div>
      </div>
    </section>

    <ProjectDetailDrawer :open="projDrawerOpen" :project-id="projDrawerId" enable-metric-drill @close="projDrawerOpen = false" />
    <MetricDetailDrawer :open="metricDetailOpen" :metric-id="metricDetailId" @close="metricDetailOpen = false" />
    <TaskAddDrawer :open="!!taskAdd" :metric-id="taskAdd?.metricId || ''" :project-id="taskAdd?.projId || ''"
      :metric-title="taskAddMetricTitle" @close="taskAdd = null" @created="onTaskCreated" />
    <TaskDetailDrawer ref="detailRef" />
  </div>

  <ImportTemplateModal
    :open="goalImport.open"
    mode="goal"
    :target-name="goalImport.dirName"
    @close="goalImport.open = false"
    @confirm="confirmGoalImport"
  />
  <ImportTemplateModal
    :open="projImport.open"
    mode="project"
    :target-name="projImport.projName"
    @close="projImport.open = false"
    @confirm="confirmProjImport"
  />
  <DirectionFormModal
    :open="directionForm.open"
    :direction="directionForm.direction"
    @close="directionForm = { open: false, direction: null }"
    @save="saveDirectionForm"
  />
  <CompassRiskModal
    :open="riskOpen"
    :groups="riskGroups"
    :total="compassMeta.counts.risk"
    @close="riskOpen = false"
    @locate="locateCompassTarget"
  />
  <AiDrawer v-if="aiJob" :job="aiJob" @close="aiJob = null" />
  <ProjectDiagnoseModal
    v-if="diagOpen"
    :open="diagOpen"
    :report="diagReport"
    :stale="diagStale(diagProjId)"
    @close="diagOpen = false"
    @rerun="rerunDiag"
  />
</template>

<style scoped src="./CompassTree.css"></style>
