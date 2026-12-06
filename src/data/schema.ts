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
  /** ミッション（おねがいごと）を達成済み（done）か。ID は src/game/missions.ts */
  | { type: 'mission'; missionId: string }
  /** 衣装を獲得済みか（SaveData.outfits に含まれる） */
  | { type: 'outfit'; outfitId: string }
  | { type: 'all'; conditions: UnlockCondition[] };

/**
 * ナラティブ側の解放条件で使う `stat` キー（SaveData.stats の累計値）。
 * docs/BALANCE.md §5（ロジック担当）の定義に合わせる。
 * - dropped: 累計投入回数（手動＋オート）
 * - chuckerIn: ほしのゲート入賞の累計
 * - slotSpins / slotWins: スロット回転数 / 当たり回数
 * - jackpotStarts / jackpotWins: ムーンジャックポット抽選に入った回数 / 当選回数
 * - sugarEarned: 累計スターシュガー獲得（全転生通算）
 * - exchanged: おかし工房で両替したゆめコインの累計枚数
 * - omake: ミルティのおまけを受け取った回数
 * - itemsCollected: たからもの入手の延べ数
 * - missionsClaimed: ミッション報酬を受け取った数
 */
export type NarrativeStatKey =
  | 'dropped' | 'chuckerIn' | 'slotSpins' | 'slotWins' | 'jackpotStarts' | 'jackpotWins'
  | 'sugarEarned' | 'exchanged' | 'omake' | 'itemsCollected' | 'missionsClaimed';

/** 衣装 ID（ゲーム内で獲得できる着せ替え） */
export type OutfitId = 'default' | 'pajama' | 'magical' | 'gothic' | 'yukata';

/** コレクションのセット（ボーナスの実効果はロジック側で接続） */
export interface CollectionSet {
  id: string;
  name: string;
  itemIds: string[];
  bonusText: string;
}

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
  | 'jackpot' | 'roulette' | 'upgrade' | 'newItem' | 'diary' | 'idle' | 'empty' | 'rebirth' | 'affectionUp'
  // 第2イテレーション
  | 'chucker' | 'slotReach' | 'slotWin' | 'slotLose' | 'mission' | 'outfit' | 'sugarExchange';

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
