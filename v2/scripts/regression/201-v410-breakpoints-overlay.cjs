/**
 * V4.10.0 · 批次一：业务流断点 1 / 4 / 5 / 6 与 overlay 栈（交互杠杆 3）
 *
 * 规划出处：`docs/规划_V4.10_美观与交互提升100倍_三批次.md` §三·杠杆 2（断点表）与杠杆 3。
 * ★本分片只守**本轮真正落地**的四条 + overlay 栈；断点 2 / 3 经勘验已确认「规划描述过期」
 *   （断点 2 的编辑入口是用户拍板退役的负锚 R33-6，断点 3 的抽屉 V4.7.0 已会开、E2E-26 在守
 *   「只记一次调出」），**不在此立判据** —— 给已修的东西立判据等于制造假债。
 *
 * 为什么每条都点名具体代码形态而不是"文件里有某个函数"：
 * 这批改动的病根全是**不变量被绕过**（双向引用、状态口径、Esc 穿透），而函数名存在 ≠ 行为正确。
 */
const { check, read, codeOnly, fnBody } = require('./helpers.cjs')

console.log('【V4.10.0 · 批次一 · 断点 1/4/5/6 与 overlay 栈】')

/* ───────── 断点 1 · 采集时就地打标 ───────── */
const CAP = read('/newtab/components/useGlobalPopupsCapture.ts')
const GP = read('/newtab/components/GlobalPopups.vue')
check('V410-B1 ★采集入库不再写死空标签：`tags` 必须来自用户输入并过 canonicalTagsOf 归一（上限 10），落点仍是资源卡池 —— 规划断点 1「标签永远空、待打标变永久欠账」', () => {
  if (!CAP || !GP) return false
  /* ① 入库那行不得再是 `tags: []` */
  if (/tags:\s*\[\]\s*,\s*customFields/.test(CAP)) return false
  /* ② 必须真的归一化（与 AI 补全写库同口径），不是把草稿原样塞进去 */
  if (!/tags:\s*canonicalTagsOf\(d\.value,\s*capTagsDraft\.value\)\.slice\(0,\s*10\)/.test(CAP)) return false
  /* ③ 落点不得改回资源台：workspaceId 仍是池 id */
  if (!CAP.includes('CURATION_WS_ID')) return false
  /* ④ 模板必须真的有输入面（否则又是一个只有逻辑没有 UI 的半拉子） */
  return GP.includes('capForm.tagDraft') && GP.includes('capTagSuggestions') && GP.includes('toggleCapTag')
})

check('V410-B1b ★标签选中态不得在模板里逐 chip 调 canonicalTagsOf：它内部要遍历全库四类卡建体系集，键入一个字符就是「chip 数 × 全库卡数」次遍历 —— 必须走预计算的 O(1) 集合', () => {
  if (!CAP || !GP) return false
  if (!CAP.includes('capTagOnSet')) return false
  /* 模板里只许用集合，不许调归一化函数当选中判据 */
  if (/isCapTagOn|canonicalTagsOf/.test(GP.split('<script')[0] || '')) return false
  return /capTagOnSet\.has\(/.test(GP)
})

/* ───────── 断点 4 · 「＋挂指标」不再只弹 toast ───────── */
const PROJ = read('/newtab/views/useCompassTreeProjects.ts')
check('V410-B4 ★「＋挂指标」必须真开任务详情抽屉，不得停在「请先新建一条指标」的引导 toast：写入口径唯一在任务侧（TaskDetailDrawer 的两级下拉维护 metric.taskIds 双向不变量），这里另造选择器就是绕过不变量', () => {
  if (!PROJ) return false
  const f = fnBody(codeOnly(PROJ), 'function bindOrphan(', 'function toggleMetric(')
  if (!f) return false
  /* ① 必须调用既有范式 */
  if (!f.includes('openTaskDetail(taskId)')) return false
  /* ② 不得再弹那句误导性引导 */
  if (f.includes('showToast')) return false
  /* ③ 不得自己先 find 再静默 return —— 那会吞掉 openTaskDetail 的「该任务已不在」回执 */
  if (/d\.value\.tasks\.find/.test(f)) return false
  /* ④ deps 必须真的把 openTaskDetail 传进来（否则是 undefined 调用，运行时才炸） */
  return /openTaskDetail\s*[,}]/.test(codeOnly(PROJ).slice(0, 3000))
})

