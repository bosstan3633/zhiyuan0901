/* S8 · 品牌尾帧
 * 图示语法：Logo = 品牌；Slogan 逐字落定 = 承诺；底部小字 = 字体署名（License 2.1 义务）。
 * 时间来自 timing.json 的 s13。
 */
(function () {
  'use strict';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function build(root) {
    var stage = el('div', 's8-stage');
    root.appendChild(stage);

    // Logo：128px 原图，靠 CSS 放大 + 圆角裁切；不做任何图像修改
    var logoWrap = el('div', 's8-logo');
    var img = document.createElement('img');
    img.src = 'assets/icon128.png';
    img.alt = '知源调度台';
    img.width = 128; img.height = 128;
    logoWrap.appendChild(img);
    stage.appendChild(logoWrap);

    // 品牌名
    var name = el('div', 's8-name');
    name.appendChild(el('span', 'zh', '知源调度台'));
    name.appendChild(el('span', 'en', 'Ownway'));
    stage.appendChild(name);

    // Slogan：逐字落定
    var slogan = el('div', 's8-slogan');
    var chars = [];
    '万千可调用，自有我方向。'.split('').forEach(function (ch) {
      var c = el('span', 'ch', ch);
      slogan.appendChild(c);
      chars.push(c);
    });
    stage.appendChild(slogan);

    // 底部：字体署名（OPPO Sans 4.0 License 2.1 强制义务，不可省）
    var credit = el('div', 's8-credit');
    credit.appendChild(el('span', null, '字体：OPPO Sans 4.0'));
    stage.appendChild(credit);

    return { stage: stage, logo: logoWrap, img: img, name: name, slogan: slogan, chars: chars, credit: credit };
  }

  function timeline(tl, dom, T, AT) {
    AT = AT || 0;
    var vo = T.scenes.s8.vo;
    var t13 = vo.s13.start, d13 = vo.s13.duration;

    // Logo：从深处升起并缓缓转向正面（3D）
    // ★入场从 AT+0 起（不是 AT+0.5）：场首不留整帧空白
    tl.fromTo(dom.logo,
      { opacity: 0, scale: 0.72, rotateY: -28 },
      { opacity: 1, scale: 1, rotateY: 0, duration: 1.4, ease: 'power3.out' }, AT);

    // 品牌名
    // ★不能等 s13（t13 = 4.51s）：那会让 logo 单独停留 4.5s 无任何文字（构图近乎空白）。
    //   品牌名跟 logo 组成 lockup，logo 落定后就出；s13 响起时画面已有完整品牌。
    tl.fromTo(dom.name,
      { opacity: 0, y: 26 },
      { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, AT + 1.0);

    // Slogan 逐字落定（跟 s13 后半句）
    dom.chars.forEach(function (c, i) {
      tl.fromTo(c,
        { opacity: 0, y: 34 },
        { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' },
        AT + t13 + d13 * 0.42 + i * 0.09);
    });

    // 署名：最后出现，安静（License 2.1 义务）
    tl.fromTo(dom.credit,
      { opacity: 0 },
      { opacity: 1, duration: 0.8, ease: 'power2.out' },
      AT + t13 + d13 + 0.6);

    return tl;
  }

  window.S8End = { build: build, timeline: timeline };
})();
