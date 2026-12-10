/**
 * R174-1 分片 · helpers：check/read/codeOnly/版本锚等断言基建唯一真源。
 * 由 regression.cjs 序言与中段顶层定义**原样搬出**（搬运不改写）；
 * 各分片 scripts/regression/*.cjs 经 require 取用，pass/fail 走 getTally()。
 * ★版本锚（VER_ANCHOR_LITERAL）物理居本文件——版本六处同步断言经 ANCHOR_FILE 读这里。
 */
/* 知源调度台 V2.64.0 回归验证矩阵（交付前必须全绿；当前 971 项）
 * 运行：node scripts/regression.cjs
 * 新增功能时同步在对应域追加检查项 */
const fs = require('fs');
const path = require('path');
// 以脚本自身位置定位 src/，项目搬到任何盘符或系统都能跑
const SCRIPTS_DIR = path.join(__dirname, '..'); // R174-1 分片：helpers 居 scripts/regression/，scripts 根用 SCRIPTS_DIR 锚定
const base = path.resolve(SCRIPTS_DIR, '..', 'src');
let pass = 0, fail = 0;
function check(name, fn) {
  try {
    if (fn()) { pass++; console.log('  ✅', name); }
    else { fail++; console.log('  ❌', name); }
  } catch (e) { fail++; console.log('  ❌', name, '-', e.message); }
}
// R169-EB 备案（2026-09-26）：本机安全策略拦截 spawnSync——凡祖先链含 node.exe 的进程树内再执行
// node.exe 一律 EBUSY（cmd.exe 等非 node 目标可 spawn；bash 直接调 node 正常；重试/复制 exe 均无效）。
// ⇒ 实跑门禁通道改为：spawnSync 优先；通道被拦（error/status=null）时回退读 `.gate-cache.json`
// ——由 `scripts/regression-eb.sh`（bash 通道）**先真实执行**各门禁并把真实退出码落缓存。
// 缓存带门禁脚本 sha256 指纹 + 15 分钟时效：脚本被改、缓存过期或缺失即红，判据仍是真实退出码。
function runGateSync(scriptPath, args = [], timeoutMs = 120000, opts = {}) {
  const { spawnSync } = require('child_process');
  // 死样式扫描的 JSON 已超过 Node 默认 1 MiB；给门禁输出一个明确上限，避免 ENOBUFS 被误判成进程不可用。
  const r = spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, ...(opts.cwd ? { cwd: opts.cwd } : {}) });
  if (r.error || r.status === null || r.status === undefined) return readGateCache(scriptPath, args);
  return r;
}
function gateSha(p) { return require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16); }
function readGateCache(scriptPath, args = []) {
  const f = path.join(SCRIPTS_DIR, '.gate-cache.json');
  const key = path.basename(scriptPath) + (args.length ? ':' + args.join(' ') : '');
  if (!fs.existsSync(f)) throw new Error('本机 EBUSY 环境需外带实跑门禁：请用 node scripts/regression-eb.cjs（或 bash 等价流程）启动回归');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const g = j.gates && j.gates[key];
  if (!g) throw new Error('门禁缓存缺 ' + key + '——重跑外带实跑流程');
  if (Date.now() - j.ts > 15 * 60 * 1000) throw new Error('门禁缓存已过期（>15min）——重跑外带实跑流程');
  if (g.sha !== gateSha(scriptPath)) throw new Error('门禁脚本已变动而缓存未更新——重跑外带实跑流程');
  return { status: g.exit, stdout: g.tail || '', stderr: '' };
}
// V2.21：content script 拆为三文件（search-overlay.ts 信号层 + overlay-impl.ts 浮层实现 + selection.ts 选区捕获）。
// 断言语义不变：「content script 源码包含 X」——按三文件拼接后的整体判断，历史断言无需逐条改写。
// V3.8.42 P0-4：浮层的 174 行样式本体自 overlay-impl.ts 搬至 overlay-styles.ts ⇒ 补进本聚合表。
// ★这一步是照着既有先例做的，不是新发明：本表与 WORKSPACE_SRC_FILES 就是为「拆文件但断言不改」存在的。
// ★教训备案（本次差点又踩一次）：搬代码前必须先查「有没有判据在读被搬走的那段正���」——
//   实测 R77 / R93 / R105 / B14 / D3 / D7 等 16 条判据读的正是那段 CSS；
//   没有聚合表的话，这 16 条会同时红，且红得看不出真因（症状像「浮层样式被谁改了」）。
// V3.9.23 结构优化：overlay-impl.ts 的 1,597 行按域拆出 overlay-search / overlay-capture / overlay-query。
// ★聚合拼接顺序不是随意的：断言的 fnBody(head, next) 依赖「head 在 next 之前」的先后关系，
//   历史锚点里 saveCapture→「采集去重确认视图」、showDupConfirm→「/** R78（A3）」都吃顺序，
//   故这里保持「采集域在宿主之前、搜索域在纯函数域之前」的原始先后（其余 includes 判据与顺序无关）。
const CONTENT_SRC_FILES = [
  '/content/search-overlay.ts',
  '/content/overlay-search.ts',
  '/content/overlay-capture.ts',
  '/content/overlay-impl.ts',
  '/content/overlay-query.ts',
  '/content/overlay-styles.ts',
  '/content/selection.ts',
];
// R115（04-59 技术债第三批）：Workspace.vue 按域拆为 8 个 composable + 样式外置 workspace.css。
// 断言语义不变：「资源台/策展台源码包含 X」——按宿主 + 域文件拼接后的整体判断（沿用 content 三文件同一机制），历史断言无需逐条改写。
const WORKSPACE_SRC_FILES = [
  '/newtab/views/Workspace.vue',
  '/newtab/composables/useResourceView.ts',
  '/newtab/composables/useCatSidebar.ts',
  '/newtab/composables/useResourceOpen.ts',
  '/newtab/composables/useResourceDrawer.ts',
  '/newtab/composables/useResourceDragDrop.ts',
  '/newtab/composables/usePyramid.ts',
  '/newtab/composables/useWsMeta.ts',
  '/newtab/composables/useWsAssetHygiene.ts',
  // R117（04-61 B）：定位域抽出（04-59 宿主 ≤1500 行验收线）——同样纳入聚合读取
  '/newtab/composables/useWsLocate.ts',
  // V4.7.1 F6：双栏 split 逻辑按域抽出（宿主 ≤1500 行硬闸）——同样纳入聚合读取
  '/newtab/composables/useWsConsoleSplit.ts',
  '/newtab/views/workspace.css',
];
/**
 * R181：大组件结构优化后的聚合读数表。
 * 约定与 content / Workspace / GlobalSettings 同一套：宿主迁走样式或子域后，
 * 历史判据从宿主路径读取时仍拿到「宿主 + 拆出成员」的完整源码。
 * 这样结构优化只改物理位置，不改判据语义。
 */
