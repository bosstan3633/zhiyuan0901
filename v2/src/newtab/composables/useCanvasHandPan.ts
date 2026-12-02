/**
 * 策展画布手柄平移。
 *
 * 交互口径（V4.8.7 用户拍板）：
 * - 按住空格 + 鼠标左键拖拽：光标先变 grab，拖动时变 grabbing；
 * - 鼠标中键拖拽：无需空格，直接进入手柄态；
 * - 只滚动画布视口，不带动页头、工具栏与侧栏；
 * - 拖拽发生位移时吞掉紧随其后的 click，避免误开节点详情。
 */
import { onMounted, onUnmounted, ref, type Ref } from 'vue'

const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
const KEYBOARD_CONTROL_SELECTOR = 'button, a, summary, [role="button"], [role="tab"], [role="menuitem"]'

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  return !!el.closest(EDITABLE_SELECTOR)
}

export function useCanvasHandPan(viewport: Ref<HTMLElement | null>) {
  const spaceHeld = ref(false)
  const panning = ref(false)
  let pointerId: number | null = null
  let startX = 0
  let startY = 0
  let startLeft = 0
  let startTop = 0
  let moved = false

  function swallowClick(event: MouseEvent): void {
    event.preventDefault()
    event.stopPropagation()
  }

  function stopPan(): void {
    if (pointerId !== null) {
      try { viewport.value?.releasePointerCapture(pointerId) } catch { /* 指针已释放 */ }
    }
    pointerId = null
    panning.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }

  function onPointerMove(event: PointerEvent): void {
    if (!panning.value || pointerId !== event.pointerId || !viewport.value) return
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true
    viewport.value.scrollLeft = startLeft - dx
    viewport.value.scrollTop = startTop - dy
  }

  function onPointerUp(event: PointerEvent): void {
    if (pointerId !== event.pointerId) return
    const didMove = moved
    stopPan()
    if (!didMove) return
    window.addEventListener('click', swallowClick, true)
    window.setTimeout(() => window.removeEventListener('click', swallowClick, true), 0)
  }

  function onPointerDown(event: PointerEvent): void {
    if (!viewport.value) return
    const allowMiddle = event.button === 1
    const allowSpaceLeft = event.button === 0 && spaceHeld.value
    if (!allowMiddle && !allowSpaceLeft) return
    if (isEditable(event.target)) return

    if (allowMiddle) event.preventDefault()
    pointerId = event.pointerId
    startX = event.clientX
    startY = event.clientY
    startLeft = viewport.value.scrollLeft
    startTop = viewport.value.scrollTop
    moved = false
    panning.value = true
    try { viewport.value.setPointerCapture(event.pointerId) } catch { /* 合成事件无捕获 */ }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  function onMouseDown(event: MouseEvent): void {
    if (event.button === 1) event.preventDefault()
  }

  function onAuxClick(event: MouseEvent): void {
    if (event.button === 1) event.preventDefault()
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.code !== 'Space' || event.repeat) return
    if (!viewport.value || isEditable(event.target) || isEditable(document.activeElement)) return
    const active = document.activeElement as HTMLElement | null
    if (active?.closest(KEYBOARD_CONTROL_SELECTOR)) return
    event.preventDefault()
    spaceHeld.value = true
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === 'Space') spaceHeld.value = false
  }

  function onBlur(): void {
    spaceHeld.value = false
    if (panning.value) stopPan()
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
  })
  onUnmounted(() => {
    stopPan()
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('click', swallowClick, true)
  })

  return {
    spaceHeld,
    panning,
    onPointerDown,
    onMouseDown,
    onAuxClick,
  }
}
