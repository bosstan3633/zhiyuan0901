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
/* 调度台由 KeepAlive 缓存，切到方向台/策展台时组件只失活不卸载；
   抽屉又 Teleport 到 body，若不在这里收口会把遮罩与高层抽屉一路带到下一模块。 */
onDeactivated(() => {
  allOpen.value = false
  detailOpen.value = false
  foldersOpen.value = false
})

const folders = computed<ResourceFolder[]>(() => store.data ? resourceFoldersOf(store.data) : [])
const pinnedFolders = computed<ResourceFolder[]>(() => folders.value.filter(folder => folder.pinned === true))

interface FolderModule {
  folder: ResourceFolder
  count: number
  preview: ResourceCard[]
}

const folderModules = computed<FolderModule[]>(() => {
  const data = store.data
  if (!data) return []
  return folders.value.map(folder => {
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
})
const pinnedModules = computed(() => {
  const pinnedIds = new Set(pinnedFolders.value.map(folder => folder.id))
  return folderModules.value.filter(item => pinnedIds.has(item.folder.id))
})
const regularModules = computed(() => folderModules.value.filter(item => item.folder.pinned !== true))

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

/** V4.7.1：资源页「查看全部」由宿主经 ref 调用，直接展开全部资源卡抽屉。 */
function openAll(): void {
  allOpen.value = true
}
defineExpose({ openAll })
</script>

<template>
  <div class="home-resource-folders">
    <section class="hrf-section hrf-pinned" aria-labelledby="hrfPinnedTitle">
      <div class="hrf-section-head">
        <div class="hrf-section-title"><b id="hrfPinnedTitle">顶置</b><span>常用夹置顶后固定在这里</span></div>
        <div class="hrf-section-actions"><button type="button" @click="openFolders()">管理</button></div>
      </div>
      <div v-if="pinnedModules.length" class="hrf-grid hrf-pinned-grid">
        <article
          v-for="item in pinnedModules"
          :key="item.folder.id"
          class="hrf-folder hrf-custom-folder is-pinned"
        >
          <button
            class="hrf-folder-main"
            type="button"
            :title="`${item.folder.name} · ${item.count} 张资源镜像`"
            @click="openFolderDetail(item.folder)"
          >
            <span class="hrf-icon"><Icon name="folder" :size="17" /></span>
            <span class="hrf-copy">
              <b>{{ item.folder.name }} <em>{{ item.count }}</em></b>
              <small>{{ item.preview.length ? `${item.preview[0].title}${item.count > 1 ? ` 等 ${item.count} 张` : ''}` : '这个常用夹还是空的' }}</small>
            </span>
            <Icon name="arrowright" :size="13" class="hrf-arrow" />
          </button>
          <button
            class="hrf-pin-toggle"
            type="button"
            :class="{ on: item.folder.pinned }"
            :aria-pressed="item.folder.pinned === true"
            :title="item.folder.pinned ? '取消置顶' : '置顶'"
            @click.stop="togglePinned(item.folder)"
          >
            <Icon name="pin" :size="12" />
          </button>
        </article>
      </div>
      <button v-else class="hrf-pin-empty" type="button" @click="openFolders()">
        <Icon name="pin" :size="13" />
        <span>还没有置顶常用夹。在常用夹管理中置顶后，会固定在这里。</span>
        <b>管理常用夹</b>
      </button>
    </section>

    <section class="hrf-section hrf-custom" aria-labelledby="hrfCustomTitle">
      <div class="hrf-section-head">
        <div class="hrf-section-title"><b id="hrfCustomTitle">我的常用夹</b><span>只存镜像 · 源卡仍在资源池</span></div>
        <div class="hrf-section-actions">
          <button type="button" @click="openFolders()">管理</button>
          <button class="is-primary" type="button" @click="openFolders()">＋ 新建常用夹</button>
        </div>
      </div>
      <div v-if="regularModules.length" class="hrf-grid">
        <article
          v-for="item in regularModules"
          :key="item.folder.id"
          class="hrf-folder hrf-custom-folder"
        >
          <button
            class="hrf-folder-main"
            type="button"
            :title="`${item.folder.name} · ${item.count} 张资源镜像`"
            @click="openFolderDetail(item.folder)"
          >
            <span class="hrf-icon"><Icon name="folder" :size="17" /></span>
            <span class="hrf-copy">
              <b>{{ item.folder.name }} <em>{{ item.count }}</em></b>
              <small>{{ item.preview.length ? `${item.preview[0].title}${item.count > 1 ? ` 等 ${item.count} 张` : ''}` : '这个常用夹还是空的' }}</small>
            </span>
            <Icon name="arrowright" :size="13" class="hrf-arrow" />
          </button>
          <button
            class="hrf-pin-toggle"
            type="button"
            :class="{ on: item.folder.pinned }"
            :aria-pressed="item.folder.pinned === true"
            :title="item.folder.pinned ? '取消置顶' : '置顶'"
            @click.stop="togglePinned(item.folder)"
          >
            <Icon name="pin" :size="12" />
          </button>
        </article>
      </div>
      <div v-else class="hrf-empty">
        <span class="hrf-empty-ico"><Icon name="folder" :size="16" /></span>
        <div>
          <b>{{ folders.length ? '常用夹都已置顶' : '还没有自建常用夹' }}</b>
          <small>{{ folders.length ? '已置顶的常用夹都在上方，取消置顶后会回到这里。' : '新建后可按场景归组资源镜像，置顶后会出现在上方。' }}</small>
        </div>
        <button type="button" @click="openFolders()">新建常用夹</button>
      </div>
    </section>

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
.home-resource-folders { display: flex; min-width: 0; flex-direction: column; gap: 9px; }
.hrf-section { display: flex; min-width: 0; flex-direction: column; gap: 6px; }
.hrf-section-head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.hrf-section-title { display: flex; min-width: 0; align-items: baseline; flex-direction: row; gap: 6px; }
.hrf-section-title b { flex: none; color: var(--text-2); font-size: var(--fs-caption); }
.hrf-section-title span { overflow: hidden; color: var(--text-3); font-size: var(--fs-micro); text-overflow: ellipsis; white-space: nowrap; }
.hrf-section-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.hrf-section-actions button, .hrf-empty button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 28px; padding: 3px 8px; border: 1px solid transparent; border-radius: var(--radius-xs); background: transparent; color: var(--text-2); font: inherit; font-size: var(--fs-micro); font-weight: 600; cursor: pointer; }
.hrf-section-actions button:hover, .hrf-empty button:hover { background: var(--work-surface-subtle); color: var(--accent-ink); }
.hrf-section-actions button:focus-visible, .hrf-empty button:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.hrf-section-actions .is-primary { border-color: color-mix(in srgb, var(--accent) 32%, var(--work-border)); background: var(--accent-light); color: var(--accent-ink); }
.hrf-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.hrf-pin-empty { display: flex; align-items: center; gap: 7px; width: 100%; min-height: 36px; padding: 6px 9px; border: 1px dashed var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-subtle); color: var(--text-3); font: inherit; font-size: var(--fs-micro); text-align: left; cursor: pointer; }
.hrf-pin-empty > span { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hrf-pin-empty b { flex: none; color: var(--accent-ink); font-size: var(--fs-micro); }
.hrf-pin-empty:hover { border-color: var(--accent); color: var(--text-2); }
.hrf-pin-empty:focus-visible { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); color: var(--text-2); }
.hrf-folder { position: relative; min-width: 0; min-height: 54px; border: 1px solid var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-panel); transition: border-color var(--dur), background var(--dur), transform var(--dur); }
.hrf-folder:hover { border-color: var(--work-border-strong); background: var(--work-surface-subtle); transform: translateY(-1px); }
@media (prefers-reduced-motion: reduce) {
  .hrf-folder:hover { transform: none; }
}
.hrf-folder.is-pinned { border-color: color-mix(in srgb, var(--accent) 26%, var(--border)); }
.hrf-folder-main { display: grid; width: 100%; min-height: 52px; grid-template-columns: 28px minmax(0, 1fr); align-items: center; gap: 7px; padding: 7px 30px 7px 9px; border: 0; border-radius: inherit; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.hrf-folder-main:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.hrf-pin-toggle { position: absolute; top: 5px; right: 5px; display: grid; width: 24px; height: 24px; place-items: center; padding: 0; border: 1px solid transparent; border-radius: var(--radius-xs); background: transparent; color: var(--text-3); opacity: .55; cursor: pointer; }
.hrf-pin-toggle:hover { border-color: var(--work-border); background: var(--work-surface-panel); color: var(--accent-ink); opacity: 1; }
.hrf-pin-toggle:focus-visible { outline: none; box-shadow: var(--focus-ring); border-color: var(--accent); background: var(--work-surface-panel); color: var(--accent-ink); opacity: 1; }
.hrf-pin-toggle.on { background: var(--accent-light); color: var(--accent-ink); opacity: 1; }
.hrf-folder.is-pinned .hrf-pin-toggle { border-color: color-mix(in srgb, var(--accent) 24%, transparent); }
.hrf-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 7px; background: var(--surface-3); color: var(--accent-ink); }
.hrf-copy { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
.hrf-copy b { overflow: hidden; color: var(--text); font-size: var(--fs-caption); text-overflow: ellipsis; white-space: nowrap; }
.hrf-copy b em { display: inline-grid; min-width: 16px; height: 16px; place-items: center; margin-left: 3px; padding: 0 4px; border-radius: 99px; background: var(--surface-3); color: var(--text-3); font-size: var(--fs-tiny); font-style: normal; vertical-align: 1px; }
.hrf-copy small { overflow: hidden; color: var(--text-3); font-size: var(--fs-tiny); line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.hrf-empty { display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-2) 10px; border: 1px dashed var(--work-border); border-radius: var(--work-card-radius); background: var(--work-surface-subtle); color: var(--text-3); font-size: var(--fs-micro); }
.hrf-empty > div { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px; }
.hrf-empty b { color: var(--text-2); font-size: var(--fs-caption); }
.hrf-empty-ico { display: grid; place-items: center; width: 26px; height: 26px; flex-shrink: 0; border-radius: 7px; background: var(--work-surface-panel); color: var(--text-3); }
.hrf-arrow { position: absolute; right: 9px; bottom: 9px; color: var(--text-3); }
@media (max-width: 1200px) {
  .hrf-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .hrf-grid { grid-template-columns: minmax(0, 1fr); }
  .hrf-section-head { align-items: center; }
}
</style>