/* R181：少数宿主需要「成员前置」（成员排在宿主正文之前）才能让历史 slice 判据取到正确区间。
   典型：repository.ts 的 P0-2 判据用 slice(indexOf('export function normalizeLegacyCards'),
   indexOf('/** 加载数据（含首次初始化）')) 取归一化函数体——被拆出的 legacy-normalize.ts 必须排在
   宿主 loadData 注释之前，否则 slice 起>止 ⇒ 空切片。默认是追加（host + extra）。 */
const PREPEND_AGGREGATES = new Set([
  '/shared/storage/repository.ts',
]);
const COMPONENT_AGGREGATES = {
  // V3.9.23：设置页的域逻辑自 GlobalSettings.vue 拆到 views/ 下的两个 composable（不在 settings/ 目录里，
  // 目录聚合抓不到）⇒ 显式登记；read() 的 GlobalSettings 分支会把本表条目一并接进聚合。
  '/newtab/views/GlobalSettings.vue': [
    '/newtab/views/useGlobalSettings.ts',
    '/newtab/views/useGlobalSettingsPanels.ts',
  ],
  '/newtab/views/CompassHome.vue': [
    '/newtab/views/CompassHome.css',
    '/newtab/views/useCompassHome.ts',
    '/newtab/views/useCompassHomeTaskWork.ts',
    '/newtab/views/useCompassHomeStorage.ts',
    '/newtab/views/useCompassHomeDetail.ts',
    '/newtab/components/compass/TaskCalendarView.vue',
    '/newtab/components/compass/TaskCalendarView.css',
  ],
  // V4.7.9 T3：useCompassHome.ts 拆出 useCompassHomeTaskWork.ts 后，直接读 useCompassHome.ts 的历史断言保持同源聚合
  '/newtab/views/useCompassHome.ts': [
    '/newtab/views/useCompassHomeTaskWork.ts',
  ],
  '/newtab/views/CompassTree.vue': [
    '/newtab/views/CompassTree.css',
    '/newtab/views/useCompassTree.ts',
    '/newtab/views/useCompassTreeProjects.ts',
    '/newtab/views/useCompassTreeSpine.ts',
  ],
  // V4.5.0：方向台取数层按任务 / 选题 / 下一步拆域后，历史断言仍从 compassMeta 单点读取。
  // 聚合保持“一个口径入口”的语义，避免结构拆分被误报成数据口径漂移。
  '/newtab/views/compassMeta.ts': [
    '/newtab/views/compassTaskMeta.ts',
    '/newtab/views/compassNextStep.ts',
    '/newtab/views/compassTopicMeta.ts',
  ],
  '/newtab/components/GlobalPopups.vue': [
    '/newtab/components/GlobalPopups.css',
    '/newtab/components/useGlobalPopups.ts',
    '/newtab/components/useGlobalPopupsSearch.ts',
    '/newtab/components/useGlobalPopupsCapture.ts',
    '/newtab/components/useGlobalPopupsRows.ts',
  ],
  '/newtab/components/compass/TaskManagerPanel.vue': [
    '/newtab/components/compass/TaskManagerPanel.css',
    '/newtab/components/compass/useTaskManagerPanel.ts',
    '/newtab/components/compass/taskPanelBatch.ts',
  ],
  '/newtab/views/ProjectCuration.vue': [
    '/newtab/views/ProjectCuration.css',
    '/newtab/views/projectCurationUtils.ts',
    '/newtab/views/useProjectCurationRail.ts',
    '/newtab/views/useProjectCurationDnd.ts',
  ],
  '/newtab/views/ProfileInsights.vue': [
    '/newtab/views/ProfileInsights.css',
    '/newtab/views/useProfileInsights.ts',
    '/newtab/views/useProfileInsightsTags.ts',
    '/newtab/views/useProfileInsightsMonth.ts',
  ],
  '/newtab/components/compass/CuriosityPanel.vue': [
    '/newtab/components/compass/CuriosityPanel.css',
    '/newtab/components/compass/curiosityPanelCore.ts',
  ],
  '/newtab/components/AiSuggestionDrawer.vue': ['/newtab/components/AiSuggestionDrawer.css'],
  '/newtab/changelog-data.ts': [
    '/newtab/changelog-data/types.ts',
    '/newtab/changelog-data/entries-v4.ts',
    '/newtab/changelog-data/entries-v3.ts',
    '/newtab/changelog-data/entries-v2.ts',
  ],
  '/shared/storage/repository.ts': ['/shared/storage/legacy-normalize.ts'],
  // V4.7.9 T5：云同步核心拆分为 syncTypes / syncManifest / syncAssets 后，历史断言仍从 sync.ts 聚合读数
  '/shared/cloud/sync.ts': [
    '/shared/cloud/syncTypes.ts',
    '/shared/cloud/syncManifest.ts',
    '/shared/cloud/syncAssets.ts',
  ],
};
function read(p) {
  // R110：CRLF/LF 归一化——Windows 检出（autocrlf）下多行锚串不再失配
  const norm = (t) => t.replace(/\r\n/g, '\n');
  if (p === '/content/search-overlay.ts' || p === '/content/overlay-impl.ts') {
    // ★V3.8.42 P0-4：overlay-impl.ts 搬走 174 行样式后，R77/R93/R105 等 16 条判据仍从
    // `read('/content/overlay-impl.ts')` 取样式锚点 ⇒ 这个路径也必须返回 content 全量聚合。
    // 两个入口都返回同一份聚合，是既有做法（signal 层与实现层互为别名，V2.21 起即如此）。
    return norm(CONTENT_SRC_FILES.map(f => fs.readFileSync(base + f, 'utf8')).join('\n'));
  }
  if (p === '/newtab/views/Workspace.vue') {
    return norm(WORKSPACE_SRC_FILES.map(f => fs.readFileSync(base + f, 'utf8')).join('\n'));
  }
  /* V3.8.42 · P0-3 锚点迁移层：设置页接入**与 Workspace / search-overlay 完全同一套**聚合机制。
     为什么接在 `read()` 而不是只做一个 GS 常量：实测判据对设置页有**两条读法并存**——
     ① `GS.includes(…)`（214 处里的大头）② 直接 `read('/newtab/views/GlobalSettings.vue').includes(…)`
     （10-foundations 等片大量使用，如 D2R / N2 / N4 / O20 / O22 / logo 单源化）。
     只改 GS 的话，②这一类在子域搬走后读到的仍是残缺宿主 ⇒ 十几片同时红，且红的都是"与本批无关"的锚点。
     ★`.css` 也在聚合范围内（V3.8.42 P0-3 第三批补）：设置页的跨子域共享基类已外提为
       `settings/base.css`（非 scoped —— Vue 的 scoped 命中不了子组件内部元素）。
       判据侧 S2-1 / S2-4 / S2-6 / S2-7 / R4-Dh 用的是**行首锚**（`^\.gs-card-title \{`），
       锁的是"规则本身"；规则搬去 CSS 文件后不过滤 .css 就是这五条同时红，
       且红的都是与本批无关的排版契约。★同一段过滤条件是承重锚，改它要连带复核上面五条。
     ★这个位置不是新发明：`/content/search-overlay.ts` 与 `/newtab/views/Workspace.vue` 的聚合**早就在这里**
     （Workspace 拆分五批正是靠它做到"断言一处不改"）。设置页只是第三个需要它的对象——
     它需要，纯粹是因为它有 214 处判据读正文，是规模差异的必然成本。 */
  if (p === '/newtab/views/GlobalSettings.vue') {
    const host = norm(fs.readFileSync(base + p, 'utf8'));
    const dir = path.join(base, 'newtab/views/settings');
    let extra = '';
    if (fs.existsSync(dir)) {                  // 目录不存在 ⇒ 等价于未拆分，读数与拆分前逐字节一致
      extra += fs.readdirSync(dir)
        .filter(f => f.endsWith('.vue') || f.endsWith('.ts') || f.endsWith('.css'))
        .sort()                                   // 排序保证读数稳定（目录遍历顺序不可依赖）
        .map(f => `\n/* ---- 聚合成员：newtab/views/settings/${f} ---- */\n` + norm(fs.readFileSync(path.join(dir, f), 'utf8')))
        .join('');
    }
    // V3.9.23：域逻辑 composable 住在 views/ 下（非 settings/），目录聚合抓不到 ⇒ 显式表一并接进
    for (const f of (COMPONENT_AGGREGATES['/newtab/views/GlobalSettings.vue'] || [])) {
      if (fs.existsSync(base + f)) extra += `\n/* ---- 聚合成员：${f.slice(1)} ---- */\n` + norm(fs.readFileSync(base + f, 'utf8'));
    }
    return host + extra;
  }
  if (COMPONENT_AGGREGATES[p]) {
    const host = norm(fs.readFileSync(base + p, 'utf8'));
    const extra = COMPONENT_AGGREGATES[p]
      .filter(f => fs.existsSync(base + f))
      .map(f => `\n/* ---- 聚合成员：${f.slice(1)} ---- */\n` + norm(fs.readFileSync(base + f, 'utf8')))
      .join('');
    // ★方向不是随手定的：P0-2 判据用 slice(indexOf('export function normalizeLegacyCards'),
    //   indexOf('/** 加载数据（含首次初始化）')) 取归一化函数体——被拆出的 legacy-normalize.ts 必须
    //   排在 loadData 注释**之前**，否则 slice 起>止 ⇒ 空切片。其余宿主（组件/样式外提）都是追加。
    if (PREPEND_AGGREGATES.has(p)) return extra + host;
    return host + extra;
  }
  return norm(fs.readFileSync(base + p, 'utf8'));
}
function count(p, str) { return read(p).split(str).length - 1; }
function exists(p) { return fs.existsSync(base + p); }

