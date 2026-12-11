<script setup lang="ts">
/**
 * V4.15.4 · 卡片池「资源卡」直达式资产工作台（R08 原型生产落地）。
 *
 * - 左索引轨（224px）：资产视角（全部 / 高频复用 / 冷却待唤醒 / 近七日新增 / 待打标）+ 我的常用夹（镜像原地过滤）+ 高频标签
 * - 右实时主舞台：指标微条 + 单行检索与列表/双列卡片切换 + 高密度资源条目（直出使用场景、复用热度/冷却天数、常用夹与策展台镜像去向）
 * - 单击滑出单层右侧资源详情抽屉，双击直接打开链接；保留「全部管理抽屉」作为批量/本地导入高级入口
 */
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import Drawer from '@/shared/components/Drawer.vue'
import { showToast } from '@/shared/components/toast'
import { useAppStore } from '../../stores/app'
import { CURATION_WS_ID, type AppData, type ResourceCard, type ResourceFolder } from '@/shared/models'
import { emitOpenDrawer } from '@/shared/utils/bus'
import { uid } from '@/shared/utils'
import { canonicalHttpUrl } from '@/shared/utils/url'
import { lifecycleState, DAY_MS } from '@/shared/utils/lifecycle'
import { useResourceOpen } from '../../composables/useResourceOpen'
import {
  mirrorResourceOf,
  resourceFolderMirrorsOf,
  resourceFoldersOf,
  toggleResourceFolderPinned,
} from '@/shared/storage/resourceFolders'
import ResourceFolderDrawer from './ResourceFolderDrawer.vue'
import ResourceFolderBatchModal from './ResourceFolderBatchModal.vue'
import PoolCardsPanel from './PoolCardsPanel.vue'

withDefaults(defineProps<{
  weeklyReuse?: number
}>(), { weeklyReuse: 0 })

const store = useAppStore()
const route = useRoute()
const resourceData = computed<AppData>(() => store.data as AppData)
const { openResourceLink } = useResourceOpen({ store, d: resourceData })

type PerspectiveId = 'all' | 'hot' | 'cooling' | '7d' | 'untagged'

const perspective = ref<PerspectiveId>('all')
const activeFolderId = ref('')
const activeTag = ref('')
const query = ref('')
const debouncedQuery = ref('')
const viewMode = ref<'list' | 'grid'>('list')
const visibleCount = ref(48)

const foldersOpen = ref(false)
const focusedFolderId = ref('')
const folderBatchOpen = ref(false)
const folderBatchIds = ref<string[]>([])
const allOpen = ref(false)
const newOpen = ref(false)
const newDraft = ref({ title: '', link: '', tags: '' })

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(query, (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { debouncedQuery.value = val }, 150)
})

watch(() => route.query, (q) => {
  if (q.all === '1' || typeof q.hl === 'string') allOpen.value = true
}, { immediate: true })

onDeactivated(() => {
  allOpen.value = false
  foldersOpen.value = false
  folderBatchOpen.value = false
  newOpen.value = false
  clearClickTimer()
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  clearClickTimer()
})

