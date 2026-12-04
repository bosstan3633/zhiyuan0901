const cardDetails = {
  resource: {
    type: '资源卡',
    example: '课后服务政策原文',
    stages: [
      ['收录出处', '浏览器中的政策页面', '保存标题与原始链接，给日后的核对留一个入口。', '下次能打开的出处'],
      ['整理线索', '一张有出处的资源卡', '按需要补上说明或标签，记清这份原文能说明什么。', '能认出和找回的材料'],
      ['调出核查', '家长追问政策依据', '调出同一张卡，回到原文核对版本和适用条件。', '支撑这次判断的依据'],
      ['为下一次所用', '同一份政策再次被问到', '把需要的出处调进新的任务、选题或策展。', '继续支持新的问题'],
    ],
    note: '反复使用的原文可以支撑任务、选题和策展。冷却或进入归档视图的资源可以重新激活。',
    growth: '看见自己反复用哪些依据解决问题。',
  },
  curiosity: {
    type: '好奇心卡',
    example: '这项课后服务政策适用于哪些学校和年级？',
    stages: [
      ['待探索', '读政策时想到一件事', '趁问题还清楚时，把它写成一句可追问的话。', '一个可以回来看见的问题'],
      ['探索中', '发现家长反复问到它', '确认值得花时间后，把好奇心卡标为探索中。需要行动时另建任务。', '待核实的学校与年级'],
      ['已求证', '完成原文与条件核查', '判断疑问已有依据后，把探索状态标记为已求证。', '回看时能区分的新旧疑问'],
      ['日后回看', '想选择下一轮研究主题', '回看反复追问的问题。曾经搁置的疑问也可以重新探索。', '值得持续投入的线索'],
    ],
    note: '可以先搁置，再重新探索。决定投入时，由你另建一张明确的任务卡。',
    growth: '发现自己反复追问什么，判断哪些问题值得持续投入。',
  },
  task: {
    type: '任务卡',
    example: '核对政策适用范围与执行时间',
    stages: [
      ['写清行动', '决定求证政策条件', '写下一项可执行的动作，按需放到项目和成功指标下。', '知道为什么要做的行动'],
      ['安排时间', '要从几件事里选重点', '为任务排日期，或从任务和选题里选入今日三件事。', '今天要推进的一步'],
      ['进行中', '拿到一份可能有用的原文', '关联资源卡，按需要回到出处查证。', '有证据支撑的核查过程'],
      ['已完成', '适用范围已核对', '记录任务完成，以后可回看它推进了哪个指标。', '可以回顾的行动记录'],
    ],
    note: '从任务和选题中安排今日三件事。任务的状态可以按自己的工作方式设置。',
    growth: '回看做过的行动和对应的成功指标，确认项目推进到了哪里。',
  },
  topic: {
    type: '选题卡',
    example: '家长版课后服务政策解读',
    stages: [
      ['构思中', '几个家庭在问同类问题', '写清要给谁交付什么，并选择所属项目和成功指标。', '一项有交付对象的成果意图'],
      ['制作中', '已有初步判断和出处', '关联资源，把判断、适用条件和依据组织起来。', '能继续加工的解读'],
      ['待发布', '解读已经整理完成', '核对读者能否看懂，以及每条需要查证的判断是否有出处。', '可以交给别人使用的成品'],
      ['已发布', '解读已经分享给家长', '把成果链接留在选题卡，下次调出它继续核对或更新。', '留得下、找得到的对外成果'],
    ],
    note: '选题在方向树里以成果出现，任务完成率单独计算。以后可以调出既有说明，按需要更新。',
    growth: '看见哪些专业积累已经成为别人可以使用的成果。',
  },
}

const wheelSteps = {
  capture: ['让下一次有据可查', '把政策原文和待核对的问题分别留下，下次知道从哪里找。'],
  recall: ['让积累回到眼下的工作', '用全局搜索调出已有资料，再按项目目标挑出今天要核查的事。'],
  curate: ['把一次判断组织成方法', '在策展台把结论、适用条件和出处组织起来，让别人能沿着它核实。'],
  share: ['让别人可以用这份成果', '把解读分享给家长，家长可以按自己的学校和年级核对。'],
  reflect: ['用成果判断下一步', '回看哪些问题被反复追问，哪些解读能复用，再决定要不要继续深耕。'],
}