/**
 * R166：**负向断言必须先剥注释再判**。退役类断言写的是"源码里不得再出现 X"，
 * 而讲"为什么退役 X"的注释里必然提到 X——不剥注释就有两种坏结果：
 * 断言假红（本轮 R144 系与红线五条同时中），或逼着实现把注释删掉（把知识丢了）。
 * 剥完还在，才是真残留。覆盖块注释整段、`//` 与 `*` 行、模板 `<!-- -->` 整段。
 */
function codeOnlyJs(text) {
  /* R119：剥注释必须先**跳过字符串与模板串**。
     旧实现是三条整段正则（块注释、HTML 注释、行首 // 或 *），所以源码里只要出现"斜杠紧跟星号"
     这两个字符——哪怕它在字符串里（URL 通配、accept 的图片类型、glob、被嵌进模板串的 HTML 与 CSS 注释）——
     就会被当成注释起点一路吞到下一个闭合的"星斜杠"，中间的真实代码对**所有负判据隐形**。
     R4-Er 实测：往 perf.cjs 加两段块注释后 codeOnly 只剩 26,398B / 65,465B（六成看不见），
     既有正锚集体红；更危险的是同族的静默方向——负锚在这种文件上会永远绿。
     口径变化清单：① 块注释与 HTML 注释只在**字符串外**生效（这是本轮要修的洞）；② 行注释从「只看行首」扩到「字符串外的双斜杠一律算注释」——第一版我保留了行首限制，结果模板里一个带反引号的行尾注释就让状态机误判成"模板串还没结束"，后半份文件的 HTML 注释全不剥（自查抓到的，见交付说明）；③ 行首的 * 仍按块注释续行剥。状态机要点：模板串的 ${ } 要按代码递归，
     花括号深度必须配对——第一版我把 ${ 之后又退回一格，导致输出出现 双花括号 且整份文件后
     半段被误当字符串内容（连带 HTML 注释也不剥了），这条判据自己就得先是对的。 */
  let out = ''
  let i = 0
  let head = 0                       // out 里当前行的起点，用于判"行首注释"
  const atLineHead = () => /^[ \t]*$/.test(out.slice(head))
  const eatBlock = () => { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i += 2 }
  const eatLine = () => { while (i < text.length && text[i] !== '\n') i++ }
  const eatHtml = () => { i += 4; while (i < text.length && !text.startsWith('-->', i)) i++; i += 3 }
  const readStr = () => {
    const q = text[i]
    out += q; i++
    while (i < text.length) {
      const t = text[i]
      if (t === '\\') { out += t + (text[i + 1] || ''); i += 2; continue }
      if (t === q) { out += q; i++; return }
      if (t === '\n') return
      out += t; i++
    }
  }
  // 正则字面量：只在"运算符之后"的位置才当正则，避免把 a / b 读成串
  const regexLikely = () => {
    for (let k = out.length - 1; k >= 0; k--) {
      const ch = out[k]
      if (ch === ' ' || ch === '\t') continue
      return ch === '\n' || '(,=:;[{!&|?~^+'.includes(ch) || ch === '}'
    }
    return true
  }
  const eatRegex = () => {
    let j = i + 1, cls = false
    while (j < text.length) {
      const t = text[j]
      if (t === '\\') { j += 2; continue }
      if (t === '\n') break
      if (t === '[') cls = true
      else if (t === ']') cls = false
      else if (t === '/' && !cls) break
      j++
    }
    const lit = text.slice(i, Math.min(j + 1, text.length))
    if (lit.length > 1 && !/\s|=/.test(lit[1])) { out += lit; i += lit.length; return true }
    return false
  }
  const readTpl = () => {
    out += '`'; i++
    let depth = 0                    // 0 = 在模板正文里；>0 = 在 ${ … } 表达式里
    while (i < text.length) {
      const t = text[i], u = text[i + 1]
      if (t === '\\') { out += t + (u || ''); i += 2; continue }
      if (depth === 0) {
        if (t === '`') { out += '`'; i++; return }
        if (t === '$' && u === '{') { out += '${'; i += 2; depth = 1; continue }
        out += t; i++; continue
      }
      if (t === '/' && u === '*') { eatBlock(); continue }
      if (t === '/' && u === '/' && atLineHead()) { eatLine(); continue }
      if (t === '{') { depth++; out += t; i++; continue }
      if (t === '}') { depth--; out += t; i++; continue }
      if (t === '`') { readTpl(); continue }
      if (t === "'" || t === '"') { readStr(); continue }
      out += t; i++
    }
  }
  while (i < text.length) {
    const c = text[i], d = text[i + 1]
    if (c === '/' && d === '*') { eatBlock(); continue }
    if (c === '/' && d === '/' && atLineHead()) { eatLine(); continue }
    if (c === '*' && atLineHead()) { eatLine(); continue }
    if (c === '<' && text.startsWith('!--', i)) { eatHtml(); continue }
    if (c === "'" || c === '"') { readStr(); continue }
    if (c === '`') { readTpl(); continue }
    if (c === '/' && regexLikely() && eatRegex()) continue
    if (c === '\n') { out += c; head = out.length; i++; continue }
    out += c; i++
  }
  return out
}
/**
 * R119 的第二道闸：**Vue 的 template 区不按 JS 字符串解释**。
 * 状态机在 JS 里把成对引号当字符串是对的，但 HTML 文本里的引号（属性值、按钮里的 `width: 400px`、
 * 中文里夹的英文撇号）一多就会误开一个"字符串"，把后面真正的 HTML 注释整段留在视野里——
 * 实测 Workspace.vue 第 656 行那条注释里的 bookmarkInput 因此被 R4-Db 的负锚读到，判据假红。
 * 所以：SFC 只在 script 区跑状态机；template 与 style 区沿用旧整段正则（口径不变）。
 * 被修的洞（字符串里的 斜杠星 吞代码）在 JS/CSS 侧，模板区本来也没有那种字符串。
 */
