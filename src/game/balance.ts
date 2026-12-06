import type { CoinKind, SaveData } from '../core/types';
import { affectionLevel } from './unlock';
import { effectOf, type UpgradeId } from './upgrades';

/** 経済バランスの定数（調整はここに集約） */
export const BALANCE = {
  startCoins: 100,
  /** ゆめコイン1枚の基本価値（投入コストは常に1枚=1コイン） */
  baseCoinValue: 2,
  /** 種類別の価値倍率（ゆめコイン価値に対する倍率） */
  kindValue: { dream: 1, star: 3, moon: 3, heart: 3, unicorn: 30, rainbow: 10 } as Record<CoinKind, number>,
  /** 特殊コイン出現率（投入1枚あたり） */
  baseSpecialRate: 0.05,
  maxSpecialRate: 0.45,
  /** 特殊コイン内の内訳 */
  specialWeights: { star: 30, moon: 22, heart: 26, unicorn: 16, rainbow: 6 } as Record<Exclude<CoinKind, 'dream'>, number>,
  /** フィーバーゲージ上昇量（0..1） */
  gaugePerDream: 0.0016,
  gaugePerSpecial: 0.008,
  gaugePerMoon: 0.08,
  /** 投入量が多いほどゲージ効率を下げる（終盤フィーバーが常時化しないように）。基準枚数/秒と指数 */
  gaugeDilutionBase: 3,
  gaugeDilutionExp: 0.8,
  /** フィーバー中の無料コイン降下（枚/秒）と特殊率倍率 */
  feverDropsPerSec: 9,
  feverSpecialMult: 2.5,
  /** 盤面コイン数の上限目安（これを超えるとオート/無料投入を控える） */
  autoCoinCap: 210,
  freeCoinCap: 240,
  /** 無料コイン（コインの雨など）キューの放出速度 */
  freeQueuePerSec: 14,
  /** 転生 */
  rebirthRequirement: 1e8,
  /** 転生ごとに必要額が何倍になるか（物語上 7 回以上の満ち欠けを想定） */
  rebirthRequirementGrowth: 2.5,
  rebirthBaseShards: 3,
  rebirthPassivePerCount: 0.1,
  /** オフライン */
  offlineMinSeconds: 60,
  offlineCollectRatio: 0.8,
  offlineBaseAutoRate: 0.2,
  /** ミルティのおまけ */
  omakeCoins: 30,
  /** アイテム出現判定のベース（たからものコンパス Lv0 の値は upgrades 側） */
  affectionPerHeart: 1,
  /** なかよし度による全獲得ボーナス（1レベルあたり） */
  affectionValueBonus: 0.03,
} as const;

export interface Stats {
  coinValue: number;      // フィーバー倍率を除いたゆめコイン1枚の価値
  globalMult: number;
  perTap: number;
  autoRate: number;       // 枚/秒
  specialRate: number;    // フィーバー補正なし
  feverMult: number;
  feverDurationMs: number;
  gaugeMult: number;
  rouletteMult: number;
  itemRate: number;
  offlineEff: number;
  offlineCapHours: number;
  pusherSpeed: number;
  pusherStroke: number;
  sideGuard: number;
  shardMult: number;
  affectionMult: number;
}

export function computeStats(d: Pick<SaveData, 'upgrades' | 'rebirths' | 'affection'>): Stats {
  const L = d.upgrades;
  const e = (id: UpgradeId) => effectOf(L, id);
  const affLv = affectionLevel(d.affection);
  const globalMult =
    e('m_bless') *
    (1 + BALANCE.rebirthPassivePerCount * d.rebirths) *
    (1 + BALANCE.affectionValueBonus * affLv);
  const coinValue = BALANCE.baseCoinValue * e('honey') * globalMult;

  // オートドロップ：通常強化 Lv0 でも永続 m_orgel Lv1 以上なら Lv1 相当で動く
  let baseAuto = e('orgel');
  if (baseAuto <= 0 && (L['m_orgel'] ?? 0) > 0) baseAuto = 0.5;
  const autoRate = baseAuto * e('m_orgel');

  const specialRate = Math.min(BALANCE.maxSpecialRate, BALANCE.baseSpecialRate * e('syrup') * e('m_star'));

  return {
    coinValue,
    globalMult,
    perTap: e('spoon'),
    autoRate,
    specialRate,
    feverMult: e('m_seed'),
    feverDurationMs: e('hourglass') * 1000,
    gaugeMult: e('lamp') / Math.pow(Math.max(1, (2.5 * e('spoon') + autoRate) / BALANCE.gaugeDilutionBase), BALANCE.gaugeDilutionExp),
    rouletteMult: e('cards'),
    itemRate: e('sensor'),
    offlineEff: e('pillow'),
    offlineCapHours: e('m_pillow'),
    pusherSpeed: e('gear'),
    pusherStroke: e('cream'),
    sideGuard: e('fence'),
    shardMult: e('m_vessel'),
    affectionMult: e('m_ribbon'),
  };
}

/** 種類別の獲得額（倍率適用後、整数に丸め） */
export function coinReward(kind: CoinKind, stats: Stats, inFever: boolean): number {
  const v = stats.coinValue * BALANCE.kindValue[kind] * (inFever ? stats.feverMult : 1);
  return Math.max(1, Math.round(v));
}

type Rng = () => number;

/** 投入コインの種類を抽選 */
export function rollCoinKind(specialRate: number, rng: Rng = Math.random): CoinKind {
  if (rng() >= specialRate) return 'dream';
  return pickSpecialKind(rng);
}

export function pickSpecialKind(rng: Rng = Math.random): Exclude<CoinKind, 'dream'> {
  const w = BALANCE.specialWeights;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (const [k, v] of Object.entries(w) as [Exclude<CoinKind, 'dream'>, number][]) {
    if ((r -= v) < 0) return k;
  }
  return 'star';
}

/** n 回目（0始まり＝これまでの転生回数）の転生に必要な、このラン中の獲得額 */
export function rebirthRequirement(rebirths: number): number {
  return BALANCE.rebirthRequirement * Math.pow(BALANCE.rebirthRequirementGrowth, Math.max(0, rebirths));
}

/** 転生で得られる月のかけら（ラン中の獲得額から計算。にじコイン分は別途加算） */
export function rebirthShards(runEarned: number, rebirths = 0, shardMult = 1): number {
  const req = rebirthRequirement(rebirths);
  if (runEarned < req) return 0;
  // 転生回数が増えるほど基本量も少し増える（後半の永続強化を買いやすく）
  const base = BALANCE.rebirthBaseShards + rebirths;
  return Math.floor(base * Math.sqrt(runEarned / req) * shardMult);
}

/** オフライン報酬 */
export function offlineReward(elapsedSeconds: number, stats: Stats): { amount: number; seconds: number } {
  const seconds = Math.max(0, Math.min(elapsedSeconds, stats.offlineCapHours * 3600));
  const rate = Math.max(stats.autoRate, BALANCE.offlineBaseAutoRate);
  const amount = Math.floor(rate * stats.coinValue * BALANCE.offlineCollectRatio * stats.offlineEff * seconds);
  return { amount, seconds: Math.floor(seconds) };
}
