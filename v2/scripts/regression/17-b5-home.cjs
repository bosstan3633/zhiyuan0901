/**
 * 17-b5-home.cjs —— B5-b「调度台：主角收束 / 战报折叠 / 三卡同构」（V3.8.32）常驻判据。
 *
 * 三项：
 *   M3 今日三件事主角收束（空槽 = 唯一 accent 主行动；hero 内不再有第二个实底主按钮）
 *   M4 战报折叠为 tool 级单入口（右槽降级；宿主不渲染常驻卡）
 *   M5 三卡同构（外框 lg / 卡内单元同圆角 / 卡头同源）
 *
 * 纪律：锁结构事实与令牌档位，不锁观感；观感归四主题截图（docs/视觉归档/B5b-home）。
 * ★注释里不写被禁的字面量本身 —— 判据用 includes 扫源码，写进注释等于自己把判据喂绿（R71）。
 */
const { check, read, codeOnly } = require('./helpers.cjs');

const HOME = read('/newtab/views/CompassHome.vue') + '\n' + read('/newtab/views/CompassHome.css');
const HOST = read('/newtab/components/dashboard/TodayBattleHost.vue');
const TM = read('/newtab/components/compass/TaskManagerPanel.vue');
const CZ = read('/newtab/components/compass/CuriosityPanel.vue');
const PCP = read('/newtab/components/compass/PoolCardsPanel.vue');
const DK = read('/newtab/components/compass/DeckControls.vue');

console.log('【B5-b · V3.8.32：调度台（M3 / M4 / M5）】');

/* ============ M3 · 主角收束 ============ */
check('M3-1 ★V3.9.1 随迁备案：空计划位仍是「主行动」而不是缺一块。空行走 accent 虚线图标 + 明确文案，整行保持不透明，不用半透明暗示禁用', () => {
  const plus = (HOME.match(/^\.empty-plus \{[^}]*\}/m) || [''])[0];
  const emptyRule = (HOME.match(/^\.focus-row\.focus-card\.empty-row,[\s\S]*?\{[^}]*\}/m) || [''])[0];
  return HOME.includes('class="focus-row focus-card empty-row"')
    && plus.includes('border: 1px dashed')
    && HOME.includes('从任务卡 / 选题卡中选择')
    && !!emptyRule
    && !/opacity:\s*\.?[0-8]/.test(emptyRule);
});

check('M3-2 ★V3.9.1 随迁备案：三件事工作单只保留一个主行动——空行点开任务库；选中任务后立即转成计划行，不再出现第二枚实底主按钮', () => {
  const i = HOME.indexOf('<section id="zy-mod-tasks"');
  /* ★W17-C03（2026-10-20）重指带备案：hand-board 节点本批加了 ref（等高测量），
     原锚点是整串字面量 ⇒ 属性多一个就切空；改为按 class 子串定位，所守行为（切到下一张工作板）不变。 */
  const handAt = HOME.search(/<section[^>]*class="[^"]*\bhand-board\b/);
  const j = handAt;
  const seg = i >= 0 && j > i ? HOME.slice(i, j) : '';
  if (!seg) { console.log('     切片为空（模板标记漂移）'); return false; }
  if (seg.includes('mini-btn primary')) console.log('     hero 段内仍有实底主按钮');
  return seg.includes('class="focus-row focus-card empty-row"')
    && seg.includes('@click="openPicker(c.idx)"')
    && !seg.includes('mini-btn primary');
});

/* ============ M4 · 战报折叠 ============ */
check('M4-1（V4.7.6 重指）战报是页头唯一战报入口，与紧凑主攻模块同排，不带 accent 实底，点击仍走 battleHost.openToday', () => {
  if (!HOME.includes('class="why-trigger battle-trigger"') || !HOME.includes('@click="openReview"')) return false;
  const fn = (HOME.match(/function openReview\(\)[^\n]*/) || [''])[0];
  if (!fn.includes('battleHost.value?.openToday()')) { console.log('     openReview 未指向 openToday：' + fn); return false; }
  /* 负锚：accent 软底那一条规则与类名都不许回来（先剥注释，避免注释里提一嘴就假红） */
  const code = codeOnly(HOME);
  return HOME.includes('class="desk-focus-projects"')
    && !code.includes('为什么这样排')
    && !code.includes('AI 推荐今日重点')
    && !code.includes('foot-link.cta') && !code.includes('foot-link cta');
});

