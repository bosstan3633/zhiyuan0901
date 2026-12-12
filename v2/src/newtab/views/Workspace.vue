<template>
  <div
    v-if="workspace"
    class="curation-layout"
    :class="{ 'rail-collapsed': railCollapsed, 'is-resizing': railDragging }"
    :style="railStyle"
  >
    <!-- R06 左侧策展指挥栏（对齐方向台 / 调度台双栏命令台架构） -->
    <CurationCommandRail
      :collapsed="railCollapsed"
      :resizing="railDragging"
      :ws-icon="workspace.icon || ''"
      :ws-name="wsDisplayNameOf(workspace)"
      :ws-desc="wsHeadDescOwn"
      :ws-info-menu-open="wsInfoMenuOpen"
      :thesis="thesisCard"
      :thesis-card-count="thesisLinkedCards.length"
      :nodes="wsCats"
      :selected-id="mind.selectedId.value"
      :cards-by-cat="mind.cardsByCat.value"
      :search-query="debouncedQuery"
      :node-count="mind.nodeCount.value"
      :total-card-count="metrics.total"
      :enriched-card-count="boardEnrichedCount"
      :mirrored-card-count="metrics.mirrored"
      :attachment-count="metrics.attachmentCount"
      :asset-kind-breakdown="assetKindBreakdown"
      :arg-card-count="argCardsOfWs.length"
      :last-update-text="lastUpdateText"
      :archived-hint-count="archivedHintCount"
      :openable-count="curationOpenableCards.length"
      :history-count="history.historyEntries.value.length"
      :import-menu-open="importMenuOpen"
      @collapse="toggleRailCollapsed"
      @toggle-ws-info="toggleWsInfoMenu"
      @rename-ws="onRenameWorkspace"
      @edit-ws-desc="onEditWorkspaceDesc"
      @pick-ws-icon="onPickWorkspaceIcon"
      @open-thesis="openThesisCard"
      @create-thesis="openThesisCreate"
      @link-thesis="openThesisLink"
      @open-drill="openDrill"
      @open-arguments="openNewArgument"
      @select-node="onRailSelectNode"
      @toggle-import-menu="toggleImportMenu"
      @open-history="historyLogOpen = true"
      @open-all-resources="openAllCurationResources"
      @open-lifecycle="router.push('/profile?lens=lifecycle')"
    />

    <!-- 拖拽调宽手柄 -->
    <RailResizer
      v-if="!railCollapsed"
      class="cur-rail-resizer"
      :value="railWidth"
      :min="railMinWidth"
      :max="railMaxWidth"
      :dragging="railDragging"
      label="调整策展指挥栏宽度"
      @start="startRailDrag"
      @reset="resetRailWidth"
      @keydown="onRailKeydown"
    />

    <!-- R06 右侧策展画布舞台 -->
    <section class="cur-stage-main" aria-label="策展画布舞台">
      <!-- 50px 顶部舞台控制条 -->
      <header class="cur-stage-bar">
        <div class="cur-stage-left">
          <button
            v-if="railCollapsed"
            type="button"
            class="cur-expand-btn"
            title="展开策展指挥栏"
            aria-label="展开策展指挥栏"
            @click="toggleRailCollapsed"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="2" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" />
              <path d="M9.2 6.2L11 8l-1.8 1.8" />
            </svg>
          </button>

          <div class="cur-stage-search">
            <span class="cur-search-icon"><Icon name="search" :size="13" /></span>
            <input
              type="text"
              v-model="searchQuery"
              placeholder="检索节点与资源卡…"
              aria-label="检索论证节点与资源卡"
              title="全台检索：匹配节点标题与说明，以及节点下资源卡的标题、描述、标签与来源"
            />
            <span v-if="debouncedQuery.trim()" class="cur-search-hits">{{ searchMatchCount }} 处</span>
            <button
              v-if="searchQuery"
              type="button"
              class="cur-search-clear"
              title="清空检索"
              aria-label="清空检索"
              @click="searchQuery = ''"
            >×</button>
          </div>

          <div class="cur-stage-sel" :class="{ muted: mind.selectedId.value === 'root' }" aria-live="polite">
            <span class="cur-sel-lv">L{{ mind.selectedLevel.value }}</span>
            <span class="cur-sel-name" :title="mind.selectedLabel.value">{{ mind.selectedLabel.value }}</span>
          </div>
        </div>

        <div class="cur-layout-seg" role="group" aria-label="切换画布布局">
          <button
            type="button"
            :class="{ on: mind.layout.value === 'pyramid' }"
            title="金字塔：向下展开，适合阅读与演示"
            @click="mind.setLayout('pyramid')"
          >
            <Icon name="layers" :size="12" /> 金字塔
          </button>
          <button
            type="button"
            :class="{ on: mind.layout.value === 'tree' }"
            title="树状：向右展开，适合密集整理"
            @click="mind.setLayout('tree')"
          >
            <Icon name="branch" :size="12" /> 树状
          </button>
        </div>

        <div class="cur-stage-right">
          <div class="cur-stage-history" role="group" aria-label="撤销与重做">
            <button
              type="button"
              class="cur-bar-icon"
              :disabled="!history.canUndo.value"
              :title="history.canUndo.value ? `撤销：${history.undoLabel.value}` : '没有可撤销的操作'"
              aria-label="撤销"
              @click="history.undo"
            >
              <Icon name="arrowleft" :size="12" />
            </button>
            <button
              type="button"
              class="cur-bar-icon"
              :disabled="!history.canRedo.value"
              :title="history.canRedo.value ? `重做：${history.redoLabel.value}` : '没有可重做的操作'"
              aria-label="重做"
              @click="history.redo"
            >
              <Icon name="arrowright" :size="12" />
            </button>
          </div>

          <button
            type="button"
            class="cur-bar-btn"
            :class="{ on: mindMapRef?.helpOpen }"
            title="画布快捷键"
            @click="mindMapRef?.toggleHelp()"
          >
            <Icon name="question" :size="12" /> <span class="cur-bar-label">快捷键</span>
          </button>

          <button
            type="button"
            class="cur-bar-btn"
            :aria-pressed="mind.fullscreen.value"
            :title="mind.fullscreen.value ? '退出全屏（Esc）' : '全屏编辑策展画布'"
            @click="mindMapRef?.toggleFullscreen()"
          >
            <Icon name="fullscreen" :size="12" /> <span class="cur-bar-label">{{ mind.fullscreen.value ? '退出全屏' : '全屏' }}</span>
          </button>

          <button
            v-if="boardPendingCount > 0 || boardEnrichBusy"
            type="button"
            class="cur-bar-btn cur-enrich-cta"
            :class="{ on: boardEnrichBusy }"
            :title="boardEnrichBusy ? '点击停止本台 AI 批量赋能' : '免人工审核，AI 自动补全本台待处理资源的「它是什么」「有什么用」与标签'"
            @click="onEnrichBoardPending"
          >
            <Icon name="sparkle" :size="12" />
            <span>{{ boardEnrichBusy ? `赋能中 ${boardEnrichProgress.done}/${boardEnrichProgress.total}` : `赋能待处理 (${boardPendingCount})` }}</span>
          </button>

          <button
            type="button"
            class="cur-share-cta"
            title="分享为高清长图或自包含 HTML"
            @click="shareOpen = true"
          >
            <Icon name="share" :size="12" /> 分享成果
          </button>
        </div>
      </header>

      <!-- 策展画布主体（金字塔 / 树状共享同一份 Category 树） -->
      <CurationMindMap
        ref="mindMapRef"
        class="curation-workspace"
        :hide-bar="true"
        :layout="mind.layout.value"
        :thesis="thesisCard"
        :nodes="wsCats"
        :roots="mind.rootCats.value"
        :selected-id="mind.selectedId.value"
        :selected-label="mind.selectedLabel.value"
        :selected-level="mind.selectedLevel.value"
        :selected-card-count="mind.selectedCards.value.length"
        :node-count="mind.nodeCount.value"
        :linked-resource-count="mind.linkedResourceCount.value"
        :edit-request-id="mind.editRequestId.value"
        :edit-request-seq="mind.editRequestSeq.value"
        :cards-by-cat="mind.cardsByCat.value"
        :topics="d.topics"
        :topic-statuses="d.topicStatuses"
        :thesis-cards="mind.thesisCards.value"
        :search-query="debouncedQuery"
        :keyboard-drag-source="mind.keyboardDragSource.value"
        :keyboard-drag-target="mind.keyboardDragTarget.value"
        :reveal-id="mind.revealId.value"
        :keyboard-drag-hint="mind.keyboardDragHint.value"
        :fullscreen="mind.fullscreen.value"
        :fullscreen-fallback="mind.fullscreenFallback.value"
        :can-undo="history.canUndo.value"
        :can-redo="history.canRedo.value"
        :undo-label="history.undoLabel.value"
        :redo-label="history.redoLabel.value"
        :history-entries="history.historyEntries.value"
        :current-history-id="history.currentHistoryId.value"
        :enriching-node-id="enrichingNodeId"
        :enrich-busy="boardEnrichBusy"
        :remote-downloader="downloadNodeAsset"
        @update:layout="mind.setLayout"
        @select="mind.selectNode"
        @create-child="onMindCreateChild"
        @create-sibling="onMindCreateSibling"
        @cut="mind.cutNode"
        @paste="onMindPaste"
        @rename="onMindRename"
        @update-description="onMindDescription"
        @reorder-sibling="onMindReorder"
        @link-resource="openLinkCards"
        @unlink-resource="onUnlinkResource"
        @enrich-node="onEnrichNode"
        @open-resource="onCardClick"
        @open-resource-link="openResourceLink"
        @open-resource-context="openResCtx"
        @open-topic="onOpenCurationTopic"
        @unlink-topic="onUnlinkCurationTopic"
        @open-node-assets="openNodeAssets"
        @drop-node-asset-files="ingestAssetFiles"
        @preview-node-asset="(id, asset) => openNodeAssetPreview(asset, id)"
        @remove-node-asset="removeNodeAsset"
        @open-thesis="openThesisCard"
        @link-thesis="openThesisLink"
        @unlink-thesis="onUnlinkThesis"
        @open-create-thesis="openThesisCreate"
        @move="onMindMove"
        @keyboard-drag-start="mind.startKeyboardDrag"
        @keyboard-drag-target="mind.moveKeyboardTarget"
        @keyboard-drag-confirm="onMindConfirmKeyboardMove"
        @keyboard-drag-cancel="mind.cancelKeyboardDrag"
        @remove-node="onMindRemove"
        @update:fullscreen="mind.setFullscreenState($event.on, $event.fallback)"
        @undo="history.undo"
        @redo="history.redo"
        @open-history="historyLogOpen = true"
      />
    </section>

    <Teleport to="body">
      <div v-if="importMenuOpen" class="cur-import-popover cur-import-portal" :style="importMenuStyle"
        role="menu" aria-label="策展台数据操作" data-a11y-container @click.stop>
        <button type="button" class="cur-import-item" role="menuitem" autofocus @click="openImport">
          <span class="cur-import-item-icon"><Icon name="download" :size="14"/></span>
          <span><b>导入 JSON 备份</b><small>恢复旧版策展台数据包</small></span>
        </button>
        <button type="button" class="cur-import-item" role="menuitem" @click="importShareHtmlFromMenu">
          <span class="cur-import-item-icon"><Icon name="download" :size="14"/></span>
          <span><b>导入成果 HTML</b><small>从知源分享产物恢复</small></span>
        </button>
        <button type="button" class="cur-import-item" role="menuitem" @click="importPyramidTemplateFromMenu">
          <span class="cur-import-item-icon"><Icon name="filetext" :size="14"/></span>
          <span><b>导入模板</b><small>中心论点 + 论证分支一次生成</small></span>
        </button>
        <div class="cur-import-divider" role="separator"></div>
        <button type="button" class="cur-import-item" role="menuitem" @click="closeImportMenu(); exportWorkspace()">
          <span class="cur-import-item-icon"><Icon name="package" :size="14"/></span>
          <span><b>导出 JSON 备份</b><small>保存本台当前完整数据</small></span>
        </button>
        <button type="button" class="cur-import-item" role="menuitem" @click="closeImportMenu(); cleanAllMirrors()">
          <span class="cur-import-item-icon"><Icon name="broom" :size="14"/></span>
          <span><b>清理本台镜像卡</b><small>只移除投射，资源卡池源卡保留</small></span>
        </button>
      </div>
    </Teleport>

    <!-- 图标编辑浮层 -->
    <Teleport to="body">
      <div v-if="iconPickOpen" class="icon-pick-mask" @click="iconPickOpen = false" />
      <div v-if="iconPickOpen" class="icon-pick" data-a11y-container :style="{ left: iconPickPos.left + 'px', top: iconPickPos.top + 'px' }" @click.stop>
        <div class="ip-title"><Icon name="palette" :size="13"/> 策展台图标</div>
        <div class="ip-grid">
          <span v-for="e in WS_ICONS" :key="e" class="ip-cell" v-pressable :class="{ on: workspace.icon === e }" @click="setWsIcon(e)">{{ e }}</span>
        </div>
        <div class="ip-custom">
          <input v-model="iconCustom" class="ip-input" maxlength="4" placeholder="自定义 emoji" @keydown.enter.prevent="setWsIcon(iconCustom.trim())">
          <button class="ip-btn" @click="setWsIcon(iconCustom.trim())">使用</button>
        </div>
        <div class="ip-foot">
          <button class="ip-btn ghost" @click="setWsIcon('')"><Icon name="trash" :size="13"/> 删除图标</button>
          <button class="ip-btn ghost" @click="iconPickOpen = false">关闭</button>
        </div>
      </div>
    </Teleport>

    <!-- 金字塔 Markdown 模板导入弹窗 -->
    <ImportTemplateModal
      :open="pyramidImportOpen"
      mode="pyramid"
      :target-name="workspace?.name || ''"
      :has-thesis="!!thesisCard"
      @close="pyramidImportOpen = false"
      @confirm="confirmPyramidImport"
    />

    <!-- 下钻抽屉 -->
    <CurationDrillDrawer :open="drillOpen" :mode="drillMode" :cat-rows="drillCatRows" :native-cards="drillNative" :mirror-cards="drillMirror" :card-rows="drillCardRows" :asset-rows="metrics.attachmentItems" :recent-rows="drillRecent"
      :card-exists="cardExistsGlobally" :referenced-asset-ids="referencedAssetIds"
      @close="drillOpen=false" @jump-cat="onDrillJumpCat" @open-card="onDrillOpenCard" @locate="onDrillLocate"
      @locate-asset="onDrillLocateAsset" @cleanup-asset="onDrillCleanupAsset" @cleanup-orphans="onDrillCleanupOrphans" />

    <CurationHistoryDrawer :open="historyLogOpen" :entries="history.historyEntries.value"
      :current-id="history.currentHistoryId.value"
      @close="historyLogOpen = false" @rollback="onHistoryRollback" />

    <CurationThesisDrawer :open="thesisOpen" :card="thesisCard" :nodes="wsCats" :ws-id="workspaceId" :ws-name="wsDisplayName"
      :root-count="mind.rootBranchCount.value" :resource-count="mind.linkedResourceCount.value"
      :attachment-count="metrics.attachmentCount"
      @close="thesisOpen = false" @save="saveThesisCard" @open-create="openThesisCreate"
    />

    <CurationShareDrawer :open="shareOpen" :workspace-name="wsDisplayName" :thesis="thesisCard"
      :nodes="wsCats" :cards="shareCards" @close="shareOpen = false" />

    <CurationNodeAssetDrawer :open="assetDrawerOpen" :node-id="assetDrawerNodeId"
      :node-name="assetDrawerNodeName" :level="assetDrawerLevel" :assets="assetDrawerAssets"
      :owner-id="assetDrawerOwnerId"
      :remote-downloader="downloadNodeAsset"
      @close="assetDrawerOpen = false"
      @update:assets="saveNodeAssets(assetDrawerNodeId, $event)"
      @retry-asset="retryNodeAsset" />

    <CurationAssetPreviewModal :open="nodeAssetPreviewOpen" :asset="nodeAssetPreview" :assets="nodeAssetPreviewAssets"
      :remote-downloader="downloadNodeAsset" @close="nodeAssetPreviewOpen = false" />

    <!-- 资源卡详情抽屉（单击打开）
         R168：改 `v-if` 点开才挂——常驻 168 节点（含分类下拉 88 个 `<option>`）是每次进台面的固定成本。
         V3.7.0（R179）：分类控件整体退役（池语义——归属由标签与投射表达），R169-老账① 随宿主消失结清；
         CatPicker 组件本体保留（shared/components/CatPicker.vue），随 R2 管理面再议。
         R169-老账③：自绘 `.drawer` 容器退役，改走共享 Drawer.vue 壳（Teleport + Esc + 遮罩 + 进出场
         + reduced-motion 全部单源），两代抽屉容器合并为一代；width=520px 与 bodyClass（镜像只读态）
         经壳的 props 传入。页脚按钮类 .dr-footer-btn 因 Workspace 各弹窗仍在复用而保留（见交付说明）。 -->
    <Drawer :open="drawerOpen" width="520px" :body-class="drawerReadonly ? 'dr-readonly' : undefined" @close="closeDrawer">
      <!-- R167（OPPO 质感 · 与 App 级资源抽屉同一套件）：
           ① 主标题进抽屉头（kicker 说归属 + 就地可编辑，回车=保存／镜像只读卡=定位源卡），
              正文不再重复一份标题框；② AI 入口从标题行降到正文首行「一行两格」，
              与 R166 任务卡三入口同语言（镜像卡不给入口）。
           字段区已抽至共享 ResourceEditForm（第卅九轮 #61），两宿主同源单份。 -->
      <template #title>
        <DetailTitle :model-value="editingResource.title" kicker="资源卡 · 策展台镜像"
          :readonly="drawerReadonly" placeholder="资源卡标题..."
          @update:model-value="editingResource.title = $event"
          @enter="drawerReadonly ? locateMirrorSourceCard() : saveResource()" />
      </template>
      <!-- 第卅九轮 #61 / R106（F4）：镜像卡只读——表单禁交互（pointer-events），footer 换「定位回资源台编辑」 -->
      <div v-if="drawerReadonly" class="dr-readonly-banner">
        <Icon name="satellite" :size="13"/> 镜像卡为引用（只读）——编辑请到资源卡池；<span class="dr-ro-link" v-pressable @click="locateMirrorSourceCard">定位到源卡 ›</span>
      </div>
      <ResourceAiStrip v-if="!drawerReadonly" :card="editingResource" :on-adopted="syncEditingFromStore" />
      <ResourceEditForm
        ref="resFormRef"
        :model="editingResource"
        height-key="ws-note"
        @save="saveResource"
      >
        <!-- 链接动作贴对象：打开/复制不再放页脚 -->
        <template v-if="!drawerReadonly" #link-actions>
          <button class="ds-ib" title="打开链接" @click="openResourceLink(editingResource)"><Icon name="external" :size="13"/></button>
          <button class="ds-ib" title="复制链接" @click="copyLink">⧉</button>
        </template>
      </ResourceEditForm>
      <template #footer>
        <template v-if="drawerReadonly">
          <button class="dr-footer-btn" @click="openResourceLink(editingResource)"><Icon name="external" :size="13"/> 打开链接</button>
          <button class="dr-footer-btn primary" @click="locateMirrorSourceCard"><Icon name="mappin" :size="13"/> 定位到源卡</button>
        </template>
        <!-- R165-A：页脚收敛两钮——删除（二次确认）+ 保存（Ctrl+↩） -->
        <template v-else>
          <ArmDeleteButton @confirm="deleteCurrentResource" />
          <button class="dr-footer-btn primary" @click="saveResource"><Icon name="check" :size="13"/> 保存<span class="dr-kbd">Ctrl+<Icon name="arrowleft" :size="13"/></span></button>
        </template>
      </template>
    </Drawer>

    <!-- R73-S2（R16 收敛）：导入弹窗改为 **mode-aware**
         · hub（资源台）→ 书签 HTML 导入 + 本地文件导入（自 CurationCenter 迁入）
         · 策展台 → 只收策展数据包 JSON -->
    <!-- V4.7.9（T4）：手写 .modal-overlay 统一收口到共享 Modal.vue 壳（Esc 分层 + 焦点陷阱 + 全屏宿主同源） -->
    <Modal :open="importModalOpen" title="导入策展台数据包" width="min(520px, 92vw)" @close="importModalOpen = false">
      <template #title><Icon name="download" :size="14"/> 导入策展台数据包</template>
      <div class="modal-option" v-pressable @click="boardImportInput?.click()">
        <span class="mo-icon"><Icon name="puzzle" :size="13"/></span>
        <div>
          <div class="mo-name">导入策展台数据包（JSON）</div>
          <div class="mo-desc">选择本台「<Icon name="database" :size="13"/> 台数据 → 导出 JSON 备份」生成的文件：论点分类树 + 论证节点卡 + 镜像投射按 ID 并集合并，现有数据不受影响</div>
        </div>
      </div>
    </Modal>
    <input ref="boardImportInput" type="file" accept=".json,application/json" class="file-hidden" @change="handleBoardImport" />

    <LinkCardsModal
      :open="!!linkCardsModal" :cat-name="linkCardsModal?.catName || ''" :picked="linkCardsModal?.picked"
      :q="linkCardsQ" :filter="linkCardsFilter" :folder-id="linkCardsFolderId" :folders="linkFolderOptions" :list="linkShowList"
      :ai-busy="linkAiBusy" :ai-on="linkAiOn" :ai-hits="linkAiHits" :ai-fed="linkAiFed" :ai-took="linkAiTook"
      :ai-scope="linkAiScope" :ai-note="linkAiNote"
      @update:q="linkCardsQ = $event" @update:filter="linkCardsFilter = $event" @update:folder-id="linkCardsFolderId = $event" @toggle-pick="toggleLinkPick"
      @confirm="onConfirmLinkCards" @close="linkCardsModal = null" @ai-run="linkAiRun" />

    <!-- V5 历史选题说明只读保全弹窗（原选题模块已退役，无损保留历史文字与附件） -->
    <Modal :open="!!legacyTopicModal" :title="legacyTopicModal?.title || '历史选题说明'" width="min(520px, 92vw)" @close="legacyTopicModal = null">
      <div v-if="legacyTopicModal" class="legacy-topic-body">
        <div class="legacy-topic-banner">
          <Icon name="package" :size="13" />
          <span>历史选题数据已无损保全为只读说明，不再新建或跳转旧选题模块。</span>
        </div>
        <div v-if="legacyTopicModal.description" class="legacy-topic-text">{{ legacyTopicModal.description }}</div>
        <div v-else class="legacy-topic-empty">该历史选题未填写文字说明。</div>
        <div v-if="legacyTopicModal.tags?.length" class="legacy-topic-tags">
          <span v-for="tag in legacyTopicModal.tags" :key="tag" class="legacy-topic-tag">#{{ tag }}</span>
        </div>
        <div v-if="legacyTopicModal.assets?.length" class="legacy-topic-assets">
          <div class="legacy-topic-assets-title">保全附件（{{ legacyTopicModal.assets.length }}）</div>
          <div class="legacy-topic-asset-list">
            <button
              v-for="asset in legacyTopicModal.assets"
              :key="asset.id"
              type="button"
              class="legacy-topic-asset-btn"
              @click="openNodeAssetPreview(asset, legacyTopicModal.id)"
            >
              <Icon name="paperclip" :size="12" />
              <span>{{ asset.name }}</span>
            </button>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="modal-footer-row">
          <button class="dr-footer-btn primary" @click="legacyTopicModal = null">关闭</button>
        </div>
      </template>
    </Modal>

    <Modal :open="mirrorOpen" :title="`镜像「${mirrorTarget?.title.slice(0, 20) || ''}…」到策展台`" width="min(460px, 92vw)" @close="mirrorOpen = false">
      <template #title><Icon name="satellite" :size="14"/> 镜像「{{ mirrorTarget?.title.slice(0, 20) }}…」到策展台</template>
      <div class="dr-section">
        <div class="dr-label">目标策展台</div>
        <select class="dr-category-select" v-model="mirrorWsId">
          <option v-for="w in mirrorBoards" :key="w.id" :value="w.id">{{ w.icon }} {{ w.name }}</option>
        </select>
        <div class="dr-hint">引用投射——源卡仍留在资源卡池，投错了在目标台「移出镜像」即可。</div>
      </div>
      <template #footer>
        <div class="modal-footer-row">
          <button class="dr-footer-btn" @click="mirrorOpen = false">取消</button>
          <button class="dr-footer-btn primary" :disabled="!mirrorWsId" @click="confirmMirrorToBoard"><Icon name="check" :size="13"/> 确认镜像</button>
        </div>
      </template>
    </Modal>

    <!-- V4.9.3：论证卡（第五类卡片对象）的新建 / 列表 / 删除面。
         此前 openNewArgument 早就导出却模板零消费 —— 用户既建不出来、也看不见。 -->
    <Modal :open="argOpen" title="本台论证卡" width="min(520px, 92vw)" @close="argOpen = false">
      <template #title><Icon name="brain" :size="14"/> 本台论证卡（{{ argCardsOfWs.length }}）</template>
      <div class="arg-section">
        <div class="arg-label">新建论证要点</div>
        <input class="ds-in arg-field" type="text" v-model="argDraft.title"
          placeholder="论证要点标题（必填）" aria-label="论证要点标题">
        <textarea class="ds-in arg-field arg-content" rows="3" v-model="argDraft.content"
          placeholder="展开说明（可选）" aria-label="论证要点说明"></textarea>
        <div class="arg-hint">论证卡只服务本策展台的叙事：不进四卡池、不计入资源统计，删除进回收站可还原。</div>
      </div>
      <div v-if="argCardsOfWs.length" class="arg-section">
        <div class="arg-label">已有论证卡</div>
        <ul class="arg-list">
          <li v-for="a in argCardsOfWs" :key="a.id">
            <div class="arg-main">
              <b>{{ a.title }}</b>
              <p v-if="a.content">{{ a.content }}</p>
            </div>
            <button class="arg-del" type="button" title="移入回收站（可还原）" @click="deleteArgument(a)">删除</button>
          </li>
        </ul>
      </div>
      <template #footer>
        <div class="modal-footer-row">
          <button class="dr-footer-btn" @click="argOpen = false">关闭</button>
          <button class="dr-footer-btn primary" :disabled="!argDraft.title.trim()" @click="saveArgument"><Icon name="plus" :size="13"/> 新建论证卡</button>
        </div>
      </template>
    </Modal>

    <Modal :open="!!shareImportPending" title="导入策展成果 HTML" width="min(480px, 92vw)" @close="closeShareHtmlImport">
      <template #title><Icon name="upload" :size="14"/> 导入策展成果 HTML</template>
      <template v-if="shareImportPending">
        <div>
          <div class="mb-label">成果名称</div>
          <div class="share-import-name">{{ shareImportPending.snapshot.thesis.title }}</div>
          <div class="dr-hint">{{ shareImportPending.filename }} · {{ shareImportPending.nodeCount }} 个论证节点 · {{ shareImportPending.cardCount }} 张资源卡</div>
        </div>
        <div class="share-import-mode">
          <div class="mb-label">导入方式</div>
          <div class="share-import-option" v-pressable @click="importShareAsNew">
            <span class="mo-icon"><Icon name="folderopen" :size="13"/></span>
            <span><b>新建一个策展台</b><small>保留成果的 L1–L4 结构，并切换到新台。</small></span>
          </div>
          <div class="share-import-option" v-pressable @click="importShareAsMerge">
            <span class="mo-icon"><Icon name="branch" :size="13"/></span>
            <span><b>合并到当前策展台</b><small>同路径同标题的节点更新，不同则追加；重名自动加序号。</small></span>
          </div>
        </div>
        <div v-if="shareImportError" class="share-import-error">{{ shareImportError }}</div>
      </template>
      <template #footer>
        <div class="modal-footer-row">
          <button class="dr-footer-btn" @click="closeShareHtmlImport">取消</button>
        </div>
      </template>
    </Modal>
    <input ref="shareImportInput" type="file" accept=".html,.htm,text/html" class="file-hidden" @change="handleShareHtmlFile" />

    <Modal :open="inputModal.open" :title="inputModal.title" width="min(440px, 92vw)" @close="inputModal.open = false">
      <template #title><Icon name="edit" :size="14"/> {{ inputModal.title }}</template>
      <input type="text" class="ws-modal-input" v-model="inputModal.value" placeholder="输入内容…"
        @keydown.enter.prevent="confirmInputModal" />
      <template #footer>
        <div class="modal-footer-row">
          <button class="dr-footer-btn" @click="inputModal.open = false">取消</button>
          <button class="dr-footer-btn primary" @click="confirmInputModal"><Icon name="check" :size="13"/> 保存</button>
        </div>
      </template>
    </Modal>

    <!-- B5：右键菜单（R62 接线：组件此前已导入但未渲染，卡片/镜像菜单自此生效） -->
    <ContextMenu :state="resCtx" :items="resCtxItems" @close="resCtx.open = false" />

    <!-- R80（R14）：图片附件卡预览——双击 `zy-asset://` 图片卡就地弹窗（此前会落到「文档附件不存在」误报） -->
    <AssetPreview :open="previewOpen" :url="previewUrl" :name="previewName" @close="closePreview" />

    <!-- V3.7.0（R179）：📡/📤 镜像推送弹窗随资源台退役（推送入口与弹窗一并移除；
         池卡入库走节点「🔗 关联资源卡」/ 投射，参考侧「移出镜像 · 定位源卡」保留） -->

  </div>
  <div v-else class="ws-empty">策展台不存在</div>
