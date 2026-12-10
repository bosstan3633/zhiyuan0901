/**
 * G-03 / G-04 / G-10 长期回归夹具。
 *
 * 这一片只锁“产品行为合同”，不锁临时实现细节：
 * - 好奇心 ↔ 资源卡：独立关联表、导入合并、解绑不动源卡；
 * - 四段画像 AI：四入口、懒载入、只读、失败保留本地诊断、事实白名单；
 * - 更新日志：左目录 / 右内容、可定位、可键盘操作、窄屏单列；
 * - 策展长期夹具：L1–L4、公开/非公开链接、附件、空节点、两种布局、拖拽子树与回导。
 */
const { check, read, codeOnly, exists } = require('./helpers.cjs')

console.log('【G-03 / G-04 / G-10 · 长期体验回归】')

const MODELS = read('/shared/models/index.ts')
const REPO = read('/shared/storage/repository.ts')
const SUPPORT = read('/shared/utils/supportLinks.ts')
const CURIO = read('/newtab/components/compass/CuriosityPanel.vue')
const PROFILE = read('/newtab/views/ProfileInsights.vue')
const REPORT = read('/newtab/views/profileInsightsReport.ts')
const SELECT = read('/shared/ai/select.ts')
const REGISTRY = read('/shared/ai/jobs/registry.ts')
const CHANGELOG = read('/newtab/views/settings/SettingsChangelogPanel.vue')
const SHARE_DATA = read('/shared/utils/curationShareData.ts')
const SHARE_IMPORT = read('/newtab/composables/useCurationShareImport.ts')
const MIND = read('/newtab/composables/useCurationMindMap.ts')
const MIND_UI = read('/newtab/components/curation/CurationMindMap.vue')

check('G102-1 好奇心资源支撑是独立表：AppData.curioSupportLinks + 记录型关联，三卡本体不持有 resourceId / curioId', () => {
  const curiosity = MODELS.slice(MODELS.indexOf('export interface CuriosityCard'), MODELS.indexOf('export type AnyCard'))
  return MODELS.includes('export interface CurioSupportLink')
    && MODELS.includes('curioSupportLinks?: CurioSupportLink[]')
    && MODELS.includes("from: 'ai' | 'manual'")
    && !curiosity.includes('resourceId')
    && !curiosity.includes('supportLinks')
    && SUPPORT.includes('curioByCurio')
    && SUPPORT.includes('curioByResource');
});

check('G102-2 好奇心资源支撑导入合并：curioSupportLinks 走按 id 并集，不把关联记录塞进三卡对象', () => {
  return REPO.includes('curioSupportLinks: mergeByIdArr(cur.curioSupportLinks || [], snap.curioSupportLinks || [], ext.curioSupportLinks || [])')
    && REPO.includes('supportLinks: mergeByIdArr(cur.supportLinks || [], snap.supportLinks || [], ext.supportLinks || [])')
    && !REPO.includes('curiosity.resourceId')
    && !REPO.includes('resource.curioId');
});

check('G102-3 好奇心资源支撑 add/remove/purge：新增去重、解绑只删记录、硬删按两端 id 清卫生，均不碰源卡字段', () => {
  const add = SUPPORT.slice(SUPPORT.indexOf('export function addCurioSupportLink'), SUPPORT.indexOf('export function removeCurioSupportLink'))
  const remove = SUPPORT.slice(SUPPORT.indexOf('export function removeCurioSupportLink'), SUPPORT.indexOf('export function purgeCurioSupportLinks'))
  const purge = SUPPORT.slice(SUPPORT.indexOf('export function purgeCurioSupportLinks'), SUPPORT.indexOf('/** 某任务'))
  return add.includes('list.some(x => x.curioId === input.curioId && x.resourceId === input.resourceId)')
    && add.includes("id: uid('csl')")
    && add.includes('why: input.why.slice(0, 120)')
    && !add.includes('.deletedAt =')
    && !add.includes('.updatedAt =')
    && remove.includes('list.splice(i, 1)')
    && !remove.includes('resourceId =')
    && !remove.includes('deletedAt =')
    && purge.includes('curioIds && opt.curioIds.has(l.curioId)')
    && purge.includes('resourceIds && opt.resourceIds.has(l.resourceId)')
    && purge.includes('d.curioSupportLinks = kept');
});