/* ───────── 断点 5 · 任务归位维护双向不变量 ───────── */
const WORK = read('/newtab/views/useCompassHomeTaskWork.ts')
check('V410-B5 ★任务归位必须维护 metric.taskIds 双向不变量：摘旧指标 + 写新指标 + 去重，三者缺一就会出现「方向树指标下任务凭空消失 / 残留」—— 此前只赋值 task.projectId/metricId，两端都不动', () => {
  if (!WORK) return false
  const f = fnBody(codeOnly(WORK), 'function saveTaskAssign(', 'return {')
  if (!f) return false
  const iOld = f.indexOf('const oldMetricId = task.metricId')
  const iFilter = f.indexOf('metric.taskIds.filter(')
  const iPush = f.indexOf('metric.taskIds.push(')
  if (iOld < 0 || iFilter < 0 || iPush < 0) return false
  /* 顺序必须是「先记旧 → 再改字段 → 摘旧 → 写新」：先改字段再记旧会摘错指标 */
  const iAssign = f.indexOf('task.metricId = taskAssignMetric.value')
  if (!(iOld < iAssign && iAssign < iFilter && iFilter < iPush)) return false
  /* 去重：新指标已含该 id 时不得重复 push */
  return /!metric\.taskIds\.includes\(task\.id\)/.test(f)
})

/* ───────── 断点 6 · 入槽必须告知状态被改 ───────── */
const HOME = read('/newtab/views/useCompassHome.ts')
check('V410-B6 ★入槽把任务推进为「进行中」时必须显式告知并给撤销；★移出槽位不回滚是 V4.7.8 用户拍板、判据 V478-FS-5 在守 —— 本条只补告知，不得引入移出回滚', () => {
  if (!HOME) return false
  const f = fnBody(codeOnly(HOME), 'function selectTaskForSlot(', 'function ')
  if (!f) return false
  /* ① 状态被改时必须给带撤销的回执 */
  if (!f.includes('result.statusWrite?.changed')) return false
  if (!f.includes("label: '撤销'")) return false
  /* ② 撤销只能撤「本次入槽」，且必须先恢复状态再移出槽位 */
  const iRestore = f.indexOf('restoreFocusTaskStatus(')
  const iRemove = f.indexOf('removeTodaySlot(')
  if (iRestore < 0 || iRemove < 0 || iRestore > iRemove) return false
  /* ③ 移出链路不得回滚状态（V478-FS-5 的红线，本轮不得破） */
  const rm = fnBody(codeOnly(HOME), 'function removeTodaySlot(', 'async function copyFocusToToday')
  return !!rm && !/restoreFocusTaskStatus|enterFocusTaskStatus/.test(rm)
})

/* ───────── overlay 栈 · Esc 只关一层 ───────── */
const CDF = read('/shared/components/ConfirmDialog.vue')
const CTX = read('/shared/components/ContextMenu.vue')
check('V410-O1 ★确认框与右键菜单的 Esc 必须只关本层：`stopImmediatePropagation` 截断下游整条 document 级 Esc 链，且必须带「上层在场则让位」判定 —— 只截断不判层会把 Esc 从上层手里抢走', () => {
  if (!CDF || !CTX) return false
  const c = codeOnly(CDF), x = codeOnly(CTX)
  return c.includes('stopImmediatePropagation') && x.includes('stopImmediatePropagation')
    && /function higherOverlayPresent/.test(c) && /function higherOverlayPresent/.test(x)
})

check('V410-O2 ★确认框默认焦点必须在「取消」：破坏性确认（danger 默认 true）原先零初始聚焦，按一下 Enter 就不可逆 —— 且 Enter 不得再无条件确认（焦点在取消钮上时必须交给按钮原生 click）', () => {
  if (!CDF) return false
  const c = codeOnly(CDF)
  if (!c.includes('cancelBtn.value?.focus()')) return false
  /* Enter 分支必须先判焦点是否已在框内按钮上 */
  const k = fnBody(c, 'function onKey(', '</script>') || c
  if (!/onBoxButton/.test(k)) return false
  return /if \(onBoxButton\) return/.test(k)
})

check('V410-O3 ★Esc 截断前必须先判「本层是否打开」：确认框与右键菜单的监听都常驻，没开时截断会替别的层吞掉 Esc —— 这是把"一次关两层"修成"一层都不关"的反向 bug', () => {
  if (!CDF || !CTX) return false
  const c = codeOnly(CDF), x = codeOnly(CTX)
  const iOpen = c.indexOf('if (!confirmState.open) return')
  const iStop = c.indexOf('stopImmediatePropagation')
  const jOpen = x.indexOf('!props.state.open')
  const jStop = x.indexOf('stopImmediatePropagation')
  return iOpen >= 0 && iStop > iOpen && jOpen >= 0 && jStop > jOpen
})