</template>
<script setup lang="ts">
// R65-F7：KeepAlive 缓存实例名（App.vue router-view include）
defineOptions({ name: 'WorkspaceView' })
import Icon from '@/shared/components/Icon.vue'
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/newtab/stores/app'
import { useCompass } from '@/newtab/stores/compass'
import { recordWorkspaceOpen } from '@/shared/storage/stats'
import { showToast } from '@/shared/components/toast'
import AssetPreview from '@/shared/components/AssetPreview.vue'; import ArmDeleteButton from '@/shared/components/ArmDeleteButton.vue'; import DetailTitle from '@/newtab/components/DetailTitle.vue'; import ResourceAiStrip from '@/newtab/components/ResourceAiStrip.vue'
import ContextMenu from '@/shared/components/ContextMenu.vue'; import ResourceEditForm from '@/newtab/components/ResourceEditForm.vue'; import ImportTemplateModal from '@/newtab/components/ImportTemplateModal.vue'
// R161-④：关联资源卡（镜像）弹窗整体抽出（宿主回到 ≤1500 行验收线 + 换 R161 新壳 Modal.vue）
import LinkCardsModal from '@/newtab/components/LinkCardsModal.vue'
import CurationDrillDrawer from '@/newtab/components/CurationDrillDrawer.vue'
import type { DrillCatRow, DrillCardRow } from '@/newtab/components/CurationDrillDrawer.vue'
import CurationMindMap from '@/newtab/components/curation/CurationMindMap.vue'
import CurationCommandRail from '@/newtab/components/curation/CurationCommandRail.vue'
import CurationThesisDrawer from '@/newtab/components/curation/CurationThesisDrawer.vue'
import CurationShareDrawer from '@/newtab/components/curation/CurationShareDrawer.vue'
import CurationNodeAssetDrawer from '@/newtab/components/curation/CurationNodeAssetDrawer.vue'
import CurationAssetPreviewModal from '@/newtab/components/curation/CurationAssetPreviewModal.vue'
import CurationHistoryDrawer from '@/newtab/components/curation/CurationHistoryDrawer.vue'
// R169-老账③：两代抽屉容器合并——资源详情抽屉改走共享壳；V4.7.9 T4：策展台弹窗统一收口到共享 Modal.vue
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import { useConfirm } from '@/shared/components/confirm'
import { buildCatIndex, buildBucketIndex } from '@/shared/utils/catIndex'
import { toOpenableUrl } from '@/shared/utils/link'
import { type AssetMeta, type ResourceCard, type TopicCard, type Category } from '@/shared/models'
import { uid } from '@/shared/utils'
import { isResourceEnriched, runAutoEnrichQueue } from '@/shared/ai/resourceAutoEnrich'
import { getAssetBlob, putAsset, deleteAsset } from '@/shared/storage/assets'
import { ASSET_KIND_MB, guessAssetKind } from '@/shared/utils/assetKind'
import { deleteCurationAsset, downloadCurationAsset, retryPendingCurationAssetDeletes, retryPendingCurationAssets, uploadCurationAsset } from '@/shared/cloud/sync'
import { boardCardsOf, isMirrorView, curationMetrics, setThesis } from '@/shared/storage/hub'
import { useCurationDrill } from '@/newtab/composables/useCurationDrill'
import { useWorkspaceMirror } from '@/newtab/composables/useWorkspaceMirror'
import { useResourceOpen } from '@/newtab/composables/useResourceOpen'
import { useResourceDrawer } from '@/newtab/composables/useResourceDrawer'
import { useWorkspaceImport } from '@/newtab/composables/useWorkspaceImport'
import { useCurationShareImport } from '@/newtab/composables/useCurationShareImport'
import { usePyramid } from '@/newtab/composables/usePyramid'
import { useCurationMindMap } from '@/newtab/composables/useCurationMindMap'
import { useCurationCanvasHistory } from '@/newtab/composables/useCurationCanvasHistory'
import { useWsMeta } from '@/newtab/composables/useWsMeta'
import { useWsAssetHygiene } from '@/newtab/composables/useWsAssetHygiene'
import { useResizableRail } from '@/newtab/composables/useResizableRail'
import { useRailToggleShortcut } from '@/newtab/composables/useRailToggleShortcut'
// R113-N2：LifecyclePanel / useLifecycle 移除——入口收敛到 设置→总览（GlobalSettings）
// R115：视图/侧栏/打开/抽屉/拖拽/金字塔六域拆入 composables（04-59 技术债第三批）；实现原位迁出、零行为变更。

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const d = computed(() => store.data!)
/** R166 T7：资源侧反查行点击=去那个任务的归属项目页（只读跳转，不改任何数据；解绑只在任务侧） */
/** R113-N5：浮层动态宿主——真全屏时 Teleport 目标指向全屏元素（否则挂 body 的浮层不可见） */
/** R82（R4）：取项目扁平表（任务的项目名展示）——与方向台共用 useCompass 的口径 */
const { allProjects } = useCompass()

