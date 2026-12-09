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

function fmtDay(ts?: number): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function coverageText(card: AiInsightCard): string {
  const c = card.coverage
  if (!c) return ''
  return `应处理 ${c.expected} · 已读 ${c.read} · 资料不足 ${c.partial} · 失败 ${c.failed}`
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
      <div class="aip-filters" role="tablist" aria-label="报告类型">
        <button type="button" class="aip-pill" :class="{ on: typeFilter === 'all' }"
          role="tab" :aria-selected="typeFilter === 'all'" @click="typeFilter = 'all'">
          全部 <b>{{ counts.all }}</b>
        </button>
        <button v-for="(label, type) in REPORT_TYPE_LABEL" :key="type" type="button" class="aip-pill"
          :class="{ on: typeFilter === type }" role="tab" :aria-selected="typeFilter === type"
          @click="typeFilter = type as AiInsightCard['reportType']">
          {{ label }} <b>{{ counts[type] || 0 }}</b>
        </button>
      </div>
      <input v-model="search" class="aip-search" type="search" placeholder="过滤标题 / 结论 / 标签…" aria-label="过滤洞察卡">
    </header>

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
          <p class="aip-summary">{{ card.summary }}</p>
          <section v-for="section in card.sections" :key="section.key" class="aip-section">
            <h4>{{ section.title }}</h4>
            <p>{{ section.body }}</p>
          </section>
          <p v-if="coverageText(card)" class="aip-coverage">{{ coverageText(card) }}</p>
          <ul v-if="card.sources?.length" class="aip-sources">
            <li v-for="(src, i) in card.sources" :key="i">
              <span class="aip-src-status" :data-status="src.status">{{ src.status === 'ok' ? '已核实' : src.status === 'partial' ? '部分' : '失败' }}</span>
              <span>{{ src.title }}</span>
            </li>
          </ul>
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
.aip-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.aip-title { display: inline-flex; align-items: center; gap: 6px; color: var(--text); font-size: var(--fs-caption); }
.aip-count { color: var(--text-3); font-variant-numeric: tabular-nums; }
.aip-tag {
  padding: 1px 7px; border: 1px solid color-mix(in srgb, var(--info-blue) 32%, var(--border));
  border-radius: var(--radius-full); background: var(--surface-2); color: var(--info-blue);
  font-size: var(--fs-micro); font-weight: 650;
}
.aip-filters { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.aip-pill {
  display: inline-flex; align-items: center; gap: 5px; min-height: 28px; padding: 0 11px;
  border: 1px solid var(--border); border-radius: var(--radius-full);
  background: var(--surface); color: var(--text-2);
  font: inherit; font-size: var(--fs-caption); font-weight: 600; cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast), color var(--dur-fast);
}
.aip-pill:hover { border-color: var(--border-strong); background: var(--surface-2); color: var(--text); }
.aip-pill.on { border-color: var(--accent); background: var(--accent-light); color: var(--accent-ink); }
.aip-pill b { color: var(--text-3); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.aip-pill.on b { color: var(--accent-ink); }
.aip-pill:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.aip-search {
  flex: 1; min-width: 160px; min-height: 30px; padding: 0 10px;
  border: 1px solid var(--border); border-radius: var(--radius-sm);
  background: var(--surface); color: var(--text); font: inherit; font-size: var(--fs-caption);
}
.aip-search:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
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
.aip-summary { margin: 10px 0 0; color: var(--text); font-size: var(--fs-body); line-height: 1.75; }
.aip-section { margin-top: 10px; }
.aip-section h4 { margin: 0 0 3px; color: var(--text-3); font-size: var(--fs-micro); font-weight: 700; letter-spacing: var(--tracking-kicker); }
.aip-section p { margin: 0; color: var(--text-2); font-size: var(--fs-caption); line-height: 1.7; white-space: pre-wrap; }
.aip-coverage { margin: 10px 0 0; color: var(--text-3); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.aip-sources { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.aip-sources li { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-size: var(--fs-micro); }
.aip-src-status {
  flex: none; padding: 0 5px; border-radius: var(--radius-xs);
  background: var(--surface-2); color: var(--text-3); font-size: 10px; font-weight: 650;
}
.aip-src-status[data-status="ok"] { color: var(--success); }
.aip-src-status[data-status="failed"] { color: var(--warning); }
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
