<script setup lang="ts">
/**
 * V4.9.0 · AI 洞察卡池面板（第五类池卡）。
 *
 * 与四类池卡并列，但**不混进资源卡**：报告是系统自己写的产物，混进资源池会污染
 * 采集量 / 调出 / 周报输入 / 热力 / 知源指数的读数。用户 2026-12-09 拍板独立成卡型。
 *
 * 只读展示 + 软删（删除一律软删，可撤销）。生成入口在各自的洞察宿主里，
 * 这里只负责「找到并复读」。
 */
import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import DeckControls from './DeckControls.vue'
import InsightPanorama from '@/newtab/components/insight/InsightPanorama.vue'
import { showToast } from '@/shared/components/toast'
import { pushUndo } from '@/shared/utils/undo'
import { useAppStore } from '../../stores/app'
import type { AiInsightCard } from '@/shared/models'
import { INSIGHT_TAG } from '@/shared/ai/insightArchive'

const store = useAppStore()
const search = ref('')
const typeFilter = ref<AiInsightCard['reportType'] | 'all'>('all')
const expandedId = ref('')

const REPORT_TYPE_LABEL: Record<AiInsightCard['reportType'], string> = {
  'resource-weekly': '资源周报',
  'profile-insight': '画像洞察',
  'project-diagnose': '项目诊断',
  'daily-battle': '每日战报',
}

