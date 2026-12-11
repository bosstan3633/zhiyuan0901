<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CompassMeta } from '../../views/compassMeta'
import type { Project } from '@/shared/models'

const props = defineProps<{
  collapsed: boolean
  resizing?: boolean
  visionText: string
  missionText: string
  meta: CompassMeta
  viewMode: 'tower' | 'pano' | 'curation'
  activeLayerView: 1 | 2 | 3 | 5 | 6 | null
  dirFilter: string
  activeProjectId: string
  riskOnly: boolean
  hasActiveFilter: boolean
}>()

const emit = defineEmits<{
  (e: 'collapse'): void
  (e: 'open-layer', lv: 1 | 2): void
  (e: 'open-list', lv: 3 | 5 | 6): void
  (e: 'locate-layer', lv: 4): void
  (e: 'select-goal', dirId: string): void
  (e: 'select-project', projId: string): void
  (e: 'toggle-risk'): void
  (e: 'open-risk-modal'): void
  (e: 'clear-filters'): void
}>()

const TERM_MAP: Record<string, string> = {
  long: '远期',
  mid: '中期',
  short: '近期',
}

const collapsedGoals = ref<Record<string, boolean>>({})

function toggleGoalCollapse(dirId: string) {
  collapsedGoals.value = {
    ...collapsedGoals.value,
    [dirId]: !collapsedGoals.value[dirId],
  }
}

const topicCount = computed(() => {
  const ids = new Set<string>()
  for (const g of props.meta.dirs) {
    for (const pm of g.projects) {
      for (const tp of pm.topics) ids.add(tp.id)
    }
  }
  return ids.size
})

const ledgerItems = computed(() => [
  { num: 1 as const, name: '愿景', val: String(props.meta.counts.vision), sub: '' },
  { num: 2 as const, name: '使命', val: String(props.meta.counts.mission), sub: '' },
  { num: 3 as const, name: '目标', val: String(props.meta.counts.dirs), sub: '' },
  { num: 4 as const, name: '项目', val: String(props.meta.counts.projects), sub: '' },
  { num: 5 as const, name: '指标', val: String(props.meta.counts.metrics), sub: '' },
  {
    num: 6 as const,
    name: '任务/果',
    val: String(props.meta.counts.tasks),
    sub: topicCount.value > 0 ? `+${topicCount.value}果` : '',
  },
])

function onLedgerClick(num: 1 | 2 | 3 | 4 | 5 | 6) {
  if (num === 1 || num === 2) emit('open-layer', num)
  else if (num === 4) emit('locate-layer', 4)
  else emit('open-list', num)
}

function projectById(projects: Project[], id: string): Project | undefined {
  return projects.find(p => p.id === id)
}
</script>

