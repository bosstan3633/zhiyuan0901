#!/usr/bin/env bash
# 宣传片 v2 渲染 + 自动验收
#
# 用法：./render.sh <工程目录> [输出.mp4]
# 例：  ./render.sh 宣传片/v2/film 宣传片/v2/out/知源调度台_宣传片_1920x1080.mp4
#
# 依赖：hyperframes（npx）、ffmpeg/ffprobe
# 验收思路抄自 motion-engine/lib/render.mjs（MIT）：
#   渲染后用 ffprobe 反向读回分辨率与时长，偏差 > 0.12s 直接失败。
#   「构建通过 ≠ 功能可用」，所以必须回读成片本身。
set -euo pipefail

PROJ="${1:?用法: render.sh <工程目录> [输出.mp4]}"
# 转绝对路径：脚本会 cd 进工程目录，相对路径会失效
PROJ="$(cd "$PROJ" && pwd)"
OUT="${2:-$PROJ/out.mp4}"
case "$OUT" in /*) ;; *) OUT="$(pwd)/$OUT" ;; esac
FPS="${FPS:-30}"
QUALITY="${QUALITY:-looks}"

cd "$PROJ"

echo "── 1/3 lint（静态检查：字体声明、时间轴契约、常见错误）"
npx --yes hyperframes@0.10.14 lint

echo "── 2/3 render（${FPS}fps，quality=${QUALITY}，workers=auto）"
npx --yes hyperframes@0.10.14 render -o "$OUT" -f "$FPS" -q "$QUALITY" --workers auto

echo "── 3/3 反向校验成片"
python3 - "$OUT" "$PROJ/index.html" "$FPS" <<'PY'
import json, re, subprocess, sys

out, index, FPS = sys.argv[1], sys.argv[2], sys.argv[3]
html = open(index, encoding="utf-8").read()

def probe(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,channels",
         "-of", "json", path], capture_output=True, text=True, check=True)
    return json.loads(r.stdout)

info = probe(out)
v = next(s for s in info["streams"] if s["codec_type"] == "video")
a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
dur = float(info["format"]["duration"])

# 契约值从 index.html 的 #root 读，不硬编码
m = re.search(r'data-duration="([\d.]+)"', html)
expect = float(m.group(1)) if m else None

fails = []
if (v["width"], v["height"]) != (1920, 1080):
    fails.append(f"分辨率 {v['width']}x{v['height']} ≠ 1920x1080")
if v["r_frame_rate"] != f"{FPS}/1":
    fails.append(f"帧率 {v['r_frame_rate']} ≠ {FPS}/1")
if expect is not None and abs(dur - expect) > 0.12:
    fails.append(f"时长 {dur:.3f}s 与契约 {expect}s 偏差 > 0.12s")
if a is None:
    fails.append("无音轨（配音未挂上）")
elif a.get("sample_rate") != "48000":
    fails.append(f"音频采样率 {a.get('sample_rate')} ≠ 48000")

print(f"  视频 {v['codec_name']} {v['width']}x{v['height']} {v['r_frame_rate']} {v['pix_fmt']}")
print(f"  音频 {a['codec_name']} {a['sample_rate']}Hz {a['channels']}ch" if a else "  音频 无")
print(f"  时长 {dur:.3f}s（契约 {expect}s）")

# 完整解码一遍，防止容器损坏
subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", out, "-f", "null", "-"],
               check=True, capture_output=True)
print("  完整解码 通过")

if fails:
    print("\n✗ 验收失败：")
    for f in fails:
        print("   -", f)
    sys.exit(1)
print("\n✓ 验收通过")
PY