function codeOnly(text) {
  /* R119 分派器：SFC 的 template/style 区不按 JS 字符串语义走（HTML 文本里的引号不是字符串定界符，
     误判会把后面的真注释整段留在视野里，实测 Workspace.vue 656 行那条注释就害得 R4-Db 假红）；
     script 区才用状态机——要修的洞（字符串里的 斜杠星 吞掉后面代码）本来也只发生在 JS 侧。 */
  const i = text.indexOf('<script')
  const j = text.lastIndexOf('</script>')
  if (i >= 0 && j > i) return codeOnlyNaive(text.slice(0, i)) + codeOnlyJs(text.slice(i, j + 9)) + codeOnlyNaive(text.slice(j + 9))
  /* 判据也会只切一段模板喂进来（R169-17 切 <template>…</template>、R65-4 切一段 div）——
     这种整段都是标记的，引号不是 JS 字符串定界符，退回旧口径；纯 JS 文件与脚本切片走状态机。 */
  if (/^\s*</.test(text)) return codeOnlyNaive(text)
  return codeOnlyJs(text)
}
function codeOnlyNaive(t) {
  return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n')
}
function codeOnlyVueUnused(text) {
  const naive = (t) => t
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n')
  const i = text.indexOf('<script')
  const j = text.lastIndexOf('</script>')
  if (i < 0 || j < 0 || j < i) return naive(text)
  return naive(text.slice(0, i)) + codeOnly(text.slice(i, j + 9)) + naive(text.slice(j + 9))
}

/**
 * 版本锚 —— **升版只改这一行**（R90 补丁引入）。
 *
 * 此前各轮的「版本五处同步」断言各自硬编码版本号（如 `m.includes("version: '2.58.0'")`），
 * 每轮升版靠**全局替换**把所有版本号一路抬高（技能 §五·补十二）。副作用有两点：
 *   ① 历史轮次的**冻结版本被改错**——R87 的断言变成了校验 V2.59.0；
 *   ② 轮次标题（console 输出）与断言描述里的历史标注同样被抬高。
 *
 * 但这些断言真正要守的是**「五处写着同一个版本」这个不变量**，不是「等于某年某版的固定值」。
 * 现改为单一锚点：`VER_ANCHOR_LITERAL` 是期望版本，`CUR_VER` / `CUR_VTAG` 由它派生；
 * `reg` 分支（`reg.includes(...)`）靠本文件**保留该字面**来校验自身同步。
 */
const VER_ANCHOR_LITERAL = "version: '4.11.0'";
/** 期望版本（裸号，如 `2.59.0`） */
const CUR_VER = (VER_ANCHOR_LITERAL.match(/'([\d.]+)'/) || ['', ''])[1];
/** 期望版本（带 V 前缀，如 `V2.59.0`） */
const CUR_VTAG = 'V' + CUR_VER;


/* ---- R174-1：中段顶层定义原样上提（原执行位在各分节之间，全部为源文件只读计算，先于断言执行语义等价） ---- */
/**
 * R4-Et：切片工具的**失效方向不对称**，所以要有闸。
 *   终点标记没了 → 切片一路吃到文件尾 ⇒ 负判据误红（本轮 `.cur-tree-caret` 被删后 R94-7 就是这样响的）；
 *   起点标记没了 → 切片变成空串 ⇒ **正判据恒假、负判据恒真**，一条"永远绿"的空哨兵静默上岗。
 * 两种都记进下面这张表，由判据 R4-Et② 统一要求它为空（只上 fnBody 这 14 处；segOf 的 69 处同题另立 #120，
 * 一次只改一把尺子——R4-Es 的教训）。
 */
