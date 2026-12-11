<script setup lang="ts">
/**
 * V4.15.1 · AI 洞察卡「全宽模块化叙事全景」重构。
 *
 * 改进要点：
 * 1. 取消左侧 132px 窄竖轨，释放 100% 抽屉宽度给正文与 KPI 读数带；
 * 2. 顶部 Hero 结论卡 + 紧凑步骤导览条（主线 → ① 现状 → ② 症结 → ③ 行动 → ④ 证据）；
 * 3. 解除 `-webkit-line-clamp: 4` 硬截断，确保全部洞察文字完整可读；
 * 4. 全量走 `var(--*)` 语义令牌，零硬编码色值，严格满足 4 主题对比度与 W12-G 门禁。
 */
import { computed, ref, watch } from 'vue'
import type { AiInsightCard } from '@/shared/models'
import { buildInsightPanorama, type PanoramaItem, type PanoramaRow } from '@/shared/utils/insightPanorama'

const props = defineProps<{ card: AiInsightCard }>()
const emit = defineEmits<{
  (e: 'select-source', src: { title: string; url?: string }): void
}>()

const pano = computed(() => buildInsightPanorama(props.card))

const openRows = ref<Record<number, boolean>>({})
watch(() => props.card?.id, () => { openRows.value = {} })
function isOpen(ordinal: number): boolean { return !!openRows.value[ordinal] }
function toggleRow(ordinal: number): void { openRows.value = { ...openRows.value, [ordinal]: !openRows.value[ordinal] } }

function metricsOf(row: { items: PanoramaItem[] }): PanoramaItem[] {
  return row.items.filter(it => it.type === 'metric')
}
function listOf(row: { items: PanoramaItem[] }): PanoramaItem[] {
  return row.items.filter(it => it.type !== 'metric')
}
function shownOf(row: { items: PanoramaItem[]; visible: number; listCount: number }, ordinal: number): PanoramaItem[] {
  const list = listOf(row)
  return isOpen(ordinal) ? list : list.slice(0, row.visible)
}
function rowTone(row: PanoramaRow): 'now' | 'gap' | 'action' | 'evidence' | 'custom' {
  if (row.shape === 'base') return 'evidence'
  if (row.stepName === '症结') return 'gap'
  if (row.stepName === '行动') return 'action'
  if (row.stepName === '现状') return 'now'
  return 'custom'
}
</script>

