#!/usr/bin/env python3
"""
BGM の後処理（ループ化・ラウドネス正規化・エンコード・自動指標）。

colab/asset_studio.ipynb の BGM ステージから使う。GPU 不要なのでローカルでも試せる:

    python colab/studio/audio_post.py in.wav --id main --bpm 116 --out public/assets/bgm

ループの考え方
  生成音声 x から、拍（ビート）位置に揃えた 2 点 L0 < L1 を選ぶ（L1-L0 は小節＝4拍の整数倍）。
  ファイルは x[0:L1] に「ガード区間」を足した形で書き出し、再生側は
  AudioBufferSourceNode.loopStart=L0 / loopEnd=L1 でループする（manifest.json に秒で記録）。

      |-- intro --|=============== loop body ===============|-- pad --|
      0           L0                             a    b    L1        L1+P
                                                 [xf ][grd]
   - [a, b) : x[a:b] と x[L0-G-F : L0-G] を等パワーでクロスフェード
   - [b, L1): x[L0-G : L0] をそのままコピー（= ループ先の直前と完全一致）
   - [L1, L1+P): x[L0 : L0+P]（デコーダの先頭遅延や loopEnd を無視する環境向けの保険）
  これで L1 の直前 G 秒はループ先 L0 の直前 G 秒と同一サンプルになるため、
  MP3 のエンコーダ遅延などで再生位置が G 未満ずれても継ぎ目は完全に連続する。
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
from pathlib import Path

import numpy as np

TARGET_LUFS = -14.0
CEILING_DB = -1.5        # サンプルピークの上限（dBFS）
GUARD_SEC = 0.12         # 上図の G
XFADE_SEC = 0.6          # 上図の F（拍長より長ければ拍長に合わせる）
PAD_SEC = 1.0            # 上図の P


# --------------------------------------------------------------------------- 基本


def to_mono(x: np.ndarray) -> np.ndarray:
    return x.mean(axis=1) if x.ndim == 2 else x


def db(v: float) -> float:
    return 20.0 * math.log10(max(v, 1e-12))


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64)) + 1e-20))


# --------------------------------------------------------------------------- ループ点


def _beats(y: np.ndarray, sr: int, bpm_hint: float) -> tuple[float, np.ndarray]:
    """拍位置（サンプル）と推定テンポ。librosa が無い/失敗時はヒント BPM の等間隔グリッド。"""
    try:
        import librosa

        tempo, beats = librosa.beat.beat_track(y=y, sr=sr, start_bpm=bpm_hint, units="samples", trim=False)
        tempo = float(np.atleast_1d(tempo)[0])
        beats = np.asarray(beats, dtype=np.int64)
        # 倍/半分テンポに誤認した場合はヒントに近い方へ寄せる
        if tempo > 0:
            r = tempo / bpm_hint
            if r > 1.6 and len(beats) > 8:
                beats, tempo = beats[::2], tempo / 2
            elif r < 0.62:
                mid = ((beats[:-1] + beats[1:]) // 2).astype(np.int64)
                beats = np.sort(np.concatenate([beats, mid]))
                tempo *= 2
        # 指定 BPM から 20% 以上ずれている（3:4 などの誤認）ときは、指定 BPM に固定して拍位置だけ求め直す
        if tempo <= 0 or abs(tempo / bpm_hint - 1) > 0.2:
            print(f"  [loop] tempo {tempo:.1f} は指定 {bpm_hint} から外れているので BPM を固定して再推定")
            tempo, beats = librosa.beat.beat_track(y=y, sr=sr, bpm=bpm_hint, units="samples", trim=False)
            tempo = float(np.atleast_1d(tempo)[0]) or bpm_hint
            beats = np.asarray(beats, dtype=np.int64)
        if len(beats) >= 16:
            return tempo, beats
    except Exception as e:  # noqa: BLE001
        print(f"  [loop] beat_track failed ({e!r}); using grid at {bpm_hint} BPM")
    step = sr * 60.0 / bpm_hint
    return bpm_hint, (np.arange(0, len(y) / step) * step).astype(np.int64)


def _features(y: np.ndarray, sr: int, hop: int) -> np.ndarray:
    """フレームごとの特徴（log-mel + chroma を正規化して連結）。"""
    try:
        import librosa

        mel = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=sr, n_fft=2048, hop_length=hop, n_mels=48))
        chroma = librosa.feature.chroma_stft(y=y, sr=sr, n_fft=4096, hop_length=hop)
        mel = (mel - mel.mean()) / (mel.std() + 1e-6)
        chroma = (chroma - chroma.mean()) / (chroma.std() + 1e-6)
        return np.concatenate([mel, chroma * 1.5], axis=0)
    except Exception:  # noqa: BLE001
        # librosa が無い場合: STFT の対数パワー（粗い 64 帯域）
        n_fft = 2048
        frames = 1 + max(0, (len(y) - n_fft) // hop)
        idx = np.arange(n_fft)[None, :] + hop * np.arange(frames)[:, None]
        spec = np.abs(np.fft.rfft(y[idx] * np.hanning(n_fft), axis=1)) ** 2
        bands = np.array_split(spec, 64, axis=1)
        f = np.log10(np.stack([b.sum(axis=1) for b in bands], axis=0) + 1e-10)
        return (f - f.mean()) / (f.std() + 1e-6)


def _cos(a: np.ndarray, b: np.ndarray) -> float:
    a = a.ravel() - a.mean()
    b = b.ravel() - b.mean()
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def find_loop(
    x: np.ndarray,
    sr: int,
    bpm_hint: float,
    min_loop_sec: float = 40.0,
    tail_guard_sec: float = 3.0,
    max_start_sec: float = 14.0,
) -> dict:
    """拍に揃ったループ点 (L0, L1) を探す。戻り値は dict（サンプル単位と指標）。"""
    y = to_mono(x).astype(np.float32)
    n = len(y)
    tempo, beats = _beats(y, sr, bpm_hint)
    hop = 512
    feat = _features(y, sr, hop)
    frame_rms = np.sqrt(np.mean(np.square(y[: (n // hop) * hop].reshape(-1, hop)), axis=1) + 1e-12)

    beat_len = int(np.median(np.diff(beats))) if len(beats) > 2 else int(sr * 60 / bpm_hint)
    bar = 4
    win = max(4, (beat_len * bar) // hop)  # 1 小節ぶんのフレーム数
    guard = int(GUARD_SEC * sr)
    xf = int(min(XFADE_SEC * sr, beat_len))
    min_start = guard + xf + 1
    best = None
    end_limit = n - int(tail_guard_sec * sr)
    starts = [i for i, b in enumerate(beats) if min_start <= b <= max_start_sec * sr]
    for i in starts:
        L0 = int(beats[i])
        f0 = L0 // hop
        if f0 - win < 0 or f0 + win >= feat.shape[1]:
            continue
        for j in range(i + bar * 4, len(beats), bar):  # 4 小節以上・小節単位
            L1 = int(beats[j])
            if L1 > end_limit:
                break
            if (L1 - L0) < min_loop_sec * sr:
                continue
            f1 = L1 // hop
            if f1 + win >= feat.shape[1]:
                break
            s_before = _cos(feat[:, f1 - win : f1], feat[:, f0 - win : f0])
            s_after = _cos(feat[:, f1 : f1 + win], feat[:, f0 : f0 + win])
            r0 = frame_rms[max(0, f0 - win // 2) : f0 + win // 2].mean()
            r1 = frame_rms[max(0, f1 - win // 2) : f1 + win // 2].mean()
            lvl = abs(db(r1) - db(r0))
            length_bonus = 0.08 * (L1 - L0) / max(1, end_limit - L0)
            score = 0.5 * s_before + 0.5 * s_after - 0.04 * lvl + length_bonus - 0.004 * L0 / sr
            if best is None or score > best["score"]:
                best = dict(L0=L0, L1=L1, score=float(score), sim_before=s_before, sim_after=s_after, level_diff_db=float(lvl))
    if best is None:
        # 拍が取れない等: 全体のうち 1.5 秒〜末尾 tail_guard を使い、長さはヒント BPM の小節単位に丸める
        bar_len = sr * 60.0 / bpm_hint * 4
        L0 = max(min_start, int(1.5 * sr))
        bars = max(1, int((end_limit - L0) // bar_len))
        best = dict(L0=L0, L1=int(L0 + bars * bar_len), score=float("nan"), sim_before=float("nan"), sim_after=float("nan"), level_diff_db=float("nan"))
    best.update(tempo=float(tempo), beat_len=int(beat_len), xfade=int(xf))
    return best


def render_loop(x: np.ndarray, sr: int, L0: int, L1: int, xf: int) -> np.ndarray:
    """上図のとおりに書き出し用の配列を作る（x: (n,) or (n, ch)）。"""
    G = int(GUARD_SEC * sr)
    P = int(PAD_SEC * sr)
    a, b = L1 - G - xf, L1 - G
    assert L0 - G - xf >= 0 and a > L0, "loop too short / starts too early"
    y = x[:L1].copy()
    t = np.linspace(0.0, 1.0, xf, endpoint=False)
    fo, fi = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)
    if x.ndim == 2:
        fo, fi = fo[:, None], fi[:, None]
    y[a:b] = x[a:b] * fo + x[L0 - G - xf : L0 - G] * fi
    y[b:L1] = x[L0 - G : L0]
    tail = x[L0 : min(len(x), L0 + P)]
    return np.concatenate([y, tail], axis=0)


def seam_check(y: np.ndarray, sr: int, L0: int, L1: int) -> dict:
    """ループの継ぎ目（L1→L0）を実際につないだ時の不連続さを、通常区間と比べる。"""
    m = to_mono(y)
    joined = np.concatenate([m[L1 - sr // 2 : L1], m[L0 : L0 + sr // 2]])
    d = np.abs(np.diff(joined))
    k = sr // 2
    jump = float(np.max(d[k - 3 : k + 3]))
    typical = float(np.percentile(np.abs(np.diff(m[L0 : L1])), 99.9))
    return {"seam_jump": jump, "typical_p999": typical, "seam_ok": bool(jump <= typical * 1.05 + 1e-6)}


# --------------------------------------------------------------------------- ラウドネス


def loudness(x: np.ndarray, sr: int) -> float:
    try:
        import pyloudnorm as pyln

        return float(pyln.Meter(sr).integrated_loudness(x))
    except Exception:  # noqa: BLE001
        # 近似: RMS → LUFS（K 特性なし。音楽ではおおむね ±1.5dB）
        return db(rms(x)) - 0.7


def short_term_lufs(x: np.ndarray, sr: int, win: float = 3.0, hop: float = 1.0) -> np.ndarray:
    out = []
    w, h = int(win * sr), int(hop * sr)
    try:
        import pyloudnorm as pyln

        meter = pyln.Meter(sr, block_size=0.4)
        f = lambda seg: meter.integrated_loudness(seg)  # noqa: E731
    except Exception:  # noqa: BLE001
        f = lambda seg: db(rms(seg)) - 0.7  # noqa: E731
    for s in range(0, max(1, len(x) - w), h):
        v = f(x[s : s + w])
        out.append(v if np.isfinite(v) else -70.0)
    return np.array(out)


def limit(x: np.ndarray, sr: int, ceiling_db: float = CEILING_DB) -> np.ndarray:
    """先読み付きの簡易ピークリミッター（ゲインの谷を 5ms 先読み・50ms で戻す）。"""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d

    ceil = 10 ** (ceiling_db / 20)
    peak = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    need = np.minimum(1.0, ceil / np.maximum(peak, 1e-9))
    if need.min() >= 1.0:
        return x
    look = max(1, int(0.005 * sr))
    g = minimum_filter1d(need, size=2 * look + 1)
    g = uniform_filter1d(g, size=look)  # 角を丸める
    g = np.minimum(g, minimum_filter1d(need, size=2 * look + 1))
    rel = max(1, int(0.05 * sr))
    # リリース: 1 次 IIR（ゲインが上がるときだけ遅く）
    out = np.empty_like(g)
    cur = 1.0
    a = math.exp(-1.0 / rel)
    for i, v in enumerate(g):
        cur = v if v < cur else v + (cur - v) * a
        out[i] = cur
    y = x * (out[:, None] if x.ndim == 2 else out)
    return np.clip(y, -ceil, ceil)


def normalize(x: np.ndarray, sr: int, target: float = TARGET_LUFS) -> tuple[np.ndarray, float, float]:
    before = loudness(x, sr)
    y = x
    cur = before
    # リミッターで下がった分を 2 回まで追い込む（-14 LUFS ±0.5 目安）
    for _ in range(3):
        if not np.isfinite(cur) or abs(target - cur) < 0.3:
            break
        y = limit(y * 10 ** ((target - cur) / 20), sr)
        cur = loudness(y, sr)
    return y, before, cur


# --------------------------------------------------------------------------- 指標


def stability(x: np.ndarray, sr: int) -> dict:
    st = short_term_lufs(x, sr)
    core = st[3:-3] if len(st) > 10 else st
    silent = int(np.sum(core < -40))
    return {
        "st_lufs_std": float(np.std(core)) if len(core) else float("nan"),
        "st_lufs_min": float(np.min(core)) if len(core) else float("nan"),
        "silent_windows": silent,
    }


def vocal_ratio_demucs(x: np.ndarray, sr: int, device: str = "cuda") -> dict:
    """demucs(htdemucs) でボーカル成分を分離し、ミックスに対する比を返す。"""
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    model = get_model("htdemucs")
    model.eval()
    msr = model.samplerate
    wav = torch.from_numpy((x.T if x.ndim == 2 else np.stack([x, x])).astype(np.float32))
    if wav.shape[0] == 1:
        wav = wav.repeat(2, 1)
    if sr != msr:
        import julius

        wav = julius.resample_frac(wav, sr, msr)
    dev = device if (device == "cuda" and torch.cuda.is_available()) else "cpu"
    with torch.no_grad():
        src = apply_model(model, wav[None], device=dev, split=True, overlap=0.25, progress=False)[0]
    vi = model.sources.index("vocals")
    voc = src[vi].mean(0).cpu().numpy()
    mix = wav.mean(0).cpu().numpy()
    hop = msr // 2
    nfr = len(mix) // hop
    vr = np.sqrt(np.mean(voc[: nfr * hop].reshape(nfr, hop) ** 2, axis=1) + 1e-12)
    mr = np.sqrt(np.mean(mix[: nfr * hop].reshape(nfr, hop) ** 2, axis=1) + 1e-12)
    rel = 20 * np.log10(vr / mr)
    del model
    return {
        "vocal_db": float(db(rms(voc)) - db(rms(mix))),     # 全体のボーカル比（dB）
        "vocal_frames_over_-12db": float(np.mean(rel > -12)),  # ボーカルが目立つ 0.5 秒窓の割合
    }


def score_candidate(m: dict) -> float:
    """大きいほど良い。ボーカル混入を最優先で減点し、次に音量の安定とループのなめらかさ。"""
    s = 0.0
    v = m.get("vocal_db")
    if v is not None and np.isfinite(v):
        s -= max(0.0, v + 20.0) * 1.5          # -20dB より大きいボーカル成分は強く減点
        s -= m.get("vocal_frames_over_-12db", 0.0) * 30.0
    s -= m.get("st_lufs_std", 3.0) * 1.0
    s -= m.get("silent_windows", 0) * 2.0
    ls = m.get("loop_score")
    if ls is not None and np.isfinite(ls):
        s += ls * 6.0
    return float(s)


# --------------------------------------------------------------------------- エンコード


def encode(wav_path: Path, out_base: Path, formats=("ogg", "mp3")) -> list[str]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg が見つかりません")
    done = []
    for fmt in formats:
        out = out_base.with_suffix("." + fmt)
        if fmt == "ogg":
            args = ["-c:a", "libopus", "-b:a", "112k", "-vbr", "on", "-application", "audio", "-ar", "48000"]
        elif fmt == "mp3":
            args = ["-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100"]
        else:
            raise ValueError(fmt)
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(wav_path), *args, "-map_metadata", "-1", str(out)], check=True)
        done.append(fmt)
    return done


def process(x: np.ndarray, sr: int, bpm: float, min_loop_sec: float = 40.0) -> tuple[np.ndarray, dict]:
    """ループ点検出 → ループ化 → ラウドネス正規化。戻り値 (書き出し配列, 情報)。"""
    lp = find_loop(x, sr, bpm, min_loop_sec=min_loop_sec)
    y = render_loop(x, sr, lp["L0"], lp["L1"], lp["xfade"])
    y, lufs_before, lufs_after = normalize(y, sr)
    info = {
        "loop_start_sec": lp["L0"] / sr,
        "loop_end_sec": lp["L1"] / sr,
        "loop_len_sec": (lp["L1"] - lp["L0"]) / sr,
        "loop_score": lp["score"],
        "sim_before": lp["sim_before"],
        "sim_after": lp["sim_after"],
        "level_diff_db": lp["level_diff_db"],
        "tempo_est": lp["tempo"],
        "lufs_before": lufs_before,
        "lufs_after": lufs_after,
        "peak_dbfs": db(float(np.abs(y).max())),
        **seam_check(y, sr, lp["L0"], lp["L1"]),
    }
    return y, info


def main() -> int:
    import soundfile as sf

    ap = argparse.ArgumentParser()
    ap.add_argument("wav")
    ap.add_argument("--id", required=True)
    ap.add_argument("--bpm", type=float, required=True)
    ap.add_argument("--out", default="public/assets/bgm")
    ap.add_argument("--min-loop", type=float, default=40.0)
    a = ap.parse_args()
    x, sr = sf.read(a.wav, always_2d=True, dtype="float32")
    y, info = process(x, sr, a.bpm, a.min_loop)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / f"{a.id}.__tmp.wav"
    sf.write(tmp, y, sr, subtype="PCM_16")
    info["formats"] = encode(tmp, out / a.id)
    tmp.unlink()
    print(json.dumps(info, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
