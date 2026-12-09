<script setup lang="ts">
/**
 * V4.9.0 · AI 洞察卡「全景图 + 逻辑引导线」。
 *
 * ★为什么是组件而不是宿主里的一段模板：两个宿主（画像洞察弹层 / 卡池面板）都要同一张图，
 * 各写一套必然漂。切分口径单源在 `insightPanorama.ts`，这里只负责**按结构渲染**。
 *
 * ★三条硬纪律（改前先读）：
 * ① 不用 `v-html` —— XSS 面 + 样式必须非 scoped + census 票不可靠；全走结构化数据 + 纯模板。
 * ② 不静态 import `src/shared/ai/**` —— 入口 chunk 禁 AI 字面量（entry-literals 门禁）。
 * ③ 样式只用 `var(--*)` 语义令牌，零硬编码色值；覆盖度分段宽度经 CSS 变量传入（不写静态 style=）。
 *
 * ★关键教训（已踩坑）：不要把「左轨 nav + 右模块堆」做成两个独立容器 —— 步骤 4 会指向空白。
 * 这里是 `.izp-row` 逐行 grid：步骤与模块**同一水平带**，二者同生共死。
 */
import { computed, ref, watch } from 'vue'
import type { AiInsightCard } from '@/shared/models'
import { buildInsightPanorama, type PanoramaItem } from '@/shared/utils/insightPanorama'

const props = defineProps<{ card: AiInsightCard }>()

const pano = computed(() => buildInsightPanorama(props.card))

/* 折叠态按行记（每行独立展开），换卡时整体复位。 */
const openRows = ref<Record<number, boolean>>({})
watch(() => props.card?.id, () => { openRows.value = {} })
function isOpen(ordinal: number): boolean { return !!openRows.value[ordinal] }
function toggleRow(ordinal: number): void { openRows.value = { ...openRows.value, [ordinal]: !openRows.value[ordinal] } }

/* 读数带与列表条目分开渲染：读数不受折叠影响（它是一屏读完的读数，不是可滚的列表）。 */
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
</script>

