/**
 * 第2イテレーションで並行開発中の GameAPI / データへの「存在チェック付き」アクセス。
 * ロジック担当（src/game/**）・シナリオ担当（src/data/**）の実装が揃ったら、
 * テックリードが型を整理してこのファイルを薄くする想定。
 *
 * ここ以外の UI コードは、新 API を直接呼ばずにこのファイル経由で呼ぶ。
 */
import type { GameAPI } from '../core/contracts';
import { store } from '../core/store';
import * as DATA from '../data';

/* ------------------------------------------------------------------ */
/* モジュールの任意読み込み（ファイルがまだ無くてもビルドが通るように glob を使う） */
/* ------------------------------------------------------------------ */
const gameMods = import.meta.glob(['../game/slot.ts', '../game/roulette.ts', '../game/missions.ts', '../game/outfits.ts'], { eager: true }) as Record<
  string,
  Record<string, unknown>
>;
const dataMods = import.meta.glob(['../data/missions.ts', '../data/outfits.ts', '../data/sets.ts'], { eager: true }) as Record<string, Record<string, unknown>>;

function pick<T = unknown>(name: string): T | undefined {
  const d = (DATA as Record<string, unknown>)[name];
  if (d !== undefined) return d as T;
  for (const m of [...Object.values(dataMods), ...Object.values(gameMods)]) {
    if (m && m[name] !== undefined) return m[name] as T;
  }
  return undefined;
}

const g = (game: GameAPI) => game as unknown as Record<string, any>;

function call<T>(game: GameAPI, name: string, ...args: unknown[]): T | undefined {
  const fn = g(game)[name];
  if (typeof fn !== 'function') return undefined;
  try {
    return fn.apply(game, args) as T;
  } catch (e) {
    console.warn(`[ui] game.${name} failed`, e);
    return undefined;
  }
}
export function has(game: GameAPI, name: string): boolean {
  return typeof g(game)[name] === 'function';
}

/* ------------------------------------------------------------------ */
/* スロット                                                             */
/* ------------------------------------------------------------------ */
export interface SlotSymbolView {
  id: string;
  icon: string;
  label: string;
  color: string;
}
const FALLBACK_SYMBOLS: SlotSymbolView[] = [
  { id: 'candy', icon: '🍬', label: 'キャンディ', color: '#ffb7d5' },
  { id: 'moon', icon: '🌙', label: 'おつきさま', color: '#fff3a8' },
  { id: 'star', icon: '⭐', label: 'おほしさま', color: '#ffe680' },
  { id: 'heart', icon: '💖', label: 'ハート', color: '#ff9cc8' },
  { id: 'unicorn', icon: '🦄', label: 'ユニコーン', color: '#d9c8ff' },
  { id: 'rainbow', icon: '🌈', label: 'にじ', color: '#b5f0e0' },
];
export function slotSymbols(): SlotSymbolView[] {
  const raw = pick<unknown[]>('SLOT_SYMBOLS');
  if (!Array.isArray(raw) || !raw.length) return FALLBACK_SYMBOLS;
  return raw.map((s, i) => {
    if (typeof s === 'string') return { id: String(i), icon: s, label: s, color: FALLBACK_SYMBOLS[i % 6].color };
    const o = (s ?? {}) as Record<string, any>;
    return {
      id: String(o.id ?? i),
      icon: String(o.icon ?? o.emoji ?? o.glyph ?? o.label ?? '✦'),
      label: String(o.label ?? o.name ?? ''),
      color: String(o.color ?? FALLBACK_SYMBOLS[i % 6].color),
    };
  });
}
/** スロットの演出時間（ロジック側が定数を出していればそれに合わせる） */
export function slotTiming(): { spinMs: number; reachMs: number } {
  const spin = Number(pick('SLOT_SPIN_MS'));
  const reach = Number(pick('SLOT_REACH_MS'));
  return {
    spinMs: Number.isFinite(spin) && spin > 600 ? spin : 2000,
    reachMs: Number.isFinite(reach) && reach > 1000 ? reach : 3800,
  };
}
/** 旧ルーレット（互換表示用）。モジュールが無ければ null */
export function rouletteSegments(): Array<{ label: string; icon: string; color: string }> | null {
  const s = pick<Array<{ label: string; icon: string; color: string }>>('ROULETTE_SEGMENTS');
  return Array.isArray(s) && s.length ? s : null;
}
export function rouletteSpinMs(): number {
  const v = Number(pick('ROULETTE_SPIN_MS'));
  return Number.isFinite(v) && v > 0 ? v : 2600;
}