check('G102-4 好奇心资源支撑索引软删过滤：任一端的卡软删后隐藏关联，恢复后无需重建记录即可回挂', () => {
  return SUPPORT.includes('const liveCurio = new Set((d.curiosities || []).filter(c => c && !c.deletedAt).map(c => c.id))')
    && SUPPORT.includes('const liveRes = new Set((d.resources || []).filter(r => r && !r.deletedAt).map(r => r.id))')
    && SUPPORT.includes('if (!l || !liveCurio.has(l.curioId) || !liveRes.has(l.resourceId)) continue')
    && SUPPORT.includes('pushCurio(idx.curioByCurio, l.curioId, l)')
    && SUPPORT.includes('pushCurio(idx.curioByResource, l.resourceId, l)');
});

check('G102-5（V4.1.3 退役 → ★V4.9.3 用户拍板二次重指）好奇详情「支持资源」面回归：挂载只写 curioSupportLinks 独立关系表、不给好奇心卡本体加字段；解绑只删关联记录、源资源卡状态不变；旧「资源支撑」形态（裸输入框 + datalist 候选 + core 的 useCurioSupport 桥）不得回流', () => {
  /* ★V4.9.3 二次重指备案（用户 2026-12-10 拍板）：V4.1.3 曾把好奇详情「资源支撑」入口整体退役，
     理由是「卡间关系收紧为任务挂资源、策展节点挂资源」。本轮用户点名它是**哑数据**
     （curioSupportLinks 有完整增删索引 / 云同步 / 回收站，却零 UI ⇒ 好奇心卡挂不了资源），
     明确要求补 UI —— 属「新拍板覆盖旧断言」，按硬性规则 7 重指而非删除。
     判据意图从「入口不许存在」改为「入口存在但守三条红线」：
       ① 只写关系表，不给好奇心卡加资源 id 字段（卡间零挂载红线，G102-5 原意）；
       ② 解绑只删关联记录，源资源卡本体不动；
       ③ 旧实现形态不回流（裸 datalist 输入框 / curiosityPanelBridges 的 useCurioSupport）。
     V4.1.3 同步写进手册的白名单句仍在（好奇心卡不在其中）—— 本轮只补「好奇 → 求证」这一环，
     不改关系白名单口径，手册句由 V493-B3 一并核对。 */
  return !CURIO.includes('<b>资源支撑</b>')
    && !CURIO.includes('curioSupportDraft')
    && !CURIO.includes('openCurioSupportResource')
    && !read('/newtab/components/compass/curiosityPanelCore.ts').includes('useCurioSupport')
    /* 红线 ①：关系只落独立表，卡本体零资源 id 字段 */
    && CURIO.includes("import { addCurioSupportLink, removeCurioSupportLink } from '@/shared/utils/supportLinks'")
    && CURIO.includes("addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: 'manual' })")
    && CURIO.includes('removeCurioSupportLink(d.value, linkId)')
    && !/curiosity\.resourceIds|curio\.resourceIds/.test(codeOnly(CURIO))
    /* 红线 ②：解绑文案明说源卡不变 */
    && CURIO.includes('解除关联（不动资源卡本体）')
    /* 红线 ③：候选列表走 Modal 选择器，不是裸 datalist */
    && CURIO.includes('<Modal :open="supportPickerOpen"')
    && !CURIO.includes('<datalist')
    && read('/newtab/manual-data.ts').includes('卡间挂载只保留任务→资源、选题→资源、策展节点→资源/选题四条');
});

check('G102-6（V4.7.2 重指）周期 AI 分析物理退役：画像页只保留时间轴与年度热力图，四个周期组件即使留档也不得再挂 PiAiReview，宿主不得持有周期 AI 状态机或分析动作', () => {
  return PROFILE.includes('<PiTimeline')
    && PROFILE.includes('<PiYear')
    && !PROFILE.includes('<PiToday')
    && !PROFILE.includes('<PiRhythm')
    && !PROFILE.includes('<PiMonth')
    && ['PiToday', 'PiRhythm', 'PiMonth', 'PiYear'].every(name => !read(`/newtab/components/profile/${name}.vue`).includes('PiAiReview'))
    && !PROFILE.includes('usePeriodAiReview')
    && !PROFILE.includes('currentPeriodAi')
    && !PROFILE.includes('regeneratePeriodAi')
    && !PROFILE.includes('onPeriodAiAction')
    && !exists('/newtab/components/profile/PiAiReview.vue')
    && !exists('/newtab/composables/usePeriodAiReview.ts');
});

