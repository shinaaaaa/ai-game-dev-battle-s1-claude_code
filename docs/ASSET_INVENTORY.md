# 資産インベントリ（別プロジェクトへの引き継ぎ用）

『ほしくずパレード ～ミルティと月のおかしやさん～』で作った資産の **場所・中身・使い方・権利** をまとめたもの。
ゲーム開発勝負は 2026-12-18 に中止。この資産を別プロジェクトで再利用する前提で書いている。

- リポジトリ：`shinaaaaa/ai-game-dev-battle-s1-claude_code`（公開）
- 最新の状態：ブランチ **`main`**（＝統合ブランチ `claude/stoic-brahmagupta-o6ivvn` と同じ内容）
- 公開版：https://shinaaaaa.github.io/ai-game-dev-battle-s1-claude_code/ （過去版の一覧は `/versions/`）
- 技術：Vite 8 + TypeScript 5.9 / three.js 0.187 / Rapier3D-compat 0.21（WASM）/ DOM+CSS の UI / Web Audio

再利用しやすさの目安：**◎ そのまま使える**、**○ 少し手直しで使える**、**△ コイン落とし専用（考え方だけ流用）**

---

## 1. キャラクター「ミルティ・ルミエール」

| 資産 | 場所 | 形式・中身 | 再利用 |
|---|---|---|---|
| 設定資料（表の設定＋ネタバレ真相・伏線表） | `docs/CHARACTER_WORLD.md` | プロフィール、外見（画像生成プロンプトに使える粒度）、性格、口調サンプル、衣装、真相、伏線の対応表、表現ガイドライン | ◎ |
| AI 立ち絵（基本・表情 9 種） | `public/assets/chara/milty_<表情>.webp` | 768×1152 透過 WebP、各 約90KB。表情：normal / smile / joy / surprise / wink / sleepy / sad / shy / fever | ◎ |
| AI 立ち絵（衣装 4 種 × 3 表情） | `public/assets/chara/milty_<衣装>_<表情>.webp` | 衣装：pajama / magical / gothic / yukata、表情：normal / smile / joy | ◎ |
| 生成パラメータの記録 | `public/assets/chara/milty_generation.json` | モデル、seed（基準 20261206）、プロンプト骨格、ネガティブ、衣装タグ、表情ごとの強さ、ジョブ履歴 | ◎（同じ絵柄で追加生成するときに必須） |
| SVG 立ち絵（第1イテレーション版・旧デザイン） | `public/assets/chara/milty_<表情>.svg` | 図形のみで作った完全オリジナル。AI 版を読み込めない時の予備 | ○ |
| SVG 立ち絵の生成スクリプト | `tools/svg/build_milty.mjs` | `node tools/svg/build_milty.mjs` で 9 表情＋顔アイコンを出力 | ○ |
| プレビュー画像 | `colab_out/preview_*.jpg`（main）／`assets/colab-jobs` ブランチの `colab_out/` | 生成時の比較用の一覧画像 | 参考 |

- 外見の要点：ミント（#A8EED6）→ラベンダー（#C9B6FF）のグラデーションのロー・ツインテール、**ユニコーンの角つきカチューシャ（角は1本）**、パステルの魔法菓子職人の服。
- 立ち絵の表示コードは `src/ui/Chara.ts`。読み込み順は manifest → `milty_<衣装>_<表情>.webp` → `milty_<表情>.webp` → `.svg`。

## 2. 背景・UI 画像

| 資産 | 場所 | 中身 | 再利用 |
|---|---|---|---|
| タイトル背景（AI） | `public/assets/bg/title.webp` | 1080×1920、約190KB、夜空のゆめかわ菓子街 | ◎ |
| ロゴ・アイコン類（SVG） | `public/assets/img/*.svg` | タイトルロゴ、ナビのアイコン（つよくする・コレクション・にっき・ミルティ・せってい）、スターシャワー文字、ミルティの顔アイコン | ○（ロゴは作品名入り） |
| UI 素材の生成スクリプト | `tools/svg/build_ui.mjs` | ロゴ・アイコンを出力。文字は M PLUS Rounded 1c をパス化（`tools/svg/glyphs/`） | ○ |
| 3D の夜の遊園地（背景・装飾） | `src/stage/backdrop.ts`、`decor.ts`、`sky.ts` | three.js で手続き生成（観覧車・メリーゴーラウンド・オーロラの空など）。画像ファイルは使っていない | ○ |

