# B0-03 固定边界夹具（2026-12-10 锚点）

本目录存放 UI 与交互提升的固定离线夹具，基于 `宣传片/v2/kit/demo_data.json` 构造，固定时间锚点为 `2026-12-10`（`1796875200000`），不混入 `v2/src/` 生产 defaults，不写入真实用户浏览器库。

## 夹具清单
- `ui-empty.json`：空态夹具（0 任务 / 0 选题 / 0 资源 / 0 好奇心 / 0 方向，仅保留 `zy-curation` 资源台与默认状态/字段配置）。
- `ui-boundary.json`：全边界夹具（固定 `2026-12-10` 今日三件事、跨月/跨年日历与 12-10 当日 8 任务 + 4 选题密排、4 套自定义任务状态、5 套自定义选题状态、四卡自定义字段、4 层策展深树、超长中英文标题、图片/PDF/HTML/失败附件元信息、完整与降级 AI 洞察卡）。
- `ui-companion.json`：离线模拟错误与云同步三向冲突伴随状态（显式标记 `offlineSimulated: true`，不冒充真实云/AI 服务成功）。

## 本地实拍用法
```bash
cd /Users/beantan/Downloads/zhiyuan0904/v2
node scripts/theme-audit.cjs --data=scripts/fixtures/ui-empty.json --freeze-at=2026-12-10 --tag=UI-B0-empty
node scripts/theme-audit.cjs --data=scripts/fixtures/ui-boundary.json --freeze-at=2026-12-10 --tag=UI-B0-boundary
```