check('G102-7（V4.3.1 重指）周期 AI 工厂与上下文一并退役：select、scenarios、periodReview 工具不留第二套回流入口', () => {
  return !SELECT.includes('buildPeriodReviewJob')
    && !SELECT.includes('periodReviewSystem')
    && !read('/shared/ai/scenarios.ts').includes('periodReviewSystem')
    && !exists('/shared/utils/periodReview.ts');
});

check('G102-8（V4.3.1 重指）周期 AI 入口登记清零：能力注册表、全量 AI 入口和画像页都不再声明 period-review', () => {
  return !REGISTRY.includes("id: 'period-review'")
    && !REGISTRY.includes('buildPeriodReviewJob')
    && !read('/newtab/components/GlobalPopups.vue').includes('period-review');
});

check('G102-9（V4.3.1 重指）画像页保留事实统计：今天 / 本周 / 本月四格仍在，周期 AI 的 insight / ai / regenerate props 全部移除', () => {
  return ['PiToday', 'PiRhythm', 'PiMonth', 'PiYear'].every(name => read(`/newtab/components/profile/${name}.vue`).includes('class="strip4"'))
    && !PROFILE.includes(':insight="concise.')
    && !PROFILE.includes(':ai="currentPeriodAi"')
    && !PROFILE.includes('@ai-regenerate')
    && !PROFILE.includes('@ai-navigate')
    && !PROFILE.includes('@ai-configure');
});

check('G102-10（V4.3.1 重指）年度热力图仍是年度段唯一主视觉：周期 AI 删除后不误伤热力图、生命周期与年度四格', () => {
  const YEAR = read('/newtab/components/profile/PiYear.vue')
  return YEAR.includes('<Heatmap')
    && YEAR.includes('<LifecyclePanel')
    && YEAR.includes('class="strip4"')
    && !YEAR.includes('PiAiReview');
});

check('G102-11 V3.9.14 更新日志单列结构：左侧版本目录 + 右侧单列正文 + active/current 双态 + 内容独立滚动', () => {
  return CHANGELOG.includes('class="gs-cl-shell"')
    && CHANGELOG.includes('<nav class="gs-cl-dir" aria-label="更新日志版本目录">')
    && CHANGELOG.includes('<button v-for="e in orderedChangelog"')
    && CHANGELOG.includes('class="gs-cl-dir-item"')
    && CHANGELOG.includes(':data-version="e.version"')
    && CHANGELOG.includes("{ current: e.version === runtimeVersion, active: activeVersion === e.version }")
    && CHANGELOG.includes('ref="contentRef" class="gs-cl-list"')
    && CHANGELOG.includes('overflow: auto')
    && CHANGELOG.includes('max-height: min(72vh, 720px)')
    && CHANGELOG.includes('class="gs-cl-entry-body"')
    && CHANGELOG.includes('display: flex; flex-direction: column; gap: 12px; align-items: stretch; width: 100%;');
});

check('G102-12 更新日志目录可定位且同步高亮：点击 scrollTo 对应 data-version，滚动只走同一套位置口径更新 active（不得再用 IntersectionObserver 抢选中）；目录项 44px 键盘可达', () => {
  return CHANGELOG.includes('querySelector<HTMLElement>(`[data-version="${version}"]`)')
    /* ★V3.9.21 重指：目标位置先算入 pendingJumpTop，scrollTo 直接消费同一值；
       仍只走一套位置口径，不新增第二条滚动通道。 */
    && CHANGELOG.includes('pendingJumpTop = Math.max(0, target.offsetTop - 12)')
    && CHANGELOG.includes("root.scrollTo({ top: pendingJumpTop, behavior: 'smooth' })")
    && CHANGELOG.includes('activeVersion.value = version')
    && CHANGELOG.includes('jumpLock = Date.now() + 900')
    && CHANGELOG.includes('if (Date.now() < jumpLock) return')
    && !CHANGELOG.includes('new IntersectionObserver')
    && CHANGELOG.includes('requestAnimationFrame(() => {')
    /* ★V3.9.21 重指：落定帧先判点击目标是否仍对齐，再保留点击版本或按位置同步；
       E2E-48 已实证短条目不再被下一版本抢走高亮。 */
    && CHANGELOG.includes('if (pendingJumpVersion && isPendingJumpAligned())')
    && CHANGELOG.includes('syncActiveFromScroll()')
    // 最早的版本通常短于视口高度，滚到底时不会跨过高亮探测线；底边必须直接选中末条。
    && CHANGELOG.includes("const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 2")
    && CHANGELOG.includes("root.querySelector<HTMLElement>('.gs-cl-item:last-child')")
    && CHANGELOG.includes('.gs-cl-dir-item { position: relative; width: 100%; min-height: 44px;')
    && CHANGELOG.includes(':focus-visible')
    && CHANGELOG.includes(':aria-current="activeVersion === e.version ? \'true\' : undefined"');
});

