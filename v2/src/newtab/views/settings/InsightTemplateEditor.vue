<script setup lang="ts">
/**
 * V4.9.0 · 洞察报告模板编辑器（设置页「AI 认知协作者 › 洞察报告模板」）。
 *
 * 用户拍板：「卡片的字段和洞察报告的模板设置，需要提供自定义的设置模块」。
 * 字段那半在 FieldEditor（走 catalog / fieldConfig 体系）；模板这半在这里：
 * 标题格式、章节增删与改写、章节顺序、额外问题、恢复默认。
 *
 * ★三条纪律（都是本仓的硬性规则，写在这里是因为它们在模板编辑里最容易踩）：
 *  1. 拖拽排序**回写源数组的 order 字段**（硬性规则 4）——渲染用的有序列表是 computed 里
 *     `[...arr].sort()` 出来的**新数组**，排序结果只用于显示；真改顺序时按 order 落回
 *     源数组并重排 0..n-1，绝不在 computed 里对源数组原地 `.sort()`。
 *  2. 样式只用 `tokens.css` 语义令牌，**零硬编码色值**（硬性规则 5）。同目录
 *     TaskStatusEditor 里的 `color:#fff` 是旧写法，不模仿。
 *  3. 浏览器原生弹窗全面禁用：删除确认走 `useConfirm`，回执走 `showToast`。
 */
import { computed, onMounted, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import { useConfirm } from '@/shared/components/confirm'
import { showToast } from '@/shared/components/toast'
import {
  EXTRA_QUESTIONS_CAP,
  EXTRA_QUESTION_LEN_CAP,
  INSIGHT_REPORT_TYPES,
  REPORT_TYPE_LABEL,
  REQUIRED_SECTION_KEYS,
  SECTIONS_CAP,
  defaultInsightTemplates,
  loadInsightTemplates,
  normalizeSectionOrder,
  resetTemplateToDefault,
  saveInsightTemplates,
  type InsightReportType,
  type InsightTemplate,
  type InsightTemplateSection,
} from '@/shared/ai/insightTemplates'

/** 模板全表（已载入的缓存副本；改完即 save，save 内部同步刷新模块缓存） */
const templates = ref<InsightTemplate[]>([])
const activeType = ref<InsightReportType>('resource-weekly')
const draftQuestion = ref('')
const busy = ref(false)

const current = computed<InsightTemplate | null>(() =>
  templates.value.find(t => t.reportType === activeType.value) || null)

/**
 * 渲染用的有序章节。
 *
 * ★这里是 `[...].sort()` 的**拷贝排序**：排序只服务于显示，不动源数组。
 * 真改顺序走 reorderSection —— 那里按 order 落回源数组并重排 0..n-1（硬性规则 4）。
 */
const orderedSections = computed<InsightTemplateSection[]>(() => {
  const row = current.value
  if (!row) return []
  return [...row.sections].sort((a, b) => a.order - b.order)
})

const isDefault = computed<boolean>(() => {
  const row = current.value
  if (!row) return true
  const base = defaultInsightTemplates().find(t => t.reportType === row.reportType)
  if (!base) return false
  /* 版本号不参与比较：改过又改回来的模板，版本已经 +1，但内容与默认一致 ——
     此时「恢复默认」仍然有意义（把版本再推一格，明确告诉历史报告「结构回到了默认」）。 */
  return JSON.stringify({ ...row, version: 0 }) === JSON.stringify({ ...base, version: 0 })
})

function isRequiredSection(section: InsightTemplateSection): boolean {
  return section.required === true || (REQUIRED_SECTION_KEYS as readonly string[]).includes(section.key)
}

async function refresh(): Promise<void> {
  templates.value = (await loadInsightTemplates()).map(row => ({
    ...row,
    sections: row.sections.map(s => ({ ...s })),
    extraQuestions: [...row.extraQuestions],
  }))
}

onMounted(() => { void refresh() })

/**
 * 落盘 + 版本 +1。
 *
 * 为什么每次改都 bump：模板版本是「历史报告按生成时结构阅读」的唯一凭据。
 * 内容变了版本不动的话，新老报告会被当成同一版结构，读的时候对不上。
 * 这里不按字段判断「算不算改」——用户点保存就是认为改了，猜错了会留下假版本。
 */
async function commit(message: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    const list = templates.value.map(row => row.reportType === activeType.value
      ? { ...row, version: row.version + 1 }
      : row)
    await saveInsightTemplates(list)
    await refresh()
    showToast(`${message}（模板版本 v${current.value?.version ?? 1}，新报告按新版生成）`)
  } finally {
    busy.value = false
  }
}

