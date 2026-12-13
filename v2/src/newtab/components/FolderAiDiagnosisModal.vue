<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ResourceCard, ResourceFolder } from '@/shared/models'
import { useAppStore } from '../stores/app'
import { showToast } from '@/shared/components/toast'
import { computeFolderStats, folderReportToMarkdown, runFolderAiAnalysis } from '@/shared/ai/resourceAnalytics'
import { runAutoEnrichQueue } from '@/shared/ai/resourceAutoEnrich'
import { aiReady, loadAiConfig } from '@/shared/ai/config'
import Modal from '@/shared/components/Modal.vue'

const props = defineProps<{
  open: boolean
  folder: ResourceFolder | null
  liveResources: ResourceCard[]
}>()

const emit = defineEmits<{
  close: []
  'open-card': [card: ResourceCard]
}>()

const store = useAppStore()
const aiLoading = ref(false)
const aiReport = ref('')
const aiError = ref('')
const activeTab = ref<'overview' | 'unused' | 'ai'>('overview')

const stats = computed(() => {
  if (!props.folder) return null
  return computeFolderStats(props.folder, props.liveResources, store.data?.resourceFolderMirrors || [])
})

watch(
  () => [props.open, props.folder?.id],
  () => {
    aiReport.value = ''
    aiError.value = ''
    activeTab.value = 'overview'
  },
)

async function runDiagnosis() {
  if (!stats.value) return
  aiLoading.value = true
  aiError.value = ''
  activeTab.value = 'ai'
  try {
    await loadAiConfig()
    if (!aiReady.value) {
      aiError.value = '尚未配置可用 AI 模型，请先前往「设置中心 → 判断依据与 AI 引擎」完成接入。'
      return
    }
    aiReport.value = await runFolderAiAnalysis(stats.value)
  } catch (e: unknown) {
    aiError.value = e instanceof Error ? e.message : String(e || 'AI 诊断失败')
  } finally {
    aiLoading.value = false
  }
}

function enrichPending() {
  if (!stats.value || !stats.value.pendingCards.length || !store.data) return
  void runAutoEnrichQueue(store.data, stats.value.pendingCards, {
    onCardDone: () => { store.persist() },
  })
  showToast(`已启动「${stats.value.folder.name}」${stats.value.pendingCards.length} 张待赋能卡后台直写`)
}

function copyMarkdown() {
  if (!stats.value) return
  const md = folderReportToMarkdown(stats.value, aiReport.value)
  navigator.clipboard?.writeText(md).then(
    () => showToast('常用夹诊断报告已复制为 Markdown'),
    () => showToast('复制失败，请检查剪贴板权限'),
  )
}