/**
 * R112 性能（P0）：路由离开 /workspace 时**保持最后一个台 id**。
 * 原实现直接取 `route.params.id`——切到调度台/方向台/设置页时它变为 undefined，
 * 而 workspaceId 是**几乎全部 computed 的根依赖**（allResources / metrics / catIdx /
 * resBucket / sidebarCats / resourceGroups / referencedAssetIds …），
 * 于是 KeepAlive 缓存中的本组件在**隐藏期间**仍被触发一次全量重算 + 重渲染，
 * 切回来再触发一次 —— 每次切台白做两遍，这是 M2a 切台耗时的主要构成。
 * 保持上一个 id 后：切走与切回均零重算；切到**另一个台**时照常重算（行为不变）。
 */
const lastWsId = ref('')
watch(() => route.params.id, (id) => { if (typeof id === 'string' && id) lastWsId.value = id }, { immediate: true })
const workspaceId = computed<string>(() => {
  const id = route.params.id
  return (typeof id === 'string' && id) ? id : lastWsId.value
})
const workspace = computed(() => d.value.workspaces.find(w => w.id === workspaceId.value))

// ===== 树工具域（R115：视图/侧栏/拖拽/金字塔四域共用的基础索引，留宿主）=====
const wsCats = computed(() => d.value.categories.filter(c => c.workspaceId === workspaceId.value && !c.deletedAt)) // R109（F12-b）：软删分类不入树
/**
 * R71 性能治理：分类树索引（一次 O(n) 建表 → 此后 O(1) 查表）。
 * 此前 childCatsOf / rootCats / descendantIds / familyIds 全是「每次调用都全表扫描」的实现，
 * 而它们被递归函数与模板表达式反复调用（侧栏单个节点就要 5 次 childCatsOf）——
 * 整棵树一次重渲染是 O(n²)，这正是切换视图/展开目录时卡顿的主因。
 */
