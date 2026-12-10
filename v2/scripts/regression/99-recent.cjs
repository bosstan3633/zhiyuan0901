/**
 * R174-1 分片 · 99-recent：由 scripts/regression.cjs 原样搬出（分片是搬运不是重写，断言零丢失）。
 * 依赖基建见 ./helpers.cjs；__dirname/__filename 已换锚为 SCRIPTS_DIR/ANCHOR_FILE（语义=原 scripts/ 根与回归自体）。
 */
const {
  fs, path, base, check, runGateSync, gateSha, readGateCache, CONTENT_SRC_FILES, WORKSPACE_SRC_FILES, read, count, exists, codeOnly, srcFileEntries, VER_ANCHOR_LITERAL, CUR_VER, CUR_VTAG, fnBody, segOf, RES_CARD_ACTIONS, RES_ROW_ACTIONS, KANBAN_ACTIONS, ACTION_SEQ, inOrder, IMPORT_FN, OPEN_LINK_FN, stripComments, BADGE, BADGE_TPL, FIELDS, GS, ASSET_KIND, WS82, CTX_FN, CTX_MIRROR, CTX_OWN, RES_CARD_IFACE, LH, LH_TPL, LH_STYLE, TERM_FN, WS84, WSVIEW, HEAD_TPL, BANNER_TPL, LH85, ST85, TPL85, STY85, FOCUS_FN, ADDP_FN, FBAR_TPL, CS86, LH86, CT86, ST86, CS_TPL, CS_STY, WS87, LINK87, REF87, MOD87, WS_TPL, WS_STY, WS88, WS88_TPL, TB88, POP88, TB1_88, SM88, WS89, WS89_TPL, WS90, REF90, ICON90, HEAD90, TB90, CTX90, STYLE90, CH91, STRIP91, STRIP91_C, FOCUS_FN91, OV92, OV92_C, FOCUS_FN92, ESC92, CAP_FN92, TC_FN92, OV93, OV93_C, HEX93, CH94, CH94_C, TODAY94, DONE_STYLE94, CC95, CC95_C, WS96, RDD96, ARCH96, README96, OV97, WS98, WSP107, TM107, CZ107, APP106, WSP106, OV106, CH105, APP105, OV105, WSP105, CC104, WSP104, MIR103, WSP103, BAT102, WSP102, DR101, WSP101, IMP100, WSP100, LP99, CS99, MI108, ITM108, CT108, WSP108, ITM109, MI109, APP109, WSP109, GS109, RB109, walkVueFiles, VUE_BUILTIN_TAGS, walkStyleFiles, STYLE_ALL, CRUD146, ALL_VUE146, ALL_STYLE155, DRAWER147, REPO148, HOT148, SCRIPTS_DIR, ANCHOR_FILE,
} = require('./helpers.cjs');

console.log('【R168 · 性能盘点轮（工作台切换 / 看板 / 常驻浮层 / 徽标节点）】');
check('R168-1 ★AI 徽标图形只挂一份：形状本体在 AiMarkSymbol（全站只挂 App 根一次），AiMark 退化为 <use> ⇒ 一枚徽标 7 节点降到 2（真库资源台一屏 32 枚 ⇒ 少插 160 节点）；入口仍只许 AiEntryButton 引 AiMark', () => {
  const zm = read('/shared/components/AiMark.vue'); const sym = read('/shared/components/AiMarkSymbol.vue'); const app = read('/newtab/App.vue')
  return !/<path|<circle|<rect/.test(zm) && zm.includes('<use href="#zy-ai-mark"') && zm.includes('viewBox="0 0 24 24"') && zm.includes('stroke="currentColor"')
    && (sym.match(/<path|<circle|<rect/g) || []).length === 6 && sym.includes('symbol id="zy-ai-mark"')
    && (app.match(/<AiMarkSymbol/g) || []).length === 1 && app.includes("import AiMarkSymbol from '@/shared/components/AiMarkSymbol.vue'")
    && read('/shared/components/AiEntryButton.vue').includes("from '@/shared/components/AiMark.vue'")
});
check('R168-2（V3.9.8 随迁 · ★V4.7.9 T4 随迁）台面零“常驻浮层”：Workspace 四处弹窗收敛至共享 Modal.vue（内部 v-if="open"），零手写 modal-overlay；资源详情走共享 Drawer 壳内 v-if，旧书签/批量移动浮层不得回流', () => {
  const w = fs.readFileSync(base + '/newtab/views/Workspace.vue', 'utf8'); const css = read('/newtab/views/workspace.css'); const d = read('/shared/components/Drawer.vue'); const m = read('/shared/components/Modal.vue')
  return w.includes('<Modal :open="importModalOpen"') && w.includes('<Modal :open="mirrorOpen"')
    && w.includes('<Modal :open="!!shareImportPending"') && w.includes('<Modal :open="inputModal.open"')
    && !w.includes('class="modal-overlay')
    && !w.includes('bookmarkModalOpen') && !w.includes('moveModalOpen') && !w.includes('moveOneOpen')
    && w.includes('<Drawer :open="drawerOpen" width="520px"') && !w.includes('class="drawer" :class="{open: drawerOpen}"')
    && w.includes('<LinkCardsModal') && m.includes('<section v-if="open"')
    && /<aside v-if="open"[^>]*class="drawer"/.test(d) && d.includes('.drawer-enter-from, .drawer-leave-to { transform: translateX(100%); }')
    && d.includes('prefers-reduced-motion: reduce') && !css.includes('.drawer.open { transform: translateX(0); }')
});
check('R168-3（V3.9.8 随迁）资源池首屏有渲染上限：PAGE=60、rendered 切片、显式“加载更多”与 IntersectionObserver 滚动续载；旧四视图 RENDER_STEP/看板续载接线零残留', () => {
  const pool = read('/newtab/components/compass/PoolCardsPanel.vue'); const w = codeOnly(fs.readFileSync(base + '/newtab/views/Workspace.vue', 'utf8'))
  return pool.includes('const PAGE = 60') && pool.includes('const rendered = computed(() => poolCards.value.slice(0, visibleCount.value))')
    && pool.includes('function renderMore()') && pool.includes('new IntersectionObserver') && pool.includes("rootMargin: '240px'")
    && pool.includes('v-if="hasMore"') && pool.includes('↓ 已显示 {{ rendered.length }} / {{ poolCards.length }} 张')
    && !w.includes('kanbanMore(cat.key)') && !w.includes('onKanbanColScroll') && !w.includes('renderMore()')
});
check('R168-4 ★盘点用的两个口径必须留在 perf 里（体感靠数字不靠印象）：--real 真实路径 R1~R7 与 DOM 账单 M14/R6 计数（可见节点/卡/svg/徽标）——散布 >2 倍时唯一可信的就是结构量', () => {
  const p = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'perf.cjs'), 'utf8').replace(/\r\n/g, '\n')
  return p.includes('M14 账单：可见节点') && p.includes('svg') && p.includes('AI 徽标')
    && p.includes("R7_全局搜索唤起(ms)") && p.includes('R2_冷挂资源台') && p.includes('--real=')
});

