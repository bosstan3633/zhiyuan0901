<script setup lang="ts">
/**
 * V3.9.33（批 A 用户反馈）：策展模式 · 金字塔布局 = **隶属关系结构图**。
 * 愿景 → 使命 → 战略目标 → 项目 → 成功指标：五级 org-chart 连线（横轨 + 垂直落线），
 * 谁属于谁一眼可辨——不再只是「按层平铺」；任务明细切「树状」布局看。
 * 与树状布局消费同一棵 CurationTree（同源）；点击节点开只读抽屉。
 *
 * V3.9.33+（本次修复）：任务在金字塔上可拖拽——指标卡直接列出前 4 条任务（可拖）、
 * 未归档任务以列表呈现（可拖到任意指标卡上归位）；数据落盘沿用与方向台相同的
 * useTaskRelocationDnd 双写归属（task.metricId + metric.taskIds + updatedAt + 落盘回调）。
 * 仍守住「跨项目拒绝」红线。
 */
import { computed, reactive } from 'vue'
import type { CurationSel, CurationTree, CurationMetricNode } from '@/shared/utils/compassCurationModel'
import { useAppStore } from '@/newtab/stores/app'
import { useTaskRelocationDnd } from '@/newtab/views/useTaskRelocationDnd'
import type { TaskCard } from '@/shared/models'

const props = defineProps<{
  tree: CurationTree
  collapsed: Set<string>
  /** V4.3.6：项目筛选聚焦态——愿景/使命与目标层降级为背景 */
  focused?: boolean
  /** V4.8.4：嵌入方向台第三视图（不再独立成页） */
  embedded?: boolean
  /** V3.9.34（需求拍板）：任务拖拽归位的落盘回调由宿主传入——本组件不直调 store 落盘，
   *  与「策展页零直写」红线（R189-4 重指口径）保持一致：所有写库只经 useTaskRelocationDnd。 */
  onTaskPersist: () => void
}>()

const emit = defineEmits<{ open: [sel: CurationSel] }>()

const allMetrics = computed(() =>
  props.tree.goals.flatMap(g => g.projects.flatMap(P => P.metrics)))
const allTasks = computed(() =>
  allMetrics.value.reduce((s, M) => s + M.totalCount, 0) + props.tree.orphans.length)

/* ===== 任务拖拽归位（与方向台同一套口径） ===== */
const appStore = useAppStore()
const dnd = reactive(useTaskRelocationDnd({ d: () => appStore.data!, persist: props.onTaskPersist }))

function onTaskDragStart(e: DragEvent, t: TaskCard) {
  e.stopPropagation()
  dnd.onTaskDragStart(e, t)
}
function onMetricDragOver(e: DragEvent, m: CurationMetricNode) {
  if (!dnd.dragTaskId) return
  e.preventDefault()
  e.stopPropagation()
  dnd.onLaneDragOver(e, m.metric.id)
}
function onMetricDragLeave(e: DragEvent, m: CurationMetricNode) {
  dnd.onLaneDragLeave(e, m.metric.id)
}
function onMetricDrop(e: DragEvent, m: CurationMetricNode) {
  e.preventDefault()
  e.stopPropagation()
  dnd.onLaneDrop(e, m.metric.id)
}
</script>

