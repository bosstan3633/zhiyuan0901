#!/usr/bin/env python3
"""
从 narration_plan.json 生成 film/timing.json + film/timing.js。

为什么时间轴真源是 narration_plan.json 而不是自己算：
配乐的 sidechain ducking 读的是这个文件，段界落在小节线上（100 BPM / 2.4s 一小节）。
画面若自己另算一套，旁白就会和音乐段落错位。

用法：python3 build_timing.py [--root <宣传片/v2 目录>]
"""
import argparse
import json
import os
import re

# 场景 → 覆盖的旁白句。start/end 由句界 + 段落边界推出，不手写秒数。
SCENE_MAP = [
    # scene id,   旁白句,              段落（用于对齐音乐段界）
    ('s1',      ['s1', 's2', 's3'],   'tension'),
    ('s2',      ['s4', 's5'],         'turn'),
    ('s3',      ['s6'],               'mirror'),
    ('s4',      ['s7', 's8'],         'build'),
    ('s5',      ['s9'],               'build'),
    ('s6',      ['s10', 's11'],       'build'),
    ('s7',      ['s12'],              'resolve'),
    ('s8',      ['s13'],              'resolve'),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    args = ap.parse_args()
    root = args.root

    plan = json.load(open(os.path.join(root, 'kit', 'narration_plan.json'), encoding='utf-8'))
    lines = {l['id']: l for l in plan['lines']}
    sections = {s['id']: s for s in plan['sections']}
    total = plan['total']

    out = {
        '_source': 'kit/narration_plan.json（配乐 ducking 同源，段界落在小节线上）',
        'bpm': plan['bpm'],
        'bar_seconds': plan['bar_seconds'],
        'total': total,
        'lines': {},
        'scenes': {},
        'sections': {s['id']: {'start': s['start'], 'end': s['end'], 'name': s['name']}
                     for s in plan['sections']},
    }

    for lid, l in lines.items():
        out['lines'][lid] = {
            'start': l['start'],
            'end': l['end'],
            'duration': round(l['end'] - l['start'], 3),
            'text': l['text'],
        }

    # 场景边界：场首 = 上一场场尾；场尾 = 本场最后一句 end + hold，
    # 但同属一个音乐段落的多场景不越过段落边界（除非是全片最后一场）。
    GAP = 0.45   # 场首静默（先出画面，再出旁白）
    HOLD = 1.15  # 场尾留白（R3 宁慢勿快）

    # 额外场尾留白：某些场的**主体动作**在旁白说完之后才发生，只给 HOLD 不够 R3（主体动作弧 ≥3s）。
    # S5 = 三张实拍（跟 s9 三个分句）+ 流向图（s9 说完才出）：
    #   流向图起点 = s9.start + 5.30 + 0.35 = 6.99s（flow.js 里的 F），
    #   要 ≥3.0s 主体弧 + 0.6s 收尾 ⇒ 场长 ≥ 10.6s，HOLD 给 1.15 不够，额外补 0.95s。
    # S7 = 跑一年（RUN = s12 时长 + 0.6）+ 分化完成后的 R4 整画面冲击：
    #   冲击起点 tHit = tRun + RUN + 0.62 = 8.69s，泵动 0.22 + 回落 0.6 = 0.82s，
    #   加 0.3s 收住 ⇒ 场长 ≥ 9.81s，HOLD 给 1.15 不够，额外补 1.2s。
    # S4 = 实拍首屏（s7）+ 六层树（s8）+ 六层长完后的 R4 整画面冲击：
    #   冲击起点 tHit = T0 + 0.3 + 5*STEP + 1.21，泵动 0.22 + 回落 0.6 = 0.82s，
    #   加 0.4s 收住。STEP 随场长变化（TD-1.6)/6），实测 0.5s 时余量只有 0.11s ⇒ 补 0.8s。
    EXTRA_HOLD = {
        's5': 0.95,
        's4': 0.80,
        's7': 1.20,
    }

    cursor = 0.0
    for i, (sid, lids, sec) in enumerate(SCENE_MAP):
        first, last = lines[lids[0]], lines[lids[-1]]
        # 场尾：最后一句结束后留 hold；同一段落内不越过段落 end
        sec_end = sections[sec]['end']
        is_last = (i == len(SCENE_MAP) - 1)
        hold = HOLD + EXTRA_HOLD.get(sid, 0.0)
        end = total if is_last else min(last['end'] + hold, sec_end)
        # 场首：不能早于上一场场尾
        start = cursor
        dur = round(end - start, 3)

        out['scenes'][sid] = {
            'start': round(start, 3),
            'duration': dur,
            'end': round(end, 3),
            'section': sec,
            'lines': lids,
            # 旁白在场景内的相对起点（tween 直接用，无需再减场景 start）
            'vo': {lid: {'start': round(lines[lid]['start'] - start, 3),
                         'duration': round(lines[lid]['end'] - lines[lid]['start'], 3)}
                   for lid in lids},
        }
        cursor = end

    out['film'] = {'duration': total, 'fps': 30}

    film = os.path.join(root, 'film')
    os.makedirs(film, exist_ok=True)
    with open(os.path.join(film, 'timing.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    with open(os.path.join(film, 'timing.js'), 'w', encoding='utf-8') as f:
        f.write('/* 时间轴真源：由 kit/build_timing.py 从 kit/narration_plan.json 生成，勿手改。\n')
        f.write(' * 确定性契约：同步注入，不 fetch（首帧前必须拿到全部时间）。 */\n')
        f.write('window.TIMING = ')
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write(';\n')

    # index.html 的 data-duration 是硬编码的（HyperFrames 读它做合成契约），
    # 改时间轴后忘了同步 → render.sh 反向校验会失败。这里主动同步 + 不一致就报错。
    idx_path = os.path.join(film, 'index.html')
    if os.path.exists(idx_path):
        html = open(idx_path, encoding='utf-8').read()
        want = f'{total:g}'
        stale = sorted(set(re.findall(r'data-duration="([\d.]+)"', html)) - {want})
        if stale:
            print(f'\n✗ index.html 的 data-duration 与时间轴不一致：{stale} ≠ {want}')
            print('  改 film/index.html 里三处 data-duration（或搜 data-duration）')
            raise SystemExit(1)
        print(f'  index.html data-duration 已同步：{want}')

    print(f'film duration: {total}s')
    for sid, s in out['scenes'].items():
        print(f"  {sid:>4} {s['start']:7.3f} → {s['end']:7.3f}  (+{s['duration']:6.3f})  "
              f"[{s['section']}]  vo={','.join(s['lines'])}")


if __name__ == '__main__':
    main()