console.log('【R169 · 流水口径 / 链接三槽 / 三件事 AI 推荐 / 项目调度重设计 / 文案 / AI 图标】');
check('R169-1（V4.5.0 重指）任务与选题勾选/状态变更都必须进事件流水：status 跟踪集合含 task 与 topic，原先那道 kind===\'curiosity\' 硬门槛不得回流；动词中文单一真源在 eventLog', () => {
  const e = read('/shared/utils/eventLog.ts'); const ch = read('/newtab/views/CompassHome.vue'); const lg = read('/newtab/components/dashboard/DashboardLogDrawer.vue'); const ec = codeOnly(e)
  return ec.includes("new Set(['curiosity', 'task', 'topic'])") && !/kind === 'curiosity' && c\.status/.test(ec)
    && ec.includes('export const EVENT_ACT_LABEL') && ec.includes("status: '改状态'")
    /* R172-T8 重指：动词中文真源的消费方迁到全量记录抽屉（引 EVENT_ACT_LABEL，不各写一份） */
    && lg.includes('EVENT_ACT_LABEL') && !lg.includes("create: '新增', delete: '删除'")
    && !ch.includes("create: '新增', delete: '删除'")
});
check('R169-2 ★事件时间戳逐条取卡自己的 updatedAt，不许整批共用一个 now（"整屏同一分钟"就是它造成的：批量导入给每卡盖同一 now，diff 又给每事件盖同一 now）；缺 updatedAt 的老数据才回落，批量摘要事件本无单卡时间仍用 now', () => {
  const e = codeOnly(read('/shared/utils/eventLog.ts'))
  return e.includes('cardId: string, ts = now') && e.includes('const at = c.updatedAt || now')
    && e.includes("mk('create', kind, titleOf(kind, c), c.id, at)") && e.includes('prev.updatedAt || now')
    && !e.includes('ts: now, action')
});
check('R169-3 ★「最近更新流水」名副其实：数据源=事件流与本卡时间归并（一卡一行、取较晚者、动词跟随胜出的一侧），不再是纯 updatedAt Top30；翻页取代硬砍（第 31 条之后的今日操作"凭空消失"是原缺陷的另一半）；跨年补年份；范围口径写在界面上而不是留给用户猜', () => {
  const d = codeOnly(read('/newtab/composables/useCurationDrill.ts')); const o = read('/newtab/components/CurationDrillDrawer.vue')
  return d.includes('readEventLog') && d.includes("e.kind !== 'resource'") && d.includes('e.ts >= upd') && d.includes('EVENT_ACT_LABEL[e.action]')
    && o.includes('RECENT_PAGE = 30') && !o.includes('.slice(0, 30)') && o.includes('dd-more') && o.includes('getFullYear()')
    && o.includes('本台可见资源卡')
});
check('R169-4 ★导入不许让旧包时间戳盖掉今日改动：资源段合并前先过钳位（只钳 updatedAt，内容仍以来值为准——改内容语义会伤别的导入场景）', () => {
  const i = codeOnly(read('/newtab/composables/useWorkspaceImport.ts'))
  return i.includes('const clampUpdatedAt =') && i.includes('cur.updatedAt > i.updatedAt')
    && i.includes('mergeById(d.value.resources, clampUpdatedAt(d.value.resources, incRes)')
});
check('R169-5 ★三槽口径单一真源在 link.ts：槽序/文案/占位符一份（LINK_SLOT_TABS + linkPlaceholderFor），两处采集/详情表单共用 ★R4-Fb 随迁：第三处原锚在 popup/App.vue，那个独立弹窗从未进过构建、已随降级路径一起撤，这一格换成 ResourceEditForm（详情抽屉里的表单）；两处采集表单不再各写一份 linkType 三元分支（各写一份 ⇒ 加第四种槽时必有一处漏）', () => {
  const l = codeOnly(read('/shared/utils/link.ts')); const gp = read('/newtab/components/GlobalPopups.vue'); const rf = read('/newtab/components/ResourceEditForm.vue')
  return l.includes('export const LINK_SLOT_TABS') && l.includes('export function linkPlaceholderFor')
    && l.includes('export function slotLinkOf') && l.includes('export function switchLinkSlot') && l.includes('export function setLinkSlot')
    && gp.includes('linkPlaceholderFor(capForm.linkType)') && !/capForm\.linkType === 'url'\) return/.test(gp)
    && rf.includes('linkPlaceholderFor(') && !rf.includes("=== 'url' ? 'https://…'")
});
check('R169-6 ★切槽语义（用户主诉"切过去没有就该为空"）：先把当前值存回它所属槽，再取目标槽值进 link；目标槽空 ⇒ link 置空、且空值不留键。同一条纪律也管住非手输路径（挂附件走 setLinkSlot，不许直写 linkType+link 冲掉别槽）', () => {
  const l = codeOnly(read('/shared/utils/link.ts'))
  return l.includes('if (v) m.linkSlots[cur] = m.link') && l.includes('else delete m.linkSlots[cur]')
    && l.includes("m.link = m.linkSlots[next] || ''") && l.includes('if (t === m.linkType) { m.link = value; return }')
});
check('R169-7 ★空槽 ≠ 断链：当前槽空走 .ds-slot-empty 中性说明，只有"有值但只有文件名"才走 .ref-warn 告警（旧行为是切到空槽立刻报"仅存文件名，请补全完整路径"，把没填说成坏了）；断链判据仍只有 linkStateOf 一处', () => {
  const f = read('/newtab/components/ResourceEditForm.vue')
  return f.includes("const slotEmpty = computed(() => !(props.model.link || '').trim())")
    && f.includes('v-if="slotEmpty" class="ds-slot-empty"') && f.includes('v-if="linkIncomplete" class="ref-warn"')
    && f.includes("linkStateOf(props.model.linkType, props.model.link) === 'incomplete'")
});
check('R169-8（V4.2.3 重指 · ★V4.7.8/V4.7.9 再重指备案）★linkSlots 字段只活在八个明确边界：数据模型、link.ts 单一真源、云快照清单（T5 拆至 syncManifest.ts）、镜像快照白名单（T1 显式收敛 resourceMirrors.ts）、同步展示字段名、资源卡全字段 AI 投料、重复资源合并，以及画像「链接可用」纯聚合', () => {
  const fs2 = require('fs'); const path2 = require('path'); const root = path2.resolve(SCRIPTS_DIR, '..', 'src'); const hits = []
  const walk = (d) => { for (const f of fs2.readdirSync(d)) { const p = path2.join(d, f); const st = fs2.statSync(p); if (st.isDirectory()) walk(p); else if (/\.(ts|vue)$/.test(f)) { if (codeOnly(fs2.readFileSync(p, 'utf8')).includes('linkSlots')) hits.push(p.replace(/\\/g, '/')) } } }
  walk(root)
  const ref = codeOnly(read('/newtab/components/ResourceEditForm.vue'))
  return hits.length === 8 && ['shared/models/index.ts', 'shared/utils/link.ts', 'shared/cloud/syncManifest.ts', 'shared/storage/resourceMirrors.ts', 'shared/cloud/syncDisplay.ts', 'shared/ai/select.ts', 'shared/storage/captureDedupe.ts', 'shared/analytics/cardInventory.ts'].every(a => hits.some(h => h.endsWith(a)))
    && ref.includes('switchLinkSlot(model,') && ref.includes('setLinkSlot(props.model,') && !ref.includes('linkSlots')
});
check('R169-9 ★自动写入的三条边界都在：一天只写一次（focusAutoDate）/ 可"今天别推荐"（focusMutedDate）/ 用户手工选过与已完成的格子永不覆盖。落笔口只有 utils 里的 applyFocusOrder 一处（本地与 AI 共用），判据 `s.auto !== true || s.done` 分两处写就会出现"本地守了、AI 那条忘了"：', () => {
  const u = codeOnly(read('/shared/utils/focusSuggest.ts')); const ch = codeOnly(read('/newtab/views/CompassHome.vue')); const m = read('/shared/models/index.ts')
  return m.includes('focusAutoDate?: string') && m.includes('focusMutedDate?: string') && m.includes('auto?: boolean')
    && u.includes('if (s && !s.cleared && (s.auto !== true || s.done)) continue')
    && ch.includes('d.value.focusMutedDate === key || d.value.focusAutoDate === key')
    && ch.includes('d.value.focusMutedDate = todayKey.value')
    && (u.match(/export function applyFocusOrder/g) || []).length === 1
});
check('R169-10 ★AI 挂了不许影响主用途：本地候选先写三格（零 Key 可用），AI 只是"随后复核"；rankFocus 任何一环失败一律返回 null，宿主 catch 后静默保留本地顺序——不弹错、不把台面弄空', () => {
  const a = codeOnly(read('/shared/ai/focusSuggest.ts')); const ch = codeOnly(read('/newtab/views/CompassHome.vue'))
  return (a.match(/catch \{ return null \}/g) || []).length === 2 /* 网络失败一处、JSON 不可解析一处 */
    && ch.includes("const { suggestFocus, applyFocusOrder } = await import('@/shared/utils/focusSuggest')")
    && ch.includes('void refineWithAi(key)') && /catch \{\s*\}/.test(ch)
    && !ch.includes('showToast(\'⚠ AI')
});
check('R169-11（V4.4.0 重指）★模型只有“排序 + 判词”的权力：投料里带本地事实、提示词禁编造数字与改归属、不再提优先级、候选外的 taskId 计入消毒账、无判词或非 high 置信不占格', () => {
  const a = codeOnly(read('/shared/ai/focusSuggest.ts')); const sc = read('/shared/ai/scenarios.ts')
  const start = sc.indexOf('export const focusRankSystem')
  const end = sc.indexOf('export const reviewNarrateSystem', start)
  const focusPrompt = start >= 0 && end > start ? sc.slice(start, end) : ''
  return sc.includes('export const focusRankSystem') && focusPrompt.includes('不许编造候选里没有的数字') && focusPrompt.includes('不许替用户改归属')
    && !focusPrompt.includes('优先级')
    && a.includes('if (!known.has(id) || order.includes(id)) continue')
    && a.includes("if (!w || it.confidence !== 'high') continue")
    && a.includes('c.facts.join')
});
check('R169-12（V4.7.6 重指）页头「为什么是这三件」入口与整块浮层退役；自动推荐仍保留行内依据与手工锁定标识，换一批和 AI 复核收进工作板更多菜单', () => {
  const ch = read('/newtab/views/CompassHome.vue')
  return !ch.includes('data-testid="focus-why-ico"') && !ch.includes('v-if="whyOpen" class="focus-why"')
    && ch.includes('v-if="c.slot?.auto === true"') && ch.includes('class="focus-lock">手动锁定')
    && ch.includes('class="focus-reason-line"')
    && ch.includes('class="focus-more-menu"')
    && ch.includes('reshuffleFocus(); focusMoreOpen = false')
    && ch.includes('openFocusReview(); focusMoreOpen = false')
});
check('R169-13 ★整行归属=进方向树的唯一入口', () => { const h = read('/newtab/views/CompassHome.vue'); return !h.includes('cur-crumb') && !h.includes('gotoTree');  });
check('R169-14（V4.4.0 重指）子任务卡内视口与写入口整体退役；今日三件事整行进任务详情，槽位完成仍由 toggleTodayDone 落库，FocusDetail 不再挂首页', () => {
  const h = read('/newtab/views/CompassHome.vue'); const c = codeOnly(h)
  return !c.includes('class="tc-subs"') && !c.includes('function onSubScroll')      /* 视口本体与滚动监听已删（codeOnly 剥退役注释） */
    && !h.includes('function toggleSlotSub') && !h.includes('doneAt: !s.done ? Date.now() : undefined')
    && h.includes('toggleTodayDone(c.slot)')
    && !h.includes('<FocusDetail') && !h.includes('@toggle-sub=')
    && !h.includes('spot-dual')
});
check('R169-15 ★R2-② 重指带备案（2026-10-16 P5 翻转）：原「槽内视口只勾选/进详情、零输入控件」随视口退役改钉「FocusDetail 单行零输入 + 溢出 +N + openCellTask 进详情仍在」', () => {
  const h = read('/newtab/views/CompassHome.vue'); const c = codeOnly(h)
  const fd = read('/newtab/components/compass/FocusDetail.vue')
  const i0 = fd.indexOf('visibleSubs'), i1 = fd.indexOf('onSplit')
  const seg = i0 >= 0 && i1 > i0 ? fd.slice(i0, i1) : ''
  return i0 > 0 && i1 > i0 && !/<input|<textarea/.test(seg)                        /* 单行子任务区零输入控件（勾选由 span @click 承担） */
    && fd.includes('const VISIBLE_MAX = 3') && fd.includes('+{{ overflow }}')        /* 前 3 条 + 溢出 +N 结构在位 */
    && !c.includes('class="tc-subs"') && !c.includes('tc-sub-more')                 /* 旧视口与溢出行零残留 */
    && h.includes('openCellTask')
});
check('R169-16 ★有意偏离原型并备案', () => { const h = read('/newtab/views/CompassHome.vue'); const pc = read('/newtab/views/ProjectCuration.vue'); return !h.includes('展开关联任务树') && pc.includes('metric-head2') && pc.includes('openTaskAdd') && pc.includes('removeMetric');  });
check('R169-17 ★设置页导入导出文案（V3.9.23 重指：书签并入数据包并直接入池，不再创建策展台）：模板可见文字零轮次号；"导入前自动备份"、书签直入资源卡池与"附件要两步迁"都写进界面', () => {
  const gs = read('/newtab/views/GlobalSettings.vue')
  const dm = read('/newtab/views/settings/SettingsDataManagement.vue')
  const tplRaw = dm.slice(dm.indexOf('<template>'), dm.lastIndexOf('</template>'))
  const tpl = codeOnly(tplRaw) /* 只判模板：注释里的轮次号是开发者账（且本文件 script 在 template 之后，整段切会连脚本一起判） */
  const ws = read('/newtab/views/Workspace.vue'); const man = read('/newtab/manual-data.ts')
  return !/第[卌卅卄一二三四五六七八九十]{1,4}轮/.test(tpl)
    && dm.includes('解析后直接进入资源卡池；文件夹路径转为资源标签')
    && dm.includes('不会创建策展台，也不需要选择归属')
    && !dm.includes('前 2 级文件夹建成分类')
    && dm.includes('导入前会自动下载当前数据备份')
    && !ws.includes('文件夹结构生成为分类（最多 2 级）')
    && man.includes('两步') && man.includes('不在 JSON 里')
    && gs.includes('runtimeVersion');
});
check('R169-19 ★AI 徽标换骨第二轮（② 渐变实心脸）：图形仍只有一份、轮廓语义未动（头+双眼+天线，6 个形状），呈现改走两个可覆写口子 --ai-mark-fill / --ai-mark-eye；渐变两端一律取 accent 令牌，symbol 内零硬编码色（白眼睛除外——它是"头上的洞"，与宿主底色无关）', () => {
  const sym = read('/shared/components/AiMarkSymbol.vue'); const zm = read('/shared/components/AiMark.vue')
  const css = sym.slice(sym.indexOf('<style>'))
  return (sym.match(/<path|<circle|<rect/g) || []).length === 6 && sym.includes('symbol id="zy-ai-mark"')
    && css.includes('fill: var(--ai-mark-fill, url(#zy-ai-grad))') && css.includes('fill: var(--ai-mark-eye, #fff)')
    && css.includes('stop-color: var(--accent)') && css.includes('stop-color: var(--accent-2)')
    && !/#[0-9a-fA-F]{3,6}/.test(css.replace(/#fff\)/g, ''))
    && !/<path|<circle|<rect/.test(zm) && zm.includes('<use href="#zy-ai-mark"')
});
check('R169-20（V4.4.0 重指）★AI 徽标仍遵守反相与中性底分工：论点 AI 钮翻 accent 底时保留白色徽标；任务详情两个 AI 入口改用中性/淡蓝底，不再翻实心 accent，旧 ts-ai-cell 反相锚退役', () => {
  const ch = read('/newtab/views/CompassHome.vue'); const tdd = read('/newtab/components/compass/TaskDetailDrawer.vue'); const tab = read('/newtab/components/ThesisAiBtn.vue')
  const ov = '--ai-mark-fill: #fff; --ai-mark-eye: var(--accent)'
  return tdd.includes('.ts-ai-primary:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent-light) 72%, var(--surface)); }')
    && !tdd.includes('.ts-ai-cell') && !tdd.includes('.ts-ai-primary:hover { background: var(--accent)')
    && tab.includes('.th-ai-btn:hover { background: var(--accent); color: #fff; ' + ov + '; }')
    && ch.includes('.why-trigger.on { border-color: var(--accent); background: var(--accent-light); color: var(--accent-ink); }')
    && !ch.includes('.focus-why-ico')
});
check('R169-21 ★自动推荐的触发点注册顺序（本轮自查抓到的真缺陷）：watch(d) 必须在 todayKey/FOCUS_LIMIT/ensureAutoFocus 之后注册 —— immediate watch 在 setup 期就跑，放文件头会读尚未初始化的 const（TDZ），async 把异常吞成 unhandled rejection ⇒ 首屏三格永远空、界面上一个字都不说。perf-census A/B 实测到才修（641 vs 640）', () => {
  const ch = codeOnly(read('/newtab/views/CompassHome.vue'))
  const iWatch = ch.indexOf("watch(d, (dd) => { if (dd) void ensureAutoFocus() }, { immediate: true })")
  const iFn = ch.indexOf('async function ensureAutoFocus')
  const iKey = ch.indexOf('const todayKey = computed')
  const iMount = ch.indexOf('onMounted(() => { refreshWce?.() })')
  return iWatch > iFn && iWatch > iKey && iWatch > iMount && !ch.includes('void ensureAutoFocus() })')
});
check('R169-22 ★"今天已推荐过"的章只在真看过任务池之后才盖：候选为空且库里确实没有未完成事项 ⇒ 不写 focusAutoDate（否则 store.data 尚未载入的那一瞬间会被误当成"用户的一天"，这一整天再也不会有推荐）', () => {
  const ch = codeOnly(read('/newtab/views/CompassHome.vue'))
  const seg = ch.slice(ch.indexOf('async function ensureAutoFocus'), ch.indexOf('void refineWithAi(key)'))
  return seg.includes("if (!cands.length) {") && seg.includes('some(t => !t.deletedAt && !isTaskDone(d.value, t))')
    && /if \(!cands\.length\) \{[\s\S]*?\n    return\n  \}/.test(seg) && !seg.includes('d.value.focusAutoDate = key\n  if (!cands.length)')
});

