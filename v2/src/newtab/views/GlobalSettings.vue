<template>
  <div
    class="r07-layout"
    :class="{ 'is-resizing': railResize.dragging.value }"
    :style="railResize.railStyle.value"
  >
    <!-- ===== 左侧系统控制指挥栏（可折叠 + 自由拖拽调宽 236–520px） ===== -->
    <aside class="r07-rail" :class="{ collapsed: railCollapsed }" aria-label="系统控制指挥栏">
      <div class="r07-rail-topbar">
        <div class="r07-rail-id">
          <span class="r07-rail-ico" aria-hidden="true"><Icon name="settings" :size="14" /></span>
          <div class="r07-rail-title-wrap">
            <span class="r07-rail-title">设置中心</span>
            <span class="r07-rail-ver">V{{ runtimeVersion }}</span>
          </div>
        </div>
        <button
          type="button"
          class="r07-icon-btn"
          title="收起设置指挥栏（快捷键可一键切换）"
          aria-label="收起设置指挥栏"
          @click="toggleRail"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.35" />
            <line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" stroke-width="1.35" />
          </svg>
        </button>
      </div>

      <div class="r07-rail-scroll">
        <!-- Zone 1：系统健康北极星卡 -->
        <section class="r07-health-card" aria-label="系统健康北极星">
          <div class="r07-hc-head">
            <span class="r07-hc-badge" :class="{ err: !!saveError }">
              <i class="r07-dot" :class="saveError ? 'err' : 'ok'"></i>
              {{ saveError ? saveErrorLabel(saveError.kind) : '本机优先 · 存储健康' }}
            </span>
            <span class="r07-hc-quota">{{ formatBytes(bytesInUse) }} / {{ unlimitedStorage ? '无上限' : '5 MB' }}</span>
          </div>
          <div class="r07-hc-bar" aria-hidden="true">
            <div class="r07-hc-bar-fill" :style="{ width: quotaPercent + '%' }"></div>
          </div>
          <div class="r07-hc-grid">
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('ai')">
              <span><i class="r07-dot" :class="aiReady ? 'ok' : 'warn'"></i>AI 引擎</span>
              <b>{{ aiStatusLabel }}</b>
            </button>
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('data', 'cloud')">
              <span><i class="r07-dot" :class="cloudStatusOk ? 'ok' : 'warn'"></i>云同步</span>
              <b>{{ cloudStatusText }}</b>
            </button>
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('data', 'assets')">
              <span><i class="r07-dot ok"></i>本地附件</span>
              <b>{{ assetStats.count }} 个 · {{ formatBytes(assetStats.bytes) }}</b>
            </button>
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('recycle')">
              <span><i class="r07-dot" :class="recycleCount > 0 ? 'warn' : 'ok'"></i>回收站</span>
              <b>{{ recycleCount > 0 ? `${recycleCount} 项待清` : '已清空' }}</b>
            </button>
          </div>
        </section>

        <!-- Zone 2：四大设置域 9 项导航 -->
        <nav class="r07-nav" aria-label="设置分组导航">
          <div class="r07-nav-group" v-for="grp in navGroups" :key="grp.title">
            <div class="r07-nav-group-title">{{ grp.title }}</div>
            <button
              v-for="item in grp.items"
              :key="item.key"
              type="button"
              class="r07-nav-item"
              v-pressable
              :class="{ active: activePage === item.key, 'is-danger': item.danger }"
              @click="onNavClick(item)"
            >
              <AiEntryButton v-if="item.mark" class="r07-nav-ico" />
              <Icon v-else-if="item.icon" class="r07-nav-ico" :name="item.icon" :size="14" />
              <span class="r07-nav-txt">{{ item.label }}</span>
              <i v-if="item.key === 'ai'" class="r07-dot" :class="aiReady ? 'ok' : 'warn'"></i>
              <i v-else-if="item.key === 'data'" class="r07-dot" :class="cloudStatusOk ? 'ok' : 'warn'"></i>
              <span v-if="item.key === 'cards'" class="r07-nav-pill">6 类卡</span>
              <span v-else-if="item.key === 'tags'" class="r07-nav-pill">{{ tagTotalCount }} 标签</span>
              <span v-else-if="item.key === 'recycle' && recycleCount > 0" class="r07-nav-pill warn">{{ recycleCount }}</span>
              <span v-else-if="item.key === 'about'" class="r07-nav-pill">V{{ runtimeVersion }}</span>
            </button>
          </div>
        </nav>
      </div>

      <!-- Zone 3：底部系统哨兵卡 -->
      <div class="r07-rail-footer">
        <div class="r07-sentinel-card">
          <div class="r07-sentinel-top">
            <span class="r07-sentinel-status">
              <i class="r07-dot" :class="saveError ? 'err' : 'ok'"></i>
              {{ saveError ? saveErrorLabel(saveError.kind) : '写入正常 · 本地单源' }}
            </span>
            <button v-if="saveError" type="button" class="r07-sentinel-link" @click="markSaveErrorRead">已阅</button>
            <span v-else class="r07-sentinel-ver">V{{ runtimeVersion }}</span>
          </div>
          <div class="r07-sentinel-acts">
            <button type="button" class="r07-sentinel-btn" @click="jumpToSetting('data', 'package')">
              <Icon name="download" :size="12" /> 备份与体检
            </button>
            <button type="button" class="r07-sentinel-btn" @click="jumpToSetting('extension', 'shortcuts')">
              <Icon name="zap" :size="12" /> 快捷键
            </button>
          </div>
        </div>
      </div>
    </aside>

    <!-- 拖拽调宽手柄 -->
    <RailResizer
      v-if="!railCollapsed"
      :value="railResize.railWidth.value"
      :min="railResize.minWidth"
      :max="railResize.maxWidth"
      :dragging="railResize.dragging.value"
      label="左右拖动调整设置指挥栏宽度，双击复位 304px"
      @start="railResize.startDrag"
      @reset="railResize.resetWidth"
      @keydown="railResize.onKeydown"
    />

    <!-- ===== 右侧主舞台（@container settings-stage 自适应重排） ===== -->
    <main class="r07-stage">
      <header class="r07-stage-bar">
        <div class="r07-stage-left">
          <button
            v-if="railCollapsed"
            type="button"
            class="r07-expand-btn"
            title="展开设置指挥栏（快捷键可一键切换）"
            aria-label="展开设置指挥栏"
            @click="toggleRail"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.35" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" stroke-width="1.35" />
            </svg>
          </button>
          <button type="button" class="r07-back-pill" v-pressable @click="router.push('/compass')">← 返回</button>
          <div class="r07-crumb">
            <span class="r07-crumb-grp">{{ activeBreadcrumb.group }}</span>
            <span class="r07-crumb-sep">/</span>
            <span class="r07-crumb-cur">{{ activeBreadcrumb.label }}</span>
          </div>
        </div>

        <!-- 全局设置项即时检索 -->
        <div ref="searchWrapEl" class="r07-search-wrap">
          <Icon class="r07-search-ico" name="search" :size="13" />
          <input
            ref="searchInputEl"
            v-model="searchQuery"
            type="text"
            class="r07-search-in"
            placeholder="搜索任意设置项（如 快捷键、云同步、回滚）…"
            @focus="searchOpen = true"
            @input="searchOpen = true"
          />
          <div v-if="searchOpen" class="r07-search-dd">
            <button
              v-for="hit in searchResults"
              :key="hit.title"
              type="button"
              class="r07-sd-item"
              @click="jumpToSetting(hit.page, hit.sub, hit.targetId)"
            >
              <div class="r07-sd-main">
                <b>{{ hit.title }}</b>
                <small>{{ hit.desc }}</small>
              </div>
              <span class="r07-sd-tag">直达</span>
            </button>
            <div v-if="!searchResults.length" class="r07-sd-empty">未找到与「{{ searchQuery }}」匹配的设置项</div>
          </div>
        </div>

        <!-- 语境快捷行动 -->
        <div class="r07-stage-right">
          <template v-if="activePage === 'tags'">
            <button type="button" class="gs-btn" :disabled="!aiReady" @click="aiTagGovern">
              <AiEntryButton variant="inline" label="标签体检" />
            </button>
            <button type="button" class="gs-btn gs-btn-primary" :disabled="!aiReady" @click="aiTagRevise">
              <AiEntryButton variant="inline" label="整体梳理" />
            </button>
          </template>
          <template v-else-if="activePage === 'ai'">
            <button type="button" class="gs-btn" :disabled="aiBusy !== '' || !aiReady" @click="aiTestConn">
              <Icon name="zap" :size="13" /> 测试连接
            </button>
            <button type="button" class="gs-btn gs-btn-primary" :disabled="!aiReady" @click="aiDiagnose">
              <Icon name="brain" :size="13" /> 一键诊断
            </button>
          </template>
          <template v-else-if="activePage === 'extension'">
            <button type="button" class="gs-btn gs-btn-primary" @click="openBrowserShortcuts">
              <Icon name="external" :size="13" /> 浏览器快捷键设置
            </button>
          </template>
          <template v-else-if="activePage === 'reset'">
            <button type="button" class="gs-btn" @click="jumpToSetting('data', 'package')">
              <Icon name="download" :size="13" /> 先导出备份
            </button>
          </template>
          <template v-else-if="activePage === 'about'">
            <button type="button" class="gs-btn" @click="refreshStorage">
              <Icon name="refresh" :size="13" /> 刷新存储读数
            </button>
          </template>
        </div>
      </header>

      <div ref="stageScrollEl" class="r07-stage-scroll">
        <div class="r07-stage-inner">
          <!-- ===== 1. 卡片模型与字段（6 卡型统一分段 + 双栏编辑） ===== -->
          <div v-if="activePage === 'cards'" class="gs-panel">
            <div class="r07-seg-bar" role="tablist" aria-label="选择卡片模型">
              <button
                v-for="tab in cardModelTabs"
                :key="tab.key"
                type="button"
                role="tab"
                :aria-selected="cardModelTab === tab.key"
                class="r07-seg-tab"
                :class="{ active: cardModelTab === tab.key }"
                @click="cardModelTab = tab.key"
              >
                <Icon :name="tab.icon" :size="13" />
                <span>{{ tab.label }}</span>
                <span class="r07-seg-cnt">{{ (fields[tab.key] || []).length }}</span>
              </button>
            </div>

            <div class="r07-split-editor">
              <!-- 左：字段编辑器 -->
              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">
                    {{ cardModelTabs.find(t => t.key === cardModelTab)?.label }} · 字段列表
                  </span>
                  <span class="gs-card-desc">拖拽调整顺序，开关控制视图显隐</span>
                </div>
                <div class="gs-card-body">
                  <FieldEditor
                    v-if="cardModelTab === 'resource'"
                    :fields="fields.resource"
                    card-type="resource"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <FieldEditor
                    v-else-if="cardModelTab === 'task'"
                    :fields="fields.task"
                    card-type="task"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <FieldEditor
                    v-else-if="cardModelTab === 'topic'"
                    :fields="fields.topic || []"
                    card-type="topic"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <FieldEditor
                    v-else-if="cardModelTab === 'curiosity'"
                    :fields="fields.curiosity"
                    card-type="curiosity"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <FieldEditor
                    v-else-if="cardModelTab === 'thesis'"
                    :fields="fields.thesis || []"
                    card-type="thesis"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <FieldEditor
                    v-else
                    :fields="fields.aiInsight || []"
                    card-type="aiInsight"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                </div>
              </div>

              <!-- 右：资源卡实时预览 / 任务与选题状态编辑器 / 模型说明 -->
              <div v-if="cardModelTab === 'resource'" class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="eye" :size="13" /> 实时预览 · {{ previewModeLabel }}视图</span>
                  <div class="gs-preview-tabs r07-inline-tabs">
                    <button
                      v-for="m in previewModes"
                      :key="m.key"
                      type="button"
                      class="gs-preview-tab"
                      v-pressable
                      :class="{ active: previewMode === m.key }"
                      @click="previewMode = m.key"
                    >{{ m.label }}</button>
                  </div>
                </div>
                <div class="gs-card-body">
                  <div class="gs-preview-card" v-html="resourcePreviewHtml"></div>
                </div>
              </div>

              <div v-else-if="cardModelTab === 'task'" class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">任务状态流</span>
                  <span class="gs-card-desc">看板列、详情徽标、筛选与完成语义共用</span>
                </div>
                <div class="gs-card-body">
                  <TaskStatusEditor />
                </div>
              </div>

              <div v-else-if="cardModelTab === 'topic'" class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">选题阶段流</span>
                  <span class="gs-card-desc">看板列、详情徽标与今日完成语义共用</span>
                </div>
                <div class="gs-card-body">
                  <TopicStatusEditor />
                </div>
              </div>

              <div v-else class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">模型说明</span>
                </div>
                <div class="gs-card-body">
                  <p class="r07-model-desc">
                    <template v-if="cardModelTab === 'curiosity'">
                      好奇心卡用于捕捉尚未形成明确任务的长期疑问，保留独立的问题探索与求证链路。
                    </template>
                    <template v-else-if="cardModelTab === 'thesis'">
                      策展主题卡作为策展台的 L1 中心论点真身（每台一张），仅作用于标记为中心论点的卡片。
                    </template>
                    <template v-else>
                      AI 洞察卡是第五类只读池卡：沉淀深度诊断、战报与周报结论，不进四卡池统计，字段顺序作用于卡池与时间轴详情。
                    </template>
                  </p>
                  <div class="r07-kpi-strip">
                    <div class="r07-kpi-box">
                      <span>字段总数</span>
                      <b>{{ (fields[cardModelTab] || []).length }}</b>
                    </div>
                    <div class="r07-kpi-box">
                      <span>当前显示</span>
                      <b>{{ (fields[cardModelTab] || []).filter(f => f.visible).length }}</b>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ===== 2. 标签体系（N4 · 行内编辑 + 右列卡片） ===== -->
          <div v-if="activePage === 'tags'" class="gs-panel">
            <div class="gs-page-header">
              <div class="gs-page-title">
                <Icon name="tag" :size="13" /> 标签体系
                <button v-if="aiReviseBak" type="button" class="gs-btn ai-batch-btn" title="回滚到上次整体梳理之前（标签树与卡片标签全还原）" @click="aiRestoreRevise">
                  <Icon name="rotateccw" :size="13" /> 还原上次梳理
                </button>
              </div>
              <div class="gs-page-desc">两级标签体系 · 卡片打标签的唯一来源 · 拖拽根标签到另一根标签上即成子标签（卡片标签同步为「父/子」）· 双击标签行直接改名</div>
            </div>

            <MigrateReportCard />

            <div class="tt-wrap">
              <div class="gs-card">
                <div class="gs-card-header"><span class="gs-card-title">标签树</span><span class="gs-card-desc">最多两级：拖拽挂载子标签</span></div>
                <div class="gs-card-body">
                  <div class="gs-tagtree">
                    <div v-if="ttEditing && !ttEditing.id && !ttEditing.parentId" class="gs-tt-row editing">
                      <span class="gs-tt-ico"><Icon name="tag" :size="13" /></span>
                      <input v-model="ttEditing.value" class="gs-tt-input" v-focus
                        placeholder="输入根标签名称，Enter 确认 · Esc 取消"
                        @keydown.enter.prevent="ttConfirm" @keydown.esc="ttCancel" @blur="ttConfirm">
                    </div>
                    <template v-for="root in tagTree" :key="root.id">
                      <div class="gs-tt-row" v-pressable :class="{ editing: ttEditing?.id === root.id, flash: ttFlashId === root.id, active: ttActiveTag === root.name, drop: ttDropTarget === root.id }" :data-depth="tagDepth(root.id)" :style="{ paddingLeft: 8 + tagDepth(root.id) * 18 + 'px' }" draggable="true"
                        @dragstart="ttDragStart($event, root.id)" @dragend="ttDragEnd"
                        @dragover.prevent="ttDropTarget = root.id" @dragleave="ttDropTarget === root.id && (ttDropTarget = '')" @drop.prevent="ttDrop($event, root.id)" @click="selectTtTag(root.name)" @dblclick="ttRename(root.id)">
                        <span class="gs-tt-toggle" v-pressable :class="{ leaf: !safeChildren(root).length }" @click.stop="ttToggle(root.id)">{{ ttCollapsed.has(root.id) ? '▸' : '▾' }}</span>
                        <input v-if="ttEditing?.id === root.id" v-model="ttEditing.value" class="gs-tt-input" v-focus
                          @keydown.enter.prevent="ttConfirm" @keydown.esc="ttCancel" @blur="ttConfirm">
                        <template v-else>
                          <span class="gs-tt-name">#{{ root.name || '未命名标签' }}</span>
                          <span class="gs-tt-count">{{ tagUsage(root.name) }} 卡</span>
                          <span class="gs-tt-actions">
                            <span class="gs-tt-act" v-pressable title="添加子标签" @click.stop="ttAddChild(root.id)">＋</span>
                            <span class="gs-tt-act" v-pressable title="重命名" @click.stop="ttRename(root.id)"><Icon name="edit" :size="13" /></span>
                            <span class="gs-tt-act del" v-pressable title="删除" @click.stop="ttRemove(root.id)"><Icon name="trash" :size="13" /></span>
                          </span>
                        </template>
                      </div>
                      <div v-if="ttEditing && !ttEditing.id && ttEditing.parentId === root.id" class="gs-tt-row editing" :style="{ paddingLeft: 8 + (tagDepth(root.id) + 1) * 18 + 'px' }">
                        <span class="gs-tt-ico"><Icon name="tag" :size="13" /></span>
                        <input v-model="ttEditing.value" class="gs-tt-input" v-focus
                          placeholder="输入子标签名称，Enter 确认 · Esc 取消"
                          @keydown.enter.prevent="ttConfirm" @keydown.esc="ttCancel" @blur="ttConfirm">
                      </div>
                      <template v-if="!ttCollapsed.has(root.id)">
                        <div v-for="child in safeChildren(root)" :key="child.id" class="gs-tt-row subrow" v-pressable :class="{ editing: ttEditing?.id === child.id, flash: ttFlashId === child.id, active: ttActiveTag === root.name + '/' + child.name, drop: ttDropTarget === child.id }" :data-depth="tagDepth(child.id)" :style="{ paddingLeft: 8 + tagDepth(child.id) * 18 + 'px' }" draggable="true"
                          @dragstart="ttDragStart($event, child.id)" @dragend="ttDragEnd"
                          @dragover.prevent="ttDropTarget = child.id" @dragleave="ttDropTarget === child.id && (ttDropTarget = '')" @drop.prevent="ttDrop($event, child.id)" @click="selectTtTag(root.name + '/' + child.name)" @dblclick="ttRename(child.id)">
                          <input v-if="ttEditing?.id === child.id" v-model="ttEditing.value" class="gs-tt-input" v-focus
                            @keydown.enter.prevent="ttConfirm" @keydown.esc="ttCancel" @blur="ttConfirm">
                          <template v-else>
                            <span class="gs-tt-name sub">#{{ child.name || '未命名标签' }}</span>
                            <span class="gs-tt-count">{{ tagUsage(root.name + '/' + child.name) }} 卡</span>
                            <span class="gs-tt-actions">
                              <span class="gs-tt-act" v-pressable title="提升为根标签" @click.stop="ttUnnest(root.id, child.id)"><Icon name="upload" :size="13" /></span>
                              <span class="gs-tt-act" v-pressable title="重命名" @click.stop="ttRename(child.id)"><Icon name="edit" :size="13" /></span>
                              <span class="gs-tt-act del" v-pressable title="删除" @click.stop="ttRemove(child.id)"><Icon name="trash" :size="13" /></span>
                            </span>
                          </template>
                        </div>
                      </template>
                    </template>
                    <div v-if="!tagTree.length && !ttEditing" class="gs-tt-empty">
                      还没有标签 · 点击下方「＋ 新建根标签」开始搭建你的标签体系
                    </div>
                  </div>
                  <button type="button" class="gs-field-add" @click="ttAddRoot">＋ 新建根标签</button>
                  <button type="button" class="gs-field-add" @click="ttCollectFromCards">⤓ 从卡片收纳标签</button>
                  <div class="gs-field-hint"><Icon name="bulb" :size="13" /> 重命名 / 删除 / 挂载会<b>同步更新卡片上的标签值</b>（子标签以「父/子」路径保存）；删除标签时，卡片上的对应标签一并移除。</div>
                </div>
              </div>

              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">#{{ ttActiveTag || '未选择标签' }}{{ ttActiveTag ? ' · ' + ttRows.length + ' 张' : '' }}</span>
                  <label v-if="ttActiveTag" class="tt-allcheck"><input type="checkbox" :checked="ttAllChecked" @change="toggleTtAll" /> 全选本标签</label>
                  <button v-if="ttPicked.size" type="button" class="gs-btn ai-batch-btn" :disabled="!aiReady" title="对勾选卡片做 AI 批量补全（标签/描述/分类建议）" @click="aiTtEnrich">
                    <AiEntryButton variant="inline" :label="'批量补全(' + ttPicked.size + ')'" />
                  </button>
                  <span class="gs-card-desc">单击选中 · 双击详情 · 拖到左侧标签即移动</span>
                </div>
                <div class="gs-card-body">
                  <div v-if="!ttActiveTag" class="gs-tt-empty">点击左侧标签查看其下卡片</div>
                  <template v-else>
                    <div class="tt-tools">
                      <select v-model="ttCardKind" class="gs-select">
                        <option value="all">全部类型</option>
                        <option value="resource">资源卡</option>
                        <option value="task">任务卡</option>
                        <option value="curiosity">好奇心卡</option>
                        <option value="topic">选题卡</option>
                      </select>
                      <input v-model="ttCardQ" class="gs-tt-input" placeholder="搜索标题 / 链接 / 描述…" />
                      <span v-if="ttPicked.size" class="tt-picked">已选 {{ ttPicked.size }} 张 · 拖到左侧标签移动</span>
                    </div>
                    <div class="tt-list">
                      <div v-for="row in ttRows" :key="row.id" class="tt-card" v-pressable :class="{ selected: ttPicked.has(row.id), dragging: ttCardDragging && ttPicked.has(row.id) }" draggable="true"
                        @click="onTtRowClick(row)" @dblclick="onTtRowDblClick(row)" @dragstart="onTtRowDragStart($event, row)" @dragend="onTtRowDragEnd">
                        <input type="checkbox" class="tt-check" :checked="ttPicked.has(row.id)" @click.stop @change="ttTogglePick(row.id)" />
                        <div class="tt-card-main">
                          <div class="tt-card-title">
                            <Icon v-if="row.kind === 'resource'" name="package" :size="14" />
                            <Icon v-else-if="row.kind === 'task'" name="checksquare" :size="14" />
                            <Icon v-else-if="row.kind === 'topic'" name="target" :size="14" />
                            <Icon v-else name="bulb" :size="14" />
                            {{ row.title }}
                          </div>
                          <div class="tt-card-sub">{{ row.sub }}</div>
                        </div>
                      </div>
                      <EmptyState v-if="!ttRows.length" size="inline" icon="folder" title="该标签下暂无卡片" hint="给卡片打上这个标签后，会在这里列出来" />
                    </div>
                  </template>
                </div>
              </div>
            </div>

            <Drawer :open="!!ttDetail" title="卡片详情" @close="ttDetail = null">
              <template v-if="ttDetail">
                <div class="gs-pd-title">{{ ttDetail.title }}</div>
                <div class="gs-pd-row" v-if="ttDetail.link"><span class="gs-pd-k">链接</span><span class="gs-pd-v">{{ ttDetail.link }}</span></div>
                <div class="gs-pd-row" v-if="ttDetail.desc"><span class="gs-pd-k">描述</span><span class="gs-pd-v">{{ ttDetail.desc }}</span></div>
                <div class="gs-pd-row"><span class="gs-pd-k">类型</span><span class="gs-pd-v">{{ ttDetail.kind === 'resource' ? '资源卡' : ttDetail.kind === 'task' ? '任务卡 · ' + (ttDetail.sub || '待开始') : ttDetail.kind === 'topic' ? '选题卡 · ' + (ttDetail.sub || '') : '好奇心卡 · ' + (ttDetail.sub || '') }}</span></div>
                <div class="gs-pd-row" v-if="ttDetail.tags.length"><span class="gs-pd-k">标签</span><span class="gs-pd-v">#{{ ttDetail.tags.join(' #') }}</span></div>
                <div class="gs-pd-actions">
                  <button v-if="ttDetail.kind === 'resource' && ttDetail.link" type="button" class="gs-btn gs-btn-primary" @click="openCardLink({ link: ttDetail.link })"><Icon name="external" :size="13" /> 打开链接</button>
                  <button type="button" class="gs-btn" @click="ttDetail = null">关闭</button>
                </div>
              </template>
            </Drawer>
          </div>

          <!-- ===== 3. AI 引擎与专家团（V4.15.1 模块化重构） ===== -->
          <div v-if="activePage === 'ai'" class="gs-panel ai-studio">
            <div v-if="aiTray.length" class="ai-tray">
              <div class="ai-tray-head">
                <b>AI 任务 {{ aiTray.length }}</b>
                <span class="ai-tray-hint">关掉抽屉也在后台跑；同一功能再点=回到这份进度，跑完可「<Icon name="refresh" :size="13" /> 重新运行」</span>
                <button type="button" class="gs-btn sm ghost" @click="aiTrayClear">收起已完成</button>
              </div>
              <div v-for="s in aiTray" :key="s.key" class="ai-tray-row">
                <span class="ai-tray-dot" :class="s.phase"></span>
                <span class="ai-tray-t">{{ s.title }}</span>
                <span class="ai-tray-st">{{ s.phase === 'running' ? `跑动中 ${s.secs}s · 投料 ${s.feed.chars} 字 · ${s.feed.calls} 次请求` : s.phase === 'queued' ? '排队中（同时最多 2 个）' : s.phase === 'done' ? (s.savedNote || `完成 · ${s.rows.length} 条 · ${s.secs}s`) : s.phase === 'stopped' ? '已停止（本轮结果作废，可重跑）' : '失败：' + s.err.slice(0, 46) }}</span>
                <button type="button" class="gs-btn sm" @click="aiOpenState(s)">展开</button>
              </div>
            </div>

            <div class="r07-grid-2">
              <div class="gs-card ai-mod-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="plug" :size="13" /> 接入配置</span>
                  <span class="ai-status-pill" :class="aiReady ? 'ok' : 'warn'">
                    <i class="r07-dot" :class="aiReady ? 'ok' : 'warn'"></i>
                    {{ aiReady ? '已就绪' : '待配置' }}
                  </span>
                </div>
                <div class="gs-card-body ai-form">
                  <p class="ai-card-lead">支持任意 OpenAI 兼容协议接口，API Key 仅保存在本机浏览器存储中。</p>
                  <label class="ai-field"><span>API 地址（baseUrl）</span><input class="gs-input" :value="aiConfig.baseUrl" placeholder="如 https://api.deepseek.com/v1" @change="patchAiConfig({ baseUrl: ($event.target as HTMLInputElement).value })" /></label>
                  <label class="ai-field"><span>API Key</span><input class="gs-input" type="password" :value="aiConfig.apiKey" placeholder="sk-…（仅存本机 chrome.storage）" @change="patchAiConfig({ apiKey: ($event.target as HTMLInputElement).value })" /></label>
                  <label class="ai-field"><span>模型</span>
                    <input class="gs-input" list="ai-model-list" :value="aiConfig.model" placeholder="如 deepseek-chat" @change="patchAiConfig({ model: ($event.target as HTMLInputElement).value })" />
                    <datalist id="ai-model-list"><option v-for="m in aiModels" :key="m" :value="m" /></datalist>
                  </label>
                  <div class="ai-form-row ai-form-foot">
                    <button type="button" class="gs-btn" :disabled="aiBusy !== '' || !aiConfig.baseUrl || !aiConfig.apiKey" @click="aiFetchModels"><Icon v-if="aiBusy !== 'models'" name="download" :size="13" /> {{ aiBusy === 'models' ? '拉取中…' : '拉取模型列表' }}</button>
                    <button type="button" class="gs-btn gs-btn-primary" :disabled="aiBusy !== '' || !aiReady" @click="aiTestConn"><Icon v-if="aiBusy !== 'test'" name="zap" :size="13" /> {{ aiBusy === 'test' ? '测试中…' : '测试连接' }}</button>
                    <template v-if="aiMsg">
                      <span class="ai-msg" :class="aiMsgKind">
                        <Icon :name="aiMsgKind === 'success' ? 'check' : 'warn'" :size="12" />
                        {{ aiMsg }}
                      </span>
                      <button v-if="aiMsgKind === 'error' && aiReady" type="button" class="ai-retry-link" :disabled="aiBusy !== ''" @click="aiTestConn">再次测试</button>
                    </template>
                  </div>
                </div>
              </div>

              <div class="gs-card ai-mod-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="contact" :size="13" /> 关于我（全局画像）</span>
                  <span class="ai-status-pill subtle">自动注入所有 AI 场景</span>
                </div>
                <div class="gs-card-body ai-form">
                  <p class="ai-card-lead">描述你的核心身份、长期主线与偏好表达风格，让每次诊断与建议直击要害。</p>
                  <textarea class="ai-textarea ai-about-box" rows="5" :value="aiConfig.aboutMe" placeholder="例：在读研究生，主线是毕业论文 + 个人知识体系；建议直接、给可执行动作，不要客套话与空泛鼓励" @change="patchAiConfig({ aboutMe: ($event.target as HTMLTextAreaElement).value })" />
                  <div class="ai-pref-grid">
                    <label class="ai-field">
                      <span>投料深度</span>
                      <select class="gs-input" :value="aiConfig.depth" @change="patchAiConfig({ depth: ($event.target as HTMLSelectElement).value as AiDepth })">
                        <option value="eco">经济档（最小投料）</option>
                        <option value="std">标准档（均衡推荐）</option>
                        <option value="deep">深度档（最大上下文）</option>
                      </select>
                    </label>
                    <label class="ai-field">
                      <span>默认执笔专家</span>
                      <select class="gs-input" title="拆解/生成/优化场景的默认执笔专家" :value="aiConfig.defaultPersona || 'default'" @change="patchAiConfig({ defaultPersona: ($event.target as HTMLSelectElement).value })">
                        <option value="default">场景内置角色</option>
                        <option v-for="p in aiPersonas.filter(x => personaOverrides()[x.id]?.enabled !== false)" :key="p.id" :value="p.id">{{ p.icon }} {{ p.name }} 执笔</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <!-- 深度诊断专家团：模块化卡片网格 -->
            <div class="gs-card ai-mod-card">
              <div class="gs-card-header">
                <div class="ai-head-stack">
                  <span class="gs-card-title"><Icon name="brain" :size="13" /> 深度诊断专家团</span>
                  <span class="gs-card-desc">整库结构摘要投喂所选专家，勾选采纳即生成跟进任务卡</span>
                </div>
                <div class="ai-head-right">
                  <span class="ai-status-pill subtle">已选 <b>{{ aiPersonaSel.length }}</b> / {{ aiPersonas.length }} 位出诊</span>
                  <button type="button" class="gs-btn gs-btn-primary sm" :disabled="!aiReady || !aiPersonaSel.length" @click="aiDiagnose">
                    <Icon name="brain" :size="12" /> 一键诊断
                  </button>
                </div>
              </div>
              <div class="gs-card-body ai-experts-body">
                <div class="ai-guide-bar">
                  <span class="ai-step-chip"><i>1</i> 完成接入并测试通过</span>
                  <span class="ai-step-arrow" aria-hidden="true">›</span>
                  <span class="ai-step-chip"><i>2</i> 勾选本轮出诊专家并按需调参</span>
                  <span class="ai-step-arrow" aria-hidden="true">›</span>
                  <span class="ai-step-chip"><i>3</i> 点击一键诊断生成可执行跟进卡</span>
                </div>

                <div class="ai-expert-grid">
                  <article
                    v-for="p in aiPersonas"
                    :key="p.id"
                    class="ai-expert-card"
                    :class="{
                      selected: aiPersonaSel.includes(p.id),
                      disabled: aiPersonaCfg(p.id)?.enabled === false,
                      editing: aiEditP === p.id,
                    }"
                  >
                    <header class="ai-exp-head">
                      <span class="ai-exp-avatar" aria-hidden="true">{{ p.icon || '✦' }}</span>
                      <div class="ai-exp-id">
                        <div class="ai-exp-title-row">
                          <h3 class="ai-exp-name">{{ p.name }}</h3>
                          <span class="ai-exp-badge" :class="p.id.startsWith('custom-') ? 'custom' : 'builtin'">
                            {{ p.id.startsWith('custom-') ? '自建' : '内置' }}
                          </span>
                          <span v-if="aiPersonaCfg(p.id)?.enabled === false" class="ai-exp-badge off">已停用</span>
                        </div>
                      </div>
                      <div class="ai-exp-actions">
                        <label class="ai-exp-pick" :class="{ on: aiPersonaSel.includes(p.id) }" :title="aiPersonaSel.includes(p.id) ? '本轮出诊中，点击取消' : '勾选加入本轮出诊'">
                          <input type="checkbox" :checked="aiPersonaSel.includes(p.id)" @change="aiTogglePersona(p.id)" />
                          <span>{{ aiPersonaSel.includes(p.id) ? '出诊中' : '出诊' }}</span>
                        </label>
                        <button
                          type="button"
                          class="ai-exp-ico-btn"
                          :class="{ on: aiEditP === p.id }"
                          title="调整该专家：出诊启停 / 行文风格 / 人设与关注面"
                          @click="aiEditP = aiEditP === p.id ? '' : p.id"
                        ><Icon name="settings" :size="13" /></button>
                        <button
                          v-if="p.id.startsWith('custom-')"
                          type="button"
                          class="ai-exp-ico-btn danger"
                          title="删除该自建专家"
                          @click="aiRemovePersona(p.id)"
                        ><Icon name="x" :size="13" /></button>
                      </div>
                    </header>

                    <p class="ai-exp-brief">{{ p.brief || '未填写人设简介' }}</p>

                    <div class="ai-exp-focus">
                      <span class="ai-exp-focus-k">关注面</span>
                      <span class="ai-exp-focus-v">{{ p.focus || '默认关注全局结构与执行闭环' }}</span>
                    </div>

                    <div v-if="aiPersonaCfg(p.id)?.style" class="ai-exp-style-pill">
                      <Icon name="sparkle" :size="11" /> 风格：{{ aiPersonaCfg(p.id)?.style }}
                    </div>

                    <div v-if="aiEditP === p.id" class="ai-exp-editor">
                      <div class="ai-exp-editor-head">
                        <label class="ai-persona">
                          <input type="checkbox" :checked="aiPersonaCfg(p.id)?.enabled !== false" @change="aiPatchPersona(p.id, { enabled: ($event.target as HTMLInputElement).checked })" />
                          <span>参与会诊与执笔</span>
                        </label>
                        <button
                          v-if="!p.id.startsWith('custom-')"
                          type="button"
                          class="ai-exp-reset"
                          title="清空覆盖，恢复内置默认人设与关注面"
                          @click="aiPatchPersona(p.id, { brief: '', focus: '' })"
                        ><Icon name="rotateccw" :size="12" /> 恢复内置默认</button>
                      </div>
                      <label class="ai-field">
                        <span>行文风格覆盖（可选）</span>
                        <input class="gs-input" placeholder="如：直说问题、只给三个动作、少用形容词" :value="aiPersonaCfg(p.id)?.style || ''" maxlength="120" @change="aiPatchPersona(p.id, { style: ($event.target as HTMLInputElement).value })" />
                      </label>
                      <template v-if="!p.id.startsWith('custom-')">
                        <label class="ai-field">
                          <span>人设覆盖（留空=内置默认）</span>
                          <textarea class="ai-textarea" rows="2" :value="p.brief" maxlength="120" @change="aiPatchPersona(p.id, { brief: ($event.target as HTMLTextAreaElement).value })" />
                        </label>
                        <label class="ai-field">
                          <span>关注面覆盖（留空=内置默认）</span>
                          <textarea class="ai-textarea" rows="2" :value="p.focus" maxlength="200" @change="aiPatchPersona(p.id, { focus: ($event.target as HTMLTextAreaElement).value })" />
                        </label>
                      </template>
                      <template v-else>
                        <div class="ai-pedit-row">
                          <label class="ai-field"><span>专家名</span><input class="gs-input" :value="p.name" maxlength="12" placeholder="专家名" @change="aiCustomPatch(p.id, 'name', ($event.target as HTMLInputElement).value)" /></label>
                          <label class="ai-field"><span>人设一句话</span><input class="gs-input" :value="p.brief" maxlength="40" placeholder="人设一句话" @change="aiCustomPatch(p.id, 'brief', ($event.target as HTMLInputElement).value)" /></label>
                        </div>
                        <label class="ai-field"><span>关注面</span><input class="gs-input" :value="p.focus" maxlength="120" placeholder="它体检/执笔时盯什么" @change="aiCustomPatch(p.id, 'focus', ($event.target as HTMLInputElement).value)" /></label>
                      </template>
                    </div>
                  </article>
                </div>

                <!-- 独立模块化：自建专属专家 -->
                <div class="ai-expert-create">
                  <div class="ai-create-head">
                    <b><Icon name="plus" :size="13" /> 自建专属专家</b>
                    <span>按你的专业领域定制专属体检与执笔角色</span>
                  </div>
                  <div class="ai-create-grid">
                    <label class="ai-field">
                      <span>专家名称</span>
                      <input class="gs-input" v-model="aiNewP.name" placeholder="如：财务顾问 / 产品评审" maxlength="12" />
                    </label>
                    <label class="ai-field">
                      <span>人设定位（可选）</span>
                      <input class="gs-input" v-model="aiNewP.brief" placeholder="一句话描述它的经验与性格" maxlength="40" />
                    </label>
                    <label class="ai-field">
                      <span>体检关注面</span>
                      <input class="gs-input" v-model="aiNewP.focus" placeholder="它每次诊断时重点盯什么" maxlength="120" />
                    </label>
                    <button type="button" class="gs-btn gs-btn-primary ai-create-submit" @click="aiAddPersona">＋ 添加专家</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 库内治理与成文：3 列模块化动作卡 -->
            <div class="gs-card ai-mod-card">
              <div class="gs-card-header">
                <span class="gs-card-title"><Icon name="compass" :size="13" /> 库内治理与成文</span>
                <span class="gs-card-desc">主动型场景 · 一键触发后在独立评审抽屉查看结果</span>
              </div>
              <div class="gs-card-body">
                <div class="ai-gov-grid">
                  <div class="ai-gov-card">
                    <div class="ai-gov-top">
                      <span class="ai-gov-ico"><Icon name="trash" :size="15" /></span>
                      <div>
                        <b>回收站捞回</b>
                        <p>扫描回收站中的历史卡片，识别值得复活的高价值素材与任务。</p>
                      </div>
                    </div>
                    <button type="button" class="gs-btn ai-gov-btn" :disabled="!aiReady" @click="aiTrashRescue">启动回收站捞回</button>
                  </div>

                  <div class="ai-gov-card">
                    <div class="ai-gov-top">
                      <span class="ai-gov-ico"><Icon name="calendar" :size="15" /></span>
                      <div>
                        <b>本周回顾</b>
                        <p>汇总近 7 天真实推进、任务闭环与资源沉淀，生成结构化周评。</p>
                      </div>
                    </div>
                    <button type="button" class="gs-btn ai-gov-btn" :disabled="!aiReady" @click="aiWeeklyReview">生成本周回顾</button>
                  </div>

                  <div class="ai-gov-card">
                    <div class="ai-gov-top">
                      <span class="ai-gov-ico"><Icon name="filetext" :size="15" /></span>
                      <div>
                        <b>成果文稿</b>
                        <p>按指定体裁把库内实践整理为对外可发布的分享稿或结项说明。</p>
                      </div>
                    </div>
                    <div class="ai-gov-deliver">
                      <input class="gs-input" type="text" v-model="aiGenre" placeholder="体裁（可留空）：公众号短文 / 分享稿…" @keydown.enter.prevent="aiDeliver" />
                      <button type="button" class="gs-btn gs-btn-primary" :disabled="!aiReady" @click="aiDeliver">生成</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <p class="gs-field-hint">隐私与性能口径：仅投本场景相关实体文本（KB 级），附件本体与其它数据不出本机；全部手动触发、无常驻轮询；AI 建议不入库，勾选采纳才落。</p>
          </div>

          <!-- ===== 4. 洞察报告模板 ===== -->
          <div v-if="activePage === 'insightTemplate'" class="gs-panel">
            <div class="gs-page-header">
              <div class="gs-page-title"><AiEntryButton variant="inline" large label="洞察报告模板" /> <span class="gs-dash-en">TEMPLATE</span></div>
              <div class="gs-page-desc">定义 AI 洞察报告的标题格式、章节结构与写作要求 · 模板只影响之后生成的报告，历史报告按生成时的版本阅读</div>
            </div>
            <div class="gs-card">
              <div class="gs-card-header"><span class="gs-card-title"><Icon name="sparkle" :size="12" /> 模板结构</span><span class="gs-card-desc">模板存本机独立键，不随数据导出包外发、不进云同步</span></div>
              <div class="gs-card-body">
                <InsightTemplateEditor />
              </div>
            </div>
          </div>

          <!-- ===== 5. 数据与同步 ===== -->
          <SettingsDataManagement
            v-if="activePage === 'data'"
            :key="dataTabRev"
            :format-bytes="formatBytes"
            :ai-ready="aiReady"
            :ai-enrich-ids="aiEnrichIds"
            :initial-tab="dataManagementTab"
          />

          <!-- ===== 6. 回收站 ===== -->
          <RecycleBin v-if="activePage === 'recycle'" embedded @navigate="router.push($event)" />

          <!-- ===== 7. 重置与回滚 ===== -->
          <SettingsResetPanel v-if="activePage === 'reset'" />

          <!-- ===== 8. 扩展与快捷键 ===== -->
          <div v-if="activePage === 'extension'" class="gs-panel">
            <div class="r07-seg-bar" role="tablist" aria-label="扩展与快捷键">
              <button
                type="button"
                role="tab"
                :aria-selected="extSubTab === 'extension'"
                class="r07-seg-tab"
                :class="{ active: extSubTab === 'extension' }"
                @click="extSubTab = 'extension'"
              >
                <Icon name="settings" :size="13" /> 浏览器扩展
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="extSubTab === 'shortcuts'"
                class="r07-seg-tab"
                :class="{ active: extSubTab === 'shortcuts' }"
                @click="extSubTab = 'shortcuts'"
              >
                <Icon name="zap" :size="13" /> 快捷键设置
              </button>
            </div>
            <SettingsExtensionPanel
              v-if="extSubTab === 'extension'"
              :runtime-version="runtimeVersion"
              :shortcuts-url="shortcutsUrl"
            />
            <SettingsShortcutsPanel
              v-else
              :shortcuts-url="shortcutsUrl"
              :ws-display-name-of="wsDisplayNameOf"
            />
          </div>

          <!-- ===== 9. 关于与产品文档 ===== -->
          <div v-if="activePage === 'about'" class="gs-panel">
            <div class="r07-seg-bar" role="tablist" aria-label="关于与产品文档">
              <button
                type="button"
                role="tab"
                :aria-selected="aboutSubTab === 'about'"
                class="r07-seg-tab"
                :class="{ active: aboutSubTab === 'about' }"
                @click="aboutSubTab = 'about'"
              >
                <Icon name="question" :size="13" /> 关于与存储
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="aboutSubTab === 'changelog'"
                class="r07-seg-tab"
                :class="{ active: aboutSubTab === 'changelog' }"
                @click="aboutSubTab = 'changelog'"
              >
                <Icon name="clipboard" :size="13" /> 更新日志
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="aboutSubTab === 'manual'"
                class="r07-seg-tab"
                :class="{ active: aboutSubTab === 'manual' }"
                @click="aboutSubTab = 'manual'"
              >
                <Icon name="book" :size="13" /> 使用手册
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="aboutSubTab === 'letter'"
                class="r07-seg-tab"
                :class="{ active: aboutSubTab === 'letter' }"
                @click="aboutSubTab = 'letter'"
              >
                <Icon name="mail" :size="13" /> 一封信
              </button>
            </div>

            <SettingsAboutPanel
              v-if="aboutSubTab === 'about'"
              :logo-url="logoUrl"
              :runtime-version="runtimeVersion"
              :bytes-in-use="bytesInUse"
              :unlimited-storage="unlimitedStorage"
              :save-error="saveError"
              @dismiss-save-error="markSaveErrorRead"
              @toast="showToast"
            />
            <SettingsChangelogPanel
              v-else-if="aboutSubTab === 'changelog'"
              :runtime-version="runtimeVersion"
              :ordered-changelog="orderedChangelog"
            />
            <SettingsManualPanel v-else-if="aboutSubTab === 'manual'" />
            <SettingsLetterPanel v-else />
          </div>
        </div>
      </div>
    </main>

    <!-- AI 建议评审抽屉 -->
    <AiSuggestionDrawer v-if="aiJob" :job="aiJob" :job-key="aiJobKey || undefined" @close="aiJobClosed" />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'GlobalSettingsView' })
