<script setup lang="ts">
/**
 * 第卅九轮 V2.15.0（技术债，第卅七轮 REQ-042 拍板）：资源卡编辑表单（共享单份）
 * - 合一对象：Workspace 内联抽屉（原 dr-* 字段区/标题/footer）与 ResourceDetailDrawer（原 red-* 全套）
 * - 范围：标题 / 链接(类型·输入·file 告警) / TagPicker / 描述(拖拽记忆) /
 *         附件(REQ-048) / extra 插槽(宿主差异内容，如使用统计) / 创建更新时刻
 *         （R162：被任务挂载区块随任务↔资源挂载关系退役）
 * - R165-A（方案 A 标准）：**删「策展台」下拉**——资源台里恒为真身、零信息，且唯一动作与 ADR-08 矛盾
 *         （曾致真身静默迁移 BUG，见下方历史注释）；分类升整行。AI 主上下文动作与链接动作改由宿主经
 *         **title-extra / link-actions 插槽**注入（页脚只留 删除+保存 两钮）。
 * - V3.7.0（R179）：**分类行随 hub 分类退役**——池卡分类迁为两级标签树（TAG_SEP 路径），
 *         组织机制由「标签」（TagPicker）独任；CatPicker 唯一宿主就此下线（组件本体保留，随管理面再议）。
 * - 行为约定：
 *   ① 标题/链接/描述 Ctrl+Enter 保存（emit save）
 *   ③ 附件变更即时持久化：已入库卡(idx>=0)写回 + persist；新建未入库仅暂挂 model（宿主保存时统一入库）
 * - 宿主保留：容器与开关态（Drawer.vue 或自绘 overlay/drawer）、主标题（DetailTitle）、AI 入口条、save/delete/open/copy handler
 */
import Icon from '@/shared/components/Icon.vue'
import { computed, nextTick, ref } from 'vue'
import TagPicker from '@/shared/components/TagPicker.vue'
import AssetManager from '@/shared/components/AssetManager.vue'
import { showToast } from '@/shared/components/toast'
import { useAppStore } from '../stores/app'
import { useTaHeight } from '@/shared/utils/taHeight'
// R87（R7）：链接三态判据收敛到 shared/utils/link（此前 isFullPath 是本组件私有函数，卡片视图用不到）
import { linkStateOf, LINK_SLOT_TABS, linkPlaceholderFor, slotFillOf, switchLinkSlot, setLinkSlot } from '@/shared/utils/link'
import type { ResourceCard, AssetMeta, SourceType } from '@/shared/models'

const props = defineProps<{
  /** 编辑中的资源卡（宿主 reactive 对象，字段直接 v-model 生效） */
  model: ResourceCard
  /** 描述框高度记忆键（如 'ws-note' / 'res-drawer-note'，保留两处既有拖拽记忆） */
  heightKey: string
}>()
const emit = defineEmits<{
  /** Ctrl+Enter 快捷保存（宿主执行保存+关闭） */
  (e: 'save'): void
}>()

const store = useAppStore()
/* V4.9.3：两块文本域各记各的高度。资源卡详情的「我的注解」「使用场景」用户反馈占据空间过大
   ⇒ 起步压低（128 / 96）、下限放开到 56px、上限放到 640px，既能收成一行也能拉成半屏。
   工作台与好奇心仍走签名默认（180 / 100 / 420），行为一字未动。 */
const { taH: noteH, startTaResize: startNoteResize } = useTaHeight(props.heightKey, store.ui, 128, 56, 640)
const { taH: usageH, startTaResize: startUsageResize } = useTaHeight(`${props.heightKey}-usage`, store.ui, 96, 56, 640)

