<script setup lang="ts">
/**
 * 知源调度台 V5.1.1 · 重构版好奇心卡详情抽屉
 *
 * 围绕 V5 架构「采集 → 求证沉淀 → 转化为资源卡/策展台」重新设计：
 * - 顶部：四态胶囊一键流转（待探索 / 探索中 / 已求证 / 暂搁置）+ 置顶
 * - 核心区：问题与思考正文清爽大编辑框
 * - 标签与来源：胶囊式增删标签 + 可点击直达的来源链接与标题
 * - 求证支持资源：展示并挂载已有资源卡（写入 curioSupportLinks，不动资源卡本体）
 * - 一键转化出口：转为资源卡，或一步挂载到指定策展台节点
 * - 附件与凭证：复用 AssetManager + 时间信息 + 二次确认删除 / 保存
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
import Icon from '@/shared/components/Icon.vue'
import AssetManager from '@/shared/components/AssetManager.vue'
import ArmDeleteButton from '@/shared/components/ArmDeleteButton.vue'
import { showToast } from '@/shared/components/toast'
import { consumePendingDrawer, emitOpenDrawer, onOpenDrawer } from '@/shared/utils/bus'
import { useAppStore } from '../stores/app'
import { CURIOSITY_STATUS, useCuriosity, type CuriStatus } from '../stores/curiosity'
import { addCurioSupportLink, removeCurioSupportLink } from '@/shared/utils/supportLinks'
import { isHubWs, projectCardToBoard } from '@/shared/storage/hub'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import { aiReady, getResourceJudgeBasis, loadAiConfig } from '@/shared/ai/config'
import { chat } from '@/shared/ai/llm'
import type { AssetMeta, CurioSupportLink, CuriosityCard, ResourceCard } from '@/shared/models'

const store = useAppStore()
const { curiosities, update, setStatus, remove } = useCuriosity()

const d = computed(() => store.data!)
const activeId = ref<string | null>(null)
const detailItem = computed<CuriosityCard | null>(() => {
  if (!activeId.value) return null
  return curiosities.value.find(c => c.id === activeId.value) || null
})

// 编辑草稿（核心标题栏 + 补充求证笔记，合写回 question 字段，100% 兼容原有数据与云同步）
const draftTitle = ref('')
const draftNotes = ref('')
const draftSourceTitle = ref('')
const draftSourceUrl = ref('')
const draftTags = ref<string[]>([])
const newTagInput = ref('')

// 基于标题栏的 AI 赋能优化状态与撤销快照
const aiOptimizing = ref(false)
const aiOptimizeHint = ref('')
const optimizeUndoSnap = ref<{ title: string; notes: string; tags: string[] } | null>(null)

// 挂载支持资源与 AI 自动关联
const supportPickerOpen = ref(false)
const supportQuery = ref('')
const aiLinking = ref(false)
const aiLinkHint = ref('')

// 一键转化到资源卡 / 策展台
const convertOpen = ref(false)
const selectedWsId = ref('')
const selectedNodeId = ref('')

const statusList = Object.entries(CURIOSITY_STATUS) as [CuriStatus, { label: string; icon: string; cls: string }][]

function composeQuestion(): string {
  const title = draftTitle.value.trim()
  const notes = draftNotes.value.trim()
  if (!title) return notes
  return notes ? `${title}\n${notes}` : title
}

function hydrateDraft(card: CuriosityCard): void {
  const raw = (card.question || '').trim()
  const nlIdx = raw.indexOf('\n')
  if (nlIdx === -1) {
    draftTitle.value = raw
    draftNotes.value = ''
  } else {
    draftTitle.value = raw.slice(0, nlIdx).trim()
    draftNotes.value = raw.slice(nlIdx + 1).trim()
  }
  draftSourceTitle.value = card.sourceTitle || ''
  draftSourceUrl.value = card.sourceUrl || ''
  draftTags.value = Array.isArray(card.tags) ? [...card.tags] : []
  newTagInput.value = ''
  aiOptimizeHint.value = ''
  aiLinkHint.value = ''
  optimizeUndoSnap.value = null
}

function openById(id: string): void {
  const card = curiosities.value.find(c => c.id === id)
  if (!card) return
  activeId.value = card.id
  hydrateDraft(card)
}

function closeDetail(): void {
  activeId.value = null
  supportPickerOpen.value = false
  convertOpen.value = false
}

function saveDetail(): void {
  const item = detailItem.value
  if (!item) return
  const q = composeQuestion()
  if (!q) {
    showToast('核心标题不能为空')
    return
  }
  update(item.id, {
    question: q,
    sourceTitle: draftSourceTitle.value.trim() || undefined,
    sourceUrl: draftSourceUrl.value.trim() || undefined,
    tags: [...draftTags.value],
  })
  showToast('已保存好奇心卡')
  closeDetail()
}

function onStatusPick(st: CuriStatus): void {
  const item = detailItem.value
  if (!item || item.status === st) return
  setStatus(item.id, st)
  showToast(`状态已更新为「${CURIOSITY_STATUS[st].label}」`)
}

function togglePin(): void {
  const item = detailItem.value
  if (!item) return
  update(item.id, { pinned: !item.pinned })
  showToast(item.pinned ? '已置顶' : '已取消置顶')
}

function addTag(): void {
  const clean = newTagInput.value.trim().replace(/^#/, '')
  if (!clean) return
  if (!draftTags.value.includes(clean)) {
    draftTags.value.push(clean)
  }
  newTagInput.value = ''
}

function removeTag(tag: string): void {
  draftTags.value = draftTags.value.filter(t => t !== tag)
}

function openSourceLink(): void {
  const u = draftSourceUrl.value.trim()
  if (!u) return
  window.open(u, '_blank', 'noopener,noreferrer')
}

function onAssetsChange(next: AssetMeta[] | undefined): void {
  const item = detailItem.value
  if (!item) return
  update(item.id, { assets: next })
}

function onDeleteConfirm(): void {
  const item = detailItem.value
  if (!item) return
  remove(item.id)
  showToast('已移入回收站')
  closeDetail()
}

// 支持资源
const curioSupportRows = computed(() => {
  const item = detailItem.value
  if (!item || !store.data) return [] as { link: CurioSupportLink; resource: ResourceCard }[]
  return (d.value.curioSupportLinks || [])
    .filter(l => l.curioId === item.id)
    .map(link => ({
      link,
      resource: (d.value.resources || []).find(r => r.id === link.resourceId && !r.deletedAt),
    }))
    .filter((x): x is { link: CurioSupportLink; resource: ResourceCard } => !!x.resource)
})

const supportCandidates = computed(() => {
  const item = detailItem.value
  if (!item || !store.data) return [] as ResourceCard[]
  const linked = new Set((d.value.curioSupportLinks || []).filter(l => l.curioId === item.id).map(l => l.resourceId))
  const q = supportQuery.value.trim().toLowerCase()
  return (d.value.resources || [])
    .filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis && !linked.has(r.id))
    .filter(r => !q || r.title.toLowerCase().includes(q) || (r.tags || []).some(t => t.toLowerCase().includes(q)))
    .slice(0, 50)
})

function addSupport(r: ResourceCard): void {
  const item = detailItem.value
  if (!item) return
  const res = addCurioSupportLink(d.value, { curioId: item.id, resourceId: r.id, from: 'manual' })
  if (res.dup) {
    showToast('这张资源已挂载')
    return
  }
  store.persist()
  showToast(`已挂载「${r.title.slice(0, 18)}」`)
}

function removeSupport(linkId: string): void {
  if (!removeCurioSupportLink(d.value, linkId)) return
  store.persist()
  showToast('已解除支持资源关联')
}

/** 一键清除当前好奇心卡的全部已关联资源卡 */
function clearAllSupports(): void {
  const rows = curioSupportRows.value
  if (!rows.length) return
  let removed = 0
  for (const row of rows) {
    if (removeCurioSupportLink(d.value, row.link.id)) removed += 1
  }
  if (removed > 0) {
    store.persist()
    aiLinkHint.value = ''
    showToast(`已一键清除 ${removed} 张关联资源卡`)
  }
}

