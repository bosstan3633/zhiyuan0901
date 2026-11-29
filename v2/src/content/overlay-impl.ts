/**
 * Content Script · 全局浮层（搜索 / 快速采集资源卡 / 采集好奇心）· 宿主 + 壳层
 *
 * 注入到所有 http/https 网页，纯 Vanilla JS，不引入 Vue 运行时。
 * V3.9.23 结构优化：原 1,597 行单文件按职责拆为四段（本文件为宿主 + 壳层，仍是动态 import 的唯一入口）——
 *   · overlay-impl.ts    壳层：Shadow DOM 样式注入 / 四主题令牌同步 / 根容器 / 浮层开合 / Esc 收口 / Toast / 回执态机
 *   · overlay-search.ts  搜索：数据缓存 + 全局搜索浮层 + 今日三件事写入
 *   · overlay-capture.ts 采集：资源卡 / 任务 / 好奇心三种采集面板
 *   · overlay-query.ts   纯函数：查询解析 / 关联 Map / 定位路由 / 工具函数
 * 对外仍只导出 openSearch / openCapture / openCuriosity / openTaskCapture / openTopicCapture。
 */
import { K } from '@/shared/storage/keys'
import { overlayStyleText } from './overlay-styles'
import { openSearch, resetSearchAndRerun, cancelPendingReplace } from './overlay-search'
import { openCapture, openCuriosity, openTaskCapture, openTopicCapture } from './overlay-capture'

const ROOT_ID = '__zy_global_overlay__'
const HOST_ID = '__zy_global_overlay_host__'
let overlayShadow: ShadowRoot | null = null

/** V4.7.9（T2）：Shadow DOM 宿主与查询封装——彻底隔离宿主页样式污染 */
function ensureShadow(): ShadowRoot {
  let host = document.getElementById(HOST_ID)
  if (!host) {
    host = document.createElement('div')
    host.id = HOST_ID
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;'
    document.documentElement.appendChild(host)
  }
  overlayShadow = host.shadowRoot || host.attachShadow({ mode: 'open' })
  return overlayShadow
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return (overlayShadow?.getElementById(id) as T | null) || null
}
function qs<T extends Element = Element>(sel: string): T | null {
  return (overlayShadow?.querySelector(sel) as T | null) || null
}
function qsa<T extends Element = Element>(sel: string): NodeListOf<T> {
  return (overlayShadow ? overlayShadow.querySelectorAll<T>(sel) : document.querySelectorAll<T>('__zy_none__'))
}

/**
 * R114-59：fire-and-forget 路由消息收敛点（替换 11 处空 catch——R114-59 清零护栏）。
 * 双通道吞错：try/catch 兜「Extension context invalidated」同步抛（SW 更新/休眠中）；
 * .catch 兜 MV3 Promise 拒绝（接收端不存在）。跳转类消息丢失可安全忽略——用户重试即可。
 */
function safeSend(msg: Record<string, unknown>): void {
  try {
    const p = chrome.runtime.sendMessage(msg) as unknown as Promise<void> | undefined
    if (p && typeof p.catch === 'function') p.catch(() => { /* 接收端不存在，丢弃 */ })
  } catch { /* 扩展上下文失效（SW 更新中），同步抛出同样可安全丢弃 */ }
}

function uid(prefix: string) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6)
}
// ============ 样式注入（V3.8.42 P0-4：样式本体在 overlay-styles.ts；V4.7.9 T2：注入至 ShadowRoot） ============
function injectStyles() {
  const shadow = ensureShadow()
  if (shadow.getElementById('__zy_styles__')) return
  const s = document.createElement('style')
  s.id = '__zy_styles__'
  s.textContent = overlayStyleText(ROOT_ID)
  shadow.appendChild(s)
}
// ============ R77（A1）+ V4.7.9（T2）：四主题完整令牌注入 ============
/**
 * R77（A1）：四套主题的强调色——与 `shared/styles/tokens.css` 的 `[data-theme='*'] --accent` 一一对应。
 * 浮层运行在宿主文档的 Shadow DOM 内，取不到新标签页的 tokens.css，故在此维护映射并由 JS 注入 CSS 变量。
 * ⚠ 回归断言 R77-3 锁定本表与 tokens.css 一致，改任一侧都必须同步另一侧。
 */
