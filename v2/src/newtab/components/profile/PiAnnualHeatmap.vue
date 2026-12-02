<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import type { DailyStats } from '@/shared/utils/dailyStats'
import { emptyDay, explainDayScore } from '@/shared/utils/dailyStats'
import type { CardEvent } from '@/shared/utils/eventLog'
import Heatmap from '@/newtab/components/dashboard/Heatmap.vue'
import { todayKey } from '@/shared/utils/reviewReport'

const props = defineProps<{
  stats: DailyStats
  year: number
  selDay: string | null
  events: CardEvent[]
  liveLink: number
}>()
const emit = defineEmits<{
  (e: 'update:year', y: number): void
  (e: 'update:selDay', d: string | null): void
  (e: 'open-battle', day: string): void
}>()
const today = ref(todayKey())
const popoverOpen = ref(false)
const triggerWrapRef = ref<HTMLElement | null>(null)
let dayTimer = 0

function onDocClick(e: MouseEvent): void {
  if (!popoverOpen.value) return
  const target = e.target as Node | null
  if (target && triggerWrapRef.value?.contains(target)) return
  popoverOpen.value = false
}

function onDocKey(e: KeyboardEvent): void {
  if (e.key === 'Escape' && popoverOpen.value) popoverOpen.value = false
}

onMounted(() => {
  dayTimer = window.setInterval(() => {
    const next = todayKey()
    if (next !== today.value) today.value = next
  }, 60_000)
  document.addEventListener('click', onDocClick, true)
  document.addEventListener('keydown', onDocKey, true)
})
onUnmounted(() => {
  window.clearInterval(dayTimer)
  document.removeEventListener('click', onDocClick, true)
  document.removeEventListener('keydown', onDocKey, true)
})

const todayRec = computed(() => props.stats.days[today.value] || emptyDay())
const todayScore = computed(() => explainDayScore(todayRec.value, props.events, today.value))
const todayYear = computed(() => Number(today.value.slice(0, 4)))
const viewingCurrentYear = computed(() => props.year === todayYear.value)
const scoreItems = computed(() => todayScore.value.items.filter(item => item.count > 0 || item.points !== 0))
const hasScoredItems = computed(() => scoreItems.value.some(item => item.points !== 0))
const scoreDetail = computed(() => scoreItems.value.map(item => {
  const head = item.count > 0 ? `${item.label} ${item.count} 次` : item.label
  return item.points !== 0 ? `${head} +${formatPoints(item.points)}` : head
}).join(' + '))
const zeroScoreActionCount = computed(() => todayScore.value.zeroScoreCount)
const scoreRuleText = computed(() => {
  if (!scoreItems.value.length) return '今天还没有计分动作。'
  if (!hasScoredItems.value) {
    return zeroScoreActionCount.value > 0
      ? `今天有 ${zeroScoreActionCount.value} 件动作，但都属于不计分动作（任务或好奇心回到待办 / 选题状态变更）。`
      : '今天有动作，但都属于不计分动作。'
  }
  return scoreDetail.value ? `${scoreDetail.value} = ${formatPoints(todayScore.value.total)} 分` : ''
})

function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function onHeatmapSel(day: string | null): void {
  emit('update:selDay', day)
  if (day) emit('open-battle', day)
}
</script>
<template>
  <section class="pi-mod pi-annual-heatmap" aria-label="每日卡片行动热力图">
    <div class="pi-mod-b pi-heat-body">
      <div class="pi-hmbox">
        <Heatmap :stats="stats" :year="year" :sel-day="selDay" :events="events" :live-link="liveLink"
          default-expanded :show-summary="false" :show-legend-note="false" :show-export="false" :show-toggle="false" :section-number="1"
          @update:year="emit('update:year', $event)" @update:sel-day="onHeatmapSel" />
      </div>

      <!-- V4.7.9（F2）：原占高 ~110px 的说明文本块收口为单枚紧凑图标按钮，点击展开今日热力分计算过程与规则。 -->
      <div ref="triggerWrapRef" class="pi-hm-info-anchor">
        <button
          type="button"
          class="pi-hm-info-trigger"
          :class="{ on: popoverOpen }"
          :aria-expanded="popoverOpen"
          aria-haspopup="dialog"
          aria-label="查看今日热力图得分与计分规则"
          :title="`今日 ${formatPoints(todayScore.total)} 分 · 点击查看计算过程与计分规则`"
          @click.stop="popoverOpen = !popoverOpen"
        >
          <Icon name="info" :size="13" />
          <span class="pi-hm-info-score">今日 <b>{{ formatPoints(todayScore.total) }}</b> 分 · {{ todayScore.levelName }}</span>
        </button>

        <div v-if="popoverOpen" class="pi-hm-popover" role="dialog" aria-label="今日得分计算说明">
          <header class="pi-hm-pop-head">
            <div class="pi-hm-today-main">
              <template v-if="viewingCurrentYear">
                <span>今日（截至现在）</span>
                <strong>{{ formatPoints(todayScore.total) }} 分</strong>
                <span>· {{ todayScore.levelName }}（{{ todayScore.levelRange }}）</span>
                <span class="pi-hm-today-arrow">→</span>
                <span>热力第 {{ todayScore.level + 1 }}/6 档</span>
              </template>
              <template v-else>
                <span>当前查看 {{ year }} 年；今日 {{ formatPoints(todayScore.total) }} 分（{{ todayYear }} 年）</span>
                <button type="button" class="pi-hm-today-link" @click="emit('update:year', todayYear); popoverOpen = false">回到今年</button>
              </template>
            </div>
            <button type="button" class="pi-hm-pop-close" aria-label="关闭说明" @click="popoverOpen = false">×</button>
          </header>

          <div class="pi-hm-today-detail">{{ scoreRuleText }}</div>
          <div class="pi-hm-today-note">
            同卡同类动作每日只计一次 · 采集后 24 小时内删除按 0.3 计 · 删除 / 取消 / 任务·好奇心回到待办 / 选题状态变更不加分 · 无每日封顶
          </div>

          <div class="pi-hm-rules">
            <div class="pi-hm-rules-title">计分规则</div>
            <div class="pi-hm-rules-grid">
              <span>采集：资源 1.0 / 好奇心 1.2 / 任务·选题 1.5</span>
              <span>调出任意卡：1.0 / 卡片修改：0.8 / 成果交付：3.0</span>
              <span>状态：好奇探索中 1.5 / 已求证 2.5 / 已搁置 0.5；任务进行中 1.5 / 已完成 3.0；选题状态 0</span>
              <span>今日三件事完成：2.5 / 任务↔资源关联：1.0</span>
              <span>删除、取消、恢复、清理：0；同卡同类每日只计一次；采集 24 小时内删除 ×0.3</span>
              <span>日分为各项加权和，保留 1 位小数；不设每日上限。按本机现有记录计算，历史快照仅保留总分。</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pi-annual-heatmap { overflow: visible; }
