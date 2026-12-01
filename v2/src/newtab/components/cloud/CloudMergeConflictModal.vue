<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import { useFocusTrap } from '@/shared/utils/focusTrap'
import type { MergeChoices, MergeSide } from '@/shared/cloud/threeWayMerge'
import { buildConflictDisplay, buildConflictLookup } from '@/shared/cloud/conflictDisplay'
import type { ConflictDisplayRow } from '@/shared/cloud/conflictDisplay'
import { useAppStore } from '@/newtab/stores/app'
import type { CloudDecisionInfo } from '../../composables/useCloudSync'
import type { CloudUploadDecision } from '@/shared/cloud/sync'

const props = defineProps<{
  open: boolean
  info: CloudDecisionInfo | null
}>()
const emit = defineEmits<{
  resolve: [choice: CloudUploadDecision]
}>()

const store = useAppStore()
const panel = ref<HTMLElement | null>(null)
const choices = ref<MergeChoices>({})
const batchSide = ref<MergeSide | null>(null)
useFocusTrap(panel, () => props.open, { initial: 'first' })

const conflicts = computed(() => props.info?.conflicts || [])
const mergeMode = computed(() => props.info?.mode === 'merge' && conflicts.value.length > 0)
const allChosen = computed(() => conflicts.value.every(row => !!choices.value[row.id]))
const selectedCount = computed(() => conflicts.value.filter(row => !!choices.value[row.id]).length)
const lookup = computed(() => buildConflictLookup(store.data))
const model = computed(() => buildConflictDisplay(conflicts.value, lookup.value))
const title = computed(() => mergeMode.value ? '逐条确认云端同步冲突' : '云端修订已变化')
const intro = computed(() => {
  if (mergeMode.value) {
    return '不同记录、不同字段会自动合并。下面按记录列出同一条记录、同一字段被两端改成不同值的情况；默认不预选，逐项确认全部字段后才能写入云端。'
  }
  return '你选择了整端覆盖，但云端在检查后又出现了新修订。请明确继续用本机覆盖，或改为拉回云端。'
})
const batchPrompt = computed(() => {
  if (!batchSide.value) return ''
  const side = batchSide.value === 'local' ? '本机' : '云端'
  return `将把全部 ${conflicts.value.length} 个冲突字段改为保留${side}版本，并覆盖你已逐项做的选择。`
})
const batchConfirmLabel = computed(() => batchSide.value === 'local' ? '确认全部保留本机' : '确认全部保留云端')

watch(
  () => [props.open, props.info] as const,
  () => {
    choices.value = {}
    batchSide.value = null
  },
  { immediate: true },
)

function recordSelected(record: { rows: Array<{ id: string }> }): number {
  return record.rows.filter(row => !!choices.value[row.id]).length
}

function choose(row: ConflictDisplayRow, side: MergeSide): void {
  choices.value = { ...choices.value, [row.id]: side }
  batchSide.value = null
}

function armBatch(side: MergeSide): void {
  batchSide.value = side
}

function cancelBatch(): void {
  batchSide.value = null
}

function applyBatch(): void {
  if (!batchSide.value) return
  choices.value = Object.fromEntries(conflicts.value.map(row => [row.id, batchSide.value])) as MergeChoices
  batchSide.value = null
}

function resolve(choice: CloudUploadDecision): void {
  emit('resolve', choice)
}

function confirmMerge(): void {
  if (!allChosen.value) return
  resolve({ action: 'merge', choices: { ...choices.value } })
}

function technicalJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  resolve({ action: 'cancel' })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="cmc-mask"
      data-a11y-container
      @keydown="onKeydown"
      @click.self="resolve({ action: 'cancel' })"
    >
      <section
        ref="panel"
        class="cmc-panel"
        :class="{ merge: mergeMode }"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cmc-title"
        aria-describedby="cmc-intro"
      >
        <header class="cmc-head">
          <span class="cmc-mark"><Icon name="refresh" :size="17" /></span>
          <div>
            <h2 id="cmc-title">{{ title }}</h2>
            <p>本机基线修订 {{ info?.localRevision || 0 }} · 云端当前修订 {{ info?.remoteRevision || 0 }}</p>
          </div>
          <button class="cmc-x" type="button" aria-label="取消同步" @click="resolve({ action: 'cancel' })"><Icon name="x" :size="16" /></button>
        </header>

        <p id="cmc-intro" class="cmc-intro">{{ intro }}</p>

        <template v-if="mergeMode">
          <div class="cmc-stats" aria-label="冲突处理进度">
            <div><b>{{ model.totalRecords }}</b><span>条冲突记录</span></div>
            <div><b>{{ model.totalFields }}</b><span>个冲突字段</span></div>
            <div><b>{{ selectedCount }} / {{ model.totalFields }}</b><span>已确认</span></div>
          </div>

          <div class="cmc-list">
            <article
              v-for="card in model.records"
              :key="card.key"
              class="cmc-record"
              data-testid="merge-conflict-record"
            >
              <header class="cmc-record-head">
                <span class="cmc-type">{{ card.typeLabel }}</span>
                <div class="cmc-record-copy">
                  <h3>{{ card.recordLabel }}</h3>
                  <p v-if="card.contextLabel">{{ card.contextLabel }}</p>
                </div>
                <span
                  class="cmc-record-progress"
                  :class="{ complete: recordSelected(card) === card.rows.length }"
                >{{ recordSelected(card) }} / {{ card.rows.length }}</span>
              </header>

              <section
                v-for="row in card.rows"
                :key="row.id"
                class="cmc-field"
                data-testid="merge-conflict-field"
              >
                <div class="cmc-field-head">
                  <div>
                    <b>{{ row.fieldLabel }}</b>
                    <small>{{ row.kindLabel }}</small>
                  </div>
                  <span
                    class="cmc-choice-hint"
                    :class="{ chosen: !!choices[row.id] }"
                  >{{ choices[row.id] ? (choices[row.id] === 'local' ? '已选：保留本机' : '已选：保留云端') : '未选择' }}</span>
                </div>

                <div class="cmc-values">
                  <div class="base">
                    <span>共同基线</span>
                    <div class="cmc-value-text" :class="{ empty: row.base.empty }">{{ row.base.text }}</div>
                  </div>
                  <div class="local">
                    <span>本机版本</span>
                    <div class="cmc-value-text" :class="{ empty: row.local.empty }">{{ row.local.text }}</div>
                  </div>
                  <div class="remote">
                    <span>云端版本</span>
                    <div class="cmc-value-text" :class="{ empty: row.remote.empty }">{{ row.remote.text }}</div>
                  </div>
                </div>

                <div class="cmc-field-actions">
                  <p v-if="!choices[row.id]">请明确选择这一项保留哪个版本</p>
                  <div class="cmc-seg" role="group" :aria-label="`${card.recordLabel} ${row.fieldLabel} 保留版本`">
                    <button
                      type="button"
                      :class="{ on: choices[row.id] === 'local' }"
                      :aria-pressed="choices[row.id] === 'local'"
                      @click="choose(row, 'local')"
                    >保留本机</button>
                    <button
                      type="button"
                      :class="{ on: choices[row.id] === 'remote' }"
                      :aria-pressed="choices[row.id] === 'remote'"
                      @click="choose(row, 'remote')"
                    >保留云端</button>
                  </div>
                </div>

                <details class="cmc-tech">
                  <summary>技术详情</summary>
                  <dl>
                    <div><dt>冲突 ID</dt><dd><code>{{ row.technical.conflictId }}</code></dd></div>
                    <div><dt>记录 ID</dt><dd><code>{{ row.technical.recordId }}</code></dd></div>
                    <div><dt>字段路径</dt><dd><code>{{ row.technical.fieldPath }}</code></dd></div>
                    <div><dt>技术路径</dt><dd><code>{{ row.technical.technicalPath }}</code></dd></div>
                    <div v-if="row.technical.recordPath"><dt>记录路径</dt><dd><code>{{ row.technical.recordPath }}</code></dd></div>
                  </dl>
                  <pre>{{ technicalJson(row.technical.raw) }}</pre>
                </details>
              </section>
            </article>
          </div>

          <section class="cmc-batch" aria-label="批量处理冲突">
            <details>
              <summary>批量处理（次要）</summary>
              <p>逐项选择是主流程。批量操作会替换上面所有字段的选择，必须再次确认后才会应用。</p>
              <div v-if="!batchSide" class="cmc-batch-actions">
                <button type="button" @click="armBatch('local')">全部保留本机</button>
                <button type="button" @click="armBatch('remote')">全部保留云端</button>
              </div>
              <div v-else class="cmc-batch-confirm">
                <p>{{ batchPrompt }}</p>
                <button class="danger-soft" type="button" @click="applyBatch">{{ batchConfirmLabel }}</button>
                <button type="button" @click="cancelBatch">取消批量</button>
              </div>
            </details>
          </section>
        </template>

        <footer class="cmc-actions">
          <button class="cmc-cancel" type="button" @click="resolve({ action: 'cancel' })">取消同步</button>
          <template v-if="mergeMode">
            <button type="button" @click="resolve({ action: 'download' })">全部拉回云端</button>
            <button class="primary" type="button" :disabled="!allChosen" @click="confirmMerge">
              合并并同步
            </button>
          </template>
          <template v-else>
            <button type="button" @click="resolve({ action: 'download' })">改为拉回云端</button>
            <button class="primary" type="button" @click="resolve({ action: 'upload' })">继续用本机覆盖</button>
          </template>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.cmc-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-confirm);
  display: grid;
  place-items: center;
  padding: 18px;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
}
.cmc-panel {
  width: min(720px, calc(100vw - 24px));
  max-height: min(90vh, 920px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: hidden;
  padding: 18px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}
.cmc-panel.merge { width: min(1120px, calc(100vw - 24px)); }
.cmc-head { display: flex; align-items: flex-start; gap: 10px; }
.cmc-mark {
  width: 36px;
  height: 36px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  background: var(--accent-light);
  color: var(--accent-ink);
}
.cmc-head > div { flex: 1; min-width: 0; }
.cmc-head h2 { margin: 0; color: var(--text); font-size: var(--fs-title); }
.cmc-head p { margin: 4px 0 0; color: var(--text-3); font-size: var(--fs-caption); }
.cmc-x {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.cmc-x:hover { background: var(--surface-2); color: var(--text); }
.cmc-intro {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.55;
}
.cmc-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.cmc-stats > div {
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
}
.cmc-stats b {
  display: block;
  color: var(--text);
  font-size: var(--fs-title);
  font-variant-numeric: tabular-nums;
}
.cmc-stats span { display: block; margin-top: 2px; color: var(--text-3); font-size: var(--fs-micro); }
.cmc-list {
  min-height: 0;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  overflow: auto;
  padding-right: 3px;
}
.cmc-record {
  overflow: hidden;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--surface-2) 64%, var(--surface));
}
.cmc-record-head {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 12px;
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 74%, var(--surface-2));
}
.cmc-type {
  flex: none;
  padding: 3px 7px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.cmc-record-copy { min-width: 0; flex: 1; }
.cmc-record-copy h3 {
  margin: 0;
  color: var(--text);
  font-size: var(--fs-body);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.cmc-record-copy p {
  margin: 3px 0 0;
  color: var(--text-3);
  font-size: var(--fs-caption);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.cmc-record-progress {
  flex: none;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-variant-numeric: tabular-nums;
}
.cmc-record-progress.complete {
  border-color: var(--success-border);
  background: var(--success-bg-soft);
  color: var(--success);
}
.cmc-field { padding: 11px 12px; border-top: 1px solid var(--border); }
.cmc-field:first-of-type { border-top: 0; }
.cmc-field-head { display: flex; align-items: flex-start; gap: 10px; }
.cmc-field-head > div { min-width: 0; flex: 1; }
.cmc-field-head b { display: block; color: var(--text); font-size: var(--fs-sub); overflow-wrap: anywhere; }
.cmc-field-head small { display: block; margin-top: 2px; color: var(--text-3); font-size: var(--fs-micro); }
.cmc-choice-hint {
  flex: none;
  color: var(--warning);
  font-size: var(--fs-micro);
}
.cmc-choice-hint.chosen { color: var(--success); }
.cmc-values {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin-top: 8px;
}
.cmc-values > div {
  min-width: 0;
  padding: 8px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface);
}
.cmc-values .local { box-shadow: inset 2px 0 0 var(--accent); }
.cmc-values .remote { box-shadow: inset 2px 0 0 var(--success); }
.cmc-values span {
  display: block;
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 600;
}
.cmc-value-text {
  max-height: 190px;
  margin-top: 5px;
  overflow: auto;
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.cmc-value-text.empty { color: var(--text-4); }
.cmc-field-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 8px;
}
.cmc-field-actions p {
  margin: 0 auto 0 0;
  color: var(--warning);
  font-size: var(--fs-micro);
}
.cmc-seg { display: inline-flex; flex: none; padding: 2px; border-radius: var(--radius-xs); background: var(--surface-3); }
.cmc-seg button {
  min-height: 28px;
  padding: 4px 10px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  cursor: pointer;
}
.cmc-seg button.on {
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: var(--shadow-sm);
  font-weight: 700;
}
.cmc-tech {
  margin-top: 8px;
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.cmc-tech summary { width: fit-content; cursor: pointer; }
.cmc-tech dl {
  display: grid;
  gap: 5px;
  margin: 7px 0 0;
  padding: 8px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
}
.cmc-tech dl > div { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 7px; }
.cmc-tech dt { color: var(--text-3); }
.cmc-tech dd { min-width: 0; margin: 0; }
.cmc-tech code {
  font-family: var(--font-mono);
  font-size: var(--fs-micro);
  overflow-wrap: anywhere;
}
.cmc-tech pre {
  max-height: 220px;
  margin: 7px 0 0;
  overflow: auto;
  padding: 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-3);
  color: var(--text-2);
  font-family: var(--font-mono);
  font-size: var(--fs-micro);
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.cmc-batch {
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-micro);
}
.cmc-batch details { padding: 8px 10px; }
.cmc-batch summary { width: fit-content; cursor: pointer; }
.cmc-batch p { margin: 7px 0; line-height: 1.55; }
.cmc-batch-actions, .cmc-batch-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.cmc-batch button {
  min-height: 28px;
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  cursor: pointer;
}
.cmc-batch button.danger-soft {
  border-color: var(--warning-border);
  background: var(--warning-bg-soft);
  color: var(--text);
}
.cmc-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.cmc-actions button {
  min-height: 32px;
  padding: 5px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  cursor: pointer;
}
.cmc-actions button.primary { border-color: var(--accent); background: var(--accent); color: var(--on-accent); font-weight: 700; }
.cmc-actions button.primary:hover { background: var(--accent-hover); }
.cmc-actions button:disabled { opacity: var(--opacity-disabled); cursor: not-allowed; }
.cmc-actions .cmc-cancel { margin-right: auto; }
@media (max-width: 760px) {
  .cmc-mask { padding: 8px; }
  .cmc-panel, .cmc-panel.merge { width: calc(100vw - 16px); max-height: 94vh; padding: 13px; }
  .cmc-stats { grid-template-columns: 1fr; }
  .cmc-record-head { flex-wrap: wrap; }
  .cmc-record-progress { margin-left: auto; }
  .cmc-values { grid-template-columns: 1fr; }
  .cmc-field-actions { align-items: stretch; flex-direction: column; }
  .cmc-field-actions p { margin: 0; }
  .cmc-seg { width: 100%; }
  .cmc-seg button { flex: 1; }
  .cmc-tech dl > div { grid-template-columns: 1fr; gap: 2px; }
  .cmc-actions .cmc-cancel { width: 100%; margin-right: 0; }
}
</style>
