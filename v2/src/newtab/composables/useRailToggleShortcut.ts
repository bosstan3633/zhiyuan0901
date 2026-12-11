import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'

/**
 * V4.15.0：监听全局「一键展开/折叠当前页面左侧模块」事件（zy:toggle-rail）。
 *
 * 兼容 <keep-alive> 缓存页面：
 * - onMounted / onActivated 时挂监听
 * - onDeactivated / onUnmounted 时摘监听
 * 确保只有当前可见激活的页面响应快捷键，不会误触后台缓存页。
 */
export function useRailToggleShortcut(toggle: () => void): void {
  let bound = false
  const handler = () => { toggle() }

  const bind = () => {
    if (bound) return
    bound = true
    window.addEventListener('zy:toggle-rail', handler)
  }

  const unbind = () => {
    if (!bound) return
    bound = false
    window.removeEventListener('zy:toggle-rail', handler)
  }

  onMounted(bind)
  onActivated(bind)
  onDeactivated(unbind)
  onUnmounted(unbind)
}
