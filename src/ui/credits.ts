/**
 * クレジット・表記類の定数。
 * アセット担当・テックリードはここに文言を追記してください（UI側の変更は不要）。
 */

export const GAME_TITLE = 'ほしくずパレード';
export const GAME_SUBTITLE = '～ミルティと月のおかしやさん～';

/** AI生成表記（タイトル・クレジットで表示） */
export const AI_NOTICE =
  '本作品のプログラム・イラスト・音楽・効果音・音声・テキスト等のコンテンツはAI（生成AIおよび音声合成技術）によって生成されたものです。';

/** 免責事項 */
export const DISCLAIMER =
  '本ソフトウェアは現状有姿（AS-IS）で提供されます。本ソフトウェアの利用やデータの消失、不具合等によって生じたいかなる損害についても、開発者および公開者は一切の責任を負いません。';

/** 音声合成クレジット（VOICEVOX 利用規約に基づく表記） */
export const VOICE_CREDITS: string[] = [
  'キャラクターボイス：VOICEVOX:春日部つむぎ',
  '音声合成エンジン：VOICEVOX CORE',
];

/** その他クレジット（見出し → 行） */
export const OTHER_CREDITS: Array<{ heading: string; lines: string[] }> = [
  {
    heading: 'おんがく・フォント・ライブラリ',
    lines: [
      'BGM・効果音：Web Audio API によるプログラム合成（AI作曲）',
      'ロゴフォント：M PLUS Rounded 1c（SIL OFL 1.1）',
      'ライブラリ：three.js / Rapier / Vite',
    ],
  },
];
