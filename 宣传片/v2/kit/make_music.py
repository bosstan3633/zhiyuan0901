#!/usr/bin/env python3
"""
知源调度台宣传片 · 原创程序合成配乐 + 音效

全部声音由本脚本用 numpy/scipy 合成，**零第三方素材、零授权风险**。
可重跑：改 kit/narration_plan.json 的段/句排布后重跑，配乐与 ducking 自动跟走。

用法：
    python3 kit/make_music.py [--plan kit/narration_plan.json] [--out audio]

产出：
    audio/music.wav            配乐（不含 ducking），48kHz 立体声
    audio/music_ducked.wav     已按旁白时间轴 sidechain ducking 的版本（可直接挂片）
    audio/sfx_*.wav            音效
    audio/audio_manifest.json  时长 / 采样率 / LUFS / 建议分镜节拍点

设计依据（为什么不这样做）：
  · 语气 Trustworthy（saas-motion-kit/tone-matrix.md）：even predictable beats、locked-off。
    ⇒ 100 BPM 恒定，4/4，每小节 2.4s，全片 46 小节 = 110.4s。不做变速、不做 drop。
  · 不做 EDM / 强鼓点：鼓组只到「软 kick + 极轻 hat + rim」，且只在 build 段进。
  · 不做史诗炸裂：resolve 段靠和声上行 + 宽 pad 升起，**不加**大鼓、不加铜管。
  · 留白：mirror 段撤掉全部鼓，只留 pad + 稀疏钢琴单音 —— 对应「不打分、不催办」。
  · 旁白优先：300Hz–3kHz 让位（pad 用低通、钢琴音符避开中频密集区），并做 ducking。
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000


# ── 工具 ────────────────────────────────────────────────────────────────
def midi_hz(m: float) -> float:
    return 440.0 * 2.0 ** ((m - 69.0) / 12.0)


def db(x: float) -> float:
    return 10.0 ** (x / 20.0)


def place(buf: np.ndarray, clip: np.ndarray, t: float, gain: float = 1.0,
          pan: float = 0.0) -> None:
    """把单声道/立体声 clip 混进立体声 buf。pan ∈ [-1,1]，等功率声像。"""
    i0 = int(round(t * SR))
    if i0 >= buf.shape[0] or i0 + len(clip) <= 0:
        return
    if i0 < 0:
        clip = clip[-i0:]
        i0 = 0
    n = min(len(clip), buf.shape[0] - i0)
    if n <= 0:
        return
    if clip.ndim == 1:
        ang = (pan + 1.0) * np.pi / 4.0
        buf[i0:i0 + n, 0] += clip[:n] * gain * np.cos(ang)
        buf[i0:i0 + n, 1] += clip[:n] * gain * np.sin(ang)
    else:
        buf[i0:i0 + n] += clip[:n] * gain


def env_adsr(n: int, a: float, d: float, s: float, r: float) -> np.ndarray:
    """n 采样点的 ADSR 包络；a/d/r 单位秒，s 为持续电平。"""
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    ns = max(0, n - na - nd - nr)
    parts = []
    if na > 0:
        parts.append(np.linspace(0.0, 1.0, na, endpoint=False))
    if nd > 0:
        parts.append(np.linspace(1.0, s, nd, endpoint=False))
    if ns > 0:
        parts.append(np.full(ns, s))
    if nr > 0:
        parts.append(np.linspace(s, 0.0, nr))
    e = np.concatenate(parts) if parts else np.zeros(0)
    if len(e) < n:
        e = np.pad(e, (0, n - len(e)))
    return e[:n]


def exp_decay(n: int, tau: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.exp(-t / max(tau, 1e-4))


def lowpass(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, fc / (SR / 2.0), btype="low", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def highpass(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, fc / (SR / 2.0), btype="high", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def bandpass(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, [lo / (SR / 2.0), hi / (SR / 2.0)],
                        btype="band", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def onepole_lp(x: np.ndarray, fc: float) -> np.ndarray:
    """一阶低通（就地风格），用于缓慢滤波扫动。"""
    a = np.exp(-2.0 * np.pi * fc / SR)
    return signal.lfilter([1.0 - a], [1.0, -a], x, axis=0)


def reverb(x: np.ndarray, decay: float = 2.2, mix: float = 0.28,
           predelay: float = 0.018, seed: int = 7) -> np.ndarray:
    """简易卷积混响：指数衰减噪声脉冲响应，立体声去相关。"""
    rng = np.random.default_rng(seed)
    n = int(decay * SR)
    t = np.arange(n) / SR
    out = np.zeros((x.shape[0] + n + int(predelay * SR), 2))
    pd = int(predelay * SR)
    for ch in range(2):
        ir = rng.standard_normal(n) * np.exp(-t / (decay / 6.9))
        ir = highpass(ir, 180.0)
        ir = lowpass(ir, 6200.0)
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        wet = signal.fftconvolve(x[:, ch], ir)[: x.shape[0] + n]
        out[pd:pd + len(wet), ch] += wet
    dry = np.zeros_like(out)
    dry[: x.shape[0]] = x
    return dry * (1.0 - mix * 0.35) + out * mix


# ── 乐器 ────────────────────────────────────────────────────────────────
def pad_note(m: float, dur: float, bright: float = 0.5,
             detune: float = 0.09, seed: int = 0) -> np.ndarray:
    """暖 pad：3 个失谐锯齿 + 慢起音 + 低通。bright 0..1 控制截止频率。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_hz(m)
    rng = np.random.default_rng(seed + int(m * 10))
    out = np.zeros(n)
    for k, cents in enumerate((-detune, 0.0, detune)):
        ff = f * 2.0 ** (cents / 12.0)
        ph = rng.uniform(0, 1.0)
        saw = 2.0 * ((t * ff + ph) % 1.0) - 1.0
        # 加一点正弦基音做厚底
        out += saw * 0.55 + np.sin(2 * np.pi * ff * t) * 0.45
    out /= 3.0
    # 截止频率给足：太低会发闷，与「通透」相悖
    fc = 650.0 + bright * 3400.0
    out = lowpass(out, fc, order=2)
    e = env_adsr(n, a=min(1.1, dur * 0.35), d=0.3, s=0.82,
                 r=min(1.6, dur * 0.45))
    return out * e


