<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import type { DailyStats } from '@/shared/utils/dailyStats'
import { longestStreak, yearAgg } from '@/shared/utils/reviewReport'
import {
  computeZhiyuanIndex,
  zhiyuanGradeBandOf,
  zhiyuanNextGradeBandOf,
  type ZhiyuanIndexDimension,
  type ZhiyuanIndexResult,
} from '@/shared/analytics/zhiyuanIndex'
import type { CardAnalysisModel } from '@/newtab/views/useCardAnalysis'

const props = withDefaults(defineProps<{
  analysis: CardAnalysisModel
  stats: DailyStats
  year: number
  entropy: number
  todayImport: number
  section?: 'index' | 'health' | 'full'
  refreshing?: boolean
  lastUpdatedAt?: number
  refreshError?: string
}>(), {
  section: 'full',
  refreshing: false,
  lastUpdatedAt: 0,
  refreshError: '',
})

const emit = defineEmits<{
  (e: 'drill', key: 'all' | 'effective-support' | 'focus' | 'yr-active' | 'yr-streak' | 'yr-high' | 'kind-resource' | 'kind-task' | 'kind-curiosity' | 'kind-topic'): void
  (e: 'tag'): void
  (e: 'month-added', scope: 'month' | 'import'): void
  (e: 'index-help', index: ZhiyuanIndexResult): void
  (e: 'refresh'): void
}>()

const ya = computed(() => yearAgg(props.stats, props.year))
const streak = computed(() => longestStreak(props.stats, props.year))
const total = computed(() => props.analysis.inventory.total)
const kinds = computed(() => props.analysis.inventory.counts)
const topTags = computed(() => props.analysis.inventory.tagDistribution.slice(0, 4))
const zhiyuanIndex = computed(() => computeZhiyuanIndex(props.analysis, props.stats, props.year))
const gradeBand = computed(() => zhiyuanGradeBandOf(zhiyuanIndex.value.score))
const nextGradeBand = computed(() => zhiyuanNextGradeBandOf(zhiyuanIndex.value.score))
const pointsToNextGrade = computed(() => {
  const next = nextGradeBand.value
  return next ? Math.max(0, next.min - zhiyuanIndex.value.score) : 0
})
const weakestDimension = computed<ZhiyuanIndexDimension>(() =>
  zhiyuanIndex.value.dimensions.reduce((weakest, dimension) => {
    const ratio = dimension.score / Math.max(1, dimension.max)
    const weakestRatio = weakest.score / Math.max(1, weakest.max)
    return ratio < weakestRatio ? dimension : weakest
  }))
const weakestTip = computed(() => {
  const tips: Record<ZhiyuanIndexDimension['key'], string> = {
    capture: '本月优先入池 3–5 张可复用资源，并补齐标签。',
    recall: '从高价值冷却里挑 3 张，在任务或选题中实际调出一次。',
    curation: '给待推进任务补有效资源支撑，或把已求证好奇心转成行动。',
    closure: '把三件事安排压到能完成的范围，先关闭已在做的任务。',
    rhythm: '连续 7 天至少完成一次卡片动作，先建立稳定节律。',
  }
  return tips[weakestDimension.value.key]
})
const refreshTimeLabel = computed(() => {
  if (!props.lastUpdatedAt) return '尚未手动刷新'
  return `更新于 ${new Date(props.lastUpdatedAt).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`
})

type IndexTab = 'overview' | 'grade'
const indexTab = ref<IndexTab>('overview')
const INDEX_TABS: IndexTab[] = ['overview', 'grade']

function setIndexTab(tab: IndexTab, moveFocus = false): void {
  indexTab.value = tab
  if (!moveFocus) return
  requestAnimationFrame(() => document.getElementById(`zy-index-tab-${tab}`)?.focus())
}

