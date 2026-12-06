/**
 * ナラティブ/コレクションデータのスキーマ。
 * データ本体は src/data/*.ts（シナリオ担当）、利用は game / ui 側。
 */

export type Rarity = 1 | 2 | 3 | 4 | 5;

/** 解放条件（ゲームロジック側で評価する） */
export type UnlockCondition =
  | { type: 'always' }
  | { type: 'totalEarned'; value: number }
  | { type: 'affection'; value: number }
  | { type: 'collectionCount'; value: number }
  | { type: 'item'; itemId: string }
  | { type: 'feverCount'; value: number }
  | { type: 'rebirths'; value: number }
  | { type: 'upgradeLevel'; upgradeId: string; value: number }
  | { type: 'stat'; key: string; value: number }
  | { type: 'all'; conditions: UnlockCondition[] };

export interface CollectibleDef {
  id: string;
  name: string;
  /** カテゴリ：スイーツ / 星座のかけら / 思い出の品 など */
  category: 'sweets' | 'star' | 'memento' | 'unicorn' | 'moon';
  rarity: Rarity;
  /** 一覧のアイコン（絵文字 or 画像パス） */
  icon: string;
  /** 盤面に出る3Dオブジェクトの形状ヒント（Stage 側が解釈） */
  shape: 'macaron' | 'cupcake' | 'star' | 'heart' | 'gem' | 'cake' | 'candy' | 'key' | 'letter' | 'ribbon' | 'shell' | 'moon';
  color: string; // #rrggbb
  /** フレーバーテキスト（考察要素：世界の謎・ミルティの過去を示唆） */
  flavor: string;
  /** 盤面に出現するための条件（未達なら出現しない） */
  appearCondition: UnlockCondition;
}

export interface DiaryEntry {
  id: string;
  /** 日記の日付表記（作中の日付。意味深に） */
  dateLabel: string;
  title: string;
  body: string;
  unlock: UnlockCondition;
  /** 解放時のヒント（未解放時に表示） */
  hint: string;
}

export interface ProfileEntry {
  id: string;
  label: string; // 例: 「すきなもの」
  value: string;
  unlock: UnlockCondition;
}

export type VoiceTrigger =
  | 'title' | 'start' | 'return' | 'tap' | 'collectBig' | 'feverStart' | 'feverEnd'
  | 'jackpot' | 'roulette' | 'upgrade' | 'newItem' | 'diary' | 'idle' | 'empty' | 'rebirth' | 'affectionUp';

export interface VoiceLine {
  id: string;            // 音声ファイル名にも使う（public/assets/voice/<id>.ogg）
  trigger: VoiceTrigger;
  text: string;          // 字幕
  /** 読み上げ用テキスト（読み仮名・抑揚調整。未指定なら text） */
  speech?: string;
  expression: Expression;
  /** なかよし度による出現条件 */
  minAffection?: number;
  weight?: number;
}

export type Expression = 'normal' | 'smile' | 'joy' | 'surprise' | 'wink' | 'sleepy' | 'sad' | 'shy' | 'fever';
