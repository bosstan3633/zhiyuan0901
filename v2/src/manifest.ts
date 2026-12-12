import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: '知源调度台',
  short_name: '知源',
  version: '5.1.1',
  description: '知源调度台 V5 · AI 赋能的个人资源调度层与策展工作台 · 本地优先 · Chrome MV3',
  permissions: ['storage', 'unlimitedStorage', 'tabs', 'activeTab', 'commands', 'scripting', 'downloads', 'alarms'],
  host_permissions: ['<all_urls>', 'file:///*'],
  chrome_url_overrides: {
    newtab: 'src/newtab/index.html'
  },
  action: {
    default_title: '知源调度台 · 点击打开采集面板'
  },
  options_page: 'src/options/index.html',
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module'
  },
  commands: {
    'open-dashboard': {
      suggested_key: { default: 'Ctrl+Shift+K', mac: 'MacCtrl+Shift+K' },
      description: '打开知源调度台（新标签页）'
    },
    'quick-capture': {
      suggested_key: { default: 'Ctrl+Shift+J', mac: 'MacCtrl+Shift+J' },
      description: '快速采集当前页面到资源库'
    },
    inspire: {
      description: '好奇心采集'
    },
    search: {
      suggested_key: { default: 'Ctrl+K', mac: 'MacCtrl+K' },
      description: '打开全局搜索'
    },
    'open-today-battle': {
      description: '打开今日战报'
    },
    'open-profile-timeline': {
      description: '直达资源盘点'
    },
    'open-settings': {
      description: '全局设置'
    },
    'sync-cloud-now': {
      description: '立即同步云端'
    },
    'toggle-rail': {
      description: '展开/折叠当前页面左侧模块'
    },
    'toggle-theme': {
      description: '一键切换主题色（光速黑 / 纸墨白）'
    }
  },
  content_scripts: [
    {
      matches: ['http://*/*', 'https://*/*', 'file://*/*'],
      js: ['src/content/search-overlay.ts'],
      run_at: 'document_idle',
      all_frames: true
    }
  ],
  icons: {
    16: 'icons/icon16.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png'
  },
  web_accessible_resources: [
    {
      resources: ['assets/*'],
      matches: ['<all_urls>']
    }
  ]
})