/* ------------------------------------------------------------------ */
/* 両替（おかし工房）                                                    */
/* ------------------------------------------------------------------ */
export interface ExchangeRate {
  /** ゆめコイン coins 枚 → スターシュガー sugar 個 */
  coins: number;
  sugar: number;
  /** ロジック側から取れた値か（false ならUIの仮の値） */
  real: boolean;
}
export function exchangeRate(game: GameAPI): ExchangeRate {
  const r = call<any>(game, 'getExchangeRate') ?? pick<any>('EXCHANGE_RATE');
  if (typeof r === 'number' && r > 0) return r >= 1 ? { coins: r, sugar: 1, real: true } : { coins: 1, sugar: r, real: true };
  if (r && typeof r === 'object') {
    const coins = Number(r.coins ?? r.coin ?? r.from ?? 0);
    const sugar = Number(r.sugar ?? r.to ?? 0);
    if (coins > 0 && sugar > 0) return { coins, sugar, real: true };
  }
  return { coins: 10, sugar: 1, real: false };
}
export function canExchange(game: GameAPI): boolean {
  return has(game, 'exchange');
}
/** n 枚交換したときのスターシュガー見込み */
export function previewExchange(game: GameAPI, coins: number): number {
  const v = call<number>(game, 'previewExchange', coins);
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const r = exchangeRate(game);
  return Math.floor((coins / r.coins) * r.sugar);
}
/** 実行。得たスターシュガー（失敗なら 0 / null） */
export function doExchange(game: GameAPI, coins: number): number | null {
  if (!canExchange(game)) return null;
  const before = store.data.sugar ?? 0;
  const res = call<unknown>(game, 'exchange', coins);
  if (res === false || res === undefined || res === null || res === 0) return res === 0 ? 0 : null;
  if (typeof res === 'number') return res;
  if (res && typeof res === 'object' && 'sugar' in (res as object)) return Number((res as any).sugar) || 0;
  return Math.max(0, (store.data.sugar ?? 0) - before);
}

/* ------------------------------------------------------------------ */
/* ミッション（おねがいごと）                                             */
/* ------------------------------------------------------------------ */
export interface MissionView {
  id: string;
  title: string;
  description: string;
  icon: string;
  progress: number;
  target: number;
  done: boolean;
  claimed: boolean;
  rewardText: string;
  rewardSugar: number;
  rewardOutfit?: string;
  category?: string;
}
type TextLike = { title?: string; name?: string; description?: string; desc?: string; text?: string; icon?: string; category?: string };

function textTable(name: string): Record<string, TextLike> {
  const raw = pick<unknown>(name);
  const out: Record<string, TextLike> = {};
  if (Array.isArray(raw)) {
    for (const r of raw) if (r && typeof r === 'object' && 'id' in r) out[String((r as any).id)] = r as TextLike;
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) out[k] = typeof v === 'string' ? { title: v } : (v as TextLike);
  }
  return out;
}

function normMission(m: Record<string, any>, texts: Record<string, TextLike>): MissionView {
  const id = String(m.id);
  const t = texts[id] ?? {};
  const st = store.data.missions?.[id];
  const target = Number(m.target ?? m.goal ?? m.max ?? 1) || 1;
  const done = Boolean(m.done ?? m.completed ?? st?.done ?? false);
  const progress = Math.min(target, Number(m.progress ?? m.value ?? m.current ?? (done ? target : 0)) || 0);
  const reward = m.reward ?? {};
  const rewardSugar = Number(m.rewardSugar ?? reward.sugar ?? (typeof reward === 'number' ? reward : 0)) || 0;
  const rewardOutfit = (m.rewardOutfit ?? reward.outfit) as string | undefined;
  const rewardText =
    String(m.rewardText ?? '') ||
    [rewardSugar ? `スターシュガー ×${rewardSugar}` : '', rewardOutfit ? `おようふく「${outfitName(rewardOutfit)}」` : '', reward.shards ? `月のかけら ×${reward.shards}` : '']
      .filter(Boolean)
      .join(' / ');
  return {
    id,
    title: String(m.title ?? m.name ?? t.title ?? t.name ?? id),
    description: String(m.description ?? m.desc ?? t.description ?? t.desc ?? t.text ?? ''),
    icon: String(m.icon ?? t.icon ?? '🌟'),
    progress,
    target,
    done,
    claimed: Boolean(m.claimed ?? st?.claimed ?? false),
    rewardText,
    rewardSugar,
    rewardOutfit,
    category: (m.category ?? t.category) as string | undefined,
  };
}

