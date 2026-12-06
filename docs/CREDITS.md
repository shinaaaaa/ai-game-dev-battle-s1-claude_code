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
- すべて Web Audio API によるプログラム合成（オリジナル作曲・外部音源不使用）。
- `public/assets/bgm/` に AI 生成 BGM を差し替える場合は、生成サービス名・ライセンスをここに追記すること。

## 画像生成（Colab パイプライン使用時）
- 立ち絵・背景：Animagine XL 4.0（cagliostrolab, CreativeML Open RAIL++-M License）で完全新規生成
- 背景除去：rembg（MIT License）/ IS-Net anime モデル
