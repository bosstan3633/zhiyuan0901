# 宣传片 v2 · 可复用开源项目与 skill 调研结论

> 调研日期 2026-12-04 · 所有 license / star / 版本均为当日联网核实
> 配套：`宣传片/v2/kit/`（已落地的可复用资产）、`docs/宣传片文案三套框架_20261204.md`

## 一、结论一句话

**渲染引擎用 HyperFrames（Apache-2.0，已装已实测）；审美约束抄 `saas-motion-kit` + `video-shotcraft` + `motion-video` 的方法论（纯 Markdown，零依赖）；`motion-engine` 只抄混音与验收思路，不引运行时。**

理由：最难的两环（时间轴逐帧 seek、CDP 截图）HyperFrames 已解决且实测跑通；
而纸墨白 6 个令牌必须零偏差，任何自带主题系统的框架都会冲突 —— 所以主题自己写，方法论照抄。

## 二、已安装 / 已实测

| 项目 | license | 版本 | 状态 |
|---|---|---|---|
| `heygen-com/hyperframes` | Apache-2.0 | 0.10.14 | 已装 `/tmp/zy-hf`，实测渲染通过 |
| `zh-CN-YunyangNeural`（edge-tts） | — | 7.4.2 | 联网可用，`--write-subtitles` 拿逐句时间戳 |
| `oguzhankayan/motion-engine` | MIT | main | 已 clone `/tmp/zy-oss`，抄思路 |
| `tugrawork-creator/saas-motion-kit` | MIT | main | 已 clone `/tmp/zy-oss`，抄方法论 |

### HyperFrames 实测数据（本机，1920×1080）

- 4s 片（120 帧）渲染 **8.4s**；6s 片含音频 **10.0s**；4 workers 并行 + 静态帧去重（复用 53–57%）
- 输出精确：H.264 / 1920×1080 / 30fps / yuv420p / bt709 / AAC 48kHz 立体声
- 纸墨白 `#F7F6F1` 与知源蓝 `#0B668F` 抽帧确认零偏差，中文字体无豆腐块
- 外部 edge-tts mp3 直接 `<audio id="mix" src data-start data-duration data-track-index data-volume>` 即可，自动混音
- 自带 `lint` / `check` / `snapshot` / `audio` / `beats` / `measure` —— 补齐了「自动验收」这一环
- 帧率 `--fps 30`；质量 `--quality looks`（CRF 16）；并行 `--workers auto`

### 本机 skill 现状（重要）

附件 `html-application-landscape.html` P1 点名的 4 个 skill **本机全部已有**，
其中 2 个藏在 `magpie-skills/.skills/`（指向 `~/.config/magpie/library/skills/` 的符号链接），
目录名与实际 `name:` 不符，靠 `magpie-skills/SKILL.md` 路由发现：

| 目录 | 实际 name | 用途 | 本次复用 |
|---|---|---|---|
| `.skills/hyperframes/` | **`motion-video`** | HTML+GSAP 动效视频流水线 | 抄 `composition-contract.md` 确定性规则 |
| `.skills/remotion-promo/` | **`video-shotcraft`** | 125 张镜头配方卡 + 审美准则 | 抄 `aesthetic-rules.md` 的 R3/R4/Q1/Q11 |
| `stix` / `toonflow` | 同名 | 火柴人 / 漫画风格 | 不采用（风格与纸墨白克制相反） |

## 三、复用清单（按性价比排序）

### 1. `motion-video` → `composition-contract.md`（MIT）· 确定性规则

- 所有时间来自注入的 `window.TIMING`；**禁 `Date` / `requestAnimationFrame` / CSS animation / transition**，只用时间轴 tween
- 随机只用 seeded `rng(seed)`；**首帧前同步建完所有 DOM**（播放期不创建节点）
- 共享层 `fromTo` 必须 `immediateRender: false`，否则首个 tween 起始态泄漏到 t=0
- **词级锚点 `W(sid, word, nth)`** —— 让动效对齐旁白具体词，重配音时画面自动跟走
- 血泪坑：**同屏 > 40 个带 `blur()` / `radial-gradient` / `clip-path` 的元素会产出黑帧**
- 重全屏层用 `visibility` 切换比 `opacity: 0` 便宜

### 2. `video-shotcraft` → `aesthetic-rules.md`（Apache-2.0）· 验收红线

- **R3 节奏宁慢勿快**：主体动作弧 ≥ 3s；交互演示按真人操作速度；预留 hold/rest 帧
  （判例：全片六次反馈全部指向「放慢」，从未有「太慢」）
- **R4 卡点不放大幅度**：全画面级节拍冲击（整画面 scale 泵/震屏/闪帧）**全片 ≤ 3 处**，相邻间隔 ≥ 16 拍
- **Q1 复刻既有页面必须真实截图**，不手搓仿真贴图（判例：手搓复刻版「一下午整体作废」）
  → 本项目按 Q1 走，与用户「演示数据自行截图」一致
- **Q2** 3D 透视下 UI 纹理按原生尺寸 rasterize 后缩小；文字发糊先查纹理分辨率链路
- **Q10** 文档类镜头 mock 要出版级：原生排版、文字铺满、完整版式入镜
- **Q11 最低有效字高**：字幕 **≥ 56px**（1080p，推荐 60px 档），辅助文字 **≥ 32px**；按渲染帧实际像素量，不看 fontSize
  → 文字只有两态：「纹理」（截图里的装饰小字，必须明显虚化）或「要读」（达标字号 + 对比度）