import Icon from '@/shared/components/Icon.vue'
import EmptyState from '@/shared/components/EmptyState.vue'
import RailResizer from '@/shared/components/RailResizer.vue'
import { wsDisplayNameOf } from '@/shared/utils/wsName'
import { showToast } from '@/shared/components/toast'
import FieldEditor from './FieldEditor.vue'
import { aiConfig, patchAiConfig, aiReady, type AiDepth } from '@/shared/ai/config'
import { personaOverrides } from '@/shared/ai/scenarios'
import SettingsLetterPanel from './settings/SettingsLetterPanel.vue'
import SettingsManualPanel from './settings/SettingsManualPanel.vue'
import SettingsChangelogPanel from './settings/SettingsChangelogPanel.vue'
import SettingsAboutPanel from './settings/SettingsAboutPanel.vue'
import SettingsResetPanel from './settings/SettingsResetPanel.vue'
import SettingsExtensionPanel from './settings/SettingsExtensionPanel.vue'
import SettingsDataManagement from './settings/SettingsDataManagement.vue'
import RecycleBin from './RecycleBin.vue'
import SettingsShortcutsPanel from './settings/SettingsShortcutsPanel.vue'
import TopicStatusEditor from './settings/TopicStatusEditor.vue'
import TaskStatusEditor from './settings/TaskStatusEditor.vue'
import InsightTemplateEditor from './settings/InsightTemplateEditor.vue'
import MigrateReportCard from '../components/MigrateReportCard.vue'
import Drawer from '@/shared/components/Drawer.vue'
import AiSuggestionDrawer from '@/newtab/components/AiSuggestionDrawer.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import { useGlobalSettings } from './useGlobalSettings'

