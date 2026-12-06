/**
 * GameAPI / データの第2イテレーション分を、UI が描きやすい形に整えるアダプタ。
 * （以前の存在チェック付き compat.ts を、正式な型の呼び出しに置き換えたもの）
 */
import type { EconomyView, GameAPI, MissionView, OutfitView } from '../core/contracts';
import { COLLECTION_SETS } from '../data';
import { SLOT_REACH_MS, SLOT_ROLES, SLOT_SPIN_MS, SLOT_SYMBOLS } from '../game/slot';

/* ---------------- スロット ---------------- */
export interface SlotSymbolView {
  id: string;
  icon: string;
  label: string;
  color: string;
}
/** 図柄ごとのネオン色（図柄 id → 色）。未知の id はパレットから */
const SYMBOL_COLORS: Record<string, string> = {
  candy: '#ff9ad5',
  cupcake: '#ffc2e6',
  coin: '#ffe08a',
  star: '#fff38f',
  heart: '#ff8fc8',
  gift: '#8ff5d8',
  moon: '#fff6b0',
  cloud: '#cfe6ff',
};
const PALETTE = ['#ff9ad5', '#c7a8ff', '#8ff5d8', '#8fd3ff', '#fff38f', '#ffd59a'];

export function slotSymbols(): SlotSymbolView[] {
  return SLOT_SYMBOLS.map((s, i) => ({ id: s.id, icon: s.icon, label: s.label, color: SYMBOL_COLORS[s.id] ?? PALETTE[i % PALETTE.length] }));
}
export function slotTiming(): { spinMs: number; reachMs: number } {
  return { spinMs: SLOT_SPIN_MS, reachMs: SLOT_REACH_MS };
}
/** 役の表示（SLOT_ROLES の label）。大当たり系かどうか */
export function slotRole(id: string): { label: string; big: boolean } | null {
  const r = SLOT_ROLES.find((x) => x.id === id);
  return r ? { label: r.label, big: id === 'jackpot' || id === 'fever' || id === 'coins' } : null;
}

/* ---------------- 経済（両替・ベット） ---------------- */
export function economy(game: GameAPI): EconomyView {
  return game.getEconomy();
}
/** n 枚交換したときのスターシュガー見込み（ロジックの計算と同じく切り捨て） */
export function previewExchange(e: EconomyView, coins: number): number {
  return Math.floor(Math.min(coins, e.exchangeMax) * e.sugarPerCoin + 1e-9);
}

/* ---------------- ミッション ---------------- */
const MISSION_ICONS: Record<string, string> = {
  play: '🪙',
  gate: '⭐',
  slot: '🎰',
  jackpot: '🌕',
  fever: '🌠',
  collection: '🎁',
  sweets: '🧁',
  friend: '💗',
  moon: '🌙',
  story: '📖',
};
export interface MissionRow extends MissionView {
  icon: string;
}
export function missions(game: GameAPI): MissionRow[] {
  return game.getMissions().map((m) => ({ ...m, icon: MISSION_ICONS[m.category] ?? '🌟' }));
}
export function claimableCount(game: GameAPI): number {
  let n = 0;
  for (const m of game.getMissions()) if (m.done && !m.claimed) n++;
  return n;
}
export function missionName(game: GameAPI, id: string): string {
  return game.getMissions().find((m) => m.id === id)?.name ?? 'おねがいごと';
}

/* ---------------- 衣装 ---------------- */
const OUTFIT_COLORS: Record<string, string> = {
  default: '#ffb7d5',
  pajama: '#8fd3ff',
  magical: '#c7a8ff',
  gothic: '#9b8cff',
  yukata: '#8ff5d8',
};
export interface OutfitRow extends OutfitView {
  color: string;
}
export function outfits(game: GameAPI): OutfitRow[] {
  return game.getOutfits().map((o, i) => ({ ...o, color: OUTFIT_COLORS[o.id] ?? PALETTE[i % PALETTE.length] }));
}
export function outfitName(game: GameAPI, id: string): string {
  return game.getOutfits().find((o) => o.id === id)?.name ?? id;
}

/* ---------------- コレクションのセット ---------------- */
export function collectionSets(): Array<{ id: string; name: string; items: string[]; bonusText: string }> {
  return COLLECTION_SETS.map((s) => ({ id: s.id, name: s.name, items: s.itemIds, bonusText: s.bonusText }));
}