## 3. 音声・音楽

| 資産 | 場所 | 形式・中身 | 再利用 |
|---|---|---|---|
| キャラボイス 113 本＋サンプル 3 本 | `public/assets/voice/<id>.ogg` / `.mp3`、`manifest.json` | 合計 約3.6MB。VOICEVOX:春日部つむぎ（ノーマル、style 8）。用途別：タップ 23、スロット（リーチ/当たり/はずれ）16、ジャックポット 6、衣装 6、ミッション 5、両替 5、なかよし度 4、待機 4、復帰 4、タイトル・開始・フィーバー開始/終了・日記・新アイテムなど 各3 前後 | ○（台詞がこのゲーム用） |
| ボイスの台詞データ | `src/data/voice.ts` | トリガー別の台詞テキストと ID | ○ |
| BGM 3 曲（AI） | `public/assets/bgm/{title,main,fever}.{ogg,mp3}`、`manifest.json` | ACE-Step 生成。BPM 84 / 116 / 140。**ループ位置（秒）は manifest の `loops`** | ◎ |
| 効果音（プログラム合成） | `src/audio/se.ts`、`synth.ts` | Web Audio でその場で鳴らす。外部音源なし | ◎ |
| 予備 BGM（プログラム合成） | `src/audio/bgm.ts`、`songs.ts` | ファイルを読めない時の代わり | ○ |
| 再生の仕組み | `src/audio/AudioManager.ts`、`assets.ts` | スマホの自動再生制限の解除（タップ時・タイムアウト付き）、ボイス/BGM/SE の音量と ON/OFF、ループ再生 | ◎ |

## 4. テキスト・物語データ（`src/data/`）

| ファイル | 中身 |
|---|---|
| `collectibles.ts` / `collectiblesExtra.ts` | コレクション 71 種のフレーバーテキスト（物語の断片） |
| `sets.ts` | コレクションのセット 13 種 |
| `diary.ts` / `diaryExtra.ts` | 日記 32 話と解放条件（`DIARY_ORDER`） |
| `profile.ts` | プロフィールの段階解放（？？？欄） |
| `backdrop.ts` | 背景オブジェクトの説明と変化 |
| `coins.ts` | 特殊コイン 6 種（dream / star / moon / heart / unicorn / rainbow）の名前と説明 |
| `missions.ts`、`outfits.ts`、`affection.ts` | おねがいごと（ミッション）、衣装、なかよし度の段階 |
| `schema.ts` | 上記データの型 |

テキストは世界観とミルティに強く結びついている。キャラを引き継ぐなら ◎、別キャラなら書き方の手本として参考。整合性テストは `tests/data/narrative.test.ts`。

## 5. プログラム（`src/`）

| 場所 | 中身 | 再利用 |
|---|---|---|
| `src/core/events.ts` | 型付きイベントバス（`bus.on` / `bus.emit`） | ◎ |
| `src/core/store.ts`、`types.ts` | localStorage セーブ（キー `hoshikuzu-parade/save/v1`、既定値との深いマージ） | ◎（キー名と型を差し替え） |
| `src/core/contracts.ts` | 部品同士の約束（StageAPI / AudioAPI / GameAPI） | ○ |
| `src/audio/` | 上の §3 | ◎ |
| `src/ui/dom.ts`、`Modals.ts`、`Overlays.ts`、`Effects.ts`、`panels/Settings.ts` | DOM の小道具、モーダル、トースト、演出、設定画面（音量・ボイス ON/OFF・画質） | ○ |
| `src/ui/credits.ts` | クレジット・免責事項の画面（AI 生成の明記と VOICEVOX 表記を含む） | ○（必ず中身を新作に合わせる） |
| `src/debug/DebugPanel.ts` | `?debug=1` で開くデバッグメニュー | ○ |
| `src/styles/*.css` | ゆめかわ配色の UI（夜テーマは `night.css`、第2イテレーション分は `iter2.css`） | ○ |
| `src/stage/` | three.js＋Rapier のコイン落とし台（物理、プッシャー、チャッカー、コインの見た目、InstancedMesh、遅延読み込みの `StageProxy`） | △ |
| `src/game/` | ゲームの進行（経済・強化・スロット・ジャックポット・ミッション・転生・解放条件） | △ |
| `src/main.ts` | 起動順：セーブ → 台 → 音 → ゲーム → UI | 参考 |