<template>
  <div class="izp-root">
    <!-- ① Hero 主线结论卡 -->
    <section class="izp-thesis" aria-label="核心结论">
      <div class="izp-thesis-top">
        <span class="izp-thesis-kicker"><span class="izp-dot" aria-hidden="true"></span>{{ pano.thesis.kicker }}</span>
        <span v-if="pano.coverage.expected > 0" class="izp-thesis-badge">取证 {{ pano.coverage.read }}/{{ pano.coverage.expected }}</span>
      </div>
      <p class="izp-thesis-text">{{ pano.thesis.text }}</p>
      <div v-if="pano.meta.length" class="izp-thesis-meta">
        <span v-for="(line, i) in pano.meta" :key="i" class="izp-meta-chip">{{ line }}</span>
      </div>
    </section>

    <!-- 紧凑阅读导览条 -->
    <div v-if="pano.flow.length > 1" class="izp-flow" aria-label="洞察阅读顺序">
      <span class="izp-flow-label">结构导览</span>
      <div class="izp-flow-steps">
        <template v-for="(label, i) in pano.flow" :key="i">
          <span v-if="i" class="izp-ar" aria-hidden="true">›</span>
          <span class="izp-flow-pill" :class="{ on: i === 0 }">{{ label }}</span>
        </template>
      </div>
    </div>

    <!-- 空卡兜底 -->
    <p v-if="pano.empty || !pano.rows.length" class="izp-empty">这份洞察暂无结构化正文。</p>

    <!-- ② 全宽模块化叙事栈 -->
    <div v-else class="izp-stack">
      <template v-for="row in pano.rows" :key="row.ordinal">
        <!-- 证据底座模块 -->
        <section v-if="row.shape === 'base'" class="izp-mod izp-mod-evidence">
          <header class="izp-mod-h">
            <span class="izp-mod-ic">{{ row.ordinal }}</span>
            <div class="izp-mod-head-copy">
              <b class="izp-mod-t">{{ row.title }}</b>
              <span class="izp-mod-sub">{{ row.stepSub }}</span>
            </div>
            <span class="izp-mod-tag">{{ row.tag }}</span>
          </header>

          <div class="izp-mod-b izp-evidence-body">
            <!-- 覆盖率进度带 -->
            <div class="izp-cov-card">
              <div class="izp-cov-top">
                <span class="izp-cov-label">取证覆盖</span>
                <div class="izp-cov-stats">
                  <span class="izp-cov-stat"><i class="izp-dot izp-ok" />应处理 <b>{{ pano.coverage.expected }}</b></span>
                  <span class="izp-cov-stat"><i class="izp-dot izp-ok" />已核实 <b>{{ pano.coverage.read }}</b></span>
                  <span class="izp-cov-stat"><i class="izp-dot izp-partial" />仅标题 <b>{{ pano.coverage.partial }}</b></span>
                  <span class="izp-cov-stat"><i class="izp-dot izp-failed" />失败 <b>{{ pano.coverage.failed }}</b></span>
                </div>
              </div>
              <div
                v-if="pano.coverage.hasBar"
                class="izp-cov-bar"
                role="img"
                :aria-label="pano.coverage.ariaLabel"
                :style="{ '--cov-ok': pano.coverage.okPct, '--cov-partial': pano.coverage.partialPct, '--cov-failed': pano.coverage.failedPct }"
              >
                <span class="izp-cov-seg izp-ok"></span>
                <span class="izp-cov-seg izp-partial"></span>
                <span class="izp-cov-seg izp-failed"></span>
              </div>
              <p v-else class="izp-cov-none">本次洞察未关联外部取证卡片</p>
            </div>

            <!-- 事实依据要点 -->
            <ul v-if="shownOf(row, row.ordinal).length" class="izp-points">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-point">
                <span class="izp-point-n">{{ item.ordinal }}</span>
                <div class="izp-point-x">
                  <b>{{ item.title }}</b>
                  <p v-if="item.body">{{ item.body }}</p>
                </div>
              </li>
            </ul>
            <button
              v-if="row.listCount > row.visible"
              type="button"
              class="izp-fold"
              :aria-expanded="isOpen(row.ordinal)"
              @click="toggleRow(row.ordinal)"
            >{{ isOpen(row.ordinal) ? '收起部分条目' : `展开全部 ${row.listCount} 条事实依据` }}</button>

            <!-- 出处清单 -->
            <div v-if="pano.sources.length" class="izp-srcs-block">
              <div class="izp-srcs-head">引用出处（{{ pano.sources.length }}<template v-if="pano.sourcesHidden"> / {{ pano.sources.length + pano.sourcesHidden }}</template>）</div>
              <ul class="izp-srcs">
                <li v-for="(src, i) in pano.sources" :key="i" class="izp-src">
                  <span class="izp-src-st" :data-status="src.status">{{ src.statusLabel }}</span>
                  <button
                    type="button"
                    class="izp-src-t izp-src-btn"
                    :title="`${src.title} · 点击回溯源卡片或打开出处`"
                    @click="emit('select-source', { title: src.title, url: src.url })"
                  >{{ src.title }}</button>
                  <em v-if="src.note" class="izp-src-n">{{ src.note }}</em>
                </li>
              </ul>
              <p v-if="pano.sourcesHidden" class="izp-src-more">另有 {{ pano.sourcesHidden }} 条出处已收纳</p>
            </div>
          </div>
        </section>

        <!-- 普通语义模块：现状 / 症结 / 行动 / 自定义 -->
        <article v-else class="izp-mod" :class="`izp-mod-${rowTone(row)}`">
          <header class="izp-mod-h">
            <span class="izp-mod-ic">{{ row.ordinal }}</span>
            <div class="izp-mod-head-copy">
              <b class="izp-mod-t">{{ row.title }}</b>
              <span class="izp-mod-sub">{{ row.stepSub }}</span>
            </div>
            <span class="izp-mod-tag">{{ row.tag }}</span>
          </header>

          <div class="izp-mod-b">
            <!-- 紧凑 KPI 读数带 -->
            <div v-if="metricsOf(row).length" class="izp-metrics">
              <div v-for="(item, i) in metricsOf(row)" :key="i" class="izp-metric" :title="item.full">
                <div class="izp-metric-v">{{ item.value }}</div>
                <div class="izp-metric-l">{{ item.label }}</div>
              </div>
            </div>

            <!-- 行动卡列表 -->
            <ul v-if="row.items.some(it => it.type === 'action')" class="izp-actions">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-action">
                <span class="izp-action-n">{{ item.ordinal }}</span>
                <div class="izp-action-x">
                  <b>{{ item.title }}</b>
                  <p v-if="item.body">{{ item.body }}</p>
                </div>
              </li>
            </ul>

            <!-- 要点列表（完整展示，不截断） -->
            <ul v-else-if="shownOf(row, row.ordinal).length" class="izp-points">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-point">
                <span class="izp-point-n">{{ item.ordinal }}</span>
                <div class="izp-point-x">
                  <b>{{ item.title }}</b>
                  <p v-if="item.body">{{ item.body }}</p>
                </div>
              </li>
            </ul>

            <button
              v-if="row.listCount > row.visible"
              type="button"
              class="izp-fold"
              :aria-expanded="isOpen(row.ordinal)"
              @click="toggleRow(row.ordinal)"
            >{{ isOpen(row.ordinal) ? '收起' : `展开全部 ${row.listCount} 条` }}</button>
          </div>
        </article>
      </template>
    </div>

    <p v-if="pano.sectionHidden" class="izp-tail">模板另有 {{ pano.sectionHidden }} 段未展示</p>
  </div>
