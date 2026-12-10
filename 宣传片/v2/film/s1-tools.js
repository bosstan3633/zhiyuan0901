/* S1 · 十七个工具
 * 图示语法：图标 = 一个工具；编号 = 数量；挤压 = 抢焦点；虚线槽 = 「第十八个」；
 * 一条线从画外伸入 = 「调度」。全程不写「工具太多」这类句子。
 *
 * 时间来自 voice_manifest.json 的 s1/s2/s3 句界，画面跟着旁白走。
 * 确定性：只用时间轴 tween，禁 Date / rAF / CSS animation。
 */
(function () {
  'use strict';

  var N = Brands.count();          // 17 个真实工具（@lobehub/icons-static-svg，MIT）
  // 两排布局：图标放大到可辨认（Q11：图形也要够大），不挤成一条细带
  var COLS = 9, SLOT = 176, ROW_H = 216, ICON = 104;
  var BAR_W = COLS * SLOT + 56, BAR_H = 2 * ROW_H + 40;
  var BAR_X = (1920 - BAR_W) / 2, BAR_Y = 330;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function build(root) {
    var stage = el('div', 's1-stage');
    root.appendChild(stage);

    // 工具栏底板
    var bar = el('div', 's1-bar');
    bar.style.left = BAR_X + 'px';
    bar.style.top = BAR_Y + 'px';
    bar.style.width = BAR_W + 'px';
    bar.style.height = BAR_H + 'px';
    stage.appendChild(bar);

    var slots = [];
    for (var i = 0; i < N; i++) {
      var col = i % COLS, row = Math.floor(i / COLS);
      var s = el('div', 's1-slot');
      s.style.left = (28 + col * SLOT) + 'px';
      s.style.top = (22 + row * ROW_H) + 'px';
      var ic = el('div', 's1-ic');
      // 真实品牌图标（不是自绘图形）—— 观众一眼认得出是哪些工具
      ic.appendChild(Brands.make(Brands.at(i).id, ICON));
      s.appendChild(ic);
      // 编号：数字用 700 + tabular-nums（OPPO 字重分层：仅数字 700）
      var no = el('div', 's1-no', String(i + 1));
      s.appendChild(no);
      // 通知点：每个工具都在抢焦点
      s.appendChild(el('i', 's1-dot'));
      bar.appendChild(s);
      slots.push({ slot: s, ic: ic, no: no });
    }

    // 第 18 个槽位：知源 logo（不是问号 ——「第十八个」就是知源自己）
    var s18 = el('div', 's1-slot s1-18');
    s18.style.left = (28 + (N % COLS) * SLOT) + 'px';
    s18.style.top = (22 + Math.floor(N / COLS) * ROW_H) + 'px';
    var lg = document.createElement('img');
    lg.src = 'assets/icon128.png';
    lg.alt = '知源调度台';
    s18.appendChild(lg);
    bar.appendChild(s18);

    // 「不是第十八个」：一个问号先落下，随即被知源 logo 顶掉
    // （不用红叉 —— 第 18 个现在是知源自己，画叉会读成「知源被否定」）
    var cross = el('div', 's1-qmark');
    cross.style.left = (28 + (N % COLS) * SLOT) + 'px';
    cross.style.top = (22 + Math.floor(N / COLS) * ROW_H) + 'px';
    cross.appendChild(el('div', 's1-q', '?'));
    bar.appendChild(cross);

    // 调度线：从画外伸入，把 17 个图标串起来
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 's1-thread');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    stage.appendChild(svg);
    var path = document.createElementNS(NS, 'path');
    var y = BAR_Y + BAR_H + 150;
    path.setAttribute('d',
      'M-40 ' + y +
      ' C 300 ' + (y + 120) + ', 700 ' + (y - 90) + ', 960 ' + y +
      ' S 1500 ' + (y + 110) + ', 1960 ' + (y - 40));
    svg.appendChild(path);

    // 落点：线汇入的新标签页（纸墨白面板）
    var hub = el('div', 's1-hub');
    hub.appendChild(Icons.make('hub', 84));
    stage.appendChild(hub);

    return {
      stage: stage, bar: bar, slots: slots, s18: s18,
      cross: cross, thread: path, hub: hub
    };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    // 用场景内相对时间（vo.*），不是全片绝对时间 —— 场景可整体平移
    var vo = T.scenes.s1.vo;
    var t1 = vo.s1.start, t2 = vo.s2.start, t3 = vo.s3.start;
    var d1 = vo.s1.duration, d2 = vo.s2.duration, d3 = vo.s3.duration;

    // 工具栏底板：从左向右生长
    // ★从 AT 起（不是 AT+0.1）：场首不留整帧空白
    tl.fromTo(dom.bar,
      { opacity: 0, scaleX: 0.6, transformOrigin: 'left center' },
      { opacity: 1, scaleX: 1, duration: 0.7, ease: 'power3.out' }, AT);

    // 17 个图标依次亮起（跟着 s1 的 3.36s 走完）
    dom.slots.forEach(function (s, i) {
      var t = AT + t1 + 0.15 + (i / N) * (d1 - 0.7);
      tl.fromTo(s.slot,
        { opacity: 0, y: 26, scale: 0.7 },
        { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: 'back.out(1.7)' }, t);
      tl.fromTo(s.no,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' }, t + 0.08);
    });

    // s2：问号落下（观众以为要再装一个）
    tl.fromTo(dom.cross,
      { opacity: 0, y: -60, scale: 0.6 },
      { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.6)' },
      AT + t2 - 0.05);
    // 问号被顶掉 → 知源 logo 升起（s2 后半：「你缺的不是第十八个」）
    tl.to(dom.cross,
      { opacity: 0, scale: 0.5, duration: 0.3, ease: 'power2.in' },
      AT + t2 + d2 * 0.5);
    tl.fromTo(dom.s18,
      { opacity: 0, scale: 0.4, y: 30 },
      { opacity: 1, scale: 1, y: 0, duration: 0.6, ease: 'back.out(1.8)' },
      AT + t2 + d2 * 0.5 + 0.22);

    // s3：17 个图标互相挤压、抢焦点 —— 通知点乱闪，间距被压缩
    dom.slots.forEach(function (s, i) {
      var dir = i % 2 === 0 ? -1 : 1;
      var amt = 6 + ((i * 7) % 9);
      tl.to(s.slot,
        { x: dir * amt, y: dir * -amt * 0.6, duration: 0.5, ease: 'power2.inOut' },
        AT + t3 + 0.05 + (i % 5) * 0.05);
      tl.fromTo(s.slot.querySelector('.s1-dot'),
        { opacity: 0, scale: 0 },
        { opacity: 1, scale: 1, duration: 0.2, ease: 'back.out(2)' },
        AT + t3 + 0.25 + (i % 6) * 0.11);
      tl.to(s.slot.querySelector('.s1-dot'),
        { opacity: 0.25, duration: 0.3, repeat: 3, yoyo: true, ease: 'power1.inOut' },
        AT + t3 + 0.7 + (i % 4) * 0.13);
    });

    // 调度线从画外伸入（s3 后半）
    var len = dom.thread.getTotalLength();
    tl.fromTo(dom.thread,
      { strokeDasharray: len, strokeDashoffset: len },
      { strokeDashoffset: 0, duration: 1.5, ease: 'power2.inOut' },
      AT + t3 + d3 * 0.35);

    // 准星落点亮起（s3 末尾）
    tl.fromTo(dom.hub,
      { opacity: 0, scale: 0.5 },
      { opacity: 1, scale: 1, duration: 0.6, ease: 'back.out(1.8)' },
      AT + t3 + d3 * 0.75);

    return tl;
  }

  window.S1Tools = { build: build, timeline: timeline };
})();
