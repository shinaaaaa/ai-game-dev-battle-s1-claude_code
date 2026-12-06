# アセット生成パイプライン

『ほしくずパレード』の音・声・絵をどう作り、どこに置くか。

## 🌙 オーナー向け：Colab で立ち絵・背景・BGM を一括生成（3 ステップ）

ノートブック：`colab/asset_studio.ipynb`（GitHub 上で開き「Open in Colab」、または Colab の「ノートブックを開く → GitHub」で URL を指定）

1. **ランタイム → ランタイムのタイプを変更 → 「L4 GPU」** を選んで保存
2. **ランタイム → すべてのセルを実行**（Ctrl+F9）
3. 最初に出る入力欄に **GitHub トークン**（Contents: Read and write 権限）を貼り付けて Enter

あとは自動で進みます（目安 40〜60 分）。最後のセルに表示される **ブランチ名 `assets/colab-YYYYMMDD-HHMM`** をテックリードに伝えてください。
立ち絵と BGM は別々のコミットで push されるので、片方が失敗してももう片方は届きます。

### ノートブックがやること
| 順番 | 内容 |
|---|---|
| GPU 確認 | `nvidia-smi`。L4 以外でも続行（VRAM 16GB 未満は非推奨） |
| トークン | `getpass` で入力（ノート・ログに残さない）。GitHub API で push 権限を事前確認。HF トークンは不要（Colab シークレット `HF_TOKEN` があれば自動で使う） |
| clone | `https://github.com/shinaaaaa/ai-game-dev-battle-s1-claude_code`（`claude/stoic-brahmagupta-o6ivvn`、無ければ既定ブランチ）→ 新ブランチ `assets/colab-<JST日時>` |
| 立ち絵 | `colab/studio/chara_gen.py`（下記）→ commit → push |
| BGM | ACE-Step 専用 venv を作成 → `colab/studio/bgm_gen.py`（下記）→ commit → push |
| 結果 | push 先ブランチと各ステージの結果を表示 |

ノートブックは `colab/studio/build_notebook.py` が `colab/studio/*.py` を `%%writefile` セルとして埋め込んで生成する（**スクリプトを直したら `python3 colab/studio/build_notebook.py` を再実行**）。

### 立ち絵（Animagine XL 4.0）— `colab/studio/chara_gen.py`
- モデル：`cagliostrolab/animagine-xl-4.0`（diffusers, fp16）＋ VAE `madebyollin/sdxl-vae-fp16-fix`（fp16 での NaN/黒画像対策。取得できなければ同梱 VAE を自動 fp32 decode）。Euler a / 28 step / CFG 5 / 832x1216。L4 での VRAM は約 10〜12GB。
- **長文プロンプト対応**：SDXL の CLIP は 77 トークンで切り捨てるため、75 トークンずつ両テキストエンコーダでエンコードして連結した `prompt_embeds` を渡す（表情タグや品質タグが無視されない）。
- **一貫性**：同じプロンプト骨格・連番 seed で基準立ち絵（normal）を 8 枚 → 自動スコアで 1 枚選ぶ。
  - スコア = CLIP ViT-L/14 の画像-テキスト類似度（キャラ説明文・衣装説明文）− 構図ペナルティ（rembg 前景面積が 20〜58% から外れる／左右・上端で切れる／前景の塊が複数／重心が中央から外れる）