def piano_note(m: float, dur: float = 2.6, vel: float = 1.0) -> np.ndarray:
    """柔和钢琴感：非谐泛音 + 快衰减 + 轻击瞬态。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_hz(m)
    out = np.zeros(n)
    for k, amp in enumerate((1.0, 0.42, 0.18, 0.09, 0.04), start=1):
        # 非谐性：泛音略高于整数倍
        fk = f * k * (1.0 + 0.00045 * k * k)
        if fk > SR * 0.45:
            break
        out += amp * np.sin(2 * np.pi * fk * t) * np.exp(-t / (1.5 / k ** 0.7))
    # 击弦瞬态（很短的噪声）
    nt = int(0.012 * SR)
    rng = np.random.default_rng(int(m * 31))
    out[:nt] += rng.standard_normal(nt) * 0.12 * np.linspace(1, 0, nt)
    # 高频泛音衰减更快，但保留 6–8k 的「空气」
    out = lowpass(out, 8200.0, order=2)
    # presence：2–5kHz 提一点，避免被 pad 盖住后发闷
    out += 0.22 * bandpass(out, 2000.0, 5000.0)
    e = env_adsr(n, a=0.004, d=0.25, s=0.55, r=min(1.2, dur * 0.5))
    return out * e * vel


def pluck_note(m: float, dur: float = 0.9, vel: float = 1.0) -> np.ndarray:
    """轻拨弦（marimba 感）：基音 + 4 倍泛音，快衰减。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_hz(m)
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.32)
    out += 0.28 * np.sin(2 * np.pi * f * 4.0 * t) * np.exp(-t / 0.07)
    out += 0.12 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t / 0.03)
    return out * env_adsr(n, 0.002, 0.05, 0.9, 0.1) * vel