<template>
  <div class="izp-root">
    <!-- ① 主线带：一句话结论 = 全景图的「脊」 -->
    <div class="izp-thesis">
      <div class="izp-thesis-kicker"><span class="izp-dot"></span>{{ pano.thesis.kicker }}</div>
      <p class="izp-thesis-text">{{ pano.thesis.text }}</p>
      <div v-if="pano.meta.length" class="izp-thesis-meta">
        <span v-for="(line, i) in pano.meta" :key="i">{{ line }}</span>
      </div>
    </div>

    <!-- 全空（脏卡）：仍显示标题与时间，不渲染空轨（空轨会画出一条无主的竖线） -->
    <p v-if="pano.empty || !pano.rows.length" class="izp-empty">这份洞察没有正文</p>

    <!-- ② 逻辑引导线（叙事轨）：每行 = 步骤 | 模块，二者同一水平带 -->
    <div v-else class="izp-rail">
      <div v-for="row in pano.rows" :key="row.ordinal" class="izp-row">
        <div class="izp-step" :class="{ 'izp-on': row.ordinal === 1 }">
          <span class="izp-step-n">{{ row.ordinal }}</span>
          <span class="izp-step-t"><b>{{ row.stepName }}</b><span>{{ row.stepSub }}</span></span>
        </div>

        <!-- 证据底座：coverage 分段轨 + 出处三色小卡 -->
        <section v-if="row.shape === 'base'" class="izp-base">
          <header class="izp-base-h">
            <b>{{ row.title }}</b>
            <span>{{ row.tag }}</span>
          </header>
          <div class="izp-base-b">
            <div class="izp-cov">
              <div v-if="pano.coverage.hasBar" class="izp-cov-bar" role="img" :aria-label="pano.coverage.ariaLabel"
                :style="{ '--cov-ok': pano.coverage.okPct, '--cov-partial': pano.coverage.partialPct, '--cov-failed': pano.coverage.failedPct }">
                <span class="izp-cov-seg izp-ok"></span>
                <span class="izp-cov-seg izp-partial"></span>
                <span class="izp-cov-seg izp-failed"></span>
              </div>
              <p v-else class="izp-cov-none">本次未取证</p>
              <div class="izp-cov-legend">
                <div class="izp-cov-item"><i class="izp-dot izp-ok"></i>应处理 <b>{{ pano.coverage.expected }}</b></div>
                <div class="izp-cov-item"><i class="izp-dot izp-ok"></i>已核实 <b>{{ pano.coverage.read }}</b></div>
                <div class="izp-cov-item"><i class="izp-dot izp-partial"></i>仅标题 <b>{{ pano.coverage.partial }}</b></div>
                <div class="izp-cov-item"><i class="izp-dot izp-failed"></i>失败 <b>{{ pano.coverage.failed }}</b></div>
              </div>
            </div>
            <div class="izp-srcs-wrap">
              <ul v-if="pano.sources.length" class="izp-srcs">
                <li v-for="(src, i) in pano.sources" :key="i" class="izp-src">
                  <span class="izp-src-st" :data-status="src.status">{{ src.statusLabel }}</span>
                  <a v-if="src.url" class="izp-src-t" :href="src.url" target="_blank" rel="noopener noreferrer"
                    :title="src.title">{{ src.title }}</a>
                  <span v-else class="izp-src-t" :title="src.title">{{ src.title }}</span>
                  <em v-if="src.note" class="izp-src-n">{{ src.note }}</em>
                </li>
              </ul>
              <p v-if="pano.sourcesHidden" class="izp-src-more">另有 {{ pano.sourcesHidden }} 条</p>
            </div>
          </div>
            <ul v-if="shownOf(row, row.ordinal).length" class="izp-points izp-base-points">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-point" :title="item.full">
              <span class="izp-point-n">{{ item.ordinal }}</span>
              <span class="izp-point-x">
                <b>{{ item.title }}</b>
                <p v-if="item.body">{{ item.body }}</p>
              </span>
            </li>
          </ul>
          <button v-if="row.listCount > row.visible" type="button" class="izp-fold" :aria-expanded="isOpen(row.ordinal)"
            @click="toggleRow(row.ordinal)">{{ isOpen(row.ordinal) ? '收起' : `展开全部 ${row.listCount} 条` }}</button>
        </section>

        <!-- 普通模块：读数带 + 要点 / 行动卡 -->
        <article v-else class="izp-mod">
          <header class="izp-mod-h">
            <span class="izp-mod-ic">{{ row.ordinal }}</span>
            <span class="izp-mod-t">{{ row.title }}</span>
            <span class="izp-mod-tag">{{ row.tag }}</span>
          </header>
          <div class="izp-mod-b">
            <div v-if="metricsOf(row).length" class="izp-metrics">
              <div v-for="(item, i) in metricsOf(row)" :key="i" class="izp-metric" :title="item.full">
                <div class="izp-metric-v">{{ item.value }}</div>
                <div class="izp-metric-l">{{ item.label }}</div>
              </div>
            </div>
            <ul v-if="row.items.some(it => it.type === 'action')" class="izp-actions">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-action" :title="item.full">
                <span class="izp-action-n">{{ item.ordinal }}</span>
                <span class="izp-action-x">
                  <b>{{ item.title }}</b>
                  <p v-if="item.body">{{ item.body }}</p>
                </span>
              </li>
            </ul>
            <ul v-else-if="shownOf(row, row.ordinal).length" class="izp-points">
              <li v-for="(item, i) in shownOf(row, row.ordinal)" :key="i" class="izp-point" :title="item.full">
                <span class="izp-point-n">{{ item.ordinal }}</span>
                <span class="izp-point-x">
                  <b>{{ item.title }}</b>
                  <p v-if="item.body">{{ item.body }}</p>
                </span>
              </li>
            </ul>
            <button v-if="row.listCount > row.visible" type="button" class="izp-fold" :aria-expanded="isOpen(row.ordinal)"
              @click="toggleRow(row.ordinal)">{{ isOpen(row.ordinal) ? '收起' : `展开全部 ${row.listCount} 条` }}</button>
          </div>
        </article>
      </div>
    </div>

    <!-- ⑤ 阅读顺序提示条 -->
    <div v-if="pano.flow.length > 1" class="izp-flow">
      <b>阅读顺序</b>
      <template v-for="(label, i) in pano.flow" :key="i">
        <span v-if="i" class="izp-ar">→</span>
        <span>{{ label }}</span>
      </template>
    </div>

    <p v-if="pano.sectionHidden" class="izp-tail">模板有 {{ pano.sectionHidden }} 段未展示</p>
  </div>
</template>

<style scoped>
/* ===== 结构语言：全部走 tokens.css 语义令牌；背景跟用户当前主题，结构统一走 OPPO 材质 ===== */
.izp-root { display: flex; flex-direction: column; min-width: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); }

/* ① 主线带 */
.izp-thesis {
  position: relative; padding: var(--sp-4) var(--sp-5) var(--sp-4) calc(var(--sp-5) + 14px);
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--accent-light) 46%, var(--surface));
}
.izp-thesis::before {
  content: ''; position: absolute; left: 14px; top: 14px; bottom: 14px; width: 3px;
  border-radius: 2px; background: linear-gradient(var(--lv-mint), var(--lv-green));
}
.izp-thesis-kicker {
  display: flex; align-items: center; gap: 8px; margin-bottom: 6px;
  color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 700; letter-spacing: var(--tracking-kicker);
}
.izp-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
.izp-thesis-text { margin: 0; color: var(--text); font-size: var(--fs-headline); font-weight: 650; line-height: var(--lh-title); }
.izp-thesis-meta {
  display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: var(--sp-3);
  color: var(--text-3); font-size: var(--fs-micro); font-variant-numeric: tabular-nums;
}