const tourSteps = {
  capture: {
    title: '先留下可以回查的出处。',
    text: '在浏览器里把读到的原文收成资源卡。保留原始链接，之后核查时可以直接回到原文。',
    image: 'assets/resource.webp',
    caption: '资源卡池实拍 · 教育政策演示数据',
    alt: '资源卡池中的课后服务政策原文',
  },
  recall: {
    title: '有人追问时，把同一张卡调回来。',
    text: '在全局搜索输入已收录的政策名称，打开原始链接，查清版本、条款和当时核对过的条件。',
    image: 'assets/search.webp',
    caption: '全局搜索实拍 · 教育政策演示数据',
    alt: '全局搜索中找到课后服务政策原文卡',
  },
  support: {
    title: '让材料参与眼下的核查。',
    text: '在核查任务中关联这份原文。整理对外解读时，也可以在策展节点里引用同一份出处，让读者沿着依据回去核对。',
    image: 'assets/task.webp',
    caption: '任务详情实拍 · 教育政策演示数据',
    alt: '政策核查任务与关联的资源卡',
  },
  reuse: {
    title: '把这次做过的事留给下一次。',
    text: '把判断、核对步骤和出处组织成一份解读。第二位家长再来问，先调回这份成果和原文，再核查这个孩子的情况。',
  },
}

const caseStories = {
  education: {
    question: '“你上次说只适用于部分学校，原文是哪一条？我孩子也适用吗？”',
    firstLabel: '第一次咨询',
    firstTitle: '把核查过程留下来',
    firstText: '顾问收下政策原文，记下需要追问的条件，结合核对结果整理一份家长能读懂的解读。',
    secondLabel: '第二次咨询',
    secondTitle: '带着已有依据继续',
    secondText: '顾问调出同一张资源卡和上次的解读，确认政策版本，再核查这个孩子的学校和年级。',
    linkText: '看家长版解读示例',
  },
  research: {
    question: '“这条数字是哪份报告里的？和上次引用的是同一个统计口径吗？”',
    firstLabel: '准备发布前',
    firstTitle: '找回数字背后的出处',
    firstText: '创作者调出源报告，核对统计时期、样本和定义。把核查后的判断和出处组织到策展，发布后把文章链接留回选题卡。',
    secondLabel: '写下一篇的时候',
    secondTitle: '沿用核对过的方法',
    secondText: '调回上一次使用的报告和文章，沿用核查步骤，再判断新报告的数字能否与旧数字放在一起比较。',
    linkText: '看研究核查示例',
  },
}

function updateText(container, values) {
  Object.entries(values).forEach(([selector, value]) => {
    container.querySelector(selector).textContent = value
  })
}

function connectTabs(root, render) {
  const tablist = root.querySelector('[role="tablist"]')
  const panel = root.querySelector('[role="tabpanel"]')
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'))
  let selected = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')

  function select(index, focus = false) {
    selected = (index + tabs.length) % tabs.length
    tabs.forEach((tab, position) => {
      tab.setAttribute('aria-selected', String(position === selected))
      tab.tabIndex = position === selected ? 0 : -1
    })
    const current = tabs[selected]
    panel.setAttribute('aria-labelledby', current.id)
    render(current.dataset.value, selected, tabs.length)
    if (focus) current.focus()
  }

  tabs.forEach((tab, index) => tab.addEventListener('click', () => select(index)))
  tablist.addEventListener('keydown', event => {
    const directions = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }
    if (event.key === 'Home') select(0, true)
    else if (event.key === 'End') select(tabs.length - 1, true)
    else if (Object.hasOwn(directions, event.key)) {
      const vertical = tablist.getAttribute('aria-orientation') === 'vertical'
      if (!vertical && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return
      select(selected + directions[event.key], true)
    } else return
    event.preventDefault()
  })
  select(Math.max(selected, 0))
  return offset => select(selected + offset, true)
}

