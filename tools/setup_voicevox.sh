#!/usr/bin/env bash
# VOICEVOX CORE (Python) を CPU で動かすための環境構築。
# 公式ダウンローダーは GitHub API を叩くため、レート制限/プロキシ環境で失敗しやすい。
# ここでは GitHub Releases の固定 URL から直接取得する（API 不要）。
#
#   bash tools/setup_voicevox.sh            # tools/.voicevox/ に展開し venv を作成
#   VVM_FILES="0.vvm 1.vvm" bash tools/setup_voicevox.sh   # 追加のモデルも取得
#
# 取得物と利用規約:
#   - voicevox_core wheel (MIT)              https://github.com/VOICEVOX/voicevox_core
#   - VOICEVOX ONNX Runtime (独自規約: VOICEVOX ONNX Runtime 利用規約)  VOICEVOX/onnxruntime-builder
#   - VVM 音声モデル (VOICEVOX 音声モデル利用規約 + 各音声ライブラリ規約)  VOICEVOX/voicevox_vvm
#   - Open JTalk 辞書 (Modified BSD)          r9y9/open_jtalk
# このスクリプトを実行することは、上記の利用規約（特に VVM の TERMS.txt）に同意することを意味します。
set -euo pipefail

CORE_VERSION="${CORE_VERSION:-0.17.1}"
ORT_VERSION="${ORT_VERSION:-1.17.3}"
VVM_VERSION="${VVM_VERSION:-0.17.1}"
VVM_FILES="${VVM_FILES:-0.vvm}"
DICT_URL="https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz"

ROOT="$(cd "$(dirname "$0")" && pwd)/.voicevox"
mkdir -p "$ROOT/vvms" "$ROOT/dl"
cd "$ROOT"

# 検証済みは Linux x86_64 のみ（他プラットフォームのファイル名は推定。失敗したら公式ダウンローダーを使用）
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) WHEEL_PLAT="manylinux_2_34_x86_64"; ORT_PLAT="linux-x64" ;;
  Linux-aarch64) WHEEL_PLAT="manylinux_2_34_aarch64"; ORT_PLAT="linux-arm64" ;;
  Darwin-arm64) WHEEL_PLAT="macosx_11_0_arm64"; ORT_PLAT="osx-arm64" ;;
  Darwin-x86_64) WHEEL_PLAT="macosx_10_12_x86_64"; ORT_PLAT="osx-x64" ;;
  *) echo "unsupported platform $(uname -s)-$(uname -m)"; exit 1 ;;
esac

GH="https://github.com"
fetch() { # url dest
  if [ ! -s "$2" ]; then
    echo "download: $1"
    curl -sSfL --retry 3 "$1" -o "$2.part" && mv "$2.part" "$2"
  fi
}

WHEEL="voicevox_core-${CORE_VERSION}-cp310-abi3-${WHEEL_PLAT}.whl"
fetch "$GH/VOICEVOX/voicevox_core/releases/download/${CORE_VERSION}/${WHEEL}" "dl/${WHEEL}"
fetch "$GH/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-${ORT_VERSION}/voicevox_onnxruntime-${ORT_PLAT}-${ORT_VERSION}.tgz" "dl/ort.tgz"
fetch "$DICT_URL" "dl/dict.tgz"
fetch "$GH/VOICEVOX/voicevox_vvm/releases/download/${VVM_VERSION}/TERMS.txt" "vvms/TERMS.txt"
fetch "$GH/VOICEVOX/voicevox_vvm/releases/download/${VVM_VERSION}/README.txt" "vvms/README.txt"
for f in $VVM_FILES; do
  fetch "$GH/VOICEVOX/voicevox_vvm/releases/download/${VVM_VERSION}/${f}" "vvms/${f}"
done

[ -d onnxruntime ] || { mkdir -p onnxruntime && tar xzf dl/ort.tgz -C onnxruntime --strip-components=1; }
[ -d dict ] || { mkdir -p dict && tar xzf dl/dict.tgz -C dict; }

if [ ! -x venv/bin/python ]; then
  python3 -m venv venv
fi
venv/bin/pip install -q --upgrade "dl/${WHEEL}"
echo "OK: $ROOT"
echo "next: node tools/export_voice_lines.mjs && tools/.voicevox/venv/bin/python tools/gen_voice.py"