/* ② 叙事轨：竖轨画在轨道列中轴上（left = 24px 圆点宽的一半 - 1px 线宽的一半） */
.izp-rail { position: relative; display: flex; flex-direction: column; gap: var(--sp-4); margin-top: var(--sp-5); }
.izp-rail::before {
  content: ''; position: absolute; left: 11px; top: 16px; bottom: 16px; width: 2px;
  border-radius: 1px; background: linear-gradient(var(--lv-mint), var(--lv-rail));
}
.izp-row { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 0 var(--sp-4); align-items: start; }
.izp-step { position: relative; display: flex; align-items: flex-start; gap: 10px; padding-top: 2px; min-width: 0; }
.izp-step-n {
  position: relative; z-index: 1; flex: none; width: 24px; height: 24px; border-radius: 50%;
  display: grid; place-items: center;
  border: 1px solid var(--lv-mint); background: var(--surface);
  color: var(--lv-green-deep); font-size: var(--fs-caption); font-weight: 700;
}
.izp-step.izp-on .izp-step-n { border-color: var(--lv-green); background: var(--lv-green-soft); }
.izp-step-t { min-width: 0; padding-top: 4px; }
.izp-step-t b { display: block; color: var(--text); font-size: var(--fs-sub); font-weight: 700; }
.izp-step-t span { display: block; margin-top: 1px; color: var(--text-3); font-size: var(--fs-micro); }

/* ③ 模块壳 */
.izp-mod { min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); }
.izp-mod-h {
  display: flex; align-items: center; gap: var(--sp-2); padding: 9px 14px;
  border-bottom: 1px solid var(--border); background: var(--surface-2);
}
.izp-mod-ic {
  flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center;
  background: var(--accent-light); color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 700;
}
.izp-mod-t { flex: 1; min-width: 0; color: var(--text); font-size: var(--fs-sub); font-weight: 700; }
.izp-mod-tag {
  flex: none; padding: 0 7px; border: 1px solid var(--border); border-radius: var(--radius-full);
  background: var(--surface); color: var(--text-3); font-size: var(--fs-micro); font-weight: 600;
}
.izp-mod-b { padding: 12px 14px; }

/* 读数带 */
.izp-metrics { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.izp-metric {
  flex: 1 1 132px; min-width: 132px; padding: 9px 11px;
  border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-2);
}
.izp-metric-v { color: var(--accent-ink); font-size: var(--fs-display); font-weight: 700; line-height: 1.15; letter-spacing: -.02em; }
.izp-metric-l { margin-top: 3px; color: var(--text-3); font-size: var(--fs-micro); }

/* 要点列表 */
.izp-points { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.izp-point { display: flex; gap: 10px; min-width: 0; }
.izp-point-n {
  flex: none; width: 18px; height: 18px; margin-top: 1px; border-radius: var(--radius-xs);
  display: grid; place-items: center; background: var(--surface-2);
  color: var(--text-3); font-size: var(--fs-micro); font-weight: 700;
}
.izp-point-x { flex: 1; min-width: 0; }
.izp-point-x b {
  display: -webkit-box; overflow: hidden; -webkit-line-clamp: 4; -webkit-box-orient: vertical;
  color: var(--text); font-size: var(--fs-body); font-weight: 650; line-height: 1.5;
}
.izp-point-x p { margin-top: 2px; color: var(--text-2); font-size: var(--fs-caption); line-height: 1.65; }

/* 行动卡 */
.izp-actions { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.izp-action {
  display: flex; gap: 10px; padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--border));
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent-light) 30%, var(--surface));
}
.izp-action-n {
  flex: none; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center;
  background: var(--accent); color: var(--on-accent); font-size: var(--fs-micro); font-weight: 700;
}
.izp-action-x { flex: 1; min-width: 0; }
.izp-action-x b { display: block; color: var(--text); font-size: var(--fs-body); font-weight: 650; }
.izp-action-x p { margin-top: 2px; color: var(--text-2); font-size: var(--fs-caption); line-height: 1.6; }

