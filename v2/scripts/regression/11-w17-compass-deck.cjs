/**
 * 分片 · 11-w17-compass-deck：W17 调度台侧栏 + 三卡池体验（C01–C08，2026-10-20 批）。
 *
 * 为什么独立成分片：门禁上限靠加分片兑现，不靠放宽（R164-2 单片 ≤900 行）。
 * 本片只钉本批新增契约（W17-1 ~ W17-17），历史断言一条未动、只重指。
 * 依赖基建见 ./helpers.cjs。
 */
const { check, codeOnly, read } = require('./helpers.cjs');

const PI = read('/newtab/views/CompassHome.vue');
const PI_C = codeOnly(PI);
const POOL = read('/newtab/components/compass/PoolCardsPanel.vue');
const POOL_C = codeOnly(POOL);
const RDD = read('/newtab/components/ResourceDetailDrawer.vue');
const RDD_C = codeOnly(RDD);
const MIRROR = read('/newtab/components/ResourceMirrorModal.vue');
const MIRROR_C = codeOnly(MIRROR);
const HUB = read('/shared/storage/hub.ts');
const OPEN = read('/newtab/composables/useResourceOpen.ts');
const OPEN_C = codeOnly(OPEN);
const PIN = read('/newtab/composables/useResourcePin.ts');
const TASK = read('/newtab/components/compass/TaskManagerPanel.vue');
const TASK_C = codeOnly(TASK);
const CURIO = read('/newtab/components/compass/CuriosityPanel.vue');
const CURIO_C = codeOnly(CURIO);
const DECK = read('/newtab/views/CompassDeckView.vue');
const DECK_C = codeOnly(DECK);
const STATUS = read('/newtab/components/compass/CompassStatusModal.vue');
const STATUS_C = codeOnly(STATUS);

console.log('【W17 · 调度台侧栏 + 三卡池体验（V3.9.4 / V3.9.5 批）】');

/* ══════════════ C01 · 三行状态 → 中央只读明细弹窗 ══════════════ */