const catIdx = computed(() => buildCatIndex(wsCats.value))
/** 卡片按分类分桶（O(1) 取「某分类的卡」，替代反复 filter 全量卡） */
const resBucket = computed(() => buildBucketIndex(allResources.value, (r) => r.categoryId || ''))
// ===== R62-1/2：策展台 5 指标 + 下钻 =====
// R112 性能：复用 allResources 已算好的 boardCardsOf 结果（此前 metrics 与 allResources
// 各算一遍 boardCardsOf ⇒ 每次切换/搜索对全部资源多做一次全量遍历 + 建 Map/Set）
const metrics = computed(() => curationMetrics(d.value, workspaceId.value, allResources.value))
/**
 * R84（W1）：页头描述——有台描述就用它，**为空则不占位**（原文验收要点）。
 * V3.7.0（R179）：资源台退役，「无描述回落定位语 + ? 教学气泡」两态随 hub 页头一并下线，
 * `wsHeadDescOwn` 成为唯一形态（策展台自写描述内联）。
 */
const wsHeadDescOwn = computed(() => (workspace.value?.desc || '').trim())
const thesisCard = computed<ResourceCard | null>(() => {
  const t = metrics.value.thesisId
  if (!t) return null
  return allResources.value.find(r => r.id === t) || null
})
const thesisOpen = ref(false)
const shareOpen = ref(false)
const historyLogOpen = ref(false)
const assetDrawerOpen = ref(false)
const assetDrawerNodeId = ref('root')
const nodeAssetPreviewOpen = ref(false)
const nodeAssetPreview = ref<AssetMeta | null>(null)
const nodeAssetPreviewOwnerId = ref('root')

const assetDrawerNode = computed<Category | null>(() =>
  assetDrawerNodeId.value === 'root' ? null : wsCats.value.find(c => c.id === assetDrawerNodeId.value) || null
)
const assetDrawerAssets = computed<AssetMeta[]>(() =>
  assetDrawerNodeId.value === 'root' ? (thesisCard.value?.assets || []) : (assetDrawerNode.value?.assets || [])
)
const assetDrawerOwnerId = computed(() =>
  assetDrawerNodeId.value === 'root' ? (thesisCard.value?.id || 'root') : assetDrawerNodeId.value
)
const assetDrawerNodeName = computed(() =>
  assetDrawerNodeId.value === 'root' ? (thesisCard.value?.title || '中心论点') : (assetDrawerNode.value?.name || '未命名分支')
)
const assetDrawerLevel = computed(() =>
  assetDrawerNodeId.value === 'root' ? 1 : (assetDrawerNode.value ? mind.nodeLevel(assetDrawerNode.value) : 2)
)
const nodeAssetPreviewAssets = computed<AssetMeta[]>(() => {
  const ownerId = nodeAssetPreviewOwnerId.value
  const owner = ownerId === 'root' ? thesisCard.value : wsCats.value.find(category => category.id === ownerId)
  return (owner?.assets || []).filter(asset => asset.kind === 'image')
})
const pendingAssetCleanup = new Map<string, AssetMeta>()
const ASSET_CLEANUP_DELAY_MS = 30_000
let pendingAssetCleanupTimer: ReturnType<typeof setTimeout> | null = null

function openNodeAssets(id: string): void {
  assetDrawerNodeId.value = id
  assetDrawerOpen.value = true
  mind.selectNode(id)
}

function openNodeAssetPreview(asset: AssetMeta, ownerId = 'root'): void {
  nodeAssetPreviewOwnerId.value = ownerId
  nodeAssetPreview.value = asset
  nodeAssetPreviewOpen.value = true
}

function removeNodeAsset(id: string, asset: AssetMeta): void {
  const owner = nodeAssetOwner(id)
  if (!owner) return
  saveNodeAssets(id, (owner.assets || []).filter(row => row.id !== asset.id))
}

function nodeAssetOwner(id: string): { assets?: AssetMeta[] } | null {
  if (id === 'root') return thesisCard.value
  return wsCats.value.find(c => c.id === id) || null
}

function nodeAssetOwnerId(id: string): string {
  return id === 'root' ? (thesisCard.value?.id || 'root') : id
}

