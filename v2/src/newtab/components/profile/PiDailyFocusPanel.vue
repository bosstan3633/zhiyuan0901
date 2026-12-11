<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import { focusDayUsage, focusWeekRows, focusWindowSummary } from '@/shared/analytics/focusUsage'
import type { CardAnalysisModel } from '@/newtab/views/useCardAnalysis'

const props = defineProps<{
  analysis: CardAnalysisModel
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
      <span class="pi-focus-pill">今日完成 {{ todayFocus.done }} / {{ todayFocus.planned }}</span>
    </div>

    <div class="pi-focus-grid">
      <div class="pi-focus-ring-box" :style="{ '--focus-rate': completionRate + '%' }">
        <div class="pi-focus-ring">
          <div class="pi-focus-ring-in"><strong>{{ completionRate }}</strong><small>%</small></div>
        </div>
        <div class="pi-focus-ring-copy">
          <b>近 30 天完成率</b>
          <span>{{ focus30.done }} 完成 / {{ focus30.planned }} 安排</span>
        </div>
      </div>

      <div class="pi-focus-facts">
        <div class="pi-focus-fact"><strong>{{ focus30.activeDays }}</strong><span>安排日</span><small>近 30 天</small></div>
        <div class="pi-focus-fact"><strong>{{ focus30.cards }}</strong><span>进入卡片</span><small>去重后</small></div>
        <div class="pi-focus-fact"><strong>{{ focus30.planned }}</strong><span>落位槽次</span><small>真实历史</small></div>
        <div class="pi-focus-fact"><strong>{{ focus30.done }}</strong><span>完成槽次</span><small>已勾选</small></div>
      </div>

      <div class="pi-focus-trend" aria-label="近七天三件事完成节奏">
        <div class="pi-focus-trend-head">
          <b>近 7 日完成节奏</b>
          <span>柱高 = 完成率</span>
        </div>
        <div class="pi-focus-bars">
          <div
            v-for="day in week"
            :key="day.date"
            class="pi-focus-col"
            :class="{ today: day.date === todayKey }"
            :title="`${day.date} · 完成 ${day.done}/${day.planned}`"
          >
            <span class="pi-focus-bar"><i :style="{ height: (day.planned ? Math.max(8, day.pct) : 4) + '%' }" /></span>
            <small>{{ day.label }}</small>
          </div>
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
  padding: 3px 10px;
  border-radius: var(--radius-full);
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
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
  background: var(--surface-2);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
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
}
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

@media (max-width: 1080px) {
  .pi-focus-grid { grid-template-columns: 1fr; gap: 14px; }
  .pi-focus-trend { padding-left: 0; border-left: none; border-top: 1px solid var(--border); padding-top: 12px; }
}
@media (max-width: 640px) {
  .pi-focus-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
