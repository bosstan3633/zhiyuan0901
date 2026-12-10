<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import type { TaskCard, TaskStatusDef } from '@/shared/models'
import { isTaskDone, taskStatusOf } from '@/shared/utils/taskStatus'

const props = withDefaults(defineProps<{
  tasks: TaskCard[]
  projectNames: Map<string, string>
  metricNames: Map<string, string>
  statuses: TaskStatusDef[]
  groupByProject?: boolean
}>(), { groupByProject: false })

const emit = defineEmits<{
  (e: 'open-task', task: TaskCard): void
  (e: 'set-status', taskId: string, statusId: string): void
}>()

const columns = computed(() => [...props.statuses]
  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-CN'))
  .map(status => ({
    id: status.id,
    label: status.name,
    color: status.color,
    terminal: !!status.terminal,
    hint: status.terminal ? '拖到这里标记完成' : '拖到这里改状态',
  })))

const dragId = ref('')
const overStatus = ref('')

const grouped = computed(() => {
  const map: Record<string, TaskCard[]> = {}
  for (const column of columns.value) map[column.id] = []
  for (const task of props.tasks) {
    const statusId = taskStatusOf({ taskStatuses: props.statuses }, task)?.id
    if (statusId && map[statusId]) map[statusId].push(task)
  }
  for (const rows of Object.values(map)) {
    rows.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((b.createdAt || 0) - (a.createdAt || 0)))
  }
  return map
})

const projectGroups = computed(() => {
  const seen = new Set<string>()
  const groups: { key: string; name: string }[] = []
  for (const task of props.tasks) {
    if (!task.projectId || !props.projectNames.has(task.projectId) || seen.has(task.projectId)) continue
    seen.add(task.projectId)
    groups.push({ key: task.projectId, name: props.projectNames.get(task.projectId) || '未关联项目' })
  }
  groups.push({ key: '__none__', name: '未关联项目' })
  return groups
})

function groupsInColumn(statusId: string): { key: string; name: string; tasks: TaskCard[] }[] {
  const source = grouped.value[statusId] || []
  const out = projectGroups.value.map(group => ({
    ...group,
    tasks: group.key === '__none__'
      ? source.filter(task => !task.projectId || !props.projectNames.has(task.projectId))
      : source.filter(task => task.projectId === group.key),
  }))
  return out.filter(group => group.key === '__none__' || group.tasks.length > 0)
}

function isDone(task: TaskCard): boolean {
  return isTaskDone({ taskStatuses: props.statuses }, task)
}

function projectLabel(task: TaskCard): string {
  return (task.projectId && props.projectNames.get(task.projectId)) || '未挂项目'
}

function metricLabel(task: TaskCard): string {
  return (task.metricId && props.metricNames.get(task.metricId)) || ''
}

function dateLabel(task: TaskCard): string {
  if (!task.dueDate) return '未落图'
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(task.dueDate)
  return match ? `落图 ${Number(match[1])}/${Number(match[2])}` : task.dueDate
}

function onDragStart(event: DragEvent, task: TaskCard): void {
  dragId.value = task.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', task.id)
  }
}

function onDrop(statusId: string): void {
  overStatus.value = ''
  const id = dragId.value
  dragId.value = ''
  if (id) emit('set-status', id, statusId)
}
</script>

