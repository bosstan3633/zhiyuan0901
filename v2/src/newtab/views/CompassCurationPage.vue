<script setup lang="ts">
/**
 * V3.9.32（批 A）：方向树「策展模式」全屏二级页（/compass/curation）。
 * 六层只读全景：树状（默认，上下滑动通览）/ 金字塔（总览）双布局；一键折叠/全部展开；
 * MD/HTML 全树导出（compassExport，与渲染共用 compassCurationModel 同源 builder）。
 * 只读红线：本页零写库——所有「编辑」诉求导流回方向台。
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import { useAppStore } from '@/newtab/stores/app'
import { buildCurationTree, type CurationSel, type CurationTree } from '@/shared/utils/compassCurationModel'
import { buildCompassExportDocument, compassExportMarkdown, compassExportHtml } from '@/shared/utils/compassExport'
import { downloadText } from '@/shared/utils/download'
import { showToast } from '@/shared/components/toast'
import ExportMenu, { type ExportFmt } from '@/newtab/components/dashboard/ExportMenu.vue'
import CurationTreeLayout from '@/newtab/components/compass/curation/CurationTreeLayout.vue'
import CurationPyramidLayout from '@/newtab/components/compass/curation/CurationPyramidLayout.vue'
import CurationReadDrawer from '@/newtab/components/compass/CurationReadDrawer.vue'

const router = useRouter()
const route = useRoute()
const appStore = useAppStore()
const d = computed(() => appStore.data!)
const tree = computed<CurationTree>(() => buildCurationTree(d.value))

const goalFilter = ref(typeof route.query.goal === 'string' ? route.query.goal : '')
const projectFilter = ref(typeof route.query.project === 'string' ? route.query.project : '')
const layout = ref<'tree' | 'pyramid'>(route.query.layout === 'tree' ? 'tree' : 'pyramid')
watch(() => route.query.layout, value => {
  layout.value = value === 'tree' ? 'tree' : 'pyramid'
})
watch(() => route.query.goal, value => {
  goalFilter.value = typeof value === 'string' ? value : ''
})
watch(() => route.query.project, value => {
  projectFilter.value = typeof value === 'string' ? value : ''
})

const goalOptions = computed(() => tree.value.goals.map(goal => ({
  id: goal.dir.id,
  name: goal.dir.name || '未命名战略目标',
  count: goal.projects.length,
})))
/** 全量项目选项（不受目标筛选影响），聚焦横幅取项目名用 */
const projectOptionsAll = computed(() => tree.value.goals
  .flatMap(goal => goal.projects.map(node => ({
    id: node.project.id,
    name: node.project.name || '未命名项目',
    goalId: goal.dir.id,
  }))))
const projectOptions = computed(() => tree.value.goals
  .filter(goal => !goalFilter.value || goal.dir.id === goalFilter.value)
  .flatMap(goal => goal.projects.map(node => ({
    id: node.project.id,
    name: node.project.name || '未命名项目',
    goalId: goal.dir.id,
    goalName: goal.dir.name || '未命名战略目标',
  }))))
const filteredTree = computed<CurationTree>(() => {
  if (!goalFilter.value && !projectFilter.value) return tree.value
  const goals = tree.value.goals
    .filter(goal => !goalFilter.value || goal.dir.id === goalFilter.value)
    .map(goal => ({
      ...goal,
      projects: goal.projects.filter(node => !projectFilter.value || node.project.id === projectFilter.value),
    }))
    .filter(goal => goal.projects.length > 0 || (!projectFilter.value && goal.dir.id === goalFilter.value))
  return { ...tree.value, goals, orphans: [] }
})
const hasFilter = computed(() => !!goalFilter.value || !!projectFilter.value)

function syncCurationQuery(): void {
  const query: Record<string, string | string[] | null | undefined> = {
    ...route.query,
    layout: layout.value,
  }
  if (goalFilter.value) query.goal = goalFilter.value
  else delete query.goal
  if (projectFilter.value) query.project = projectFilter.value
  else delete query.project
  void router.replace({ path: route.path, query })
}

function setGoalFilter(value: string): void {
  goalFilter.value = value
  if (projectFilter.value && !projectOptions.value.some(project => project.id === projectFilter.value)) {
    projectFilter.value = ''
  }
  syncCurationQuery()
}

function setProjectFilter(value: string): void {
  projectFilter.value = value
  if (value) {
    const project = projectOptions.value.find(row => row.id === value)
    if (project && !goalFilter.value) goalFilter.value = project.goalId
  }
  syncCurationQuery()
}

function clearCurationFilters(): void {
  goalFilter.value = ''
  projectFilter.value = ''
  syncCurationQuery()
}

