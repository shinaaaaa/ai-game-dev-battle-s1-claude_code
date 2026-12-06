#!/usr/bin/env python3
"""
ミルティのボイスを VOICEVOX CORE (CPU) で一括合成する。

  bash tools/setup_voicevox.sh                  # 初回のみ（tools/.voicevox/ に環境構築）
  node tools/export_voice_lines.mjs             # src/data の VOICE_LINES → tools/voice_lines.json
  tools/.voicevox/venv/bin/python tools/gen_voice.py --force    # 全ライン合成（--force で作り直し）
  tools/.voicevox/venv/bin/python tools/gen_voice.py --only v_title_01 --force
  tools/.voicevox/venv/bin/python tools/gen_voice.py --samples  # 動作確認用サンプル(sample_*.ogg)
  tools/.voicevox/venv/bin/python tools/gen_voice.py --dump     # 合成せずアクセント句の JSON だけ出す

出力: public/assets/voice/<id>.ogg (Opus) と <id>.mp3（Safari 旧版向けフォールバック）、
      manifest.json（AudioManager が参照。載っていない ID は取得しない）、
      tools/voice_prosody.json（各セリフのアクセント句ごとのピッチ・長さ。確認・調整用）。
ffmpeg が無い場合は .wav を出力する。

話者: 春日部つむぎ（ノーマル, style_id=8）— 規約と選定理由は docs/ASSET_PIPELINE.md を参照。
クレジット表記「VOICEVOX:春日部つむぎ」が必須。

■ 自然さのための処理（第2イテレーション）
  1. 入力文: speech（シナリオ担当が読み上げ向けに整えた表記。第2イテレーションで漢字まじり・句切り少なめに改訂）。
     旧 speech は ひらがな＋読点だらけで、句が細切れになり「間」と「抑揚のリセット」が多すぎる原因だった。
  2. アクセント修正: tools/voice_overrides.json の kana（AquesTalk 風記法: ' アクセント核, / 句切り, 、 ポーズ,
     _ 無声化, 末尾 ？ 疑問）で、誤ったアクセントを上書きする。
  3. 間: 句読点の種類ごとにポーズ長を決める（読点 0.16 秒・文末記号 0.30 秒・「……」0.55 秒、話速で補正）。
     VOICEVOX 既定の約 0.45〜0.6 秒は会話としては長すぎて「読み上げ感」が出ていた。
  4. 文末: 最終モーラを少し伸ばし（句末伸長）、post_phoneme_length で余韻を残す。
     「！」で終わる文の最終モーラが不自然に跳ね上がるのを抑え、「♪」は軽く上げる。疑問文の上昇幅も上限を設ける。
  5. 長い句: 途中にポーズのない 20 モーラ超の区間は、中央付近のアクセント句境界に短い間（0.07 秒）を入れる。
  6. 表情ごとに話速 1.00〜1.15、抑揚 1.15〜1.35（sleepy/sad は少し控えめ）。
"""
from __future__ import annotations

import argparse
import json
import math
import multiprocessing
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VV = ROOT / "tools" / ".voicevox"
OUT_DIR = ROOT / "public" / "assets" / "voice"
OVERRIDES = ROOT / "tools" / "voice_overrides.json"
PROSODY_OUT = ROOT / "tools" / "voice_prosody.json"

SPEAKER_NAME = "春日部つむぎ"
STYLE_ID = 8
CREDIT = "VOICEVOX:春日部つむぎ"

# 表情ごとのパラメータ（speed: 話速, pitch: 音高オフセット, intonation: 抑揚, tail: 余韻秒）
EXPRESSION = {
    "normal":   dict(speed=1.04, pitch=0.03, intonation=1.18, tail=0.22),
    "smile":    dict(speed=1.06, pitch=0.04, intonation=1.25, tail=0.22),
    "joy":      dict(speed=1.10, pitch=0.05, intonation=1.32, tail=0.20),
    "surprise": dict(speed=1.12, pitch=0.06, intonation=1.35, tail=0.18),
    "wink":     dict(speed=1.08, pitch=0.05, intonation=1.28, tail=0.20),
    "sleepy":   dict(speed=1.00, pitch=0.00, intonation=1.12, tail=0.35),
    "sad":      dict(speed=1.00, pitch=0.00, intonation=1.15, tail=0.32),
    "shy":      dict(speed=1.02, pitch=0.04, intonation=1.20, tail=0.28),
    "fever":    dict(speed=1.15, pitch=0.06, intonation=1.35, tail=0.18),
}

