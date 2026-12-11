import { computed, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'

export interface UseResizableRailOptions {
  storageKey: string
  defaultWidth?: number
  minWidth?: number
  maxWidth?: number
  maxViewportRatio?: number
  cssVarName?: string
  onResize?: (width: number) => void
}

/**
 * 左侧指挥栏 / 导航轨通用自由拖拽调宽组合式函数。
 * 供调度台（CompassHome）、方向台（CompassTree）、策展台（Workspace）共用：
 * - 拖拽即时生效（0ms 过渡延迟），松手持久化到 localStorage；
 * - 视口缩放时自动重新夹紧，避免右侧主舞台被挤爆；
 * - 支持双击复位默认宽度与键盘左右方向键微调（无障碍 separator 规范）。
 */
export function useResizableRail(options: UseResizableRailOptions) {
  const defaultWidth = options.defaultWidth ?? 304
  const minWidth = options.minWidth ?? 236
  const maxWidth = options.maxWidth ?? 520
  const maxViewportRatio = options.maxViewportRatio ?? 0.46
  const cssVarName = options.cssVarName ?? '--rail-w'

  function currentMax(): number {
    if (typeof window === 'undefined') return maxWidth
    const vpCap = Math.floor(window.innerWidth * maxViewportRatio)
    return Math.max(minWidth, Math.min(maxWidth, vpCap))
  }

  function clamp(value: number): number {
    return Math.round(Math.min(currentMax(), Math.max(minWidth, value)))
  }

  function readSaved(): number {
    if (typeof localStorage === 'undefined') return defaultWidth
    try {
      const raw = localStorage.getItem(options.storageKey)
      if (!raw || raw.trim() === '') return defaultWidth
      const num = Number(raw)
      return Number.isFinite(num) ? clamp(num) : defaultWidth
    } catch {
      return defaultWidth
    }
  }

  const railWidth = ref<number>(readSaved())
  const dragging = ref(false)
  let dragState: { startX: number; startWidth: number } | null = null
  let rafId = 0

  function saveWidth(): void {
    if (typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(options.storageKey, String(railWidth.value))
    } catch { /* ignore storage quota errors */ }
  }

  function notifyResize(): void {
    if (rafId) cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(() => {
      rafId = 0
      options.onResize?.(railWidth.value)
    })
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragState) return
    const next = clamp(dragState.startWidth + (event.clientX - dragState.startX))
    if (next === railWidth.value) return
    railWidth.value = next
    notifyResize()
  }

  function stopDrag(persist = true): void {
    if (!dragState) return
    dragState = null
    dragging.value = false
    document.body.classList.remove('zy-rail-resizing')
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    if (persist) {
      saveWidth()
      notifyResize()
    }
  }

  function onPointerUp(): void {
    stopDrag(true)
  }

  function startDrag(event: PointerEvent): void {
    if (event.button !== 0) return
    event.preventDefault()
    dragState = { startX: event.clientX, startWidth: railWidth.value }
    dragging.value = true
    document.body.classList.add('zy-rail-resizing')
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  function resetWidth(): void {
    railWidth.value = clamp(defaultWidth)
    saveWidth()
    notifyResize()
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      railWidth.value = clamp(railWidth.value - 16)
      saveWidth()
      notifyResize()
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      railWidth.value = clamp(railWidth.value + 16)
      saveWidth()
      notifyResize()
    } else if (event.key === 'Home') {
      event.preventDefault()
      resetWidth()
    }
  }

  function onWindowResize(): void {
    const next = clamp(railWidth.value)
    if (next !== railWidth.value) {
      railWidth.value = next
      notifyResize()
    }
  }

  const railStyle = computed<Record<string, string>>(() => ({
    [cssVarName]: `${railWidth.value}px`,
  }))

  onMounted(() => {
    window.addEventListener('resize', onWindowResize)
  })
  onDeactivated(() => {
    stopDrag(false)
  })
  onBeforeUnmount(() => {
    stopDrag(false)
    if (rafId) cancelAnimationFrame(rafId)
    window.removeEventListener('resize', onWindowResize)
  })

  return {
    railWidth,
    railStyle,
    dragging,
    minWidth,
    maxWidth,
    startDrag,
    resetWidth,
    onKeydown,
  }
}