// ============== R169-老账闭环（R168 交付说明 §七 + R164 提案 E3/E4） ==============
console.log('【R169-老账闭环】');
// V3.7.0（R179）退役：分类控件随池语义整体退役（ResourceEditForm 不再有分类行）——
// 「分类自绘选择器」这条老账随宿主消失而结清；CatPicker 组件本体保留（随 R2 管理面再议），
// 本断言转守退役边界：表单零分类控件 + 组件本体健在（可直接复用）。
check('R169-23 老账①（V3.7.0 退役）：ResourceEditForm 分类控件零残留（分类 select、categoryId 绑定与 CatPicker 一并下线）；V4.1.3 仅新增来源类型下拉；CatPicker 组件本体保留待复用', () => {
  const f = codeOnly(read('/newtab/components/ResourceEditForm.vue'));
  const cp = read('/shared/components/CatPicker.vue').replace(/\r\n/g, '\n');
  return !f.includes('model.categoryId') && !f.includes('CatPicker') && !f.includes('catOptions') && f.includes('aria-label="来源类型"')
    && cp.includes("defineProps<{") && cp.includes('modelValue?: string') && cp.includes("emit('update:modelValue', id)")
    && cp.includes("e.key === 'Escape'") && cp.includes("e.key === 'ArrowDown'") && cp.includes("e.key === 'Enter'")
    && cp.includes('useOverlayTarget');
});
check('R173-T1（V3.9.8 随迁）看板窗口化随四视图退役；性能语义迁到资源池分页：首屏只渲染 PAGE 张，滚动/点击增量续载，定位目标先扩窗再滚动高亮；旧看板窗口化不得在 Workspace 回流', () => {
  const pool = read('/newtab/components/compass/PoolCardsPanel.vue'); const v = codeOnly(read('/newtab/composables/useResourceView.ts')); const w = codeOnly(fs.readFileSync(base + '/newtab/views/Workspace.vue', 'utf8')); const css = read('/newtab/views/workspace.css')
  return pool.includes('const PAGE = 60') && pool.includes('const visibleCount = ref(PAGE)')
    && pool.includes('const rendered = computed(() => poolCards.value.slice(0, visibleCount.value))')
    && pool.includes('visibleCount.value += PAGE') && pool.includes('new IntersectionObserver')
    && pool.includes('visibleCount.value = Math.max(visibleCount.value, poolCards.value.findIndex(r => r.id === hl) + 1)')
    && pool.includes("document.querySelector(`[data-rid=\"${hl}\"]`)?.scrollIntoView")
    && v.includes('const KANBAN_COL_PITCH = 274') && v.includes('const KANBAN_COL_BUFFER = 2')
    && !w.includes('kanbanGhostL') && !w.includes('kanbanGhostR') && !w.includes('kc-card')
    && !w.includes('setKanbanDragCol') && !css.includes('.kanban-col.kc-ghost');
});
check('R169-25 老账③ 抽屉两代容器合并：Workspace 自绘 .drawer 退役、资源详情抽屉走共享 Drawer.vue 壳（Teleport/Esc/遮罩/进出场/reduced-motion 单源）；壳带 bodyClass prop 承载镜像只读态；workspace.css 零 .dr-head/.dr-close/.drawer{ 残留（.dr-footer-btn 家族因弹窗复用而保留，见交付说明）★备案：本条对 Workspace.vue 用裸读不用 codeOnly——模板 accept="image/*," 的 /* 会被注释剥离吞掉后续代码（R169 实踩）', () => {
  const w = fs.readFileSync(base + '/newtab/views/Workspace.vue', 'utf8').replace(/\r\n/g, '\n');
  const d = read('/shared/components/Drawer.vue').replace(/\r\n/g, '\n');
  const css = read('/newtab/views/workspace.css');
  return !w.includes('class="drawer"') && !w.includes('class="overlay"')
    && w.includes('<Drawer :open="drawerOpen" width="520px" :body-class="drawerReadonly') && w.includes("import Drawer from '@/shared/components/Drawer.vue'")
    && d.includes('bodyClass?: string') && d.includes(':class="bodyClass"') && d.includes('prefers-reduced-motion: reduce')
    && !css.includes('.dr-head') && !css.includes('.dr-close') && !css.includes('.drawer {') && !css.includes('.dr-enter-active')
    && css.includes('.dr-readonly .ref-form') && css.includes('.dr-footer-btn {');
});
check('R169-26 老账④ 脚本归档白名单：scripts/ 根目录只允许 28 个登记脚本（门禁/量具/生成器）；一次性探针 9 个已归档 scripts/archive/（R164 提案 E4：门禁清单只列活的）——根目录出现未登记文件即红 ★R174-1 备案：regression/ 分片目录（helpers + 时代分片，见 R164-2 行数门禁）随分片落地加入白名单；★R4-Ea 备案：browser.cjs 是七个门禁脚本共用的浏览器解析实现，属门禁基建不是探针；★G4/G6(V3.8.27)：a11y-tab-audit.cjs（键盘可达审计）与 install-hooks.cjs（pre-commit 安装器）登记入册；★B7-e(V3.8.40)：m6-responsive-audit.cjs 登记入册（响应式实拍量具——量的是运行时盒子，静态扫描读不出横向溢出，与 theme-audit 同类）；★B8(V3.8.41)：orphan-check.cjs 登记入册（import 图孤立检测——"grep 文件名"数不出引用数，注释/备案句/字符串里都有文件名而真 import 只有两种形态）；★P0-3(V3.8.42)：shoot-settings-prototype.cjs 登记入册（设置页高保真实拍量具——**原型审核件必须来自真实构建产物而非手绘**，手绘等于引入与代码无关的第二个真相源；与 theme-audit 同类但不同用途：不更新权威 census，只出审核图，故不进回归链）；★P0-3 第三批(V3.8.42)：probe-gs-baseline.cjs 登记入册（**样式作用域探针**——直接读 computed style 与 data-v，用来证明「父组件 scoped 样式命中不了子组件内部元素」。它的价值在于：像素 A/B 报过假绿（跳过 0 张），而这类 bug 用**计算样式**一读就穿帮；本批的基类外提就是靠它证伪的）；★G-02/G-05(V3.9.11)：curation-pressure.cjs（策展导出压力与边界门禁）与 perf-slo.cjs（六类真实浏览器性能 SLO 采样）登记入册；★V4.9.1 备案：shot-insight-panorama.cjs 登记入册（洞察卡全景图实拍量具——`theme-audit.cjs` 的 SCENES 里**没有洞察卡镜头**，自动实拍永远拍不到全景图，而全景图是 V4.9.0 最核心的 UI 改动；它注入真实形状的洞察卡后拍四主题 + 滚到底一张，不更新权威 census，故与 shoot-settings-prototype 同类不进回归链）；★V4.9.2 备案：shot-insight-views.cjs 登记入册（洞察卡**三视图 + 抽屉 + 左对齐**实拍量具——panorama 那支只拍画像页弹层，拍不到卡池面板的卡片/列表/时间线三视图；同属审核量具、不更新权威 census、不进回归链）；★V4.9.3 备案：shot-v493-fixes.cjs 登记入册（本轮四处 UI 改动的实拍量具——洞察卡卡面的下载 / 删除两枚入口与结论完整呈现、好奇心详情的「支持资源」块、策展台论证卡的新建 / 列表 / 删除面、资源卡详情的两块拉伸手柄与自定义字段可改；这四处 `theme-audit.cjs` 的 SCENES 都拍不到，且第一版实拍当场抓到论证卡弹窗的输入框错位与删除钮被拉满——量具本身就是为「改动面必须有真图」立的；同属审核量具、不更新权威 census、不进回归链）；★V4.10.0 备案：style-ratchet.cjs 登记入册（视觉散值棘轮——数 <11px 字号 / gap / padding / radius / font-weight 五维阶外值并判回涨；它是「把散值收敛回令牌」这类改动的**自证量具**，没有基线读数就无法证明收敛，属门禁不是探针）；★V4.10.0 第二批备案：shot-v410-fixes.cjs 登记入册（本轮三处 UI 改动的实拍量具——采集面板的标签行与已有标签 chip 点选、破坏性确认框默认焦点在「取消」、Esc 只关一层而底层抽屉仍在；这三处 theme-audit.cjs 的 SCENES 都拍不到。★它的触发点选的是**真走 useConfirm 的入口**（回收站「清空当前分区」），因为任务 / 资源 / 选题详情的删除走 ArmDeleteButton 扣扳机、不经 ConfirmDialog——造假入口等于拍一个产品里不存在的形态；同属审核量具、不更新权威 census、不进回归链）', () => {
  const ALLOW = ['a11y-tab-audit.cjs', 'install-hooks.cjs', 'browser.cjs', 'check-cycles.cjs', 'curation-pressure.cjs', 'dead-css-scan.cjs', 'e2e.cjs', 'entry-literals.cjs', 'entry-matrix.cjs', 'gen-code-index.cjs', 'gen-design-doc.cjs', 'gen-pinyin-table.cjs', 'img-diff.cjs', 'm6-responsive-audit.cjs', 'orphan-check.cjs', 'pack.cjs', 'perf-census.cjs', 'perf-slo.cjs', 'perf.cjs', 'probe-f.cjs', 'probe-gs-baseline.cjs', 'regression-eb.cjs', 'regression.cjs', 'shot-insight-panorama.cjs', 'shot-insight-views.cjs', 'shot-v410-fixes.cjs', 'shot-v493-fixes.cjs', 'shoot-settings-prototype.cjs', 'style-ratchet.cjs', 'test-import-compat.cjs', 'theme-audit.cjs', 'theme-contrast.cjs'];
  const actual = fs.readdirSync(SCRIPTS_DIR).filter(f => f !== 'archive' && f !== 'regression' && !f.endsWith('.log') && !f.startsWith('.'));
  return actual.length === ALLOW.length && actual.every(f => ALLOW.includes(f)) && fs.existsSync(path.join(SCRIPTS_DIR, 'archive', 'test-perf.cjs')) && fs.existsSync(path.join(SCRIPTS_DIR, 'regression', 'helpers.cjs'));
});
check('R174-2 ZIP 减重（04-69 T0-b）：pack.cjs 发布包剥离 .vite/ 构建元数据（dist/.vite/manifest.json 29,010B 运行时零引用，与 *.map 同列剥出）+ logo 单源化（src/assets/logo.png 退役，见 10-foundations logo 断言备案）——两项合计原始 −47,641B；判据：pack.cjs 含 viteDir 剥离逻辑 + logo 双源不复存在', () => {
  const p = read('/../scripts/pack.cjs');
  return p.includes("path.sep + '.vite' + path.sep") && p.includes("!f.includes(viteDir)") && !fs.existsSync(base + '/assets/logo.png');
});
/* ★R176 重指备案（2026-10-21）：本条判据的**两处锚点**随 R176 修复而改指，语义未放松、只增不减。
   ① 「k ≤ boundary 换快照」→「k < boundary 换快照 + k == boundary 留重建」。
      理由：边界日的定义是「日志里最早一条非 system 事件的日期」，它同时是**日志幸存起点**与
      **当日仍在增长的那一天**。原口径把边界日当天也整段换快照 ⇒ 当天再发生的调出/采集被
      「当天早些时候的快照切片」冻住（探针实测：重建 u=1 ⇒ 合并后 u=0/w=1，用户看到热力图
      「今天」那一格不涨）。R176 改为边界日当天留重建 ⇒ 该格会随当天操作实时增长。
      行为级判据在 R176-1/R176-2（分片 96-R176-daily-stats），本条守的是**地基形状**未变。
   ② 「const snap = await loadDailySnapshotCache()」→「const snap = await readLatestSnapshotForWrite()」。
      理由：写路径原先吃本上下文的陈旧缓存 ⇒ A 上下文会把 B 上下文刚补好的历史格子整段覆盖掉
      （探针实测：库里 ['2026-03-03'] ⇒ A 写完后只剩 ['2026-10-21']）。
      R176 改为写前重读库里的最新快照；读侧仍走 loadDailySnapshotCache（那条不变）。
      负锚补一条：写路径不得直接吃 snapCache。 */
