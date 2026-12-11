<script setup lang="ts">
/**
 * V4.15.4 · 卡片池「AI 洞察卡」认知简报工作台（R08 原型生产落地）。
 *
 * - 左轨（280px）：2×2 快捷生成矩阵（画像洞察 / 资源周报 / 项目诊断 / 每日战报）+ 仅显示非零类型的归档目录
 * - 右台（1fr）：原地结构化阅读舞台（内嵌 InsightPanorama，免二次开抽屉，1 张卡即满屏丰盈），
 *   底部常驻可编辑「我的批注」，点击取证来源快照可原地滑出对应源资源卡详情抽屉。
 */
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import InsightPanorama from '@/newtab/components/insight/InsightPanorama.vue'
import { AiDrawer } from '@/newtab/components/lazyAiDrawer'
import { showToast } from '@/shared/components/toast'
import { pushUndo } from '@/shared/utils/undo'
import { downloadText, stampDay } from '@/shared/utils/download'
import { insightShareHtml } from '@/shared/utils/exportView'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { canonicalHttpUrl } from '@/shared/utils/url'
import { useAppStore } from '../../stores/app'
import type { AiJob } from '@/shared/ai/job'
import type { AiInsightCard } from '@/shared/models'
import { resolveInsightSummary } from '@/shared/utils/insightPanorama'

const emit = defineEmits<{
  (e: 'open-battle'): void
}>()

const store = useAppStore()
const router = useRouter()

const search = ref('')
const typeFilter = ref<AiInsightCard['reportType'] | 'all'>('all')
const activeId = ref('')
const activeJob = shallowRef<AiJob | null>(null)
const busyKind = ref<'' | 'weekly' | 'project'>('')
const noteDraft = ref('')

const REPORT_TYPE_LABEL: Record<AiInsightCard['reportType'], string> = {
  'resource-weekly': '资源周报',
  'profile-insight': '画像洞察',
  'project-diagnose': '项目诊断',
  'daily-battle': '每日战报',
}

const live = computed<AiInsightCard[]>(() =>
  (store.data?.aiInsights || [])
    .filter(card => !card.deletedAt)
    .slice()
    .sort((a, b) => (b.generatedAt || b.createdAt || 0) - (a.generatedAt || a.createdAt || 0))
)

const counts = computed(() => {
  const out: Record<string, number> = { all: live.value.length }
  for (const card of live.value) out[card.reportType] = (out[card.reportType] || 0) + 1
  return out
})

/** 仅渲染计数 > 0 的类型胶囊，彻底消除满屏 0 噪音 */
const nonZeroFilters = computed<{ id: AiInsightCard['reportType'] | 'all'; label: string; count: number }[]>(() => {
  const types = (Object.entries(REPORT_TYPE_LABEL) as [AiInsightCard['reportType'], string][])
    .filter(([key]) => (counts.value[key] || 0) > 0)
    .map(([key, label]) => ({ id: key, label, count: counts.value[key] || 0 }))
  if (types.length <= 1) return []
  return [{ id: 'all', label: '全部', count: counts.value.all || 0 }, ...types]
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return live.value
    .filter(card => typeFilter.value === 'all' || card.reportType === typeFilter.value)
    .filter(card => !q
      || card.title.toLowerCase().includes(q)
      || (card.summary || '').toLowerCase().includes(q)
      || (card.tags || []).some(tag => tag.toLowerCase().includes(q)))
})

const activeCard = computed<AiInsightCard | null>(() => {
  const hit = filtered.value.find(c => c.id === activeId.value)
  return hit || filtered.value[0] || null
})

watch(activeCard, (card) => {
  if (card && activeId.value !== card.id) activeId.value = card.id
  noteDraft.value = card?.userNote || ''
}, { immediate: true })