<template>
  <div class="cpl" :class="{ focused, embedded }">
    <!-- V4.3.6：根脉带（与树状布局同一形态，愿景/使命压缩为一条横带） -->
    <div class="cpl-rootband">
      <div class="cpl-rootcell" role="button" tabindex="0" @click="emit('open', { kind: 'vision' })" @keydown.enter="emit('open', { kind: 'vision' })">
        <span class="cpl-eyebrow"><i></i>愿景</span>
        <span class="cpl-root-text">{{ tree.vision || '尚未填写愿景' }}</span>
        <span class="cpl-root-link">详情 ›</span>
      </div>
      <div class="cpl-rootcell" role="button" tabindex="0" @click="emit('open', { kind: 'mission' })" @keydown.enter="emit('open', { kind: 'mission' })">
        <span class="cpl-eyebrow blue"><i></i>使命</span>
        <span class="cpl-root-text">{{ tree.mission || '尚未填写使命' }}</span>
        <span class="cpl-root-link">详情 ›</span>
      </div>
    </div>
    <div class="cpl-trunk" aria-hidden="true"></div>

    <!-- 隶属关系 org-chart：使命 → 战略目标 → 项目 → 成功指标，连线即归属 -->
    <div class="org" v-if="tree.goals.length">
      <ul class="org-lv">
        <li v-for="(g, gi) in tree.goals" :key="g.dir.id">
          <div class="cv-card node goal" role="button" tabindex="0"
            @click="emit('open', { kind: 'goal', goal: g })" @keydown.enter="emit('open', { kind: 'goal', goal: g })">
            <b>{{ gi + 1 }}. {{ g.dir.name || '未命名战略目标' }}</b>
            <small>{{ g.projects.length }} 项目 · {{ g.projects.reduce((s, P) => s + P.totalCount, 0) }} 任务</small>
          </div>
          <ul class="org-lv" v-if="g.projects.length && !collapsed.has('g' + g.dir.id)">
            <li v-for="P in g.projects" :key="P.project.id">
              <div class="cv-card node proj" role="button" tabindex="0"
                @click="emit('open', { kind: 'project', node: P })" @keydown.enter="emit('open', { kind: 'project', node: P })">
                <div class="np"><b>{{ P.project.name || '未命名项目' }}</b><span v-if="P.project.isFocused" class="badge">主攻</span></div>
                <span class="bar"><span :style="{ width: P.progress + '%' }"></span></span>
                <small>{{ P.doneCount }}/{{ P.totalCount }} · {{ P.progress }}%<template v-if="P.stalled"> · ⚠停滞</template></small>
              </div>
              <ul class="org-lv" v-if="P.metrics.length">
                <li v-for="M in P.metrics" :key="M.metric.id">
                  <div class="cv-card node met" role="button" tabindex="0"
                    :class="{ 'drop-target': dnd.dropTip && dnd.dropTip.id === M.metric.id && dnd.dropTip.mode === 'in' }"
                    @click="emit('open', { kind: 'metric', node: M })" @keydown.enter="emit('open', { kind: 'metric', node: M })"
                    @dragover="onMetricDragOver($event, M)" @dragleave="onMetricDragLeave($event, M)" @drop="onMetricDrop($event, M)">
                    <b>{{ M.metric.title || '未命名指标' }}</b>
                    <small :class="{ warn: !M.totalCount }">{{ M.totalCount ? M.doneCount + '/' + M.totalCount + ' · ' + M.progress + '%' : '⚠ 缺任务' }}</small>
                    <small v-if="M.metric.target" class="target" :title="M.metric.target">{{ M.metric.target }}</small>
                    <span class="bar metric" aria-hidden="true"><span :style="{ width: M.progress + '%' }"></span></span>
                    <!-- 挂载的任务列表（可拖拽改归属） -->
                    <template v-if="M.tasks.length">
                      <div class="met-tasks" data-a11y-container @click.stop>
                        <button v-for="(tn, ti) in M.tasks.slice(0, 4)" :key="tn.task.id" type="button" class="met-task-item" draggable="true"
                          :class="['task-' + tn.status, { dragging: dnd.dragTaskId === tn.task.id }]"
                          @dragstart="onTaskDragStart($event, tn.task)" @dragend="dnd.onDragEnd()"
                          @click.stop="emit('open', { kind: 'task', node: tn })" :title="tn.task.title">
                          <span class="met-task-dot" aria-hidden="true"></span>
                          <span>{{ ti + 1 }}. {{ tn.task.title }}</span>
                        </button>
                        <button v-if="M.tasks.length > 4" type="button" class="met-more" @click.stop="emit('open', { kind: 'metric', node: M })">+{{ M.tasks.length - 4 }} 更多</button>
                      </div>
                    </template>
                  </div>
                </li>
              </ul>
            </li>
          </ul>
        </li>
      </ul>
    </div>

    <!-- 未归档任务区：明细罗列 + 可拖入上方任意指标卡归位 -->
    <div v-if="tree.orphans.length" class="tier">
      <div class="orph-drop-zone">
        <div class="orph-title" role="button" tabindex="0" @click="emit('open', { kind: 'orphans' })" @keydown.enter="emit('open', { kind: 'orphans' })">
          散叶 · 未归档任务 <span class="count">{{ tree.orphans.length }} 件 · 拖到上方指标卡即归位</span>
        </div>
        <div class="orph-tasks" role="list">
          <button v-for="(tn, ti) in tree.orphans" :key="tn.task.id" type="button" class="orph-task-item" draggable="true"
            role="listitem" :class="['task-' + tn.status, { dragging: dnd.dragTaskId === tn.task.id }]"
            @dragstart="onTaskDragStart($event, tn.task)" @dragend="dnd.onDragEnd()"
            @click="emit('open', { kind: 'task', node: tn })" :title="tn.task.title">
            <span class="met-task-dot" aria-hidden="true"></span>
            <span>{{ ti + 1 }}. {{ tn.task.title }}</span>
          </button>
        </div>
      </div>
    </div>
    <p class="cap">连线即隶属：战略目标 → 项目 → 成功指标 · 任务 ×{{ allTasks }}（明细切「树状」）· 空格 / 中键拖动画布查看全局 · 点击节点看只读详情</p>
  </div>
