#!/usr/bin/env python3
"""
ボイスの客観指標（人が聴く前の機械チェック）。

  tools/.voicevox/venv/bin/python tools/voice_metrics.py                 # public/assets/voice を測る
  tools/.voicevox/venv/bin/python tools/voice_metrics.py --dir old_voice --out /tmp/before.json

測るもの（1 本ごと → 全体の集計）
  - 文中の無音区間（-38dB 以下が 60ms 以上続く区間）の数と長さ。句読点の数（tools/voice_prosody.json の
    pause_kinds）と比べて「句読点で適切な無音があるか」「余計な無音が無いか」を判定
  - 文末の F0 の跳ね: 最後の有声 80ms の中央値 − その直前 250ms の中央値（半音）。疑問文以外で +3 半音超は「不自然な跳ね」
  - F0 の幅（10〜90 パーセンタイル、半音）: 抑揚の大きさ
  - 文末の余韻: 最後の有声区間の後の無音長
要: numpy, librosa, soundfile, ffmpeg（ogg/mp3 のデコード）
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 24000


def load(path: Path) -> np.ndarray:
    import soundfile as sf

    if path.suffix == ".wav":
        x, sr = sf.read(str(path), dtype="float32", always_2d=True)
        x = x.mean(1)
        if sr != SR:
            import librosa

            x = librosa.resample(x, orig_sr=sr, target_sr=SR)
        return x
    with tempfile.TemporaryDirectory() as td:
        w = Path(td) / "a.wav"
        subprocess.run([shutil.which("ffmpeg"), "-y", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), str(w)], check=True)
        return load(w)


def analyze(x: np.ndarray) -> dict:
    import librosa

    hop = int(0.01 * SR)
    rms = librosa.feature.rms(y=x, frame_length=hop * 3, hop_length=hop)[0]
    db = 20 * np.log10(rms / (rms.max() + 1e-9) + 1e-9)
    active = db > -38
    idx = np.nonzero(active)[0]
    if len(idx) == 0:
        return {"empty": True}
    first, last = idx[0], idx[-1]
    # 文中の無音区間
    gaps = []
    run = 0
    for v in active[first : last + 1]:
        if not v:
            run += 1
        else:
            if run * 0.01 >= 0.06:
                gaps.append(round(run * 0.01, 2))
            run = 0
    tail = (len(active) - 1 - last) * 0.01
    f0, vflag, _ = librosa.pyin(x, fmin=150, fmax=900, sr=SR, frame_length=1024, hop_length=hop)
    st = 12 * np.log2(np.where(vflag, f0, np.nan) / 440.0)
    v = np.nonzero(~np.isnan(st))[0]
    out = {"pauses": gaps, "n_pauses": len(gaps), "tail_s": round(tail, 2), "dur_s": round((last - first) * 0.01, 2)}
    if len(v) > 10:
        out["f0_range_st"] = round(float(np.nanpercentile(st, 90) - np.nanpercentile(st, 10)), 2)
        lastv = v[-1]
        end = st[max(0, lastv - 8) : lastv + 1]
        pre = st[max(0, lastv - 33) : max(0, lastv - 8)]
        if np.sum(~np.isnan(end)) >= 3 and np.sum(~np.isnan(pre)) >= 5:
            out["end_jump_st"] = round(float(np.nanmedian(end) - np.nanmedian(pre)), 2)
    return out


def summarize(per: dict, prosody: dict, lines: dict) -> dict:
    vals = lambda k: [v[k] for v in per.values() if k in v]  # noqa: E731
    pauses = [p for v in per.values() for p in v.get("pauses", [])]
    nonq = [v["end_jump_st"] for k, v in per.items() if "end_jump_st" in v and not lines.get(k, {}).get("text", "").rstrip().endswith(("？", "?"))]
    match = miss = extra = 0
    for k, v in per.items():
        exp = prosody.get(k)
        if not exp:
            continue
        n_exp = len(exp.get("pause_kinds", [])) + len(exp.get("breaths", []))
        n = v.get("n_pauses", 0)
        match += n == n_exp
        miss += n < n_exp
        extra += n > n_exp
    return {
        "lines": len(per),
        "pause_mean_s": round(float(np.mean(pauses)), 3) if pauses else None,
        "pause_median_s": round(float(np.median(pauses)), 3) if pauses else None,
        "pause_max_s": round(float(np.max(pauses)), 2) if pauses else None,
        "pauses_per_line": round(len(pauses) / max(1, len(per)), 2),
        "pause_time_ratio": round(sum(pauses) / max(1e-9, sum(vals("dur_s"))), 3),
        "pause_count_vs_punct": {"match": match, "fewer": miss, "more": extra},
        "end_jump_nonq_mean_st": round(float(np.mean(nonq)), 2) if nonq else None,
        "end_jump_nonq_over3st": int(np.sum(np.array(nonq) > 3)),
        "end_jump_nonq_over5st": int(np.sum(np.array(nonq) > 5)),
        "f0_range_mean_st": round(float(np.mean(vals("f0_range_st"))), 2),
        "tail_mean_s": round(float(np.mean(vals("tail_s"))), 2),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(ROOT / "public" / "assets" / "voice"))
    ap.add_argument("--ext", default="ogg")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--out", default=str(ROOT / "tools" / "voice_metrics.json"))
    a = ap.parse_args()
    lines = {l["id"]: l for l in json.loads((ROOT / "tools" / "voice_lines.json").read_text(encoding="utf-8"))}
    pp = ROOT / "tools" / "voice_prosody.json"
    prosody = json.loads(pp.read_text(encoding="utf-8")) if pp.exists() else {}
    per = {}
    for f in sorted(Path(a.dir).glob(f"v_*.{a.ext}")):
        if a.only and f.stem not in a.only:
            continue
        per[f.stem] = analyze(load(f))
    res = {"summary": summarize(per, prosody, lines), "lines": per}
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(res["summary"], ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