def sub_bass(m: float, dur: float) -> np.ndarray:
    """纯正弦低音（留出中频给旁白），慢起慢收。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_hz(m)
    out = np.sin(2 * np.pi * f * t)
    out += 0.18 * np.sin(2 * np.pi * f * 2.0 * t)
    e = env_adsr(n, a=0.05, d=0.2, s=0.85, r=min(0.5, dur * 0.3))
    return out * e


def kick(vel: float = 1.0) -> np.ndarray:
    """软 kick：正弦下扫，无 click，不炸。"""
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    f = 46.0 + 62.0 * np.exp(-t / 0.028)
    ph = 2 * np.pi * np.cumsum(f) / SR
    out = np.sin(ph) * np.exp(-t / 0.11)
    return lowpass(out, 220.0) * vel


def hat(vel: float = 1.0, seed: int = 3) -> np.ndarray:
    """极轻 hat：高通噪声，25ms。"""
    n = int(0.075 * SR)
    rng = np.random.default_rng(seed)
    out = highpass(rng.standard_normal(n), 6000.0) * exp_decay(n, 0.016)
    return out * vel


def air_bed(dur: float, seed: int = 9) -> np.ndarray:
    """空气感底噪：带通噪声 + 慢速起伏，给整体加「通透」的高频层。"""
    n = int(dur * SR)
    rng = np.random.default_rng(seed)
    out = bandpass(rng.standard_normal(n), 4500.0, 11000.0)
    t = np.arange(n) / SR
    # 慢速 LFO，幅度 ±40%
    lfo = 0.6 + 0.4 * np.sin(2 * np.pi * 0.11 * t + rng.uniform(0, 6.28))
    return out * lfo


def rim(vel: float = 1.0) -> np.ndarray:
    """rim / 边击：短促带通噪声 + 一点音高。"""
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(11)
    out = bandpass(rng.standard_normal(n), 1400.0, 3600.0) * exp_decay(n, 0.018)
    out += 0.35 * np.sin(2 * np.pi * 820.0 * t) * exp_decay(n, 0.02)
    return out * vel


def riser(dur: float, seed: int = 5) -> np.ndarray:
    """上升气流：带通噪声，中心频率上扫，音量渐强后收。"""
    n = int(dur * SR)
    rng = np.random.default_rng(seed)
    noise = rng.standard_normal(n)
    t = np.linspace(0, 1, n)
    # 分块时变带通
    out = np.zeros(n)
    blocks = 24
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for b in range(blocks):
        a, c = edges[b], edges[b + 1]
        fc = 500.0 * (2.0 ** (2.6 * (b + 0.5) / blocks))
        seg = bandpass(noise[a:c], fc * 0.7, min(fc * 1.5, SR * 0.45))
        out[a:c] = seg
    e = (t ** 2.2) * np.clip((1.0 - t) / 0.12, 0, 1)
    return out * e


# ── 音效 ────────────────────────────────────────────────────────────────
def sfx_whoosh(dur: float = 0.9) -> np.ndarray:
    """转场 whoosh：带通噪声扫频，立体声横移。"""
    n = int(dur * SR)
    rng = np.random.default_rng(21)
    noise = rng.standard_normal(n)
    t = np.linspace(0, 1, n)
    out = np.zeros(n)
    blocks = 28
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for b in range(blocks):
        a, c = edges[b], edges[b + 1]
        u = (b + 0.5) / blocks
        fc = 350.0 * (2.0 ** (2.4 * np.sin(np.pi * u)))
        out[a:c] = bandpass(noise[a:c], fc * 0.6, min(fc * 1.7, SR * 0.45))
    e = np.sin(np.pi * t) ** 1.6
    mono = out * e
    pan = np.linspace(-0.65, 0.65, n)
    ang = (pan + 1.0) * np.pi / 4.0
    return np.stack([mono * np.cos(ang), mono * np.sin(ang)], axis=1)


def sfx_tick(pitch: float = 1320.0) -> np.ndarray:
    """卡片落位 tick：短促木质点击。"""
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * pitch * t) * np.exp(-t / 0.012)
    out += 0.5 * np.sin(2 * np.pi * pitch * 2.76 * t) * np.exp(-t / 0.006)
    rng = np.random.default_rng(31)
    out += 0.25 * highpass(rng.standard_normal(n), 3000.0) * exp_decay(n, 0.004)
    return out * env_adsr(n, 0.0005, 0.02, 0.4, 0.05)


def sfx_click() -> np.ndarray:
    """点击：比 tick 更轻更干。"""
    n = int(0.07 * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * 2100.0 * t) * np.exp(-t / 0.005)
    rng = np.random.default_rng(41)
    out += 0.4 * bandpass(rng.standard_normal(n), 2000.0, 6000.0) * exp_decay(n, 0.003)
    return out * env_adsr(n, 0.0004, 0.01, 0.3, 0.02)


def sfx_glow_rise(dur: float = 1.1) -> np.ndarray:
    """光晕升起：正弦和弦渐强 + 空气感，克制不炸。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for m, a in ((57, 0.5), (64, 0.42), (69, 0.36), (76, 0.22)):
        f = midi_hz(m)
        out += a * np.sin(2 * np.pi * f * t + 0.6 * np.sin(2 * np.pi * 5.0 * t))
    u = np.linspace(0, 1, n)
    e = (u ** 1.8) * np.clip((1.0 - u) / 0.3, 0, 1)
    out = lowpass(out * e, 4200.0)
    rng = np.random.default_rng(51)
    air = bandpass(rng.standard_normal(n), 3000.0, 9000.0) * e * 0.05
    return out + air


