/**
 * 视觉归档走查 · theme-audit（R155 新建）
 *
 * 为什么有它：R155~R161 是视觉/交互改造轮，"改动前 vs 改动后必须逐屏可辨"是本系列唯一
 *   能自证的手段。原 04-63 任务书引用的 `theme-audit.cjs` 当时并不存在（2026-09-22 勘误），
 *   本条即补齐该工具。
 *
 * 做什么：加载扩展 → 注入真实库数据 → 对 **四主题 × 四个台面** 出 16 张首屏图，归档到
 *   `docs/视觉归档/<tag>/`，供逐屏对照。
 *
 * 用法：
 *   node scripts/theme-audit.cjs                       # 用 dist + 默认真实数据 + 默认 tag
 *   node scripts/theme-audit.cjs --tag=R155-before      # 指定归档标签
 *   node scripts/theme-audit.cjs --data=<backup.json>   # 指定数据源（默认取 Downloads 下最新 zhiyuan_backup_*.json）
 *   node scripts/theme-audit.cjs --pkg=<解压包目录>      # 直接测"交付物"而非 dist
 *   node scripts/theme-audit.cjs --only=raycast,apple   # 只跑部分主题
 *
 * 与 e2e.cjs 同法：playwright-core + 本机 ms-playwright Chromium + headless + --load-extension。
 */
const path = require('path')
const fs = require('fs')
const os = require('os')
const { chromium } = require('playwright-core')

/* R4-Ea（挂账 #84）：浏览器可执行文件解析统一到 scripts/browser.cjs——四级回落的唯一实现。
   沿革：R165-A 跨机移植（原实现写死 Windows 路径，Mac 上门禁直接不可跑——防线不该绑死一台机器），
   当时把回落链在 7 个脚本里各抄一份，抄出了不一致（img-diff 只写死 chromium-1234，缓存换版本即失效）。 */
const { CHROME } = require('./browser.cjs')
const EXT_INDEX = 'src/newtab/index.html'
const ROOT = path.resolve(__dirname, '..', '..')

const argv = Object.fromEntries(process.argv.slice(2).map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a)
  return m ? [m[1], m[2] ?? true] : [a, true]
}))

const within = (promise, ms, label) => {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}超时（${ms}ms）`)), ms)
    })
  ]).finally(() => clearTimeout(timer))
}

/*
 * R4-Dl：截图可复现的两道闩（默认开）。R4-Dj 实测**同一份代码连采两次仍有 25-26/92 张逐像素不同**
 * ——原因是分钟级相对时间文本、hover 残留、动画窗口三种噪声，它们比一次真实改动还大，
 * 于是"改前改后截图对比"跨时间就不可用（那一轮只能退化成"同会话双构建 A/B"）。
 *   --no-freeze  不冻结墙上时钟（回到"每跑一次日期都在走"）
 *   --no-calm    截图前不关动画/过渡（回到"抓到动画中间帧"）
 * 关掉的用途不是偷懒，是让改前/改后能在**同一会话同一构建**上各测一次可复现率。
 */
const FREEZE = !argv['no-freeze']
const CALM = !argv['no-calm']
/** 冻结到本次运行的 UTC 日起点：分钟级"X 前"在同一天内恒定，跨日的差异是数据本身应有的变化
 *  ★R4-Ex：`--freeze-at=YYYY-MM-DD`（或完整 ISO / 毫秒数）把时钟钉到指定日。
 *  为什么开这个口子：默认零点跟着"今天"走 ⇒ 拿今天的重跑去比历史归档，字节级必然整片不同
 *  （R4-Ev 实测跨天 86/104 张不同），像素 A/B 因此只能当参考不能当门禁。钉住归档那一天，
 *  "改前构建 vs 改后构建"才可以在不同日期各跑一次而仍然可比。 */
const FREEZE_AT = (() => {
  const v = argv['freeze-at']
  if (v === undefined || v === true) return Math.floor(Date.now() / 86400000) * 86400000
  const s = String(v).trim()
  const t = /^\d+$/.test(s) ? Number(s) : Date.parse(s.length === 10 ? s + 'T00:00:00Z' : s)
  if (Number.isNaN(t)) {
    console.error(`--freeze-at=${s} 解析不出时间（收 YYYY-MM-DD、完整 ISO 或毫秒数）`)
    process.exit(2)
  }
  return Math.floor(t / 86400000) * 86400000
})()

const THEMES = ['raycast', 'apple', 'notion', 'oppo']
const VIEWS = [
  { id: 'dashboard', hash: '#/', name: '调度台' },
  // R3-B1：树即方向台一级——#/compass 拍的就是完整方向树（原 CompassShell 主航线 + 内嵌展板退役）
  { id: 'compass', hash: '#/compass', name: '方向台（树即首屏）' },
  // R3-B1：老深链 #/compass/tree（content 快捷动作 / 浏览器命令 / 用户收藏）必须带 query 落到 /compass
  { id: 'compass-tree', hash: '#/compass/tree', name: '方向台老深链重定向' },
  // R1.5：资源台台面场随 R179 资源台退役（/workspace/zy-curation 为隐藏池 id，用户不可达，拍了也是空调试面）
  // ★B3（V3.8.28）补：画像洞察是一级页面却一直不在 VIEWS 里 —— 只在 MODAL_VIEWS 里以「下钻/复盘/报告」
  //   浮层形式出现，于是**页面本身的四主题走查从来没有证据**。A2 那批改的是 KPI 数值与环比徽标的颜色，
  //   正好落在这个盲区里；补进来后 `--scenes=profile` 可单独取。
  { id: 'profile', hash: '#/profile', name: '画像洞察' },
  { id: 'settings', hash: '#/settings', name: '设置页' },
  /* V3.9.14：设置页本轮改的是更新日志正文排布，必须拍它自己的子页而不是只拍默认资源卡字段；
     使用手册同步取消右侧留白，也从“只有 M6 窄屏量过”升为四主题逐屏走查。 */
  { id: 'settings-changelog', hash: '#/settings?page=changelog', name: '设置页·更新日志' },
  { id: 'manual', hash: '#/manual', name: '使用手册' }
]
/** R161：AI 评审已是**中央弹窗**（不再是右侧抽屉），只抓四个台面默认态等于没抓本轮主交付面。
 *  故按 04-63 §R161 的验收口径补 **4 主题 × 2 档 = 8 张**：档 1 双栏（1440）、档 2 窄屏降单栏（1000，
 *  走 `@media (max-width:1199px)` 的堆叠路径）。
 *  说明：用**不可达网关**打开弹窗（不依赖真实 Key）——左栏「当前形态」、阶段条、一次性指令条、
 *  差异汇总行、底栏这些**壳与模块**照常渲染，只有右栏落到错误态；这几张图的目的是"新壳在四主题下
 *  不破版 + 令牌生效 + 响应式两档成立"，不是评审结果本身。 */
const MODAL_VIEWS = [
  { id: 'ai-modal', name: 'AI 评审·双栏', width: 1440, height: 900 },
  { id: 'ai-modal-narrow', name: 'AI 评审·窄屏', width: 1000, height: 780 }
]

const VIEWPORT = { width: 1440, height: 900 }

/**
 * R165-A 补漏：本轮主交付面是**三张卡的详情抽屉**，而本脚本此前只抓四个台面默认态 + AI 评审弹窗
 * ——等于"走查过了，但没走过真正改动的那一面"。补 4 主题 × 3 卡详情 = 12 张。
 * 每张现场核：抽屉真开 / AI 入口**独立成行且格数对** / 页脚**恰好两钮**（资源卡另核「标题只有一处」）。
 * **任一不过即非零退出**——只出图不核判据的走查是自我安慰：首轮实跑就抓到"以为打开了其实打开的是空页面"。
 *
 * R167 随迁：AI 入口从标题行搬到正文首行 `.ds-ai-cell`（资源 1 格 / 好奇 0 格 / 任务 3 格）；
 * V4.1.3 起资源侧反向“关联任务”退役，只保留“AI 优化”一格。
 * 主标题搬进抽屉头 `.ds-h1`——所以资源卡这里多核一条"全抽屉只有一处主标题"，
 * 它正是本轮删掉的正向残留（正文里那份 `.ref-title` 若被哪个宿主加回来，这里就红）。
 *
 * 选择器注意（都踩过）：
 *  · 任务行在卡片/列表/看板三形态类名各异（.tm-card / .trow / …），共有的是 `[data-tid]`；
 *  · 页脚计数必须按**容器**取且两代容器都认（内联抽屉 `.dr-footer` / 共享 Drawer `.drawer-footer`）——
 *    按 `.dr-footer-btn` 类名全站数会把链接行的动作钮算进来；
 *  · V4.7.0 起卡片池二级页退出历史：四类详情统一在一级调度台对应页签打开。
 *    资源卡先点「全部资源卡」再点抽屉里的行；任务/选题/好奇心直接点左侧清单行。
 */
const DRAWER_VIEWS = [
  {
    /* V4.8.4：资源页已取消「全部资源卡」系统夹，改由左栏「查看全部」打开完整资源抽屉。 */
    id: 'drawer-resource', name: '资源卡详情', hash: '#/?tab=resource', prep: '.hand-link',
    card: '.drawer .pcp-row, .drawer .pcp-card', open: '.drawer .ref-form', ai: '.ds-ai-cell', aiCount: 1, h1: '.ds-h1',
    foot: '.drawer-footer button',
  },
  {
    id: 'drawer-task', name: '任务卡详情', hash: '#/?tab=task',
    /* 一级任务工作面左侧清单行直接打开共享 Drawer；任务详情仍是标题块 + AI 工具组。 */
    card: '.cal-pool-task', open: '.drawer .ts-title-wrap', ai: '.drawer .ts-ai-primary, .drawer .ts-ai-inline', aiCount: 2, foot: '.ts-foot button',
    /* V3.9.23：AI 三入口改为浅色工具组，hover 只提 accent 边与浅底，不再翻实心 accent，
       因此旧“白徽标 + accent 底”的反相判据在此退役；真实对比度由 theme-contrast 守。 */
  },
  {
    id: 'drawer-curio', name: '好奇心详情', hash: '#/?tab=curiosity',
    /* V4.8.4：好奇心只保留列表 / 看板，日历与时间线退役；一级工作面行是详情入口。
       ★V4.9.2 重指（带备案）：用户拍板「四类卡都要能 AI 优化」，好奇心抽屉补一枚「AI 补全」
       （只补来源标题与体系内标签，不研判）。旧 aiCount=0 的「零 AI 入口」口径随之改为 1 格，
       守的判据仍是「格数固定、不许再长出研判/转化入口」。 */
    card: '.cw-list-item', open: '.drawer .ds-hero-note', ai: '.drawer .cz-ai-inline', aiCount: 1, foot: '.drawer-footer button',
  },
  {
    id: 'drawer-topic', name: '选题卡详情', hash: '#/?tab=topic',
    /* ★V4.9.2 重指（带备案）：用户 2026-12-09 点名补「选题卡 AI 补全」，选题抽屉的 AI 入口从 1 格变 2 格
       （找资源支持 + AI 补全），与任务卡同为「2 格」口径。守的判据（格数固定、不许合并回单枚钮）未改。 */
    card: '.topic-pool-item', open: '.drawer .topic-title', ai: '.drawer .topic-ai-inline', aiCount: 2,
    h1: '.drawer .topic-title', foot: '.topic-foot button',
  },
]

/**
 * R172-T13（04-67 §8.2）：知源仪表盘七场景 —— 本轮主交付面就是这三段，
 * 而 40 图里**一张仪表盘场景都没有**（只拍到 `#/settings` 外壳）。补 4 主题 × 7 = 28 张 ⇒ 68 图。
 * 每张都在页内核**结构判据**（不是只看图）：概览带五 chip + 口径表、热力图格子数与语义图例、
 * 日详情四列、共用下钻列表、复盘两栏的**实测列数**、AI 文本报告的四段顺序与「以上统下」闭环、
 * 调度台新「📈 复盘」方向条。任一不过即非零退出。
 */
/**★B7-e（2026-10-18）**四条场景整组退役**（下钻卡片列表 / 复盘两栏 / AI文本报告 / 调度台复盘入口）。
 *  这个数组是**给回归判据 W12-13 用的活锚**：判据跑在 `codeOnly()` 上，注释会被抹成等长空白，
 *  所以「这四条已下线」必须有一个**代码里**的凭据，不能只写在注释里。
 *  —— 产品侧 `ProfileInsights.vue:405` 明写：★W13-D5 退役 2026-10-16，ReviewPanel 挂载随
 *    「复盘能力四段常驻」拍板下线，reviewOpen/openReview/useDashboardReport 四出口一并退役。
 *    这四屏量的 `.pi-rev-modal` / `.dz-rev-grid` / `.dz-kpi` / `.dz-rpt` / `.dz-drill*`
 *    只存在于 CSS 与三个零挂载的组件文件里（ReviewPanel / DrillCardList / ReviewReportModal
 *    全库无 import）。★这四屏从来没绿过（判据是 V3.8.12 随 W12 写的，W13-D5 两周后就把它退役了）——
 *    留着只会让每次走查稳定贡献 16 条红，而真红会被淹没。
 *  想复活：先把 ReviewPanel 挂回画像洞察页，再把四屏原样抄回来（实测列数 / KPI 数 / 规则数 /
 *    范围 tab 数 / 四段顺序 /「以上统下」闭环的硬核判据一字不减），并把本数组一并删掉。 */
const RETIRED_DASH_SCENES = ['dz-drill', 'dz-review', 'dz-report', 'dz-entry']

