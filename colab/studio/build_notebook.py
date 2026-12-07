#!/usr/bin/env python3
"""
colab/asset_studio.ipynb（一括生成）と colab/asset_worker.ipynb（常駐ワーカー）を生成する。studio/*.py を %%writefile セルとして埋め込むので、
ノートブックは単体で完結する（clone したブランチに studio/ が無くても動く）。

    python3 colab/studio/build_notebook.py        # → colab/asset_studio.ipynb, colab/asset_worker.ipynb
"""
from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "asset_studio.ipynb"
OUT_WORKER = HERE.parent / "asset_worker.ipynb"
ACE_STEP_COMMIT = "1bee4c9f5b43e30995f8d4d33b3919197ce1bd68"  # 2026-02-15 時点の main（動作確認したソース）


def md(src: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": src.strip("\n").splitlines(keepends=True)}


def code(src: str, title: str | None = None) -> dict:
    s = src.strip("\n")
    if title:
        s = f"#@title {title}\n" + s
    return {"cell_type": "code", "metadata": {"cellView": "form"} if title else {}, "execution_count": None,
            "outputs": [], "source": s.splitlines(keepends=True)}


def writefile(name: str) -> dict:
    body = (HERE / name).read_text(encoding="utf-8")
    return {"cell_type": "code", "metadata": {"cellView": "code", "collapsed": True}, "execution_count": None, "outputs": [],
            "source": (f"%%writefile /content/studio/{name}\n" + body).splitlines(keepends=True)}


INTRO = r"""
# 🌙 ほしくずパレード アセットスタジオ（Colab L4）

ミルティの **立ち絵（表情 9 種 + 衣装 4 種×3 表情）**・**タイトル背景**・**BGM 3 曲** を自動生成し、
GitHub の新しいブランチ `assets/colab-<日時>` に push します。

## やること（3 ステップ）
1. **ランタイム → ランタイムのタイプを変更 → 「L4 GPU」** を選んで保存
2. **ランタイム → すべてのセルを実行**（Ctrl+F9）
3. 最初に出る入力欄に **GitHub トークン** を貼り付けて Enter（画面にもノートにも残りません）

あとは放っておけば完了します（目安 **40〜60 分**。モデルのダウンロード込み）。
最後のセルに **push したブランチ名** と結果の一覧が表示されるので、それをテックリードに伝えてください。

- 立ち絵と BGM は別々に push します。片方が失敗しても、もう片方は push されます。
- トークンは `repo`（Contents: Read and write）権限のある GitHub の Personal Access Token を使ってください。
- 途中で止まったときは、エラーの直前に「❌」「[warn]」付きの説明が出ます。

## 使うモデルとライセンス
| 用途 | モデル / ツール | ライセンス |
|---|---|---|
| 立ち絵・背景 | `cagliostrolab/animagine-xl-4.0`（SDXL 系） | CreativeML Open RAIL++-M（商用可・利用制限条項あり） |
| VAE（fp16 安定化） | `madebyollin/sdxl-vae-fp16-fix` | MIT |
| 自動スコア | `openai/clip-vit-large-patch14` | MIT |
| 背景除去 | rembg `isnet-anime` | MIT（rembg）/ Apache-2.0（IS-Net） |
| BGM | ACE-Step v1 3.5B（`ACE-Step/ACE-Step-v1-3.5B`） | Apache-2.0 |
| ボーカル混入チェック | demucs `htdemucs` | MIT |

**キャラクター改変義務**：既存キャラクター名・作品名・作家名はプロンプトに一切入れていません（外見設定 docs/CHARACTER_WORLD.md 2-2 のみ）。
採用前に `colab_out/preview_chara.jpg` を目視し、既存キャラクターに酷似していないか確認してください。
"""

SETTINGS = r"""
REPO = "shinaaaaa/ai-game-dev-battle-s1-claude_code"  #@param {type:"string"}
#@markdown clone するブランチ（無ければ既定ブランチ）
BASE_BRANCH = "claude/stoic-brahmagupta-o6ivvn"  #@param {type:"string"}
#@markdown 生成するもの
DO_CHARA = True  #@param {type:"boolean"}
DO_BG = True  #@param {type:"boolean"}
DO_BGM = True  #@param {type:"boolean"}
#@markdown 候補数（多いほど良い 1 枚を選びやすいが時間がかかる）
N_BASE = 8  #@param {type:"integer"}
N_CAND = 4  #@param {type:"integer"}
BGM_CANDIDATES = 2  #@param {type:"integer"}
#@markdown 動作確認用の短縮モード（候補数を減らす）
QUICK_TEST = False  #@param {type:"boolean"}
ACE_STEP_COMMIT = "__ACE__"
"""

GPU_TOKEN = r"""
import os, sys, json, subprocess, getpass, datetime, urllib.request, urllib.error

STATUS = {}  # ステージごとの結果（最後に表示）

# --- GPU 確認 ---
try:
    smi = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
                         capture_output=True, text=True, timeout=30).stdout.strip()
except Exception:
    smi = ""
if not smi:
    raise SystemExit("❌ GPU が見つかりません。メニューの「ランタイム → ランタイムのタイプを変更」で L4 GPU を選び、"
                     "「ランタイム → すべてのセルを実行」をやり直してください。")
print("GPU:", smi)
try:
    vram_gb = float(smi.split(",")[1].strip().split()[0]) / 1024
except Exception:
    vram_gb = 0
if "L4" not in smi:
    print(f"⚠️ L4 ではありません（{smi}）。VRAM {vram_gb:.0f}GB で続行します。16GB 未満だと失敗することがあります。")

# --- GitHub トークン ---
TOKEN = getpass.getpass("GitHub トークンを貼り付けて Enter: ").strip()
if not TOKEN:
    raise SystemExit("❌ トークンが空です。このセルをもう一度実行してください。")

def gh_api(path):
    req = urllib.request.Request(f"https://api.github.com{path}",
                                 headers={"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

try:
    info = gh_api(f"/repos/{REPO}")
    # API の permissions.push は「ユーザーの権限」。トークン自体が書けるかは git の受信口で確かめる
    import base64 as _b64
    _auth = _b64.b64encode(f"x-access-token:{TOKEN}".encode()).decode()
    try:
        with urllib.request.urlopen(urllib.request.Request(
                f"https://github.com/{REPO}.git/info/refs?service=git-receive-pack",
                headers={"Authorization": f"Basic {_auth}", "User-Agent": "git/2.40"}), timeout=30) as _r:
            can_push = _r.status == 200
    except urllib.error.HTTPError as _e:
        can_push = False if _e.code in (401, 403, 404) else bool(info.get("permissions", {}).get("push"))
    print("GitHub: リポジトリ確認 OK", "(push 権限あり)" if can_push else "")
    if not can_push:
        raise SystemExit("❌ このトークンにはこのリポジトリへの書き込み（push）権限がありません。\n"
                         f"   Fine-grained token なら Repository access に {REPO} を含め、"
                         "Repository permissions → Contents を「Read and write」に（Classic token ならスコープ repo）して作り直し、"
                         "このセルだけ再実行してください（ページの再読み込みは不要）。")
except urllib.error.HTTPError as e:
    raise SystemExit(f"❌ トークンの確認に失敗しました（HTTP {e.code}）。トークンが正しいか（期限切れ・コピー漏れがないか）確認して、"
                     "このセルからやり直してください。")
except Exception as e:
    print(f"⚠️ GitHub API に接続できませんでした: {e!r}")

# --- Hugging Face トークン（任意。Colab の「シークレット」に HF_TOKEN があれば使う。無くても公開モデルは取得可） ---
try:
    from google.colab import userdata
    _hf = userdata.get("HF_TOKEN")
    if _hf:
        os.environ["HF_TOKEN"] = _hf
        print("HF_TOKEN: Colab シークレットから設定しました")
except Exception:
    pass

"""

PUSH_BRANCH_SRC = r"""
JST = datetime.timezone(datetime.timedelta(hours=9))
STAMP = datetime.datetime.now(JST).strftime("%Y%m%d-%H%M")
PUSH_BRANCH = f"assets/colab-{STAMP}"
print("push 先ブランチ:", PUSH_BRANCH)
"""

HELPERS = r"""
import shlex, time

STUDIO = "/content/studio"
os.makedirs(STUDIO, exist_ok=True)

def _mask(s):
    return s.replace(TOKEN, "***") if TOKEN else s

def sh(cmd, cwd=None, check=True, quiet=False):
    # シェル実行（出力中のトークンは *** に置換）
    if not quiet:
        print("$", _mask(cmd))
    r = subprocess.run(cmd, shell=True, cwd=cwd, text=True, capture_output=True)
    out = _mask((r.stdout or "") + (r.stderr or ""))
    if out.strip() and not quiet:
        print(out[-4000:])
    if check and r.returncode != 0:
        raise RuntimeError(f"command failed ({r.returncode}): {_mask(cmd)}")
    return r

def run_stream(args, env=None, cwd=None):
    # 長い処理をログを流しながら実行し、終了コードを返す
    print("$", _mask(" ".join(shlex.quote(a) for a in args)))
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env, cwd=cwd, bufsize=1)
    for line in p.stdout:
        line = _mask(line.rstrip("\n").split("\r")[-1])
        # 進捗バー（tqdm）の途中経過は間引き、100% の行だけ出す
        if "%|" in line and "100%" not in line:
            continue
        print(line, flush=True)
    return p.wait()

"""

CLONE = r"""
WORK = "/content/repo"

def commit_and_push(paths, title, body):
    # 指定パスだけをコミットして PUSH_BRANCH に push。成功なら True
    sh("git add -A -- " + " ".join(shlex.quote(p) for p in paths), cwd=WORK, check=False)
    if not sh("git diff --cached --name-only", cwd=WORK, quiet=True).stdout.strip():
        print("（コミットする変更なし）")
        return False
    sh(f"git commit -q -m {shlex.quote(title)} -m {shlex.quote(body)}", cwd=WORK)
    url = f"https://x-access-token:{TOKEN}@github.com/{REPO}.git"
    for i in range(3):
        r = sh(f"git push -q {url} HEAD:refs/heads/{PUSH_BRANCH}", cwd=WORK, check=False)
        if r.returncode == 0:
            print(f"✅ push 完了: {PUSH_BRANCH}")
            return True
        print(f"push 失敗（{i + 1}/3）。10 秒後に再試行 …")
        time.sleep(10)
    print("❌ push に失敗しました。トークンの権限（Contents: Read and write）を確認してください。生成物は Colab 上の /content/repo に残っています。")
    return False

if os.path.exists(WORK):
    sh(f"rm -rf {WORK}")
r = sh(f"git clone -q --depth 1 -b {shlex.quote(BASE_BRANCH)} https://github.com/{REPO}.git {WORK}", check=False)
if r.returncode != 0:
    print(f"⚠️ ブランチ {BASE_BRANCH} が見つからないので既定ブランチを clone します")
    sh(f"git clone -q --depth 1 https://github.com/{REPO}.git {WORK}")
sh("git config user.name 'colab-asset-studio'", cwd=WORK)
sh("git config user.email 'colab-asset-studio@users.noreply.github.com'", cwd=WORK)
sh(f"git checkout -q -b {PUSH_BRANCH}", cwd=WORK)
print(sh("git log --oneline -1", cwd=WORK, quiet=True).stdout)
"""

IMAGE_LIBS = r"""
def install_image_libs():
    print("📦 画像生成ライブラリをインストール中 …（約 1〜2 分）")
    # Colab の transformers が 4.x なら huggingface_hub<1.0 と両立する diffusers を選ぶ（本体の環境を壊さない）
    try:
        import transformers as _tf
        _tf_major = int(_tf.__version__.split(".")[0])
    except Exception:
        _tf_major = 0
    _diff = "'diffusers>=0.32,<0.38' 'huggingface_hub<1.0'" if _tf_major == 4 else "-U diffusers"
    if _tf_major == 0:
        _diff += " transformers"
    r = sh(f"{sys.executable} -m pip install -q {_diff} accelerate safetensors 'rembg[cpu]' scipy", check=False, quiet=True)
    if r.returncode != 0:
        print(_mask(r.stdout + r.stderr)[-3000:])
        print("⚠️ pip install でエラーが出ました。インストール済みのもので続行します。")
"""

CHARA_RUN = r"""
if not DO_CHARA:
    print("DO_CHARA=False のためスキップ")
    STATUS["chara"] = "skipped"
else:
    install_image_libs()
    args = [sys.executable, f"{STUDIO}/chara_gen.py", "--repo", WORK, "--n-base", str(N_BASE), "--n-cand", str(N_CAND)]
    if not DO_BG:
        args.append("--no-bg")
    if QUICK_TEST:
        args.append("--quick")
    rc = run_stream(args, env={**os.environ, "PYTHONUNBUFFERED": "1"})
    n = len([f for f in os.listdir(f"{WORK}/public/assets/chara") if f.endswith(".webp")]) if os.path.isdir(f"{WORK}/public/assets/chara") else 0
    print(f"\n立ち絵ステージ: 終了コード {rc}, WebP {n} 枚")
    if n:
        pushed = commit_and_push(
            ["public/assets/chara", "public/assets/bg", "colab_out"],
            "assets(chara): ミルティ立ち絵（表情9種＋衣装4種×3表情）とタイトル背景を生成",
            "colab/asset_studio.ipynb により自動生成。\n"
            "Animagine XL 4.0 (cagliostrolab/animagine-xl-4.0, CreativeML Open RAIL++-M) + rembg isnet-anime。\n"
            "一覧: colab_out/preview_chara.jpg / スコア: colab_out/report_chara.json")
        STATUS["chara"] = f"{n} 枚" + (" → push 済み" if pushed else " → push 失敗")
    else:
        STATUS["chara"] = f"失敗（終了コード {rc}）"
    try:
        from IPython.display import Image as _Img, display
        if os.path.exists(f"{WORK}/colab_out/preview_chara.jpg"):
            display(_Img(filename=f"{WORK}/colab_out/preview_chara.jpg", width=1100))
    except Exception:
        pass
"""

ACE_ENV = r"""
ACE_PY = "/content/ace_venv/bin/python"
ACE_PKGS = [
    # ACE-Step の requirements.txt で検証済みの版に合わせる（venv 内だけで有効。Colab 本体の版は変えない）
    "transformers==4.50.0", "accelerate==1.6.0", "diffusers==0.33.1", "huggingface_hub>=0.30,<1.0",
    "librosa==0.11.0", "soundfile", "loguru", "pypinyin==0.53.0", "py3langid==0.3.0", "hangul-romanize==0.1.0",
    "num2words==0.5.14", "spacy", "cutlet", "fugashi[unidic-lite]", "click",
    # 後処理・自動評価
    "pyloudnorm", "scipy", "demucs==4.1.0",
]

def make_ace_env():
    # Colab の torch / torchaudio を共有する venv を作り、ACE-Step と依存を入れる
    if not os.path.exists(ACE_PY):
        r = sh(f"{sys.executable} -m venv --system-site-packages /content/ace_venv", check=False)
        if r.returncode != 0 or not os.path.exists(ACE_PY):
            print("venv が使えないので virtualenv で作成します")
            sh("rm -rf /content/ace_venv")
            sh(f"{sys.executable} -m pip install -q virtualenv")
            sh(f"{sys.executable} -m virtualenv -q --system-site-packages /content/ace_venv")
    pip = f"{ACE_PY} -m pip install -q"
    sh(f"{pip} --no-deps 'git+https://github.com/ace-step/ACE-Step.git@{ACE_STEP_COMMIT}'", quiet=True)
    r = sh(pip + " " + " ".join(shlex.quote(p) for p in ACE_PKGS), check=False, quiet=True)
    if r.returncode != 0:
        print(_mask(r.stdout + r.stderr)[-3000:])
        print("⚠️ 依存のインストールでエラー。可能な範囲で続行します")
    sh(f"{ACE_PY} -c 'import torch, acestep, transformers, diffusers; print(\"torch\", torch.__version__, \"transformers\", transformers.__version__, \"diffusers\", diffusers.__version__)'", check=False)
"""

BGM_RUN = r"""

if not DO_BGM:
    print("DO_BGM=False のためスキップ")
    STATUS["bgm"] = "skipped"
else:
    rc = -1
    try:
        print("📦 ACE-Step の環境を作成中 …（約 2〜4 分）")
        make_ace_env()
        args = [ACE_PY, f"{STUDIO}/bgm_gen.py", "--repo", WORK, "--work", "/content/bgm_work",
                "--candidates", str(1 if QUICK_TEST else BGM_CANDIDATES)]
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "TOKENIZERS_PARALLELISM": "false"}
        rc = run_stream(args, env=env, cwd=STUDIO)
        if rc == 3:
            print("\n🔁 ACE-Step の読み込みに失敗したので、公式 requirements.txt どおりの依存で入れ直して再試行します")
            sh(f"{ACE_PY} -m pip install -q 'git+https://github.com/ace-step/ACE-Step.git@{ACE_STEP_COMMIT}'", check=False, quiet=True)
            rc = run_stream(args, env=env, cwd=STUDIO)
    except Exception as e:
        print("❌ BGM ステージでエラー:", _mask(repr(e)))
    files = sorted(f for f in os.listdir(f"{WORK}/public/assets/bgm") if f.endswith((".ogg", ".mp3"))) if os.path.isdir(f"{WORK}/public/assets/bgm") else []
    print(f"\nBGM ステージ: 終了コード {rc}, ファイル {files}")
    if files:
        pushed = commit_and_push(
            ["public/assets/bgm", "colab_out"],
            "assets(bgm): ACE-Step によるループ BGM（title / main / fever）を生成",
            "colab/asset_studio.ipynb により自動生成。ACE-Step v1 3.5B (Apache-2.0)、[instrumental]。\n"
            "拍に合わせたループ点（manifest.json の loops）・-14 LUFS 正規化・Opus 112k + MP3 128k。\n"
            "指標: colab_out/report_bgm.json")
        STATUS["bgm"] = ", ".join(files) + (" → push 済み" if pushed else " → push 失敗")
        try:
            from IPython.display import Audio, display
            for f in files:
                if f.endswith(".ogg"):
                    print(f); display(Audio(f"{WORK}/public/assets/bgm/{f}"))
        except Exception:
            pass
    else:
        STATUS["bgm"] = f"失敗（終了コード {rc}）"
"""

SUMMARY = r"""
print("=" * 60)
print("🏁 完了")
print("push 先ブランチ:", PUSH_BRANCH)
print(f"URL: https://github.com/{REPO}/tree/{PUSH_BRANCH}")
for k, v in STATUS.items():
    print(f"  - {k}: {v}")
print("=" * 60)
print("このブランチ名をテックリードに伝えてください。")
TOKEN = ""  # メモリからも消す
"""


def build() -> dict:
    cells = [
        md(INTRO),
        code(SETTINGS.replace("__ACE__", ACE_STEP_COMMIT), "⚙️ 設定（通常は変更不要）"),
        code(GPU_TOKEN + PUSH_BRANCH_SRC, "🔑 GPU 確認と GitHub トークン入力"),
        code(HELPERS + CLONE + IMAGE_LIBS + ACE_ENV, "📥 リポジトリを取得してブランチを作成"),
        md("### 生成スクリプト（下の 3 セルはファイルを書き出すだけです）"),
        writefile("audio_post.py"),
        writefile("chara_gen.py"),
        writefile("bgm_gen.py"),
        md("### 🎨 立ち絵・背景（Animagine XL 4.0）"),
        code(CHARA_RUN, "🎨 立ち絵・背景を生成して push（約 15〜25 分）"),
        md("### 🎵 BGM（ACE-Step）"),
        code(BGM_RUN, "🎵 BGM を生成して push（約 15〜25 分）"),
        code(SUMMARY, "🏁 結果"),
    ]
    return _nb(cells, "asset_studio.ipynb")


# ============================================================================ asset_worker.ipynb（常駐ワーカー）
W_INTRO = r"""
# 🤖 ほしくずパレード アセットワーカー（Colab L4 推奨・常駐）

起動すると画像モデルを 1 回だけ読み込み、GitHub のジョブ用ブランチ **`colab-jobs`** を 45 秒ごとに確認して、
届いたジョブ（立ち絵の表情・衣装・背景・BGM）を 1 件ずつ生成し、結果をブランチ（既定 `assets/colab-jobs`）に push します。
ジョブはテックリードが `node tools/colab_job.mjs ...` で投入します。**オーナーは起動して放っておくだけ**です。

## やること（4 ステップ）
1. **ランタイム → ランタイムのタイプを変更 → 「L4 GPU」** を選んで保存
2. **ランタイム → すべてのセルを実行**（Ctrl+F9）
3. 最初に出る入力欄に **GitHub トークン** を貼り付けて Enter（画面にもノートにも残りません）
4. **このタブを開いたままにする**（最後のセルが動き続けます。止まって見えても正常です）

- 準備（ライブラリとモデルの読み込み）に 5〜8 分かかります。最後のセルに「👀 … を 45 秒ごとに確認します」と出たら準備完了です。
- **ページの再読み込みは不要です**（GPU の枠を取り直さずに済みます）。
  - スクリプトの修正：テックリードが GitHub に push して再起動を依頼すると、最後のセルが自動で最新版を取り込んで起動し直します。**オーナーの操作は不要**です。
  - トークンを入れ直す：■ で最後のセルを止める → 「🔑」セルだけ再実行 → 最後の「🤖」セルを再実行。
  - 設定を変える：■ で止める → 「⚙️」セルを変更して再実行 →（BGM を有効にしたなら「📦」セルも）→ 「🤖」セルを再実行。
- 切断されてランタイムが消えたときだけ、もう一度「すべてのセルを実行」してください。途中だったジョブは自動でやり直されます（最大 3 回）。
- 止めたいときは ■（実行停止）を押すか、タブを閉じてください。処理中のジョブは次の起動時にやり直されます。
- トークンは `repo`（Contents: Read and write）権限のある GitHub の Personal Access Token を使ってください。

## 使うモデルとライセンス
| 用途 | モデル / ツール | ライセンス |
|---|---|---|
| 立ち絵・背景 | `cagliostrolab/animagine-xl-4.0`（SDXL 系） | CreativeML Open RAIL++-M |
| VAE（fp16 安定化） | `madebyollin/sdxl-vae-fp16-fix` | MIT |
| 自動スコア | `openai/clip-vit-large-patch14` | MIT |
| 顔検出 | `nagadomi/lbpcascade_animeface` | MIT |
| 背景除去 | rembg `isnet-anime` | MIT / Apache-2.0 |
| BGM | ACE-Step v1 3.5B | Apache-2.0 |
| ボーカル混入チェック | demucs `htdemucs` | MIT |
"""

W_SETTINGS = r"""
REPO = "shinaaaaa/ai-game-dev-battle-s1-claude_code"  #@param {type:"string"}
#@markdown ジョブ確認の間隔（秒、30〜60）
POLL_SEC = 45  #@param {type:"integer"}
#@markdown BGM ジョブを流すときだけオン（ACE-Step の準備に約 3 分。立ち絵・衣装だけならオフのままで OK）
PREPARE_BGM = False  #@param {type:"boolean"}
ACE_STEP_COMMIT = "__ACE__"
"""

W_PREPARE = r"""
install_image_libs()
ACE_OK = False
if PREPARE_BGM:
    try:
        print("📦 ACE-Step の環境を作成中 …（約 2〜4 分）")
        make_ace_env()
        ACE_OK = os.path.exists(ACE_PY)
    except Exception as e:
        print("⚠️ ACE-Step の準備に失敗しました（BGM ジョブは失敗扱いになります）:", _mask(repr(e)))
print("準備 OK" + ("（BGM あり）" if ACE_OK else "（BGM なし）"))
"""

W_RUN = r"""
# ワーカー本体。起動のたびに GitHub（main）から最新のスクリプトを取り込む（取れなければ上のセルで書き出した版を使う）。
# - テックリードが修正を push して再起動を依頼すると、ここで自動的に最新版に入れ替わる（ノートの再読み込みは不要）
# - 異常終了したら 30 秒後に自動で起動し直す
import urllib.request
STUDIO_FILES = ["audio_post.py", "chara_gen.py", "bgm_gen.py", "worker.py"]

def update_scripts():
    got = []
    for f in STUDIO_FILES:
        url = f"https://raw.githubusercontent.com/{REPO}/main/colab/studio/{f}?t={int(time.time())}"
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                body = r.read()
            if len(body) > 200:
                compile(body, f, "exec")  # 壊れたファイルは使わない
                open(f"{STUDIO}/{f}", "wb").write(body)
                got.append(f)
        except Exception as e:
            print(f"  ⚠️ {f} の更新に失敗（手元の版を使います）: {e!r}")
    print("🔄 最新スクリプトを取り込みました:", ", ".join(got) if got else "なし")

crashes = 0
while crashes < 20:
    update_scripts()
    env = {**os.environ, "PYTHONUNBUFFERED": "1", "GH_TOKEN": TOKEN, "TOKENIZERS_PARALLELISM": "false"}
    args = [sys.executable, "-u", f"{STUDIO}/worker.py", "--repo-slug", REPO, "--root", "/content/worker", "--poll", str(POLL_SEC)]
    if ACE_OK:
        args += ["--ace-python", ACE_PY]
    rc = run_stream(args, env=env, cwd=STUDIO)
    if rc == 75:
        print("\n🔄 依頼により再起動します")
        continue
    if rc == 77:
        print("\n❌ GitHub トークンに書き込み権限がありません。ページは再読み込みせずに、次の順で直せます：\n"
              "   1. 「🔑 GitHub トークン」セルだけを再実行して、新しいトークンを入れる\n"
              "   2. この「🤖 ワーカー起動」セルを再実行する")
        break
    crashes += 1
    print(f"\n⚠️ ワーカーが終了しました（終了コード {rc}）。30 秒後に再起動します（{crashes}/20）")
    time.sleep(30)
else:
    print("❌ 再起動が続いたので停止しました。ログをテックリードに見せてください。")
"""


def build_worker() -> dict:
    cells = [
        md(W_INTRO),
        code(W_SETTINGS.replace("__ACE__", ACE_STEP_COMMIT), "⚙️ 設定（通常は変更不要）"),
        code(GPU_TOKEN, "🔑 GPU 確認と GitHub トークン（トークンを入れ直すときは、このセルだけ再実行）"),
        code(HELPERS + IMAGE_LIBS + ACE_ENV, "🧰 ヘルパー"),
        md("### ワーカーのスクリプト（下の 4 セルはファイルを書き出すだけです）"),
        writefile("audio_post.py"),
        writefile("chara_gen.py"),
        writefile("bgm_gen.py"),
        writefile("worker.py"),
        code(W_PREPARE, "📦 ライブラリの準備（約 3〜6 分）"),
        code(W_RUN, "🤖 ワーカー起動（このセルは動き続けます。タブを開いたままに）"),
    ]
    return _nb(cells, "asset_worker.ipynb")


def _nb(cells: list, name: str) -> dict:
    return {
        "cells": cells,
        "metadata": {
            "accelerator": "GPU",
            "colab": {"gpuType": "L4", "machine_shape": "hm", "provenance": [], "name": name},
            "kernelspec": {"display_name": "Python 3", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 0,
    }


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", OUT)
    OUT_WORKER.write_text(json.dumps(build_worker(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", OUT_WORKER)
