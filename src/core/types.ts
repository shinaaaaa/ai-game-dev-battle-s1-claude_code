/**
 * 共通型定義（全エージェント共通の契約）。
 * 変更する場合はテックリードに相談し、影響範囲を確認すること。
 */

/** コインの種類 */
export type CoinKind =
  | 'dream'   // ゆめコイン（通常）
  | 'star'    // ほしコイン：回収で「ほしうらない」ルーレット
  | 'moon'    // つきコイン：フィーバーゲージ大幅上昇
  | 'heart'   // ハートコイン：ミルティの「なかよし度」上昇
  | 'unicorn' // ユニコーンコイン：大型・高額
  | 'rainbow';// にじコイン：超レア。「月のかけら」(転生通貨)を落とす

export const COIN_KINDS: readonly CoinKind[] = ['dream', 'star', 'moon', 'heart', 'unicorn', 'rainbow'];

/** 盤面のスナップショット（セーブ用）。Stage が生成・復元する */
export interface BoardSnapshot {
  coins: Array<{ k: CoinKind; p: [number, number, number]; r: [number, number, number, number] }>;
  items: Array<{ id: string; p: [number, number, number]; r: [number, number, number, number] }>;
}

export type QualityLevel = 'auto' | 'high' | 'low';

export interface Settings {
  masterVolume: number; // 0..1
  bgmVolume: number;
  seVolume: number;
  voiceVolume: number;
  voiceEnabled: boolean;
  bgmEnabled: boolean;
  seEnabled: boolean;
  quality: QualityLevel;
  vibration: boolean;
  debugEnabled: boolean;
}

export interface SaveData {
  version: number;
  coins: number;          // 所持ゆめコイン（投入用メダル＝残機）
  sugar: number;          // スターシュガー（強化用通貨）
  slotStock: number;      // スロット保留数
  jackpotPool: number;    // ジャックポットプール
  missions: Record<string, { done: boolean; claimed: boolean }>;
  outfits: string[];      // 獲得済み衣装
  outfit: string;         // 着用中の衣装
  totalEarned: number;    // 累計獲得
  totalDropped: number;   // 累計投入
  upgrades: Record<string, number>; // UpgradeId -> level
  feverGauge: number;     // 0..1
  feverCount: number;
  affection: number;      // なかよし度
  moonShards: number;     // 月のかけら（転生通貨）
  rebirths: number;       // 転生回数（月の満ち欠け）
  collection: Record<string, { count: number; firstAt: number }>;
  diaryUnlocked: string[];
  profileUnlocked: string[];
  flags: Record<string, boolean | number | string>;
  stats: Record<string, number>;
  settings: Settings;
  board?: BoardSnapshot;
  lastSavedAt: number;
  createdAt: number;
}
