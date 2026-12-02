/**
 * V4.8.7 · 策展画布手柄平移 + 知源指数档位弹层
 */
const { check, read } = require('./helpers.cjs')

console.log('【V4.8.7 · 策展画布手柄 / 知源指数档位弹层】')

const PAN = read('/newtab/composables/useCanvasHandPan.ts')
check('V487-P1 ★手柄平移双入口：空格 + 左键、鼠标中键都能进入拖拽，光标 grab → grabbing', () => {
  return PAN.includes('const allowMiddle = event.button === 1')
    && PAN.includes('const allowSpaceLeft = event.button === 0 && spaceHeld.value')
    && PAN.includes("window.addEventListener('keydown', onKeyDown)")
    && PAN.includes("event.preventDefault()")
    && PAN.includes('spaceHeld.value = true')
    && PAN.includes('panning.value = true')
})

check('V487-P2 ★拖动只改画布视口 scrollLeft / scrollTop，发生位移时吞掉 click，避免误开节点详情', () => {
  return PAN.includes('viewport.value.scrollLeft = startLeft - dx')
    && PAN.includes('viewport.value.scrollTop = startTop - dy')
    && PAN.includes('const didMove = moved')
    && PAN.includes("window.addEventListener('click', swallowClick, true)")
    && PAN.includes('event.stopPropagation()')
    && PAN.includes('releasePointerCapture')
})

check('V487-P3 ★输入框 / 下拉 / 内容可编辑区不劫持空格；按钮 / 链接 / tab 的键盘空格仍保留原生激活', () => {
  return PAN.includes("const EDITABLE_SELECTOR = 'input, textarea, select")
    && PAN.includes('isEditable(event.target)')
    && PAN.includes('isEditable(document.activeElement)')
    && PAN.includes("const KEYBOARD_CONTROL_SELECTOR = 'button, a, summary")
    && PAN.includes('active?.closest(KEYBOARD_CONTROL_SELECTOR)')
})

const WORKSPACE = read('/newtab/components/compass/curation/CurationWorkspace.vue')
check('V487-P4 ★策展工作区提供固定高度画布视口：手柄拖动不带动页头，树状 / 金字塔共用同一平移域', () => {
  return WORKSPACE.includes("import { useCanvasHandPan } from '@/newtab/composables/useCanvasHandPan'")
    && WORKSPACE.includes('const panViewport = ref<HTMLElement | null>(null)')
    && WORKSPACE.includes('useCanvasHandPan(panViewport)')
    && WORKSPACE.includes('ref="panViewport" class="cw-viewport"')
    && WORKSPACE.includes('aria-label="策展画布，可按住空格或鼠标中键拖动画布"')
    && WORKSPACE.includes('height: clamp(460px, calc(100vh - 250px), 920px)')
    && WORKSPACE.includes('overflow: auto')
    && WORKSPACE.includes(".cw.is-pan-ready .cw-viewport { cursor: grab; user-select: none; }")
    && WORKSPACE.includes('.cw.is-panning .cw-viewport')
    && WORKSPACE.includes('cursor: grabbing !important')
})

const PYRAMID = read('/newtab/components/compass/curation/CurationPyramidLayout.vue')
const COMPASS = read('/newtab/views/CompassTree.vue')
check('V487-P5 ★金字塔嵌入态不再内层横向滚动吃手柄；控制条给出「空格 / 中键拖动」轻提示', () => {
  return PYRAMID.includes('.cpl.embedded { overflow: visible; }')
    && PYRAMID.includes('空格 / 中键拖动画布查看全局')
    && COMPASS.includes('class="curation-pan-hint"')
    && COMPASS.includes('空格 / 中键拖动')
})

const PULSE = read('/newtab/components/profile/PiLibraryPulse.vue')
check('V487-I1 ★知源指数不再有「指数总览 / 档位解读」双页签：tablist、tab 状态机与档位跳转全部退役', () => {
  return !PULSE.includes('role="tablist" aria-label="知源指数视图"')
    && !PULSE.includes('id="zy-index-tab-grade"')
    && !PULSE.includes('指数总览')
    && !PULSE.includes('type IndexTab')
    && !PULSE.includes('indexTab')
    && !PULSE.includes('zy-grade-jump')
})

check('V487-I2 ★档位改为悬浮小图标 + 点击弹层：含当前档位、距下一档、最短板、计分明细入口，支持点外关闭与 Esc', () => {
  return PULSE.includes('const gradeOpen = ref(false)')
    && PULSE.includes('class="zy-grade-help"')
    && PULSE.includes('title="查看档位解读"')
    && PULSE.includes(':aria-expanded="gradeOpen"')
    && PULSE.includes('aria-controls="zy-grade-popover"')
    && PULSE.includes('id="zy-grade-popover"')
    && PULSE.includes('当前档位 · {{ gradeBand.rangeLabel }} 分')
    && PULSE.includes('距下一档')
    && PULSE.includes('当前最短板')
    && PULSE.includes('查看 {{ zhiyuanIndex.score }} 分怎么来的')
    && PULSE.includes("document.addEventListener('click', onDocClick, true)")
    && PULSE.includes("event.key === 'Escape'")
})

const PULSE_CSS = read('/newtab/components/profile/PiLibraryPulse.index.css')
check('V487-I3 ★档位图标默认隐藏、悬停 / 聚焦显现；弹层绝对定位不挤压指数卡排版，窄屏向右对齐', () => {
  return PULSE_CSS.includes('.zy-grade-help {')
    && PULSE_CSS.includes('opacity: 0;')
    && PULSE_CSS.includes('.zy-grade-wrap:hover .zy-grade-help')
    && PULSE_CSS.includes('.zy-grade-wrap:focus-within .zy-grade-help')
    && PULSE_CSS.includes('.zy-grade-popover {')
    && PULSE_CSS.includes('position: absolute;')
    && PULSE_CSS.includes('z-index: var(--z-popover);')
    && PULSE_CSS.includes('left: auto; right: 0;')
    && PULSE_CSS.includes('.pi-index-card.pi-mod { overflow: visible; }')
})
