/* S2 · AI 是你的部队，知源是你的指挥台
 * 图示语法：散开图标 = 各自为战的工具；整齐方阵 = 部队（3D 地面透视）；
 * 准星卡片 = 指挥台；光束 = 调度指令。全片不写「调度」二字，靠图形说。
 *
 * ★R4 红线：这是全片第 1 处全画面级节拍冲击（准星亮起），全片只允许 3 处。
 * 确定性：只用时间轴 tween，禁 Date / rAF / CSS animation / transition；随机走 seeded rng。
 * 文字上限：最多 2 行，每行 ≤6 字（不做阅读型 PPT）。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var N = 17;

  // 与 S1 同一批图标，保证「还是那 17 个工具」的连续性
  var PICKS = [
    'resource', 'task', 'folder', 'link', 'topic',
    'curation', 'ai', 'metric', 'project', 'strategy',
    'mission', 'vision', 'hub', 'mirror', 'stale',
    'broken', 'outcome'
  ];

  // 散开区（各自为战）：铺满整个画面宽度。
  // ★不能只占左半：指挥台要等 s4 中段才升起，若散开区只占左 900px，
  //   16s–24.9s 右侧 40% 会持续空白约 8.5s（已实测构图不饱满）。
  var SC = { x: 90, y: 130, w: 1740, h: 800 };
  // 方阵区：6 列 × 3 行（第 3 行 5 个），收编后整块躺成地面透视
  var FORM = { cols: 6, cw: 152, ch: 168, x: 150, y: 250 };
  // 指挥台卡片（右侧，唯一带光晕的元素）
  var HUB = { x: 1290, y: 210, w: 500, h: 620 };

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
    var stage = el('div', 's2-stage');
    root.appendChild(stage);

    // 地面：给方阵一个落点（3D 纵深的参照）
    var ground = el('div', 's2-ground');
    stage.appendChild(ground);

    // 图标层：GSAP 只碰 x/y/rotate/opacity，3D 变换放在父级 .s2-units
    var units = el('div', 's2-units');
    stage.appendChild(units);

    var r = rng(20261204);
    var list = [];
    for (var i = 0; i < N; i++) {
      var col = i % FORM.cols, row = Math.floor(i / FORM.cols);
      var u = el('div', 's2-unit');
      // 散开态：seeded 随机位置 + 随机旋转
      var sx = SC.x + r() * (SC.w - 110);
      var sy = SC.y + r() * (SC.h - 110);
      var sr = (r() - 0.5) * 56;
      u.style.left = sx + 'px';
      u.style.top = sy + 'px';
      var ic = el('div', 's2-ic');
      ic.appendChild(Brands.make(Brands.at(i % Brands.count()).id, 92));
      u.appendChild(ic);
      units.appendChild(u);
      list.push({
        u: u, ic: ic,
        // 队列态目标（相对散开位置的位移）
        dx: (FORM.x + col * FORM.cw) - sx,
        dy: (FORM.y + row * FORM.ch) - sy,
        dr: -sr,
        // 漂浮相位：错开，避免 17 个图标同步呼吸
        ph: r() * 6.28,
        amp: 10 + r() * 14
      });
    }

    // 部队标签（2 字）
    var tagArmy = el('div', 's2-tag', '部队');
    stage.appendChild(tagArmy);

    // 光束：准星 → 方阵（一条主线 + 三条分支，对应方阵三行）
    // ★必须先于指挥台入 DOM：光束在卡片**下方**射出，不穿卡
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 's2-beam');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    stage.appendChild(svg);
    var hx = HUB.x, hy = HUB.y + HUB.h / 2;
    var fx = FORM.x + (FORM.cols * FORM.cw) / 2;
    var beams = [];
    for (var k = 0; k < 3; k++) {
      var fy = FORM.y + k * FORM.ch + 84;
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d',
        'M' + hx + ' ' + hy +
        ' C' + (hx - 220) + ' ' + hy + ', ' + (fx + 260) + ' ' + fy + ', ' + fx + ' ' + fy);
      p.setAttribute('class', k === 1 ? 'main' : '');
      svg.appendChild(p);
      beams.push(p);
    }

    // 指挥台卡片（后入 DOM → 盖在光束之上）
    var hub = el('div', 's2-hub');
    hub.style.left = HUB.x + 'px';
    hub.style.top = HUB.y + 'px';
    hub.style.width = HUB.w + 'px';
    hub.style.height = HUB.h + 'px';
    var hIc = el('div', 's2-hub-ic');
    hIc.appendChild(Icons.make('hub', 240));
    hub.appendChild(hIc);
    hub.appendChild(el('div', 's2-hub-t', '指挥台'));
    stage.appendChild(hub);

    return {
      stage: stage, ground: ground, units: units, list: list,
      tagArmy: tagArmy, hub: hub, hIc: hIc, beams: beams
    };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    var vo = T.scenes.s2.vo;
    var t4 = vo.s4.start, d4 = vo.s4.duration;
    var t5 = vo.s5.start, d5 = vo.s5.duration;

    // ── 0 → s4：17 个图标各自漂移（各自为战，没有统一节拍）──
    dom.list.forEach(function (L, i) {
      tl.fromTo(L.u,
        { opacity: 0, scale: 0.6 },
        { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' },
        AT + 0.15 + i * 0.07);
      tl.to(L.u, {
        x: Math.cos(L.ph) * L.amp,
        y: Math.sin(L.ph) * L.amp,
        rotate: (i % 2 ? 6 : -6),
        duration: 2.2, ease: 'sine.inOut', repeat: 1, yoyo: true
      }, AT + 0.8 + (i % 5) * 0.18);
    });

    // 地面淡入
    tl.fromTo(dom.ground,
      { opacity: 0 },
      { opacity: 1, duration: 1.2, ease: 'power2.out' }, AT + 0.6);

    // ── s4：收编成方阵（部队成形）──
    var tForm = AT + t4 + 0.15;
    dom.list.forEach(function (L, i) {
      tl.to(L.u, {
        x: L.dx, y: L.dy, rotate: 0, scale: 1,
        duration: 0.75, ease: 'power3.out'
      }, tForm + (i % FORM.cols) * 0.07 + Math.floor(i / FORM.cols) * 0.12);
    });

    // 方阵整块躺成地面透视（3D 纵深）
    tl.to(dom.units, {
      rotateX: 52, rotateZ: -8, scale: 0.92, y: 150,
      duration: 1.2, ease: 'power2.inOut'
    }, AT + t4 + d4 * 0.42);

    tl.fromTo(dom.tagArmy,
      { opacity: 0, y: 20 },
      { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' },
      AT + t4 + d4 * 0.62);

    // ── 指挥台升起 + ★R4 第 1 处全画面级冲击 ──
    var tHub = AT + t4 + d4 * 0.48;
    tl.fromTo(dom.hub,
      { opacity: 0, y: 90, scale: 0.86 },
      { opacity: 1, y: 0, scale: 1, duration: 0.8, ease: 'power3.out' }, tHub);

    // 整画面泵动：只此一处（R4 全片 ≤3）
    tl.to(dom.stage, { scale: 1.035, duration: 0.22, ease: 'power2.out' }, tHub + 0.78);
    tl.to(dom.stage, { scale: 1, duration: 0.55, ease: 'power2.inOut' }, tHub + 1.0);

    // 准星图标转一圈后锁定
    tl.fromTo(dom.hIc,
      { rotate: -90, scale: 0.7 },
      { rotate: 0, scale: 1, duration: 0.9, ease: 'power3.out' }, tHub + 0.5);

    // 光束射出
    dom.beams.forEach(function (p, i) {
      var len = p.getTotalLength();
      tl.fromTo(p,
        { strokeDasharray: len, strokeDashoffset: len, opacity: 0 },
        { strokeDashoffset: 0, opacity: 1, duration: 0.7, ease: 'power2.out' },
        tHub + 1.05 + i * 0.12);
    });

    // ── s5：指挥台放大到画面中心，部队退到背景并虚化（画面变静）──
    var t5a = AT + t5 - 0.1;
    tl.to(dom.hub, {
      x: (960 - (HUB.x + HUB.w / 2)) * 1.0,
      y: (540 - (HUB.y + HUB.h / 2)) * 0.72,
      scale: 1.18,
      duration: 1.1, ease: 'power3.out'
    }, t5a);
    // 虚化只加在容器上（1 个 filter），不给 17 个图标逐个加 —— 避开黑帧红线
    tl.to(dom.units, {
      opacity: 0.34, scale: 0.78, filter: 'blur(5px)',
      duration: 1.1, ease: 'power2.out'
    }, t5a);
    tl.to(dom.beams, { opacity: 0.16, duration: 0.9, ease: 'power2.out' }, t5a);
    tl.to(dom.ground, { opacity: 0.35, duration: 0.9, ease: 'power2.out' }, t5a);
    tl.to(dom.tagArmy, { opacity: 0.3, duration: 0.9, ease: 'power2.out' }, t5a);

    return tl;
  }

  window.S2Army = { build: build, timeline: timeline };
})();
