<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Icon from '@/shared/components/Icon.vue'
import { showToast } from '@/shared/components/toast'
import { useAppStore } from '../../stores/app'
import type { ResourceCard, ResourceFolder } from '@/shared/models'
import {
  mirrorResourceOf,
  resourceFolderMirrorsOf,
  resourceFoldersOf,
  toggleResourceFolderPinned,
} from '@/shared/storage/resourceFolders'
import ResourceFolderDrawer from './ResourceFolderDrawer.vue'
import ResourceFolderDetailModal from './ResourceFolderDetailModal.vue'
import PoolCardsPanel from './PoolCardsPanel.vue'
import Drawer from '@/shared/components/Drawer.vue'

const store = useAppStore()
const foldersOpen = ref(false)
const focusedFolderId = ref('')
const detailOpen = ref(false)
const detailKind = ref<'folder'>('folder')
const detailFolderId = ref('')
const detailTitle = ref('')
const allOpen = ref(false)
const route = useRoute()

/** V4.7：/deck/resource 旧深链统一落到一级资源页签，并自动展开「全部资源卡」抽屉；
 *  带 hl 的检索定位也让 PoolCardsPanel 在抽屉里接手高亮。 */
watch(() => route.query, (query) => {
  if (query.all === '1' || typeof query.hl === 'string') allOpen.value = true
}, { immediate: true })

onDeactivated(() => {
  allOpen.value = false
  detailOpen.value = false
  foldersOpen.value = false
})

const folders = computed<ResourceFolder[]>(() => store.data ? resourceFoldersOf(store.data) : [])

interface FolderModule {
  folder: ResourceFolder
  count: number
  preview: ResourceCard[]
}

/** V4.15.3：合并常用夹列表，置顶常用夹自动排在最前并高亮，不再在无置顶时渲染占空间的空虚线框 */
const orderedModules = computed<FolderModule[]>(() => {
  const data = store.data
  if (!data) return []
  const list = folders.value.map(folder => {
    const mirrors = resourceFolderMirrorsOf(data, folder.id)
    const cards = mirrors
      .map(mirror => mirrorResourceOf(mirror, data.resources))
      .filter((card): card is ResourceCard => !!card)
    return {
      folder,
      count: mirrors.length,
      preview: cards.slice(0, 2),
    }
  })
  return list.sort((a, b) => Number(b.folder.pinned === true) - Number(a.folder.pinned === true))
})

const pinnedCount = computed(() => orderedModules.value.filter(m => m.folder.pinned === true).length)

function openFolders(folderId = ''): void {
  focusedFolderId.value = folderId
  foldersOpen.value = true
}

function openFolderDetail(folder: ResourceFolder): void {
  detailKind.value = 'folder'
  detailFolderId.value = folder.id
  detailTitle.value = folder.name
  detailOpen.value = true
}

function manageDetail(): void {
  detailOpen.value = false
  openFolders(detailFolderId.value)
}

function togglePinned(folder: ResourceFolder): void {
  if (!store.data) return
  const result = toggleResourceFolderPinned(store.data, folder.id)
  if (!result.ok) {
    showToast(result.message)
    return
  }
  store.persist()
  showToast(result.message)
}

function openAll(): void {
  allOpen.value = true
}
defineExpose({ openAll, openFolders })
</script>

<template>
  <div class="home-resource-folders">
    <div class="hrf-bar">
      <div class="hrf-bar-title">
        <Icon name="folder" :size="14" />
        <b>常用夹</b>
        <span class="hrf-bar-count">{{ orderedModules.length }}</span>
        <span v-if="pinnedCount" class="hrf-bar-sub">{{ pinnedCount }} 个置顶 · 只存镜像，源卡仍在资源池</span>
        <span v-else class="hrf-bar-sub">按场景归组镜像 · 点图钉可置顶到最前</span>
      </div>
      <div class="hrf-bar-actions">
        <button type="button" class="hrf-act-btn" @click="openFolders()">管理</button>
        <button type="button" class="hrf-act-btn is-primary" @click="openFolders()">
          <Icon name="plus" :size="12" /> 新建常用夹
        </button>
      </div>
    </div>

    <div v-if="orderedModules.length" class="hrf-grid">
      <article
        v-for="item in orderedModules"
        :key="item.folder.id"
        class="hrf-folder"
        :class="{ 'is-pinned': item.folder.pinned === true }"
      >
        <button
          class="hrf-folder-main"
          type="button"
          :title="`${item.folder.name} · ${item.count} 张资源镜像`"
          @click="openFolderDetail(item.folder)"
        >
          <span class="hrf-icon"><Icon name="folder" :size="16" /></span>
          <span class="hrf-copy">
            <span class="hrf-name-row">
              <b>{{ item.folder.name }}</b>
              <em>{{ item.count }}</em>
            </span>
            <small>{{ item.preview.length ? `${item.preview[0].title}${item.count > 1 ? ` 等 ${item.count} 张` : ''}` : '空常用夹 · 点击整理' }}</small>
          </span>
          <Icon name="arrowright" :size="12" class="hrf-arrow" />
        </button>
        <button
          class="hrf-pin-toggle"
          type="button"
          :class="{ on: item.folder.pinned === true }"
          :aria-pressed="item.folder.pinned === true"
          :title="item.folder.pinned ? '取消置顶' : '置顶到最前'"
          @click.stop="togglePinned(item.folder)"
        >
          <Icon name="pin" :size="12" />
        </button>
      </article>
    </div>

    <button v-else class="hrf-empty" type="button" @click="openFolders()">
      <span class="hrf-empty-ico"><Icon name="folder" :size="15" /></span>
      <span class="hrf-empty-copy">
        <b>还没有常用夹</b>
        <small>按主题或工作流归组高频资源卡镜像，置顶后始终排在最前。</small>
      </span>
      <span class="hrf-empty-cta">＋ 新建常用夹</span>
    </button>

    <ResourceFolderDrawer
      :open="foldersOpen"
      :initial-folder-id="focusedFolderId"
      @close="foldersOpen = false"
    />
    <ResourceFolderDetailModal
      :open="detailOpen"
      :title="detailTitle"
      :kind="detailKind"
      :folder-id="detailFolderId"
      @close="detailOpen = false"
      @manage="manageDetail"
    />
    <Drawer :open="allOpen" width="960px" title="全部资源卡" icon="layers" @close="allOpen = false">
      <PoolCardsPanel hide-folder-entry />
    </Drawer>
  </div>
