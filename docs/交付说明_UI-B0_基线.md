# 交付说明 · 知源 UI 与交互提升 B0 基线阶段（2026-12-10）

## 1. 本轮做了什么与为什么

- 完成 **B0-01 工程基线与历史失败收口**：核实版本真源（`v2/src/manifest.ts` = `4.10.0`）与工作树边界，在不动任何生产源码与既有暂存改动的前提下，完成清空构建、全部静态工程门禁、全量四主题前图实拍（刷新权威 `class-census.json`），将历史 3 项新鲜度失败（`W13-7`、`R4-Et①`、`R4-Ev①`）清零。
- 完成 **B0-02 全域能力账本**：将 R02 保留清单、路由与 17 项设置逐项展开为入口 / 操作 / 数据结果 / 撤销恢复 / 验证路径矩阵，明确 30 项现役能力（`CAP-01`–`CAP-30`）与 7 条退役红线，防止后续 UI 改版丢能力或误恢复退役入口。
- 完成 **B0-04 性能 SLO 与前图基线**：固定 `2026-12-10` 样本实拍 128 张四主题前图归档至 `docs/视觉归档/UI-B0-before/`，独占浏览器实测 `perf-slo.cjs` 12/12 全通过，并记录产物包体积（3.15 MB，最大单文件 375.93 KB）。

## 2. 本轮产出与更新文件

- `docs/UI改版_基线与验收记录_20261210.md`（新建并更新 B0-01 / B0-04 实测数据）
- `docs/UI改版_功能保真矩阵_20261210.md`（新建，B0-02 全域能力账本）
- `docs/视觉归档/UI-B0-before/`（128 张四主题前图 + `class-census.json` + `scene-state.json`）
- `docs/视觉归档/_census/class-census.json`（全量实拍自动刷新：`场景数: 128`、`token数: 1465`、`src最新: 2026-12-10T12:07:08.681Z`）
- `v2/docs/perf-slo/latest.json`、`v2/docs/perf-slo/latest.md`（`2026-12-10T13:36:54.149Z` 实测基线）
- 生产源码（`v2/src/**`）：**0 修改**。

## 3. 实际运行过的验证命令与结果

- `npm run build`（清空 `v2/dist` 后）：**退出 0**，`vue-tsc --noEmit` 0 错误，不含 `.map` 体积 3.15 MB（≤ 5 MB），最大单文件 375.93 KB（≤ 400 KB）。
- `node scripts/theme-audit.cjs --tag=UI-B0-before --data=../宣传片/v2/kit/demo_data.json --freeze-at=2026-12-10`（本机终端）：**退出 0**，产出 128 张前图并刷新权威普查。
- `node scripts/regression.cjs`（本机终端）：**退出 0**，**2,902 通过 / 0 失败**。
- `node scripts/dead-css-scan.cjs`：**退出 0**，6,915 条规则，判死 0 条，祖先断 0 条。
- `node scripts/perf-slo.cjs`（本机终端）：**退出 0**，**12/12 PASS**，策展五档宽（1440 / 1280 / 1024 / 900 / 390px）水平对齐 0px 误差、0px 横向溢出。
- 其余静态门禁：`gate:theme`、`gate:a11y`、`style-ratchet.cjs --json`、`entry-literals.cjs`、`check-cycles.cjs`、`orphan-check.cjs`、`gen-code-index.cjs --check` 均**退出 0 / PASS**。

## 4. 未验项与风险提示

- **B0-03 固定边界夹具未开工**：当前已完成 `demo_data.json` + `--freeze-at=2026-12-10` 的常规样本归档，但针对空态 / 密集态 / 超长文案 / 深树 / 同步冲突错误态的独立边界夹具脚本尚未构造（不影响 B1 共享令牌起步，建议在进入 B2 页面迁移前或按需补齐）。
- **B0-04 UX-01/02/08/09 人工步数/误操作/耗时未填数**：视觉前图（128 张）与性能 SLO（12/12）已落盘，若后续要做严格交互步数前后对比，需在改动对应页面前补测记录。
- **环境分工**：沙箱内无法启动本机 Chromium，后续 B1–B5 的 Playwright 脚本（`theme-audit.cjs`、`e2e.cjs`、`perf-slo.cjs`）均需在本机终端配合执行。
