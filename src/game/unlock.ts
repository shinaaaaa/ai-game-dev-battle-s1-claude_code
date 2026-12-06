import type { SaveData } from '../core/types';
import type { UnlockCondition } from '../data/schema';
import { formatNumber } from './format';

/**
 * 解放条件（UnlockCondition）の評価器と、なかよし度レベルの計算。
 *
 * ■ なかよし度の扱い
 *   SaveData.affection は「なかよしポイント」（ハートコイン等で増える実数）。
 *   UnlockCondition { type: 'affection', value } と VoiceLine.minAffection は
 *   **なかよし度レベル（0〜AFFECTION_MAX_LEVEL）** と比較する。
 */

/** レベル n に必要な累計なかよしポイント（index = レベル） */
export const AFFECTION_THRESHOLDS: readonly number[] = [0, 3, 8, 15, 25, 40, 60, 85, 115, 150, 200];
export const AFFECTION_MAX_LEVEL = AFFECTION_THRESHOLDS.length - 1;

export function affectionLevel(points: number): number {
  let lv = 0;
  for (let i = 0; i < AFFECTION_THRESHOLDS.length; i++) {
    if (points >= AFFECTION_THRESHOLDS[i]) lv = i;
  }
  return lv;
}

/** 次のレベルまでの進捗 0..1（MAXなら1） */
export function affectionProgress(points: number): { level: number; progress: number; next: number | null } {
  const level = affectionLevel(points);
  if (level >= AFFECTION_MAX_LEVEL) return { level, progress: 1, next: null };
  const cur = AFFECTION_THRESHOLDS[level];
  const next = AFFECTION_THRESHOLDS[level + 1];
  return { level, progress: Math.min(1, (points - cur) / (next - cur)), next };
}

export interface UnlockContext {
  totalEarned: number;
  affectionLevel: number;
  collectionCount: number;
  feverCount: number;
  rebirths: number;
  hasItem(itemId: string): boolean;
  upgradeLevel(upgradeId: string): number;
  stat(key: string): number;
}

export function contextFromSave(d: SaveData): UnlockContext {
  return {
    totalEarned: d.totalEarned,
    affectionLevel: affectionLevel(d.affection),
    collectionCount: Object.keys(d.collection).length,
    feverCount: d.feverCount,
    rebirths: d.rebirths,
    hasItem: (id) => (d.collection[id]?.count ?? 0) > 0,
    upgradeLevel: (id) => d.upgrades[id] ?? 0,
    stat: (k) => d.stats[k] ?? 0,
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
      return ctx.affectionLevel >= c.value;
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
    case 'all':
      return c.conditions.every((cc) => evaluateCondition(cc, ctx));
    default:
      // 未知の条件型は安全側（未解放）に倒す
      return false;
  }
}

/** 条件をプレイヤー向けの短い日本語にする（ヒント表示のフォールバック用） */
export function describeCondition(c: UnlockCondition, itemName?: (id: string) => string): string {
  switch (c.type) {
    case 'always':
      return 'さいしょから';
    case 'totalEarned':
      return `るいけい ${formatNumber(c.value)} ゆめコイン`;
    case 'affection':
      return `なかよし度 Lv.${c.value}`;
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
      return `${c.key} ${formatNumber(c.value)}`;
    case 'all':
      return c.conditions.map((cc) => describeCondition(cc, itemName)).join(' & ');
    default:
      return '？？？';
  }
}
