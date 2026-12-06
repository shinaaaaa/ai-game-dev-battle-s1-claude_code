/**
 * ほしうらないスロット（ほしのゲート入賞で抽選）。
 *
 * - `slot:start` の reels は SLOT_SYMBOLS の index（左・中・右の最終停止図柄）。
 * - 当たりは「3つ揃い」。役ごとに揃う図柄が決まっている（SLOT_ROLES[].symbol）。
 * - リーチ（左と中が揃う）演出はハズレでも一定確率で出す。
 * UI はこの配列でリールを描画できる。
 */

export type SlotRoleId = 'miss' | 'sugarS' | 'sugarM' | 'coins' | 'fever' | 'heart' | 'item' | 'jackpot';

export interface SlotSymbol {
  id: string;
  icon: string;
  label: string;
}

/** 図柄（index は slot:start の reels で使う） */
export const SLOT_SYMBOLS: readonly SlotSymbol[] = [
  { id: 'candy', icon: '🍬', label: 'キャンディ' },
  { id: 'cupcake', icon: '🧁', label: 'カップケーキ' },
  { id: 'coin', icon: '🪙', label: 'ゆめコイン' },
  { id: 'star', icon: '🌠', label: 'ながれぼし' },
  { id: 'heart', icon: '💗', label: 'ハート' },
  { id: 'gift', icon: '🎁', label: 'プレゼント' },
  { id: 'moon', icon: '🌙', label: 'おつきさま' },
  { id: 'cloud', icon: '☁️', label: 'わたぐも' },
];

export interface SlotRole {
  id: SlotRoleId;
  /** 表示名 */
  label: string;
  /** 揃う図柄の index（miss は -1） */
  symbol: number;
  /** 基本の重み（1000 分率） */
  weight: number;
}

/**
 * 役表。miss の重みは「1000 − 当たりの合計」。
 * 当たりの重みは「よつばのクローバー」等の slotLuck 倍率で増える（miss がその分減る）。
 */
export const SLOT_ROLES: readonly SlotRole[] = [
  { id: 'sugarS', label: 'シュガー', symbol: 0, weight: 130 },
  { id: 'sugarM', label: 'シュガーたくさん', symbol: 1, weight: 45 },
  { id: 'coins', label: 'コインシャワー', symbol: 2, weight: 55 },
  { id: 'fever', label: 'スターシャワー', symbol: 3, weight: 10 },
  { id: 'heart', label: 'なかよしハート', symbol: 4, weight: 18 },
  { id: 'item', label: 'たからもの', symbol: 5, weight: 12 },
  { id: 'jackpot', label: 'ムーンジャックポット', symbol: 6, weight: 6 },
];

export const SLOT_ROLE_MAP: Readonly<Record<SlotRoleId, SlotRole | undefined>> = Object.fromEntries(
  SLOT_ROLES.map((r) => [r.id, r]),
) as Record<SlotRoleId, SlotRole | undefined>;

/** 報酬パラメータ（シュガーは「シュガー単位」＝ベット×はちみつ×めぐみ×カード の倍数） */
export const SLOT_PARAMS = {
  sugarS: 3,
  sugarM: 12,
  /** コインシャワーで盤面に放出する枚数（1枚の払い戻しはベット倍） */
  coinsPayout: 12,
  heartAffection: 1,
  heartSugar: 2,
  itemSugar: 2,
  /** ハズレ時にリーチ演出を出す確率 */
  missReachRate: 0.22,
} as const;

export const SLOT_STOCK_MAX = 4;
/** start → result の時間 */
export const SLOT_SPIN_MS = 2200;
export const SLOT_REACH_MS = 4500;
/** 結果表示から次の保留消化までの間 */
export const SLOT_GAP_MS = 500;

/** ジャックポット抽選演出の時間（jackpot:start → jackpot:result） */
export const JACKPOT_SPIN_MS = 5000;

type Rng = () => number;

/** 当たり重みに luck を掛けた後の各役の確率（miss を含む） */
export function slotProbabilities(luck = 1): Record<SlotRoleId, number> {
  const out = {} as Record<SlotRoleId, number>;
  let win = 0;
  for (const r of SLOT_ROLES) {
    out[r.id] = (r.weight * luck) / 1000;
    win += out[r.id];
  }
  if (win > 0.9) {
    // 念のため：当たりが 9 割を超えないよう正規化
    for (const r of SLOT_ROLES) out[r.id] *= 0.9 / win;
    win = 0.9;
  }
  out.miss = 1 - win;
  return out;
}

export function pickSlotRole(luck = 1, rng: Rng = Math.random): SlotRoleId {
  const p = slotProbabilities(luck);
  let r = rng();
  for (const role of SLOT_ROLES) {
    if ((r -= p[role.id]) < 0) return role.id;
  }
  return 'miss';
}

/** 役から停止図柄とリーチ有無を決める */
export function makeReels(role: SlotRoleId, rng: Rng = Math.random): { reels: [number, number, number]; reach: boolean } {
  const n = SLOT_SYMBOLS.length;
  const rnd = () => Math.floor(rng() * n) % n;
  if (role !== 'miss') {
    const s = SLOT_ROLE_MAP[role]!.symbol;
    return { reels: [s, s, s], reach: true };
  }
  if (rng() < SLOT_PARAMS.missReachRate) {
    // リーチハズレ：停止順は 左→右→中。左右が揃い、最後の中だけずれる
    const a = rnd();
    let c = rnd();
    if (c === a) c = (a + 1 + Math.floor(rng() * (n - 1))) % n;
    return { reels: [a, c, a], reach: true };
  }
  // リーチなし：左右（先に止まる2つ）は必ずずらす
  const a = rnd();
  let c = rnd();
  if (c === a) c = (a + 1 + Math.floor(rng() * (n - 1))) % n;
  const b = rnd();
  return { reels: [a, b, c], reach: false };
}

export function slotDuration(reach: boolean): number {
  return reach ? SLOT_REACH_MS : SLOT_SPIN_MS;
}

/** 平均の1回あたり所要時間（ms、保留消化の間を含む）。シミュレーション用 */
export function averageSpinMs(luck = 1): number {
  const p = slotProbabilities(luck);
  const reachRate = 1 - p.miss + p.miss * SLOT_PARAMS.missReachRate;
  return reachRate * SLOT_REACH_MS + (1 - reachRate) * SLOT_SPIN_MS + SLOT_GAP_MS;
}