check('R174-3 ★zy_daily_stats 落盘（04-69 T1）：热力图不褪色的数据地基——① 独立存储通道 dailyStatsStore.ts（时间闸 45s + 页隐藏/卸载 flushDailyStatsNow 跳闸补写 + 内容未变跳写 + base 恒存 0 由消费方反推）；② repository saveData/saveDataNow 两处保存链都挂 scheduleDailyStatsWrite（不进整库 set 包）；③ 纯合并 mergeDailyStats：边界日规则——k>boundary 重建权威 / k<boundary 且重建无此日整日取快照 / 重建有此日则**事件段换快照（c/del/s/u/x）+ 字段段留重建（d/sub/focus/link）**，w = 快照事件分+重建字段分（防边界日幸存事件双计）；★R176 重指：k == boundary（边界日当天）留重建，不换快照（否则当天新事件被陈旧快照冻住）；④ 数据桥 useDashboardStats 启动装载 readDailySnapshot + snapRef 触发重算（首帧不等快照）；⑤ V3.9.7 写闸与卸载补写竞态——排程保存最新数据并串行补写，碰在途写不丢最后一次用户动作；★R176 重指：写路径写前重读库里的最新快照（readLatestSnapshotForWrite），不吃本上下文的陈旧缓存', () => {
  const st = read('/shared/storage/dailyStatsStore.ts');
  const rp = read('/shared/storage/repository.ts');
  const ds = read('/shared/utils/dailyStats.ts');
  const ub = read('/newtab/components/dashboard/useDashboardStats.ts');
  return st.includes('DAILY_STATS_WRITE_GATE_MS = 45_000') && st.includes("document.addEventListener('visibilitychange'") && st.includes("window.addEventListener('pagehide'")
    && st.includes('flushDailyStatsNow') && st.includes("base: { res: 0, task: 0, curio: 0, topic: 0, link: 0 }") && st.includes('json === lastWrittenJson')
    && st.includes('pendingWriteData = data') && st.includes('pendingWriteData = null') && st.includes('scheduledData = data')
    && (rp.match(/scheduleDailyStatsWrite\(cache\)/g) || []).length === 2 && !rp.includes('DAILY_STATS_STORE_KEY')
    && ds.includes('export function mergeDailyStats(') && ds.includes('export function boundaryDayOf(') && ds.includes('export function eventFieldW(')
    && ds.includes('c: sr.c, del: sr.del, s: sr.s, u: sr.u, edit: sr.edit, outcome: sr.outcome, x: sr.x') && ds.includes('if (k > boundary) continue')
    && ds.includes('if (k === boundary)')   // ★R176 重指：边界日当天留重建
    && st.includes('export function loadDailySnapshotCache') && st.includes('const snap = await readLatestSnapshotForWrite()') && st.includes('mergeDailyStats(snap, rebuild, boundaryDayOf(events))')
    && !/writeDailyStatsNow[\s\S]{0,600}mergeDailyStats\(snapCache/.test(st)   // ★R176 负锚：写路径不吃陈旧缓存
    && ub.includes('loadDailySnapshotCache') && ub.includes('mergeDailyStats(snapRef.value, rebuilt, boundaryDayOf(ev))') && ub.includes('snapRef.value = s');
});
check('R174-4 概览带 ★W10 退役重指带备案：概览带（DashboardOverview + 概览带专段版式）随 W10 时间轴三段式重构整体退役——D1 拍板砍假六维、存量摘要后由 Hero 承接；★B8 补（V3.8.41）：其版式 CSS（.dz-sec-ov 等 13 条）已随换真 census 被 dead-css-scan 判死并删除；★V3.9.3 再随迁：四格核心读数从 Hero 归位 PiOverview，宿主仍 import pi-timeline.css 且不再 import DashboardOverview。判据三条腿：① DashboardOverview.vue 文件不存在 ② 概览四格 total/entropy/support/focus 在位 ③ 宿主样式接线在位', () => {
  const fsx = require('fs');
  const gone = !fsx.existsSync(path.resolve(base, 'newtab/components/dashboard/DashboardOverview.vue'));
  const overview = read('/newtab/components/profile/PiOverview.vue');
  const pi = read('/newtab/views/ProfileInsights.vue');
  return gone
    && (overview.match(/<button class="pi-ov-kpi[\s"]/g) || []).length === 4
    && overview.includes("emit('kpi-drill', 'total')") && overview.includes("emit('kpi-drill', 'entropy')")
    && overview.includes("emit('kpi-drill', 'support')") && overview.includes("emit('kpi-drill', 'focus')")
    && pi.includes("import '@/newtab/components/profile/pi-timeline.css'")
    && !codeOnly(pi).includes('DashboardOverview');
});
check('R174-5（V4.5.0 重指）热力图焦点化：摘要四卡压单行指标条（说明收 title tooltip，.d 保 DOM）+ 四主题六档色阶低两档拉距；两个亮主题实读 ΔL* 仍可辨', () => {
  const h = read('/newtab/components/dashboard/Heatmap.vue');
  const tk = read('/shared/styles/tokens.css');
  const lv = read('/shared/utils/dailyStats.ts');
  const hex2lab = (hex) => {
    const c = [0, 2, 4].map(i => { let v = parseInt(hex.slice(i + 1, i + 3), 16) / 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; });
    const X = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047, Y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, Z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
    const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    return 116 * f(Y) - 16;
  };
  const dL = (a, b) => Math.abs(hex2lab(a) - hex2lab(b));
  const readHeat = (theme) => {
    const i = tk.indexOf(`[data-theme='${theme}']`)
    const block = i >= 0 ? tk.slice(i, tk.indexOf('}', i)) : ''
    return [0, 1, 2].map(n => (block.match(new RegExp(`--heat-${n}:\\s*(#[0-9A-Fa-f]{6})`)) || [])[1]).filter(Boolean)
  }
  const lightPairs = [readHeat('apple'), readHeat('notion')].filter(x => x.length === 3)
  return h.includes(':title="s.d"') && h.includes('<span class="d">{{ s.d }}</span>')
    && (tk.match(/--heat-0:/g) || []).length === 4 && (tk.match(/--heat-5:/g) || []).length === 4
    && lightPairs.every(([l0, l1, l2]) => dL(l0, l1) >= 5 && dL(l1, l2) >= 4)
    && lv.includes("w <= 8 ? 1 : w <= 18 ? 2 : w <= 32 ? 3 : w <= 52 ? 4 : 5") && lv.includes("['静默', '轻触', '常规', '高负荷', '冲刺', '满格']");
});
check('R174-6 saveReportCard 刷新分支进撤销栈（04-69；04-68 §5 挂账「文案承诺可撤销而刷新分支不进」收口）：dup 分支捕获刷新前 description/tags/updatedAt 并 pushUndo 恢复型撤销（非软删——卡还在，被改的是内容），回执文案补 Ctrl/Cmd+Z 可撤销承诺——文案与行为一致', () => {
  const rp = read('/shared/ai/reports.ts');
  return rp.includes('const prevDesc = dup.description') && rp.includes('撤销报告卡刷新') && rp.includes('{ ...dup, description: prevDesc, tags: prevTags, updatedAt: prevAt }')
    && rp.includes('（同日重跑不另起新卡 · Ctrl/Cmd+Z 可撤销）');
});
check('R169-27 老账④ 文档冻结：docs/ 300+ 份交付说明标记为只读归档（README 冻结声明在位；现状唯一活清单 = 文档中心/06-2，R164 提案 E3）', () => {
  const rm = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', '..', 'docs', 'README.md'), 'utf8');
  return rm.includes('只读归档') && rm.includes('06-2');
});

check('R170-1 项目详情入口：ProjectCuration 标题行补「📄 详情」按钮（用户红框反馈）——本页挂 ProjectDetailDrawer（此前只挂在方向树/北极星，两宿主同源单份不重建）', () => {
  const pc = read('/newtab/views/ProjectCuration.vue');
  return pc.includes("import ProjectDetailDrawer from '../components/ProjectDetailDrawer.vue'")
    && pc.includes('<ProjectDetailDrawer :open="projDetailOpen && !!currentProject" :project-id="currentProject?.id || \'\'" @close="projDetailOpen = false" />')
    && pc.includes('function openProjectDetail') && pc.includes('@click="openProjectDetail"')
    && pc.includes('pb-title .pd-open');
});

check('R170-2 详情抽屉全局统一拖宽：共享 Drawer.vue 壳左缘 .drawer-resize 把手（420~min(85vw,960) 夹住 + 双击复位默认宽）+ 记忆口径 = 全局单键 UIPrefs.drawerWs.shared（拍板：全局统一，不按抽屉分键；TaskDetailDrawer 自有 drawerWs.task 先于本机制存在、保持不动）；拖拽期 .dragging 禁选区禁过渡', () => {
  const d = read('/shared/components/Drawer.vue');
  return d.includes('drawer-resize') && d.includes('function startResize') && d.includes('clampW')
    && d.includes('drawerWs?.shared') && d.includes('shared: w.value') && d.includes('saveUIPrefs({ drawerWs: store.ui?.drawerWs || { shared: w.value } })')
    && d.includes('@dblclick="resetWidth"') && d.includes('user-select: none') && d.includes('W_MIN = 420');
});

check('R170-3 导入页「选择文件」按钮防挤压：.gs-io-btn 加 flex-shrink:0 + nowrap + align-self:center（描述文字一长按钮被压到换行，用户截图反馈）', () => {
  const dm = read('/newtab/views/settings/SettingsDataManagement.vue');
  return dm.includes('.dm-tools { display: flex; flex-wrap: wrap;')
    && dm.includes('<button class="gs-btn" @click="triggerPackageImport">选择文件</button>')
    && dm.includes(':disabled="assetPacking || !assetIndexCount" @click="packAssets"')
    && dm.includes(':disabled="bookmarkBusy" @click="bookmarkInput?.click()"')
    && dm.includes('<button class="gs-btn" @click="assetPackInput?.click()">导入附件包</button>');
});

check('R170-4 ★视觉走查工具注入时序修复：theme-audit 注入 zy_data/zy_ui 后必须整页重载一次——后注入的 uiPrefs 到不了运行中的 store.ui（mergeExternalUIPrefs 替换 uiCache 对象而 store.ui 持旧引用），真库有脏 isThesis 卡时资源台回落默认金字塔 ⇒ 资源卡详情镜头 .res-card 恒命中 0（v3.6.1 基线同现，纯工具盲区）；reload 丢 hash 坑以「记下→重载→写回」闭环', () => {
  const t = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'theme-audit.cjs'), 'utf8');
  return t.includes('keepHash') && t.includes('page.reload(') && t.includes('location.hash = h') && t.includes('R170 备案');
});