const DASH_SCENES = [
  {
    id: 'compass-curation-tree', name: '方向树策展·树状',
    /* V4.8.4：策展模式已并入方向台第三视图，旧深链仍从兼容壳落到 /compass?view=curation。
       宿主随之从旧页的 .cmp-page 换到方向台根 .compass-layout；本场景继续走旧深链，
       同时覆盖 E2 的兼容落点。 */
    hash: '#/compass/curation?layout=tree',
    host: '.compass-layout',
    act: async (page) => {
      await page.locator('.ctl .ctl-goal').first().waitFor({ state: 'visible', timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(300)
    },
    judge: async (page) => page.evaluate(() => {
      /* V4.3.6 原型 V0.3 还原：根脉带（愿景/使命一条横带）+ 主干线 + 目标双列瀑布
         + 项目层级线 + 指标网格 + 任务叶片。判据同步换 ctl-* 类名。 */
      const ctl = document.querySelector('.ctl')
      const rootcells = ctl?.querySelectorAll('.ctl-rootcell').length || 0
      const trunk = ctl?.querySelectorAll('.ctl-trunk').length || 0
      const goals = ctl?.querySelectorAll('.ctl-goal').length || 0
      const projects = ctl?.querySelectorAll('.ctl-proj').length || 0
      const metrics = ctl?.querySelectorAll('.ctl-metric').length || 0
      const tasks = ctl?.querySelectorAll('.ctl-task').length || 0
      const branches = ctl?.querySelectorAll('.ctl-branch').length || 0
      const goalGrid = ctl?.querySelector('.ctl-goals')
      const goalCols = goalGrid
        ? getComputedStyle(goalGrid).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length
        : 0
      const bodyOverflow = document.documentElement.scrollWidth - window.innerWidth
      const cards = ctl ? [...ctl.querySelectorAll('.ctl-rootcell, .ctl-goal-card, .ctl-proj, .ctl-metric')] : []
      const clipped = cards.filter(card => {
        const rect = card.getBoundingClientRect()
        return rect.left < -1 || rect.right > window.innerWidth + 1
      }).length
      const text = ctl?.textContent || ''
      return {
        ok: !!ctl && rootcells === 2 && trunk === 1 && goals >= 1 && projects >= 1 && metrics >= 1
          && branches >= 1 && goalCols >= 1 && bodyOverflow <= 1 && clipped === 0
          && !text.includes('验收标准'),
        txt: `根脉=${rootcells}/2 主干=${trunk} 目标=${goals} 项目=${projects} 指标=${metrics} 任务=${tasks} 枝干=${branches} 目标列=${goalCols} 横向溢出=${bodyOverflow}px 越界卡=${clipped} 验收标准=${text.includes('验收标准')}`,
      }
    })
  },
  {
    id: 'curation-canvas', name: '策展台画布', hash: '#/workspace/zy-audit-curation',
    host: '.mindmap-shell',
    act: async (page) => {
      /* ★V3.9.21：原来只等 500ms 固定时长。策展画布是懒 chunk + 依赖分类树计算，
         冷启动（本场景排在 deck 三连之后、文档刚换过 hash）经常 500ms 内还没挂载，
         于是「宿主未挂载 ⇒ 本屏不作数」四主题各少一张图。
         改成等宿主真正出现；再留 300ms 让节点与连线的 layout 落定。 */
      await page.locator('.mindmap-shell').first().waitFor({ state: 'visible', timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(300)
    },
    judge: async (page) => page.evaluate(() => {
      const shell = document.querySelector('.mindmap-shell')
      const root = document.querySelector('.mind-root')
      const nodes = document.querySelectorAll('.mind-node:not(.mind-root)').length
      const resources = document.querySelectorAll('.mind-resource').length
      /* 节点内资源必须穷尽展示，「+N」入口已按产品要求退役。 */
      const more = document.querySelector('.mind-resource-more')
      /* V4.0.3：节点不再渲染「缺证据」；无资源节点只保留标题、描述与头部关联入口，
         不得残留空资源区或空底栏。布局切换也已从页头迁回高频操作的画布工具条。 */
      const gap = document.querySelector('.evidence-gap')
      const layouts = document.querySelectorAll('.mindmap-shell .mindmap-layout button').length
      const headLayouts = document.querySelectorAll('.ws-head .cur-layout button').length
      const emptyNodes = [...document.querySelectorAll('.mind-node:not(.mind-root):not(.resource-bearing)')]
      const emptyFocused = emptyNodes.length > 0 && emptyNodes.every(node =>
        !node.querySelector('.mind-resources, .mind-node-foot, .evidence-gap'))
      const hot = [...document.querySelectorAll('.mind-resource')]
        .map(el => el.getBoundingClientRect().height)
      const minHot = hot.length ? Math.min(...hot) : 0
      /* ★V4.11.0 B3-05：建子 / 同级必须有**可见鼠标入口**，与 Tab / Shift+Enter 走同一条
         `Category.parentId` 建支链路。判据按节点核，不按全页 `.mind-add` 总数核——「继续关联卡片」
         也带 `.mind-add`，数总数会把两类入口混成一锅。 */
      const branchNodes = [...document.querySelectorAll('.mind-node:not(.mind-root)')]
      const branchActions = branchNodes.length > 0 && branchNodes.every(node => {
        const buttons = [...node.querySelectorAll('.mind-branch-actions button')]
        return buttons.length === 2
          && buttons.some(b => (b.textContent || '').includes('子节点'))
          && buttons.some(b => (b.textContent || '').includes('同级'))
      })
      return {
        ok: !!shell && !!root && nodes >= 5 && resources >= 2 && !more && !gap
          && layouts === 2 && headLayouts === 0 && emptyFocused && minHot >= 28 && branchActions,
        txt: `画布=${!!shell} 根=${!!root} 分支=${nodes}(应≥5) 资源=${resources}(应≥2) 更多=${!!more}(应无) 缺证据=${!!gap}(应无) 画布布局=${layouts}/2 页头旧布局=${headLayouts}(应0) 无资源聚焦=${emptyFocused} 资源热区=${hot.length ? Math.round(minHot) : '无'}px 建支入口=${branchActions ? '节点齐' : '缺'}`
      }
    })
  },
  {
    /* ★V4.11.0 B2（用户点名）：调度台首页必须同时看得到「今日推进的三件事」与「整体任务 / 选题情况」，
       且任务周视图 / 月视图都要在首页呈现。此前四主题走查只拍默认首屏，任务四视图与周月切换
       从未有过截图证据 —— 这一屏补上，并在页内真点四视图 + 周 / 月两种日历模式，任一形态不渲染即红。
       收尾停在「月历 + 月视图」：这正是用户要看的整体排期面。 */
    id: 'task-workbench-views', name: '任务四视图与周月',
    hash: '#/?tab=task', host: '.task-workbench',
    act: async (page) => {
      /* 走 DOM click 而不是 Playwright 指针点击：视图切换条贴在页头下沿，指针点击实测被
         吸顶容器吃掉（点完读数仍停在周视图），DOM click 仍会走同一套 Vue 事件。 */
      const clickByText = async (sel, label) => page.evaluate(([s, l]) => {
        const btn = [...document.querySelectorAll(s)].find(b => (b.textContent || '').trim() === l)
        if (!btn) return false
        btn.click()
        return true
      }, [sel, label]).catch(() => false)
      const view = (label) => clickByText('.task-work-view-switch button', label)
      const cal = (label) => clickByText('.cal-view-switch button', label)
      /* 每个形态当场记账：切走之后组件 v-if 卸载，判据再回头量只会读到 0。
         这不是放宽判据，是把「四视图都真渲染过」改成在它们各自在场时取证。 */
      const snap = () => page.evaluate(() => {
        const grid = document.querySelector('.cal-grid')
        const prev = window.__v411TaskViews || {}
        const cur = {
          views: [...document.querySelectorAll('.task-work-view-switch button')].map(b => (b.textContent || '').trim()),
          calButtons: [...document.querySelectorAll('.cal-view-switch button')].map(b => (b.textContent || '').trim()),
          monthCells: grid && !grid.classList.contains('is-week') ? grid.querySelectorAll('.cal-day').length : 0,
          weekCells: grid && grid.classList.contains('is-week') ? grid.querySelectorAll('.cal-day').length : 0,
          pool: document.querySelectorAll('.cal-pool-task').length,
          board: document.querySelectorAll('.task-board-view .tb-col').length,
          listRows: document.querySelectorAll('.task-work-list .twl-row').length,
          timelineDays: document.querySelectorAll('.cpt .cpt-day').length,
          focus: document.querySelectorAll('.work-board .focus-card').length,
          overflow: Math.round(document.documentElement.scrollWidth - window.innerWidth),
        }
        /* 各视图是 v-if 互斥挂载的：切走后同类节点归零。这里按「取见过的最大值」记账，
           否则最后一次快照会把前面四种形态的读数全部覆盖成 0。 */
        const peak = (a, b) => Math.max(Number(a) || 0, Number(b) || 0)
        window.__v411TaskViews = {
          ...cur,
          monthCells: peak(prev.monthCells, cur.monthCells),
          weekCells: peak(prev.weekCells, cur.weekCells),
          pool: peak(prev.pool, cur.pool),
          board: peak(prev.board, cur.board),
          listRows: peak(prev.listRows, cur.listRows),
          timelineDays: peak(prev.timelineDays, cur.timelineDays),
          focus: peak(prev.focus, cur.focus),
        }
      })
      await view('月历')
      await page.locator('.cal-grid').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await cal('周视图')
      await page.waitForTimeout(250)
      await snap()
      await cal('月视图')
      await page.locator('.cal-grid:not(.is-week)').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(250)
      await snap()
      await view('看板')
      await page.locator('.task-board-view').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await snap()
      await view('列表')
      await page.locator('.task-work-list').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await snap()
      await view('时间线')
      await page.locator('.cpt').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await snap()
      await view('月历')
      await page.locator('.cal-grid').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      /* 组件重挂载会回到默认「周视图」——收尾再切一次月视图，让证据落在用户要的整体排期面。 */
      await cal('月视图')
      await page.locator('.cal-grid:not(.is-week)').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(400)
      await snap()
    },
    judge: async (page) => page.evaluate(() => {
      const t = window.__v411TaskViews || {}
      const views = t.views || []
      const calButtons = t.calButtons || []
      const grid = document.querySelector('.cal-grid')
      const weekClass = !!grid && grid.classList.contains('is-week')
      return {
        ok: views.length === 4 && calButtons.includes('月视图') && calButtons.includes('周视图')
          && !!grid && !weekClass && t.weekCells === 7 && t.monthCells >= 28
          && t.pool > 0 && t.board > 0 && t.listRows > 0 && t.timelineDays > 0 && t.focus === 3
          && t.overflow <= 1,
        txt: `视图=${views.join('/') || '无'} 日历钮=${calButtons.join('/') || '无'} 周格=${t.weekCells}(应7) 月格=${t.monthCells}(应≥28) 收尾周类=${weekClass}(应false) 清单=${t.pool} 看板列=${t.board} 列表行=${t.listRows} 时间线日=${t.timelineDays} 三件事槽=${t.focus} 横向溢出=${t.overflow}px`
      }
    })
  },
  {
    /* ★V4.11.0 B4-03：设置中心 17 项此前只有默认资源卡页、标签、云同步、手册等零散镜头，
       「17 项逐页都在、每页都有真实内容」从来没有一屏证据。这里真点 17 个左栏条目，
      逐项确认面板挂载并记录页标题；收尾停在「关于」——动态 manifest 版本与存储水位就在那里。 */
    id: 'settings-17', name: '设置 17 项逐页',
    hash: '#/settings', host: '.gs-page',
    act: async (page) => {
      const items = page.locator('.gs-nav-item')
      const n = await items.count()
      for (let i = 0; i < n; i++) {
        await items.nth(i).click({ timeout: 8000 }).catch(() => {})
        await page.waitForTimeout(220)
      }
      await page.locator('.gs-panel, .rb-page').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(400)
    },
    judge: async (page) => page.evaluate(() => {
      const items = [...document.querySelectorAll('.gs-nav-item')]
      const labels = items.map(x => (x.textContent || '').trim())
      const active = document.querySelector('.gs-nav-item.active')
      const activeLabel = (active?.textContent || '').trim()
      const panel = document.querySelector('.gs-panel, .rb-page')
      const title = (document.querySelector('.gs-page-title, .rb-title')?.textContent || '').trim()
      const overflow = Math.round(document.documentElement.scrollWidth - window.innerWidth)
      return {
        ok: items.length === 17 && !!active && !!panel && !!title && overflow <= 1,
        txt: `左栏=${items.length}/17 当前=${activeLabel || '无'} 面板=${!!panel} 页题=${title || '无'} 横向溢出=${overflow}px 条目=${labels.join(' / ')}`
      }
    })
  },
  {
    id: 'dz-overview', name: '全库总览四读数',
    /* ★V4.8.1 重指（★随迁备案）：四张独立健康白盒已收口为「资产活水 ↔ 行动对齐」2+2
       语义分组带。换的是现役 DOM 结构，守的仍是：① 四枚核心读数都在；② 两组各两枚；
       ③ 每枚带口径说明；④ 卡片分析页签真实挂载；⑤ 不冒错误徽章。 */
    judge: async (page) => {
      await page.locator('.pi-view-tab[data-profile-view="analysis"]').click()
      await page.waitForSelector('.pi-pulse-strip .pulse-kpi', { state: 'visible', timeout: 8000 })
      await page.waitForSelector('#pi-view-panel-analysis .pi-card-analysis', { state: 'visible', timeout: 8000 })
      const base = await page.evaluate(() => {
        const strip = document.querySelector('.pi-pulse-strip')
        const groups = [...document.querySelectorAll('.pi-pulse-strip .pulse-group')]
        const chips = [...document.querySelectorAll('.pi-pulse-strip .pulse-kpi')]
        const pairCounts = groups.map(group => group.querySelectorAll('.pulse-kpi').length)
        const titled = chips.filter(c => (c.getAttribute('title') || '').trim().length > 0).length
        const errPill = !!document.querySelector('.pi-btn-warn')
        return {
          sec: !!strip,
          groupCount: groups.length,
          pairCounts,
          groupTitles: groups.map(group => (group.querySelector('.pulse-group-title')?.textContent || '').trim()),
          analysis: !!document.querySelector('#pi-view-panel-analysis .pi-card-analysis'),
          n: chips.length, titled, errPill,
        }
      })
      const N = 4
      const grouped = base.groupCount === 2
        && base.pairCounts.length === 2
        && base.pairCounts.every(n => n === 2)
        && base.groupTitles.some(t => t.includes('资产活水'))
        && base.groupTitles.some(t => t.includes('行动对齐'))
      return {
        ok: base.sec && base.analysis && base.n === N && grouped && base.titled === N && !base.errPill,
        txt: `总览=${base.sec} 分析=${base.analysis} 读数=${base.n}/${N} 分组=${base.pairCounts.join('+') || '无'} 组题=${base.groupTitles.join(' / ') || '无'} 带口径=${base.titled}/${N} 错误徽章0不现=${!base.errPill}`
      }
    }
  },
  {
    id: 'dz-heatmap', name: '年度热力图', /* ★B7-e：宿主改指画像洞察页。
       原 `hash: '#/'` 是 W2（V3.8.2）热力图迁调度台时写的；此后热力图又随 W10/W12 迁到画像页，
       现在由 `PiYear.vue:122` 挂 `<Heatmap>`（全库唯一挂载点）⇒ 判据的 hash 停在旧宿主上，
       于是量的是调度台，读数必然全 0。**换的是承重锚，守的还是同一批行为。** */
    host: '.pi-hmbox',
    /* ★W12(V3.8.12)随迁备案：图例判据原写死 `legend.length === 6`，而 V3.8.7「补丁三」给图例
       加了第 7 枚「今天」说明项（Heatmap.vue:272，class `.lv today-key`，用 ::before 画 accent 描边块，
       因为当日格的底色是 heat-N 而不是固定色）。判据自那版起就一直红着（实测 7 项），
       是「判据写死数量」这类漂移的又一份样本 ⇒ 改成钉**前六项严格等于 LV_NAME 六档**，
       第七项单独钉必须是「今天」——这样既守住六档语义，又守住「当日格高亮有说明」，
       将来真少一档或改名都会红，而多出一枚无关项也会红。 */
    judge: async (page) => page.evaluate(() => {
      const cells = document.querySelectorAll('.dz-cell').length
      const legend = [...document.querySelectorAll('.dz-legend .lv')].map(x => x.textContent.trim())
      const SIX = ['静默', '轻触', '常规', '高负荷', '冲刺', '满格']
      const sixOk = legend.length === 7 && legend.slice(0, 6).join('/') === SIX.join('/')
      const todayOk = legend[6] === '今天'
      const bad = /\bL[0-5]\b/.test(document.querySelector('.dz-legend')?.textContent || '')
      const sum = document.querySelectorAll('.dz-sum .c').length
      /* ★V3.9.27 重指：画像年度段只在四格主指标条展示汇总，热力图内部摘要关闭。
         全年仍按 12 个自然月单行排开；每月内部改为标准日历方向：
         星期定列、周次定行，日期先向右再换行。 */
      const cellsAll = [...document.querySelectorAll('.dz-cell:not(.future)')]
      const monthGrids = [...document.querySelectorAll('.dz-month-grid')]
      const monthCount = monthGrids.length
      const monthGridOk = monthCount === 12 && monthGrids.every(grid => {
        const monthCells = [...grid.querySelectorAll('.dz-cell:not(.future)')]
        if (!monthCells.length) return true
        const colSet = new Set(monthCells.map(el => el.style.gridColumnStart).filter(Boolean))
        const rowSet = new Set(monthCells.map(el => el.style.gridRowStart).filter(Boolean))
        return colSet.size <= 7 && rowSet.size <= 6
      })
      /* 每个月的头两天必须落在同一周相邻列；若第一天是周日，则第二天换行且回到第一列。 */
      const horizontalOk = monthGrids.every(grid => {
        const monthCells = [...grid.querySelectorAll('.dz-cell')]
          .sort((a, b) => String(a.dataset.day).localeCompare(String(b.dataset.day)))
        if (monthCells.length < 2) return true
        const [a, b] = monthCells
        const ca = Number(a.style.gridColumnStart)
        const cb = Number(b.style.gridColumnStart)
        const ra = Number(a.style.gridRowStart)
        const rb = Number(b.style.gridRowStart)
        return (cb === ca + 1 && rb === ra) || (ca === 7 && cb === 1 && rb === ra + 1)
      })
      const gridOk = monthGridOk && horizontalOk
      const minCell = Math.min(...cellsAll.map(el => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height)))
      const overflow = Math.round(document.documentElement.scrollWidth - window.innerWidth)
      return { ok: cells >= 360 && sixOk && todayOk && !bad && sum === 0 && monthCount === 12 && gridOk && minCell >= 10 && overflow <= 1, txt: `格=${cells}(应≥360) 图例=${legend.join('/')} 六档名=${sixOk ? '符' : '不符'} 今天项=${todayOk ? '有' : '无'} 裸代号=${bad ? '有(红)' : '无'} 摘要卡=${sum}(年度四格已去重) 月份=${monthCount}/12 月内日历=${horizontalOk ? '横向' : '不符'} 格块=${Number.isFinite(minCell) ? Math.round(minCell) : 0}px 溢出=${overflow}px` }
    })
  },
  {
    id: 'dz-day', name: '日详情',
    /* ★B7-e（2026-10-18）**act 与判据双双重指**：这是本批最难定位的一条，三层原因叠在一起——
       ① `hash: '#/'` 是 W2（热力图在调度台）时代的旧宿主——去掉，改画像页；
       ② **点热力图格子不再打开日详情弹窗**：`Heatmap.vue` 的 click 只 `emit('update:selDay')`，
          `PiYear.vue:122` 把它接成 `@update:sel-day="emit('update:selDay')"`，一路到
          `ProfileInsights:1016` 只写 `dashSelDay`；开弹窗的 `openDayBattle()` **全库零调用**
          （唯一开弹窗的是 `openTodayBattle()`，挂在 PiToday 的「打开战报」钮上，`:982`）。
          ⇒ 原 act「点有记录的格子」点出来的是**选中态**（格子描边），不是弹窗，判据自然全 0。
          ③ 弹层真实类名是 `.pi-day-overlay` / `.pi-day-modal`（不是备案里写的 `.dz-day-modal-overlay`）。
       ——所以 act 改走**今天真实存在的那条入口**：PiToday 的「打开战报」→ `openTodayBattle()`
       （它自己会挑「今天有记录就今天、否则最近有记录的一天」，正是原注释想用选格绕过的那个问题）。
       判据守的还是同一批行为：四格统计 ≥4 + 热力带 + 时间线三者齐全，一格都不放宽。 */
    act: async (page) => {
      /* V4.7.2：热力格本身已是日战报入口（PiYear.onHeatmapSel → open-battle）。
         优先点有记录的非未来日；没有记录时再点今天，仍由同一弹窗守四格与时间线。 */
      /* 日历按时间正序渲染，首枚活跃格可能是很久以前只剩快照、没有当日事件的一天。
         日详情判据要量的是“有记录日的四格 + 热力带 + 时间线”，因此优先取最近的活跃格。 */
      const activeCell = page.locator('.dz-cell:not(.future):not(.l0)').last()
      const todayCell = page.locator('.dz-cell[aria-current="date"]').first()
      const cell = (await activeCell.count()) ? activeCell : todayCell
      await cell.click({ timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(1200)
    },
    judge: async (page) => page.evaluate(() => {
      const d = document.querySelector('.dz-day')
      const stats = document.querySelectorAll('.dz-day .dz-stats > .dz-stat').length
      const band = !!document.querySelector('.dz-day .dz-heat-band')
      const tl = !!document.querySelector('.dz-day .dz-tl')
      return { ok: !!d && stats >= 4 && band && tl, txt: `日详情=${!!d} 四格统计=${stats}(应≥4) 热力带=${band ? '有' : '无'} 时间线=${tl ? '有' : '无'}` }
    })
  },
  {
    /* V3.9.12：项目全景是方向台的第二投影，此前只在静态回归里验结构，
       从未进过四主题实拍。场景必须真点「项目全景」，否则拍到的仍是默认项目塔。 */
    /* ★V3.9.21 备案：host 判据在 `act` **之前**执行（见下方 `if (sc.act)`），
       所以它只能认「切换前就该在」的入口；`.pano-switch` 要等 act 点完才出现，
       拿它当 host 会永远判「未挂载」。host 用始终可见的 `.compass-layout`，
       全景是否真渲染由 act 之后的 judge 负责。 */
    id: 'compass-pano', name: '项目全景', hash: '#/compass', host: '.compass-layout',
    act: async (page) => {
      /* ★V3.9.21：原来两步都 catch 成空 —— 点不到按钮时静默继续，最后只报「宿主未挂载」，
         看不出是按钮没点到还是数据为空。这里把点击失败如实打出来（不中断，交给 judge 判定）。 */
      if (!(await page.locator('.pano-switch').first().isVisible().catch(() => false))) {
        await page.locator('.view-seg .vs-b', { hasText: '项目全景' }).first().click({ timeout: 8000 })
          .catch(e => console.log(`      [act] 项目全景按钮点击失败：${String(e.message).split('\n')[0]}`))
      }
      await page.locator('.pano-switch').first().waitFor({ state: 'visible', timeout: 8000 })
        .catch(() => console.log('      [act] 点完后 .pano-switch 仍未出现（可能是项目数据为空）'))
      await page.waitForTimeout(700)
    },
    judge: async (page) => page.evaluate(() => {
      const switcher = document.querySelector('.pano-switch')
      const current = document.querySelector('.ps-current')
      const summary = document.querySelector('.pano-h')
      const next = document.querySelector('.ph-next')
      const lanes = [...document.querySelectorAll('.lanes > .lane')]
      const metrics = document.querySelectorAll('.lanes > .lane:not(.orph)').length
      const hero = document.querySelector('.hero')
      const spine = document.querySelector('.spine')
      const spineToggle = document.querySelector('.spine-toggle')
      const spineBody = document.querySelector('.spine-b')
      const spineCollapsedDefault = !!spineToggle && spineToggle.getAttribute('aria-expanded') === 'false'
        && !!spineBody && getComputedStyle(spineBody).display === 'none'
      const x = document.querySelector('.lanes')
      const laneRect = lanes[0] ? lanes[0].getBoundingClientRect() : null
      const lanesRect = x ? x.getBoundingClientRect() : null
      const laneGap = x ? (parseFloat(getComputedStyle(x).columnGap) || 0) : 0
      const overflowX = Math.round(document.documentElement.scrollWidth - window.innerWidth)
      const laneScroll = x ? Math.round(x.scrollWidth - x.clientWidth) : 0
      const size = (el) => el ? Math.round(el.getBoundingClientRect().height) : 0
      /* 只量独立可点控件；任务标题/勾选框与等级不是独立动作，热区随任务行承担。 */
      const minHot = [...document.querySelectorAll('.pano-h button, .pano-switch button, .lane-detail, .lane-add, .le-add')]
        .map(el => el.getBoundingClientRect().height).filter(h => h > 0)
      const hot = minHot.length ? Math.min(...minHot) : 0
      /* V3.9.14：多泳道必须等分铺满，右侧不留整片空画布。只核单泳道宽度会漏掉
         “单道已铺满、多道仍挤在左侧”的半修状态，因此这里两种数据形态都量。 */
      const laneSpread = lanes.length < 2 || !lanesRect
        || (laneScroll > 4
          ? lanes.every(lane => lane.getBoundingClientRect().width >= 280)
          : lanesRect.width
            - lanes.reduce((sum, lane) => sum + lane.getBoundingClientRect().width, 0)
            - laneGap * Math.max(0, lanes.length - 1) <= 4)
      return {
        /* 单泳道时宽度必须铺开：262px 的旧值会在右侧留下整片空画布；
           多泳道时允许横向滚动，不要求铺满。 */
        ok: !!switcher && !!current && !!summary && !!next && metrics > 0 && overflowX <= 1 && hot >= 28 && laneSpread
          && spineCollapsedDefault
          && size(hero) + size(spine) <= 250
          && (metrics > 1 || !laneRect || !lanesRect || laneRect.width >= Math.min(820, lanesRect.width * .78)),
        txt: `切换器=${!!switcher} 当前项目=${!!current} 摘要=${!!summary} 下一步=${!!next} 骨架默认收起=${spineCollapsedDefault} 泳道=${lanes.length}(指标${metrics}) 等分铺满=${laneSpread} 首泳道宽=${laneRect ? Math.round(laneRect.width) : 0}px 页首高=${size(hero) + size(spine)}px 横向滚动=${laneScroll}px 页面溢出=${overflowX}px 最小热区=${Math.round(hot)}px`
      }
    })
  },
  {
    /* V3.9.15：项目全景的多指标真实渲染夹具。
       与 compass-pano 分开：原场景继续守“默认数据下的单/多泳道兼容”，
       本场景专门守 4 指标 + 收容道 + 长标题下的轨道等分、标题单行与滚动边界。 */
    /* ★同 compass-pano：host 只证明方向台已挂载；全景态的 navside 会隐藏，
       不能拿 .navside .view-seg 当 host，否则连续第二个全景镜头必被误判“未挂载”。 */
    id: 'compass-pano-multi', name: '项目全景·多指标', hash: '#/compass', host: '.compass-layout',
    act: async (page) => {
      if (!(await page.locator('.pano-switch').first().isVisible().catch(() => false))) {
        await page.locator('.view-seg .vs-b', { hasText: '项目全景' }).first().click({ timeout: 8000 })
          .catch(e => console.log(`      [act] 项目全景按钮点击失败：${String(e.message).split('\n')[0]}`))
      }
      await page.locator('.pano-switch').first().waitFor({ state: 'visible', timeout: 8000 })
        .catch(() => console.log('      [act] 点完后 .pano-switch 仍未出现（可能是项目数据为空）'))
      await page.locator('.pano-switch .ps-current').first().click({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(250)
      await page.locator('.pano-switch .ps-opt', { hasText: '多指标阅读节奏审计' }).first()
        .click({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(900)
    },
    judge: async (page) => page.evaluate(() => {
      const lanesBox = document.querySelector('.lanes')
      const lanes = lanesBox ? [...lanesBox.children].filter(el => el.classList.contains('lane')) : []
      const orphan = lanesBox ? [...lanesBox.children].find(el => el.classList.contains('lane-orphan')) : null
      const titles = lanes.map(l => l.querySelector('.lane-n')).filter(Boolean)
      const taskTitles = [...(lanesBox ? lanesBox.querySelectorAll('.ltask-t') : [])]
      const hint = document.querySelector('.lanes-hint')
      const rects = lanes.map(l => l.getBoundingClientRect())
      const widths = rects.map(r => Math.round(r.width))
      const equal = widths.length === 4 && Math.max(...widths) - Math.min(...widths) <= 2
      const orphanLast = !!orphan && !!lanesBox
        && orphan === lanesBox.lastElementChild
      const titleSingleLine = titles.length === 4 && titles.every(t => {
        const cs = getComputedStyle(t)
        return cs.overflow === 'hidden' && (t.getAttribute('title') || '').length > 0
          && cs.whiteSpace === 'nowrap' && cs.textOverflow === 'ellipsis'
          && t.getBoundingClientRect().height <= 28
      })
      const taskWrap = taskTitles.every(t => t.scrollWidth <= t.clientWidth + 1)
      const overflowX = Math.round(document.documentElement.scrollWidth - window.innerWidth)
      const laneScroll = lanesBox ? Math.round(lanesBox.scrollWidth - lanesBox.clientWidth) : 0
      return {
        ok: !!lanesBox && widths.length === 4 && equal && orphanLast && titleSingleLine && taskWrap
          && !!hint && overflowX <= 1 && laneScroll > 4,
        txt: `泳道=${widths.length}(应4) 宽度=${widths.join('/')} 等分=${equal} 收容最后=${orphanLast} 标题单行=${titleSingleLine} 长任务不溢出=${taskWrap} 滚动提示=${!!hint} 横向滚动=${laneScroll}px 页面溢出=${overflowX}px`,
      }
    })
  },
  /* ★W9 退役重指带备案：原 R3-F38「dz-hl 交互点高亮」场景随开关退役删除——量的是「圈出数 == 面板内
     全部可点元素数」，而开关本身（GS 页头工具条按钮 + UIPrefs.dzHl + 面板根 dz-hl 类 + dashboard.css
     两条规则）已整体清账，留着这一屏会让每次走查都红一次「开关=否」。想复活：先把开关写回
     ProfileInsights 页头工具条，再把这一屏抄回来（圈出数 == 交互点数的硬核判据一字不减）。 */
  {
    /* R4-Da：标签管理双栏是「删一整页」最容易伤到的存活页面——它的样式原先和全景样式同批删除，
       右列卡片还直接借用了全景类名。文本断言只看规则在不在文件里，看不见规则有没有作用到盒子上，
       所以这一屏拍的是**量出来的版式**：① .tt-wrap 实测两列（掉了 CSS 就退化成单列流），
       ② 点中的标签行底色真的变了（.gs-tt-row.active 那条规则在生效）。两条都可失败，不空转。 */
    id: 'st-tags', name: '标签双栏版式', hash: '#/settings?page=tags',
    act: async (page) => {
      /* 点本次夹具已挂卡的「认知调度」标签：data-depth 才是真行，
         点完等一拍——Vue 的 class 绑定在下一个 tick 才落 DOM（E2E-29 同一条时序坑）。 */
      const selected = page.locator('.gs-tt-row[data-depth]').filter({ hasText: '认知调度' }).first()
      if (await selected.count()) await selected.click().catch(() => {})
      else await page.locator('.gs-tt-row[data-depth]').first().click().catch(() => {})
      await page.waitForTimeout(900)
    },
    judge: async (page) => page.evaluate(() => {
      const w = document.querySelector('.tt-wrap')
      const cols = w ? getComputedStyle(w).gridTemplateColumns.trim().split(/\s+/).length : 0
      const rows = [...document.querySelectorAll('.gs-tt-row[data-depth]')]
      const active = document.querySelector('.gs-tt-row.active')
      const plain = rows.find(r => !r.classList.contains('active'))
      const bgA = active ? getComputedStyle(active).backgroundColor : ''
      const bgP = plain ? getComputedStyle(plain).backgroundColor : ''
      const card = document.querySelector('.tt-card')
      const radius = card ? getComputedStyle(card).borderTopLeftRadius : ''
      const pad = card ? getComputedStyle(card).paddingTop : ''
      return { ok: cols === 2 && rows.length > 0 && !!active && !!plain && bgA !== bgP,
        txt: `列=${cols} 标签行=${rows.length} 选中=${!!active} 底色变=${bgA !== bgP} 右列卡=${card ? `圆角${radius}/内边距${pad}` : '无'}` }
    })
  },
  {
    /*
     * V4.0.3：Airtable 已从产品下线，视觉审计改守现行云同步面板。
     * V4.0.4：顶栏与设置页都要先说清「本机 ↔ 云端」的同步方向。这里同时
     * 守关系概览卡与账号卡；状态词从旧的连接三态扩为现行六态。
     * 构建环境已配置 Supabase 时，配置输入会收起而直接显示登录表单；
     * 因此只要求「配置表单 / 登录表单」至少出现一套，避免把合法环境判红。
     */
    id: 'st-cloud', name: '云同步面板', hash: '#/settings?page=data&tab=cloud',
    act: async (page) => {
      await page.waitForTimeout(600)
    },
    judge: async (page) => page.evaluate(() => {
      const panel = document.querySelector('.gs-panel')
      const relationCard = document.querySelector('[data-testid="cloud-relation-overview"].cloud-relation-card')
      const card = [...document.querySelectorAll('.gs-card:not(.cloud-relation-card)')]
        .find(c => (c.querySelector('.gs-card-title')?.textContent || '').includes('云端账号'))
      const status = relationCard?.querySelector('.gs-status-badge')
      const statusText = (status?.textContent || '').trim()
      const relationTitle = (relationCard?.querySelector('h3')?.textContent || '').trim()
      const recommended = (relationCard?.querySelector('.cloud-recommend')?.textContent || '').trim()
      /* V4.1.1：本机基线 / 云端修订两格升级为可点明细，仍属于同一四格事实带。 */
      const relationFacts = relationCard?.querySelectorAll(
        '.cloud-relation-facts > div, .cloud-relation-facts > .cloud-fact-button'
      ).length || 0
      const tabs = [...document.querySelectorAll('.dm-tab')].map(x => (x.textContent || '').trim())
      const activeCloudTab = [...document.querySelectorAll('.dm-tab.on')]
        .some(x => (x.textContent || '').trim() === '云同步')
      const hasConfig = !!(card?.querySelector('input[placeholder="https://your-project.supabase.co"]'))
        && !!(card?.querySelector('input[placeholder="sb_publishable_..."]'))
      const hasLogin = !!(card?.querySelector('input[type="email"]'))
        && !!(card?.querySelector('input[type="password"]'))
      const ins = [...(card?.querySelectorAll('input') || [])]
      const cardBg = card ? getComputedStyle(card).backgroundColor : ''
      const offToken = card
        ? ins.filter(i => getComputedStyle(i).backgroundColor !== cardBg)
        : ins
      return {
        ok: !!panel && !!relationCard && !!card && !!status
          && ['未配置', '未登录', '异常', '检查中', '同步中', '已连接'].includes(statusText)
          && !!relationTitle && recommended.startsWith('建议：') && relationFacts === 4
          && tabs.join('/') === '数据包/附件管理/云同步' && activeCloudTab
          && (hasConfig || hasLogin) && offToken.length === 0,
        txt: `面板=${!!panel} 关系卡=${!!relationCard} 关系=${relationTitle || '无'} 云端卡=${!!card} `
          + `状态=${statusText || '无'} 建议=${recommended || '无'} 事实=${relationFacts} 页签=${tabs.join('/') || '无'} `
          + `云页签选中=${activeCloudTab} 配置表单=${hasConfig} 登录表单=${hasLogin} `
          + `输入框与卡同色=${!!card && offToken.length === 0}(卡=${cardBg || '无'})`
      }
    })
  },
  {
    /* R4-Df：手册页从来没有过活体门禁——它只被 read() 字符串断言管着，
       于是「章节数对不上、目录点了不跳、正文里 <b> 被当字面量印出来」这类失效全都看不见。
       这一屏量三件：① 目录条目数 == 正文 section 数（少一节就是渲染断了）；
       ② 点目录真的把 active 挪过去（只允许一枚选中）；③ 正文不许漏出未渲染的 HTML 字面量。 */
    id: 'st-manual', name: '使用手册', hash: '#/manual',
    act: async (page) => {
      await page.locator('.mn-item').nth(4).click().catch(() => {})
      await page.waitForTimeout(700)
    },
    judge: async (page) => page.evaluate(() => {
      const toc = [...document.querySelectorAll('.mn-item')]
      const secs = [...document.querySelectorAll('section[id^="mn-"]')]
      const active = toc.filter(t => (t.className || '').includes('active')).length
      const body = secs.map(x => x.textContent || '').join('')
      const leaked = /<\/(?:b|strong|kbd|code)>/.test(body)
      return { ok: toc.length >= 20 && secs.length === toc.length && active === 1 && !leaked,
        txt: `目录=${toc.length} 节=${secs.length} 选中=${active} 漏标签=${leaked}` }
    })
  },
  {
    /* ★B1-a（2026-10-17）新增：设置页里的「使用手册已升级为独立阅读页」入口面板。
       为什么必须有这一屏：`st-manual` 走的是 `#/manual`（独立阅读页），而 V3.8.25 B1-a 改的是
       **设置页 `#/settings?page=manual` 那张空态卡**——那上面有一颗书图标，原先外层写死
       `font-size:34px`、图标本体却按 `:size="13"` 渲染（Icon 用 width/height 定尺寸，外层字号对它无效），
       于是那颗"大图标"一直比正文还小。改完必须有人看过，而原来 26 个镜头一个都不走这条 hash，
       文本断言更是完全看不见尺寸。判据：图标宽落在 30–40px 档即脱盲。 */
    id: 'st-settings-manual', name: '手册入口卡（设置页）', hash: '#/settings?page=manual',
    judge: async (page) => page.evaluate(() => {
      const card = document.querySelector('.gs-empty')
      const ico = card ? card.querySelector('.gs-empty-ico svg') : null
      const box = ico ? ico.getBoundingClientRect() : null
      const title = document.querySelector('.gs-empty-title')
      const btn = document.querySelector('.gs-manual-open')
      return { ok: !!card && !!box && box.width >= 30 && box.width <= 40 && !!title && !!btn,
        txt: `卡=${!!card} 图标=${box ? Math.round(box.width) + '×' + Math.round(box.height) : '无'}px 标题=${!!title} 主钮=${!!btn}` }
    })
  },
  {
    /* ★B1-a（2026-10-17）新增：字段管理的"实时预览"。
       V3.8.25 发现这一大片**从未生效过**：预览 HTML 走 `v-html` 注入，注入节点拿不到 scoped 的
       scope id ⇒ `.gs-pv-field[data-v-xxxx]` 匹配不到，8 条预览样式一条都没命中，标签是一串纯文字
       而不是胶囊。判据：胶囊必须有底色与圆角（两者齐 = 令牌样式真的进来了，不再是裸文本）。

       ★★B1-a 当日补录（**第一版这份门禁是空转的，记下来免得再犯**）：
       预览卡 `#/settings?page=resource` 页面**更下方**，实测 `.gs-preview-card` 视口坐标
       y=922、卡高 before 113 / after 127，而截图视口只有 1440×900 且 `fullPage` 没开 ⇒
       取景前 `resetView()` 把滚动归零后，**改动的整张卡在取景框外**。后果：两边截图字节级相同
       （md5 都是 c5be96a9…）、img-diff 判"0 差"，而按 computed style 量，before 的胶囊
       `bg=rgba(0,0,0,0) / radius=0 / pad=0`（裸文本）、after 是 `rgba(94,106,210,0.16) / 99px / 1px 6px`
       ——**判据量到了变化、像素一屏都没看见**。这正是"判据与截图同源才可信"的反面教材：
       判据读的是 `getComputedStyle`（视口外也算），截图只拍视口内。*/
    id: 'st-fields-preview', name: '字段实时预览', hash: '#/settings?page=resource',
    /* 取景前把预览卡滚进视口。用 `block:'start'` 而不是 `block:'end'`/`center`：卡在文档里的
       绝对位置两边同为 y=922，对齐卡顶 ⇒ 两次跑的 scrollTop 相同、胶囊在视口里的落点也相同，
       像素差就只剩胶囊本身那点变化；`center/end` 会因 before/after 卡高 113 vs 127 差出
       不同滚动量，把"位移"混进"变化"里，A/B 反而说不清。 */
    scrollTo: '.gs-preview-card',
    judge: async (page) => page.evaluate(() => {
      const tags = [...document.querySelectorAll('.gs-pv-tag')]
      const bg = tags.length ? getComputedStyle(tags[0]).backgroundColor : ''
      const r = tags.length ? getComputedStyle(tags[0]).borderTopLeftRadius : ''
      const title = document.querySelector('.gs-pv-field-title')
      return { ok: tags.length > 0 && bg !== 'rgba(0, 0, 0, 0)' && parseFloat(r) > 2 && !!title,
        txt: `胶囊=${tags.length} 底色=${bg} 圆角=${r} 标题=${!!title}` }
    })
  },
  {
    /* R4-Dl：⌘K 检索面板进视觉门禁。此前这条链在 theme-audit 与 e2e 里都是零触点（R4-Pa 补了 E2E-37、
       R4-Dk 补了 E2E-38 的运行时判据，但**像素层仍然没人看**——纯样式/版式改动只靠源码文本断言，
       而"面板真开、高亮真渲染、hover 才露出的那排钮真能露"这三件事在源码里都表现为什么都没变。
       词面故意从当前结果流第一行取：写死词会随用户库内容变化而搜不到，那一屏就退化成空态图。 */
    id: 'gp-search', name: '⌘K 检索面板', hash: '#/',
    act: async (page) => {
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('.icon-btn')].find(e => (e.getAttribute('title') || '').includes('全局搜索'))
        if (!document.querySelector('.gp-overlay.open') && btn) btn.click()
      })
      await page.waitForTimeout(900)
      /* 资源卡行固定有星标/删除/外开三枚动作，先把检索面收窄到资源卡，
         再从真实标题取词；否则「全部」里首行若命中好奇心（仅两枚动作），
         hover 判据会随主题下的结果排序漂成 2，镜头本身没有可比性。 */
      await page.locator('.gp-type-tab').filter({ hasText: '资源卡' }).first().click().catch(() => {})
      await page.waitForTimeout(400)
      const word = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.gp-result-item')]
        const row = rows.find(r => r.querySelectorAll('.gp-ri-actions button').length >= 3) || rows[0]
        const t = row ? row.querySelector('.gp-ri-title') : null
        const clean = (t && t.textContent || '').replace(/[^\p{L}\p{N}]+/gu, '')
        return clean.slice(0, 2)
      })
      if (word) { await page.locator('.gp-search-input').fill(word); await page.waitForTimeout(800) }
      /* hover 判据必须在 resetView 把鼠标挪走**之前**测完——那排动作钮就是靠 hover 露出的 */
      const hoverIndex = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.gp-result-item')]
        const index = rows.findIndex(r => r.querySelectorAll('.gp-ri-actions button, .gp-ri-actions .convert').length >= 3)
        return index >= 0 ? index : 0
      })
      await page.locator('.gp-result-item').first().hover().catch(() => {})
      await page.locator('.gp-result-item').nth(hoverIndex).hover().catch(() => {})
      await page.waitForTimeout(350)
      await page.evaluate((index) => {
        const rows = [...document.querySelectorAll('.gp-result-item')]
        const row = rows[index] || rows[0]
        const acts = row ? row.querySelector('.gp-ri-actions') : null
        const vis = acts ? [...acts.querySelectorAll('button, .convert')].filter(b => {
          const r = b.getBoundingClientRect()
          return r.width > 4 && r.height > 4
        }).length : 0
        window.__gpHover = { acts: !!acts, vis }
      }, hoverIndex)
    },
    judge: async (page) => page.evaluate(() => {
      const ov = document.querySelector('.gp-overlay.open')
      const panel = document.querySelector('.gp-panel')
      const input = document.querySelector('.gp-search-input')
      const pr = panel ? panel.getBoundingClientRect() : null
      const op = ov ? Number(getComputedStyle(ov).opacity) : 0
      const marks = [...document.querySelectorAll('mark.gp-hl')]
      const panelBg = panel ? getComputedStyle(panel).backgroundColor : ''
      const markBg = marks.length ? getComputedStyle(marks[0]).backgroundColor : ''
      const inputBg = input ? getComputedStyle(input).backgroundColor : ''
      const rows = document.querySelectorAll('.gp-result-item').length
      const groups = document.querySelectorAll('.gp-group-title').length
      const tabs = document.querySelectorAll('.gp-type-tab').length
      const hover = window.__gpHover || { acts: false, vis: 0 }
      const overflow = pr ? (pr.right > window.innerWidth + 1 || pr.left < -1) : true
      /* ★面板必须压在页面之上且不越视口；输入框不许是浏览器白底（R4-Dh 在设置页抓到过同一类失效） */
      const ok = !!ov && op > 0.9 && !!panel && !!pr && pr.width > 320 && !overflow &&
        rows > 0 && groups >= 1 && tabs >= 6 && marks.length > 0 && markBg !== panelBg &&
        [ 'rgba(0, 0, 0, 0)', panelBg ].includes(inputBg) && hover.acts && hover.vis >= 3
      return { ok, txt: `开=${!!ov}/opacity${op.toFixed(2)} 宽=${panel ? Math.round(pr.width) : 0} 越视口=${overflow} 行=${rows} 组=${groups} tab=${tabs} 高亮=${marks.length} 高亮底色≠卡底=${markBg !== panelBg && !!markBg} 输入框底色=${inputBg === 'rgba(0, 0, 0, 0)' ? '透明(随面板)' : inputBg} hover露钮=${hover.vis}` }
    })
  },
  {
    /* ★S4（V3.8.29）：主题选择器从「一行文字 + 单色圆点」改成三色样例卡之后，
       四主题下"卡里的色点是否还看得见、选中描边是否被底色吃掉"必须逐主题看一眼——
       而它只在**展开态**存在，任何静态截图都拍不到。 */
    id: 'dz-theme-menu', name: '主题色板',
    hash: '#/profile',
    act: async (page) => {
      // 幂等：已经开着就不再点（再点等于关掉 —— 见 closeOverlays 里的交替红说明）
      if ((await page.locator('.more-menu .theme-dropdown').count()) === 0) {
        await page.locator('.more-control > .icon-btn').click({ timeout: 6000 }).catch(() => {})
      }
      await page.waitForTimeout(280)
    },
    judge: async (page) => {
      const r = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.more-menu .theme-dropdown .theme-option')]
        const act = cards.filter((c) => c.classList.contains('active'))
        const dots = cards.map((c) => c.querySelectorAll('.theme-swatch i').length)
        return {
          n: cards.length,
          tag: cards[0] ? cards[0].tagName : '',
          dots,
          act: act.length,
          border: act[0] ? getComputedStyle(act[0]).borderTopColor : '',
          borderW: act[0] ? getComputedStyle(act[0]).borderTopWidth : '',
          nameEmpty: cards.filter((c) => !(c.querySelector('.theme-name') || {}).textContent).length
        }
      })
      const ok = r.n === 4 && r.tag === 'BUTTON' && r.dots.every((x) => x === 3) && r.act === 1
        && r.borderW !== '0px' && r.nameEmpty === 0
      return { ok, txt: `卡=${r.n}/${r.tag} 色点=${r.dots.join(',')} 选中=${r.act} 描边=${r.borderW} ${r.border} 无名称=${r.nameEmpty}` }
    }
  }
]

