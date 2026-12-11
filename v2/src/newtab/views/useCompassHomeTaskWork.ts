/**
 * V4.7.9（T3）：调度台任务工作面子域（自 useCompassHome.ts 拆出）
 * 职责：任务筛选/排序/分组、日历与三件事双向排期、状态切换、项目/指标归属弹窗、今日重点替换。
 */
import { ref, computed, watch, type ComputedRef } from 'vue'
import type { AppData, FocusSlot, Project, TaskCard, TopicCard } from '@/shared/models'
import { showToast } from '@/shared/components/toast'
import {
  enterFocusTaskStatus,
  isTaskDone,
  restoreFocusTaskStatus,
  setTaskStatusById,
  sortedTaskStatuses,
  taskStatusOf,
  toggleTaskDone,
} from '@/shared/utils/taskStatus'
import { addManualFocus, addManualTopicFocus } from '@/shared/utils/focusSuggest'
import { useCompass } from '../stores/compass'
import { scheduleCardDate } from '@/shared/storage/planSchedule'
import { isTopicDone, toggleTopicDone } from '@/shared/utils/topicStatus'
import {
  FOCUS_LIMIT,
  activeFocusSlots,
  clearedFocusSlot,
  detachFocusTaskFromDate,
  detachFocusTopicFromDate,
  normalizedFocusSlots,
} from '@/shared/utils/focusSlots'

export type TaskWorkQuick = 'all' | 'noProject' | 'unplanned' | 'unarchived' | 'focus'
export type TaskWorkView = 'calendar' | 'board' | 'list' | 'timeline'
export type TaskWorkSort = 'recent' | 'unplanned' | 'due'
export type TaskWorkGroup = 'none' | 'project'

export interface CompassTaskWorkDeps {
  d: ComputedRef<AppData>
  store: { persist: () => void }
  allProjects: () => Project[]
  focusedProjects: ComputedRef<Project[]>
  liveTasks: ComputedRef<TaskCard[]>
  todayKey: ComputedRef<string>
  refreshWce?: () => void
  openTaskPreview: (task: TaskCard) => void
}

