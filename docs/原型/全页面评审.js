const reviewHome = document.querySelector('main')
const reviewCanvas = document.createElement('main')
reviewCanvas.className = 'page-canvas'
reviewCanvas.hidden = true
reviewHome.after(reviewCanvas)
const reviewNames = { home: '调度台', direction: '方向台', curation: '策展台', profile: '画像洞察', cards: '卡片工作面', settings: '设置', manual: '使用手册' }
const reviewSelect = document.createElement('select')
reviewSelect.id = 'reviewPage'
reviewSelect.setAttribute('aria-label', '切换评审页面')
Object.entries(reviewNames).forEach(([value, label]) => reviewSelect.add(new Option(label, value)))
document.querySelector('.review-controls').prepend(reviewSelect)
document.querySelector('.review strong').innerHTML = '全产品视觉评审 · 01 <span class="subtle">／PC 应用 · 演示数据</span>'
document.querySelector('.navlinks').innerHTML = '<button data-view="home" class="active">调度台</button><button data-view="direction">方向台</button><button data-view="curation">认知调度研究 ↗</button>'
document.querySelector('.search').insertAdjacentHTML('beforeend', '<button class="action" data-view="profile">画像</button><button class="action" data-view="settings">设置</button><button class="action" id="captureButton">＋ 采集</button>')
document.querySelector('.brand').setAttribute('role', 'button')
document.querySelector('.brand').tabIndex = 0
document.querySelector('.brand').onclick = () => navigateReview('profile')
document.querySelector('.brand').onkeydown = event => { if (event.key === 'Enter') navigateReview('profile') }
const reviewDrawer = document.createElement('dialog')
reviewDrawer.className = 'drawer'
reviewDrawer.id = 'reviewDrawer'
document.body.append(reviewDrawer)
const reviewCapture = document.createElement('dialog')
reviewCapture.id = 'reviewCapture'
reviewCapture.innerHTML = '<div class="drawer-head"><span class="subtle">快速采集 · 资源卡</span><button class="action" data-close>关闭 ×</button></div><h2>留住此刻有用的材料</h2><p>先保存来源，再补充你的理解。</p><form id="captureForm"><div class="capture-fields"><label>标题<input name="title" required value="首屏信息层级与阅读顺序"></label><label>来源链接<input name="source" value="https://example.com/research" aria-label="来源链接"></label><label>我的注解<textarea name="note">这份材料可用于当前的首屏体验评审。</textarea></label><label>标签<input name="tags" value="产品设计，体验研究"></label><p class="subtle">存入资源卡池 · 保存后可继续整理</p></div><div class="actions"><button class="action major" type="submit">保存到资源卡池</button></div></form>'
document.body.append(reviewCapture)
reviewCapture.querySelector('[data-close]').onclick = () => reviewCapture.close()
document.getElementById('captureButton').onclick = () => reviewCapture.showModal()
document.getElementById('captureForm').onsubmit = event => { event.preventDefault(); reviewCapture.close(); tell('演示：已完成采集，不写入业务数据') }
const sectionButton = (title, kind = 'resource') => `<button data-card="${kind}">${title}</button>`
const pageHeading = (kicker, title, description, actions = '') => `<header class="page-head"><div><div class="page-kicker">${kicker}</div><h1>${title}</h1><p>${description}</p></div><div class="tools">${actions}</div></header>`
const action = (label, target = '') => `<button class="action" ${target ? 'data-view="' + target + '"' : 'data-demo="' + label + '"'}>${label}</button>`
const progress = (label, value) => `<div class="barrow">${label}<div class="progress" style="--value:${value}%"><i></i></div></div>`
let directionMode = '项目塔'
let curationMode = '金字塔'
let cardKind = 'resource'
let settingsKind = '外观与显示'
let profileKind = 'resource'
let cardDisplay = '列表'
const kindNames = { resource: '资源', task: '任务', topic: '选题', curiosity: '好奇心', ai: 'AI 洞察' }
function projectMarkup(title, next, metric, tasks) {
  return `<article class="project"><div class="projecttop"><h3>${title}</h3><span class="label">主攻项目</span></div><p>下一步 · ${next}</p><div class="metric"><span class="subtle">成功指标</span><br><strong>${metric}</strong>${tasks.map((task, index) => `<div class="lineitem"><span>${sectionButton(task, index === 2 ? 'topic' : 'task')}</span><small>${index === 2 ? '成果 · 制作中' : '任务 · 进行中'}</small></div>`).join('')}</div></article>`
}
function directionView() {
  const tabs = ['项目塔', '项目全景', '六层全景'].map(label => `<button data-direction="${label}" class="${directionMode === label ? 'on' : ''}">${label}</button>`).join('')
  const root = '<div class="root-chain"><div><span>01 愿景</span><p>保持判断，走自己的路。</p><small>外部万千，内有主线</small></div><div><span>02 使命</span><p>把积累转为可用的判断与成果。</p><small>向源头求证，用行动校准</small></div></div>'
  const first = projectMarkup('认知调度产品化', '评审全页面体验稿', '用户能看清方向、调用材料、形成成果', ['梳理首屏的阅读顺序', '核对回流卡的呈现方式', '整理一份可讨论的体验稿'])
  const second = projectMarkup('独立研究与专业表达', '整理三个典型问题的证据', '形成可分享、可追溯的研究简报', ['核对访谈来源', '补充反例与适用边界', '独立研究者的一天'])
  let body = `<div class="two-col"><aside class="rail"><h3>战略目标</h3><button class="on">认知调度产品化</button><button data-demo="独立研究与专业表达">独立研究与专业表达</button><h3>当前主攻</h3><p class="subtle">2 个项目<br>行动由你选择，读数用于校准。</p></aside><div><div class="panelhead"><h2>03 战略目标 · 建立可持续的个人工作中心</h2><small>4 项任务 · 2 项成果</small></div><div class="${directionMode === '项目全景' ? 'pano' : ''}">${first}${second}</div></div></div>`
  if (directionMode === '六层全景') body = `<div class="compass-overview"><span class="subtle">六层路径 · 只读全貌</span><p>愿景 → 使命 → 战略目标 → 项目 → 成功指标 → 任务 / 成果</p></div><div class="pano">${first}${second}<article class="project"><span class="subtle">路径上的当下</span><h3>今天的投入</h3><p>三件事均来自「认知调度产品化」。</p><div class="lineitem">已挂项目与指标 <strong>3 / 3</strong></div>${action('回到今天', 'home')}</article></div>`
  return pageHeading('方向台 / 看见方向', '让今天的行动，有来处。', '从长期方向到手边的一件事，沿着同一条路径展开。', `<div class="segmented">${tabs}</div>`) + root + body
}
function curationView() {
  return pageHeading('策展台 / 认知调度研究', '把材料，组织成自己的判断。', '中心论点、论据与来源在同一个工作面上展开。', action('关联卡片') + '<button class="action major" data-demo="分享成果">分享成果 ↗</button>') + `<div class="curation-top"><section class="panel thesis"><span class="subtle">中心论点 · 可点击阅读全文</span><h2>${sectionButton('当产出变得廉价，组织判断的能力更重要。', 'argument')}</h2><p>不止于收集材料，还要留下依据、反例与适用边界。</p></section><section class="panel"><div class="panelhead"><h2>论证底座</h2>${action('管理论证卡')}</div><div class="mini-stats"><div><b>3</b><span>论据分支</span></div><div><b>5</b><span>来源材料</span></div><div><b>2</b><span>论证卡</span></div></div></section></div><section class="canvas ${curationMode === '树状' ? 'tree' : ''}"><header class="canvas-toolbar"><span class="subtle">论证画布 · 从观点到证据</span><div class="segmented">${['金字塔', '树状'].map(label => `<button data-curation="${label}" class="${curationMode === label ? 'on' : ''}">${label}</button>`).join('')}</div></header><div class="node-root"><small>中心论点</small><h3>${sectionButton('真正的瓶颈，从生成转向组织与调用。', 'argument')}</h3></div><div class="branches">${[['问题从哪里来', '工具增多后，方向与材料更容易断开。', '独立研究者的一天'], ['判断如何成立', '把事实、依据与限制组织到一起。', '证据链的最小充分结构'], ['成果如何表达', '围绕他人的问题，形成清楚的专业输出。', '从收藏走向复用的三个场景']].map(([title, text, evidence]) => `<article class="node"><span class="subtle">论据分支</span><h3>${title}</h3><p>${text}</p><button class="evidence" data-card="resource">↗ ${evidence}</button><button class="action" data-demo="新增论据分支">＋ 子分支</button></article>`).join('')}</div></section>`
}
function profileView() {
  const heat = Array.from({ length: 364 }, (_, index) => `<i data-level="${index > 320 ? (index * 13 + 7) % 5 : index % 17 === 0 ? 1 : 0}"></i>`).join('')
  return pageHeading('画像洞察 / 看见自己的节奏', '观察投入，校准下一步。', '读数帮助理解自己的工作，不替你定义好坏。', action('全部记录') + action('生成洞察')) + `<div class="profile-top"><section class="panel"><div class="panelhead"><h2>这一年的行动痕迹</h2><small>2026 · 演示读数</small></div><div class="heatmap" aria-label="演示年度热力图">${heat}</div><div class="panelhead"><span class="subtle">1 月 ─────────────────────────────── 12 月</span><span class="subtle">轻　▪ ▪ ▪　重</span></div></section><section class="panel"><div class="panelhead"><h2>知源指数</h2>${action('计算明细')}</div><div class="scoreline"><b>64</b><small>/ 100 · 可解释的活动读数</small></div><p class="subtle">采集 · 调出 · 策展 · 闭环 · 持续</p><div class="mini-stats"><div><b>63</b><span>在库卡片</span></div><div><b>12</b><span>本周调用</span></div></div></section></div><div class="facts"><div class="fact"><b>7 张</b><span>本周重新调用过的材料</span></div><div class="fact"><b>3 件</b><span>已有资源支撑的当前任务</span></div><div class="fact"><b>2 份</b><span>形成可分享的阶段成果</span></div></div><section class="panel"><div class="panelhead"><h2>从积累到使用</h2><div class="segmented">${['resource', 'task', 'curiosity', 'topic'].map(kind => `<button data-profile="${kind}" class="${profileKind === kind ? 'on' : ''}">${kindNames[kind]}卡</button>`).join('')}</div></div><div class="analysis"><aside>${progress('进入卡池 · 36 张', 100)}${progress('被调用过 · 18 张', 50)}${progress('支持任务与成果 · 9 张', 25)}<p class="subtle">演示筛选：${kindNames[profileKind]}卡。每项事实都可下钻查看。</p></aside><div><div class="panelhead"><h2>值得再看一眼</h2>${action('查看全部', 'cards')}</div>${['证据链的最小充分结构', '看见方向：从项目到今天', '首屏信息层级与阅读顺序'].map(title => `<div class="lineitem">${sectionButton(title, profileKind)}<small>查看来源与使用记录 ↗</small></div>`).join('')}<p class="proof-note">本周真正被使用的材料，与你正在推进的方向是否一致？</p></div></div></section>`
}
const cardExamples = { resource: ['首屏信息层级与阅读顺序', '证据链的最小充分结构', '从收藏走向复用的三个场景', '独立研究者的一天'], task: ['梳理首屏的阅读顺序', '核对回流卡的呈现方式', '补充反例与适用边界', '核对访谈来源'], topic: ['整理一份可讨论的体验稿', '把一次研究做成可分享简报', '独立研究者的一天'], curiosity: ['怎样让材料在合适的时刻回来？', '哪些读数能帮助判断，而不制造焦虑？', '为什么收藏很多，却很少再次调用？'], ai: ['本周资源周报', '项目诊断 · 首屏体验', '画像洞察 · 近 30 天'] }
function cardsView() {
  return pageHeading('手边的卡 / 统一管理工作面', '让每一种积累，各有去处。', '卡片各自独立，使用关系由任务支持与策展引用表达。', '<button class="action major" data-capture>＋ 快速采集</button>') + `<section class="panel"><div class="filterbar"><div class="segmented">${Object.keys(kindNames).map(kind => `<button data-kind="${kind}" class="${kind === cardKind ? 'on' : ''}">${kindNames[kind]}</button>`).join('')}</div><input id="cardFilter" placeholder="搜索当前卡片…" aria-label="筛选演示卡片"></div><div class="two-col"><aside class="rail"><h3>${kindNames[cardKind]}卡工作面</h3><button class="on">全部卡片</button><button data-demo="星标卡片">星标</button><button data-demo="最近调用">最近调用</button><h3>组织方式</h3><button data-demo="产品设计标签">产品设计</button><button data-demo="研究资料标签">研究资料</button><p class="subtle">列表用于查看与管理。看板、日历等现有能力的入口在正式接入时保留。</p></aside><div><table class="table"><thead><tr><th>标题与上下文</th><th>状态 / 来源</th><th>最近更新</th><th></th></tr></thead><tbody>${cardExamples[cardKind].map((title, index) => `<tr><td>${sectionButton(title, cardKind)}<small>${cardKind === 'resource' ? '来源有据 · 产品设计 / 研究资料' : '认知调度产品化 · 首屏体验评审'}</small></td><td>${cardKind === 'resource' ? 'Obsidian / 网页' : cardKind === 'task' ? '进行中' : cardKind === 'topic' ? '制作中' : cardKind === 'curiosity' ? '待探索' : '已生成'}</td><td>12 月 ${10 - index} 日</td><td><button data-card="${cardKind}">详情 ↗</button></td></tr>`).join('')}</tbody></table><p class="proof-note">${cardExamples[cardKind].length} 张演示卡片 · 点击任一行查看同一套详情抽屉</p></div></div></section>`
}
function settingsView() {
  const list = ['外观与显示', '字段与标签', 'AI 助手', '数据管理', '回收站', '关于知源']
  let body = `<h2>选择适合你的阅读环境</h2><p class="proof-note">主题改变表面与色彩，页面结构、控件语义保持一致。</p><div class="settingrow"><div><h3>主题</h3><p>四套现役主题 · 统一的知源蓝主行动语言</p></div><div class="theme-options">${[['raycast', '光速黑'], ['apple', '极简白'], ['notion', '纸墨白'], ['oppo', '知源蓝']].map(([theme, label]) => `<button data-theme-option="${theme}" class="${theme === document.documentElement.dataset.theme ? 'selected' : ''}">${label}</button>`).join('')}</div></div><div class="settingrow"><div><h3>内容密度</h3><p>PC 桌面窗口 · 为信息阅读保留空间</p></div><select aria-label="演示密度" data-demo-select><option>舒适</option><option>紧凑</option></select></div><div class="settingrow"><div><h3>键盘操作</h3><p>快捷键服务于查找、调用与切换</p></div>${action('查看快捷键')}</div><div class="settingrow"><div><h3>显示范围</h3><p>知源为 PC 端浏览器应用，不设计移动端布局。</p></div><span class="label">PC 专用</span></div>`
  if (settingsKind === '字段与标签') body = `<h2>让组织方式贴合你的工作</h2><p class="proof-note">字段类型与现有值保持可解释。</p>${['资源卡字段', '任务状态', '选题状态', '标签体系'].map(label => `<div class="settingrow"><div><h3>${label}</h3><p>配置名称、顺序与使用范围</p></div>${action('编辑' + label)}</div>`).join('')}`
  if (settingsKind === 'AI 助手') body = '<h2>按需调用，由你采纳</h2><p class="proof-note">所有连接项均为演示，不录入真实凭据。</p><div class="settingrow"><div><h3>模型连接</h3><p>配置你自己的服务连接</p></div><span class="label">尚未配置</span></div><div class="settingrow"><div><h3>报告模板</h3><p>自定义洞察的章节与内容范围</p></div>' + action('编辑报告模板') + '</div><div class="settingrow"><div><h3>使用边界</h3><p>补全建议先审阅再写入，AI 不替代你的判断。</p></div></div>'
  if (settingsKind === '数据管理') body = '<h2>数据属于你，也应当带得走。</h2><p class="proof-note">本地保存不等于自动备份；云同步由你主动配置。</p>' + ['导出全部数据', '导入备份', '邀请制云同步', '本地附件'].map(label => `<div class="settingrow"><div><h3>${label}</h3><p>${label === '邀请制云同步' ? '冲突需要逐项确认，不静默覆盖' : '查看范围与状态，再执行操作'}</p></div>${action(label)}</div>`).join('')
  if (settingsKind === '回收站') body = '<h2>删掉的内容，仍可找回来。</h2><p class="proof-note">软删除保留恢复入口。以下为演示数据。</p><div class="lineitem"><span>旧版研究提纲 <small>资源卡 · 12 月 8 日移入</small></span>' + action('恢复卡片') + '</div>'
  if (settingsKind === '关于知源') body = '<div class="reading"><h2>万千可调用，自有我方向。</h2><p>知源，是知道自己为何出发，也知道所用信息从何而来。</p><p>调度，是围绕自己的问题，让合适的信息、工具与材料参与行动。</p><p>Ownway · 数据归自己，判断归自己，节奏归自己。</p><p>当前工程版本 V4.10.0；本文件为独立视觉评审原型。</p></div>'
  return pageHeading('设置 / 按自己的方式工作', '把工具调到顺手。', '日常工作留在台面，配置与数据管理在这里集中处理。') + `<div class="two-col"><aside class="rail">${list.map(label => `<button data-settings="${label}" class="${label === settingsKind ? 'on' : ''}">${label}</button>`).join('')}<h3>帮助</h3><button data-view="manual">使用手册 ↗</button></aside><section class="panel">${body}</section></div>`
}
function manualView() { return pageHeading('使用手册 / 先完成一条自己的工作路径', '从一个真实问题开始。', '先留住材料，试着调用，再把行动挂到方向上。') + `<div class="two-col"><aside class="rail"><button class="on">第一次使用</button><button data-demo="键盘操作说明">键盘操作</button><button data-demo="数据与备份说明">数据与备份</button><button data-demo="策展与分享说明">策展与分享</button></aside><article class="panel reading"><h2>1. 留下一份有用的材料</h2><p>在浏览现场采集网页，保留来源，并用一句自己的话记下为什么收集它。</p><h2>2. 在需要时找回来</h2><p>用 Ctrl/⌘K 搜索标题、关键词与标签，打开完整上下文；写作仍在你原本使用的工具里继续。</p><h2>3. 知道今天为何做这件事</h2><p>任务与选题归到项目及成功指标，今天只挑三件先推进。</p><h2>4. 让阶段成果成为自己的表达</h2><p>在策展台组织观点与证据，分享给需要解决相似问题的人。</p>${action('回到调度台', 'home')}</article></div>` }
function openCard(kind, title) {
  const names = { ...kindNames, argument: '论证' }
  const text = title && title !== '详情 ↗' ? title : cardExamples[kind]?.[0] || '论证与证据'
  const fields = kind === 'resource' ? '<h3>来源与归档</h3><div class="field">Obsidian / 产品设计 / 研究资料</div><h3>我的注解</h3><p>用来核对首屏的阅读顺序、主次关系与信息密度。材料能支持判断，也需要保留适用边界。</p><h3>使用场景</h3><p>评审产品体验时，先看结构是否清楚，再核对操作是否顺手。</p><h3>使用记录</h3><p>上次调用：12 天前 · 累计调用 4 次</p>' : kind === 'task' || kind === 'topic' ? '<h3>项目与成功指标</h3><div class="field">认知调度产品化 → 首屏体验评审</div><h3>当前状态</h3><span class="drawer-tag">' + (kind === 'topic' ? '制作中' : '进行中') + '</span><h3>安排历程</h3><p>12 月 10 日 · 选入今日三件事<br>12 月 8 日 · 创建并归到项目</p><h3>' + (kind === 'topic' ? '发布 / 成果链接' : '支持资源') + '</h3><button class="evidence" data-related>证据链的最小充分结构 ↗</button>' : kind === 'curiosity' ? '<h3>问题与来源</h3><p>怎样在不增加整理负担的前提下，把需要的材料找回来？</p><h3>探索状态</h3><span class="drawer-tag">待探索</span><h3>支持资源</h3><button class="evidence" data-related>独立研究者的一天 ↗</button><h3>自己的想法</h3><p>先记录疑问，保留后续求证的空间。</p>' : '<h3>结论</h3><p>本轮材料表明：方向、行动与资源调用之间需要更清楚的上下文。</p><h3>依据与限制</h3><p>演示仅用于阅读层级评审；正式报告需展示真实来源与覆盖范围。</p><h3>可继续核对</h3><button class="evidence" data-related>打开对应来源 ↗</button>'
  reviewDrawer.innerHTML = `<header class="drawer-head"><span class="subtle">${names[kind] || '资源'}卡 · 演示详情</span><button class="action" data-drawer-close>关闭 ×</button></header><h2>${text}</h2><p class="subtle">完整上下文在右侧展开，台面仍保留在背后。</p>${fields}<div class="actions"><button class="action" data-drawer-close>返回台面</button><button class="action major" data-drawer-demo>保存演示</button></div>`
  reviewDrawer.querySelectorAll('[data-drawer-close]').forEach(button => button.onclick = () => reviewDrawer.close())
  reviewDrawer.querySelector('[data-drawer-demo]').onclick = () => tell('演示操作，不写入业务数据')
  const related = reviewDrawer.querySelector('[data-related]')
  if (related) related.onclick = () => tell('演示：沿独立关联记录打开源卡')
  reviewDrawer.showModal()
}
function navigateReview(view) {
  reviewSelect.value = view
  reviewHome.hidden = view !== 'home'
  reviewCanvas.hidden = view === 'home'
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view))
  if (view !== 'home') {
    reviewCanvas.innerHTML = ({ direction: directionView, curation: curationView, profile: profileView, cards: cardsView, settings: settingsView, manual: manualView })[view]()
    bindReview()
  }
  location.hash = view
  window.scrollTo(0, 0)
}
function bindReview() {
  if (reviewSelect.value === 'cards' && ['task', 'topic'].includes(cardKind)) {
    const table = reviewCanvas.querySelector('.table')
    table.insertAdjacentHTML('beforebegin', '<div class="work-modes"><span class="subtle">' + kindNames[cardKind] + '安排 · 2026 年 12 月 7–11 日</span><div class="segmented">' + ['列表', '日历', '看板'].map(label => '<button data-display="' + label + '" class="' + (cardDisplay === label ? 'on' : '') + '">' + label + '</button>').join('') + '</div></div>')
    if (cardDisplay === '日历') table.outerHTML = '<div class="work-calendar">' + ['周一 7', '周二 8', '周三 9', '周四 10', '周五 11'].map((day, index) => '<div class="work-day ' + (index === 3 ? 'today' : '') + '"><h3>' + day + '</h3>' + (index >= 2 ? '<button class="work-event" data-card="' + cardKind + '">' + cardExamples[cardKind][(index - 2) % cardExamples[cardKind].length] + '</button>' : '') + '</div>').join('') + '</div>'
    if (cardDisplay === '看板') table.outerHTML = '<div class="work-board-grid">' + (cardKind === 'task' ? ['待开始', '进行中', '已完成'] : ['构思中', '制作中', '已发布']).map((status, index) => '<div class="work-column"><h3>' + status + '</h3><button class="work-event" data-card="' + cardKind + '">' + cardExamples[cardKind][index % cardExamples[cardKind].length] + '</button></div>').join('') + '</div>'
    reviewCanvas.querySelectorAll('[data-display]').forEach(button => button.onclick = () => { cardDisplay = button.dataset.display; navigateReview('cards') })
  }
  document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => navigateReview(button.dataset.view))
  reviewCanvas.querySelectorAll('[data-card]').forEach(button => button.onclick = () => openCard(button.dataset.card, button.textContent))
  reviewCanvas.querySelectorAll('[data-direction]').forEach(button => button.onclick = () => { directionMode = button.dataset.direction; navigateReview('direction') })
  reviewCanvas.querySelectorAll('[data-curation]').forEach(button => button.onclick = () => { curationMode = button.dataset.curation; navigateReview('curation') })
  reviewCanvas.querySelectorAll('[data-profile]').forEach(button => button.onclick = () => { profileKind = button.dataset.profile; navigateReview('profile') })
  reviewCanvas.querySelectorAll('[data-kind]').forEach(button => button.onclick = () => { cardKind = button.dataset.kind; cardDisplay = '列表'; navigateReview('cards') })
  reviewCanvas.querySelectorAll('[data-settings]').forEach(button => button.onclick = () => { settingsKind = button.dataset.settings; navigateReview('settings') })
  reviewCanvas.querySelectorAll('[data-demo]').forEach(button => button.onclick = () => showDetail(button.dataset.demo, '视觉原型用于确认信息布局与入口位置。\n\n正式实现将复用现有能力，此处不执行业务操作。'))
  reviewCanvas.querySelectorAll('[data-capture]').forEach(button => button.onclick = () => reviewCapture.showModal())
  reviewCanvas.querySelectorAll('[data-theme-option]').forEach(button => button.onclick = () => { document.documentElement.dataset.theme = button.dataset.themeOption; document.getElementById('theme').value = button.dataset.themeOption; navigateReview('settings') })
  const filter = document.getElementById('cardFilter')
  if (filter) filter.oninput = () => reviewCanvas.querySelectorAll('tbody tr').forEach(row => row.hidden = !row.textContent.includes(filter.value))
}
reviewSelect.onchange = () => navigateReview(reviewSelect.value)
reviewHome.querySelectorAll('.tasktitle').forEach(button => button.onclick = () => openCard('task', button.textContent))
reviewHome.querySelectorAll('.collectionbody button').forEach((button, index) => button.onclick = () => { cardKind = Object.keys(kindNames)[index] || 'task'; navigateReview('cards') })
const existingRender = render
render = function () { existingRender(); reviewHome.querySelectorAll('.resource-title').forEach(button => button.onclick = () => openCard('resource', button.textContent)) }
document.getElementById('theme').addEventListener('change', () => { if (reviewSelect.value === 'settings') navigateReview('settings') })
bindReview()
render()
navigateReview(reviewNames[location.hash.slice(1)] ? location.hash.slice(1) : 'home')
