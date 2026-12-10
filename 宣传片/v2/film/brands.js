/* 真实品牌图标加载器（S1 / S2 / S7 共用）
 *
 * 来源：@lobehub/icons-static-svg 1.107.0（MIT，https://github.com/lobehub/lobe-icons）
 * 许可与署名见 assets/brands/CREDITS.md
 *
 * 为什么要单独一层：
 *  - LobeHub 的 SVG 是「1em + viewBox 0 0 24 24」的外链结构，不能直接塞进 DOM 当图形用；
 *    这里把 innerHTML 抽出来重建成 48×48 的内联 <svg>，保留原始 path 与配色。
 *  - 彩色版（-color）自带品牌色；单色版（currentColor）落到 --ink 上，避免变成品牌蓝被误读。
 *  - 首帧前同步建完（确定性契约：播放期不创建节点、不 fetch）。
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  // 17 个真实工具：覆盖对话 / 搜索 / 编程 / 笔记 / 设计 / 协作 / 图像 / 视频 / 国内模型
  // 顺序即 S1 工具栏从左到右的出现顺序
  var BRANDS = [
    { id: 'openai',          file: 'openai.svg',          label: 'ChatGPT' },
    { id: 'claude',          file: 'claude-color.svg',    label: 'Claude' },
    { id: 'gemini',          file: 'gemini-color.svg',    label: 'Gemini' },
    { id: 'deepseek',        file: 'deepseek-color.svg',  label: 'DeepSeek' },
    { id: 'doubao',          file: 'doubao-color.svg',    label: '豆包' },
    { id: 'kimi',            file: 'kimi-color.svg',      label: 'Kimi' },
    { id: 'qwen',            file: 'qwen-color.svg',      label: '通义千问' },
    { id: 'zhipu',           file: 'zhipu-color.svg',     label: '智谱' },
    { id: 'wenxin',          file: 'wenxin-color.svg',    label: '文心一言' },
    { id: 'yuanbao',         file: 'yuanbao-color.svg',   label: '腾讯元宝' },
    { id: 'minimax',         file: 'minimax-color.svg',   label: 'MiniMax' },
    { id: 'copilot',         file: 'copilot-color.svg',   label: 'Copilot' },
    { id: 'cursor',          file: 'cursor.svg',          label: 'Cursor' },
    { id: 'github',          file: 'github.svg',          label: 'GitHub' },
    { id: 'notion',          file: 'notion.svg',          label: 'Notion' },
    { id: 'obsidian',        file: 'obsidian-color.svg',  label: 'Obsidian' },
    { id: 'figma',           file: 'figma-color.svg',     label: 'Figma' }
  ];

  var cache = {};

  /** 取某个品牌的内联 <svg>（48×48 视框），供 DOM 直接 append */
  function make(id, size) {
    var B = null;
    for (var i = 0; i < BRANDS.length; i++) if (BRANDS[i].id === id) { B = BRANDS[i]; break; }
    if (!B) return document.createElementNS(NS, 'svg');

    var raw = cache[B.file];
    if (!raw) {
      // 同步 XHR：首帧前必须拿到（确定性契约禁止异步 fetch）
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'assets/brands/' + B.file, false);
      xhr.send(null);
      raw = cache[B.file] = xhr.responseText || '';
    }

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size || 48);
    svg.setAttribute('height', size || 48);
    svg.setAttribute('class', 'brand');
    svg.setAttribute('data-brand', B.id);
    svg.setAttribute('aria-label', B.label);

    // 单色版（currentColor）落到 --ink；彩色版保留原始品牌色
    var mono = raw.indexOf('fill="currentColor"') >= 0;
    if (mono) svg.setAttribute('fill', 'currentColor');

    // 只取 <svg> 内部内容，丢掉外层 1em 尺寸声明
    var inner = raw.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '');
    svg.innerHTML = inner;
    return svg;
  }

  function count() { return BRANDS.length; }
  function at(i) { return BRANDS[i]; }
  function ids() { return BRANDS.map(function (b) { return b.id; }); }

  window.Brands = { make: make, count: count, at: at, ids: ids, all: BRANDS };
})();
