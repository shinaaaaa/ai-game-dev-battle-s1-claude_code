# アセット生成パイプライン

『ほしくずパレード』の音・声・絵をどう作り、どこに置くか。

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
 colab/character_sprites.ipynb    … Animagine XL 4.0 (L4) → rembg → public/assets/chara/milty_<expr>.png
                                     → assets/character-sprites ブランチへ push（＋背景 public/assets/bg/）

 src/audio/se.ts, songs.ts, bgm.ts … SE / BGM はすべて Web Audio のプログラム合成（ファイル不要）
 public/assets/bgm/<id>.ogg|.mp3  … 置けば合成 BGM より優先再生（AI 生成 BGM への差し替え口）
```

## 出力パス規約

| 種類 | パス | 備考 |
|---|---|---|
| ボイス | `public/assets/voice/<voiceId>.ogg` / `.mp3` | id は `VOICE_LINES[].id`（大文字可、英数と `_`）。ogg 非対応ブラウザ（旧 Safari）は mp3 を使う |
| ボイス一覧 | `public/assets/voice/manifest.json` | `{"files": {"<id>": ["ogg","mp3"]}}`。載っていない id は取得しない（404 を出さない） |
| 動作確認用 | `public/assets/voice/sample_*.ogg` | `gen_voice.py --samples` |
| BGM 差し替え | `public/assets/bgm/<title|main|fever>.ogg` / `.mp3` | 任意。`manifest.json`（同形式）があればそれに従い、無ければ ogg→mp3 の順に探す |
| 立ち絵 | `public/assets/chara/milty_<expression>.png` / `.webp` | 768x1152 透過。expression = normal, smile, joy, surprise, wink, sleepy, sad, shy, fever |
| 背景 | `public/assets/bg/title_bg.(webp|jpg)`, `game_bg.(webp|jpg)` | 768x1152 |

ランタイム側の URL はすべて `import.meta.env.BASE_URL` 起点（GitHub Pages のサブパス配信対応）。

## ボイス（VOICEVOX）

### コンテナ / ローカルでの生成（Linux x86_64 で動作確認済み）

```bash
bash tools/setup_voicevox.sh                 # 初回のみ。GitHub Releases から直接取得（API 不使用）
node tools/export_voice_lines.mjs            # VOICE_LINES → tools/voice_lines.json
tools/.voicevox/venv/bin/python tools/gen_voice.py          # 未生成分のみ合成（--force で全再生成）
tools/.voicevox/venv/bin/python tools/gen_voice.py --only v_tap_01 v_tap_02 --force
```

- 72 本で約 2 分半（4 コア CPU）。出力は合計 約 2.8MB（ogg 1.2MB + mp3 1.6MB）。
- 公式ダウンローダー（`download-linux-x64`）は GitHub API を使うため、未認証だとレート制限で失敗することがある。`setup_voicevox.sh` は固定 URL から取得するので API 不要。
- バージョン：voicevox_core 0.17.1 / VOICEVOX ONNX Runtime 1.17.3 / VVM 0.17.1（`0.vvm` のみ使用）。
- 表情（`VoiceLine.expression`）ごとに話速・音高・抑揚を変える（`gen_voice.py` の `EXPRESSION` 表）。ベースは「少し速く・少し高く・抑揚強め」で、ミルティの幼さ・明るさを出している。
- 読みは `VoiceLine.speech`（なければ `text`）を使う。読み間違いはシナリオ担当に `speech` を直してもらうのが基本。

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

## 立ち絵・背景（Colab L4）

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
