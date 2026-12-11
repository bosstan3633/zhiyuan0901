<script setup lang="ts">
/**
 * V4.9.0 · AI 洞察卡池面板（第五类池卡）。
 *
 * 与四类池卡并列，但**不混进资源卡**：报告是系统自己写的产物，混进资源池会污染
 * 采集量 / 调出 / 周报输入 / 热力 / 知源指数的读数。用户 2026-12-09 拍板独立成卡型。
 *
 * ★V4.9.2（用户实机反馈）：与四类卡池对齐为「卡片 / 列表 / 时间线」三视图，
 *   点击一律走右侧抽屉读全文。
 *   - 原先只有单列折叠行，展开后正文很长，一屏只读得下一张；现在列表只做索引。
 *   - 卡片视图复用池卡卡面语言（类型徽标 + 标题 + 范围 + 结论摘要 + 取证覆盖）。
 *   - 时间线按归档日分组：同范围重跑只更新同一张卡，不新增条目（与画像时间轴同口径）。
 *   - 只读展示 + 软删（删除一律软删，可撤销）。生成入口在各自的洞察宿主里。
 */
import { computed, ref, shallowRef } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import Drawer from '@/shared/components/Drawer.vue'
import DeckControls from './DeckControls.vue'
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
import { INSIGHT_TAG } from '@/shared/ai/insightArchive'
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

const VIEWS = [
  { id: 'card', label: '卡片' },
  { id: 'list', label: '列表' },
  { id: 'timeline', label: '时间线' },
]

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

/**
 * 卡面摘要：完整结论可能很长，卡面靠 CSS 行数收敛，**文本层一个字符都不切**。
 * ★V4.9.2 修正两处（用户实拍反馈「前面的结论都没有呈现完整」）：
 *   ① 原先按首个句号截断 ⇒ 第一句短、第二句才是重点时，卡面只剩半句话且没有省略号；
 *   ② 改成长度上限后仍会在词中间硬切（截图实测断在「与 JS…」）。
 *   ⇒ 现在直接交全文，省略号由 `-webkit-line-clamp` 落在行尾，读起来才是「还有下文」而不是「被砍了」。
 * ★只是**渲染层**处理，不写回数据；抽屉里仍是全文。
 */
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

/**
 * V4.9.2 · 资源周报入口。
 *
 * 为什么挂在卡池而不是设置页：这张卡的分析对象就是「本周新采集的资源卡」，
 * 用户在看到空池 / 只有本周几张卡时最需要它。放在卡池顶部，也让它和其它四类
 * 洞察卡共用同一个复读位置（生成后原地出现在卡片视图第一张）。
 *
 * 工厂与 AI 栈全部 dynamic import：卡池是调度台首屏可见区域，静态引 shared/ai/**
 * 会直接把 AI 依赖拉进启动闭包（entry-literals 门禁）。
 */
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

/** 导出成自包含 HTML：正文过 escHtml、链接只放 http(s)/obsidian://（见 insightShareHtml）。 */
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