/** 基于标题栏核心内容进行 AI 赋能优化（优化标题表述、补充结构化求证笔记、追加规范标签） */
async function runAiOptimizeFromTitle(): Promise<void> {
  const item = detailItem.value
  if (!item || !store.data || aiOptimizing.value) return
  const title = draftTitle.value.trim()
  if (!title) {
    showToast('请先填写标题栏核心内容')
    return
  }
  await loadAiConfig()
  if (!aiReady.value) {
    showToast('尚未配置 AI 模型，请先前往「全局设置」填写模型密钥')
    return
  }

  aiOptimizing.value = true
  aiOptimizeHint.value = ''
  try {
    const basis = getResourceJudgeBasis()
    const vocabSet = new Set<string>()
    for (const r of d.value.resources || []) {
      if (r.deletedAt) continue
      for (const t of r.tags || []) if (t.trim()) vocabSet.add(t.trim())
    }
    const vocab = [...vocabSet].slice(0, 50)
    const linkedTitles = curioSupportRows.value.map(x => x.resource.title).slice(0, 6)

    const raw = await chat({
      jsonMode: true,
      temperature: 0.3,
      maxTokens: 800,
      messages: [
        {
          role: 'system',
          content: [
            '你是知源调度台的好奇心卡 AI 赋能助手。',
            '请严格围绕用户「标题栏核心内容」，结合用户判断依据，进行深度梳理与优化，返回严格 JSON 对象：',
            '1. "title"（字符串，不超过 60 字）：在完整保留原意与关键词的前提下，把标题栏打磨成更清晰、聚焦、可直接求证的问题或洞察陈述。',
            '2. "notes"（字符串，80~220 字）：给出 2~3 条结构化的求证拆解方向、关键追问或落地切入点（每条用「- 」开头换行）。',
            '3. "tags"（字符串数组，1~3 个短标签，不带#号）：优先复用现有标签词表。',
            '只输出严格 JSON，不要额外解释。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            `标题栏核心内容：${title}`,
            draftNotes.value.trim() ? `已有补充笔记：${draftNotes.value.trim().slice(0, 300)}` : '',
            draftTags.value.length ? `已有标签：${draftTags.value.join('、')}` : '',
            linkedTitles.length ? `已关联支持资源：${linkedTitles.join('；')}` : '',
            basis.combined ? `用户判断依据与提示词：\n${basis.combined}` : '',
            vocab.length ? `现有标签词表（优先复用）：${vocab.join('、')}` : '',
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })
    const jsonMatch = raw.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as { title?: string; notes?: string; tags?: string[] }
    const nextTitle = (parsed.title || '').trim() || title
    const nextNotesBody = (parsed.notes || '').trim()
    const nextTags = Array.isArray(parsed.tags)
      ? parsed.tags.map(t => String(t || '').trim().replace(/^#/, '')).filter(Boolean).slice(0, 3)
      : []

    optimizeUndoSnap.value = {
      title: draftTitle.value,
      notes: draftNotes.value,
      tags: [...draftTags.value],
    }
    draftTitle.value = nextTitle
    if (nextNotesBody) {
      const prev = draftNotes.value.trim()
      draftNotes.value = prev ? `${prev}\n\n【AI 求证拆解】\n${nextNotesBody}` : nextNotesBody
    }
    for (const t of nextTags) {
      if (!draftTags.value.includes(t)) draftTags.value.push(t)
    }
    update(item.id, {
      question: composeQuestion(),
      tags: [...draftTags.value],
    })
    aiOptimizeHint.value = 'AI 已基于标题栏内容完成优化并自动保存（可点击「↶ 撤销」还原）'
    showToast('已完成标题栏 AI 赋能优化')
  } catch (e) {
    showToast(`AI 优化失败：${(e as Error).message || '请稍后重试'}`)
  } finally {
    aiOptimizing.value = false
  }
}

function undoAiOptimize(): void {
  const item = detailItem.value
  const snap = optimizeUndoSnap.value
  if (!item || !snap) return
  draftTitle.value = snap.title
  draftNotes.value = snap.notes
  draftTags.value = [...snap.tags]
  optimizeUndoSnap.value = null
  aiOptimizeHint.value = ''
  update(item.id, {
    question: composeQuestion(),
    tags: [...draftTags.value],
  })
  showToast('已撤销本次 AI 优化')
}

/** 从文本提取中英文关键词，用于本地粗排与离线降级匹配 */
function extractKeywords(text: string): string[] {
  const raw = text.toLowerCase()
  const out = new Set<string>()
  const words = raw.match(/[a-z0-9]{2,}|[\u4e00-\u9fa5]{2,}/g) || []
  for (const w of words) {
    if (w.length <= 12) out.add(w)
    if (/[\u4e00-\u9fa5]{4,}/.test(w)) {
      for (let i = 0; i <= w.length - 2; i += 2) {
        out.add(w.slice(i, i + 2))
      }
    }
  }
  return [...out].slice(0, 40)
}

function scoreCandidate(r: ResourceCard, curioTags: string[], keywords: string[]): { score: number; matched: string[] } {
  let score = 0
  const matched: string[] = []
  const rTags = r.tags || []
  const curioPrefixes = new Set(curioTags.map(t => t.split('/')[0]).filter(Boolean))
  for (const rt of rTags) {
    if (curioTags.includes(rt)) {
      score += 6
      matched.push(`#${rt}`)
    } else if (curioPrefixes.has(rt.split('/')[0])) {
      score += 3
      matched.push(`#${rt.split('/')[0]}`)
    }
  }
  const titleLow = (r.title || '').toLowerCase()
  const bodyLow = `${r.description || ''} ${r.usageScenario || ''}`.toLowerCase()
  for (const kw of keywords) {
    if (titleLow.includes(kw)) {
      score += 3
      if (matched.length < 3) matched.push(kw)
    } else if (bodyLow.includes(kw)) {
      score += 1.5
    }
  }
  if (score > 0 && (r.callCount || 0) >= 3) score += 0.5
  return { score, matched: [...new Set(matched)].slice(0, 3) }
}

/** AI 赋能自动关联库内相关资源卡（AI 语义精排 + 未配置时本地降级） */
async function runAiAutoLinkResources(): Promise<void> {
  const item = detailItem.value
  if (!item || !store.data || aiLinking.value) return
  const linked = new Set((d.value.curioSupportLinks || []).filter(l => l.curioId === item.id).map(l => l.resourceId))
  const pool = (d.value.resources || []).filter(r => !r.deletedAt && !r.lifecycleArchived && !r.isThesis && !linked.has(r.id))
  if (!pool.length) {
    showToast('资源池中没有可新增关联的资源卡')
    return
  }

  const qText = draftTitle.value.trim() || composeQuestion() || item.question || ''
  const curioTags = [...draftTags.value]
  const keywords = extractKeywords(`${qText} ${curioTags.join(' ')}`)

  const scored = pool
    .map(r => ({ r, ...scoreCandidate(r, curioTags, keywords) }))
    .sort((a, b) => b.score - a.score || (b.r.callCount || 0) - (a.r.callCount || 0))
  const topCandidates = scored.slice(0, 30)

  aiLinking.value = true
  aiLinkHint.value = ''
  try {
    await loadAiConfig()
    let picked: { id: string; why: string }[] = []
    let usedAi = false

    if (aiReady.value) {
      const candidateLines = topCandidates.map((c, idx) => {
        const tags = (c.r.tags || []).slice(0, 4).join(', ')
        const brief = (c.r.usageScenario || c.r.description || '').replace(/\s+/g, ' ').slice(0, 90)
        return `${idx + 1}. id=${c.r.id} | 标题=${c.r.title} | 标签=[${tags}] | 简介=${brief}`
      }).join('\n')
      try {
        const raw = await chat({
          jsonMode: true,
          temperature: 0.2,
          maxTokens: 700,
          messages: [
            {
              role: 'system',
              content: '你是知源调度台的知识关联助手。请根据用户的好奇心问题，从候选资源卡中挑选 1~5 张最能提供背景、案例、工具或求证依据的资源卡。只返回 JSON：{"matches":[{"id":"资源id","why":"18字以内说明关联理由"}]}；若无明显相关卡，返回 {"matches":[]}。',
            },
            {
              role: 'user',
              content: `好奇心问题：${qText}\n标签：${curioTags.join(', ') || '无'}\n来源：${draftSourceTitle.value || '无'}\n\n候选资源卡（共 ${topCandidates.length} 张）：\n${candidateLines}`,
            },
          ],
        })
        const jsonMatch = raw.match(/\{[\s\S]*\}/)
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as { matches?: { id?: string; why?: string }[] }
        const validIds = new Set(topCandidates.map(c => c.r.id))
        for (const m of parsed.matches || []) {
          if (m?.id && validIds.has(m.id) && !picked.some(x => x.id === m.id)) {
            picked.push({ id: m.id, why: (m.why || 'AI 语义匹配相关资料').trim().slice(0, 80) })
          }
        }
        usedAi = true
      } catch {
        // AI 异常时自动降级本地匹配
      }
    }

    if (!usedAi) {
      picked = topCandidates
        .filter(c => c.score >= 2)
        .slice(0, 3)
        .map(c => ({
          id: c.r.id,
          why: c.matched.length ? `匹配关键词/标签：${c.matched.join('、')}` : '本地语义重合匹配',
        }))
    }

    let added = 0
    for (const p of picked.slice(0, 5)) {
      const res = addCurioSupportLink(d.value, { curioId: item.id, resourceId: p.id, from: 'ai', why: p.why })
      if (!res.dup) added += 1
    }

    if (added > 0) {
      store.persist()
      aiLinkHint.value = usedAi
        ? `AI 已自动关联 ${added} 张高相关资源卡`
        : `未配置或未连通 AI，已按标签/关键词自动关联 ${added} 张资源卡`
      showToast(aiLinkHint.value)
    } else {
      aiLinkHint.value = usedAi
        ? 'AI 评估库内暂无与当前问题高度相关的未挂载资源卡'
        : '未找到高重合资源卡，建议配置 AI 模型以启用语义匹配'
      showToast(aiLinkHint.value)
    }
  } finally {
    aiLinking.value = false
  }
}

// 转化出口
const workspaces = computed(() => (store.data?.workspaces || []).filter(w => !w.hidden && !isHubWs(w)))
const targetNodes = computed(() => {
  if (!store.data || !selectedWsId.value) return []
  return (store.data.categories || []).filter(c => c.workspaceId === selectedWsId.value && !c.deletedAt)
})

function openConvert(): void {
  selectedWsId.value = workspaces.value[0]?.id || ''
  selectedNodeId.value = ''
  convertOpen.value = true
}

function runConvert(linkToCuration: boolean): void {
  const item = detailItem.value
  if (!item || !store.data) return
  const q = composeQuestion() || item.question
  const hubWs = d.value.workspaces.find(w => isHubWs(w)) || d.value.workspaces[0]
  const hubCat = hubWs ? d.value.categories.find(c => c.workspaceId === hubWs.id) : d.value.categories[0]
  const firstLine = q.split('\n')[0]?.trim() || '未命名灵感'
  const title = firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine
  const now = Date.now()
  const newRes: ResourceCard = {
    id: `res_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'resource',
    workspaceId: hubWs?.id || 'zy-curation',
    categoryId: hubCat?.id || '',
    title,
    description: q,
    tags: [...draftTags.value],
    link: draftSourceUrl.value.trim() || '',
    linkType: 'url',
    pinned: false,
    customFields: {},
    assets: item.assets ? JSON.parse(JSON.stringify(item.assets)) : undefined,
    createdAt: now,
    updatedAt: now,
    callCount: 0,
  }
  d.value.resources.unshift(newRes)
  let linkedDesc = ''
  if (linkToCuration && selectedWsId.value) {
    projectCardToBoard(d.value, newRes.id, selectedWsId.value, selectedNodeId.value || undefined)
    const ws = d.value.workspaces.find(w => w.id === selectedWsId.value)
    linkedDesc = `，并挂载到策展台「${ws ? wsDisplayNameOf(ws) : '目标专题'}」`
  }
  if (item.status !== 'done') setStatus(item.id, 'done')
  else store.persist()
  convertOpen.value = false
  showToast(`已转化为资源卡${linkedDesc}`, {
    label: '查看资源卡',
    cb: () => emitOpenDrawer({ kind: 'res', id: newRes.id }),
  })
}

let unsub: (() => void) | null = null
onMounted(() => {
  unsub = onOpenDrawer((p) => {
    if (p.kind === 'curio') openById(p.id)
  })
  const pending = consumePendingDrawer('curio')
  if (pending) openById(pending.id)
})
onUnmounted(() => {
  if (unsub) unsub()
})
</script>

<template>
  <Drawer :open="!!detailItem" width="560px" @close="closeDetail">
    <template #title>
      <div class="cd-head-title">
        <span class="cd-kicker"><Icon name="bulb" :size="13" /> 好奇心卡</span>
        <span class="cd-title-text">{{ detailItem?.question.split('\n')[0] || '好奇心详情' }}</span>
      </div>
    </template>

    <div v-if="detailItem" class="cd-body">
      <!-- 顶部状态流转与置顶 -->
      <section class="cd-status-bar" aria-label="状态流转">
        <div class="cd-status-pills">
          <button
            v-for="[stKey, stMeta] in statusList"
            :key="stKey"
            type="button"
            class="cd-st-btn"
            :class="{ active: detailItem.status === stKey }"
            @click="onStatusPick(stKey)"
          >
            <span>{{ stMeta.icon }}</span>
            <span>{{ stMeta.label }}</span>
          </button>
        </div>
        <button
          type="button"
          class="cd-pin-btn"
          :class="{ active: detailItem.pinned }"
          :title="detailItem.pinned ? '取消置顶' : '置顶此好奇心'"
          @click="togglePin"
        >
          {{ detailItem.pinned ? '★ 已置顶' : '☆ 置顶' }}
        </button>
      </section>

      <!-- 核心内容（标题栏）+ 基于标题栏的 AI 赋能优化 -->
      <section class="cd-section cd-title-card">
        <div class="cd-sec-head">
          <strong>核心内容（标题栏）</strong>
          <div class="cd-sec-actions">
            <button
              v-if="optimizeUndoSnap"
              type="button"
              class="cd-action-link"
              @click="undoAiOptimize"
            >
              ↶ 撤销优化
            </button>
            <button
              type="button"
              class="cd-ai-link-btn"
              :disabled="aiOptimizing"
              title="基于标题栏内容与你的判断依据，由 AI 优化核心表述、拆解求证方向并补齐标签"
              @click="runAiOptimizeFromTitle"
            >
              {{ aiOptimizing ? '✦ 优化中…' : '✦ AI 赋能优化' }}
            </button>
          </div>
        </div>
        <textarea
          v-model="draftTitle"
          class="cd-textarea cd-title-input"
          rows="2"
          placeholder="输入这条好奇心的核心问题或核心想法（将作为卡片标题栏呈现与 AI 赋能依据）…"
          @keydown.meta.enter.prevent="saveDetail"
          @keydown.ctrl.enter.prevent="saveDetail"
        />
        <p v-if="aiOptimizeHint" class="cd-ai-hint">{{ aiOptimizeHint }}</p>
      </section>

      <!-- 补充思考 / 求证笔记（可选） -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>求证笔记与思考沉淀</strong>
          <span>可选补充，AI 赋能拆解的求证要点也会沉淀于此</span>
        </div>
        <textarea
          v-model="draftNotes"
          class="cd-textarea"
          rows="3"
          placeholder="补充背景、追问过程或求证结论（可选）…"
          @keydown.meta.enter.prevent="saveDetail"
          @keydown.ctrl.enter.prevent="saveDetail"
        />
      </section>

      <!-- 标签管理 -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>标签</strong>
          <span>回车添加，AI 赋能时自动保护人工标签</span>
        </div>
        <div class="cd-tags-wrap">
          <span v-for="t in draftTags" :key="t" class="cd-tag-chip">
            #{{ t }}
            <button type="button" class="cd-tag-x" aria-label="移除标签" @click="removeTag(t)">×</button>
          </span>
          <input
            v-model="newTagInput"
            type="text"
            class="cd-tag-input"
            placeholder="输入标签后回车…"
            @keydown.enter.prevent="addTag"
          />
        </div>
      </section>

      <!-- 支持资源求证区（支持 AI 自动关联与一键清除） -->
      <section class="cd-section">
        <div class="cd-sec-head">
          <strong>支持资源（{{ curioSupportRows.length }}）</strong>
          <div class="cd-sec-actions">
            <button
              v-if="curioSupportRows.length > 0"
              type="button"
              class="cd-clear-btn"
              title="一键解除所有已挂载的资源卡"
              @click="clearAllSupports"
            >
              一键清除
            </button>
            <button
              type="button"
              class="cd-ai-link-btn"
              :disabled="aiLinking"
              title="围绕标题栏核心内容，由 AI 自动关联资源池内最相关的资源卡"
              @click="runAiAutoLinkResources"
            >
              {{ aiLinking ? '✦ 匹配中…' : '✦ AI 自动关联' }}
            </button>
            <button type="button" class="cd-action-link" @click="supportPickerOpen = true">
              ＋ 挂载
            </button>
          </div>
        </div>
        <p v-if="aiLinkHint" class="cd-ai-hint">{{ aiLinkHint }}</p>
        <ul v-if="curioSupportRows.length" class="cd-support-list">
          <li v-for="row in curioSupportRows" :key="row.link.id" class="cd-support-item">
            <div class="cd-support-main">
              <button
                type="button"
                class="cd-support-title"
                @click="emitOpenDrawer({ kind: 'res', id: row.resource.id })"
              >
                <span v-if="row.link.from === 'ai'" class="cd-ai-tag">✦ AI</span>
                <span>{{ row.resource.title }}</span>
              </button>
              <span v-if="row.link.why" class="cd-support-why">{{ row.link.why }}</span>
            </div>
            <button type="button" class="cd-support-del" @click="removeSupport(row.link.id)">移除</button>
          </li>
        </ul>
        <p v-else class="cd-empty">暂未挂载支持资源，可点击右上角「✦ AI 自动关联」或手动从资源池挑选关联卡用于求证。</p>
      </section>

      <!-- 灵感来源（精简紧凑） -->
      <section class="cd-section cd-source-compact">
        <div class="cd-sec-head">
          <strong>灵感来源</strong>
          <button v-if="draftSourceUrl.trim()" type="button" class="cd-link-open" @click="openSourceLink">
            <Icon name="external" :size="12" /> 打开原网页
          </button>
        </div>
        <div class="cd-source-row">
          <input v-model="draftSourceTitle" type="text" class="cd-input" placeholder="来源标题（可选）" />
          <input v-model="draftSourceUrl" type="text" class="cd-input" placeholder="https://…（可选）" />
        </div>
      </section>

      <!-- 沉淀与转化出口 -->
      <section class="cd-section cd-convert-card">
        <div class="cd-sec-head">
          <strong>沉淀与转化</strong>
          <span>把成熟的好奇心转化为可复用的资源卡或策展台节点</span>
        </div>
        <div class="cd-convert-ops">
          <button type="button" class="cd-btn" @click="runConvert(false)">一键转为资源卡</button>
          <button type="button" class="cd-btn accent" @click="openConvert">转资源卡并入策展台…</button>
        </div>
      </section>

      <!-- 附件与时间凭证 -->
      <section class="cd-section">
        <details class="cd-details">
          <summary>
            <span>附件与时间凭证</span>
            <span class="cd-time-meta">
              捕获 {{ new Date(detailItem.createdAt || Date.now()).toLocaleDateString('zh-CN') }}
              <template v-if="detailItem.assets?.length"> · {{ detailItem.assets.length }} 个附件</template>
            </span>
          </summary>
          <div class="cd-details-inner">
            <AssetManager :model-value="detailItem.assets" :owner-id="detailItem.id" @update:model-value="onAssetsChange" />
          </div>
        </details>
      </section>
    </div>

    <template #footer>
      <ArmDeleteButton @confirm="onDeleteConfirm" />
      <div class="cd-foot-right">
        <button type="button" class="cd-btn" @click="closeDetail">取消</button>
        <button type="button" class="cd-btn primary" @click="saveDetail">
          <Icon name="check" :size="13" /> 保存
        </button>
      </div>
    </template>
  </Drawer>

  <!-- 挂载支持资源弹窗 -->
  <Modal :open="supportPickerOpen" width="min(520px, 92vw)" @close="supportPickerOpen = false">
    <template #title><Icon name="link" :size="14" /> 从资源池挂载支持资源</template>
    <div class="cd-modal-body">
      <input v-model="supportQuery" type="text" class="cd-input" placeholder="搜索资源卡标题或标签…" />
      <ul v-if="supportCandidates.length" class="cd-pick-list">
        <li v-for="r in supportCandidates" :key="r.id">
          <button type="button" class="cd-pick-btn" @click="addSupport(r)">
            <span class="cd-pick-title">{{ r.title }}</span>
            <span class="cd-pick-add">挂载</span>
          </button>
        </li>
      </ul>
      <p v-else class="cd-empty">没有匹配的可挂载资源卡。</p>
    </div>
  </Modal>

  <!-- 转化并关联策展台弹窗 -->
  <Modal :open="convertOpen" width="min(480px, 92vw)" @close="convertOpen = false">
    <template #title><Icon name="spark" :size="14" /> 转化并挂载到策展台</template>
    <div class="cd-modal-body">
      <label class="cd-label">选择目标策展台</label>
      <select v-model="selectedWsId" class="cd-input">
        <option value="">不关联策展台（仅转为资源卡）</option>
        <option v-for="ws in workspaces" :key="ws.id" :value="ws.id">{{ wsDisplayNameOf(ws) }}</option>
      </select>
      <select v-if="selectedWsId && targetNodes.length" v-model="selectedNodeId" class="cd-input">
        <option value="">默认挂载到该台根节点</option>
        <option v-for="n in targetNodes" :key="n.id" :value="n.id">{{ n.name || '未命名节点' }}</option>
      </select>
      <div class="cd-foot-right" style="margin-top: 8px;">
        <button type="button" class="cd-btn" @click="convertOpen = false">取消</button>
        <button type="button" class="cd-btn primary" :disabled="!selectedWsId" @click="runConvert(true)">
          确认转化并挂载
        </button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.cd-head-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cd-kicker {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: 11.5px;
  font-weight: 600;
  flex-shrink: 0;
}
.cd-title-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.cd-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.cd-status-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cd-st-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.14s;
}
.cd-st-btn:hover {
  border-color: var(--accent);
  color: var(--text);
}
.cd-st-btn.active {
  background: var(--accent-light);
  border-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-pin-btn {
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.cd-pin-btn.active {
  background: var(--accent-light);
  border-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-section {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cd-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cd-sec-head strong {
  font-size: 13px;
  color: var(--text);
}
.cd-sec-head span {
  font-size: 11.5px;
  color: var(--text-3);
}
.cd-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  line-height: 1.65;
  resize: vertical;
}
.cd-textarea:focus,
.cd-input:focus {
  outline: none;
  border-color: var(--accent);
}
.cd-tags-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.cd-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--text-2);
}
.cd-tag-x {
  border: 0;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  padding: 0 2px;
  font-size: 13px;
}
.cd-tag-x:hover {
  color: var(--text);
}
.cd-tag-input {
  flex: 1;
  min-width: 120px;
  height: 28px;
  padding: 0 8px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
}
.cd-tag-input:focus {
  outline: none;
  border-style: solid;
  border-color: var(--accent);
}
.cd-source-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cd-input {
  width: 100%;
  box-sizing: border-box;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}
.cd-link-open,
.cd-action-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.cd-support-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cd-support-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
}
.cd-support-title {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-support-title:hover {
  color: var(--accent-ink);
}
.cd-support-del {
  border: 0;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.cd-support-del:hover {
  color: var(--danger, #e5484d);
}
.cd-empty {
  margin: 0;
  font-size: 12px;
  color: var(--text-3);
}
.cd-convert-card {
  background: color-mix(in srgb, var(--accent-light) 45%, var(--surface-2));
  border-color: color-mix(in srgb, var(--accent) 30%, var(--border));
}
.cd-convert-ops {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.cd-details summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.cd-time-meta {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--text-3);
}
.cd-details-inner {
  margin-top: 10px;
}
.cd-foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cd-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  cursor: pointer;
}
.cd-btn.accent {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.cd-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.cd-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cd-modal-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cd-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.cd-pick-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 300px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cd-pick-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.8px;
  text-align: left;
  cursor: pointer;
}
.cd-pick-btn:hover {
  border-color: var(--accent);
  background: var(--accent-light);
}
.cd-pick-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-pick-add {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-ink);
  flex-shrink: 0;
}
.cd-sec-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.cd-ai-link-btn {
  height: 26px;
  padding: 0 10px;
  border-radius: 99px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  background: var(--accent-light);
  color: var(--accent-ink);
  font: inherit;
  font-size: 11.8px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast), border-color var(--dur-fast);
}
.cd-ai-link-btn:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}
.cd-ai-link-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
.cd-ai-hint {
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: 12px;
}
.cd-support-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cd-ai-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  margin-right: 6px;
  border-radius: 99px;
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: 10.5px;
  font-weight: 600;
}
.cd-support-why {
  font-size: 11.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-title-card {
  border-color: color-mix(in srgb, var(--accent) 32%, var(--border));
  background: color-mix(in srgb, var(--accent-light) 18%, var(--surface));
}
.cd-title-input {
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.5;
}
.cd-clear-btn {
  height: 26px;
  padding: 0 9px;
  border-radius: 99px;
  border: 1px solid var(--danger-border);
  background: var(--surface);
  color: var(--danger);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast), color var(--dur-fast);
}
.cd-clear-btn:hover {
  background: var(--danger);
  color: #fff;
}
.cd-source-row {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 8px;
}
</style>
