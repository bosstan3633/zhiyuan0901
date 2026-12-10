/**
 * V3.9.18 · 调度台按原型迭代（04-73 规范落地原型 · 用户 2026-10-24 认可）。
 *
 * 原型：评审交接包/原型_调度台_04-73规范落地_审核稿_V1.html。
 * 这一片锁五件事改版后仍然成立的产品行为：
 * - 页头：中文 kicker + 主攻锚行（下一步 chip 与项目详情同源）；
 * - 主栏新增「主攻项目」面板：项目名 + 下一步主句 + %完成，点击开只读详情（自右栏迁入）；
 * - 手边的卡三列改四池页签（hand-grid/hand-col 保留；V4.7.1 起页头“进入卡片池”退役，
 *   资源页“查看全部”经 openAll 直开全部资源卡抽屉）；
 * - 右栏读数改「今日入台 / 今日调出 / 未归档」，本周复用挪「最近调出」头部 chip；新增「好奇心培育」面板；
 * - 密度令牌接通（04-73 D-1(a)）：主栏行卡读 --card-pad-vert 与 --card-gap，紧凑档真实生效。
 *
 * 同批四条旧判据已带备案重指：R55-3/R66、R91-2、R153-4（主攻迁主栏）、W5-2/W6-2（kicker 治理）。
 */
const {
  check, read, codeOnly,
} = require('./helpers.cjs');

const CH = read('/newtab/views/CompassHome.vue');
const CH_C = codeOnly(CH);
const SM = read('/newtab/components/compass/CompassStatusModal.vue');
const TCAL = read('/newtab/components/compass/TaskCalendarView.css');

console.log('【V3.9.18 · 调度台按原型迭代（主攻面板 / 三池页签 / 右栏读数 / 密度接通）】');

check('D18-1（V4.7.6 重指）页头保持轻量：大标题与“今天的状态”右栏均退役；紧凑主攻、今日重点、今日战报与任务工作面成为首页主体', () => {
  return CH.includes('class="desk-focus-projects"')
    && !CH.includes('<h1>调度台</h1>')
    && !CH.includes('TODAY ·')
    && !CH.includes('THREE DECKS')
    && !CH.includes('class="desk-anchor"')
    && !CH.includes('class="da-link"')
    && !CH.includes('class="da-next"')
    && CH.includes('class="focus-list"')
    && CH.includes('class="task-workbench"')
    && CH.includes('打开任务详情')
    && !CH.includes('class="side-rail"');
});

check('D18-2（V4.3.1 重指）主栏主攻面板与右栏均退役；主攻改为任务快捷筛选维度，项目筛选仍保留，不在首页展示下一步 / 完成度', () => {
  return CH.includes('taskWorkFocusIds')
    && CH.includes('主攻项目')
    && CH.includes('taskWorkProjectOptions')
    && !CH.includes('class="stat-row stat-row-focus"')
    && !CH.includes('class="stat-focus-links"')
    && !CH.includes('class="focus-projects"')
    && !CH.includes('class="fp-row"')
    && !CH_C.includes('const focusNextOf')
    && !CH_C.includes('focusMeta.get(');
});

check('D18-3（V4.8.7 重指备案 · V4.9.0 再重指）卡片池五页签：任务 / 选题 / 好奇心 / 资源 / AI 洞察五枚 hand-tab（role=tablist + aria-selected）；任务页完整工作面、选题页复用选题管理器、好奇心页保留列表/看板/时间线、资源页顶置+我的常用夹+采集时间分栏、AI 洞察页独立成卡型；页头进入卡片池入口退役，资源「查看全部」直达抽屉', () => {
  return CH.includes('class="hand-tabs"')
    && (CH.match(/class="hand-tab(?=[ "])/g) || []).length === 5
    && CH.includes('role="tablist" aria-label="手边的卡类型"')
    && !CH.includes('hand-tab-inbox')
    && CH.includes(`v-if="handTab === 'task'"`)
    && CH.includes(`v-else-if="handTab === 'topic'"`)
    && CH.includes(`v-else-if="handTab === 'curiosity'"`)
    && CH.includes(`v-else-if="handTab === 'aiInsight'"`)
    && CH.includes('<AiInsightPanel />')
    && /v-else[\s\S]{0,140}class="hand-grid hand-grid-aux resource-tab-grid resource-split-grid"/.test(CH)
    && !CH_C.includes(`handTab === 'inbox'`)
    && CH_C.includes(`const handTab = ref<HandKind>('task')`)
    && CH.includes('class="task-workbench"')
    && CH.includes('class="hand-grid hand-grid-aux')
    && CH.includes('class="hand-col"')
    && CH.includes('<CuriosityWorkbench />')
    && !CH.includes('class="hand-head-actions"')
    && !CH.includes('@click="goDeck')
    && CH.includes('ref="resourceFolderGridRef"')
    && CH.includes('@click="openAllResources"')
    && read('/newtab/components/compass/HomeResourceFolderGrid.vue').includes('defineExpose({ openAll })')
    && !CH_C.includes('bt-tab');
});