const SLICE_MISS = []
const fnBody = (src, head, next) => {
  const i = src.indexOf(head);
  if (i < 0) { SLICE_MISS.push('起点缺失「' + String(head).slice(0, 48) + '」'); return ''; }
  const j = src.indexOf(next, i + head.length);
  if (j < 0) { SLICE_MISS.push('终点缺失「' + String(next).slice(0, 48) + '」'); return src.slice(i); }
  return src.slice(i, j);
};
const getSliceMisses = () => SLICE_MISS;
const segOf = (src, head, next) => {
  const i = src.indexOf(head);
  if (i < 0) { SLICE_MISS.push('segOf 起点缺失「' + String(head).slice(0, 48) + '」'); return ''; }
  const j = src.indexOf(next, i + head.length);
  if (j < 0) { SLICE_MISS.push('segOf 终点缺失「' + String(next).slice(0, 48) + '」'); return src.slice(i); }
  return src.slice(i, j);
};
/* V3.9.8 策展台结构迁移：旧 Workspace 卡片 / 列表 / 看板模板已从宿主退役。
   这些历史切片名仍有分片在引用，但**必须落在现役真实宿主**，不能返回空串：
   - 资源池列表 / 网格 = PoolCardsPanel 的两种现役视图；
   - 策展画布工具条 = Workspace 的 ws-toolbar；
   - 画布节点动作 = CurationMindMap / CurationMindNode。
   新断言一律优先使用下面语义明确的 POOL_* / CURATION_* / MIND_* 名称。 */
const POOL_PANEL = read('/newtab/components/compass/PoolCardsPanel.vue');
const DECK_CONTROLS = read('/newtab/components/compass/DeckControls.vue');
const CURATION_MAP = read('/newtab/components/curation/CurationMindMap.vue');
const CURATION_NODE = read('/newtab/components/curation/CurationMindNode.vue');
const CURATION_CSS = read('/newtab/components/curation/curation.css');
const THESIS_DRAWER = read('/newtab/components/curation/CurationThesisDrawer.vue');
const SHARE_DRAWER = read('/newtab/components/curation/CurationShareDrawer.vue');
const POOL_ROW_ACTIONS = segOf(POOL_PANEL, '<span class="pcp-r-acts">', '</span>');
const POOL_GRID_ACTIONS = segOf(POOL_PANEL, '<template v-else>\n            <CardAiEntry :card="r" />', '</template>');
const POOL_CONTROLS = segOf(POOL_PANEL, '<DeckControls panel="pool"', '</DeckControls>');
const CURATION_TOOLBAR = segOf(read('/newtab/views/Workspace.vue'), '<div class="ws-toolbar cur-toolbar"', '<CurationMindMap');
/* V4.0.3：布局切换迁回画布工具条这一高频操作位；节点动作组增加空态/选中态样式。 */
const MIND_ACTIONS = segOf(CURATION_MAP, '<div class="mindmap-layout" role="group"', '<div class="mindmap-selection"');
// ★V4.0.3 随迁备案：节点底栏改为仅在挂资源时渲染，切片起点随之改指现役 `v-if` 边界。
const MIND_NODE_ACTIONS = segOf(CURATION_NODE, '<div v-if="cards().length || linkedTopics().length" class="mind-node-foot">', '</div>');
// 兼容旧导出名：语义已迁到资源池两视图。KANBAN 在池里没有第三种视图，
// 以“分组列表”的同一动作区承接，避免旧切片静默为空。
const RES_CARD_ACTIONS = POOL_GRID_ACTIONS;
const RES_ROW_ACTIONS = POOL_ROW_ACTIONS;
const KANBAN_ACTIONS = POOL_ROW_ACTIONS;
// 现役资源池动作的稳定顺序：AI → 星标 → 镜像 → 置顶 → 删除（列表与网格同序）。
const ACTION_SEQ = ['<CardAiEntry', 'toggleStar(r)', 'openMirror(r)', 'togglePin(r)', 'removeCard(r)'];
const inOrder = (seg) => {
  let at = -1;
  for (const fn of ACTION_SEQ) {
    const i = seg.indexOf(fn, at + 1);
    if (i < 0) return false;
    at = i;
  }
  return true;
};
const IMPORT_FN = segOf(read('/newtab/composables/useWorkspaceImport.ts'), 'async function handleFileImport(', '\n  return {');
// ★R4-Eu 随迁备案：原终点 `// 单击（详情）与双击（打开链接）区分` 随 R115 物理拆分搬走了（该注释在宿主文件里，
// 函数搬进 composable 后切片一路吃到聚合文本末尾）⇒ OPEN_LINK_FN 从"一个函数"变成"后面所有代码"。
const OPEN_LINK_FN = segOf(read('/newtab/views/Workspace.vue'), 'function openResourceLink(', '\n  return { previewOpen, previewUrl');
const stripComments = (s) => s.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
const BADGE = read('/shared/components/AssetBadge.vue');
const BADGE_TPL = segOf(BADGE, '<template>', '</template>');
const FIELDS = read('/shared/utils/fields.ts');
/* V3.8.42 · P0-3 锚点迁移层（★本批最关键的一步，214 处判据因此零改动）
   聚合逻辑已接进 `read()`（见上方 read 的 GlobalSettings 分支，与 Workspace / search-overlay 同机制）。
   此处只需让 `GS` / `GS109` **每次访问现读**，理由有二：
   ① `check()` 是**立即执行**的（见本文件第 16 行），模块级常量会在加载期固化，子域文件那时还不存在；
   ② 判据对 GS 的用法实测有 `includes` 41 / `match` 22 / `indexOf` 5 / `slice` 3 五种，全部走原生 String。
   ★试过并否决的两条路（记在这里免得下一个人再走一遍）：
   - `new Proxy(str, …)`：target 必须是非空对象，字符串直接 `TypeError: Cannot create proxy with a non-object`；
   - `new String(…)` 包装：**只覆盖 String.prototype 上的方法**，判据里的 `GS.match()` 不在其上
     （match 源自 RegExp）⇒ "大部分能用、少部分塌"，是最危险的形态。
   ⇒ 终局就是最笨那条：getter，每次访问现算一次字符串（代价 = 一次 read，可忽略）。 */
