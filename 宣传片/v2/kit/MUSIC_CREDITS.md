# 宣传片 v2 · 配乐与音效素材来源

> 生成日期：2026-12-04
> 生成脚本：`宣传片/v2/kit/make_music.py`（可重跑）

## 结论：**全部原创程序合成，零第三方素材**

配乐与全部 6 个音效均由 `kit/make_music.py` 用 numpy / scipy 从零合成
（正弦 / 失谐锯齿 / 滤波噪声 / 卷积混响），**未使用任何第三方音频素材、未采样任何录音、未联网下载**。

因此：

- **无授权风险**，可自由分发、修改、重跑；
- **无署名义务**（仍建议片尾写「配乐：原创程序合成」以便溯源）；
- **完全可复现**：同一份 `kit/narration_plan.json` + 同一份脚本 = 同一条配乐。

## 文件清单

| 文件 | 说明 | 时长 | 来源 |
|---|---|---|---|
| `audio/music.wav` | 配乐（未 ducking） | 110.4s | 原创程序合成 |
| `audio/music_ducked.wav` | 配乐（已按旁白时间轴 sidechain ducking，**挂片用这个**） | 110.4s | 原创程序合成 |
| `audio/sfx_whoosh.wav` | 转场气流（立体声横移） | 0.90s | 原创程序合成 |
| `audio/sfx_tick.wav` | 卡片落位（木质点击） | 0.14s | 原创程序合成 |
| `audio/sfx_click.wav` | 轻点击 | 0.07s | 原创程序合成 |
| `audio/sfx_glow_rise.wav` | 光晕升起（正弦和弦渐强） | 1.10s | 原创程序合成 |
| `audio/sfx_settle.wav` | 尾帧落定（低频落点 + 泛音余韵） | 1.20s | 原创程序合成 |
| `audio/sfx_shimmer.wav` | 数据点亮（上行短音） | 0.80s | 原创程序合成 |

## 未使用 / 已排除

| 素材 | 为什么不用 |
|---|---|
| `宣传片/music/music_main.mp3`（28s，44.1kHz，-23.3 LUFS） | 时长不足（成片需 ≥110s），采样率不符 48kHz，且**来源与授权无法核实** |
| 联网 CC0 / royalty-free 曲库 | 未采用 —— 合成方案已达标且无授权风险。如后续改用外部素材，**必须**在本文件登记来源 URL + license |

## 依赖（工具，不是素材）

| 名称 | 版本 | license | 用途 |
|---|---|---|---|
| numpy | 2.5.5 | BSD-3-Clause | 合成与混音 |
| scipy | 1.18.1 | BSD-3-Clause | 滤波 / 卷积混响 / WAV 读写 |
| ffmpeg / ffprobe | 9.0.2 | LGPL/GPL | 响度实测、完整解码校验 |

## 设计依据

- **语气 Trustworthy**（`saas-motion-kit/tone-matrix.md`）：恒定 100 BPM / 4/4、even predictable beats、
  locked-off。全片 46 小节 = 110.4s，不做变速、不做 drop。
- **克制**：鼓组只到「软 kick + 极轻 hat + rim」，且只在 `build` / `resolve` 段进；
  `tension` / `turn` / `mirror` 三段**完全无鼓**。
- **镜子段留白**：`mirror` 段（36.0–50.4s）撤掉全部鼓，只留 pad + 极稀钢琴单音 —— 对应「不打分、不催办」。
- **不炸**：`resolve` 段最后 3 小节（103.2s 起）鼓全撤，靠和声上行 + 宽 pad 升起，收住。
- **旁白优先**：pad / 钢琴在 300Hz–3kHz 做 -3.5~-4.5dB 让位；
  `music_ducked.wav` 再按旁白时间轴做 -4.5dB sidechain ducking（attack 0.18s / release 0.9s）。

## 调音过程中修掉的两个实质问题（留档，避免回退）

1. **高频缺失**：第一版 1–3kHz 比 100–300Hz 低 31dB、3k 以上低 40dB，听感发闷，与 OPPO「通透」相悖。
   修法 = pad 截止频率 380–1880Hz → 650–4050Hz、钢琴低通 5.2k → 8.2k + presence 提亮、
   加 air 底噪层、总线 2.5kHz 高架 shelving +7.5dB。实测 high 段从 -62.6 → -40.1 dBFS（+22dB）。
2. **ducking 过深**：第一版 sidechain -7.5dB + 短 release，叠加中频让位后 `mirror` 段掉到 -32.6 dBFS，
   音乐近乎消失。修法 = 改 -4.5dB、attack 0.18s / release 0.9s，中频让位从 -6/-4 改 -4.5/-3.5。
   实测各段稳定在 -24 ~ -27 dBFS。