- **表情差分 9 種**：既定は「顔まわりだけインペイント」。lbpcascade_animeface（MIT）でアニメ顔を検出（失敗時は前景シルエットの頭頂から推定）→ 楕円マスク（顔枠の 1.2 倍、ぼかし 16px）→ SDXL inpaint（`padding_mask_crop` で顔周辺を高解像度に描く、strength 0.62〜0.80）→ マスクで元画像と合成（体・衣装・髪は 1px も変えない）。候補 4 枚ずつ、「顔の切り抜きと表情テキストの CLIP 類似度 − normal テキストとの類似度」×2.5 ＋ 基準画像との CLIP 画像類似度 ×0.3 − 構図ペナルティ で選ぶ。img2img 方式（strength 0.42〜0.58）も選べる。
- **衣装差分 4 種 × 3 表情**：`pajama`（星柄パジャマ）/ `magical`（魔法少女風パステルドレス）/ `gothic`（黒×深紫のゴシックロリィタ。パステル指定を外す）/ `yukata`（星と月の浴衣。ワンピース・洋服をネガティブに）。衣装ごとのネガティブあり。候補は「基準画像から img2img（0.80）」と「同じ seed の txt2img」を交互に作り、衣装テキスト類似度＋基準画像との類似度で選ぶ。その衣装 normal から smile / joy を顔インペイント。
- 背景除去：rembg `isnet-anime`（`post_process_mask` + `decontaminate`）→ 768x1152 に中央切り抜き → WebP 品質 85（200KB を超えたら品質を 5 ずつ下げる）。
- 出力：`public/assets/chara/milty_<expr>.webp`（default 衣装）、`milty_<outfit>_<expr>.webp`、再現用 `milty_generation.json`、
  一覧 `colab_out/preview_chara.jpg`、基準候補 `colab_out/preview_chara_base_candidates.jpg`、スコア `colab_out/report_chara.json`。
- タイトル背景（任意）：768x1344 で 3 候補 → CLIP で選択 → 1088x1920 に拡大して img2img（0.35）で描き込み → `public/assets/bg/title.webp`（1080x1920）。
- ⚠️ 現状の `src/ui/Chara.ts` は `png → svg` の順にしか探さないため、**WebP を表示するには UI 担当側で `webp` を候補に加える必要がある**。

### BGM（ACE-Step）— `colab/studio/bgm_gen.py` + `audio_post.py`
- ACE-Step v1 3.5B（`ACE-Step/ACE-Step-v1-3.5B`, Apache-2.0）。ソースは `github.com/ace-step/ACE-Step` の固定コミット。Colab 本体の torch を共有する venv（`--system-site-packages`）に、ACE-Step の requirements と同じ版（transformers 4.50.0 / diffusers 0.33.1 / accelerate 1.6.0 …）を入れて実行する（本体の画像生成環境と衝突させないため）。読み込みに失敗したら公式 requirements どおりに入れ直して 1 回だけ再試行。
- bf16、`overlapped_decode=True`、60 step / guidance 15 / APG / ERG(tag, diffusion)。保存は torchaudio ではなく soundfile（新しい torchaudio の save は torchcodec 依存で落ちやすいため置き換え）。
- 曲：`title`（オルゴール・グロッケン・84BPM・F）/ `main`（ゆめかわポップ・ベル・やさしいビート・116BPM・C）/ `fever`（4 つ打ち・アルペジオ・140BPM・D）。タグと歌詞の両方に `[instrumental]`。80〜92 秒で生成し、各曲 2 候補。
- 候補の自動選択（`report_bgm.json` に記録）：demucs `htdemucs` で分離したボーカル成分のミックス比（dB）と、ボーカルが目立つ 0.5 秒窓の割合を最優先で減点 → 短時間ラウドネス（3 秒窓）の標準偏差・無音窓の数 → ループ点の類似度。
- ループ化：librosa の拍検出（BPM ヒント付き）で、拍位置かつ小節（4 拍）単位の L0 < L1 を探す（ループ長 ≥ 45 秒前後、L1 は末尾 3 秒より前＝生成のエンディング/フェードを避ける）。L0・L1 前後 1 小節の log-mel + chroma の類似度と音量差で評価。
  書き出しは「L1 直前 0.6 秒（≤1 拍）を L0 直前と等パワークロスフェード → L1 直前 0.12 秒は L0 直前とサンプル一致 → L1 以降に L0 からの 1 秒を付加」。再生側は `loopStart=L0 / loopEnd=L1`（`manifest.json` の `loops`）。MP3 のエンコーダ遅延等で数十 ms ずれても継ぎ目は連続する。
- 音量：pyloudnorm で -14 LUFS（integrated）に合わせ、先読みリミッターでサンプルピーク -1.5 dBFS。
- エンコード：Ogg Opus 112kbps（48kHz）＋ MP3 128kbps（Safari 旧版向け）。1 曲あたり 約 1MB + 1.3MB。
- 出力：`public/assets/bgm/<id>.ogg|.mp3`、`public/assets/bgm/manifest.json`（`files` / `loops`（秒）/ `bpm`）。
- ランタイム：`AudioManager` は manifest を読み、`BgmFilePlayer` が `AudioBufferSourceNode.loop` + `loopStart/loopEnd` でループ、曲切替は 1.2 秒のほぼ等パワーのクロスフェード。ファイルが無い／デコード失敗時は合成 BGM にフォールバック。
- 後処理だけをローカルで試す：`python colab/studio/audio_post.py in.wav --id main --bpm 116 --out /tmp/bgm`（要 numpy / scipy / soundfile / librosa / pyloudnorm / ffmpeg）。