export function useCompassHomeTaskWork(deps: CompassTaskWorkDeps) {
  const { d, store, allProjects, focusedProjects, liveTasks, todayKey, refreshWce, openTaskPreview } = deps
  /* ★V4.9.3：未归档口径统一到任务面板的 taskArchiveIssue（未挂项目 / 项目失效 / 未挂指标 / 指标失效）。
     原先这里自己写 `!projectId || !metricId`，**漏了引用失效** ⇒ 同叫「未归档」两处数字对不上。 */
  const { taskArchiveIssue } = useCompass()

  const taskWorkSearch = ref('')
  const taskWorkProject = ref('')
  const taskWorkStatus = ref<'all' | string>('all')
  const taskWorkQuick = ref<TaskWorkQuick>('all')
  const taskWorkShowDone = ref(true)
  const taskWorkView = ref<TaskWorkView>('calendar')
  const taskWorkSort = ref<TaskWorkSort>('recent')
  const taskWorkGroup = ref<TaskWorkGroup>('none')
  watch(taskWorkView, view => { if (view === 'timeline') refreshWce?.() })

  const taskWorkProjectNames = computed(() =>
    new Map(allProjects().map(project => [project.id, project.name])))
  const taskWorkMetricNames = computed(() => {
    const map = new Map<string, string>()
    for (const direction of d.value.compass.directions) {
      for (const project of direction.projects) {
        for (const metric of project.metrics) map.set(metric.id, metric.title)
      }
    }
    return map
  })
  const taskWorkFocusIds = computed(() => new Set(focusedProjects.value.map(project => project.id)))
  const taskWorkProjectOptions = computed(() => {
    const counts = new Map<string, number>()
    for (const task of liveTasks.value) {
      if (task.projectId) counts.set(task.projectId, (counts.get(task.projectId) || 0) + 1)
    }
    return allProjects()
      .filter(project => counts.has(project.id))
      .map(project => ({ id: project.id, name: project.name, count: counts.get(project.id) || 0 }))
  })
  const taskWorkStatusOptions = computed(() => sortedTaskStatuses(d.value))
  const taskWorkCounts = computed(() => ({
    all: liveTasks.value.length,
    noProject: liveTasks.value.filter(task => !task.projectId || !taskWorkProjectNames.value.has(task.projectId)).length,
    unplanned: liveTasks.value.filter(task => !task.dueDate).length,
    unarchived: liveTasks.value.filter(task => !!taskArchiveIssue(task)).length,
    focus: liveTasks.value.filter(task => !!task.projectId && taskWorkFocusIds.value.has(task.projectId)).length,
  }))
  const taskWorkFiltered = computed(() => {
    const query = taskWorkSearch.value.trim().toLowerCase()
    const projectId = taskWorkProject.value
    const status = taskWorkStatus.value
    const quick = taskWorkQuick.value
    return liveTasks.value.filter(task => {
      if (status !== 'all' && taskStatusOf(d.value, task)?.id !== status) return false
      if (projectId && task.projectId !== projectId) return false
      if (query) {
        const haystack = [
          task.title,
          taskWorkProjectNames.value.get(task.projectId || '') || '',
          taskWorkMetricNames.value.get(task.metricId || '') || '',
        ].join(' ').toLowerCase()
        if (!haystack.includes(query)) return false
      }
      if (quick === 'noProject' && task.projectId && taskWorkProjectNames.value.has(task.projectId)) return false
      if (quick === 'unplanned' && task.dueDate) return false
      if (quick === 'unarchived' && !taskArchiveIssue(task)) return false
      if (quick === 'focus' && (!task.projectId || !taskWorkFocusIds.value.has(task.projectId))) return false
      return true
    })
  })

  const taskWorkSorted = computed(() => taskWorkFiltered.value.slice().sort((a, b) => {
    if (taskWorkSort.value === 'unplanned') {
      const delta = Number(!!a.dueDate) - Number(!!b.dueDate)
      if (delta) return delta
    } else if (taskWorkSort.value === 'due') {
      const delta = String(a.dueDate || '9999-99-99').localeCompare(String(b.dueDate || '9999-99-99'))
      if (delta) return delta
    }
    return (Number(b.pinned) - Number(a.pinned)) || ((b.createdAt || 0) - (a.createdAt || 0))
  }))

  const taskWorkListGroups = computed(() => {
    if (taskWorkGroup.value !== 'project') {
      return [{ key: '__all__', name: '全部任务', tasks: taskWorkSorted.value }]
    }
    const groups = new Map<string, { key: string; name: string; tasks: TaskCard[] }>()
    for (const project of allProjects()) {
      groups.set(project.id, { key: project.id, name: project.name, tasks: [] })
    }
    const unassigned = { key: '__none__', name: '未关联项目', tasks: [] as TaskCard[] }
    for (const task of taskWorkSorted.value) {
      const group = task.projectId ? groups.get(task.projectId) : undefined
      ;(group || unassigned).tasks.push(task)
    }
    return [...groups.values()].filter(group => group.tasks.length > 0).concat(unassigned)
  })

  function taskWorkStatusMeta(task: TaskCard): { name: string; color: string } {
    const status = taskStatusOf(d.value, task)
    return { name: status?.name || '待开始', color: status?.color || 'var(--text-3)' }
  }

  function openTaskWork(task: TaskCard): void {
    openTaskPreview(task)
  }

  const focusTaskTargetId = ref('')
  const focusTaskTarget = computed(() =>
    d.value.tasks.find(task => !task.deletedAt && task.id === focusTaskTargetId.value) || null)

  async function requestTaskFocus(task: TaskCard): Promise<void> {
    if (!task || task.deletedAt) return
    const result = addManualFocus(d.value, todayKey.value, task.id)
    if (result.status === 'exists') {
      store.persist()
      showToast('这张任务已经在今天的三件事里')
      return
    }
    if (result.status === 'full') {
      focusTaskTargetId.value = task.id
      return
    }
    if (result.status === 'added' || result.status === 'replaced') {
      store.persist()
      showToast('已设为今日重点，并锁定为手动选择')
    }
  }

  async function replaceTaskFocus(slotIndex: number): Promise<void> {
    const task = focusTaskTarget.value
    if (!task) return
    const result = addManualFocus(d.value, todayKey.value, task.id, slotIndex)
    if (result.status === 'replaced' || result.status === 'added') {
      store.persist()
      focusTaskTargetId.value = ''
      showToast(`已替换第 ${slotIndex + 1} 件，并锁定为手动选择`)
    }
  }

  function closeTaskFocusReplace(): void {
    focusTaskTargetId.value = ''
  }

  function clearTaskFromFocusDay(day: string, taskId: string, clearDueDate = true): FocusSlot | null {
    const cells = normalizedFocusSlots(d.value.dailyFocus?.[day])
    const index = cells.findIndex(slot => !!slot && !slot.cleared
      && slot.sourceType === 'task' && slot.sourceId === taskId)
    if (index < 0) return null
    const previous = cells[index]
    if (clearDueDate) detachFocusTaskFromDate(d.value, day, taskId)
    cells[index] = clearedFocusSlot(index, previous)
    d.value.dailyFocus[day] = cells.map((cell, cellIndex) => cell || clearedFocusSlot(cellIndex))
    return previous ? JSON.parse(JSON.stringify(previous)) as FocusSlot : null
  }

  function restoreTaskToFocusDay(day: string, slot: FocusSlot): void {
    const cells = normalizedFocusSlots(d.value.dailyFocus?.[day])
    const preferred = Number.isInteger(slot.slotIndex) ? Number(slot.slotIndex) : -1
    let index = preferred >= 0 && preferred < FOCUS_LIMIT && (!cells[preferred] || cells[preferred]?.cleared)
      ? preferred
      : cells.findIndex(cell => !cell || cell.cleared)
    if (index < 0) index = preferred >= 0 && preferred < FOCUS_LIMIT ? preferred : 0
    cells[index] = { ...slot, slotIndex: index as 0 | 1 | 2, updatedAt: Date.now() }
    d.value.dailyFocus[day] = cells.map((cell, cellIndex) => cell || clearedFocusSlot(cellIndex))
  }

  async function setTaskWorkDue(taskId: string, date: string): Promise<void> {
    const task = d.value.tasks.find(row => !row.deletedAt && row.id === taskId)
    if (!task || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const previous = task.dueDate
    const today = todayKey.value
    const priorDay = previous && previous >= today ? previous : today
    const priorFocusSlot = activeFocusSlots(d.value.dailyFocus?.[priorDay])
      .find(slot => slot.sourceType === 'task' && slot.sourceId === taskId)

    let focusResult: 'added' | 'exists' | 'full' | 'invalid' = 'invalid'
    let focusWrite: ReturnType<typeof enterFocusTaskStatus> | undefined
    let addedTargetDay = ''
    if (date === today) {
      const result = addManualFocus(d.value, today, task.id)
      if (result.status === 'added' || result.status === 'replaced') {
        focusResult = 'added'
        addedTargetDay = today
      } else if (result.status === 'exists') focusResult = 'exists'
      else if (result.status === 'invalid') return
      else if (result.status === 'full') {
        showToast('今日三件事已满（3/3）；今日日历与三件事严格同源，未安排第 4 项')
        return
      }
      focusWrite = result.statusWrite
    } else if (date > today) {
      const targetCells = normalizedFocusSlots(d.value.dailyFocus?.[date])
      const alreadyIn = targetCells.some(slot => !!slot && !slot.cleared && slot.sourceType === 'task' && slot.sourceId === task.id)
      if (alreadyIn) {
        focusResult = 'exists'
      } else {
        const emptyIdx = targetCells.findIndex(slot => !slot || slot.cleared)
        if (emptyIdx >= 0) {
          targetCells[emptyIdx] = {
            id: `focus-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            slotIndex: emptyIdx as 0 | 1 | 2,
            sourceType: 'task',
            sourceId: task.id,
            text: task.title,
            done: isTaskDone(d.value, task),
            updatedAt: Date.now(),
          }
          d.value.dailyFocus[date] = targetCells.map((cell, idx) => cell || clearedFocusSlot(idx))
          focusResult = 'added'
          addedTargetDay = date
        }
      }
    }

    const dateChanged = previous !== date
    if (date !== today && dateChanged) {
      scheduleCardDate(d.value, task, date, { source: 'calendar' })
    }
    let removedFocus: { day: string; slot: FocusSlot } | null = null
    if (date !== priorDay && priorFocusSlot) {
      const removed = clearTaskFromFocusDay(priorDay, taskId, false)
      if (removed) removedFocus = { day: priorDay, slot: removed }
    }

    if (!dateChanged && focusResult !== 'added') {
      store.persist()
      if (date === today && focusResult === 'exists') showToast('已安排在今日日历，且已在今日三件事中')
      return
    }

    store.persist()
    const focusSuffix = focusResult === 'added'
      ? (date === today ? '，并加入今日三件事' : '，并同步至该日三件事')
      : focusResult === 'exists'
        ? (date === today ? '，已在今日三件事中' : '，已在该日三件事中')
        : removedFocus && removedFocus.day === today
          ? '，已移出今日三件事'
          : ''
    const message = `已安排到 ${date.slice(5, 7)} 月 ${date.slice(8, 10)} 日${focusSuffix}`
    showToast(message, {
      label: '撤销',
      cb: () => {
        const current = d.value.tasks.find(row => row.id === taskId)
        if (!current) return
        if (dateChanged) scheduleCardDate(d.value, current, previous, { source: 'calendar', record: false })
        if (focusResult === 'added' && addedTargetDay) {
          clearTaskFromFocusDay(addedTargetDay, taskId, false)
        }
        if (removedFocus) restoreTaskToFocusDay(removedFocus.day, removedFocus.slot)
        if (focusWrite?.changed) restoreFocusTaskStatus(d.value, current, focusWrite)
        store.persist()
        showToast('已撤销排期修改')
      },
    })
  }

  function clearTaskWorkDue(taskId: string): void {
    const task = d.value.tasks.find(row => !row.deletedAt && row.id === taskId)
    if (!task) return
    const previous = task.dueDate
    if (!previous) {
      showToast('该任务本来就在任务池，未安排计划执行日期')
      return
    }
    const today = todayKey.value
    const removedFocus = previous >= today ? clearTaskFromFocusDay(previous, taskId, false) : null
    scheduleCardDate(d.value, task, undefined, { source: 'calendar' })
    store.persist()
    showToast('已取消排期，任务回到卡片池', {
      label: '撤销',
      cb: () => {
        const current = d.value.tasks.find(row => row.id === taskId)
        if (!current) return
        scheduleCardDate(d.value, current, previous, { source: 'calendar', record: false })
        if (removedFocus) restoreTaskToFocusDay(previous, removedFocus)
        store.persist()
        showToast('已恢复计划执行日期')
      },
    })
  }

  function clearTopicFromFocusDay(day: string, topicId: string, clearDueDate = true): FocusSlot | null {
    const cells = normalizedFocusSlots(d.value.dailyFocus?.[day])
    const index = cells.findIndex(slot => !!slot && !slot.cleared
      && slot.sourceType === 'topic' && slot.sourceId === topicId)
    if (index < 0) return null
    const previous = cells[index]
    if (clearDueDate) detachFocusTopicFromDate(d.value, day, topicId)
    cells[index] = clearedFocusSlot(index, previous)
    d.value.dailyFocus[day] = cells.map((cell, cellIndex) => cell || clearedFocusSlot(cellIndex))
    return previous ? JSON.parse(JSON.stringify(previous)) as FocusSlot : null
  }

  function toggleTopicWorkStatus(topicId: string): void {
    const topic = (d.value.topics || []).find(row => !row.deletedAt && row.id === topicId)
    if (!topic) return
    const nextDone = !isTopicDone(d.value, topic)
    toggleTopicDone(d.value, topic)
    store.persist()
    showToast(nextDone ? '选题已完成，今日三件事和月历已同步' : '选题已恢复为完成前的状态')
  }

  async function setTopicWorkDue(topicId: string, date: string): Promise<void> {
    const topic = (d.value.topics || []).find(row => !row.deletedAt && row.id === topicId)
    if (!topic || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const today = todayKey.value
    clearTopicFromFocusDay(today, topicId, false)
    scheduleCardDate(d.value, topic, date, { source: 'calendar' })
    store.persist()
    showToast(`已安排选题到 ${date.slice(5, 7)} 月 ${date.slice(8, 10)} 日`)
  }

  function clearTopicWorkDue(topicId: string): void {
    const topic = (d.value.topics || []).find(row => !row.deletedAt && row.id === topicId)
    if (!topic) return
    const previous = topic.dueDate
    const today = todayKey.value
    clearTopicFromFocusDay(today, topicId, false)
    scheduleCardDate(d.value, topic, undefined, { source: 'calendar' })
    store.persist()
    showToast('已取消排期，选题回到卡片池', {
      label: '撤销',
      cb: () => {
        const current = (d.value.topics || []).find(row => row.id === topicId)
        if (!current) return
        scheduleCardDate(d.value, current, previous, { source: 'calendar', record: false })
        store.persist()
        showToast('已恢复选题排期')
      },
    })
  }

  function toggleTaskWorkStatus(taskId: string): void {
    const task = d.value.tasks.find(row => !row.deletedAt && row.id === taskId)
    if (!task) return
    const nextDone = !isTaskDone(d.value, task)
    toggleTaskDone(d.value, task)
    store.persist()
    showToast(nextDone ? '任务已完成，今日三件事和月历已同步' : '任务已恢复为勾选前的状态')
  }

  function setTaskWorkStatus(taskId: string, statusId: string): void {
    const task = d.value.tasks.find(row => !row.deletedAt && row.id === taskId)
    if (!task || task.statusId === statusId) return
    const status = sortedTaskStatuses(d.value).find(row => row.id === statusId)
    if (!status || !setTaskStatusById(d.value, task, statusId)) return
    store.persist()
    showToast(status.terminal ? '任务已完成，今日三件事和月历已同步' : `任务已改为${status.name}`)
  }

  const taskAssignOpen = ref(false)
  const taskAssignId = ref('')
  const taskAssignProject = ref('')
  const taskAssignMetric = ref('')
  const taskAssignTask = computed(() =>
    d.value.tasks.find(task => !task.deletedAt && task.id === taskAssignId.value) || null)
  const taskAssignProjects = computed(() =>
    allProjects().filter(project => project.status === 'active'))
  const taskAssignMetrics = computed(() => {
    const project = allProjects().find(row => row.id === taskAssignProject.value)
    return project?.metrics || []
  })

  function openTaskAssign(task: TaskCard): void {
    taskAssignId.value = task.id
    taskAssignProject.value = task.projectId || ''
    taskAssignMetric.value = task.metricId || ''
    taskAssignOpen.value = true
  }

  function changeTaskAssignProject(projectId: string): void {
    taskAssignProject.value = projectId
    if (!taskAssignMetrics.value.some(metric => metric.id === taskAssignMetric.value)) {
      taskAssignMetric.value = ''
    }
  }

  function saveTaskAssign(): void {
    const task = taskAssignTask.value
    if (!task) return
    /* V4.10.0（断点 5）：归位必须维护 metric.taskIds 双向不变量。
       此前只赋值 task.projectId / task.metricId，既不摘旧指标里的 taskIds 也不写新指标，
       于是方向树指标下那张任务会凭空消失（旧指标残留引用）或新指标下看不到它。
       口径与任务面板的批量挂载逐字一致：摘旧 + 写新 + 去重。 */
    const oldMetricId = task.metricId
    task.projectId = taskAssignProject.value || undefined
    task.metricId = taskAssignMetric.value || undefined
    for (const dir of d.value.compass.directions) {
      for (const project of dir.projects) {
        for (const metric of project.metrics) {
          if (oldMetricId && metric.id === oldMetricId) {
            metric.taskIds = metric.taskIds.filter(id => id !== task.id)
          }
          if (task.metricId && metric.id === task.metricId && !metric.taskIds.includes(task.id)) {
            metric.taskIds.push(task.id)
          }
        }
      }
    }
    task.updatedAt = Date.now()
    store.persist()
    taskAssignOpen.value = false
    showToast('任务归属已更新')
  }

  return {
    taskWorkSearch, taskWorkProject, taskWorkStatus, taskWorkQuick, taskWorkShowDone,
    taskWorkView, taskWorkSort, taskWorkGroup,
    taskWorkProjectNames, taskWorkMetricNames, taskWorkProjectOptions, taskWorkStatusOptions, taskWorkCounts,
    taskWorkFiltered, taskWorkSorted, taskWorkListGroups, taskWorkStatusMeta, openTaskWork,
    setTaskWorkDue, clearTaskWorkDue, toggleTaskWorkStatus, setTaskWorkStatus,
    setTopicWorkDue, clearTopicWorkDue, toggleTopicWorkStatus,
    taskAssignOpen, taskAssignId, taskAssignProject, taskAssignMetric, taskAssignTask,
    taskAssignProjects, taskAssignMetrics, openTaskAssign, changeTaskAssignProject, saveTaskAssign,
    focusTaskTarget, requestTaskFocus, replaceTaskFocus, closeTaskFocusReplace,
  }
}