const gsHolder = {};
Object.defineProperty(gsHolder, 'GS', { get: () => read('/newtab/views/GlobalSettings.vue'), enumerable: true });
Object.defineProperty(gsHolder, 'GS109', { get: () => read('/newtab/views/GlobalSettings.vue'), enumerable: true });
const { GS, GS109 } = gsHolder;
const ASSET_KIND = read('/shared/utils/assetKind.ts');
const WS82 = read('/newtab/views/Workspace.vue');
const CTX_FN = segOf(WS82, 'function openResCtx(', '// B6：拖拽插入线');
const CTX_MIRROR = segOf(CTX_FN, 'if (isMirrorView(r)) {', '} else {');
const CTX_OWN = segOf(CTX_FN, '} else {', 'resCtx.value = {');
// ★R4-Eu：MOUNT_FN / MOUNT_PICKER 两条切片随挂载选择器一起退役（R82-7 已把 mountTaskOptions /
// mountProjectName / mountOneOpen 判成零命中），两条起点标记在 src 里早已不存在 ⇒ 切片恒为空串、
// 没有任何判据在用它们。删掉，不留"永远绿"的空哨兵。
const RES_CARD_IFACE = segOf(read('/shared/models/index.ts'), 'export interface ResourceCard extends CardBase {', '\n}');
// R3-B1：CompassShell.vue / LighthousePanel.vue 退役——原 LH / LH_TPL / LH_STYLE / TERM_FN /
// LH85 / TPL85 / STY85 / FBAR_TPL / CS86 / LH86 / CS_TPL / CS_STY / LP99 / CS99 一并撤走，
// 引用它们的断言逐条重指到方向台新现实（不再静默指向空串，避免"判据还在、证据已空"）。
const WS84 = read('/newtab/views/Workspace.vue');
const WSVIEW = read('/shared/utils/wsView.ts');
const HEAD_TPL = segOf(WS84, '<div class="ws-id-head">', '\n      <!-- 中心论点卡');
const BANNER_TPL = segOf(WS84, '<div class="thesis-banner"', '</div>');
const ST85 = read('/newtab/stores/compass.ts');
const FOCUS_FN = segOf(ST85, 'function toggleFocusProject(', 'function addProjectToDir');
const ADDP_FN = segOf(ST85, 'function addProjectToDir(', '// ---- 项目进度计算');
const CT86 = read('/newtab/views/CompassTree.vue');
const ST86 = read('/newtab/stores/compass.ts');
const WS87 = read('/newtab/views/Workspace.vue');
const LINK87 = read('/shared/utils/link.ts');
const REF87 = read('/newtab/components/ResourceEditForm.vue');
const MOD87 = read('/shared/models/index.ts');
const WS_TPL = segOf(WS87, '<template>', '\n</template>');
const WS_STY = read('/newtab/views/workspace.css');
const WS88 = read('/newtab/views/Workspace.vue');
const WS88_TPL = segOf(WS88, '<template>', '\n</template>');
/* V3.9.8：旧四视图工具条与筛选气泡已退役。TB1_88 保留为“画布一级动作条”，
   POP88 明确指向现役资源池控制行（PoolCardsPanel → DeckControls），不再产生空切片。 */
const TB88 = segOf(WS88, '<div class="ws-toolbar cur-toolbar"', '<CurationMindMap');
const POP88 = POOL_CONTROLS;
const TB1_88 = TB88;
// ★V4.1.2 随迁备案：页面设置退役，原 88 切片改指「台数据」菜单；导入/导出/清理能力仍在同一现役边界。
// ★V4.7 随迁备案：全局功能模块取消 toolbar-spacer，终点改指紧随其后的「打开全部资源」按钮。
const SM88 = segOf(WS88, '<div class="cur-import"', '<button class="hero-btn ghost cur-open-all"');
const WS89 = read('/newtab/views/Workspace.vue');
const WS89_TPL = segOf(WS89, '<template>', '\n</template>');
const WS90 = read('/newtab/views/Workspace.vue');
const REF90 = read('/newtab/components/ResourceEditForm.vue');
const ICON90 = read('/shared/components/Icon.vue');
// 台名内嵌编辑菜单后，第一个 </div> 已不再是页头边界；改用中心论点注释作为真实终点。
const HEAD90 = segOf(WS90, '<div class="ws-id-head">', '\n      <!-- 中心论点卡');
const TB90 = CURATION_TOOLBAR;
// ★R4-Eu 随迁备案：原终点 `// ===== 拖拽排序` 在 R115 拆分后不再紧跟 openResCtx ⇒ 切片一路到聚合文本末尾，
// 里面既有 `openMirrorDetail` 又有各域 return —— 三条负锚（isHub / openMirrorCard / icon: 'share'）
// 核的早就不是"右键菜单那一段"了。换成 composable 的 return 作为活边界。
const CTX90 = stripComments(segOf(WS90, 'function openResCtx(', '\n  return {\n    onCardClick, onCardDblClick,'));
const STYLE90 = read('/newtab/views/workspace.css');
const CH91 = read('/newtab/views/CompassHome.vue');
// ★V3.9.1 随迁备案：合流方向条退役，主攻摘要收进页头。切片改指现役 desk-actions，
// 继续覆盖「主攻胶囊 / 第二主攻 +1 / 推荐依据」这一组页头读数。
const STRIP91 = segOf(CH91, '<div class="desk-actions">', '</header>');
const STRIP91_C = stripComments(STRIP91);
const FOCUS_FN91 = segOf(CH91, 'const focusMeta = computed(', 'function openFocusProject');
const OV92 = read('/content/overlay-impl.ts');
const OV92_C = stripComments(OV92);
const FOCUS_FN92 = fnBody(OV92, 'function focusWhenReady(', '/** 打开浮层');
const ESC92 = fnBody(OV92, "} else if (e.key === 'Escape') {\n    // R92（D2）", 'function openSearchLocator');
// ★R4-Et 随迁备案（非本轮删的，是查切片闸时现抓的两条潜伏松动）：原终点 `document.getElementById('__zy_cap_save__')`
// 在源码里只出现在 saveCapture **之前**的那一行（钮的 addEventListener），indexOf 从起点往后找不到 ⇒ 切片一路吃到文件尾，
// R92-6 那三条正锚（filed / 两种回执文案）从此在整份文件里找——文案挪出函数也不会红。换成紧随其后的块注释头。
const CAP_FN92 = fnBody(OV92, 'async function saveCapture(', '/** 采集去重确认视图');
// V4.7.9 T2 随迁备案：浮层迁入 Shadow DOM 后节点查询统一经 byId()
const TC_FN92 = fnBody(OV92, 'const saveTc = async () => {', "byId('__zy_tc_save__')");
const OV93 = read('/content/overlay-impl.ts');
const OV93_C = stripComments(OV93);
const HEX93 = ['#E9F1FA', '#E4F2E8', '#FBF1DE', '#EFEFEA', '#F9F3E4', '#E9EAF6', '#FBEAEA', '#C03B3B', '#8A5A00', '#6E6E66', '#2E7D42', '#3D439B'];
const CH94 = read('/newtab/views/CompassHome.vue');
const CH94_C = stripComments(CH94);
// ★R4-Et 随迁备案：原终点 `<!-- 下 · 项目调度` 是 R117（任务调度整体迁出方向台）改写那段注释时留下的旧措辞，
// 标记找不到 ⇒ 切片从 today-body 一路吃到文件尾（连整个 <style> 块都算进"今日三件事"），R94-7 的正锚从此在整份文件里找文案。
// ★W1.1 再随迁：那段注释在 V3.8.1 改三张卡名（底部章节头改为 `<!-- 底部 · 三张卡`）时又被抹掉一次 ⇒ 终点改指现役边界。
// ★V3.9.1 随迁备案：今日三件事从三张卡收成一张工作单里的三行。
// 切片仍只覆盖计划行本身，终点停在页脚之前，不把整份模板与样式卷进来。
const TODAY94 = fnBody(CH94, '<div class="focus-list">', '<footer class="board-foot">');
// ★R4-Et 随迁备案：原终点标记 `.cur-tree-caret` 是 R4-Et 清掉的孤儿规则（该 class 在本文件模板、104 场景 DOM census、
// 全站字符串/classList 三处都为零）——标记一没，切片一路吃到文件尾，把无关的 --danger/animation/% 卷进"完成态样式"里，
// R94-7 当场误红。换成同文件里的活边界 `.today-cards { display: grid`，切片仍然只覆盖安静完成态那四条规则。
// ★V3.9.1 随迁备案：完成态挂在 .work-board.all-done，完成条落在 .done-banner。
// ★V3.9.1 再随迁：完成态样式拆成两段——.work-board.all-done（板体降饱和）与 .done-banner（完成条）。
// 起点取前者，终点取紧随其后的 .board-head 组；再显式追加 .done-banner 单条规则。
// 若仍只切到 .board-head，完成条自身的零动画/零警示/零百分比根本不在样本里，负判据会假绿。
// 终界取完成条之后的下一条顶层规则 .board-foot，既收住完成条本身，也不卷入后续行内删除的 --danger。
const DONE_STYLE94 = fnBody(CH94, '.work-board.all-done', '.board-head,')
  + fnBody(CH94, '.done-banner {', '.board-foot {');
