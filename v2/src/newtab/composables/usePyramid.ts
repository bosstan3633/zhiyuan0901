/**
 * 策展画布辅助域：Markdown 模板导入与节点关联资源选择器（V5 纯资源卡版）。
 * 旧金字塔四视图、SVG 连线、节点菜单、选题卡绑定与批量打包已退役；
 * 现役画布交互由 useCurationMindMap + CurationMindMap 收口。
 */
import { ref, computed, watch, type ComputedRef } from 'vue'
import { showToast } from '@/shared/components/toast'
import { uid } from '@/shared/utils'
import { setThesis, projectCardToBoardEx, mirroredCardIdsAtNode } from '@/shared/storage/hub'
import { resourceFoldersOf, resourceFolderMirrorsOf } from '@/shared/storage/resourceFolders'
import { isResourceEnriched } from '@/shared/ai/resourceAutoEnrich'
import { parsePyramidTemplate, type PyramidParseResult, type PyramidNode } from '@/shared/utils/mdImport'
import { CURATION_WS_ID, type AppData, type ResourceCard, type Category } from '@/shared/models'
import { POOL_DISPLAY_NAME } from '@/shared/utils/wsName'
import type { WsStore } from './useResourceView'
import type { useCurationMindMap } from './useCurationMindMap'

export interface PyramidCtx {
  store: WsStore
  d: ComputedRef<AppData>
  workspaceId: ComputedRef<string>
  thesisCard: ComputedRef<ResourceCard | null>
  mind: ReturnType<typeof useCurationMindMap>
}

export type LinkCardFilter = 'all' | 'enriched' | 'frequent' | 'pending'

export interface LinkCardRow {
  kind: 'resource'
  card: ResourceCard
  linked: boolean
  enriched: boolean
}

export interface LinkFolderOption {
  id: string
  name: string
  count: number
}

