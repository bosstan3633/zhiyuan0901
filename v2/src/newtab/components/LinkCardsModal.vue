<script setup lang="ts">
/**
 * V5 策展台「关联资源卡到节点（镜像）」弹窗。
 * 彻底退役选题卡关联，升级为纯资源卡选择器：支持赋能态、高频复用、常用夹筛选，
 * 行内直出「有什么用」核心摘要，并保留 AI 语义召回能力。
 */
import Icon from '@/shared/components/Icon.vue'
import Modal from '@/shared/components/Modal.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import type { LinkCardFilter, LinkCardRow, LinkFolderOption } from '@/newtab/composables/usePyramid'

defineProps<{
  open: boolean
  catName: string
  picked?: Set<string>
  q: string
  filter: LinkCardFilter
  folderId: string
  folders: LinkFolderOption[]
  list: LinkCardRow[]
  aiBusy: boolean
  aiOn: boolean
  aiHits: Record<string, { why: string; weak: boolean }>
  aiFed: { scanned: number; total: number }
  aiTook: number
  aiScope: string
  aiNote: string
}>()

const emit = defineEmits<{
  close: []
  'update:q': [v: string]
  'update:filter': [v: LinkCardFilter]
  'update:folderId': [v: string]
  'toggle-pick': [id: string]
  confirm: []
  'ai-run': []
}>()
</script>

<template>
  <Modal :open="open" :title="'关联资源卡到「' + catName + '」'" width="580px" @close="emit('close')">
    <div class="lc-toolbar">
      <div class="lc-filter" role="group" aria-label="资源卡筛选条件">
        <button v-for="item in [
          { key: 'all', label: '全部资源' },
          { key: 'enriched', label: '已 AI 赋能' },
          { key: 'frequent', label: '高频复用' },
          { key: 'pending', label: '待赋能' },
        ]" :key="item.key" type="button" :class="{ on: filter === item.key }"
          @click="emit('update:filter', item.key as LinkCardFilter)">{{ item.label }}</button>
      </div>
      <select
        v-if="folders.length"
        class="lc-folder-select"
        aria-label="按常用夹筛选"
        :value="folderId"
        @change="emit('update:folderId', ($event.target as HTMLSelectElement).value)"
      >
        <option value="">全部常用夹</option>
        <option v-for="f in folders" :key="f.id" :value="f.id">{{ f.name }}（{{ f.count }}）</option>
      </select>
    </div>

    <div class="lc-search">
      <span><Icon name="search" :size="13"/></span>
      <input :value="q" placeholder="搜索资源标题、有什么用、标签或链接…"
        @input="emit('update:q', ($event.target as HTMLInputElement).value)" />
      <button type="button" class="lc-ai-btn" :class="{ busy: aiBusy, on: aiOn }"
        :title="aiBusy ? '点击取消本次 AI 检索（不写任何数据）' : 'AI 读懂你这句话，从资源库里按相关度挑一批顶到最前（只读不改数据）'"
        @click="emit('ai-run')">
        <AiEntryButton variant="inline" :spin="aiBusy" :label="aiBusy ? '检索中…' : 'AI 检索'" />
      </button>
    </div>

    <div v-if="aiOn || aiBusy" class="lc-ai-fed">
      <span v-if="aiBusy"><Icon name="bot" :size="13"/> 检索中…</span>
      <span v-else><Icon name="bot" :size="13"/> 挑出 {{ Object.keys(aiHits).length }} 条 · 投料 {{ aiFed.scanned }}/{{ aiFed.total }} 张 · {{ aiTook }}ms</span>
      <span v-if="aiScope" class="lc-ai-scope"><Icon name="target" :size="13"/> 范围 {{ aiScope }}</span>
      <span v-if="aiNote" class="lc-ai-note">「{{ aiNote }}」</span>
    </div>

    <div class="lc-list">
      <label v-for="c in list" :key="c.card.id" class="lc-item" :class="{ picked: picked?.has(c.card.id), mirrored: c.linked }">
        <input v-if="!c.linked" class="lc-check" type="checkbox" :checked="picked?.has(c.card.id)" @change="emit('toggle-pick', c.card.id)" />
        <span v-else class="lc-badge">已在本节点</span>
        <div class="lc-body">
          <div class="lc-head-row">
            <span class="lc-title"><Icon v-if="c.card.pinned" name="pin" :size="12"/> {{ c.card.title }}</span>
            <span class="lc-enrich-pill" :class="{ done: c.enriched }">{{ c.enriched ? '✦ 已赋能' : '待赋能' }}</span>
            <span v-if="(c.card.callCount || 0) > 0" class="lc-calls">调用 {{ c.card.callCount }}</span>
            <span v-if="aiHits[c.card.id]" class="lc-ai-tag" :class="{ weak: aiHits[c.card.id].weak }"
              :title="(aiHits[c.card.id].weak ? '低置信命中，建议自行核对' : 'AI 语义命中') + (aiHits[c.card.id].why ? '：' + aiHits[c.card.id].why : '')">
              <Icon name="sparkle" :size="10"/>{{ aiHits[c.card.id].weak ? '低置信' : '命中' }}
            </span>
          </div>
          <div class="lc-summary" :title="c.card.usageScenario || c.card.description || c.card.link || ''">
            {{ c.card.usageScenario || c.card.description || c.card.link || '暂无用途说明' }}
          </div>
        </div>
      </label>
      <div v-if="!list.length" class="lc-empty">当前筛选下没有可关联的资源卡</div>
    </div>

    <div class="lc-scope-hint">同一资源卡可分别挂到本台的不同节点，按镜像规则同步展示。解绑不会删除资源库中的源卡。</div>

    <template #footer>
      <div class="lc-foot">
        <button class="lc-btn" @click="emit('close')">取消</button>
        <button class="lc-btn primary" @click="emit('confirm')">
          <Icon name="link" :size="13"/> 关联所选资源卡<span v-if="picked?.size">（{{ picked.size }}）</span>
        </button>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.lc-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.lc-filter { display: inline-flex; gap: 3px; padding: 3px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface-2); }