/* ④ 证据底座 */
.izp-base { min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface-2); }
.izp-base-h { display: flex; align-items: center; gap: var(--sp-2); padding: 9px 14px; border-bottom: 1px solid var(--border); }
.izp-base-h b { flex: 1; color: var(--text); font-size: var(--fs-sub); font-weight: 700; }
.izp-base-h span { color: var(--text-3); font-size: var(--fs-micro); }
.izp-base-b { display: grid; grid-template-columns: minmax(0, 260px) minmax(0, 1fr); gap: 16px; padding: 12px 14px; }
.izp-base-points { padding: 0 14px 12px; }

/* 覆盖度分段轨：宽度经 CSS 变量传入（不写静态 style=，P0-S7 棘轮） */
.izp-cov-bar { display: flex; height: 8px; overflow: hidden; border-radius: 4px; background: var(--surface-3); }
.izp-cov-seg { height: 100%; }
.izp-cov-seg.izp-ok { width: var(--cov-ok, 0%); background: var(--success); }
.izp-cov-seg.izp-partial { width: var(--cov-partial, 0%); background: var(--warning); }
.izp-cov-seg.izp-failed { width: var(--cov-failed, 0%); background: var(--danger); }
.izp-cov-none { margin: 0; color: var(--text-3); font-size: var(--fs-micro); }
.izp-cov-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; margin-top: 10px; }
.izp-cov-item { display: flex; align-items: baseline; gap: 6px; color: var(--text-2); font-size: var(--fs-micro); }
.izp-cov-item b { color: var(--text); font-size: var(--fs-sub); font-weight: 700; }
.izp-cov-item .izp-dot { width: 7px; height: 7px; }
.izp-cov-item .izp-dot.izp-ok { background: var(--success); }
.izp-cov-item .izp-dot.izp-partial { background: var(--warning); }
.izp-cov-item .izp-dot.izp-failed { background: var(--danger); }

/* 出处：顺序固定 ok → partial → failed */
.izp-srcs-wrap { min-width: 0; }
.izp-srcs { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.izp-src { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.izp-src-st {
  flex: none; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--radius-xs);
  background: var(--surface); color: var(--text-3); font-size: var(--fs-tiny); font-weight: 650;
}
.izp-src-st[data-status="ok"] { border-color: var(--success-border); background: var(--success-bg-soft); color: var(--success); }
.izp-src-st[data-status="partial"] { border-color: var(--warning-border); background: var(--warning-bg-soft); color: var(--warning); }
.izp-src-st[data-status="failed"] { border-color: var(--danger-border); background: var(--danger-bg-soft); color: var(--danger); }
.izp-src-t {
  /* ★热区 ≥28px（m6-responsive-audit 的 MIN_HOT）；用 line-height 撑高而不是 inline-flex ——
     inline-flex 会把文本变成匿名 flex 项，text-overflow: ellipsis 直接失效。 */
  flex: 1; min-width: 0; min-height: 28px; line-height: 28px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--text-2); font-size: var(--fs-micro); text-decoration: none;
}
a.izp-src-t { color: var(--accent-ink); }
a.izp-src-t:hover { text-decoration: underline; }
a.izp-src-t:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: var(--radius-xs); }
.izp-src-n { flex: none; color: var(--text-4); font-size: var(--fs-micro); font-style: normal; }
.izp-src-more { margin: 6px 0 0; color: var(--text-3); font-size: var(--fs-micro); }

/* 折叠钮：不用 --text-4（交互控件最淡档在 notion 主题 ≈2:1，W12-G 门禁判红） */
.izp-fold {
  display: inline-flex; align-items: center; margin-top: 8px; padding: 2px 10px; min-height: 28px;
  border: 1px solid var(--border); border-radius: var(--radius-xs);
  background: var(--surface); color: var(--text-2); font: inherit; font-size: var(--fs-micro); cursor: pointer;
}
.izp-fold:hover { border-color: var(--border-strong); color: var(--text); }
.izp-fold:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

/* ⑤ 阅读顺序条 */
.izp-flow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: var(--sp-4); color: var(--text-3); font-size: var(--fs-micro); }
.izp-flow b { color: var(--text-2); font-weight: 650; }
.izp-ar { color: var(--lv-green); }
.izp-empty, .izp-tail { margin: var(--sp-4) 0 0; color: var(--text-3); font-size: var(--fs-caption); }

/* 窄屏：竖轨撤掉，步骤降为模块头上一行，阅读顺序改由编号强制 */
@media (max-width: 1100px) {
  .izp-row { grid-template-columns: minmax(0, 1fr); gap: var(--sp-2); }
  .izp-rail::before { display: none; }
  .izp-base-b { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  .izp-thesis { padding: var(--sp-4) var(--sp-4) var(--sp-4) calc(var(--sp-4) + 14px); }
  .izp-metric { flex: 1 1 calc(50% - 4px); min-width: 0; }
  .izp-cov-legend { grid-template-columns: minmax(0, 1fr); }
}
</style>