async function openAllCurationResources(): Promise<void> {
  const cards = curationOpenableCards.value
  if (!cards.length) {
    showToast('本台还没有可打开的资源原始链接')
    return
  }
  if (cards.length > 15 && !(await useConfirm({
    title: '打开策展台全部资源',
    message: `即将打开 ${cards.length} 个资源原始链接，确认继续？\n无链接、失效附件和重复地址会被跳过。`,
    confirmText: '继续打开',
    danger: false,
  }))) return
  let opened = 0
  for (const card of cards) {
    if (openResourceLink(card)) opened++
  }
  if (store.persistHot) store.persistHot()
  const skipped = curationResourceCards.value.length - opened
  showToast(`已打开 ${opened} 个资源链接${skipped ? `，跳过 ${skipped} 张无链接 / 失效 / 重复地址` : ''}${opened > 1 ? '；若未全部出现，请允许弹出窗口' : ''}`)
}

function scheduleRemovedAssetCleanup(removed: AssetMeta[]): void {
  if (!removed.length) return
  for (const meta of removed) pendingAssetCleanup.set(meta.id, meta)
  armAssetCleanup()
}

function armAssetCleanup(): void {
  if (pendingAssetCleanupTimer) clearTimeout(pendingAssetCleanupTimer)
  pendingAssetCleanupTimer = setTimeout(() => {
    pendingAssetCleanupTimer = null
    cleanupPendingAssets()
  }, ASSET_CLEANUP_DELAY_MS)
}

function cleanupPendingAssets(): void {
  let retained = false
  for (const [id, meta] of [...pendingAssetCleanup.entries()]) {
    const stillUsed = d.value.categories.some(c => (c.assets || []).some(a => a.id === id))
      || [d.value.resources, d.value.tasks, d.value.curiosities, d.value.argCards || []]
        .some(list => list.some(c => (c.assets || []).some(a => a.id === id)))
      || history.hasAssetReference(id)
    if (stillUsed) {
      retained = true
      continue
    }
    pendingAssetCleanup.delete(id)
    void Promise.allSettled([deleteAsset(id), deleteCurationAsset(meta)])
  }
  if (retained && pendingAssetCleanup.size) armAssetCleanup()
}

async function queueAssetUpload(id: string, meta: AssetMeta): Promise<void> {
  const blob = await getAssetBlob(meta.id)
  if (!blob) {
    meta.uploadState = 'local'
    return
  }
  meta.uploadState = 'pending'
  await uploadCurationAsset(meta, blob, { workspaceId: workspaceId.value, nodeId: nodeAssetOwnerId(id) })
  store.persist()
}

async function retryNodeAsset(meta: AssetMeta): Promise<void> {
  const ownerId = thesisCard.value?.assets?.some(a => a.id === meta.id)
    ? 'root'
    : d.value.categories.find(c => (c.assets || []).some(a => a.id === meta.id))?.id
  if (!ownerId) { showToast('附件所属节点已不存在，请刷新后重试'); return }
  let blob = await getAssetBlob(meta.id)
  if (!blob && meta.storagePath) blob = await downloadCurationAsset(meta)
  if (!blob) { showToast('附件本体缺失，无法重试上传'); return }
  if (!(await getAssetBlob(meta.id))) await putAsset(meta.id, blob)
  meta.uploadState = 'pending'
  meta.lastError = undefined
  store.persist()
  const uploaded = await uploadCurationAsset(meta, blob, { workspaceId: workspaceId.value, nodeId: nodeAssetOwnerId(ownerId) })
  store.persist()
  showToast(uploaded.uploadState === 'synced'
    ? '附件已同步到云端'
    : uploaded.uploadState === 'local' ? '附件已保留在本机，开启附件云同步后可补传' : '附件重试上传失败，请稍后再试')
}

function saveNodeAssets(id: string, next: AssetMeta[]): void {
  const owner = nodeAssetOwner(id)
  if (!owner) return
  const before = owner.assets || []
  const beforeIds = new Set(before.map(a => a.id))
  const nextIds = new Set(next.map(a => a.id))
  const added = next.filter(a => !beforeIds.has(a.id))
  const removed = before.filter(a => !nextIds.has(a.id))
  if (!added.length && !removed.length) return
  const label = added.length && removed.length ? '替换节点附件' : added.length ? '添加节点附件' : '删除节点附件'
  history.record(label, () => {
    owner.assets = next
    store.persist()
  })
  for (const meta of added) {
    pendingAssetCleanup.delete(meta.id)
    void queueAssetUpload(id, meta)
  }
  // 历史仍可能回滚到附件存在态；本地 Blob 与云端对象都等所有历史快照不再引用后再清。
  scheduleRemovedAssetCleanup(removed)
}

async function downloadNodeAsset(meta: AssetMeta): Promise<Blob | null> {
  return await downloadCurationAsset(meta)
}

async function ingestAssetFiles(id: string, input: File[]): Promise<void> {
  const owner = nodeAssetOwner(id)
  if (!owner || !input.length) return
  const next = [...(owner.assets || [])]
  let imageQuota = 9 - next.filter(a => a.kind === 'image').length
  for (const file of input) {
    const kind = guessAssetKind(file.name, file.type)
    if (!kind) { showToast(`仅支持图片 / HTML / PDF：${file.name.slice(0, 24)}`); continue }
    if (file.size > ASSET_KIND_MB[kind] * 1024 * 1024) {
      showToast(`${file.name.slice(0, 24)} 超过 ${ASSET_KIND_MB[kind]}MB 上限`)
      continue
    }
    if (kind === 'image' && imageQuota <= 0) {
      showToast('图片数量已达上限 9 张')
      continue
    }
    if (kind === 'html' || kind === 'pdf') {
      const old = next.filter(a => a.kind === kind)
      if (old.length) {
        const ok = await useConfirm({
          title: `替换 ${kind.toUpperCase()} 附件`,
          message: '当前节点已有同类文件。继续会移除旧文件并上传新文件。',
          confirmText: '替换',
        })
        if (!ok) continue
        for (let i = next.length - 1; i >= 0; i -= 1) if (next[i].kind === kind) next.splice(i, 1)
      }
    }
    if (kind === 'image') imageQuota -= 1
    const assetId = uid('at')
    try { await putAsset(assetId, file) } catch { showToast(`附件写入失败：${file.name.slice(0, 24)}`); continue }
    next.push({
      id: assetId,
      kind,
      name: file.name,
      size: file.size,
      mime: file.type || (kind === 'image' ? 'image/png' : kind === 'pdf' ? 'application/pdf' : 'text/html'),
      createdAt: Date.now(),
      uploadState: 'pending',
    })
  }
  if (next.length) saveNodeAssets(id, next)
  if (next.length !== (owner.assets || []).length) assetDrawerOpen.value = true
}

let lastCanvasPasteAt = 0
let canvasPasteFallbackTimer: ReturnType<typeof setTimeout> | null = null

function inMindCanvas(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null
  return !!el?.closest('.mindmap-shell')
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null
  return !!el?.closest('input,textarea,select,[contenteditable="true"]')
}

function clipboardImageFiles(data: DataTransfer | null): File[] {
  const itemFiles = Array.from(data?.items || [])
    .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .map(item => item.getAsFile())
    .filter((file): file is File => !!file)
  if (itemFiles.length) return itemFiles
  return Array.from(data?.files || []).filter(file => file.type.startsWith('image/'))
}

function hasImageClipboardPayload(data: DataTransfer | null): boolean {
  return clipboardImageFiles(data).length > 0
    || Array.from(data?.items || []).some(item => item.type.startsWith('image/'))
}

async function readSystemClipboardImages(): Promise<File[]> {
  if (!navigator.clipboard?.read) return []
  try {
    const items = await navigator.clipboard.read()
    const files: File[] = []
    for (const item of items) {
      const imageType = item.types.find(type => type.startsWith('image/'))
      if (!imageType) continue
      const blob = await item.getType(imageType)
      files.push(new File([blob], `clipboard.${imageType.split('/')[1] || 'png'}`, {
        type: imageType,
        lastModified: Date.now(),
      }))
    }
    return files
  } catch {
    return []
  }
}

async function readHtmlDataImages(html: string): Promise<File[]> {
  if (!html || !/data:image\//i.test(html)) return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const files: File[] = []
  for (const image of Array.from(doc.images)) {
    if (!image.src.startsWith('data:image/')) continue
    try {
      const blob = await fetch(image.src).then(response => response.blob())
      if (!blob.type.startsWith('image/')) continue
      files.push(new File([blob], `clipboard.${blob.type.split('/')[1] || 'png'}`, {
        type: blob.type,
        lastModified: Date.now(),
      }))
    } catch { /* 单个剪贴板图片损坏不影响其余图片 */ }
  }
  return files
}

/** Ctrl/⌘+V 不能提前 preventDefault，否则浏览器不会派发携带图片文件的 paste 事件。
 *  这里只在存在“已剪切分支”时安排兜底；真正 paste 到达后会取消，图片始终优先。 */
function onCanvasPasteKeydown(event: KeyboardEvent): void {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'v') return
  if (!workspace.value || !inMindCanvas(event.target) || isTextEditingTarget(event.target)) return
  if (!mind.clipboardId.value) return
  if (canvasPasteFallbackTimer) clearTimeout(canvasPasteFallbackTimer)
  const startedAt = Date.now()
  canvasPasteFallbackTimer = setTimeout(() => {
    canvasPasteFallbackTimer = null
    if (lastCanvasPasteAt >= startedAt) return
    onMindPaste(mind.selectedId.value || 'root')
  }, 180)
}

async function ingestClipboardImages(files: File[]): Promise<void> {
  const now = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  const extOf = (type: string) => type === 'image/jpeg' ? 'jpg' : type === 'image/gif' ? 'gif' : type === 'image/webp' ? 'webp' : 'png'
  const named = files.map((file, index) => new File(
    [file],
    `粘贴图片_${stamp}_${String(index + 1).padStart(2, '0')}.${extOf(file.type)}`,
    { type: file.type || 'image/png', lastModified: file.lastModified || Date.now() },
  ))
  await ingestAssetFiles(mind.selectedId.value || 'root', named)
}