### ライセンス
| 素材 | 生成に使ったもの | ライセンス / 条件 |
|---|---|---|
| 立ち絵・背景 | Animagine XL 4.0（cagliostrolab） | **CreativeML Open RAIL++-M**：生成物の商用利用可。違法・有害用途の禁止など利用制限条項（Attachment A）を守ること。再配布時は同ライセンスの制限条項を引き継ぐ |
| 〃 | sdxl-vae-fp16-fix（madebyollin） | MIT |
| 〃（選別のみ） | CLIP ViT-L/14（OpenAI） | MIT |
| 〃（背景除去） | rembg / IS-Net anime | MIT / Apache-2.0 |
| BGM | ACE-Step v1 3.5B（ACE Studio & StepFun） | **Apache-2.0**：生成物の利用に制限なし。クレジットに「ACE-Step により生成」と明記 |
| 〃（選別のみ） | demucs htdemucs（Meta） | MIT |

## 🤖 常駐ワーカー：ジョブを投げて Colab に作らせる（`colab/asset_worker.ipynb`）

一括生成のあと「sad だけもっと泣き顔に」「gothic を作り直し」のような**部分的な作り直し**は、常駐ワーカーにジョブとして投げる。
オーナーの作業は起動だけ。ジョブの投入と結果の取り込みはテックリード（またはエージェント）が行う。

### オーナー向け（4 ステップ）
1. `colab/asset_worker.ipynb` を Colab で開き、**ランタイム → ランタイムのタイプを変更 → 「L4 GPU」**
2. **ランタイム → すべてのセルを実行**
3. **GitHub トークン**（Contents: Read and write）を貼り付けて Enter
4. **タブを開いたままにする**（最後のセルに「👀 colab-jobs の jobs/pending/ を 45 秒ごとに確認します」と出たら待機中）

切断されたら 2〜3 をやり直すだけ。途中だったジョブは自動でやり直される（最大 3 回）。

### しくみ
| | |
|---|---|
| キュー | ブランチ `colab-jobs`（他と履歴を共有しない orphan。無ければ CLI かワーカーが作る）。`jobs/pending/` → `running/` → `done/`、ログは `jobs/logs/<id>.json`、ワーカーの状態は `jobs/worker.json`（heartbeat：ジョブ開始・終了時と待機中 15 分ごと）。`jobs/PAUSE` があると新しいジョブを取らない |
| 取得 | 45 秒ごとに `git fetch`。`priority`（小さいほど先）→ `created_at` の順に 1 件取り、pending → running の移動を commit + push して確保（push が競合したら取り直し） |
| モデル | 起動時に Animagine XL 4.0 + CLIP + rembg を 1 回だけ読み込み、ジョブ間で使い回す。BGM は ACE-Step 用 venv の python で `bgm_gen.py --serve` を常駐させ、JSON 行で依頼（最初の BGM ジョブで読み込み）。画像 ↔ BGM が切り替わるときだけ、もう片方を GPU から降ろす |
| 結果 | ジョブの `branch`（既定 `assets/colab-jobs`）が既にあればその先端、無ければ `base`（既定 `claude/stoic-brahmagupta-o6ivvn`）から作り、生成物・`colab_out/preview_<id>.jpg`・`colab_out/jobs/<id>.json` を 1 コミットで push。**基準画像はそのブランチ上のもの**を使うので、同じブランチに続けて投げれば前のジョブの結果の上に積み上がる |
| 切断対策 | 生成物の push → ジョブを done へ、の順。途中で落ちたら running に残り、次の起動時に pending へ戻して優先実行（attempts ≥ 3 なら failed）。ワーカーは 1 台だけ動かす前提 |
| 失敗 | 例外はジョブ単位で捕まえて `done/`（status: failed, error, traceback）。ワーカー自体が落ちてもノートのセルが 30 秒後に再起動 |

