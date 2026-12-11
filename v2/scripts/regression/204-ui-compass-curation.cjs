/**
 * V4.11.0 · B3 方向与策展回归分片（B3-01 ~ B3-06）
 */
const { check, read } = require('./helpers.cjs')

console.log('【V4.11.0 · B3 · 方向与策展】')

const COMPASS_CSS = read('/newtab/views/CompassTree.css')
const PROJ_CSS = read('/newtab/views/ProjectCuration.css')
const WS_CSS = read('/newtab/views/workspace.css')
const CUR_CSS = read('/newtab/components/curation/curation.css')
const NODE_VUE = read('/newtab/components/curation/CurationMindNode.vue')
const READONLY_PAGE = read('/newtab/views/CompassCurationPage.vue')
const MINDMAP_VUE = read('/newtab/components/curation/CurationMindMap.vue')

check('V411-B3-1 ★方向台与项目二级页守住 1440+36 容器骨架，消费工作令牌与语义白字', () => {
  if (!COMPASS_CSS || !PROJ_CSS || !READONLY_PAGE) return false
  return COMPASS_CSS.includes('max-width: 1440px')
    && COMPASS_CSS.includes('--work-panel-radius')
    && COMPASS_CSS.includes('var(--on-accent)')
    && PROJ_CSS.includes('max-width: 1440px')
    && PROJ_CSS.includes('--work-panel-radius')
    && PROJ_CSS.includes('var(--on-accent)')
    && READONLY_PAGE.includes("view: 'curation'")
})

check('V411-B3-2 ★策展台与画布样式消费工作令牌与语义白字并补齐焦点环', () => {
  if (!WS_CSS || !CUR_CSS) return false
  return WS_CSS.includes('--work-panel-radius') && WS_CSS.includes('var(--on-accent)')
    && CUR_CSS.includes('--work-panel-radius') && CUR_CSS.includes('var(--on-accent)')
    && CUR_CSS.includes('--focus-ring')
})

check('V411-B3-3 ★策展画布保留顶栏可见新建入口与节点键盘建支契约（不破坏 R33-5 负锚）', () => {
  if (!NODE_VUE || !MINDMAP_VUE) return false
  return MINDMAP_VUE.includes('mindmap-action')
    && NODE_VUE.includes("if (e.key === 'Tab')")
    && NODE_VUE.includes("emit('create-child', props.node.id)")
    && NODE_VUE.includes("emit('create-sibling', props.node.id)")
})

check('V411-B3-4 ★建子 / 同级节点具备等价可见鼠标入口（B3-05）', () => {
  if (!NODE_VUE || !CUR_CSS) return false
  const hasChildButton = /class="mind-add"[^>]*title="在当前分支下新建子节点[^"]*"[\s\S]*?@click\.stop="emit\('create-child', node\.id\)"/.test(NODE_VUE)
  const hasSiblingButton = /class="mind-add"[^>]*title="在当前分支后新建同级节点[^"]*"[\s\S]*?@click\.stop="emit\('create-sibling', node\.id\)"/.test(NODE_VUE)
  return hasChildButton && hasSiblingButton
    && NODE_VUE.includes('class="mind-branch-actions"')
    && CUR_CSS.includes('.mind-branch-actions')
})