<template>
  <div class="task-board-view" aria-label="任务看板">
    <section
      v-for="column in columns"
      :key="column.id"
      class="tb-col"
      :class="{ over: overStatus === column.id, 'is-terminal': column.terminal }"
      :style="{ '--task-status': column.color }"
      @dragover.prevent
      @dragenter.prevent="overStatus = column.id"
      @dragleave.self="overStatus = ''"
      @drop.prevent="onDrop(column.id)"
    >
      <header class="tb-col-head">
        <span class="tb-dot" />
        <b>{{ column.label }}</b>
        <em>{{ grouped[column.id]?.length || 0 }}</em>
        <small>{{ column.hint }}</small>
      </header>
      <div class="tb-col-list">
        <template v-if="groupByProject">
          <section v-for="group in groupsInColumn(column.id)" :key="group.key" class="tb-group">
            <header class="tb-group-head">
              <span><Icon name="package" :size="11" />{{ group.name }}</span>
              <em>{{ group.tasks.length }}</em>
            </header>
            <article
              v-for="task in group.tasks"
              :key="task.id"
              class="tb-card"
              :class="{ 'is-done': isDone(task) }"
              draggable="true"
              tabindex="0"
              @dragstart="onDragStart($event, task)"
              @dragend="dragId = ''; overStatus = ''"
              @click="emit('open-task', task)"
              @keydown.enter.prevent="emit('open-task', task)"
            >
              <div class="tb-title">
                <Icon v-if="task.pinned" name="pin" :size="11" />
                {{ task.title }}
              </div>
              <div class="tb-meta">
                <span>{{ projectLabel(task) }}</span>
                <span v-if="metricLabel(task)">› {{ metricLabel(task) }}</span>
              </div>
              <footer>
                <span :class="{ scheduled: !!task.dueDate }"><Icon name="calendar" :size="11" />{{ dateLabel(task) }}</span>
                <button
                  v-if="!isDone(task)"
                  type="button"
                  title="标记完成"
                  @click.stop="emit('set-status', task.id, columns.find(column => column.terminal)?.id || '')"
                ><Icon name="check" :size="11" /></button>
              </footer>
            </article>
            <div v-if="!group.tasks.length" class="tb-group-empty">拖入任务归到此项目</div>
          </section>
        </template>
        <template v-else>
          <article
            v-for="task in grouped[column.id] || []"
            :key="task.id"
            class="tb-card"
            :class="{ 'is-done': isDone(task) }"
            draggable="true"
            tabindex="0"
            @dragstart="onDragStart($event, task)"
            @dragend="dragId = ''; overStatus = ''"
            @click="emit('open-task', task)"
            @keydown.enter.prevent="emit('open-task', task)"
          >
            <div class="tb-title">
              <Icon v-if="task.pinned" name="pin" :size="11" />
              {{ task.title }}
            </div>
            <div class="tb-meta">
              <span :class="{ missing: !task.projectId || !projectNames.has(task.projectId) }">{{ projectLabel(task) }}</span>
              <span v-if="metricLabel(task)">› {{ metricLabel(task) }}</span>
            </div>
            <footer>
              <span :class="{ scheduled: !!task.dueDate }"><Icon name="calendar" :size="11" />{{ dateLabel(task) }}</span>
              <button
                v-if="!isDone(task)"
                type="button"
                title="标记完成"
                @click.stop="emit('set-status', task.id, columns.find(column => column.terminal)?.id || '')"
              ><Icon name="check" :size="11" /></button>
            </footer>
          </article>
        </template>
        <div v-if="!groupByProject && !(grouped[column.id] || []).length" class="tb-empty">
          <Icon name="clipboard" :size="16" />
          <span>{{ column.hint }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.task-board-view {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
  min-height: 560px;
  overflow-x: auto;
}
.tb-col {
  display: flex;
  min-width: 0;
  min-height: 560px;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--work-border);
  border-radius: var(--work-panel-radius);
  background: var(--work-surface-panel);
  transition: border-color var(--dur), box-shadow var(--dur);
}
.tb-col.over { border-color: var(--task-status, var(--accent)); box-shadow: inset 0 0 0 1px var(--task-status, var(--accent)); }
.tb-col-head {
  display: grid;
  grid-template-columns: 8px auto auto minmax(0, 1fr);
  align-items: center;
  gap: 7px;
  padding: 11px 12px;
  border-bottom: 1px solid var(--border);
}
.tb-dot { width: 8px; height: 8px; border-radius: 99px; background: var(--task-status, var(--text-3)); }
.tb-col-head b { color: var(--text); font-size: var(--fs-caption); }
.tb-col-head em { color: var(--text-3); font-size: var(--fs-micro); font-style: normal; }
.tb-col-head small {
  overflow: hidden;
  color: var(--text-4);
  font-size: var(--fs-micro);
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tb-col-list {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 7px;
  overflow: auto;
  padding: 8px;
}
.tb-group { display: flex; flex-direction: column; gap: 6px; }
.tb-group + .tb-group { margin-top: 2px; }
.tb-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 3px 2px;
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.tb-group-head span { display: inline-flex; min-width: 0; align-items: center; gap: 4px; font-weight: 600; }
.tb-group-head span :deep(svg) { flex: none; color: var(--accent); }
.tb-group-head em { color: var(--text-3); font-style: normal; font-variant-numeric: tabular-nums; }
.tb-group-empty {
  display: grid;
  min-height: 42px;
  place-items: center;
  border: 1px dashed var(--border);
  border-radius: 8px;
  color: var(--text-4);
  font-size: var(--fs-tiny);
}
.tb-card {
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--work-border);
  border-left: 3px solid var(--task-status, var(--work-border));
  border-radius: var(--work-card-radius);
  background: var(--surface-2);
  cursor: pointer;
  transition: background var(--dur), box-shadow var(--dur);
}
.tb-card:hover { background: var(--surface); box-shadow: var(--shadow-sm); }
.tb-card:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
.tb-card.is-done { opacity: 0.72; }
.tb-title { display: flex; align-items: flex-start; gap: var(--sp-1); color: var(--text); font-size: var(--fs-work-sub); font-weight: 600; line-height: 1.5; }
.tb-title :deep(svg) { flex: none; margin-top: 3px; color: var(--accent); }
.tb-meta { display: flex; flex-wrap: wrap; gap: var(--sp-1); margin-top: 5px; color: var(--text-3); font-size: var(--fs-work-meta); }
.tb-meta .missing { color: var(--danger); }
.tb-card footer { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); margin-top: 8px; color: var(--text-3); font-size: var(--fs-work-meta); }
.tb-card footer span { display: inline-flex; align-items: center; gap: var(--sp-1); }
.tb-card footer span.scheduled { color: var(--accent-ink); }
.tb-card footer button { display: inline-grid; width: 21px; height: 21px; place-items: center; padding: 0; border: 1px solid var(--work-border); border-radius: var(--work-control-radius); background: var(--surface); color: var(--text-3); cursor: pointer; }
.tb-card footer button:hover { border-color: var(--accent); color: var(--accent); }
.tb-card footer button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
.tb-empty { display: flex; flex: 1; align-items: center; justify-content: center; gap: 6px; min-height: 90px; border: 1px dashed var(--border); border-radius: 9px; color: var(--text-4); font-size: var(--fs-caption); }
@media (max-width: 900px) {
  .task-board-view { grid-auto-columns: minmax(240px, 86vw); grid-auto-flow: column; grid-template-columns: none; overflow-x: auto; }
  .tb-col { min-height: 420px; }
}
</style>
