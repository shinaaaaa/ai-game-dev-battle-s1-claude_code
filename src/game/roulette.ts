/**
 * ほしうらないルーレット（ほしコイン獲得時）のマス定義。
 * `roulette:start` の resultIndex はこの配列の index。UI はこの配列でホイールを描画できる。
 */
export type RouletteRewardId = 'coins' | 'rain' | 'gauge' | 'item' | 'unicorn' | 'coinsBig' | 'heart' | 'jackpot';

export interface RouletteSegment {
  id: RouletteRewardId;
  /** ホイール上の短い表示 */
  label: string;
  icon: string;
  color: string;
  weight: number;
}

export const ROULETTE_SEGMENTS: readonly RouletteSegment[] = [
  { id: 'coins', label: 'コイン', icon: '🪙', color: '#fff3a8', weight: 24 },
  { id: 'rain', label: 'コインの雨', icon: '🌧️', color: '#b8dcff', weight: 18 },
  { id: 'gauge', label: 'ゲージ+', icon: '🌙', color: '#c9b6ff', weight: 15 },
  { id: 'item', label: 'たからもの', icon: '🎁', color: '#b5f0e0', weight: 11 },
  { id: 'unicorn', label: 'ユニコーン', icon: '🦄', color: '#ffb7d5', weight: 10 },
  { id: 'coinsBig', label: 'おおもうけ', icon: '💰', color: '#ffe0a8', weight: 10 },
  { id: 'heart', label: 'なかよし', icon: '💗', color: '#ffc8e0', weight: 8 },
  { id: 'jackpot', label: 'ジャックポット', icon: '🌟', color: '#ffd6f5', weight: 4 },
];

/** ルーレット演出時間（start → result） */
export const ROULETTE_SPIN_MS = 2600;

/** 報酬パラメータ（コイン系はゆめコイン価値 × ルーレット倍率 × 係数） */
export const ROULETTE_PARAMS = {
  coinsMult: 20,
  coinsBigMult: 80,
  rainCount: 20,
  gaugeAdd: 0.3,
  unicornCount: 3,
  heartAdd: 3,
  jackpotMult: 300,
  jackpotShower: 80,
} as const;

export function pickRouletteIndex(rng: () => number = Math.random): number {
  const total = ROULETTE_SEGMENTS.reduce((a, s) => a + s.weight, 0);
  let r = rng() * total;
  for (let i = 0; i < ROULETTE_SEGMENTS.length; i++) {
    if ((r -= ROULETTE_SEGMENTS[i].weight) < 0) return i;
  }
  return 0;
}