### ジョブの投入（`tools/colab_job.mjs`）
`git` コマンドだけで `colab-jobs` を一時ディレクトリに取得 → `jobs/pending/<id>.json` を commit → push（競合時は 5 回まで取り直し）。push 先はこのリポジトリの `origin`（`--remote` で変更可）。

```bash
# 表情を強める（顔だけインペイント、表情ごとの強さ・タグ追加）
node tools/colab_job.mjs chara --expr sad,fever,surprise,sleepy \
  --strength sad=0.85,fever=0.88,surprise=0.82,sleepy=0.82 \
  --tags-extra "sad=streaming tears, crying, open mouth;sleepy=closed eyes, drooling" --cand 6
# 基準立ち絵から作り直す（角 1 本・リボン左手首だけの新プロンプトで normal を選び直し → 全表情）
node tools/colab_job.mjs chara --new-base --n-base 8 --expr all --note "角1本・左手首リボンで再生成"
# 衣装を強いプロンプトで作り直す（txt2img で形から変える）
node tools/colab_job.mjs outfit --outfit yukata --mode txt2img --cand 6
node tools/colab_job.mjs outfit --outfit gothic --strength 0.9 --extra "dark atmosphere" --neg "pink, pastel colors"
# 背景 / BGM
node tools/colab_job.mjs bg --name result --prompt "no humans, scenery, ..." --size 1080x1920
node tools/colab_job.mjs bgm --songs main --cand 3 --seed 777
node tools/colab_job.mjs bgm --song result --prompt "music box, calm, sparkling" --bpm 96 --duration 60
# その他
node tools/colab_job.mjs chara --expr sad --dry-run      # JSON を見るだけ
node tools/colab_job.mjs --file job.json                 # 手書き JSON
node tools/colab_job.mjs status [--logs <id>]            # キュー・ワーカー・最近の結果
node tools/colab_job.mjs pause | resume
node tools/colab_job.mjs restart                         # 最新スクリプトで再起動（下記）
```
**ノートの再読み込みは不要（GPU 枠を取り直さない）**：起動セル「🤖」は起動のたびに `main` の `colab/studio/*.py` を取り込む。
スクリプトを直したら main に反映 → `restart` を投入すれば、ワーカーは今のジョブを終えてから最新版で起動し直す。
トークン不備（push 権限なし）のときはワーカーが終了コード 77 で止まり、「🔑」セル→「🤖」セルの再実行だけで復帰できる。
共通：`--branch`（結果ブランチ）`--base`（結果ブランチが無いときの起点）`--note` `--priority` `--seed` `--cand` `--params '<JSON>'`（params に何でもマージ）。

### ジョブ JSON
```json
{ "id": "20261206-221500-chara-ab12", "type": "chara", "branch": "assets/colab-jobs",
  "base": "claude/stoic-brahmagupta-o6ivvn", "priority": 0, "note": "...", "created_at": "...",
  "params": { "expressions": ["sad"], "strength": {"sad": 0.85} } }
```
| type | params（すべて省略可。※は必須） |
|---|---|
| `chara`（表情） | `expressions`（既定: normal 以外の 8 種。衣装なら smile, joy）、`outfit`（既定 default。衣装の表情は `milty_<outfit>_normal` を基準に）、`new_base`（基準立ち絵を `n_base` 枚から選び直す）、`n_base`、`n_cand`（4）、`seed`、`method`（`inpaint_face` 顔だけ描き直し / `img2img` 全体）、`strength`（数値 or `{表情: 数値}`）、`mask_scale`（顔マスクの大きさ、1.2。大きくすると眉・前髪まで描き直す）、`prompt_extra` / `negative_extra`（文字列 or `{表情: 文字列}`）、`expr_tags`（`{表情: タグ}` 置き換え）、`expr_tags_extra`（`{表情: タグ}` 追加）、`clip_text`（`{表情: 選別用英文}`）、`reference`（基準画像のパス）、`name_suffix`（`_try2` などを付けて上書きせずに試す） |
| `outfit`（衣装） | ※`outfit`（既存 id か新しい id）、`outfit_tags` / `outfit_neg` / `clip_text`（新しい衣装には outfit_tags 必須。既存も上書き可）、`expressions`（既定 normal, smile, joy。normal を外すと既存の衣装 normal から表情だけ）、`mode`（`mixed` / `img2img` / `txt2img`）、`strength`（0.8）、`expr_strength`、`n_cand`、`seed`、`prompt_extra`、`negative_extra`、`method`、`mask_scale`、`reference`、`name_suffix` |
| `bg`（背景） | `name`（title）、`prompt`、`negative`、`size`（`[w,h]` or `"1080x1920"`）、`seed`、`n_cand`（3）、`hires_strength`（0.35）、`clip_text`、`max_kb`（450） |
| `bgm` | `songs`（`["main"]` または `{id: {prompt, prompt_extra, bpm, duration}}`。既存 id は既定値に上書き）、`candidates`（2）、`seed`、`no_demucs` |

