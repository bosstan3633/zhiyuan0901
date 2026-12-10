<script setup lang="ts">
import { useOverlayTarget } from '@/shared/utils/overlayHost'
// R113-N5：Teleport 目标动态化——金字塔真全屏期间浮层挂进全屏元素（否则不可见）
const overlayTarget = useOverlayTarget()
/**
 * B5：统一右键菜单（fixed 定位，Esc/点击空白关闭）
 * 用法：<ContextMenu :state="menu" :items="items" @close="menu=null" />
 * items: { label, icon?, danger?, cb }[]
 *
 * ★V4.10.0（交互杠杆 3 · 统一 overlay 栈与焦点）：Esc 只关本层，不再向下穿透。
 *   原实现 `if (e.key === 'Escape') emit('close')` 一无 stopPropagation、二无上层让位：
 *   本层与 Drawer / Modal / 确认框都挂 document 捕获监听，一次 Esc 会把**所有已注册监听**各跑一遍
 *   ⇒ 菜单与它下面那层同归于尽（规划实测「一次关两层」）。
 *   两处缺一不可（浏览器实测，见 docs/交付说明 V4.10.0）：
 *   ① `stopImmediatePropagation()` —— 挡掉同一 document 节点上**其余**监听。★不能用 stopPropagation：
 *      W11-18 / R166-8 已在本仓证明它「只能挡住别的节点、挡不住 document 同节点更早注册的监听」。
 *   ② 上层让位 —— 本层注册时序晚于早已挂载的宿主（如 App.vue 的 page-level Esc），
 *      ①对「更早注册」的监听无效，只能由对方主动 return，故这里查 DOM 判断自己是否仍是最上层。
 */
import { onMounted, onUnmounted } from 'vue'
import Icon from './Icon.vue'

const props = defineProps<{ state: { open: boolean; x: number; y: number }; items: { label: string; icon?: string; danger?: boolean; cb: () => void }[] }>()
const emit = defineEmits<{ close: [] }>()

function run(i: number) {
  props.items[i]?.cb()
  emit('close')
}
/**
 * 比本层更高的浮层（z 序）是否在场 —— 在场则 Esc 归它们，本层让位。
 * 判据用「DOM 在场」而非组件状态：下面这几类都是 v-if 条件渲染，节点存在即等于打开，
 * 不需要再各自暴露一个 open 状态。
 * ★只列 z 序**严格高于** --z-context(800) 的层：picker 900 / media 2900 / media-top 3000。
 *   ★图标选择器 `.icon-pick-mask` 不在此列 —— 它走 --z-popover(690)，**比本层低**
 *   （workspace.css:222 实测），右键菜单开在它上面时 Esc 必须先关菜单；
 *   抽屉与弹窗（200/300）同理比本层低。
 */
function higherOverlayPresent(): boolean {
  return !!document.querySelector(
    '.tp-mask, .cp-mask, .ab-pop, .ap-viewer'
  )
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !props.state.open) return
  // 菜单未开时本监听仍常驻（4 个宿主都是常驻挂载），不得替别的层吞 Esc。
  if (higherOverlayPresent()) return
  e.preventDefault()
  e.stopImmediatePropagation()
  emit('close')
}
onMounted(() => document.addEventListener('keydown', onKey, true))
onUnmounted(() => document.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport :to="overlayTarget">
    <div v-if="state.open" class="ctx-mask" @click="emit('close')" @contextmenu.prevent="emit('close')" />
    <div v-if="state.open" class="ctx-menu-box" role="menu" :style="{ left: state.x + 'px', top: state.y + 'px' }">
      <button v-for="(it, i) in items" :key="it.label" type="button" role="menuitem" class="cx-item" :class="{ danger: it.danger }"
        @click.stop="run(i)">
        <Icon v-if="it.icon" :name="it.icon" :size="13" />{{ it.label }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.ctx-mask { position: fixed; inset: 0; z-index: var(--z-context); }
.ctx-menu-box { position: fixed; z-index: calc(var(--z-context) + 1); min-width: 168px; background: var(--work-surface-panel); border: 1px solid var(--work-border-strong); border-radius: var(--work-card-radius); box-shadow: var(--shadow-lg); padding: var(--sp-1); animation: cxin var(--dur-fast) ease; }
@keyframes cxin { from { opacity: 0; transform: scale(.97); } to { opacity: 1; transform: none; } }
.cx-item { width: 100%; min-height: 32px; display: flex; align-items: center; gap: var(--work-inline-gap); padding: var(--sp-2) var(--sp-3); border: none; background: transparent; border-radius: var(--work-control-radius); font-size: var(--fs-work-sub); color: var(--text-2); cursor: pointer; font-family: inherit; text-align: left; transition: background var(--dur-fast), color var(--dur-fast); }
.cx-item:hover { background: var(--work-surface-interactive); color: var(--text); }
.cx-item:focus-visible { outline: var(--focus-ring); outline-offset: -1px; background: var(--work-surface-interactive); color: var(--text); }
.cx-item:disabled { opacity: var(--opacity-disabled); cursor: not-allowed; }
.cx-item.danger { color: var(--danger); }
.cx-item.danger:hover, .cx-item.danger:focus-visible { background: var(--tag-danger-bg); color: var(--tag-danger-text); }
@media (prefers-reduced-motion: reduce) {
  .ctx-menu-box { animation: none; }
}
</style>
