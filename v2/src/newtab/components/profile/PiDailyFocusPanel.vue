<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import { focusDayUsage, focusWeekRows, focusWindowSummary } from '@/shared/analytics/focusUsage'
import type { CardAnalysisModel } from '@/newtab/views/useCardAnalysis'

export type FocusDrillKey = 'today' | 'rate' | 'days' | 'cards' | 'planned' | 'done' | `day:${string}`

const props = defineProps<{
  analysis: CardAnalysisModel
}>()

const emit = defineEmits<{
  (e: 'drill', key: FocusDrillKey): void
}>()

const focus30 = computed(() => focusWindowSummary(props.analysis.focus, Date.now(), 30))
const todayFocus = computed(() => focusDayUsage(props.analysis.focus, new Date().toLocaleDateString('sv-SE')))
const week = computed(() => focusWeekRows(props.analysis.focus, Date.now(), 7))
const completionRate = computed(() =>
  focus30.value.planned ? Math.round(focus30.value.done / focus30.value.planned * 100) : 0)
const todayKey = new Date().toLocaleDateString('sv-SE')
</script>

<template>
  <section class="pi-mod pi-focus-panel" aria-label="今日三件事推进节律">
    <div class="pi-focus-head">
      <div class="pi-focus-title-group">
        <span class="pi-focus-ico"><Icon name="compass" :size="13" /></span>
        <div>
          <h2>今日三件事推进节律</h2>
          <p>只读任务与选题的真实 active slots；同卡同日一次，隐藏展示仍计入历史。</p>
        </div>
      </div>
      <button type="button" class="pi-focus-pill clickable" title="点击查看今日三件事明细" @click="emit('drill', 'today')">
        今日完成 {{ todayFocus.done }} / {{ todayFocus.planned }}
      </button>
    </div>

    <div class="pi-focus-grid">
      <button
        type="button"
        class="pi-focus-ring-box clickable"
        :style="{ '--focus-rate': completionRate + '%' }"
        title="点击查看近 30 天三件事完成明细"
        @click="emit('drill', 'rate')"
      >
        <div class="pi-focus-ring">
          <div class="pi-focus-ring-in"><strong>{{ completionRate }}</strong><small>%</small></div>
        </div>
        <div class="pi-focus-ring-copy">
          <b>近 30 天完成率</b>
          <span>{{ focus30.done }} 完成 / {{ focus30.planned }} 安排</span>
        </div>
      </button>

      <div class="pi-focus-facts">
        <button type="button" class="pi-focus-fact clickable" title="点击查看近 30 天安排日清单" @click="emit('drill', 'days')">
          <strong>{{ focus30.activeDays }}</strong><span>安排日</span><small>近 30 天</small>
        </button>
        <button type="button" class="pi-focus-fact clickable" title="点击查看近 30 天进入三件事的卡片" @click="emit('drill', 'cards')">
          <strong>{{ focus30.cards }}</strong><span>进入卡片</span><small>去重后</small>
        </button>
        <button type="button" class="pi-focus-fact clickable" title="点击查看近 30 天全部落位槽次记录" @click="emit('drill', 'planned')">
          <strong>{{ focus30.planned }}</strong><span>落位槽次</span><small>真实历史</small>
        </button>
        <button type="button" class="pi-focus-fact clickable" title="点击查看近 30 天已完成槽次记录" @click="emit('drill', 'done')">
          <strong>{{ focus30.done }}</strong><span>完成槽次</span><small>已勾选</small>
        </button>
      </div>

      <div class="pi-focus-trend" aria-label="近七天三件事完成节奏">
        <div class="pi-focus-trend-head">
          <b>近 7 日完成节奏</b>
          <span>点击单日柱下钻明细</span>
        </div>
        <div class="pi-focus-bars">
          <button
            v-for="day in week"
            :key="day.date"
            type="button"
            class="pi-focus-col clickable"
            :class="{ today: day.date === todayKey }"
            :title="`${day.date} · 完成 ${day.done}/${day.planned} · 点击查看当日明细`"
            @click="emit('drill', `day:${day.date}`)"
          >
            <span class="pi-focus-bar"><i :style="{ height: (day.planned ? Math.max(8, day.pct) : 4) + '%' }" /></span>
            <small>{{ day.label }}</small>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pi-focus-panel {
  border: 1px solid var(--border);
  border-radius: var(--work-panel-radius, var(--radius-md));
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}
.pi-focus-head {
  padding: 13px 18px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pi-focus-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pi-focus-ico {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--accent-light);
  color: var(--accent-ink);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.pi-focus-title-group h2 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.015em;
}
.pi-focus-title-group p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-3);
}
.pi-focus-pill {
  padding: 4px 11px;
  border-radius: var(--radius-full);
  border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background-color var(--dur-fast), color var(--dur-fast), border-color var(--dur-fast);
}
.pi-focus-pill:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
.pi-focus-pill:focus-visible,
.pi-focus-ring-box:focus-visible,
.pi-focus-fact:focus-visible,
.pi-focus-col:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.pi-focus-grid {
  padding: 16px 18px;
  display: grid;
  grid-template-columns: 210px 1fr 270px;
  gap: 18px;
  align-items: center;
}
.pi-focus-ring-box {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 6px 8px;
  margin: -6px -8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--dur-fast), border-color var(--dur-fast);
}
.pi-focus-ring-box:hover {
  background: var(--surface-2);
  border-color: var(--border);
}
.pi-focus-ring {
  width: 70px;
  height: 70px;
  border-radius: 50%;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: conic-gradient(var(--accent) var(--focus-rate), var(--surface-3) 0);
}
.pi-focus-ring-in {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: var(--surface);
  display: flex;
  align-items: baseline;
  justify-content: center;
  padding-top: 16px;
}
.pi-focus-ring-in strong {
  font-size: 19px;
  font-weight: 800;
  line-height: 1;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.pi-focus-ring-in small { font-size: 11px; color: var(--text-3); }
.pi-focus-ring-copy { display: flex; flex-direction: column; gap: 3px; }
.pi-focus-ring-copy b { font-size: 13px; color: var(--text); }
.pi-focus-ring-copy span { font-size: 11.5px; color: var(--text-3); font-variant-numeric: tabular-nums; }

.pi-focus-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.pi-focus-fact {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: var(--surface-2);
  font: inherit;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
  transition: background-color var(--dur-fast), border-color var(--dur-fast);
}
.pi-focus-fact:hover {
  background: var(--accent-light);
  border-color: color-mix(in srgb, var(--accent) 28%, var(--border));
}
.pi-focus-fact:hover strong { color: var(--accent-ink); }
.pi-focus-fact strong {
  font-size: 20px;
  font-weight: 800;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.pi-focus-fact span { font-size: 12px; color: var(--text-2); font-weight: 600; }
.pi-focus-fact small { font-size: 11px; color: var(--text-3); }

.pi-focus-trend {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-left: 16px;
  border-left: 1px solid var(--border);
}
.pi-focus-trend-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}
.pi-focus-trend-head b { color: var(--text); }
.pi-focus-trend-head span { color: var(--text-3); font-size: 11px; }
.pi-focus-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  height: 74px;
  align-items: end;
}
.pi-focus-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
  padding: 2px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  cursor: pointer;
  transition: background-color var(--dur-fast);
}
.pi-focus-col:hover { background: var(--surface-2); }
.pi-focus-bar {
  width: 100%;
  height: 52px;
  border-radius: 5px 5px 2px 2px;
  background: var(--surface-2);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.pi-focus-bar i {
  display: block;
  width: 100%;
  background: var(--accent);
  border-radius: 5px 5px 2px 2px;
  transition: height var(--dur-fast);
}
.pi-focus-col.today .pi-focus-bar i { background: var(--success); }
.pi-focus-col small { font-size: 11px; color: var(--text-3); }
.pi-focus-col.today small { color: var(--accent-ink); font-weight: 700; }

@container profile-stage (max-width: 960px) {
  .pi-focus-grid { grid-template-columns: 1fr; gap: 14px; }
  .pi-focus-trend { padding-left: 0; border-left: none; border-top: 1px solid var(--border); padding-top: 12px; }
}
@container profile-stage (max-width: 560px) {
  .pi-focus-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 1080px) {
  .pi-focus-grid { grid-template-columns: 1fr; gap: 14px; }
  .pi-focus-trend { padding-left: 0; border-left: none; border-top: 1px solid var(--border); padding-top: 12px; }
}
@media (max-width: 640px) {
  .pi-focus-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