// ===== R171 V3.6.4（数据卫生 + 命令面板收口 + AiMark 改名） =====

check('R171-1 ★中心论点重复双函数真源：hub.ts 出 countThesisDuplicates（纯盘点不改数据）+ sanitizeThesisDuplicates（落地修复，幂等、只动活卡、保留每台数组序首张、软删卡不动）——不变量「每台最多一张 isThesis」的老数据违规有了统一修复原语', () => {
  const h = read('/shared/storage/hub.ts');
  return h.includes('export function countThesisDuplicates') && h.includes('export function sanitizeThesisDuplicates')
    && h.includes('R171-A1') && h.includes('r.deletedAt || !r.isThesis');
});

check('R171-2 ★两条导入链即净化：策展台数据包导入（useWorkspaceImport.handleBoardImport）与设置页全量导入（GlobalSettings.mergeImport）合并后都跑 sanitizeThesisDuplicates，且 toast 明示清理张数——导入不再制造幽灵论点', () => {
  const im = read('/newtab/composables/useWorkspaceImport.ts');
  const dp = read('/newtab/views/settings/dataPackage.ts');
  const dm = read('/newtab/views/settings/SettingsDataManagement.vue');
  return im.includes('sanitizeThesisDuplicates(d.value)') && im.includes('中心论点重复已净化')
    && dp.includes('const thesisFix = sanitizeThesisDuplicates(d)')
    && dm.includes('r.thesisClear') && dm.includes('中心论点净化 ${r.thesisClear}');
});

/* ★V3.8.42 P0-3 第四批重指（纪律 11「承重锚换了就重指」）：
   导出数据子域已搬为 settings/SettingsExportPanel.vue，卡片挂载随之进子域。
   旧锚 `gs.includes('<DataCheckupCard v-if="activePage === \'export\'" />')` 有两处失效：
     ① 挂载行已不在宿主本体（聚合读也命中不到那串字面量）；
     ② 面板显隐**没有丢**——它搬到宿主给子组件的 `v-if="activePage === 'export'"` 上，
        组件内部 activePage 不可达，故那行必须摘成恒真（照此重指时**不能只改锚不改语义**，
        否则子域里的卡片会常驻挂载、四个页面都冒出一张体检卡）。
   重指后仍钉两件事：卡片真挂在导出子域里 + 该子域真被宿主的 export 显隐门控。 */
check('R171-3 ★数据体检卡（设置→导出数据页）：中心论点重复检测（纯盘点 countThesisDuplicates，挂载即刷新）+ 一键修复按钮（useConfirm 确认 → sanitizeThesisDuplicates → persist → 复扫）——真库脏卡有了不进 AI 链的修复入口（R171 重指：R164-2 增长门禁，卡片实现抽独立组件 DataCheckupCard.vue，宿主一行挂载；V3.8.42 P0-3 第四批再随导出子域迁入 SettingsExportPanel.vue，显隐门控上移到宿主接线上）', () => {
  const dc = read('/newtab/components/DataCheckupCard.vue');
  const ep = read('/newtab/views/settings/SettingsDataManagement.vue');
  const gs = read('/newtab/views/GlobalSettings.vue');
  return dc.includes('<Icon name="stethoscope"') && dc.includes('数据体检') && dc.includes('refreshThesisScan') && dc.includes('fixThesisDuplicates')
    && dc.includes("countThesisDuplicates(store.data!)") && dc.includes('onMounted(refreshThesisScan)')
    /* 卡片真挂在导出子域里，且是恒真挂载（显隐交给宿主那一层） */
    && ep.includes('<DataCheckupCard />') && !/<DataCheckupCard[^>]*v-if/.test(ep)
    && /<!-- 数据包 -->\s*\n\s*<template v-if="tab === 'package'">[\s\S]*?<DataCheckupCard \/>[\s\S]*?<\/template>/.test(ep)
    /* ★负锚的写法踩过一次坑（纪律 18「负锚在聚合下会放大」的镜像形态）：
       `gs` 是**聚合读**（宿主 + settings/ 全目录），拿它判「宿主内不得残留裸挂载」必然假红——
       子域里那份挂载自己就把这个字符串喂进来了。正解不是改去读宿主本体，而是把语义写准：
       **聚合全文里这张卡的模板挂载点恰好一个**（回迁宿主、或两边各挂一份，都会变成 2 ⇒ 红）。
       正则只吃模板形态 `<DataCheckupCard` 后接空白/斜杠/尖括号，import 行（`import DataCheckup…`）
       与注释里的提及都不算挂载点——否则这条会随注释改字而假红（纪律 15）。 */
    && (gs.match(/<DataCheckupCard[\s/>]/g) || []).length === 1
    /* 子域真被宿主的 export 显隐门控 —— 这才是「只在导出数据页」这条语义现在的承重锚 */
    && gs.includes('<SettingsDataManagement v-if="activePage === \'data\'"');
});

check('R171-4 ★命令面板「快速开关」组（04-63「全部开关收进去」收口；★W3 随迁：常用内容 Tab 内快速开关索引基=近期最常用+快捷操作）：GlobalPopups 出 PALETTE_TOGGLES（暗色主题/紧凑密度/已完成项目/备份提醒，computed 行内明示当前态）、模板渲染序同步插组、runFlat/runFlatLocator 两键位都认 tgl；store.ui 手改与 saveUIPrefs 双写（R170 uiCache/store.ui 两份引用教训）', () => {
  const gp = read('/newtab/components/GlobalPopups.vue');
  return gp.includes('PALETTE_TOGGLES') && gp.includes("kind: 'tgl'") && gp.includes("it.kind === 'tgl'")
    && gp.includes('recentResources.length+QUICK_ACTIONS.length+i') && gp.includes('if (store.ui) (store.ui as')
    && (gp.match(/label: '(暗色主题|紧凑密度|已完成项目|备份提醒)'/g) || []).length === 4;
});

check('R171-5 ★ZhiMark→AiMark 全站改名（备案：语义对齐，symbol id="zy-ai-mark" 与 class ai-mark 本就是 ai 命名不动）：真源 AiMark.vue/AiMarkSymbol.vue 落位、src 全树零 ZhiMark 残留、入口唯一引用 AiEntryButton→AiMark、App 根只挂一次 AiMarkSymbol', () => {
  const zm = read('/shared/components/AiMark.vue'); const sym = read('/shared/components/AiMarkSymbol.vue');
  const ae = read('/shared/components/AiEntryButton.vue'); const app = read('/newtab/App.vue');
  const residue = ALL_VUE146.filter(f => f !== '/shared/components/AiMark.vue' && /ZhiMark/.test(read(f))); // 真源头部备案行本身提到旧名，豁免
  return zm.includes('R171-C3') && ae.includes("import AiMark from '@/shared/components/AiMark.vue'")
    && (app.match(/<AiMarkSymbol/g) || []).length === 1 && app.includes("import AiMarkSymbol from '@/shared/components/AiMarkSymbol.vue'")
    && residue.length === 0;
});

check('R171-6（V4.5.0 重指）★accent-ink 淡底文字令牌：tokens.css 四主题各落 --accent-ink（压 accent-light 底专用文字色），主题门禁继续硬判 ≥4.5', () => {
  const tk = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'styles', 'tokens.css'), 'utf8');
  const ct = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'theme-contrast.cjs'), 'utf8');
  const ws = read('/newtab/views/workspace.css');
  return (tk.match(/--accent-ink:/g) || []).length === 4
    && ct.includes("'accent-ink/accent-light'") && ct.includes(', 4.5)')
    && ws.includes('var(--accent-ink)');
});

/* ================= R172 · 知源仪表盘 R3（04-66 / 04-67）第 1 轮：数据与算法 ================= */

check('R172-1 ★T1 事件日志增 call（调出）——EventAction 扩枚举 + 中文标签 + recordCallEvent 原语；stats.ts 两个打开入口（recordResourceOpen/recordCardOpen）成对记账；动作筛选与标签（含「调出」下拉，此前 call 会错落到「永久删除」）R172-T8 起迁入全量记录抽屉', () => {
  const el = read('/shared/utils/eventLog.ts');
  const st = read('/shared/storage/stats.ts');
  const pi = read('/newtab/views/ProfileInsights.vue');
  const lg = read('/newtab/components/dashboard/DashboardLogDrawer.vue');
  return el.includes("export type EventAction = 'create' | 'delete' | 'restore' | 'purge' | 'status' | 'call'")
    && el.includes("call: '调出'")
    && el.includes('export function recordCallEvent(')
    && el.includes("action: 'call'")
    && st.includes("emitCall(resource as OpenableCard, 'resource')")
    && st.includes('emitCall(card, fallbackKind)')
    && st.includes('recordCallEvent(k, card.title || card.question')
    && lg.includes('<option value="call">调出</option>')
    && lg.includes("call: '↗ 调出'")
    && lg.includes("type EventAction")
    /* ★W9 退役重指带备案：「调出」标签与 call 动作筛选的宿主随全量记录抽屉迁画像洞察页；
       抽屉侧（lg）与宿主侧（pi）两侧各守一半，GS 加 codeOnly 零命中负锚 */
    && pi.includes('openLogFocus()') /* ★W13-T7 再随迁带备案 2026-10-16：宿主侧「↗ 调出」标签与 action==='call' 筛选随
       eventActionLabel/dynDrawer 退役——call 动作筛选的唯一宿主就是 DashboardLogDrawer（lg 已钉），宿主侧入口等价性
       改钉 openLogFocus()（主攻动作明细预设经抽屉三维筛选呈现调出事件） */
&& pi.includes("openStatDrawer('today-call')") /* ★W15-T1 2026-10-16 改钉：调出入口改卡片清单 */
    && pi.includes("openLog('log')") /* 写入记录（全量流水）入口仍在页头，能力未减 */
    && !codeOnly(read('/newtab/views/GlobalSettings.vue')).includes("action === 'call'");
});

check('R172-2（V4.5.0 重指）★T2 zy_daily_stats 聚合引擎：按日只增不淘汰 · 事件为主（六类折叠，新增选题卡采集与状态）+ 卡字段为辅（推进三维）· 前缀和查询不重扫 · 防刷分双规则 · 零迁移', () => {
  const ds = read('/shared/utils/dailyStats.ts');
  const kt = read('/shared/storage/keys.ts');
  const md = read('/shared/models/index.ts');
  const el = read('/shared/utils/eventLog.ts');
  return kt.includes("DAILY_STATS: 'zy_daily_stats'")
    && ds.includes('export function buildDailyStats(')
    && ds.includes('export function stockAt(')
    && ds.includes('export function aggregateRange(')
    && ds.includes('export function actsOf(')
    && ds.includes('export const LV_NAME')
    && ds.includes('export function levelOf(')
    && ds.includes('export const CALL_REPEAT_FACTOR = 0.5')
    && ds.includes('export const QUICK_DELETE_FACTOR = 0.3')
    // 六类事件全在折叠 switch 里（漏一类即"时间序列缺一维"）
    && ['create', 'call', 'delete', 'purge', 'restore', 'status'].every(a => ds.includes(`case '${a}'`))
    // 空态/零迁移：无任何事件时 fullSince 回落当日，不抛错
    && ds.includes('fullSince: keys[0] || dayOf(nowTs)')
    // 子任务历史字段只做只读兼容；现役 UI 已无 SubtaskList 与任务行内写入
    && md.includes('doneAt?: number')
    && !require('fs').existsSync(path.resolve(base, 'shared/components/SubtaskList.vue'))
    && !read('/newtab/views/CompassHome.vue').includes('toggleSlotSub')
    // 状态变更目标态（加权按目标态分档）
    && el.includes('to?: string')
    && el.includes('status: c.status || c.statusId')
    && el.includes("statusChanges.push(mk('status'")
    && ds.includes('topic: Number(value?.topic) || 0')
    && ds.includes('r.c.topic') && ds.includes('r.s.topic');
});