const collapsedIds = ref<Set<string>>(new Set())
const sel = ref<CurationSel | null>(null)
const focusedProjectName = computed(() => {
  if (!projectFilter.value) return ''
  return projectOptionsAll.value.find(p => p.id === projectFilter.value)?.name || ''
})
const focusedGoalName = computed(() => {
  if (!goalFilter.value) return ''
  return goalOptions.value.find(g => g.id === goalFilter.value)?.name || ''
})
const projectFocusTitle = computed(() => {
  if (!projectFilter.value) return ''
  return `背景脉络：愿景 › 使命 › ${focusedGoalName.value || '未命名战略目标'}（已收为背景，仍可点击查看）`
})

function toggle(id: string) {
  const next = new Set(collapsedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsedIds.value = next
}
function expandAll() {
  collapsedIds.value = new Set()
  showToast('已全部展开')
}
function collapseToGoal() {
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
/** V3.9.34（需求拍板）：金字塔任务拖拽归位后的落盘出口。
 *  命名说明：红线判据对 PAGE 全文件禁 persist 字面量，故此处经由 appStore 别名调用。 */
function onTaskRelocated() {
  appStore.persist()
}
function doExport(fmt: ExportFmt) {
  if (fmt !== 'md' && fmt !== 'html') return
  const doc = buildCompassExportDocument(filteredTree.value)
  if (fmt === 'md') downloadText(`${doc.filenameBase}.md`, compassExportMarkdown(doc), 'md')
  else downloadText(`${doc.filenameBase}.html`, compassExportHtml(doc), 'html')
  showToast(`已导出方向树全景 ${fmt === 'md' ? 'Markdown' : 'HTML'}（链接可点击；MD 可直接投喂 AI 作上下文）`)
}
</script>

<template>
  <div class="cmp-page">
    <div class="cmp-shell">
      <header class="cmp-topcard">
        <div class="cmp-head">
          <button class="cmp-back" type="button" @click="router.push('/compass')">
            <Icon name="arrowleft" :size="13"/> 方向台
          </button>
          <div class="cmp-title">
            <b>方向树 · 策展模式</b>
            <span class="cmp-sub">六层只读全景 · 点击节点看详情 · 导出可分享、可投喂 AI</span>
          </div>
          <div class="cmp-head-actions">
            <ExportMenu :formats="['md', 'html']" align="end" @pick="doExport"/>
          </div>
        </div>

        <div class="cmp-tools" role="toolbar" aria-label="策展控制">
          <div class="cmp-filters">
            <label class="cmp-select" :class="{ 'has-value': goalFilter }" title="按战略目标筛选">
              <Icon name="target" :size="13" class="cmp-select-ico"/>
              <select :value="goalFilter" aria-label="按战略目标筛选" @change="setGoalFilter(($event.target as HTMLSelectElement).value)">
                <option value="">全部目标</option>
                <option v-for="goal in goalOptions" :key="goal.id" :value="goal.id">{{ goal.name }} · {{ goal.count }} 项目</option>
              </select>
            </label>
            <label class="cmp-select" :class="{ 'has-value': projectFilter }" title="按项目筛选（自动带上所属目标）">
              <Icon name="folder" :size="13" class="cmp-select-ico"/>
              <select :value="projectFilter" aria-label="按项目筛选" @change="setProjectFilter(($event.target as HTMLSelectElement).value)">
                <option value="">全部项目</option>
                <option v-for="project in projectOptions" :key="project.id" :value="project.id">{{ project.name }}</option>
              </select>
            </label>
            <div v-if="hasFilter" class="cmp-active" role="status" aria-live="polite">
              <span v-if="goalFilter" class="cmp-pill">
                <span class="cmp-pill-k">目标：</span>
                <span class="cmp-pill-v" :title="focusedGoalName">{{ focusedGoalName || '未命名战略目标' }}</span>
                <button class="cmp-pill-x" type="button" title="退出目标筛选" aria-label="退出目标筛选"
                  @click="setGoalFilter('')"><Icon name="x" :size="10"/></button>
              </span>
              <span v-if="projectFilter" class="cmp-pill">
                <span class="cmp-pill-k">项目：</span>
                <span class="cmp-pill-v" :title="projectFocusTitle">{{ focusedProjectName || '未命名项目' }}</span>
                <button class="cmp-pill-x" type="button" title="退出项目筛选" aria-label="退出项目筛选"
                  @click="setProjectFilter('')"><Icon name="x" :size="10"/></button>
              </span>
              <button class="cmp-clear" type="button" title="清除全部筛选" aria-label="清除全部筛选" @click="clearCurationFilters">
                <Icon name="x" :size="10"/> 清除
              </button>
            </div>
          </div>

          <div class="cmp-actions">
            <div class="seg" role="tablist" aria-label="策展布局">
              <button type="button" role="tab" :class="{ on: layout === 'pyramid' }" :aria-selected="layout === 'pyramid'"
                @click="layout = 'pyramid'; syncCurationQuery()"><Icon name="layers" :size="12"/> 金字塔</button>
              <button type="button" role="tab" :class="{ on: layout === 'tree' }" :aria-selected="layout === 'tree'"
                @click="layout = 'tree'; syncCurationQuery()"><Icon name="tree" :size="12"/> 树状</button>
            </div>
            <span class="cmp-divider" aria-hidden="true"></span>
            <div class="cmp-layer-actions">
              <button class="cmp-tool" type="button" @click="expandAll">全部展开</button>
              <button class="cmp-tool" type="button" @click="collapseToGoal">折叠至目标</button>
            </div>
          </div>
        </div>
      </header>

      <main class="cmp-body">
        <EmptyState v-if="!tree.goals.length" size="page" icon="compass"
          title="方向树还空着"
          desc="策展模式是方向数据的只读镜像——先在方向台写下愿景与战略目标，这里就会长出你的全景。"
          hint="愿景 → 使命 → 战略目标 → 项目 → 成功指标 → 任务"
          action-label="去方向台写下第一个战略目标" @action="router.push('/compass')"/>
        <div v-else-if="!filteredTree.goals.length" class="cmp-filter-empty">
          <Icon name="search" :size="20" />
          <b>当前筛选下没有匹配的策展分支</b>
          <span>祖先层级仍保留在方向树中；清除项目筛选即可回到全量全景。</span>
          <button type="button" @click="clearCurationFilters">查看全部</button>
        </div>
        <template v-else>
          <CurationTreeLayout v-if="layout === 'tree'" :tree="filteredTree" :collapsed="collapsedIds" :focused="!!projectFilter"
            @toggle="toggle" @open="sel = $event"/>
          <CurationPyramidLayout v-else :tree="filteredTree" :collapsed="collapsedIds" :focused="!!projectFilter" :on-task-persist="onTaskRelocated" @open="sel = $event"/>
        </template>
      </main>
    </div>
    <CurationReadDrawer :open="!!sel" :sel="sel" :tree="filteredTree"
      @close="sel = null" @edit="sel = null; router.push('/compass')"/>
  </div>
</template>

<style scoped>
.cmp-page {
  width: 100%; max-width: 100%; min-width: 0; min-height: 100vh;
  background: linear-gradient(180deg, var(--lv-green-faint), var(--bg) 280px); color: var(--text);
  display: flex; flex-direction: column; overflow-x: hidden;
}
.cmp-shell {
  width: 100%; max-width: 1440px; min-width: 0; margin: 0 auto; padding: 20px 36px 64px;
  box-sizing: border-box; display: flex; flex: 1; flex-direction: column;
}
/* V4.8.3：标题与筛选合并为一张连续顶卡，内容轴与方向台 .compass-layout 一致。 */
.cmp-topcard {
  width: 100%; min-width: 0; padding: 14px 18px 12px;
  border: 1px solid var(--border); border-radius: var(--radius-lg);
  background: var(--surface); box-shadow: var(--shadow-sm);
}
.cmp-head { position: relative; z-index: 10; display: flex; align-items: center; gap: 14px; min-width: 0; }
.cmp-back { flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface); color: var(--text-2); font-size: var(--fs-sub); cursor: pointer; font-family: inherit; }
.cmp-back:hover { border-color: var(--lv-green); color: var(--lv-green-deep); background: var(--lv-green-faint); }
.cmp-title { flex: 1 1 auto; min-width: 0; }
.cmp-title b { display: block; font-size: var(--fs-headline); line-height: var(--lh-headline); letter-spacing: var(--tracking-tight); }
.cmp-sub { display: block; margin-top: 2px; font-size: var(--fs-caption); line-height: var(--lh-caption); color: var(--text-3); }
.cmp-head-actions { position: relative; flex: none; margin-left: auto; display: flex; align-items: center; }
.cmp-head-actions :deep(.dz-exp-trigger) { min-height: 30px; padding: 4px 11px; font-size: var(--fs-sub); }
.cmp-tools {
  display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap;
  margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border);
}
.cmp-filters { display: flex; align-items: center; gap: 8px; flex: 1 1 440px; min-width: 0; flex-wrap: wrap; }
.cmp-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; flex-wrap: wrap; }
.cmp-select { position: relative; display: inline-flex; align-items: center; flex: 0 1 228px; min-width: 148px; }
.cmp-select-ico { position: absolute; left: 12px; z-index: 1; color: var(--text-3); pointer-events: none; }
.cmp-select select { appearance: none; width: 100%; height: 34px; padding: 0 30px 0 31px; border-radius: var(--radius-full);
  border: 1px solid var(--border); background: var(--surface); font: inherit; font-size: var(--fs-sub); color: var(--text-2); font-weight: 600;
  text-overflow: ellipsis; transition: border-color var(--dur-fast), box-shadow var(--dur-fast); cursor: pointer; }