function onIndexTabKeydown(event: KeyboardEvent, current: IndexTab): void {
  const index = INDEX_TABS.indexOf(current)
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    setIndexTab(INDEX_TABS[(index + 1) % INDEX_TABS.length], true)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    setIndexTab(INDEX_TABS[(index - 1 + INDEX_TABS.length) % INDEX_TABS.length], true)
  } else if (event.key === 'Home') {
    event.preventDefault()
    setIndexTab(INDEX_TABS[0], true)
  } else if (event.key === 'End') {
    event.preventDefault()
    setIndexTab(INDEX_TABS[INDEX_TABS.length - 1], true)
  }
}

const composition = computed(() => {
  const sum = Math.max(1, total.value)
  return [
    { key: 'resource', label: '资源', count: kinds.value.resource, pct: Math.round(kinds.value.resource / sum * 100), drill: 'kind-resource' as const },
    { key: 'task', label: '任务', count: kinds.value.task, pct: Math.round(kinds.value.task / sum * 100), drill: 'kind-task' as const },
    { key: 'curiosity', label: '好奇心', count: kinds.value.curiosity, pct: Math.round(kinds.value.curiosity / sum * 100), drill: 'kind-curiosity' as const },
    { key: 'topic', label: '选题', count: kinds.value.topic, pct: Math.round(kinds.value.topic / sum * 100), drill: 'kind-topic' as const },
  ]
})

const assetPair = computed(() => [
  {
    key: 'active12m',
    value: props.analysis.inventory.active12m,
    suffix: '张',
    label: '近 12 个月活跃资产',
    note: '有真实创建 / 修改 / 调用 / 完成活动',
    tone: 'accent',
    drill: '',
  },
  {
    key: 'cooling',
    value: props.analysis.inventory.highValueCooling,
    suffix: '张',
    label: '高价值冷却 · 待唤醒',
    note: '生命周期冷却 · 历史调用 ≥ 3',
    tone: 'warn',
    drill: 'yr-high' as const,
  },
])

const actionPair = computed(() => {
  const taskCount = props.analysis.task.liveCount
  const supportCount = props.analysis.evidence.effectiveTaskSupportCount
  const supportRate = props.analysis.evidence.effectiveTaskSupportRate
  return [
    {
      key: 'support',
      value: supportRate,
      suffix: '%',
      label: '任务有有效资源支撑',
      note: `${supportCount} / ${taskCount} 张活任务挂载资源证据`,
      tone: 'success',
      drill: 'effective-support' as const,
    },
    {
      key: 'focus',
      value: props.analysis.focusShare,
      suffix: '%',
      label: '近 30 天精力落主攻',
      note: '有效动作中归属主攻项目的占比',
      tone: 'info',
      drill: 'focus' as const,
    },
  ]
})

function emitMetric(key: string): void {
  if (key === 'effective-support' || key === 'focus' || key === 'yr-high') {
    emit('drill', key)
  }
}
</script>

