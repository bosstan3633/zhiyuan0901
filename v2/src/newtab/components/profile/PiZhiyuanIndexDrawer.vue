<script setup lang="ts">
/** 知源指数计算明细：把五个维度、每个分项的输入、公式、原始分与最终分完整摊开。 */
import Drawer from '@/shared/components/Drawer.vue'
import {
  ZHIYUAN_GRADE_BANDS,
  type ZhiyuanIndexDimension,
  type ZhiyuanIndexResult,
} from '@/shared/analytics/zhiyuanIndex'

const props = defineProps<{
  open: boolean
  index: ZhiyuanIndexResult | null
}>()
const emit = defineEmits<{ close: [] }>()

const rawPoints = (dim: ZhiyuanIndexDimension): number =>
  dim.components.reduce((sum, item) => sum + item.points, 0)
const fmtPts = (points: number): string => Number(points).toFixed(1)
const widthOf = (score: number, max: number): string =>
  `${Math.round(Math.max(0, Math.min(1, score / Math.max(1, max))) * 100)}%`
</script>

<template>
  <Drawer :open="open" title="知源指数 · 计算明细" icon="info" width="600px" @close="emit('close')">
    <div v-if="index" class="zyx">
      <header class="zyx-hero">
        <div>
          <span class="zyx-kicker">综合价值指数</span>
          <div class="zyx-score"><strong>{{ index.score }}</strong><span>/ 100 · {{ index.grade }}</span></div>
        </div>
        <div class="zyx-formula-note">
          <b>五维合计 {{ index.score }} 分</b>
          <span>{{ index.formulaNote }}</span>
        </div>
      </header>

      <section v-for="dim in index.dimensions" :key="dim.key" class="zyx-dim">
        <header class="zyx-dim-head">
          <div>
            <b>{{ dim.label }}</b>
            <small>{{ dim.detail }}</small>
          </div>
          <strong>{{ dim.score }}<small>/{{ dim.max }}</small></strong>
        </header>
        <div class="zyx-track" :aria-label="`${dim.label} ${dim.score}/${dim.max}`">
          <i :style="{ width: widthOf(dim.score, dim.max) }" />
        </div>
        <div class="zyx-components">
          <div v-for="component in dim.components" :key="component.label" class="zyx-component">
            <span>
              <b>{{ component.label }}</b>
              <small>{{ component.formula }}</small>
            </span>
            <strong>{{ fmtPts(component.points) }}<small>/{{ component.max }}</small></strong>
          </div>
        </div>
        <p class="zyx-audit">
          分项原始分 {{ dim.components.map(item => fmtPts(item.points)).join(' + ') }} = {{ fmtPts(rawPoints(dim)) }}
          → 四舍五入并封顶为 <b>{{ dim.score }} / {{ dim.max }}</b>
        </p>
      </section>

      <div class="zyx-tail">
        <b>读法</b>
        <p>每个维度先按分项原始分求和，再四舍五入到整数；总分是五个维度最终分之和，范围 0–100。全部数据来自本机资源卡、常用夹、标签与策展台引用记录，不联网、不使用账号画像。</p>
        <div class="zyx-grades">
          <span v-for="band in ZHIYUAN_GRADE_BANDS" :key="band.key">{{ band.rangeLabel }} {{ band.name }}</span>
        </div>
      </div>
    </div>
  </Drawer>
</template>

<style scoped>
.zyx { display: flex; flex-direction: column; gap: 12px; }
.zyx-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent-light) 42%, var(--surface));
}
.zyx-kicker { color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 700; letter-spacing: .12em; }
.zyx-score { display: flex; align-items: baseline; gap: 6px; margin-top: 4px; }
.zyx-score strong { color: var(--text); font-size: 40px; font-weight: 700; line-height: 1; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
.zyx-score span, .zyx-formula-note span { color: var(--text-3); font-size: var(--fs-micro); }
.zyx-formula-note { max-width: 300px; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; text-align: right; }
.zyx-formula-note b { color: var(--text-2); font-size: var(--fs-caption); }
.zyx-dim { padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); }
.zyx-dim-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.zyx-dim-head > div { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.zyx-dim-head b { color: var(--text); font-size: var(--fs-sub); }
.zyx-dim-head small { color: var(--text-3); font-size: var(--fs-micro); }
.zyx-dim-head > strong { color: var(--accent-ink); font-size: var(--fs-title); font-variant-numeric: tabular-nums; white-space: nowrap; }
.zyx-dim-head > strong small { color: var(--text-4); font-size: var(--fs-micro); font-weight: 400; }
.zyx-track { height: 6px; margin: 8px 0 9px; overflow: hidden; border-radius: var(--radius-full); background: var(--surface-3); }
.zyx-track i { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.zyx-components { display: flex; flex-direction: column; gap: 4px; }
.zyx-component { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 8px; border-radius: var(--radius-xs); background: var(--surface-2); }
.zyx-component > span { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.zyx-component b { color: var(--text-2); font-size: var(--fs-caption); font-weight: 600; }
.zyx-component small { color: var(--text-4); font-size: var(--fs-micro); overflow-wrap: anywhere; }
.zyx-component > strong { flex: none; color: var(--text); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.zyx-component > strong small { margin-left: 1px; }
.zyx-audit { margin: 7px 0 0; color: var(--text-4); font-size: var(--fs-micro); line-height: 1.55; }
.zyx-audit b { color: var(--text-2); }
.zyx-tail { padding: 2px 2px 8px; }
.zyx-tail > b { color: var(--text-2); font-size: var(--fs-caption); }
.zyx-tail p { margin: 3px 0 8px; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.65; }
.zyx-grades { display: flex; flex-wrap: wrap; gap: 4px; }
.zyx-grades span { padding: 2px 6px; border: 1px solid var(--border); border-radius: var(--radius-full); color: var(--text-3); font-size: var(--fs-micro); }
@media (max-width: 640px) {
  .zyx-hero { align-items: flex-start; flex-direction: column; }
  .zyx-formula-note { align-items: flex-start; text-align: left; }
}
</style>