const THEME_ACCENT: Record<string, { accent: string; on: string }> = {
  /* V4.7.6：四主题统一知源 Logo 蓝族，按背景明度分别校准。 */
  raycast: { accent: '#1579AD', on: '#FFFFFF' },
  apple: { accent: '#0F6F9E', on: '#FFFFFF' },
  notion: { accent: '#0B668F', on: '#FFFFFF' },
  oppo: { accent: '#0E7AA6', on: '#FFFFFF' }
}

/** V4.7.9（T2）：四套主题的表面、边框、文字与语义色映射（与 shared/styles/tokens.css 严格对齐） */
const THEME_SURFACES: Record<string, Record<string, string>> = {
  raycast: {
    '--zy-bg': '#11161C', '--zy-bg-2': '#171D25', '--zy-bg-3': '#1E2630',
    '--zy-border': 'rgba(205, 228, 255, 0.12)', '--zy-border-strong': 'rgba(211, 234, 255, 0.20)',
    '--zy-text': 'rgba(245, 250, 255, 0.96)', '--zy-text-2': 'rgba(225, 236, 248, 0.74)',
    '--zy-text-3': 'rgba(216, 228, 241, 0.53)', '--zy-text-4': 'rgba(216, 228, 241, 0.34)',
    '--zy-link': '#79C8EF', '--zy-link-file': '#D6A442', '--zy-link-obs': '#79C8EF',
    '--zy-warn': '#D6A442', '--zy-ok': '#43B978',
  },
  apple: {
    '--zy-bg': '#FFFFFF', '--zy-bg-2': '#EDF4F8', '--zy-bg-3': '#E4EDF3',
    '--zy-border': 'rgba(22, 54, 78, 0.10)', '--zy-border-strong': 'rgba(22, 54, 78, 0.18)',
    '--zy-text': 'rgba(15, 27, 36, 0.92)', '--zy-text-2': 'rgba(18, 34, 46, 0.65)',
    '--zy-text-3': 'rgba(20, 36, 47, 0.54)', '--zy-text-4': 'rgba(20, 36, 47, 0.30)',
    '--zy-link': '#0F6F9E', '--zy-link-file': '#946600', '--zy-link-obs': '#0B5F88',
    '--zy-warn': '#946600', '--zy-ok': '#16864B',
  },
  notion: {
    '--zy-bg': '#FFFEFA', '--zy-bg-2': '#F1EFE7', '--zy-bg-3': '#E9E6DC',
    '--zy-border': 'rgba(45, 39, 27, 0.11)', '--zy-border-strong': 'rgba(45, 39, 27, 0.19)',
    '--zy-text': 'rgba(34, 30, 23, 0.92)', '--zy-text-2': 'rgba(40, 35, 26, 0.66)',
    '--zy-text-3': 'rgba(42, 37, 28, 0.54)', '--zy-text-4': 'rgba(42, 37, 28, 0.30)',
    '--zy-link': '#0B668F', '--zy-link-file': '#976A20', '--zy-link-obs': '#085678',
    '--zy-warn': '#976A20', '--zy-ok': '#237A50',
  },
  oppo: {
    '--zy-bg': '#FFFFFF', '--zy-bg-2': '#EAF3F8', '--zy-bg-3': '#DFECF3',
    '--zy-border': 'rgba(17, 50, 65, 0.10)', '--zy-border-strong': 'rgba(17, 50, 65, 0.18)',
    '--zy-text': 'rgba(13, 28, 36, 0.94)', '--zy-text-2': 'rgba(19, 43, 55, 0.68)',
    '--zy-text-3': 'rgba(22, 48, 61, 0.56)', '--zy-text-4': 'rgba(22, 48, 61, 0.31)',
    '--zy-link': '#0E7AA6', '--zy-link-file': '#8C681B', '--zy-link-obs': '#085E82',
    '--zy-warn': '#8C681B', '--zy-ok': '#16864B',
  },
}

