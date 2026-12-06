# クレジット

## AI生成について
本作品のプログラム・イラスト・音楽・効果音・音声・テキスト等はAIによって生成されています。

## 使用ライブラリ
- three.js（MIT License）
- Rapier（Apache License 2.0）
- Vite（MIT License）

## フォント
- M PLUS Rounded 1c — Copyright 2016 The Rounded M+ Project Authors. SIL Open Font License 1.1
  （タイトルロゴ・カットイン文字をパス化して使用。ライセンス全文：`tools/svg/glyphs/OFL.txt`）

## 音声合成
- **VOICEVOX:春日部つむぎ**（ミルティ・ルミエールの声として使用）
  - 音声合成エンジン：VOICEVOX CORE（MIT License） https://github.com/VOICEVOX/voicevox_core
  - 音声モデル：VOICEVOX 音声モデル（VOICEVOX 音声モデル 利用規約）
  - 春日部つむぎ 利用規約：https://tsumugi-official.studio.site/rule
  - 読み上げ辞書：Open JTalk 辞書（Modified BSD License）

> ゲーム内のクレジット画面・README にも「VOICEVOX:春日部つむぎ」を表記すること（必須）。

## 効果音・BGM
- 効果音：Web Audio API によるプログラム合成（オリジナル・外部音源不使用）。
- BGM（フォールバック）：Web Audio API によるプログラム合成（オリジナル作曲）。
- **BGM：ACE-Step により生成（予定）** — ACE-Step v1 3.5B（ACE Studio & StepFun, Apache License 2.0） https://github.com/ace-step/ACE-Step
  - `colab/asset_studio.ipynb` で生成したファイル（`public/assets/bgm/`）が統合された時点で「予定」を外すこと。
  - 生成曲の選別にのみ demucs（Meta, MIT License）を使用（配布物には含まない）。

## 画像生成
- **立ち絵・タイトル背景：Animagine XL 4.0 により生成（予定）** — cagliostrolab/animagine-xl-4.0（CreativeML Open RAIL++-M License）で完全新規生成
  - `colab/asset_studio.ipynb` の生成物（`public/assets/chara/*.webp`, `public/assets/bg/title.webp`）が統合された時点で「予定」を外すこと。
  - VAE：sdxl-vae-fp16-fix（madebyollin, MIT License）
  - 背景除去：rembg（MIT License）/ IS-Net anime モデル（Apache License 2.0）
  - 候補の自動選別：CLIP ViT-L/14（OpenAI, MIT License。配布物には含まない）
