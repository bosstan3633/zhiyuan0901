<script setup lang="ts">
/**
 * V4.9.0 · AI 洞察卡池面板（第五类池卡）。
 * V4.15.3 · 视觉与对齐重构：
 *   - 精简顶栏与控制区层级，统一 16px 左对齐基线
 *   - 模块化洞察卡片：顶部语义色轨 + 类型/范围胶囊 + 衬底核心结论块 + 底部取证/操作轨
 *   - 自适应宽卡网格（1–2 张卡饱满不孤零，多卡自动排布）
 */
import { computed, ref, shallowRef } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import Drawer from '@/shared/components/Drawer.vue'
import InsightPanorama from '@/newtab/components/insight/InsightPanorama.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import { AiDrawer } from '@/newtab/components/lazyAiDrawer'
import { showToast } from '@/shared/components/toast'
import { pushUndo } from '@/shared/utils/undo'
import { downloadText, stampDay } from '@/shared/utils/download'
import { insightShareHtml } from '@/shared/utils/exportView'
import { useAppStore } from '../../stores/app'
import type { AiJob } from '@/shared/ai/job'
import type { AiInsightCard } from '@/shared/models'
import { resolveInsightSummary } from '@/shared/utils/insightPanorama'

const store = useAppStore()
const search = ref('')
const typeFilter = ref<AiInsightCard['reportType'] | 'all'>('all')
const viewMode = ref<'card' | 'list' | 'timeline'>('card')
const detailId = ref('')
const weeklyJob = shallowRef<AiJob | null>(null)
const weeklyBusy = ref(false)

const REPORT_TYPE_LABEL: Record<AiInsightCard['reportType'], string> = {
  'resource-weekly': '资源周报',
  'profile-insight': '画像洞察',
  'project-diagnose': '项目诊断',
  'daily-battle': '每日战报',
}

const VIEWS: { id: 'card' | 'list' | 'timeline'; label: string }[] = [
  { id: 'card', label: '卡片' },
  { id: 'list', label: '列表' },
  { id: 'timeline', label: '时间线' },
]

const live = computed<AiInsightCard[]>(() =>
  (store.data?.aiInsights || [])
    .filter(card => !card.deletedAt)
    .slice()
    .sort((a, b) => (b.generatedAt || b.createdAt || 0) - (a.generatedAt || a.createdAt || 0)))

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return live.value
    .filter(card => typeFilter.value === 'all' || card.reportType === typeFilter.value)
    .filter(card => !query
      || card.title.toLowerCase().includes(query)
      || (card.summary || '').toLowerCase().includes(query)
      || (card.tags || []).some(tag => tag.toLowerCase().includes(query)))
})

const counts = computed(() => {
  const out: Record<string, number> = { all: live.value.length }
  for (const card of live.value) out[card.reportType] = (out[card.reportType] || 0) + 1
  return out
})

const typeFilters = computed<{ id: AiInsightCard['reportType'] | 'all'; label: string; count: number }[]>(() => [
  { id: 'all', label: '全部', count: counts.value.all || 0 },
  ...(Object.entries(REPORT_TYPE_LABEL) as [AiInsightCard['reportType'], string][]).map(([key, label]) => ({
    id: key, label, count: counts.value[key] || 0,
  })),
])

const detailCard = computed(() =>
  (store.data?.aiInsights || []).find(row => row.id === detailId.value && !row.deletedAt) || null)