function setupCardExplorer(root) {
  const stages = root.querySelector('[data-card-stages]')
  let activeCard

  function showStage(index) {
    const [, input, action, output] = activeCard.stages[index]
    stages.querySelectorAll('button').forEach((button, position) => {
      button.setAttribute('aria-pressed', String(position === index))
    })
    updateText(root, {
      '[data-card-input]': input,
      '[data-card-action]': action,
      '[data-card-output]': output,
    })
  }

  stages.addEventListener('click', event => {
    const button = event.target.closest('[data-stage]')
    if (button) showStage(Number(button.dataset.stage))
  })

  connectTabs(root, value => {
    activeCard = cardDetails[value]
    updateText(root, {
      '[data-card-type]': activeCard.type,
      '[data-card-example]': activeCard.example,
      '[data-card-note]': activeCard.note,
      '[data-card-growth]': activeCard.growth,
    })
    stages.replaceChildren(...activeCard.stages.map(([label], index) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.stage = String(index)
      button.textContent = label
      item.append(button)
      return item
    }))
    showStage(0)
  })
}

function setupFlywheel(root) {
  const steps = [...root.querySelectorAll('[data-wheel-step]')]
  steps.forEach(button => button.addEventListener('click', () => {
    const [title, detail] = wheelSteps[button.dataset.wheelStep]
    steps.forEach(step => step.setAttribute('aria-pressed', String(step === button)))
    updateText(root, { '#wheel-title': title, '#wheel-detail': detail })
  }))
}

function setupTour(root) {
  const previous = root.querySelector('[data-previous]')
  const next = root.querySelector('[data-next]')
  const media = root.querySelector('.tour-image')
  const image = media.querySelector('img')
  const sampleLink = root.querySelector('[data-tour-sample]')
  const result = root.querySelector('[data-tour-result]')
  const move = connectTabs(root, (value, index, length) => {
    const step = tourSteps[value]
    updateText(root, { '[data-tour-title]': step.title, '[data-tour-text]': step.text })
    media.hidden = !step.image
    result.hidden = Boolean(step.image)
    sampleLink.hidden = Boolean(step.image)
    previous.disabled = index === 0
    next.disabled = index === length - 1
    if (step.image) {
      const source = step.image
      if (image.getAttribute('src') !== source) image.src = source
      image.alt = step.alt
      media.dataset.zoom = source
      media.dataset.caption = step.caption
    }
  })
  previous.addEventListener('click', () => move(-1))
  next.addEventListener('click', () => move(1))
}

function setupCases(root) {
  const link = root.querySelector('[data-case-link]')
  const examplePage = link.getAttribute('href').split('#')[0]
  connectTabs(root, value => {
    const story = caseStories[value]
    updateText(root, {
      '[data-case-question]': story.question,
      '[data-case-first-label]': story.firstLabel,
      '[data-case-first-title]': story.firstTitle,
      '[data-case-first-text]': story.firstText,
      '[data-case-second-label]': story.secondLabel,
      '[data-case-second-title]': story.secondTitle,
      '[data-case-second-text]': story.secondText,
    })
    link.textContent = story.linkText
    link.href = `${examplePage}#${value}`
  })
}

function setupLightbox(dialog) {
  const image = dialog.querySelector('img')
  const title = dialog.querySelector('#lightbox-title')
  let opener
  document.querySelectorAll('[data-zoom]').forEach(trigger => {
    trigger.addEventListener('click', () => {
      opener = trigger
      image.src = trigger.dataset.zoom
      image.alt = trigger.querySelector(':scope > img').alt
      title.textContent = trigger.dataset.caption
      dialog.showModal()
    })
  })
  dialog.addEventListener('click', event => {
    if (event.target === dialog && !event.composedPath().includes(image)) dialog.close()
  })
  dialog.addEventListener('close', () => opener?.focus())
}

function setupCopy(button) {
  const block = button.closest('.code-block')
  const code = block.querySelector('pre')
  const feedback = block.querySelector('[role="status"]')
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent.trim())
      feedback.textContent = '已复制'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      feedback.textContent = '已选中，请使用浏览器的复制命令'
    }
  })
}

const cardExplorer = document.querySelector('[data-tabs="cards"]')
const tour = document.querySelector('[data-tabs="tour"]')
const cases = document.querySelector('[data-tabs="cases"]')
const lightbox = document.querySelector('#lightbox')
const flywheel = document.querySelector('#flywheel')

if (flywheel) setupFlywheel(flywheel)
if (cardExplorer) setupCardExplorer(cardExplorer)
if (tour) setupTour(tour)
if (cases) setupCases(cases)
if (lightbox) setupLightbox(lightbox)
document.querySelectorAll('[data-copy]').forEach(setupCopy)