</template>

<style scoped>
/* 宽树只在金字塔自己的横向滚动域里展开，不能把页面撑出屏幕。 */
.cpl {
  width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box;
  padding: 4px 0 0;
  overflow-x: auto; overflow-y: hidden;
  overscroll-behavior-inline: contain;
}
.cpl.embedded { padding-top: 0; }
/* 嵌入方向台第三视图后，横向平移交给外层画布视口统一处理；
   否则内层横向滚动会吃掉手柄拖拽，表现为“竖向能拖、横向不动”。 */
.cpl.embedded { overflow: visible; }
.tier { display: flex; justify-content: center; margin: 0 0 6px; }
/* V4.3.6 根脉带 */
.cpl-rootband { position: relative; display: flex; max-width: 100%; margin: 0 auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: 16px;
  box-shadow: var(--lv-card-shadow); overflow: hidden; transition: opacity var(--dur-fast), box-shadow var(--dur-fast); }
.cpl-rootcell { position: relative; flex: 1; display: flex; align-items: center; gap: 10px; padding: 12px 20px; min-width: 0; cursor: pointer; transition: background var(--dur-fast); }
.cpl-rootcell:hover { background: var(--lv-green-faint); }
.cpl-rootcell + .cpl-rootcell::before { content: ''; position: absolute; left: 0; top: 14px; bottom: 14px; width: 1px;
  background: linear-gradient(transparent, var(--border) 25%, var(--border) 75%, transparent); }
.cpl-eyebrow { flex: none; display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-caption); font-weight: 700; letter-spacing: .14em; color: var(--lv-green-deep); }
.cpl-eyebrow i { width: 5px; height: 5px; border-radius: 50%; background: var(--lv-green); box-shadow: 0 0 0 3px color-mix(in srgb, var(--lv-green) 12%, transparent); }
.cpl-eyebrow.blue { color: var(--info-blue); }
.cpl-eyebrow.blue i { background: var(--info-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--info-blue) 14%, transparent); }
.cpl-root-text { font-size: var(--fs-title); font-weight: 600; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); }
.cpl-root-link { flex: none; margin-left: auto; font-size: var(--fs-caption); color: var(--text-3); opacity: 0; transition: var(--dur-fast); }
.cpl-rootcell:hover .cpl-root-link { opacity: 1; color: var(--lv-green); }
.cpl-trunk { width: 2px; height: 30px; margin: 0 auto 6px; background: linear-gradient(var(--lv-mint), var(--lv-rail)); position: relative; }
.cpl-trunk::after { content: ''; position: absolute; left: 50%; bottom: -4px; transform: translateX(-50%);
  width: 8px; height: 8px; border-radius: 50%; background: var(--lv-green); box-shadow: 0 0 0 5px color-mix(in srgb, var(--lv-green) 12%, transparent); }
/* V4.3.6 聚焦态：根脉带与目标层降级为背景 */
.cpl.focused .cpl-rootband { opacity: .72; box-shadow: none; }
.cpl.focused .cpl-root-text { font-size: var(--fs-sub); color: var(--text-2); }
.cpl.focused .cpl-trunk { height: 18px; }
.cpl.focused .node.goal { opacity: .82; box-shadow: none; }
.cpl.focused .node.proj { border-color: var(--lv-mint); box-shadow: var(--lv-card-shadow-hover); }
.cv-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md, 10px); padding: 8px 12px; cursor: pointer; transition: border-color var(--dur-fast, 120ms), background var(--dur-fast, 120ms); white-space: normal; word-wrap: break-word; overflow-wrap: anywhere; }
.cv-card:hover { border-color: var(--lv-green); background: var(--lv-green-faint); }
.cv-card:focus-visible { outline: 2px solid var(--lv-green); outline-offset: 1px; }

/* ── org-chart 连线（经典 CSS 树）：横轨 + 垂直落线 + 父级中缝引用线 ── */
.org { width: max-content; min-width: 100%; box-sizing: border-box; padding: 0 12px; }
ul.org-lv {
  width: max-content; min-width: 100%; box-sizing: border-box;
  display: flex; justify-content: center; list-style: none;
  margin: 0; padding: 26px 0 0; position: relative;
}
ul.org-lv::before { content: ''; position: absolute; top: 0; left: 50%; width: 0; height: 26px; border-left: 1px solid var(--border-strong); }
.org-lv li { display: flex; flex-direction: column; align-items: center; position: relative; padding: 26px 12px 0; }
.org-lv li::before, .org-lv li::after { content: ''; position: absolute; top: 0; right: 50%; width: 50%; height: 26px; border-top: 1px solid var(--border-strong); }
.org-lv li::after { right: auto; left: 50%; border-left: 1px solid var(--border-strong); }
.org-lv li:first-child::before { border-top: 0; }
.org-lv li:last-child::after { border-top: 0; }
.org-lv li:last-child::before { border-right: 1px solid var(--border-strong); border-radius: 0 8px 0 0; }
.org-lv li:first-child::after { border-radius: 8px 0 0 0; }
.org-lv li:only-child { padding-top: 26px; }
.org-lv li:only-child::before { display: none; }
.org-lv li:only-child::after { width: 0; border-top: 0; }