async function onCanvasPaste(event: ClipboardEvent): Promise<void> {
  if (!workspace.value) return
  const target = event.target as HTMLElement | null
  const inCanvas = inMindCanvas(target) || inMindCanvas(document.activeElement)
  if (!inCanvas) return
  const editing = isTextEditingTarget(target)
  const immediateFiles = clipboardImageFiles(event.clipboardData)
  // 输入框里只有确实携带图片时才拦截；普通文字粘贴继续交给原生输入框。
  if (editing && !immediateFiles.length && !hasImageClipboardPayload(event.clipboardData)) return
  lastCanvasPasteAt = Date.now()
  if (canvasPasteFallbackTimer) {
    clearTimeout(canvasPasteFallbackTimer)
    canvasPasteFallbackTimer = null
  }
  let files = immediateFiles
  if (!files.length && !editing) {
    files = await readSystemClipboardImages()
    if (!files.length) files = await readHtmlDataImages(event.clipboardData?.getData('text/html') || '')
  }
  if (!files.length) {
    if (editing) return
    event.preventDefault()
    event.stopPropagation()
    if (mind.clipboardId.value) {
      onMindPaste(mind.selectedId.value || 'root')
    } else {
      showToast('没有读取到图片；请复制为图片后再粘贴到节点')
    }
    return
  }
  event.preventDefault()
  event.stopPropagation()
  await ingestClipboardImages(files)
}

async function retryCurationAssets(): Promise<void> {
  try {
    const changed = await retryPendingCurationAssets(d.value)
    await retryPendingCurationAssetDeletes()
    if (changed) store.persist()
  } catch { /* 附件补传失败时保留本地状态，下一次联网再试 */ }
}

function resetCanvasHistory(event?: Event): void {
  const workspaceIdToReset = (event as CustomEvent<{ workspaceId?: string }> | undefined)?.detail?.workspaceId
  if (workspaceIdToReset) history.resetWorkspace(workspaceIdToReset)
  else history.resetAll()
}

async function onHistoryRollback(id: string): Promise<void> {
  if (!(await useConfirm({
    title: '回滚画布状态',
    message: '画布会恢复到这条操作完成后的状态。\n回滚本身也会记入操作记录，可以再次撤销。',
    confirmText: '回滚到此状态',
  }))) return
  if (history.rollbackTo(id)) historyLogOpen.value = false
}

function openThesisCard(): void {
  if (thesisCard.value) thesisOpen.value = true
  else openThesisCreate()
}

function onThesisBannerClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const interactive = target?.closest('button,a,input,textarea,select,[role="button"]')
  if (interactive && interactive !== event.currentTarget) return
  openThesisCard()
}

function saveThesisCard(patch: { title: string; description: string }): void {
  const card = thesisCard.value
  if (!card) return
  history.record('修改中心论点', () => {
    card.title = patch.title
    card.description = patch.description
    card.updatedAt = Date.now()
    store.persist()
  })
  showToast('中心论点卡已保存')
}

/** 资源 chip 的 × 只解除当前节点关联：镜像删投射记录，台内原生卡回到未分类；池卡本体不改。 */
/** 需求2：中心论点卡的关联资源——入口复用同一个关联弹窗（伪节点 id=thesisCard.id），
 *  解除时直接把卡的 categoryId 从论点 id 清空（与节点解除同口径）。 */
function openThesisLink(): void {
  const t = thesisCard.value
  if (!t) return
  openLinkCards({ id: t.id, name: `中心论点 · ${t.title}` } as never)
}

function removeMirrorWithHistory(card: ResourceCard): void {
  if (!isMirrorView(card)) return
  history.record('移出镜像卡', () => removeMirror(card))
}

function onUnlinkThesis(card: ResourceCard): void {
  const t = thesisCard.value
  if (!t) return
  if (isMirrorView(card)) { removeMirrorWithHistory(card); return }
  const live = d.value.resources.find(r => r.id === card.id && !r.deletedAt)
  if (!live || (live.categoryId || '') !== t.id) {
    showToast('ℹ 这张资源卡已不在中心论点下')
    return
  }
  history.record('解除中心论点资源', () => {
    live.categoryId = ''
    live.updatedAt = Date.now()
    store.persist()
  })
  showToast('已解除与中心论点的关联；资源卡仍在资源卡池')
}

function onUnlinkResource(nodeId: string, card: ResourceCard): void {
  if (isMirrorView(card)) {
    removeMirrorWithHistory(card)
    return
  }
  const live = d.value.resources.find(r => r.id === card.id && !r.deletedAt)
  if (!live || (live.categoryId || '') !== nodeId) {
    showToast('ℹ 这张资源卡已不在当前节点')
    return
  }
  history.record('解除节点资源', () => {
    live.categoryId = ''
    live.updatedAt = Date.now()
    store.persist()
  })
  showToast('已解除节点关联；资源卡仍在资源卡池')
}

const legacyTopicModal = ref<TopicCard | null>(null)

function onOpenCurationTopic(topic: TopicCard): void {
  legacyTopicModal.value = topic
}

function onUnlinkCurationTopic(nodeId: string, topic: TopicCard): void {
  const category = d.value.categories.find(node => node.id === nodeId)
  if (!category?.linkedTopicIds?.includes(topic.id)) return
  history.record('解除历史选题说明关联', () => {
    category.linkedTopicIds = (category.linkedTopicIds || []).filter(id => id !== topic.id)
    if (!category.linkedTopicIds.length) category.linkedTopicIds = undefined
    store.persist()
  })
  showToast('已解除节点关联；历史选题说明数据仍完整保全')
}

function onMindCreateChild(id: string): void {
  history.record('创建子分支', () => mind.createChild(id))
}

function onMindCreateSibling(id: string): void {
  history.record('创建同级分支', () => mind.createSibling(id))
}

function onMindRename(node: Category, value: string): void {
  history.record('修改分支标题', () => mind.renameNode(node, value))
}

function onMindDescription(node: Category, value: string): void {
  history.record('修改分支说明', () => mind.updateDescription(node, value))
}

function onMindReorder(id: string, dir: -1 | 1): void {
  history.record(dir < 0 ? '分支前移' : '分支后移', () => mind.reorderSibling(id, dir))
}

function onMindMove(source: string, target: string): void {
  history.record('移动分支', () => mind.moveNode(source, target))
}

function onMindPaste(target: string): void {
  history.record('粘贴分支', () => mind.pasteInto(target))
}

async function onMindRemove(id: string): Promise<void> {
  await history.recordAsync('删除分支', () => mind.removeNode(id))
}

function onMindConfirmKeyboardMove(): void {
  history.record('键盘移动分支', () => mind.confirmKeyboardMove())
}

function setThesisCard(r: ResourceCard) {
  if (isMirrorView(r)) { showToast('镜像卡不能作为本台中心论点——请先移出镜像或选台内卡'); return }
  history.record('设置中心论点', () => {
    setThesis(d.value, workspaceId.value, r.id)
    store.persist()
  })
  showToast(`「${r.title.slice(0, 16)}」已设为中心论点（金字塔 L1 根）`)
}
function unsetThesis() {
  history.record('取消中心论点', () => {
    setThesis(d.value, workspaceId.value, null)
    store.persist()
  })
  showToast('已取消中心论点')
}
/** R64-F12：点击空态 → 弹出新建抽屉（预置 isThesis），保存后自动落为 L1 根节点 */
function openThesisCreate() {
  openNewResource()
  editingResource.isThesis = true
  showToast('填写论点标题保存后，自动成为中心论点（L1 根）')
}

// R47-B4：进入/切换策展台 = 一次「调用」，计入热度（全局检索无输入时策展台参与热度排序）
// R112 性能：**落盘节流**。原实现每次切台立即 store.persist()，300ms 防抖后同步执行整树
// JSON.stringify + JSON.parse（medium 规模 ~800 卡 / 100 分类）——切台窗口长任务的来源之一。
// R173-T2（用户拍板 a）：4s 后那笔从 **persist() 整库** 改走 **persistHot() 小载荷**——进台只改
// workspaces[].callCount/lastCalledAt 两个字段，真库实测整库序列化要 49~84ms（每次进台都付），
// 而热度键帧已扩 ws（hotStats.ts）。页面隐藏/卸载补写走 persistHot(true)：补写必须跳过防抖——
// 250ms 定时器会随页面一起被冻结/销毁，这正是原 flush 存在的意义。
let wsOpenPersistTimer: ReturnType<typeof setTimeout> | null = null
function scheduleWsOpenPersist() {
  if (wsOpenPersistTimer) clearTimeout(wsOpenPersistTimer)
  wsOpenPersistTimer = setTimeout(() => { wsOpenPersistTimer = null; store.persistHot() }, 4000)
}
function flushWsOpenPersist() {
  if (wsOpenPersistTimer) { clearTimeout(wsOpenPersistTimer); wsOpenPersistTimer = null; store.persistHot(true) }
}
function onWsOpenVisibility() { if (document.visibilityState === 'hidden') flushWsOpenPersist() }
watch(workspaceId, (id) => {
  if (!id) return
  const ws = d.value?.workspaces?.find(w => w.id === id)
  if (ws) { recordWorkspaceOpen(d.value, ws); scheduleWsOpenPersist() }
}, { immediate: true })