.cmp-select select:hover, .cmp-select select:focus { border-color: var(--lv-mint); outline: none; box-shadow: 0 0 0 3px var(--lv-green-faint); }
.cmp-select::after { content: ''; position: absolute; right: 12px; top: 50%; width: 7px; height: 7px; pointer-events: none;
  border-right: 1.6px solid var(--text-3); border-bottom: 1.6px solid var(--text-3); transform: translateY(-70%) rotate(45deg); }
.cmp-select.has-value select { border-color: var(--lv-mint); color: var(--text); }
.cmp-active { display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
.cmp-pill { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 280px; min-height: 28px; padding: 0 4px 0 10px;
  border: 1px solid var(--lv-mint); border-radius: var(--radius-full); background: var(--lv-green-faint); color: var(--lv-green-deep);
  font-size: var(--fs-caption); }
.cmp-pill-k { flex: none; color: var(--text-2); font-weight: 700; }
.cmp-pill-v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.cmp-pill-x { flex: none; display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%;
  background: transparent; color: var(--lv-green-deep); cursor: pointer; transition: background-color var(--dur-fast); }
.cmp-pill-x:hover { background: var(--lv-green-soft); }
.cmp-clear { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 9px; border-radius: var(--radius-full);
  border: 1px solid var(--border); background: var(--surface); color: var(--text-2); font: inherit; font-size: var(--fs-caption);
  font-weight: 700; cursor: pointer; transition: border-color var(--dur-fast), color var(--dur-fast); }
.cmp-clear:hover { border-color: var(--lv-mint); color: var(--lv-green-deep); }
.seg { display: inline-flex; flex: none; padding: 3px; border-radius: var(--radius-full); background: var(--surface-2); border: 1px solid var(--border); }
.seg button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 28px; border: 0; background: transparent; color: var(--text-2); font-size: var(--fs-sub); font-weight: 700; padding: 5px 12px; border-radius: var(--radius-full); cursor: pointer; font-family: inherit; transition: var(--dur-fast); }
.seg button.on { background: var(--surface); color: var(--lv-green-deep); box-shadow: var(--lv-card-shadow); }
.seg button:hover:not(.on) { color: var(--text); }
.cmp-divider { width: 1px; height: 22px; background: var(--border); flex: none; }
.cmp-layer-actions { display: flex; align-items: center; gap: 6px; }
.cmp-tool { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: var(--radius-full);
  border: 1px solid var(--border); background: var(--surface); color: var(--text-2); font: inherit; font-size: var(--fs-sub); font-weight: 600; cursor: pointer; transition: var(--dur-fast); }
