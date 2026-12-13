<script setup lang="ts">
/**
 * V5.4.0：自定义时间段资源全量与注意力分析面板
 * 支持快捷预设（近7天/近30天/本月/本季度）+ 自定义起止日期，先呈现确定性硬统计与「一次未用」清单，
 * 再由 AI 深度洞察用户注意力分配、只存不用盲区与方向对齐度。
 */
import { computed, ref } from 'vue'
import type { ResourceCard } from '@/shared/models'
import { showToast } from '@/shared/components/toast'
import { downloadText } from '@/shared/utils/download'
import { aiReady, loadAiConfig } from '@/shared/ai/config'
import {
  computePeriodStats,
  periodReportToMarkdown,
  runPeriodAiAnalysis,
} from '@/shared/ai/resourceAnalytics'

const props = defineProps<{
  liveResources: ResourceCard[]
  curatedIds: Set<string>
}>()

const emit = defineEmits<{
  'open-card': [card: ResourceCard]
}>()

function fmtDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const today = fmtDay(new Date())
const thirtyDaysAgo = fmtDay(new Date(Date.now() - 29 * 86400000))

const startDay = ref(thirtyDaysAgo)
const endDay = ref(today)
const activePreset = ref<'7d' | '30d' | 'month' | 'quarter' | 'custom'>('30d')
const activeTab = ref<'categories' | 'unused' | 'topUsed' | 'ai'>('categories')

const aiLoading = ref(false)
const aiReport = ref('')
const aiError = ref('')

function applyPreset(preset: '7d' | '30d' | 'month' | 'quarter') {
  activePreset.value = preset
  const now = new Date()
  endDay.value = fmtDay(now)
  if (preset === '7d') {
    startDay.value = fmtDay(new Date(now.getTime() - 6 * 86400000))
  } else if (preset === '30d') {
    startDay.value = fmtDay(new Date(now.getTime() - 29 * 86400000))
  } else if (preset === 'month') {
    startDay.value = fmtDay(new Date(now.getFullYear(), now.getMonth(), 1))
  } else {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3
    startDay.value = fmtDay(new Date(now.getFullYear(), qStartMonth, 1))
  }
  aiReport.value = ''
  aiError.value = ''
}

function onCustomDateChange() {
  activePreset.value = 'custom'
  aiReport.value = ''
  aiError.value = ''
}

const stats = computed(() =>
  computePeriodStats(props.liveResources, props.curatedIds, startDay.value, endDay.value),
)

async function runAiInsight() {
  aiLoading.value = true
  aiError.value = ''
  activeTab.value = 'ai'
  try {
    await loadAiConfig()
    if (!aiReady.value) {
      aiError.value = '请先在「设置中心 → 判断依据与 AI 引擎」配置可用模型，再发起注意力分配洞察。'
      return
    }
    aiReport.value = await runPeriodAiAnalysis(stats.value)
  } catch (e: unknown) {
    aiError.value = e instanceof Error ? e.message : String(e || 'AI 分析失败')
  } finally {
    aiLoading.value = false
  }
}

function copyMd() {
  const md = periodReportToMarkdown(stats.value, aiReport.value)
  navigator.clipboard?.writeText(md).then(
    () => showToast('时间段资源分析报告已复制为 Markdown'),
    () => showToast('复制失败，请检查剪贴板权限'),
  )
}

function exportMd() {
  const md = periodReportToMarkdown(stats.value, aiReport.value)
  downloadText(`资源时间段分析_${stats.value.startDay}_${stats.value.endDay}.md`, md, 'md')
}
</script>