check('M4-2 宿主不渲染常驻卡：TodayBattleHost 的可见内容全部挂在「日详情弹窗 / 记录抽屉」的开关之下（v-if / open），根节点只有一只空壳锚', () => {
  const i = HOST.indexOf('<template>');
  const j = HOST.indexOf('</template>', i);
  const tpl = i >= 0 && j > i ? HOST.slice(i, j) : '';
  if (!tpl) { console.log('     模板切片为空'); return false; }
  return tpl.includes('class="dz-battle-host"')
    && tpl.includes('<Teleport')
    && tpl.includes('v-if="dashSelDay"')
    && tpl.includes(':open="logOpen"')
    && !tpl.includes('class="card');
});

/* ============ M5 · 三卡同构 ============ */
check('M5-1（V4.7.5 重指）两张主工作板共用 panel 语义圆角；四卡页签共用同一块卡片池：任务页完整工作面、选题页复用管理器、好奇心页独立日历/看板、资源页仍用 hand-grid / hand-col 承接常用夹', () => {
  const rule = (HOME.match(/^\.work-board,\n\.hand-board \{[^}]*\}/m) || [''])[0];
  if (!rule) { console.log('     规则缺失'); return false; }
  return rule.includes('border-radius: var(--radius-panel)')
    && rule.includes('background: var(--surface)')
    && HOME.includes('class="hand-grid hand-grid-aux')
    && HOME.includes('class="hand-col"')
    && HOME.includes('<TaskCalendarView')
    && HOME.includes('<CuriosityWorkbench')
    && HOME.includes('<TopicManagerPanel');
});

check('M5-2（V4.8.4 随迁备案）卡内单元同圆角：任务卡 / 好奇心列表卡体 / 好奇心看板卡 / 资源卡的卡片本体都取 md', () => {
  /* 不用动态 RegExp：转义层数一多，`^\\.x` 会被写成"反斜杠 + 任意字符"，判据静默拿到空串。
     直接按行首定位 + 截到行内第一个右花括号，规则里不含 `}`，够用且不会写坏。 */
  const pick = (src, sel) => {
    const i = src.indexOf('\n' + sel + ' {');
    if (i < 0) return '';
    const j = src.indexOf('}', i);
    return j > i ? src.slice(i, j + 1) : '';
  };
  const tm = pick(TM, '.tm-card');
  const cw = read('/newtab/components/compass/CuriosityWorkbench.vue');
  const cz = pick(cw, '.cw-list-item');
  const czBoard = pick(cw, '.cw-board-card');
  const pcp = pick(PCP, '.pcp-card');
  const bad = [];
  for (const [n, r] of [['tm', tm], ['cz', cz], ['cz-board', czBoard], ['pcp', pcp]]) {
    if (!r) { bad.push(n + '=规则缺失'); continue; }
    if (!r.includes('border-radius: var(--radius-md)')) bad.push(n + '=' + (r.match(/border-radius:\s*[^;]+/) || ['?'])[0]);
  }
  if (bad.length) console.log('     ' + bad.join(' | '));
  return bad.length === 0;
});

check('M5-3 卡头同源：三张卡都走 DeckControls（左筛选 · 右缘操作），右缘对齐由 dk-count 的 margin-left:auto 一处承担 —— 不再三份各写一遍', () => {
  const all = [TM, CZ, PCP].every((s) => s.includes("import DeckControls from './DeckControls.vue'") && s.includes('<DeckControls'));
  return all
    && DK.includes('<div class="dk-row" :data-panel="panel">')
    && /\.dk-count \{[^}]*margin-left:\s*auto/.test(DK);
});