# ポーズ（秒・話速 1.0 のとき）
PAUSE = {"comma": 0.16, "sentence": 0.30, "ellipsis": 0.55, "breath": 0.07}
PRE_PHONEME = 0.06
FINAL_LENGTHEN = 1.18     # 文末モーラの母音を伸ばす倍率
ELLIPSIS_LENGTHEN = 1.35  # 「……」で終わる文
SEMITONE = math.log(2) / 12  # Mora.pitch は log(F0)
LONG_RUN_MORAS = 20

SAMPLES = [
    {"id": "sample_title", "text": "ほしくずパレード！", "expression": "joy"},
    {"id": "sample_welcome", "text": "いらっしゃいませ、ミルティのおかしやさんへようこそ！", "expression": "smile"},
    {"id": "sample_fever", "text": "スターシャワー、いっくよー！", "expression": "fever"},
]


# --------------------------------------------------------------------------- 入力文の整形

PUNCT = r"[、。，,．.！!？?♪…・]+"


def normalize(text: str) -> str:
    """字幕用の記号を、Open JTalk が扱える形に整える。"""
    t = text
    t = re.sub(r"[～〜]+", "ー", t)          # 「おかえり～」→ 長音
    t = t.replace("♪", "！")
    t = re.sub(r"…+", "、", t)               # 「……」は読点相当（長さは別途 ellipsis 扱い）
    t = re.sub(r"\s+", "", t)
    t = re.sub(r"([、。！？!?])[、]+", r"\1", t)
    t = re.sub(r"^[、。]+", "", t)
    return t


def punct_kinds(text: str) -> tuple[list[str], str]:
    """文中の句読点グループの種類（ポーズ順）と、文末の種類を返す。"""
    src = re.sub(r"[～〜]+", "ー", text.strip())
    groups = [(m.group(0), m.end()) for m in re.finditer(PUNCT, src)]
    kinds = []
    end_kind = "none"
    for g, end in groups:
        if "…" in g:
            k = "ellipsis"
        elif re.search(r"[。！!？?♪]", g):
            k = "sentence"
        else:
            k = "comma"
        if end >= len(src):
            end_kind = "question" if re.search(r"[？?]", g) else "lilt" if "♪" in g else "exclaim" if re.search(r"[！!]", g) else "ellipsis" if "…" in g else "period"
        else:
            kinds.append(k)
    # 先頭の記号（「……あ」等）はポーズにならない
    if groups and src.startswith(groups[0][0]):
        kinds = kinds[1:]
    return kinds, end_kind


# --------------------------------------------------------------------------- VOICEVOX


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


def _pause_len(ap):
    p = ap.pause_mora
    if p is None:
        return None
    return p["vowel_length"] if isinstance(p, dict) else p.vowel_length


def _set_pause(ap, seconds: float | None):
    """pause_mora の長さを設定（None で削除）。0.17.1 の Python 版は dict で返ることがあるので両対応。"""
    from voicevox_core import Mora

    if seconds is None:
        ap.pause_mora = None
        return
    ap.pause_mora = Mora(text="、", vowel="pau", vowel_length=float(seconds), pitch=0.0, consonant=None, consonant_length=None)


def load_overrides() -> dict:
    if OVERRIDES.exists():
        d = json.loads(OVERRIDES.read_text(encoding="utf-8"))
        return {k: v for k, v in d.items() if not k.startswith("_")}
    return {}


