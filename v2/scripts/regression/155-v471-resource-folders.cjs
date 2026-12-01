/**
 * V4.7.1 · 资源夹分层：系统夹（全部资源卡 / 今日采集）紧凑但更醒目，
 * 自建常用夹独立成区；全部资源卡抽屉隐藏重复的顶部常用夹入口。
 */
const { check, read, segOf } = require('./helpers.cjs')

console.log('【V4.7.1 · 资源系统夹与自建常用夹分层】')

const GRID = read('/newtab/components/compass/HomeResourceFolderGrid.vue')
const POOL = read('/newtab/components/compass/PoolCardsPanel.vue')

check('RES471-1 全部资源卡抽屉向 PoolCardsPanel 传 hide-folder-entry，顶部重复入口由开关关闭', () => {
  return GRID.includes('<PoolCardsPanel hide-folder-entry />')
    && POOL.includes('hideFolderEntry?: boolean')
    && POOL.includes('hideFolderEntry: false')
    && segOf(POOL, '<DeckControls panel="pool"', '</DeckControls>').includes('v-if="!hideFolderEntry"')
})

check('RES471-2（V4.8.4 随迁备案）系统夹退役：顶部「顶置」只收 pinned 常用夹，「我的常用夹」只收未置顶夹，两者不重复；新建/管理入口保留', () => {
  const template = GRID.slice(GRID.indexOf('<template>'))
  return GRID.includes('class="hrf-section hrf-pinned"')
    && GRID.includes('class="hrf-section hrf-custom"')
    && template.indexOf('顶置') < template.indexOf('我的常用夹')
    && GRID.includes('v-for="item in pinnedModules"')
    && GRID.includes('v-for="item in regularModules"')
    && !GRID.includes('hrf-system-grid')
    && !GRID.includes('hrf-system-folder')
    && !GRID.includes('class="hrf-folder is-today')
    && GRID.includes('我的常用夹')
    && GRID.includes('class="hrf-section-actions"')
    && GRID.includes('＋ 新建常用夹')
})

check('RES471-3（V4.8.4 随迁备案）系统夹退役后顶置/常用夹仍同步瘦身：常用夹 54px、宽屏三列、置顶夹走 accent 强调边与独立置顶按钮，更小图标保留', () => {
  return /\.hrf-grid \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(GRID)
    && /\.hrf-folder \{[^}]*min-height: 54px/.test(GRID)
    && GRID.includes('.hrf-folder.is-pinned {')
    && /\.hrf-folder\.is-pinned \{[^}]*border-color: color-mix\(in srgb, var\(--accent\) 26%, var\(--border\)\)/.test(GRID)
    && GRID.includes('.hrf-pin-toggle')
    && /\.hrf-icon \{[^}]*width: 28px; height: 28px/.test(GRID)
    && !GRID.includes('.hrf-system-folder')
})

check('RES471-4（V4.8.4 随迁备案）空态只占自建区，不挤占顶置区；无置顶夹时顶置区仍完整渲染', () => {
  const pinnedEnd = GRID.indexOf('</section>', GRID.indexOf('class="hrf-section hrf-pinned"'))
  return pinnedEnd > 0
    && GRID.indexOf('v-else class="hrf-empty"') > pinnedEnd
    && GRID.includes('class="hrf-empty"')
    && !segOf(GRID, 'class="hrf-section hrf-pinned"', '</section>').includes('hrf-empty')
    && !GRID.includes('class="hrf-section hrf-system"')
})

check('RES471-5 单卡「加入常用夹」与批量 / 镜像 / 右键能力保留，不只靠顶部入口', () => {
  return POOL.includes('function openSingleFolder(')
    && POOL.includes('openSingleFolder(r)')
    && POOL.includes('加入常用夹')
    && POOL.includes('<DeckBatchBar')
    && POOL.includes('openMirror(r)')
    && POOL.includes('@contextmenu="openCtx($event, r)"')
})