### 3. `saas-motion-kit` → `creative/`（MIT）· 语气与转场

**语气选 `Trustworthy`**（`tone-matrix.md`）：
`power2.out` / even predictable beats / locked-off → precise moves / 品牌主色主导 + 中性灰 / 清晰无衬线 + 数字用 mono

**错配警告当验收红线**：

- Calm / premium 下 > 1.5 切/秒，或用 `back` / `elastic` 缓动
- Trustworthy 下用 glitch / distortion 转场
- 任何语气下单镜头 **> 2 个强调色**

**语气可全片变一次**：痛点 urgent → 揭示 bold → 证明 trustworthy → 收尾 warm。
同一语气连续 > 45s 要自问是否有意为之。

**转场从 `transition-atlas.md` 的 24 个里只选 5 个**（其余 19 个是 bold/urgent/playful 系，不适用）：

| 转场 | 能量 | 用途 | 忌 |
|---|---|---|---|
| **T06 Type Carry** | ●○○ | 下一幕证明标题里的某个词 ——「第十八个」变成产品名的天然桥 | 词义必须一致；不连续用两次 |
| **T08 Line-to-Horizon** | ●○○ | 从数据到意义，一条干净横线变地平线，适合「成效」段收束 | 需要单一干净线条；不用于片尾 |
| **T01 Match Cut: Shape** | ●○○ | 把问题重新框定为答案 | 位置/尺寸必须锁同一中心；**全片仅一次** |
| **T20 Glass Refraction Wipe** | ●○○ | before/after told with restraint | `backdrop-filter` 重，窗格要窄、位移要短 |
| **T11 Dolly-Out Reveal** | ●●○ | 从一个功能拉开到整个平台 | 其余格子必须是真实可读的产品界面 |

**主题参考**：`docs/themes/data/053-editorial-data.json` —— 暖纸底 `#F7F6F2` + 12 栏 1.5px@7% 发丝线网格
+ 巨型 mono 数字 + 衬线标题 + **每帧单一强调色**。与本项目 `--bg #F7F6F1` / `--border rgba(45,39,27,.10)` 几乎同构。
（注意：`docs/themes/*.html` 那 101 个文件是**静态规格页，不可渲染** —— 实测无 gsap / 无 data-composition / 无 render()）

### 4. `motion-engine` → `lib/render.mjs`（MIT）· 混音与验收

HyperFrames 已自带混音与 `check`，故**只抄两条思路**：

- **渲染后反向校验**：ffprobe 读回 width/height/duration，偏差 > 0.12s 直接抛错
  （「构建通过 ≠ 功能可用」的自动化版本）
- **音频 cue 校验**：`cue.at` 必须在 `[0, duration)`、`gain` 必须有限 —— 防音画错位静默失败
- 混音链参考：`aresample=48000 → aformat=stereo → volume → adelay` + `amix=normalize=0` + `loudnorm=I=-14:TP=-1.5:LRA=11`
- `engine/runtime.js` 的 `riseIn` / `riseOut`（逐词升起 + 模糊）、`envelope()`、`sayac`、`yaz`（**按字符缩短 textContent 而非 opacity**，避免子像素闪烁）可作动效词汇参考

## 四、明确不采用

| 项目 | 原因 |
|---|---|
| **Remotion** | 要 React + bundler；5.0 license 将变；HyperFrames 已覆盖且无需 React |
| **GSAP 独立用** | 不注册为 WAAPI Animation，`document.getAnimations()` 拿不到 —— 但 HyperFrames 内部用 `tl.seek()` 桥接，故框架内可用 |
| **`ai/easings.net`** | **GPL-3.0**，不能抄源码 / CSS 片段（缓动数学公式本身不受版权保护，手写 `cubic-bezier()` 即可） |
| **Reveal.js / Slidev / impress.js** | 翻页模型，无连续可 seek 时间轴 |
| **白板系 4 个 / toonflow / stix** | 手绘 / 火柴人 / 漫画风格，与「纸墨白 + 克制」相反 |
| **generative-media / seedance2** | AI 生图生视频，与「实机截图展示」根本冲突 |
| **`product-launch-video-skill` Rule 2** | 「不要贴截图」与 Q1 冲突 —— **听 Q1**（用户已明确要重拍实机截图） |
| **HyperFrames 的 `multix` 音频链路** | 走 Gemini TTS / ElevenLabs，与已定的 edge-tts 冲突 |

## 五、待拍板

1. **截图 vs 手搓 UI 路线**：Q1 说「复刻既有页面必须真实截图」，`product-launch-video-skill` Rule 2 说「不要贴截图，截图像幻灯片」。
   建议听 Q1（用户已明确要重拍实机截图）—— 但截图需做成「元素级抠图 + 坐标 json」用于分层动效，而非整图贴片。
2. **配乐**：现有 `宣传片/music/music_main.mp3` 仅 28s，新片 ≤120s 需更长配乐。
3. **字体**：本机无 PingFang，实测回落 `Hiragino Sans GB`；HyperFrames lint 会警告 `font_face_local_only`（仅本机渲染有效）。