const SOURCE_OPTIONS: Array<{ value: SourceType; label: string }> = [
  { value: 'official', label: '官方' },
  { value: 'academic', label: '学术' },
  { value: 'media', label: '媒体' },
  { value: 'personal', label: '个人' },
  { value: 'ai-tool', label: 'AI 工具' },
  { value: 'own-work', label: '自己的成果' },
]
const sourceTypeValue = computed({
  get: () => props.model.sourceType || '',
  set: (value: string) => { props.model.sourceType = (value || undefined) as SourceType | undefined },
})
/* ★V4.9.3：值原先只有 AI 能写，表单里是只读 <code> —— 用户在设置里定义了字段却永远填不了值。
   现在**字符串值**可直接改；非字符串值仍只读（AI 承诺「不改字段类型」，给它一个输入框等于骗用户能改类型）。 */
const customEntries = computed(() => Object.entries(props.model.customFields || {})
  .filter(([key, value]) => !key.startsWith('__') && key !== 'captureInboxId' && value !== undefined && value !== null)
  .map(([key, value]) => ({
    key,
    label: key.replace(/^custom_/, '').replace(/[_-]+/g, ' '),
    text: typeof value === 'string' ? value : JSON.stringify(value),
    editable: typeof value === 'string',
  })))

function setCustomValue(key: string, value: string): void {
  const fields = props.model.customFields
  if (!fields || typeof fields[key] !== 'string') return
  fields[key] = value
}

/**
 * V3.7.0（R179）：分类行退役（catOptions / treeCatOptions / CatPicker 一并下线）。
 * 历史（R165-A/R169 注释存档）：「策展台」下拉在资源台里恒为「资源台（真身）」——零信息控件，
 * 且唯一动作是把卡片 `workspaceId` 改写、真身静默迁去策展台（镜像原地不动），与 ADR-08 矛盾；
 * R169 起分类候选改按卡当前所在台过滤的自绘选择器。现 hub 分类整体迁为两级标签树（TAG_SEP 路径），
 * 卡的组织机制由「标签」独任——字段 categoryId 仍随卡持久化（遗留），只是不再有 UI 改它。
 */
// R169-T2：三槽的文案与占位符取自 LINK_SLOT_TABS（唯一真源），不再在本组件里按 linkType 分支写死
const linkPlaceholder = computed(() => linkPlaceholderFor(props.model.linkType))
/** 三槽填写状态（●=有值 / ○=空），点 tab 时一眼看出另外两条挂没挂 */
const slotFill = computed(() => slotFillOf(props.model))
/** 当前槽空着：这不是"断链"，别拿断链文案吓人（旧缺陷正是切到空槽立刻报"仅存文件名"） */
const slotEmpty = computed(() => !(props.model.link || '').trim())

// R87（R7）：本地 isFullPath 退役 —— 判据迁至 shared/utils/link 的 linkStateOf。
// 行为差异（**修正既有缺陷**）：zy-asset:// 附件卡（R80 起本地文件导入的标准形态）linkType 是 file 但
// 走预览通道打开，此前会被误报「仅存文件名，请补全完整路径」；现 linkStateOf 判为 ok，告警不再出现。
const linkIncomplete = computed(() => linkStateOf(props.model.linkType, props.model.link) === 'incomplete')

/** R87（R7-②）：一键补全入口——宿主点卡片上的 ⚠ 徽标后调到此处，直接把光标送进链接输入框 */
const linkInputRef = ref<HTMLInputElement | null>(null)
function focusLink() {
  nextTick(() => { linkInputRef.value?.focus(); linkInputRef.value?.select() })
}
defineExpose({ focusLink })

/** REQ-048：附件变更即时持久化（本体已写 IndexedDB；此处同步 meta 引用。新建未入库仅暂挂 model） */
function onAssetsChange(v: AssetMeta[] | null | undefined) {
  props.model.assets = v || []
  if (!store.data || !props.model.id) return
  const idx = store.data.resources.findIndex(r => r.id === props.model.id)
  if (idx >= 0) { store.data.resources[idx] = { ...props.model }; store.persist() }
}

/**
 * 第卌二轮 REQ-061：HTML 上传联动（拍板 q-2：仅空标题/等于旧文件名时覆盖，保护手打标题）
 * 第卌四轮 T-08：泛化支持 PDF（AssetManager 对 HTML/PDF 均发 html-added 事件）
 * - 标题：空 或 等于旧文档文件名（去扩展名）→ 自动取新文件名（去扩展名）；否则保留并 Toast 提示
 * - 链接属性：linkType → 'file'（本地文件）；link → 'zy-asset://<id>'（内部附件引用，不暴露本机路径）
 */