function fmtDay(ts?: number): string {
  if (!ts) return '—'
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function briefOf(card: AiInsightCard): string {
  return resolveInsightSummary(card) || '（本次未给出结论）'
}

function saveUserNote(): void {
  const card = activeCard.value
  if (!card || !store.data) return
  const next = noteDraft.value.trim()
  if ((card.userNote || '') === next) return
  const list = store.data.aiInsights || []
  const idx = list.findIndex(r => r.id === card.id)
  if (idx < 0) return
  list[idx] = { ...list[idx], userNote: next || undefined }
  store.persist()
  showToast('已保存我的批注（同范围重跑时永久保留）')
}

async function generateWeekly(): Promise<void> {
  if (busyKind.value) return
  busyKind.value = 'weekly'
  try {
    const cfg = await import('@/shared/ai/config')
    await cfg.loadAiConfig()
    if (!cfg.aiReady.value) {
      showToast('请先在 设置 → AI 引擎与专家团 完成接入')
      return
    }
    const { buildResourceWeeklyJob } = await import('@/shared/ai/resourceWeekly')
    activeJob.value = buildResourceWeeklyJob({
      d: store.data!,
      persist: () => store.persist(),
    })
  } catch (error) {
    showToast(`资源周报启动失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    busyKind.value = ''
  }
}

async function generateProjectDiagnose(): Promise<void> {
  if (busyKind.value || !store.data) return
  const projects = (store.data.compass?.directions || [])
    .flatMap(dir => dir.projects || [])
    .filter(p => p.status !== 'archived')
  const target = projects.find(p => p.isFocused) || projects[0]
  if (!target) {
    showToast('当前还没有活跃项目，请先在方向台创建项目')
    return
  }
  busyKind.value = 'project'
  try {
    const cfg = await import('@/shared/ai/config')
    await cfg.loadAiConfig()
    if (!cfg.aiReady.value) {
      showToast('请先在 设置 → AI 引擎与专家团 完成接入')
      return
    }
    const { buildProjectDiagnoseJob } = await import('@/shared/ai/projectDiagnose')
    const job = buildProjectDiagnoseJob({ d: store.data, projId: target.id })
    if (!job) {
      showToast(`项目「${target.name}」暂未满足诊断条件`)
      return
    }
    activeJob.value = job
  } catch (error) {
    showToast(`项目诊断启动失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    busyKind.value = ''
  }
}

function goProfileInsight(): void {
  void router.push({ path: '/profile-insights' })
}

function openDailyBattle(): void {
  emit('open-battle')
}

/** 双向回溯：点击洞察出处快照，优先匹配本地资源卡并原地滑出资源详情抽屉 */
function onSelectSource(src: { title: string; url?: string }): void {
  const resources = (store.data?.resources || []).filter(r => !r.deletedAt)
  const targetUrl = src.url ? canonicalHttpUrl(src.url) : ''
  const targetTitle = (src.title || '').trim().toLowerCase()
  const hit = resources.find(r =>
    (targetUrl && r.link && canonicalHttpUrl(r.link) === targetUrl)
    || (targetTitle && r.title.trim().toLowerCase() === targetTitle)
  ) || resources.find(r => targetTitle && r.title.trim().toLowerCase().includes(targetTitle))
  if (hit) {
    emitOpenDrawer({ kind: 'res', id: hit.id })
    return
  }
  if (src.url && /^https?:\/\//i.test(src.url)) {
    window.open(src.url, '_blank', 'noopener,noreferrer')
    return
  }
  showToast('未在当前资源池找到对应源卡')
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
  showToast(`已导出「${card.title.slice(0, 18)}」HTML`)
}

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

defineExpose({ generateWeekly, generateProjectDiagnose })
</script>

<template>
  <section class="aiw-root" aria-label="AI 洞察认知简报工作台">
    <!-- 左轨：2×2 快捷生成矩阵 + 非零归档目录 -->
    <aside class="aiw-rail" aria-label="快捷生成与简报归档">
      <div class="aiw-rail-sec">
        <div class="aiw-sec-head"><span>快捷生成</span></div>
        <div class="aiw-gen-grid">
          <button type="button" class="aiw-gen-btn" @click="goProfileInsight">
            <span class="aiw-gen-top"><Icon name="sparkle" :size="13" /><b>画像洞察</b></span>
            <small>近 30 天结构复盘</small>
          </button>
          <button type="button" class="aiw-gen-btn" :disabled="busyKind === 'weekly'" @click="generateWeekly">
            <span class="aiw-gen-top"><Icon name="layers" :size="13" /><b>{{ busyKind === 'weekly' ? '生成中…' : '资源周报' }}</b></span>
            <small>本周采集与复用</small>
          </button>
          <button type="button" class="aiw-gen-btn" :disabled="busyKind === 'project'" @click="generateProjectDiagnose">
            <span class="aiw-gen-top"><Icon name="target" :size="13" /><b>{{ busyKind === 'project' ? '诊断中…' : '项目诊断' }}</b></span>
            <small>主攻进度与卡点</small>
          </button>
          <button type="button" class="aiw-gen-btn" @click="openDailyBattle">
            <span class="aiw-gen-top"><Icon name="trendup" :size="13" /><b>每日战报</b></span>
            <small>今日三件事闭环</small>
          </button>
        </div>
      </div>

      <div class="aiw-rail-sec aiw-archive-sec">
        <div class="aiw-sec-head">
          <span>已归档简报</span>
          <span class="aiw-count">{{ filtered.length }} 份</span>
        </div>

        <label v-if="live.length > 2" class="aiw-search">
          <Icon name="search" :size="12" />
          <input v-model="search" type="search" placeholder="筛选简报标题或结论…" aria-label="筛选已归档简报">
        </label>

        <!-- 仅在存在 2 种及以上非零类型时显示类型筛选，零值类型绝不占位 -->
        <div v-if="nonZeroFilters.length" class="aiw-pills" role="tablist" aria-label="按非零类型筛选">
          <button
            v-for="item in nonZeroFilters"
            :key="item.id"
            type="button"
            role="tab"
            class="aiw-pill"
            :class="{ on: typeFilter === item.id }"
            :aria-selected="typeFilter === item.id"
            @click="typeFilter = item.id"
          >{{ item.label }} <em>{{ item.count }}</em></button>
        </div>

        <div v-if="filtered.length" class="aiw-arch-list">
          <button
            v-for="card in filtered"
            :key="card.id"
            type="button"
            class="aiw-arch-card"
            :class="[`type-${card.reportType}`, { on: activeCard?.id === card.id }]"
            @click="activeId = card.id"
          >
            <span class="aiw-arch-top">
              <span class="aiw-type-badge">{{ REPORT_TYPE_LABEL[card.reportType] }}</span>
              <span class="aiw-arch-date">{{ fmtDay(card.generatedAt || card.createdAt) }}</span>
            </span>
            <b class="aiw-arch-title">{{ card.title }}</b>
            <p class="aiw-arch-snip">{{ briefOf(card) }}</p>
            <span v-if="card.coverage?.expected" class="aiw-arch-meta">
              取证 {{ card.coverage.read }}/{{ card.coverage.expected }}
            </span>
          </button>
        </div>
        <p v-else class="aiw-rail-empty">暂无已归档简报，点上方快捷矩阵即可生成第一份。</p>
      </div>
    </aside>

    <!-- 右台：原地结构化阅读舞台 -->
    <div class="aiw-stage">
      <EmptyState
        v-if="!activeCard"
        size="section"
        icon="sparkle"
        title="还没有 AI 洞察简报"
        hint="点击左侧「画像洞察 / 资源周报 / 项目诊断 / 每日战报」一键生成，完成后将自动归档并在此原地展开阅读。"
      />

      <template v-else>
        <header class="aiw-doc-head">
          <div class="aiw-doc-title-wrap">
            <div class="aiw-doc-title-row">
              <span class="aiw-type-badge" :class="`type-${activeCard.reportType}`">{{ REPORT_TYPE_LABEL[activeCard.reportType] }}</span>
              <h3>{{ activeCard.title }}</h3>
            </div>
            <div class="aiw-doc-meta">
              <span>{{ activeCard.scopeLabel || '未记录分析范围' }}</span>
              <span>·</span>
              <span>生成于 {{ fmtDay(activeCard.generatedAt || activeCard.createdAt) }}</span>
              <template v-if="activeCard.coverage?.expected">
                <span>·</span>
                <span>取证 {{ activeCard.coverage.read }}/{{ activeCard.coverage.expected }}</span>
              </template>
            </div>
          </div>
          <div class="aiw-doc-acts">
            <button type="button" class="aiw-act-btn" @click="downloadCard(activeCard)">
              <Icon name="download" :size="13" />
              <span>导出 HTML</span>
            </button>
            <button type="button" class="aiw-act-btn danger" title="移入回收站" @click="removeCard(activeCard)">
              <Icon name="trash" :size="13" />
            </button>
          </div>
        </header>

        <!-- 内嵌完整全景阅读组件（取证出处点击支持原地回溯源资源卡） -->
        <InsightPanorama :card="activeCard" @select-source="onSelectSource" />

        <!-- 我的批注（同范围重跑时永久保留） -->
        <section class="aiw-note-box" aria-label="我的批注">
          <div class="aiw-note-head">
            <Icon name="edit" :size="12" />
            <b>我的批注</b>
            <span>同范围重跑时永久保留</span>
          </div>
          <textarea
            v-model="noteDraft"
            rows="2"
            placeholder="记录你对这份洞察的判断、补充背景或下一步关注点（失焦自动保存）…"
            @blur="saveUserNote"
          />
        </section>
      </template>
    </div>

    <AiDrawer v-if="activeJob" :job="activeJob" @close="activeJob = null" />
  </section>
</template>

<style scoped>
.aiw-root {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  min-height: 540px;
  border-top: 1px solid var(--border);
}

/* 左轨 */
.aiw-rail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 12px;
  background: var(--rail-bg, var(--surface-2));
  border-right: 1px solid var(--border);
  min-width: 0;
}
.aiw-rail-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aiw-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  font-size: var(--fs-micro);
  font-weight: 700;
  color: var(--text-3);
  letter-spacing: 0.03em;
}
.aiw-count { font-variant-numeric: tabular-nums; }