const livePool = computed<ResourceCard[]>(() =>
  (store.data?.resources || [])
    .filter(r => !r.deletedAt && r.workspaceId === CURATION_WS_ID)
    .slice()
    .sort((a, b) =>
      (Number(b.pinned) - Number(a.pinned))
      || ((b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    )
)

const nowTs = computed(() => Date.now())
const weekCutoff = computed(() => nowTs.value - 7 * DAY_MS)

const hotSet = computed(() => {
  const s = new Set<string>()
  for (const r of livePool.value) if ((r.callCount || 0) >= 3) s.add(r.id)
  return s
})

const coolingMap = computed(() => {
  const m = new Map<string, number>()
  const now = nowTs.value
  for (const r of livePool.value) {
    if (lifecycleState(r, now) === 'cooling') {
      const last = r.lastCalledAt || r.updatedAt || r.createdAt || now
      m.set(r.id, Math.max(1, Math.floor((now - last) / DAY_MS)))
    }
  }
  return m
})

const recent7dSet = computed(() => {
  const s = new Set<string>()
  const cut = weekCutoff.value
  for (const r of livePool.value) {
    if ((r.importedAt || r.createdAt || 0) >= cut) s.add(r.id)
  }
  return s
})

const untaggedSet = computed(() => {
  const s = new Set<string>()
  for (const r of livePool.value) if (!(r.tags || []).length) s.add(r.id)
  return s
})

const perspectives = computed<{ id: PerspectiveId; label: string; icon: string; count: number; warn?: boolean }[]>(() => [
  { id: 'all', label: '全部资源', icon: 'layers', count: livePool.value.length },
  { id: 'hot', label: '高频复用', icon: 'trendup', count: hotSet.value.size },
  { id: 'cooling', label: '冷却待唤醒', icon: 'clock', count: coolingMap.value.size, warn: coolingMap.value.size > 0 },
  { id: '7d', label: '近七日新增', icon: 'calendar', count: recent7dSet.value.size },
  { id: 'untagged', label: '待打标整理', icon: 'tag', count: untaggedSet.value.size },
])

/* 常用夹与镜像索引 */
const folders = computed<ResourceFolder[]>(() => store.data ? resourceFoldersOf(store.data) : [])

interface FolderRow {
  folder: ResourceFolder
  count: number
  ids: Set<string>
}

const folderRows = computed<FolderRow[]>(() => {
  const data = store.data
  if (!data) return []
  return folders.value
    .map(folder => {
      const mirrors = resourceFolderMirrorsOf(data, folder.id)
      const ids = new Set<string>()
      for (const m of mirrors) {
        const card = mirrorResourceOf(m, data.resources)
        if (card) ids.add(card.id)
      }
      return { folder, count: ids.size, ids }
    })
    .sort((a, b) => Number(b.folder.pinned === true) - Number(a.folder.pinned === true))
})

const activeFolderRow = computed(() =>
  activeFolderId.value ? folderRows.value.find(row => row.folder.id === activeFolderId.value) || null : null
)

const folderNamesByRes = computed(() => {
  const map = new Map<string, string[]>()
  for (const row of folderRows.value) {
    for (const id of row.ids) {
      const list = map.get(id) || []
      list.push(row.folder.name)
      map.set(id, list)
    }
  }
  return map
})

const curationNamesByRes = computed(() => {
  const data = store.data
  const map = new Map<string, string[]>()
  if (!data) return map
  const wsName = new Map((data.workspaces || []).map(w => [w.id, w.name]))
  for (const proj of data.curationProjections || []) {
    if (proj.kind !== 'card' || !proj.targetWsId || !proj.cardId) continue
    const name = wsName.get(proj.targetWsId)
    if (!name) continue
    const list = map.get(proj.cardId) || []
    if (!list.includes(name)) list.push(name)
    map.set(proj.cardId, list)
  }
  return map
})

/* 高频标签 Top 10 */
const topTags = computed<{ tag: string; count: number }[]>(() => {
  const counts = new Map<string, number>()
  for (const r of livePool.value) {
    for (const raw of r.tags || []) {
      const t = raw.trim()
      if (t) counts.set(t, (counts.get(t) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }))
})

/* 核心过滤列表 */
const filteredCards = computed<ResourceCard[]>(() => {
  let list = livePool.value
  if (activeFolderRow.value) {
    const ids = activeFolderRow.value.ids
    list = list.filter(r => ids.has(r.id))
  } else if (perspective.value === 'hot') {
    list = list.filter(r => hotSet.value.has(r.id)).slice().sort((a, b) => (b.callCount || 0) - (a.callCount || 0))
  } else if (perspective.value === 'cooling') {
    list = list.filter(r => coolingMap.value.has(r.id)).slice().sort((a, b) => (coolingMap.value.get(b.id) || 0) - (coolingMap.value.get(a.id) || 0))
  } else if (perspective.value === '7d') {
    list = list.filter(r => recent7dSet.value.has(r.id)).slice().sort((a, b) => (b.importedAt || b.createdAt || 0) - (a.importedAt || a.createdAt || 0))
  } else if (perspective.value === 'untagged') {
    list = list.filter(r => untaggedSet.value.has(r.id))
  }

  if (activeTag.value) {
    list = list.filter(r => (r.tags || []).includes(activeTag.value))
  }

  const q = debouncedQuery.value.trim().toLowerCase()
  if (q) {
    list = list.filter(r =>
      r.title.toLowerCase().includes(q)
      || (r.usageScenario || '').toLowerCase().includes(q)
      || (r.description || '').toLowerCase().includes(q)
      || (r.link || '').toLowerCase().includes(q)
      || (r.tags || []).some(t => t.toLowerCase().includes(q))
    )
  }
  return list
})

watch([perspective, activeFolderId, activeTag, debouncedQuery], () => {
  visibleCount.value = 48
})

const renderedCards = computed(() => filteredCards.value.slice(0, visibleCount.value))
const hasMore = computed(() => filteredCards.value.length > visibleCount.value)

function selectPerspective(id: PerspectiveId): void {
  activeFolderId.value = ''
  perspective.value = id
}

function selectFolder(folderId: string): void {
  activeFolderId.value = activeFolderId.value === folderId ? '' : folderId
}

function toggleTag(tag: string): void {
  activeTag.value = activeTag.value === tag ? '' : tag
}

function clearFilters(): void {
  perspective.value = 'all'
  activeFolderId.value = ''
  activeTag.value = ''
  query.value = ''
  debouncedQuery.value = ''
}

function hostOf(r: ResourceCard): string {
  if (r.linkType === 'file') return '本地文件'
  if (r.linkType === 'obsidian') return 'Obsidian'
  const raw = (r.link || '').trim()
  if (!raw) return ''
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function scenarioOf(r: ResourceCard): string {
  const s = (r.usageScenario || '').trim()
  if (s) return s
  const d = (r.description || '').trim()
  if (d) return d
  return ''
}

function fmtShortDay(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`
}

/* 单击滑出单层详情抽屉，双击直接打开链接 */
let clickTimer: ReturnType<typeof setTimeout> | null = null
let pendingClickId = ''
function clearClickTimer(): void {
  if (clickTimer) clearTimeout(clickTimer)
  clickTimer = null
  pendingClickId = ''
}
function onCardClick(r: ResourceCard): void {
  if (clickTimer && pendingClickId === r.id) return
  if (clickTimer) clearClickTimer()
  pendingClickId = r.id
  clickTimer = setTimeout(() => {
    clickTimer = null
    pendingClickId = ''
    emitOpenDrawer({ kind: 'res', id: r.id })
  }, 260)
}
function onCardDblClick(r: ResourceCard): void {
  clearClickTimer()
  openResourceLink(r)
}

function togglePinnedFolder(folder: ResourceFolder): void {
  if (!store.data) return
  const result = toggleResourceFolderPinned(store.data, folder.id)
  if (!result.ok) { showToast(result.message); return }
  store.persist()
  showToast(result.message)
}

function openFolders(folderId = ''): void {
  focusedFolderId.value = folderId
  foldersOpen.value = true
}

function openSingleFolder(r: ResourceCard): void {
  folderBatchIds.value = [r.id]
  folderBatchOpen.value = true
}

function removeCard(r: ResourceCard): void {
  const live = (store.data?.resources || []).find(x => x.id === r.id)
  if (!live) return
  live.deletedAt = Date.now()
  store.persist()
  showToast(`已删除「${live.title.slice(0, 18)}」`, {
    label: '撤销',
    cb: () => {
      const cur = (store.data?.resources || []).find(x => x.id === r.id)
      if (cur && cur.deletedAt) { cur.deletedAt = undefined; store.persist() }
    },
  })
}

function openAll(): void {
  allOpen.value = true
}

function openNew(): void {
  newDraft.value = { title: '', link: '', tags: '' }
  newOpen.value = true
}

function createCard(): void {
  const title = newDraft.value.title.trim()
  if (!title) { showToast('请输入资源标题'); return }
  const link = newDraft.value.link.trim()
  const linkType: ResourceCard['linkType'] =
    /^file:\/\//i.test(link) ? 'file' : /^obsidian:/i.test(link) ? 'obsidian' : 'url'
  const urlKey = linkType === 'url' ? canonicalHttpUrl(link) : ''
  if (urlKey) {
    const duplicate = (store.data?.resources || []).find(resource =>
      !resource.deletedAt
      && !resource.isThesis
      && resource.linkType === 'url'
      && canonicalHttpUrl(resource.link) === urlKey
    )
    if (duplicate) {
      newOpen.value = false
      showToast(`该 URL 已收录为「${duplicate.title.slice(0, 22)}」，已打开原卡`)
      emitOpenDrawer({ kind: 'res', id: duplicate.id })
      return
    }
  }
  const now = Date.now()
  const tags = Array.from(new Set(newDraft.value.tags.split(/[,，;；]/).map(t => t.trim()).filter(Boolean)))
  const card: ResourceCard = {
    id: uid('rc'),
    kind: 'resource',
    title,
    linkType,
    link,
    workspaceId: CURATION_WS_ID,
    categoryId: '',
    description: '',
    tags,
    assets: [],
    customFields: {},
    pinned: false,
    callCount: 0,
    createdAt: now,
    updatedAt: now,
  }
  store.data!.resources.unshift(card)
  store.persist()
  newOpen.value = false
  clearFilters()
  showToast(`已入池「${title.slice(0, 20)}」`)
}

defineExpose({ openAll, openFolders, openNew })
</script>

<template>
  <div class="rwb-root" aria-label="资源资产工作台">
    <!-- 左索引轨（224px）：资产视角 + 我的常用夹（镜像原地过滤）+ 高频标签 -->
    <aside class="rwb-rail" aria-label="资源视角与常用夹索引">
      <div class="rwb-rail-sec">
        <div class="rwb-sec-head"><span>资产视角</span></div>
        <div class="rwb-nav-list" role="tablist" aria-label="资源资产视角">
          <button
            v-for="item in perspectives"
            :key="item.id"
            type="button"
            role="tab"
            class="rwb-nav-item"
            :class="{ on: !activeFolderId && perspective === item.id }"
            :aria-selected="!activeFolderId && perspective === item.id"
            @click="selectPerspective(item.id)"
          >
            <span class="rwb-nav-left">
              <Icon :name="item.icon" :size="13" />
              <span class="rwb-nav-label">{{ item.label }}</span>
            </span>
            <span class="rwb-nav-num" :class="{ warn: item.warn }">{{ item.count }}</span>
          </button>
        </div>
      </div>

      <div class="rwb-rail-sec">
        <div class="rwb-sec-head">
          <span>我的常用夹</span>
          <button type="button" class="rwb-sec-link" @click="openFolders()">＋ 新建</button>
        </div>
        <div v-if="folderRows.length" class="rwb-nav-list">
          <div
            v-for="row in folderRows"
            :key="row.folder.id"
            class="rwb-folder-row"
            :class="{ on: activeFolderId === row.folder.id }"
          >
            <button
              type="button"
              class="rwb-folder-btn"
              :title="`${row.folder.name} · ${row.count} 张资源镜像（点击原地过滤）`"
              @click="selectFolder(row.folder.id)"
            >
              <span v-if="row.folder.pinned" class="rwb-pin-dot" aria-hidden="true" />
              <Icon v-else name="folder" :size="13" />
              <span class="rwb-nav-label">{{ row.folder.name }}</span>
              <span class="rwb-nav-num">{{ row.count }}</span>
            </button>
            <button
              type="button"
              class="rwb-folder-pin"
              :class="{ on: row.folder.pinned === true }"
              :title="row.folder.pinned ? '取消置顶' : '置顶常用夹'"
              :aria-label="row.folder.pinned ? '取消置顶' : '置顶常用夹'"
              @click.stop="togglePinnedFolder(row.folder)"
            >
              <Icon name="pin" :size="11" />
            </button>
          </div>
        </div>
        <button v-else type="button" class="rwb-folder-empty" @click="openFolders()">
          <Icon name="folder" :size="13" />
          <span>新建常用夹（镜像）</span>
        </button>
      </div>

      <div v-if="topTags.length" class="rwb-rail-sec">
        <div class="rwb-sec-head">
          <span>高频标签</span>
          <button v-if="activeTag" type="button" class="rwb-sec-link" @click="activeTag = ''">清除</button>
        </div>
        <div class="rwb-tag-cloud">
          <button
            v-for="t in topTags"
            :key="t.tag"
            type="button"
            class="rwb-tag-pill"
            :class="{ on: activeTag === t.tag }"
            @click="toggleTag(t.tag)"
          ># {{ t.tag }} <em>{{ t.count }}</em></button>
        </div>
      </div>
    </aside>

    <!-- 右实时资源主舞台 -->
    <div class="rwb-stage">
      <header class="rwb-stage-top">
        <div class="rwb-stage-title">
          <h3>{{ activeFolderRow ? activeFolderRow.folder.name : '资源资产库' }}</h3>
          <span class="rwb-stage-metrics">
            <span>本周复用 <b>{{ weeklyReuse }}</b> 次</span>
            <span>·</span>
            <span>近 7 日新增 <b>{{ recent7dSet.size }}</b> 张</span>
            <template v-if="coolingMap.size">
              <span>·</span>
              <span class="is-warn">{{ coolingMap.size }} 张冷却</span>
            </template>
          </span>
        </div>

        <div class="rwb-stage-controls">
          <label class="rwb-search">
            <Icon name="search" :size="13" />
            <input v-model="query" type="search" placeholder="搜索资源标题、使用场景、域名或标签…" aria-label="搜索资源卡">
          </label>
          <div class="rwb-view-seg" role="group" aria-label="资源视图切换">
            <button type="button" :class="{ on: viewMode === 'list' }" :aria-pressed="viewMode === 'list'" @click="viewMode = 'list'">列表</button>
            <button type="button" :class="{ on: viewMode === 'grid' }" :aria-pressed="viewMode === 'grid'" @click="viewMode = 'grid'">双列卡片</button>
          </div>
          <button type="button" class="rwb-adv-btn" title="打开批量整理、本地导入与分组管理" @click="openAll">
            <Icon name="layers" :size="13" />
            <span>批量与导入</span>
          </button>
        </div>
      </header>

      <!-- 语境横幅：常用夹镜像 / 冷却待唤醒 -->
      <div v-if="activeFolderRow" class="rwb-banner">
        <span>当前展示常用夹「{{ activeFolderRow.folder.name }}」镜像（{{ activeFolderRow.count }} 张），源卡仍在资源池并保持单源同步。</span>
        <div class="rwb-banner-acts">
          <button type="button" class="rwb-banner-btn" @click="openFolders(activeFolderRow.folder.id)">管理常用夹</button>
          <button type="button" class="rwb-banner-btn" @click="activeFolderId = ''">回到全部</button>
        </div>
      </div>
      <div v-else-if="perspective === 'cooling' && coolingMap.size" class="rwb-banner is-warn">
        <span>以下资源已超过冷却周期未复用；单击打开详情可立即调出唤醒或归档。</span>
        <button type="button" class="rwb-banner-btn" @click="selectPerspective('all')">回到全部</button>
      </div>

      <EmptyState
        v-if="!filteredCards.length"
        size="section"
        icon="folder"
        :title="activeFolderRow ? '这个常用夹还没有资源镜像' : '当前筛选下没有资源卡'"
        :hint="activeFolderRow ? '点「管理常用夹」或在其他资源行末点击文件夹图标即可加入镜像。' : '试试清空筛选词，或用快捷键从任意网页采集资源卡。'"
        :action-label="(activeFolderId || perspective !== 'all' || activeTag || query) ? '重置筛选' : ''"
        @action="clearFilters"
      />

      <div v-else class="rwb-collection" :class="{ 'is-grid': viewMode === 'grid' }">
        <article
          v-for="r in renderedCards"
          :key="r.id"
          class="rwb-item"
          role="button"
          tabindex="0"
          :title="`${r.title} · 单击看详情 · 双击打开链接`"
          @click="onCardClick(r)"
          @dblclick.prevent="onCardDblClick(r)"
          @keydown.enter.prevent="emitOpenDrawer({ kind: 'res', id: r.id })"
        >
          <div class="rwb-item-top">
            <div class="rwb-item-title-wrap">
              <span class="rwb-type-ico">
                <Icon :name="r.linkType === 'file' ? 'filetext' : r.link ? 'link' : 'package'" :size="12" />
              </span>
              <span class="rwb-item-title">{{ r.title }}</span>
              <span v-if="hostOf(r)" class="rwb-item-host">{{ hostOf(r) }}</span>
            </div>
            <div class="rwb-item-heat">
              <span v-if="coolingMap.has(r.id)" class="rwb-heat-pill is-warn">冷却 {{ coolingMap.get(r.id) }} 天</span>
              <span v-else-if="(r.callCount || 0) >= 3" class="rwb-heat-pill is-hot">复用 {{ r.callCount }} 次</span>
              <span v-else-if="(r.callCount || 0) > 0" class="rwb-heat-pill">复用 {{ r.callCount }} 次</span>
              <span class="rwb-item-day">{{ fmtShortDay(r.importedAt || r.createdAt) }}</span>
            </div>
          </div>

          <p v-if="scenarioOf(r)" class="rwb-item-scenario">使用场景：{{ scenarioOf(r) }}</p>

          <div class="rwb-item-foot">
            <div class="rwb-item-chips">
              <span v-for="t in (r.tags || []).slice(0, 3)" :key="t" class="rwb-chip">#{{ t }}</span>
              <span v-if="!(r.tags || []).length" class="rwb-chip is-warn">待打标</span>
              <span
                v-for="fn in (folderNamesByRes.get(r.id) || []).slice(0, 2)"
                :key="'f-' + fn"
                class="rwb-chip is-mirror"
              >常用夹 · {{ fn }}</span>
              <span
                v-for="cn in (curationNamesByRes.get(r.id) || []).slice(0, 2)"
                :key="'c-' + cn"
                class="rwb-chip is-mirror"
              >策展 · {{ cn }}</span>
            </div>
            <div class="rwb-item-acts">
              <button type="button" class="rwb-mini-act" title="加入常用夹" aria-label="加入常用夹" @click.stop="openSingleFolder(r)">
                <Icon name="folder" :size="12" />
              </button>
              <button type="button" class="rwb-mini-act danger" title="删除（进回收站）" aria-label="删除" @click.stop="removeCard(r)">
                <Icon name="trash" :size="12" />
              </button>
              <span class="rwb-detail-link">详情 →</span>
            </div>
          </div>
        </article>
      </div>

      <button v-if="hasMore" type="button" class="rwb-more-btn" @click="visibleCount += 48">
        已显示 {{ renderedCards.length }} / {{ filteredCards.length }} 张 · 加载更多
      </button>
    </div>

    <!-- 新建资源卡轻量弹窗 -->
    <Teleport to="body">
      <div v-if="newOpen" class="rwb-mask" @click.self="newOpen = false">
        <div class="rwb-modal" role="dialog" aria-modal="true" aria-label="新建资源卡">
          <div class="rwb-modal-h">
            <b>＋ 新建资源卡</b>
            <button type="button" class="rwb-modal-x" aria-label="关闭" @click="newOpen = false">×</button>
          </div>
          <label class="rwb-field">
            <span>标题</span>
            <input v-model="newDraft.title" placeholder="这张资源卡叫什么" @keydown.enter="createCard">
          </label>
          <label class="rwb-field">
            <span>链接（可选）</span>
            <input v-model="newDraft.link" placeholder="https://… 或 obsidian://…">
          </label>
          <label class="rwb-field">
            <span>标签（可选）</span>
            <input v-model="newDraft.tags" placeholder="逗号分隔，如 AI工具,前端设计">
          </label>
          <div class="rwb-modal-f">
            <button type="button" class="rwb-banner-btn" @click="newOpen = false">取消</button>
            <button type="button" class="rwb-primary-btn" @click="createCard">存入资源池</button>
          </div>
        </div>
      </div>
    </Teleport>

    <ResourceFolderDrawer
      :open="foldersOpen"
      :initial-folder-id="focusedFolderId"
      @close="foldersOpen = false"
    />
    <ResourceFolderBatchModal
      :open="folderBatchOpen"
      :card-ids="folderBatchIds"
      @close="folderBatchOpen = false"
    />
    <Drawer :open="allOpen" width="960px" title="全部资源卡 · 批量与导入管理" icon="layers" @close="allOpen = false">
      <PoolCardsPanel hide-folder-entry />
    </Drawer>
  </div>
</template>

<style scoped>
.rwb-root {
  display: grid;
  grid-template-columns: 224px minmax(0, 1fr);
  min-height: 520px;
  border-top: 1px solid var(--border);
}

/* 左索引轨 */
.rwb-rail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 12px;
  background: var(--rail-bg, var(--surface-2));
  border-right: 1px solid var(--border);
  min-width: 0;
}
.rwb-rail-sec {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rwb-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px;
  font-size: var(--fs-micro);
  font-weight: 700;
  color: var(--text-3);
  letter-spacing: 0.03em;
}
.rwb-sec-link {
  border: 0;
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.rwb-sec-link:hover { text-decoration: underline; }

.rwb-nav-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rwb-nav-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  cursor: pointer;
  transition: background-color var(--dur-fast), color var(--dur-fast);
}
.rwb-nav-item:hover {
  background: var(--surface-2);
  color: var(--text);
}
.rwb-nav-item.on {
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.rwb-nav-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.rwb-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rwb-nav-num {
  flex: none;
  font-size: var(--fs-micro);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
.rwb-nav-item.on .rwb-nav-num { color: var(--accent-ink); }
.rwb-nav-num.warn {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--warning-bg-soft);
  color: var(--warning);
}

.rwb-folder-row {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: var(--radius-sm);
  transition: background-color var(--dur-fast);
}
.rwb-folder-row:hover { background: var(--surface-2); }
.rwb-folder-row.on { background: var(--accent-light); }
.rwb-folder-btn {
  flex: 1;
  min-width: 0;
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 6px 0 9px;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  text-align: left;
  cursor: pointer;
}
.rwb-folder-row.on .rwb-folder-btn {
  color: var(--accent-ink);
  font-weight: 600;
}
.rwb-folder-btn .rwb-nav-num { margin-left: auto; }
.rwb-pin-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}
.rwb-folder-pin {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  opacity: 0;
  cursor: pointer;
  transition: opacity var(--dur-fast), color var(--dur-fast);
}
.rwb-folder-row:hover .rwb-folder-pin,
.rwb-folder-pin.on,
.rwb-folder-pin:focus-visible { opacity: 1; }
.rwb-folder-pin.on { color: var(--accent-ink); }

.rwb-folder-empty {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
}
.rwb-folder-empty:hover { border-color: var(--accent); color: var(--accent-ink); }

.rwb-tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 0 4px;
}
.rwb-tag-pill {
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast), color var(--dur-fast);
}
.rwb-tag-pill:hover { border-color: var(--border-strong); color: var(--text); }
.rwb-tag-pill.on {
  border-color: var(--accent);
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 600;
}
.rwb-tag-pill em {
  margin-left: 2px;
  font-style: normal;
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}

/* 右主舞台 */
.rwb-stage {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 18px 20px;
  min-width: 0;
  background: var(--surface);
}
.rwb-stage-top {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rwb-stage-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.rwb-stage-title h3 {
  margin: 0;
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--text);
}
.rwb-stage-metrics {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-micro);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.rwb-stage-metrics b { color: var(--text); font-weight: 700; }
.rwb-stage-metrics .is-warn { color: var(--warning); font-weight: 600; }

.rwb-stage-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.rwb-search {
  flex: 1 1 220px;
  min-width: 180px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-3);
  transition: border-color var(--dur-fast), background-color var(--dur-fast);
}
.rwb-search:focus-within {
  border-color: var(--accent);
  background: var(--surface);
}
.rwb-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: var(--fs-caption);
}

.rwb-view-seg {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.rwb-view-seg button {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: calc(var(--radius-sm) - 2px);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.rwb-view-seg button.on {
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: var(--shadow-sm);
}

.rwb-adv-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast), color var(--dur-fast);
}
.rwb-adv-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}

.rwb-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--accent-light);
  color: var(--accent-ink);
  font-size: var(--fs-micro);
}
.rwb-banner.is-warn {
  background: var(--warning-bg-soft);
  color: var(--warning);
}
.rwb-banner-acts { display: inline-flex; gap: 6px; }
.rwb-banner-btn {
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
}
.rwb-banner-btn:hover { color: var(--text); background: var(--surface-2); }

/* 资源条目 */
.rwb-collection {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rwb-collection.is-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rwb-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  cursor: pointer;
  transition: border-color var(--dur-fast), background-color var(--dur-fast), box-shadow var(--dur-fast);
}
.rwb-item:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--surface-2);
  box-shadow: var(--shadow-sm);
}
.rwb-item:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}
.rwb-item-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.rwb-item-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}
.rwb-type-ico {
  width: 22px;
  height: 22px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  border: 1px solid var(--border);
  color: var(--accent-ink);
}
.rwb-item-title {
  font-size: var(--fs-sub);
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rwb-item-host {
  flex: none;
  font-size: var(--fs-micro);
  color: var(--text-3);
}
.rwb-item-heat {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  font-variant-numeric: tabular-nums;
}
.rwb-heat-pill {
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--surface-3);
  color: var(--text-2);
  font-size: var(--fs-micro);
  font-weight: 600;
}
.rwb-heat-pill.is-hot {
  background: var(--success-bg-soft);
  color: var(--success);
}
.rwb-heat-pill.is-warn {
  background: var(--warning-bg-soft);
  color: var(--warning);
}
.rwb-item-day {
  font-size: var(--fs-micro);
  color: var(--text-4);
}
.rwb-item-scenario {
  margin: 0;
  padding-left: 29px;
  font-size: var(--fs-caption);
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.rwb-collection.is-grid .rwb-item-scenario {
  padding-left: 0;
  -webkit-line-clamp: 2;
}
.rwb-item-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-left: 29px;
  flex-wrap: wrap;
}
.rwb-collection.is-grid .rwb-item-foot { padding-left: 0; }
.rwb-item-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.rwb-chip {
  padding: 1px 7px;
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-micro);
  white-space: nowrap;
}
.rwb-chip.is-mirror {
  background: var(--accent-light);
  color: var(--accent-ink);
  font-weight: 500;
}
.rwb-chip.is-warn {
  background: var(--warning-bg-soft);
  color: var(--warning);
  font-weight: 500;
}
.rwb-item-acts {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 0.72;
  transition: opacity var(--dur-fast);
}
.rwb-item:hover .rwb-item-acts { opacity: 1; }
.rwb-mini-act {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.rwb-mini-act:hover { background: var(--surface-3); color: var(--text); }
.rwb-mini-act.danger:hover { background: var(--danger-bg-soft); color: var(--danger); }
.rwb-detail-link {
  font-size: var(--fs-micro);
  color: var(--accent-ink);
  font-weight: 600;
  margin-left: 2px;
}

.rwb-more-btn {
  align-self: center;
  margin-top: 4px;
  padding: 6px 16px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  cursor: pointer;
}
.rwb-more-btn:hover { border-color: var(--accent); color: var(--accent-ink); background: var(--accent-light); }

/* 新建单卡弹层 */
.rwb-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--overlay-bg);
  display: grid;
  place-items: center;
}
.rwb-modal {
  width: min(420px, 92vw);
  padding: 16px 18px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rwb-modal-h {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--fs-body);
  color: var(--text);
}
.rwb-modal-x {
  border: 0;
  background: transparent;
  color: var(--text-3);
  font-size: 18px;
  cursor: pointer;
}
.rwb-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--fs-caption);
  color: var(--text-3);
}
.rwb-field input {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  outline: none;
}
.rwb-field input:focus { border-color: var(--accent); background: var(--surface); }
.rwb-modal-f {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
.rwb-primary-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-size: var(--fs-caption);
  font-weight: 600;
  cursor: pointer;
}

@media (max-width: 920px) {
  .rwb-root { grid-template-columns: minmax(0, 1fr); }
  .rwb-rail { border-right: 0; border-bottom: 1px solid var(--border); }
  .rwb-collection.is-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
