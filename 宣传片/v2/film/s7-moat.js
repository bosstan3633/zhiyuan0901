/* S7 · 护城河（工具相同，跑一年，长出来的是各自的护城河）
 * 图示语法：两条平行时间轴，同一批 17 个图标同时起跑；
 * 上轨 = 累积成杂乱堆积（图标乱堆、互相遮挡）；下轨 = 长出有方向的树（主干 + 逐月分支）。
 * **全程不写「护城河」三个字** —— 靠两条轴的分化说。
 *
 * ★R4：这是全片第 3 处（最后一处）全画面级节拍冲击。
 * 确定性：只用时间轴 tween；随机走 seeded rng；首帧前建完 DOM。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var N = 17;
  var MONTHS = 12;

  var PICKS = [
    'resource', 'task', 'folder', 'link', 'topic',
    'curation', 'ai', 'metric', 'project', 'strategy',
    'mission', 'vision', 'hub', 'mirror', 'stale',
    'broken', 'outcome'
  ];

  // 轨道几何
  var AX = 190, AW = 1540;          // 时间轴左端 / 宽度
  var TOP_Y = 240, BOT_Y = 760;     // 上轨（堆积）/ 下轨（树），拉开给分支留出生长空间
  var ICON = 74, UNIT = 88;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /** seeded rng —— 确定性契约：同 seed 同结果，禁 Math.random */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function build(root) {
    var stage = el('div', 's7-stage');
    root.appendChild(stage);

    // ── 时间轴刻度：1→12 月，两条轨共用 ──
    var axis = el('div', 's7-axis');
    stage.appendChild(axis);
    var ticks = [];
    for (var m = 0; m <= MONTHS; m++) {
      var tk = el('div', 's7-tick');
      tk.style.left = (AX + (m / MONTHS) * AW) + 'px';
      // 1→12 月都要有标签（12 月是「跑满一年」的落点，不能缺）
      if (m > 0) tk.appendChild(el('span', null, String(m)));
      axis.appendChild(tk);
      ticks.push(tk);
    }

    // ── 上轨：杂乱堆积 ──
    var top = el('div', 's7-lane s7-top');
    stage.appendChild(top);

    // ── 下轨：有方向的树 ──
    var bot = el('div', 's7-lane s7-bot');
    stage.appendChild(bot);

    // 下轨的主干（一条横贯的粗线 = 方向）
    var trunk = el('div', 's7-trunk');
    trunk.style.left = AX + 'px';
    trunk.style.top = BOT_Y + 'px';
    trunk.style.width = AW + 'px';
    bot.appendChild(trunk);

    // 上轨的底板：一堆没有方向的容器
    var heap = el('div', 's7-heap');
    heap.style.left = AX + 'px';
    heap.style.top = (TOP_Y - 10) + 'px';
    heap.style.width = AW + 'px';
    top.appendChild(heap);

    var r = rng(7704);
    var topUnits = [], botUnits = [], branches = [];

    for (var i = 0; i < N; i++) {
      // 起跑位：两条轨完全相同（工具相同）
      var x0 = AX + (i / (N - 1)) * (AW - UNIT);
      var month = Math.min(MONTHS, 1 + Math.floor((i / N) * MONTHS));

      // 上轨单元：最终堆成一团（seeded 随机位置 + 旋转 + 缩放）
      var tu = el('div', 's7-unit');
      var hx = AX + 120 + r() * (AW - 380);
      var hy = TOP_Y + 20 + r() * 150;
      var hr = (r() - 0.5) * 90;
      var hs = 0.78 + r() * 0.4;
      tu.style.left = x0 + 'px';
      tu.style.top = (TOP_Y + 20) + 'px';
      var tic = el('div', 's7-ic');
      tic.appendChild(Brands.make(Brands.at(i % Brands.count()).id, ICON));
      tu.appendChild(tic);
      top.appendChild(tu);
      topUnits.push({ u: tu, dx: hx - x0, dy: hy - (TOP_Y + 20), rot: hr, sc: hs });

      // 下轨单元：悬在主干**上方**的分支顶端，成为树的一个节点
      var bh = 46 + Math.round((month / MONTHS) * 120);
      var bu = el('div', 's7-unit s7-node');
      bu.style.left = x0 + 'px';
      bu.style.top = (BOT_Y - bh - UNIT) + 'px';
      var bic = el('div', 's7-ic s7-ic-node');
      bic.appendChild(Brands.make(Brands.at(i % Brands.count()).id, ICON));
      bu.appendChild(bic);
      bot.appendChild(bu);
      // rise = 从「主干上方」升到分支顶端的距离。
      // ★不能等于 bh + UNIT：那会让起点正好压在主干上（y = BOT_Y），
      //   叠上 stage 1.03 泵动后节点会穿到主干下方、把主干线切断（已实测穿帮）。
      //   留 UNIT/2 的余量：起点在主干上沿之上，节点始终在主干上方。
      botUnits.push({ u: bu, month: month, rise: bh + UNIT / 2 });

      // 下轨分支：从主干向上长出，逐月一根（长度随月份递增 = 树在长高）
      var br = el('div', 's7-branch');
      var bx = x0 + UNIT / 2;
      br.style.left = bx + 'px';
      br.style.top = (BOT_Y - bh) + 'px';
      br.style.height = bh + 'px';
      bot.appendChild(br);
      branches.push({ br: br, month: month });
    }

    // ── 月份推进指示：一个沿轴移动的游标（两条轨同步 = 时间在走）──
    var cursor = el('div', 's7-cursor');
    cursor.style.left = AX + 'px';
    cursor.style.top = (TOP_Y - 70) + 'px';
    cursor.style.height = (BOT_Y + 30 - (TOP_Y - 70)) + 'px';
    stage.appendChild(cursor);

    return {
      stage: stage, axis: axis, ticks: ticks, top: top, bot: bot,
      trunk: trunk, heap: heap, topUnits: topUnits, botUnits: botUnits,
      branches: branches, cursor: cursor
    };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    var vo = T.scenes.s7.vo;
    var t12 = vo.s12.start, d12 = vo.s12.duration;

    // 跑一年的时长：跟着 s12 走，略长于旁白（R3：宁慢勿快）
    var RUN = Math.max(3.2, d12 + 0.6);
    var tRun = AT + t12 - 0.3;

    // ── 0 → s12：两条轨同时起跑（工具相同）──
    // ★从 AT 起（不是 AT+0.2）：场首不留整帧空白
    tl.fromTo(dom.axis,
      { opacity: 0 },
      { opacity: 1, duration: 0.6, ease: 'power2.out' }, AT);
    tl.fromTo(dom.ticks,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', stagger: 0.04 },
      AT + 0.1);
    tl.fromTo(dom.trunk,
      { scaleX: 0, transformOrigin: 'left center' },
      { scaleX: 1, duration: 1.0, ease: 'power3.out' }, AT + 0.5);

    // 17 个图标在两条轨上**同时**亮起 —— 「工具相同」是全片的对照前提
    dom.topUnits.forEach(function (L, i) {
      tl.fromTo(L.u,
        { opacity: 0, y: 24, scale: 0.7 },
        { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'power3.out' },
        AT + 0.5 + i * 0.05);
    });
    dom.botUnits.forEach(function (L, i) {
      tl.fromTo(L.u,
        { opacity: 0, y: 24, scale: 0.7 },
        { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'power3.out' },
        AT + 0.5 + i * 0.05);
    });

    // ── 跑一年：游标沿轴推进，月份刻度依次点亮 ──
    tl.fromTo(dom.cursor,
      { opacity: 0, x: 0 },
      { opacity: 1, x: AW, duration: RUN, ease: 'none' }, tRun);
    dom.ticks.forEach(function (tk, m) {
      if (m === 0) return;
      tl.to(tk, { opacity: 1, duration: 0.25, ease: 'power2.out' },
        tRun + (m / MONTHS) * RUN);
    });

    // ── 上轨：随时间累积成杂乱堆积 ──
    dom.topUnits.forEach(function (L, i) {
      var t = tRun + ((i + 1) / N) * RUN * 0.9;
      tl.to(L.u, {
        x: L.dx, y: L.dy, rotate: L.rot, scale: L.sc,
        duration: 0.9, ease: 'power2.inOut'
      }, t);
    });
    tl.fromTo(dom.heap,
      { opacity: 0 },
      { opacity: 1, duration: RUN, ease: 'power1.out' }, tRun);

    // ── 下轨：逐月长出分支，节点落在主干上（★R4 第 3 处：分化完成时的整画面冲击）──
    dom.branches.forEach(function (B, i) {
      var t = tRun + (B.month / MONTHS) * RUN;
      tl.fromTo(B.br,
        { scaleY: 0, transformOrigin: 'bottom center' },
        { scaleY: 1, duration: 0.6, ease: 'power3.out' }, t);
    });
    dom.botUnits.forEach(function (L, i) {
      var t = tRun + (L.month / MONTHS) * RUN;
      // 节点先贴在主干上，到月份时升到分支顶端
      tl.fromTo(L.u,
        { y: L.rise },
        { y: 0, duration: 0.6, ease: 'power3.out' }, t);
      // 节点落位后带一点光晕 = 「有方向」
      tl.to(L.u.querySelector('.s7-ic'), {
        boxShadow: '0 0 0 6px rgba(36,154,203,.14), 0 10px 26px rgba(11,102,143,.20)',
        duration: 0.5, ease: 'power2.out'
      }, t + 0.2);
    });

    // ★R4 第 3 处（最后一处）全画面级冲击：分化**完成**那一下
    // tHit 必须晚于最后一个节点落位（month=12 的分支 t = tRun + RUN，再 +0.6s 生长），
    // 否则冲击打在动作未完成时（实测：0.82 时最后一个图标还没落位）。
    var tHit = tRun + RUN + 0.62;
    tl.to(dom.stage, { scale: 1.03, duration: 0.22, ease: 'power2.out' }, tHit);
    tl.to(dom.stage, { scale: 1, duration: 0.6, ease: 'power2.inOut' }, tHit + 0.22);

    // 上轨整体压暗、下轨提亮：让分化一眼可读
    tl.to(dom.top, { opacity: 0.42, duration: 0.9, ease: 'power2.out' }, tHit);
    tl.to(dom.bot, { opacity: 1, duration: 0.6, ease: 'power2.out' }, tHit);

    return tl;
  }

  window.S7Moat = { build: build, timeline: timeline };
})();