/** 读取知源当前主题并注入四主题完整令牌；宿主环境不可读 storage 时回落 raycast */
async function applyThemeAccent() {
  const root = byId(ROOT_ID)
  const toast = byId('__zy_toast__')
  if (!root && !toast) return
  let theme = 'raycast'
  try {
    const r = await chrome.storage.local.get(K.UI)
    let t = (r?.zy_ui_v2 as { theme?: string } | undefined)?.theme
    // 旧值在浮层侧同样迁移：auto 暗色→raycast、浅色→apple；其它旧主题统一回 raycast。
    if (t === 'auto') t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'raycast' : 'apple'
    if (t === 'linear' || t === 'green' || t === 'night') t = 'raycast'
    if (t && THEME_ACCENT[t]) theme = t
  } catch { /* 无 storage 权限或尚未初始化：回落默认主题 */ }
  const c = THEME_ACCENT[theme] || THEME_ACCENT.raycast!
  const vars = THEME_SURFACES[theme] || THEME_SURFACES.raycast!
  for (const el of [root, toast]) {
    if (!el) continue
    el.setAttribute('data-zy-theme', theme)
    el.style.setProperty('--zy-accent', c.accent)
    el.style.setProperty('--zy-on-accent', c.on)
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
  }
}

// ============ 根容器 ============
function ensureRoot(): HTMLElement {
  const shadow = ensureShadow()
  let root = shadow.getElementById(ROOT_ID)
  if (!root) {
    root = document.createElement('div')
    root.id = ROOT_ID
    shadow.appendChild(root)
  }
  return root
}

/**
 * R92（D1）：浮层唤起后的聚焦 —— **统一入口，不再 setTimeout(…, 50)**。
 * V4.7.9（T2）：Shadow DOM 场景下需同时检查 `overlayShadow?.activeElement`。
 */
function focusWhenReady(el: HTMLElement | null, opts?: { select?: boolean; toEnd?: boolean }) {
  if (!el) return
  const doFocus = () => {
    el.focus()
    if (opts?.select && typeof (el as HTMLInputElement).select === 'function') (el as HTMLInputElement).select()
    if (opts?.toEnd && typeof (el as HTMLTextAreaElement).setSelectionRange === 'function') {
      const n = (el as HTMLTextAreaElement).value.length
      ;(el as HTMLTextAreaElement).setSelectionRange(n, n)
    }
  }
  doFocus()
  requestAnimationFrame(() => {
    const active = overlayShadow?.activeElement || document.activeElement
    if (active !== el) doFocus()
  })
}

/** 打开浮层：center=居中搜索；corner=右上角采集小窗 */
function openOverlay(mode: 'center' | 'corner', onScrimClick?: () => void) {
  injectStyles() // V2.21：样式注入收敛到真正渲染浮层时（幂等），页面加载期不再触碰 DOM
  clearSavedState() // R78（A3）：新浮层一开，上一次的保存回执态（含 Enter 打开看板）即作废
  const root = ensureRoot()
  void applyThemeAccent() // R77（A1）+ T2：四主题完整令牌注入（异步读 storage，不阻塞渲染）
  root.className = mode === 'center' ? 'center open' : 'corner open'
  root.innerHTML = ''
  // R97（D5）：document 级 Esc 兜底（capture）——同名引用重复注册被 addEventListener 去重，重复 open 安全
  document.addEventListener('keydown', onDocEsc, true)
  if (onScrimClick) {
    const scrim = document.createElement('div')
    scrim.className = 'zy-scrim'
    scrim.addEventListener('click', onScrimClick)
    root.appendChild(scrim)
  }
}
function closeOverlay() {
  const root = byId(ROOT_ID)
  if (root) {
    root.classList.remove('open', 'center', 'corner')
    root.innerHTML = ''
    savedOpenBoard = null      // R78（A3）：浮层已销毁 → 回执期内的「打开看板」动作同步失效
    cancelPendingReplace()     // R78（A7）：两段式替换的中间态随浮层关闭作废
    document.removeEventListener('keydown', onSavedKeydown, true)
    document.removeEventListener('keydown', onDocEsc, true) // R97（D5）
    activeTcSave = null  // R70：面板已销毁 → 保存回调失效（onTcKeydown 为模块级常驻，无需反复解绑）
  }
}

