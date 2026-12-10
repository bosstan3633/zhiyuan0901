<script setup lang="ts">
import Icon from '@/shared/components/Icon.vue'
import { useOverlayTarget } from '@/shared/utils/overlayHost'
// R113-N5：Teleport 目标动态化——金字塔真全屏期间浮层挂进全屏元素（否则不可见）
const overlayTarget = useOverlayTarget()
/**
 * B28：全局确认弹窗（居中美观，Esc=取消，Enter=确认，主题令牌适配）
 *
 * ★V4.10.0（交互杠杆 3 · 统一 overlay 栈与焦点）三处改动：
 *
 * ① Esc 只关本层（规划点名缺陷：「ConfirmDialog document 捕获，无 stopPropagation ⇒ 一次关两层」）。
 *   ★为什么从 document 改挂 window 捕获：本仓 Chromium 实测 —— document 捕获阶段
 *   `stopPropagation()` **挡不住同一 document 节点上其余监听**，更挡不住**更早注册**的那个；
 *   而 window 捕获先于 document 捕获执行，此处 `stopImmediatePropagation()` 能把下游整条
 *   document 级 Esc 链（Drawer / Modal / ContextMenu / 页面级「来源感知返回」）截断。
 *   同一结论本仓 W11-18 / R166-8 早已写明（同节点 stopPropagation 无效，须由栈或让位解决）。
 *   ★`if (!confirmState.open) return` 必须排在截断**之前**：确认框没开时本监听常驻，
 *   绝不能替别的层吞掉 Esc。
 *
 * ② 默认焦点放「取消」（规划：确认框默认焦点在取消是更安全方向）。原先零初始聚焦，
 *   破坏性确认（danger 默认 true）按一下 Enter 就不可逆。
 *
 * ③ ★与 ② 强耦合的真 bug：原实现 Enter 无条件 `resolveConfirm(true)`。② 落地后默认焦点
 *   就在取消钮上，不改这条会出现「焦点在取消、Enter 却执行确认」。改为：焦点已在框内按钮上
 *   ⇒ 不 preventDefault，交给按钮原生 click（取消就是取消）；焦点不在框内才走 Enter=确认。
 */
import { onMounted, onUnmounted, nextTick, ref, watch } from 'vue'
import { confirmState, resolveConfirm } from './confirm'

const boxRef = ref<HTMLElement | null>(null)
const cancelBtn = ref<HTMLButtonElement | null>(null)

/**
 * 比确认框更高的浮层是否在场 —— 在场则 Esc 归它们，本层让位。
 * ★为什么必须查：① 把监听从 document 提到 window 捕获后，本层**先于**所有 document 级监听执行，
 *   对「比本层高」的层就变成了抢 Esc（原来挂 document 时它们注册更早、本层抢不到）。
 *   ② 判据用「DOM 在场」而非组件状态：这几类都是 v-if 条件渲染，节点存在即等于打开。
 *   覆盖 z 序高于确认框层（--z-confirm，600）且自己消费 Esc 的层：右键菜单 801、选择器 900、
 *   全局面板 1000、附件预览 3000。
 */
function higherOverlayPresent(): boolean {
  return !!document.querySelector(
    '.ctx-menu-box, .tp-mask, .cp-mask, .gp-overlay.open, .ap-viewer'
  )
}