<template>
  <aside class="command-rail" :class="{ collapsed, resizing }" aria-label="战略命令栏">
    <div class="rail-topbar">
      <div class="rail-topbar-title">
        <span class="rail-topbar-icon" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="8" cy="8" r="6" />
            <polygon points="10.4,5.6 9.1,9.1 5.6,10.4 6.9,6.9" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <span>战略命令栏</span>
      </div>
      <button
        type="button"
        class="rail-collapse-btn"
        title="收起战略命令栏"
        aria-label="收起战略命令栏"
        @click="emit('collapse')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="2" y="2.5" width="12" height="11" rx="2" />
          <line x1="6" y1="2.5" x2="6" y2="13.5" />
          <path d="M10.5 6.2L8.7 8l1.8 1.8" />
        </svg>
      </button>
    </div>

    <div class="rail-scroll">
      <button
        type="button"
        class="rail-anchor"
        :class="{ active: activeLayerView === 1 || activeLayerView === 2 }"
        title="点击展开并编辑 L1 愿景与 L2 使命"
        @click="emit('open-layer', 1)"
      >
        <div class="rail-anchor-head">
          <span class="rail-anchor-badge">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 1.2l1.8 4.4 4.7.4-3.6 3.1 1.1 4.6L8 11.2l-4 2.5 1.1-4.6L1.5 6l4.7-.4L8 1.2z" />
            </svg>
            <span>L1–L2 北极星锚点</span>
          </span>
          <span class="rail-edit-pill">编辑</span>
        </div>
        <div class="rail-anchor-vision">{{ visionText || '点击设定你的长期愿景…' }}</div>
        <div class="rail-anchor-divider" />
        <div class="rail-anchor-mission">{{ missionText || '点击设定你的核心使命…' }}</div>
      </button>

      <div class="rail-ledger">
        <div class="rail-section-title">
          <span>六层单源账本</span>
          <span class="rail-section-sub">点击下钻清单</span>
        </div>
        <div class="ledger-grid" role="group" aria-label="六层单源账本">
          <button
            v-for="item in ledgerItems"
            :key="item.num"
            type="button"
            class="ledger-cell"
            :class="{ active: activeLayerView === item.num }"
            @click="onLedgerClick(item.num)"
          >
            <div class="ledger-cell-top">
              <span class="ledger-l-tag">L{{ item.num }}</span>
              <span>{{ item.name }}</span>
            </div>
            <div class="ledger-cell-val">
              <span>{{ item.val }}</span>
              <span v-if="item.sub" class="ledger-cell-sub">{{ item.sub }}</span>
            </div>
          </button>
        </div>
      </div>

      <div class="rail-tree-wrap">
        <div class="rail-tree-head">
          <span class="rail-eyebrow">目标 › 项目大纲</span>
          <button
            v-if="hasActiveFilter"
            type="button"
            class="rail-reset-btn"
            @click="emit('clear-filters')"
          >显示全部</button>
        </div>

        <div v-if="!meta.dirs.length" class="rail-tree-empty">暂无战略目标</div>
        <div v-for="g in meta.dirs" :key="g.dir.id" class="tree-goal">
          <div
            class="tree-goal-row"
            :class="{ filtered: dirFilter === g.dir.id }"
            role="button"
            tabindex="0"
            @click="emit('select-goal', g.dir.id)"
            @keydown.enter.prevent="emit('select-goal', g.dir.id)"
          >
            <button
              type="button"
              class="tree-chevron"
              :class="{ collapsed: !!collapsedGoals[g.dir.id] }"
              :aria-expanded="!collapsedGoals[g.dir.id]"
              title="展开/收起项目"
              @click.stop="toggleGoalCollapse(g.dir.id)"
            >
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M4.5 6.5L8 10l3.5-3.5" />
              </svg>
            </button>
            <span class="tree-goal-name" :title="g.dir.name">{{ g.dir.name || '未命名战略目标' }}</span>
            <span class="tree-goal-term">{{ TERM_MAP[g.dir.term || 'mid'] || '中期' }}</span>
          </div>

          <div v-if="!collapsedGoals[g.dir.id] && g.projects.length" class="tree-projects">
            <button
              v-for="pm in g.projects"
              :key="pm.id"
              type="button"
              class="tree-proj-row"
              :class="{
                active: activeProjectId === pm.id && !activeLayerView,
                'is-stalled': pm.stall,
              }"
              @click="emit('select-project', pm.id)"
            >
              <span
                class="tree-proj-dot"
                :class="{
                  stalled: pm.stall,
                  focused: !pm.stall && !!projectById(g.dir.projects, pm.id)?.isFocused,
                }"
                :title="pm.stall ? '停滞 14 天以上' : (projectById(g.dir.projects, pm.id)?.isFocused ? '主攻项目' : '进行中')"
              />
              <svg
                v-if="projectById(g.dir.projects, pm.id)?.pinned"
                class="tree-pin-svg"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-label="已置顶"
              >
                <path d="M9.8 1.6l4.6 4.6-1.1 1.1-1.3-.4-2.6 2.6.5 2.4-1.1 1.1-2.5-2.5-3.2 3.2-.9-.9 3.2-3.2-2.5-2.5 1.1-1.1 2.4.5 2.6-2.6-.4-1.3 1.1-1.1z" />
              </svg>
              <span class="tree-proj-name" :title="projectById(g.dir.projects, pm.id)?.name">
                {{ projectById(g.dir.projects, pm.id)?.name || '未命名项目' }}
              </span>
              <span class="tree-proj-prog">
                <span class="tree-mini-bar">
                  <span class="tree-mini-fill" :style="{ width: `${pm.pct}%` }" />
                </span>
                <span class="tree-proj-pct">{{ pm.pct }}%</span>
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="rail-footer">
      <div class="risk-card" :class="meta.counts.risk > 0 ? 'has-risk' : 'clean'">
        <div class="risk-status" :class="meta.counts.risk > 0 ? 'has-risk' : 'clean'">
          <svg v-if="meta.counts.risk > 0" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 2.2L14.2 13H1.8L8 2.2z" />
            <line x1="8" y1="6.2" x2="8" y2="9.2" />
            <circle cx="8" cy="11.2" r=".6" fill="currentColor" />
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            <path d="M5.5 8.2l1.8 1.8 3.4-3.6" />
          </svg>
          <span>{{ meta.counts.risk > 0 ? `${meta.counts.risk} 处断链` : '链路完整' }}</span>
        </div>
        <div class="rail-footer-actions">
          <button
            type="button"
            class="rf-btn"
            :class="{ active: riskOnly }"
            title="仅筛选存在断链的目标与项目"
            @click="emit('toggle-risk')"
          >筛选</button>
          <button
            type="button"
            class="rf-btn"
            title="打开完整断链清单"
            @click="emit('open-risk-modal')"
          >清单</button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped src="./CompassCommandRail.css"></style>
