<template>
  <div class="ws-page" v-if="workspace">
    <!-- R84（W1）：台身份页头——图标 + 台名 + 台描述 + 右端结构摘要（一行 ≤40px）。
         改前：仅资源台有一段 R73-S5a 写死的 .ws-hub-head（无图标、非台名剥图标/description），
         而 **策展台的台名与台描述在页面内零出现**——用户置身于某个策展台，却不知道这是哪个台。
         现统一为这一条，所有台都渲染。V3.7.0（R179）：资源台退役，hub 回落文案与 ? 教学气泡随之下线。 -->
      <!-- 左侧分类导航（第八轮：树形 2 级 + 置顶分区 + 拖拽排序/挂子级；R48-V2：Linear 风格树 + 展开/折叠） -->
      <div class="ws-content">
      <!-- R109（F13）：顶部三模块移入滚动容器（与卡片同 padding/滚动域）——顶栏/指标条/工具条/网格右缘成一条直线 -->
    <!-- V4.7：页头保持三段式，但职责重新分层。
         ① 台身份只保留分类与更新时间；
         ② 中心论点卡只承载论点正文与详情入口；
         ③ 右侧全局功能模块承担分享主行动、两枚读数与检索/台数据/打开全部资源等次级动作。
         画布布局切换回到高频操作的画布工具条。 -->
    <div class="ws-head">
      <div class="ws-id-head">
        <span class="wsh-icon"><template v-if="workspace.icon">{{ workspace.icon }}</template><Icon v-else name="folder" :size="13"/></span>
        <span class="wsh-name-wrap">
          <b class="wsh-name">{{ wsDisplayNameOf(workspace) }}</b>
          <button class="wsh-info-trigger" type="button" title="编辑台名、描述与图标"
            aria-haspopup="menu" :aria-expanded="wsInfoMenuOpen" @click.stop="toggleWsInfoMenu">
            <Icon name="edit" :size="11"/>
          </button>
          <div v-if="wsInfoMenuOpen" class="wsh-info-menu" role="menu" data-a11y-container @click.stop>
            <button type="button" role="menuitem" @click="onRenameWorkspace"><Icon name="edit" :size="12"/> 重命名</button>
            <button type="button" role="menuitem" @click="onEditWorkspaceDesc"><Icon name="filetext" :size="12"/> 编辑描述</button>
            <button type="button" role="menuitem" @click="onPickWorkspaceIcon"><Icon name="palette" :size="12"/> 更换图标</button>
          </div>
        </span>
        <!-- V3.7.0（R179）：资源台页头分支退役——策展台两态描述 + 摘要 + 更新流水入口为唯一形态 -->
        <span v-if="wsHeadDescOwn" class="wsh-desc" :title="wsHeadDescOwn">· {{ wsHeadDescOwn }}</span>
        <span class="wsh-spacer" />
        <span class="wsh-summary">
          <b>{{ categories.length }}</b> 个分类
          <span class="wsh-upd" v-pressable title="查看最近更新流水" @click.stop="openDrill('recent')"> · 更新于 <b>{{ lastUpdateText }}</b></span>
        </span>
        <button class="wsh-fold-btn" type="button" :aria-expanded="!wsConsoleFolded"
          :title="wsConsoleFolded ? '展开论点与全局功能控制台' : '收起控制台，释放更多画布空间'"
          @click="toggleWsConsoleFold">
          {{ wsConsoleFolded ? '展开控制台 ▾' : '收起控制台 ▴' }}
        </button>
        <button class="hero-btn primary share-action wsh-share-btn" title="分享为高清长图或自包含 HTML" @click="shareOpen = true"><Icon name="share" :size="13"/> 分享成果</button>
      </div>
      <div id="ws-curation-console" ref="consoleRef" class="ws-curation-console" v-show="!wsConsoleFolded" :style="consoleSplitStyle">
      <!-- 中心论点卡是信息主舞台：有论点时整卡可打开详情，内部控件各自阻止冒泡；
           空态仍由原生按钮承担创建动作。 -->
      <div class="thesis-banner" :class="{ empty: !thesisCard }"
        v-pressable="!!thesisCard"
        :aria-label="thesisCard ? `打开中心论点详情：${thesisCard.title}` : undefined"
        @click="onThesisBannerClick">
        <template v-if="thesisCard">
          <div class="tb-content">
            <span class="tb-kicker"><span class="tb-badge"><Icon name="landmark" :size="11"/> L1</span><span class="tb-kicker-label">中心论点 · 论点卡</span><span class="tb-kicker-sep">·</span><span class="tb-kicker-label">金字塔根节点</span></span>
            <span class="tb-title" :title="thesisCard.title">{{ thesisCard.title }}</span>
            <span class="tb-desc-row">
              <span class="tb-desc" :title="thesisCard.description || ''">
                {{ thesisCard.description || '先写结论，再长出支撑分支' }}
              </span>
            </span>
          </div>
          <span class="tb-side">
            <button class="tb-detail" type="button" @click.stop="openThesisCard">
              查看论点详情 <Icon name="arrowright" :size="12"/>
            </button>
          </span>
        </template>
        <template v-else>
          <button class="thesis-empty-inner" type="button" @click.stop="openThesisCreate">
            <span class="thesis-empty-pill" aria-hidden="true"><Icon name="landmark" :size="12"/></span>
            <span class="tb-hint">点击确立本策展台的 <b>L1 中心论点</b>，让研究从判断出发</span>
            <span class="tb-btn">开始确立 <Icon name="arrowright" :size="12"/></span>
          </button>
        </template>
      </div>

      <!-- V4.7.1 F6：中心论点与全局功能之间的垂直分隔条；比例只进 UIPrefs，不碰业务数据。 -->
      <div class="ws-console-split" role="separator" aria-orientation="vertical"
        :aria-valuemin="WS_CONSOLE_SPLIT_MIN" :aria-valuemax="WS_CONSOLE_SPLIT_MAX" :aria-valuenow="wsConsoleSplit"
        aria-label="调整中心论点与全局功能区域的宽度" tabindex="0"
        title="拖拽调整宽度；双击恢复 62%；方向键每次 2%"
        @pointerdown="startConsoleSplitDrag" @pointermove="moveConsoleSplitDrag"
        @pointerup="endConsoleSplitDrag" @pointercancel="endConsoleSplitDrag"
        @dblclick="resetConsoleSplit" @keydown="onConsoleSplitKeydown" />

      <!-- ③ 行动条 / 全局功能模块：分享成果是唯一主行动；论据/附件读数与低频动作收进右栏，
           中心论点只保留论点正文与详情入口。画布布局切换仍在画布工具条。 -->
      <div class="cur-global-panel" role="region" aria-label="全局功能">
        <div class="ws-toolbar cur-toolbar">
          <div class="cur-global-head">
            <span class="cur-global-title">全局功能</span>
          </div>
          <span class="cur-metrics" data-curation-metrics="2">
            <button class="cur-metric" type="button" title="点击查看全部卡片明细（台内 + 镜像）" @click.stop="openDrill('total')">
              <span class="mbox-label"><Icon name="barchart" :size="13"/> 论据卡</span>
              <span class="mbox-value">{{ metrics.total }}<span v-if="metrics.mirrored" class="mbox-sub">（镜像 <Icon name="satellite" :size="12"/> {{ metrics.mirrored }}）</span></span>
            </button>
            <button class="cur-metric" type="button" title="点击查看附件明细" @click.stop="openDrill('assets')">
              <span class="mbox-label"><Icon name="paperclip" :size="13"/> 佐证附件</span>
              <span class="mbox-value">{{ metrics.attachmentCount }}<span v-if="assetKindBreakdown" class="mbox-sub">（{{ assetKindBreakdown }}）</span></span>
            </button>
          </span>
          <div class="cur-global-actions">
            <div class="toolbar-search">
              <span class="s-icon"><Icon name="search" :size="13"/></span>
              <input type="text" v-model="searchQuery" placeholder="检索论证节点..."
                title="全台检索：匹配节点标题与说明，以及节点下资源卡的标题、描述、标签与来源">
            </div>
            <!-- V4.1.2：页面设置退役，必要的数据动作收进一个「台数据」菜单。 -->
            <div class="cur-import" :class="{ open: importMenuOpen }">
              <button ref="importMenuTrigger" class="hero-btn ghost cur-import-trigger" type="button"
                title="导入、导出或清理本策展台数据" aria-haspopup="menu" :aria-expanded="importMenuOpen"
                @click.stop="toggleImportMenu"><Icon name="database" :size="13"/> 台数据 <span class="cur-import-caret" aria-hidden="true">▾</span></button>
            </div>
            <button class="hero-btn ghost cur-open-all" type="button" :disabled="!curationOpenableCards.length"
              :title="curationOpenableCards.length ? `打开本台 ${curationOpenableCards.length} 个资源原始链接` : '本台暂无可打开的资源原始链接'"
              @click="openAllCurationResources">
              <Icon name="external" :size="13"/> 打开全部资源<span v-if="curationOpenableCards.length"> {{ curationOpenableCards.length }}</span>
            </button>
            <!-- V4.9.3：论证卡入口（此前零展示面、零创建入口） -->
            <button class="hero-btn ghost cur-open-all" type="button"
              :title="`本台论证卡 ${argCardsOfWs.length} 张 · 新建 / 查看 / 删除`"
              @click="openNewArgument">
              <Icon name="brain" :size="13"/> 论证卡<span v-if="argCardsOfWs.length"> {{ argCardsOfWs.length }}</span>
            </button>
          </div>
        </div>
      </div>
      </div>
      <div v-if="wsConsoleFolded" class="ws-console-folded-bar">
        <span class="tb-badge"><Icon name="landmark" :size="11"/> L1</span>
        <button class="ws-folded-title" type="button" @click="openThesisCard">
          {{ thesisCard ? thesisCard.title : '点击确立本策展台的 L1 中心论点' }}
        </button>
        <button class="wsh-fold-btn" type="button" aria-controls="ws-curation-console" aria-expanded="false"
          @click="toggleWsConsoleFold">展开控制台 ▾</button>
      </div>
    </div>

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

    <!-- V4.1.2：页面设置退役后，图标编辑保留为台名区域的轻量浮层。 -->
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

    <!-- R75（R18）指标条按台身份分流 → V3.7.0（R179）：资源台 3 格随资源台退役，策展台 3 格为唯一形态 -->
    <!-- R62-1：策展台指标条——R98（W8）5 格 → 3 格：构成明细本就与总数格 hint 同源同文（并入即删格）；
         「🕐 最近更新」降为页头摘要「· 更新 X」（可点进流水下钻，入口不断） -->
    <!-- R113-N2：生命周期入口收敛到 设置→总览（原就地面板移除） -->

    <!-- R108（T3）：金字塔 Markdown 模板导入弹窗（仅策展台入口；hasThesis 决定 H1 是否被采用） -->
    <ImportTemplateModal
      :open="pyramidImportOpen"
      mode="pyramid"
      :target-name="workspace?.name || ''"
      :has-thesis="!!thesisCard"
      @close="pyramidImportOpen = false"
      @confirm="confirmPyramidImport"
    />

    <!-- 下钻抽屉（R62-2） -->
    <CurationDrillDrawer :open="drillOpen" :mode="drillMode" :cat-rows="drillCatRows" :native-cards="drillNative" :mirror-cards="drillMirror" :card-rows="drillCardRows" :asset-rows="metrics.attachmentItems" :recent-rows="drillRecent"
      :card-exists="cardExistsGlobally" :referenced-asset-ids="referencedAssetIds"
      @close="drillOpen=false" @jump-cat="onDrillJumpCat" @open-card="onDrillOpenCard" @locate="onDrillLocate"
      @locate-asset="onDrillLocateAsset" @cleanup-asset="onDrillCleanupAsset" @cleanup-orphans="onDrillCleanupOrphans" />

    <!-- R110-LC（T3）：归档卡已从默认视图隐藏——底部一行降级提示（R113-N2 起点击跳 设置→总览·资源生命周期） -->
    <div v-if="archivedHintCount" class="ws-archived-hint" v-pressable @click="router.push('/profile#lifecycle')">
      <Icon name="package" :size="13"/> 另有 {{ archivedHintCount }} 张已归档卡片未显示（点此在 设置 › 总览 · 资源生命周期 中查看 / 恢复）
    </div>

    <!-- ③ 策展画布：金字塔 / 树状共享同一份 Category 树；左侧目录与旧四视图已退役 -->
    <CurationMindMap
      class="curation-workspace"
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
      @open-history="historyLogOpen = true" />
    <CurationHistoryDrawer :open="historyLogOpen" :entries="history.historyEntries.value"
      :current-id="history.currentHistoryId.value"
      @close="historyLogOpen = false" @rollback="onHistoryRollback" />
    </div>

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
      :q="linkCardsQ" :filter="linkCardsFilter" :list="linkShowList"
      :ai-busy="linkAiBusy" :ai-on="linkAiOn" :ai-hits="linkAiHits" :ai-fed="linkAiFed" :ai-took="linkAiTook"
      :ai-scope="linkAiScope" :ai-note="linkAiNote"
      @update:q="linkCardsQ = $event" @update:filter="linkCardsFilter = $event" @toggle-pick="toggleLinkPick"
      @confirm="onConfirmLinkCards" @close="linkCardsModal = null" @ai-run="linkAiRun" />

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
import CurationThesisDrawer from '@/newtab/components/curation/CurationThesisDrawer.vue'
import CurationShareDrawer from '@/newtab/components/curation/CurationShareDrawer.vue'
import CurationNodeAssetDrawer from '@/newtab/components/curation/CurationNodeAssetDrawer.vue'
import CurationAssetStrip from '@/newtab/components/curation/CurationAssetStrip.vue'
import CurationAssetPreviewModal from '@/newtab/components/curation/CurationAssetPreviewModal.vue'
import CurationHistoryDrawer from '@/newtab/components/curation/CurationHistoryDrawer.vue'
// R169-老账③：两代抽屉容器合并——资源详情抽屉改走共享壳；V4.7.9 T4：策展台弹窗统一收口到共享 Modal.vue
import Drawer from '@/shared/components/Drawer.vue'
import Modal from '@/shared/components/Modal.vue'
import { useConfirm } from '@/shared/components/confirm'
import { buildCatIndex, buildBucketIndex } from '@/shared/utils/catIndex'
import { toOpenableUrl } from '@/shared/utils/link'
import { type AssetMeta, type ResourceCard, type TopicCard, type Category } from '@/shared/models'
import { uid } from '@/shared/utils'
import { emitOpenDrawer } from '@/shared/utils/bus'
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
import { useWsConsoleSplit } from '@/newtab/composables/useWsConsoleSplit'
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