.pi-heat-body {
  position: relative;
  gap: 6px;
  height: 100%;
  padding: 10px 20px 12px;
}
.pi-hmbox {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.pi-hmbox :deep(.dz-sec) {
  height: 100%;
  display: flex;
  flex-direction: column;
  margin-bottom: 0;
}
.pi-hmbox :deep(.dz-sec-b) {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.pi-hmbox .dz-sec-h { padding: 2px 0 6px; }
.pi-hmbox .dz-sec-b { padding: 0; }
/* V4.8.5（用户 2026-12-01 修订）：12 个月保持单行连续，不拆两行；
   左卡宽度不足时由横向滚动条承接，日期格优先保可读性。 */
.pi-hmbox :deep(.dz-year-scroll) {
  padding-bottom: 8px;
  scrollbar-width: thin;
}
.pi-hmbox :deep(.dz-year-scroll::-webkit-scrollbar) {
  height: 8px;
}
.pi-hmbox :deep(.dz-year-scroll::-webkit-scrollbar-track) {
  border-radius: var(--radius-full);
  background: var(--surface-2);
}
.pi-hmbox :deep(.dz-year-scroll::-webkit-scrollbar-thumb) {
  border-radius: var(--radius-full);
  background: var(--border-strong);
}
.pi-hmbox :deep(.dz-year-scroll::-webkit-scrollbar-thumb:hover) {
  background: var(--text-4);
}
.pi-hmbox :deep(.dz-legend) {
  margin-top: 4px;
  gap: 8px;
  color: var(--text-4);
  font-size: var(--fs-micro);
}
.pi-hmbox :deep(.dz-legend .lvs) { gap: 8px; }
.pi-hmbox :deep(.dz-legend .sw),
.pi-hmbox :deep(.dz-legend .today-key::before) {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.pi-hmbox :deep(.dz-month-head) { gap: 5px; }

.pi-hm-info-anchor {
  position: absolute;
  right: 20px;
  bottom: 10px;
  z-index: 20;
}

.pi-hm-info-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  padding: 3px 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast), color var(--dur-fast);
}

.pi-hm-info-trigger:hover,
.pi-hm-info-trigger.on {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
}

.pi-hm-info-score b {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.pi-hm-info-trigger.on .pi-hm-info-score b,
.pi-hm-info-trigger:hover .pi-hm-info-score b {
  color: var(--accent-ink);
}

.pi-hm-popover {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  width: min(640px, calc(100vw - 48px));
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  z-index: var(--z-popover);
}

.pi-hm-pop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.pi-hm-pop-close {
  width: 24px;
  height: 24px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-3);
  font-size: 16px;
  cursor: pointer;
}

.pi-hm-pop-close:hover {
  background: var(--surface-3);
  color: var(--text);
}

.pi-hm-today-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  color: var(--text-2);
  font-size: var(--fs-caption);
}
.pi-hm-today-main strong {
  color: var(--text);
  font-size: var(--fs-sub);
  font-variant-numeric: tabular-nums;
}
.pi-hm-today-arrow { color: var(--text-4); }
.pi-hm-today-detail {
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.55;
  overflow-wrap: anywhere;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.pi-hm-today-note {
  color: var(--text-3);
  font-size: var(--fs-micro);
  line-height: 1.5;
}
.pi-hm-today-link {
  padding: 1px 4px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
  background: none;
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-tiny);
  cursor: pointer;
}
.pi-hm-today-link:hover { border-color: var(--accent); }
.pi-hm-rules {
  padding-top: 8px;
  border-top: 1px dashed var(--border);
  color: var(--text-3);
  font-size: var(--fs-tiny);
}
.pi-hm-rules-title {
  color: var(--text-2);
  font-size: var(--fs-micro);
  font-weight: 700;
  margin-bottom: 4px;
}
.pi-hm-rules-grid {
  display: grid;
  gap: 4px 16px;
  color: var(--text-4);
  font-size: var(--fs-micro);
  line-height: 1.55;
}
@media (min-width: 720px) {
  .pi-hm-rules-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .pi-hm-info-anchor {
    position: static;
    display: flex;
    justify-content: flex-end;
  }
  .pi-hm-popover {
    right: 0;
    left: auto;
  }
}
</style>
