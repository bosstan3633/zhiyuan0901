<template>
  <div class="gs-panel">
    <div class="gs-page-header">
      <div class="gs-page-title">快捷键设置</div>
      <div class="gs-page-desc"><Icon name="bulb" :size="13"/> 系统级快捷键统一在浏览器扩展快捷键页配置；支持在此自定义「一键展开 / 折叠当前页面左侧模块」快捷键，应用内快捷键开箱即用</div>
    </div>

    <!-- V4.15.0：一键展开 / 折叠当前页面左侧模块（应用内自定义 + 浏览器全局命令双通道） -->
    <div class="gs-card">
      <div class="gs-card-header">
        <span class="gs-card-title">一键展开 / 折叠左侧模块（自适应当前页面）</span>
        <span class="gs-card-desc">在调度台、方向台、画像洞察、策展台、设置页中按下快捷键，自动展开或折叠当前页的左侧模块</span>
      </div>
      <div class="gs-card-body">
        <div class="gs-setting-row">
          <div class="gs-sr-stack">
            <span class="gs-sr-label">应用内快捷键（即时生效）</span>
            <span class="gs-sr-hint">点击「录制快捷键」后按下组合键（需含 Alt / Ctrl / Cmd 或 F1–F12），按 Esc 取消</span>
          </div>
          <div class="gs-sr-control gs-shortcut-recorder-row">
            <button
              type="button"
              class="gs-keycap gs-keycap-rec"
              :class="{ recording: isRecording }"
              @click="toggleRecording"
            >
              <template v-if="isRecording">请按下组合键…</template>
              <template v-else>{{ railShortcut || '未设置' }}</template>
            </button>
            <button type="button" class="gs-btn-mini" @click="toggleRecording">
              {{ isRecording ? '取消' : '录制快捷键' }}
            </button>
            <button
              v-if="railShortcut !== DEFAULT_TOGGLE_RAIL_SHORTCUT"
              type="button"
              class="gs-btn-mini"
              @click="onResetRailShortcut"
            >恢复默认</button>
            <button
              v-if="railShortcut"
              type="button"
              class="gs-btn-mini gs-btn-mini-ghost"
              @click="onClearRailShortcut"
            >清空</button>
          </div>
        </div>

        <div class="gs-setting-row">
          <div class="gs-sr-stack">
            <span class="gs-sr-label">浏览器级命令（chrome://extensions/shortcuts）</span>
            <span class="gs-sr-hint">可在浏览器快捷键页为「展开/折叠当前页面左侧模块」绑定系统级键位，与上方应用内键位互不冲突</span>
          </div>
          <div class="gs-sr-control gs-shortcut-recorder-row">
            <span class="gs-keycap">{{ toggleRailChromeCmd?.shortcut || '未设置' }}</span>
            <button type="button" class="gs-shortcut-btn" @click="openChromeShortcuts">
              前往浏览器设置 ›
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="gs-card">
      <div class="gs-card-header"><span class="gs-card-title">全局快捷键（任意网页可用）</span><span class="gs-card-desc">由 Chrome 统一管理 · 下表是本扩展的全部命令，键位显示「未设置」的几条没有默认键，需到浏览器扩展快捷键页手动分配</span></div>
      <div class="gs-card-body">
        <div class="gs-setting-row" v-for="c in chromeCommands" :key="c.name">
          <span class="gs-sr-label">{{ c.description }}</span>
          <div class="gs-sr-control"><span class="gs-keycap">{{ c.shortcut || '未设置' }}</span></div>
        </div>
        <div class="gs-setting-row">
          <span class="gs-sr-label">修改浏览器全局快捷键（含左侧模块折叠、完整方向树等）</span>
          <div class="gs-sr-control">
            <button type="button" class="gs-shortcut-btn" @click="openChromeShortcuts">前往 chrome://extensions/shortcuts ›</button>
          </div>
        </div>
      </div>
    </div>

    <div class="gs-card">
      <div class="gs-card-header"><span class="gs-card-title">应用内快捷键</span><span class="gs-card-desc">与「? 快捷键速查面板」和使用手册附录共用一份清单（改键位三处同步，不会脱节）· 切台键固定为 Alt+1…9</span></div>
      <div class="gs-card-body">
        <div class="gs-setting-row">
          <span class="gs-sr-label">应用内切台</span>
          <div class="gs-sr-control">
            <span class="gs-keycap">Alt + 1…9（固定）</span>
            <span class="gs-sr-readonly">1=调度台、2=方向台、3 起=各策展台</span>
          </div>
        </div>
        <div class="gs-setting-row" v-for="k in appShortcuts" :key="k.action">
          <span class="gs-sr-label">{{ k.action }}</span>
          <div class="gs-sr-control"><span class="gs-keycap">{{ k.keys }}</span></div>
        </div>
      </div>
    </div>
  </div>

  <div class="gs-panel">
    <!-- 策展台快捷键（R49-I2 引入；V3.7.0 R179：资源台退役后策展台顺延——1=调度台、2=方向台、3 起=各策展台） -->
    <div class="gs-page-header">
      <div class="gs-page-title"><Icon name="sliders" :size="13"/> 策展台快捷键</div>
      <div class="gs-page-desc">应用内固定按 <b>Alt + 数字</b> 切台：1 = 调度台、2 = 方向台、3 起按台签顺序对应各策展台（拖拽改序后数字键跟随顺序）；浏览器级快捷键请在 chrome://extensions/shortcuts 配置</div>
    </div>
    <div class="gs-card">
      <div class="gs-card-header"><span class="gs-card-title">映射表（按顶部导航顺序）</span><span class="gs-card-desc">第 N 个策展台 = 修饰键 + (N+2)（最多到数字 9）</span></div>
      <div class="gs-card-body">
        <div class="gs-setting-row" v-for="(w, i) in store.workspaces" :key="w.id">
          <span class="gs-sr-label">第 {{ i + 1 }} 个 · {{ w.icon }} {{ wsDisplayNameOf(w) }}</span>
          <div class="gs-sr-control"><span class="gs-keycap">{{ i + 3 <= 9 ? modLabel() + ' + ' + (i + 3) : '—' }}</span></div>
        </div>
        <div class="gs-setting-row">
          <span class="gs-sr-label">修饰键</span>
          <div class="gs-sr-control"><span class="gs-keycap">{{ modLabel() }} + 数字</span></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Icon from '@/shared/components/Icon.vue'