def make_query(synth, line: dict, ov: dict | None = None):
    """セリフ 1 本の AudioQuery を作る（読み・アクセント・間・文末・話速/抑揚を調整）。戻り値 (query, info)"""
    ov = ov or {}
    expr = ov.get("expression") or line.get("expression", "normal")
    e = dict(EXPRESSION.get(expr, EXPRESSION["normal"]))
    for k in ("speed", "pitch", "intonation", "tail"):
        if k in ov:
            e[k] = ov[k]
    text = line.get("text") or ""
    speech = line.get("speech") or text
    info = {"expression": expr}

    if ov.get("kana"):
        q = synth.create_audio_query_from_kana(ov["kana"], STYLE_ID)
        info["source"] = "override.kana"
    elif ov.get("text"):
        q = synth.create_audio_query(normalize(ov["text"]), STYLE_ID)
        info["source"] = "override.text"
    else:
        # シナリオ担当が読み上げ向けに整えた speech を優先（句切り・読み替えの意図を尊重）
        q = synth.create_audio_query(normalize(speech), STYLE_ID)
        info["source"] = "speech" if line.get("speech") else "text"
    info["kana_in"] = q.kana

    aps = q.accent_phrases
    pause_idx = [i for i, ap in enumerate(aps) if _pause_len(ap) is not None]
    # ポーズの種類: 実際に読んだ文（speech / override.text）の句読点 → 数が合わなければ text の句読点
    # 「……」は字幕 text にしか無いことが多いので、位置が合うときは text 側の ellipsis を採る
    k_read, _ = punct_kinds(ov.get("text") or speech)
    k_text, end_kind = punct_kinds(text)
    if len(k_read) == len(pause_idx):
        kinds = [("ellipsis" if len(k_text) == len(k_read) and kt == "ellipsis" else kr) for kr, kt in zip(k_read, k_text + [None] * len(k_read))]
    elif len(k_text) == len(pause_idx):
        kinds = k_text
    else:
        kinds = ["comma"] * len(pause_idx)
    if ov.get("pauses") and len(ov["pauses"]) == len(pause_idx):
        kinds = list(ov["pauses"])
    end_kind = ov.get("end", end_kind)
    info["pause_kinds"] = kinds
    speed = e["speed"]
    for i, k in zip(pause_idx, kinds):
        _set_pause(aps[i], PAUSE[k] / speed)

    # 長い区間に息継ぎ程度の間（読点のない 20 モーラ超）
    run: list[int] = []
    runs: list[list[int]] = []
    for i, ap in enumerate(aps):
        run.append(i)
        if _pause_len(ap) is not None or i == len(aps) - 1:
            runs.append(run)
            run = []
    info["breaths"] = []
    for r in runs:
        n = sum(len(aps[i].moras) for i in r)
        if n > LONG_RUN_MORAS and len(r) >= 2:
            half, acc, best = n / 2, 0, None
            for i in r[:-1]:
                acc += len(aps[i].moras)
                if best is None or abs(acc - half) < abs(best[1] - half):
                    best = (i, acc)
            _set_pause(aps[best[0]], PAUSE["breath"] / speed)
            info["breaths"].append(best[0])

    # 文末: 句末伸長と、語尾ピッチの暴れを抑える
    last = aps[-1]
    voiced = [m for ap in aps for m in ap.moras if m.pitch > 0]
    if last.moras:
        fm = last.moras[-1]
        fm.vowel_length *= ELLIPSIS_LENGTHEN if end_kind == "ellipsis" else FINAL_LENGTHEN
        if len(voiced) >= 3 and fm.pitch > 0:
            prev = [m.pitch for m in voiced[-4:-1]]
            ref = sum(prev) / len(prev)
            if end_kind == "exclaim" and fm.pitch > ref + 1.5 * SEMITONE:
                fm.pitch = ref + 0.5 * SEMITONE
            elif end_kind == "lilt":
                fm.pitch = max(fm.pitch, voiced[-2].pitch + 0.8 * SEMITONE)
            elif end_kind in ("period", "ellipsis") and fm.pitch > ref:
                fm.pitch = ref - 0.5 * SEMITONE  # 言い切り・余韻は下げて終わる
    q.speed_scale = speed
    q.pitch_scale = e["pitch"]
    q.intonation_scale = e["intonation"]
    q.volume_scale = 1.0
    q.pre_phoneme_length = PRE_PHONEME
    q.post_phoneme_length = e["tail"]
    info.update(end=end_kind, speed=speed, intonation=e["intonation"], pitch=e["pitch"])
    return q, info