// ===== 数据 =====
// R61：本台全量可见卡 = 台内原生卡 + 资源台镜像卡（boardCardsOf 注入视图模型：
// 镜像卡为浅拷贝 + categoryId 重映射到台内分类，带 __mirrorProjId 标记——写操作一律拦截/回落资源台）
const allResources = computed<ResourceCard[]>(() => boardCardsOf(d.value, workspaceId.value))
const mind = useCurationMindMap({
  d,
  workspaceId,
  wsCats,
  catIdx,
  allResources,
  thesisCard,
  persist: () => store.persist(),
})
const thesisLinkedCards = computed<ResourceCard[]>(() => mind.thesisCards.value)
const history = useCurationCanvasHistory({
  d,
  workspaceId,
  thesisCard,
  persist: () => store.persist(),
})
watch(workspaceId, (id) => { mind.resetForWorkspace(); history.switchWorkspace(id) })
watch(history.historyRevision, cleanupPendingAssets)
const shareCards = computed(() => allResources.value.filter(r => !r.isThesis))
const curationResourceCards = computed<ResourceCard[]>(() => {
  const seen = new Set<string>()
  const out: ResourceCard[] = []
  const add = (card: ResourceCard | null | undefined) => {
    if (!card || card.deletedAt || seen.has(card.id)) return
    seen.add(card.id)
    out.push(card)
  }
  for (const card of allResources.value) {
    if (!card.isThesis) add(card)
  }
  return out
})
const curationOpenableCards = computed<ResourceCard[]>(() => {
  const seenUrl = new Set<string>()
  const out: ResourceCard[] = []
  for (const card of curationResourceCards.value) {
    const url = toOpenableUrl(card.linkType, card.link)
    if (!url || seenUrl.has(url)) continue
    seenUrl.add(url)
    out.push(card)
  }
  return out
})
const categories = computed(() => d.value.categories.filter(c => c.workspaceId === workspaceId.value).sort((a,b) => a.order - b.order))
function isUncat(r: ResourceCard, validIds: { has(id: string): boolean }): boolean {
  return !r.categoryId || !validIds.has(r.categoryId)
}
const lastUpdateText = computed(() => {
  const latest = allResources.value.reduce((max, r) => Math.max(max, r.updatedAt || r.createdAt), 0)
  if (!latest) return '—'
  const diff = Date.now() - latest
  if (diff < 86400000) return '今天'
  if (diff < 172800000) return '昨天'
  return new Date(latest).toLocaleDateString('zh-CN')
})
// ===== 通用输入弹窗（第八轮：策展台重命名/描述，替代原生 prompt） =====
const inputModal = ref<{ open: boolean; title: string; value: string; cb: ((v: string) => void) | null }>(
  { open: false, title: '', value: '', cb: null })
function openInputModal(title: string, value: string, cb: (v: string) => void) {
  inputModal.value = { open: true, title, value, cb }
}
function confirmInputModal() {
  const v = inputModal.value.value.trim()
  if (v && inputModal.value.cb) inputModal.value.cb(v)
  inputModal.value.open = false
}

// ===== 下钻抽屉（R62-2）：状态与数据拆入 useCurationDrill =====
// 状态与数据迁入 composable，落点导航回调（onDrill*）留宿主——它们写视图状态，是接线不是实现。
const { drillOpen, drillMode, openDrill, drillCatRows, drillNative, drillMirror, drillCardRows, drillRecent } = useCurationDrill({
  allResources, resBucket, catIdx, isUncat
})

function onDrillJumpCat(id: string) {
  drillOpen.value = false
  if (id === 'uncat') {
    mind.selectNode('root')
    showToast('待分类资源尚未挂到论证分支——可在资源卡池中打开卡片并关联到具体节点')
    return
  }
  if (!mind.revealNode(id)) showToast('该分类节点已不存在')
}
function onDrillOpenCard(id: string) {
  drillOpen.value = false
  const r = allResources.value.find(x => x.id === id)
  if (r && !isMirrorView(r)) openResource(r)
}
function onDrillLocate(id: string) {
  drillOpen.value = false
  const r = allResources.value.find(x => x.id === id)
  if (r) locateMirrorSource(r)
}

// 画布是唯一工作区：只保留本页真正需要的搜索、归档提示与附件构成。
const searchQuery = ref('')
const debouncedQuery = ref('')
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null
watch(searchQuery, (v) => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  searchDebounceTimer = setTimeout(() => { debouncedQuery.value = v }, 150)
})
const searchMatchCount = computed(() => {
  const q = debouncedQuery.value.trim().toLowerCase()
  if (!q) return 0
  let hits = 0
  if (thesisCard.value && `${thesisCard.value.title} ${thesisCard.value.description || ''}`.toLowerCase().includes(q)) hits++
  for (const node of wsCats.value) {
    const cards = mind.cardsByCat.value.get(node.id) || []
    const hay = `${node.name || ''} ${node.description || ''} ${cards.map(c => `${c.title} ${c.description || ''} ${(c.tags || []).join(' ')}`).join(' ')}`.toLowerCase()
    if (hay.includes(q)) hits++
  }
  return hits
})

// ===== R06 左侧策展指挥栏折叠与拖拽调宽 =====
const mindMapRef = ref<InstanceType<typeof CurationMindMap> | null>(null)
const RAIL_COLLAPSED_KEY = 'zy.curation.railCollapsed'
const railCollapsed = ref(typeof localStorage !== 'undefined' && localStorage.getItem(RAIL_COLLAPSED_KEY) === '1')
function toggleRailCollapsed(): void {
  railCollapsed.value = !railCollapsed.value
  try { localStorage.setItem(RAIL_COLLAPSED_KEY, railCollapsed.value ? '1' : '0') } catch { /* ignore */ }
  void nextTick(() => {
    mindMapRef.value?.scheduleTreeConnectors()
    setTimeout(() => mindMapRef.value?.scheduleTreeConnectors(), 240)
  })
}
useRailToggleShortcut(toggleRailCollapsed)
const {
  railWidth,
  dragging: railDragging,
  railStyle,
  minWidth: railMinWidth,
  maxWidth: railMaxWidth,
  startDrag: startRailDrag,
  onKeydown: onRailKeydown,
  resetWidth: resetRailWidth,
} = useResizableRail({
  storageKey: 'zy.railWidth.curation',
  defaultWidth: 304,
  minWidth: 236,
  maxWidth: 520,
  cssVarName: '--curation-rail-w',
  onResize: () => mindMapRef.value?.scheduleTreeConnectors(),
})
function onRailSelectNode(id: string): void {
  if (id === 'root') {
    mind.selectNode('root')
    mindMapRef.value?.scrollToRoot()
  } else {
    mind.revealNode(id)
  }
}
const archivedHintCount = computed(() => allResources.value.filter(r => r.lifecycleArchived).length)
const assetKindBreakdown = computed(() => {
  const counts = new Map<string, number>()
  for (const r of allResources.value) {
    for (const a of r.assets || []) counts.set(a.kind, (counts.get(a.kind) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kind, n]) => `${kind === 'image' ? '图片' : kind === 'pdf' ? 'PDF' : 'HTML'} ${n}`)
    .join(' · ')
})
// R65-F7：KeepAlive 缓存实例——切换不同策展台（:id 变化）时复位本台局部状态，防上一台残留
// R129-B1：keep-alive 离开也让 nv=undefined，旧条件 nv&&ov&&nv!==ov 在 A→/compass→B 真换台时判假→空白页；改记上次所在台
let lastResetWsId = route.params.id as string | undefined
watch(() => route.params.id, (nv) => {
  if (typeof nv !== 'string' || !nv) return
  if (nv === lastResetWsId) return
  lastResetWsId = nv
  searchQuery.value = ''
  debouncedQuery.value = ''
})

// ===== R103（纯拆分第四批）：镜像域拆入 useWorkspaceMirror =====
// V3.7.0（R179）：只留引用侧（移出镜像/落点更新/定位源卡）——推送侧（单卡 📡/分类 📤）与拉取侧
// （分类镜像到本台）随资源台退役（hub 分类已迁标签树，池卡入库走「🔗 关联资源卡」/ 投射）。
const {
  isMirrorCat, moveMirrorTo, removeMirror, locateMirrorSource,
} = useWorkspaceMirror({ d, categories, router, persist: () => store.persist() })

// ===== R115 拆分接线：资源打开域（预览/双击打开统一通道）=====
const { previewOpen, previewUrl, previewName, closePreview, openImageAsset, openResourceLink } = useResourceOpen({ store, d })

// ===== R115 拆分接线：编辑抽屉域（单击/双击分流/CRUD/右键菜单）=====
const {
  onCardClick, onCardDblClick,
  drawerOpen, editingResource, isNewResource, drawerReadonly,
  newCardCatId, openNewResource, openMirrorDetail,
  cleanAllMirrors, locateMirrorSourceCard, openResource, closeDrawer, syncEditingFromStore,
  saveResource, deleteCurrentResource, deleteResource, togglePin, toggleStar, copyLink,
  resFormRef, fixLink, resCtx, resCtxItems, openResCtx,
  // N8：镜像到策展台（推送方向，右键菜单 → 选台弹窗）
  mirrorOpen, mirrorTarget, mirrorWsId, mirrorBoards, openMirrorToBoard, confirmMirrorToBoard,
  /* V4.9.3：论证卡（第五类卡片对象）此前有存储 / 云同步 / 回收站 / 附件包，却**零展示面、零创建入口**
     —— openNewArgument 早就在、也导出了，模板零消费，用户既建不出来也看不见。
     现在补「新建 + 列表 + 删除」一个完整面，别再留只能进设置页数据管理才摸得到的哑数据。 */
  argOpen, argDraft, openNewArgument, saveArgument, argCardsOfWs, deleteArgument,
} = useResourceDrawer({
  store, d, workspaceId, router, categories, activeCategory: mind.selectedId, thesisCard,
  openResourceLink, openImageAsset, setThesisCard, unsetThesis,
  removeMirror: removeMirrorWithHistory, locateMirrorSource,
})

// ===== R100（纯拆分第一批）：导入三链路（数据包 / 书签 / 本地文件）拆入 useWorkspaceImport =====
// 实现原位迁出、零行为变更；标识符经解构保留原绑定——模板与既有断言的入口面不变（04-49 任务书）。
// ★R2-⑧：本地文件链路（fileImport / handleFileImport / fileImportInput）不再由本页持有——入口重落到
// 调度台「资源卡池」，实现仍留在 useWorkspaceImport 一条口径（池面板以 workspaceId=池 id 复用）。
const {
  importModalOpen, boardImportInput,
  handleBoardImport
} = useWorkspaceImport({ d, workspaceId, newCardCatId, persist: () => store.persist() })

const {
  shareImportInput, shareImportPending, shareImportError,
  openShareHtmlImport, handleShareHtmlFile, closeShareHtmlImport,
  confirmNewShareImport, confirmMergeShareImport,
} = useCurationShareImport({
  d,
  workspaceId,
  persist: () => store.persist(),
  navigate: (id) => router.push(`/workspace/${id}`),
})

// ===== 画布辅助域：模板导入 / 纯资源卡关联 / AI 免审核直写 =====
const {
  pyramidImportOpen, confirmPyramidImport,
  linkCardsModal, linkCardsQ, linkCardsFilter, linkCardsFolderId, linkFolderOptions, openLinkCards, toggleLinkPick, confirmLinkCards,
  linkAiBusy, linkAiHits, linkAiFed, linkAiTook, linkAiOn, linkAiScope, linkAiNote, linkAiRun, linkShowList, linkAiHitOf,
} = usePyramid({ store, d, workspaceId, thesisCard, mind })