/**
 * R97（D5）：document 级 Esc 兜底（V4.7.9 T2：通过 composedPath 识别 Shadow DOM 内的真实目标）。
 */
function onDocEsc(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (savedState) return // 回执态有自己的 document 级监听，让位
  const input = byId<HTMLInputElement>('__zy_si__')
  if (input) { // 搜索浮层开着
    const path0 = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target
    if (path0 === input) return // 输入框自己的两段式 handler 管（target 阶段），避免双重处理
    e.preventDefault(); e.stopPropagation()
    if (input.value) {
      input.value = ''
      resetSearchAndRerun()
    } else {
      closeOverlay()
    }
    return
  }
  // 表单浮层（资源采集/好奇/任务采集）：无自有 Esc，文档级兜底直接关闭
  e.preventDefault(); e.stopPropagation()
  closeOverlay()
}

// ============ Toast ============
function showToast(msg: string, duration = 2000) {
  injectStyles()
  const shadow = ensureShadow()
  let t = shadow.getElementById('__zy_toast__')
  if (!t) {
    t = document.createElement('div')
    t.id = '__zy_toast__'
    t.className = 'zy-toast'
    shadow.appendChild(t)
    void applyThemeAccent()
  }
  t.textContent = msg
  t.classList.add('show')
  setTimeout(() => t?.classList.remove('show'), duration)
}

// ============ 快速采集资源卡（右上角小窗） ============
let activeTcSave: (() => void) | null = null
function onTcKeydown(e: KeyboardEvent) {
  if (!activeTcSave || !byId('__zy_tc_save__')) return
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); activeTcSave() }
}
// overlay-impl 为动态 import：模块只求值一次，此处注册一次即可
document.addEventListener('keydown', onTcKeydown, true)
let savedState = false
let savedTimer: ReturnType<typeof setTimeout> | null = null
let savedOpenBoard: (() => void) | null = null
function showSaved(toastMsg: string, openAction: (() => void) | null) {
  savedState = true
  closeOverlay() // 先销毁采集面板并清掉遗留监听，再挂本次回执动作
  savedOpenBoard = openAction
    ? () => {
        try { openAction() } catch { /* ignore */ }
        clearSavedState()
      }
    : null
  showToast(toastMsg, 2500)
  document.addEventListener('keydown', onSavedKeydown, true)
  if (savedTimer) clearTimeout(savedTimer)
  savedTimer = setTimeout(clearSavedState, 2500)
}
/** R78（A3）：回执态复位——状态位、待执行动作、定时器、键盘监听一并清理 */
function clearSavedState() {
  savedState = false
  savedOpenBoard = null
  if (savedTimer) { clearTimeout(savedTimer); savedTimer = null }
  document.removeEventListener('keydown', onSavedKeydown, true)
}

function onSavedKeydown(e: KeyboardEvent) {
  if (!savedState) return
  if (e.key === 'Enter') {
    e.preventDefault(); e.stopPropagation()
    savedOpenBoard?.()
  } else if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation()
    savedState = false
    closeOverlay()
  }
}

/** R70：任务采集浮层「保存」回调注册（模块级单例，见 onTcKeydown） */
function setActiveTcSave(fn: (() => void) | null) { activeTcSave = fn }
/** 采集面板每次打开时复位上一轮回执态（状态位 + 定时器）——跨域收口，见 openCapture */
function resetSavedReceipt() {
  savedState = false
  if (savedTimer) { clearTimeout(savedTimer); savedTimer = null }
}

// ============ 对外入口 ============
// V2.21：本文件由信号层 search-overlay.ts 在首次唤起时动态 import，
// 不再于页面加载期随 content script 同步执行。子帧（iframe）永不加载本文件。
export {
  ROOT_ID, safeSend, uid, ensureRoot, byId, qs, qsa, focusWhenReady, openOverlay, closeOverlay, showToast,
  showSaved, setActiveTcSave, resetSavedReceipt,
}
export { openSearch, openCapture, openCuriosity, openTaskCapture, openTopicCapture }