def sfx_settle(dur: float = 1.2) -> np.ndarray:
    """尾帧落定：低频落点 + 一点泛音余韵。"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 52.0 + 40.0 * np.exp(-t / 0.04)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.28)
    over = np.zeros(n)
    for m, a in ((64, 0.3), (71, 0.22), (76, 0.16)):
        over += a * np.sin(2 * np.pi * midi_hz(m) * t) * np.exp(-t / 0.55)
    out = lowpass(body, 260.0) * 0.9 + lowpass(over, 3800.0) * 0.5
    return out * env_adsr(n, 0.002, 0.1, 0.8, 0.4)


def sfx_shimmer(dur: float = 0.8) -> np.ndarray:
    """数据点亮：几个上行短音，像素感但不卡通。"""
    n = int(dur * SR)
    out = np.zeros(n)
    notes = (72, 76, 79, 84)
    for i, m in enumerate(notes):
        c = pluck_note(m, 0.45, 0.55)
        i0 = int(i * 0.07 * SR)
        m_len = min(len(c), n - i0)
        if m_len > 0:
            out[i0:i0 + m_len] += c[:m_len]
    return out


# ── 和声 ────────────────────────────────────────────────────────────────
# 调性：A 小调 / C 大调（Dorian 色彩）。克制、开放、不甜腻。
# tension：Am(add9) → Fmaj7 → Am → Fmaj7 → Dm9 → Am … 悬而未决
# turn：   C → G/B → Am7 → Fmaj7 → C/E → Fmaj9 … 打开
# mirror： Am9 → Fmaj7 → Cmaj7/E → Fmaj7 … 静
# build：  C → G → Am7 → Fmaj7 → C/E → F → G … 稳定推进
# resolve：C → G/B → Am7 → Fmaj7 → Fmaj9 → Gsus → C(add9) … 升起收住
PROG = {
    "tension": ["Am9", "Fmaj7", "Am9", "Fmaj7", "Dm9", "Am9", "Fmaj7", "Esus4", "Am9"],
    "turn":    ["C", "G/B", "Am7", "Fmaj7", "C/E", "Fmaj9"],
    "mirror":  ["Am9", "Fmaj7", "Cmaj7/E", "Fmaj7", "Am9", "Fmaj9"],
    "build":   ["C", "G", "Am7", "Fmaj7", "C/E", "F", "G", "Am7", "Fmaj7", "C/E", "F", "G", "Am7", "Fmaj7", "Gsus4"],
    "resolve": ["C", "G/B", "Am7", "Fmaj7", "Fmaj9", "Gsus4", "Cadd9", "Cadd9", "Cadd9", "Cadd9"],
}

CHORD = {
    "Am9":    (45, [57, 60, 64, 71]),
    "Fmaj7":  (41, [57, 60, 64, 65]),
    "Dm9":    (38, [57, 60, 64, 65]),
    "Esus4":  (40, [57, 59, 64, 69]),
    "C":      (48, [60, 64, 67, 72]),
    "G/B":    (47, [59, 62, 67, 71]),
    "Am7":    (45, [57, 60, 64, 67]),
    "C/E":    (40, [60, 64, 67, 72]),
    "Fmaj9":  (41, [57, 60, 64, 67]),
    "Cmaj7/E": (40, [59, 64, 67, 72]),
    "G":      (43, [59, 62, 67, 71]),
    "F":      (41, [57, 60, 65, 69]),
    "Gsus4":  (43, [60, 62, 67, 71]),
    "Cadd9":  (48, [60, 62, 64, 67]),
}


def section_of(t: float, sections: list[dict]) -> dict:
    for s in sections:
        if s["start"] <= t < s["end"]:
            return s
    return sections[-1]


# ── 配乐主合成 ──────────────────────────────────────────────────────────
def build_music(plan: dict) -> np.ndarray:
    total = float(plan["total"])
    bpm = float(plan["bpm"])
    bar = 60.0 / bpm * 4.0          # 2.4s @100bpm
    beat = bar / 4.0
    sections = plan["sections"]
    n_total = int(total * SR) + int(4.0 * SR)   # 尾部留混响余量

    pad_bus = np.zeros((n_total, 2))
    keys_bus = np.zeros((n_total, 2))
    bass_bus = np.zeros((n_total, 2))
    drum_bus = np.zeros((n_total, 2))
    fx_bus = np.zeros((n_total, 2))

    # ── 逐小节铺和声 ────────────────────────────────────────────────
    for sec in sections:
        prog = PROG[sec["id"]]
        for b in range(sec["bars"]):
            bar_idx = sec["bar0"] + b
            t0 = bar_idx * bar
            name = prog[b % len(prog)]
            root, voicing = CHORD[name]
            sec_id = sec["id"]

            # 各段的「编配密度」：这是情绪曲线的主要旋钮
            pad_gain = {"tension": 0.62, "turn": 0.85, "mirror": 0.6,
                        "build": 0.8, "resolve": 0.95}[sec_id]
            bright = {"tension": 0.22, "turn": 0.55, "mirror": 0.30,
                      "build": 0.6, "resolve": 0.85}[sec_id]
            # tension 段 pad 做缓慢开合，制造「不安但不焦虑」
            if sec_id == "tension":
                bright += 0.12 * np.sin(2 * np.pi * b / 4.5)

            # pad：每个和弦音一条，跨小节轻微交叠
            for i, m in enumerate(voicing):
                clip = pad_note(m, bar + 0.9, bright=bright, seed=bar_idx * 7 + i)
                pan = (-0.5, 0.5, -0.25, 0.25)[i % 4]
                place(pad_bus, clip, t0, gain=pad_gain * 0.16, pan=pan)

            # 低音：tension 段只在第 1、3 拍点一下（留白），其余段持续
            if sec_id == "tension":
                for bt in (0, 2):
                    place(bass_bus, sub_bass(root, beat * 1.6), t0 + bt * beat,
                          gain=0.30)
            elif sec_id == "mirror":
                place(bass_bus, sub_bass(root, bar * 0.92), t0, gain=0.26)
            else:
                place(bass_bus, sub_bass(root, bar * 0.96), t0, gain=0.34)
                if sec_id in ("build", "resolve"):
                    place(bass_bus, sub_bass(root + 12, beat * 0.9), t0 + 2 * beat,
                          gain=0.12)

            # 钢琴：tension 稀疏单音，mirror 更稀，build 有分解和弦，resolve 走高
            if sec_id == "tension":
                pat = [(0, voicing[1]), (2, voicing[2])] if b % 2 == 0 else [(1, voicing[3])]
            elif sec_id == "turn":
                pat = [(0, voicing[0]), (1, voicing[2]), (2, voicing[3]), (3, voicing[1])]
            elif sec_id == "mirror":
                pat = [(0, voicing[0])] if b % 2 == 0 else [(2, voicing[2])]
            elif sec_id == "build":
                pat = [(0, voicing[0]), (0.5, voicing[1]), (1, voicing[2]),
                       (1.5, voicing[3]), (2, voicing[2]), (2.5, voicing[1]),
                       (3, voicing[2]), (3.5, voicing[3])]
            else:  # resolve
                pat = [(0, voicing[0]), (0.5, voicing[1]), (1, voicing[2]),
                       (1.5, voicing[3]), (2, voicing[0] + 12), (3, voicing[2] + 12)]

            for pi, (bpos, m) in enumerate(pat):
                vel = 0.55 if sec_id in ("tension", "mirror") else 0.72
                if sec_id == "resolve" and bpos >= 2:
                    vel = 0.85
                clip = piano_note(m, dur=2.2 if sec_id != "resolve" else 3.0, vel=vel)
                pan = 0.0 if sec_id in ("mirror",) else (-0.3 if pi % 2 == 0 else 0.3)
                place(keys_bus, clip, t0 + bpos * beat, gain=0.20, pan=pan)

            # 拨弦点缀：只给 build / resolve（推进感），不抢旁白
            if sec_id in ("build", "resolve") and b % 2 == 1:
                for pi, bpos in enumerate((1.5, 2.5, 3.5)):
                    m = voicing[(pi + 1) % len(voicing)] + 12
                    place(keys_bus, pluck_note(m, 0.7, 0.5),
                          t0 + bpos * beat, gain=0.085, pan=0.45 if pi % 2 else -0.45)

            # 鼓：只在 build / resolve 进；tension / turn / mirror 一律没有
            if sec_id == "build":
                for bt in (0, 2):
                    place(drum_bus, kick(0.9), t0 + bt * beat, gain=0.30)
                for bt in (1, 3):
                    place(drum_bus, rim(0.8), t0 + bt * beat, gain=0.11, pan=0.2)
                for bt8 in range(8):
                    v = 0.5 if bt8 % 2 == 0 else 0.32
                    place(drum_bus, hat(v, seed=bar_idx * 13 + bt8),
                          t0 + bt8 * beat / 2.0, gain=0.055, pan=-0.25)
            elif sec_id == "resolve":
                # 收尾：鼓更轻，最后 3 小节全撤（收住，不炸）
                if b < sec["bars"] - 3:
                    place(drum_bus, kick(0.8), t0, gain=0.26)
                    place(drum_bus, kick(0.7), t0 + 2 * beat, gain=0.22)
                    place(drum_bus, rim(0.7), t0 + 3 * beat, gain=0.09, pan=0.2)
                    for bt8 in range(8):
                        place(drum_bus, hat(0.4 if bt8 % 2 else 0.5, seed=b * 17 + bt8),
                              t0 + bt8 * beat / 2.0, gain=0.045, pan=-0.25)

    # ── 段落转场 FX ─────────────────────────────────────────────────
    trans = [(s["start"], s["id"]) for s in sections[1:]]
    for i, (t, sid) in enumerate(trans):
        if sid in ("turn", "resolve"):
            # 进入「打开」和「收尾」时给一段上升气流
            d = 1.8 if sid == "turn" else 2.4
            place(fx_bus, riser(d, seed=60 + i), t - d * 0.82, gain=0.11)
        else:
            # 进入镜子段：一个很轻的下行「吸一口气」
            d = 1.4
            place(fx_bus, riser(d, seed=60 + i)[::-1].copy(), t - d * 0.9, gain=0.06)

    # ── 混音 ────────────────────────────────────────────────────────
    # 旁白优先：pad 与 keys 在 300Hz–3kHz 做一个温和的「让位」凹陷。
    # 深度给到 -4.5dB 就够 —— 第一版 -6dB 叠加 sidechain 后音乐近乎消失（实测 mirror 段 -32.6 dBFS）。
    def duck_mid(x: np.ndarray, depth_db: float = -4.5) -> np.ndarray:
        mid = bandpass(x, 300.0, 3000.0)
        return x + mid * (db(depth_db) - 1.0)

    pad_bus = duck_mid(pad_bus, -4.5)
    keys_bus = duck_mid(keys_bus, -3.5)

    pad_bus = reverb(pad_bus, decay=3.0, mix=0.34, seed=101)
    keys_bus = reverb(keys_bus, decay=2.4, mix=0.26, seed=102)
    drum_bus = reverb(drum_bus, decay=0.7, mix=0.10, seed=103)
    fx_bus = reverb(fx_bus, decay=2.0, mix=0.30, seed=104)

    # 空气层：高频底噪，给整体加「通透」感（不参与中频让位）
    air = np.stack([air_bed(total, seed=91), air_bed(total, seed=92)], axis=1)

    # 各总线混响尾巴长度不同（decay 不同）→ 先对齐到同一长度再相加
    n_keep = int(total * SR)
    buses = [pad_bus, keys_bus, bass_bus, drum_bus, fx_bus, air[:n_keep] * 0.05]
    mix = np.zeros((n_keep, 2))
    for b in buses:
        m = min(b.shape[0], n_keep)
        mix[:m] += b[:m]

    # 高频提亮：实测第一版 1–3kHz 比 100–300Hz 低 31dB、3k 以上低 40dB，
    # 听感会发闷，与 OPPO「通透」相悖。这里用高架 shelving 补回高频，不动低频。
    hi = highpass(mix, 2500.0, order=2)
    mix = mix + hi * (db(7.5) - 1.0)

    # 高通掉次声，低通掉极高频（通透但不刺）
    mix = highpass(mix, 28.0)
    mix = lowpass(mix, 15500.0)

    # 全片淡入淡出
    n = mix.shape[0]
    fi = int(1.2 * SR)
    fo = int(3.6 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None] ** 1.5
    mix[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.8
    return mix


# ── sidechain ducking ───────────────────────────────────────────────────
def duck_by_narration(music: np.ndarray, plan: dict,
                      depth_db: float = -4.5,
                      attack: float = 0.18,
                      release: float = 0.9) -> np.ndarray:
    """按旁白时间轴做增益自动化：句前 attack 压下，句后 release 抬起。

    深度刻意保守（-4.5dB）：旁白是主角，但音乐必须一直在场。
    第一版用 -7.5dB + 短 release，实测 mirror 段掉到 -32.6 dBFS、音乐近乎消失 —— 已调浅。
    """
    n = music.shape[0]
    target = np.ones(n)
    g = db(depth_db)
    for line in plan["lines"]:
        a = max(0, int((line["start"] - attack) * SR))
        b = min(n, int((line["end"] + release) * SR))
        target[a:b] = g
    # 平滑：先低通再取瞬时包络，避免爆音
    smooth = onepole_lp(target, 6.0)
    return music * smooth[:, None]


# ── 响度测量 ────────────────────────────────────────────────────────────
def measure(path: Path) -> dict:
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
         "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True,
    ).stderr
    res = {}
    tail = out[out.rfind("Summary:"):] if "Summary:" in out else out
    for key, tag in (("integrated_lufs", "I:"), ("lra_lu", "LRA:"),
                     ("true_peak_dbfs", "Peak:")):
        for ln in tail.splitlines():
            s = ln.strip()
            if s.startswith(tag):
                try:
                    res[key] = float(s.split()[1])
                except (ValueError, IndexError):
                    pass
                break
    info = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=sample_rate,channels,codec_name",
         "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout
    j = json.loads(info)
    st = j["streams"][0]
    res.update({
        "duration": round(float(j["format"]["duration"]), 3),
        "sample_rate": int(st["sample_rate"]),
        "channels": int(st["channels"]),
        "codec": st["codec_name"],
    })
    # 极短音效（<0.4s）低于 ebur128 积分门限，LUFS 读数会是 -70 之类的垃圾值。
    # 所以额外用 numpy 直接量峰值 / RMS，并在清单里标明 LUFS 是否可用。
    sr, x = wavfile.read(path)
    xf = x.astype(np.float64) / 32768.0
    res["peak_dbfs"] = round(float(20 * np.log10(np.abs(xf).max() + 1e-12)), 2)
    res["rms_dbfs"] = round(float(20 * np.log10(np.sqrt((xf ** 2).mean()) + 1e-12)), 2)
    res["lufs_reliable"] = bool(res["duration"] >= 0.4 and res.get("integrated_lufs", -99) > -60)
    # 不可靠的 LUFS 读数直接删掉，别留在清单里误导人（-70.0 是 ebur128 门限下的垃圾值）
    if not res["lufs_reliable"]:
        res.pop("integrated_lufs", None)
        res.pop("lra_lu", None)
        res.pop("true_peak_dbfs", None)
        res["lufs_note"] = "时长 <0.4s 低于 ebur128 积分门限，LUFS 无意义；请看 peak_dbfs / rms_dbfs"
    return res


def normalize_to_lufs(x: np.ndarray, target_lufs: float) -> np.ndarray:
    """先用 ffmpeg ebur128 估一次，再按差值线性增益（不动动态）。"""
    tmp = Path("/tmp/_zy_lufs_probe.wav")
    wavfile.write(tmp, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    cur = measure(tmp).get("integrated_lufs")
    if cur is None:
        return x
    gain = db(target_lufs - cur)
    return x * gain


def soft_limit(x: np.ndarray, ceiling: float = 0.89) -> np.ndarray:
    """软限幅：只压超过 ceiling 的峰，不改变主体动态。"""
    return np.tanh(x / ceiling) * ceiling


def write_wav(path: Path, x: np.ndarray) -> None:
    y = np.clip(soft_limit(x), -1.0, 1.0)
    wavfile.write(path, SR, (y * 32767.0).astype(np.int16))


# ── 分镜节拍建议 ────────────────────────────────────────────────────────
def beats_plan(plan: dict) -> dict:
    bar = 60.0 / float(plan["bpm"]) * 4.0
    sections = plan["sections"]
    return {
        "bpm": plan["bpm"],
        "bar_seconds": round(bar, 4),
        "note": "全片恒定 100 BPM / 4/4，小节线落在 section.start。视觉关键帧对齐 bar 边界即可自然卡点。",
        "bar_starts": [round(i * bar, 3) for i in range(int(round(plan["total"] / bar)) + 1)],
        "section_boundaries": [
            {"id": s["id"], "name": s["name"], "start": s["start"], "end": s["end"],
             "bars": s["bars"],
             "visual_cue": {
                 "tension": "工具图标逐个亮起 → 第 18 个空位闪问号 → 互相挤压。鼓撤，只留 pad 开合 + 稀疏钢琴。",
                 "turn": "一条线串起图标汇入新标签页，页面亮起纸墨白。上行 riser 在 21.6s 前 1.5s 起。",
                 "mirror": "画像页：年度热力 + 指数。全部鼓撤，只留 pad + 极稀单音 —— 不打分不催办。",
                 "build": "今日三件事 → 六层树 → 四卡池 → 三浮层 → 策展台。软 kick + rim + hat 进入，稳定推进。",
                 "resolve": "镜头拉远，节点逐年长出 → 品牌尾帧。鼓在最后 3 小节（103.2s 起）全撤，收住。",
             }[s["id"]]}
            for s in sections
        ],
        "sfx_anchors": [
            {"t": 1.4, "sfx": "sfx_tick", "why": "第 1 个工具图标亮起"},
            {"t": 3.2, "sfx": "sfx_tick", "why": "图标继续累加"},
            {"t": 5.0, "sfx": "sfx_tick", "why": "第 17 个图标亮起"},
            {"t": 6.4, "sfx": "sfx_click", "why": "第 18 个空位闪问号"},
            {"t": 14.4, "sfx": "sfx_whoosh", "why": "「能调度它们的东西」—— 线串起图标"},
            {"t": 21.0, "sfx": "sfx_glow_rise", "why": "转折：页面亮起纸墨白（配合 riser）"},
            {"t": 24.0, "sfx": "sfx_shimmer", "why": "「知源是你的指挥台」—— 指挥台成形"},
            {"t": 36.0, "sfx": "sfx_whoosh", "why": "进入镜子段（反向气流）"},
            {"t": 37.0, "sfx": "sfx_click", "why": "打开画像页"},
            {"t": 40.5, "sfx": "sfx_shimmer", "why": "热力图逐格点亮"},
            {"t": 50.4, "sfx": "sfx_glow_rise", "why": "能力段开场：今日三件事浮现"},
            {"t": 53.0, "sfx": "sfx_tick", "why": "三件事依次落位"},
            {"t": 56.8, "sfx": "sfx_whoosh", "why": "六层树展开"},
            {"t": 58.0, "sfx": "sfx_tick", "why": "六层节点逐层落位（可重复 6 次，间隔 0.6s）"},
            {"t": 65.0, "sfx": "sfx_click", "why": "采集浮层弹出"},
            {"t": 67.4, "sfx": "sfx_click", "why": "好奇心浮层弹出"},
            {"t": 70.2, "sfx": "sfx_click", "why": "⌘K 搜索浮层弹出"},
            {"t": 74.6, "sfx": "sfx_whoosh", "why": "进入策展台"},
            {"t": 79.4, "sfx": "sfx_tick", "why": "金字塔分层落位"},
            {"t": 86.4, "sfx": "sfx_glow_rise", "why": "收尾段：镜头拉远（配合 riser）"},
            {"t": 99.6, "sfx": "sfx_settle", "why": "品牌尾帧落定"},
        ],
    }


# ── main ────────────────────────────────────────────────────────────────
def main() -> None:
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", default=str(here / "narration_plan.json"))
    ap.add_argument("--out", default=str(here.parent / "audio"))
    ap.add_argument("--lufs", type=float, default=-21.0,
                    help="配乐目标 integrated LUFS（给旁白留空间，建议 -20 ~ -24）")
    args = ap.parse_args()

    plan = json.load(open(args.plan, encoding="utf-8"))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    print(f"▶ 合成配乐 {plan['total']}s @ {plan['bpm']} BPM …")
    music = build_music(plan)
    music = normalize_to_lufs(music, args.lufs)
    p_music = out / "music.wav"
    write_wav(p_music, music)

    print("▶ sidechain ducking（按旁白时间轴）…")
    ducked = duck_by_narration(music, plan)
    p_duck = out / "music_ducked.wav"
    write_wav(p_duck, ducked)

    print("▶ 合成音效 …")
    sfx = {
        "sfx_whoosh": sfx_whoosh(0.9),
        "sfx_tick": sfx_tick(1320.0),
        "sfx_click": sfx_click(),
        "sfx_glow_rise": sfx_glow_rise(1.1),
        "sfx_settle": sfx_settle(1.2),
        "sfx_shimmer": sfx_shimmer(0.8),
    }
    # 音效统一归一到 -23 LUFS 附近（峰值也留余量），整体克制
    sfx_paths = {}
    for name, clip in sfx.items():
        st = np.stack([clip, clip], axis=1) if clip.ndim == 1 else clip
        st = st / (np.max(np.abs(st)) + 1e-9) * 0.5
        p = out / f"{name}.wav"
        write_wav(p, st)
        sfx_paths[name] = p

    print("▶ 实测响度 + 完整解码校验 …")
    files = {"music": p_music, "music_ducked": p_duck, **{k: v for k, v in sfx_paths.items()}}
    manifest = {
        "_generated_by": "kit/make_music.py",
        "_license": "原创程序合成（numpy/scipy），无第三方素材，无授权风险",
        "target_lufs": args.lufs,
        "files": {},
        "beats": beats_plan(plan),
        "narration": {
            "note": "旁白排布来自 kit/narration_plan.json；music_ducked.wav 已按此做 sidechain ducking。",
            "lines": [{"id": l["id"], "start": l["start"], "end": l["end"],
                       "text": l["text"]} for l in plan["lines"]],
        },
    }
    fails = []
    for name, p in files.items():
        m = measure(p)
        # 完整解码校验
        r = subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(p),
                            "-f", "null", "-"], capture_output=True, text=True)
        m["decode_ok"] = (r.returncode == 0 and not r.stderr.strip())
        manifest["files"][name] = {"path": str(p.relative_to(out.parent)), **m}
        lufs_txt = (f"I={m['integrated_lufs']} LUFS" if m["lufs_reliable"]
                    else f"I=n/a  peak={m['peak_dbfs']} dBFS  rms={m['rms_dbfs']} dBFS")
        print(f"  {name:<16} {m['duration']:7.3f}s  {m['sample_rate']}Hz  "
              f"{m['channels']}ch  {lufs_txt}  "
              f"decode={'OK' if m['decode_ok'] else 'FAIL'}")
        if not m["decode_ok"]:
            fails.append(f"{name} 解码失败：{r.stderr.strip()[:200]}")
        if m["sample_rate"] != 48000:
            fails.append(f"{name} 采样率 {m['sample_rate']} ≠ 48000")
        if m["channels"] != 2:
            fails.append(f"{name} 声道 {m['channels']} ≠ 2")

    # 验收：配乐 ≥110s 且 LUFS 在 -20 ~ -24
    mm = manifest["files"]["music"]
    if mm["duration"] < 110.0:
        fails.append(f"配乐时长 {mm['duration']}s < 110s")
    if mm.get("integrated_lufs") is None or not (-24.5 <= mm["integrated_lufs"] <= -19.5):
        fails.append(f"配乐 LUFS {mm.get('integrated_lufs')} 不在 -20 ~ -24 区间")

    manifest["acceptance"] = {"passed": not fails, "failures": fails}
    p_man = out / "audio_manifest.json"
    json.dump(manifest, open(p_man, "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print(f"\n→ {p_man}")
    if fails:
        print("\n✗ 验收失败：")
        for f in fails:
            print("   -", f)
        raise SystemExit(1)
    print("\n✓ 验收通过")


if __name__ == "__main__":
    main()