check('W17-1（V4.3.1 重指）★“今天的状态”右栏退役：今日事实由今日战报承接，任务全局由任务工作面承接；未归档可直接筛选并就地归位，全程不跳路由', () => {
  return PI.includes('const taskWorkQuick = ref<TaskWorkQuick>')
    && PI.includes("quick === 'unarchived'")
    && PI.includes('function openTaskAssign(')
    && PI.includes('function saveTaskAssign(')
    && PI.includes('@assign-task="openTaskAssign"')
    && PI.includes('@click="openReview"')
    && !PI.includes('class="side-rail"')
    && !PI.includes('class="stat-list"')
    && !/class="cal-assign"[\s\S]{0,260}?router\.push\(/.test(PI);
});

check('W17-2 ★状态明细整行可下钻但不复用 DrillCardList：★V3.9.25 用户拍板，可操作行整行点击/回车/空格执行同一动作，内层动作退为视觉提示；纯说明行保留可选择文本', () => {
  const start = STATUS.indexOf('v-for="(it, i) in props.items"');
  const end = STATUS.indexOf('>', start);
  const rowStart = STATUS.lastIndexOf('<div', start);
  const row = start >= 0 && end >= 0 ? STATUS.slice(rowStart, end + 1) : '';
  return STATUS.includes('<Modal')                     /* 复用 R161 中央弹窗壳，不新造 */
    && !STATUS_C.includes('DrillCardList')             /* 负锚：它自带下钻，与明细的只读浏览不同 */
    && !!row && /:role="it\.actionKind && it\.actionId \? 'button' : 'listitem'"/.test(row)
    && STATUS.includes('tabindex="0"')
    && (STATUS.match(/@click/g) || []).length >= 1
    && STATUS.includes("@click=\"it.actionKind && it.actionId && emit('item-action', it)\"")
    && STATUS.includes('@keydown.enter.prevent')
    && STATUS.includes('@keydown.space.prevent')
    && STATUS.includes('v-if="it.action"')
    && /user-select:\s*text/.test(STATUS)
    && STATUS.includes('点击任一行继续查看');
});

check('W17-3 ★本周复用同源：清单按 wrr 周戳过滤，跨周后与行内 0 一致（不许把上周调用当本周）', () => {
  return PI.includes('const thisWeek = weekStartKeyOf(Date.now())')
    && PI.includes("const start = wrr?.thisWeekStart === thisWeek ? wrr.thisWeekStart : ''")
    && PI.includes('.filter(r => !!start && weekStartKeyOf(r.lastCalledAt || 0) === start)')
    && PI.includes('function weekStartKeyOf(ts: number): string');
});

/* ══════════════ C02 · 最近调出单击分流 ══════════════ */

check('W17-4（V4.8.4 随迁备案）资源页采集时间行单击滑出详情、双击显式打开链接；链接仍由详情/双击显式触发，避免单击误跳转与重复记账', () => {
  return !PI_C.includes('function openResourceLink(r: ResourceCard): void {')
    && PI.includes('useResourceOpen({ store, d })')
    && PI.includes('function openResourceTimeCard(card: ResourceCard): void {')
    && PI.includes('openResourcePreview(card)')
    && PI.includes('function openResourceTimeLink(card: ResourceCard): void {')
    && PI.includes('clearResourceTimeClick()')
    && !PI.includes('if (openResourceLink(r)) {')
    && PI.includes('@click="openResourceTimeCard(r)"')
    && PI.includes('@dblclick.prevent="openResourceTimeLink(r)"');
});

check('W17-5 ★回落不双计：openResourceLink 记账后置（确认可打开才记），失败分支零 recordResourceOpen', () => {
  const fn = OPEN.slice(OPEN.indexOf('function openResourceLink('), OPEN.indexOf('  return { previewOpen'));
  const recordIdx = fn.indexOf('recordResourceOpen(');
  const firstGuard = fn.indexOf('if (!meta)');
  return recordIdx > firstGuard                          /* 记账在"附件存在"检查之后 */
    && (fn.match(/recordResourceOpen\(/g) || []).length === 2   /* 仅 asset 成功与 url 成功两处 */
    && fn.includes('return false')
    && fn.includes('openExternalLink(url)\n    return true');
});

check('W17-6（V4.8.4 随迁备案）★调度台改单列任务驱动版式：去掉右侧状态栏，把宽度交还三件事与任务月历；状态轨仍在内容网格之后，资源页签右栏由常调 Top 10 改为采集时间列表', () => {
  return !PI.includes('class="side-rail"')
    && PI.includes('class="desk-layout desk-layout-single"')
    && PI.includes('.desk-layout-single')
    && PI.includes('class="page-foot desk-status-rail"')
    && PI.includes('class="task-workbench"')
    && PI.includes('class="recent-list resource-recent-list resource-time-list"')
    && !PI.includes('useEqualHeight')
    && !PI.includes('--rail-top-h')
    && !PI.includes('grid-template-rows: auto minmax(0, 1fr) auto;');
});

check('W17-7（V4.8.4 随迁备案）★条数不写死 3：资源页右栏改用今日/近三日/近七日自然日窗口，不再按强制等高测量或固定 Top N 截断', () => {
  return PI.includes("type ResourceTimeTab = 'today' | '3d' | '7d'")
    && PI.includes('const resourceTimeTabs = computed(() =>')
    && PI.includes('const resourceTimeCards = computed(')
    && PI.includes('function resourceCardsInWindow(tab: ResourceTimeTab): ResourceCard[] {')
    && !/\.slice\(0, 3\)\s*\r?\n?\s*\)/.test(PI.split('const resourceTimeCards')[1]?.slice(0, 400) || '');
});

/* ══════════════ C07 · 置顶三处入口 ══════════════ */

check('W17-8 ★三处置顶同源：列表 / 网格 / 抽屉共用 togglePinOf，且抽屉两处同改（draft 同步）', () => {
  return PIN.includes('export function togglePinOf(')
    && PIN.includes('if (ctx.draft) ctx.draft.pinned = next')
    && POOL.includes("import { togglePinOf } from '@/newtab/composables/useResourcePin'")
    && POOL.includes('function togglePin(r: ResourceCard)')
    && (POOL.match(/@click\.stop="togglePin\(r\)"/g) || []).length >= 3   /* 列表两处 + 网格一处 */
    && RDD_C.includes('function togglePinnedHere()')
    && RDD_C.includes('togglePinOf({ card: src, draft: editing')
    && RDD.includes('@click.stop="togglePinnedHere"')
    /* 右键菜单也走同一出口（负锚：不许留内联取反） */
    && !POOL_C.includes('r.pinned = !r.pinned');
});

check('W17-9 ★星标与图钉都可点：列表 / 网格的星标、图钉均由 button 承载，title 明示当前态与动作', () => {
  return (POOL.match(/class="pcp-act pcp-pin-btn"/g) || []).length === 2
    && (POOL.match(/class="pcp-del pcp-pin-btn"/g) || []).length === 1
    && (POOL.match(/class="pcp-act pcp-star-btn"/g) || []).length === 2
    && (POOL.match(/class="pcp-del pcp-star-btn"/g) || []).length === 1
    && POOL.includes("r.pinned ? '已置顶，点击取消' : '置顶（排到最前）'")
    && POOL.includes("r.starred ? '已星标，点击取消' : '星标（搜索时优先展示）'")
    /* 负锚：行末动作区不许只有只读图标——星标与图钉动作位都必须是 button */
    /* V4.2.2：行末新增常用夹镜像动作，星标到图钉之间的固定跨度由 700 放宽到 1400；
       仍要求两者同处动作区且顺序不变，不改变“都可点、动作位常驻”的原守点。 */
    && /class="pcp-r-acts">[\s\S]{0,1400}pcp-star-btn[\s\S]{0,1400}pcp-pin-btn/.test(POOL);
});

/* ══════════════ C06 · 镜像多选弹窗 ══════════════ */

check('W17-10 ★镜像弹窗多选：中央弹窗 + 复选框 + 打开时回显已有投射；行内浮层零残留', () => {
  return MIRROR.includes('镜像到策展台')
    && MIRROR.includes('type="checkbox"')
    && MIRROR.includes(':checked="checked.has(w.id)"')
    && MIRROR.includes('checked.value = new Set(existing.value.keys())')
    && POOL.includes("import ResourceMirrorModal from '../ResourceMirrorModal.vue'")
    && POOL.includes('<ResourceMirrorModal')
    && !POOL_C.includes('pcp-mirror-pop') && !POOL_C.includes('mirrorOpenFor');
});

check('W17-11 ★取消=移出 + 不误报：保存同时含写入与移出，按 created 判别新增；无改动说「没有改动」', () => {
  return MIRROR_C.includes('projectCardToBoardEx') && MIRROR_C.includes('removeProjection')
    && MIRROR.includes("showToast('没有改动')")
    && HUB.includes('export function projectCardToBoardEx(')
    && HUB.includes('return { id: existed.id, created: false }')
    && HUB.includes('return { id: rec.id, created: true }');
});

check('W17-12 ★网格入口：网格卡片内有镜像按钮，与列表共用同一弹窗', () => {
  const grid = POOL.slice(POOL.indexOf("class=\"pcp-grid\""));
  return grid.includes('@click.stop="openMirror(r)"')
    && grid.includes('mirrorNamesOf(r)')
    && POOL.includes('已镜像 · {{ mirrorNamesOf(r).length }}');
});

/* ══════════════ C08 · 分组下拉 + 持久化 ══════════════ */

check('W17-13 ★下拉同构：资源卡分组改 DeckControls 下拉，按钮条零残留', () => {
  return POOL.includes(':groups="viewMode === \'list\' ? POOL_GROUP_OPTIONS : []"')
    && POOL.includes('const POOL_GROUP_OPTIONS = computed')
    && !/<div[^>]*class="pcp-groupbar"/.test(POOL)   /* 模板里的按钮条退役；CSS 里同名规则随后由 dead-css 收口 */
    && !POOL_C.includes('function toggleGroup(');
});

check('W17-14 ★分组持久化：sortPrefs.pool.group 读写 + UIPrefs 类型扩字段', () => {
  const models = read('/shared/models/index.ts');
  return POOL.includes('store.ui?.sortPrefs?.pool?.group')
    && POOL.includes('group: groupBy.value')
    && /sortPrefs\?: Record<string, \{[^}]*group\?: string/.test(models);
});

/* ══════════════ C05 · 三页分组折叠 ══════════════ */

check('W17-15 ★三页同构折叠：三个面板都有组级折叠集合 + aria-expanded；负锚：未写入持久化', () => {
  return TASK.includes('const collapsedGroups = ref<Set<string>>(new Set())')
    && TASK.includes(':aria-expanded="!isGroupCollapsed(grp.key)"')
    && POOL.includes('const collapsedGroups = ref<Set<string>>(new Set())')
    && POOL.includes(':aria-expanded="!isGroupCollapsed(sec.id)"')
    && CURIO.includes('const collapsedGroups = ref<Set<string>>(new Set())')
    && CURIO.includes(':aria-expanded="!isGroupCollapsed(g.id)"')
    /* 负锚：折叠状态不落 UIPrefs（刷新即全展开）——三个面板的 saveUIPrefs 调用都不许带折叠状态 */
    && !/saveUIPrefs\(\{[^}]*collapsed/.test(TASK_C)
    && !/saveUIPrefs\(\{[^}]*collapsed/.test(POOL_C)
    && !/saveUIPrefs\(\{[^}]*collapsed/.test(codeOnly(CURIO))
    /* 任务卡折叠组仍可接落点（悬停 300ms 自动展开） */
    && TASK.includes('onGroupHeadDragOver') && TASK.includes('}, 300)');
});

check('W17-16 ★全局开关：三页都有「全部折叠 / 全部展开」按当前状态切换', () => {
  return TASK.includes('function toggleAllGroups()') && TASK.includes('全部折叠')
    && POOL.includes('function toggleAllGroups()') && POOL.includes('全部折叠')
    && CURIO.includes('function toggleAllGroups()') && CURIO.includes('allGroupsLabel')
    && CURIO.includes('▸ 全部折叠')
    && TASK.includes('allGroupsCollapsed ? \'▾ 全部展开\' : \'▸ 全部折叠\'');
});

/* ══════════════ C04 · 二级页页头对齐 ══════════════ */

check('W17-17 ★V3.9.22 重指：二级页页头只保留返回 + 类型 tab；可见标题三件与提示条退役，读屏标题保留', () => {
  return DECK.includes('class="deck-back"')
    && DECK.includes('class="deck-kind-seg"')
    && DECK.includes('class="deck-sr-title"')
    && DECK_C.includes('aria-label="卡片类型"')
    && !DECK.includes('class="deck-head-copy"')
    && !DECK.includes('class="deck-kicker"')
    && !DECK.includes('class="deck-hint"')
    && /\.deck-head \{ display: flex; align-items: center;/.test(DECK)
    && /\.deck-sr-title \{/.test(DECK);
});

/* ══════════════ V3.9.7 · 调度台与卡池收口 ══════════════ */
console.log('【V3.9.7 · 手边卡密度、项目详情、卡池切换】');

/* ★V3.9.31 重指备案（F3 用户拍板 2026-11-01）：右栏上限随「常调 Top 10」由 6 改 10；
   手边的卡三类各 5 行与"不再按高度浮动"的口径一字未动。 */
check('V3.9.7-1（V4.8.4 随迁备案）★手边的卡预览仍各 5 行；右栏常调 Top 10 退役，资源页改为今日/近三日/近七日采集 tab，「查看全部」仍承接完整资源池', () => {
  const tasks = PI.slice(PI.indexOf('const previewTasks'), PI.indexOf('const liveCuriosities'));
  const curios = PI.slice(PI.indexOf('const previewCuriosities'), PI.indexOf('const liveResources'));
  const resources = PI.slice(PI.indexOf('const previewResources'), PI.indexOf('const hasAnyPreview'));
  return /\.slice\(0, 5\)/.test(tasks)
    && /\.slice\(0, 5\)/.test(curios)
    && /\.slice\(0, 5\)/.test(resources)
    && PI.includes("const RESOURCE_TIME_TABS: { id: ResourceTimeTab; label: string }[] = [")
    && PI.includes("const resourceTimeTab = ref<ResourceTimeTab>('today')")
    && PI.includes('function openAllResources(): void {')
    && !PI.includes('const recentLimit = computed(() => 10)')
    && !PI.includes('Math.max(5, Math.min(7, Math.floor((h - 48) / RECENT_ROW_H)))');
});

check('V3.9.13-2（V4.7.6 重指）主攻项目点击打开可编辑详情右侧抽屉，不再跳方向树或中央弹窗', () => {
  const fn = PI.slice(PI.indexOf('function openFocusProject'), PI.indexOf('// ================= 底部专区'));
  return PI.includes("import ProjectDetailDrawer from '../components/ProjectDetailDrawer.vue'")
    && PI.includes('<ProjectDetailDrawer :open="readonlyProjectOpen" :project-id="readonlyProjectId" mode="drawer"')
    && fn.includes('readonlyProjectOpen.value = true')
    && fn.includes('readonlyProjectId.value = p.id')
    && !fn.includes('router.push');
});

check('V3.9.7-3（V4.3.2 重指）★卡池二级页可在任务 / 好奇心 / 资源三类自由切换，切换写路由并携带 fresh 重置信号以保留浏览器返回与默认列表口径', () => {
  return DECK.includes('const DECK_TABS')
    && DECK.includes("kind: 'task'") && DECK.includes("kind: 'curiosity'") && DECK.includes("kind: 'resource'")
    && DECK.includes('function switchKind(next: DeckKind): void')
    && DECK.includes('path: `/deck/${next}`')
    && DECK.includes("query: { fresh: '1', freshAt: String(Date.now()) }")
    && DECK.includes('role="tablist" aria-label="卡片类型"')
    && DECK.includes(':aria-selected="kind === tab.kind"');
});