.node { display: flex; flex-direction: column; gap: 3px; min-width: 168px; max-width: 250px; }
.node.goal { border-left: 3px solid var(--lv-green); min-width: 200px; }
.node.goal b, .node.proj b, .node.met b { color: var(--text); font-size: var(--fs-body); overflow-wrap: anywhere; word-break: break-word; }
.node.proj .np { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.badge { flex: none; font-size: var(--fs-tiny); font-weight: 700; color: var(--lv-green-deep); border: 1px solid var(--lv-mint); border-radius: 999px; padding: 0 7px; }
.node small { color: var(--text-3); font-size: var(--fs-caption); }
.node small.warn { color: var(--warning); }
.node .target { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node .bar { display: block; height: 3px; border-radius: 999px; background: var(--surface-3); overflow: hidden; }
.node .bar span { display: block; height: 100%; background: var(--lv-green); }
.node .bar.metric { width: 100%; height: 4px; margin-top: 1px; }
.orph { display: inline-flex; align-items: center; gap: 10px; border-style: dashed; }
.orph b { color: var(--text); font-size: var(--fs-body); }
.orph small { color: var(--text-3); font-size: var(--fs-caption); }
.cap { text-align: center; color: var(--text-4); font-size: var(--fs-caption); margin: 22px 0 0; }

/* ===== 成功指标下的任务列表与未归档任务拖拽区 ===== */
.met-tasks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; margin-top: 4px; }
.met-task-item, .orph-task-item {
  display: flex; align-items: flex-start; gap: 5px;
  font-size: var(--fs-caption); color: var(--text-2);
  padding: 4px 6px; background: var(--tag-info-bg); border-radius: 5px;
  cursor: grab; overflow-wrap: break-word; word-break: break-word;
  border: 1px solid transparent; font-family: inherit; text-align: left; width: 100%; min-width: 0;
}
.met-task-item:hover, .orph-task-item:hover { background: var(--surface-4); }
.met-task-dot { flex: none; width: 5px; height: 5px; margin-top: 6px; border-radius: 50%; background: var(--tag-info-text); }
.met-task-item.task-done, .orph-task-item.task-done { background: var(--surface-3); color: var(--text-3); }
.met-task-item.task-done .met-task-dot, .orph-task-item.task-done .met-task-dot { background: var(--text-3); }
.met-task-item.task-doing, .orph-task-item.task-doing { border-left: 2px solid var(--lv-green); background: var(--lv-green-faint); color: var(--text); }
.met-task-item.task-doing .met-task-dot, .orph-task-item.task-doing .met-task-dot { background: var(--lv-green); box-shadow: 0 0 0 2px var(--lv-green-soft); }
.met-task-item.task-stale, .orph-task-item.task-stale { border-color: color-mix(in srgb, var(--warning) 35%, var(--border)); background: var(--warning-bg-soft); }
.met-task-item.task-stale .met-task-dot, .orph-task-item.task-stale .met-task-dot { background: var(--warning); }
.met-more { grid-column: 1 / -1; text-align: center; color: var(--text-3); font-size: var(--fs-micro); border: none; background: none; font-family: inherit; cursor: pointer; padding: 2px 0; }
.met-more:hover { color: var(--lv-green-deep); }

.orph-drop-zone { max-width: 800px; padding: 8px 12px; background: var(--surface-2); border-radius: var(--radius-sm); }
.orph-title { font-size: var(--fs-body); color: var(--text); font-weight: 600; margin-bottom: 6px; display: flex; align-items: center; gap: 6px; }
.orph-title .count { font-size: var(--fs-caption); color: var(--text-3); font-weight: normal; }
.orph-tasks { display: flex; gap: 6px; flex-wrap: wrap; }

/* 拖拽反馈：落点高亮 + 拖拽源半透明 */
.node.met.drop-target { border-color: var(--lv-green); background: var(--lv-green-faint); box-shadow: 0 0 0 2px var(--lv-green-soft); }
.met-task-item.dragging, .orph-task-item.dragging { opacity: var(--opacity-disabled); }
.orph-task-item { max-width: 240px; }
.orph-tasks .orph-task-item { width: auto; }
</style>
