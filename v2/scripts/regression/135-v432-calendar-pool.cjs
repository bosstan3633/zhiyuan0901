/**
 * V4.3.2 · 调度台月历与卡片池入口优化。
 *
 * 产品边界：
 * 1. 左侧只展示“未完成且未排期”的任务；拖入月历后从左侧移出。
 * 2. 月历支持月份选择，并按完成 / 今日 / 未来 / 逾期给出可辨识色调。
 * 3. 日详情使用全站中央弹窗壳，避免被页面浮层压住。
 * 4. 三池页签显示今日新增轻量角标：0 隐藏、99+ 封顶。
 * 5. 资源页用常用夹模块组织；今日采集是跨日自动替换的虚拟默认夹。
 */
const { fs, path, check, read, codeOnly, exists } = require('./helpers.cjs')

console.log('【V4.3.2 · 调度台月历与卡片池入口】')

check('V432-1（V4.7.0 重指）左栏遵守上方筛选并展示全部结果：默认最新入池在前，可切未落图优先 / 按计划日期，并支持按项目分组；拖入月历或取消排期都只更新同一条任务', () => {
  const calendar = codeOnly(read('/newtab/components/compass/TaskCalendarView.vue'))
  return calendar.includes('const pendingPoolTasks = computed(() =>')
    && calendar.includes("props.tasks.filter(task => !/^\\d{4}-\\d{2}-\\d{2}$/.test(task.dueDate || ''))")
    && calendar.includes('const poolTasks = computed(() =>')
    && calendar.includes("if (props.sortMode === 'recent')")
    && calendar.includes("if (props.sortMode === 'due') return rows.sort(poolOrder)")
    && calendar.includes('const poolGroups = computed<TaskPoolGroup[]>(() =>')
    && calendar.includes("props.groupMode !== 'project'")
    && calendar.includes('function poolOrder(a: TaskCard, b: TaskCard): number')
    && calendar.includes('if (!aDate && bDate) return -1')
    && calendar.includes('if (aDate && !bDate) return 1')
    && calendar.includes("`落图 ${friendlyDate(task.dueDate)}`")
    && calendar.includes('@drop="dropOnDay($event, cell.key)"')
    && calendar.includes("if (kind === 'topic') emit('set-topic-due', id, day)")
    && calendar.includes("else emit('set-due', id, day)")
    && calendar.includes('@drop="dropUnscheduled"')
    && calendar.includes("if (kind === 'topic') emit('clear-topic-due', id)")
    && calendar.includes("else emit('clear-due', id)")
    && calendar.includes('当前筛选没有任务');
})

check('V432-2（V4.7.8 重指）月历左右栏同高、左栏内部滚动；桌面月视图 830–860px，窄屏降级为单列且日行不矮于 100px', () => {
  const css = read('/newtab/components/compass/TaskCalendarView.css')
  return css.includes('align-items: stretch')
    && css.includes('--cal-month-height: clamp(830px, 86vh, 860px)')
    && css.includes('height: var(--cal-month-height)')
    && css.includes('.cal-pool-list {')
    && css.includes('min-height: 0;')
    && css.includes('overflow: auto;')
    && css.includes('.cal-grid {')
    && css.includes('grid-template-rows: repeat(6, minmax(var(--cal-month-row-min), 1fr))')
    && css.includes('@media (max-width: 1180px)')
    && css.includes('height: auto;')
    && css.includes('grid-template-rows: repeat(6, minmax(100px, auto))')
    && css.includes('min-width: 700px;');
})

check('V432-3 月份选择器可切年 / 月并可回到今天；日详情走共享 Modal，私有 Teleport 壳退役', () => {
  const calendar = read('/newtab/components/compass/TaskCalendarView.vue')
  return calendar.includes("import Modal from '@/shared/components/Modal.vue'")
    && calendar.includes('const monthPickerOpen = ref(false)')
    && calendar.includes('function shiftPickerYear(delta: number): void')
    && calendar.includes('function selectMonth(month: number): void')
    && calendar.includes('v-for="month in 12"')
    && calendar.includes('@click="goToday"')
    && calendar.includes('<Modal')
    && calendar.includes(':open="!!selectedDay"')
    && calendar.includes('<template #footer>')
    && !calendar.includes('<Teleport to="body">')
    && !calendar.includes('cal-day-overlay');
})

check('V432-4（V4.7.8 重指）月历任务按状态着色：已完成绿（isTaskDone 真源）、今日橙、未来灰、过去中性，不再由计划日期推导逾期红，并给出可读图例', () => {
  const calendar = read('/newtab/components/compass/TaskCalendarView.vue')
  const css = read('/newtab/components/compass/TaskCalendarView.css')
  return calendar.includes('if (taskDone(task)) return \'done\'')
    && calendar.includes("if (task.dueDate === todayKey.value) return 'today'")
    && calendar.includes("if (task.dueDate && task.dueDate > todayKey.value) return 'future'")
    && calendar.includes("if (task.dueDate && task.dueDate < todayKey.value) return 'past'")
    && calendar.includes("'tone-' + taskTone(entry.task)")
    && calendar.includes("'tone-' + topicTone(entry.topic)")
    && calendar.includes('class="cal-tone-legend"')
    && css.includes('.cal-task-chip.tone-done')
    && css.includes('var(--success)')
    && css.includes('.cal-task-chip.tone-today')
    && css.includes('var(--warning)')
    && css.includes('.cal-task-chip.tone-future')
    && css.includes('var(--text-3)')
    && !calendar.includes('tone-overdue')
    && !calendar.includes('已逾期')
    && !css.includes('var(--danger)');
})

