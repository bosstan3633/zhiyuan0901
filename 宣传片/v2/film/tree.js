/* 六层方向链 · 图示版（v3 · 修「右侧大片留白」+ 加归属连线）
 * 图形承担含义：图标=层义，连线=归属，方块=节点，状态=描边形态。
 * 文字只留层名 + 侧栏 3 组数字，不写解释句 —— 不做阅读型 PPT。
 * 数据真源：compassMeta.ts:69-78 的 counts 六键；compass.ts 的层序。
 *
 * ⚠️ 事实纪律（画错就是坏账）：
 *  - 六层是 愿景/使命/战略目标/项目/成功指标/任务·成果，不是七层
 *    （models/index.ts:11 注释里的 Goal 是死注释，代码里不存在）
 *  - 资源卡 / 好奇心卡不在六层链上（无 projectId / metricId）
 *  - 主攻 isFocused 上限 3；orphanMetric = 断链；Metric.topicIds = 成果层选题卡
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var ROW = 128, TOP = 196, ICON_X = 262, NAME_X = 388, NODE_X = 610;
  var NW = 84, GAP = 26, NODE_TOP = 12;

  // n = 该层节点数；focus/orphan/outcome = 该层第 k 个节点的状态（从 0 数）
  var LAYERS = [
    { icon: 'vision',   name: '愿景',     n: 1 },
    { icon: 'mission',  name: '使命',     n: 1 },
    { icon: 'strategy', name: '战略目标', n: 3 },
    { icon: 'project',  name: '项目',     n: 2, focus: 1 },
    { icon: 'metric',   name: '指标',     n: 3, orphan: 1 },
    { icon: 'task',     name: '任务',     n: 3, outcome: 1 }
  ];

  // 侧栏：三组图示注解（纯图形，不写解释句），把右侧空白换成信息
  // 口径源：六层（compassMeta counts 六键）；主攻上限 3（compass.ts:13 / FOCUS_LIMIT）；
  // 停滞 14 天（isStalled 口径）
  var SIDE = [
    { kind: 'layers', num: '6',  txt: '层方向链' },
    { kind: 'slots',  num: '3',  txt: '个主攻上限' },
    { kind: 'days',   num: '14', txt: '天无推进即停滞' }
  ];

  // 归属关系（真实层级：dirs → projects → metrics → tasks）
  // 每条 = [父层下标, 父节点 k, 子层下标, 子节点 k 列表]
  var BRANCHES = [
    { from: 2, k: 0, to: 3, ks: [0] },
    { from: 2, k: 1, to: 3, ks: [1] },
    { from: 2, k: 2, to: 3, ks: [1] },
    { from: 3, k: 1, to: 4, ks: [0, 1, 2], hot: true },
    { from: 4, k: 1, to: 5, ks: [0, 1, 2], hot: true }
  ];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // 节点中心坐标（用于画归属连线）
  function cx(k) { return NODE_X + NW / 2 + k * (NW + GAP); }
  function cy(i) { return TOP + i * ROW + NODE_TOP + NW / 2; }

  function build(root) {
    var stage = el('div', 'tree-stage');
    root.appendChild(stage);
    stage.appendChild(el('div', 'floor'));

    // 实拍首屏：今日三件事（Q1 红线 —— 复刻既有页面必须真实截图，不手搓）
    // 前半段（s7）以实拍为主，后半段（s8）镜头拉远露出六层树
    var shot = el('div', 'shot');
    var img = document.createElement('img');
    img.src = 'shots/home_today3.png';
    img.alt = '调度台首屏 · 今日三件事';
    shot.appendChild(img);
    stage.appendChild(shot);

    var spine = el('div', 'spine');
    stage.appendChild(spine);

    var rows = LAYERS.map(function (L, i) {
      var y = TOP + i * ROW;
      var row = el('div', 'row');
      row.style.top = y + 'px';

      var ic = el('div', 'icon');
      ic.style.left = ICON_X + 'px';
      ic.appendChild(Icons.make(L.icon, 60));
      row.appendChild(ic);

      var nm = el('div', 'name', L.name);
      nm.style.left = NAME_X + 'px';
      row.appendChild(nm);

      // 节点：纯方块，不写字。数量即信息
      var box = el('div', 'nodes');
      box.style.left = NODE_X + 'px';
      var nodes = [];
      for (var k = 0; k < L.n; k++) {
        var nd = el('div', 'nd');
        if (L.focus === k) nd.className += ' focus';
        if (L.orphan === k) nd.className += ' orphan';
        if (L.outcome === k) nd.className += ' outcome';
        // 主攻徽标：用图形标出「这是主攻」，不靠文字标签
        if (L.focus === k) {
          var bd = el('div', 'badge');
          bd.appendChild(Icons.make('ai', 26));
          nd.appendChild(bd);
        }
        box.appendChild(nd);
        nodes.push(nd);
      }
      row.appendChild(box);

      // 层间连线：从图标列垂直贯穿
      var conn = null;
      if (i < LAYERS.length - 1) {
        conn = el('div', 'conn');
        conn.style.top = (y + 96) + 'px';
        conn.style.height = (ROW - 96) + 'px';
        stage.appendChild(conn);
      }

      stage.appendChild(row);
      return { row: row, ic: ic, nm: nm, nodes: nodes, conn: conn, y: y, L: L };
    });

    // 归属分支：画在父层 row 内的 SVG（与节点同一 3D 平面，不穿模）
    // 只跨一层（ROW-NW ≈ 44px），从父节点底部中心分叉到子节点顶部中心
    var links = [];
    BRANCHES.forEach(function (B) {
      var boxW = LAYERS[B.from].n * NW + (LAYERS[B.from].n - 1) * GAP;
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'branch' + (B.hot ? ' hot' : ''));
      svg.setAttribute('viewBox', '0 0 ' + boxW + ' ' + (ROW - NODE_TOP));
      svg.style.left = NODE_X + 'px';
      svg.style.top = NODE_TOP + 'px';
      svg.style.width = boxW + 'px';
      svg.style.height = (ROW - NODE_TOP) + 'px';

      var px = cx(B.k) - NODE_X;
      var py = NW;                       // 父节点底边
      var midY = NW + (ROW - NODE_TOP - NW) / 2;  // 分叉高度
      B.ks.forEach(function (ck) {
        var chx = cx(ck) - NODE_X;
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d',
          'M' + px + ' ' + py +
          ' L' + px + ' ' + midY +
          ' L' + chx + ' ' + midY +
          ' L' + chx + ' ' + (ROW - NODE_TOP));
        svg.appendChild(p);
        links.push(p);
      });
      rows[B.from].row.appendChild(svg);
    });

    // 侧栏注解：三组图示（纯图形），填满右侧
    var side = el('div', 'side');
    var sideItems = SIDE.map(function (S) {
      var d = el('div', 'sd');
      d.appendChild(glyph(S.kind));
      d.appendChild(el('div', 'num', S.num));
      d.appendChild(el('div', 'txt', S.txt));
      side.appendChild(d);
      return d;
    });
    stage.appendChild(side);

    return {
      root: root, spine: spine, rows: rows, stage: stage, shot: shot,
      links: links, side: side, sideItems: sideItems
    };
  }

  function timeline(tl, dom, D, AT) {
    AT = AT || 0;

    // ── 实拍首屏（s7）：先让观众看见真实产品，再讲结构 ──────────────
    var vo = (window.TIMING && window.TIMING.scenes.s4 && window.TIMING.scenes.s4.vo) || null;
    var t8 = vo ? vo.s8.start : D * 0.6;

    tl.fromTo(dom.shot,
      { opacity: 0, scale: 1.06, y: 30 },
      { opacity: 1, scale: 1, y: 0, duration: 0.9, ease: 'power3.out' }, AT);
    // s8 起：实拍退场，让位给六层树
    // ★退场必须早于树起始足够多，否则截图淡出与树淡入同时进行，
    //   双方都在半透明状态 → 约 0.7s 画面近乎空白（已实测覆盖率 0.5%）。
    //   提前 0.9s 起退、0.6s 完成，让树在截图完全消失后才开始长。
    tl.to(dom.shot,
      { opacity: 0, scale: 0.92, y: -40, duration: 0.6, ease: 'power2.inOut' },
      AT + t8 - 1.5);

    // 树从 s8 开始生长（实拍退场后才出现，不能一上来就叠在截图上）
    var T0 = AT + t8 - 0.5;          // 截图 AT+t8-0.9 已完全消失
    var TD = D - (t8 - 0.5);          // 树可用的剩余时长
    // 六层必须全部长完，且留出 R4 冲击 + 收尾的时间。
    // ★STEP 不能随场长浮动（(TD-1.6)/6）：那样 tHit 会跟着场长往后跑，
    //   只靠 EXTRA_HOLD 加时间追不上（实测加 0.8s 余量反而从 0.11 掉到 0.16）。
    //   固定 0.7s：六层长完 15.74s，泵动 15.84→16.66s，场尾 17.79s，余量 1.13s。
    var STEP = 0.7;

    // 舞台：缓慢推进 + 微转，制造纵深
    tl.fromTo(dom.stage,
      { rotateY: -22, rotateX: 9, scale: 0.94 },
      { rotateY: -11, rotateX: 4, scale: 1, duration: D, ease: 'power1.out' }, AT);

    // 脊柱：自上而下生长
    tl.fromTo(dom.spine,
      { scaleY: 0 },
      { scaleY: 1, duration: TD - 1.0, ease: 'power1.inOut', transformOrigin: 'top center' }, T0 + 0.2);

    dom.rows.forEach(function (r, i) {
      var t0 = T0 + 0.3 + i * STEP;
      // 图标：底板弹出 + 面性图形浮现（饱满感来自 scale 过冲）
      tl.fromTo(r.ic,
        { opacity: 0, scale: 0.6, rotate: -8 },
        { opacity: 1, scale: 1, rotate: 0, duration: 0.55, ease: 'back.out(1.6)' }, t0);
      tl.fromTo(r.ic.querySelectorAll('.ic > *'),
        { opacity: 0, scale: 0.5 },
        { opacity: 1, scale: 1, duration: 0.4, ease: 'power3.out', stagger: 0.06 }, t0 + 0.12);

      tl.fromTo(r.nm, { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.45, ease: 'power2.out' }, t0 + 0.12);

      // 节点：逐个落位，从深处升起（z 位移 = 立体感）
      r.nodes.forEach(function (nd, j) {
        tl.fromTo(nd,
          { opacity: 0, y: -30, z: -160, scale: 0.55 },
          { opacity: 1, y: 0, z: 0, scale: 1, duration: 0.55, ease: 'back.out(1.4)' },
          t0 + 0.3 + j * 0.13);
      });

      if (r.conn) {
        tl.fromTo(r.conn,
          { scaleY: 0 },
          { scaleY: 1, duration: 0.35, ease: 'power2.out', transformOrigin: 'top center' },
          t0 + STEP - 0.25);
      }
    });

    // 归属连线：节点落位后生长，把「归属」讲清楚
    dom.links.forEach(function (p, i) {
      var len = p.getTotalLength();
      tl.fromTo(p,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.6, ease: 'power2.out' },
        T0 + 1.6 + i * 0.1);
    });

    // 侧栏：三组数字依次滑入
    dom.sideItems.forEach(function (d, i) {
      tl.fromTo(d,
        { opacity: 0, x: 60 },
        { opacity: 1, x: 0, duration: 0.55, ease: 'power3.out' },
        T0 + 0.9 + i * 0.4);
    });

    // ★R4 第 2 处全画面级冲击：六层全部长完那一下（「一目了然」的落点）
    // 起点 = 最后一层最后一个节点落位完成之后（不早于动作完成 —— S7 曾踩过「打在未完成时」的坑）。
    // STEP 固定 0.7s，所以 tHit 不随场长漂移：15.84s，泵动 15.84→16.66s。
    var tHit = T0 + 0.3 + (LAYERS.length - 1) * STEP + 0.3 + 2 * 0.13 + 0.55 + 0.1;
    // 泵动走独立的 #tree 容器，**不碰 dom.stage** —— stage 上有跨整场的
    // rotateY/scale 缓推（0.94→1），两个 tween 抢同一个 scale 会互相覆盖回跳。
    tl.to(dom.root, { scale: 1.03, duration: 0.22, ease: 'power2.out' }, tHit);
    tl.to(dom.root, { scale: 1, duration: 0.6, ease: 'power2.inOut' }, tHit + 0.22);

    return tl;
  }

  // 侧栏小图形：全部用图形说，不用句子说
  function glyph(kind) {
    var g = el('div', 'gl');
    if (kind === 'layers') {
      // 六层：六条堆叠的横条，自上而下渐宽（越往下越具体）
      for (var i = 0; i < 6; i++) {
        var b = el('i');
        b.style.width = (14 + i * 4) + 'px';
        g.appendChild(b);
      }
    } else if (kind === 'slots') {
      // 主攻 3 槽：三个槽位，第一个点亮（其余空）
      for (var j = 0; j < 3; j++) {
        g.appendChild(el('i', j === 0 ? 'on' : ''));
      }
    } else {
      // 14 天：十四格时间条，末尾几格暗掉 = 停滞
      for (var k = 0; k < 14; k++) {
        g.appendChild(el('i', k < 10 ? 'on' : 'off'));
      }
    }
    return g;
  }

  window.TreeScene = { build: build, timeline: timeline };
})();
