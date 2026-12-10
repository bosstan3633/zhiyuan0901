/* 资源流向 · 图示版（3D 纵深）
 * 图形承担含义：图标=去向，线宽=流量大小，线色=AI/手动，脉冲点=流向，纵深=远近。
 * 文字只留图标旁 2-3 字名 + 计数，不写关系表名（那是给工程师看的）。
 *
 * ⚠️ 事实纪律：**卡间零挂载** —— 资源卡与任务/选题/策展/常用夹的关系全在独立记录表
 * （supportLinks / topicResourceLinks / curationProjections / resourceFolderMirrors），
 * 不在卡本体上互持 id。所以这张图画的是「关系表里的连接」，不是「卡挂卡」。
 *
 * 计数口径（实测 kit/demo_data.json，勿手改）：
 *   资源池 11 张 → supportLinks 4 / topicResourceLinks 4 /
 *   curationProjections 5 / resourceFolderMirrors 5 = 18 条关系记录，8 张被复用。
 *   「AI 建议 / 手动」线色**只**对任务、选题两表成立（只有这两表有 from 字段）；
 *   策展投射与常用夹成员是独立记录表，没有 from 字段 ⇒ 这两条线一律走中性色。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var SRC = { x: 150, y: 400, w: 280, h: 250 };
  var DST_X = 1240, DST_W = 500, DST_H = 170;

  // n = 关系表记录数（真实演示数据口径，见文件头）
  // from: 'ai'/'manual' 只对任务、选题成立；策展/常用夹无 from 字段 → 'record'
  var TARGETS = [
    { icon: 'task',     name: '任务',   n: 4, y: 120, from: 'ai',     z: 0 },
    { icon: 'topic',    name: '选题',   n: 4, y: 320, from: 'manual', z: -30 },
    { icon: 'curation', name: '策展',   n: 5, y: 520, from: 'record', z: -60 },
    { icon: 'folder',   name: '常用夹', n: 5, y: 720, from: 'record', z: -90 }
  ];

  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }

  function pathD(x1, y1, x2, y2) {
    var mx = x1 + (x2 - x1) * 0.52;
    return 'M' + x1 + ' ' + y1 + ' C' + mx + ' ' + y1 + ' ' + mx + ' ' + y2 + ' ' + x2 + ' ' + y2;
  }

  function build(root) {
    var stage = el('div', 'flow-stage');
    root.appendChild(stage);

    // 实拍浮层（Q1 红线：复刻既有页面必须真实截图）
    // 旁白 s9 三个动作：一按收录 / 一按留下 / 几秒调出
    // 用 *_crop.png：裁到浮层面板 + 少量宿主页正文，浮层本身放大到可读
    // （整幅 1920×1080 缩到卡片后浮层文字只剩几个像素，等于没给真实感）
    var OVERLAYS = [
      { file: 'shots/capture_overlay_crop.png',   label: '采集' },
      { file: 'shots/curiosity_overlay_crop.png', label: '好奇' },
      { file: 'shots/search_overlay_crop.png',    label: '调出' }
    ];
    var shots = OVERLAYS.map(function (O, i) {
      var wrap = el('div', 'flow-shot');
      // 3D 舞台绕 Y 轴 -20°→-10° 旋转，右侧会被透视推出去：
      // 卡片左边界按「画面内可见」反推（右侧留 90px 安全边），不是等距排布
      wrap.style.left = (70 + i * 560) + 'px';
      var img = document.createElement('img');
      img.src = O.file;
      img.alt = O.label;
      wrap.appendChild(img);
      wrap.appendChild(el('div', 'flow-shot-tag', O.label));
      stage.appendChild(wrap);
      return wrap;
    });

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'flow-svg');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    stage.appendChild(svg);

    // 源：资源卡池（一叠卡片图形）—— 唯一带光晕的元素，视觉重心
    var src = el('div', 'src');
    src.style.left = SRC.x + 'px';
    src.style.top = SRC.y + 'px';
    var si = el('div', 'src-ic');
    si.appendChild(Icons.make('resource', 120));
    src.appendChild(si);
    src.appendChild(el('div', 'src-t', '资源'));
    stage.appendChild(src);

    var sx = SRC.x + SRC.w, sy = SRC.y + SRC.h / 2;

    var edges = TARGETS.map(function (T) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('class', 'edge ' + T.from);
      p.setAttribute('d', pathD(sx, sy, DST_X, T.y + DST_H / 2));
      // 线宽表达流量：按 n 归一化到 4–14px
      p.setAttribute('stroke-width', String(4 + T.n * 0.8));
      svg.appendChild(p);

      // 流向脉冲点：沿线运动的小圆
      var dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('class', 'dot ' + T.from);
      dot.setAttribute('r', '10');
      svg.appendChild(dot);
      return { p: p, dot: dot };
    });

    var dsts = TARGETS.map(function (T) {
      var d = el('div', 'dst');
      d.style.left = DST_X + 'px';
      d.style.top = T.y + 'px';
      d.style.transform = 'translateZ(' + T.z + 'px)';
      var ic = el('div', 'dst-ic');
      ic.appendChild(Icons.make(T.icon, 76));
      d.appendChild(ic);
      d.appendChild(el('div', 'dst-t', T.name));
      d.appendChild(el('div', 'dst-n', String(T.n)));
      stage.appendChild(d);
      return { box: d, ic: ic };
    });

    var lg = el('div', 'legend');
    [['ai', 'AI 建议'], ['manual', '手动'], ['record', '记录']].forEach(function (kv) {
      var k = el('div', 'k');
      k.appendChild(el('span', 'sw ' + kv[0]));
      k.appendChild(el('span', null, kv[1]));
      lg.appendChild(k);
    });
    stage.appendChild(lg);

    return { stage: stage, src: src, edges: edges, dsts: dsts, legend: lg, shots: shots };
  }

  function timeline(tl, dom, D, AT) {
    AT = AT || 0;

    // ── 三个浮层实拍：按 s9 的**实测词级停顿**对齐（ffmpeg 量 voice/s9.mp3 的静音段）
    //    s9 全长 7.224s，分句边界（静音段中点）：
    //      「看到值得留的，一按收录；」 0.24 → 2.46   （动作落点 2.22）
    //      「念头一闪，一按留下；」     2.70 → 3.64   （动作落点 3.46）
    //      「需要时，几秒调出。」       3.82 → 5.50   （动作落点 5.50）
    //    比例 thirds 已按上述实测换成绝对偏移，不再用启发式比例。
    var vo = (window.TIMING && window.TIMING.scenes.s5 && window.TIMING.scenes.s5.vo) || null;
    var t9 = vo ? vo.s9.start : 0.5;
    var d9 = vo ? vo.s9.duration : D - 1.5;
    // 「一按收录」/「一按留下」/「几秒调出」三个动作的出现时刻（相对 s9 起点）
    var HITS = [0.20, 2.55, 3.80];
    // 第三个动作「几秒调出」出完，才让位给流向图
    var FLOW_AT = Math.min(d9 - 0.4, 5.30);

    dom.shots.forEach(function (sh, i) {
      tl.fromTo(sh,
        { opacity: 0, y: 46, scale: 0.92 },
        { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'power3.out' },
        AT + t9 + HITS[i]);
    });
    // 流向图在第三个动作之后接管（前面的实拍让位）
    tl.to(dom.shots,
      { opacity: 0, y: -30, scale: 0.96, duration: 0.6, ease: 'power2.inOut' },
      AT + t9 + FLOW_AT);

    // 舞台：缓慢推进 + 微转（与六层树同一套 3D 语言）
    tl.fromTo(dom.stage,
      { rotateY: -20, rotateX: 7, scale: 0.95 },
      { rotateY: -10, rotateX: 3, scale: 1, duration: D, ease: 'power1.out' }, AT);

    // ── 流向图：整块在实拍退场后才出现（原来 AT+1.0 起跑，会与实拍叠在一起互相遮挡）
    var F = AT + t9 + FLOW_AT + 0.35;

    tl.fromTo(dom.src, { opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1, duration: 0.6, ease: 'power3.out' }, F);
    tl.fromTo(dom.src.querySelectorAll('path,rect'), { opacity: 0 }, { opacity: 1, duration: 0.4, stagger: 0.05 }, F + 0.1);

    dom.edges.forEach(function (e, i) {
      var len = e.p.getTotalLength();
      var t0 = F + 0.55 + i * 0.22;
      tl.fromTo(e.p,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.9, ease: 'power2.inOut' }, t0);

      // 脉冲点沿路径运动（MotionPath 思想，手写）
      var st = { t: 0 };
      tl.to(st, {
        t: 1, duration: 0.9, ease: 'power2.inOut',
        onUpdate: function () {
          var pt = e.p.getPointAtLength(st.t * len);
          e.dot.setAttribute('cx', pt.x);
          e.dot.setAttribute('cy', pt.y);
        }
      }, t0);
      tl.fromTo(e.dot, { opacity: 0 }, { opacity: 1, duration: 0.15 }, t0 + 0.05);
      tl.to(e.dot, { opacity: 0, duration: 0.2 }, t0 + 0.85);
    });

    dom.dsts.forEach(function (d, i) {
      var t0 = F + 1.05 + i * 0.22;
      tl.fromTo(d.box, { opacity: 0, x: 44 }, { opacity: 1, x: 0, duration: 0.55, ease: 'power3.out' }, t0);
      tl.fromTo(d.ic, { rotate: -12, scale: 0.8 }, { rotate: 0, scale: 1, duration: 0.5, ease: 'power3.out' }, t0 + 0.05);
    });

    tl.fromTo(dom.legend, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, F + 2.1);
    return tl;
  }

  window.FlowScene = { build: build, timeline: timeline };
})();