/**
 * 浮层是否还挂着（三代壳都认：R161 起的中央弹窗 `.md-panel` + V3.2.1 及以前的右侧抽屉 `.drawer`
 * + content ⌘K 浮层 `.gp-overlay.open`）。
 *
 * ★W12(V3.8.12)随迁备案：W10 把画像洞察页重构成三段式后，仪表盘段有两个新弹窗壳，
 * 而本函数只认前两代 ⇒ closeOverlays 判「没开」直接 return，**弹窗会跨场景残留**：
 * 上一场开的复盘弹窗挂在 body 上，下一场的判据与截图全带着它（这是 dz-drill / dz-review /
 * dz-report 三项「全 0」的直接放大器 —— 它们的宿主本就在弹窗里，判据却在空 body 上找）。
 * `.dz-day-modal-overlay` = Heatmap 点格子弹出的日详情；`.pi-rev-overlay` = 画像页周/月复盘。
 */
async function overlayOpen(page) {
  return await page.locator('.md-panel, .drawer, .gp-overlay.open, .dz-day-modal-overlay, .pi-rev-overlay').first().isVisible().catch(() => false)
}
/**
 * R4-En：两个 content 浮层进视觉门禁（#115）。
 * 为什么必须补（★写于 R4-En 当时）：那时采集面板与网页 ⌘K 浮层在 theme-audit 与 e2e 里**都是零触点**
 * （grep e2e.cjs 的 `__zy_cap_*` = 0 条，grep 本脚本的浮层场景 = 0 条）。
 * ★R4-Ew 已把 e2e 侧那半边补上（E2E-40 真点保存核落库、E2E-41 结果行动作区、E2E-42 下钻抽屉）；
 *   本脚本这半边只负责"拍下来"，"点了会不会写库"归 e2e——两把尺子各管一段，别互相顶。
 * 而 R4-Dm 刚在采集下拉里量出一枚本该不可达的退役台面——"资源台"三个字印在选项里且是默认项，
 * 这种形状在源码文本断言里表现为什么都没变。判据里的数都是 2026-10-01 用
 * /tmp/zy_en_probe.cjs 实测出来的（面板 402×521、越界 -10/-189、控件底色 5 枚 1 种、输入框透明随面板）。
 * 浮层注入在宿主页 Shadow DOM（V4.7.9 T2 已隔离），主题靠它自己读 `zy_ui_v2` 判一次，
 * 所以这里同时核一件事：**浮层强调色必须与应用内 `--accent` 同值**（两端各写一份映射，早晚会漂）。
 */
