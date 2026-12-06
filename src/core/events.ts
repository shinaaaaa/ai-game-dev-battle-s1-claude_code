import type { CoinKind } from './types';

/**
 * ゲーム内イベント定義。モジュール間は原則このバス経由で疎結合に連携する。
 * Stage(物理) → Game(ロジック) → UI/Audio という流れが基本。
 */
export interface GameEvents {
  /** コインが手前の受け皿に落ちた（獲得） */
  'coin:collected': { kind: CoinKind; screenX: number; screenY: number };
  /** コインが横から落ちた（ロスト） */
  'coin:lost': { kind: CoinKind };
  /** コインを投入した */
  'coin:dropped': { kind: CoinKind; xNorm: number };
  /** 盤上アイテム（スイーツ等）を獲得 */
  'item:collected': { itemId: string; screenX: number; screenY: number };
  /** 獲得コイン額の確定（倍率適用後）。UIのポップアップ表示用 */
  'reward:coins': { amount: number; screenX: number; screenY: number; kind: CoinKind };
  'reward:shards': { amount: number };
  'fever:gauge': { value: number };
  'fever:start': { durationMs: number };
  'fever:end': Record<string, never>;
  'roulette:start': { resultIndex: number };
  'roulette:result': { rewardId: string; label: string };
  'upgrade:bought': { id: string; level: number };
  'collection:new': { itemId: string };
  'diary:unlocked': { entryId: string };
  'profile:unlocked': { entryId: string };
  'affection:changed': { value: number; level: number };
  'rebirth': { count: number };
  'offline:reward': { amount: number; seconds: number };
  'coins:empty': Record<string, never>;
  /** キャラクターに何かを喋らせたい（UIが吹き出し、Audioがボイスを担当） */
  'chara:say': { lineId: string; text: string; expression?: string; voice?: string };
  'state:changed': Record<string, never>;
  'settings:changed': Record<string, never>;
  'toast': { text: string; icon?: string };
  // ── 第2イテレーション追加 ──
  /** 投入コインがほしのゲート（チャッカー）を通過した（Stage → Game） */
  'chucker:in': { kind: CoinKind; screenX: number; screenY: number };
  /** スロット保留数の変化 */
  'slot:stock': { count: number };
  /** スロット抽選開始。reels は最終停止図柄 index（SLOT_SYMBOLS）、reach はリーチ演出の有無 */
  'slot:start': { reels: [number, number, number]; reach: boolean; resultId: string };
  /** スロット停止・役確定 */
  'slot:result': { resultId: string; label: string };
  'jackpot:start': { pool: number };
  'jackpot:result': { win: boolean; amount: number };
  /** ジャックポットプールの変化 */
  'jackpot:pool': { pool: number };
  'reward:sugar': { amount: number; screenX: number; screenY: number };
  'mission:complete': { missionId: string };
  'outfit:unlocked': { outfitId: string };
  'outfit:changed': { outfitId: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus<E extends object> {
  private handlers = new Map<keyof E, Set<Handler<any>>>();

  on<K extends keyof E>(type: K, h: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(h);
    return () => set!.delete(h);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const h of [...set]) {
      try {
        h(payload);
      } catch (e) {
        console.error(`[bus] handler error on ${String(type)}`, e);
      }
    }
  }
}

export const bus = new EventBus<GameEvents>();