/** ミッション一覧。game.getMissions() が無ければテキスト＋セーブから組み立てる */
export function missions(game: GameAPI): MissionView[] {
  const texts = textTable('MISSION_TEXTS');
  const list = call<unknown[]>(game, 'getMissions');
  if (Array.isArray(list)) return list.map((m) => normMission(m as Record<string, any>, texts));
  const ids = new Set([...Object.keys(texts), ...Object.keys(store.data.missions ?? {})]);
  return [...ids].map((id) => normMission({ id }, texts));
}
export function claimableCount(game: GameAPI): number {
  return missions(game).filter((m) => m.done && !m.claimed).length;
}
export function canClaim(game: GameAPI): boolean {
  return has(game, 'claimMission');
}
export function claimMission(game: GameAPI, id: string): boolean {
  const r = call<unknown>(game, 'claimMission', id);
  return r !== false && r !== undefined && r !== null;
}
export function missionTitle(game: GameAPI, id: string): string {
  return missions(game).find((m) => m.id === id)?.title ?? textTable('MISSION_TEXTS')[id]?.title ?? 'おねがいごと';
}

/* ------------------------------------------------------------------ */
/* 衣装                                                                 */
/* ------------------------------------------------------------------ */
export interface OutfitView {
  id: string;
  name: string;
  description: string;
  hint: string;
  owned: boolean;
  worn: boolean;
  color: string;
}
export function outfitName(id: string): string {
  if (id === 'default') return textTable('OUTFIT_TEXTS').default?.name ?? 'いつものエプロン';
  const t = textTable('OUTFIT_TEXTS')[id];
  return t?.name ?? t?.title ?? id;
}
const OUTFIT_COLORS = ['#ffb7d5', '#c9b6ff', '#b5f0e0', '#b8dcff', '#fff3a8', '#ffd6a8'];

export function outfits(game: GameAPI): OutfitView[] {
  const texts = textTable('OUTFIT_TEXTS');
  const owned = new Set(['default', ...(store.data.outfits ?? [])]);
  const worn = store.data.outfit || 'default';
  const list = call<unknown[]>(game, 'getOutfits');
  const src: Array<Record<string, any>> = Array.isArray(list)
    ? (list as Array<Record<string, any>>)
    : [...new Set(['default', ...Object.keys(texts), ...owned])].map((id) => ({ id }));
  return src.map((o, i) => {
    const id = String(o.id);
    const t = texts[id] ?? ({} as TextLike & { hint?: string; unlockHint?: string; color?: string });
    const tt = t as Record<string, any>;
    return {
      id,
      name: String(o.name ?? t.name ?? t.title ?? (id === 'default' ? 'いつものエプロン' : id)),
      description: String(o.description ?? t.description ?? t.desc ?? ''),
      hint: String(o.hint ?? o.unlockHint ?? o.requirement ?? tt.hint ?? tt.unlockHint ?? tt.requirement ?? 'どこかで てにはいるみたい…'),
      owned: Boolean(o.owned ?? o.unlocked ?? owned.has(id)),
      worn: Boolean(o.worn ?? o.equipped ?? id === worn),
      color: String(o.color ?? tt.color ?? OUTFIT_COLORS[i % OUTFIT_COLORS.length]),
    };
  });
}
export function canSetOutfit(game: GameAPI): boolean {
  return has(game, 'setOutfit');
}
export function setOutfit(game: GameAPI, id: string): boolean {
  const r = call<unknown>(game, 'setOutfit', id);
  return r !== false && r !== undefined && r !== null;
}

/* ------------------------------------------------------------------ */
/* コレクションのセット                                                   */
/* ------------------------------------------------------------------ */
export interface SetView {
  id: string;
  name: string;
  items: string[];
  rewardText: string;
}
export function collectionSets(): SetView[] {
  const raw = pick<unknown>('COLLECTION_SETS');
  const arr: Array<Record<string, any>> = Array.isArray(raw)
    ? (raw as Array<Record<string, any>>)
    : raw && typeof raw === 'object'
      ? Object.entries(raw as Record<string, any>).map(([id, v]) => ({ id, ...v }))
      : [];
  return arr
    .filter((s) => Array.isArray(s.items ?? s.itemIds))
    .map((s) => {
      const r = s.reward ?? {};
      return {
        id: String(s.id),
        name: String(s.name ?? s.title ?? s.id),
        items: (s.items ?? s.itemIds) as string[],
        rewardText: String(s.rewardText ?? (r.sugar ? `スターシュガー ×${r.sugar}` : r.outfit ? `おようふく「${outfitName(r.outfit)}」` : '')),
      };
    });
}
