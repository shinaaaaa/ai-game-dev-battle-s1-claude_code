import type { SaveData } from '../core/types';
import { isPermanent } from './upgrades';

/**
 * 第1イテレーションのセーブ（スターシュガーが無い・ゆめコインが強化通貨だった）を新しい経済へ移行する。
 * - 通常強化はリセットし、その時点の進捗に見合うスターシュガーを付与（買い直してもらう）
 * - ゆめコイン（残機）は 100〜1000 枚に丸める（旧セーブは億・兆単位で残機として意味をなさないため）
 * - 永続強化・月のかけら・コレクション・日記・なかよし度はそのまま
 * 1度だけ実行（flags.econV2）。新規セーブでは何もしない。移行したら付与量を返す。
 */
export function migrateSave(d: SaveData): { sugar: number } | null {
  if (d.flags.econV2) return null;
  d.flags.econV2 = true;
  // 欠損フィールドの補完（store の merge で入るが念のため）
  if (!Number.isFinite(d.sugar)) d.sugar = 0;
  if (!Number.isFinite(d.slotStock)) d.slotStock = 0;
  if (!Number.isFinite(d.jackpotPool)) d.jackpotPool = 0;
  if (!d.missions || typeof d.missions !== 'object') d.missions = {};
  if (!Array.isArray(d.outfits)) d.outfits = ['default'];
  if (!d.outfits.includes('default')) d.outfits.unshift('default');
  if (typeof d.outfit !== 'string' || !d.outfits.includes(d.outfit)) d.outfit = 'default';

  const isOld = (d.totalDropped ?? 0) > 0 || (d.rebirths ?? 0) > 0;
  if (!isOld) return null;

  let boughtLevels = 0;
  for (const k of Object.keys(d.upgrades)) {
    if (!isPermanent(k)) {
      boughtLevels += d.upgrades[k] ?? 0;
      delete d.upgrades[k];
    }
  }
  const items = Object.values(d.collection).filter((c) => (c?.count ?? 0) > 0).length;
  // 進捗に見合うシュガー：強化レベル・転生・コレクションから（序盤の強化を一通り買い直せる程度）
  const sugar = Math.round(200 + 15 * boughtLevels + 40 * items + 1500 * (d.rebirths ?? 0));
  d.sugar += sugar;
  d.coins = Math.max(100, Math.min(1000, Math.floor(d.coins || 0)));
  d.stats.runSugar = 0;
  d.stats.sugarEarned = (d.stats.sugarEarned ?? 0) + sugar;
  // 旧ルーレット回数をゲート系の統計の足しにはしない（新要素は新しく遊んでもらう）
  return { sugar };
}