const CC95 = read('/shared/utils/cardCols.ts');
const CC95_C = stripComments(CC95);
const WS96 = read('/newtab/views/Workspace.vue');
const RDD96 = read('/newtab/components/ResourceDetailDrawer.vue');
const ARCH96 = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', '..', 'docs', '技术架构与数据模型.md'), 'utf8');
const README96 = fs.readFileSync(path.resolve(SCRIPTS_DIR, '..', 'README.md'), 'utf8');
const OV97 = read('/content/overlay-impl.ts');
const WS98 = read('/newtab/views/Workspace.vue');
const WSP107 = read('/newtab/views/Workspace.vue');
const TM107 = read('/newtab/components/compass/TaskManagerPanel.vue');
const CZ107 = read('/newtab/components/compass/CuriosityPanel.vue');
const APP106 = read('/newtab/App.vue');
const WSP106 = read('/newtab/views/Workspace.vue');
const OV106 = read('/content/overlay-impl.ts');
const CH105 = read('/newtab/views/CompassHome.vue');
const APP105 = read('/newtab/App.vue');
const OV105 = read('/content/overlay-impl.ts');
const WSP105 = read('/newtab/views/Workspace.vue');
const CC104 = read('/newtab/composables/useCategoryCrud.ts');
const WSP104 = read('/newtab/views/Workspace.vue');
const MIR103 = read('/newtab/composables/useWorkspaceMirror.ts');
const WSP103 = read('/newtab/views/Workspace.vue');
const BAT102 = read('/newtab/composables/useWorkspaceBatch.ts');
const WSP102 = read('/newtab/views/Workspace.vue');
const DR101 = read('/newtab/composables/useCurationDrill.ts');
const WSP101 = read('/newtab/views/Workspace.vue');
const IMP100 = read('/newtab/composables/useWorkspaceImport.ts');
const WSP100 = read('/newtab/views/Workspace.vue');
const MI108 = read('/shared/utils/mdImport.ts');
const ITM108 = read('/newtab/components/ImportTemplateModal.vue');
const CT108 = read('/newtab/views/CompassTree.vue');

/* ══ W11（V3.8.11）方向台战略金字塔：三文件合看 ══
   为什么需要：W11 把方向台拆成「骨架条 / 层级面板 / 指标卡 / 项目舱」四块，
   老判据只 read CompassTree.vue 就能验的东西，现在分布在四个文件里。
   若为了迁就旧判据把新结构硬塞回 CompassTree，方向台就退回了1100 行的大文件——
   那正是 W11 要拆掉的东西。所以改判据：加合看辅助，让断言继续守**行为**而不是守**文件位置**。
   纪律：承重处选**能力所在文件**，不选 import 行（删 import 会连带类型错，锚不承重）。 */
const CT_W11 = read('/newtab/views/CompassTree.vue');
/** ★N2(V3.8.18) 拆件随迁带备案：舱头**只读侧**（进度环 / 完成数 / N2 诊断标签组）整块外移到
 *  CompassTowerStatus.vue —— 起因是 W11-12 把方向台单组件钉死 400 行，塞进标签组 + 过期态
 *  + 两态入口必然越线；规则是"拆件而不是放宽上限"。读数类承重（.tw-ring / .tw-num / .tw-ring-v /
 *  诊断两态）一个没少，只是**居所**从塔本体挪到了状态挂件，所以 TOWER 从此合看两个文件
 *  （与上面 CT_W11 同一套路：断言守行为，不守文件位置）。塔本体自身的行数仍由 W11-12 逐文件读。 */