import { showToast } from '@/shared/components/toast'
import { useAppStore } from '../../stores/app'
import {
  DEFAULT_TOGGLE_RAIL_SHORTCUT,
  formatKeyEventToCombo,
  getToggleRailShortcut,
  resetToggleRailShortcut,
  setToggleRailShortcut,
  shortcutsOf,
} from '@/shared/utils/shortcuts'

const { shortcutsUrl, wsDisplayNameOf } = defineProps<{
  shortcutsUrl: string
  wsDisplayNameOf: (w: { id: string; name: string; icon: string }) => string
}>()

const store = useAppStore()

// ---- V4.15.0：左侧模块一键展开/折叠快捷键录键 ----
const railShortcut = ref(getToggleRailShortcut())
const isRecording = ref(false)

function stopRecording() {
  if (!isRecording.value) return
  isRecording.value = false
  window.removeEventListener('keydown', onRecordKeydown, true)
}

function onRecordKeydown(e: KeyboardEvent) {
  e.preventDefault()
  e.stopPropagation()
  if (e.code === 'Escape') {
    stopRecording()
    return
  }
  const combo = formatKeyEventToCombo(e)
  if (!combo) {
    if (!['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(e.key)) {
      showToast('请配合 Alt / Ctrl / Cmd 组合键（或 F1–F12 功能键）')
    }
    return
  }
  setToggleRailShortcut(combo)
  railShortcut.value = combo
  stopRecording()
  showToast(`已设置左侧模块展开/折叠快捷键：${combo}`)
}

function toggleRecording() {
  if (isRecording.value) {
    stopRecording()
    return
  }
  isRecording.value = true
  window.addEventListener('keydown', onRecordKeydown, true)
}

function onResetRailShortcut() {
  stopRecording()
  railShortcut.value = resetToggleRailShortcut()
  showToast(`已恢复默认快捷键：${railShortcut.value}`)
}

function onClearRailShortcut() {
  stopRecording()
  setToggleRailShortcut('')
  railShortcut.value = ''
  showToast('已清空应用内快捷键（仍可在浏览器快捷键页配置）')
}

function openChromeShortcuts() {
  const target = shortcutsUrl || 'chrome://extensions/shortcuts'
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      chrome.tabs.create({ url: target })
      return
    }
  } catch { /* fallback */ }
  navigator.clipboard?.writeText(target).then(
    () => showToast(`已复制 ${target}，请在浏览器地址栏粘贴打开`),
    () => showToast(`请在浏览器地址栏打开 ${target}`),
  )
}

