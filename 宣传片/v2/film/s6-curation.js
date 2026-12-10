/* S6 · 策展：让判断有论据
 * 图示语法：散卡 = 做过的事；金字塔四级 = 取舍与分层；挂上的小卡 = 依据。
 * 不写「策展」的解释句 —— 靠「散 → 聚 → 挂证据」的动作说。
 *
 * ⚠️ 事实纪律：策展是**方向台第三视图**（/compass?view=curation），不是独立页；
 * 层级为 L1 中心论点 → L2 子分支 → L3 论证节点 → L4 证据节点（见 shots/curation_stage.png）。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var N_CARDS = 14;

  // 金字塔四级：L1 一条主线，L2/L3/L4 逐层展开
  // ★文字取自真实演示数据的策展分类树（kit/demo_data.json 的 categories，
  //   4 级：论点 → 分支 → 论证 → 证据）。**不写空矩形** ——
  //   旁白讲「围绕一个主题取舍、分层」，节点无字则观众读不出「分层」。
  //   每级只留 ≤6 字（不做阅读型 PPT）。
  var PYRAMID = [
    { lv: 1, y: 190, n: 1, names: ['认知调度'] },
    { lv: 2, y: 420, n: 3, names: ['信号识别', '证据组织', '成果表达'] },
    { lv: 3, y: 650, n: 5, names: ['调用与复用', '边界与反例', '论证结构', '跨工具复用', '方法论可读'] },
    { lv: 4, y: 880, n: 6, names: ['最小结构', '复用频次', '反例保留', '可读性', '出处可追', '成果可读'] }
  ];

  // 散卡初始位（确定性伪随机，seeded）
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function build(root) {
    var stage = el('div', 's6-stage');
    root.appendChild(stage);

    // ── 散卡：一堆无序的卡（做过的事） ──────────────────────────
    var rng = mulberry32(20261204);
    var ICONS = ['resource', 'task', 'topic', 'link', 'folder', 'curation', 'metric', 'project'];
    var scatter = el('div', 's6-scatter');
    stage.appendChild(scatter);
    var cards = [];
    for (var i = 0; i < N_CARDS; i++) {
      var c = el('div', 's6-card');
      c.appendChild(Icons.make(ICONS[i % ICONS.length], 54));
      // 初始散落位：铺满画面，避开正中
      var x = 120 + rng() * 1500, y = 150 + rng() * 720;
      var r = (rng() - 0.5) * 44;
      c.style.left = Math.round(x) + 'px';
      c.style.top = Math.round(y) + 'px';
      c.style.transform = 'rotate(' + r.toFixed(1) + 'deg)';
      scatter.appendChild(c);
      cards.push({ el: c, x: x, y: y, r: r });
    }

    // ── 金字塔：四级 + 归属连线 ─────────────────────────────────
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 's6-links');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    stage.appendChild(svg);

    var pyr = el('div', 's6-pyr');
    stage.appendChild(pyr);

    var levels = PYRAMID.map(function (L) {
      var row = el('div', 's6-row');
      row.style.top = L.y + 'px';
      var nodes = [];
      var gap = L.n === 1 ? 0 : (L.n === 3 ? 440 : (L.n === 5 ? 320 : 280));
      var total = (L.n - 1) * gap;
      var NW = L.lv === 1 ? 340 : 220;   // 节点宽，与 CSS 保持一致
      for (var k = 0; k < L.n; k++) {
        var nd = el('div', 's6-nd lv' + L.lv);
        var cx = 960 - total / 2 + k * gap;
        nd.style.left = (cx - NW / 2) + 'px';
        // 层级名：真实策展分类树的节点名（≤6 字），不写空矩形
        if (L.names && L.names[k]) nd.appendChild(el('div', 's6-nd-t', L.names[k]));
        // 证据小卡：L3/L4 挂依据 —— 「让判断有论据」的图形化
        if (L.lv >= 3) nd.appendChild(el('div', 's6-ev'));
        row.appendChild(nd);
        nodes.push({ el: nd, cx: cx });
      }
      pyr.appendChild(row);
      return { row: row, nodes: nodes, L: L };
    });

    // 归属连线：L1→L2→L3→L4（直连，不穿模）
    var links = [];
    levels.forEach(function (L, li) {
      if (li === 0) return;
      var prev = levels[li - 1];
      L.nodes.forEach(function (n) {
        // 连到上一层最近的节点
        var best = prev.nodes[0], bd = 1e9;
        prev.nodes.forEach(function (p) {
          var d = Math.abs(p.cx - n.cx);
          if (d < bd) { bd = d; best = p; }
        });
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d',
          'M' + best.cx + ' ' + (prev.L.y + 78) +
          ' L' + best.cx + ' ' + (prev.L.y + 78 + (L.L.y - prev.L.y - 78) / 2) +
          ' L' + n.cx + ' ' + (prev.L.y + 78 + (L.L.y - prev.L.y - 78) / 2) +
          ' L' + n.cx + ' ' + L.L.y);
        svg.appendChild(p);
        links.push(p);
      });
    });

    return { stage: stage, scatter: scatter, cards: cards, levels: levels, links: links, pyr: pyr };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    var vo = T.scenes.s6.vo;
    var t10 = vo.s10.start, d10 = vo.s10.duration;
    var t11 = vo.s11.start, d11 = vo.s11.duration;

    // s10：散卡铺满，无序漂浮（做过的事，只留在记录里）
    dom.cards.forEach(function (c, i) {
      tl.fromTo(c.el,
        { opacity: 0, scale: 0.7 },
        { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' },
        AT + 0.15 + i * 0.07);
      tl.to(c.el,
        { y: (i % 2 === 0 ? -1 : 1) * (10 + (i % 4) * 4), duration: 1.6, ease: 'power1.inOut' },
        AT + t10 + 0.3 + (i % 5) * 0.12);
    });

    // s11：散卡被吸入金字塔（取舍）
    dom.cards.forEach(function (c, i) {
      var lv = dom.levels[1 + (i % 3)];
      var nd = lv.nodes[i % lv.nodes.length];
      tl.to(c.el,
        { x: nd.cx - c.x - 60, y: lv.L.y - c.y + 6, rotation: 0, scale: 0.5, opacity: 0.0,
          duration: 0.9, ease: 'power3.inOut' },
        AT + t11 + 0.1 + (i % 7) * 0.09);
    });

    // 金字塔逐层点亮（分层）
    dom.levels.forEach(function (L, li) {
      L.nodes.forEach(function (n, k) {
        tl.fromTo(n.el,
          { opacity: 0, y: 40, scale: 0.7 },
          { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: 'power3.out' },
          AT + t11 + 0.55 + li * 0.42 + k * 0.07);
      });
    });

    // 归属连线生长
    dom.links.forEach(function (p, i) {
      var len = p.getTotalLength();
      tl.fromTo(p,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.5, ease: 'power2.out' },
        AT + t11 + 0.9 + i * 0.05);
    });

    // 证据小卡挂上（让判断有论据）
    dom.levels.forEach(function (L, li) {
      if (L.L.lv < 3) return;
      L.nodes.forEach(function (n, k) {
        var ev = n.el.querySelector('.s6-ev');
        if (!ev) return;
        // xPercent:-50 居中（CSS 的 translateX 会被 tween 覆盖，不能靠 CSS 居中）
        tl.fromTo(ev,
          { opacity: 0, scale: 0.3, y: -16, xPercent: -50 },
          { opacity: 1, scale: 1, y: 0, xPercent: -50, duration: 0.4, ease: 'back.out(1.6)' },
          AT + t11 + d11 * 0.62 + li * 0.2 + k * 0.08);
      });
    });

    return tl;
  }

  window.S6Curation = { build: build, timeline: timeline };
})();