</template>

<style scoped>
.home-resource-folders {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
}

.hrf-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.hrf-bar-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--text-2);
}
.hrf-bar-title b {
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
}
.hrf-bar-count {
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--surface-3);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.hrf-bar-sub {
  color: var(--text-3);
  font-size: var(--fs-micro);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hrf-bar-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.hrf-act-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-micro);
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast), color var(--dur-fast);
}
.hrf-act-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}
.hrf-act-btn.is-primary {
  border-color: color-mix(in srgb, var(--accent) 34%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
}
.hrf-act-btn.is-primary:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
}
.hrf-act-btn:focus-visible,
.hrf-folder-main:focus-visible,
.hrf-pin-toggle:focus-visible,
.hrf-empty:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.hrf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 9px;
}

.hrf-folder {
  position: relative;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  transition: border-color var(--dur-fast), background var(--dur-fast), box-shadow var(--dur-fast), transform var(--dur-fast);
}
.hrf-folder:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
@media (prefers-reduced-motion: reduce) {
  .hrf-folder:hover { transform: none; }
}
.hrf-folder.is-pinned {
  border-color: color-mix(in srgb, var(--accent) 34%, var(--border));
  border-left: 3px solid var(--accent);
  background: color-mix(in srgb, var(--accent-light) 32%, var(--surface));
}

.hrf-folder-main {
  display: grid;
  width: 100%;
  min-height: 58px;
  grid-template-columns: 32px minmax(0, 1fr);
  align-items: center;
  gap: 9px;
  padding: 9px 32px 9px 10px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.hrf-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--border);
  color: var(--accent-ink);
}
.hrf-folder.is-pinned .hrf-icon {
  background: var(--accent-light);
  border-color: color-mix(in srgb, var(--accent) 26%, transparent);
}
.hrf-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}
.hrf-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.hrf-name-row b {
  overflow: hidden;
  color: var(--text);
  font-size: var(--fs-sub);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hrf-name-row em {
  flex: none;
  display: inline-grid;
  min-width: 18px;
  height: 16px;
  place-items: center;
  padding: 0 5px;
  border-radius: var(--radius-full);
  background: var(--surface-3);
  color: var(--text-3);
  font-size: var(--fs-micro);
  font-style: normal;
  font-variant-numeric: tabular-nums;
}
.hrf-copy small {
  overflow: hidden;
  color: var(--text-3);
  font-size: var(--fs-micro);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hrf-pin-toggle {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  opacity: .42;
  cursor: pointer;
  transition: opacity var(--dur-fast), background var(--dur-fast), color var(--dur-fast), border-color var(--dur-fast);
}
.hrf-folder:hover .hrf-pin-toggle,
.hrf-pin-toggle:focus-visible,
.hrf-pin-toggle.on {
  opacity: 1;
}
.hrf-pin-toggle:hover {
  border-color: var(--border);
  background: var(--surface);
  color: var(--accent-ink);
}
.hrf-pin-toggle.on {
  background: var(--accent-light);
  border-color: color-mix(in srgb, var(--accent) 28%, transparent);
  color: var(--accent-ink);
}
.hrf-arrow {
  position: absolute;
  right: 10px;
  bottom: 9px;
  color: var(--text-4);
  opacity: 0;
  transition: opacity var(--dur-fast), transform var(--dur-fast);
}
.hrf-folder:hover .hrf-arrow {
  opacity: 1;
  transform: translateX(2px);
}

.hrf-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 11px 14px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--text-3);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast);
}
.hrf-empty:hover {
  border-color: var(--accent);
  background: var(--accent-light);
}
.hrf-empty-ico {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--accent-ink);
}
.hrf-empty-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}
.hrf-empty-copy b {
  font-size: var(--fs-caption);
  color: var(--text);
}
.hrf-empty-copy small {
  font-size: var(--fs-micro);
  color: var(--text-3);
}
.hrf-empty-cta {
  flex: none;
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  color: var(--accent-ink);
  font-size: var(--fs-micro);
  font-weight: 600;
}
</style>
