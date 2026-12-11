<script setup lang="ts">
defineProps<{
  value: number
  min: number
  max: number
  dragging?: boolean
  label?: string
}>()

const emit = defineEmits<{
  start: [event: PointerEvent]
  reset: []
  keydown: [event: KeyboardEvent]
}>()
</script>

<template>
  <div
    class="zy-rail-resizer"
    :class="{ dragging }"
    role="separator"
    aria-orientation="vertical"
    :aria-label="label || '拖拽调整左侧栏宽度，双击恢复默认宽度'"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="value"
    tabindex="0"
    title="拖拽调整左侧宽度 · 双击恢复默认 · 左右方向键微调"
    @pointerdown="emit('start', $event)"
    @dblclick.prevent="emit('reset')"
    @keydown="emit('keydown', $event)"
  >
    <span class="zy-rail-resizer-line" aria-hidden="true" />
    <span class="zy-rail-resizer-grip" aria-hidden="true">
      <i /><i /><i />
    </span>
  </div>
</template>

<style scoped>
.zy-rail-resizer {
  position: relative;
  width: 8px;
  flex: none;
  align-self: stretch;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: center;
  outline: none;
}

.zy-rail-resizer-line {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  transform: translateX(-50%);
  background: transparent;
  transition: width var(--dur-fast), background-color var(--dur-fast);
}

.zy-rail-resizer:hover .zy-rail-resizer-line,
.zy-rail-resizer:focus-visible .zy-rail-resizer-line,
.zy-rail-resizer.dragging .zy-rail-resizer-line {
  width: 3px;
  background: var(--accent);
}

.zy-rail-resizer-grip {
  position: sticky;
  top: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 5px 2px;
  border-radius: var(--radius-full);
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  opacity: 0;
  transform: scale(0.92);
  pointer-events: none;
  transition: opacity var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}

.zy-rail-resizer-grip i {
  width: 2.5px;
  height: 2.5px;
  border-radius: 50%;
  background: var(--text-3);
}

.zy-rail-resizer:hover .zy-rail-resizer-grip,
.zy-rail-resizer:focus-visible .zy-rail-resizer-grip,
.zy-rail-resizer.dragging .zy-rail-resizer-grip {
  opacity: 1;
  transform: scale(1);
  border-color: var(--accent);
}

.zy-rail-resizer:hover .zy-rail-resizer-grip i,
.zy-rail-resizer.dragging .zy-rail-resizer-grip i {
  background: var(--accent);
}

.zy-rail-resizer:focus-visible {
  box-shadow: var(--focus-ring);
  border-radius: 4px;
}

:global(body.zy-rail-resizing),
:global(body.zy-rail-resizing *) {
  cursor: col-resize !important;
  user-select: none !important;
}
</style>