check('R172-3（V4.5.0 重指）★热力令牌组：tokens.css 四主题各 8 个（--heat-0..5 + --heat-ink + --heat-ring），顶档 --heat-5 四主题互不相同；theme-contrast 硬判据通过', () => {
  const tk = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'src', 'shared', 'styles', 'tokens.css'), 'utf8');
  const ct = fs.readFileSync(path.resolve(SCRIPTS_DIR, 'theme-contrast.cjs'), 'utf8');
  const n = (re) => (tk.match(re) || []).length;
  return n(/--heat-0:/g) === 4 && n(/--heat-1:/g) === 4 && n(/--heat-2:/g) === 4 && n(/--heat-3:/g) === 4
    && n(/--heat-4:/g) === 4 && n(/--heat-5:/g) === 4 && n(/--heat-ink:/g) === 4 && n(/--heat-ring:/g) === 4
    && ct.includes("'heat-ink/surface'") && ct.includes("'heat-ink/surface-2'")
    && ct.includes('HEAT_TOKENS') && ct.includes('heat5');
});

check('R172-4 ★T4 复盘计算引擎（04-67 §6/§7.6）：四范围窗口 + 等长环比（prevWindow 按 win.days 回推，杜绝"部分月 vs 整月"假下跌）+ 分位/排名 + 年度聚合 + 8 条偏离规则（R1~R8 齐全、非 AI 可断言）+ 6 KPI + 汇总入口；纯读取零写入', () => {
  const rr = read('/shared/utils/reviewReport.ts');
  return rr.includes('export function windowOf(')
    && rr.includes('export function prevWindow(')
    && rr.includes('const s = addDays(e, -(win.days - 1))')
    && rr.includes('export function pct(')
    && rr.includes('export function quantile(')
    && rr.includes('export function rankOf(')
    && rr.includes('export function yearAgg(')
    && rr.includes('export function longestStreak(')
    && rr.includes('export function runRules(')
    && rr.includes('export function kpisOf(')
    && rr.includes('export function buildReview(')
    // R172-T7 重指带备案：原「分发内核」（按方向均摊的假分布）已删，换成真实多跳接线
    //   产出 → 任务 → projectId → 所属 direction（objectivesOf / tasksOfDirection）
    && rr.includes('export function objectivesOf(')
    && rr.includes('export function tasksOfDirection(')
    && ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'].every(r => rr.includes(`id: '${r}'`))
    && rr.includes('const k = Math.max(0.25, days / 30)')
    // 只读纪律：不得出现任何存储写入
    && !/\.persist\(|saveData|chrome\.storage/.test(rr);
});

check('R172-5 ★W10 退役重指带备案：概览带 UI 随时间轴三段式整体退役（★B8 补V3.8.41：叙述行与校准面板 CSS 已判死删除）；能力拆解为：① 存量摘要四格归位 PiOverview（★V3.9.3：total/entropy/support/focus；连续/活跃/最长三枚时间指标归 PiYear）② 窗口聚合移交 PiRhythm ③ W_ROWS 口径表单一真源留 dailyStats.ts ④ 数据桥 useDashboardStats 三锚不变 ⑤ GS 零命中负锚不变', () => {
  const fsx = require('fs');
  const gone = !fsx.existsSync(path.resolve(base, 'newtab/components/dashboard/DashboardOverview.vue'));
  const overview = read('/newtab/components/profile/PiOverview.vue');
  const rh = read('/newtab/components/profile/PiRhythm.vue');
  const rr = read('/shared/utils/reviewReport.ts');
  const ds = read('/shared/utils/dailyStats.ts');
  const pi = read('/newtab/views/ProfileInsights.vue');
  const ud = read('/newtab/components/dashboard/useDashboardStats.ts');
  return gone
    && overview.includes("emit('kpi-drill', 'total')") && overview.includes("emit('kpi-drill', 'entropy')")
    && overview.includes("emit('kpi-drill', 'support')") && overview.includes("emit('kpi-drill', 'focus')")
    && rh.includes('aggregateRange(') && rh.includes('prevWindow(') && rh.includes('pct(')
    && ds.includes('export const W_ROWS')
    && rr.includes('export function stockBoundTo(') && ds.includes('export function aggregateRange(')
    && ud.includes('buildDailyStats(data(), ev)') && ud.includes('mergeDailyStats(snapRef.value, rebuilt, boundaryDayOf(ev))') && ud.includes('const selDay = ref<string | null>(null)')
    && pi.includes("from '@/newtab/components/dashboard/useDashboardStats'")
    && pi.includes('const dashStats = dash.stats')
    && !codeOnly(read('/newtab/views/GlobalSettings.vue')).includes('useDashboardStats');
});
check('R172-6 ★T6 年度热力图（04-67 F7~F11）：366 格 + 三态 + 六档语义图例 + 4 张摘要卡 + P90 实算 + 切年。★V3.9.27 重指：12 个自然月横向分组，每月内部星期为列、周为行，日期从左到右推进；每天仍由 gridColumnStart / gridRowStart 落位，占位格零渲染', () => {
  const h = read('/newtab/components/dashboard/Heatmap.vue');
  return h.includes('LV_NAME') && h.includes('LV_DESC') && h.includes('LV_RANGE')
    && h.includes('longestStreak(') && h.includes('yearAgg(')
    && h.includes("shiftYear(-1)") && h.includes('emit(\'update:year\'')
    && h.includes('agg.p90')                    // P90 实算
    && h.includes('今年第 1') && h.includes('· ${LV_NAME[lv]}')  // 「MM-DD · 满格」带分隔
    && h.includes("'future'")
    /* ★V3.9.27：12 个自然月分组，每月按标准日历方向横向展开。 */
    && h.includes('const yearLayout = computed(() => {')
    && h.includes('offset += cols + MONTH_GAP')
    && h.includes('v-for="mo in yearLayout.months"')
    && h.includes('gridColumnStart: c.weekday + 1')
    && h.includes('gridRowStart: c.week + 1')
    && !h.includes('function coordOf(')
    // ★ F8 可读性硬判据：图例区不得出现分档裸代号（大写 L+数字）
    && !/L[0-5]/.test(h);
});
check('R172-7 ★T6 日详情（04-67 F12~F17 · ★W6 #1 重指带备案：日详情完全按原型裁剪——四列下钻/库容变化条/hintline 整体退役，分析入口收敛到复盘段；分组逻辑仍在 drillRows.ts 单一实现且 ReviewPanel 消费 · ★W6.1 再随迁带备案：四格统计可点击下钻把 DrillCardList/groupEventRows 加回日详情，两条负锚转正锚；退役的是库容变化条与四列下钻容器）：日详情原型结构（头部图标+标题+日期 / 摘要 / 四格统计 dz-stats ≥4 / 热力带 dz-heat-band / 降序时间线 / 查看全部记录 ›）', () => {
  const d = codeOnly(read('/newtab/components/dashboard/DayDetail.vue'));
  const dr = read('/shared/utils/drillRows.ts');
  const rp = read('/newtab/components/dashboard/ReviewPanel.vue');
  return dr.includes('export function groupEventRows(') && dr.includes('cur.row.n++') && dr.includes('x.row.time = hm(x.t1)')
    && rp.includes('groupEventRows(') && rp.includes("from '@/shared/utils/drillRows'") /* ★随迁：下钻消费方改认复盘段 */
    && d.includes('今日战报') && d.includes('dz-day-ic') && d.includes('dz-day-title')
    && d.includes('dz-stats') && d.includes('dz-heat-band')
    && d.includes("emit('open-log', day)") && d.includes('查看全部记录')
    && d.includes('EVENT_ACT_LABEL[e.action]')
    /* ★W6.1 随迁：日详情复用同一分组实现，故 groupEventRows 由负锚转正锚（锚调用处 groupEventRows(filtered） */
    && d.includes('groupEventRows(filtered') && d.includes('<DrillCardList v-if="drillRows"')
    && !d.includes('dz-mcol') && !d.includes('deltaOf(') && !d.includes('stockAt(')
    && !d.includes('该日库容变化');
});
check('R172-8 ★T6 共用下钻卡片列表（04-66 §6.2 组件复用 · ★W6 #1 随迁 + ★W6.1 再随迁带备案：日详情不再挂 DrillCardList——消费方改认复盘段 ReviewPanel；W6.1 用户拍板四格统计可下钻后**两处消费方并存**，故原「日详情不得 import」那条负锚改为「两处都 import」的正锚，组件仍是单一实现）：单一实现（DrillCardList.vue），单击=定位并高亮（locateTargetOf）、双击=直达链接/打开文件（openExternalLink）+「N 类卡片 · 共 M 条记录（同卡多次已合并 ×N）」表头', () => {
  const c = read('/newtab/components/dashboard/DrillCardList.vue');
  const rp = read('/newtab/components/dashboard/ReviewPanel.vue');
  const d = codeOnly(read('/newtab/components/dashboard/DayDetail.vue'));
  return c.includes('locateTargetOf(') && c.includes('asLocateKind(') && c.includes('openExternalLink(')
    && c.includes('@click="pick(r)"') && c.includes('@dblclick="open(r)"')
    && c.includes('同卡多次已合并 ×N') && c.includes('dz-row-n')
    && rp.includes("import DrillCardList from './DrillCardList.vue'")
    /* ★W6.1：两处消费方都认这一个组件——全站 import DrillCardList 只允许这两处，杜绝第二套实现 */
    && d.includes("import DrillCardList from './DrillCardList.vue'")
    && (srcFileEntries().filter(e => codeOnly(e.text).includes("import DrillCardList from './DrillCardList.vue'")).length === 2);
});
check('R172-9 ★W10 退役重指带备案：「只吃 stats prop 不扫 store」性能红线随概览带退役移交时间轴模块——PiToday/PiRhythm/PiMonth/PiYear 四组件零 useAppStore/零扫 store.data/零扫 resources（props-only），聚合全在宿主算好再传 + zy_daily_stats 走前缀和（stockAt 只累加 days）不变。★V3.8.20：PiMonth 新增后纳入同一红线（轻量月度段同款性能契约）', () => {
  const today = read('/newtab/components/profile/PiToday.vue');
  const rhythm = read('/newtab/components/profile/PiRhythm.vue');
  const month = read('/newtab/components/profile/PiMonth.vue');
  const year = read('/newtab/components/profile/PiYear.vue');
  const ds = read('/shared/utils/dailyStats.ts');
  const propsOnly = (t) => !t.includes('useAppStore') && !t.includes('store.data') && !t.includes('resources');
  return propsOnly(today) && propsOnly(rhythm) && propsOnly(month) && propsOnly(year)
    && rhythm.includes('defineProps') && rhythm.includes('stats')
    && month.includes('defineProps') && month.includes('stats')
    && year.includes('defineProps') && year.includes('stats')
    && ds.includes('export function stockAt(')
    && /for \(const k of Object\.keys\(stats\.days\)\.sort\(\)/.test(ds);
});

/* ================= R172 · 知源仪表盘 R3 第 3 轮：复盘段 + 记录抽屉 + 入口整合 ================= */

check('R172-10 ★T7 复盘段（04-67 F21~F26）：紧凑两栏（`.dz-rev-grid` 实测 2 列）+ 四范围（周/月/自定义/项目）+ 粒度自适应（week→day / month→week / >120 天→month）+ 6 KPI 可下钻（复用同一 `DrillCardList`）+ 目标对账条形可下钻（`objectivesOf`/`tasksOfDirection` 真实多跳接线）+ 规则下钻给出阈值与实际值（`runRules` 同处产出 thr/act）+ 纯读取零写入（不碰 store）', () => {
  const rp = read('/newtab/components/dashboard/ReviewPanel.vue');
  const css = fs.readFileSync(path.resolve(base, 'newtab', 'components', 'dashboard', 'dashboard.css'), 'utf8');
  const rr = read('/shared/utils/reviewReport.ts');
  const pi = read('/newtab/views/ProfileInsights.vue');
  return css.includes('.dz-rev-grid { display: grid; grid-template-columns: 1fr 1fr;')
    && rp.includes('buildReview(') && rp.includes("pickRange('week')") && rp.includes("pickRange('month')")
    && rp.includes("pickRange('custom')") && rp.includes("pickRange('project')")
    && rp.includes('trendMode') && rp.includes('days > 120')
    && rp.includes("import DrillCardList from './DrillCardList.vue'") && rp.includes('objectivesOf(') && rp.includes('tasksOfDirection(')
    && rp.includes('ruleHit') && rp.includes('ruleHit.thr') && rp.includes('ruleHit.act')
    && rr.includes('thr: string; act: string')
    /* ★W9 退役重指带备案：复盘段宿主由 GlobalSettings 改指 ProfileInsights，props 接线照搬；
       GS 加 codeOnly 零命中负锚（dashDirections / dashTasks 不许回流） */
    /* ★W13-D5 再随迁带备案 2026-10-16 用户拍板：复盘能力四段常驻化 ⇒ ReviewPanel 随整页复盘弹窗
       下线（组件文件保留待复用，宿主零挂载零 import）——正锚改钉退役负锚（宿主 codeOnly 零 <ReviewPanel>；
       注意 :directions="dashDirections" 不许当负锚——它是 LifecyclePanel 的现役接线，T6 起在位），
       复盘引擎（rp/rr/css）与 GS 负锚一字未动 */
    && !codeOnly(pi).includes('<ReviewPanel')
    && pi.includes('★W13-D5') /* 退役备案带必须写明去向，防"删了不解释" */
    && !codeOnly(read('/newtab/views/GlobalSettings.vue')).includes('dashDirections')
    && !rp.includes('useAppStore') && !rp.includes('store.persist');
});

check('R172-11 ★T8 全量记录抽屉（04-67 F18~F20）：三维筛选（类型 × 动作 × 时间）均生效 + 动作下拉**必须含「调出」**（旧设置页缺这一项）+ CSV 导出对象 = **当前筛选结果**（非全量）+ 容量提示与 `EVENT_LOG_CAP` 同源 + 四类记录入口承接（今日入台/移出/调出/写入记录）', () => {
  const d = read('/newtab/components/dashboard/DashboardLogDrawer.vue');
  const pi = read('/newtab/views/ProfileInsights.vue');
  return d.includes('v-model="kind"') && d.includes('v-model="action"') && d.includes('v-model="from"') && d.includes('v-model="to"')
    && d.includes('<option value="call">调出</option>')
    && d.includes('rows: filtered.value.map(e =>')
    && d.includes('EVENT_LOG_CAP') && d.includes('日志容量')
    /* ★W9 退役重指带备案：四类记录入口 + :preset/:open 接线随仪表盘迁 ProfileInsights，
       四个 openLog 调用点与两枚 prop 绑定一字未减；GS 加 codeOnly 零命中负锚 */
    && pi.includes("openStatDrawer('today-in')") && pi.includes("openStatDrawer('today-call')")
    && pi.includes("openLog('out')") && pi.includes("openLog('log')")
    /* ★W15-T1 2026-10-16 再随迁备案：入台/调出两枚由事件流水预设改卡片清单分支；
       移出与写入记录两枚仍走事件抽屉 —— 四类入口一项未减，抽屉三维筛选与 CSV 能力一字未动 */
    && pi.includes(':preset="logPreset"') && pi.includes(':open="logOpen"')
    && !codeOnly(read('/newtab/views/GlobalSettings.vue')).includes('openLog(');
});

check('R172-12 ★T9 调度台入口整合（04-67 F33~F36）：删 5 个旧入口（`.rec-mini` 四格 / 今日记录抽屉 / `wrOpen` / `onWrDrill` / 周报浮层）—— CompassHome 零残留；`MetricBar.vue` 中段 5 指标零改动（Q8）；被删的四类记录能力在画像洞察页内等价可用。★W12-D 退役重指带备案：右槽那一枚由「📈 复盘 · 跳 /profile」改为「📈 今日战报 · 就地开弹窗」—— 热力图退役后调度台仍需今天的全貌入口，跳去画像洞察页等于离开手边的三件事去看另一个尺度（用户 2026-10-13 拍板）。原「被删的四类记录能力在画像洞察页等价可用」这句随 W12-B 进一步收紧为「全页唯一入口在画像洞察页页头」；日详情「查看全部记录」的宿主第三次随迁到 TodayBattleHost', () => {
  const h = read('/newtab/views/CompassHome.vue');
  const mb = read('/newtab/components/compass/MetricBar.vue');
  const gs = read('/newtab/views/GlobalSettings.vue');
  const pi = read('/newtab/views/ProfileInsights.vue');
  const tbh = read('/newtab/components/dashboard/TodayBattleHost.vue');
  const fsx = require('fs');
  return !h.includes('rec-mini') && !h.includes('openRec(') && !h.includes('recOpen') && !h.includes('wrOpen')
    && !h.includes('onWrDrill') && !h.includes('📊 周报')
    && h.includes('📈 今日战报') && !h.includes("router.push('/profile')")
    && !fsx.existsSync(path.resolve(base, 'newtab', 'components', 'WeeklyReportOverlay.vue'))
    && !fsx.existsSync(path.resolve(base, 'shared', 'utils', 'weeklyReport.ts'))
    && mb.includes('战略目标') && mb.includes('未归档') && mb.includes('mb-right')
    && pi.includes("openStatDrawer('today-call')") /* ★W15-T1 2026-10-16 改钉：调出格落点卡片清单 */
    && pi.includes("openLog('log')") /* 全量流水入口仍在页头唯一一处 */
    && !gs.includes('onDashOpenLog')
    && !codeOnly(gs).includes('openLog(')
    && tbh.includes('onOpenLog') && tbh.includes('logOpen') && tbh.includes(':preset="logPreset"');
});

check('R172-13（★V4.7.9 F1 退役随迁）子任务功能彻底退役：W.subtask = 0 与历史数据只读兼容（r.sub++）保留，但 W_ROWS 与现役 UI 不再展示子任务计分文案', () => {
  const ds = read('/shared/utils/dailyStats.ts');
  return ds.includes('subtask: 0, focus: 2.5, link: 1.0')
    && ds.includes('r.sub++; r.d++; r.w += W.subtask')
    && !ds.includes('子任务勾选完成')
    && !ds.includes('subtask: 0.8');
});

/* R172 第 4 轮 T11/T12：AI 复盘文本报告 + 导出三件套 —— 本组只测**构造**，不测模型输出（闭环与可回溯若靠模型自由发挥就永远不可验证） */
const RV = () => codeOnly(read('/shared/ai/review.ts')); const RVM = () => codeOnly(read('/newtab/components/dashboard/ReviewReportModal.vue')); const has = (src, list) => list.every(s => src.includes(s));
check('R172-14 ★F29「以上统下」闭环是构造保证而非祈祷：主张词单一真源 `CLAIM`，结论句与论据 `rel` 都从 `CLAIM.` 取值（不允许两处各写一遍字面量）', () => {
  const rv = RV();
  return has(rv, ['export const CLAIM = {', "run: '有在推进'", "skew: '方向明显偏斜'", "steady: '方向没有被跑偏'",
    '支撑「${CLAIM.run}」', '<b>${CLAIM.run}</b>', '<b>${CLAIM.skew}</b>', '<b>${CLAIM.steady}</b>',
    'rel: `支撑「${pc.claim}」`', 'const pc = progressClaim(pg.done, pg.doing)', 'const claims = [CLAIM.run, claim2, pc.claim]']);
});
check('R172-15 ★F30 论据③三态由证据决定（完成>0 → 有实物产出 / 进行中>0 → 开了口没闭合 / 皆无 → 完全没被触碰），且有完成项的那一分支内不得出现"偏弱 / 没闭合 / 没被触碰"', () => {
  const rv = RV(), i = rv.indexOf('function progressClaim');
  const body = rv.slice(i, rv.indexOf('export function buildReviewReport', i));
  const doneBranch = body.slice(body.indexOf('if (done > 0)'), body.indexOf('if (doing > 0)'));
  return body.includes('if (done > 0)') && body.includes('if (doing > 0)') && doneBranch.includes('CLAIM.output')
    && !/偏弱|没闭合|没被触碰/.test(doneBranch) && body.includes('claim: CLAIM.open') && body.includes('claim: CLAIM.untouched') /* R173-3 零态（真机截图：0 动作却写"有在推进"）：整期无动作必须先分流，主张词换成「本期没有任何动作记录」 */ && rv.includes('if (!a.acts)') && rv.includes("zero: '本期没有任何动作记录'") && rv.includes('claims: [CLAIM.zero]');
});
check('R172-16 ★F28 四段文本 + 无金字塔图形：弹框按 结论→支撑论据→洞察→建议 出 4 个 h3（顺序即断言），运行态文案含「金字塔原理」，报告链两文件零 polygon / clip-path / 梯形 / 带宽 残留', () => {
  const m = RVM();
  const order = ['<h3>结论</h3>', '<h3>支撑论据</h3>', '<h3>洞察</h3>', '<h3>建议（按优先级）</h3>'].map(s => m.indexOf(s));
  return order.every(v => v >= 0) && order.every((v, k) => k === 0 || v > order[k - 1])
    && has(m, ['组织本期内容：先核对结论与论据', '金字塔原理', 'class="lead"', 'class="rel"', 'dz-rpt-ctl', 'personaId', 'directive: dirText.value']) /* R173-2：角色与一次性提示词必须真的进 build 消息 */
    && !/polygon|clip-path|梯形|带宽|pyramid/i.test(m) && !/polygon|clip-path|梯形|pyramid/i.test(RV());
});
check('R172-17 ★AI 只续写「洞察 / 建议」且数字回查：prompt 明令不许改动数字、投料给「可用数字」白名单与"已定稿"标注，输出越界即整段弃用留本地版（结论与论据不由模型改写）', () => {
  const rv = RV(), sc = codeOnly(read('/shared/ai/scenarios.ts')), m = RVM();
  return sc.includes('reviewNarrateSystem') && sc.includes('**不许新增、删改或换算任何数字**') && sc.includes('不得出现"维持当前节奏"')
    && has(rv, ['【可用数字（只能用这些，不许新增或改动）】', '【结论（已定稿，不要改写）】', 'if (numbersOutside(joined, rep.facts)) return null', 'catch { return null }'])
    && m.includes("if (!out) { narrate.value = 'idle'; return }") && m.includes('未配置 AI');
});
check('R172-18 ★建议与结论同源：偏斜 ⇒ 必插「收敛到主攻方向」（规则已命中也插在最前），未偏斜且零命中才给「保持节奏」——杜绝"结论说方向问题、建议维持现状"的自相矛盾', () => {
  const rv = RV();
  return has(rv, ["if (skew && !sugs.some(s => s.id === 'skew')) sugs.unshift(SKEW_SUG)", 'sugs.push(skew ? SKEW_SUG : STEADY_SUG)',
    'const STEADY_SUG', "id: 'skew', title: '收敛到主攻方向'"]);
});
check('R172-19 ★启动零 AI + 打开零写入（T11 两条红线）：ReviewPanel 对 `shared/ai/review` 只有 `import type`，实现在点击函数里 dynamic import，弹框 defineAsyncComponent + v-if；报告出口的运行时 AI 代码全走宿主 dynamic import。★另钉一条活性坑：弹框 watch(open) 必须 immediate —— 异步组件挂载时 open 已是 true，不 immediate 则 AI 执笔与 F27 运行态整条路径静默失效（探针 A8 抓到）', () => {
  const rp = codeOnly(read('/newtab/components/dashboard/ReviewPanel.vue'));
  const gs = codeOnly(read('/newtab/composables/useDashboardReport.ts'));
  return !/^\s*import \{[^}]*\} from '@\/shared\/ai\//m.test(rp)
    && rp.includes("import type { ReviewReport, ReviewSug } from '@/shared/ai/review'")
    && rp.includes("const ReviewReportModal = defineAsyncComponent(() => import('./ReviewReportModal.vue'))")
    && rp.includes('v-if="repOpen"') && read('/newtab/components/dashboard/ReviewReportModal.vue').includes('immediate: true') && rp.includes("await import('@/shared/ai/review')")
    && has(gs, ["import('@/shared/ai/reports')", "import('@/shared/ai/review')", 'import type { ReviewReport'])
    && !/^\s*import \{[^}]*\} from '@\/shared\/ai\//m.test(gs);
});
check('R172-20 ★F31/F32 采纳出口是真的：落卡登记进全局撤销栈（撤销=软删，不越"删除一律软删"红线）；「生成任务」走页面内 bus 预填快速采集（同文档自发消息收不到 ⇒ 不能复用 chrome.runtime 那条路），保存键仍在用户手里', () => {
  const rp = codeOnly(read('/shared/ai/reports.ts')), gs = codeOnly(read('/newtab/composables/useDashboardReport.ts'));
  const gp = codeOnly(read('/newtab/App.vue')), pop = codeOnly(read('/newtab/components/GlobalPopups.vue')), bus = codeOnly(read('/shared/utils/bus.ts'));
  return has(rp, ["import { pushUndo } from '@/shared/utils/undo'", 'deletedAt: Date.now()', 'Ctrl/Cmd+Z 可撤销', 'd.resources[i] = { ...card, deletedAt'])
    && bus.includes('export function emitOpenPanel') && bus.includes('prefill?: { title?: string; description?: string }')
    && gp.includes('onOpenPanel((p) => gpOpen(p.name, p.prefill))')
    && gs.includes("emitOpenPanel({ name: 'taskcapture', prefill:")
    && read('/newtab/components/GlobalPopupsQuickAdd.vue').includes("tcForm.title = props.prefill?.title || ''") && read('/newtab/components/GlobalPopupsQuickAdd.vue').includes('tcSaved.value = false');  /* ★V3.9.20 随迁备案：任务速记面板拆入 QuickAdd，prefill 改经 props 读取 */
});