/* 2x2 快捷生成矩阵 */
.aiw-gen-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.aiw-gen-btn {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast);
}
.aiw-gen-btn:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--accent-light);
}
.aiw-gen-btn:disabled { opacity: 0.6; cursor: default; }
.aiw-gen-top {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--accent-ink);
}
.aiw-gen-top b {
  font-size: var(--fs-caption);
  font-weight: 700;
  color: var(--text);
}
.aiw-gen-btn small {
  font-size: var(--fs-tiny);
  color: var(--text-3);
  line-height: 1.35;
}

.aiw-search {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-3);
}
.aiw-search:focus-within { border-color: var(--accent); }
.aiw-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: var(--fs-micro);
}

.aiw-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.aiw-pill {
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
}
.aiw-pill.on {
  border-color: var(--accent);
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.aiw-pill em { font-style: normal; opacity: 0.72; font-variant-numeric: tabular-nums; }

.aiw-arch-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 460px;
  overflow-y: auto;
}
.aiw-arch-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 10px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast);
}
.aiw-arch-card:hover { border-color: var(--border-strong); }
.aiw-arch-card.on {
  border-color: var(--accent);
  background: var(--accent-light);
}
.aiw-arch-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.aiw-type-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--surface-2);
  color: var(--accent-ink);
  font-size: var(--fs-tiny);
  font-weight: 700;
}
.aiw-arch-card.on .aiw-type-badge { background: var(--surface); }
.aiw-arch-date {
  font-size: var(--fs-tiny);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.aiw-arch-title {
  font-size: var(--fs-caption);
  font-weight: 700;
  color: var(--text);
  line-height: 1.4;
}
.aiw-arch-snip {
  margin: 0;
  font-size: var(--fs-micro);
  color: var(--text-2);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.aiw-arch-meta {
  font-size: var(--fs-tiny);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.aiw-rail-empty {
  margin: 6px 4px;
  font-size: var(--fs-micro);
  color: var(--text-3);
  line-height: 1.6;
}

/* 右侧原地简报阅读舞台 */
.aiw-stage {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 20px 22px;
  min-width: 0;
  background: var(--surface);
}
.aiw-doc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}
.aiw-doc-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.aiw-doc-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.aiw-doc-title-row h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
}
.aiw-doc-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: var(--fs-micro);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.aiw-doc-acts {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.aiw-act-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast), color var(--dur-fast);
}
.aiw-act-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}
.aiw-act-btn.danger:hover {
  border-color: var(--danger);
  background: var(--danger-bg-soft);
  color: var(--danger);
}

/* 我的批注 */
.aiw-note-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}
.aiw-note-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-micro);
  color: var(--text-2);
}
.aiw-note-head b { color: var(--text); font-weight: 700; }
.aiw-note-head span { color: var(--text-3); margin-left: auto; }
.aiw-note-box textarea {
  width: 100%;
  resize: vertical;
  min-height: 44px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: var(--fs-caption);
  line-height: 1.55;
  outline: none;
}
.aiw-note-box textarea:focus { border-color: var(--accent); }

@media (max-width: 960px) {
  .aiw-root { grid-template-columns: minmax(0, 1fr); }
  .aiw-rail { border-right: 0; border-bottom: 1px solid var(--border); }
  .aiw-arch-list { max-height: 240px; }
}
</style>