<template>
  <section class="pa-card" aria-label="自定义时间段资源全量与注意力分析">
    <div class="pa-head">
      <div class="pa-title-group">
        <h3 class="pa-title">自定义时间段资源全量与注意力分析</h3>
        <span class="pa-sub">选定任意时间段，看清采集了多少、分类如何、哪些一次未用，以及真实注意力分配</span>
      </div>
      <div class="pa-head-ops">
        <button type="button" class="pa-btn" @click="copyMd">复制 MD</button>
        <button type="button" class="pa-btn" @click="exportMd">导出 .md</button>
        <button type="button" class="pa-btn primary" :disabled="aiLoading || !stats.totalCount" @click="runAiInsight">
          {{ aiLoading ? 'AI 洞察中…' : (aiReport ? '↻ 重跑注意力洞察' : '✦ AI 注意力分配洞察') }}
        </button>
      </div>
    </div>

    <div class="pa-range-bar">
      <div class="pa-presets">
        <button type="button" class="pa-chip" :class="{ active: activePreset === '7d' }" @click="applyPreset('7d')">近 7 天</button>
        <button type="button" class="pa-chip" :class="{ active: activePreset === '30d' }" @click="applyPreset('30d')">近 30 天</button>
        <button type="button" class="pa-chip" :class="{ active: activePreset === 'month' }" @click="applyPreset('month')">本月</button>
        <button type="button" class="pa-chip" :class="{ active: activePreset === 'quarter' }" @click="applyPreset('quarter')">本季度</button>
      </div>
      <div class="pa-date-inputs">
        <input v-model="startDay" type="date" class="pa-date" aria-label="开始日期" @change="onCustomDateChange" />
        <span class="pa-sep">至</span>
        <input v-model="endDay" type="date" class="pa-date" aria-label="结束日期" @change="onCustomDateChange" />
      </div>
    </div>

    <!-- 4 格确定性硬统计 -->
    <div class="pa-kpis">
      <div class="pa-kpi">
        <strong>{{ stats.totalCount }}</strong>
        <span>新采集资源（赋能 {{ stats.enrichRate }}% · 打标 {{ stats.taggedRate }}%）</span>
      </div>
      <div class="pa-kpi">
        <strong>{{ stats.usedCount }}</strong>
        <span>实际用过（累计调出 {{ stats.totalCalls }} 次）</span>
      </div>
      <div class="pa-kpi warn">
        <strong>{{ stats.unusedCount }}</strong>
        <span>一次也没用过（占 {{ stats.unusedRate }}%）</span>
      </div>
      <div class="pa-kpi">
        <strong>{{ stats.curatedCount }}</strong>
        <span>已转入策展台（转化率 {{ stats.curatedRate }}%）</span>
      </div>
    </div>

    <!-- 分区视图 -->
    <div class="pa-tabs">
      <button type="button" class="pa-tab" :class="{ active: activeTab === 'categories' }" @click="activeTab = 'categories'">
        分类与使用对比（{{ stats.topCategories.length }}）
      </button>
      <button type="button" class="pa-tab" :class="{ active: activeTab === 'unused' }" @click="activeTab = 'unused'">
        一次未用清单（{{ stats.unusedCount }}）
      </button>
      <button type="button" class="pa-tab" :class="{ active: activeTab === 'topUsed' }" @click="activeTab = 'topUsed'">
        高频真用 Top（{{ stats.topUsedCards.length }}）
      </button>
      <button type="button" class="pa-tab" :class="{ active: activeTab === 'ai' }" @click="activeTab = 'ai'">
        ✦ AI 注意力洞察
      </button>
    </div>

    <div class="pa-panel">
      <template v-if="activeTab === 'categories'">
        <div v-if="stats.topCategories.length" class="pa-cat-list">
          <div v-for="c in stats.topCategories" :key="c.name" class="pa-cat-row">
            <div class="pa-cat-top">
              <span class="pa-cat-name">{{ c.name }}</span>
              <span class="pa-cat-meta">
                共 {{ c.count }} 张（{{ c.pct }}%）· 已用 {{ c.usedCount }} · 一次未用 {{ c.unusedCount }}
              </span>
            </div>
            <div class="pa-cat-bar">
              <div class="pa-cat-fill" :style="{ width: Math.max(4, c.pct) + '%' }" />
            </div>
          </div>
        </div>
        <div v-else class="pa-empty">该时间段内暂无采集记录。</div>
      </template>

      <template v-else-if="activeTab === 'unused'">
        <div v-if="stats.unusedCards.length" class="pa-list">
          <button
            v-for="r in stats.unusedCards.slice(0, 40)"
            :key="r.id"
            type="button"
            class="pa-item-row"
            @click="emit('open-card', r)"
          >
            <div class="pa-item-main">
              <span class="pa-item-title">{{ r.title }}</span>
              <span class="pa-item-sub">{{ (r.tags || []).slice(0, 3).map(t => `#${t}`).join(' ') || '未打标' }}</span>
            </div>
            <span class="pa-item-badge">0 次调出</span>
          </button>
        </div>
        <div v-else class="pa-empty">该时间段内采集的资源全部已被调用过。</div>
      </template>

      <template v-else-if="activeTab === 'topUsed'">
        <div v-if="stats.topUsedCards.length" class="pa-list">
          <button
            v-for="(r, idx) in stats.topUsedCards"
            :key="r.id"
            type="button"
            class="pa-item-row"
            @click="emit('open-card', r)"
          >
            <div class="pa-item-main">
              <span class="pa-item-title">{{ idx + 1 }}. {{ r.title }}</span>
              <span class="pa-item-sub">{{ (r.tags || []).slice(0, 3).map(t => `#${t}`).join(' ') || '未打标' }}</span>
            </div>
            <span class="pa-item-meta">调出 {{ r.callCount || 0 }} 次</span>
          </button>
        </div>
        <div v-else class="pa-empty">该时间段内采集的资源尚无调出记录。</div>
      </template>

      <template v-else>
        <div v-if="aiLoading" class="pa-empty">正在基于 {{ stats.startDay }} ~ {{ stats.endDay }} 的 {{ stats.totalCount }} 张资源卡生成注意力分配洞察…</div>
        <div v-else-if="aiError" class="pa-error">{{ aiError }}</div>
        <div v-else-if="aiReport" class="pa-ai-report">{{ aiReport }}</div>
        <div v-else class="pa-empty">
          点击右上角「✦ AI 注意力分配洞察」，基于该时间段全量数据剖析你的注意力重心、“只存不用”盲区及与个人判断依据的对齐度。
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.pa-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pa-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pa-title-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pa-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
.pa-sub {
  font-size: 12.5px;
  color: var(--text-3);
}
.pa-head-ops {
  display: inline-flex;
  gap: 8px;
  flex-wrap: wrap;
}
.pa-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
}
.pa-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
}
.pa-btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
  font-weight: 600;
}
.pa-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.pa-range-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.pa-presets {
  display: inline-flex;
  gap: 6px;
}
.pa-chip {
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
}
.pa-chip.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 36%, transparent);
  font-weight: 600;
}
.pa-date-inputs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pa-date {
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-size: 12px;
}
.pa-sep {
  font-size: 12px;
  color: var(--text-3);
}
.pa-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.pa-kpi {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pa-kpi strong {
  font-size: 20px;
  font-weight: 700;
  color: var(--text);
}
.pa-kpi.warn strong {
  color: var(--accent-ink);
}
.pa-kpi span {
  font-size: 12px;
  color: var(--text-3);
}
.pa-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.pa-tab {
  height: 29px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
}
.pa-tab.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 36%, transparent);
  font-weight: 600;
}
.pa-panel {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  max-height: 320px;
  overflow-y: auto;
}
.pa-cat-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pa-cat-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pa-cat-top {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
}
.pa-cat-name {
  font-weight: 600;
  color: var(--text);
}
.pa-cat-meta {
  color: var(--text-3);
  font-size: 12px;
}
.pa-cat-bar {
  height: 7px;
  background: var(--surface);
  border-radius: 999px;
  overflow: hidden;
}
.pa-cat-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 999px;
}
.pa-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pa-item-row {
  width: 100%;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}
.pa-item-row:hover {
  border-color: var(--accent);
}
.pa-item-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pa-item-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pa-item-sub {
  font-size: 11.5px;
  color: var(--text-3);
}
.pa-item-badge {
  font-size: 11.5px;
  color: var(--accent-ink);
  background: var(--accent-light);
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.pa-item-meta {
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
}
.pa-ai-report {
  white-space: pre-wrap;
  font-size: 13px;
  line-height: 1.72;
  color: var(--text);
}
.pa-error {
  font-size: 13px;
  color: var(--danger);
}
.pa-empty {
  text-align: center;
  padding: 22px 8px;
  font-size: 13px;
  color: var(--text-3);
}
@media (max-width: 960px) {
  .pa-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
