#!/usr/bin/env python3
"""
ACE-Step（Apache-2.0）でゲーム BGM（インストゥルメンタル 3 曲）を生成し、
ループ化・-14 LUFS 正規化して public/assets/bgm/<id>.ogg|.mp3 と manifest.json を書き出す。

colab/asset_studio.ipynb から ACE-Step 専用 venv の python で実行される:
    python bgm_gen.py --repo /content/repo --work /content/bgm_work [--only main] [--candidates 2]

終了コード: 0=1 曲以上成功 / 2=全曲失敗 / 3=モデル読み込み失敗（依存バージョンを変えて再試行する目印）
"""
from __future__ import annotations

import argparse
import gc
import json
import os
import sys
import time
import traceback
import types
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio_post as ap  # noqa: E402

# 「[instrumental]」をタグ（prompt）と歌詞の両方に入れてボーカルを抑える。
# 否定語（no vocals 等）はテキストエンコーダが逆に拾うことがあるので使わない。
SONGS = {
    "title": dict(
        bpm=84,
        duration=92,
        prompt="[instrumental], instrumental, music box, glockenspiel, celesta, soft felt piano, warm string pad, "
        "lullaby, dreamy, cute, fantasy, starry night, gentle, calm, slow tempo, 84 bpm, F major, game title music",
    ),
    "main": dict(
        bpm=116,
        duration=88,
        prompt="[instrumental], instrumental, kawaii pop, cute game bgm, sparkling synth bells, glockenspiel, plucked synth, "
        "soft kick, light claps, round synth bass, bright, cheerful, dreamy, candy shop, night festival, 116 bpm, C major",
    ),
    "fever": dict(
        bpm=140,
        duration=80,
        prompt="[instrumental], instrumental, upbeat kawaii pop, energetic, four on the floor, sparkling synth arpeggio, "
        "chimes, bells, brass stabs, festive, celebration, exciting, bright, fast tempo, 140 bpm, D major, game bgm",
    ),
}
LYRICS = "[instrumental]"
BASE_SEED = 20261206

INFER = dict(
    infer_step=60,
    guidance_scale=15.0,
    scheduler_type="euler",
    cfg_type="apg",
    omega_scale=10.0,
    guidance_interval=0.5,
    guidance_interval_decay=0.0,
    min_guidance_scale=3.0,
    use_erg_tag=True,
    use_erg_lyric=False,
    use_erg_diffusion=True,
    oss_steps="",
    guidance_scale_text=0.0,
    guidance_scale_lyric=0.0,
)


def log(*a):
    print(*a, flush=True)


def _save_wav_soundfile(self, target_wav, idx, save_path=None, sample_rate=48000, format="wav"):
    """ACE-Step の save_wav_file 置き換え。新しい torchaudio は save() が torchcodec 依存になり失敗しやすいため soundfile で保存。"""
    import soundfile as sf

    path = save_path if (save_path and not os.path.isdir(save_path)) else os.path.join(save_path or ".", f"out_{idx}.wav")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    wav = target_wav.float().cpu().numpy()
    if wav.ndim == 2:
        wav = wav.T  # (samples, channels)
    sf.write(path, wav, sample_rate, subtype="FLOAT")
    return path


def load_pipeline():
    from acestep.pipeline_ace_step import ACEStepPipeline

    import torch

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA が使えません（GPU ランタイムを選んでください）")
    p = ACEStepPipeline(
        checkpoint_dir=None,  # ~/.cache/ace-step/checkpoints に Hugging Face から取得
        dtype="bfloat16",
        torch_compile=False,
        cpu_offload=False,
        overlapped_decode=True,
    )
    p.save_wav_file = types.MethodType(_save_wav_soundfile, p)
    p.load_checkpoint(p.checkpoint_dir)
    return p


def generate(pipe, sid: str, cfg: dict, seed: int, out: Path) -> Path:
    t = time.time()
    pipe(
        format="wav",
        audio_duration=float(cfg["duration"]),
        prompt=cfg["prompt"],
        lyrics=LYRICS,
        manual_seeds=[int(seed)],
        save_path=str(out),
        batch_size=1,
        **INFER,
    )
    if not out.exists():
        raise RuntimeError(f"出力が見つかりません: {out}")
    log(f"  generated {out.name} in {time.time() - t:.1f}s")
    return out


def analyze(path: Path, bpm: float, use_demucs: bool) -> tuple[np.ndarray, int, dict]:
    import soundfile as sf

    x, sr = sf.read(str(path), always_2d=True, dtype="float32")
    m: dict = {"duration": len(x) / sr, "sr": sr}
    if not np.isfinite(x).all() or np.abs(x).max() < 1e-4:
        m["broken"] = True
        return x, sr, m
    if use_demucs:
        try:
            m.update(ap.vocal_ratio_demucs(x, sr))
        except Exception as e:  # noqa: BLE001
            log(f"  [warn] demucs でのボーカル判定に失敗（スキップ）: {e!r}")
    lp = ap.find_loop(x, sr, bpm)
    m["loop_score"] = lp["score"]
    s, e = lp["L0"], lp["L1"]
    m.update(ap.stability(x[s:e], sr))
    m["score"] = ap.score_candidate(m)
    return x, sr, m