const DOC_NAME_RE = /\.(html?|pdf)$/i
function onHtmlAdded(meta: AssetMeta, replacedOld: AssetMeta | null) {
  const stem = (meta.name || '').replace(DOC_NAME_RE, '')
  const oldStems = [replacedOld, ...(props.model.assets || []).filter(a => a.kind === meta.kind && a.id !== meta.id)]
    .filter((a): a is AssetMeta => !!a)
    .map(a => (a.name || '').replace(DOC_NAME_RE, ''))
  const cur = (props.model.title || '').trim()
  if (!cur || oldStems.includes(cur)) {
    if (stem) props.model.title = stem
  } else {
    showToast(`已替换原 ${meta.kind === 'pdf' ? 'PDF' : 'HTML'}；标题保留手打内容，可自行编辑`)
  }
  // R169-T2：挂载附件是"换槽写值"，不是"连写两个字段"——原先直写 linkType + link，
  // 卡上原本那条 URL 会被就地冲掉（切回 URL 槽发现空了）。
  setLinkSlot(props.model, 'file', `zy-asset://${meta.id}`)
  showToast(meta.kind === 'pdf'
    ? '已挂载 PDF：双击卡片即可在新标签页打开（Chrome 内置 viewer）'
    : '已挂载 HTML：双击卡片即可在新标签页完整打开')
  onAssetsChange(props.model.assets)
}

function fmtTs(ts?: number): string {
  return ts ? new Date(ts).toLocaleString('zh-CN', { hour12: false }) : '—'
}
</script>

