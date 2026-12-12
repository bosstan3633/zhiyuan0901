<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import type { DailyStats } from '@/shared/utils/dailyStats'
import { yearAgg } from '@/shared/utils/reviewReport'
import {
  computeZhiyuanIndex,
  zhiyuanGradeBandOf,
  zhiyuanNextGradeBandOf,
  type ZhiyuanIndexDimension,
  type ZhiyuanIndexResult,
} from '@/shared/analytics/zhiyuanIndex'
import type { CardAnalysisKind, CardAnalysisModel } from '@/newtab/views/useCardAnalysis'

export type ProfileLens = 'overview' | 'analysis' | 'timeline' | 'lifecycle'

const props = withDefaults(defineProps<{
  collapsed: boolean
  activeLens: ProfileLens
  activeKind: CardAnalysisKind
  analysis: CardAnalysisModel
  stats: DailyStats
  year: number
  entropy: number
  todayImport: number
  timelineCount: number
  errorCount: number
  refreshing?: boolean
  lastUpdatedAt?: number
  refreshError?: string
}>(), {
  refreshing: false,
  lastUpdatedAt: 0,
  refreshError: '',
})

const emit = defineEmits<{
  (e: 'toggle-collapse'): void
  (e: 'select-lens', lens: ProfileLens): void
  (e: 'select-kind', kind: CardAnalysisKind): void
  (e: 'drill', key: 'all' | 'kind-resource' | 'kind-task' | 'kind-curiosity' | 'kind-topic'): void
  (e: 'month-added', scope: 'month' | 'import'): void
  (e: 'tag'): void
  (e: 'index-help', index: ZhiyuanIndexResult): void
  (e: 'open-log'): void
  (e: 'export-error'): void
  (e: 'refresh'): void
}>()

const ya = computed(() => yearAgg(props.stats, props.year))
const total = computed(() => props.analysis.inventory.total)
const kinds = computed(() => props.analysis.inventory.counts)
const highValueCooling = computed(() => props.analysis.inventory.highValueCooling)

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
    enrich: '点击「一键 AI 赋能」，免审核自动补齐用途说明与标签。',
    recall: '从高价值冷却里挑 3 张，在实际工作流中重新调出一次。',
    tags: '补齐未打标资源，清理孤立标签让词表更聚焦。',
    curation: '将高频复用资源挂入策展台专题，完成资产到交付的转化。',
    closure: '把三件事安排压到能完成的范围，先关闭已在做的任务。',
    rhythm: '连续 7 天至少完成一次卡片动作，先建立稳定节律。',
  }
  return tips[weakestDimension.value.key]
})

const refreshTimeLabel = computed(() => {
  if (!props.lastUpdatedAt) return '本机单源'
  return new Date(props.lastUpdatedAt).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
})

const bentoItems = computed<Array<{ key: CardAnalysisKind; label: string; count: number }>>(() => [
  { key: 'resource', label: '资源', count: kinds.value.resource },
  { key: 'task', label: '任务', count: kinds.value.task },
  { key: 'curiosity', label: '好奇心', count: kinds.value.curiosity },
  { key: 'topic', label: '选题', count: kinds.value.topic },
])

const gradeOpen = ref(false)
const gradeWrapRef = ref<HTMLElement | null>(null)

function onDocClick(event: MouseEvent): void {
  if (!gradeOpen.value) return
  const target = event.target as Node | null
  if (target && gradeWrapRef.value?.contains(target)) return
  gradeOpen.value = false
}

function onDocKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && gradeOpen.value) gradeOpen.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick, true)
  document.addEventListener('keydown', onDocKey, true)
})
onUnmounted(() => {
  document.removeEventListener('click', onDocClick, true)
  document.removeEventListener('keydown', onDocKey, true)
})
</script>