def prosody_json(q, info: dict) -> dict:
    """アクセント句ごとのピッチ（Hz）・長さ（秒）"""
    out = []
    for ap in q.accent_phrases:
        ms = ap.moras
        dur = sum((m.consonant_length or 0) + m.vowel_length for m in ms)
        pitches = [round(math.exp(m.pitch), 1) if m.pitch > 0 else 0 for m in ms]
        out.append({
            "kana": "".join(m.text for m in ms),
            "accent": ap.accent,
            "interrogative": ap.is_interrogative,
            "pitch_hz": pitches,
            "dur_s": round(dur / q.speed_scale, 3),
            "pause_s": round((_pause_len(ap) or 0) / q.speed_scale, 3) if _pause_len(ap) is not None else None,
        })
    return {**info, "kana": q.kana, "phrases": out}


def synth_line(synth, line: dict, ov: dict | None = None) -> tuple[bytes, dict]:
    q, info = make_query(synth, line, ov)
    # 編集後のアクセントで音高・長さを再推定しないよう、そのまま合成（kana 上書き時は create 時に推定済み）
    return synth.synthesis(q, STYLE_ID), prosody_json(q, info)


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
    ap.add_argument("--dump", action="store_true", help="合成せず tools/voice_prosody.json だけ書き出す")
    ap.add_argument("--formats", default="ogg,mp3", help="ogg,mp3,wav のカンマ区切り")
    ap.add_argument("--vvm", default="0.vvm", help="読み込む VVM（カンマ区切り）")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    formats = [f.strip() for f in args.formats.split(",") if f.strip()]
    overrides = load_overrides()

    if args.samples:
        lines = SAMPLES
    else:
        lines = json.loads(Path(args.lines).read_text(encoding="utf-8"))
    if args.only:
        lines = [l for l in lines if l["id"] in set(args.only)]
    unknown = sorted(set(overrides) - {l["id"] for l in json.loads(Path(args.lines).read_text(encoding="utf-8"))})
    if unknown and not args.samples:
        print(f"[warn] voice_overrides.json に存在しない ID: {unknown}")

    manifest_path = out_dir / "manifest.json"
    manifest = {"version": 1, "speaker": SPEAKER_NAME, "styleId": STYLE_ID, "credit": CREDIT, "files": {}}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["files"].update(old.get("files", {}))
        except Exception:
            pass
    prosody = {}
    if PROSODY_OUT.exists() and not args.samples:
        try:
            prosody = json.loads(PROSODY_OUT.read_text(encoding="utf-8"))
        except Exception:
            prosody = {}

    synth = build_synth([v.strip() for v in args.vvm.split(",")])
    with tempfile.TemporaryDirectory() as td:
        for i, line in enumerate(lines, 1):
            vid = line["id"]
            ov = overrides.get(vid)
            dest = out_dir / vid
            if args.dump:
                q, info = make_query(synth, line, ov)
                prosody[vid] = {"text": line.get("text"), **prosody_json(q, info)}
                continue
            if not args.force and all(dest.with_suffix("." + f).exists() for f in formats):
                manifest["files"].setdefault(vid, formats)
                print(f"[{i}/{len(lines)}] skip {vid}")
                continue
            wav_bytes, pj = synth_line(synth, line, ov)
            prosody[vid] = {"text": line.get("text"), **pj}
            tmp = Path(td) / f"{vid}.wav"
            tmp.write_bytes(wav_bytes)
            manifest["files"][vid] = encode(tmp, dest, formats)
            print(f"[{i}/{len(lines)}] {vid} ({pj['source']}): {pj['kana']}")

    if not args.samples:
        PROSODY_OUT.write_text(json.dumps(dict(sorted(prosody.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"prosody: {PROSODY_OUT}")
    if not args.dump:
        manifest["files"] = dict(sorted(manifest["files"].items()))
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"manifest: {manifest_path} ({len(manifest['files'])} entries)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