<template>
  <!-- V4.8.1 §1 右锚：知源指数 + 在库构成（与年度热力图首屏并置） -->
  <section v-if="section === 'index' || section === 'full'" class="pi-mod pi-index-card"
    :class="{ 'is-tabbed': section === 'index' }" aria-label="知源指数与全库卡片总览">
    <template v-if="section === 'index'">
      <div class="zy-index-tabbar">
        <div class="zy-index-tabs" role="tablist" aria-label="知源指数视图">
          <button id="zy-index-tab-overview" type="button" class="zy-index-tab" :class="{ on: indexTab === 'overview' }"
            role="tab" :aria-selected="indexTab === 'overview'" aria-controls="zy-index-panel-overview"
            :tabindex="indexTab === 'overview' ? 0 : -1" @click="setIndexTab('overview')"
            @keydown="onIndexTabKeydown($event, 'overview')">
            指数总览
          </button>
          <button id="zy-index-tab-grade" type="button" class="zy-index-tab" :class="{ on: indexTab === 'grade' }"
            role="tab" :aria-selected="indexTab === 'grade'" aria-controls="zy-index-panel-grade"
            :tabindex="indexTab === 'grade' ? 0 : -1" @click="setIndexTab('grade')"
            @keydown="onIndexTabKeydown($event, 'grade')">
            档位解读
          </button>
        </div>
        <div class="zy-index-tabbar-side">
          <span class="zy-refresh-time" :class="{ 'is-error': refreshError }" :title="refreshError || refreshTimeLabel">
            {{ refreshError ? '刷新失败 · 已保留旧数据' : refreshTimeLabel }}
          </span>
          <button type="button" class="zy-refresh-btn" data-pi-index-refresh
            :disabled="refreshing" :aria-busy="refreshing"
            :title="refreshing ? '正在重读事件与错误日志' : '重读事件与错误日志，刷新指数卡数据'"
            @click="emit('refresh')">
            <span v-if="refreshing" class="zy-refresh-dot" aria-hidden="true" />
            {{ refreshing ? '刷新中…' : '⟳ 刷新' }}
          </button>
        </div>
      </div>

      <div class="zy-index-brief">
        <div class="zy-score-block">
          <span class="zy-kicker-row">
            <span class="zy-kicker">知源指数</span>
            <button type="button" class="zy-help-btn" title="查看知源指数计算明细" aria-label="查看知源指数计算明细"
              @click="emit('index-help', zhiyuanIndex)">
              <Icon name="info" :size="12" />
            </button>
          </span>
          <div class="zy-score-line">
            <strong>{{ zhiyuanIndex.score }}</strong>
            <span class="zy-score-max">/100</span>
            <button type="button" class="zy-grade-jump"
              :title="`当前档位 ${gradeBand.name}（${gradeBand.rangeLabel} 分）；点击查看档位解读`"
              @click="setIndexTab('grade')">
              <b>{{ gradeBand.name }}</b>
              <em>{{ nextGradeBand ? `距下一档 ${pointsToNextGrade} 分` : '已封顶' }}</em>
            </button>
          </div>
        </div>
        <div class="zy-stock-mini">
          <button type="button" class="zy-stock-total-btn" title="打开全库卡片明细" @click="emit('drill', 'all')">
            <b>{{ total.toLocaleString() }}</b>
            <small>张在库</small>
          </button>
          <div class="zy-stock-badges">
            <button type="button" class="zy-month-pill" title="打开本月新增卡片明细" @click="emit('month-added', 'month')">
              本月 +{{ analysis.inventory.monthAdded }}
            </button>
            <button v-if="todayImport > 0" type="button" class="pi-imp-badge zy-import-pill"
              :title="`今日导入 ${todayImport} 张卡；导入继承原创建时间，不计入今天新建`"
              @click="emit('month-added', 'import')">
              <Icon name="upload" :size="11" /> 导 {{ todayImport }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="indexTab === 'overview'" id="zy-index-panel-overview" class="zy-tab-pane"
        role="tabpanel" aria-labelledby="zy-index-tab-overview">
        <div class="zy-dims">
          <div
            v-for="dim in zhiyuanIndex.dimensions"
            :key="dim.key"
            class="zy-dim"
            :title="`${dim.label}：${dim.score}/${dim.max} 分（${dim.detail}）`"
          >
            <span>{{ dim.label }}</span>
            <b>{{ dim.score }}<small>/{{ dim.max }}</small></b>
            <i><em :style="{ width: Math.round(dim.score / Math.max(1, dim.max) * 100) + '%' }" /></i>
          </div>
        </div>

        <p class="zy-rule-note zy-sr-only" :title="zhiyuanIndex.formulaNote">{{ zhiyuanIndex.formulaNote }}</p>

        <div class="zy-stock-foot">
          <div class="pi-pulse-track" aria-hidden="true">
            <i v-for="item in composition" :key="item.key" :class="`is-${item.key}`" :style="{ width: item.pct + '%' }" />
          </div>
          <div class="zy-stock-legend">
            <div class="pi-pulse-legend">
              <button v-for="item in composition" :key="item.key" type="button" :title="`打开${item.label}卡明细（${item.count} 张）`"
                @click="emit('drill', item.drill)">
                <i :class="`is-${item.key}`" />{{ item.label }} <b>{{ item.count }}</b>
              </button>
            </div>
            <button type="button" class="zy-tag-btn" :title="topTags.length ? `高频标签：${topTags.map(t => t.tag).join(' · ')}` : '查看标签分布'" @click="emit('tag')">
              标签分布 <b>{{ entropy.toFixed(1) }} bit</b>
            </button>
          </div>
        </div>
      </div>

      <div v-else id="zy-index-panel-grade" class="zy-tab-pane zy-grade-pane"
        role="tabpanel" aria-labelledby="zy-index-tab-grade">
        <section class="zy-grade-panel" aria-label="知源指数档位与提升提示">
          <div class="zy-grade-main">
            <span class="zy-grade-kicker">当前档位 · {{ gradeBand.rangeLabel }} 分</span>
            <strong>{{ gradeBand.name }}</strong>
            <p>{{ gradeBand.explanation }}</p>
          </div>
          <div class="zy-grade-next">
            <span>{{ nextGradeBand ? '距下一档' : '最高档位' }}</span>
            <b v-if="nextGradeBand">还差 {{ pointsToNextGrade }} 分</b>
            <b v-else>已封顶</b>
            <small v-if="nextGradeBand">{{ nextGradeBand.name }} · {{ nextGradeBand.rangeLabel }}</small>
            <small v-else>继续保持采集、复用与闭环的正循环</small>
          </div>
          <div class="zy-grade-weak">
            <span>当前最短板</span>
            <b>{{ weakestDimension.label }} {{ weakestDimension.score }} / {{ weakestDimension.max }}</b>
            <small>{{ weakestTip }}</small>
          </div>
        </section>

        <div class="zy-grade-foot">
          <span title="本轮优先动作">本轮优先：{{ weakestTip }}</span>
          <button type="button" @click="emit('index-help', zhiyuanIndex)">查看 {{ zhiyuanIndex.score }} 分怎么来的 ›</button>
        </div>

        <p class="zy-rule-note zy-sr-only" :title="zhiyuanIndex.formulaNote">{{ zhiyuanIndex.formulaNote }}</p>
      </div>
    </template>

    <template v-else>
      <div class="zy-head-row">
        <div>
          <span class="zy-kicker-row">
            <span class="zy-kicker">知源指数 · 综合价值</span>
            <button type="button" class="zy-help-btn" title="查看知源指数计算明细" aria-label="查看知源指数计算明细"
              @click="emit('index-help', zhiyuanIndex)">
              <Icon name="info" :size="13" />
            </button>
          </span>
          <div class="zy-score-big">
            <strong>{{ zhiyuanIndex.score }}</strong>
            <span>/ 100</span>
          </div>
        </div>
        <div class="zy-head-side">
          <div class="zy-refresh-row">
            <span class="zy-refresh-time" :class="{ 'is-error': refreshError }"
              :title="refreshError || refreshTimeLabel">
              {{ refreshError ? '刷新失败 · 已保留旧数据' : refreshTimeLabel }}
            </span>
            <button type="button" class="zy-refresh-btn" data-pi-index-refresh
              :disabled="refreshing" :aria-busy="refreshing"
              :title="refreshing ? '正在重读事件与错误日志' : '重读事件与错误日志，刷新指数卡数据'"
              @click="emit('refresh')">
              <span v-if="refreshing" class="zy-refresh-dot" aria-hidden="true" />
              {{ refreshing ? '刷新中…' : '⟳ 刷新' }}
            </button>
          </div>
          <div class="zy-stock-mini">
            <button type="button" class="zy-stock-total-btn" title="打开全库卡片明细" @click="emit('drill', 'all')">
              <b>{{ total.toLocaleString() }}</b>
              <small>张在库</small>
            </button>
            <div class="zy-stock-badges">
              <button type="button" class="zy-month-pill" title="打开本月新增卡片明细" @click="emit('month-added', 'month')">
                本月 +{{ analysis.inventory.monthAdded }}
              </button>
              <button v-if="todayImport > 0" type="button" class="zy-import-pill pi-imp-badge"
                :title="`今日导入 ${todayImport} 张卡；导入继承原创建时间，不计入今天新建`"
                @click="emit('month-added', 'import')">
                <Icon name="upload" :size="11" /> 导 {{ todayImport }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <section class="zy-grade-panel" aria-label="知源指数档位与提升提示">
        <div class="zy-grade-main">
          <span class="zy-grade-kicker">当前档位 · {{ gradeBand.rangeLabel }} 分</span>
          <strong>{{ gradeBand.name }}</strong>
          <p>{{ gradeBand.explanation }}</p>
        </div>
        <div class="zy-grade-next">
          <span>{{ nextGradeBand ? '距下一档' : '最高档位' }}</span>
          <b v-if="nextGradeBand">还差 {{ pointsToNextGrade }} 分</b>
          <b v-else>已封顶</b>
          <small v-if="nextGradeBand">{{ nextGradeBand.name }} · {{ nextGradeBand.rangeLabel }}</small>
          <small v-else>继续保持采集、复用与闭环的正循环</small>
        </div>
        <div class="zy-grade-weak">
          <span>当前最短板</span>
          <b>{{ weakestDimension.label }} {{ weakestDimension.score }} / {{ weakestDimension.max }}</b>
          <small>{{ weakestTip }}</small>
        </div>
      </section>

      <div class="zy-dims">
        <div
          v-for="dim in zhiyuanIndex.dimensions"
          :key="dim.key"
          class="zy-dim"
          :title="`${dim.label}：${dim.score}/${dim.max} 分（${dim.detail}）`"
        >
          <span>{{ dim.label }}</span>
          <b>{{ dim.score }}<small>/{{ dim.max }}</small></b>
          <i><em :style="{ width: Math.round(dim.score / Math.max(1, dim.max) * 100) + '%' }" /></i>
        </div>
      </div>

      <p class="zy-rule-note">{{ zhiyuanIndex.formulaNote }}</p>

      <div class="zy-stock-foot">
        <div class="pi-pulse-track" aria-hidden="true">
          <i v-for="item in composition" :key="item.key" :class="`is-${item.key}`" :style="{ width: item.pct + '%' }" />
        </div>
        <div class="zy-stock-legend">
          <div class="pi-pulse-legend">
            <button v-for="item in composition" :key="item.key" type="button" :title="`打开${item.label}卡明细（${item.count} 张）`"
              @click="emit('drill', item.drill)">
              <i :class="`is-${item.key}`" />{{ item.label }} <b>{{ item.count }}</b>
            </button>
          </div>
          <button type="button" class="zy-tag-btn" :title="topTags.length ? `高频标签：${topTags.map(t => t.tag).join(' · ')}` : '查看标签分布'" @click="emit('tag')">
            标签分布 <b>{{ entropy.toFixed(1) }} bit</b>
          </button>
        </div>
      </div>
    </template>
  </section>

  <!-- V4.8.1 §2：2+2 语义分组健康带（资产活水 ↔ 行动对齐，替代 4 张独立白盒） -->
  <section v-if="section === 'health' || section === 'full'" class="pi-mod pi-pulse-strip" aria-label="全库健康双组对照">
    <div class="pulse-group">
      <div class="pulse-group-head">
        <span class="pulse-group-title">资产活水 · 存量与唤醒</span>
        <div class="pulse-mini-facts">
          <button type="button" title="有卡片行动的天数" @click="emit('drill', 'yr-active')">本年活跃 <b>{{ ya.act }} 天</b></button>
          <button type="button" title="连续有卡片行动的最长跨度" @click="emit('drill', 'yr-streak')">最长连续 <b>{{ streak }} 天</b></button>
        </div>
      </div>
      <div class="pulse-pair">
        <template v-for="m in assetPair" :key="m.key">
          <button v-if="m.drill" type="button" class="pulse-kpi clickable" :class="`tone-${m.tone}`" :title="`${m.note} · 点击看明细`" @click="emitMetric(m.drill)">
            <strong>{{ m.value }}<small>{{ m.suffix }}</small></strong>
            <span>{{ m.label }}</span>
            <em>{{ m.note }}</em>
          </button>
          <div v-else class="pulse-kpi" :class="`tone-${m.tone}`" :title="m.note">
            <strong>{{ m.value }}<small>{{ m.suffix }}</small></strong>
            <span>{{ m.label }}</span>
            <em>{{ m.note }}</em>
          </div>
        </template>
      </div>
    </div>

    <div class="pulse-divider" aria-hidden="true" />

    <div class="pulse-group">
      <div class="pulse-group-head">
        <span class="pulse-group-title">行动对齐 · 证据与主攻</span>
        <span class="pulse-mini-note">有效动作 <b>{{ ya.acts }}</b> · 峰值 <b>{{ ya.peak ? `${ya.peak[1]}分` : '—' }}</b> · P90 <b>{{ ya.p90 }}</b> · 调出完整起始日 <b>{{ stats.fullSince || '—' }}</b></span>
      </div>
      <div class="pulse-pair">
        <button v-for="m in actionPair" :key="m.key" type="button" class="pulse-kpi clickable" :class="`tone-${m.tone}`" :title="`${m.note} · 点击看明细`" @click="emitMetric(m.drill)">
          <strong>{{ m.value }}<small>{{ m.suffix }}</small></strong>
          <span>{{ m.label }}</span>
          <em>{{ m.note }}</em>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped src="./PiLibraryPulse.index.css"></style>

<style scoped>
/* ===== V4.8.1 §2：2+2 语义分组健康带 ===== */
.pi-pulse-strip {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1fr);
  align-items: stretch;
  gap: 18px;
  padding: 14px 18px;
}
.pulse-divider { background: var(--border); }
.pulse-group { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pulse-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.pulse-group-title {
  color: var(--text-3);
  font-size: var(--fs-tiny);
  font-weight: 700;
  letter-spacing: var(--tracking-kicker);
}
.pulse-mini-facts {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pulse-mini-facts button {
  padding: 1px 5px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
}
.pulse-mini-facts button:hover { background: var(--surface-2); color: var(--accent-ink); }
.pulse-mini-facts b,
.pulse-mini-note b { color: var(--text-2); font-variant-numeric: tabular-nums; }
.pulse-mini-note { color: var(--text-3); font-size: var(--fs-micro); }

.pulse-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.pulse-kpi {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 9px 12px;
  border: 0;
  border-left: 2.5px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: inherit;
  font: inherit;
  text-align: left;
  transition: background-color var(--dur-fast);
}
.pulse-kpi.clickable { cursor: pointer; }
.pulse-kpi.clickable:hover { background: var(--accent-light); }
.pulse-kpi strong {
  color: var(--text);
  font-size: var(--fs-display);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -.02em;
  font-variant-numeric: tabular-nums;
}
.pulse-kpi strong small {
  margin-left: 2px;
  color: var(--text-3);
  font-size: var(--fs-caption);
  font-weight: 600;
}
.pulse-kpi span {
  color: var(--text-2);
  font-size: var(--fs-caption);
  font-weight: 650;
}
.pulse-kpi em {
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-style: normal;
  line-height: 1.4;
}
.tone-warn { border-left-color: var(--warning); }
.tone-warn strong { color: var(--warning); }
.tone-success { border-left-color: var(--success); }
.tone-success strong { color: var(--success); }
.tone-info { border-left-color: var(--info-blue); }
.tone-info strong { color: var(--info-blue); }

@media (max-width: 980px) {
  .zy-grade-panel { grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); }
  .zy-grade-weak { grid-column: 1 / -1; }
  .pi-pulse-strip { grid-template-columns: 1fr; gap: 14px; }
  .pulse-divider { height: 1px; width: 100%; }
}
@media (max-width: 640px) {
  .zy-head-row { flex-direction: column; }
  .zy-head-side { width: 100%; align-items: stretch; }
  .zy-refresh-row { justify-content: space-between; }
  .zy-refresh-time { max-width: none; }
  .zy-stock-mini { align-items: flex-start; }
  .zy-grade-panel { grid-template-columns: 1fr; }
  .zy-grade-weak { grid-column: auto; }
  .zy-dims { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pulse-pair { grid-template-columns: 1fr; }
}
</style>