性能の工夫（3D を使う場合に流用可）：物理は 1/60 秒固定・1フレーム最大3ステップ・反復2回、コインは種類ごとに InstancedMesh、重い 3D 部分は動的 import で初期ロード 約177KB。

## 6. 素材を作る道具

### 6-1. 画像（Colab 常駐ワーカー）
| 資産 | 場所 |
|---|---|
| 常駐ワーカーのノートブック | `colab/asset_worker.ipynb`（Colab で開く：https://colab.research.google.com/github/shinaaaaa/ai-game-dev-battle-s1-claude_code/blob/main/colab/asset_worker.ipynb ） |
| 一括生成のノートブック | `colab/asset_studio.ipynb`（立ち絵・背景・BGM を1回で） |
| 中身のスクリプト（正本） | `colab/studio/chara_gen.py`（立ち絵・衣装・背景）、`bgm_gen.py`（BGM）、`audio_post.py`（ループ化・音量）、`worker.py`（常駐ワーカー）、`build_notebook.py`（ノートブックを作り直す） |
| ジョブの投入 | `node tools/colab_job.mjs chara|outfit|bg|bgm ...`、`status`、`pause` / `resume`、`restart` |
| ジョブ置き場／結果置き場 | ブランチ `colab-jobs`（ジョブ）／ブランチ `assets/colab-jobs`（生成結果） |
| 使い方の詳細 | `docs/ASSET_PIPELINE.md` |
| 旧ノートブック（使っていない） | `colab/character_sprites.ipynb`、`colab/voice_generation.ipynb` |

ワーカーで分かったこと（新プロジェクトでも有効）：
- L4 でも T4 でも動く。T4 は部品を fp16 にしないと入らない。diffusers 0.43 では `from_pipe` が部品を fp32 に戻すため、**from_pipe の後で** fp16 化している（`chara_gen.py` の `load_pipes`）。
- 起動時に main の最新コミットを SHA 指定でスクリプトを取り込む。ページを再読み込みせずに更新できる（`restart` ジョブ）。
- トークンは対象リポジトリだけの Fine-grained token（Contents: Read and write）で足りる。書き込めるかは起動時に確かめる。
- 生成のあと、切り抜きに残った小さなゴミ（透明でない島）を除く処理を手元でかけた（scipy の連結成分。手順は §9 のメモ）。

### 6-2. ボイス（VOICEVOX）
| 資産 | 場所 |
|---|---|
| 環境の用意 | `bash tools/setup_voicevox.sh`（`tools/.voicevox/` に VOICEVOX CORE 0.17.1 を CPU で） |
| 台詞の書き出し | `node tools/export_voice_lines.mjs`（`src/data` → `tools/voice_lines.json`） |
| 合成 | `tools/.voicevox/venv/bin/python tools/gen_voice.py --force`（`--only <id>`、`--samples`、`--dump`） |
| 読み・アクセント・間の調整 | `tools/voice_overrides.json`（手で直した読みと間）、`tools/voice_prosody.json`（結果の記録） |
| 自然さの指標 | `tools/voice_metrics.py`、`tools/voice_metrics.json` |

### 6-3. その他
- 過去版を並べて公開：`tools/build_archive.mjs` と `archive/versions.json`（デプロイ時に `dist/<id>/` へビルド。セーブは版ごとに分ける）
- 自動デプロイ：`.github/workflows/deploy.yml`（main への push で GitHub Pages）
- テスト：`npx vitest run`（107件）、画面の自動テスト `npm run test:e2e`（`tests/e2e/smoke.cjs`、81項目）

## 7. 文書（`docs/`）