const live = computed<AiInsightCard[]>(() =>
  (store.data?.aiInsights || [])
    .filter(card => !card.deletedAt)
    /* 排序回写源数组的排序字段是硬性规则 4 的要求；这里是 filter 产出的新数组，
       排完不影响源数组，但仍用拷贝写法与全仓一致。 */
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

/* 控制行收归 DeckControls：值域（五个报告类型）以数据传入，顺序与样式跟四类卡池同源。 */
const typeFilters = computed(() => [
  { id: 'all', label: '全部', count: counts.value.all || 0 },
  ...Object.entries(REPORT_TYPE_LABEL).map(([key, label]) => ({
    id: key, label, count: counts.value[key] || 0,
  })),
])

function fmtDay(ts?: number): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function toggle(id: string): void {
  expandedId.value = expandedId.value === id ? '' : id
}

/** 软删 + 可撤销（硬性规则 3：删除一律软删）。 */
function removeCard(card: AiInsightCard): void {
  const list = store.data?.aiInsights
  if (!list) return
  const i = list.findIndex(row => row.id === card.id)
  if (i < 0) return
  const at = Date.now()
  list[i] = { ...list[i], deletedAt: at }
  store.persist()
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
    <header class="aip-head">
      <div class="aip-title">
        <Icon name="sparkle" :size="14" />
        <b>AI 洞察卡</b>
        <span class="aip-count">{{ live.length }}</span>
        <span class="aip-tag">{{ INSIGHT_TAG }}</span>
      </div>
    </header>

    <!-- 控制行与四类卡池同源：搜索 → 类型筛选（胶囊带计数）；标题行只留标题与总数，两行不再挤在一起。 -->
    <DeckControls panel="aiInsight" search search-ph="过滤标题 / 结论 / 标签…" :query="search"
      @search="search = $event"
      :filters="typeFilters" filter-kind="pills" :filter="typeFilter"
      @filter="typeFilter = $event as AiInsightCard['reportType'] | 'all'" />

    <EmptyState v-if="!filtered.length"
      size="section"
      title="还没有 AI 洞察卡"
      hint="在画像洞察、时间轴或项目诊断里点「AI 洞察」，生成后会自动归档到这里，可随时复读。" />

    <ul v-else class="aip-list">
      <li v-for="card in filtered" :key="card.id" class="aip-item" :class="{ open: expandedId === card.id }">
        <button type="button" class="aip-row" :aria-expanded="expandedId === card.id" @click="toggle(card.id)">
          <span class="aip-type">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
          <span class="aip-row-title">{{ card.title }}</span>
          <span class="aip-scope">{{ card.scopeLabel }}</span>
          <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
        </button>
        <div v-if="expandedId === card.id" class="aip-body">
          <!-- ★V4.9.0：纯文本堆叠 → 全景图 + 逻辑引导线（与画像洞察弹层共用同一组件）。
               切分口径单源在 insightPanorama.ts；这里只保留卡池自己的页脚（模板版本 / 备注 / 移入回收站）。 -->
          <InsightPanorama :card="card" />
          <footer class="aip-foot">
            <span>模板 v{{ card.templateVersion }}</span>
            <span v-if="card.userNote">备注：{{ card.userNote }}</span>
            <button type="button" class="aip-del" @click="removeCard(card)">移入回收站</button>
          </footer>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ai-insight-panel { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
/* V4.9.0：隐藏共用控制行里的「批量管理」钮。
   ★为什么用 CSS 而不是不传 prop：`DeckControls` 给 batchLabels 的是 `withDefaults` 默认元组
   `['批量管理','完成']`，模板里是 `v-if="batchLabels"` —— **实跑验证过**（vue/server-renderer 渲染）：
   省略与显式传 `undefined` 都会取到默认元组，按钮照样渲染，所以 prop 层关不掉。
   ★为什么不去改 DeckControls 的默认值：任务面板与好奇心面板都**依赖**这枚默认批次钮
   （两者都不传 batch-labels），改默认值会一次打掉两处既有功能。
   ★为什么能用 `[data-panel]` 精确选中：`DeckControls` 把 panel prop 落到 `data-panel`，
   就是为了「三张卡同页挂载时裸类名一次命中多枚」这个问题（见该组件文件头注释）。 */
.ai-insight-panel :deep(.dk-row[data-panel='aiInsight'] .dk-batch) { display: none; }
.aip-head { display: flex; align-items: center; gap: 10px; }
.aip-title { display: inline-flex; align-items: center; gap: 6px; color: var(--text); font-size: var(--fs-caption); }
.aip-count { color: var(--text-3); font-variant-numeric: tabular-nums; }
.aip-tag {
  padding: 1px 7px; border: 1px solid color-mix(in srgb, var(--info-blue) 32%, var(--border));
  border-radius: var(--radius-full); background: var(--surface-2); color: var(--info-blue);
  font-size: var(--fs-micro); font-weight: 650;
}
.aip-list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.aip-item {
  border: 1px solid var(--border); border-radius: var(--radius-md);
  background: var(--surface); overflow: hidden;
}
.aip-row {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  border: 0; background: transparent; color: var(--text);
  font: inherit; font-size: var(--fs-caption); text-align: left; cursor: pointer;
}
.aip-row:hover { background: var(--surface-2); }
.aip-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.aip-type {
  flex: none; padding: 1px 7px; border-radius: var(--radius-full);
  background: var(--surface-2); color: var(--text-3); font-size: var(--fs-micro); font-weight: 650;
}
.aip-row-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.aip-scope { flex: none; color: var(--text-3); font-size: var(--fs-micro); }
.aip-date { flex: none; color: var(--text-4); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.aip-body { padding: 0 12px 12px; border-top: 1px solid var(--border); }
/* ★V4.9.0：正文改由 InsightPanorama 承接 —— 原 .aip-summary / .aip-section / .aip-coverage /
   .aip-sources / .aip-src-status 随模板零引用一并删除（留着会被 dead-css-scan 判死样式）。 */
.aip-body > .izp-root { padding-top: 12px; }
.aip-foot {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 10px;
  padding-top: 8px; border-top: 1px solid var(--border);
  color: var(--text-4); font-size: var(--fs-micro);
}
.aip-del {
  margin-left: auto; padding: 2px 8px; border: 1px solid var(--border); border-radius: var(--radius-xs);
  background: transparent; color: var(--text-3); font: inherit; font-size: var(--fs-micro); cursor: pointer;
}
.aip-del:hover { border-color: var(--warning); color: var(--warning); }
.aip-del:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