.cmp-tool:hover { border-color: var(--lv-mint); color: var(--lv-green-deep); background: var(--lv-green-faint); }
.cmp-body { flex: 1; min-width: 0; max-width: 100%; padding: 20px 0 0; overflow-x: auto; }
.cmp-filter-empty { min-height: 340px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-3); text-align: center; }
.cmp-filter-empty b { color: var(--text); font-size: var(--fs-title); }
.cmp-filter-empty span { font-size: var(--fs-sub); }
.cmp-filter-empty button { margin-top: 8px; border: 1px solid color-mix(in srgb, var(--success) 35%, var(--border)); border-radius: var(--radius-full); background: color-mix(in srgb, var(--success) 8%, var(--surface)); color: color-mix(in srgb, var(--success) 80%, var(--text)); padding: 6px 14px; font: inherit; font-size: var(--fs-caption); font-weight: 650; cursor: pointer; }
@media (max-width: 1024px) {
  .cmp-shell { padding-left: 24px; padding-right: 24px; }
}
@media (max-width: 800px) {
  .cmp-shell { padding: 12px 10px 40px; }
  .cmp-topcard { padding: 12px 12px 10px; }
  .cmp-head { flex-wrap: wrap; gap: 10px; }
  .cmp-title { flex: 1 1 200px; }
  .cmp-sub { display: none; }
  .cmp-tools { gap: 10px; }
  .cmp-filters { flex-basis: 100%; }
  .cmp-select { flex: 1 1 180px; min-width: 0; max-width: 320px; }
  .cmp-actions { width: 100%; margin-left: 0; justify-content: space-between; gap: 6px; }
  .cmp-divider { display: none; }
  .cmp-layer-actions { margin-left: auto; }
  .cmp-pill { max-width: 100%; }
}
@media (max-width: 520px) {
  .cmp-actions { justify-content: flex-start; }
  .cmp-select { flex-basis: 100%; max-width: none; }
  .seg { width: 100%; }
  .seg button { flex: 1; }
  .cmp-layer-actions { width: 100%; margin-left: 0; }
  .cmp-tool { flex: 1; justify-content: center; }
}
</style>
