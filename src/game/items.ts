import type { CollectibleDef, Rarity, UnlockCondition } from '../data/schema';
import { evaluateCondition, type UnlockContext } from './unlock';

/** レア度ごとの出現重み */
export const RARITY_WEIGHT: Record<Rarity, number> = { 1: 40, 2: 24, 3: 12, 4: 5, 5: 2 };
/** 未入手アイテムの出現重みボーナス */
export const UNOWNED_BONUS = 1.8;

/**
 * 出現条件を満たすコレクションアイテムを、レア度で重み付けして1つ選ぶ。候補がなければ null。
 */
export function pickCollectible(
  defs: readonly CollectibleDef[],
  ctx: UnlockContext,
  rng: () => number = Math.random,
): CollectibleDef | null {
  const cands = defs.filter((d) => evaluateCondition(d.appearCondition, ctx));
  if (cands.length === 0) return null;
  const w = (d: CollectibleDef) => (RARITY_WEIGHT[d.rarity] ?? 1) * (ctx.hasItem(d.id) ? 1 : UNOWNED_BONUS);
  const total = cands.reduce((a, d) => a + w(d), 0);
  let r = rng() * total;
  for (const d of cands) {
    if ((r -= w(d)) < 0) return d;
  }
  return cands[cands.length - 1];
}

/** 未解放のうち、条件を満たしたエントリの id を返す（日記・プロフィール共通） */
export function findNewlyUnlocked<T extends { id: string; unlock: UnlockCondition }>(
  entries: readonly T[],
  unlocked: readonly string[],
  ctx: UnlockContext,
): string[] {
  const have = new Set(unlocked);
  return entries.filter((e) => !have.has(e.id) && evaluateCondition(e.unlock, ctx)).map((e) => e.id);
}