check('R172-21 ★F39 导出：ExportMenu 四项可配（CSV / Markdown / PNG / HTML，formats prop 决定开哪几项）且 v-if 不开即零节点、菜单右锚定不越视口右缘；复盘段仍是 CSV/MD/PNG 三件套、热力图段收为 PNG/HTML 两项。★V3.9.30 重指：12 个自然月紧密分组，导出与屏上共用 yearLayout 坐标。★V4.8.1 随迁备案：年度轨道 920px → 1000px，兑现双栏宿主下 10px/格的可读性保底与容器横滚', () => { const ex = codeOnly(read('/newtab/components/dashboard/ExportMenu.vue')); const css = read('/newtab/components/dashboard/dashboard.css'); const rp = read('/newtab/components/dashboard/ReviewPanel.vue'); const hm = read('/newtab/components/dashboard/Heatmap.vue'); const dl = codeOnly(read('/newtab/components/dashboard/DashboardLogDrawer.vue')); return has(ex, ["pick('csv')", "pick('md')", "pick('png')", "pick('html')", 'v-if="open"', "formats"]) && css.includes('.dz-exp {') && css.includes('right: 0') && css.includes('.dz-year {') && css.includes('min-width: 1000px') && css.includes('.dz-year-scroll {') && css.includes('overflow-x: auto') && css.includes('.dz-month-grid {') && css.includes('grid-template-columns: repeat(7') && css.includes('.dz-year .dz-cell {') && has(rp, ['<ExportMenu @pick="onExport" />', 'tablesToCsv', 'sectionsToMd', 'pngBlobFromSpec']) && has(hm, ['<ExportMenu :formats="[\'png\', \'html\']" @pick="onExport" />', 'zyCardBlob(buildZyCard())', 'zyCardHtml(buildZyCard())', 'grid: { cells: gridCells(), cols: yearLayout.value.cols, rows: yearLayout.value.rows }']) && !hm.includes('tablesToCsv') && !hm.includes('heatmapShareHtml') && dl.includes('tablesToCsv') && !dl.includes('URL.createObjectURL'); });

