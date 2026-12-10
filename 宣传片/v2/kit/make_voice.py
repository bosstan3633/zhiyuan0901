#!/usr/bin/env python3
"""
逐句合成旁白 + 产出时间戳，供 HTML 动效按词级锚点对齐。

用法：
    python3 make_voice.py <script.json> <out_dir>

script.json 形如：
    {"voice": "zh-CN-YunyangNeural", "rate": "-8%", "pitch": "-2Hz",
     "lines": [{"id": "b1", "text": "你的工具栏里，已经有十七个工具了。"}]}

产出：
    <out_dir>/<id>.mp3      逐句音频
    <out_dir>/<id>.vtt      逐句内部词/短句时间戳（edge-tts --write-subtitles）
    <out_dir>/voice_manifest.json   每句时长 + 全文时间轴（按 pause 累加）

依赖：edge-tts（联网）。本机位置 /tmp/zy-video-venv/bin/edge-tts
"""
import json
import os
import subprocess
import sys

EDGE_TTS = os.environ.get("EDGE_TTS", "/tmp/zy-video-venv/bin/edge-tts")


def probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    return float(out)


def parse_vtt(path):
    """edge-tts 的 --write-subtitles 实际产出 SRT 格式（序号 + 逗号时间戳）。"""
    cues = []
    if not os.path.exists(path):
        return cues

    def to_sec(ts):
        ts = ts.strip().replace(",", ".")
        h, m, s = ts.split(":")
        return int(h) * 3600 + int(m) * 60 + float(s)

    block = []
    for raw in open(path, encoding="utf-8").read().splitlines() + [""]:
        if raw.strip():
            block.append(raw.strip())
            continue
        if len(block) >= 3 and "-->" in block[1]:
            a, b = block[1].split("-->")
            cues.append({"start": to_sec(a), "end": to_sec(b),
                         "text": " ".join(block[2:])})
        block = []
    return cues


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    script_path, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    script = json.load(open(script_path, encoding="utf-8"))
    voice = script.get("voice", "zh-CN-YunyangNeural")
    rate = script.get("rate", "-8%")
    pitch = script.get("pitch", "-2Hz")
    pause = float(script.get("pause", 0.45))  # 句间停顿（秒）

    manifest = {"voice": voice, "rate": rate, "pitch": pitch,
                "pause": pause, "lines": []}
    cursor = 0.0

    for line in script["lines"]:
        lid, text = line["id"], line["text"]
        mp3 = os.path.join(out_dir, f"{lid}.mp3")
        vtt = os.path.join(out_dir, f"{lid}.vtt")

        cmd = [EDGE_TTS, "--voice", voice, f"--rate={rate}", f"--pitch={pitch}",
               "--text", text, "--write-media", mp3, "--write-subtitles", vtt]
        subprocess.run(cmd, check=True)

        dur = probe_duration(mp3)
        cues = parse_vtt(vtt)
        manifest["lines"].append({
            "id": lid,
            "text": text,
            "file": os.path.basename(mp3),
            "duration": round(dur, 3),
            "start": round(cursor, 3),
            "end": round(cursor + dur, 3),
            # 句内时间戳已换算到全片时间轴，动效可直接按词对齐
            "cues": [{"start": round(cursor + c["start"], 3),
                      "end": round(cursor + c["end"], 3),
                      "text": c["text"]} for c in cues],
        })
        cursor += dur + pause
        print(f"  {lid:>6}  {dur:6.3f}s  {text}")

    manifest["total"] = round(cursor - pause, 3)
    out = os.path.join(out_dir, "voice_manifest.json")
    json.dump(manifest, open(out, "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print(f"\n总时长 {manifest['total']}s → {out}")
    if manifest["total"] > 120:
        print("⚠ 超过 120s 上限，需删句或提速")


if __name__ == "__main__":
    main()