function fmtDay(ts?: number): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function dayKey(ts?: number): string {
  const at = Number(ts) || 0
  if (!at) return '—'
  const date = new Date(at)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dayLabel(day: string): string {
  const now = Date.now()
  const today = dayKey(now)
  const yesterday = dayKey(now - 86400000)
  if (day === today) return '今天'
  if (day === yesterday) return '昨天'
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return `${m} 月 ${d} 日`
}

function briefOf(card: AiInsightCard): string {
  const text = resolveInsightSummary(card)
  return text || '（本次未给出结论）'
}

const timelineGroups = computed(() => {
  const map = new Map<string, AiInsightCard[]>()
  for (const card of filtered.value) {
    const day = dayKey(card.generatedAt || card.createdAt)
    const rows = map.get(day) || []
    rows.push(card)
    map.set(day, rows)
  }
  return [...map.entries()].sort(([a], [b]) => b.localeCompare(a))
})

function openCard(card: AiInsightCard): void {
  detailId.value = card.id
}

async function generateWeekly(): Promise<void> {
  if (weeklyBusy.value) return
  weeklyBusy.value = true
  try {
    const cfg = await import('@/shared/ai/config')
    await cfg.loadAiConfig()
    if (!cfg.aiReady.value) {
      showToast('请先在 设置 → AI 助手 完成接入（地址 / Key / 模型）')
      return
    }
    const { buildResourceWeeklyJob } = await import('@/shared/ai/resourceWeekly')
    weeklyJob.value = buildResourceWeeklyJob({
      d: store.data!,
      persist: () => store.persist(),
    })
  } catch (error) {
    showToast(`资源周报启动失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    weeklyBusy.value = false
  }
}

function downloadCard(card: AiInsightCard): void {
  const type = REPORT_TYPE_LABEL[card.reportType]
  const cov = card.coverage?.expected
    ? `取证 ${card.coverage.read}/${card.coverage.expected}`
      + (card.coverage.partial ? ` · 仅标题 ${card.coverage.partial}` : '')
      + (card.coverage.failed ? ` · 失败 ${card.coverage.failed}` : '')
    : `模板 v${card.templateVersion}`
  const html = insightShareHtml({
    title: card.title,
    typeLabel: type,
    scope: card.scopeLabel || '未记录分析范围',
    generated: fmtDay(card.generatedAt || card.createdAt),
    summary: String(card.summary || '').trim() || '（本次未给出结论）',
    sections: (card.sections || []).map(s => ({ title: s.title, body: s.body })),
    sources: (card.sources || []).map(s => ({
      title: s.title,
      url: s.url,
      status: s.status === 'ok' ? '已读原文' : s.status === 'partial' ? '仅标题' : '抓取失败',
    })),
    coverage: cov,
    templateVersion: card.templateVersion,
    userNote: card.userNote,
  })
  const safeTitle = card.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '洞察'
  downloadText(`知源洞察_${type}_${safeTitle}_${stampDay()}.html`, html, 'html')
  showToast(`已下载「${card.title.slice(0, 18)}」的 HTML`)
}

function removeCard(card: AiInsightCard): void {
  const list = store.data?.aiInsights
  if (!list) return
  const i = list.findIndex(row => row.id === card.id)
  if (i < 0) return
  const at = Date.now()
  list[i] = { ...list[i], deletedAt: at }
  store.persist()
  detailId.value = ''
  pushUndo(`撤销删除洞察卡「${card.title.slice(0, 12)}」`, () => {
    const j = list.findIndex(row => row.id === card.id)
    if (j < 0) return
    list[j] = { ...list[j], deletedAt: undefined }
    store.persist()
  })
  showToast(`已移入回收站「${card.title.slice(0, 18)}」（Ctrl/Cmd+Z 可撤销）`)
}
</script>

<template>
  <section class="ai-insight-panel" aria-label="AI 洞察卡池">
    <!-- 一体化控制栏：左对齐筛选与检索，右对齐视图切换与生成入口 -->
    <header class="aip-toolbar">
      <div class="aip-toolbar-left">
        <label class="aip-search">
          <Icon name="search" :size="13" />
          <input v-model="search" type="search" placeholder="搜索洞察标题 / 核心结论…" aria-label="过滤 AI 洞察卡">
        </label>
        <div class="aip-filter-pills" role="tablist" aria-label="按洞察类型筛选">
          <button
            v-for="item in typeFilters"
            :key="item.id"
            type="button"
            role="tab"
            :aria-selected="typeFilter === item.id"
            class="aip-pill"
            :class="{ on: typeFilter === item.id }"
            @click="typeFilter = item.id"
          >
            <span>{{ item.label }}</span>
            <em>{{ item.count }}</em>
          </button>
        </div>
      </div>

      <div class="aip-toolbar-right">
        <div class="aip-view-seg" role="group" aria-label="AI 洞察视图">
          <button
            v-for="v in VIEWS"
            :key="v.id"
            type="button"
            :class="{ on: viewMode === v.id }"
            :aria-pressed="viewMode === v.id"
            @click="viewMode = v.id"
          >{{ v.label }}</button>
        </div>
        <button class="aip-weekly" type="button" :disabled="weeklyBusy" @click="generateWeekly">
          <AiEntryButton variant="inline" label="生成本周资源周报" :spin="weeklyBusy" />
        </button>
      </div>
    </header>

    <EmptyState v-if="!filtered.length"
      size="section"
      title="还没有 AI 洞察卡"
      hint="在画像洞察、时间轴或项目诊断里点「AI 洞察」，或点击右上角生成本周资源周报，生成后会自动归档到这里。" />

    <!-- 模块化卡片视图：1–2 张卡采用宽幅阅读布局，多卡自动多列 -->
    <div v-else-if="viewMode === 'card'" class="aip-grid" :class="{ 'is-single': filtered.length === 1 }">
      <article v-for="card in filtered" :key="card.id" class="aip-card" :class="`type-${card.reportType}`">
        <button type="button" class="aip-card-main" @click="openCard(card)">
          <span class="aip-card-top">
            <span class="aip-type" :class="`type-${card.reportType}`">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
            <span class="aip-card-scope">{{ card.scopeLabel || '未记录分析范围' }}</span>
            <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
          </span>
          <b class="aip-card-title">{{ card.title }}</b>
          <div class="aip-conclusion-box">
            <span class="aip-conclusion-k">核心结论</span>
            <p class="aip-card-brief">{{ briefOf(card) }}</p>
          </div>
        </button>
        <footer class="aip-card-foot">
          <span v-if="card.coverage?.expected" class="aip-cov-pill">
            <Icon name="check" :size="11" />
            <span>取证 {{ card.coverage.read }}/{{ card.coverage.expected }}</span>
            <em v-if="card.coverage.partial">· 仅标题 {{ card.coverage.partial }}</em>
            <em v-if="card.coverage.failed">· 失败 {{ card.coverage.failed }}</em>
          </span>
          <span v-else class="aip-cov-pill">模板 v{{ card.templateVersion }}</span>
          <span class="aip-acts">
            <button type="button" class="aip-open-link" @click="openCard(card)">
              <span>阅读全文</span>
              <Icon name="arrowright" :size="11" />
            </button>
            <button type="button" class="aip-act" title="下载为 HTML" aria-label="下载为 HTML" @click="downloadCard(card)">
              <Icon name="download" :size="13" />
            </button>
            <button type="button" class="aip-act danger" title="移入回收站" aria-label="移入回收站" @click="removeCard(card)">
              <Icon name="trash" :size="13" />
            </button>
          </span>
        </footer>
      </article>
    </div>

    <!-- 列表视图：清爽索引行 -->
    <ul v-else-if="viewMode === 'list'" class="aip-list">
      <li v-for="card in filtered" :key="card.id" class="aip-item" :class="`type-${card.reportType}`">
        <button type="button" class="aip-row" @click="openCard(card)">
          <span class="aip-type" :class="`type-${card.reportType}`">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
          <span class="aip-row-title">{{ card.title }}</span>
          <span class="aip-scope">{{ card.scopeLabel }}</span>
          <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
          <Icon name="arrowright" :size="12" />
        </button>
      </li>
    </ul>

    <!-- 时间线视图 -->
    <div v-else class="aip-timeline">
      <section v-for="[day, cards] in timelineGroups" :key="day" class="aip-day">
        <aside class="aip-day-axis"><i aria-hidden="true" /><b>{{ dayLabel(day) }}</b><span>{{ cards.length }} 张</span></aside>
        <div class="aip-day-rows">
          <button v-for="card in cards" :key="card.id" type="button" class="aip-tl-card" :class="`type-${card.reportType}`" @click="openCard(card)">
            <span class="aip-card-top">
              <span class="aip-type" :class="`type-${card.reportType}`">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
              <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
            </span>
            <b>{{ card.title }}</b>
            <p>{{ briefOf(card) }}</p>
          </button>
        </div>
      </section>
    </div>

    <!-- 右侧抽屉 -->
    <Drawer :open="!!detailCard" :title="detailCard?.title || 'AI 洞察'" icon="sparkle"
      width="680px" @close="detailId = ''">
      <template v-if="detailCard">
        <InsightPanorama :card="detailCard" />
        <footer class="aip-foot">
          <span>{{ REPORT_TYPE_LABEL[detailCard.reportType] }}</span>
          <span v-if="detailCard.scopeLabel">{{ detailCard.scopeLabel }}</span>
          <span>模板 v{{ detailCard.templateVersion }}</span>
          <span v-if="detailCard.userNote">备注：{{ detailCard.userNote }}</span>
          <button type="button" class="aip-del" @click="downloadCard(detailCard)">下载 HTML</button>
          <button type="button" class="aip-del danger" @click="removeCard(detailCard)">移入回收站</button>
        </footer>
      </template>
    </Drawer>

    <AiDrawer v-if="weeklyJob" :job="weeklyJob" @close="weeklyJob = null" />
  </section>
</template>

<style scoped>
.ai-insight-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

/* 一体化控制栏 */
.aip-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.aip-toolbar-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1 1 420px;
  min-width: 0;
}
.aip-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.aip-search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 210px;
  min-width: 150px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-3);
  transition: border-color var(--dur-fast), background var(--dur-fast);
}
.aip-search:focus-within {
  border-color: var(--accent);
  background: var(--surface);
}
.aip-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: var(--fs-caption);
}

.aip-filter-pills {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.aip-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast), color var(--dur-fast);
}
.aip-pill:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}
.aip-pill.on {
  border-color: color-mix(in srgb, var(--accent) 44%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.aip-pill em {
  font-style: normal;
  font-size: var(--fs-micro);
  opacity: .76;
  font-variant-numeric: tabular-nums;
}

.aip-view-seg {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.aip-view-seg button {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: calc(var(--radius-sm) - 2px);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.aip-view-seg button:hover { color: var(--text); }
.aip-view-seg button.on {
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: var(--shadow-sm);
}

.aip-weekly {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 36%, var(--border));
  border-radius: var(--radius-full);
  background: var(--accent-light);
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-caption);
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast);
}
.aip-weekly:hover:not(:disabled) {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
}
.aip-weekly:disabled { opacity: 0.55; cursor: default; }

/* 语义类型色变量 */
.type-resource-weekly { --aip-tone: var(--accent); }
.type-profile-insight { --aip-tone: var(--info-blue, var(--accent)); }
.type-project-diagnose { --aip-tone: var(--warning); }
.type-daily-battle { --aip-tone: var(--success); }

/* 模块化卡片视图 */
.aip-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 14px;
}
.aip-grid.is-single {
  grid-template-columns: minmax(0, 680px);
}
.aip-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
  padding: 15px 16px 12px;
  border: 1px solid var(--border);
  border-top: 3px solid var(--aip-tone, var(--accent));
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  box-shadow: var(--shadow-sm);
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast), transform var(--dur-fast);
}
.aip-card:hover {
  border-color: color-mix(in srgb, var(--aip-tone, var(--accent)) 45%, var(--border));
  border-top-color: var(--aip-tone, var(--accent));
  box-shadow: var(--shadow-md, var(--shadow-sm));
  transform: translateY(-1px);
}
@media (prefers-reduced-motion: reduce) {
  .aip-card:hover { transform: none; }
}
.aip-card-main {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
  flex: 1;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.aip-card-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.aip-type {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--aip-tone, var(--accent)) 14%, var(--surface-2));
  color: var(--aip-tone, var(--accent-ink));
  font-size: var(--fs-micro);
  font-weight: 700;
}
.aip-card-scope {
  color: var(--text-3);
  font-size: var(--fs-micro);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aip-date {
  margin-left: auto;
  flex: none;
  color: var(--text-4);
  font-size: var(--fs-micro);
  font-variant-numeric: tabular-nums;
}
.aip-card-title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--text);
  letter-spacing: -0.01em;
}
.aip-conclusion-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border-left: 2px solid color-mix(in srgb, var(--aip-tone, var(--accent)) 56%, var(--border));
  background: var(--surface-2);
}
.aip-conclusion-k {
  font-size: var(--fs-micro);
  font-weight: 700;
  color: var(--text-3);
  letter-spacing: .02em;
}
.aip-card-brief {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-sub);
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.aip-card-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 9px;
  border-top: 1px solid var(--border);
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.aip-cov-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--surface-2);
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}
.aip-cov-pill em {
  color: var(--text-3);
  font-style: normal;
}
.aip-acts {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.aip-open-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.aip-open-link:hover {
  background: var(--accent-light);
  border-color: color-mix(in srgb, var(--accent) 28%, transparent);
}
.aip-act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.aip-act:hover {
  background: var(--surface-2);
  color: var(--text);
}
.aip-act.danger:hover {
  background: var(--danger-bg-soft);
  color: var(--danger);
}

/* 列表视图 */
.aip-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.aip-item {
  border: 1px solid var(--border);
  border-left: 3px solid var(--aip-tone, var(--accent));
  border-radius: var(--radius-sm);
  background: var(--surface);
  overflow: hidden;
  transition: border-color var(--dur-fast), background var(--dur-fast);
}
.aip-item:hover {
  border-color: var(--border-strong);
  border-left-color: var(--aip-tone, var(--accent));
  background: var(--surface-2);
}
.aip-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 13px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: var(--fs-sub);
  text-align: left;
  cursor: pointer;
}
.aip-row-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.aip-scope {
  flex: none;
  color: var(--text-3);
  font-size: var(--fs-micro);
}

/* 时间线视图 */
.aip-timeline { display: flex; flex-direction: column; gap: 14px; }
.aip-day { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: var(--sp-3); }
.aip-day-axis { position: relative; display: flex; flex-direction: column; gap: 2px; padding-left: 16px; }
.aip-day-axis i {
  position: absolute; left: 3px; top: 6px; width: 7px; height: 7px; border-radius: 50%;
  background: var(--accent); box-shadow: 0 0 0 3px var(--accent-light);
}
.aip-day-axis b { color: var(--text); font-size: var(--fs-caption); }
.aip-day-axis span { color: var(--text-4); font-size: var(--fs-micro); }
.aip-day-rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.aip-tl-card {
  display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 12px 13px;
  border: 1px solid var(--border); border-left: 3px solid var(--aip-tone, var(--accent));
  border-radius: var(--radius-md); background: var(--surface);
  color: var(--text); font: inherit; text-align: left; cursor: pointer;
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.aip-tl-card:hover { border-color: var(--border-strong); border-left-color: var(--aip-tone, var(--accent)); box-shadow: var(--shadow-sm); }
.aip-tl-card b { font-size: var(--fs-sub); font-weight: 600; line-height: 1.45; }
.aip-tl-card p { margin: 0; color: var(--text-3); font-size: var(--fs-caption); line-height: 1.6; overflow-wrap: anywhere; }

.aip-foot {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px;
  padding-top: 10px; border-top: 1px solid var(--work-border);
  color: var(--text-4); font-size: var(--fs-micro);
}
.aip-del {
  margin-left: auto; padding: 4px 10px; border: 1px solid var(--border); border-radius: var(--radius-xs);
  background: transparent; color: var(--text-2); font: inherit; font-size: var(--fs-micro); font-weight: 600; cursor: pointer;
}
.aip-del + .aip-del { margin-left: 0; }
.aip-del:hover { border-color: var(--border-strong); color: var(--text); }
.aip-del.danger:hover { border-color: var(--danger); color: var(--danger); }

.aip-pill:focus-visible,
.aip-view-seg button:focus-visible,
.aip-weekly:focus-visible,
.aip-card-main:focus-visible,
.aip-open-link:focus-visible,
.aip-act:focus-visible,
.aip-row:focus-visible,
.aip-tl-card:focus-visible,
.aip-del:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

@media (max-width: 720px) {
  .aip-grid, .aip-grid.is-single { grid-template-columns: 1fr; }
  .aip-day { grid-template-columns: 1fr; }
  .aip-day-axis { flex-direction: row; align-items: baseline; gap: var(--sp-2); padding-left: 0; }
  .aip-day-axis i { display: none; }
}
</style>