function setTitleFormat(event: Event): void {
  const row = current.value
  if (!row) return
  const value = (event.target as HTMLInputElement).value.trim()
  if (!value) {
    ;(event.target as HTMLInputElement).value = row.titleFormat
    showToast('标题格式不能为空')
    return
  }
  if (value === row.titleFormat) return
  row.titleFormat = value
  void commit('标题格式已更新')
}

function renameSection(section: InsightTemplateSection, event: Event): void {
  const value = (event.target as HTMLInputElement).value.trim()
  if (!value) {
    ;(event.target as HTMLInputElement).value = section.title
    showToast('章节标题不能为空')
    return
  }
  if (value === section.title) return
  section.title = value
  void commit(`章节「${value}」已改名`)
}

function editPrompt(section: InsightTemplateSection, event: Event): void {
  const value = (event.target as HTMLTextAreaElement).value.trim()
  if (value === section.prompt) return
  section.prompt = value
  void commit(`章节「${section.title}」的写作要求已更新`)
}

/** 改顺序：按 order 落回**源数组**并重排 0..n-1（硬性规则 4：不许 computed 原地 sort）。 */
function reorderSection(fromIndex: number, toIndex: number): void {
  const row = current.value
  if (!row) return
  const rows = orderedSections.value
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= rows.length || toIndex >= rows.length || fromIndex === toIndex) return
  const next = [...rows]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  next.forEach((section, index) => { section.order = index })
  /* 源数组也要换成新顺序：落盘的 JSON 数组顺序与 order 字段保持一致，
     否则下次读盘时「按 order 排序」与「按数组下标」两套口径会打架。 */
  row.sections = normalizeSectionOrder(next)
  void commit('章节顺序已调整')
}

function moveSection(index: number, delta: number): void {
  reorderSection(index, index + delta)
}

/* ---- 拖拽（键盘可达走上下移按钮；拖拽是同一份 reorderSection 的鼠标入口） ---- */
const dragIndex = ref(-1)
function onDragStart(index: number): void { dragIndex.value = index }
function onDragOver(event: DragEvent): void { event.preventDefault() }
function onDrop(index: number): void {
  const from = dragIndex.value
  dragIndex.value = -1
  if (from < 0) return
  reorderSection(from, index)
}

function addSection(): void {
  const row = current.value
  if (!row) return
  if (row.sections.length >= SECTIONS_CAP) {
    showToast(`章节数已达上限 ${SECTIONS_CAP}`)
    return
  }
  /* key 用序号而非时间戳：模板 key 会写进报告 sections，历史报告按 key 对齐章节；
     时间戳会让「同一份模板的同一段」在两次生成间对不上。 */
  let n = row.sections.length + 1
  while (row.sections.some(s => s.key === `custom-${n}`)) n++
  row.sections = normalizeSectionOrder([
    ...row.sections,
    { key: `custom-${n}`, title: `自定义章节 ${n}`, prompt: '', required: false, order: row.sections.length },
  ])
  void commit('已添加自定义章节')
}

async function removeSection(section: InsightTemplateSection): Promise<void> {
  const row = current.value
  if (!row) return
  if (isRequiredSection(section)) {
    showToast('「范围与结论 / 下一步 / 来源与缺口」是必含段，不可删除')
    return
  }
  if (!(await useConfirm({
    title: '删除章节',
    message: `确定从模板里删除「${section.title}」？已生成的历史报告不受影响（它们按生成时的版本阅读）。`,
    confirmText: '确认删除',
  }))) return
  row.sections = normalizeSectionOrder(row.sections.filter(s => s.key !== section.key))
  void commit(`已删除章节「${section.title}」`)
}

function addQuestion(): void {
  const row = current.value
  if (!row) return
  const value = draftQuestion.value.trim().slice(0, EXTRA_QUESTION_LEN_CAP)
  if (!value) {
    showToast('请输入要追加的问题')
    return
  }
  if (row.extraQuestions.length >= EXTRA_QUESTIONS_CAP) {
    showToast(`额外问题已达上限 ${EXTRA_QUESTIONS_CAP} 条`)
    return
  }
  if (row.extraQuestions.includes(value)) {
    showToast('已存在同样的问题')
    return
  }
  row.extraQuestions = [...row.extraQuestions, value]
  draftQuestion.value = ''
  void commit('已添加额外问题')
}

function removeQuestion(index: number): void {
  const row = current.value
  if (!row) return
  const hit = row.extraQuestions[index]
  row.extraQuestions = row.extraQuestions.filter((_, i) => i !== index)
  void commit(`已移除问题「${(hit || '').slice(0, 14)}」`)
}