const OVERLAY_SCENES = [
  {
    id: 'ov-capture', name: '采集面板', msg: 'zy-open-capture', ready: '#__zy_cap_save__',
    /* ★R4-Ex：取景前把「链接」框钉成常量。噪声源实测在 `overlay-impl.ts:1418`
       （`linkInput.value = location.href`）——宿主页服务用 listen(0) 现取端口，端口号被印进画面，
       于是这四张 `*-ov-capture` 每次跑都不同（R4-Ev 量到 261 px/张，正好压在同构建噪声地板 305 px 之下，
       像素 A/B 因此一直"看不出问题"）。端口该保持现取（写死会撞本机其它服务，见 R4-Ew②），
       所以消噪在取景侧做，不动产品代码。 */
    pin: async (pg) => pg.evaluate(() => {
      const sr = document.getElementById('__zy_global_overlay_host__')?.shadowRoot || document
      const i = sr.getElementById('__zy_cap_link__')
      if (i) i.value = 'https://zy-visual-baseline.invalid/doc'
    }),
    judge: async (page, expectAccent) => page.evaluate((exp) => {
      const sr = document.getElementById('__zy_global_overlay_host__')?.shadowRoot || document
      const panel = sr.querySelector('.zy-panel')
      const root = sr.getElementById('__zy_global_overlay__') || (panel && panel.closest('div[id^="__zy"]')) || document.body
      const toRgb = (v) => { const sp = document.createElement('span'); sp.style.color = v; document.body.appendChild(sp); const c = getComputedStyle(sp).color; sp.remove(); return c }
      if (!panel) return { ok: false, txt: '面板没渲染' }
      const pr = panel.getBoundingClientRect()
      // W4（V3.8.4）：采集「存入」下拉已退役——统一入资源卡池，改静态 .zy-cap-pool 池提示行。
      // 判据翻转：正向钉池提示行在、文本对；负向钉两枚下拉（#__zy_cap_ws__ / #__zy_cap_cat__）不许回流。
      const poolRow = panel.querySelector('.zy-cap-pool')
      const poolText = poolRow ? (poolRow.textContent || '').trim() : ''
      const wsGone = !sr.getElementById('__zy_cap_ws__')
      const catGone = !sr.getElementById('__zy_cap_cat__')
      const ctrls = [...panel.querySelectorAll('input, select, textarea')]
      const bgs = [...new Set(ctrls.map(c => getComputedStyle(c).backgroundColor))]
      const accent = toRgb((getComputedStyle(root).getPropertyValue('--zy-accent') || '').trim() || '#000')
      const ok = Number(getComputedStyle(panel).opacity) > 0.9 && pr.width > 320 && pr.right <= window.innerWidth + 1 && pr.left >= 0
        && !!poolRow && poolText.includes('资源卡池')
        && wsGone && catGone && bgs.length === 1
        && !!sr.getElementById('__zy_cap_save__') && accent === exp
      return { ok, txt: `宽=${Math.round(pr.width)} 越界=${Math.round(pr.right - window.innerWidth)}px 池行=${poolRow ? '有' : '无'} 池文本=${JSON.stringify(poolText.slice(0, 40))} 台下拉已删=${wsGone} 分类下拉已删=${catGone} 控件底色=${bgs.length}种/${bgs[0] || '无'} 浮层accent==应用accent=${accent === exp}(${accent})` }
    }, expectAccent)
  },
  {
    id: 'ov-search', name: '网页 ⌘K 浮层', msg: 'zy-open-search', ready: '#__zy_si__',
    act: async (page, needle) => {
      await page.locator('#__zy_si__').fill(needle)
      await page.waitForTimeout(900)
    },
    judge: async (page, expectAccent) => page.evaluate((exp) => {
      const sr = document.getElementById('__zy_global_overlay_host__')?.shadowRoot || document
      const inp = sr.getElementById('__zy_si__')
      const panel = inp && inp.closest('.zy-panel')
      if (!panel) return { ok: false, txt: '浮层面板没找到' }
      const pr = panel.getBoundingClientRect()
      const rows = [...sr.querySelectorAll('.zy-result-item')]
      const mark = sr.querySelector('.zy-hl, mark')
      const toRgb = (v) => { const sp = document.createElement('span'); sp.style.color = v; document.body.appendChild(sp); const c = getComputedStyle(sp).color; sp.remove(); return c }
      const root = sr.getElementById('__zy_global_overlay__') || panel.closest('div[id^="__zy"]') || document.body
      const accent = toRgb((getComputedStyle(root).getPropertyValue('--zy-accent') || '').trim() || '#000')
      const inputBg = getComputedStyle(inp).backgroundColor
      const ok = pr.width > 320 && pr.right <= window.innerWidth + 1 && rows.length >= 1
        && !!mark && (inputBg === 'rgba(0, 0, 0, 0)' || inputBg === getComputedStyle(panel).backgroundColor) && accent === exp
      return { ok, txt: `宽=${Math.round(pr.width)} 越界=${Math.round(pr.right - window.innerWidth)}px 行=${rows.length} 高亮=${!!mark} 输入框底色=${inputBg === 'rgba(0, 0, 0, 0)' ? '透明(随面板)' : inputBg} 首行=${rows[0] ? JSON.stringify((rows[0].textContent || '').trim().slice(0, 18)) : '无'} accent一致=${accent === exp}` }
    }, expectAccent)
  }
]

/**
 * 关掉遗留浮层，返回"仍关不掉"。为什么需要它：主题之间**只切 hash 不整页重载**（见下），
 * 浮层是全局的 ⇒ 上一主题收尾没关掉的评审面板会一路盖住后面所有台面图。
 * 先按 Esc；还不掉就点关闭按钮（两代壳都试）——「Esc 关不掉」本身是产品缺陷（R161 实测修掉），
 * 这里兜底是为了让**旧包（V3.2.1）的 before 套**也能出一份干净对照，而不是让缺陷污染证据。
 */
async function closeOverlays(page) {
  /* ★B4（V3.8.29）：顶栏主题选择器是「点一下开、再点一下关」的下拉，不属于 overlay/scrim/mask
     任何一种语义，原先这里收不到它 ⇒ 展开态会泄漏到下一个主题的全部场景（实测 raycast 的
     st-airtable 截图里就挂着一块打开的主题菜单）。泄漏还会反向打断下一个主题：act 再点一次
     等于关掉，于是 dz-theme-menu 在 raycast/notion 上判 0、linear/apple 上判 5——**交替红**。
     这里按「点同一个按钮收回」处理，同时 act 侧也做幂等保护。 */
  if (await page.locator('.more-menu').count()) {
    await page.locator('.more-control > .icon-btn').click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(120)
  }
  for (let i = 0; i < 3; i++) {
    if (!(await overlayOpen(page))) return
    if (i === 0) await page.keyboard.press('Escape').catch(() => {})
    else {
      await page.locator('.md-close, .drawer-close, .pi-rev-close, .dz-day-modal .dz-btn.ghost').first().click().catch(() => {})
      /* R4-Dl：⌘K 浮层没有关闭钮，靠 Esc 或点遮罩空白（`.gp-overlay` 的 @click.self）——
         点面板中心会命中结果行并打开详情，所以点遮罩盒子左上角 */
      await page.locator('.gp-overlay.open').click({ position: { x: 6, y: 6 } }).catch(() => {})
    }
    await page.waitForTimeout(400)
  }
}
/**
 * 截图前把「视角」归零：滚动条 + 鼠标位置。
 * **这是可比性的前提**，不是美化 —— 主题之间只切 hash 不重载（SPA），三种残留都会伪造差异：
 *   ① 滚动位置：R161 实测同一包同一页两次采样，一张在页顶、一张滚到项目详情（体积差 22KB）；
 *   ② 鼠标 hover：实测 `after` 套里某张卡左上多出一个悬浮工具条（📌/📁/🗑/🤖），
 *      就是上一轮点击留下的鼠标位置造成的 hover 态 —— 逐像素 diff 显示 8140 px 差异集中在那一个 196×150 方块里；
 *   ③ 弹窗内部滚动容器同理（`.md-body`）。
 * 归零后 before/after 才是同一视角；差异才只可能来自代码。
 */
async function resetView(page) {
  await page.mouse.move(0, 0).catch(() => {}) /* 鼠标挪到左上角空白，清掉卡片 hover 态 */
  /* ★R4-Ff 修 #127（找了一整轮的那 1px）：`scrollTo(0, 0)` 之后**窗口可以停在 0.5px 上没落定**，
     于是整页内容 y=47.5 而不是 48 —— 截图就差出「y=58 以下整体挪 1px、93,152 变化像素」。
     定位靠的是 R4-Fe 的 scene-state：四份全量跑两两成对判，凡是红的那几对都写着
     `DOM 态：不一致 ⇒ scrollY 0.5→0 ｜ mn-head{y:47.5} → {y:48}`，一次就点到；
     产品 CSS 里没有 scroll-behavior（grep 全站 0 处）⇒ 不是平滑滚动，是滚动落定与截图抢时间。
     处置＝取景侧等它落定：最多补五次、每次 60ms，仍不落定就把残值留在 scene-state 里（红的时候能自证）。 */
  await page.evaluate(async () => {
    const settle = () => {
      window.scrollTo(0, 0)
      const de = document.scrollingElement || document.documentElement
      if (de && de.scrollTop !== 0) de.scrollTop = 0
      return window.scrollY
    }
    for (let i = 0; i < 5; i++) { if (settle() === 0) break; await new Promise(r => setTimeout(r, 60)) }
  }).catch(() => {})
  await page.evaluate((calm) => {
    window.scrollTo(0, 0)
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el.scrollTop) el.scrollTop = 0
    }
    /* R4-Dl：关动画/过渡并跑完非循环动画。静照里本来就没有"正在动"这件事，
       留着它只会让两次采样差在随机帧上；hover 露出这类**终态**判据不受影响（transition:none 让终态瞬时生效）。 */
    if (calm && window.__ZY_CALM__ !== true) {
      window.__ZY_CALM__ = true
      const st = document.createElement('style')
      st.id = '__zy_calm__'
      /* ★R4-Fd（#130 同轮量到的第二条噪声轴）：连光标也钉掉。实测 notion-ov-search 在同构建两跑之间
         差 62 px、**差异带高只有 1 行**、单通道最大差 30、包围盒 422,186–483,186 —— 那是搜索框光标在闪，
         截图赶上了"亮"与"灭"两个相位。光标闪烁不是 CSS animation（calm 管不到它），但静照里同样
         不存在"正在闪"这件事，与关动画是同一类：取景侧钉掉，产品一行没动。
         两类噪声轴的分界见 img-diff 的 --why：幅度 ≤12 且色偏在一侧＝渲染模式差（--disable-lcd-text），
         幅度 ≥30 且只有一两行＝瞬时态差（这条 caret）。 */
      st.textContent = '*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important}'
      document.head.appendChild(st)
    }
    try { for (const a of (document.getAnimations ? document.getAnimations() : [])) { try { a.finish() } catch (e) {} } } catch (e) {}
  }, CALM).catch(() => {})
  await page.waitForTimeout(300)
}

/**
 * ★B1-a（2026-10-17）新增：把镜头声明的 `scrollTo` 目标滚进视口，并等滚动落定。
 *
 * 为什么加：判据读的是 `getComputedStyle`（**视口外一样算得出值**），截图只拍视口内 ——
 * 这两件事不同源。st-fields-preview 第一版就把整个改动放在了取景框外：判据报"胶囊=2 底色=…"，
 * 而两侧截图字节级相同、像素 A/B 判 0 差，等于这一屏根本没进过门禁。修法是让镜头能自报取景目标。
 *
 * 对齐方式取 `block:'start'`：元素在文档里的绝对位置若两边相同，两次跑的滚动量就相同、
 * 元素在视口里的落点也相同，像素差只剩目标自身那点变化。若用 `center/end`，只要目标高度
 * 在改动前后不同（本例卡高 113 vs 127），滚动量就会差出几 px，把"位移"混进"变化"里。
 *
 * `scrollIntoView` 会自动把内层滚动容器（设置页正文 `.gs-content` 自带 overflow）一起滚到位，
 * 所以写窗口滚动是滚不动的（这点第一版也踩过：`window.scrollY` 全程 0）。
 */
async function scrollIntoView(page, sel) {
  return page.evaluate(async (s) => {
    const el = document.querySelector(s)
    if (!el) return { ok: false, why: '选择器没命中：' + s }
    el.scrollIntoView({ block: 'start', inline: 'nearest' })
    // 与 resetView 同思路：等滚动落定，别和截图抢那 0.5px。
    // 落定判据取「元素视口 top 连续两次相同」——比盯 scrollTop 更直接：top 不变就说明不再动了。
    let last = null
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 70))
      const top = Math.round(el.getBoundingClientRect().top)
      if (top === last) break
      last = top
    }
    const r = el.getBoundingClientRect()
    return { ok: true, scrollY: window.scrollY, top: Math.round(r.top), h: Math.round(r.height) }
  }, sel).catch(e => ({ ok: false, why: e instanceof Error ? e.message : String(e) }))
}

/**
 * ★B1-a（2026-10-17）新增：DOM 沉降等待，替掉"盲等 2300ms"。
 *
 * 为什么加：跑 V3.8.25 B1-a 的像素 A/B 时，`st-tags` / `st-airtable` 两屏**偶发**抓不到面板 ——
 * 同一段代码、同一份种子数据，连跑两次：一次 `goto('#/settings?page=tags')` 后 250ms 标签行就在（rows=4），
 * 另一次 2300ms 时还没挂上（rows=0，`.gs-card` 取空 ⇒ judge 里 `getComputedStyle(null)` 直接抛异常，
 * 整个走查中断在后半程）。已验证路由本身没走丢（改用 `location.hash` 赋值就能稳定出现），
 * 是 SPA 挂载慢 + 固定盲等的抽样偶合。
 *
 * 判据：**DOM 指纹连续两次采样不变即视为沉降**（节点数 + hash），每 200ms 一次，最长 6s；
 * 沉降后再走原有的 resetView。失败不抛（超时只是退化成原来的盲等），保持"能跑完"优先。
 *
 * 为什么这不破坏 A/B 可比性：改动前（--pkg=旧 dist）与改动后用**同一个版本的工具**跑，
 * 两边都多等同一道沉降 —— 只减少"抓到半张脸"的噪声，不引入任何方向性偏移。
 */
async function settle(page, label) {
  let last = null
  let stable = 0
  for (let i = 0; i < 30; i++) {
    const fp = await page.evaluate(() => {
      const n = document.getElementsByTagName('*').length
      const h = location.hash
      const panel = document.querySelectorAll('.gs-panel, .mn-list, .deck-frame').length
      return n + '|' + h + '|' + panel
    }).catch(() => null)
    if (fp === null) return
    if (fp === last) { stable++; if (stable >= 1) return } else { stable = 0; last = fp }
    await page.waitForTimeout(200)
  }
}

function pickData() {
  if (argv.data) return path.resolve(String(argv.data))
  const dl = path.join(os.homedir(), 'Downloads')
  const hits = fs.readdirSync(dl).filter(f => /^zhiyuan_backup_.*\.json$/.test(f)).sort()
  if (!hits.length) throw new Error('未找到备份数据；请用 --data=<path> 指定')
  /* ★2026-10-21 修：原来取「按文件名排序的最后一份」——**文件名顺序表达的是时间，
     数据量表达的是前置是否成立**，两者不是一回事。
     事故实录：2026-10-20 那份备份是**空库**（资源 0 / 任务 0 / 好奇 0 / 分类 0），
     按文件名取「最后一份」正好选中它 ⇒ 11 个需要数据前置的场景全部拿到空态，
     2 个 AI 评审弹窗场景连弹窗都开不出来 ⇒ 实拍 88 图（应 100），44 个判据集体失去前置。
     这与 census 那起「取最新日期目录、实测读到两周前那份 ⇒ 零死样式是看着绿其实没查」同族。
     ⇒ 改为**按数据量挑**：遍历候选，取资源+任务+好奇+分类+论证卡合计最大的一份。
     并列时取文件名靠后者（更新的那份），保持"同样多则用较新"的直觉。 */
  const countOf = (f) => {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dl, f), 'utf8'))
      const d = j && (j.zy_data_v2 || j.data) ? (j.zy_data_v2 || j.data) : (j || {})
      const n = (k) => (Array.isArray(d[k]) ? d[k].length : 0)
      return n('resources') + n('tasks') + n('curiosities') + n('categories') + n('argCards')
    } catch { return 0 }
  }
  let best = hits[0], bestN = -1
  for (const f of hits) {
    const n = countOf(f)
    if (n >= bestN) { bestN = n; best = f }
  }
  if (bestN <= 0) {
    console.log(`⚠ 所有候选备份都是空库（${hits.length} 份），实拍判据将失去数据前置——请用 --data=<path> 指定一份有数据的备份`)
  } else {
    console.log(`· 数据源：${best}（${bestN} 条记录 · 按数据量选，非按文件名末位）`)
  }
  return path.join(dl, best)
}