</template>

<style scoped>
.izp-root {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  color: var(--text);
  font-size: var(--fs-body);
  line-height: 1.6;
}

/* ① Hero 主线结论卡（全卡严格对齐 16px 左缘基线） */
.izp-thesis {
  position: relative;
  padding: 16px 16px 14px 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 24%, var(--border));
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent-light) 55%, var(--surface)) 0%, var(--surface) 100%);
  box-shadow: var(--shadow-sm);
}
.izp-thesis::before {
  content: '';
  position: absolute;
  left: 0;
  top: 12px;
  bottom: 12px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--accent);
}
.izp-thesis-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.izp-thesis-kicker {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--accent-ink);
  font-size: var(--fs-micro);
  font-weight: 700;
  letter-spacing: 0.04em;
}
.izp-thesis-badge {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  border: 1px solid color-mix(in srgb, var(--accent) 25%, var(--border));
  background: var(--surface);
  color: var(--accent-ink);
  font-size: var(--fs-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.izp-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
.izp-thesis-text {
  margin: 0;
  color: var(--text);
  font-size: var(--fs-sub);
  font-weight: 600;
  line-height: 1.68;
  overflow-wrap: anywhere;
}
.izp-thesis-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}
.izp-meta-chip {
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-variant-numeric: tabular-nums;
}

/* 顶部步骤导览条（与 Hero/模块严格对齐 16px 左缘基线） */
.izp-flow {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  flex-wrap: wrap;
}
.izp-flow-label {
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 700;
  flex: none;
}
.izp-flow-steps {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.izp-flow-pill {
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-2);
  font-size: var(--fs-micro);
  font-weight: 600;
}
.izp-flow-pill.on {
  border-color: color-mix(in srgb, var(--accent) 30%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
}
.izp-ar {
  color: var(--text-4);
  font-size: var(--fs-micro);
}

/* ② 全宽模块化叙事栈 */
.izp-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.izp-mod {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
}
.izp-mod-gap {
  border-color: color-mix(in srgb, var(--warning) 32%, var(--border));
}
.izp-mod-action {
  border-color: color-mix(in srgb, var(--accent) 28%, var(--border));
}
.izp-mod-evidence {
  background: var(--surface-2);
}

.izp-mod-h {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-2);
}
.izp-mod-gap .izp-mod-h {
  background: color-mix(in srgb, var(--warning-bg-soft) 65%, var(--surface-2));
}
.izp-mod-action .izp-mod-h {
  background: color-mix(in srgb, var(--accent-light) 40%, var(--surface-2));
}
.izp-mod-ic {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: var(--fs-micro);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.izp-mod-gap .izp-mod-ic {
  background: var(--warning-bg-soft);
  color: var(--warning);
}
.izp-mod-action .izp-mod-ic {
  background: var(--accent);
  color: var(--on-accent);
}
.izp-mod-head-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.izp-mod-t {
  color: var(--text);
  font-size: var(--fs-sub);
  font-weight: 700;
}
.izp-mod-sub {
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.izp-mod-tag {
  flex: none;
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 600;
}
.izp-mod-b {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 紧凑 KPI 读数网格 */
.izp-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 8px;
}
.izp-metric {
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.izp-metric-v {
  color: var(--accent-ink);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.izp-metric-l {
  color: var(--text-3);
  font-size: var(--fs-micro);
  line-height: 1.3;
}

/* 要点列表（完整无截断） */
.izp-points {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.izp-point {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 11px;
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--border) 78%, transparent);
  background: var(--surface-2);
  min-width: 0;
}
.izp-mod-evidence .izp-point {
  background: var(--surface);
}
.izp-point-n {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.izp-point-x {
  flex: 1;
  min-width: 0;
}
.izp-point-x b {
  display: block;
  color: var(--text);
  font-size: var(--fs-caption);
  font-weight: 600;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.izp-point-x p {
  margin: 3px 0 0;
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.65;
  overflow-wrap: anywhere;
}

/* 行动卡 */
.izp-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.izp-action {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 11px 13px;
  border: 1px solid color-mix(in srgb, var(--accent) 24%, var(--border));
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent-light) 32%, var(--surface));
}
.izp-action-n {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: var(--on-accent);
  font-size: var(--fs-micro);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.izp-action-x {
  flex: 1;
  min-width: 0;
}
.izp-action-x b {
  display: block;
  color: var(--text);
  font-size: var(--fs-body);
  font-weight: 600;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.izp-action-x p {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

/* 证据底座 */
.izp-cov-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}
.izp-cov-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.izp-cov-label {
  color: var(--text);
  font-size: var(--fs-caption);
  font-weight: 700;
}
.izp-cov-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.izp-cov-stat {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-2);
  font-size: var(--fs-micro);
}
.izp-cov-stat b {
  color: var(--text);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.izp-cov-stat .izp-dot.izp-ok { background: var(--success); }
.izp-cov-stat .izp-dot.izp-partial { background: var(--warning); }
.izp-cov-stat .izp-dot.izp-failed { background: var(--danger); }

.izp-cov-bar {
  display: flex;
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-3);
}
.izp-cov-seg { height: 100%; }
.izp-cov-seg.izp-ok { width: var(--cov-ok, 0%); background: var(--success); }
.izp-cov-seg.izp-partial { width: var(--cov-partial, 0%); background: var(--warning); }
.izp-cov-seg.izp-failed { width: var(--cov-failed, 0%); background: var(--danger); }
.izp-cov-none { margin: 0; color: var(--text-3); font-size: var(--fs-micro); }

.izp-srcs-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.izp-srcs-head {
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 700;
}
.izp-srcs {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.izp-src {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}
.izp-src-st {
  flex: none;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-tiny);
  font-weight: 600;
}
.izp-src-st[data-status="ok"] { border-color: var(--success-border); background: var(--success-bg-soft); color: var(--success); }
.izp-src-st[data-status="partial"] { border-color: var(--warning-border); background: var(--warning-bg-soft); color: var(--warning); }
.izp-src-st[data-status="failed"] { border-color: var(--danger-border); background: var(--danger-bg-soft); color: var(--danger); }
.izp-src-t {
  flex: 1;
  min-width: 0;
  min-height: 28px;
  line-height: 28px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-size: var(--fs-micro);
  text-decoration: none;
}
a.izp-src-t,
.izp-src-btn { color: var(--accent-ink); }
.izp-src-btn {
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
a.izp-src-t:hover,
.izp-src-btn:hover { text-decoration: underline; }
a.izp-src-t:focus-visible,
.izp-src-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: var(--radius-xs); }
.izp-src-n { flex: none; color: var(--text-3); font-size: var(--fs-micro); font-style: normal; }
.izp-src-more { margin: 2px 0 0; color: var(--text-3); font-size: var(--fs-micro); }

.izp-fold {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  padding: 2px 11px;
  min-height: 28px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.izp-fold:hover { border-color: var(--border-strong); color: var(--text); }
.izp-fold:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

.izp-empty,
.izp-tail {
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-caption);
}

@media (max-width: 560px) {
  .izp-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
