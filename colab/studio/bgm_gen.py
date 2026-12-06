#!/usr/bin/env python3
"""
ACE-Step（Apache-2.0）でゲーム BGM（インストゥルメンタル 3 曲）を生成し、
ループ化・-14 LUFS 正規化して public/assets/bgm/<id>.ogg|.mp3 と manifest.json を書き出す。

colab/asset_studio.ipynb から ACE-Step 専用 venv の python で実行される:
    python bgm_gen.py --repo /content/repo --work /content/bgm_work [--only main] [--candidates 2]

終了コード: 0=1 曲以上成功 / 2=全曲失敗 / 3=モデル読み込み失敗（依存バージョンを変えて再試行する目印）
常駐モード（asset_worker 用）: python bgm_gen.py --serve（serve() の説明を参照）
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
    a.add_argument("--repo", help="一括モード: 出力先リポジトリ")
    a.add_argument("--work", default="/content/bgm_work")
    a.add_argument("--only", nargs="*")
    a.add_argument("--candidates", type=int, default=2)
    a.add_argument("--no-demucs", action="store_true")
    a.add_argument("--skip-generate", action="store_true", help="work 内の既存 wav（<id>_cand*.wav）だけを後処理する")
    a.add_argument("--serve", action="store_true", help="常駐モード: モデルを 1 回だけ読み込み、標準入力の JSON 行を順に処理する")
    args = a.parse_args()
    if args.serve:
        return serve()
    if not args.repo:
        a.error("--repo が必要です")

    ids = [i for i in SONGS if not args.only or i in args.only]
    songs = {i: SONGS[i] for i in ids}
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    if args.skip_generate:
        raw = {sid: sorted(work.glob(f"{sid}_cand*.wav")) for sid in ids}
    else:
        try:
            pipe = load_pipeline()
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            log("\n❌ ACE-Step の読み込みに失敗しました（依存ライブラリのバージョンを変えて再試行します）")
            return 3
        raw = generate_all(pipe, songs, work, args.candidates)
        del pipe
        free_gpu()
    res = run_post(songs, raw, work, Path(args.repo), use_demucs=not args.no_demucs)
    ok = len(res["ok"])
    log(f"\nBGM: {ok}/{len(ids)} 曲を書き出しました")
    return 0 if ok else 2


def free_gpu():
    gc.collect()
    try:
        import torch

        torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        pass


def song_seed(sid: str, k: int, seed: int | None = None) -> int:
    if seed is not None:
        return int(seed) + k
    idx = list(SONGS).index(sid) + 1 if sid in SONGS else 9
    return BASE_SEED + 1000 * idx + k


def generate_all(pipe, songs: dict, work: Path, candidates: int, seed: int | None = None) -> dict[str, list[Path]]:
    raw: dict[str, list[Path]] = {}
    for sid, cfg in songs.items():
        raw[sid] = []
        for k in range(candidates):
            s = song_seed(sid, k, seed)
            p = work / f"{sid}_cand{k}_seed{s}.wav"
            log(f"[{sid}] candidate {k} (seed {s}) …")
            try:
                raw[sid].append(generate(pipe, sid, cfg, s, p))
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                log(f"  [warn] {sid} 候補 {k} の生成に失敗")
    return raw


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


def run_post(songs: dict, raw: dict, work: Path, repo: Path, use_demucs: bool = True, report_name: str = "report_bgm.json") -> dict:
    """候補の評価 → 最良を選んでループ化・正規化・エンコード → manifest.json と report を更新"""
    import soundfile as sf

    out_dir = repo / "public" / "assets" / "bgm"
    out_dir.mkdir(parents=True, exist_ok=True)
    report_dir = repo / "colab_out"
    report_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = out_dir / "manifest.json"
    manifest = {"version": 1, "generator": "ACE-Step v1 (ACE-Step/ACE-Step-v1-3.5B)", "license": "Apache-2.0", "files": {}, "loops": {}, "bpm": {}}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            for k in ("files", "loops", "bpm"):
                manifest[k].update(old.get(k, {}))
        except Exception:  # noqa: BLE001
            pass

    report: dict = {"songs": {}, "ok": [], "files": []}
    for sid, cfg in songs.items():
        cands = []
        for p in raw.get(sid, []):
            try:
                x, sr, m = analyze(p, cfg["bpm"], use_demucs)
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
            report["ok"].append(sid)
            report["files"] += [f"public/assets/bgm/{sid}.{f}" for f in fmts]
            log(f"✅ [{sid}] {m['file']} → loop {info['loop_start_sec']:.2f}s–{info['loop_end_sec']:.2f}s, "
                f"{info['lufs_after']:.1f} LUFS, seam_ok={info['seam_ok']}, sizes={sizes}")
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            report["songs"][sid] = {"error": "postprocess failed"}

    manifest["files"] = dict(sorted(manifest["files"].items()))
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report["infer"] = INFER
    report["lyrics"] = LYRICS
    report = _clean(report)
    (report_dir / report_name).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def serve() -> int:
    """常駐モード（asset_worker 用）。

    標準入力 1 行 = 1 リクエスト（JSON）:
      {"repo": "/content/repo", "work": "/content/bgm_work/<job>", "candidates": 2, "seed": null, "no_demucs": false,
       "report_name": "report_bgm_<job>.json",
       "songs": {"main": {"prompt": "...", "bpm": 116, "duration": 88}}}   # 値を省略した曲は SONGS の既定
    応答は標準出力の 1 行 "@@RESULT {json}"。モデルは最初のリクエストで 1 回だけ読み込む。
    """
    pipe = None
    log("@@READY")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            if pipe is None:
                pipe = load_pipeline()
            songs = {}
            for sid, cfg in (req.get("songs") or {}).items():
                base = dict(SONGS.get(sid, {"bpm": 120, "duration": 80, "prompt": "[instrumental], instrumental, game bgm"}))
                base.update({k: v for k, v in (cfg or {}).items() if v not in (None, "")})
                if cfg and cfg.get("prompt_extra"):
                    base["prompt"] = base["prompt"] + ", " + cfg["prompt_extra"]
                if "[instrumental]" not in base["prompt"]:
                    base["prompt"] = "[instrumental], instrumental, " + base["prompt"]
                songs[sid] = base
            work = Path(req.get("work") or "/content/bgm_work/serve")
            work.mkdir(parents=True, exist_ok=True)
            raw = generate_all(pipe, songs, work, int(req.get("candidates") or 2), req.get("seed"))
            free_gpu()
            res = run_post(songs, raw, work, Path(req["repo"]), use_demucs=not req.get("no_demucs"),
                           report_name=req.get("report_name") or "report_bgm.json")
            res["status"] = "ok" if res["ok"] else "failed"
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            res = {"status": "failed", "error": repr(e)}
        print("@@RESULT " + json.dumps(res, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