<template>
  <!-- R167：三块分组面板（链接与归档 / 我的注解=焦点 / 关联与凭证）。
       ★主标题不在这里：它属于抽屉头（DetailTitle），两宿主各有一份头 ⇒ 表单只管内容分区，
         标题若在表单里再留一份，就会出现"头部一份可编辑 + 正文一份可编辑"同屏两处。 -->
  <div class="ref-form">
    <!-- 宿主差异区（RDD：使用记录重点块）。放在正文第一块：AI 入口条之下先回答
         「这张卡值不值得再打开」，再进入链接/注解等编辑字段。Workspace 内联抽屉不填此槽。 -->
    <slot name="before-note" />

    <section class="ds-pnl">
      <div class="ds-pnl-h"><b>链接与归档</b><i>双击卡片即打开 · Ctrl+<Icon name="arrowleft" :size="13"/> 保存</i></div>
      <div class="ds-kv"><span class="k">链接</span><span class="v">
        <div class="ds-seg">
          <span v-for="tb in LINK_SLOT_TABS" :key="tb.t" v-pressable :class="{ on: model.linkType === tb.t }"
            :title="tb.label + ' 槽：' + (slotFill[tb.t] || '空')" @click="switchLinkSlot(model, tb.t)">
            {{ tb.label }}<i class="ds-seg-dot">{{ slotFill[tb.t] ? '●' : '○' }}</i>
          </span>
        </div>
        <input ref="linkInputRef" type="text" class="ds-in" v-model="model.link" :placeholder="linkPlaceholder"
          @keydown.ctrl.enter.prevent="emit('save')" @keydown.meta.enter.prevent="emit('save')">
        <slot name="link-actions" />
      </span></div>
      <div v-if="slotEmpty" class="ds-slot-empty">
        这一槽是空的 —— 三条链接各自独立（URL / 本地 / Obsidian），切过去没有就说明还没填，双击不会去打另一条。
      </div>
      <div v-if="linkIncomplete" class="ref-warn">
        <Icon name="warn" :size="13"/> 当前仅存文件名，双击打开前请补全完整路径（如 D:\docs\file.pdf）
      </div>
      <div class="ds-kv"><span class="k">来源</span><span class="v">
        <select v-model="sourceTypeValue" class="ds-in ref-source-select" aria-label="来源类型">
          <option value="">未标注</option>
          <option v-for="option in SOURCE_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </span></div>
      <!-- V3.7.0（R179）：分类行退役（hub 分类→标签树），卡的组织机制由下行「标签」独任 -->
      <div class="ds-kv"><span class="k">标签</span><span class="v"><TagPicker v-model="model.tags" /></span></div>
    </section>

    <section class="ds-pnl hero">
      <div class="ds-pnl-h"><b>我的注解</b><i>为什么收藏它 · 点进去即编辑</i><span class="r">{{ (model.description || '').length }} 字</span></div>
      <div class="ref-ta-wrap">
        <textarea class="ds-hero-note" v-model="model.description" :style="{ height: noteH + 'px' }" placeholder="对这个资源的注解、思考、摘录..."
          @keydown.ctrl.enter.prevent="emit('save')" @keydown.meta.enter.prevent="emit('save')"></textarea>
        <div class="ref-ta-resize" @mousedown="startNoteResize" title="拖拽调节高度（记忆保存）"></div>
      </div>
    </section>

    <!-- V4.9.0：使用场景。独立一块而不是塞进「我的注解」——两者语义不同：
         注解是「我为什么收藏它」（主观），使用场景是「这张卡什么时候用、怎么用、能产出什么」（可执行）。
         混在一个 textarea 里，AI 补全的内容会跟用户自己的注解缠在一起，用户改不动也分不清。
         内容由「AI 优化」补全，用户可随时手改；空着不挡任何事（字段可选，读取处一律兜底）。 -->
    <section class="ds-pnl">
      <div class="ds-pnl-h"><b>使用场景</b><i>什么时候用 · 怎么用 · 能产出什么</i><span class="r">{{ (model.usageScenario || '').length }} 字</span></div>
      <div class="ref-ta-wrap">
        <textarea class="ds-in ref-usage" v-model="model.usageScenario" :style="{ height: usageH + 'px' }"
          placeholder="触发时机 → 如何调用 → 预期产物；可补「对应：目标 › 项目 › 指标」。留空可点「AI 优化」自动补全。"
          aria-label="使用场景"
          @keydown.ctrl.enter.prevent="emit('save')" @keydown.meta.enter.prevent="emit('save')"></textarea>
        <div class="ref-ta-resize" @mousedown="startUsageResize" title="拖拽调节高度（记忆保存）"></div>
      </div>
      <p class="ref-usage-note">「AI 优化」会结合卡面、链接正文与六层方向链补全本栏；已填内容默认不覆盖，需你勾选才改。</p>
    </section>

    <section class="ds-pnl">
      <div class="ds-pnl-h"><b>关联与凭证</b><i>附件与时间</i></div>
      <!-- 宿主差异内容（RDD：论点块只读；使用统计已提为宿主 #before-note 重点块） -->
      <slot name="extra" />
      <details class="ds-details">
        <summary>附件 <span v-if="model.assets?.length" class="cnt">({{ model.assets.length }})</span>
          <span class="right">图片弹窗预览 / HTML 新标签打开</span>
        </summary>
        <AssetManager v-model="model.assets" :owner-id="model.id" @update:model-value="onAssetsChange" @html-added="onHtmlAdded" />
        <!-- R167：附件上限从「? tooltip」搬进展开区（说明该在看得见的地方，不该藏在一次悬停里） -->
        <div class="ref-limits">图片 ≤9 张（单张 ≤10MB）· HTML 单卡 1 个（≤20MB，重复上传=替换）· PDF 单卡 1 份（≤100MB）· 双击文件名在浏览器中打开</div>
      </details>
      <details v-if="customEntries.length" class="ds-details ref-custom">
        <summary>自定义字段 <span class="cnt">({{ customEntries.length }})</span>
          <span class="right">可直接改 · AI 也会逐项复核</span>
        </summary>
        <div class="ref-custom-list">
          <div v-for="entry in customEntries" :key="entry.key">
            <span>{{ entry.label }}</span>
            <textarea v-if="entry.editable" class="ds-in ref-custom-in" rows="2"
              :value="entry.text" :aria-label="entry.label"
              @input="setCustomValue(entry.key, ($event.target as HTMLTextAreaElement).value)"></textarea>
            <code v-else :title="entry.text">{{ entry.text }}</code>
          </div>
        </div>
        <p class="ref-custom-note">可直接改写已有键的值；AI 优化只改写已有键的值，不新增、不删除字段，也不会改字段类型（非文本值保持只读）。</p>
      </details>
      <div v-if="model.createdAt" class="ds-meta ds-meta-top">
        <span>创建 {{ fmtTs(model.createdAt) }}</span>
        <span>更新 {{ fmtTs(model.updatedAt) }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* R167：面板自带 margin-bottom，容器不再叠 gap（两处都给 ⇒ 面板间 32px，读起来是三段不是一块） */
.ref-form { display: flex; flex-direction: column; }
/* B1-c：元信息行上留一档呼吸（原内联 padding） */
.ds-meta-top { padding: 8px 0 4px; }

/* R167：标题行退役（`.ref-title*` / `.ref-close` / `.ref-title-assets`）——主标题进抽屉头（DetailTitle），
   附件凭证进「关联与凭证」面板的展开区计数，关闭钮归容器 ×。留着只会让人以为表单还管标题。 */

/* R167：链接行/分类/标签的控件语言统一搬到 detail-sheet.css 的 ds-* 分组面板体系；
   这里只留本表单独有的告警条与附件上限说明。 */
.ref-warn { margin: 6px 0; font-size: var(--fs-sub); color: var(--danger); background: var(--danger-bg-soft); padding: 6px 10px; border-radius: var(--radius-sm); }
/* R169-T2：空槽是"还没填"，不是"坏了"——与 .ref-warn 分两档，别用告警色吓人 */
.ds-slot-empty { margin: 6px 0; font-size: var(--fs-caption); color: var(--text-3); background: var(--work-surface-subtle); border: 1px dashed var(--work-border); padding: 6px 10px; border-radius: var(--radius-sm); line-height: 1.6; }
.ref-limits { padding: 6px 0 var(--sp-2); font-size: var(--fs-caption); color: var(--text-4); line-height: 1.6; }
.ref-source-select { width: 100%; }
.ref-custom-list { display: flex; flex-direction: column; gap: 5px; padding: 7px 0; }
.ref-custom-list > div { min-width: 0; display: grid; grid-template-columns: minmax(88px, .38fr) minmax(0, 1fr); gap: var(--sp-2); padding: 6px var(--sp-2); border-radius: var(--radius-sm); background: var(--work-surface-subtle); }
.ref-custom-list span { color: var(--text-3); font-size: var(--fs-caption); }
.ref-custom-list code { overflow: hidden; color: var(--text-2); font-family: var(--font-mono); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
/* ★V4.9.3：字符串值改成可编辑——原先只有 AI 能写，用户在设置里定义了字段却永远填不了值。 */
.ref-custom-in { width: 100%; min-height: 44px; padding: 5px var(--sp-2); font-family: inherit; font-size: var(--fs-caption); line-height: 1.55; resize: vertical; }
.ref-custom-note { margin: 0 0 7px; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.55; }
.ref-ta-wrap { position: relative; display: flex; flex: 1; min-height: 0; }
/* V4.9.0：使用场景输入框。宽度占满；与 .ds-in 同族但要多行排版。
   ★V4.9.3：改走与「我的注解」同一套手柄 + 高度记忆——原生 resize-y 拖完就丢，
   每次开抽屉都回到同一个高度，等于没有记忆。 */
.ref-usage { width: 100%; min-height: 56px; padding: var(--sp-2) 10px; line-height: 1.7; resize: none; }
.ref-usage-note { margin: 6px 0 0; color: var(--text-3); font-size: var(--fs-micro); line-height: 1.55; }
.ref-ta-resize {
  position: absolute; right: 4px; bottom: 2px; width: 14px; height: 14px; cursor: ns-resize;
  opacity: .5; background: linear-gradient(135deg, transparent 50%, var(--text-3) 50%);
}
</style>
