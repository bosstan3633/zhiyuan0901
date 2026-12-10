/* 图示系统 · 面性双色版（饱满 / 有体积感）
 * 相比线性描边：主体用面填充（饱满），细节用亮色叠加（层次）。
 * 约定：viewBox 0 0 48 48；fill 用 currentColor（主色），细节用 var(--ic-2)（亮色）。
 * 每个图标只表达一个概念，靠形状本身可辨识，不依赖文字标签。
 *
 * ⚠️ 关键约定：class="d"（亮色叠加）只允许画在**主色形体内部**。
 * 早期版本把 vision 的星形单独标成 .d，在浅底板上与底板同色 → 整块消失（已修）。
 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  // 面性：<path>/<rect>/<circle> 带 fill；细节用 class="d"（亮色叠加）
  var P = {
    // 愿景：远方的星 + 地平线 —— 一个方向。星与地平线同为面性主色，靠大小拉开层次
    vision: '<path d="M24 4l4.2 9.8 9.8 4.2-9.8 4.2L24 32l-4.2-9.8L10 18l9.8-4.2z"/>' +
            '<path class="d" d="M24 12.4l1.9 4.7 4.7 1.9-4.7 1.9-1.9 4.7-1.9-4.7-4.7-1.9 4.7-1.9z"/>' +
            '<path d="M4 44c5.5-9.5 12-14.5 20-14.5S38.5 34.5 44 44z"/>',
    // 使命：靶心 —— 收敛到一点
    mission: '<circle cx="24" cy="24" r="19"/><circle class="d" cx="24" cy="24" r="12"/><circle cx="24" cy="24" r="5.5"/>',
    // 战略目标：旗帜（旗面为面性主色，旗杆独立）
    strategy: '<path d="M10 5h4v39h-4z"/><path d="M15 7h24l-6.5 8.5L39 24H15z"/><path class="d" d="M19 11h11l-3.4 4.5L30 20H19z"/>',
    // 项目：层叠方块
    project: '<rect x="5" y="5" width="17" height="17" rx="5"/><rect class="d" x="26" y="5" width="17" height="17" rx="5"/>' +
             '<rect class="d" x="5" y="26" width="17" height="17" rx="5"/><rect x="26" y="26" width="17" height="17" rx="5"/>',
    // 指标：仪表盘
    metric: '<path d="M3 34a21 21 0 0 1 42 0z"/><path class="d" d="M24 34l10-13.5a17 17 0 0 1 6.5 13.5z"/><circle cx="24" cy="34" r="4.5"/>',
    // 任务：勾选方块
    task: '<rect x="4" y="4" width="40" height="40" rx="11"/><path class="d" d="M13.5 24.5l7 7L34.5 16.5l-3.4-3.4L20.5 25l-3.6-3.6z"/>',
    // 成果：向上箭头离开托盘 —— 面向外界的产出
    outcome: '<path d="M5 29h8v6a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2v-6h8v6a10 10 0 0 1-10 10H15A10 10 0 0 1 5 35z"/>' +
             '<path d="M24 3l11 12h-7v14h-8V15h-7z"/>',
    // 资源：堆叠卡片
    resource: '<rect x="10" y="6" width="31" height="27" rx="7"/><rect x="6" y="14" width="31" height="27" rx="7"/>' +
              '<rect class="d" x="12" y="22" width="19" height="3.8" rx="1.9"/><rect class="d" x="12" y="30.5" width="12" height="3.8" rx="1.9"/>',
    // 策展：金字塔
    curation: '<path d="M24 4L2 41h44z"/><path class="d" d="M24 16.5l-10 16h20z"/>',
    // 选题：灯泡
    topic: '<path d="M24 3a16 16 0 0 0-9.5 29v5h19v-5A16 16 0 0 0 24 3z"/><rect x="16.5" y="39" width="15" height="4.5" rx="2.2"/><rect x="19.5" y="45" width="9" height="3.4" rx="1.7"/>',
    // 常用夹：文件夹
    folder: '<path d="M3 12a6 6 0 0 1 6-6h9l5 5h16a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z"/><rect class="d" x="9" y="25" width="30" height="6" rx="3"/>',
    // AI：星
    ai: '<path d="M21 3l4.5 13.5L39 21l-13.5 4.5L21 39l-4.5-13.5L3 21l13.5-4.5z"/><path d="M37.5 27l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z"/>',
    // 指挥台：准星
    hub: '<circle cx="24" cy="24" r="20"/><circle class="d" cx="24" cy="24" r="13"/><circle cx="24" cy="24" r="5"/>' +
         '<path d="M24 1l3.4 9h-6.8zM24 47l-3.4-9h6.8zM1 24l9-3.4v6.8zM47 24l-9 3.4v-6.8z"/>',
    // 镜子
    mirror: '<circle cx="24" cy="24" r="20"/><path class="d" d="M12 21a13.5 13.5 0 0 1 12-9.5l2.6 4.2a9 9 0 0 0-9 6.6z"/>',
    // 断链
    broken: '<path d="M19 9a15 15 0 0 0 0 30h2.5V9z"/><path d="M29 9v30h-2.5a15 15 0 0 1 0-30z"/>' +
            '<rect class="d" x="18" y="21" width="12" height="6" rx="3"/>',
    // 停滞：沙漏
    stale: '<path d="M8 3h32v5l-10 12v8l10 12v5H8v-5l10-12v-8L8 8z"/><path class="d" d="M17.5 28h13l-6.5 9.5z"/>',
    // 链接
    link: '<path d="M20 30a9 9 0 0 1 0-12.7l6-6A9 9 0 0 1 38.7 24l-3 3-3.6-3.6 3-3a4 4 0 0 0-5.7-5.7l-6 6a4 4 0 0 0 0 5.7z"/>' +
          '<path d="M28 18a9 9 0 0 1 0 12.7l-6 6A9 9 0 0 1 9.3 24l3-3 3.6 3.6-3 3a4 4 0 0 0 5.7 5.7l6-6a4 4 0 0 0 0-5.7z"/>',
    // 层间归属连线（箭头）
    arrow: '<path d="M24 4l12 14H4z"/>'
  };

  function make(name, size) {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('width', size || 48);
    svg.setAttribute('height', size || 48);
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('class', 'ic');
    svg.innerHTML = P[name] || '';
    return svg;
  }

  window.Icons = { make: make, names: Object.keys(P) };
})();