check('V432-5（V4.3.4 重指）三池页签只统计自然日当天新增：下界含零点、上界不含次日零点；0 不渲染、超过 99 显示 99+，与页签文字同色', () => {
  const home = read('/newtab/views/CompassHome.vue')
  const logic = read('/newtab/views/useCompassHome.ts')
  const css = read('/newtab/views/CompassHome.css')
  return logic.includes('const handNewCounts = computed(() => {')
    && logic.includes('nextDay.setDate(nextDay.getDate() + 1)')
    && logic.includes('const createdToday = (ts?: number)')
    && logic.includes('liveTasks.value.filter(task => createdToday(task.createdAt))')
    && logic.includes('liveCuriosities.value.filter(card => createdToday(card.createdAt))')
    && home.includes('v-if="handNewCounts.task"')
    && home.includes("handNewCounts.task > 99 ? '99+'")
    && home.includes('v-if="handNewCounts.curiosity"')
    && home.includes('v-if="handNewCounts.resource"')
    && css.includes('.hand-new-badge {')
    && css.includes('color: inherit')
    && css.includes('background: transparent')
    && !css.includes('.hand-new-badge { background: var(--danger)');
})

check('V432-6（V4.7.0 重指）四卡入口就地切页签；旧 /deck 深链保留 fresh 查询并重定向一级页，资源池 fresh 仍默认列表、最近入池优先，今日采集再叠加当天过滤', () => {
  const homeLogic = read('/newtab/views/useCompassHome.ts')
  const router = read('/newtab/router.ts')
  const pool = read('/newtab/components/compass/PoolCardsPanel.vue')
  const reset = pool.slice(pool.indexOf('async function resetForFresh()'), pool.indexOf('defineExpose({ openDetail, resetForFresh })'))
  return homeLogic.includes('handTab.value = kind')
    && homeLogic.includes("router.replace({ path: '/', query: { tab: kind } })")
    && router.includes('...to.query')
    && router.includes('tab: String(to.params.kind')
    && reset.includes("viewMode.value = 'list'")
    && reset.includes("sortBy.value = 'created'")
    && reset.includes("sortDir.value = 'desc'")
    && reset.includes("todayOnly.value = route.query.today === '1'")
    && pool.includes('if (freshMode.value) return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))');
})

check('V432-7（V4.8.4 随迁备案）资源页改为顶置 + 我的常用夹模块：系统「今日采集」夹退役，采集时间由右栏今日/近三日/近七日 tab 承接；常用夹点击仍打开中央明细弹窗', () => {
  const grid = read('/newtab/components/compass/HomeResourceFolderGrid.vue')
  const home = read('/newtab/views/CompassHome.vue')
  return exists('/newtab/components/compass/HomeResourceFolderGrid.vue')
    && home.includes('<HomeResourceFolderGrid ref="resourceFolderGridRef" />')
    && home.includes('class="resource-time-tabs"')
    && home.includes('v-for="tab in resourceTimeTabs"')
    && grid.includes('class="hrf-section hrf-pinned"')
    && grid.includes('class="hrf-section hrf-custom"')
    && grid.includes('v-for="item in pinnedModules"')
    && grid.includes('v-for="item in regularModules"')
    && !grid.includes('hrf-system-folder')
    && !grid.includes('function openToday(): void')
    && grid.includes('function openFolderDetail(folder: ResourceFolder)')
    && grid.includes('<ResourceFolderDetailModal')
    && grid.includes('resourceFoldersOf')
    && grid.includes('resourceFolderMirrorsOf')
    && grid.includes('<ResourceFolderDrawer')
    && grid.includes(':initial-folder-id="focusedFolderId"');
})

check('V432-8 常用夹抽屉可接收首页聚焦夹并在打开后滚动定位；首页入口与二级页仍共用同一抽屉实现', () => {
  const drawer = read('/newtab/components/compass/ResourceFolderDrawer.vue')
  const pool = read('/newtab/components/compass/PoolCardsPanel.vue')
  return drawer.includes('initialFolderId?: string')
    && drawer.includes('data-rfd-folder')
    && drawer.includes("scrollIntoView({ block: 'start', behavior: 'smooth' })")
    && drawer.includes('initialFolderId')
    && pool.includes('<ResourceFolderDrawer')
    && !read('/newtab/components/compass/HomeResourceFolderGrid.vue').includes('function deleteResourceFolder');
})

check('V432-9（V4.8.4 随迁备案）月历与卡片池模块资源均已纳入代码索引；资源页新增顶置区后仍守住单体规模，策展新工作区也按拆分组件登记', () => {
  const index = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', '评审交接包', '02_代码索引.md'), 'utf8')
  const gridLines = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'newtab', 'components', 'compass', 'HomeResourceFolderGrid.vue'), 'utf8').split(/\r?\n/).length
  const curationLines = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'newtab', 'components', 'compass', 'curation', 'CurationWorkspace.vue'), 'utf8').split(/\r?\n/).length
  return index.includes('HomeResourceFolderGrid.vue')
    && index.includes('TaskCalendarView.vue')
    && index.includes('CurationWorkspace.vue')
    && gridLines < 300
    && curationLines < 300;
})
