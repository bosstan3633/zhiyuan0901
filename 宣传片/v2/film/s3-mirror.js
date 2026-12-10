/* S3 · 镜子段（产品精神核心：镜子不鞭子）
 * 图示语法：圆镜 = 照一次镜子；镜面里的仪表轮廓**没有指针、没有红绿** = 不打分；
 * 被虚线划掉的评分徽章 = 不打分/不催办；数字伸出的细线 → 口径图形 = 说得清怎么来的。
 *
 * 时间真源：T.scenes.s3.vo.s6（start / duration）。s6 内部两句，前半 4.69s / 后半 3.72s
 * （比例来自 voice_manifest 的 cue 边界，勿手写死秒数，改用比例换算）。
 * ★R3：主体动作弧 ≥3s —— 本场是全片最慢的一场。
 *
 * ⚠️ 口径公式全部抄自 v2/src/shared/analytics/zhiyuanIndex.ts（行号见 FORMULAS 注释），
 * 不凭记忆编。改公式前必须回代码核对。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  /* 真实口径（zhiyuanIndex.ts）：
   *   L205  closureScore = min(任务完成率÷70%, 1)×10 + min(三件事完成÷安排÷75%, 1)×10
   *   L216  三件事：min(${done} 完成 ÷ ${planned} 安排 ÷ 75%, 1) × 10
   *   L228  rhythmScore = min(近30天活跃÷20, 1)×12 + min(本年最长连续÷14, 1)×8
   *   L292  百分制 = 采集沉淀(20) + 调出复用(30) + 策展转化(10) + 任务闭环(20) + 持续活跃(20)
   * 下面只放图形化的「算式骨架」，不写具体数值（数值属演示数据，不上屏当事实）。 */
  var FORMULAS = [
    { k: 'closure', name: '任务闭环', max: 20,
      parts: ['完成率 ÷ 70%', '× 10'] },
    { k: 'rhythm', name: '持续活跃', max: 20,
      parts: ['活跃天 ÷ 20', '× 12'] }
  ];

  var MIRROR = { cx: 960, cy: 540, r: 330 };

  // 画像页实拍在舞台上的摆位（object-fit: cover + left top，1920×1080 原图等比缩放）
  var SHOT = { x: 60, y: 170, w: 1160, h: 653 };
  var SHOT_SCALE = SHOT.w / 1920;

  /* 锚点：口径细线要**真的连到截图里的那个数字**，不是画一条无关的装饰线。
   * 下面是在 1920×1080 原图上实测的坐标（维度胶囊右端，y 为胶囊中线）：
   *   任务闭环 12/20 → 原图 (1525, 231)
   *   持续活跃 20/20 → 原图 (1630, 231)
   * 换算成舞台坐标 = SHOT 原点 + 原图坐标 × SHOT_SCALE。改 SHOT 尺寸后锚点自动跟走。 */
  var ANCHOR_SRC = [
    { x: 1525, y: 231 },   // 任务闭环
    { x: 1630, y: 231 }    // 持续活跃
  ];
  var CARD = { left: 1290, top0: 215, gap: 350, w: 540 };

  function toStage(p) {
    return { x: SHOT.x + p.x * SHOT_SCALE, y: SHOT.y + p.y * SHOT_SCALE };
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function build(root) {
    var stage = el('div', 's3-stage');
    root.appendChild(stage);

    // ── 圆镜 ──
    var mirror = el('div', 's3-mirror');
    mirror.style.left = (MIRROR.cx - MIRROR.r) + 'px';
    mirror.style.top = (MIRROR.cy - MIRROR.r) + 'px';
    mirror.style.width = (MIRROR.r * 2) + 'px';
    mirror.style.height = (MIRROR.r * 2) + 'px';
    stage.appendChild(mirror);

    // 镜面里的仪表轮廓：只有弧线刻度，**没有指针、没有红绿**
    var gauge = svgEl('svg', { class: 's3-gauge', viewBox: '0 0 600 600' });
    // 三道同心弧（越外越粗 = 层级），全部中性灰
    [210, 168, 126].forEach(function (r, i) {
      gauge.appendChild(svgEl('path', {
        class: 'arc a' + i,
        d: 'M' + (300 - r) + ' 300 A' + r + ' ' + r + ' 0 0 1 ' + (300 + r) + ' 300',
        'stroke-width': String(8 - i * 2)
      }));
    });
    // 刻度：12 道短竖线，均分上半圆
    for (var t = 0; t <= 12; t++) {
      var ang = Math.PI + (t / 12) * Math.PI;
      var r1 = 226, r2 = 250;
      gauge.appendChild(svgEl('line', {
        class: 'tick',
        x1: (300 + Math.cos(ang) * r1).toFixed(1),
        y1: (300 + Math.sin(ang) * r1).toFixed(1),
        x2: (300 + Math.cos(ang) * r2).toFixed(1),
        y2: (300 + Math.sin(ang) * r2).toFixed(1)
      }));
    }
    // 中央放 metric 图标（仪表盘），但**不画指针** —— 图形化「不打分」
    var gi = el('div', 's3-gauge-ic');
    gi.appendChild(Icons.make('metric', 150));
    mirror.appendChild(gauge);
    mirror.appendChild(gi);

    // ── 评分徽章：飘起后被虚线划掉 ──
    var badge = el('div', 's3-badge');
    badge.appendChild(el('div', 's3-badge-num', 'A+'));
    var scale = el('div', 's3-badge-scale');
    for (var s = 0; s < 5; s++) scale.appendChild(el('i'));
    badge.appendChild(scale);
    stage.appendChild(badge);

    var strike = el('div', 's3-strike');
    stage.appendChild(strike);

    // ── 画像页实拍（后半段）──
    var shot = el('div', 's3-shot');
    shot.style.left = SHOT.x + 'px';
    shot.style.top = SHOT.y + 'px';
    shot.style.width = SHOT.w + 'px';
    shot.style.height = SHOT.h + 'px';
    var img = el('img', 's3-shot-img');
    img.src = 'shots/profile_mirror.png';
    img.alt = '';
    shot.appendChild(img);
    stage.appendChild(shot);

    // ── 口径说明：数字 → 细线 → 算式骨架 ──
    var rules = el('div', 's3-rules');
    stage.appendChild(rules);

    var svg = svgEl('svg', { class: 's3-lines', viewBox: '0 0 1920 1080' });
    stage.appendChild(svg);

    var cards = FORMULAS.map(function (F, i) {
      var c = el('div', 's3-rule');
      c.style.left = CARD.left + 'px';
      c.style.width = CARD.w + 'px';
      c.style.top = (CARD.top0 + i * CARD.gap) + 'px';
      var head = el('div', 's3-rule-head');
      head.appendChild(el('span', 's3-rule-name', F.name));
      head.appendChild(el('span', 's3-rule-max', '/' + F.max));
      c.appendChild(head);
      // 算式骨架：方块 + 运算符，全图形，不写句子
      var eq = el('div', 's3-rule-eq');
      F.parts.forEach(function (p, j) {
        if (j > 0) eq.appendChild(el('span', 's3-op', '×'));
        eq.appendChild(el('span', 's3-tok', p));
      });
      c.appendChild(eq);
      // 满分条：图形化「这个维度满分多少」
      var bar = el('div', 's3-rule-bar');
      bar.appendChild(el('i'));
      c.appendChild(bar);
      rules.appendChild(c);

      // 细线：从截图里的**那个数字**伸到口径卡片（锚点回原图实测，不是装饰）
      var A = toStage(ANCHOR_SRC[i]);
      var y = CARD.top0 + i * CARD.gap + 96;
      // 两个锚点横向只差 ~63px：先各自向下/上错开 26px 再走曲线，圆点不挤在一起
      var spread = i === 0 ? -26 : 26;
      var p = svgEl('path', {
        d: 'M' + A.x + ' ' + A.y +
           ' C' + (A.x + 120) + ' ' + (A.y + spread) +
           ', ' + (CARD.left - 190) + ' ' + y + ', ' + CARD.left + ' ' + y
      });
      // 起点圆点：标出「就是这个数字」
      var dot = svgEl('circle', {
        class: 's3-anchor',
        cx: String(A.x), cy: String(A.y), r: '11'
      });
      svg.appendChild(dot);
      svg.appendChild(p);
      return { card: c, line: p, dot: dot };
    });

    return {
      stage: stage, mirror: mirror, gauge: gauge, gi: gi,
      badge: badge, strike: strike, shot: shot, img: img,
      rules: rules, cards: cards, svg: svg
    };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    var vo = T.scenes.s3.vo;
    var t6 = vo.s6.start, d6 = vo.s6.duration;
    // s6 内部两句的切分点（voice_manifest cue 边界换算成比例，重配音自动跟走）
    var SPLIT = 4.69 / 8.52;
    var t6b = t6 + d6 * SPLIT;

    // ── 0 → s6：圆镜缓缓放大（R3：主体动作弧 ≥3s）──
    // ★从 AT 起（不是 AT+0.3）：场首不留整帧空白
    tl.fromTo(dom.mirror,
      { opacity: 0, scale: 0.42 },
      { opacity: 1, scale: 1, duration: 3.4, ease: 'power2.out' }, AT);

    // 仪表轮廓：弧线自内向外依次浮现（中性灰，无指针无红绿）
    var arcs = dom.gauge.querySelectorAll('.arc');
    arcs.forEach(function (a, i) {
      var len = a.getTotalLength();
      tl.fromTo(a,
        { strokeDasharray: len, strokeDashoffset: len, opacity: 0 },
        { strokeDashoffset: 0, opacity: 1, duration: 1.3, ease: 'power2.out' },
        AT + 1.5 + i * 0.45);
    });
    tl.fromTo(dom.gauge.querySelectorAll('.tick'),
      { opacity: 0 },
      { opacity: 1, duration: 0.9, ease: 'power2.out', stagger: 0.05 },
      AT + 2.2);
    tl.fromTo(dom.gi,
      { opacity: 0, scale: 0.7 },
      { opacity: 1, scale: 1, duration: 1.0, ease: 'power3.out' }, AT + 2.0);

    // ── s6 前半：评分徽章飘起 → 被虚线划掉（不打分、不催办）──
    tl.fromTo(dom.badge,
      { opacity: 0, y: 60, scale: 0.8 },
      { opacity: 1, y: 0, scale: 1, duration: 0.9, ease: 'power3.out' },
      AT + t6 + 0.2);
    tl.fromTo(dom.strike,
      { opacity: 0, scaleX: 0, transformOrigin: 'left center' },
      { opacity: 1, scaleX: 1, duration: 0.7, ease: 'power2.out' },
      AT + t6 + 1.35);
    // 划掉后徽章整体退场：图形化「这个功能不存在」
    // 划掉后徽章退到半透：图形化「这个功能不存在」，留个痕迹而不是凭空消失
    tl.to(dom.badge, { opacity: 0.42, duration: 0.8, ease: 'power2.out' }, AT + t6 + 2.3);

    // ── s6 后半：镜面展开成画像页实拍 ──
    tl.to(dom.mirror,
      { opacity: 0, scale: 1.5, duration: 1.0, ease: 'power2.inOut' },
      AT + t6b - 0.35);
    tl.to(dom.badge, { opacity: 0, duration: 0.5, ease: 'power2.out' }, AT + t6b - 0.35);
    tl.to(dom.strike, { opacity: 0, duration: 0.5, ease: 'power2.out' }, AT + t6b - 0.35);

    tl.fromTo(dom.shot,
      { opacity: 0, scale: 0.94, y: 30 },
      { opacity: 1, scale: 1, y: 0, duration: 1.3, ease: 'power3.out' },
      AT + t6b - 0.15);

    // 口径卡片 + 细线：数字 → 算式骨架（「说得清自己怎么来的」）
    dom.cards.forEach(function (C, i) {
      var t = AT + t6b + 0.9 + i * 0.55;
      var len = C.line.getTotalLength();
      // 起点圆点：标出「就是这个数字」
      tl.fromTo(C.dot,
        { opacity: 0, scale: 0 },
        { opacity: 1, scale: 1, duration: 0.35, ease: 'power3.out' }, t - 0.1);
      tl.fromTo(C.line,
        { strokeDasharray: len, strokeDashoffset: len, opacity: 0 },
        { strokeDashoffset: 0, opacity: 1, duration: 0.8, ease: 'power2.out' }, t);
      tl.fromTo(C.card,
        { opacity: 0, x: 50 },
        { opacity: 1, x: 0, duration: 0.7, ease: 'power3.out' }, t + 0.35);
      // 满分条生长
      tl.fromTo(C.card.querySelector('.s3-rule-bar i'),
        { scaleX: 0, transformOrigin: 'left center' },
        { scaleX: 1, duration: 0.9, ease: 'power2.out' }, t + 0.7);
    });

    return tl;
  }

  window.S3Mirror = { build: build, timeline: timeline };
})();