function onKey(e: KeyboardEvent) {
  if (!confirmState.open) return
  if (e.key === 'Escape') {
    if (higherOverlayPresent()) return
    e.preventDefault()
    e.stopImmediatePropagation()
    resolveConfirm(false)
    return
  }
  if (e.key === 'Enter') {
    if (higherOverlayPresent()) return
    const active = document.activeElement as HTMLElement | null
    const onBoxButton = !!active && !!boxRef.value?.contains(active) && active.tagName === 'BUTTON'
    // Enter 不许漏给下面那层；焦点在按钮上时不 preventDefault，原生 click 照常生效
    e.stopImmediatePropagation()
    if (onBoxButton) return
    e.preventDefault()
    resolveConfirm(true)
  }
}
/** 打开即聚焦「取消」：破坏性确认的默认动作必须是安全的那一个。 */
watch(() => confirmState.open, (open) => {
  if (!open) return
  void nextTick(() => { cancelBtn.value?.focus() })
})
onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport :to="overlayTarget">
    <Transition name="cdf">
      <div v-if="confirmState.open" class="cdf-mask" @click="resolveConfirm(false)">
        <div ref="boxRef" class="cdf-box" role="alertdialog" aria-modal="true"
          :aria-label="confirmState.title || '确认操作'" data-a11y-container @click.stop>
          <div class="cdf-icon" :class="{ danger: confirmState.danger }"><Icon v-if="confirmState.danger" name="trash" :size="20"/><Icon v-else name="question" :size="20"/></div>
          <div class="cdf-title">{{ confirmState.title }}</div>
          <div class="cdf-msg">{{ confirmState.message }}</div>
          <div class="cdf-btns">
            <button ref="cancelBtn" type="button" class="cdf-btn cancel" @click="resolveConfirm(false)">{{ confirmState.cancelText }}</button>
            <button type="button" class="cdf-btn ok" :class="{ danger: confirmState.danger }" @click="resolveConfirm(true)">{{ confirmState.confirmText }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cdf-mask { position: fixed; inset: 0; z-index: var(--z-confirm); background: var(--scrim-modal); display: flex; align-items: center; justify-content: center; }
.cdf-box { width: 360px; max-width: 92vw; background: var(--work-surface-panel); border: 1px solid var(--work-border-strong); border-radius: var(--work-panel-radius); box-shadow: var(--shadow-lg); padding: var(--sp-5); text-align: center; animation: cdfin .2s var(--ease-emphasis); }
@keyframes cdfin { from { opacity: 0; transform: translateY(-10px) scale(.96); } to { opacity: 1; transform: none; } }
.cdf-icon { width: 52px; height: 52px; margin: 0 auto 12px; border-radius: 50%; background: var(--tag-danger-bg); color: var(--tag-danger-text); font-size: var(--fs-display); display: flex; align-items: center; justify-content: center; }
.cdf-icon:not(.danger) { background: var(--accent-light); color: var(--accent-ink); }
.cdf-title { font-size: var(--fs-work-title); font-weight: 700; color: var(--text); margin-bottom: 8px; }
.cdf-msg { font-size: var(--fs-work-body); color: var(--text-2); line-height: 1.7; white-space: pre-line; }
.cdf-btns { display: flex; gap: var(--work-inline-gap); margin-top: 20px; }
.cdf-btn { flex: 1; min-height: 36px; padding: var(--sp-2) var(--sp-3); border-radius: var(--work-control-radius); border: 1px solid var(--work-border); background: var(--work-surface-panel); font-size: var(--fs-work-sub); font-weight: 600; cursor: pointer; font-family: inherit; color: var(--text-2); transition: background var(--dur-fast), border-color var(--dur-fast), color var(--dur-fast); }
.cdf-btn:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
.cdf-btn:disabled { opacity: var(--opacity-disabled); cursor: not-allowed; }
.cdf-btn.cancel:hover { border-color: var(--work-border-strong); background: var(--work-surface-interactive); color: var(--text); }
.cdf-btn.ok { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.cdf-btn.ok:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
.cdf-btn.ok.danger { background: var(--danger); border-color: var(--danger); }
.cdf-btn.ok.danger:hover { background: color-mix(in srgb, var(--danger) 85%, black); }
.cdf-enter-active, .cdf-leave-active { transition: opacity .18s; }
.cdf-enter-from, .cdf-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .cdf-box { animation: none; }
  .cdf-enter-active, .cdf-leave-active { transition: none; }
}
</style>