function onConfirmLinkCards(): void {
  history.record('关联资源卡', () => confirmLinkCards())
}

const boardEnrichBusy = ref(false)
const enrichingNodeId = ref('')
const boardEnrichProgress = ref({ done: 0, total: 0 })
let boardEnrichCtl: AbortController | null = null

function resolveLiveSourceCard(card: ResourceCard): ResourceCard | null {
  const sourceId = isMirrorView(card) ? card.__mirrorSourceId : card.id
  return d.value.resources.find(r => r.id === sourceId && !r.deletedAt) || null
}

const boardLinkedUniqueCards = computed<ResourceCard[]>(() => {
  const map = new Map<string, ResourceCard>()
  const collect = (list: ResourceCard[]) => {
    for (const c of list) {
      const live = resolveLiveSourceCard(c)
      if (live && !map.has(live.id)) map.set(live.id, live)
    }
  }
  collect(mind.thesisCards.value)
  for (const list of mind.cardsByCat.value.values()) collect(list)
  return [...map.values()]
})

const boardEnrichedCount = computed(() => boardLinkedUniqueCards.value.filter(isResourceEnriched).length)
const boardPendingCards = computed(() => boardLinkedUniqueCards.value.filter(c => !isResourceEnriched(c)))
const boardPendingCount = computed(() => boardPendingCards.value.length)

async function runCurationEnrich(cards: ResourceCard[], scopeNodeId: string): Promise<void> {
  if (boardEnrichBusy.value) {
    boardEnrichCtl?.abort()
    return
  }
  const unique: ResourceCard[] = []
  const seen = new Set<string>()
  for (const c of cards) {
    const live = resolveLiveSourceCard(c)
    if (live && !isResourceEnriched(live) && !seen.has(live.id)) {
      seen.add(live.id)
      unique.push(live)
    }
  }
  if (!unique.length) {
    showToast('当前范围内没有待赋能的资源卡')
    return
  }
  boardEnrichBusy.value = true
  enrichingNodeId.value = scopeNodeId
  boardEnrichProgress.value = { done: 0, total: unique.length }
  const ctl = new AbortController()
  boardEnrichCtl = ctl
  try {
    const res = await runAutoEnrichQueue(d.value, unique, {
      signal: ctl.signal,
      onProgress: (p) => { boardEnrichProgress.value = { done: p.done + 1, total: p.total } },
      onCardDone: (r) => { if (r.ok) store.persist() },
    })
    if (res.needConfig) {
      showToast('尚未配置 AI 模型，请先前往 设置 → 判断依据与 AI 引擎 完成配置')
      return
    }
    if (res.stopped) {
      showToast(`已停止 AI 赋能（已完成 ${res.success} 张）`)
    } else if (res.failed > 0) {
      showToast(`已完成 ${res.success} 张资源卡 AI 赋能，${res.failed} 张失败`)
    } else {
      showToast(`✓ 已免审核直写 ${res.success} 张资源卡的用途说明与标签`)
    }
  } finally {
    if (boardEnrichCtl === ctl) boardEnrichCtl = null
    boardEnrichBusy.value = false
    enrichingNodeId.value = ''
  }
}

function onEnrichNode(nodeId: string): void {
  const list = nodeId === 'root' ? mind.thesisCards.value : (mind.cardsByCat.value.get(nodeId) || [])
  void runCurationEnrich(list, nodeId)
}

function onEnrichBoardPending(): void {
  void runCurationEnrich(boardPendingCards.value, 'board')
}

// ===== 页头导入菜单 =====
const importMenuOpen = ref(false)
const importMenuTrigger = ref<HTMLElement | null>(null)
const importMenuStyle = ref<Record<string, string>>({ left: '12px', top: '52px', maxHeight: '360px' })
function closeImportMenu() { importMenuOpen.value = false }
function positionImportMenu() {
  const rect = importMenuTrigger.value?.getBoundingClientRect()
  if (!rect) return
  const gap = 7
  const viewportPad = 12
  const estimatedHeight = 334
  const spaceBelow = window.innerHeight - rect.bottom - viewportPad
  const placeAbove = spaceBelow < estimatedHeight && rect.top > spaceBelow
  const maxHeight = Math.max(180, Math.min(estimatedHeight, placeAbove ? rect.top - viewportPad - gap : spaceBelow - gap))
  const width = Math.min(280, window.innerWidth - viewportPad * 2)
  const top = placeAbove
    ? Math.max(viewportPad, rect.top - maxHeight - gap)
    : Math.min(rect.bottom + gap, window.innerHeight - maxHeight - viewportPad)
  importMenuStyle.value = {
    left: `${Math.max(viewportPad, Math.min(rect.left, window.innerWidth - width - viewportPad))}px`,
    top: `${top}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
  }
}
function toggleImportMenu(event?: MouseEvent) {
  if (event?.currentTarget instanceof HTMLElement) {
    importMenuTrigger.value = event.currentTarget
  }
  importMenuOpen.value = !importMenuOpen.value
  wsInfoMenuOpen.value = false
  if (importMenuOpen.value) void nextTick(positionImportMenu)
}
function onImportMenuKeydown(event: KeyboardEvent) {
  if (!importMenuOpen.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeImportMenu()
    importMenuTrigger.value?.focus()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const items = Array.from(document.querySelectorAll<HTMLElement>('.cur-import-portal .cur-import-item'))
  if (!items.length) return
  event.preventDefault()
  const current = items.indexOf(document.activeElement as HTMLElement)
  const delta = event.key === 'ArrowDown' ? 1 : -1
  const next = current < 0 ? (delta > 0 ? 0 : items.length - 1) : (current + delta + items.length) % items.length
  items[next].focus()
}
function importShareHtmlFromMenu() {
  closeImportMenu()
  openShareHtmlImport()
}

function importShareAsNew(): void {
  const id = confirmNewShareImport()
  if (id) history.reset()
}

function importShareAsMerge(): void {
  const id = confirmMergeShareImport()
  if (id) history.reset()
}
function importPyramidTemplateFromMenu() {
  closeImportMenu()
  pyramidImportOpen.value = true
}

// ===== 页头轻量菜单 =====
const wsInfoMenuOpen = ref(false)
function toggleWsInfoMenu() {
  wsInfoMenuOpen.value = !wsInfoMenuOpen.value
  importMenuOpen.value = false
}
function onRenameWorkspace() {
  wsInfoMenuOpen.value = false
  renameWs()
}
function onEditWorkspaceDesc() {
  wsInfoMenuOpen.value = false
  editDesc()
}
function onPickWorkspaceIcon(event: MouseEvent) {
  wsInfoMenuOpen.value = false
  toggleIconPick(event)
}
function closeHeaderMenus() {
  closeImportMenu()
  wsInfoMenuOpen.value = false
}
function openImport() {
  closeImportMenu()
  wsInfoMenuOpen.value = false
  importModalOpen.value = true
}



onMounted(() => {
  document.addEventListener('click', closeHeaderMenus)
  document.addEventListener('keydown', onImportMenuKeydown, true)
  window.addEventListener('resize', positionImportMenu)
  window.addEventListener('scroll', positionImportMenu, true)
  document.addEventListener('visibilitychange', onWsOpenVisibility)
  document.addEventListener('keydown', onCanvasPasteKeydown, true)
  document.addEventListener('paste', onCanvasPaste, true)
  window.addEventListener('zy:curation-history-reset', resetCanvasHistory)
  window.addEventListener('online', retryCurationAssets)
  void retryCurationAssets()
})
// R112：同时补一次热度落盘（组件真正卸载时，节流中的待写数据不能丢）
onUnmounted(() => {
  boardEnrichCtl?.abort()
  flushWsOpenPersist()
  if (searchDebounceTimer) { clearTimeout(searchDebounceTimer); searchDebounceTimer = null }
  if (canvasPasteFallbackTimer) { clearTimeout(canvasPasteFallbackTimer); canvasPasteFallbackTimer = null }
  if (pendingAssetCleanupTimer) { clearTimeout(pendingAssetCleanupTimer); pendingAssetCleanupTimer = null }
  document.removeEventListener('click', closeHeaderMenus)
  document.removeEventListener('keydown', onImportMenuKeydown, true)
  window.removeEventListener('resize', positionImportMenu)
  window.removeEventListener('scroll', positionImportMenu, true)
  document.removeEventListener('visibilitychange', onWsOpenVisibility)
  document.removeEventListener('keydown', onCanvasPasteKeydown, true)
  document.removeEventListener('paste', onCanvasPaste, true)
  window.removeEventListener('zy:curation-history-reset', resetCanvasHistory)
  window.removeEventListener('online', retryCurationAssets)
})

watch(history.historyRevision, () => {
  if (pendingAssetCleanup.size) cleanupPendingAssets()
})

// ===== 设置菜单关闭 + 采集跳转高亮 =====
// ===== R115 拆分接线：附件卫生域（R110-BUG2 跨台判定/定位/清理）=====
const { cardExistsGlobally, referencedAssetIds, onDrillLocateAsset, onDrillCleanupAsset, onDrillCleanupOrphans } = useWsAssetHygiene({
  store, d, workspaceId, router, drillOpen, revealNode: mind.revealNode,
})
// 第廿九轮：document click / window dragend 监听统一在上方 onMounted 注册

// ===== R117 拆分接线：资源台定位域（?hl= 卡片定位 / ?cat= 分类定位，均含增量渲染前置）=====
// 实现迁至 composables/useWsLocate.ts——两条链路共用「先切分类（展开祖先）再滚卡片」一套口径，
// 并统一在做 querySelector 之前调 ensureCardRendered（R112/R116 增量渲染后目标卡可能未进渲染集）。
// ===== R115 拆分接线：台元信息域（台名/图标/描述/重命名/导出/删除）=====
const {
  wsDisplayName, exportWorkspace,
  WS_ICONS, iconPickOpen, iconCustom, iconPickPos, toggleIconPick, setWsIcon,
  renameWs, editDesc,
} = useWsMeta({ store, d, workspaceId, workspace, router, openInputModal })
// ===== 分类管理（第八轮：新建/重命名/删除入口统一到左栏与应用内弹窗） =====

</script>

<style scoped src="./workspace.css"></style>