結果：`jobs/done/<id>.json` の `result`（status / branch / commit / files / minutes / preview / error）。採用するときは結果ブランチを main 系にマージする。

### 第 1 回生成へのフィードバックと対応（プロンプト既定値も更新済み）
| 指摘 | 対応 |
|---|---|
| 表情差（sad / fever / surprise / sleepy）が弱い | 表情差分を「顔検出 → 楕円マスク → SDXL inpaint（strength 0.62〜0.80）」に変更。表情タグを強化（例 sad: crying, tears, frown, downturned eyebrows …）。候補は顔の切り抜きで CLIP 選別。ジョブで表情ごとの strength / タグ / マスクの大きさを指定可 |
| 角が 2 本（金と紫） | `headband with a single small white unicorn horn in the center`、ネガティブに `two horns, multiple horns, demon horns …` |
| 両手首にシュシュ | `single white ribbon tied on left wrist only, bare right wrist`、ネガティブに `scrunchie, scrunchies on both wrists, bracelets …` |
| gothic がパステル、yukata がワンピース | gothic: 黒×深紫のゴシックロリィタのタグを増やし、pastel の STYLE を外し、ネガティブに pastel colors。yukata: kimono, wrapped front collar, long wide sleeves, obi …、ネガティブに dress, western clothes, skirt。衣装の img2img を 0.72 → 0.80 |
| 髪はミント主体＋毛先ラベンダー | 採用（`mint green hair, gradient hair, lavender hair tips`） |

## 全体図

```
                    ┌──────────────── src/data/voice.ts (VOICE_LINES, シナリオ担当)
                    │
                    ▼
 tools/export_voice_lines.mjs ──► tools/voice_lines.json
                                      │
 tools/setup_voicevox.sh ──► tools/.voicevox/ (core wheel / ONNX Runtime / VVM / 辞書)
                                      │
                                      ▼
                            tools/gen_voice.py (VOICEVOX CORE, CPU)
                                      │  ffmpeg: Opus 32kbps + MP3 48kbps, loudnorm
                                      ▼
                public/assets/voice/<id>.ogg|.mp3 + manifest.json ──► AudioManager.playVoice()

 colab/voice_generation.ipynb     … 上記を Colab で実行し assets/voice-* ブランチへ push（バックアップ手段）
 colab/asset_studio.ipynb         … 【推奨】立ち絵（表情9＋衣装4×3）・タイトル背景・BGM 3 曲を一括生成し assets/colab-* へ push
colab/character_sprites.ipynb    … （旧）立ち絵のみ。asset_studio に統合済み

 src/audio/se.ts, songs.ts, bgm.ts … SE / BGM はすべて Web Audio のプログラム合成（ファイル不要）
 public/assets/bgm/<id>.ogg|.mp3  … 置けば合成 BGM より優先再生（AI 生成 BGM への差し替え口）
```

## 出力パス規約