| ファイル | 中身 | 再利用 |
|---|---|---|
| `CHARACTER_WORLD.md` | キャラ・世界観・真相・伏線 | ◎ |
| `ASSET_PIPELINE.md` | 素材の作り方（Colab・VOICEVOX）と規約の確認結果 | ◎ |
| `CREDITS.md` | 使用ライブラリ・モデル・フォント・音声のライセンス | ◎（新作のクレジットの元に） |
| `MONETIZATION.md` | 課金設計（P2W なし・広告で有利にしない） | ○ |
| `BALANCE.md` | コイン落としの経済とテンポの数値設計 | △ |
| `PLAN.md`、`ITERATION2.md`、`TEAM_RULES.md` | 開発計画・第2イテレーションの方針・エージェントの分担ルール | 参考 |

## 8. 権利・表記で守ること（新プロジェクトでも引き継ぐ）

- **AI 生成の明記**：プログラム・イラスト・音楽・効果音・音声・テキストは AI 生成。README とゲーム内に明記する。
- **VOICEVOX:春日部つむぎ**：README とゲーム内にこのクレジットが必須。オーナーの許可は「今回作成するオリジナルキャラクターの声として使用」という形で出ている。**新プロジェクトで声を使う場合は、春日部つむぎの利用規約（https://tsumugi-official.studio.site/rule ）を改めて確認する。**
- **Animagine XL 4.0（CreativeML Open RAIL++-M）**：生成画像は利用可。ライセンスの使用制限（禁止用途）を引き継ぐ。VAE（sdxl-vae-fp16-fix）は MIT、背景除去の rembg / IS-Net anime は MIT / Apache-2.0。
- **ACE-Step v1（Apache-2.0）**：生成した BGM は利用可。
- **M PLUS Rounded 1c（SIL OFL 1.1）**：ロゴの文字に使用。ライセンス全文は `tools/svg/glyphs/OFL.txt`。
- **three.js（MIT）、Rapier（Apache-2.0）、Vite（MIT）**。
- 免責事項（AS-IS）は README とゲーム内のクレジット画面にある文面を元にする。

## 9. ブランチの整理

| ブランチ | 扱い |
|---|---|
| `main` | **最新・正本**。新プロジェクトへはここから持っていく |
| `claude/stoic-brahmagupta-o6ivvn` | 統合ブランチ（main と同じ） |
| `colab-jobs` | Colab ワーカーのジョブ置き場（ワーカーを使い続けるなら必要） |
| `assets/colab-jobs` | ワーカーの生成結果（立ち絵・衣装はすでに main に取り込み済み） |
| `feat/*`、`fix/*`、`assets/*`（上以外）、`docs/*`、`test/*` | 作業の履歴。すべて main に統合済み。消しても問題ない |
| `tmp-qtest` | 書き込み確認のために誤って作った空のブランチ。削除してよい |

切り抜きのゴミ取りのメモ（`public/assets/chara/` で実行）：透明度 24 を超える画素を連結成分に分け、最大の成分の 1% 未満の島を透明にする（numpy＋scipy の `ndimage.label`）。

## 10. 新プロジェクトへ持っていく方法

- 素材だけ持っていく：`public/assets/`、`docs/CHARACTER_WORLD.md`、`docs/CREDITS.md`、`src/data/` をコピーする。
- 道具ごと持っていく：上に加えて `colab/`、`tools/`（`tools/.voicevox/` は作り直す）、`archive/`、`.github/workflows/deploy.yml`。
- コードの部品：`src/core/`、`src/audio/`、`src/ui/` の汎用部分、`src/debug/` を移し、§5 の ◎ / ○ を目安に手直しする。
- Colab ワーカーを新リポジトリで使う場合：ノートブックの `REPO` と、`tools/colab_job.mjs` の既定の起点ブランチ（`DEFAULT_BASE`）を書き換える。トークンは新リポジトリだけに絞って作り直す。

## 11. 分かっている課題（引き継ぐ場合）

- 経済が「数字が大きく伸びる放置ゲーム」寄りで、コイン落としの緊張感と合わない（オーナー指摘。勝負中止のきっかけ）。`src/game/` を流用するなら作り直しが前提。
- 立ち絵の「左手首だけのリボン」は、腕を下ろしたポーズのためほぼ見えない。
- `src/styles/night.css` に `ui.css` と重複したセレクタが残っている。
- `docs/CREDITS.md` の BGM・画像の「（予定）」表記は、取り込み済みのため今回外した。
