<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import type { Category, ResourceCard } from '@/shared/models'

interface OutlineRow {
  id: string
  name: string
  level: 2 | 3 | 4
  depth: number
  resourceCount: number
  assetCount: number
  topicCount: number
  hasChildren: boolean
  matched: boolean
}

const props = defineProps<{
  collapsed: boolean
  resizing?: boolean
  wsIcon: string
  wsName: string
  wsDesc: string
  wsInfoMenuOpen: boolean
  thesis: ResourceCard | null
  thesisCardCount: number
  nodes: Category[]
  selectedId: string
  cardsByCat: Map<string, ResourceCard[]>
  searchQuery: string
  nodeCount: number
  totalCardCount: number
  enrichedCardCount?: number
  mirroredCardCount: number
  attachmentCount: number
  assetKindBreakdown: string
  argCardCount: number
  lastUpdateText: string
  archivedHintCount: number
  openableCount: number
  historyCount: number
  importMenuOpen: boolean
}>()

const emit = defineEmits<{
  collapse: []
  'toggle-ws-info': []
  'rename-ws': []
  'edit-ws-desc': []
  'pick-ws-icon': [event: MouseEvent]
  'open-thesis': []
  'create-thesis': []
  'link-thesis': []
  'open-drill': [mode: 'source' | 'total' | 'assets' | 'recent']
  'open-arguments': []
  'select-node': [id: string]
  'toggle-import-menu': [event: MouseEvent]
  'open-history': []
  'open-all-resources': []
  'open-lifecycle': []
}>()

const collapsedNodes = ref<Record<string, boolean>>({})

function toggleNodeFold(id: string): void {
  collapsedNodes.value = {
    ...collapsedNodes.value,
    [id]: !collapsedNodes.value[id],
  }
}

const childrenMap = computed(() => {
  const map = new Map<string, Category[]>()
  for (const node of props.nodes) {
    const pid = node.parentId || ''
    const list = map.get(pid)
    if (list) list.push(node)
    else map.set(pid, [node])
  }
  for (const list of map.values()) list.sort((a, b) => a.order - b.order)
  return map
})

const normalizedQuery = computed(() => props.searchQuery.trim().toLowerCase())

const outlineRows = computed<OutlineRow[]>(() => {
  const out: OutlineRow[] = []
  const q = normalizedQuery.value
  const visited = new Set<string>()

  const walk = (parentId: string, level: 2 | 3 | 4) => {
    const list = childrenMap.value.get(parentId) || []
    for (const node of list) {
      if (visited.has(node.id)) continue
      visited.add(node.id)
      const kids = childrenMap.value.get(node.id) || []
      const resList = props.cardsByCat.get(node.id) || []
      const hay = `${node.name || ''} ${node.description || ''} ${resList.map(r => r.title).join(' ')}`.toLowerCase()
      out.push({
        id: node.id,
        name: node.name || '未命名分支',
        level,
        depth: level - 2,
        resourceCount: resList.length,
        assetCount: (node.assets || []).length,
        topicCount: (node.linkedTopicIds || []).length,
        hasChildren: kids.length > 0,
        matched: !!q && hay.includes(q),
      })
      if (kids.length && !collapsedNodes.value[node.id] && level < 4) {
        walk(node.id, (level + 1) as 3 | 4)
      }
    }
  }
  walk('', 2)
  return out
})

const allFolded = computed(() => {
  const parents = props.nodes.filter(n => (childrenMap.value.get(n.id)?.length || 0) > 0)
  return parents.length > 0 && parents.every(n => !!collapsedNodes.value[n.id])
})

function toggleAllOutlineFold(): void {
  const next: Record<string, boolean> = {}
  if (!allFolded.value) {
    for (const n of props.nodes) {
      if ((childrenMap.value.get(n.id)?.length || 0) > 0) next[n.id] = true
    }
  }
  collapsedNodes.value = next
}
</script>

