window.ZY_V5_DATA = {
  folders: [
    { id: 'f-agent', name: 'AI 工具与工作流', icon: '⚡' },
    { id: 'f-product', name: '产品与增长方法论', icon: '◎' },
    { id: 'f-design', name: '设计系统与交互', icon: '❖' },
    { id: 'f-oss', name: '开源项目精选', icon: '⌘' }
  ],
  basis: {
    longTerm: '偏爱高复用、可落地工程实践与清晰架构设计，拒绝空泛概念堆砌。',
    nowFocus: '推进 JS 智能体一体机方案、知源 V5 资源卡 AI 自动化链路与内容生产体系。'
  },
  aiPresets: {
    'r-2': {
      aiTags: ['媒体整理', '效率工具', '工程落地'],
      provenance: { source: '开源项目 README', date: '2026-12-11', scope: '全文可读', partial: false },
      five: {
        what: '一套轻量级本地音视频整理与字幕生成工具库，面向桌面端提供简洁接口，适合播客与课程素材快速留存。',
        when: '在做内容生产方案包、需要把外部口播视频转为本地字幕与结构化素材时直接使用。',
        start: '1. 安装本地运行环境；2. 输入目标链接生成字幕；3. 将输出文稿用于内容整理。'
      }
    },
    'r-4': {
      aiTags: ['设计规范', '样式模板', '前端工程'],
      provenance: { source: '官网文档', date: '2026-12-11', scope: '全文可读', partial: false },
      five: {
        what: '一款浏览器扩展，可一键整理参考页面的配色变量、字体层级与间距规范，并导出为可复用的设计规范文档。',
        when: '重构知源主题系统或给新项目做高保真原型前，用来快速沉淀参考网站的视觉语言。',
        start: '1. 打开目标标杆网站点击扩展图标；2. 勾选导出 CSS 变量与规范模板；3. 放进项目文档目录。'
      }
    },
    'r-6': {
      aiTags: ['混合检索', '知识库索引', '企业应用'],
      provenance: { source: '技术博客正文', date: '2026-12-11', scope: '部分可读（跳过评论区）', partial: true },
      five: {
        what: '系统拆解企业级混合检索与增量索引刷新机制，给出不同文档规模下的延迟与召回基准。',
        when: '设计 JS 智能体一体机的本地知识库检索层、或优化知源全库千级资源秒级匹配时作为架构参考。',
        start: '1. 先对照文中的 3 张架构对比表选定分块策略；2. 用现有 300 篇文档跑一次召回评测。'
      }
    },
    'r-8': {
      aiTags: ['定价策略', 'B端产品', '商业化'],
      provenance: { source: '长文专栏', date: '2026-12-11', scope: '全文可读', partial: false },
      five: {
        what: '总结 AI 软件与软硬一体机从按席位计费转向按结果与用量包计费的 4 种定价模型及常见踩坑案例。',
        when: '打磨 JS 智能体一体机商业化报价与激励提成方案时，用来校验毛利结构与客户接受度。',
        start: '1. 抽出文中「分层打包对照表」；2. 代入当前硬件与算力成本测算盈亏平衡点。'
      }
    }
  },
  resources: [
    {
      id: 'r-1',
      title: 'Building Effective Agents · 工程实践指南',
      url: 'anthropic.com/research/building-effective-agents',
      domain: 'anthropic.com',
      pinned: true,
      enriched: true,
      folders: ['f-agent', 'f-product'],
      curations: ['JS智能体一体机', '我的解决方案库'],
      manualTags: ['工作流架构'],
      aiTags: ['工作流模式', '工程实践', '编排范式'],
      uses: 18,
      recentOpens: 14,
      lastUsed: '2 小时前',
      createdAt: '2026-12-09',
      daysDormant: 0,
      provenance: { source: '官方研究文章', date: '2026-12-09', scope: '全文可读', partial: false },
      five: {
        what: '区分了确定性工作流与自主智能体的适用边界，系统给出路由、并行化、评估优化等 5 种最小可组合模式。',
        when: '设计知源 V5 自动打标管线，以及评审 JS 智能体一体机内部编排架构时作为第一原则清单。',
        start: '1. 先看文中的适用边界判断树；2. 对照业务环节套用对应工作流模板。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-3',
      title: 'Linear Design System · 高密度桌面应用的克制排版与色彩层次',
      url: 'linear.app/now/how-we-redesigned-the-linear-ui',
      domain: 'linear.app',
      pinned: true,
      enriched: true,
      folders: ['f-design'],
      curations: ['我的原则'],
      manualTags: ['UI规范'],
      aiTags: ['设计系统', '暗色模式', '桌面交互'],
      uses: 15,
      recentOpens: 11,
      lastUsed: '今天',
      createdAt: '2026-11-18',
      daysDormant: 0,
      provenance: { source: '官网博客', date: '2026-11-18', scope: '全文可读', partial: false },
      five: {
        what: '详解如何通过收敛灰度层级、统一边线透明度与降低视觉噪音，让高信息密度界面依然显得轻盈通透。',
        when: '校准知源 V5 四套主题变量、卡片间距与抽屉排版层次时对照检视。',
        start: '1. 参考文中的色彩对比法则；2. 对照检查当前主界面是否超过 3 层卡片嵌套。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-9',
      title: 'Prompt Caching 与上下文压缩工程手册',
      url: 'docs.modelguide.dev/prompt-caching',
      domain: 'modelguide.dev',
      pinned: false,
      enriched: true,
      folders: ['f-agent', 'f-oss'],
      curations: ['JS智能体一体机'],
      manualTags: ['性能优化'],
      aiTags: ['缓存策略', '成本控制', '长上下文'],
      uses: 13,
      recentOpens: 10,
      lastUsed: '昨天',
      createdAt: '2026-12-08',
      daysDormant: 1,
      provenance: { source: '技术手册', date: '2026-12-08', scope: '全文可读', partial: false },
      five: {
        what: '整理大批量并发调用模型时的提示词前缀缓存、分批队列与错误退避重试策略。',
        when: '优化知源 V5 整夹批量 AI 赋能的响应速度与单次调用成本时直接套用。',
        start: '1. 把固定判断依据放到系统提示词前缀；2. 按 3 并发队列执行整夹任务。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-10',
      title: 'Obsidian 知识库与外部调度台的双向联动范式',
      url: 'workflow.notes/obsidian-hub-sync',
      domain: 'workflow.notes',
      pinned: false,
      enriched: true,
      folders: ['f-product', 'f-agent'],
      curations: ['我的解决方案库'],
      manualTags: ['知识管理'],
      aiTags: ['工作流联动', '双库分工', '信息架构'],
      uses: 12,
      recentOpens: 9,
      lastUsed: '昨天',
      createdAt: '2026-12-06',
      daysDormant: 1,
      provenance: { source: '实践笔记', date: '2026-12-06', scope: '全文可读', partial: false },
      five: {
        what: '明确长文沉淀库与高频资源调度台的职责边界：前者管深度思考与方向，后者管外部资源采集与快速调取。',
        when: '梳理知源 V5 瘦身边界、决定哪些能力退出调度台时对照校准。',
        start: '1. 列出高频调取清单；2. 将静态长期目标提炼为 2 段判断依据。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-5',
      title: '差异化产品定位实战框架（五步定位画布笔记）',
      url: 'positioning.guide/canvas',
      domain: 'positioning.guide',
      pinned: false,
      enriched: true,
      folders: ['f-product'],
      curations: ['JS智能体一体机'],
      manualTags: ['产品定位'],
      aiTags: ['价值主张', '竞品锚点', 'B端叙事'],
      uses: 11,
      recentOpens: 8,
      lastUsed: '3 天前',
      createdAt: '2026-10-12',
      daysDormant: 28,
      provenance: { source: '官方画布文档', date: '2026-10-12', scope: '全文可读', partial: false },
      five: {
        what: '用 5 步法（竞品替代方案 → 独特能力 → 客户价值 → 目标客群 → 市场品类）重新定义产品的市场心智站位。',
        when: '为知源 V5 瘦身后的新定位撰写说明，或梳理一体机面向渠道商的销售一页纸时随时复盘。',
        start: '1. 先写下客户不用我们时的替代方案；2. 逐项反推差异化价值。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-11',
      title: 'Chrome Extension MV3 浮层采集与消息通信最佳实践',
      url: 'developer.chrome.com/docs/extensions/mv3',
      domain: 'developer.chrome.com',
      pinned: false,
      enriched: true,
      folders: ['f-oss', 'f-design'],
      curations: ['我的解决方案库'],
      manualTags: ['浏览器扩展'],
      aiTags: ['MV3架构', '快捷采集', '前端工程'],
      uses: 10,
      recentOpens: 7,
      lastUsed: '2 天前',
      createdAt: '2026-12-07',
      daysDormant: 2,
      provenance: { source: '官方文档', date: '2026-12-07', scope: '全文可读', partial: false },
      five: {
        what: '详解 MV3 Service Worker 保活边界、网页浮层注入隔离以及采集后后台队列触发方式。',
        when: '改造知源网页快捷采集「先保存、后自动 AI 赋能」链路时查阅。',
        start: '1. 检查 content script 样式隔离；2. 通过后台消息通知新标签页续跑队列。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-7',
      title: 'Local-First Software · 本地优先架构的七条设计准则',
      url: 'localfirst.dev/seven-ideals',
      domain: 'localfirst.dev',
      pinned: false,
      enriched: true,
      folders: ['f-oss', 'f-product'],
      curations: ['我的原则'],
      manualTags: ['架构原则'],
      aiTags: ['本地优先', '三方合并', '数据主权'],
      uses: 9,
      recentOpens: 6,
      lastUsed: '4 天前',
      createdAt: '2026-09-20',
      daysDormant: 35,
      provenance: { source: '研究长文', date: '2026-09-20', scope: '全文可读', partial: false },
      five: {
        what: '提出以本地数据库为第一真相、云端仅作同步与备份通道的软件设计范式，兼顾瞬时响应与长期数据主权。',
        when: '评审知源 V5 旧数据保全、云端三方合并边界与多标签页同步一致性时作为底层校验标准。',
        start: '1. 核对文末七条检查表；2. 重点审视断网读写与冲突无损合并逻辑。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-12',
      title: 'B端软硬一体机交付清单：从样机演示到政企验收',
      url: 'enterprise.playbook/appliance-delivery',
      domain: 'enterprise.playbook',
      pinned: false,
      enriched: true,
      folders: ['f-product'],
      curations: ['JS智能体一体机'],
      manualTags: ['交付方案'],
      aiTags: ['一体机', '政企项目', '验收清单'],
      uses: 8,
      recentOpens: 5,
      lastUsed: '3 天前',
      createdAt: '2026-12-05',
      daysDormant: 3,
      provenance: { source: '行业手册', date: '2026-12-05', scope: '全文可读', partial: false },
      five: {
        what: '拆解软硬一体机在售前 POC、内网部署、权限审计与售后运维 4 个阶段的标准交付物模板。',
        when: '准备 JS 智能体一体机客户演示包与渠道合作手册时直接复用框架。',
        start: '1. 复制内网部署检查表；2. 补齐硬件算力与并发指标对照页。'
      },
      prevSnapshot: null
    },
    {
      id: 'r-2',
      title: 'Captae · macOS 本地音视频素材整理与字幕工具库',
      url: 'github.com/sol1560/Captae',
      domain: 'github.com',
      pinned: false,
      enriched: false,
      folders: ['f-oss', 'f-agent'],
      curations: [],
      manualTags: ['音视频工具'],
      aiTags: [],
      uses: 5,
      recentOpens: 4,
      lastUsed: '2 天前',
      createdAt: '2026-12-10',
      daysDormant: 2,
      provenance: null,
      five: null,
      prevSnapshot: null
    },
    {
      id: 'r-8',
      title: 'AI 产品定价演进：从按席位到按结果计费的 4 种落地模型',
      url: 'pricing.guide/ai-models',
      domain: 'pricing.guide',
      pinned: false,
      enriched: false,
      folders: ['f-product'],
      curations: [],
      manualTags: ['商业化'],
      aiTags: [],
      uses: 4,
      recentOpens: 3,
      lastUsed: '5 天前',
      createdAt: '2026-11-05',
      daysDormant: 22,
      provenance: null,
      five: null,
      prevSnapshot: null
    },
    {
      id: 'r-4',
      title: 'Spacedesign 浏览器扩展：一键整理网页设计规范与主题变量',
      url: 'spacedesign.dev/skill-extractor',
      domain: 'spacedesign.dev',
      pinned: false,
      enriched: false,
      folders: ['f-design', 'f-agent'],
      curations: [],
      manualTags: [],
      aiTags: [],
      uses: 1,
      recentOpens: 1,
      lastUsed: '今天',
      createdAt: '2026-12-11',
      daysDormant: 0,
      provenance: null,
      five: null,
      prevSnapshot: null
    },
    {
      id: 'r-6',
      title: '混合检索与本地增量索引：3000 篇文档下的零延迟检索方案',
      url: 'engineering.dev/hybrid-local-search',
      domain: 'engineering.dev',
      pinned: false,
      enriched: false,
      folders: ['f-oss'],
      curations: [],
      manualTags: [],
      aiTags: [],
      uses: 0,
      recentOpens: 0,
      lastUsed: '从未调出',
      createdAt: '2026-12-11',
      daysDormant: 0,
      provenance: null,
      five: null,
      prevSnapshot: null
    }
  ]
};