<template>
  <aside class="profile-rail" :class="{ collapsed }" aria-label="画像命令栏">
    <div class="rail-topbar">
      <div class="rail-topbar-title">
        <span class="rail-topbar-icon"><Icon name="compass" :size="13" /></span>
        <span>画像命令栏</span>
      </div>
      <button type="button" class="rail-collapse-btn" title="收起画像命令栏" aria-label="收起画像命令栏"
        @click="emit('toggle-collapse')">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="2" y="2.5" width="12" height="11" rx="2" />
          <line x1="6" y1="2.5" x2="6" y2="13.5" />
          <path d="M10.5 6.2L8.7 8l1.8 1.8" />
        </svg>
      </button>
    </div>

    <div class="rail-scroll">
      <!-- Zone 1: 知源指数北极星卡 -->
      <section class="index-hero-card" aria-label="知源指数">
        <div class="index-hero-top">
          <span class="index-hero-label">
            <Icon name="sparkle" :size="12" />
            知源指数 · 综合价值
          </span>
          <button type="button" class="index-detail-link" @click="emit('index-help', zhiyuanIndex)">
            计算明细 ›
          </button>
        </div>

        <div class="index-score-row">
          <div class="index-score-num">
            <strong>{{ zhiyuanIndex.score }}</strong>
            <span>/ 100</span>
          </div>
          <div ref="gradeWrapRef" class="index-grade-box">
            <button type="button" class="index-grade-pill" :class="{ on: gradeOpen }"
              :aria-expanded="gradeOpen" aria-controls="rail-grade-popover"
              @click.stop="gradeOpen = !gradeOpen">
              {{ gradeBand.name }}
              <Icon name="info" :size="11" />
            </button>
            <span class="index-grade-gap">
              {{ nextGradeBand ? `距${nextGradeBand.name} ${pointsToNextGrade} 分` : '已封顶 · 保持复利' }}
            </span>

            <div v-if="gradeOpen" id="rail-grade-popover" class="rail-grade-popover" role="dialog" aria-label="知源指数档位解读">
              <div class="rail-grade-pop-head">
                <span>知源指数 · 档位解读</span>
                <button type="button" aria-label="关闭档位解读" @click="gradeOpen = false">×</button>
              </div>
              <div class="rail-grade-pop-main">
                <span>当前档位 · {{ gradeBand.rangeLabel }} 分</span>
                <strong>{{ gradeBand.name }}</strong>
                <p>{{ gradeBand.explanation }}</p>
              </div>
              <div class="rail-grade-pop-row">
                <span>当前最短板</span>
                <b>{{ weakestDimension.label }} {{ weakestDimension.score }} / {{ weakestDimension.max }}</b>
                <small>{{ weakestTip }}</small>
              </div>
              <button type="button" class="rail-grade-pop-link"
                @click="gradeOpen = false; emit('index-help', zhiyuanIndex)">
                查看 {{ zhiyuanIndex.score }} 分五维计算明细 ›
              </button>
            </div>
          </div>
        </div>

        <div class="index-dims">
          <button
            v-for="dim in zhiyuanIndex.dimensions"
            :key="dim.key"
            type="button"
            class="index-dim-row"
            :class="{ 'is-weak': dim.key === weakestDimension.key }"
            :title="`${dim.label}：${dim.score}/${dim.max} 分（${dim.detail}）${dim.key === weakestDimension.key ? ' · 当前最短板' : ''}`"
            @click="emit('index-help', zhiyuanIndex)"
          >
            <span class="index-dim-name">{{ dim.label }}</span>
            <span class="index-dim-track">
              <span class="index-dim-fill" :style="{ width: Math.round(dim.score / Math.max(1, dim.max) * 100) + '%' }" />
            </span>
            <span class="index-dim-val">{{ dim.score }}<small>/{{ dim.max }}</small></span>
          </button>
        </div>
      </section>

      <!-- Zone 2: 全库单源账本 2x2 Bento -->
      <section aria-label="全库构成">
        <div class="rail-sec-head">
          <span>全库构成 · 单源账本</span>
          <span class="rail-sec-sub">点击下钻</span>
        </div>
        <div class="inv-header-card">
          <button type="button" class="inv-total-btn" title="打开全库卡片明细" @click="emit('drill', 'all')">
            <strong>{{ total.toLocaleString() }}</strong>
            <span>张在库</span>
          </button>
          <div class="inv-pills">
            <button type="button" class="inv-pill" title="打开本月新增卡片明细" @click="emit('month-added', 'month')">
              本月 +{{ analysis.inventory.monthAdded }}
            </button>
            <button v-if="todayImport > 0" type="button" class="inv-pill is-imp"
              :title="`今日导入 ${todayImport} 张卡`" @click="emit('month-added', 'import')">
              导 {{ todayImport }}
            </button>
          </div>
        </div>
        <div class="bento-2x2">
          <button
            v-for="item in bentoItems"
            :key="item.key"
            type="button"
            class="bento-cell"
            :class="{ active: activeLens === 'analysis' && activeKind === item.key }"
            :title="`进入${item.label}卡分析（${item.count} 张）`"
            @click="emit('select-kind', item.key)"
          >
            <span class="bento-cell-l"><i class="bento-dot" :class="`is-${item.key}`" />{{ item.label }}</span>
            <span class="bento-cell-v">{{ item.count }}</span>
          </button>
        </div>
        <button type="button" class="tag-entropy-bar" title="查看标签分布与香农熵" @click="emit('tag')">
          <span>标签分布与信息熵</span>
          <strong>{{ entropy.toFixed(1) }} bit ›</strong>
        </button>
      </section>

      <!-- Zone 3: 四大观测视角 -->
      <section aria-label="观测视角">
        <div class="rail-sec-head"><span>观测视角</span></div>
        <div class="lens-nav">
          <button type="button" class="lens-item" :class="{ active: activeLens === 'overview' }"
            @click="emit('select-lens', 'overview')">
            <div class="lens-item-l">
              <span class="lens-icon"><Icon name="calendar" :size="14" /></span>
              <span class="lens-copy">
                <strong>总览与年度脉搏</strong>
                <small>热力图 · 2+2 健康带 · 三件事</small>
              </span>
            </div>
            <span class="lens-badge">{{ ya.act }}d</span>
          </button>

          <button type="button" class="lens-item" :class="{ active: activeLens === 'analysis' }"
            @click="emit('select-lens', 'analysis')">
            <div class="lens-item-l">
              <span class="lens-icon"><Icon name="battle" :size="14" /></span>
              <span class="lens-copy">
                <strong>卡片分析工作台</strong>
                <small>生命推进链 · 分布与明细</small>
              </span>
            </div>
            <span class="lens-badge">4 类</span>
          </button>

          <button type="button" class="lens-item" :class="{ active: activeLens === 'timeline' }"
            @click="emit('select-lens', 'timeline')">
            <div class="lens-item-l">
              <span class="lens-icon"><Icon name="clock" :size="14" /></span>
              <span class="lens-copy">
                <strong>近 30 天时间轴</strong>
                <small>写入 · 修改 · 洞察归档</small>
              </span>
            </div>
            <span class="lens-badge">{{ timelineCount }}</span>
          </button>

          <button type="button" class="lens-item" :class="{ active: activeLens === 'lifecycle' }"
            @click="emit('select-lens', 'lifecycle')">
            <div class="lens-item-l">
              <span class="lens-icon"><Icon name="refresh" :size="14" /></span>
              <span class="lens-copy">
                <strong>资源生命周期</strong>
                <small>活跃 · 高价值冷却 · 归档</small>
              </span>
            </div>
            <span class="lens-badge" :class="{ 'is-warn': highValueCooling > 0 }">
              {{ highValueCooling }} 冷却
            </span>
          </button>
        </div>
      </section>
    </div>

    <!-- Zone 4: 系统哨兵底栏 -->
    <div class="rail-footer">
      <div class="sentinel-card" :class="{ 'has-warn': highValueCooling > 0 }">
        <div class="sentinel-top">
          <button
            type="button"
            class="sentinel-status"
            :class="{ clean: highValueCooling === 0 }"
            @click="highValueCooling > 0 && emit('select-lens', 'lifecycle')"
          >
            {{ highValueCooling > 0 ? `● ${highValueCooling} 张高价值冷却待唤醒` : '● 全库资产状态健康' }}
          </button>
          <span class="sentinel-time" :class="{ 'is-error': !!refreshError }" :title="refreshError || refreshTimeLabel">
            {{ refreshError ? '刷新异常' : refreshTimeLabel }}
          </span>
        </div>
        <div class="sentinel-actions">
          <button type="button" class="sentinel-btn" title="打开全量操作记录" @click="emit('open-log')">
            全部记录
          </button>
          <button v-if="errorCount > 0" type="button" class="sentinel-btn is-warn" title="导出运行错误日志"
            @click="emit('export-error')">
            错误 {{ errorCount }}
          </button>
          <button type="button" class="sentinel-btn" data-pi-index-refresh :disabled="refreshing"
            :aria-busy="refreshing" @click="emit('refresh')">
            {{ refreshing ? '刷新中…' : '⟳ 刷新' }}
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped src="./ProfileCommandRail.css"></style>