async function main() {
  const dataFile = pickData()
  const pkg = argv.pkg ? path.resolve(String(argv.pkg)) : path.resolve(__dirname, '..', 'dist')
  const tag = String(argv.tag || new Date().toISOString().slice(0, 10))
  const outDir = path.resolve(ROOT, 'docs', '视觉归档', tag)
  const themes = argv.only ? String(argv.only).split(',') : THEMES
/* ★B1-a（2026-10-17）新增 `--scenes=a,b,c`：只跑指定镜头。
   为什么加：26 个镜头里有若干带 `act` 点击的深镜头（抽屉 / 看板 / 池列表 / 下钻 / 复盘 / 热力图），
   它们要求种子数据里有对应内容；数据不全时这些镜头是空态不算数，而**它们开过抽屉/切过 tab 的
   副作用会把后面的设置类镜头带进异常路由**（实测：跑完 19 个深镜头后 `#/settings?page=tags`
   抓到的是空壳）。所以"改动只碰设置页"的时候必须能只取这几个镜头做 A/B，而不是每次都被
   前 19 个空态镜头干扰。默认不加过滤 = 原有全量行为不变。 */
const SCENES = argv.scenes ? String(argv.scenes).split(',').map(s => s.trim()).filter(Boolean) : null
const pick = (list) => SCENES ? list.filter(v => SCENES.includes(v.id)) : list
const views = pick(VIEWS)
const modalViews = pick(MODAL_VIEWS)
const drawerViews = pick(DRAWER_VIEWS)
const dashScenes = pick(DASH_SCENES)
/* ★B7-e：退役的那四条若有人再加回来（`--scenes=` 传进来 / 数组被复制一条），必须立刻失败而不是
   拍出一张量着不存在之物的图 —— 它们的宿主（ReviewPanel）已下线，判据只会稳定报红。 */
for (const s of dashScenes) {
  if (RETIRED_DASH_SCENES.includes(s.id)) throw new Error(`镜头 ${s.id} 已随 W13-D5 退役，不得复活（复活前请先挂回 ReviewPanel）`)
}
if (argv.scenes) {
  const hit = [...views, ...modalViews, ...drawerViews, ...dashScenes].length
  if (!hit) throw new Error('--scenes 没匹配到任何镜头，可选：' + [MODAL_VIEWS, VIEWS, MODAL_VIEWS, DRAWER_VIEWS, DASH_SCENES].flat().map(v => v.id).join(' / '))
  console.log(`镜头过滤：${argv.scenes} → 命中 ${hit} 个`)
}

  if (!fs.existsSync(CHROME)) throw new Error('Chromium 不存在：' + CHROME)
  if (!fs.existsSync(path.join(pkg, 'manifest.json'))) throw new Error('目标不是有效扩展包：' + pkg)
  fs.mkdirSync(outDir, { recursive: true })

  const raw = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  const data = raw.zy_data_v2 || raw
  /* 策展台视觉镜头需要一份真实渲染的数据前置；备份里只有资源池时，给本轮审计临时种一台，
     让画布的四级结构、资源关联、无资源节点与 28px 热区都进入 DOM。只写本次 Chromium 的
     storage，不回写 --data 指向的备份文件。 */
  const AUDIT_WS_ID = 'zy-audit-curation'
  if (!(data.workspaces || []).some(w => w.id === AUDIT_WS_ID)) {
    const at = FREEZE_AT + 12 * 60 * 60 * 1000
    data.workspaces = [
      ...(data.workspaces || []),
      {
        id: AUDIT_WS_ID,
        name: '认知调度研究',
        icon: '🧭',
        color: '#3A6B4C',
        coverTheme: 'deep-sea',
        desc: '把零散信息组织成可被复用、被质疑、被分享的判断。',
        order: 90,
        /* 夹具只供直接深链渲染；标记归档避开 R64 的旧台合并，避免启动迁移把临时台删掉。
           普通顶栏仍不会出现它，且其余备份数据继续走现行迁移，标签双栏等场景不受影响。 */
        archived: true,
        kind: 'curation',
        callCount: 0,
        lastCalledAt: at,
      },
    ]
    const cats = [
      ['audit-cat-thesis-gap', '真正的瓶颈', '问题不在信息不足，而在判断没有被组织。', 0],
      ['audit-cat-signal', '信号识别', '先分清哪些信息值得进入认知系统。', 1, 'audit-cat-thesis-gap'],
      ['audit-cat-evidence', '证据组织', '让资源围绕判断形成可追溯的结构。', 1],
      ['audit-cat-reuse', '调用与复用', '在问题出现时把证据重新调回现场。', 2, 'audit-cat-evidence'],
      ['audit-cat-gap', '边界与反例', '主动保留会推翻当前判断的材料。', 3, 'audit-cat-evidence'],
      ['audit-cat-share', '成果表达', '把论证结构变成他人可阅读的方案。', 4],
    ]
    data.categories = [
      ...(data.categories || []),
      ...cats.map(([id, name, description, order, parentId]) => ({
        id,
        workspaceId: AUDIT_WS_ID,
        name,
        description,
        order,
        ...(parentId ? { parentId } : {}),
      })),
    ]
    const card = (id, title, categoryId, sourceType, description) => ({
      id,
      kind: 'resource',
      title,
      description,
      linkType: 'url',
      link: 'https://example.com/' + id,
      workspaceId: AUDIT_WS_ID,
      categoryId,
      sourceType,
      tags: ['认知调度'],
      pinned: false,
      callCount: 1,
      customFields: {},
      assets: [],
      createdAt: at,
      updatedAt: at,
    })
    data.resources = [
      ...(data.resources || []),
      {
        ...card('audit-thesis', '知识工作者的真正瓶颈，已经从内容生产转向认知调度。', '', 'own-work', '当生成变得廉价，稀缺的是在正确时刻把信息、判断与证据重新调回现场的能力。'),
        isThesis: true,
      },
      card('audit-r1', '浏览器里的工作现场', 'audit-cat-signal', 'official', '工作发生在标签页之间，调度也必须发生在现场。'),
      card('audit-r2', '证据链的最小结构', 'audit-cat-evidence', 'academic', '结论、理由、证据与边界需要同时可见。'),
      card('audit-r3', '复用发生在问题出现时', 'audit-cat-evidence', 'media', '能被快速召回的知识，才会变成能力。'),
      card('audit-r4', '把一次解决变成可交付方案', 'audit-cat-evidence', 'own-work', '结构化成果让经验可以分享，也可以被检验。'),
    ]
  }
  /* 标签双栏判据必须有“选中标签下确实有卡”的前置；旧样例备份的 tagTree 为空，
     实测只能量到单行和无卡片空态。这里只向本次 Chromium 注入两个根标签，
     并把已知标签挂到一张活资源卡上，不改备份文件。 */
  const TAG_AUDIT_SELECTED = '认知调度'
  const TAG_AUDIT_PLAIN = '待验证'
  const tagRows = Array.isArray(data.tagTree)
    ? data.tagTree.filter(node => node && typeof node === 'object' && node.id && node.name)
    : []
  if (!tagRows.some(node => node.name === TAG_AUDIT_SELECTED)) {
    tagRows.push({ id: 'audit-tag-selected', name: TAG_AUDIT_SELECTED, children: [] })
  }
  if (!tagRows.some(node => node.name === TAG_AUDIT_PLAIN)) {
    tagRows.push({ id: 'audit-tag-plain', name: TAG_AUDIT_PLAIN, children: [] })
  }
  data.tagTree = tagRows
  const tagTarget = (data.resources || []).find(row => row && !row.deletedAt && !row.isThesis)
    || (data.resources || []).find(row => row && !row.deletedAt)
  if (tagTarget) {
    tagTarget.tags = Array.from(new Set([
      ...(Array.isArray(tagTarget.tags) ? tagTarget.tags : []),
      TAG_AUDIT_SELECTED,
    ]))
  }

  /* 三卡详情是固定巡检场景；备份可能没有好奇心卡，补一张只供本次 Chromium 渲染。 */
  if (!(data.curiosities || []).some(c => c && !c.deletedAt)) {
    const curioAt = FREEZE_AT + 11 * 60 * 60 * 1000
    data.curiosities = [{
      id: 'audit-curio-detail',
      kind: 'curiosity',
      question: '当信息随手可得，什么才值得被长期追踪？',
      sourceUrl: 'https://example.com/audit-curio',
      status: 'doing',
      pinned: false,
      tags: ['认知调度'],
      customFields: {},
      assets: [],
      createdAt: curioAt,
      updatedAt: curioAt,
      ...(data.curiosities || []),
    }]
  }
  /* 四卡详情巡检需要选题卡；备份可能没有，补一张只供本次 Chromium 渲染。 */
  if (!(data.topics || []).some(t => t && !t.deletedAt)) {
    const topicAt = FREEZE_AT + 12 * 60 * 60 * 1000
    data.topics = [{
      id: 'audit-topic-detail',
      kind: 'topic',
      title: '把每日调度方法整理成可发布的对外成果',
      description: '从任务、选题与证据链中提炼一套可复用的调度方法。',
      statusId: 'topic-making',
      dueDate: new Date(FREEZE_AT).toISOString().slice(0, 10),
      pinned: false,
      tags: ['内容系统'],
      customFields: {},
      assets: [],
      createdAt: topicAt,
      updatedAt: topicAt,
      ...(data.topics || []),
    }]
  }
  /* ★V3.9.16：方向树折叠判据改为**独立夹具**。
     旧逻辑只在备份完全没有项目时才补，真实库有项目时这条分支不会执行，
     实测因此仍会因备份夹具 `directions[].projects` 为空而跳过。
     这里无条件注入一个专用方向/项目/指标/任务，只影响本次 Chromium storage，不改备份文件。 */
  const TREE_AUDIT_DIR_ID = 'audit-tree-fold-dir'
  const TREE_AUDIT_PROJECT_ID = 'audit-tree-fold-proj'
  const treeAt = FREEZE_AT + 13 * 60 * 60 * 1000
  data.compass = data.compass || {
    vision: { content: '', updatedAt: 0 },
    mission: { content: '', updatedAt: 0 },
    directions: [],
  }
  if (!Array.isArray(data.compass.directions)) data.compass.directions = []
  data.compass.directions = data.compass.directions.filter(d => d && d.id !== TREE_AUDIT_DIR_ID)
  data.compass.directions.push({
    id: TREE_AUDIT_DIR_ID,
    name: '认知调度研究',
    status: 'active',
    term: 'mid',
    projects: [{
      id: TREE_AUDIT_PROJECT_ID,
      name: '认知调度产品化',
      nextStep: '让方向树折叠判据在四主题实拍中真实可判。',
      isFocused: false,
      progress: 0,
      status: 'active',
      order: 0,
      metrics: [{
        id: 'audit-tree-fold-metric',
        title: '视觉验收覆盖完整',
        target: '四主题真判',
        acceptance: '四主题实拍不再跳过方向树折叠',
        taskIds: ['audit-tree-fold-task'],
      }],
    }],
  })
  data.tasks = (data.tasks || []).filter(t => t && t.id !== 'audit-tree-fold-task')
  data.tasks.push({
    id: 'audit-tree-fold-task',
    kind: 'task',
    title: '补齐方向树实拍夹具',
    description: '让折叠判据在真实渲染上有数据可判。',
    projectId: TREE_AUDIT_PROJECT_ID,
    metricId: 'audit-tree-fold-metric',
    status: 'doing',
    priority: 'high',
    customFields: {},
    tags: ['视觉验收'],
    pinned: false,
    createdAt: treeAt,
    updatedAt: treeAt,
  })
  console.log(`方向树折叠夹具：${TREE_AUDIT_DIR_ID}/${TREE_AUDIT_PROJECT_ID}`)
  /* V3.9.15：项目全景多指标阅读节奏夹具。
     不复用“空库才补”的方向树夹具——真实库通常已有方向与项目，空库分支不会执行；
     这里单独注入一个审计专用项目，保证 compass-pano-multi 每次都能在真实渲染里
     覆盖 4 指标、长标题与收容任务。只写本次 Chromium storage，不修改备份文件。 */
  const PANO_AUDIT_PROJECT_ID = 'audit-pano-multi-proj'
  const PANO_AUDIT_DIR_ID = 'audit-pano-multi-dir'
  const panoAt = FREEZE_AT + 14 * 60 * 60 * 1000
  data.compass = data.compass || {
    vision: { content: '', updatedAt: 0 },
    mission: { content: '', updatedAt: 0 },
    directions: [],
  }
  if (!Array.isArray(data.compass.directions)) data.compass.directions = []
  data.compass.directions = data.compass.directions.filter(d => d && d.id !== PANO_AUDIT_DIR_ID)
  data.compass.directions.push({
    id: PANO_AUDIT_DIR_ID,
    name: '认知调度产品化',
    status: 'active',
    term: 'mid',
    projects: [{
      id: PANO_AUDIT_PROJECT_ID,
      name: '多指标阅读节奏审计',
      nextStep: '验证四条指标泳道在长标题下仍能保持稳定阅读节奏。',
      isFocused: true,
      progress: 0,
      status: 'active',
      order: 0,
      metrics: [
        {
          id: 'audit-pano-metric-1',
          title: '把分散在浏览器标签页里的判断，整理成可复用的证据链',
          target: '证据链可被第三人复核',
          acceptance: '每个核心判断都能追到来源、反例与适用边界',
          taskIds: ['audit-pano-task-1', 'audit-pano-task-2'],
        },
        {
          id: 'audit-pano-metric-2',
          title: '建立面向真实业务问题的资源调用路径',
          target: '高频问题可在 30 秒内调回材料',
          acceptance: '检索结果能直接进入当前任务上下文',
          taskIds: ['audit-pano-task-3'],
        },
        {
          id: 'audit-pano-metric-3',
          title: '让一次解决过程沉淀为可分享的结构化方案',
          target: '形成可交付的策展成果',
          acceptance: '分享页保留层级关系与资源链接',
          taskIds: [],
        },
        {
          id: 'audit-pano-metric-4',
          title: '验证方向树与每日行动之间的闭环是否真正减少漂移',
          target: '连续四周主攻不偏移',
          acceptance: '今日三件事均可追溯到项目与成功指标',
          taskIds: ['audit-pano-task-4'],
        },
      ],
    }],
  })
  data.tasks = (data.tasks || []).filter(t => t && !String(t.id).startsWith('audit-pano-task-'))
  data.tasks.push(
    {
      id: 'audit-pano-task-1', kind: 'task',
      title: '整理浏览器现场里的判断与证据',
      description: '覆盖长任务标题在窄泳道中的换行行为。',
      projectId: PANO_AUDIT_PROJECT_ID, metricId: 'audit-pano-metric-1',
      status: 'doing', priority: 'high', customFields: {}, tags: ['视觉验收'],
      pinned: false, createdAt: panoAt, updatedAt: panoAt,
    },
    {
      id: 'audit-pano-task-2', kind: 'task',
      title: '为关键判断补齐反例与适用边界',
      description: '同一指标下的第二条任务。',
      projectId: PANO_AUDIT_PROJECT_ID, metricId: 'audit-pano-metric-1',
      status: 'todo', priority: 'medium', customFields: {}, tags: ['视觉验收'],
      pinned: false, createdAt: panoAt + 1, updatedAt: panoAt + 1,
    },
    {
      id: 'audit-pano-task-3', kind: 'task',
      title: '把高频问题与对应资源建立可召回索引',
      description: '第二指标任务。',
      projectId: PANO_AUDIT_PROJECT_ID, metricId: 'audit-pano-metric-2',
      status: 'todo', priority: 'high', customFields: {}, tags: ['视觉验收'],
      pinned: false, createdAt: panoAt + 2, updatedAt: panoAt + 2,
    },
    {
      id: 'audit-pano-task-4', kind: 'task',
      title: '复盘本周三件事与项目指标的对齐情况',
      description: '第四指标任务。',
      projectId: PANO_AUDIT_PROJECT_ID, metricId: 'audit-pano-metric-4',
      status: 'doing', priority: 'medium', customFields: {}, tags: ['视觉验收'],
      pinned: false, createdAt: panoAt + 3, updatedAt: panoAt + 3,
    },
    {
      id: 'audit-pano-task-orphan', kind: 'task',
      title: '尚未归入任何成功指标、需要重新判断归属的长标题任务',
      description: '用于验证收容泳道固定在最后。',
      projectId: PANO_AUDIT_PROJECT_ID,
      status: 'todo', priority: 'low', customFields: {}, tags: ['视觉验收'],
      pinned: false, createdAt: panoAt + 4, updatedAt: panoAt + 4,
    },
  )
  console.log(`项目全景夹具：${PANO_AUDIT_PROJECT_ID} · 4 指标 + 1 收容道`)
  /* ★B5-a：折叠判据的数据前置——方向树里至少得有一个项目舱，否则 .tw-head 恒为 0，
     "每舱都有卡头 / 折叠真的摘节点"这两条无从判起（见 treeSkip 处注释）。
     ★V3.9.6 修（2026-10-21）：探针原来读 `data.directions`，但真库的形状是
     `data.compass.directions`（见 stores/compass.ts:80 / app.ts:106）⇒ 探针恒为 false，
     "数据前置不满足"这条判据**判错了**，导致折叠判据在有 6 个舱的项目库上仍可能整轮跳过。
     现在按真形状读，并保留顶层 directions 作旧备份兼容。 */
  const compassDirs = (data.compass && Array.isArray(data.compass.directions))
    ? data.compass.directions
    : (Array.isArray(data.directions) ? data.directions : [])
  const dataHasProjects = compassDirs.some(d => d && d.id === TREE_AUDIT_DIR_ID
    && Array.isArray(d.projects) && d.projects.some(p => p && p.id === TREE_AUDIT_PROJECT_ID))
  console.log(`方向树数据前置：方向 ${compassDirs.length} 个 · 含项目舱 ${compassDirs.filter(d => Array.isArray(d.projects) && d.projects.length > 0).length} 个`)
  const alive = (data.resources || []).filter(r => !r.deletedAt).length
  console.log(`数据源：${path.basename(dataFile)}（资源 ${(data.resources || []).length} / 活 ${alive} · 分类 ${(data.categories || []).length} · 策展台 ${(data.workspaces || []).length}）`)
  console.log(`扩展包：${pkg}`)
  console.log(`归档到：${outDir}`)

  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    executablePath: CHROME,
    ignoreDefaultArgs: ['--disable-extensions'],
    /* ★R4-Ex 试过又撤掉的一条路（记录免得重走）：给 chromium 加
       --disable-skia-runtime-opts / --disable-partial-raster / --disable-gpu-shader-disk-cache，
       想消掉边线带的取色抖动。实测**没消掉**（连采仍每次有 3–7 张在 1–5 行高的边线上差 3–20 px），
       反而让 raycast-st-manual 整页差 98,518 px（包围盒 0,58–1439,899）——一次改动没带来确定性，
       只带来新的不确定。⇒ 抖动改由 img-diff 的"变化像素 / 抖动像素"二分来判，见该脚本。 */
    /* ★R4-Fe 撤掉 R4-Fd 加的一条旗标（**我自己的归因错了一次，记在这里免得再走**）：R4-Fd 量到池卡列表
       同构建两跑差 368 px、色偏只在一侧，判成"LCD 子像素 vs 灰度"，于是加 `--disable-lcd-text` 钉灰度，
       当时拿"钉完两跑 0 差"当证据。★但那是**单主题连采**（--only=notion）——R4-Fd 自己又量过：
       单主题跑与全量跑不可互比（会话顺序影响画面）。R4-Fe 用**全量两跑**复测：加了旗标之后
       `notion-deck-pool-list` 仍然差 368 px、色偏仍然只在一侧（A=0 B=376），而 96 张主页面场景的
       DOM 几何与计算样式**逐点全同** ⇒ 这一族不在文字 AA 模式上，是**光栅层的非确定性**，
       这条旗标管不到它 ⇒ 撤。与 R4-Ex 那三条的区别现在清楚了：那三条改不了，这一条也改不了，
       区别只在我这次误以为改得了。 */
    args: [`--disable-extensions-except=${pkg}`, `--load-extension=${pkg}`, `--hide-scrollbars`]
  })

  let [worker] = ctx.serviceWorkers()
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 20000 })
  const extId = new URL(worker.url()).host
  const base = `chrome-extension://${extId}/${EXT_INDEX}`
  /* R4-Dl：冻结 Date（只冻无参构造与 Date.now，带参的 new Date(x) 原样透传）。
     性能计时不受影响——本脚本不测时间，只测像素。 */
  if (FREEZE) await ctx.addInitScript((ms) => {
    const Real = Date
    const F = class FrozenDate extends Real {
      constructor(...a) { if (a.length === 0) super(ms); else super(...a) }
      static now() { return ms }
    }
    window.Date = F
  }, FREEZE_AT)

  /* R4-En：content 浮层注入在 http/https 页，扩展页里没有它的宿主 —— 与 perf 的 M5 同一手法 */
  const http = require('http')
  const ovServer = http.createServer((rq, rs) => {
    rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    rs.end('<!doctype html><title>知源浮层走查宿主页</title><h1>浮层走查宿主页</h1><p>这一段文字用来确认浮层是注入在本页而不是扩展页。</p>')
  })
  await new Promise(r => ovServer.listen(0, '127.0.0.1', r))
  const ovPort = ovServer.address().port
  const ovUrl = `http://127.0.0.1:${ovPort}/`

  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  /* 宿主页必须在长巡检开始前就创建：本轮实测连续跑完 19 个扩展页场景后再
     `ctx.newPage()` 会卡住，后续 content 浮层永远拍不到。提前建页不改变任何判据。 */
  const ovPage = await ctx.newPage()
  ovPage.setDefaultTimeout(20000)

  /* R4-Et 类名普查：包一层 screenshot，每拍一张就把当时 DOM 里所有 class token 记账（主页面与浮层页都包）。
     为什么要它：孤儿 CSS 的静态扫描会误杀（Transition 生成的类、数据修饰类、v-html 里的类），
     R4-Dj 那次就因为"没有活证据"一条没删。以后删除要同时满足：静态零引用 + 全部场景截图时刻的 DOM 里查无此类。 */
  const classSeen = new Map()
  const censusOf = async (pg) => {
    try {
      const toks = await pg.evaluate(() => [...document.querySelectorAll('[class]')]
        .flatMap(e => (e.getAttribute('class') || '').split(/\s+/)).filter(Boolean))
      for (const t of toks) classSeen.set(t, (classSeen.get(t) || 0) + 1)
    } catch { /* 采不到不影响截图 */ }
  }
  /* ★R4-Fd/Fe 场景几何记账：给三处已知跳变坐标留下"截图那一刻"的元素链，用来把"同构建两跑差 1px"
     这类跳变**点到具体元素**（#127 手册页 y=58 以下整体下移 1px、#131 设置页标签区 y=859 一条 1 行的线、
     #130 池卡列表胶囊 y≈500——那一条已由 --disable-lcd-text 钉掉，留坐标是为了下次换轴时还有对照）。
     两次 --tag 跑完把两份 scene-state.json 一比即可，不必再靠人眼在 104 张图里找。 */
  /* 四个点各盯一族：(720,58) 手册页那条分界本身、(720,120) **分界下方**——整片挪 1px 只有采下方才看得见
     （只采分界上那一个点会两边同 y，错过 #127 的形态）、(940,859) 设置页标签区那条 1 行的线、
     (280,500) 池卡列表胶囊（光栅层那一族的现场）。 */
  const STATE_PTS = [[720, 58], [720, 120], [940, 859], [280, 500]]
  const sceneState = {}
  const stateOf = async (pg, file) => {
    if (!file) return
    try {
      sceneState[path.basename(file)] = await pg.evaluate((pts) => ({
        scrollY: window.scrollY,
        docH: document.scrollingElement ? document.scrollingElement.scrollHeight : -1,
        pts: pts.map(([x, y]) => ({
          at: `${x},${y}`,
          chain: document.elementsFromPoint(x, y).slice(0, 3).map((e) => {
            const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
            return {
              cls: (e.getAttribute('class') || e.tagName).slice(0, 40),
              y: +r.y.toFixed(2), h: +r.height.toFixed(2),
              bt: cs.borderTopWidth, bb: cs.borderBottomWidth, bbc: cs.borderBottomColor,
              bg: cs.backgroundColor, op: cs.opacity, tr: cs.transform
            }
          })
        }))
      }), STATE_PTS)
    } catch { /* 采不到不影响截图 */ }
  }
  {
    const orig = page.screenshot.bind(page)
    page.screenshot = async (opt) => { const r = await orig(opt); await censusOf(page); await stateOf(page, opt && opt.path); return r }
  }

  // 首次进入让扩展完成初始化（否则随后注入会被 createDefaultData 覆盖）
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)

  const ui = { ...(data.uiPrefs || {}) }
  await page.evaluate(async ({ d, u }) => {
    await chrome.storage.local.set({ zy_data_v2: d, zy_ui_v2: u })
  }, { d: data, u: ui })
  await page.waitForTimeout(400)

  // R161：AI 评审弹窗用不可达网关打开（左栏/阶段条/指令条/底栏照常渲染，不依赖真实 Key）
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      zy_ai_v1: { baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'audit', model: 'audit', depth: 'eco', personas: [], customPersonas: [] }
    })
  })
  await page.waitForTimeout(300)

  /* R170 备案：后注入的 zy_ui_v2 到不了**运行中**的 store.ui（R128-A1 的 mergeExternalUIPrefs
     会替换 uiCache 对象，而 store.ui 持有旧引用）⇒ boot 后注入的 wsViewMode 永远读不到，
     真库一旦存在脏 isThesis 卡（curationMetrics 取第一张），资源台就回落「默认金字塔」，
     资源卡详情镜头 .res-card 恒命中 0（v3.6.1 基线同样复现 ⇒ 工具盲区，非产品回退）。
     注入完成后强制整页重载一次，让 boot 重新 loadUIPrefs 读全量偏好；
     R161「reload 丢 hash」的坑用「记下 → 重载 → 写回」闭环（此处 hash 恒为空，防御性保留）。 */
  {
    const keepHash = await page.evaluate(() => location.hash)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2500)
    await page.evaluate((h) => { if (location.hash !== h) location.hash = h }, keepHash)
    await page.waitForTimeout(600)
  }

  const shots = []
  /** R161：Esc 若关不掉弹窗，遗留浮层会串场到下一主题的四个台面图（同文档内切 hash 不重载），
   *  24 张图里有 18 张就被一条弹窗盖住了 —— 这正是本轮实测抓到的 Modal.vue 缺陷，故列为硬告警。 */
  const escLeak = []
  const drawerFail = []
  /** R167：AI 评审弹窗的三条新结构（对照区 / 一次性指令条 / 分栏把手）缺一即记账 */
  const modalFail = []
  /** R2-②③：DeckTabs 三张卡 + 槽内子任务视口判据（原 R169-T4 项目调度 spotlight 改靶） */
  const spotFail = []
  const dashFail = []
  const overlayFail = [] /* R4-En：content 浮层两场景 */ /* R172-T13：仪表盘七场景 */
  const frameFail = [] /* ★B1-a：scrollTo 取景失败 / 判据目标落在取景框外的记账 */
  const treeFail = [] /* R3-B′：完整方向树项目层折叠活体判据 */
  const treeSkip = [] /* ★B5-a：数据前置不满足时的**显式跳过**，与 ❌ 分开记账 */
  for (const theme of themes) {
    // 上一主题遗留的浮层先清掉（best-effort）：不掩盖问题——下面每张弹窗图收尾都会判一次 Esc
    if (await overlayOpen(page)) {
      console.log(`    ⚠ 进入主题 ${theme} 时仍有一条评审浮层挂着（说明上一主题的 Esc 没生效）—— 先清场`)
      await closeOverlays(page)
    }
    // 切主题：直接改 <html data-theme> —— tokens.css 的四套主题全部以该属性为选择器，
    //   改属性即时生效。**不用整页重载**：2026-09-22 实测 reload 会丢掉 URL hash，
    //   导致同主题内 4 张图全部截到 `#/`（首版 16 图里 9 张 md5 重复即此坑）。
    //   同时写回 storage 保持一致，防路由切换时被 store 覆盖回旧值。
    const okTheme = await page.evaluate(async (t) => {
      const cur = (await chrome.storage.local.get('zy_ui_v2'))['zy_ui_v2'] || {}
      cur.theme = t
      await chrome.storage.local.set({ zy_ui_v2: cur })
      document.documentElement.dataset.theme = t
      return document.documentElement.dataset.theme
    }, theme)
    for (const v of views) {
      await page.goto(base + v.hash, { waitUntil: 'domcontentloaded' })
      await settle(page, v.id) /* ★B1-a：DOM 沉降后再盲等，避免抓到"设置子页还没挂载"的半张脸 */
      await page.waitForTimeout(2300)
      /* ★V3.9.12：方向树被 KeepAlive 保留，而新增的 `compass-pano` 场景会把它切到全景态。
         下一主题再拍“方向台”时，若不复位，取到的仍是项目全景（全量首跑实测 3 主题 × 2 张）。
         这里显式切回项目塔，再等真实卡头出现；超时仍继续，由下方 treeFail 如实记账。 */
      if ((v.id === 'compass' || v.id === 'compass-tree') && dataHasProjects) {
        await page.locator('.view-seg .vs-b', { hasText: '项目塔' }).first().click({ timeout: 1500 }).catch(() => {})
        /* ★V3.9.19：view-seg 随引导条退役迁入左栏，而左栏在全景态隐藏（display:none 点不到）——
           上一主题的 pano 场景残留全景态时，先点全景自己的「回项目塔」（.ps-back）复位再兜底等卡头；
           本轮全量实跑 raycast/apple/notion 三主题曾因此全舱=0（判据空转被如实记账）。 */
        await page.locator('.pano-switch .ps-back').first().click({ timeout: 2500 }).catch(() => {})
        await page.waitForTimeout(500)
        await page.locator('.tw-head').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {})
      }
      await resetView(page) /* 视角归零（滚动 + 鼠标 hover），否则 md5/像素对照全是假的 */
      const hash = await page.evaluate(() => location.hash)
      const file = path.join(outDir, `${theme}-${v.id}.png`)
      await page.screenshot({ path: file })
      const kb = Math.round(fs.statSync(file).size / 1024)
      shots.push(file)
      let extra = ''
      if (v.id === 'settings-changelog') {
        const j = await page.evaluate(() => {
          const groups = [...document.querySelectorAll('.gs-cl-item.current .gs-cl-group')]
          const columns = groups[0] ? getComputedStyle(groups[0].parentElement).gridTemplateColumns.trim().split(/\s+/).length : 0
          const points = document.querySelector('.gs-cl-item.current .gs-cl-points')
          const ps = points ? getComputedStyle(points) : null
          const item = document.querySelector('.gs-cl-item.current')
          const list = document.querySelector('.gs-cl-list')
          const ir = item?.getBoundingClientRect(), lr = list?.getBoundingClientRect()
          return {
            groups: groups.length,
            columns,
            justify: ps?.textAlign || '',
            maxWidth: ps?.maxWidth || '',
            spread: !!(ir && lr && (lr.right - ir.right) < 44),
          }
        })
        const ok = j.groups > 0 && j.columns === 1 && j.justify === 'justify'
          && j.maxWidth === 'none' && j.spread
        if (!ok) dashFail.push(`${theme}/${v.id}：更新日志正文不是单列铺满（分组=${j.groups} 列=${j.columns} 对齐=${j.justify} 最大宽=${j.maxWidth} 右侧余量=${j.spread}）`)
        extra = ` 分组=${j.groups} 列=${j.columns} 两端对齐=${j.justify === 'justify'} 铺满=${j.spread}`
      }
      if (v.id === 'manual') {
        const j = await page.evaluate(() => {
          const main = document.querySelector('.mn-main')
          const content = document.querySelector('.mn-content')
          const body = document.querySelector('.mn-body')
          const mr = main?.getBoundingClientRect(), br = body?.getBoundingClientRect()
          return {
            main: !!main && !!content,
            contentWidth: content ? Math.round(content.getBoundingClientRect().width) : 0,
            contentMax: content ? getComputedStyle(content).maxWidth : '',
            fill: !!(mr && br && (br.right - mr.right) < 42),
          }
        })
        const ok = j.main && j.contentMax === 'none' && j.contentWidth >= 760 && j.fill
        if (!ok) dashFail.push(`${theme}/${v.id}：手册正文仍有右侧空白（宽=${j.contentWidth}px 最大宽=${j.contentMax} 铺满=${j.fill}）`)
        extra = ` 正文宽=${j.contentWidth}px 最大宽=${j.contentMax} 铺满=${j.fill}`
      }
      /* R3-B′/B1：方向台两条镜头共用同一套活体判据——静态断言只证明代码在，不证明渲染对。
         ① 卡头数 == 分支数 == caret 数（每张卡头都有开合把手）
         ② 折叠卡里 **一个指标分支都没有**（v-if 真摘节点，不是 v-show 藏起来）
         ③ 有数据可判（0 张卡头 = 数据没种上，判据空转）
         ④ compass-tree 另判「重定向真的发生了」：hash 必须落到 #/compass（老深链不许变成死页） */
      if (v.id === 'compass' || v.id === 'compass-tree') {
        const j = await page.evaluate(() => {
          /* ★W12(V3.8.12)随迁备案：方向台第 4 层已随 W11 由「三列并排网格」改为纵向项目舱，
             原锚 .tree-project-branch / .tp-head / .tp-caret / .tree-metric-branch / .folded
             五个类名全部退役 ⇒ 本段自 W11 起就「一张卡头都没有」空转，
             而判据把空转当失败报出，W11/W12 两轮都误读成环境缺口（实为选择器失效）。
             现按真实结构重写：舱=.tower / 卡头=.tw-head / 开合把手=.tw-fold（aria-expanded 承担折叠态）
             / 指标卡=.metric-card（挂在 .tw-body 内）。
             所守行为未变：① 每个舱都有卡头（有卡头无把手 = 假折叠的反面）
             ② 收起的舱不得渲染指标卡（折叠是假折叠）③ 老深链重定向仍成立。 */
          const towers = [...document.querySelectorAll('.tower')]
          const heads = [...document.querySelectorAll('.tw-head')]
          // 收起态 = .tw-fold[aria-expanded="false"]
          const foldedTowers = towers.filter((t) => {
            const f = t.querySelector('.tw-fold')
            return f && f.getAttribute('aria-expanded') === 'false'
          })
          /* ★判定必须查「可见性」而不是「DOM 里有没有」—— 舱身用的是 v-show，
             收起时 display:none 但节点仍在 DOM 里（这是 v-show 的定义，不是缺陷）。
             先量到这个坑：判据按 querySelectorAll('.metric-card').length 判，
             于�� 4 个收起舱全部误报「折叠是假折叠」，而用户看到的是正确折叠。
             改用 offsetParent（display:none 时为 null）判真实可见性。 */
          const bad = foldedTowers.filter(t => {
            const body = t.querySelector('.tw-body')
            if (!body) return false
            const vis = body.offsetParent !== null || getComputedStyle(body).display !== 'none'
            return vis && t.querySelectorAll('.metric-card').length > 0
          }).length
          // 另记：收起舱仍带指标卡 DOM 是 v-show 的正常形态，单独报个数供人判断是否需要改 v-if
          const domInFolded = foldedTowers.reduce((s, t) => s + t.querySelectorAll('.metric-card').length, 0)
          return {
            branches: towers.length,
            heads: heads.length,
            folded: foldedTowers.length,
            carets: document.querySelectorAll('.tw-fold').length,
            metrics: document.querySelectorAll('.metric-card').length,
            bad, domInFolded, hash: location.hash
          }
        })
        extra = ` 舱=${j.branches} 卡头=${j.heads} 开合把手=${j.carets} 收起=${j.folded} 指标卡=${j.metrics} 收起舱内DOM残留=${j.domInFolded}`
        if (!j.heads && !dataHasProjects) treeSkip.push(`${theme}/${v.id}：独立方向树夹具没有种上项目舱 ⇒ 折叠判据**跳过**`)
        else if (!j.heads) treeFail.push(`${theme}/${v.id}：一张项目舱卡头都没有（数据没种上或视图没渲染）——判据空转`)
        else if (j.bad) treeFail.push(`${theme}/${v.id}：${j.bad} 个收起的舱里指标卡**仍然可见** ⇒ 折叠是假折叠`)
        else if (j.folded === 0) treeFail.push(`${theme}/${v.id}：没有任何收起舱（夹具未覆盖默认折叠态）⇒ 折叠判据空转`)
        else if (j.carets !== j.heads) treeFail.push(`${theme}/${v.id}：开合把手 ${j.carets} != 卡头 ${j.heads} ⇒ 有卡头没有开合把手`)
        if (v.id === 'compass-tree') {
          extra += ` 落点=${j.hash}`
          if (!/^#\/compass(\?|$)/.test(j.hash)) treeFail.push(`${theme}/${v.id}：#/compass/tree 未重定向到 /compass（实际 ${j.hash}）⇒ 老深链在丢命`)
        }
      }
      console.log(`  ✓ ${theme.padEnd(8)} ${v.name.padEnd(4)} hash=${(hash || '#/').padEnd(26)}${extra} → ${path.basename(file)} (${kb}KB)`)
    }
    // R161：AI 评审中央弹窗（走 设置 › AI 助手 › 本周回顾 —— 该入口已接左栏与指令条）
    for (const m of modalViews) {
      await page.setViewportSize({ width: m.width, height: m.height })
      await page.goto(base + '#/settings', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1600)
      await page.locator('.gs-nav-item, .gs-nav button, button', { hasText: 'AI 助手' }).first().click().catch(() => {})
      await page.waitForTimeout(700)
      await page.locator('.gs-btn', { hasText: '回顾' }).first().click().catch(() => {})
      await page.waitForTimeout(2000)
      await resetView(page) /* 弹窗内部滚动容器与鼠标位置同样归零：两档图的差异必须只来自宽度 */
      const shell = await page.locator('.md-panel').first().isVisible().catch(() => false)
      const dual = await page.locator('.ai-dual').first().isVisible().catch(() => false)
      /* R167：上半部压缩后的两条新结构——一次性指令条（三栏）与可拖分栏把手。
         它们在弹窗里都是"占住下半部"的前提，缺一个就说明上半部又胖回去了。 */
      const dir = await page.locator('.ai-dir').first().isVisible().catch(() => false)
      /* 分栏把手按宽度判：≥1200 双栏必须有把手，≤1199 已降单栏 ⇒ 把手**不该在**
         （单栏还挂一根拖宽把手，是"能拖一个不存在的分界"那种假控件） */
      const wantDrag = m.width >= 1200
      const drag = await page.locator('.ai-drag').first().isVisible().catch(() => false)
      const file = path.join(outDir, `${theme}-${m.id}.png`)
      await page.screenshot({ path: file })
      const kb = Math.round(fs.statSync(file).size / 1024)
      shots.push(file)
      const modalOk = shell && dual && dir && drag === wantDrag
      console.log(`  ${modalOk ? '✓' : '✗'} ${theme.padEnd(8)} ${m.name.padEnd(6)} 壳=${shell ? 'md-panel' : '未开'} 对照区=${dual ? '有' : '无'} 指令条=${dir ? '有' : '无'} 分栏把手=${drag ? '有' : '无'}(应${wantDrag ? '有' : '无'})   → ${path.basename(file)} (${kb}KB)`)
      if (!shell) console.log(`    ⚠ ${theme}/${m.id} 没抓到 .md-panel —— 弹窗未打开，这张图不作数`)
      if (shell && !modalOk) modalFail.push(`${theme}/${m.id}：对照区=${dual} 指令条=${dir} 分栏把手=${drag}（宽 ${m.width} 应为 ${wantDrag}）`)
      await page.keyboard.press('Escape').catch(() => {})
      await page.waitForTimeout(400)
      // R161：Esc 必须**真**关掉 —— 本轮实测 Modal.vue 的 `watch(() => open)` 缺 `immediate`，
      //   而宿主是 `<AiSuggestionDrawer v-if="aiJob" :job="…">`（open 出生即 true）⇒ 监听从未注册
      //   ⇒ Esc 无效、面板不聚焦。这条判据把该缺陷钉死在每一次视觉归档里（关不掉即非零退出）。
      if (await page.locator('.md-panel').first().isVisible().catch(() => false)) {
        escLeak.push(`${theme}/${m.id}`)
        console.log(`    ⚠ ${theme}/${m.id} Esc 没关掉弹窗 —— 会让下一主题的台面图全部被盖住`)
      }
      await closeOverlays(page) /* 兜底清场（旧包的 .drawer 在此清掉，不把遗留带进下一主题） */
    }
    // R165-A 补漏：三张卡的详情抽屉（本轮主交付面）——判据不过即记账，收尾统一非零退出
    for (const v of drawerViews) {
      /*★B7-e（2026-10-18）补清场：本循环是**唯一不在镜头前调closeOverlays 的**一个
        （views / dashScenes / OVERLAY_SCENES 三个循环都调了），后果实测极硬：
          drawer-resource 镜头点开资源卡详情抽屉 → 它的 `.drawer-overlay` 全屏遮罩**留在页面上**
          → 下一个镜头 drawer-task 的 `page.locator('.bt-tab').click()` 被遮罩 intercepts pointer events
          → click 静默超时（被 .catch(() => {}) 吞掉，脚本不报错）→ tab 根本没切
          → 「任务卡详情开=否」+ 后面所有镜头在遮罩下量，全批判据一起红成 0。
        ★这类红最容易被误读成"本批把页面改崩了"：本批回归 1,937/0、死 CSS 0/0、vue-tsc 0 错都绿，
          且 `git stash` 后用V3.8.39 基线复跑**同样崩** ⇒ 是工具缺陷，不是产品缺陷。
        教训与 R170 同族：**`.click().catch(() => {})` 会把"点不动"变成静默无输出**，
        判据红时必须先确认"动作真的执行了"，而不是先怀疑被测物。 */
      await closeOverlays(page)
      await page.setViewportSize(VIEWPORT)
      await page.goto(base + v.hash, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1800)
      if (v.prep) {
        await page.locator(v.prep).first().click({ timeout: 10000 }).catch((e) => {
          drawerFail.push(`${theme}/${v.id}：预处理点击 ${v.prep} 失败 —— ${String(e.message || e).split('\n')[0]}`)
        })
        await page.waitForTimeout(1000)
      }
      if (v.tab) {
        /* 点完必须验「目标档现在真的是选中态」——**不能比 before/after**：
           drawer-task 的目标 tab「任务卡」恰好就是默认档，点之前就已经选中态，
           比对法会把"本来就对"误报成"没点动"（第一版守卫就这样误判了一次）。
           正确口径是**只验终态**：点完这一屏要拍的就是任务卡，任务卡没亮着＝动作没生效。 */
        await page.locator('.bt-tab', { hasText: v.tab }).first().click({ timeout: 8000 }).catch(() => {})
        await page.waitForTimeout(1200)
        const onNow = await page.locator('.bt-tab.on').innerText().catch(() => '')
        if (!onNow.includes(v.tab)) {
          drawerFail.push(`${theme}/${v.id}：点了「${v.tab}」Tab 但选中态是「${onNow}」——多半是上一次镜头残留的遮罩吞了点击，先查 closeOverlays 有没有在镜头前跑`)
          console.log(`  ⚠ ${theme.padEnd(8)} ${v.name} — 点 Tab「${v.tab}」未生效（当前选中「${onNow}」），本屏不作数`)
          continue
        }
      }
      const n0 = await page.locator(v.card).count().catch(() => 0)
      /* R170 备案：慢机日（冷挂墙钟 ~2.7s）1800ms 等不够懒 chunk+挂载落位 ⇒ 补等重数一次，等够再判死（不放宽判据） */
      let n = n0
      if (!n) { await page.waitForTimeout(2200); n = await page.locator(v.card).count().catch(() => 0) }
      if (!n) {
        drawerFail.push(`${theme}/${v.id}：台面上没有卡片可点（${v.card} 命中 0）——数据没种上或视图没渲染`)
        console.log(`  ✗ ${theme.padEnd(8)} ${v.name} — ${v.card} 命中 0，这张图不作数`)
        continue
      }
      /* ★B7-e：点之前先说清"点的是谁"——`.click().catch(() => {})` 会把"点不动/点空"变成静默无输出，
         而判据红时日志里只剩一个 0，排查成本极高。点完同样要验终态。 */
      const before = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return { found: false };
        const r = el.getBoundingClientRect();
        return { found: true, cls: (el.className || '').slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) };
      }, v.card).catch(() => ({ found: false }))
      if (!before.found) { console.log(`  ⚠ ${theme.padEnd(8)} ${v.name} — ${v.card} 在 DOM 里不存在`); continue }
      await page.locator(v.card).first().click({ timeout: 10000 }).catch((e) => {
        drawerFail.push(`${theme}/${v.id}：点 ${v.card} 失败 —— ${String(e.message || e).split('\n')[0]}`)
      })
      /* ★V3.9.6 修：抽屉落位改成**轮询等真终态**，不再用固定 1200ms。
         病灶：2026-10-21 全量走查里 apple/drawer-resource 报了「点了 .res-card 但 .ref-form 没出现」，
         而同一镜头随后 resetView 复读时是开着的、截图也对（`开=是`）—— 说明抽屉**确实开了**，
         只是 1200ms 这个固定等待在慢机日不够（进场动效 + onTaskRowClick 260ms 单击去抖 + 首帧懒挂载）。
         这与 R170 备案的「等不够就判死」是同一族病：固定等待 = 拿机器的快慢当判据。
         修法不是放宽判据，而是**等它真的出现**：最多 6s，每 150ms 轮询一次 `.open` 可见性。
         真没开就还是判红（终态仍由 opened 决定），只是不再被时钟误伤。 */
      let openedNow = false
      for (let i = 0; i < 40; i++) {
        openedNow = await page.locator(v.open).first().isVisible().catch(() => false)
        if (openedNow) break
        await page.waitForTimeout(150)
      }
      if (!openedNow) {
        drawerFail.push(`${theme}/${v.id}：点了 ${v.card}（${before.cls} ${before.w}×${before.h} @y${before.y}）但 ${v.open} 没出现 —— 抽屉没开`)
        /*★把崩溃原文打出来：`.click().catch()` 与"没出现"这两条线索都指不到根因上，
          真正的错在渲染边界里（日志一个字不留）。B30a 的兜底卡只把 message 显示在页面上。 */
        const crash = await page.evaluate(() => {
          const e = document.querySelector('.re-msg');
          return e ? String(e.textContent || '').slice(0, 200) : '';
        }).catch(() => '')
        console.log(`  ⚠ ${theme.padEnd(8)} ${v.name} — 点了 ${before.cls}（${before.w}×${before.h}）但 ${v.open} 没出现${crash ? '；页面渲染错误：' + crash : ''}`)
      }
      await resetView(page)
      const opened = await page.locator(v.open).first().isVisible().catch(() => false)
      /* R166 定案 6 / R167 / V4.4.0：AI 入口一律贴任务对象，格数按卡种固定（任务 2 / 资源 1 / 好奇 0）
         ⇒ 声明 aiCount 时要求"恰好 N 格"，少一格（合并回单枚钮）或多一格都算不过；未声明的按"≥1 枚"判。
         aiCount=0 是现行正向判据，不能被 `|| 1` 吞成旧口径。 */
      const aiCount = await page.locator(v.ai).count().catch(() => 0)
      const aiExpectDeclared = Object.prototype.hasOwnProperty.call(v, 'aiCount')
      const aiInRow = aiExpectDeclared ? aiCount === v.aiCount : aiCount > 0
      /* R167 红线：主标题只准出现在抽屉头一处（正文里那份 .ref-title 已退役，加回来即红） */
      const h1Count = v.h1 ? await page.locator(v.h1).count().catch(() => -1) : 1
      const footCount = await page.locator(v.foot).count().catch(() => -1)
      /* R169-T5b：徽标反相只在"真 hover + 真 accent 底"上才暴露，静态读源码判不了 ——
         在真 DOM 上悬停后读宿主上的 --ai-mark-fill：声明成 #fff 才算"白头 accent 眼"生效。
         （渐变填在 accent 底上会糊成一片，这是本轮最贵的视觉陷阱。） */
      let invertOk = true, invertInfo = ''
      if (v.invert) {
        await page.locator(v.invert).first().hover().catch(() => {})
        await page.waitForTimeout(280)
        const got = await page.evaluate((sel) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const cs = getComputedStyle(el)
          return { fill: cs.getPropertyValue('--ai-mark-fill').trim(), bg: cs.backgroundColor }
        }, v.invert)
        invertOk = !!got && got.fill === '#fff' && !!got.bg && got.bg !== 'rgba(0, 0, 0, 0)'
        invertInfo = ` 反相=${invertOk ? '是' : '否'}(${got ? (got.fill || '未声明') : '无元素'})`
        if (!invertOk) drawerFail.push(`${theme}/${v.id}：hover accent 底未反相（--ai-mark-fill=${got ? got.fill || '未声明' : '无元素'}）⇒ 徽标会糊进底色`)
      }
      const file = path.join(outDir, `${theme}-${v.id}.png`)
      await page.screenshot({ path: file })
      const kb = Math.round(fs.statSync(file).size / 1024)
      shots.push(file)
      const ok = opened && aiInRow && footCount === 2 && h1Count === 1 && invertOk
      console.log(`  ${ok ? '✓' : '✗'} ${theme.padEnd(8)} ${v.name.padEnd(6)} 开=${opened ? '是' : '否'} AI入口行=${aiInRow ? '是' : '否'}(${aiCount}${aiExpectDeclared ? '/' + v.aiCount : ''}) 主标题=${h1Count === 1 ? '一处' : h1Count + ' 处'} 页脚钮=${footCount}${invertInfo}   → ${path.basename(file)} (${kb}KB)`)
      if (!ok && (footCount !== 2 || h1Count !== 1 || !opened || !aiInRow)) drawerFail.push(`${theme}/${v.id}：开=${opened} AI入口行=${aiInRow}(计${aiCount}，应${aiExpectDeclared ? v.aiCount : '≥1'}) 主标题处数=${h1Count}（应为 1） 页脚钮数=${footCount}（应为 2）`)
      await page.keyboard.press('Escape').catch(() => {})
      await page.waitForTimeout(400)
      await closeOverlays(page)
    }
    // V4.3.1 改靶：调度台收为任务驱动的单列工作面。
    // 今日三件事独占一行，任务页承载完整任务池 + 月历；右侧案头栏已退役。
    await page.setViewportSize(VIEWPORT)
    await page.goto(base + '#/?tab=task', { waitUntil: 'domcontentloaded' })
    await settle(page, 'desk-home')
    await page.waitForTimeout(2000)
    await resetView(page)
    const spot = await page.evaluate(() => {
      return {
        layout: !!document.querySelector('.desk-layout.desk-layout-single'),
        workBoard: !!document.querySelector('.work-board'),
        focusRows: document.querySelectorAll('.focus-row').length,
        handBoard: !!document.querySelector('.hand-board'),
        handGrid: !!document.querySelector('.hand-grid'),
        taskWorkbench: !!document.querySelector('.task-workbench'),
        calendar: !!document.querySelector('.task-calendar'),
        sideRail: !!document.querySelector('.side-rail'),
        oldTabs: document.querySelectorAll('.bt-tab').length,
      }
    })
    const spotFile = path.join(outDir, `${theme}-deck.png`)
    await page.screenshot({ path: spotFile })
    shots.push(spotFile)
    const spotOk = spot.layout && spot.workBoard && spot.focusRows === 3 && spot.handBoard
      && spot.taskWorkbench && spot.calendar && !spot.sideRail && spot.oldTabs === 0
    console.log(`  ${spotOk ? '✓' : '✗'} ${theme.padEnd(8)} ${'deck'.padEnd(4)} 单列=${spot.layout ? '是' : '否'} 工作单=${spot.workBoard ? '是' : '否'} 三件事=${spot.focusRows}/3 任务面=${spot.handBoard && spot.taskWorkbench ? '是' : '否'} 月历=${spot.calendar ? '是' : '否'} 案头栏=${spot.sideRail ? '在' : '已退役'} 旧Tab=${spot.oldTabs}   → ${path.basename(spotFile)} (${Math.round(fs.statSync(spotFile).size / 1024)}KB)`)
    if (!spotOk) spotFail.push(`${theme}/deck：${JSON.stringify(spot)}（应：单列工作台 + 恒三格今日焦点 + 完整任务工作面 + 月历 + 旧案头栏与旧 Tab 为零）`)

    // V4.8.4：资源卡「查看全部」：一级资源页签 → 右侧抽屉的列表形态（四主题各一张）
    await page.goto(base + '#/?tab=resource', { waitUntil: 'domcontentloaded' })
    await settle(page, 'home-resource-all')
    await page.waitForTimeout(1600)
    await page.locator('.hand-link').first().click({ timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(1200)
    await page.locator('.drawer .dk-view', { hasText: '列表' }).first().click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(700)
    await resetView(page)
    const pl = await page.evaluate(() => {
      const rows = document.querySelectorAll('.drawer .pcp-row').length
      const cards = document.querySelectorAll('.drawer .pcp-card').length
      const none = document.querySelectorAll('.drawer .pcp-tag-none').length
      const filterSelect = document.querySelector('.drawer .dk-filters.select .dk-select')
      const filterOptions = filterSelect ? [...filterSelect.options].map(x => (x.textContent || '').trim()) : []
      const statusSelect = !!filterSelect
        && filterSelect.value === 'all'
        && ['全部', '待打标', '已调出', '从未调出'].every(label => filterOptions.some(x => x.startsWith(label)))
      const drawerOpen = !!document.querySelector('.drawer')
      const firstLevel = document.querySelectorAll('.hand-tab.on').length === 1
      return { rows, cards, none, statusSelect, filterValue: filterSelect?.value || '', drawerOpen, firstLevel }
    })
    const plFile = path.join(outDir, `${theme}-deck-pool-list.png`)
    await page.screenshot({ path: plFile })
    shots.push(plFile)
    const plOk = pl.drawerOpen && pl.firstLevel && pl.rows > 0 && pl.cards === 0 && pl.statusSelect
    console.log(`  ${plOk ? '✓' : '✗'} ${theme.padEnd(8)} ${'池列表'.padEnd(4)} 抽屉=${pl.drawerOpen ? '开' : '否'} 一级页签=${pl.firstLevel ? '是' : '否'} 行=${pl.rows} 网格残留=${pl.cards} 无标签标=${pl.none} 状态下拉=${pl.statusSelect ? `是/${pl.filterValue}` : '否'}   → ${path.basename(plFile)} (${Math.round(fs.statSync(plFile).size / 1024)}KB)`)
    if (!plOk) spotFail.push(`${theme}/deck-pool-list：${JSON.stringify(pl)}（应：一级资源页签 + 全部资源抽屉打开 + 列表有行 + 网格零残留 + 状态下拉默认「全部」且含四档筛选项）`)

    /* R3-Cc：三张卡共用的批量栏（DeckBatchBar）——池面板这侧底色由 surface-2 换成 accent-light，
       四主题各拍一张，量「栏在 / 全选·反选·应用标签三枚齐 / 卡型动作在槽内」，量完退出批量免得串染。
       V4.7.0 起在一级资源页签的「全部资源卡」抽屉内直接量。 */
    await page.evaluate(() => { const b = document.querySelector('.drawer .dk-batch'); if (b) b.click() })
    await page.waitForTimeout(700)
    await resetView(page)
    const bb = await page.evaluate(() => {
      const bar = document.querySelector('.drawer .dkb-bar')
      const labels = bar ? [...bar.querySelectorAll('button')].map(x => (x.textContent || '').trim()) : []
      return { on: !!bar, hasSel: labels.includes('全选'), hasInv: labels.includes('反选'), hasTag: labels.includes('应用标签'), del: labels.some(x => x.includes('删除')) }
    })
    const bbFile = path.join(outDir, `${theme}-deck-batch.png`)
    await page.screenshot({ path: bbFile })
    shots.push(bbFile)
    await page.evaluate(() => { const b = document.querySelector('.drawer .dk-batch'); if (b) b.click() })
    await page.waitForTimeout(400)
    const bbOk = bb.on && bb.hasSel && bb.hasInv && bb.hasTag && bb.del
    console.log(`  ${bbOk ? '✓' : '✗'} ${theme.padEnd(8)} ${'批量栏'.padEnd(4)} 栏=${bb.on ? '是' : '否'} 全选=${bb.hasSel ? '是' : '否'} 反选=${bb.hasInv ? '是' : '否'} 打标=${bb.hasTag ? '是' : '否'} 卡型动作=${bb.del ? '在' : '缺'}   → ${path.basename(bbFile)} (${Math.round(fs.statSync(bbFile).size / 1024)}KB)`)
    if (!bbOk) spotFail.push(`${theme}/deck-batch：${JSON.stringify(bb)}（应：共用栏渲染且 全选/反选/应用标签/卡型动作 齐全）`)
    await closeOverlays(page)
    await page.setViewportSize(VIEWPORT)
    for (const sc of dashScenes) {
      await page.setViewportSize(VIEWPORT)
      await page.goto(base + (sc.hash || '#/profile'), { waitUntil: 'domcontentloaded' }) // ★W9 退役重指带备案：仪表盘/复盘段宿主由 /settings?page=dashboard迁画像洞察页 /profile
      await page.waitForTimeout(2400)
      /* ★B1-a：补上 DOM 沉降等待。st-tags / st-airtable 就在这个循环里，实测偶发"2400ms 到了
         面板还没挂上"（rows=0、.gs-card 取空 ⇒ judge 里 getComputedStyle(null) 抛 TypeError）。
         上面 views 循环早已用 settle() 替盲等，这一段当时漏了。放在盲等之后：稳定就立刻返回，
         不稳定才继续等，只会更稳不会更慢。 */
      await settle(page, sc.id)
      /* V4.7.2：画像洞察默认落在时间轴。热力图相关场景必须先显式切回热力图，
         否则 .pi-hmbox 与日详情弹窗都不会挂载；默认时间轴本身由 profile 台面场景守。 */
      if (sc.id === 'dz-heatmap' || sc.id === 'dz-day') {
        const heatTab = page.locator('.pi-view-tab[data-profile-view="heatmap"]').first()
        if (await heatTab.isVisible().catch(() => false)) {
          await heatTab.click({ timeout: 8000 }).catch(() => {})
          await page.waitForTimeout(450)
        }
      }
      /* ★B7-e（2026-10-18）补「宿主到位」守卫 —— 这是 dz七场景长期全红的真根因，
         形态与 drawer 那次同类但更隐蔽：
         `goto(base + '#/profile')` 改的只是 **hash**，同文档内 Playwright 不重载，
         Vue Router 的路由组件是**懒 chunk**，要等 import 回来才换页。而 `settle()` 的稳定判据
         里虽然含 `location.hash`，hash 此刻已经是 `#/profile` 了 —— 于是「hash 已对 + DOM 节点数
         连续两次相同（还是**旧页面**的节点数）」被判成沉降，**立刻返回**。
         后果：整段 dz 判据量的是**上一个镜头的页面**（实测七张图全是调度台），
         四主题读数一模一样（`chip=0/5`、`格=0`、`日详情=false`）——
         ★这正是「四主题全0 = 都没渲染」那类假绿的变体：不是主题问题，是根本没走到被测页。
         修法不是放宽判据，而是**在判据之前先验「这个场景的宿主真的在」**，不在就 reload 一次
         （reload 会真重载文档，懒 chunk 必挂载）。守卫失败时如实记进 dashFail，不静默跳过。
         ★宿主**必须按 hash 前缀逐场景推**，不能一律用 `.pi-hero`——本循环里还有
           `#/settings?page=tags`（标签双栏）/ `#/manual`（手册）/ `#/`（⌘K面板）三类，
           用画像页的类去核它们会把**自己的镜头**判成"未挂载"（实测五屏被误伤）。 */
      const HOST = sc.host
        || (sc.hash === '#/' ? '.desk-layout, .work-board'
          : sc.hash && sc.hash.startsWith('#/settings') ? '.gs-panel'
            : sc.hash === '#/manual' ? '.mn-page'
              : '.pi-hero')
      if (!(await page.locator(HOST).first().isVisible().catch(() => false))) {
        /* ★2026-10-21 修：`page.reload()` 直接打回当前 URL——而此刻 page 可能已被
           上一个镜头导航到**非扩展地址**（本轮实测：⌘K 面板里点开一张 `zy-asset://`
           附件卡 ⇒ 浏览器新开了一个 `file://` 标签页，page 停在那个地址上）。
           对 `file://` 做 reload ⇒ `net::ERR_FILE_NOT_FOUND` ⇒ **整个审计中断**
           （后面 20+ 个镜头一张没拍、判据一条没跑，退出码却是 1，看起来像"判据红"）。
           ⇒ 修法不是吞掉异常，是**先把 page 带回扩展地址**再 reload：
             导航到目标 hash（这本身就会换文档），再 reload 兜底懒 chunk。
           与「等选择器出现不等固定时长」是同一条纪律：不假设页面停在哪。 */
        const curUrl = page.url()
        /* ★V3.9.21 修：这里原来只在「page 已离开扩展」时 goto、否则 reload。
           实测 notion/gp-search 掉到了空白页：curUrl 仍是扩展地址（startsWith(base) 成立），
           但文档本身已空（URL 的 hash 读成 ''、.desk-layout 不在）⇒ reload 会复现空白。
           判据改为**看文档是否还在目标 hash**，不在就直接 goto 目标地址；
           只有 URL 已经在目标 hash、宿主仍缺失时，reload 才是兜底手段。 */
        const targetUrl = base + (sc.hash || '#/profile')
        /* 同 URL 的 page.reload() 在本机 Chromium 会偶发不返回；goto 同一地址本身就会
           重建文档，也能让懒 chunk 重新挂载，故统一走带超时的 goto。 */
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {})
        await page.waitForTimeout(2400)
        await settle(page, sc.id + ':reload')
        if (!(await page.locator(HOST).first().isVisible().catch(() => false))) {
          /* ★V3.9.21 诊断增强：宿主缺失时把「页面上真实存在什么」一并打出来，
             否则只会看到一句「未挂载」，分不清是路由没到、数据为空还是选择器过期。 */
          const diag = await page.evaluate(() => ({
            url: location.hash,
            navside: document.querySelector('.navside') ? getComputedStyle(document.querySelector('.navside')).display : '无',
            viewSeg: !!document.querySelector('.view-seg'),
            pano: !!document.querySelector('.pano-switch'),
            towers: document.querySelectorAll('.tw-head').length,
            dirHeads: document.querySelectorAll('.dir-head').length,
            spineText: (document.querySelector('.spine')?.textContent || '').replace(/\s+/g, ' ').slice(0, 90),
          })).catch(() => null)
          dashFail.push(`${theme}/${sc.id}：reload 后宿主仍未挂载（${HOST} 不在，hash=${sc.hash || '#/profile'}）——这一屏不作数，先查路由与懒 chunk；诊断=${JSON.stringify(diag)}`)
          console.log(`  ⚠ ${theme.padEnd(8)} ${sc.name.padEnd(6)} 宿主 ${HOST} 未挂载，本屏不作数 · ${JSON.stringify(diag)}`)
          continue
        }
        console.log(`  · ${theme.padEnd(8)} ${sc.name.padEnd(6)} 同 hash 未换页（懒 chunk），已 reload 兜底`)
      }
      /* ★V3.9.3：画像洞察页的年度宿主传 default-expanded，全年网格默认就在位；
         不再点「看全年 ›」——那个入口仍属于其它宿主，展开/收起双回程由 W7-3 守。
         这里只确认宿主已给出全年格；缺失时留空，由下方判据点名，不静默补一次点击。 */
      if (sc.id === 'dz-heatmap') {
        /* ★W18：日详情场景会先切到「今天」且不复位；本场景必须显式切回「本年」，
           否则 .pi-hmbox 根本不挂载（实测四主题各少一张图、普查 token 腰斩）。
           这不是放宽判据，而是把场景间的隐式状态依赖显式化。 */
        await page.locator('.pi-range-tab[data-range="year"]').first().click({ timeout: 8000 }).catch(() => {})
        await page.waitForTimeout(400)
        await page.locator('.dz-months .dz-cell').first().waitFor({ state: 'attached', timeout: 6000 }).catch(() => {})
      }
      if (sc.act) await sc.act(page)
      await resetView(page)
      /* ★B1-a：判据与截图必须同源。resetView 刚把滚动归零，而 `judge` 读的是 getComputedStyle
         ——**视口外一样算得出值**；截图只拍视口内。两件事不同源，这一屏就可以"判据量到了变化、
         两侧截图却字节相同、像素 A/B 判 0 差"地空转（st-fields-preview 第一版实测正是如此：
         预览卡在文档 y=922、视口高 900，整张卡在取景框外）。
         镜头可声明 scrollTo 把取景目标滚进视口；滚不动/没命中记进 frameFail，不允许静默。
         注意钩子必须放在 **resetView 之后、screenshot 之前**：resetView 会把所有滚动容器归零。 */
      if (sc.scrollTo) {
        const sv = await scrollIntoView(page, sc.scrollTo)
        if (!sv.ok) frameFail.push(`${theme}/${sc.id}：scrollTo 失败（${sv.why}）⇒ 这一屏可能又拍在取景框外`)
      }
      const info = await sc.judge(page)
      const f = path.join(outDir, `${theme}-${sc.id}.png`)
      await page.screenshot({ path: f })
      shots.push(f)
      console.log(`  ${info.ok ? '✓' : '✗'} ${theme.padEnd(8)} ${sc.name.padEnd(6)} ${info.txt}   → ${path.basename(f)} (${Math.round(fs.statSync(f).size / 1024)}KB)`)
      if (!info.ok) dashFail.push(`${theme}/${sc.id}：${info.txt}`)
      await closeOverlays(page)
    }
    /* ===== R4-En：content 浮层两场景（采集面板 / 网页 ⌘K）===== */
    // 浮层自己读 zy_ui_v2 判主题（Shadow DOM，不共享扩展页的 data-theme），故上面刚写回的 storage 主题对它生效。
    let appAccent = ''
    try {
      appAccent = await within(page.evaluate(() => {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
        const sp = document.createElement('span'); sp.style.color = v; document.body.appendChild(sp)
        const c = getComputedStyle(sp).color; sp.remove(); return c
      }), 5000, '读取应用 accent')
    } catch (e) { /* 取不到就走判据红 */ }
    console.log(`  · ${theme.padEnd(8)} content 浮层准备（accent=${appAccent || '未取到'}）`)
    /* ★2026-10-21 修：检索词面从注入的真实库里取一张卡的标题里一段**连续非空白**文字。
       病根：原写法是 `String(title).replace(/\s+/g, '').slice(0, 4)`——**删掉**空白再截前 4 字。
       而 content script 的匹配口径是 `blob.toLowerCase().includes(kw)`（blob 含**原标题**，空格还在），
       于是「(2) X 上的…」被抽成「(2)X」，原标题里却是「(2) x」⇒ 永远匹配不上 ⇒ 行数恒 0。
       实测四主题一致地报「行=0」，看着像浮层坏了，其实是**检索词自己造错了**。
       ⇒ 改为取标题里一段**连续非空白**子串（该串必然是原标题的子串 ⇒ 必然命中）。
       这与「census 取两周前那份」「pickData 取空库那份」同族：都是**工具自己假设了没验证的东西**。 */
    const ovNeedle = ((data.resources || []).find(r => r && r.title) || {}).title
    const needle = (() => {
      const t = String(ovNeedle || '')
      /* 只要**字母/数字/汉字**的连续段（排除纯标点段，如「(2)」这种编号），
         长度 ≥2 才算——一段真文字必然是原标题子串 ⇒ 必然命中 */
      const runs = t.match(/[\p{L}\p{N}]{2,}/gu) || []
      if (runs.length) return runs[0].slice(0, 6)
      return '资源'
    })()
    for (const sc of OVERLAY_SCENES) {
      console.log(`  · ${theme.padEnd(8)} ${sc.name} 打开宿主页`)
      await ovPage.goto(ovUrl, { waitUntil: 'load' })
      /* ★V3.8.41：等 content script **真的就绪**，不再固定等 1400ms。
         病根：`ovPage` 是循环外复用的同一个 page，每个镜头 goto 后只等固定时长，
         而 MV3 content script 的注入时刻受 service worker 唤醒时机影响（本机实测可差出秒级）。
         时长不够就 `chrome.tabs.sendMessage` 打到"还没注入的页面" ⇒
         `Could not establish connection. Receiving end does not exist.`
         ⇒ 表现是**两个 content 场景随机红**，而产品代码一行没改——最坏的一种假红：
           它会让人以为改坏了浮层，去改真正没问题的东西。
         ★就绪的判据不用造标记（content script 侧本来就没有 window 标记，加一个只为测试服务反而污染产品）：
           **直接用一次探测消息去问**——问的就是后面真要发的那条消息，能问通就是就绪。
           与「等选择器真的出现，不等固定时长」（M6）是同一条纪律，两处都写着。 */
      /* ★V3.9.21 修：原来只探测一次就放弃。本轮实测 notion 主题下 content script
         偶发没注入，结果整张 ov 截图缺失（119/120）。改为「探测 → 有限重试 →
         再探测」；仍然失败才交给判据红，不静默放过。
         注意：content script 由 MV3 按 manifest 注入，且产物是 loader（不是
         content/index.js）。这里不伪造第二次注入，只把等待改成可收敛的轮询。 */
      let contentReady = false
      /* MV3 service worker 可能在本轮长巡检后进入休眠；继续调用旧 Worker 句柄会一直不返回。
         改从仍活着的扩展页调用 chrome.tabs，并用真实存活探针 `zy-ping` 等回包。 */
      const probeContent = () => within(page.evaluate(async ({ p }) => {
        const tabs = await chrome.tabs.query({ url: `http://127.0.0.1:${p}/*` })
        if (!tabs[0]) return false
        try {
          const reply = await chrome.tabs.sendMessage(tabs[0].id, { type: 'zy-ping' })
          return reply && reply.ok === true
        }
        catch (e) { return false }
      }, { p: ovPort }), 5000, 'content script 存活探测').catch(() => false)
      const CONTENT_READY = Date.now() + 20000
      while (Date.now() < CONTENT_READY) {
        contentReady = await probeContent()
        if (contentReady) break
        await ovPage.waitForTimeout(300)
      }
      await ovPage.waitForTimeout(400)   /* 就绪后再留一点余量给首帧渲染 */

    {
      const os = ovPage.screenshot.bind(ovPage)
      /* ★R4-Fe：浮层页也要记 DOM 态。R4-Fd 的 scene-state 只包在主页面截图上（104 张里只覆盖 96 张），
         于是 apple-ov-search 那条 1 行、幅度 30 的差**没有活证据可查**——正是"证据面比断言窄"的老形状。 */
      ovPage.screenshot = async (opt) => { const r = await os(opt); await censusOf(ovPage); await stateOf(ovPage, opt && opt.path); return r }
    }
      let ready = false
      let opened = true
      try {
        await within(page.evaluate(async ({ p, t }) => {
          const tabs = await chrome.tabs.query({ url: `http://127.0.0.1:${p}/*` })
          if (!tabs[0]) throw new Error('宿主页 tab 未找到')
          await chrome.tabs.sendMessage(tabs[0].id, { type: t })
        }, { p: ovPort, t: sc.msg }), 5000, 'content script 唤起')
        ready = !!(await ovPage.waitForSelector(sc.ready, { timeout: 8000 }).catch(() => null))
      } catch (e) { opened = false; overlayFail.push(`${theme}/${sc.id}：唤起消息失败 ${e.message}`) }
      if (ready && sc.act) await sc.act(ovPage, needle)
      if (ready && sc.pin) await sc.pin(ovPage)
      if (ready) await resetView(ovPage)
      const info = ready ? await sc.judge(ovPage, appAccent) : { ok: false, txt: opened ? '浮层没开（等不到就绪选择器）' : '唤起失败' }
      const f = path.join(outDir, `${theme}-${sc.id}.png`)
      await ovPage.screenshot({ path: f })
      shots.push(f)
      console.log(`  ${info.ok ? '✓' : '✗'} ${theme.padEnd(8)} ${sc.name.padEnd(9)} ${info.txt}   → ${path.basename(f)} (${Math.round(fs.statSync(f).size / 1024)}KB)`)
      if (!info.ok) overlayFail.push(`${theme}/${sc.id}：${info.txt}`)
      await within(ovPage.keyboard.press('Escape'), 2000, '浮层 Esc 收尾').catch(() => {})
      await ovPage.waitForTimeout(300)
    }

    console.log(`  主题 ${theme} 落盘（data-theme=${okTheme}）`)
  }

  await within(page.evaluate(async () => { await chrome.storage.local.remove(['zy_ai_v1']) }), 5000, '清理 AI 凭据').catch(() => {})
  /* 先落盘再关浏览器：macOS 上最后一张 content 浮层偶发让 ctx.close() 卡住，
     但截图与 DOM 普查此时已经完整。把证据写入提前，避免“图全拍完、普查丢光”。 */
  fs.writeFileSync(path.join(outDir, 'class-census.json'), JSON.stringify({
    生成: new Date().toISOString(), 场景数: shots.length, token数: classSeen.size,
    计数: Object.fromEntries([...classSeen.entries()].sort())
  }, null, 1))
  console.log(`类名普查：${classSeen.size} 个 class token → ${path.join(outDir, 'class-census.json')}`)
  /* ★★B8（V3.8.41）census 权威件：只有**全量跑**才更新，且自带源码新鲜度戳。
     为什么立：V3.8.40 盘点时发现 `dead-css-scan` 取的是"最新一个**日期目录**"的 census，
     而日期目录是历史快照——实测它当时读到的是 10-04 那份（两周前），
     其间下线的类名仍被 census 票救活 ⇒ 「死 CSS 3,847 条 0/0」**是假绿**。
     权威件放固定路径 `视觉归档/_census/`，dead-css-scan 只认它 + 校新鲜度。
     ★部分跑（--scenes / --only 过滤）**不碰权威件**：一次单镜头探针会把 971 token 的普查
       替换成 3 个镜头的残缺普查，把一大批活类误判成死——那比假绿更糟（直接误导删除）。
     ★`src最新` 记的是写入这一刻 src 下最新的 mtime；dead-css-scan 重算后比对，
       源码只要比普查新就拒绝出结论（宁可不给清单，不给一份"看起来能删"的清单）。 */
  if (!SCENES && !argv.only) {
    const srcDir = path.resolve(ROOT, 'v2', 'src')
    let srcNewest = 0
    const walkMtime = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name.startsWith('.')) continue
        const p = path.join(dir, e.name)
        if (e.isDirectory()) walkMtime(p)
        else { const m = fs.statSync(p).mtimeMs; if (m > srcNewest) srcNewest = m }
      }
    }
    walkMtime(srcDir)
    const canonicalDir = path.resolve(ROOT, 'docs', '视觉归档', '_census')
    fs.mkdirSync(canonicalDir, { recursive: true })
    fs.writeFileSync(path.join(canonicalDir, 'class-census.json'), JSON.stringify({
      生成: new Date().toISOString(), 全量: true, 场景数: shots.length, token数: classSeen.size,
      计数: Object.fromEntries([...classSeen.entries()].sort()), src最新: srcNewest
    }, null, 1))
    console.log(`权威普查已更新（全量跑）：${path.join(canonicalDir, 'class-census.json')}（src最新=${new Date(srcNewest).toISOString()}）`)
  } else {
    console.log('· 本次带过滤（--scenes/--only），不更新权威普查——dead-css-scan 仍以全量跑的普查为准')
  }
  fs.writeFileSync(path.join(outDir, 'scene-state.json'), JSON.stringify({ 生成: new Date().toISOString(), 场景数: Object.keys(sceneState).length, 取样点: STATE_PTS, 状态: sceneState }, null, 1))
  console.log(`场景几何记账：${Object.keys(sceneState).length} 张图的 ${STATE_PTS.length} 个取样点 → ${path.join(outDir, 'scene-state.json')}`)
  await within(ctx.close(), 8000, '浏览器关闭').catch(() => {})
  console.log(`\ntheme-audit 完成：${shots.length} 图 → ${outDir}`)
  // ★B3（V3.8.28）修：原式一律用 VIEWS / MODAL_VIEWS / DRAWER_VIEWS / DASH_SCENES 的**全量长度**，
  //   于是 `--scenes=` 过滤时「拍到的图」永远少于「应有图数」，收尾必假红 exit 1 —— 明明全拍成功了。
  //   这里改用 pick 之后的实际镜头数（overlay 两场景不走过滤，仍按全量算）。
  const want = themes.length * (views.length + modalViews.length + drawerViews.length  + 3 /* R2-②③ DeckTabs deck 判据 + R3-Ca 池列表视图 + R3-Cc 共用批量栏 */ + dashScenes.length + OVERLAY_SCENES.length /* R4-En content 浮层 2 场景 ⇒ 96→104；R172-T13 仪表盘七场景 + R3-B′ 方向台台面 ⇒ 68→72；R3-Ca 池列表 + R3-Cc 批量栏 ⇒ 72→80；R4-Da 标签双栏 ⇒ 80→84；R4-Dd Airtable 面板 ⇒ 84→88；R4-Df 使用手册 ⇒ 88→92；R4-Dl ⌘K 检索面板 ⇒ 92→96 */)
  if (shots.length !== want) { console.log(`❌ 图数 ${shots.length} ≠ 应有 ${want}（${themes.length} 主题 × (${views.length} 台面 + ${modalViews.length} 弹窗 + ${drawerViews.length} 卡详情 + 3 deck + ${dashScenes.length} 仪表盘 + ${OVERLAY_SCENES.length} content 浮层${SCENES ? '；本次带 --scenes 过滤' : ''})）`); process.exit(1) }
  if (escLeak.length) {
    console.log(`❌ Esc 未能关闭中央弹窗：${escLeak.join(' / ')}（台面图已受影响，请查 Modal.vue 的 watch immediate）`)
    process.exit(1)
  }
  if (modalFail.length) {
    console.log(`❌ AI 评审弹窗判据未过 ${modalFail.length} 项：\n  ` + modalFail.join('\n  '))
    process.exit(1)
  }
  if (drawerFail.length) {
    console.log(`❌ 卡详情抽屉判据未过 ${drawerFail.length} 项：\n  ` + drawerFail.join('\n  '))
    process.exit(1)
  }
  if (treeSkip.length) {
    /* ★B5-a（V3.8.31）新增：**跳过 ≠ 通过**。
       由来：方向台的塔来自 `compass.directions[].projects`；若那份备份里没有项目舱，
       方向台只剩骨架条与空态，折叠判据无从判起 → 一直判红。但这不是代码缺陷，
       是数据前置不满足；把它混进 ❌ 会让"真红"和"没法判"同形（R71 教训的翻版）。
       所以单列 ⚠ 且**逐条写明跳过了什么**；要真验证折叠，得给 --data 一份含项目的备份。
       ★V3.9.6 补：本机 `zhiyuan_backup_2026-10-19.json` 的 compass.directions 实有 3 方向 / 6 项目舱，
       折叠判据现已**真判**（4 主题 × 舱=6/卡头=6/开合把手=6/收起=4/假折叠=0），不再是跳过。 */
    console.log(`⚠ 方向树折叠判据跳过 ${treeSkip.length} 项（数据前置不满足，**不等于通过**）：\n  ` + treeSkip.join('\n  '))
  }
  if (treeFail.length) {
    console.log(`❌ 方向树折叠判据未过 ${treeFail.length} 项：\n  ` + treeFail.join('\n  '))
    process.exit(1)
  }
  if (dashFail.length) {
    console.log(`❌ 仪表盘场景判据未过 ${dashFail.length} 项：\n  ` + dashFail.join('\n  '))
    process.exit(1)
  }
  if (overlayFail.length) {
    console.log(`❌ content 浮层判据未过 ${overlayFail.length} 项：\n  ` + overlayFail.join('\n  '))
    process.exit(1)
  }
  await ovServer.close()
  if (spotFail.length) {
    console.log(`❌ DeckTabs/deck 判据未过 ${spotFail.length} 项：\n  ` + spotFail.join('\n  '))
    process.exit(1)
  }
  /* ★B1-a 取景框守卫：放在最后单独报，且单独退出码 3 —— 它与"产品判据不过"是两件事，
     混在一个出口里下次就会为了看产品结论而把它忽略掉。 */
  if (frameFail.length) {
    console.log(`❌ 取景框守卫未过 ${frameFail.length} 项（判据可能又量在了视口外）：\n  ` + frameFail.join('\n  '))
    process.exit(3)
  }
  if (!SCENES && !argv.only) {
    /* 全量跑成功后清掉本批不再产出的旧图，保证“日期目录 PNG 数 = 本次普查场景数”。
       部分跑绝不清：它本来就不会更新权威普查，清理会把其它主题的历史证据一并带走。 */
    const expected = new Set(shots.map(f => path.basename(f)))
    const stale = fs.readdirSync(outDir)
      .filter(f => f.endsWith('.png') && !expected.has(f))
    for (const f of stale) fs.rmSync(path.join(outDir, f))
    if (stale.length) console.log(`· 清理本批未产出的旧图 ${stale.length} 张：${stale.join(' / ')}`)
  }
}
main().catch(e => { console.error('theme-audit 失败：', e); process.exit(2) })