function onOpenCurationTopic(topic: TopicCard): void {
  emitOpenDrawer({ kind: 'topic', id: topic.id })
}

function onUnlinkCurationTopic(nodeId: string, topic: TopicCard): void {
  const category = d.value.categories.find(node => node.id === nodeId)
  if (!category?.linkedTopicIds?.includes(topic.id)) return
  history.record('解除策展选题关联', () => {
    category.linkedTopicIds = (category.linkedTopicIds || []).filter(id => id !== topic.id)
    if (!category.linkedTopicIds.length) category.linkedTopicIds = undefined
    store.persist()
  })
  showToast('已解除节点关联；选题卡本体仍保留在选题卡池')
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

// ===== 画布辅助域：模板导入 / 关联资源 / 全屏（旧金字塔视图已退出宿主）=====
const {
  pyramidImportOpen, confirmPyramidImport,
  linkCardsModal, linkCardsQ, linkCardsFilter, openLinkCards, toggleLinkPick, confirmLinkCards,
  linkAiBusy, linkAiHits, linkAiFed, linkAiTook, linkAiOn, linkAiScope, linkAiNote, linkAiRun, linkShowList, linkAiHitOf,
} = usePyramid({ store, d, workspaceId, thesisCard, mind })

function onConfirmLinkCards(): void {
  history.record('关联资源卡', () => confirmLinkCards())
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
function toggleImportMenu() {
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

// ===== V4.7.1 F6：策展台顶部双栏拖拽（UIPrefs.wsConsoleSplit，左栏百分比） =====
// 实现迁至 composables/useWsConsoleSplit.ts；标识符经解构保留原绑定，模板零改动。
const {
  WS_CONSOLE_SPLIT_MIN, WS_CONSOLE_SPLIT_MAX, consoleRef, wsConsoleSplit, consoleSplitStyle,
  wsConsoleFolded, toggleWsConsoleFold,
  startConsoleSplitDrag, moveConsoleSplitDrag, endConsoleSplitDrag, resetConsoleSplit, onConsoleSplitKeydown,
} = useWsConsoleSplit({ store })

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