def main() -> int:
    a = argparse.ArgumentParser()
    a.add_argument("--repo", required=True)
    a.add_argument("--work", default="/content/bgm_work")
    a.add_argument("--only", nargs="*")
    a.add_argument("--candidates", type=int, default=2)
    a.add_argument("--no-demucs", action="store_true")
    a.add_argument("--skip-generate", action="store_true", help="work 内の既存 wav（<id>_cand*.wav）だけを後処理する")
    args = a.parse_args()

    repo = Path(args.repo)
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    out_dir = repo / "public" / "assets" / "bgm"
    out_dir.mkdir(parents=True, exist_ok=True)
    report_dir = repo / "colab_out"
    report_dir.mkdir(parents=True, exist_ok=True)

    ids = [i for i in SONGS if not args.only or i in args.only]
    raw: dict[str, list[Path]] = {sid: sorted(work.glob(f"{sid}_cand*.wav")) for sid in ids}
    if not args.skip_generate:
        raw = generate_all(args, ids, work)
        if raw is None:
            return 3
    run_post(args, ids, raw, work, out_dir, report_dir)
    ok = sum(1 for sid in ids if sid in _OK)
    log(f"\nBGM: {ok}/{len(ids)} 曲を書き出しました → {out_dir}")
    return 0 if ok else 2


_OK: set[str] = set()


def generate_all(args, ids, work):
    try:
        pipe = load_pipeline()
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        log("\n❌ ACE-Step の読み込みに失敗しました（依存ライブラリのバージョンを変えて再試行します）")
        return None
    raw: dict[str, list[Path]] = {}
    for sid in ids:
        cfg = SONGS[sid]
        raw[sid] = []
        for k in range(args.candidates):
            seed = BASE_SEED + 1000 * (list(SONGS).index(sid) + 1) + k
            p = work / f"{sid}_cand{k}_seed{seed}.wav"
            log(f"[{sid}] candidate {k} (seed {seed}) …")
            try:
                raw[sid].append(generate(pipe, sid, cfg, seed, p))
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                log(f"  [warn] {sid} 候補 {k} の生成に失敗")
    # 生成モデルを解放してから分析（demucs も GPU を使う）
    del pipe
    gc.collect()
    try:
        import torch

        torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        pass
    return raw


def run_post(args, ids, raw, work, out_dir, report_dir):
    import soundfile as sf

    manifest_path = out_dir / "manifest.json"
    manifest = {"version": 1, "generator": "ACE-Step v1 (ACE-Step/ACE-Step-v1-3.5B)", "license": "Apache-2.0", "files": {}, "loops": {}, "bpm": {}}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            for k in ("files", "loops", "bpm"):
                manifest[k].update(old.get(k, {}))
        except Exception:  # noqa: BLE001
            pass

    report = {"songs": {}}
    for sid in ids:
        cfg = SONGS[sid]
        cands = []
        for p in raw.get(sid, []):
            try:
                x, sr, m = analyze(p, cfg["bpm"], not args.no_demucs)
                m["file"] = p.name
                cands.append((m.get("score", -1e9) if not m.get("broken") else -1e9, x, sr, m))
                log(f"  [{sid}] {p.name}: " + ", ".join(f"{k}={v:.3f}" if isinstance(v, float) else f"{k}={v}" for k, v in m.items() if k != "file"))
            except Exception:  # noqa: BLE001
                traceback.print_exc()
        if not cands:
            log(f"❌ [{sid}] 使える候補がありません")
            report["songs"][sid] = {"error": "no candidates"}
            continue
        cands.sort(key=lambda c: c[0], reverse=True)
        _, x, sr, m = cands[0]
        try:
            y, info = ap.process(x, sr, cfg["bpm"], min_loop_sec=min(45.0, 0.6 * len(x) / sr))
            tmp = work / f"{sid}_final.wav"
            sf.write(str(tmp), y, sr, subtype="PCM_16")
            fmts = ap.encode(tmp, out_dir / sid)
            manifest["files"][sid] = fmts
            manifest["loops"][sid] = {"start": round(info["loop_start_sec"], 6), "end": round(info["loop_end_sec"], 6)}
            manifest["bpm"][sid] = cfg["bpm"]
            sizes = {f: (out_dir / f"{sid}.{f}").stat().st_size for f in fmts}
            report["songs"][sid] = {"chosen": m["file"], "metrics": m, "post": info, "sizes": sizes, "prompt": cfg["prompt"],
                                    "candidates": [c[3] for c in cands]}
            _OK.add(sid)
            log(f"✅ [{sid}] {m['file']} → loop {info['loop_start_sec']:.2f}s–{info['loop_end_sec']:.2f}s, "
                f"{info['lufs_after']:.1f} LUFS, seam_ok={info['seam_ok']}, sizes={sizes}")
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            report["songs"][sid] = {"error": "postprocess failed"}

    manifest["files"] = dict(sorted(manifest["files"].items()))
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report["infer"] = INFER
    report["lyrics"] = LYRICS

    def _clean(o):
        if isinstance(o, dict):
            return {k: _clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [_clean(v) for v in o]
        if isinstance(o, (np.floating, float)):
            return None if not np.isfinite(o) else float(o)
        if isinstance(o, np.integer):
            return int(o)
        if isinstance(o, np.bool_):
            return bool(o)
        return o

    (report_dir / "report_bgm.json").write_text(json.dumps(_clean(report), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