// ---- 浏览器全局命令列表 ----
interface CmdInfo { name: string; description: string; shortcut: string }
const chromeCommands = ref<CmdInfo[]>([])
function refreshChromeCommands() {
  if (typeof chrome !== 'undefined' && chrome.commands?.getAll) {
    chrome.commands.getAll(cmds => {
      chromeCommands.value = cmds.map(c => ({
        name: c.name || '',
        description: ({
          'open-dashboard': '打开知源调度台（新标签页）',
          'quick-capture': '快速采集当前浏览的页面',
          'search': '打开全局搜索',
          'inspire': '好奇心采集',
          'toggle-rail': '展开/折叠当前页面左侧模块',
          'sync-cloud-now': '立即同步云端',
          'open-today-battle': '打开今日战报',
          'open-profile-timeline': '直达画像洞察时间轴',
          'open-compass-curation': '打开方向树六层全景',
          'goto-tasks': '直达任务全景',
          'goto-topic': '直达选题卡池',
          'open-topic': '快速采集选题卡',
        } as Record<string, string>)[c.name || ''] || c.description || c.name || '',
        shortcut: c.shortcut || '未设置',
      }))
    })
  }
}

const toggleRailChromeCmd = computed(() => chromeCommands.value.find(c => c.name === 'toggle-rail') || null)

function onExternalShortcutChange() {
  railShortcut.value = getToggleRailShortcut()
}

onMounted(() => {
  refreshChromeCommands()
  window.addEventListener('zy:shortcut-changed', onExternalShortcutChange)
  window.addEventListener('focus', refreshChromeCommands)
})

onUnmounted(() => {
  stopRecording()
  window.removeEventListener('zy:shortcut-changed', onExternalShortcutChange)
  window.removeEventListener('focus', refreshChromeCommands)
})

function modLabel(): string { return 'Alt' }

const appShortcuts = computed(() => {
  // 依赖 railShortcut.value 使应用内快捷键清单随录键实时刷新
  void railShortcut.value
  return [
    ...shortcutsOf('应用内', 'alt'),
    ...shortcutsOf('编辑与检索', 'alt'),
  ]
})
</script>

<style src="./base.css"></style>
<style scoped>
.gs-sr-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding-right: 12px;
}
.gs-sr-hint {
  font-size: var(--fs-caption);
  color: var(--text-3);
  line-height: 1.45;
}
.gs-shortcut-recorder-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.gs-keycap-rec {
  cursor: pointer;
  transition: border-color var(--dur-fast), background var(--dur-fast), color var(--dur-fast);
}
.gs-keycap-rec:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}
.gs-keycap-rec.recording {
  border-color: var(--accent);
  background: var(--accent-light);
  color: var(--accent-ink);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}
.gs-btn-mini {
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-xs);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-caption);
  font-weight: 500;
  cursor: pointer;
  transition: background var(--dur-fast), border-color var(--dur-fast), color var(--dur-fast);
}
.gs-btn-mini:hover {
  background: var(--surface-2);
  color: var(--text);
  border-color: var(--accent);
}
.gs-btn-mini-ghost {
  border-color: transparent;
  background: transparent;
  color: var(--text-3);
}
.gs-btn-mini-ghost:hover {
  color: var(--danger);
  border-color: transparent;
  background: color-mix(in srgb, var(--danger) 8%, transparent);
}
.gs-shortcut-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-xs);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  background: var(--accent-light);
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-caption);
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast), border-color var(--dur-fast);
}
.gs-shortcut-btn:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
</style>