.lc-filter button { min-height: 28px; padding: 3px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--text-3); font-family: inherit; font-size: var(--fs-caption); cursor: pointer; transition: all var(--dur-fast); }
.lc-filter button:hover { color: var(--text); }
.lc-filter button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); font-weight: 600; }
.lc-folder-select { min-height: 32px; max-width: 170px; padding: 0 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface-2); color: var(--text-2); font-family: inherit; font-size: var(--fs-caption); outline: none; cursor: pointer; }
.lc-folder-select:focus-visible { border-color: var(--accent); outline: var(--focus-ring); outline-offset: 1px; }
.lc-search { display: flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface-2); margin-bottom: 10px; }
.lc-search input { border: none; outline: none; background: transparent; font-size: var(--fs-sub); flex: 1; color: var(--text); }
.lc-list { max-height: 340px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.lc-item { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border: 1px solid transparent; border-radius: 8px; cursor: pointer; transition: background var(--dur-fast), border-color var(--dur-fast); }
.lc-item:hover { background: var(--surface-2); border-color: var(--border); }
.lc-item.picked { background: var(--accent-light); border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); }
.lc-item.mirrored { opacity: .58; cursor: default; }
.lc-check { margin-top: 3px; flex-shrink: 0; }
.lc-badge { font-size: var(--fs-tiny); color: var(--text-3); background: var(--surface-3); padding: 1px 7px; border-radius: 99px; flex-shrink: 0; margin-top: 1px; }
.lc-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.lc-head-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.lc-title { flex: 1; min-width: 0; font-size: var(--fs-sub); font-weight: 500; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lc-enrich-pill { flex-shrink: 0; padding: 1px 6px; border-radius: 99px; background: var(--surface-3); color: var(--text-3); font-size: var(--fs-micro); }
.lc-enrich-pill.done { background: color-mix(in srgb, var(--accent) 12%, var(--surface)); color: var(--accent-ink); font-weight: 600; }
.lc-calls { flex-shrink: 0; font-size: var(--fs-micro); color: var(--text-4); }
.lc-summary { font-size: var(--fs-caption); color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; }
.lc-scope-hint { margin-top: 8px; padding: 6px 9px; border-radius: 6px; background: var(--surface-2); color: var(--text-4); font-size: var(--fs-tiny); line-height: 1.5; }
.lc-empty { text-align: center; padding: 26px; font-size: var(--fs-sub); color: var(--text-4); }
.lc-ai-btn { flex-shrink: 0; display: inline-flex; align-items: center; padding: 3px 9px; border-radius: var(--radius-xs);
  border: 1px solid var(--border-strong); background: var(--surface); color: var(--text-2);
  font-size: var(--fs-caption); font-family: inherit; cursor: pointer; transition: all var(--dur); }
.lc-ai-btn:hover { color: var(--text); border-color: var(--border-strong); background: var(--surface-3); }
.lc-ai-btn.on { color: var(--accent-ink); border-color: var(--accent); background: var(--accent-light); }
.lc-ai-btn.busy { opacity: var(--opacity-disabled); }
.lc-ai-fed { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; margin: -2px 0 8px;
  padding: 5px 9px; border-radius: var(--radius-xs); background: var(--surface-2); border: 1px solid var(--border);
  font-size: var(--fs-caption); color: var(--text-4); }
.lc-ai-scope { color: var(--text-3); }
.lc-ai-note { color: var(--text-3); }
.lc-ai-tag { flex-shrink: 0; font-size: var(--fs-tiny); padding: 1px 6px; border-radius: var(--radius-xs);
  background: var(--accent-light); color: var(--accent-ink); font-weight: 600; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 3px; }
.lc-ai-tag.weak { background: var(--warning-bg-soft); color: var(--warning); }
.lc-foot { display: flex; gap: var(--sp-2); }
.lc-btn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 5px; padding: 8px;
  border-radius: 8px; font-size: var(--fs-sub); cursor: pointer; border: 1px solid var(--border);
  background: var(--surface); color: var(--text-2); transition: all var(--dur); font-family: inherit; }
.lc-btn:hover { border-color: var(--accent); color: var(--accent); }
.lc-btn.primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.lc-btn.primary:hover { background: var(--accent-hover); }
</style>