export function usePyramid(ctx: PyramidCtx) {
  const { store, d, workspaceId, thesisCard, mind } = ctx

  /** Markdown 模板只写两份数据：可选的 L1 论点卡 + Category 论证树。 */
  const pyramidImportOpen = ref(false)
  function confirmPyramidImport(payload: { pyramid?: PyramidParseResult }) {
    const pyr = payload.pyramid
    if (!pyr || !pyr.thesis) { showToast('未识别到中心论点——不写入'); return }
    let nodeTotal = 0
    const cnt = (n: PyramidNode) => { nodeTotal++; (n.children || []).forEach(cnt) }
    cnt(pyr.thesis)
    if (nodeTotal > 200) { showToast('⚠ 单次导入建议不超过 200 个节点——请分批导入'); return }
    let catCount = 0, reused = 0
    const ensureCat = (name: string, parentId?: string): Category => {
      const found = d.value.categories.find(c => c.workspaceId === workspaceId.value && !c.deletedAt && (c.parentId || undefined) === parentId && c.name === name)
      if (found) { reused++; return found }
      const cat: Category = { id: uid('cat'), workspaceId: workspaceId.value, name, order: d.value.categories.filter(c => c.workspaceId === workspaceId.value && (c.parentId || undefined) === parentId).length }
      if (parentId) cat.parentId = parentId
      d.value.categories.push(cat)
      catCount++
      return cat
    }
    const walk = (nodes: PyramidNode[], parentId?: string) => {
      for (const n of nodes) {
        const cat = ensureCat(n.name, parentId)
        if (n.desc) cat.description = n.desc
        walk(n.children || [], cat.id)
      }
    }
    if (!thesisCard.value && pyr.thesis && !pyr.thesis.virtual) {
      const card: ResourceCard = {
        id: uid('res'), kind: 'resource', title: pyr.thesis.name, linkType: 'url', link: '',
        workspaceId: workspaceId.value, categoryId: '',
        description: pyr.thesis.desc || undefined, tags: [], customFields: {}, pinned: false, callCount: 0,
        createdAt: Date.now(), updatedAt: Date.now()
      }
      d.value.resources.unshift(card)
      setThesis(d.value, workspaceId.value, card.id)
    } else if (pyr.thesis && thesisCard.value) {
      reused++
    }
    walk(pyr.thesis.children, undefined)
    store.persist()
    pyramidImportOpen.value = false
    mind.selectedId.value = 'root'
    showToast(`✓ 已导入论证结构：新增 ${catCount} 个分支${reused ? `，复用 ${reused} 个` : ''}`)
  }

  // ===== V5 纯资源卡关联器：资源库全量卡选择器 → 镜像到节点 =====
  const linkCardsModal = ref<{ catId: string; catName: string; picked: Set<string> } | null>(null)
  const linkCardsQ = ref('')
  const linkCardsFilter = ref<LinkCardFilter>('all')
  const linkCardsFolderId = ref('')

  function openLinkCards(cat: Category | { id: string; name: string }) {
    linkCardsQ.value = ''
    linkCardsFilter.value = 'all'
    linkCardsFolderId.value = ''
    linkCardsModal.value = { catId: cat.id, catName: cat.name, picked: new Set() }
  }

  function toggleLinkPick(id: string) {
    const m = linkCardsModal.value
    if (!m) return
    if (m.picked.has(id)) m.picked.delete(id)
    else m.picked.add(id)
  }

  /** 常用夹列表与成员集合（与资源库首页常用夹完全同源） */
  const folderMemberMap = computed(() => {
    const map = new Map<string, Set<string>>()
    if (!linkCardsModal.value) return map
    for (const f of resourceFoldersOf(d.value)) {
      const ids = new Set<string>(resourceFolderMirrorsOf(d.value, f.id).map(m => m.resourceId))
      map.set(f.id, ids)
    }
    return map
  })

  const linkFolderOptions = computed<LinkFolderOption[]>(() => {
    if (!linkCardsModal.value) return []
    const liveIds = new Set(
      d.value.resources
        .filter(r => !r.deletedAt && r.workspaceId === CURATION_WS_ID)
        .map(r => r.id)
    )
    return resourceFoldersOf(d.value).map(f => {
      const set = folderMemberMap.value.get(f.id)
      let count = 0
      if (set) {
        for (const id of set) {
          if (liveIds.has(id)) count++
        }
      }
      return { id: f.id, name: f.name, count }
    })
  })

  /** 弹窗候选的共同底座：资源卡池全部可镜像资源卡（V5 不再包含已退役选题卡） */
  const linkBase = computed<LinkCardRow[]>(() => {
    if (!linkCardsModal.value) return []
    const mirroredSet = mirroredCardIdsAtNode(d.value, workspaceId.value, linkCardsModal.value.catId)
    return d.value.resources
      .filter(r => !r.deletedAt && r.workspaceId === CURATION_WS_ID)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.callCount || 0) - (a.callCount || 0) || b.updatedAt - a.updatedAt)
      .map(card => ({
        kind: 'resource',
        card,
        linked: mirroredSet.has(card.id),
        enriched: isResourceEnriched(card),
      }))
  })

  /** 候选 = 底座 + 状态筛选 + 常用夹筛选 + 关键词过滤 */
  const linkCandidates = computed<LinkCardRow[]>(() => {
    const q = linkCardsQ.value.trim().toLowerCase()
    const folderSet = linkCardsFolderId.value ? folderMemberMap.value.get(linkCardsFolderId.value) : null
    return linkBase.value.filter(row => {
      if (linkCardsFilter.value === 'enriched' && !row.enriched) return false
      if (linkCardsFilter.value === 'pending' && row.enriched) return false
      if (linkCardsFilter.value === 'frequent' && (row.card.callCount || 0) < 3) return false
      if (folderSet && !folderSet.has(row.card.id)) return false
      if (!q) return true
      const text = `${row.card.title} ${row.card.usageScenario || ''} ${row.card.description || ''} ${row.card.link || ''} ${(row.card.tags || []).join(' ')}`
      return text.toLowerCase().includes(q)
    })
  })

  function confirmLinkCards() {
    const m = linkCardsModal.value
    if (!m) return
    const picked = linkBase.value.filter(row => m.picked.has(row.card.id) && !row.linked)
    if (!picked.length) { showToast('未选择可关联的新资源卡'); return }
    let resourceCount = 0
    for (const row of picked) {
      if (projectCardToBoardEx(d.value, row.card.id, workspaceId.value, m.catId).created) resourceCount++
    }
    store.persist()
    linkCardsModal.value = null
    showToast(resourceCount ? `已关联 ${resourceCount} 张资源卡到「${m.catName}」` : '所选资源卡已在该节点关联')
  }

  // ===== 关联资源卡弹窗里的 AI 语义检索 =====
  const linkAiBusy = ref(false)
  const linkAiHits = ref<Record<string, { why: string; weak: boolean }>>({})
  const linkAiNote = ref('')
  const linkAiScope = ref('')
  const linkAiFed = ref({ scanned: 0, total: 0 })
  const linkAiTook = ref(0)
  let linkAiCtl: AbortController | null = null
  const linkAiOn = computed(() => Object.keys(linkAiHits.value).length > 0)

  function linkAiReset(): void {
    linkAiHits.value = {}; linkAiNote.value = ''; linkAiScope.value = ''
    linkAiFed.value = { scanned: 0, total: 0 }; linkAiTook.value = 0
  }

  function linkAiFieldText(card: ResourceCard): string {
    const parts: string[] = []
    if (card.usageScenario) parts.push(`用途:${card.usageScenario.replace(/\s+/g, ' ').slice(0, 80)}`)
    const cf = card.customFields
    if (cf) {
      for (const k of Object.keys(cf)) {
        const v = cf[k]
        if (v == null || v === '') continue
        parts.push(`${k}:${String(v).replace(/\s+/g, ' ')}`)
        if (parts.join(' ').length >= 160) break
      }
    }
    return parts.join(' ').slice(0, 160)
  }

  const linkAiProgress = computed(() => (linkAiBusy.value ? '检索中…' : 'AI 检索'))

  async function linkAiRun(): Promise<void> {
    if (linkAiBusy.value) { linkAiCtl?.abort(); return }
    const q = linkCardsQ.value.trim()
    if (!q) { showToast('先在关键词框里写下你要找什么（一句话就行），再点 AI 检索'); return }
    const pool = linkBase.value
    if (pool.length < 2) { showToast('资源库里可镜像的资源卡太少（不足 2 张），先去资源库多攒几张再来'); return }
    const catName = (id?: string) => d.value.categories.find(c => c.id === id)?.name || ''
    const cands = pool.map(c => ({
      id: c.card.id, type: 'res', title: c.card.title, ws: POOL_DISPLAY_NAME, cat: catName(c.card.categoryId),
      summary: c.card.usageScenario || c.card.description, tags: c.card.tags, callCount: c.card.callCount, updatedAt: c.card.updatedAt,
      fields: linkAiFieldText(c.card), link: c.card.link || undefined,
    }))
    linkAiBusy.value = true
    const ctl = new AbortController(); linkAiCtl = ctl
    const t0 = Date.now()
    try {
      const [{ loadAiConfig, aiReady, aiConfig }, { semanticSearch }] = await Promise.all([
        import('@/shared/ai/config'), import('@/shared/ai/select'),
      ])
      await loadAiConfig()
      if (!aiReady.value) { showToast('请先在 设置 → 判断依据与 AI 引擎 完成模型配置'); return }
      const out = await semanticSearch(q, cands, aiConfig.value.depth, { signal: ctl.signal })
      linkAiTook.value = Date.now() - t0
      linkAiFed.value = { scanned: out.scanned, total: out.total }
      linkAiNote.value = out.note || ''
      linkAiScope.value = out.scope || ''
      const map: Record<string, { why: string; weak: boolean }> = {}
      for (const h of out.hits) map[h.id] = { why: h.why || '', weak: !!h.weak }
      linkAiHits.value = map
      showToast(out.hits.length ? `✓ AI 挑出 ${out.hits.length} 条（看了 ${out.scanned}/${out.total} 张）` : 'AI 认为这批候选里没有贴合的——换个说法再问')
    } catch (e) {
      linkAiReset()
      if ((e as Error).name === 'AbortError') { showToast('已取消 AI 检索（未采用任何结果）'); return }
      showToast('⚠ AI 检索失败：' + ((e as Error).message || String(e)).slice(0, 80))
    } finally { if (linkAiCtl === ctl) linkAiCtl = null; linkAiBusy.value = false }
  }

  watch([linkCardsQ, linkCardsModal, linkCardsFilter, linkCardsFolderId], () => { linkAiCtl?.abort(); linkAiReset() })

  const linkShowList = computed(() => {
    const base = linkCandidates.value
    if (!linkAiOn.value) return base
    const rank = new Map(Object.keys(linkAiHits.value).map((id, i) => [id, i]))
    const seen = new Set(base.map(c => c.card.id))
    const extra = linkBase.value.filter(c => rank.has(c.card.id) && !seen.has(c.card.id))
    return [...base, ...extra].sort((a, b) => {
      const ra = rank.has(a.card.id) ? rank.get(a.card.id)! : 1e9
      const rb = rank.has(b.card.id) ? rank.get(b.card.id)! : 1e9
      if (ra !== rb) return ra - rb
      return Number(b.card.pinned) - Number(a.card.pinned) || (b.card.callCount || 0) - (a.card.callCount || 0) || b.card.updatedAt - a.card.updatedAt
    })
  })

  function linkAiHitOf(id: string): { why: string; weak: boolean } | null {
    return linkAiHits.value[id] || null
  }

  return {
    pyramidImportOpen, confirmPyramidImport,
    linkCardsModal, linkCardsQ, linkCardsFilter, linkCardsFolderId, linkFolderOptions,
    openLinkCards, toggleLinkPick, linkCandidates, confirmLinkCards,
    linkAiBusy, linkAiHits, linkAiNote, linkAiScope, linkAiFed, linkAiTook, linkAiOn, linkAiProgress, linkAiRun, linkShowList, linkAiHitOf,
  }
}
