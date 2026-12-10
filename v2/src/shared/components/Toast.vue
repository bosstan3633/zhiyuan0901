<script setup lang="ts">
/**
 * REQ-030：Toast 收敛为全局单例——本组件仅负责渲染，状态/计时由 toast.ts 单例持有。
 * R146（回退契约）：改为**最多 3 条堆叠**（新在下、旧在上），每条自带撤销入口与计时；
 * 同文案连发由 toast.ts 合并成「×N」。原单条互相覆盖会让批量动作的回执被截断。
 * 底色/文字/动作色改走 --inverse-* 令牌（原写死 #1A1D23 + #8FC4A3，浅色主题下动作色对比仅 1.98:1）。
 *
 * G5（V3.8.27）：位置与尺寸定契约——**右上角固定 320px**。原来居底中、宽度随文案涨到 72vw，
 * 批量回执一长就横跨半个屏幕，且和底部批量操作栏抢同一块视觉区。右上角是"回执"而非"主舞台"，
 * 不遮挡内容焦点；320px 让每条回执的换行位置稳定，扫读时不用每次重新找起点。
 */
import Icon from '@/shared/components/Icon.vue'
import { toastState, runToastAction, pauseToast, resumeToast } from './toast'
</script>

<template>
  <TransitionGroup name="toast" tag="div" class="toast-stack" aria-live="polite" aria-atomic="false">
    <div
      v-for="t in toastState.items"
      :key="t.id"
      class="toast"
      :class="{ 'tone-error': t.tone === 'error' }"
      :role="t.tone === 'error' ? 'alert' : 'status'"
      @mouseenter="pauseToast(t.id)"
      @mouseleave="resumeToast(t.id)"
      @focusin="pauseToast(t.id)"
      @focusout="resumeToast(t.id)"
    >
      <span class="toast-msg">{{ t.msg }}<b v-if="t.n > 1" class="toast-n"> ×{{ t.n }}</b></span>
      <button v-if="t.action" class="toast-action" type="button" @click="runToastAction(t)">{{ t.action.label }}</button>
      <button v-if="t.sticky" class="toast-x" type="button" title="关闭" aria-label="关闭" @click="toastState.dismiss(t.id)"><Icon name="x" :size="13"/></button>
    </div>
  </TransitionGroup>
</template>

<style scoped>
.toast-stack {
  position: fixed; top: 14px; right: 14px;
  display: flex; flex-direction: column; align-items: flex-end; gap: var(--work-inline-gap);
  z-index: var(--z-toast); pointer-events: none;
}
.toast {
  pointer-events: auto;
  box-sizing: border-box; width: 320px; max-width: calc(100vw - 28px);
  display: flex; align-items: center; gap: var(--work-inline-gap);
  background: var(--toast-bg); color: var(--toast-fg);
  border: 1px solid var(--work-border);
  padding: var(--sp-2) var(--sp-3); border-radius: var(--work-card-radius); font-size: var(--fs-body); line-height: 1.5;
  box-shadow: var(--shadow-lg);
}
.toast.tone-error { border-left: 3px solid var(--danger); }
.toast-msg { flex: 1; min-width: 0; white-space: pre-line; }
.toast-n { font-weight: 700; opacity: .7; margin-left: 2px; }
.toast-action {
  color: var(--toast-action); font-weight: 600; cursor: pointer; white-space: nowrap;
  background: none; font-family: inherit; font-size: inherit; line-height: inherit;
  padding: 2px 10px; border: 1px solid color-mix(in srgb, var(--toast-action) 50%, transparent); border-radius: var(--radius-xs);
}
.toast-action:hover { background: color-mix(in srgb, var(--toast-action) 16%, transparent); }
.toast-action:focus-visible,
.toast-x:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
.toast-x {
  background: none; border: none; color: inherit; font-family: inherit;
  opacity: .55; cursor: pointer; padding: 0 2px; display: flex; align-items: center;
  border-radius: var(--radius-xs);
}
.toast-x:hover { opacity: 1; }
.toast-move, .toast-enter-active, .toast-leave-active { transition: all var(--dur) var(--ease-out-soft); }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(-8px); }
.toast-leave-active { position: absolute; }
@media (prefers-reduced-motion: reduce) {
  .toast-move, .toast-enter-active, .toast-leave-active { transition: none; }
}
</style>