async function restoreDefault(): Promise<void> {
  const row = current.value
  if (!row) return
  if (!(await useConfirm({
    title: '恢复默认模板',
    message: `确定把「${REPORT_TYPE_LABEL[row.reportType]}」的模板恢复为默认？自定义章节与额外问题会一并清掉，已生成的历史报告不受影响。`,
    confirmText: '恢复默认',
  }))) return
  busy.value = true
  try {
    /* 版本 +1 而不是回落到 1：版本只增不减，否则恢复后生成的新报告会与更早的历史报告撞版本。 */
    await resetTemplateToDefault(row.reportType)
    await refresh()
    showToast(`「${REPORT_TYPE_LABEL[row.reportType]}」已恢复默认（模板版本 v${current.value?.version ?? 1}）`)
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <div class="it-editor">
    <div class="it-caption">
      <span><Icon name="sparkle" :size="13" /> 洞察报告的章节结构、写作要求与标题格式</span>
      <small>模板只影响**之后生成**的报告；历史报告按生成时的版本阅读，改模板不会让它们变样</small>
    </div>

    <!-- 按报告类型分栏 -->
    <div class="it-tabs" role="tablist" aria-label="报告类型">
      <button
        v-for="type in INSIGHT_REPORT_TYPES"
        :key="type"
        type="button"
        class="it-tab"
        :class="{ on: activeType === type }"
        role="tab"
        :aria-selected="activeType === type"
        @click="activeType = type"
      >
        {{ REPORT_TYPE_LABEL[type] }}
      </button>
    </div>

    <template v-if="current">
      <label class="it-field">
        <span>标题格式</span>
        <input
          class="gs-input it-title"
          :value="current.titleFormat"
          maxlength="60"
          aria-label="标题格式"
          @change="setTitleFormat"
        >
        <small>可用占位符 <code>{scope}</code>（分析范围）、<code>{date}</code>（生成日）</small>
      </label>

      <div class="it-section-head">
        <b>章节</b>
        <span>拖拽或用上下按钮调顺序；「范围与结论 / 下一步 / 来源与缺口」必含不可删</span>
        <button class="gs-btn it-add" type="button" :disabled="busy" @click="addSection"><Icon name="plus" :size="12" /> 添加章节</button>
      </div>

      <div class="it-sections">
        <div
          v-for="(section, index) in orderedSections"
          :key="section.key"
          class="it-section"
          :class="{ dragging: dragIndex === index, locked: isRequiredSection(section) }"
          draggable="true"
          @dragstart="onDragStart(index)"
          @dragover="onDragOver($event)"
          @drop="onDrop(index)"
          @dragend="dragIndex = -1"
        >
          <div class="it-section-row">
            <span class="it-drag" aria-hidden="true">⋮⋮</span>
            <input
              class="gs-input it-section-title"
              :value="section.title"
              maxlength="24"
              aria-label="章节标题"
              @change="renameSection(section, $event)"
            >
            <span v-if="isRequiredSection(section)" class="it-req">必含</span>
            <div class="it-actions">
              <button type="button" title="上移" :disabled="index === 0" @click="moveSection(index, -1)"><Icon name="arrowup" :size="12" /></button>
              <button type="button" title="下移" :disabled="index === orderedSections.length - 1" @click="moveSection(index, 1)"><Icon name="arrowdown" :size="12" /></button>
              <button class="danger" type="button" title="删除章节" :disabled="isRequiredSection(section)" @click="removeSection(section)"><Icon name="trash" :size="12" /></button>
            </div>
          </div>
          <textarea
            class="gs-input it-prompt"
            rows="2"
            :value="section.prompt"
            placeholder="这一段要模型怎么写（留空 = 不额外要求）"
            aria-label="章节写作要求"
            @change="editPrompt(section, $event)"
          />
        </div>
      </div>

      <div class="it-section-head">
        <b>额外问题</b>
        <span>每次生成时追加问模型的问题（最多 {{ EXTRA_QUESTIONS_CAP }} 条，每条 {{ EXTRA_QUESTION_LEN_CAP }} 字内）</span>
      </div>

      <div class="it-questions">
        <div v-for="(q, i) in current.extraQuestions" :key="`${i}-${q}`" class="it-question">
          <span class="it-q-text">{{ q }}</span>
          <button class="danger" type="button" title="移除问题" @click="removeQuestion(i)"><Icon name="x" :size="12" /></button>
        </div>
        <div class="it-q-add">
          <input
            v-model="draftQuestion"
            class="gs-input"
            :maxlength="EXTRA_QUESTION_LEN_CAP"
            placeholder="如：本周哪张卡最该先处理？"
            aria-label="新额外问题"
            @keydown.enter.prevent="addQuestion"
          >
          <button class="gs-btn" type="button" :disabled="busy" @click="addQuestion"><Icon name="plus" :size="12" /> 添加问题</button>
        </div>
      </div>

      <div class="it-foot">
        <span class="it-ver">模板版本 v{{ current.version }} · 章节 {{ current.sections.length }} 段 · 额外问题 {{ current.extraQuestions.length }} 条</span>
        <button class="gs-btn" type="button" :disabled="busy || isDefault" :title="isDefault ? '当前已是默认模板' : '恢复内置默认结构'" @click="restoreDefault">
          <Icon name="rotateccw" :size="12" /> 恢复默认
        </button>
      </div>
    </template>
  </div>
</template>

<style src="./base.css"></style>

<style scoped>
/* 全部走 tokens.css 语义令牌（硬性规则 5）：四套正式主题各自定义这些变量，
   写死色值会让纸墨白 / 极简白下直接失配。 */
.it-editor { display: flex; flex-direction: column; gap: var(--sp-3); }
.it-caption { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: 10px 12px; border-radius: var(--radius-sm); background: var(--accent-light); color: var(--accent-ink); font-size: var(--fs-caption); }
.it-caption span { display: inline-flex; align-items: center; gap: 5px; }
.it-caption small { color: var(--text-3); }
.it-tabs { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.it-tab { min-height: 30px; padding: 0 var(--sp-3); border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface-2); color: var(--text-3); font: inherit; font-size: var(--fs-caption); cursor: pointer; }
.it-tab.on { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); background: var(--accent-light); color: var(--accent-ink); }
.it-tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.it-field { display: flex; flex-direction: column; gap: 5px; }
.it-field > span { font-size: var(--fs-caption); color: var(--text-2); font-weight: 600; }
.it-field small { font-size: var(--fs-micro); color: var(--text-3); }
.it-field code { padding: 1px 5px; border-radius: var(--radius-xs); background: var(--surface-3); color: var(--accent-ink); font-family: inherit; }
.it-title { min-height: 32px; }
.it-section-head { display: flex; align-items: center; gap: var(--sp-2); padding-top: var(--sp-2); border-top: 1px solid var(--border); }
.it-section-head b { font-size: var(--fs-caption); color: var(--text); }
.it-section-head span { font-size: var(--fs-micro); color: var(--text-3); flex: 1; min-width: 0; }
.it-add { flex-shrink: 0; }
.it-sections { display: flex; flex-direction: column; gap: 7px; }
.it-section { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
.it-section.locked { background: var(--surface-2); }
.it-section.dragging { opacity: 0.4; border-style: dashed; }
.it-section-row { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto auto; align-items: center; gap: 9px; }
.it-drag { color: var(--text-4); cursor: grab; }
.it-section-title { min-height: 32px; }
.it-req { padding: 2px 8px; border-radius: var(--radius-full); background: var(--tag-ok-bg); color: var(--tag-ok-text); font-size: var(--fs-micro); white-space: nowrap; }
.it-actions { display: flex; gap: 3px; }
.it-actions button, .it-question button { display: inline-grid; width: 26px; height: 26px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--text-3); cursor: pointer; }
.it-actions button:hover, .it-question button:hover { background: var(--surface-2); color: var(--text); }
.it-actions button.danger:hover, .it-question button.danger:hover { background: var(--tag-danger-bg); color: var(--danger); }
.it-actions button:disabled { opacity: var(--opacity-disabled); cursor: not-allowed; }
.it-actions button:focus-visible, .it-question button:focus-visible, .it-q-add button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.it-prompt { min-height: 52px; resize: vertical; line-height: 1.6; }
.it-questions { display: flex; flex-direction: column; gap: 6px; }
.it-question { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); padding: 6px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
.it-q-text { font-size: var(--fs-sub); color: var(--text-2); min-width: 0; overflow-wrap: anywhere; }
.it-q-add { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 9px; }
.it-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding-top: var(--sp-3); border-top: 1px solid var(--border); }
.it-ver { font-size: var(--fs-micro); color: var(--text-3); }
@media (max-width: 720px) {
  .it-caption { align-items: flex-start; flex-direction: column; }
  .it-section-row { grid-template-columns: 18px minmax(0, 1fr) auto; }
  .it-req { grid-column: 3; }
  .it-actions { grid-column: 1 / -1; justify-content: flex-end; }
  .it-q-add { grid-template-columns: minmax(0, 1fr); }
  .it-foot { align-items: flex-start; flex-direction: column; }
}
</style>