| 種類 | パス | 備考 |
|---|---|---|
| ボイス | `public/assets/voice/<voiceId>.ogg` / `.mp3` | id は `VOICE_LINES[].id`（大文字可、英数と `_`）。ogg 非対応ブラウザ（旧 Safari）は mp3 を使う |
| ボイス一覧 | `public/assets/voice/manifest.json` | `{"files": {"<id>": ["ogg","mp3"]}}`。載っていない id は取得しない（404 を出さない） |
| 動作確認用 | `public/assets/voice/sample_*.ogg` | `gen_voice.py --samples` |
| BGM 差し替え | `public/assets/bgm/<title|main|fever>.ogg` / `.mp3` | 任意。`manifest.json`（`files` + `loops: {id: {start, end}}` 秒）があればそれに従い、無ければ ogg→mp3 の順に探す |
| 立ち絵 | `public/assets/chara/milty_<expression>.webp` | 768x1152 透過 WebP。expression = normal, smile, joy, surprise, wink, sleepy, sad, shy, fever |
| 立ち絵（衣装） | `public/assets/chara/milty_<outfit>_<expression>.webp` | outfit = pajama, magical, gothic, yukata / expression = normal, smile, joy |
| 背景 | `public/assets/bg/title.webp` | 1080x1920（タイトル） |
| 確認用 | `colab_out/preview_*.jpg`, `colab_out/report_*.json` | ゲームでは使わない（テックリード確認用） |

ランタイム側の URL はすべて `import.meta.env.BASE_URL` 起点（GitHub Pages のサブパス配信対応）。

## ボイス（VOICEVOX）

### コンテナ / ローカルでの生成（Linux x86_64 で動作確認済み）

**セリフを追加・変更したら（テックリードの再実行手順）**
```bash
bash tools/setup_voicevox.sh   # 初回のみ（tools/.voicevox/ は gitignore 済み）
node tools/export_voice_lines.mjs && tools/.voicevox/venv/bin/python tools/gen_voice.py --force
tools/.voicevox/venv/bin/python tools/voice_metrics.py   # 任意：客観指標（要 pip install numpy librosa soundfile を venv に）
```
- `--only v_tap_01 v_tap_02` で一部だけ、`--dump` で合成せず `tools/voice_prosody.json`（アクセント句ごとのピッチ Hz・長さ・ポーズ）だけ更新。
- 113 本で約 3 分（4 コア CPU）。
- バージョン：voicevox_core 0.17.1 / VOICEVOX ONNX Runtime 1.17.3 / VVM 0.17.1（`0.vvm` のみ使用）。公式ダウンローダーは GitHub API のレート制限で失敗しやすいので `setup_voicevox.sh` は固定 URL から取得。

**自然さのための処理（第2イテレーション, `tools/gen_voice.py`）**
| 問題（オーナー指摘：「間・抑揚が生成音声すぎる」） | 対処 |
|---|---|
| 読点のたびに約 0.4〜0.6 秒の無音（VOICEVOX 既定）＋句ごとに抑揚がリセット | 句読点の種類ごとにポーズ長を指定：読点 0.16 秒 / 文末記号（。！？）0.30 秒 / 「……」0.55 秒（話速で割る）。入力は改訂済みの `speech`（句切り少なめ） |
| 誤アクセント（複合語が 2 句に割れる、ひらがなの「つき」が頭高 など） | `tools/voice_overrides.json` に AquesTalk 風記法（`create_audio_query_from_kana`）で 27 本を修正。理由は各 `note` |
| 抑揚が平板／過剰 | 表情ごとに intonationScale 1.12〜1.35、話速 1.00〜1.15（`EXPRESSION` 表） |
| 語尾 | 「！」で終わる最終モーラの跳ね上がり（+1.5 半音超）を抑制、「♪」は軽く上げる、「。」「……」は下げて終える。最終モーラを 1.18 倍（「……」は 1.35 倍）に伸ばし、post_phoneme_length 0.18〜0.35 秒で余韻 |
| 長い文が一息 | 読点のない 20 モーラ超の区間は中央付近の句境界に 0.07 秒の息継ぎ |

**客観指標（`tools/voice_metrics.py`、同じ 72 本での before → after）**
| 指標 | before | after |
|---|---|---|
| 文中の無音の平均長 | 0.38 秒 | 0.19 秒 |
| 発話中に占める無音の割合 | 35.5% | 18.6% |
| 1 本あたりの無音区間数 | 3.0 | 2.4 |
| 疑問文以外で文末 F0 が +3 半音超跳ねる本数 | 1 | 0 |
| F0 の幅（10〜90%、半音） | 10.0 | 9.6 |
| 文末の余韻（最後の発声後の無音） | 0.11 秒 | 0.25 秒 |
- 「句読点より無音が多い」と判定されるもの（after 44/113）は、主に促音（っ）の閉鎖区間（60ms 以上）を数えているため。音を聴いて確認するのは人間（テックリード／オーナー）。
- 結果は `tools/voice_metrics.json`、合成パラメータは `tools/voice_prosody.json`。