/** 软删 + 可撤销（硬性规则 3：删除一律软删）。 */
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
    <header class="aip-head">
      <div class="aip-title">
        <Icon name="sparkle" :size="14" />
        <b>AI 洞察卡</b>
        <span class="aip-count">{{ live.length }}</span>
        <span class="aip-tag">{{ INSIGHT_TAG }}</span>
      </div>
      <button class="aip-weekly" type="button" :disabled="weeklyBusy" @click="generateWeekly">
        <AiEntryButton variant="inline" label="生成本周资源周报" :spin="weeklyBusy" />
      </button>
    </header>

    <!-- 控制行与四类卡池同源：搜索 → 类型筛选（胶囊带计数）→ 三视图。 -->
    <DeckControls panel="aiInsight" search search-ph="过滤标题 / 结论 / 标签…" :query="search"
      @search="search = $event"
      :filters="typeFilters" filter-kind="pills" :filter="typeFilter"
      @filter="typeFilter = $event as AiInsightCard['reportType'] | 'all'"
      :views="VIEWS" :view="viewMode" @view="viewMode = $event as typeof viewMode" />

    <EmptyState v-if="!filtered.length"
      size="section"
      title="还没有 AI 洞察卡"
      hint="在画像洞察、时间轴或项目诊断里点「AI 洞察」，生成后会自动归档到这里，可随时复读。" />

    <!-- 卡片视图：与四类池卡同一套卡面语言 -->
    <div v-else-if="viewMode === 'card'" class="aip-grid">
      <article v-for="card in filtered" :key="card.id" class="aip-card">
        <button type="button" class="aip-card-main" @click="openCard(card)">
          <span class="aip-card-top">
            <span class="aip-type">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
            <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
          </span>
          <b class="aip-card-title">{{ card.title }}</b>
          <span class="aip-card-scope">{{ card.scopeLabel || '未记录分析范围' }}</span>
          <p class="aip-card-brief">{{ briefOf(card) }}</p>
        </button>
        <span class="aip-card-foot">
          <span v-if="card.coverage?.expected" class="aip-cov">
            取证 {{ card.coverage.read }}/{{ card.coverage.expected }}
            <em v-if="card.coverage.partial">· 仅标题 {{ card.coverage.partial }}</em>
            <em v-if="card.coverage.failed">· 失败 {{ card.coverage.failed }}</em>
          </span>
          <span v-else class="aip-cov">模板 v{{ card.templateVersion }}</span>
          <span class="aip-acts">
            <button type="button" class="aip-act" title="下载为 HTML" aria-label="下载为 HTML" @click="downloadCard(card)">
              <Icon name="download" :size="13" />
            </button>
            <button type="button" class="aip-act danger" title="移入回收站" aria-label="移入回收站" @click="removeCard(card)">
              <Icon name="trash" :size="13" />
            </button>
          </span>
        </span>
      </article>
    </div>

    <!-- 列表视图：只做索引，正文进抽屉（避免展开后一屏只读一张） -->
    <ul v-else-if="viewMode === 'list'" class="aip-list">
      <li v-for="card in filtered" :key="card.id" class="aip-item">
        <button type="button" class="aip-row" @click="openCard(card)">
          <span class="aip-type">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
          <span class="aip-row-title">{{ card.title }}</span>
          <span class="aip-scope">{{ card.scopeLabel }}</span>
          <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
          <Icon name="arrowright" :size="12" />
        </button>
      </li>
    </ul>

    <!-- 时间线视图：按归档日分组；同范围重跑更新同一张卡，不新增条目 -->
    <div v-else class="aip-timeline">
      <section v-for="[day, cards] in timelineGroups" :key="day" class="aip-day">
        <aside class="aip-day-axis"><i aria-hidden="true" /><b>{{ dayLabel(day) }}</b><span>{{ cards.length }} 张</span></aside>
        <div class="aip-day-rows">
          <button v-for="card in cards" :key="card.id" type="button" class="aip-tl-card" @click="openCard(card)">
            <span class="aip-card-top">
              <span class="aip-type">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
              <span class="aip-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
            </span>
            <b>{{ card.title }}</b>
            <p>{{ briefOf(card) }}</p>
          </button>
        </div>
      </section>
    </div>

    <!-- 右侧抽屉：与资源 / 任务卡同一种读法 -->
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
.ai-insight-panel { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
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
.aip-weekly {
  margin-left: auto; display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 10px; border: 1px solid var(--work-border); border-radius: var(--radius-full);
  background: var(--work-surface-panel); color: var(--text-2); font: inherit; font-size: var(--fs-micro);
  cursor: pointer; transition: border-color var(--dur-fast), color var(--dur-fast);
}
.aip-weekly:hover:not(:disabled) { border-color: var(--work-border-strong); color: var(--text); }
.aip-weekly:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
.aip-weekly:disabled { opacity: 0.55; cursor: default; }
.aip-count { color: var(--text-3); font-variant-numeric: tabular-nums; }
.aip-tag {
  padding: 1px 7px; border: 1px solid color-mix(in srgb, var(--info-blue) 32%, var(--work-border));
  border-radius: var(--radius-full); background: var(--work-surface-subtle); color: var(--info-blue);
  font-size: var(--fs-micro); font-weight: 600;
}

/* 卡片视图 */
.aip-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(272px, 1fr)); gap: 10px; }
.aip-card {
  display: flex; flex-direction: column; gap: 7px; min-width: 0; padding: var(--sp-3) 13px;
  border: 1px solid var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-panel);
  color: var(--text); text-align: left;
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.aip-card:hover { border-color: var(--work-border-strong); box-shadow: var(--shadow-sm); }
.aip-card-main {
  display: flex; flex-direction: column; gap: 7px; min-width: 0; flex: 1;
  border: 0; padding: 0; background: transparent; color: inherit;
  font: inherit; text-align: left; cursor: pointer;
}
.aip-card-main:focus-visible { outline: none; box-shadow: var(--focus-ring); border-radius: var(--radius-xs); }
.aip-card-top { display: flex; align-items: center; gap: var(--sp-2); }
.aip-type {
  flex: none; padding: 1px 7px; border-radius: var(--radius-full);
  background: var(--work-surface-subtle); color: var(--text-3); font-size: var(--fs-micro); font-weight: 600;
}
.aip-date { margin-left: auto; color: var(--text-4); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.aip-card-title {
  display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  font-size: var(--fs-sub); font-weight: 700; line-height: 1.45;
}
.aip-card-scope { color: var(--text-3); font-size: var(--fs-micro); }
/* ★A3：结论必须完整呈现——原先 clamp 5 行会把「一句话结论」砍在半句（实拍断在「与 JS…」）。 */
.aip-card-brief {
  margin: 0; color: var(--text-2); font-size: var(--fs-caption); line-height: 1.65;
  overflow-wrap: anywhere;
}
.aip-card-foot {
  display: flex; align-items: center; gap: var(--sp-2); margin-top: auto; padding-top: 6px;
  border-top: 1px solid var(--work-border); color: var(--text-3); font-size: var(--fs-micro);
}
.aip-acts { margin-left: auto; display: flex; align-items: center; gap: 2px; }
.aip-act {
  display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px;
  border: 0; border-radius: var(--radius-xs); background: transparent; color: var(--text-3); cursor: pointer;
}
.aip-act:hover { background: var(--work-surface-subtle); color: var(--text); }
.aip-act.danger:hover { color: var(--warning); }
.aip-act:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.aip-cov em { color: var(--text-4); font-style: normal; }

/* 列表视图 */
.aip-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.aip-item { border: 1px solid var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-panel); overflow: hidden; }
.aip-row {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px var(--sp-3);
  border: 0; background: transparent; color: var(--text);
  font: inherit; font-size: var(--fs-caption); text-align: left; cursor: pointer;
}
.aip-row:hover { background: var(--work-surface-subtle); }
.aip-row:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--accent); }
.aip-row-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.aip-scope { flex: none; color: var(--text-3); font-size: var(--fs-micro); }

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
.aip-day-rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: var(--sp-2); }
.aip-tl-card {
  display: flex; flex-direction: column; gap: 5px; min-width: 0; padding: 10px var(--sp-3);
  border: 1px solid var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-panel);
  color: var(--text); font: inherit; text-align: left; cursor: pointer;
}
.aip-tl-card:hover { border-color: var(--work-border-strong); }
.aip-tl-card:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
.aip-tl-card b { font-size: var(--fs-caption); font-weight: 600; line-height: 1.45; }
.aip-tl-card p {
  margin: 0; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.6; overflow-wrap: anywhere;
}

.aip-foot {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px;
  padding-top: 10px; border-top: 1px solid var(--work-border);
  color: var(--text-4); font-size: var(--fs-micro);
}
.aip-del {
  margin-left: auto; padding: 2px 8px; border: 1px solid var(--work-border); border-radius: var(--radius-xs);
  background: transparent; color: var(--text-3); font: inherit; font-size: var(--fs-micro); cursor: pointer;
}
.aip-del + .aip-del { margin-left: 0; }
.aip-del:hover { border-color: var(--work-border-strong); color: var(--text); }
.aip-del.danger:hover { border-color: var(--warning); color: var(--warning); }
.aip-del:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }

@media (max-width: 720px) {
  .aip-day { grid-template-columns: 1fr; }
  .aip-day-axis { flex-direction: row; align-items: baseline; gap: var(--sp-2); padding-left: 0; }
  .aip-day-axis i { display: none; }
}
</style>
