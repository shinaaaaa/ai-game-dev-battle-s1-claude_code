#!/usr/bin/env python3
"""
ミルティのボイスを VOICEVOX CORE (CPU) で一括合成する。

  bash tools/setup_voicevox.sh                  # 初回のみ（tools/.voicevox/ に環境構築）
  node tools/export_voice_lines.mjs             # src/data の VOICE_LINES → tools/voice_lines.json
  tools/.voicevox/venv/bin/python tools/gen_voice.py            # 全ライン合成
  tools/.voicevox/venv/bin/python tools/gen_voice.py --only v_title_01 --force
  tools/.voicevox/venv/bin/python tools/gen_voice.py --samples  # 動作確認用サンプル(sample_*.ogg)

出力: public/assets/voice/<id>.ogg (Opus) と <id>.mp3（Safari 旧版向けフォールバック）、
      および manifest.json（AudioManager が参照。載っていない ID は取得しない）。
ffmpeg が無い場合は .wav を出力する。

話者: 春日部つむぎ（ノーマル, style_id=8）— 規約と選定理由は docs/ASSET_PIPELINE.md を参照。
クレジット表記「VOICEVOX:春日部つむぎ」が必須。
"""
from __future__ import annotations

import argparse
import json
import multiprocessing
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VV = ROOT / "tools" / ".voicevox"
OUT_DIR = ROOT / "public" / "assets" / "voice"

SPEAKER_NAME = "春日部つむぎ"
STYLE_ID = 8
CREDIT = "VOICEVOX:春日部つむぎ"

# ミルティらしさ（少し幼く・明るく）を出すための基本パラメータ
BASE = dict(speed=1.06, pitch=0.03, intonation=1.25, volume=1.0)

# 表情ごとの抑揚調整（speed/pitch/intonation は BASE に対する加算・乗算）
EXPRESSION = {
    "normal":   dict(speed=1.00, pitch=0.00, intonation=1.00),
    "smile":    dict(speed=1.00, pitch=0.01, intonation=1.08),
    "joy":      dict(speed=1.05, pitch=0.02, intonation=1.18),
    "surprise": dict(speed=1.08, pitch=0.03, intonation=1.22),
    "wink":     dict(speed=1.02, pitch=0.02, intonation=1.15),
    "sleepy":   dict(speed=0.86, pitch=-0.02, intonation=0.80),
    "sad":      dict(speed=0.92, pitch=-0.02, intonation=0.85),
    "shy":      dict(speed=0.95, pitch=0.02, intonation=0.95),
    "fever":    dict(speed=1.10, pitch=0.03, intonation=1.30),
}

SAMPLES = [
    {"id": "sample_title", "text": "ほしくずパレード！", "expression": "joy"},
    {"id": "sample_welcome", "text": "いらっしゃいませ、ミルティのおかしやさんへようこそ！", "expression": "smile"},
    {"id": "sample_fever", "text": "スターシャワー、いっくよー！", "expression": "fever"},
]


def build_synth(vvm_names: list[str]):
    from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

    ort_lib = VV / "onnxruntime" / "lib" / Onnxruntime.LIB_RECOMMENDED_VERSIONED_FILENAME
    if not ort_lib.exists():  # バージョン違いの ONNX Runtime を取得した場合
        ort_lib = next((VV / "onnxruntime" / "lib").glob("libvoicevox_onnxruntime*"))
    ort = Onnxruntime.load_once(filename=str(ort_lib))
    dict_dir = next((VV / "dict").glob("open_jtalk_dic_utf_8-*"))
    synth = Synthesizer(
        ort,
        OpenJtalk(str(dict_dir)),
        acceleration_mode="AUTO",
        cpu_num_threads=max(multiprocessing.cpu_count(), 2),
    )
    for name in vvm_names:
        with VoiceModelFile.open(str(VV / "vvms" / name)) as m:
            synth.load_voice_model(m)
    return synth


def synth_line(synth, text: str, expression: str) -> bytes:
    e = EXPRESSION.get(expression, EXPRESSION["normal"])
    q = synth.create_audio_query(text, STYLE_ID)
    q.speed_scale = BASE["speed"] * e["speed"]
    q.pitch_scale = BASE["pitch"] + e["pitch"]
    q.intonation_scale = BASE["intonation"] * e["intonation"]
    q.volume_scale = BASE["volume"]
    q.pre_phoneme_length = 0.05
    q.post_phoneme_length = 0.12
    return synth.synthesis(q, STYLE_ID)


def encode(wav: Path, dest_base: Path, formats: list[str]) -> list[str]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        shutil.copy(wav, dest_base.with_suffix(".wav"))
        return ["wav"]
    done = []
    # ラウドネスをそろえる（ボイス間の音量差をなくす）
    af = "loudnorm=I=-17:TP=-1.5:LRA=11"
    for fmt in formats:
        out = dest_base.with_suffix("." + fmt)
        if fmt == "ogg":
            args = ["-c:a", "libopus", "-b:a", "32k", "-ar", "48000", "-application", "voip"]
        elif fmt == "mp3":
            args = ["-c:a", "libmp3lame", "-b:a", "48k", "-ar", "24000"]
        else:
            args = ["-c:a", "pcm_s16le"]
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-af", af, *args, "-map_metadata", "-1", str(out)],
            check=True,
        )
        done.append(fmt)
    return done


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lines", default=str(ROOT / "tools" / "voice_lines.json"))
    ap.add_argument("--out", default=str(OUT_DIR))
    ap.add_argument("--only", nargs="*", help="指定 ID のみ合成")
    ap.add_argument("--force", action="store_true", help="既存ファイルも作り直す")
    ap.add_argument("--samples", action="store_true", help="サンプル文のみ合成")
    ap.add_argument("--formats", default="ogg,mp3", help="ogg,mp3,wav のカンマ区切り")
    ap.add_argument("--vvm", default="0.vvm", help="読み込む VVM（カンマ区切り）")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    formats = [f.strip() for f in args.formats.split(",") if f.strip()]

    if args.samples:
        lines = SAMPLES
    else:
        lines = json.loads(Path(args.lines).read_text(encoding="utf-8"))
    if args.only:
        lines = [l for l in lines if l["id"] in set(args.only)]

    manifest_path = out_dir / "manifest.json"
    manifest = {"version": 1, "speaker": SPEAKER_NAME, "styleId": STYLE_ID, "credit": CREDIT, "files": {}}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["files"].update(old.get("files", {}))
        except Exception:
            pass

    synth = build_synth([v.strip() for v in args.vvm.split(",")])
    with tempfile.TemporaryDirectory() as td:
        for i, line in enumerate(lines, 1):
            vid = line["id"]
            text = line.get("speech") or line["text"]
            dest = out_dir / vid
            if not args.force and all(dest.with_suffix("." + f).exists() for f in formats):
                manifest["files"].setdefault(vid, formats)
                print(f"[{i}/{len(lines)}] skip {vid}")
                continue
            wav_bytes = synth_line(synth, text, line.get("expression", "normal"))
            tmp = Path(td) / f"{vid}.wav"
            tmp.write_bytes(wav_bytes)
            manifest["files"][vid] = encode(tmp, dest, formats)
            print(f"[{i}/{len(lines)}] {vid}: {text}")

    manifest["files"] = dict(sorted(manifest["files"].items()))
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"manifest: {manifest_path} ({len(manifest['files'])} entries)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