**読みの直し方**：`src/data/voice.ts` の `speech`（シナリオ担当）を直すのが基本。アクセントや句切りだけの問題は `tools/voice_overrides.json` に `{"kana": "ホシウ'ラナイ、スタ'アト", "note": "..."}` を追加（`'` アクセント核の直後、`/` 句の区切り、`、` ポーズ、句末の `？` で疑問。平板は句末に `'`）。

### Colab での生成（バックアップ手段）

`colab/voice_generation.ipynb` を Colab で開き：
1. **ランタイム → すべてのセルを実行**（CPU で可）
2. **GitHub トークン**を入力（`getpass`。ノートには残らない。push 後に remote URL からも除去）
3. 表示されたブランチ名（`assets/voice-YYYYMMDD-HHMM`）をテックリードに伝える

※ ノートは `BASE_BRANCH` を clone して `tools/` のスクリプトを使うので、本ブランチ（`assets/audio-voice`）が統合済みであること。

### 話者の選定：春日部つむぎ（ノーマル, style_id = 8）

選定理由
- 明るく元気で可愛い少女声。ミルティ（見習い魔法菓子職人・明るくておっちょこちょい）のイメージに合う。
- VOICEVOX 同梱 `0.vvm` に含まれ、モデルが軽い（59MB）。
- **他キャラクター（オリジナルキャラ）の声としての使用は可とされている**（規約解説サイトで「他キャラへの声あてOK（配慮必須）」と整理。公式ページは下記の通り未直接確認）。
- 商用・非商用とも利用可（VOICEVOX 版音声）。ゲームでの利用に制限なし。

規約の要点（VVM 同梱 README/TERMS 0.17.1 および各規約ページの要約）
- **VOICEVOX 音声モデル 利用規約**：商用・非商用問わず利用可／アプリへの組み込み再配布可／生成音声の利用は各音声ライブラリの規約に従う／リバースエンジニアリング・第三者に不利益をもたらす行為・公序良俗に反する行為は禁止／**VOICEVOX を利用したことがわかるクレジット表記が必要**。
- **春日部つむぎ**：「VOICEVOX:春日部つむぎ」とクレジットを記載すれば商用・非商用で利用可。誹謗中傷・第三者に不快感を与えるもの・権利侵害・特定の思想/団体に関わるもの等は禁止。公式イラストを使った商品の販売は禁止（本作は公式イラストを使わないので該当なし）。MMVC 版音声は別規約（本作は VOICEVOX 版のみ使用）。
- **必要なクレジット**：`VOICEVOX:春日部つむぎ`（ゲーム内クレジット・README・ストア説明等）

候補として比較した話者
| 話者 | 判断 |
|---|---|
| 冥鳴ひまり | 別キャラの声として使用可（公式 Q&A）。ただし落ち着いた大人っぽい声でミルティのイメージとずれるため次点 |
| ずんだもん／四国めたん 等（東北ずん子PJ） | キャラクター性が強く「ずんだもんの声」と認識されやすい。オリジナルキャラへの流用は避けた |
| もち子さん | 規約で「ゲーム作品等を除く」ため不可 |
| No.7 / ユーレイちゃん | 商用は事前確認が必要なため不採用 |

> ⚠️ 確認状況：このコンテナからは各キャラ規約ページ（tsumugi-official.studio.site 等）に直接アクセスできなかったため、
> VVM 同梱の規約（README.txt/TERMS.txt）と検索結果による二次情報で確認している。
> **確認済み（2026-12-06）**：オーナーが春日部つむぎの利用規約を確認し、オリジナルキャラクター（ミルティ）の声としての使用に問題ないと判断。条件：README とゲーム内に「VOICEVOX:春日部つむぎ」を必ず表記すること（両方に記載済み）。

## BGM・SE（プログラム合成）