function downloadMarkdown() {
  if (!stats.value) return
  const md = folderReportToMarkdown(stats.value, aiReport.value)
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `常用夹诊断_${stats.value.folder.name}.md`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <Modal :open="open && !!stats" width="760px" @close="emit('close')">
    <template #title>
      常用夹专项诊断 · {{ stats?.folder.name }}
    </template>

    <div v-if="stats" class="fdm-body">
      <div class="fdm-kpis">
        <div class="fdm-kpi">
          <strong>{{ stats.totalCount }}</strong>
          <span>夹内资源（跨夹 {{ stats.overlapCount }}）</span>
        </div>
        <div class="fdm-kpi">
          <strong>{{ stats.enrichRate }}%</strong>
          <span>AI 赋能覆盖（{{ stats.enrichedCount }}/{{ stats.totalCount }}）</span>
        </div>
        <div class="fdm-kpi">
          <strong>{{ stats.totalCalls }}</strong>
          <span>累计调出（已用 {{ stats.usedCount }} 张）</span>
        </div>
        <div class="fdm-kpi warn">
          <strong>{{ stats.unusedCount }}</strong>
          <span>一次未用（占 {{ stats.unusedRate }}%）</span>
        </div>
      </div>

      <div class="fdm-toolbar">
        <div class="fdm-tabs">
          <button type="button" class="fdm-tab" :class="{ active: activeTab === 'overview' }" @click="activeTab = 'overview'">
            结构与主力卡
          </button>
          <button type="button" class="fdm-tab" :class="{ active: activeTab === 'unused' }" @click="activeTab = 'unused'">
            一次未用（{{ stats.unusedCount }}）
          </button>
          <button type="button" class="fdm-tab" :class="{ active: activeTab === 'ai' }" @click="activeTab = 'ai'">
            ✦ AI 专项解读
          </button>
        </div>
        <div class="fdm-actions">
          <button
            v-if="stats.pendingCards.length > 0"
            type="button"
            class="fdm-btn"
            @click="enrichPending"
          >
            ✦ 补齐 {{ stats.pendingCards.length }} 张待赋能
          </button>
          <button
            type="button"
            class="fdm-btn primary"
            :disabled="aiLoading || !stats.totalCount"
            @click="runDiagnosis"
          >
            {{ aiLoading ? 'AI 深度分析中…' : (aiReport ? '↻ 重新 AI 诊断' : '✦ 发起 AI 专项诊断') }}
          </button>
        </div>
      </div>

      <div v-if="activeTab === 'overview'" class="fdm-panel">
        <div class="fdm-sec-title">子标签分布（Top {{ stats.topTags.length }}）</div>
        <div v-if="stats.topTags.length" class="fdm-tags">
          <span v-for="t in stats.topTags" :key="t.name" class="fdm-tag-pill">
            #{{ t.name }} · {{ t.count }} 张（未用 {{ t.unusedCount }}）
          </span>
        </div>
        <div v-else class="fdm-empty">暂无标签分布数据</div>

        <div class="fdm-sec-title" style="margin-top: 14px;">高频主力资源（Top {{ stats.topUsedCards.length }}）</div>
        <div v-if="stats.topUsedCards.length" class="fdm-list">
          <button
            v-for="r in stats.topUsedCards"
            :key="r.id"
            type="button"
            class="fdm-row"
            @click="emit('open-card', r)"
          >
            <span class="fdm-row-title">{{ r.title }}</span>
            <span class="fdm-row-meta">调出 {{ r.callCount || 0 }} 次</span>
          </button>
        </div>
        <div v-else class="fdm-empty">该常用夹内的资源卡暂未被调出过。</div>
      </div>

      <div v-else-if="activeTab === 'unused'" class="fdm-panel">
        <div class="fdm-sec-title">采集后一次也没用过的资源（共 {{ stats.unusedCount }} 张）</div>
        <div v-if="stats.unusedCards.length" class="fdm-list">
          <button
            v-for="r in stats.unusedCards"
            :key="r.id"
            type="button"
            class="fdm-row"
            @click="emit('open-card', r)"
          >
            <div class="fdm-row-main">
              <span class="fdm-row-title">{{ r.title }}</span>
              <span class="fdm-row-sub">{{ (r.usageScenario || r.description || r.link || '点击查看详情').slice(0, 80) }}</span>
            </div>
            <span class="fdm-row-badge">0 次调出</span>
          </button>
        </div>
        <div v-else class="fdm-empty">太棒了，该常用夹内的资源卡全部已被实际使用过。</div>
      </div>

      <div v-else class="fdm-panel">
        <div v-if="aiLoading" class="fdm-empty">正在读取本夹 {{ stats.totalCount }} 张资源卡并生成能力拼图与使用诊断…</div>
        <div v-else-if="aiError" class="fdm-error">{{ aiError }}</div>
        <div v-else-if="aiReport" class="fdm-report">{{ aiReport }}</div>
        <div v-else class="fdm-empty">
          点击右上角「✦ 发起 AI 专项诊断」，系统将结合你的个人判断依据，分析本夹的能力覆盖拼图、重叠卡片与沉睡激活建议。
        </div>
      </div>
    </div>

    <template #footer>
      <button type="button" class="fdm-btn" @click="copyMarkdown">复制 Markdown</button>
      <button type="button" class="fdm-btn" @click="downloadMarkdown">导出 .md</button>
      <button type="button" class="fdm-btn primary" @click="emit('close')">关闭</button>
    </template>
  </Modal>
</template>

<style scoped>
.fdm-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.fdm-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.fdm-kpi {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fdm-kpi strong {
  font-size: 20px;
  font-weight: 700;
  color: var(--text);
}
.fdm-kpi.warn strong {
  color: var(--accent-ink);
}
.fdm-kpi span {
  font-size: 12px;
  color: var(--text-3);
}
.fdm-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.fdm-tabs {
  display: inline-flex;
  gap: 6px;
}
.fdm-tab {
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
}
.fdm-tab.active {
  background: var(--accent-light);
  color: var(--accent-ink);
  border-color: color-mix(in srgb, var(--accent) 36%, transparent);
  font-weight: 600;
}
.fdm-actions {
  display: inline-flex;
  gap: 8px;
}
.fdm-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
}
.fdm-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
}
.fdm-btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
  font-weight: 600;
}
.fdm-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.fdm-panel {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  max-height: 360px;
  overflow-y: auto;
}
.fdm-sec-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 8px;
}
.fdm-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.fdm-tag-pill {
  font-size: 12px;
  color: var(--text-2);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 3px 9px;
}
.fdm-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fdm-row {
  width: 100%;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}
.fdm-row:hover {
  border-color: var(--accent);
}
.fdm-row-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.fdm-row-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fdm-row-sub {
  font-size: 12px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fdm-row-meta {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}
.fdm-row-badge {
  font-size: 11.5px;
  color: var(--accent-ink);
  background: var(--accent-light);
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.fdm-report {
  white-space: pre-wrap;
  font-size: 13px;
  line-height: 1.72;
  color: var(--text);
}
.fdm-error {
  font-size: 13px;
  color: var(--danger);
}
.fdm-empty {
  font-size: 13px;
  color: var(--text-3);
  padding: 18px 8px;
  text-align: center;
}
</style>