check('D18-4（V4.8.4 随迁备案）右栏状态读数退役：今日事实只由今日战报的事件口径呈现；调度台不再并存“入台/调出”第二套读数；常调 Top 10 退役为采集时间 tab，并保留本周复用总量', () => {
  return CH.includes('@click="openReview"')
    && CH.includes('class="recent-list resource-recent-list resource-time-list"')
    && CH.includes('class="resource-time-tabs"')
    && CH.includes('v-for="tab in resourceTimeTabs"')
    && CH.includes('本周复用 {{ weeklyReuse }} 次')
    && !CH.includes(`@click="openStatusDetail('in')"`)
    && !CH.includes(`@click="openStatusDetail('out')"`)
    && !CH.includes('class="rail-chip"')
    && !CH.includes('class="stat-focus-block"')
    && !CH.includes('class="stat-focus-item"');
});

check('D18-5（V4.7.0 重指）右栏整体退役：好奇心页签升级为完整工作面，资源页签承载常用夹与常调 Top 10；首页只保留今日重点、卡片池四卡工作面与底轨', () => {
  return !CH.includes('class="curio-panel"')
    && !CH_C.includes('nurtureCuriosities')
    && CH.includes('aria-label="手边的卡类型"')
    && CH.includes("handTab = 'curiosity'")
    && CH.includes('<CuriosityWorkbench />')
    && CH.includes('class="task-workbench"')
    && CH.includes('recent-resource-panel')
    && !CH.includes('class="side-rail"')
    && !CH.includes('useEqualHeight');
});

check('D18-6（V4.7 重指）★密度令牌接通：今日三件事与现役任务卡池列表都读取 --card-pad-vert / --card-pad-horz / --card-gap，旧 mini 预览零残留', () => {
  return CH.includes('.focus-list { display: flex; flex-direction: column; }')
    && CH.includes('.focus-list { gap: var(--card-gap); }')
    && CH.includes('padding: var(--card-pad-vert) var(--card-pad-horz);')
    && CH.includes('.focus-row {')
    && /\.focus-row\.focus-card \{[\s\S]*?padding: var\(--card-pad-vert\) var\(--card-pad-horz\)/.test(CH)
    && /\.focus-list \{[\s\S]*?gap: var\(--card-gap\)/.test(CH)
    && !CH.includes('.mini-item')
    && TCAL.includes('.cal-pool-task {')
    && /\.cal-pool-task \{[\s\S]*?padding: var\(--card-pad-vert\) 9px;/.test(TCAL);
});

check('D18-7 ★状态明细两键扩展：StatusDetailKey 增 \'in\' / \'out\'；入台明细按创建时间倒序列三类卡（好奇心行只读无动作），调出明细带最近时刻、今日操作次数与累计次数；note 明示两套口径不冒充同源', () => {
  return SM.includes("export type StatusDetailKey = 'focus' | 'unarchived' | 'reuse' | 'in' | 'out'")
    && CH.includes("in: '今日入台明细', out: '今日调出明细'")
    && CH.includes('两者不冒充同源')
    && CH_C.includes('rows.sort((a, b) => b.ts - a.ts).map(x => x.item)')
    && CH_C.includes('meta: `最近 ${fmtRecentTime(r.lastCalledAt)} · 今日操作 ${todayCallCounts.value.get(r.id) || 0} 次`')
    && CH_C.includes('extra: `累计 ${r.callCount || 0} 次`');
});

check('D18-8（V4.7.7 重指 · ★V4.9.3 二次重指）★任务详情的资源关联走 SupportLink 独立表与资源卡池多选弹窗：卡间零挂载红线不变，资源侧无反向任务入口；好奇心面板不出现「转为任务」，其资源关联只走独立关系表与选择器。★V4.9.3 备案（用户 2026-12-10 拍板）：原「好奇心面板不出现资源挂载动作」按新拍板收窄为「不给好奇心卡本体加资源 id 字段」，任务详情一侧判据一字未改。', () => {
  /* ★V4.9.3 二次重指备案：V4.7.7 写死「好奇心面板不出现资源挂载动作」，本轮用户点名
     curioSupportLinks 是哑数据（有增删索引 / 云同步 / 回收站却零 UI）并要求补 UI。
     判据意图从「好奇心面板零挂载字样」收窄为三条仍成立的红线：
       ① 好奇心面板不出现「转为任务」（转化出路语义不变）；
       ② 关联只写 curioSupportLinks 独立表，不给好奇心卡本体加资源 id 字段（卡间零挂载）；
       ③ 资源侧仍无反向入口（资源卡不提供「关联任务 / 挂载资源」）。 */
  const TD = read('/newtab/components/compass/TaskDetailDrawer.vue');
  const CUR = codeOnly(read('/newtab/components/compass/CuriosityPanel.vue'));
  const RES = codeOnly(read('/newtab/components/ResourceAiStrip.vue'));
  return TD.includes('listByTask') && TD.includes('addSupportLink')
    && TD.includes('资源镜像') && TD.includes('CardResourcePickerModal')
    && TD.includes('从资源卡池挂载') && TD.includes('resourcePickerOpen = true')
    && !TD.includes('手动关联') && !TD.includes('toggleMountResource')
    && !CH_C.includes('挂为任务')
    && !CUR.includes('转为任务')
    /* 红线 ②：好奇心侧关联只落独立关系表，卡本体零资源 id 字段 */
    && CUR.includes("addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: 'manual' })")
    && !/curiosity\.resourceIds|curio\.resourceIds|relatedResourceIds/.test(CUR)
    && !RES.includes('关联任务') && !RES.includes('挂载资源');
});
