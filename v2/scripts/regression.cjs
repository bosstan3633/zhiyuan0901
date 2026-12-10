/**
 * 静态回归断言 · 编排入口（R174-1 分片后只做加载编排）。
 * 运行：node scripts/regression.cjs —— 单命令入口不变；断言体分片至 scripts/regression/*.cjs，
 * 基建（check/read/codeOnly/版本锚）在 scripts/regression/helpers.cjs。
 * 纪律：分片是搬运不是重写，断言只增不减；每轮新断言写进对应时代分片。
 */
const { spawn } = require('node:child_process');
const { check, path, SCRIPTS_DIR, getTally, getSliceMisses } = require('./regression/helpers.cjs');

const args = process.argv.slice(2);
if (args.length && (args.length !== 3 || args[0] !== '--visual' || args.slice(1).some(arg => !arg.trim() || arg.startsWith('--')))) {
  console.error('用法：node scripts/regression.cjs [--visual <基线截图目录> <候选截图目录>]');
  process.exit(2);
}

const SHARDS = [
  '01-w7-focus',
  '02-w8-compass',
  '03-w11-pyramid',
  '04-w12-restore',
  '05-compass-v3821',
  '06-compass-v3822',
  '07-w13-profile',
  '08-w14-focus',
  '09-w15-drill-focus',
  '10-w16-metrics',
  '11-w17-compass-deck',
  '12-w17-profile',
  '11-p0-strings',
  '13-components',
  '14-mirror-whip',
  '15-settings',
  '16-b5-compass',
  '17-b5-home',
  '18-b6-workspace',
  '19-b7-profile',
  '20-b7-a2',
  '21-b7b-empty',
  '22-b7c-s5',
  '23-b7d-d1',
  '24-b7e-h123-m6',
  '25-b8-orphan',
  '26-p02-legacy',
  '33-gs-baseline',
  '10-foundations',
  '20-req39-64',
  '30-v2.35-v2.46',
  '40-v2.47-v2.59',
  '50-v2.59-v2.76',
  '60-split-p2',
  '70-perf112',
  '80-R120-R143',
  '90-R144-R160',
  '95-R161-R166',
  '96-R176-daily-stats',
  '97-r3-rounds',
  '98-r4-gates',
  '98b-r4-visual',
  '99-recent',
  '99b-r2-pool',
  '100-p0-gates',
  '101-curation-mindmap',
  '102-v3918-desk-prototype',
  '102-g09-experience',
  '103-v3919-compass-prototype',
  '104-v3920-gp-split',
  '105-v3921-compass-round2',
  '106-v3922-profile',
  '107-v3922-desk',
  '108-v3922-compass',
  '109-shared-export',
  '110-v3923-cross-module',
  '111-v3925-round',
  '112-v3926-round',
  '113-v3927-round',
  '114-v3928-curation-head',
  '115-v3929-curation-head-prototype',
  '116-v3930-profile-curation-perf',
  '117-v3931-user-feedback-five',
  '118-v3932-curation-mode',
  '119-v3933-curation-feedback',
  '120-v403-curation-usability',
  '121-v403-cloud-sync-contract',
  '122-v411-mobile-cloud-curation',
  '123-v413-sync-inbox-ai',
  '124-v420-detail-contracts',
  '125-v421-sync-scope-copy-inbox-ai',
  '126-v421-capture-dedupe',
  '127-v421-curation-export-gallery',
  '128-v421-curation-multinode-link',
  '129-v422-resource-folders-gallery-manual',
  '130-v423-url-inbox-controls-moc-export',
  '131-v424-three-way-merge',
  '132-v425-symbol-safe-merge',
  '133-v430-ai-retirement',
  '134-v431-calendar-focus-retirement',
  '135-v432-calendar-pool',
  '136-v433-calendar-week-battle-folder',
  '137-v434-calendar-focus-polish',
  '138-v435-curation-tree-final',
  '139-v437-navigation-curation',
  '140-v440-logo-blue-curation-entry',
  '141-v450-topic-cards',
  '142-v460-topic-sync-layout',
  '143-v460-doc-truth-sync',
  '144-v470-ai-diagnose-guard',
  '148-v470-project-modal-tree',
  '149-v470-cardpool-plan-history',
  '151-v471-task-status',
  '152-v471-curio-single-host',
  '153-v471-pool-collapse-entry',
  '154-v471-task-toolbar-group',
  '155-v471-resource-folders',
  '156-v471-plan-history-hero',
  '157-v471-workspace-split',
  '158-v471-task-status-ui',
  '159-v472-action-timeline',
  '160-v473-timeline-density-profile-cards',
  '161-v474-timeline-control-task-panorama-folders',
  '162-v475-oppo-visual-system',
  '163-v476-focus-projects-full-details',
  '163-v476-pool-timeline-project-groups',
  '164-v476-focus-history-mirrors',
  '165-v476-profile-heatmap-analysis',
  '166-v476-focus-history-merge',
  '167-v477-profile-noise-resource-picker-topic-calendar',
  '168-v478-profile-card-analysis',
  '169-v478-focus-status-sync',
  '170-v478-pool-calendar-timeline',
  '171-v478-today-score',
  '172-v479-perf-polish',
  '173-v480-ui-polish',
  '174-v481-skeleton-refactor',
  '175-v482-profile-index',
  '176-v482-curation-agent-export',
  '177-ui-design-gates',
  '178-ownway-website',
  '179-ownway-standalone',
  '180-v483-index-weights',
  '181-v483-cloud-conflict-display',
  '182-v483-cloud-sync-perf',
  '183-v483-curation-mode-layout',
  '184-v484-profile-refresh-card-analysis',
  '185-v484-resource-time-pinned-split',
  '186-v484-curation-third-view',
  '187-v484-resource-folder-recycle-sync',
  '188-v485-profile-heatmap-tabs',
  '189-v486-card-analysis-workbench',
  '190-v487-cloud-curio-alignment',
  '191-v487-curation-pan-index-popover',
  '192-v490-insight-cards-perf',
  '193-v490-usage-scenario',
  '194-v490-insight-entry-archive',
  '195-v490-insight-panorama',
  '196-v492-insight-views-timeline-scope',
  '197-v492-topic-ai-enrich-cloud-kind',
  '198-v492-resource-weekly',
  '199-v493-insight-export-arg-curio',
  '200-v410-style-ratchet',
  '201-v410-breakpoints-overlay',
  '202-ui-foundation',
  '203-ui-home-workbench',
  '204-ui-compass-curation',
  '205-ui-profile-settings',
  '206-ui-global-flows',
];
for (const s of SHARDS) require('./regression/' + s + '.cjs');