<template>
  <aside class="cur-rail" :class="{ collapsed, resizing }" aria-label="策展指挥栏">
    <!-- 顶部 50px：台身份与收起按钮 -->
    <div class="cur-rail-topbar">
      <div class="cur-rail-id">
        <span class="cur-rail-icon">
          <template v-if="wsIcon">{{ wsIcon }}</template>
          <Icon v-else name="folder" :size="13" />
        </span>
        <span class="cur-rail-name" :title="wsName">{{ wsName }}</span>
        <div class="cur-rail-meta-wrap">
          <button
            type="button"
            class="cur-rail-meta-btn"
            title="编辑台名、描述与图标"
            aria-label="编辑台名、描述与图标"
            aria-haspopup="menu"
            :aria-expanded="wsInfoMenuOpen"
            @click.stop="emit('toggle-ws-info')"
          >
            <Icon name="edit" :size="11" />
          </button>
          <div v-if="wsInfoMenuOpen" class="cur-rail-info-menu" role="menu" data-a11y-container @click.stop>
            <button type="button" role="menuitem" @click="emit('rename-ws')"><Icon name="edit" :size="12" /> 重命名</button>
            <button type="button" role="menuitem" @click="emit('edit-ws-desc')"><Icon name="filetext" :size="12" /> 编辑描述</button>
            <button type="button" role="menuitem" @click="emit('pick-ws-icon', $event)"><Icon name="palette" :size="12" /> 更换图标</button>
          </div>
        </div>
      </div>

      <button
        type="button"
        class="cur-rail-collapse"
        title="收起策展指挥栏"
        aria-label="收起策展指挥栏"
        @click="emit('collapse')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <rect x="2" y="2.5" width="12" height="11" rx="2" />
          <line x1="6" y1="2.5" x2="6" y2="13.5" />
          <path d="M10.5 6.2L8.7 8l1.8 1.8" />
        </svg>
      </button>
    </div>

    <div class="cur-rail-scroll">
      <p v-if="wsDesc" class="cur-rail-desc" :title="wsDesc">{{ wsDesc }}</p>

      <!-- Zone 1: L1 中心论点北极星卡 -->
      <section class="cur-north-star" :class="{ empty: !thesis, active: selectedId === 'root' }" aria-label="L1 中心论点">
        <template v-if="thesis">
          <div class="cur-ns-head">
            <span class="cur-ns-badge">
              <Icon name="landmark" :size="11" />
              <span>L1 中心论点</span>
            </span>
            <button type="button" class="cur-ns-pill" @click="emit('open-thesis')">详情</button>
          </div>
          <button type="button" class="cur-ns-title" :title="thesis.title" @click="emit('select-node', 'root')">
            {{ thesis.title }}
          </button>
          <p class="cur-ns-desc" :title="thesis.description || ''">
            {{ thesis.description || '先写结论，再长出支撑分支' }}
          </p>
          <div class="cur-ns-actions">
            <button type="button" class="cur-ns-btn" @click="emit('link-thesis')">
              <Icon name="link" :size="11" /> 关联资源<span v-if="thesisCardCount"> {{ thesisCardCount }}</span>
            </button>
            <button type="button" class="cur-ns-btn" @click="emit('open-thesis')">
              <Icon name="filetext" :size="11" /> 编辑论点
            </button>
          </div>
        </template>
        <template v-else>
          <button type="button" class="cur-ns-empty" @click="emit('create-thesis')">
            <span class="cur-ns-badge"><Icon name="landmark" :size="11" /> L1 中心论点</span>
            <b>确立本策展台的核心判断</b>
            <small>从一句可被反驳的结论出发，再把论据长成树 ›</small>
          </button>
        </template>
      </section>

      <!-- Zone 2: 策展单源账本 2×2 Bento -->
      <section class="cur-ledger-wrap" aria-label="策展单源账本">
        <div class="cur-section-head">
          <span>策展单源账本</span>
          <span class="cur-section-sub">点击下钻明细</span>
        </div>
        <div class="cur-ledger-grid" role="group" aria-label="策展统计指标">
          <button type="button" class="cur-ledger-cell" title="查看论证分支与来源分布" @click="emit('open-drill', 'source')">
            <div class="cur-lc-top">
              <span class="cur-lc-tag">L2–4</span>
              <span>论证节点</span>
            </div>
            <div class="cur-lc-val">{{ nodeCount }}</div>
          </button>
          <button type="button" class="cur-ledger-cell" title="查看已挂资源卡与 AI 赋能占比" @click="emit('open-drill', 'total')">
            <div class="cur-lc-top">
              <span class="cur-lc-tag">资源</span>
              <span>已挂资源卡</span>
            </div>
            <div class="cur-lc-val">
              <span>{{ totalCardCount }}</span>
              <small v-if="totalCardCount > 0 && typeof enrichedCardCount === 'number'" class="cur-lc-sub">
                ✦ {{ Math.round((enrichedCardCount / totalCardCount) * 100) }}%
              </small>
              <small v-else-if="mirroredCardCount" class="cur-lc-sub">镜 {{ mirroredCardCount }}</small>
            </div>
          </button>
          <button type="button" class="cur-ledger-cell" :title="assetKindBreakdown ? `佐证附件：${assetKindBreakdown}` : '查看佐证附件明细'" @click="emit('open-drill', 'assets')">
            <div class="cur-lc-top">
              <span class="cur-lc-tag">佐证</span>
              <span>附件</span>
            </div>
            <div class="cur-lc-val">
              <span>{{ attachmentCount }}</span>
              <small v-if="assetKindBreakdown" class="cur-lc-sub">{{ assetKindBreakdown.split(' · ')[0] }}</small>
            </div>
          </button>
          <button type="button" class="cur-ledger-cell" title="本台专属论证卡：新建 / 查看 / 删除" @click="emit('open-arguments')">
            <div class="cur-lc-top">
              <span class="cur-lc-tag">要点</span>
              <span>论证卡</span>
            </div>
            <div class="cur-lc-val">{{ argCardCount }}</div>
          </button>
        </div>
      </section>

      <!-- Zone 3: L1–L4 实时论证大纲树 -->
      <section class="cur-outline-wrap" aria-label="L1 至 L4 论证大纲">
        <div class="cur-section-head">
          <span>L1–L4 论证大纲</span>
          <button
            v-if="outlineRows.length"
            type="button"
            class="cur-outline-toggle"
            @click="toggleAllOutlineFold"
          >
            {{ allFolded ? '展开全部' : '折叠子级' }}
          </button>
        </div>

        <div class="cur-outline-card">
          <button
            type="button"
            class="cur-outline-row is-root"
            :class="{ active: selectedId === 'root' }"
            @click="emit('select-node', 'root')"
          >
            <span class="cur-ol-lv lv-1">L1</span>
            <span class="cur-ol-name" :title="thesis?.title || '中心论点'">{{ thesis?.title || '未确立中心论点' }}</span>
            <span v-if="thesisCardCount" class="cur-ol-count">{{ thesisCardCount }}</span>
          </button>

          <div v-if="!outlineRows.length" class="cur-outline-empty">
            暂无分支 · 选中 L1 按 Tab 创建首个二级分支
          </div>

          <div v-else class="cur-outline-list">
            <div
              v-for="row in outlineRows"
              :key="row.id"
              class="cur-outline-row"
              :class="{ active: selectedId === row.id, matched: row.matched }"
              :style="{ '--ol-depth': row.depth }"
              role="button"
              tabindex="0"
              @click="emit('select-node', row.id)"
              @keydown.enter.prevent="emit('select-node', row.id)"
              @keydown.space.prevent="emit('select-node', row.id)"
            >
              <button
                v-if="row.hasChildren"
                type="button"
                class="cur-ol-chevron"
                :class="{ collapsed: !!collapsedNodes[row.id] }"
                :aria-expanded="!collapsedNodes[row.id]"
                title="展开/收起子分支"
                @click.stop="toggleNodeFold(row.id)"
              >
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M4.5 6.5L8 10l3.5-3.5" />
                </svg>
              </button>
              <span v-else class="cur-ol-dot" aria-hidden="true" />
              <span class="cur-ol-lv" :class="`lv-${row.level}`">L{{ row.level }}</span>
              <span class="cur-ol-name" :title="row.name">{{ row.name }}</span>
              <span v-if="row.topicCount > 0" class="cur-ol-legacy-dot" :title="`含 ${row.topicCount} 条历史选题说明（只读保全）`" aria-hidden="true" />
              <span v-if="row.resourceCount > 0" class="cur-ol-count" :title="`${row.resourceCount} 张关联资源卡`">
                {{ row.resourceCount }}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Zone 4: 底部哨兵与台数据卡 -->
    <footer class="cur-rail-footer">
      <button
        v-if="archivedHintCount > 0"
        type="button"
        class="cur-archived-pill"
        title="点击前往 资源盘点 · 生命周期 查看或恢复"
        @click="emit('open-lifecycle')"
      >
        <Icon name="package" :size="12" />
        <span>另有 {{ archivedHintCount }} 张归档卡未显示</span>
      </button>

      <div class="cur-sentinel-card">
        <button type="button" class="cur-sentinel-status" title="查看最近更新流水" @click="emit('open-drill', 'recent')">
          <i class="cur-sentinel-dot" aria-hidden="true" />
          <span>更新于 <b>{{ lastUpdateText }}</b></span>
        </button>

        <div class="cur-sentinel-actions">
          <button
            type="button"
            class="cur-sf-btn"
            :class="{ active: importMenuOpen }"
            title="导入、导出或清理本策展台数据"
            aria-haspopup="menu"
            :aria-expanded="importMenuOpen"
            @click.stop="emit('toggle-import-menu', $event)"
          >
            <Icon name="database" :size="11" /> 台数据 ▾
          </button>
          <button
            type="button"
            class="cur-sf-btn"
            :title="`查看画布操作记录（${historyCount} 条）`"
            @click="emit('open-history')"
          >
            <Icon name="clock" :size="11" /> 记录
          </button>
          <button
            type="button"
            class="cur-sf-btn"
            :disabled="!openableCount"
            :title="openableCount ? `打开本台全部 ${openableCount} 个资源原始链接` : '本台暂无可打开的资源链接'"
            @click="emit('open-all-resources')"
          >
            <Icon name="external" :size="11" /> {{ openableCount ? `全开 ${openableCount}` : '全开' }}
          </button>
        </div>
      </div>
    </footer>
  </aside>
</template>

<style scoped src="./CurationCommandRail.css"></style>