check('G102-13 更新日志窄屏单列：720px 以下目录在上、内容在下，目录限高 190px，画布不再双列挤压', () => {
  const media = CHANGELOG.slice(CHANGELOG.indexOf('@media (max-width: 720px)'))
  return media.includes('.gs-cl-shell { grid-template-columns: 1fr; gap: 12px; }')
    && media.includes('.gs-cl-dir { position: static; max-height: none; }')
    && media.includes('.gs-cl-dir-list { max-height: 190px; }')
    && media.includes('.gs-cl-list { max-height: none; overflow: visible;');
});

check('G102-14 策展长期夹具的结构合同：共享树保留 L1–L4、公开/无公开 URL、附件、空节点、金字塔/树状两布局', () => {
  return SHARE_DATA.includes('level: number')
    && SHARE_DATA.includes('maxLevel: 4')
    && SHARE_DATA.includes('url: safeUrl(card.link) || undefined')
    && SHARE_DATA.includes('assets: (card.assets || []).map(asset => ({')
    && SHARE_DATA.includes('children: CurationRenderNode[]')
    && MIND.includes("export type CurationCanvasLayout = 'pyramid' | 'tree'")
    && MIND.includes('const layout = ref<CurationCanvasLayout>(\'pyramid\')')
    && MIND_UI.includes("emit('update:layout', 'pyramid')")
    && MIND_UI.includes("emit('update:layout', 'tree')")
    && MIND_UI.includes(':data-layout="layout"');
});

check('G102-15 策展长期夹具的操作合同：拖拽移动整棵子树、剪切/粘贴共用 validateDrop，树形结构随 parentId 改变后再次构建', () => {
  return MIND.includes('function descendantsOf(id: string)')
    && MIND.includes('catIdx.value.descendants(id)')
    && MIND.includes('function validateDrop(dragId: string, targetId: string)')
    && MIND.includes('catIdx.value.descendants(dragId).includes(targetId)')
    && MIND.includes('nodeLevel(target) + nodeHeight(dragged)')
    && MIND.includes('dragged.parentId = target.id')
    && MIND.includes('normalizeSiblings(oldParent)')
    && MIND.includes('normalizeSiblings(target.id)')
    && MIND.includes('function cutNode(id: string)')
    && MIND.includes('function pasteInto(targetId: string)')
    && MIND.includes('const moved = moveNode(id, targetId)')
    && MIND_UI.includes('@drop="onDrop"')
    && MIND_UI.includes("emit('move', source, id)");
});

check('G102-16 策展回导闭环：导入 HTML 走同一解析快照，新建/合并都按节点树回归，公开 URL 与附件边界不泄露本地资产', () => {
  return SHARE_IMPORT.includes('parseCurationShareHtml')
    && SHARE_IMPORT.includes('function importNew()')
    && SHARE_IMPORT.includes('function importMerge()')
    && SHARE_IMPORT.includes('const walk = (nodes: CurationImportNode[]')
    && SHARE_IMPORT.includes('walk(snap.nodes)')
    && SHARE_IMPORT.includes('createPoolCard(raw, now)')
    && SHARE_IMPORT.includes("linkType: 'url'")
    && SHARE_IMPORT.includes('link: raw.url || \'\'')
    && !SHARE_IMPORT.includes('zy-asset://')
    && !SHARE_IMPORT.includes('localStorage');
});