- `src/audio/se.ts`：全 SeId を FM ベル／フィルタノイズ／グライドで合成。`clink`/`collect` 等は最小間隔・同種同時発音数・全体上限（28）で間引き。`collect` は連続回収でペンタトニックに音程が上がる。
- `src/audio/songs.ts`：オリジナル作曲 3 曲（データとして楽譜を記述）
  - `title`「ねむりの月のオルゴール」F major / 80BPM / 32小節。オルゴール＋パッド、2周目はグロッケンと8分アルペジオ。
  - `main`「ソルベール夜市のパレード」C major / 112BPM / 32小節（A-B-A'-B'）。セクションごとに編成とビートが増える。B の終わりの Fm6→G7 で少し切ない戻り。
  - `fever`「スターシャワー・ラッシュ」D major / 140BPM / 32小節。4つ打ち＋16分アルペジオ。
- `src/audio/bgm.ts`：先読みスケジューラ（25ms 間隔・0.2 秒先読み）。曲切替は 1.2 秒クロスフェード。低負荷モード（`quality: 'low'` または 2 コア以下）でアルペジオ間引き・パッド簡略化・リバーブを軽量ディレイに置換。
- 音色（`src/audio/synth.ts`）：
  - リバーブ IR は初期反射（5〜45ms のタップ、左右で別時刻）＋後部残響（時間とともにローパスを強めて高域から先に消える、左右は別系列の乱数）。全体用 2.2 秒と、SE 用の小部屋 0.35 秒（コインの金属音だけを送る）の 2 つ。
  - FM ベルに `shimmer`（同じモジュレータを共有する 2 本目のキャリアを ±4〜6 cent ずらす）。オルゴール・グロッケン・回収音で使い、櫛の歯のうなりときらめきを出す。オルゴールはリバーブ側に 1 オクターブ上の倍音も少し足す。
  - パッドは三角波＋左右に振った ±6〜8 cent のノコギリ波 2 本（コーラス感）。
  - `metal()`：円板の固有振動に近い非整数倍音（1 : 1.73 : 2.33 : 3.03 : 3.91 : 4.67）を高い音ほど早く減衰させ、打撃の瞬間に 6ms のハイパスノイズを足す。`clink` はこれだけで作る（基音 1.9〜2.9kHz、0.10〜0.18 秒、小部屋残響に少量）。`drop` の着地と `collect` の「チャ」にも薄く重ねる。
  - 低負荷モードでは shimmer・倍音レイヤー・パッドのノコギリ波・小部屋残響を省く。
  - オフライン描画での比較（旧 → 新）：`clink` の主要ピーク比 1 : 2.44 : 5.87 → 1 : 1.73 : 2.30 : 2.98（コインの部分音）、余韻（-40dB まで）37ms → 84ms。`main` の左右相関 0.990 → 0.984（わずかに広がる）、RMS はほぼ同じ。

## 立ち絵・背景（旧ノート。asset_studio.ipynb に統合済み）

`colab/character_sprites.ipynb`

人間の手順
1. **ランタイム → ランタイムのタイプを変更 → L4 GPU**
2. **ランタイム → すべてのセルを実行**、GitHub トークンを入力
3. （任意）候補グリッドで番号を選ぶ。既定 `AUTO_SELECT=True` なら 0 番を自動採用して最後まで進み、`assets/character-sprites` へ push

方式
- モデル：`cagliostrolab/animagine-xl-4.0`（SDXL ベースのアニメ調。**CreativeML Open RAIL++-M**＝商用利用可・利用制限条項（違法・有害用途の禁止等）を継承）。
- 同一キャラ性：固定 seed・同一プロンプト骨格で基準立ち絵（normal）を作り、他の表情は基準画像からの img2img（strength≈0.55）で生成。
- 背景除去：rembg `isnet-anime` → 768x1152 の透過 PNG + WebP。
- 生成パラメータは `public/assets/chara/milty_generation.json` に保存（再現用）。
- **キャラクター改変義務**：既存キャラ名・作品名・作家名をプロンプトに含めず、PLAN.md の外見（ラベンダー×ミントのグラデツインテール、星の髪飾り、小さなユニコーンの角のカチューシャ、パステルのエプロンドレス、左手首だけの白いリボン）だけから完全新規に生成する。採用前に既存キャラに酷似していないか人間が目視確認すること。
