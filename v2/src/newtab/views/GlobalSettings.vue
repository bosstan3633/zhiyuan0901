<template>
  <div
    class="r07-layout"
    :class="{ 'is-resizing': railResize.dragging.value }"
    :style="railResize.railStyle.value"
  >
    <!-- ===== 左侧设置指挥栏（可折叠 + 自由拖拽调宽 236–480px） ===== -->
    <aside class="r07-rail" :class="{ collapsed: railCollapsed }" aria-label="设置中心指挥栏">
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
        <!-- Zone 1：资源与 AI 就绪北极星卡 -->
        <section class="r07-health-card" aria-label="系统与 AI 状态">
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
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('ai')">
              <span><i class="r07-dot" :class="aiConfig.captureEnrich !== false ? 'ok' : 'warn'"></i>自动直写</span>
              <b>{{ aiConfig.captureEnrich !== false ? '免审核 · 开启' : '手动触发' }}</b>
            </button>
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('data', 'cloud')">
              <span><i class="r07-dot" :class="cloudStatusOk ? 'ok' : 'warn'"></i>云同步</span>
              <b>{{ cloudStatusText }}</b>
            </button>
            <button type="button" class="r07-hc-cell" @click="jumpToSetting('recycle')">
              <span><i class="r07-dot" :class="recycleCount > 0 ? 'warn' : 'ok'"></i>回收站</span>
              <b>{{ recycleCount > 0 ? `${recycleCount} 项待清` : '已清空' }}</b>
            </button>
          </div>
        </section>

        <!-- Zone 2：3 大设置域 7 项精简导航 -->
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
              <span v-if="item.key === 'ai'" class="r07-nav-pill" :class="aiReady ? 'ok' : 'warn'">
                {{ aiReady ? '就绪' : '待配' }}
              </span>
              <span v-else-if="item.key === 'cards'" class="r07-nav-pill">{{ (fields.resource || []).length }} 字段</span>
              <span v-else-if="item.key === 'tags'" class="r07-nav-pill">{{ tagTotalCount }} 标签</span>
              <span v-else-if="item.key === 'data'" class="r07-nav-pill" :class="{ ok: cloudStatusOk }">
                {{ cloudStatusOk ? '已同步' : `${assetStats.count} 附件` }}
              </span>
              <span v-else-if="item.key === 'recycle' && recycleCount > 0" class="r07-nav-pill warn">{{ recycleCount }}</span>
              <span v-else-if="item.key === 'system'" class="r07-nav-pill">V{{ runtimeVersion }}</span>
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
              {{ saveError ? saveErrorLabel(saveError.kind) : '本地单源写入正常' }}
            </span>
            <button v-if="saveError" type="button" class="r07-sentinel-link" @click="markSaveErrorRead">已阅</button>
            <span v-else class="r07-sentinel-ver">{{ liveResourceCount }} 张资源</span>
          </div>
          <div class="r07-sentinel-acts">
            <button type="button" class="r07-sentinel-btn" @click="jumpToSetting('data', 'package')">
              <Icon name="download" :size="12" /> 备份数据包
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
      label="左右拖动调整设置指挥栏宽度，双击复位 288px"
      @start="railResize.startDrag"
      @reset="railResize.resetWidth"
      @keydown="railResize.onKeydown"
    />

    <!-- ===== 右侧主舞台 ===== -->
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
          <button type="button" class="r07-back-pill" v-pressable @click="router.push('/')">← 返回资源库</button>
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
            placeholder="搜索设置项（判断依据、自动直写、书签、云同步…）"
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
          <template v-if="activePage === 'ai'">
            <button type="button" class="gs-btn" :disabled="aiBusy !== '' || !aiReady" @click="aiTestConn">
              <Icon name="zap" :size="13" /> 测试连接
            </button>
            <button
              v-if="batchEnrichBusy"
              type="button"
              class="gs-btn gs-btn-danger"
              @click="stopBatchAutoEnrich"
            >
              停止 · {{ batchEnrichLabel }}
            </button>
            <button
              v-else
              type="button"
              class="gs-btn gs-btn-primary"
              :disabled="!aiReady || pendingEnrichCount === 0"
              @click="runPendingAutoEnrich"
            >
              ✦ {{ pendingEnrichCount > 0 ? `补齐 ${pendingEnrichCount} 张待赋能卡` : '全库已赋能' }}
            </button>
          </template>
          <template v-else-if="activePage === 'tags'">
            <button type="button" class="gs-btn" :disabled="!aiReady" @click="aiTagGovern">
              <AiEntryButton variant="inline" label="标签体检" />
            </button>
            <button type="button" class="gs-btn gs-btn-primary" :disabled="!aiReady" @click="aiTagRevise">
              <AiEntryButton variant="inline" label="整体梳理" />
            </button>
          </template>
          <template v-else-if="activePage === 'extension'">
            <button type="button" class="gs-btn gs-btn-primary" @click="openBrowserShortcuts">
              <Icon name="external" :size="13" /> 浏览器快捷键页
            </button>
          </template>
          <template v-else-if="activePage === 'system'">
            <button type="button" class="gs-btn" @click="jumpToSetting('data', 'package')">
              <Icon name="download" :size="13" /> 先导出备份
            </button>
            <button type="button" class="gs-btn" @click="refreshStorage">
              <Icon name="refresh" :size="13" /> 刷新读数
            </button>
          </template>
        </div>
      </header>

      <div ref="stageScrollEl" class="r07-stage-scroll">
        <div class="r07-stage-inner">
          <!-- =======================================================
               1. 判断依据与 AI 引擎（V5 默认首屏）
               ======================================================= -->
          <div v-if="activePage === 'ai'" class="gs-panel ai-studio">
            <div class="gs-page-header">
              <div class="gs-page-title">
                <AiEntryButton variant="inline" large label="判断依据与 AI 引擎" />
                <span class="ai-status-pill" :class="aiReady ? 'ok' : 'warn'">
                  <i class="r07-dot" :class="aiReady ? 'ok' : 'warn'"></i>
                  {{ aiReady ? `已连通 · ${aiConfig.model}` : '待配置模型' }}
                </span>
              </div>
              <div class="gs-page-desc">用两段原则告诉 AI 什么资源值得留、在什么场景用；由你触发后，AI 免人工审核直接完成打标、链接理解与场景说明</div>
            </div>

            <!-- V5.2 三大 AI 赋能场景总览 -->
            <div class="v5-ai-scene-grid">
              <div class="v5-ai-scene-card">
                <div class="v5-ai-scene-top">
                  <b>✦ 资源卡免审核直写</b>
                  <span class="ai-status-pill subtle">{{ aiConfig.captureEnrich !== false ? '已开启' : '手动触发' }}</span>
                </div>
                <p>自动读取公开网页与 README，直写「它是什么 / 有什么用」与标签，完整保留人工笔记与人工标签。</p>
              </div>
              <div class="v5-ai-scene-card">
                <div class="v5-ai-scene-top">
                  <b>✦ 好奇心自动关联资源</b>
                  <span class="ai-status-pill subtle">{{ aiReady ? 'AI 语义精排' : '本地关键词降级' }}</span>
                </div>
                <p>在好奇心详情页一键触发，自动从资源池匹配 1–5 张最相关资源卡并附带求证理由。</p>
              </div>
              <div class="v5-ai-scene-card">
                <div class="v5-ai-scene-top">
                  <b>✦ 周期盘点与沉睡激活</b>
                  <span class="ai-status-pill subtle">{{ coolingDays }} 天冷却阈值</span>
                </div>
                <p>结合下方两段判断依据，在资源池顶部与画像页持续唤醒高价值沉睡资料。</p>
              </div>
            </div>

            <div class="r07-grid-2">
              <!-- 左卡：资源判断依据 -->
              <div class="gs-card ai-mod-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="contact" :size="13" /> 资源判断依据</span>
                  <span class="ai-status-pill subtle">与首页实时同步</span>
                </div>
                <div class="gs-card-body ai-form">
                  <label class="ai-field">
                    <span class="v5-field-head">
                      <span>1. 长期看重什么？</span>
                      <small>愿景、价值观、选材原则</small>
                    </span>
                    <textarea
                      class="ai-textarea"
                      rows="3"
                      :value="aiConfig.longTermBasis || aiConfig.aboutMe"
                      placeholder="例：偏爱高复用、可落地的工程实践与清晰架构设计，拒绝空泛概念堆砌。"
                      @change="saveResourceJudgeBasis(($event.target as HTMLTextAreaElement).value, aiConfig.nowFocusBasis || '', aiConfig.extraContext || '')"
                    />
                  </label>
                  <label class="ai-field">
                    <span class="v5-field-head">
                      <span>2. 现在在解决什么？</span>
                      <small>近期重点、项目目标或研究课题</small>
                    </span>
                    <textarea
                      class="ai-textarea"
                      rows="3"
                      :value="aiConfig.nowFocusBasis"
                      placeholder="例：推进核心产品方案、打磨高密度桌面交互与自动化工作流。"
                      @change="saveResourceJudgeBasis(aiConfig.longTermBasis || aiConfig.aboutMe || '', ($event.target as HTMLTextAreaElement).value, aiConfig.extraContext || '')"
                    />
                  </label>
                  <label class="ai-field">
                    <span class="v5-field-head">
                      <span>3. 补充个人背景片段（可选）</span>
                      <small>可粘贴 Obsidian 方向摘要或角色背景</small>
                    </span>
                    <textarea
                      class="ai-textarea"
                      rows="2"
                      :value="aiConfig.extraContext || ''"
                      placeholder="例：Obsidian 保存完整日记与任务，知源只留用于资源筛选与复用的几条核心上下文。"
                      @change="saveResourceJudgeBasis(aiConfig.longTermBasis || aiConfig.aboutMe || '', aiConfig.nowFocusBasis || '', ($event.target as HTMLTextAreaElement).value)"
                    />
                  </label>
                </div>
              </div>

              <!-- 右卡：模型接入配置 -->
              <div class="gs-card ai-mod-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="plug" :size="13" /> 模型接入配置</span>
                  <span class="ai-status-pill" :class="aiReady ? 'ok' : 'warn'">
                    {{ aiReady ? '仅存本机 zy_ai_v1' : '待配置' }}
                  </span>
                </div>
                <div class="gs-card-body ai-form">
                  <p class="ai-card-lead">支持任意 OpenAI 兼容协议接口，API Key 仅保存在本机独立存储键中，绝不随数据包外发。</p>
                  <div class="v5-preset-row" aria-label="常用模型快捷预设">
                    <span class="v5-preset-label">快捷填入</span>
                    <button type="button" class="v5-preset-chip" @click="patchAiConfig({ baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' })">DeepSeek</button>
                    <button type="button" class="v5-preset-chip" @click="patchAiConfig({ baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' })">Kimi</button>
                    <button type="button" class="v5-preset-chip" @click="patchAiConfig({ baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' })">通义千问</button>
                    <button type="button" class="v5-preset-chip" @click="patchAiConfig({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' })">OpenAI</button>
                  </div>
                  <label class="ai-field">
                    <span>API 地址（baseUrl）</span>
                    <input
                      class="gs-input"
                      :value="aiConfig.baseUrl"
                      placeholder="如 https://api.deepseek.com/v1"
                      @change="patchAiConfig({ baseUrl: ($event.target as HTMLInputElement).value })"
                    />
                  </label>
                  <label class="ai-field">
                    <span>API Key</span>
                    <input
                      class="gs-input"
                      type="password"
                      :value="aiConfig.apiKey"
                      placeholder="sk-…（仅存本机 chrome.storage）"
                      @change="patchAiConfig({ apiKey: ($event.target as HTMLInputElement).value })"
                    />
                  </label>
                  <label class="ai-field">
                    <span>推理模型</span>
                    <input
                      class="gs-input"
                      list="ai-model-list"
                      :value="aiConfig.model"
                      placeholder="如 deepseek-chat"
                      @change="patchAiConfig({ model: ($event.target as HTMLInputElement).value })"
                    />
                    <datalist id="ai-model-list"><option v-for="m in aiModels" :key="m" :value="m" /></datalist>
                  </label>
                  <div class="ai-pref-grid">
                    <label class="ai-field">
                      <span>投料深度</span>
                      <select
                        class="gs-input"
                        :value="aiConfig.depth"
                        @change="patchAiConfig({ depth: ($event.target as HTMLSelectElement).value as AiDepth })"
                      >
                        <option value="eco">经济档（省 Token · 适合批量）</option>
                        <option value="std">标准档（速度与准确均衡）</option>
                        <option value="deep">深度档（完整正文与 README）</option>
                      </select>
                    </label>
                    <label class="ai-field">
                      <span>批量并发上限</span>
                      <select
                        class="gs-input"
                        :value="aiConfig.batchConcurrency || 3"
                        @change="patchAiConfig({ batchConcurrency: Number(($event.target as HTMLSelectElement).value) || 3 })"
                      >
                        <option :value="2">2 路并行（平稳限流）</option>
                        <option :value="3">3 路并行（推荐）</option>
                        <option :value="5">5 路并行（极速直写）</option>
                      </select>
                    </label>
                  </div>
                  <div class="ai-form-row ai-form-foot">
                    <button
                      type="button"
                      class="gs-btn"
                      :disabled="aiBusy !== '' || !aiConfig.baseUrl || !aiConfig.apiKey"
                      @click="aiFetchModels"
                    >
                      <Icon v-if="aiBusy !== 'models'" name="download" :size="13" />
                      {{ aiBusy === 'models' ? '拉取中…' : '拉取模型列表' }}
                    </button>
                    <button
                      type="button"
                      class="gs-btn gs-btn-primary"
                      :disabled="aiBusy !== '' || !aiReady"
                      @click="aiTestConn"
                    >
                      <Icon v-if="aiBusy !== 'test'" name="zap" :size="13" />
                      {{ aiBusy === 'test' ? '测试中…' : '测试连接' }}
                    </button>
                    <span v-if="aiMsg" class="ai-msg" :class="aiMsgKind">
                      <Icon :name="aiMsgKind === 'success' ? 'check' : 'warn'" :size="12" />
                      {{ aiMsg }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- 第三卡：免审核 AI 自动化与盘点策略 -->
            <div class="gs-card ai-mod-card">
              <div class="gs-card-header">
                <span class="gs-card-title"><Icon name="sparkle" :size="13" /> 免审核 AI 自动化策略</span>
                <span class="gs-card-desc">控制网页采集、公开链接读取、标签直写与首页周期激活行为</span>
              </div>
              <div class="gs-card-body ai-form">
                <div class="r07-grid-2">
                  <div class="v5-toggle-row">
                    <div class="v5-toggle-info">
                      <b>采集后免审核自动直写</b>
                      <span>网页浮层或应用内保存资源后，后台自动补齐「它是什么 / 有什么用」与标签，无需人工确认。</span>
                    </div>
                    <label class="gs-switch">
                      <input
                        type="checkbox"
                        :checked="aiConfig.captureEnrich !== false"
                        @change="patchAiConfig({ captureEnrich: ($event.target as HTMLInputElement).checked })"
                      />
                      <span class="gs-switch-slider"></span>
                    </label>
                  </div>

                  <div class="v5-toggle-row">
                    <div class="v5-toggle-info">
                      <b>打开新标签页自动续跑队列</b>
                      <span>检测上次未完成或失败的待赋能资源卡，自动断点续跑并去重，保持资源库零积压。</span>
                    </div>
                    <label class="gs-switch">
                      <input
                        type="checkbox"
                        :checked="aiConfig.autoResumeQueue !== false"
                        @change="patchAiConfig({ autoResumeQueue: ($event.target as HTMLInputElement).checked })"
                      />
                      <span class="gs-switch-slider"></span>
                    </label>
                  </div>

                  <div class="v5-toggle-row">
                    <div class="v5-toggle-info">
                      <b>公开链接与开源 README 自动读取</b>
                      <span>优先读取官网正文或 GitHub README 并标注读取范围与日期；遇登录墙明确提示并保留原笔记。</span>
                    </div>
                    <label class="gs-switch">
                      <input
                        type="checkbox"
                        :checked="aiConfig.autoFetchLinks !== false"
                        @change="patchAiConfig({ autoFetchLinks: ($event.target as HTMLInputElement).checked })"
                      />
                      <span class="gs-switch-slider"></span>
                    </label>
                  </div>

                  <div class="v5-toggle-row">
                    <div class="v5-toggle-info">
                      <b>标签直写：优先复用词表 + 保护人工标签</b>
                      <span>AI 仅追加 1–3 个高置信度标签，绝不删除或覆盖你手动打上的标签。</span>
                    </div>
                    <label class="gs-switch">
                      <input
                        type="checkbox"
                        :checked="aiConfig.protectManualTags !== false"
                        @change="patchAiConfig({ protectManualTags: ($event.target as HTMLInputElement).checked })"
                      />
                      <span class="gs-switch-slider"></span>
                    </label>
                  </div>
                </div>

                <div class="v5-grid-3">
                  <label class="ai-field">
                    <span>首页「今日值得重用」激活周期</span>
                    <select
                      class="gs-input"
                      :value="aiConfig.activationCycle || 'daily'"
                      @change="patchAiConfig({ activationCycle: ($event.target as HTMLSelectElement).value as 'daily' | 'weekly' | 'manual' })"
                    >
                      <option value="daily">每日打开新标签页自动刷新（推荐）</option>
                      <option value="weekly">每周刷新一批</option>
                      <option value="manual">仅手动点击「换一批」刷新</option>
                    </select>
                  </label>
                  <label class="ai-field">
                    <span>单次激活推荐张数</span>
                    <select
                      class="gs-input"
                      :value="aiConfig.activationCount || 3"
                      @change="patchAiConfig({ activationCount: Number(($event.target as HTMLSelectElement).value) || 3 })"
                    >
                      <option :value="3">3 张（克制高信噪比）</option>
                      <option :value="4">4 张</option>
                      <option :value="6">6 张</option>
                    </select>
                  </label>
                  <label class="ai-field">
                    <span>高价值冷却判定阈值</span>
                    <select
                      class="gs-input"
                      :value="coolingDays"
                      @change="updateCoolingDays(Number(($event.target as HTMLSelectElement).value))"
                    >
                      <option :value="14">14 天未调出</option>
                      <option :value="30">30 天未调出（默认）</option>
                      <option :value="60">60 天未调出</option>
                      <option :value="90">90 天未调出</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>

            <div v-if="aiTray.length" class="ai-tray">
              <div class="ai-tray-head">
                <b>后台 AI 任务 {{ aiTray.length }}</b>
                <span class="ai-tray-hint">关闭抽屉仍继续运行；点击「展开」回到进度</span>
                <button type="button" class="gs-btn sm ghost" @click="aiTrayClear">收起已完成</button>
              </div>
              <div v-for="s in aiTray" :key="s.key" class="ai-tray-row">
                <span class="ai-tray-dot" :class="s.phase"></span>
                <span class="ai-tray-t">{{ s.title }}</span>
                <span class="ai-tray-st">
                  {{ s.phase === 'running' ? `运行中 ${s.secs}s` : s.phase === 'done' ? (s.savedNote || `完成 · ${s.rows.length} 条`) : s.phase === 'stopped' ? '已停止' : s.err.slice(0, 48) }}
                </span>
                <button type="button" class="gs-btn sm" @click="aiOpenState(s)">展开</button>
              </div>
            </div>

            <p class="gs-field-hint">
              隐私与发送边界：全库统计与冷却计算均在本地完成；仅在你触发 AI 赋能或盘点时，将允许读取的标题、链接正文摘要与你的「资源判断依据」发往所配置模型，本地附件本体与 API Key 永不出本机。
            </p>
          </div>

          <!-- =======================================================
               2. 资源卡字段与视图（全面聚焦资源卡）
               ======================================================= -->
          <div v-if="activePage === 'cards'" class="gs-panel">
            <div class="gs-page-header">
              <div class="gs-page-title">
                <Icon name="filetext" :size="13" /> 资源卡字段与视图
                <span class="ai-status-pill subtle">旧任务 / 选题 / 好奇心模型已退役</span>
              </div>
              <div class="gs-page-desc">精简聚焦资源卡核心信息模型，支持人机双写「它是什么 / 有什么用」，并实时预览卡片、列表与时间轴三种视图</div>
            </div>

            <div class="r07-split-editor">
              <!-- 左：资源卡字段编辑器 + 时间轴列数设置 -->
              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">资源卡 · 字段列表</span>
                  <span class="gs-card-desc">拖拽调整顺序，开关控制视图显隐</span>
                </div>
                <div class="gs-card-body">
                  <FieldEditor
                    :fields="fields.resource"
                    card-type="resource"
                    :cross-fields="fields"
                    @change="onFieldChange"
                    @notify="showToast"
                  />
                  <div class="v5-toggle-row" style="margin-top: 12px;">
                    <div class="v5-toggle-info">
                      <b>时间轴视图默认每行卡数</b>
                      <span>与首页资源库时间轴视图联动，支持 4–6 卡高密度切换</span>
                    </div>
                    <select
                      class="gs-select"
                      :value="homeTimelineCols"
                      aria-label="时间轴默认每行卡数"
                      @change="updateHomeTimelineCols(Number(($event.target as HTMLSelectElement).value) as 4 | 5 | 6)"
                    >
                      <option :value="4">4 卡 / 行</option>
                      <option :value="5">5 卡 / 行</option>
                      <option :value="6">6 卡 / 行</option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- 右：卡片 / 列表 / 时间轴三视图实时预览 -->
              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title"><Icon name="eye" :size="13" /> 实时预览 · {{ previewModeLabel }}</span>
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
                  <div class="gs-field-hint" style="margin-top: 12px;">
                    交互口径保持一致：<b>单击卡片打开精简详情抽屉</b>（人机双写「它是什么 / 有什么用」），<b>双击直达原文</b>，悬停右上角一键触发单卡 AI 直写。
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- =======================================================
               3. 两级标签体系（纯资源卡）
               ======================================================= -->
          <div v-if="activePage === 'tags'" class="gs-panel">
            <div class="gs-page-header">
              <div class="gs-page-title">
                <Icon name="tag" :size="13" /> 两级标签体系
                <button
                  v-if="aiReviseBak"
                  type="button"
                  class="gs-btn ai-batch-btn"
                  title="回滚到上次整体梳理之前（标签树与卡片标签全还原）"
                  @click="aiRestoreRevise"
                >
                  <Icon name="rotateccw" :size="13" /> 还原上次梳理
                </button>
              </div>
              <div class="gs-page-desc">资源卡打标与 AI 自动直写的唯一词表来源 · 拖拽根标签可挂载为子标签（同步更新资源卡）· 双击标签行直接改名</div>
            </div>

            <MigrateReportCard />

            <div class="tt-wrap">
              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">标签树（{{ tagTotalCount }} 个）</span>
                  <span class="gs-card-desc">最多两级 · 拖拽挂载</span>
                </div>
                <div class="gs-card-body">
                  <div class="gs-tagtree">
                    <div v-if="ttEditing && !ttEditing.id && !ttEditing.parentId" class="gs-tt-row editing">
                      <span class="gs-tt-ico"><Icon name="tag" :size="13" /></span>
                      <input
                        v-model="ttEditing.value"
                        class="gs-tt-input"
                        v-focus
                        placeholder="输入根标签名称，Enter 确认 · Esc 取消"
                        @keydown.enter.prevent="ttConfirm"
                        @keydown.esc="ttCancel"
                        @blur="ttConfirm"
                      >
                    </div>
                    <template v-for="root in tagTree" :key="root.id">
                      <div
                        class="gs-tt-row"
                        v-pressable
                        :class="{ editing: ttEditing?.id === root.id, flash: ttFlashId === root.id, active: ttActiveTag === root.name, drop: ttDropTarget === root.id }"
                        :data-depth="tagDepth(root.id)"
                        :style="{ paddingLeft: 8 + tagDepth(root.id) * 18 + 'px' }"
                        draggable="true"
                        @dragstart="ttDragStart($event, root.id)"
                        @dragend="ttDragEnd"
                        @dragover.prevent="ttDropTarget = root.id"
                        @dragleave="ttDropTarget === root.id && (ttDropTarget = '')"
                        @drop.prevent="ttDrop($event, root.id)"
                      >
                        <button
                          type="button"
                          class="gs-tt-toggle"
                          :class="{ leaf: !safeChildren(root).length }"
                          :aria-label="ttCollapsed.has(root.id) ? '展开子标签' : '折叠子标签'"
                          @click.stop="ttToggle(root.id)"
                        >{{ ttCollapsed.has(root.id) ? '▸' : '▾' }}</button>
                        <input
                          v-if="ttEditing?.id === root.id"
                          v-model="ttEditing.value"
                          class="gs-tt-input"
                          v-focus
                          @keydown.enter.prevent="ttConfirm"
                          @keydown.esc="ttCancel"
                          @blur="ttConfirm"
                        >
                        <template v-else>
                          <button
                            type="button"
                            class="gs-tt-main-btn"
                            @click="selectTtTag(root.name)"
                            @dblclick="ttRename(root.id)"
                          >
                            <span class="gs-tt-name">#{{ root.name || '未命名标签' }}</span>
                            <span class="gs-tt-count">{{ tagUsage(root.name) }} 卡</span>
                          </button>
                          <span class="gs-tt-actions">
                            <button type="button" class="gs-tt-act" title="添加子标签" aria-label="添加子标签" @click.stop="ttAddChild(root.id)">＋</button>
                            <button type="button" class="gs-tt-act" title="重命名" aria-label="重命名" @click.stop="ttRename(root.id)"><Icon name="edit" :size="13" /></button>
                            <button type="button" class="gs-tt-act del" title="删除" aria-label="删除" @click.stop="ttRemove(root.id)"><Icon name="trash" :size="13" /></button>
                          </span>
                        </template>
                      </div>
                      <div
                        v-if="ttEditing && !ttEditing.id && ttEditing.parentId === root.id"
                        class="gs-tt-row editing"
                        :style="{ paddingLeft: 8 + (tagDepth(root.id) + 1) * 18 + 'px' }"
                      >
                        <span class="gs-tt-ico"><Icon name="tag" :size="13" /></span>
                        <input
                          v-model="ttEditing.value"
                          class="gs-tt-input"
                          v-focus
                          placeholder="输入子标签名称，Enter 确认 · Esc 取消"
                          @keydown.enter.prevent="ttConfirm"
                          @keydown.esc="ttCancel"
                          @blur="ttConfirm"
                        >
                      </div>
                      <template v-if="!ttCollapsed.has(root.id)">
                        <div
                          v-for="child in safeChildren(root)"
                          :key="child.id"
                          class="gs-tt-row subrow"
                          v-pressable
                          :class="{ editing: ttEditing?.id === child.id, flash: ttFlashId === child.id, active: ttActiveTag === root.name + '/' + child.name, drop: ttDropTarget === child.id }"
                          :data-depth="tagDepth(child.id)"
                          :style="{ paddingLeft: 8 + tagDepth(child.id) * 18 + 'px' }"
                          draggable="true"
                          @dragstart="ttDragStart($event, child.id)"
                          @dragend="ttDragEnd"
                          @dragover.prevent="ttDropTarget = child.id"
                          @dragleave="ttDropTarget === child.id && (ttDropTarget = '')"
                          @drop.prevent="ttDrop($event, child.id)"
                        >
                          <input
                            v-if="ttEditing?.id === child.id"
                            v-model="ttEditing.value"
                            class="gs-tt-input"
                            v-focus
                            @keydown.enter.prevent="ttConfirm"
                            @keydown.esc="ttCancel"
                            @blur="ttConfirm"
                          >
                          <template v-else>
                            <button
                              type="button"
                              class="gs-tt-main-btn"
                              @click="selectTtTag(root.name + '/' + child.name)"
                              @dblclick="ttRename(child.id)"
                            >
                              <span class="gs-tt-name sub">#{{ child.name || '未命名标签' }}</span>
                              <span class="gs-tt-count">{{ tagUsage(root.name + '/' + child.name) }} 卡</span>
                            </button>
                            <span class="gs-tt-actions">
                              <button type="button" class="gs-tt-act" title="提升为根标签" aria-label="提升为根标签" @click.stop="ttUnnest(root.id, child.id)"><Icon name="upload" :size="13" /></button>
                              <button type="button" class="gs-tt-act" title="重命名" aria-label="重命名" @click.stop="ttRename(child.id)"><Icon name="edit" :size="13" /></button>
                              <button type="button" class="gs-tt-act del" title="删除" aria-label="删除" @click.stop="ttRemove(child.id)"><Icon name="trash" :size="13" /></button>
                            </span>
                          </template>
                        </div>
                      </template>
                    </template>
                    <div v-if="!tagTree.length && !ttEditing" class="gs-tt-empty">
                      还没有标签 · 点击下方「＋ 新建根标签」或从资源卡一键收纳
                    </div>
                  </div>
                  <button type="button" class="gs-field-add" @click="ttAddRoot">＋ 新建根标签</button>
                  <button type="button" class="gs-field-add" @click="ttCollectFromCards">⤓ 从资源卡收纳标签</button>
                </div>
              </div>

              <div class="gs-card">
                <div class="gs-card-header">
                  <span class="gs-card-title">#{{ ttActiveTag || '未选择标签' }}{{ ttActiveTag ? ' · ' + ttRows.length + ' 张资源卡' : '' }}</span>
                  <div class="ai-head-right">
                    <label v-if="ttActiveTag" class="tt-allcheck">
                      <input type="checkbox" :checked="ttAllChecked" @change="toggleTtAll" /> 全选
                    </label>
                    <button
                      v-if="ttActiveTag && ttRows.length"
                      type="button"
                      class="gs-btn gs-btn-primary sm"
                      :disabled="!aiReady || batchEnrichBusy"
                      title="免人工审核直接对本标签下资源卡执行 AI 赋能"
                      @click="runTagGroupAutoEnrich"
                    >
                      ✦ {{ batchEnrichBusy ? batchEnrichLabel : (ttPicked.size ? `免审核直写 (${ttPicked.size})` : '整组 AI 免审核赋能') }}
                    </button>
                  </div>
                </div>
                <div class="gs-card-body">
                  <div v-if="!ttActiveTag" class="gs-tt-empty">点击左侧标签查看其下资源卡，支持拖拽归类与整组免审核 AI 赋能</div>
                  <template v-else>
                    <div class="tt-tools">
                      <input v-model="ttCardQ" class="gs-input" placeholder="在当前标签下搜索标题、用途或域名…" />
                      <span v-if="ttPicked.size" class="tt-picked">已选 {{ ttPicked.size }} 张 · 可拖到左侧标签移动</span>
                    </div>
                    <div class="tt-list">
                      <div
                        v-for="row in ttRows"
                        :key="row.id"
                        class="tt-card"
                        :class="{ selected: ttPicked.has(row.id), dragging: ttCardDragging && ttPicked.has(row.id) }"
                        draggable="true"
                        @dragstart="onTtRowDragStart($event, row)"
                        @dragend="onTtRowDragEnd"
                      >
                        <input
                          type="checkbox"
                          class="tt-check"
                          :checked="ttPicked.has(row.id)"
                          :aria-label="`选择 ${row.title}`"
                          @change="ttTogglePick(row.id)"
                        />
                        <button
                          type="button"
                          class="tt-card-main-btn"
                          @click="onTtRowClick(row)"
                          @dblclick="onTtRowDblClick(row)"
                        >
                          <div class="tt-card-title">
                            <Icon name="package" :size="14" />
                            {{ row.title }}
                          </div>
                          <div class="tt-card-sub">{{ row.sub }}</div>
                        </button>
                        <button
                          type="button"
                          class="gs-btn sm"
                          @click="openResourceDrawerById(row.id)"
                        >详情</button>
                      </div>
                      <EmptyState v-if="!ttRows.length" size="inline" icon="folder" title="该标签下暂无资源卡" hint="给资源卡打上这个标签后，会在这里列出来" />
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <!-- =======================================================
               4. 数据、附件与云同步
               ======================================================= -->
          <SettingsDataManagement
            v-if="activePage === 'data'"
            :key="dataTabRev"
            :format-bytes="formatBytes"
            :ai-ready="aiReady"
            :ai-enrich-ids="aiEnrichIds"
            :initial-tab="dataManagementTab"
          />

          <!-- =======================================================
               5. 扩展采集与快捷键
               ======================================================= -->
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
                <Icon name="settings" :size="13" /> 网页快捷采集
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

            <div v-if="extSubTab === 'extension'" class="gs-card" style="margin-bottom: 14px;">
              <div class="gs-card-header">
                <span class="gs-card-title"><Icon name="sparkle" :size="13" /> V5 浮层采集免审核联动</span>
              </div>
              <div class="gs-card-body">
                <div class="v5-toggle-row">
                  <div class="v5-toggle-info">
                    <b>网页浮层保存后自动触发免审核 AI 直写</b>
                    <span>任意网页按快捷键保存资源，后台自动补齐「它是什么 / 有什么用」与标签，不打断当前阅读。</span>
                  </div>
                  <label class="gs-switch">
                    <input
                      type="checkbox"
                      :checked="aiConfig.captureEnrich !== false"
                      @change="patchAiConfig({ captureEnrich: ($event.target as HTMLInputElement).checked })"
                    />
                    <span class="gs-switch-slider"></span>
                  </label>
                </div>
              </div>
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

          <!-- =======================================================
               6. 回收站
               ======================================================= -->
          <RecycleBin v-if="activePage === 'recycle'" embedded @navigate="router.push($event)" />

          <!-- =======================================================
               7. 回滚与关于知源（聚合关于 / 重置回滚 / 日志 / 手册 / 一封信）
               ======================================================= -->
          <div v-if="activePage === 'system'" class="gs-panel">
            <div class="r07-seg-bar" role="tablist" aria-label="回滚与关于知源">
              <button
                type="button"
                role="tab"
                :aria-selected="systemSubTab === 'about'"
                class="r07-seg-tab"
                :class="{ active: systemSubTab === 'about' }"
                @click="systemSubTab = 'about'"
              >
                <Icon name="question" :size="13" /> 关于与存储
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="systemSubTab === 'reset'"
                class="r07-seg-tab"
                :class="{ active: systemSubTab === 'reset' }"
                @click="systemSubTab = 'reset'"
              >
                <Icon name="rotateccw" :size="13" /> 重置与回滚
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="systemSubTab === 'changelog'"
                class="r07-seg-tab"
                :class="{ active: systemSubTab === 'changelog' }"
                @click="systemSubTab = 'changelog'"
              >
                <Icon name="clipboard" :size="13" /> 更新日志
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="systemSubTab === 'manual'"
                class="r07-seg-tab"
                :class="{ active: systemSubTab === 'manual' }"
                @click="systemSubTab = 'manual'"
              >
                <Icon name="book" :size="13" /> 使用手册
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="systemSubTab === 'letter'"
                class="r07-seg-tab"
                :class="{ active: systemSubTab === 'letter' }"
                @click="systemSubTab = 'letter'"
              >
                <Icon name="mail" :size="13" /> 一封信
              </button>
            </div>

            <SettingsAboutPanel
              v-if="systemSubTab === 'about'"
              :logo-url="logoUrl"
              :runtime-version="runtimeVersion"
              :bytes-in-use="bytesInUse"
              :unlimited-storage="unlimitedStorage"
              :save-error="saveError"
              @dismiss-save-error="markSaveErrorRead"
              @toast="showToast"
            />
            <SettingsResetPanel v-else-if="systemSubTab === 'reset'" />
            <SettingsChangelogPanel
              v-else-if="systemSubTab === 'changelog'"
              :runtime-version="runtimeVersion"
              :ordered-changelog="orderedChangelog"
            />
            <SettingsManualPanel v-else-if="systemSubTab === 'manual'" />
            <SettingsLetterPanel v-else />
          </div>
        </div>
      </div>
    </main>

    <!-- AI 建议评审抽屉（供标签体检 / 整体梳理复用） -->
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
import { aiConfig, patchAiConfig, saveResourceJudgeBasis, aiReady, type AiDepth } from '@/shared/ai/config'
import SettingsLetterPanel from './settings/SettingsLetterPanel.vue'
import SettingsManualPanel from './settings/SettingsManualPanel.vue'
import SettingsChangelogPanel from './settings/SettingsChangelogPanel.vue'
import SettingsAboutPanel from './settings/SettingsAboutPanel.vue'
import SettingsResetPanel from './settings/SettingsResetPanel.vue'
import SettingsExtensionPanel from './settings/SettingsExtensionPanel.vue'
import SettingsDataManagement from './settings/SettingsDataManagement.vue'
import RecycleBin from './RecycleBin.vue'
import SettingsShortcutsPanel from './settings/SettingsShortcutsPanel.vue'
import MigrateReportCard from '../components/MigrateReportCard.vue'
import AiSuggestionDrawer from '@/newtab/components/AiSuggestionDrawer.vue'
import AiEntryButton from '@/shared/components/AiEntryButton.vue'
import { useGlobalSettings } from './useGlobalSettings'

const {
  logoUrl, router, shortcutsUrl, activePage,
  railCollapsed, toggleRail, railResize, stageScrollEl,
  onNavClick, dataManagementTab, dataTabRev,
  extSubTab, systemSubTab, activeBreadcrumb, navGroups,
  runtimeVersion, orderedChangelog, bytesInUse, unlimitedStorage, saveError,
  assetStats, cloudStatusText, cloudStatusOk, quotaPercent, recycleCount, tagTotalCount, aiStatusLabel,
  liveResourceCount, pendingEnrichCount, coolingDays, updateCoolingDays,
  homeTimelineCols, updateHomeTimelineCols,
  batchEnrichBusy, batchEnrichLabel, runPendingAutoEnrich, runTagGroupAutoEnrich, stopBatchAutoEnrich,
  openResourceDrawerById,
  searchQuery, searchOpen, searchWrapEl, searchInputEl, searchResults, jumpToSetting, openBrowserShortcuts,
  refreshStorage, markSaveErrorRead, formatBytes, saveErrorLabel, fields, onFieldChange,
  previewMode, previewModes, previewModeLabel, resourcePreviewHtml,
  tagTree, ttCollapsed, ttEditing, ttFlashId, vFocus,
  safeChildren, tagDepth, tagUsage, ttToggle, ttAddRoot,
  ttAddChild, ttActiveTag, ttCardQ, ttPicked,
  ttDropTarget, ttCardDragging, selectTtTag,
  ttTogglePick, ttRows, onTtRowClick, ttAllChecked, toggleTtAll,
  aiJob, aiJobKey, aiModels, aiBusy, aiMsg, aiMsgKind,
  aiTray, aiOpenState, aiTrayClear, aiTagGovern, aiReviseBak, aiTagRevise,
  aiJobClosed, aiRestoreRevise, aiFetchModels, aiTestConn,
  aiEnrichIds, onTtRowDblClick, onTtRowDragStart, onTtRowDragEnd,
  ttRename, ttConfirm, ttCancel, ttRemove, ttDragStart, ttDragEnd,
  ttDrop, ttUnnest, ttCollectFromCards,
} = useGlobalSettings()
</script>

<style src="./settings/base.css"></style>

<style scoped src="./settings/GlobalSettings.css"></style>