const {
  logoUrl, router, shortcutsUrl, activePage,
  railCollapsed, toggleRail, railResize, stageScrollEl,
  onNavClick, cardModelTab, cardModelTabs, dataManagementTab, dataTabRev,
  extSubTab, aboutSubTab, activeBreadcrumb, navGroups,
  runtimeVersion, orderedChangelog, bytesInUse, unlimitedStorage, saveError,
  assetStats, cloudStatusText, cloudStatusOk, quotaPercent, recycleCount, tagTotalCount, aiStatusLabel,
  searchQuery, searchOpen, searchWrapEl, searchInputEl, searchResults, jumpToSetting, openBrowserShortcuts,
  refreshStorage, markSaveErrorRead, formatBytes, saveErrorLabel, fields, onFieldChange,
  previewMode, previewModes, previewModeLabel, resourcePreviewHtml,
  tagTree, ttCollapsed, ttEditing, ttFlashId, vFocus,
  safeChildren, tagDepth, tagUsage, ttToggle, ttAddRoot,
  ttAddChild, ttActiveTag, ttCardKind, ttCardQ, ttPicked,
  ttDropTarget, ttCardDragging, ttDetail, selectTtTag,
  ttTogglePick, ttRows, onTtRowClick, ttAllChecked, toggleTtAll,
  aiJob, aiJobKey, aiModels, aiBusy, aiMsg, aiMsgKind, aiGenre, aiPersonas,
  aiPersonaSel, aiNewP, aiAddPersona, aiRemovePersona, aiEditP,
  aiPersonaCfg, aiPatchPersona, aiCustomPatch, aiTray,
  aiOpenState, aiTrayClear, aiTagGovern, aiReviseBak, aiTagRevise,
  aiJobClosed, aiRestoreRevise, aiTrashRescue, aiWeeklyReview,
  aiDeliver, aiFetchModels, aiTestConn, aiTogglePersona,
  aiTtEnrich, aiEnrichIds, aiDiagnose, onTtRowDblClick,
  onTtRowDragStart, onTtRowDragEnd, openCardLink, ttRename,
  ttConfirm, ttCancel, ttRemove, ttDragStart, ttDragEnd,
  ttDrop, ttUnnest, ttCollectFromCards,
} = useGlobalSettings()
</script>

<style src="./settings/base.css"></style>

<style scoped src="./settings/GlobalSettings.css"></style>