/* V3.9.15 · 方向台聚焦与调度闭环：用户反馈直接钉成静态合同。
   这一组只守“入口存在、语义不混、两个视图都接通”，不重测 E2E 已覆盖的点击路径。 */
check('R175-1 ★V3.9.22 重指：方向台任务行不再直接软删；项目塔 / 项目全景 / 无归属收容区都只保留解绑，任务本体回任务池', () => {
  const lane = codeOnly(read('/newtab/components/compass/CompassLane.vue'))
  const panoLane = codeOnly(read('/newtab/components/compass/CompassPanoLane.vue'))
  const orphans = codeOnly(read('/newtab/components/compass/CompassTowerOrphans.vue'))
  const pano = codeOnly(read('/newtab/components/compass/CompassPano.vue'))
  return lane.includes("(e: 'unbind', taskId: string): void") && lane.includes('class="tk-unbind"')
    && lane.includes("@click=\"emit('unbind', t.id)\"")
    && panoLane.includes("(e: 'unbindTask', taskId: string): void") && panoLane.includes('class="lb-unbind"')
    && panoLane.includes("@click.stop=\"emit('unbindTask', t.id)\"")
    && orphans.includes('unbind: [taskId: string]') && orphans.includes('class="toi-unbind"')
    && orphans.includes("@click=\"emit('unbind', task.id)\"")
    && pano.includes("(e: 'unbindTask', taskId: string): void") && pano.includes('class="lo-unbind-task"')
    && pano.includes("@click=\"emit('unbindTask', t.id)\"")
    /* Metric deletion still legitimately uses the trash icon. This assertion only
       guards task deletion, so scope it to the task action markup. */
    && [lane, panoLane, orphans, pano].every(s => !s.includes("emit('deleteTask'"))
    && !lane.match(/class="tk-[^"]*"[^>]*>\s*<Icon name="trash"/)
    && !panoLane.match(/class="lb-[^"]*"[^>]*>\s*<Icon name="trash"/)
    && !orphans.match(/class="toi-[^"]*"[^>]*>\s*<Icon name="trash"/)
    && !pano.match(/class="lo-task[^"]*"[^>]*>\s*<Icon name="trash"/);
});
check('R175-2 ★V3.9.22 重指：方向台四入口统一解绑；CompassTree 不再导入软删，任务真删除只在任务详情/任务卡池', () => {
  const tower = codeOnly(read('/newtab/components/compass/CompassTower.vue'))
  const pano = codeOnly(read('/newtab/components/compass/CompassPano.vue'))
  const tree = codeOnly(read('/newtab/views/CompassTree.vue'))
  const detail = codeOnly(read('/newtab/components/compass/TaskDetailDrawer.vue'))
  return tower.includes("@unbind=\"emit('unbind', $event)\"")
    && pano.includes("@unbind-task=\"emit('unbindTask', $event)\"")
    && tree.includes("import { unbindTaskFromMetric } from '@/shared/utils/taskLinks'")
    && !tree.includes('softDeleteTaskToTrash')
    && !tree.includes('delete-task')
    && tree.includes('function unbindTaskById(taskId: string)')
    && tree.includes('function unbindTask(task: TaskCard)')
    && tree.includes('unbindTaskFromMetric(d.value, task)')
    && detail.includes('softDeleteTaskToTrash(d.value, t)')
    && detail.includes('<ArmDeleteButton @confirm="deleteTask(selectedTask.id)" />');
});
check('R175-3 ★项目全景轨道规则可证明（V3.9.25 重指）：1 条铺满、2–3 条严格等分、4+ 保留 360px 可读下限并横向滚动；指标名完整换行；模板按 laneCount 三态挂 class，不靠宽度猜', () => {
  const pano = codeOnly(read('/newtab/components/compass/CompassPano.vue'))
  const lane = codeOnly(read('/newtab/components/compass/CompassPanoLane.vue'))
  return pano.includes("'lanes-single': laneCount === 1")
    && pano.includes("'lanes-multi': laneCount > 1 && laneCount <= 3")
    && pano.includes("'lanes-scroll': laneCount > 3")
    && pano.includes(':data-lane-count="laneCount"')
    && pano.includes('.lanes-multi > .lane') && pano.includes('flex: 1 1 0; width: 0; min-width: 0;')
    && pano.includes('.lanes-scroll > .lane') && pano.includes('flex: 0 0 360px; width: 360px; min-width: 360px;')
    && pano.includes('.lanes-single > .lane') && pano.includes('width: 100%')
    && lane.includes('min-width: 360px')
    && lane.includes('<CompassMetricTitle class="lane-n" :title="m.title"')
    && lane.includes('<span class="lane-status">{{ m.done }}/{{ m.total }} 任务</span>')
    && !lane.includes('-webkit-line-clamp: 2');
});
check('R175-4（V4.7.6 重指）三件事恒三槽：共享 normalizedFocusSlots 始终返回三格，工作板消费同一数组，失效槽保留原始 idx', () => {
  const home = codeOnly(read('/newtab/views/CompassHome.vue'))
  const logic = codeOnly(read('/newtab/views/useCompassHome.ts'))
  const slots = codeOnly(read('/shared/utils/focusSlots.ts'))
  return slots.includes('Array.from({ length: FOCUS_LIMIT })')
    && logic.includes('const focusCells = computed<FocusCell[]>')
    && logic.includes('return raw.map((slot, idx) =>')
    && home.includes('v-for="c in focusCells" :key="c.idx"')
    && logic.includes('focusCells,')
    && home.includes('计划位 {{ todayFocusList.length }}/3');
});
check('R175-5（V4.3.1 重指）主攻不再占用独立详情模块：全部主攻进入任务工作面快捷筛选；“去归位”就地打开项目/指标选择弹窗，不跳路由', () => {
  const home = codeOnly(read('/newtab/views/CompassHome.vue'))
  return home.includes('taskWorkFocusIds')
    && home.includes('主攻项目')
    && home.includes('@assign-task="openTaskAssign"')
    && home.includes('function saveTaskAssign()')
    && home.includes('class="picker-modal task-assign-modal"')
    && !home.includes('class="stat-focus-links"')
    && !home.includes("router.push('/compass/projects')");
});
check('R175-7（V4.3.1 重指）调度台主攻的可见事实收进任务卡：列表面板显示项目与成功指标，缺任一项标为未归档并可“去归位”；归位后任务池、月历与今日三件事同步，仍不跳路由', () => {
  const home = codeOnly(read('/newtab/views/CompassHome.vue'))
  return home.includes('projectLabel(task)')
    && home.includes('metricLabel(task)')
    && home.includes('去归位')
    && home.includes('task-assign-note')
    && !home.includes('class="stat-focus-links"')
    && !home.includes("router.push('/compass/projects')");
});
check('R175-8 ★V3.9.22 重指：新建 / 编辑战略目标都走同一弹窗，包含名称、期限、状态；保存后保持当前视图', () => {
  const tree = codeOnly(read('/newtab/views/CompassTree.vue'))
  const form = codeOnly(read('/newtab/components/compass/DirectionFormModal.vue'))
  const list = codeOnly(read('/newtab/components/compass/CompassLayerList.vue'))
  const create = segOf(tree, 'function openDirectionCreate()', '\n}')
  const edit = segOf(tree, 'function openDirectionEdit(id: string)', '\n}')
  const save = segOf(tree, 'function saveDirectionForm(', '\n}')
  return create.includes('directionForm.value = { open: true, direction: null }')
    && edit.includes('directionForm.value = { open: true, direction }')
    && save.includes('direction.name = value.name')
    && save.includes('direction.term = value.term')
    && save.includes('direction.status = value.status')
    && !tree.includes('function addDirection()')
    && form.includes('名称')
    && form.includes('远期')
    && form.includes('中期')
    && form.includes('近期')
    && form.includes('进行中')
    && form.includes('暂停')
    && form.includes('归档')
    && list.includes("(e: 'editDir', id: string): void")
    && list.includes("(e: 'delDir', id: string): void")
    && list.includes('role="button" tabindex="0"')
    && list.includes('@click.stop="emit(\'editDir\', r.id)"')
    && list.includes('@click.stop="emit(\'delDir\', r.id)"')
    && !list.includes('<button v-for="r in rows3"');
});