/* R4-Eu：切片标记漂移闸（收口位，不在任何分片里）。
   为什么必须在**全部跑完之后**判：segOf 的 69 处调用大多在判据体内惰性求值，任何一条分片里判"账本为空"
   都只覆盖到那一刻之前的调用——起点缺失 ⇒ 切片是空串 ⇒ 正判据恒假、负判据永远绿（静默）；
   终点缺失 ⇒ 切片吃到文件尾 ⇒ 负判据误红。两种都不报错，所以只能由这里统一收。*/
const misses = [...new Set(getSliceMisses())];
if (misses.length) {
  console.log('\n❌ 切片标记漂移 ' + misses.length + ' 处（fnBody/segOf 的锚标记在源码里找不到了）：');
  for (const m of misses) console.log('   - ' + m);
  console.log('   处置：把标记改指到**现役边界**并在判据标题写「★随迁备案」；不要为了这条绿而删掉记账，也不要留着空切片。');
}
function report() {
  const { pass, fail } = getTally();
  console.log('回归结果：' + pass + ' 通过 / ' + (fail + misses.length) + ' 失败'
    + (misses.length ? '（含切片漂移 ' + misses.length + ' 处）' : ''));
  process.exitCode = fail || misses.length ? 1 : 0;
}

if (args.length) {
  const child = spawn(process.execPath, [
    path.join(SCRIPTS_DIR, 'img-diff.cjs'), '--batch', ...args.slice(1).map(dir => path.resolve(dir))
  ], { stdio: 'inherit' });
  child.once('error', error => console.error('像素 A/B 启动失败：' + error.message));
  child.once('close', status => {
    check('像素 A/B 门禁', () => status === 0);
    report();
  });
} else {
  console.log('像素 A/B 未启用（传入 --visual <基线截图目录> <候选截图目录> 执行）');
  report();
}
