/**
 * V5.1.0 主题契约：双主题（深浅配对）。
 *
 * - raycast = 光速黑（深色 · 高对比 Logo 蓝）
 * - notion  = 纸墨白（浅色 · 暖纸底稳健蓝）
 *
 * 历史退役主题做确定性迁移：
 * apple / oppo → notion；linear / green / night → raycast；auto → 按系统明暗。
 */

export const THEME_IDS = ['raycast', 'notion'] as const

export type ThemeId = (typeof THEME_IDS)[number]
export type ResolvedTheme = ThemeId

const SYSTEM_DARK: ResolvedTheme = 'raycast'
const SYSTEM_LIGHT: ResolvedTheme = 'notion'

function prefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false
}

/** 把旧偏好或任意字符串解析为双主题之一；非法值回落光速黑。 */
export function resolveTheme(t: string | undefined): ResolvedTheme {
  if (t === 'auto') return prefersDark() ? SYSTEM_DARK : SYSTEM_LIGHT
  if (t === 'apple' || t === 'oppo' || t === 'notion') return 'notion'
  if (t === 'linear' || t === 'green' || t === 'night' || t === 'raycast') return 'raycast'
  return 'raycast'
}

/** 在光速黑与纸墨白之间一键切换。 */
export function nextToggleTheme(current: string | undefined): ResolvedTheme {
  return resolveTheme(current) === 'raycast' ? 'notion' : 'raycast'
}
