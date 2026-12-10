# 品牌图标来源与许可

## 来源

全部 17 个品牌图标取自 **`@lobehub/icons-static-svg` 1.107.0**

- 仓库：https://github.com/lobehub/lobe-icons
- 站点：https://lobehub.com/zh/icons
- npm：`npm i @lobehub/icons-static-svg@1.107.0`
- 许可：**MIT**（`package.json` 的 `license` 字段 + 仓库 LICENSE）
- 版权：Copyright © 2023 LobeHub

## 用到的 17 个文件

| 序号 | 文件 | 品牌 | 领域 |
|---|---|---|---|
| 1 | `openai.svg` | ChatGPT | 对话 |
| 2 | `claude-color.svg` | Claude | 对话 |
| 3 | `gemini-color.svg` | Gemini | 多模态 |
| 4 | `deepseek-color.svg` | DeepSeek | 推理 |
| 5 | `doubao-color.svg` | 豆包 | 对话 |
| 6 | `kimi-color.svg` | Kimi | 长文本 |
| 7 | `qwen-color.svg` | 通义千问 | 对话 |
| 8 | `zhipu-color.svg` | 智谱 | 对话 |
| 9 | `wenxin-color.svg` | 文心一言 | 对话 |
| 10 | `yuanbao-color.svg` | 腾讯元宝 | 对话 |
| 11 | `minimax-color.svg` | MiniMax | 语音 / 视频 |
| 12 | `copilot-color.svg` | Copilot | 编程 |
| 13 | `cursor.svg` | Cursor | 编程 |
| 14 | `github.svg` | GitHub | 协作 |
| 15 | `notion.svg` | Notion | 笔记 |
| 16 | `obsidian-color.svg` | Obsidian | 笔记 |
| 17 | `figma-color.svg` | Figma | 设计 |

## 改动说明

**未修改任何图标文件** —— 17 个 SVG 原样复制，字节数与 npm 包一致。

运行时由 `film/brands.js` 做三件事（都不改文件本身）：

1. 把 `<svg height="1em" viewBox="0 0 24 24">` 的外层换成 48×48 内联 `<svg>`，让图标能按像素尺寸渲染；
2. 彩色版（`-color`）保留原始品牌色；
3. 单色版（`fill="currentColor"`）落到墨色 `--text-2`，避免被染成知源蓝而误读成自家图标。

## 商标声明

各品牌图标为其各自所有者的商标，此处仅用于**指代这些工具本身**
（宣传片语境下的「你的工具栏里已经有十七个工具了」）。
不代表这些品牌与知源调度台存在合作、授权或背书关系。

## 第 18 个

第 18 个槽位用**知源自己的 logo**（`film/assets/icon128.png`，取自 `v2/public/icons/icon128.png`）。