const TOWER_ST = read('/newtab/components/compass/CompassTowerStatus.vue');
const TOWER_NEXT = read('/newtab/components/compass/CompassTowerNext.vue');
const TOWER_ORPHANS = read('/newtab/components/compass/CompassTowerOrphans.vue');
const TOWER = [
  read('/newtab/components/compass/CompassTower.vue'),
  TOWER_ST,
  TOWER_NEXT,
  TOWER_ORPHANS,
].join('\n');
/** V4.5：CompassLane 样式外提以满足 440 行组件上限；判据继续合看宿主与样式表。 */
const LANE = read('/newtab/components/compass/CompassLane.vue') + '\n' + read('/newtab/components/compass/CompassLane.css');
const SPINE = read('/newtab/components/compass/CompassSpine.vue');
const PANEL = read('/newtab/components/compass/CompassLayerPanel.vue');
/** V4.5：取数层按职责拆为任务聚合、选题聚合与下一步推导；行为判据合看四份。 */
const CMETA = [
  read('/newtab/views/compassMeta.ts'),
  read('/newtab/views/compassTaskMeta.ts'),
  read('/newtab/views/compassTopicMeta.ts'),
  read('/newtab/views/compassNextStep.ts'),
].join('\n');
/** 方向台全家桶合看：六组件 + 视图 + 取数层，一次拼好给断言用 */
const PANO = read('/newtab/components/compass/CompassPano.vue');
const PANO_LANE = read('/newtab/components/compass/CompassPanoLane.vue');
/** V3.9.12：项目切换器拆成独立组件后，全景契约仍按“全家族合看”取证，不把断言钉在父文件。 */
const PANO_SWITCH = read('/newtab/components/compass/CompassPanoSwitch.vue');
const CT_ALL = [CT_W11, TOWER, LANE, SPINE, PANEL, PANO, PANO_LANE, PANO_SWITCH].join('\n');
/* 涉及"取数是否集中"的断言用这个（合看 + 取数层） */
const CT_ALL_META = [CT_ALL, CMETA].join('\n');
const WSP108 = read('/newtab/views/Workspace.vue');
const ITM109 = read('/newtab/components/ImportTemplateModal.vue');
const MI109 = read('/shared/utils/mdImport.ts');
const APP109 = read('/newtab/App.vue');
const WSP109 = read('/newtab/views/Workspace.vue');
const RB109 = read('/newtab/views/RecycleBin.vue');
/** 现扫 src 的全部 .ts/.vue（判据要"现算而不是我以为有哪些文件"时的唯一入口） */
function walkSrcFiles(dir, out) {
  out = out || [];
  for (const e of fs.readdirSync(dir || base, { withFileTypes: true })) {
    const p = path.join(dir || base, e.name);
    if (e.isDirectory()) walkSrcFiles(p, out);
    else if (/\.(ts|vue)$/.test(e.name)) out.push(p);
  }
  return out;
}
/** src 相对路径（posix 风格）→ 文件内容；给"全 src 扫一遍"类判据用 */
function srcFileEntries() {
  return walkSrcFiles(base).map(p => ({ rel: path.relative(base, p).split(path.sep).join('/'), text: fs.readFileSync(p, 'utf8') }));
}
function walkVueFiles(dir, out) {
  out = out || [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkVueFiles(p, out);
    else if (e.name.endsWith('.vue')) out.push(p);
  }
  return out;
}
const VUE_BUILTIN_TAGS = new Set(['Teleport', 'Transition', 'TransitionGroup', 'KeepAlive', 'Component', 'Suspense', 'Slot', 'RouterView', 'RouterLink', 'template', 'slot', 'component']);
function walkStyleFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') out.push(...walkStyleFiles(p)); }
    else if (/\.(vue|css)$/.test(e.name)) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}
const STYLE_ALL = walkStyleFiles(path.resolve(SCRIPTS_DIR, '..', 'src'));
const CRUD146 = read('/shared/utils/compassCrud.ts')
const ALL_VUE146 = (() => { const out = []; const walk = (rel) => { for (const f of fs.readdirSync(base + rel)) { const abs = rel + '/' + f; if (fs.statSync(base + abs).isDirectory()) walk(abs); else if (f.endsWith('.vue')) out.push(abs) } }; walk(''); return out })()
const ALL_STYLE155 = (() => { const out = []; const walk = (rel) => { for (const f of fs.readdirSync(base + rel)) { const abs = rel + '/' + f; if (fs.statSync(base + abs).isDirectory()) walk(abs); else if (f.endsWith('.vue') || f.endsWith('.css')) out.push(abs) } }; walk(''); return out })()
const DRAWER147 = read('/newtab/components/AiSuggestionDrawer.vue')
const REPO148 = read('/shared/storage/repository.ts')
const HOT148 = read('/shared/storage/hotStats.ts')

function getTally() { return { pass, fail }; }

/* R174-1：分片锚——ANCHOR_FILE = 本文件（版本锚 VER_ANCHOR_LITERAL 与聚合读取机制断言读这里） */
const ANCHOR_FILE = __filename;

module.exports = { fs, path, base, check, walkSrcFiles, srcFileEntries, runGateSync, gateSha, readGateCache, CONTENT_SRC_FILES, WORKSPACE_SRC_FILES, read, count, exists, codeOnly, VER_ANCHOR_LITERAL, CUR_VER, CUR_VTAG, fnBody, segOf, RES_CARD_ACTIONS, RES_ROW_ACTIONS, KANBAN_ACTIONS, ACTION_SEQ, inOrder, POOL_ROW_ACTIONS, POOL_GRID_ACTIONS, POOL_CONTROLS, CURATION_TOOLBAR, MIND_ACTIONS, MIND_NODE_ACTIONS, POOL_PANEL, DECK_CONTROLS, CURATION_MAP, CURATION_NODE, CURATION_CSS, THESIS_DRAWER, SHARE_DRAWER, IMPORT_FN, OPEN_LINK_FN, stripComments, getSliceMisses, BADGE, BADGE_TPL, FIELDS, GS, ASSET_KIND, WS82, CTX_FN, CTX_MIRROR, CTX_OWN, RES_CARD_IFACE, WS84, WSVIEW, HEAD_TPL, BANNER_TPL, ST85, FOCUS_FN, ADDP_FN, CT86, ST86, WS87, LINK87, REF87, MOD87, WS_TPL, WS_STY, WS88, WS88_TPL, TB88, POP88, TB1_88, SM88, WS89, WS89_TPL, WS90, REF90, ICON90, HEAD90, TB90, CTX90, STYLE90, CH91, STRIP91, STRIP91_C, FOCUS_FN91, OV92, OV92_C, FOCUS_FN92, ESC92, CAP_FN92, TC_FN92, OV93, OV93_C, HEX93, CH94, CH94_C, TODAY94, DONE_STYLE94, CC95, CC95_C, WS96, RDD96, ARCH96, README96, OV97, WS98, WSP107, TM107, CZ107, APP106, WSP106, OV106, CH105, APP105, OV105, WSP105, CC104, WSP104, MIR103, WSP103, BAT102, WSP102, DR101, WSP101, IMP100, WSP100, MI108, ITM108, CT108, WSP108, ITM109, MI109, APP109, WSP109, GS109, RB109, CT_W11, TOWER, TOWER_ST, LANE, SPINE, PANEL, PANO, PANO_LANE, PANO_SWITCH, CMETA, CT_ALL, CT_ALL_META, walkVueFiles, VUE_BUILTIN_TAGS, walkStyleFiles, STYLE_ALL, CRUD146, ALL_VUE146, ALL_STYLE155, DRAWER147, REPO148, HOT148, SCRIPTS_DIR, ANCHOR_FILE, getTally };
