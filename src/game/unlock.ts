import type { SaveData } from '../core/types';
import { AFFECTION_LEVELS } from '../data';
import type { UnlockCondition } from '../data/schema';
import { formatNumber } from './format';

/**
 * 解放条件（UnlockCondition）の評価器と、なかよし度レベルの計算。
 *
 * ■ なかよし度の扱い（シナリオ担当と合意済み）
 *   SaveData.affection は「なかよしポイント」（ハートコイン1枚 = 1）。
 *   UnlockCondition { type: 'affection', value } と VoiceLine.minAffection は **ポイント** と比較する。
 *   レベルは data/affection.ts の AFFECTION_LEVELS（しきい値）から算出（0 始まりの index）。
 * ■ collectionCount は「1回以上入手した種類数」、item は「1回以上入手したか」。
 */

/** レベル n に必要な累計なかよしポイント（index = レベル） */
export const AFFECTION_THRESHOLDS: readonly number[] =
  AFFECTION_LEVELS.length > 0 ? AFFECTION_LEVELS.map((l) => l.threshold) : [0];
export const AFFECTION_MAX_LEVEL = AFFECTION_THRESHOLDS.length - 1;
/** なかよし度の上限ポイント（デバッグMAX用） */
export const AFFECTION_MAX_POINTS = AFFECTION_THRESHOLDS[AFFECTION_MAX_LEVEL];

export function affectionLevel(points: number): number {
  let lv = 0;
  for (let i = 0; i < AFFECTION_THRESHOLDS.length; i++) {
    if (points >= AFFECTION_THRESHOLDS[i]) lv = i;
  }
  return lv;
}

export function affectionLevelName(level: number): string {
  return AFFECTION_LEVELS[Math.max(0, Math.min(level, AFFECTION_LEVELS.length - 1))]?.name ?? '';
}

/** 次のレベルまでの進捗 0..1（MAXなら1） */
export function affectionProgress(points: number): { level: number; name: string; progress: number; next: number | null } {
  const level = affectionLevel(points);
  const name = affectionLevelName(level);
  if (level >= AFFECTION_MAX_LEVEL) return { level, name, progress: 1, next: null };
  const cur = AFFECTION_THRESHOLDS[level];
  const next = AFFECTION_THRESHOLDS[level + 1];
  return { level, name, progress: Math.min(1, (points - cur) / (next - cur)), next };
}

export interface UnlockContext {
  totalEarned: number;
  /** なかよしポイント */
  affection: number;
  collectionCount: number;
  feverCount: number;
  rebirths: number;
  hasItem(itemId: string): boolean;
  upgradeLevel(upgradeId: string): number;
  stat(key: string): number;
  /** ミッションを達成済み（done）か */
  missionDone(missionId: string): boolean;
  /** 衣装を獲得済みか */
  hasOutfit(outfitId: string): boolean;
}

export function contextFromSave(d: SaveData): UnlockContext {
  return {
    totalEarned: d.totalEarned,
    affection: d.affection,
    collectionCount: Object.values(d.collection).filter((c) => (c?.count ?? 0) > 0).length,
    feverCount: d.feverCount,
    rebirths: d.rebirths,
    hasItem: (id) => (d.collection[id]?.count ?? 0) > 0,
    upgradeLevel: (id) => d.upgrades[id] ?? 0,
    stat: (k) => d.stats[k] ?? 0,
    missionDone: (id) => !!d.missions?.[id]?.done,
    hasOutfit: (id) => Array.isArray(d.outfits) && d.outfits.includes(id),
  };
}

export function evaluateCondition(c: UnlockCondition | undefined | null, ctx: UnlockContext): boolean {
  if (!c) return true;
  switch (c.type) {
    case 'always':
      return true;
    case 'totalEarned':
      return ctx.totalEarned >= c.value;
    case 'affection':
      return ctx.affection >= c.value;
    case 'collectionCount':
      return ctx.collectionCount >= c.value;
    case 'item':
      return ctx.hasItem(c.itemId);
    case 'feverCount':
      return ctx.feverCount >= c.value;
    case 'rebirths':
      return ctx.rebirths >= c.value;
    case 'upgradeLevel':
      return ctx.upgradeLevel(c.upgradeId) >= c.value;
    case 'stat':
      return ctx.stat(c.key) >= c.value;
    case 'mission':
      return ctx.missionDone(c.missionId);
    case 'outfit':
      return ctx.hasOutfit(c.outfitId);
    case 'all':
      return c.conditions.every((cc) => evaluateCondition(cc, ctx));
    default:
      // 未知の条件型は安全側（未解放）に倒す
      return false;
  }
}

/** 条件をプレイヤー向けの短い日本語にする（ヒント表示のフォールバック用） */
/** stat キーの表示名（describeCondition 用） */
export const STAT_LABELS: Record<string, string> = {
  dropped: 'コインを投入',
  chuckerIn: 'ほしのゲートに入賞',
  slotSpins: 'スロットをまわす',
  slotWins: 'スロットで当たり',
  jackpotStarts: 'ムーンジャックポットに挑戦',
  jackpotWins: 'ムーンジャックポット当選',
  sugarEarned: 'スターシュガーを集める',
  exchanged: 'ゆめコインを両替',
  omake: 'ミルティのおまけ',
  itemsCollected: 'たからものを拾う',
  missionsClaimed: 'おねがいごとのごほうび',
  diaryCount: '日記を読む',
  talks: 'ミルティとおはなし',
  upgradesBought: 'きょうかする',
};

export function describeCondition(
  c: UnlockCondition,
  itemName?: (id: string) => string,
  missionName?: (id: string) => string,
  outfitName?: (id: string) => string,
): string {
  switch (c.type) {
    case 'always':
      return 'さいしょから';
    case 'totalEarned':
      return `るいけい ${formatNumber(c.value)} ゆめコイン`;
    case 'affection':
      return `なかよし度 ${c.value}`;
    case 'collectionCount':
      return `たからもの ${c.value}しゅるい`;
    case 'item':
      return `「${itemName ? itemName(c.itemId) : '？？？'}」をみつける`;
    case 'feverCount':
      return `スターシャワー ${c.value}かい`;
    case 'rebirths':
      return `月の満ち欠け ${c.value}かい`;
    case 'upgradeLevel':
      return `きょうか Lv.${c.value}`;
    case 'stat':
      return `${STAT_LABELS[c.key] ?? c.key} ${formatNumber(c.value)}`;
    case 'mission':
      return `おねがいごと「${missionName ? missionName(c.missionId) : c.missionId}」をかなえる`;
    case 'outfit':
      return `いしょう「${outfitName ? outfitName(c.outfitId) : c.outfitId}」を手に入れる`;
    case 'all':
      return c.conditions.map((cc) => describeCondition(cc, itemName, missionName, outfitName)).join(' & ');
    default:
      return '？？？';
  }
}
